# UPZONE

Site oficial UPZONE preservando a base React + Vite, Cloudflare Pages Functions e D1. A expansão acrescenta loja com carrinho, pedidos manuais, comprovantes no R2, contas de clientes, OAuth, VIPs, cupons, tickets, painel operacional e sincronização com Discord.

## O que existe no projeto

### Base preservada
- Páginas públicas: Início, Mapa, Loja, Notícias, detalhe de notícia, Equipe, Discord e 404.
- Painel original `/admin`: dashboard, produtos, notícias, equipe, imagens, site e links.
- Login de proprietário continua usando `ADMIN_USER`, `ADMIN_PASSWORD` e `JWT_SECRET` e mantém o cookie administrativo original.
- Banco D1 original: `content`, `views`, `login_attempts`. A migração nova não apaga nem substitui essas tabelas.

### Recursos adicionados
- Contas de clientes, login por e-mail/senha e OAuth Discord/Google.
- Confirmação de endereço, reenvio de confirmação, redefinição de senha usando Resend.
- Área do cliente com perfil, pedidos, benefícios VIP e tickets.
- Carrinho, criação de pedidos, cupom, pagamento manual, upload de comprovante e aprovação/reprovação administrativa.
- VIP com duração, extensão na renovação, concessão/revogação e tentativa de atribuir/remover cargo no Discord.
- Cupons percentuais/fixos, mínimo de compra, limite de usos, início, expiração e ativação.
- Tickets no site com canal privado no Discord quando a conta do cliente está vinculada. Respostas pelo site são enviadas ao canal; a equipe também pode usar `/ticket responder` e `/ticket fechar` no canal para atualizar a conversa do site.
- Contas administrativas adicionais com nome, cor, emoji, avatar e permissões por recurso. A conta proprietária original não é substituída.
- Termos, privacidade, regras, instruções de pagamento e atividades administrativas.
- Upload de imagens para R2 a partir do painel. Os comprovantes usam prefixo privado `proofs/` e as imagens públicas usam `assets/`.
- Comandos Discord `/comprar` e `/pedido` (interações verificadas pela chave pública da aplicação).

## Requisitos

- Node.js 20 recomendado.
- Conta Cloudflare Pages + D1.
- Para ativar recursos externos: aplicação/bot Discord, OAuth Google, Resend e bucket Cloudflare R2.

## Instalação local

```bash
npm install
cp .dev.vars.example .dev.vars
```

Preencha pelo menos `ADMIN_USER`, `ADMIN_PASSWORD` e `JWT_SECRET` para o painel. O arquivo `.dev.vars` é ignorado pelo Git.

A base do D1 é criada a partir do schema original somente na primeira implantação:

```bash
npm run db:local
```

Depois aplique a expansão incremental:

```bash
npm run db:migrate:local
```

Para executar site e Pages Functions localmente, use os modos de desenvolvimento já existentes:

```bash
# terminal 1: compila e serve Pages Functions + D1
npm run dev:api
# terminal 2: servidor Vite
npm run dev:full
```

A API roda em `http://localhost:8788`; o frontend Vite usa `http://localhost:5173`. O ambiente Pages local precisa das credenciais e do D1 local migrado.

## Migração D1 em produção

**Não execute novamente `schema.sql` sobre uma instalação já existente como substituto da migração.** O `schema.sql` original permanece como instalação inicial. Para uma instalação existente, preserve o banco e aplique apenas:

```bash
npm run db:migrate:remote
```

O arquivo `migrations/0001_upzone_platform.sql` usa `CREATE TABLE IF NOT EXISTS`, índices e adições incrementais. Ele cria as novas tabelas de clientes, tokens, pedidos, itens, cupons, VIPs, tickets, contas administrativas, logs, links temporários de compra do Discord e estados OAuth. Não há `DROP TABLE`, `DELETE` de conteúdo ou recriação do banco.

Antes de aplicar em produção, exporte um backup do D1 no painel Cloudflare ou com `wrangler d1 export` e confirme que o `database_id` em `wrangler.toml` é o banco correto.

