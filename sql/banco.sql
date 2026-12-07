-- =========================================================
-- OrbeBike — banco de dados (Supabase / PostgreSQL)
-- Este arquivo documenta tudo o que foi criado no projeto
-- "orbebike" do Supabase. Ele já foi aplicado: NÃO é preciso
-- rodar de novo. Serve para estudo e para a documentação.
-- =========================================================

-- ============ TABELAS ============
create table public.perfis (
  id uuid primary key references auth.users(id) on delete cascade,
  nome text not null default '' check (char_length(nome) <= 120),
  telefone text not null default '' check (char_length(telefone) <= 20),
  criado_em timestamptz not null default now()
);

create table public.estacoes (
  id bigint generated always as identity primary key,
  nome text not null,
  endereco text not null,
  latitude double precision not null,
  longitude double precision not null,
  vagas int not null check (vagas > 0)
);

create table public.bikes (
  id bigint generated always as identity primary key,
  codigo text not null unique,
  tipo text not null check (tipo in ('comum','eletrica')),
  status text not null default 'livre' check (status in ('livre','em_uso','manutencao')),
  bateria int check (bateria between 0 and 100),
  estacao_id bigint references public.estacoes(id)
);
create index bikes_estacao_idx on public.bikes(estacao_id);

create table public.alugueis (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  bike_id bigint not null references public.bikes(id),
  estacao_retirada bigint not null references public.estacoes(id),
  estacao_devolucao bigint references public.estacoes(id),
  inicio timestamptz not null default now(),
  fim timestamptz,
  minutos int,
  valor numeric(10,2),
  forma_pagamento text check (forma_pagamento in ('pix','cartao')),
  status text not null default 'ativo' check (status in ('ativo','finalizado')),
  problema_reportado boolean not null default false
);
create index alugueis_usuario_idx on public.alugueis(usuario_id);
create index alugueis_bike_idx on public.alugueis(bike_id);
create index alugueis_retirada_idx on public.alugueis(estacao_retirada);
create index alugueis_devolucao_idx on public.alugueis(estacao_devolucao);
-- RN01: só um aluguel ativo por usuário
create unique index um_aluguel_ativo on public.alugueis(usuario_id) where status = 'ativo';

create table public.problemas (
  id bigint generated always as identity primary key,
  usuario_id uuid not null references auth.users(id) on delete cascade,
  bike_id bigint not null references public.bikes(id),
  descricao text not null check (char_length(descricao) between 3 and 500),
  criado_em timestamptz not null default now()
);
create index problemas_usuario_idx on public.problemas(usuario_id);
create index problemas_bike_idx on public.problemas(bike_id);

-- ============ SEGURANÇA (RLS — Row Level Security) ============
alter table public.perfis enable row level security;
alter table public.estacoes enable row level security;
alter table public.bikes enable row level security;
alter table public.alugueis enable row level security;
alter table public.problemas enable row level security;

-- Escrita direta bloqueada: o app só lê; alterações só pelas funções
revoke insert, update, delete, truncate on public.estacoes, public.bikes, public.alugueis, public.problemas from anon, authenticated;
revoke all on public.perfis from anon;
revoke insert, delete, truncate on public.perfis from authenticated;

create policy "estacoes visiveis" on public.estacoes for select to anon, authenticated using (true);
create policy "bikes visiveis" on public.bikes for select to anon, authenticated using (true);
create policy "ver proprio perfil" on public.perfis for select to authenticated using ((select auth.uid()) = id);
create policy "editar proprio perfil" on public.perfis for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "ver proprios alugueis" on public.alugueis for select to authenticated using ((select auth.uid()) = usuario_id);
create policy "ver proprios problemas" on public.problemas for select to authenticated using ((select auth.uid()) = usuario_id);

-- ============ SCHEMA PRIVADO (não exposto pela API) ============
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;
grant usage on schema privado to authenticated;

-- Perfil criado automaticamente no cadastro
create function privado.criar_perfil()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfis (id, nome, telefone)
  values (new.id,
          left(coalesce(new.raw_user_meta_data->>'nome', ''), 120),
          left(coalesce(new.raw_user_meta_data->>'telefone', ''), 20));
  return new;
end; $$;
revoke execute on function privado.criar_perfil() from public, anon, authenticated;

