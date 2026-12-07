# OrbeBike — Aplicativo de aluguel de bikes (PWA)

Aplicativo web progressivo (PWA) para alugar bikes pelo celular: o usuário encontra uma estação no mapa, desbloqueia a bike pelo código, pedala, devolve em qualquer estação e paga por minuto (pagamento simulado).

Projeto acadêmico — SENAI · Autor: Miguel

## Tecnologias

| Parte | Tecnologia |
| --- | --- |
| Telas | HTML5, CSS3 e JavaScript puro (módulos ES6) |
| Mapa | MapLibre GL JS + OpenFreeMap (mapa vetorial, sem chave de API) |
| Login e banco de dados | Supabase (Auth + PostgreSQL com RLS) |
| PWA | `manifest.json` + Service Worker (`sw.js`) |
| Hospedagem | Vercel |

As bibliotecas (MapLibre, Supabase e as fontes) ficam na pasta `vendor/`, então o app não depende de outros sites para abrir e funciona offline.

## Estrutura de pastas

```
orbebike/
├── index.html        # página única com todas as telas
├── manifest.json     # nome, ícones e cores (permite instalar)
├── sw.js             # Service Worker (cache offline)
├── vercel.json       # cabeçalhos de segurança para a Vercel
├── css/style.css     # visual do app
├── js/
│   ├── app.js        # troca de telas, login e PWA
│   ├── supabase.js   # conexão com o banco (chave pública)
│   ├── util.js       # funções de apoio (moeda, tempo, avisos)
│   ├── auth.js       # cadastro, login, perfil, sair
│   ├── mapa.js       # mapa, estações e bikes
│   ├── aluguel.js    # alugar, cronômetro, devolver, pagar, histórico
│   └── admin.js      # administração: liberar bikes em manutenção
├── sql/banco.sql     # tabelas, regras e dados do banco (documentação)
├── icons/            # ícones do app
└── vendor/           # bibliotecas e fontes locais
```

## Como rodar no computador (VS Code)

1. Abra a pasta `C:\orbebike` no VS Code.
2. Instale a extensão **Live Server** (Ritwick Dey).
3. Clique com o botão direito em `index.html` → **Open with Live Server**.
4. O app abre em `http://127.0.0.1:5500`.

O app precisa ser aberto por um servidor (Live Server ou Vercel). Se você der dois cliques no `index.html`, ele não funciona, porque os módulos JavaScript e o Service Worker não rodam em `file://`.

## Como publicar na Vercel