## Secrets do projeto Cloudflare Pages

Configure em **Workers & Pages → projeto UPZONE → Settings → Variables and Secrets → Production**. Use Secrets para todos os valores confidenciais.

| Nome | Obrigatório para | Descrição |
|---|---|---|
| `ADMIN_USER` | Login proprietário | Usuário da conta administrativa original |
| `ADMIN_PASSWORD` | Login proprietário | Senha da conta proprietária original |
| `JWT_SECRET` | Sessões | Segredo aleatório forte, 32+ bytes |
| `APP_URL` | OAuth, links e e-mail | URL canônica do site, sem barra final |
| `DISCORD_CLIENT_ID` | Login Discord | ID da aplicação OAuth Discord |
| `DISCORD_CLIENT_SECRET` | Login Discord | Secret OAuth Discord |
| `DISCORD_BOT_TOKEN` | Cargos, tickets e bot | Token do bot; nunca coloque no frontend |
| `DISCORD_PUBLIC_KEY` | Interactions | Public Key da aplicação no Developer Portal |
| `DISCORD_GUILD_ID` | Cargos e canais | ID do servidor Discord |
| `DISCORD_TICKET_CATEGORY_ID` | Tickets Discord | Categoria privada onde serão criados os canais |
| `DISCORD_SUPPORT_ROLE_ID` | Permissão de leitura dos tickets | Cargo da equipe que deve ver os tickets |
| `DISCORD_VIP_ROLE_DEFAULT` | Cargos VIP | Cargo padrão, se o produto não tiver `discordRoleId` |
| `GOOGLE_CLIENT_ID` | Login Google | OAuth Client ID |
| `GOOGLE_CLIENT_SECRET` | Login Google | OAuth Client Secret |
| `RESEND_API_KEY` | Verificação e recuperação de e-mail | API key Resend |
| `EMAIL_FROM` | Verificação e recuperação de e-mail | Remetente em domínio validado no Resend |
| `CRON_SECRET` | Expiração automática VIP | Segredo independente para o Worker agendado |
| `R2_PUBLIC_BASE_URL` | Imagens públicas (opcional) | Domínio público do bucket; se vazio, a API serve `/api/media/...` |

O `DB` já está indicado em `wrangler.toml`. Para R2, crie um bucket e vincule o binding com o nome **`R2_BUCKET`** nas configurações do projeto Pages. Não exponha o bucket de comprovantes diretamente: o código separa comprovantes (`proofs/`) e imagens públicas (`assets/`) e valida acesso aos comprovantes pela API.

## OAuth Discord e Google

No portal de desenvolvedores, cadastre exatamente estes Redirect URIs:

- Discord: `https://SEU-DOMINIO/api/oauth/discord/callback`
- Google: `https://SEU-DOMINIO/api/oauth/google/callback`

Para ambiente local, registre também `http://localhost:8788/api/oauth/discord/callback` e `http://localhost:8788/api/oauth/google/callback` no provedor, quando permitido. Configure os client IDs/secrets no ambiente local e de produção.

O Discord OAuth pede `identify email`; o Google usa `openid email profile`. A API só aceita e-mail verificado pelo provedor.

## Bot Discord e comandos de compra

1. Crie/adicione o bot ao servidor, habilite as permissões de gerenciamento de cargos e canais e dê ao bot uma posição de cargo superior aos cargos VIP.
2. Configure os secrets `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_PUBLIC_KEY` e demais IDs.
3. No Developer Portal, configure **Interactions Endpoint URL** para `https://SEU-DOMINIO/api/discord/interactions`.
4. Registre `/comprar` e `/pedido` com os comandos abaixo. `DISCORD_COMMAND_PRODUCTS` usa o formato `Nome exibido:id-do-produto`:

```bash
DISCORD_BOT_TOKEN=... DISCORD_APPLICATION_ID=... DISCORD_GUILD_ID=... DISCORD_COMMAND_PRODUCTS="VIP Basic:vip-basic,VIP Elite:vip-elite" npm run discord:commands
```

