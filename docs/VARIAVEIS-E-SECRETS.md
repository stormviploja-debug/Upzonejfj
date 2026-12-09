# Variáveis e Secrets (UPZONE V2)

Onde configurar: **Cloudflare → Workers & Pages → seu projeto → Settings → Variables and Secrets** (ambiente *Production*; repita em *Preview* se usar).
Depois de alterar, faça um novo deploy (**Deployments → Retry deployment**). **Nenhuma chave vai dentro do ZIP nem do repositório.**

Tipo: **Secret** = valor escondido (use "Encrypt"/Secret). **Variável** = texto comum (não é segredo).

## Obrigatórias (já existiam)

| Nome | Tipo | Para que serve |
|---|---|---|
| `ADMIN_USER` | Secret | Login do proprietário (pode ser um e-mail). |
| `ADMIN_PASSWORD` | Secret | Senha do proprietário. Use uma senha longa e única. |
| `JWT_SECRET` | Secret | Assina a sessão do proprietário (32+ caracteres aleatórios). |

## Novas na V2 (login do painel por Discord/Google)

| Nome | Tipo | Para que serve |
|---|---|---|
| `OWNER_DISCORD_IDS` | Variável | Discord ID(s) do(s) proprietário(s) que entram pelo botão "Entrar com Discord" (vários separados por vírgula). |
| `OWNER_GOOGLE_EMAILS` | Variável | E-mail(s) Google do(s) proprietário(s) que entram pelo botão "Entrar com Google". O Google precisa ter verificado o e-mail. |

Administradores **secundários** não usam essas variáveis: o proprietário os cadastra em **Painel → Administradores**, informando o **Discord ID** e/ou o **e-mail do Google** de cada um.
Se `OWNER_*` ficar vazio, ninguém entra como proprietário por Discord/Google (continua valendo e-mail/usuário + senha).

## OAuth (você configura Client ID, Secret e Redirect — o código só lê estes nomes)

| Nome | Tipo | Observação |
|---|---|---|
| `DISCORD_CLIENT_ID` | Variável | Discord Developer Portal → OAuth2. |
| `DISCORD_CLIENT_SECRET` | **Secret** | Idem. |
| `GOOGLE_CLIENT_ID` | Variável | Google Cloud → Credenciais. |
| `GOOGLE_CLIENT_SECRET` | **Secret** | Idem. |

Redirect URI (o mesmo serve para clientes e para o painel — **não é preciso cadastrar outro**):

- `https://SEU-DOMINIO/api/auth/discord/callback`
- `https://SEU-DOMINIO/api/auth/google/callback`

Os botões só aparecem quando o `CLIENT_ID` e o `CLIENT_SECRET` do provedor existem. O endereço de retorno é montado a partir do domínio em que o site está rodando.

## Opcionais (já existiam)

| Nome | Tipo | Para que serve |
|---|---|---|
| `DISCORD_BOT_TOKEN` | **Secret** | Bot oficial da UPZONE: cargos VIP, avisos de pedidos/tickets e **envio da imagem do comprovante ao canal de vendas** (Painel → Configurações → Bot de vendas). O ID do canal fica no painel, não aqui. Permissões do bot no canal: Ver canal, Enviar mensagens e Anexar arquivos. |
| `DISCORD_GUILD_ID` | Variável | ID do servidor. |
| `DISCORD_ORDERS_CHANNEL_ID` | Variável | Canal de avisos de pedidos. |
| `DISCORD_TICKETS_CHANNEL_ID` | Variável | Canal de tickets. |
| `RESEND_API_KEY` | **Secret** | Envio de e-mails (confirmação/recuperação de senha). |
| `EMAIL_FROM` | Variável | Remetente, ex.: `UPZONE <no-reply@seu-dominio.com>`. |

## Bindings (não são variáveis; já estão no `wrangler.toml`)

| Binding | O que é |
|---|---|
| `DB` | Banco D1 `upzone-db` (o `database_id` existente foi mantido). |
| `UPLOADS` | Bucket R2 `upzone-uploads` (comprovantes e anexos privados). |

## Como conferir

Abra `https://SEU-DOMINIO/api/health`. Ele mostra, sem revelar segredos, se o banco responde, se as tabelas existem,
se a **migração 0003** foi aplicada (`migration_0003`) e quais integrações estão configuradas.