create trigger ao_criar_usuario after insert on auth.users
  for each row execute function privado.criar_perfil();

-- ============ VIEW: ESTAÇÕES COM BIKES E VAGAS LIVRES ============
create view public.estacoes_status with (security_invoker = true) as
select e.id, e.nome, e.endereco, e.latitude, e.longitude, e.vagas,
  count(b.id) filter (where b.status = 'livre') as bikes_livres,
  e.vagas - count(b.id) as vagas_livres
from public.estacoes e
left join public.bikes b on b.estacao_id = e.id
group by e.id;
grant select on public.estacoes_status to anon, authenticated;

-- ============ REGRAS DE NEGÓCIO ============
-- RN01, RN02: iniciar aluguel
create function privado.iniciar_aluguel(p_codigo text)
returns public.alugueis language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_bike public.bikes;
  v_aluguel public.alugueis;
begin
  if v_uid is null then raise exception 'Faça login para alugar.'; end if;
  if exists (select 1 from public.alugueis where usuario_id = v_uid and status = 'ativo') then
    raise exception 'Você já tem um aluguel em andamento.';
  end if;
  select * into v_bike from public.bikes where codigo = upper(trim(p_codigo)) for update;
  if not found then raise exception 'Bike não encontrada. Confira o código.'; end if;
  if v_bike.status <> 'livre' or v_bike.estacao_id is null then
    raise exception 'Esta bike não está disponível.';
  end if;
  insert into public.alugueis (usuario_id, bike_id, estacao_retirada)
  values (v_uid, v_bike.id, v_bike.estacao_id) returning * into v_aluguel;
  update public.bikes set status = 'em_uso', estacao_id = null where id = v_bike.id;
  return v_aluguel;
end; $$;

-- RN03 a RN07: encerrar aluguel e calcular o valor
-- valor = máximo(2,00 ; minutos × preço por minuto)
create function privado.finalizar_aluguel(p_estacao_id bigint, p_forma_pagamento text)
returns public.alugueis language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_aluguel public.alugueis;
  v_bike public.bikes;
  v_estacao public.estacoes;
  v_ocupadas int;
  v_minutos int;
  v_preco numeric(10,2);
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  if p_forma_pagamento not in ('pix','cartao') then raise exception 'Forma de pagamento inválida.'; end if;
  select * into v_aluguel from public.alugueis where usuario_id = v_uid and status = 'ativo' for update;
  if not found then raise exception 'Nenhum aluguel em andamento.'; end if;
  select * into v_estacao from public.estacoes where id = p_estacao_id for update;
  if not found then raise exception 'Estação não encontrada.'; end if;
  select count(*) into v_ocupadas from public.bikes where estacao_id = p_estacao_id;
  if v_ocupadas >= v_estacao.vagas then raise exception 'Estação lotada. Escolha outra.'; end if;
  select * into v_bike from public.bikes where id = v_aluguel.bike_id for update;

  v_minutos := greatest(1, ceil(extract(epoch from (now() - v_aluguel.inicio)) / 60)::int);
  v_preco := case when v_bike.tipo = 'eletrica' then 0.50 else 0.25 end;

  update public.alugueis set
    fim = now(), minutos = v_minutos, valor = greatest(2.00, v_minutos * v_preco),
    forma_pagamento = p_forma_pagamento, estacao_devolucao = p_estacao_id, status = 'finalizado'
  where id = v_aluguel.id returning * into v_aluguel;

  update public.bikes set
    estacao_id = p_estacao_id,
    status = case when v_aluguel.problema_reportado then 'manutencao' else 'livre' end
  where id = v_bike.id;
  return v_aluguel;
end; $$;