1. Crie um repositório no GitHub e envie a pasta (no VS Code: aba **Source Control** → *Publish to GitHub*).
2. Em [vercel.com](https://vercel.com), entre com o GitHub → **Add New → Project** → escolha o repositório.
3. Framework Preset: **Other**. Não precisa de comando de build. Clique em **Deploy**.
4. Depois, no Supabase: **Authentication → URL Configuration → Site URL** = o link da Vercel (ex.: `https://orbebike.vercel.app`).

## Como usar no celular

### O que é obrigatório

| Requisito | Por quê |
| --- | --- |
| Link **HTTPS** (Vercel) | Instalar o app, abrir offline e usar a localização só funcionam em HTTPS (ou em `localhost` no próprio computador) |
| Internet no celular | Login, estações e aluguéis vêm do Supabase |
| Supabase com o link da Vercel cadastrado | Sem isso, links de e-mail (confirmação de conta) apontam para o endereço errado |
| Chrome (Android) ou Safari (iPhone) atualizados | Navegadores com suporte a PWA |

### Opção A — Publicar na Vercel pelo terminal do VS Code (mais rápida)

Precisa do Node.js instalado (teste no terminal com `node -v`; se não tiver, instale a versão LTS em nodejs.org).

```bash
cd C:\orbebike
npx vercel login        # entra com GitHub, Google ou e-mail
npx vercel              # primeira publicação: responda Enter às perguntas
npx vercel --prod       # publica a versão oficial e mostra o link
```

Nas perguntas do `npx vercel`: *Set up and deploy?* **Y** · *Which scope?* sua conta · *Link to existing project?* **N** · *Project name?* `orbebike` · *In which directory is your code located?* `./` · *Want to modify these settings?* **N**.

### Opção B — Publicar pelo GitHub + site da Vercel

1. VS Code → aba **Source Control** → **Publish to GitHub** (repositório público ou privado).
2. vercel.com → **Add New → Project** → importe o repositório → Framework Preset **Other** → **Deploy**.
3. A cada `git push`, a Vercel publica de novo sozinha.

### Depois de publicar: configurar o Supabase

Painel do Supabase → projeto **orbebike** → **Authentication → URL Configuration**:

- **Site URL:** o link da Vercel (ex.: `https://orbebike.vercel.app`).
- **Redirect URLs:** adicione o link da Vercel e `http://127.0.0.1:5500`.

Para a demonstração, em **Authentication → Sign In / Providers → Email**, desligue **Confirm email**: a conta funciona na hora, sem precisar abrir o e-mail.

### Instalar no celular

- **Android (Chrome):** abra o link → menu **⋮** → **Instalar app** (ou **Adicionar à tela inicial**). O botão "Instalar o app no celular" da tela inicial também aparece quando o Chrome permite.
- **iPhone (Safari):** abra o link → botão **Compartilhar** → **Adicionar à Tela de Início**. (No iPhone o botão do app não aparece; a Apple não permite.)

### Plano B — sem publicar (mesma rede Wi-Fi)

1. Inicie o Live Server no computador.
2. No terminal, rode `ipconfig` e anote o **Endereço IPv4** (ex.: `192.168.0.15`).
3. No celular, conectado ao mesmo Wi-Fi, abra `http://192.168.0.15:5500`. Se o Windows perguntar sobre o firewall, permita em redes privadas.

Assim o app abre e funciona (login, mapa, aluguel), mas **não instala, não abre offline e não usa a localização**, porque o endereço não é HTTPS.

## Segurança

- **RLS ativo em todas as tabelas:** cada usuário só vê os próprios aluguéis, perfil e problemas.
- **Sem escrita direta:** bikes, estações e aluguéis só mudam pelas funções `iniciar_aluguel`, `finalizar_aluguel`, `reportar_problema` e `liberar_bike`, que conferem as regras no banco.
- **Perfil:** o usuário só pode alterar `nome` e `telefone`; o campo `admin` não pode ser alterado pelo app nem pela API.
- **Lógica no schema `privado`:** fica fora da API pública.
- **Só a chave pública no app:** a chave secreta do Supabase nunca é usada no navegador.
- **Cabeçalhos de segurança na Vercel:** CSP, HSTS, nosniff.
- **Dados do banco exibidos com `textContent`:** isso impede ataques de XSS.
- **Service Worker:** nunca guarda em cache as respostas do Supabase.

## Administração (liberar bikes em manutenção)

Quando um usuário reporta um problema, a bike vai para **manutenção** ao ser devolvida (RN07) e some do mapa. Quem é **administrador** vê, no **Perfil**, a seção **Administração**: a lista de bikes em manutenção com os problemas reportados e um botão **Liberar**.

### Como funciona a segurança

| Proteção | Onde fica |
| --- | --- |
| Campo `admin` no perfil (padrão `false`) | Tabela `perfis` |
| Usuário só tem permissão de alterar `nome` e `telefone`: uma tentativa de mudar `admin` pela API dá `permission denied` | Permissão por coluna no banco |
| Cadastro com `admin: true` nos dados enviados é ignorado (o perfil nasce com `admin = false`) | Gatilho `privado.criar_perfil` |
| `listar_manutencao` e `liberar_bike` conferem no banco se `auth.uid()` (o usuário do token) é admin; senão, recusam | Funções em `privado`, chamadas pela API |
| Visitante sem login não pode chamar as funções | Permissões (`anon` sem `EXECUTE`) |
| A liberação registra `resolvido_em` e `resolvido_por` nos problemas da bike | Tabela `problemas` |

Esconder a seção na tela é só conforto visual: **quem decide é o banco**.

### Tornar a sua conta administradora (uma vez, no Supabase)

A promoção é feita **só no banco**, pelo dono do projeto. Não existe botão no app para isso.

1. Descubra o ID (UID) da sua conta: painel do Supabase → projeto **orbebike** → **Authentication → Users** → procure o seu e-mail → copie o **UID**. Ou, no **SQL Editor**:

   ```sql
   select id, email from auth.users where email = 'SEU_EMAIL_AQUI';
   ```

2. Confira que o e-mail é mesmo o seu e rode, no **SQL Editor**, trocando o placeholder pelo UID:

   ```sql
   update public.perfis set admin = true
   where id = 'COLE_AQUI_O_UID_DA_SUA_CONTA';

   -- conferência: deve aparecer só a sua conta
   select id, nome, admin from public.perfis where admin;
   ```

3. No app, saia e entre de novo (ou recarregue) e abra **Perfil**: a seção **Administração** aparece.

Para remover o acesso: `update public.perfis set admin = false where id = '...';`

### Como usar

1. **Perfil → Administração**: aparecem as bikes em manutenção, a estação onde estão e os problemas reportados.
2. Clique em **Liberar** na bike consertada. Ela volta a **livre** na mesma estação, os problemas ficam registrados como resolvidos e a lista é atualizada.
3. Se algo der errado (ex.: a bike já foi liberada), a mensagem aparece em vermelho abaixo da lista.

## Regras de negócio

| Regra | Descrição |
| --- | --- |
| RN01 | Um aluguel ativo por usuário |
| RN02 | Só bikes "livres" podem ser alugadas |
| RN03 | Comum R$ 0,25/min · Elétrica R$ 0,50/min |
| RN04 | Valor mínimo R$ 2,00 |
| RN05 | Devolução só em estação com vaga |
| RN06 | Ao devolver, a bike volta a "livre" na nova estação |
| RN07 | Bike com problema reportado vai para "manutenção" |
| RN08 | Só um administrador pode liberar uma bike em manutenção; a liberação marca os problemas da bike como resolvidos (quando e por quem) |

## Bikes para testar

Códigos de `OB-101` a `OB-104` (estação SENAI Roberto Simonsen), `OB-201` a `OB-205` (Estação Brás) e outros. Veja todas em `sql/banco.sql`.
