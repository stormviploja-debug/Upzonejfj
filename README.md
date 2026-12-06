# UPZONE

Site oficial da comunidade UPZONE: React + Vite + Tailwind CSS no front-end, Cloudflare Pages para hospedagem e Cloudflare Pages Functions (Workers) + D1 para a API e o painel administrativo.

## O que está incluído

- Páginas públicas: Início, Mapa, Loja, Notícias (com página de cada notícia), Equipe, Discord e página 404.
- Painel administrativo em `/admin`: login, dashboard, produtos, notícias, equipe, imagens, informações do site e links.
- API em `functions/api/[[path]].js` com login por cookie assinado, limite de tentativas, proteção CSRF e validação do conteúdo.
- Loja **sem pagamento falso**: cada produto tem um link de compra configurável. Sem link, o botão leva ao Discord. A rota `/api/checkout` existe apenas como ponto de extensão e responde 501.

## Estrutura

```
upzone/
├── functions/api/[[path]].js   API (Workers): conteúdo, login, estatísticas
├── public/                     favicon, _headers (segurança), _routes.json
├── src/
│   ├── components/{ui,layout,cards,admin}
│   ├── context/                ContentContext, AuthContext
│   ├── data/defaultContent.js  conteúdo inicial (usado se a API estiver desligada)
│   ├── lib/                    api, safeUrl, format, clean, usePageTitle
│   ├── pages/                  páginas públicas
│   └── pages/admin/            painel
├── schema.sql                  tabelas do D1
├── wrangler.toml               configuração Cloudflare (D1)
└── package.json
```

## 1. Instalar

Requisitos: Node.js 18 ou superior e Git.

```bash
npm install
```

## 2. Rodar localmente

### Só o site (mais rápido)

```bash
npm run dev
```

Abre em http://localhost:5173 com o conteúdo padrão. A API fica desligada e o painel mostra um aviso.

### Site + API + painel

1. Copie `.dev.vars.example` para `.dev.vars` e troque usuário, senha e `JWT_SECRET`.
2. Crie as tabelas no banco local: `npm run db:local`
3. Terminal 1: `npm run dev:api` (gera o build e sobe a API em http://localhost:8788)
4. Terminal 2: `npm run dev:full` e acesse http://localhost:5173/admin

Observação: o `dev:api` serve o build da pasta `dist`. As telas você edita no `dev:full`; a API só precisa ser reiniciada se mudar o código em `functions/`.

## 3. Subir para o GitHub

```bash
git init
git add .
git commit -m "UPZONE: versão inicial"
git branch -M main
git remote add origin https://github.com/SEU-USUARIO/upzone.git
git push -u origin main
```

Crie antes o repositório vazio em github.com/new. O `.gitignore` já impede o envio de `.dev.vars` e `node_modules`.

## 4. Publicar na Cloudflare Pages

### 4.1 Criar o banco D1

```bash
npx wrangler login
npx wrangler d1 create upzone-db
```

Copie o `database_id` exibido e cole em `wrangler.toml`, no lugar de `COLE-AQUI-O-ID-DO-D1`. Depois crie as tabelas no banco online:

```bash
npm run db:remote
```

Faça commit e push dessa alteração do `wrangler.toml`.

### 4.2 Criar o projeto Pages

1. No painel da Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**.
2. Escolha o repositório `upzone`.
3. Configure o build:
   - Framework preset: **Vite** (ou "None")
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Variável de ambiente: `NODE_VERSION` = `20`
4. Clique em **Save and Deploy**.

### 4.3 Definir as credenciais do painel (obrigatório)

No projeto Pages: **Settings → Variables and Secrets** (ambiente Production) e adicione como **Secret**:

| Nome | Valor |
|---|---|
| `ADMIN_USER` | usuário que você quiser |
| `ADMIN_PASSWORD` | senha longa e única |
| `JWT_SECRET` | texto aleatório com 32+ caracteres |

Gere o `JWT_SECRET` com: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

Faça um novo deploy (**Deployments → Retry deployment**) para as variáveis valerem. Depois acesse `https://SEU-PROJETO.pages.dev/admin`.

Se o seu `wrangler.toml` estiver no repositório, o binding do D1 vem dele. Se preferir configurar pelo painel, remova o bloco `[[d1_databases]]` e crie o binding em **Settings → Bindings → D1 database** com o nome `DB`.

### 4.4 Domínio próprio (opcional)

**Custom domains** no projeto Pages. O certificado HTTPS é automático.

## Como editar o conteúdo

Entre em `/admin` e use o menu: **Produtos**, **Notícias**, **Equipe**, **Imagens**, **Site** (textos) e **Links** (Discord, mapa, e-mail, redes). Cada alteração só vai ao ar quando você clica em **Salvar alterações**.

Antes de divulgar o site, configure em **Links** o convite real do Discord e, em **Produtos**, os preços e links de compra.

## Segurança

- Nenhum segredo fica no front-end. Usuário, senha e chave de sessão existem só como Secrets no servidor.
- Sessão em cookie `HttpOnly`, `SameSite=Strict` e `Secure` (em HTTPS), com validade de 8 horas.
- Comparação de credenciais em tempo constante e limite de 5 tentativas por IP a cada 15 minutos.
- Rotas que alteram dados exigem cabeçalho próprio e origem igual à do site (proteção CSRF).
- Links salvos pelo painel só aceitam `http`, `https`, `mailto` e caminhos internos.
- Cabeçalhos de segurança e CSP em `public/_headers`.
- Use uma senha forte. Se quiser uma camada extra, ative o Cloudflare Access na rota `/admin*`.

## Limites do plano gratuito

Valores de referência no momento da criação deste projeto; confirme na documentação da Cloudflare:

- Pages: arquivos estáticos sem limite de banda e 500 builds por mês.
- Functions (Workers): 100 mil requisições por dia no plano gratuito.
- D1: 5 milhões de leituras e 100 mil escritas por dia, 5 GB de armazenamento.

O site consulta a API uma vez por carga de página e registra uma visita por sessão, o que cabe com folga para uma comunidade pequena ou média.

## Próximos passos

- **Pagamentos**: implemente a criação de cobrança em `/api/checkout` (por exemplo, Mercado Pago, Stripe ou Pix) e receba a confirmação por webhook. Guarde as chaves como Secrets, nunca no front-end.
- **Upload de imagens**: hoje as imagens são links. Para enviar arquivos, use Cloudflare R2 (tem plano gratuito) com uma rota `/api/admin/upload`.
