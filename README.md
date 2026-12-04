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
│   └── aluguel.js    # alugar, cronômetro, devolver, pagar, histórico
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
- **Sem escrita direta:** bikes, estações e aluguéis só mudam pelas funções `iniciar_aluguel`, `finalizar_aluguel` e `reportar_problema`, que conferem as regras no banco.
- **Lógica no schema `privado`:** fica fora da API pública.
- **Só a chave pública no app:** a chave secreta do Supabase nunca é usada no navegador.
- **Cabeçalhos de segurança na Vercel:** CSP, HSTS, nosniff.
- **Dados do banco exibidos com `textContent`:** isso impede ataques de XSS.
- **Service Worker:** nunca guarda em cache as respostas do Supabase.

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

## Bikes para testar

Códigos de `OB-101` a `OB-104` (estação SENAI Roberto Simonsen), `OB-201` a `OB-205` (Estação Brás) e outros. Veja todas em `sql/banco.sql`.