-- RF11: reportar problema na bike do aluguel atual
create function privado.reportar_problema(p_descricao text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_aluguel public.alugueis;
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  select * into v_aluguel from public.alugueis where usuario_id = v_uid and status = 'ativo' for update;
  if not found then raise exception 'Nenhum aluguel em andamento.'; end if;
  insert into public.problemas (usuario_id, bike_id, descricao) values (v_uid, v_aluguel.bike_id, trim(p_descricao));
  update public.alugueis set problema_reportado = true where id = v_aluguel.id;
end; $$;

revoke execute on function privado.iniciar_aluguel(text) from public, anon;
revoke execute on function privado.finalizar_aluguel(bigint, text) from public, anon;
revoke execute on function privado.reportar_problema(text) from public, anon;
grant execute on function privado.iniciar_aluguel(text) to authenticated;
grant execute on function privado.finalizar_aluguel(bigint, text) to authenticated;
grant execute on function privado.reportar_problema(text) to authenticated;

-- ============ PORTAS DE ENTRADA NA API ============
-- Rodam com a permissão de quem chama (SECURITY INVOKER) e
-- só chamam as funções privadas acima.
create function public.iniciar_aluguel(p_codigo text)
returns public.alugueis language sql security invoker set search_path = '' as $$
  select * from privado.iniciar_aluguel(p_codigo);
$$;
create function public.finalizar_aluguel(p_estacao_id bigint, p_forma_pagamento text)
returns public.alugueis language sql security invoker set search_path = '' as $$
  select * from privado.finalizar_aluguel(p_estacao_id, p_forma_pagamento);
$$;
create function public.reportar_problema(p_descricao text)
returns void language sql security invoker set search_path = '' as $$
  select privado.reportar_problema(p_descricao);
$$;
revoke execute on function public.iniciar_aluguel(text) from public, anon;
revoke execute on function public.finalizar_aluguel(bigint, text) from public, anon;
revoke execute on function public.reportar_problema(text) from public, anon;
grant execute on function public.iniciar_aluguel(text) to authenticated;
grant execute on function public.finalizar_aluguel(bigint, text) to authenticated;
grant execute on function public.reportar_problema(text) to authenticated;

-- ============ DADOS DE EXEMPLO (centro de São Paulo, coordenadas aproximadas) ============
insert into public.estacoes (nome, endereco, latitude, longitude, vagas) values
('SENAI Roberto Simonsen', 'R. Monsenhor Andrade, 298 - Brás', -23.5436, -46.6162, 8),
('Estação Brás', 'Praça Agente Cícero - Brás', -23.5472, -46.6156, 10),
('Museu da Imigração', 'R. Visconde de Parnaíba, 1316 - Mooca', -23.5488, -46.6090, 6),
('Estação Pedro II', 'Av. do Estado - Parque Dom Pedro II', -23.5498, -46.6262, 8),
('Mercado Municipal', 'R. da Cantareira, 306 - Centro', -23.5417, -46.6295, 8),
('Praça da Sé', 'Praça da Sé - Centro', -23.5503, -46.6340, 10),
('Estação da Luz', 'Praça da Luz - Luz', -23.5357, -46.6346, 8);

insert into public.bikes (codigo, tipo, bateria, estacao_id)
select v.codigo, v.tipo, v.bateria, e.id
from (values
 ('OB-101','comum',null,'SENAI Roberto Simonsen'), ('OB-102','comum',null,'SENAI Roberto Simonsen'),
 ('OB-103','eletrica',92,'SENAI Roberto Simonsen'), ('OB-104','eletrica',78,'SENAI Roberto Simonsen'),
 ('OB-201','comum',null,'Estação Brás'), ('OB-202','comum',null,'Estação Brás'), ('OB-203','comum',null,'Estação Brás'),
 ('OB-204','eletrica',100,'Estação Brás'), ('OB-205','eletrica',64,'Estação Brás'),
 ('OB-301','comum',null,'Museu da Imigração'), ('OB-302','eletrica',85,'Museu da Imigração'),
 ('OB-401','comum',null,'Estação Pedro II'), ('OB-402','comum',null,'Estação Pedro II'), ('OB-403','eletrica',71,'Estação Pedro II'),
 ('OB-501','comum',null,'Mercado Municipal'), ('OB-502','eletrica',96,'Mercado Municipal'), ('OB-503','eletrica',58,'Mercado Municipal'),
 ('OB-601','comum',null,'Praça da Sé'), ('OB-602','comum',null,'Praça da Sé'), ('OB-603','eletrica',88,'Praça da Sé'),
 ('OB-701','comum',null,'Estação da Luz'), ('OB-702','eletrica',90,'Estação da Luz')
) as v(codigo, tipo, bateria, estacao)
join public.estacoes e on e.nome = v.estacao;

-- =========================================================
-- ADMINISTRAÇÃO: liberar bikes em manutenção (migração aplicada em 06/12/2026)
-- =========================================================

-- Campo admin no perfil (padrão: falso)
alter table public.perfis add column admin boolean not null default false;

-- O usuário só pode alterar nome e telefone do próprio perfil.
-- Sem permissão de UPDATE na coluna "admin", nem uma chamada manual à API consegue mudá-la.
revoke update on public.perfis from authenticated;
grant update (nome, telefone) on public.perfis to authenticated;

-- Registro da liberação: quando e por quem o problema foi resolvido
alter table public.problemas
  add column resolvido_em timestamptz,
  add column resolvido_por uuid references auth.users(id) on delete set null;
create index problemas_resolvido_por_idx on public.problemas(resolvido_por);

-- Confere no banco se quem chama é admin (identidade do token: auth.uid())
create function privado.eh_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select p.admin from public.perfis p where p.id = auth.uid()), false);
$$;
revoke execute on function privado.eh_admin() from public, anon, authenticated;