O endpoint valida a assinatura Ed25519 do Discord. `/comprar` devolve um link temporário, de uso único e associado ao ID Discord que originou a interação; a conclusão do pedido ocorre no site, com conta autenticada e comprovante manual. `/ticket responder` registra a resposta da equipe no histórico do site e a publica no canal; `/ticket fechar` fecha o ticket e remove a permissão de envio de mensagens do cliente. Ambos exigem que o autor tenha o cargo `DISCORD_SUPPORT_ROLE_ID` configurado.

Para tickets sincronizados, configure categoria e cargo de suporte. O cliente precisa ter sua conta vinculada ao Discord (login Discord) para o canal privado receber a permissão do usuário.

## Resend

1. Crie uma conta Resend e valide o domínio de envio.
2. Crie uma API Key e configure `RESEND_API_KEY`.
3. Configure `EMAIL_FROM`, por exemplo `UPZONE <no-reply@seudominio.com>`.
4. Configure `APP_URL` com o domínio HTTPS de produção.

Sem Resend configurado, cadastro e alteração de senha são persistidos, mas e-mails de verificação/recuperação não são enviados; a autenticação por e-mail permanece bloqueada até verificação.

## Cloudflare R2

1. Crie um bucket (ex.: `upzone-assets`).
2. No projeto Pages, adicione o binding R2 **`R2_BUCKET`** para esse bucket.
3. Opcionalmente configure `R2_PUBLIC_BASE_URL` com um domínio público do bucket. Sem essa variável, imagens sob `assets/` são servidas pela rota pública controlada `/api/media/...`.
4. Comprovantes ficam em `proofs/` e só são entregues ao cliente dono do pedido ou a um administrador com `manage_orders`.

Sem R2, o site aceita a criação do pedido, mas o envio de comprovante e upload de imagens retorna erro explícito de configuração.

## Pagamento manual e catálogo

No painel original `/admin/produtos`, configure cada produto com:
- `Preço exibido`, por exemplo `R$ 19,90`.
- `Preço numérico (R$)`, por exemplo `19.90`. Este campo é necessário para pedidos reais.
- `Duração VIP em dias` (ex.: 30 ou 365).
- `ID do cargo Discord` (opcional).

Em `/admin/gestao → Loja e termos`, escreva as instruções de Pix/transferência que serão exibidas após a criação do pedido, além de termos, privacidade e regras. O sistema não cria cobrança PIX, não consulta banco e não finge confirmação: o pedido fica pendente até um administrador revisar o comprovante e aprovar.

## Expiração automática dos VIPs

A API reconcilia VIPs vencidos quando o cliente consulta sua conta e quando a administração abre o painel de VIPs. Para expiração recorrente mesmo sem acessos, publique o Worker agendado separado:

1. Edite `wrangler.vip-cron.toml` com `APP_URL` real.
2. Configure `CRON_SECRET` como secret do Worker:
   `npx wrangler secret put CRON_SECRET --config wrangler.vip-cron.toml`
3. Publique com `npm run deploy:cron`.

O cron chama `/api/cron/vips` a cada 15 minutos usando bearer secret. Esse Worker usa a rota autenticada do projeto Pages; não precisa de uma segunda cópia do banco.

## Deploy

```bash
npm run build
npx wrangler pages deploy dist --project-name=upzone
```

No Pages, use `npm run build` e diretório de saída `dist`. Execute a migração D1 remota, cadastre bindings e secrets, e publique um novo deployment para ativar a configuração.

## Testes

- `npm run build`: compila o frontend.
- As rotas autenticadas e os fluxos D1 dependem de Cloudflare Pages Functions + D1 + secrets configurados; valide em Preview/produção após aplicar a migração.
- Não há credenciais reais do Discord, Google, Resend ou R2 neste repositório e nenhuma confirmação de pagamento é simulada.
