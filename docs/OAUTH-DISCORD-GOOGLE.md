# Configurar Discord e Google OAuth (UPZONE V2)

Você mesmo cria as credenciais e cola nas variáveis da Cloudflare (ver `VARIAVEIS-E-SECRETS.md`). Substitua `SEU-DOMINIO` pelo endereço real do site (ex.: `loja.seudominio.com`, sempre `https://`). Se você usa também o endereço `*.pages.dev`, cadastre o redirect de cada endereço que for usar.

## Discord

1. Acesse <https://discord.com/developers/applications> → **New Application**.
2. Menu **OAuth2** → copie o **Client ID** e clique em **Reset Secret** para gerar o **Client Secret** (copie na hora; ele não aparece de novo).
3. Em **OAuth2 → Redirects → Add Redirect**, cole: `https://SEU-DOMINIO/api/auth/discord/callback` e salve.
4. Na Cloudflare: `DISCORD_CLIENT_ID` (variável) e `DISCORD_CLIENT_SECRET` (**Secret**).
5. Seu Discord ID (para `OWNER_DISCORD_IDS` ou para cadastrar um administrador): no Discord, **Configurações → Avançado → Modo desenvolvedor** ligado; clique no seu perfil → **Copiar ID do usuário** (só números).
6. Escopos usados: `identify email` (nome, avatar e e-mail verificado).

## Google

1. Acesse <https://console.cloud.google.com/> → crie ou escolha um projeto.
2. **APIs e serviços → Tela de permissão OAuth**: tipo *Externo*, informe nome do app e e-mail de suporte. Em escopos, os básicos (`openid`, `email`, `profile`) bastam. Para usar em produção, clique em **Publicar app** (em modo "Teste", só entram e-mails listados como usuários de teste).
3. **APIs e serviços → Credenciais → Criar credenciais → ID do cliente OAuth → Aplicativo da Web**.
4. Em **URIs de redirecionamento autorizados**, adicione: `https://SEU-DOMINIO/api/auth/google/callback`.
5. Copie o **ID do cliente** e a **Chave secreta do cliente**.
6. Na Cloudflare: `GOOGLE_CLIENT_ID` (variável) e `GOOGLE_CLIENT_SECRET` (**Secret**).

## Quem pode entrar no painel

O botão "Entrar com Discord/Google" na tela `/admin` **nunca cria administradores**. Entra apenas:

1. **Proprietário**: seu Discord ID em `OWNER_DISCORD_IDS` ou seu e-mail Google em `OWNER_GOOGLE_EMAILS`.
2. **Administrador secundário**: cadastrado em **Painel → Administradores** com o **Discord ID** e/ou o **e-mail do Google** (campos novos). No primeiro acesso pelo Google, o ID fixo da conta Google é gravado e passa a ser a referência; outra conta Google com o mesmo e-mail deixa de entrar.
3. Contas **bloqueadas** não entram. Clientes que entram na loja por Google/Discord **não** ganham acesso ao painel.
4. Toda tentativa (ok ou falha) fica registrada em **Logs**. Há limite de tentativas por IP.

O login por **e-mail (ou usuário) e senha** continua funcionando para todos.

## Testar

1. `https://SEU-DOMINIO/api/health` → em `integrations`, `discord_oauth` / `google_oauth` = `true`.
2. `https://SEU-DOMINIO/admin` → devem aparecer os botões. Entre com a conta autorizada.
3. Mensagem "Esta conta não está autorizada…" = a conta não está em `OWNER_*` nem vinculada a um administrador.
4. `redirect_uri_mismatch` (Google) ou "Invalid OAuth2 redirect_uri" (Discord) = o redirect cadastrado não é idêntico ao do site (confira `https`, domínio e o caminho `/api/auth/.../callback`, sem barra no final).