-- Lista bikes em manutenção com os problemas ainda não resolvidos (somente admin)
create function privado.listar_manutencao()
returns table (codigo text, tipo text, estacao text, problemas jsonb)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if auth.uid() is null then raise exception 'Faça login.'; end if;
  if not privado.eh_admin() then raise exception 'Apenas administradores podem ver as bikes em manutenção.'; end if;
  return query
    select b.codigo, b.tipo, e.nome,
      coalesce((select jsonb_agg(jsonb_build_object('descricao', pr.descricao, 'criado_em', pr.criado_em) order by pr.criado_em)
                from public.problemas pr where pr.bike_id = b.id and pr.resolvido_em is null), '[]'::jsonb)
    from public.bikes b
    left join public.estacoes e on e.id = b.estacao_id
    where b.status = 'manutencao'
    order by b.codigo;
end; $$;

-- RN08: libera uma bike em manutenção (somente admin)
create function privado.liberar_bike(p_codigo text)
returns table (codigo text, status text, estacao text, problemas_resolvidos int)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
  v_bike public.bikes;
  v_resolvidos int;
begin
  if v_uid is null then raise exception 'Faça login.'; end if;
  if not privado.eh_admin() then raise exception 'Apenas administradores podem liberar bikes.'; end if;

  select * into v_bike from public.bikes b where b.codigo = upper(trim(p_codigo)) for update;
  if not found then raise exception 'Bike não encontrada.'; end if;
  if v_bike.status <> 'manutencao' then raise exception 'Esta bike não está em manutenção.'; end if;
  if v_bike.estacao_id is null then raise exception 'Esta bike não está em nenhuma estação.'; end if;

  update public.bikes set status = 'livre' where id = v_bike.id;
  update public.problemas set resolvido_em = now(), resolvido_por = v_uid
    where bike_id = v_bike.id and resolvido_em is null;
  get diagnostics v_resolvidos = row_count;

  return query
    select v_bike.codigo, 'livre'::text, (select e.nome from public.estacoes e where e.id = v_bike.estacao_id), v_resolvidos;
end; $$;

revoke execute on function privado.listar_manutencao() from public, anon;
revoke execute on function privado.liberar_bike(text) from public, anon;
grant execute on function privado.listar_manutencao() to authenticated;
grant execute on function privado.liberar_bike(text) to authenticated;

-- Portas de entrada na API (SECURITY INVOKER)
create function public.listar_manutencao()
returns table (codigo text, tipo text, estacao text, problemas jsonb)
language sql security invoker set search_path = '' as $$
  select * from privado.listar_manutencao();
$$;
create function public.liberar_bike(p_codigo text)
returns table (codigo text, status text, estacao text, problemas_resolvidos int)
language sql security invoker set search_path = '' as $$
  select * from privado.liberar_bike(p_codigo);
$$;
revoke execute on function public.listar_manutencao() from public, anon;
revoke execute on function public.liberar_bike(text) from public, anon;
grant execute on function public.listar_manutencao() to authenticated;
grant execute on function public.liberar_bike(text) to authenticated;

-- Promoção de uma conta a admin: feita SOMENTE pelo dono do projeto, no SQL Editor.
-- NÃO é executada por este arquivo. Troque o placeholder pelo UID da sua conta:
--   update public.perfis set admin = true where id = 'COLE_AQUI_O_UID_DA_SUA_CONTA';
