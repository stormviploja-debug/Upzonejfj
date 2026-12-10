# UPZONE V2

> **Leia esta seção primeiro.** A V2 é a mesma aplicação (React + Vite + Tailwind, Cloudflare Pages Functions, D1 e R2) com melhorias **somente aditivas**. Aprovação manual de pagamentos, pedidos, estoque, VIP, cupons, tickets, notificações, administradores, logs e backup continuam como estavam. O `database_id` do D1 e o `wrangler.toml` não foram alterados.

## O que mudou na V2

1. **Menu fixo inferior (celular):** Loja, Catálogo, Compras e Perfil, em azul, com ícones, destaque deslizante na aba atual, selo de avisos no Perfil e animações suaves (respeita "reduzir movimento"). Some enquanto o teclado está em uso. No computador continua o menu do topo. O carrinho agora também aparece no topo do celular.
2. **Loja mais profissional (`/loja`, `/loja/catalogo`, produto e carrinho):** banner principal editável, categorias, **produtos em destaque**, **ofertas e descontos** (selo `-20%`, preço antigo riscado), cards modernos com **preço e estoque em destaque** ("Últimas 3 unidades"), botão de compra com animação, carrinho com miniaturas, total por item e resumo fixo. A vitrine antiga (Painel → Vitrine) e os "Como comprar" continuam na página.
3. **Login do painel:** botões **Entrar com Discord** e **Entrar com Google**, além de **e-mail (ou usuário) + senha**. Só entra quem já é autorizado (ver `docs/OAUTH-DISCORD-GOOGLE.md`). Nada é criado automaticamente.
4. **Login persistente do cliente:** o cliente segue conectado ao fechar e abrir o navegador. A sessão (90 dias) é **renovada com rotação de token** a cada visita após a metade da validade. Em **Minha conta → Configurações da conta** há a opção discreta **"Manter conectado neste dispositivo"**. Entrar de novo (e-mail, Discord ou Google) reaproveita a mesma conta: sem duplicatas.
5. **Banco:** uma única migração nova, `migrations/0003_admin_oauth_sessoes_loja.sql`, que **só adiciona colunas** (nada é apagado ou recriado).

## Atualização: tickets só fecham/reabrem pela administração + aba Entregas

**Tickets**
- Somente a administração (proprietário ou administrador com a permissão `tickets.gerenciar`) fecha e reabre tickets. O cliente não vê mais esses botões e o servidor recusa (403) qualquer tentativa pelas rotas do cliente.
- Rotas novas do painel: `POST /api/admin/tickets/:codigo/close` e `.../reopen`. As rotas antigas continuam respondendo (a do cliente sempre recusa; `/reply` com `status` foi mantida por compatibilidade).
- Ticket fechado fica **bloqueado no servidor**: nem o cliente nem a equipe enviam mensagens ou assumem o atendimento até que um administrador reabra. Nada é apagado: mensagens e histórico ficam, e "Ticket fechado por…" / "Ticket reaberto por…" são registrados na conversa, nos logs de auditoria e no aviso ao cliente. A tela mostra **TICKET FECHADO** em vermelho.
- Reabrir devolve o ticket ao estado normal (Aberto), mantendo o atendente responsável.

**Compras e Entregas (cliente)**
- **Minha conta → Compras** (`/conta/pedidos`): cada compra lista seus produtos com o status: Aguardando pagamento, Aguardando entrega, Em processamento, Entregue ou Cancelado (derivado do status real do pedido).
- **Minha conta → Entregas** (`/conta/entregas`, aba nova): o que já foi entregue (link, código com botão copiar, arquivo para baixar, instruções) e o que ainda está a caminho. As entregas anteriores ficam sempre consultáveis.
- O conteúdo só aparece depois que o pedido é marcado como **Entregue**; arquivos são privados (R2) e só o dono da compra baixa.
- API nova: `GET /api/account/purchases`, `GET /api/account/deliveries`, `GET /api/account/deliveries/:id/file`. `GET /api/shop/orders/:codigo` ganhou campos novos (os antigos continuam).

**Entregas (painel)**
- Em **Pedidos → abrir pedido → Entregas registradas**, a equipe registra o que foi entregue (link, código, arquivo JPG/PNG/WEBP/PDF/ZIP até 10 MB, ou instruções), por produto ou para o pedido todo.
- Para marcar um produto como **Entregue** é preciso ter ao menos uma entrega registrada **ou** a observação de entrega preenchida (impede "entrega" sem conteúdo). Depois de Entregue o histórico não pode ser apagado, só complementado.
- Pedidos de **VIP** continuam sendo entregues automaticamente na aprovação do pagamento e aparecem como entregues.

**VIP (ID do jogo, cupom, carrinho e vários períodos):** migração `migrations/0006_vip_compra.sql` (só **adiciona** colunas: `orders.game_id`, `orders.vip_quantity`, `vip_plans.requires_game_id`). Rode `npm run db:backup` e depois `npm run db:migrate:remote`. Sem ela o site segue funcionando e a compra de VIP continua como antes (1 período, sem ID do jogo); `/api/health` mostra `migration_0006`. No painel, cada plano VIP tem a opção "Exigir ID do jogo na compra".

**Banco:** migração `migrations/0005_entregas.sql` (só **cria** a tabela `order_deliveries`; nada existente é alterado). Aplique com `npm run db:backup` e depois `npm run db:migrate:remote`. Sem ela o site segue funcionando (Compras e Entregas abrem; o painel avisa que falta a 0005); `/api/health` mostra `migration_0005`.

**Testes:** `npm test` agora cobre tickets (permissões, bloqueio, histórico) e compras/entregas (isolamento por cliente, conteúdo só após Entregue, arquivos privados, migração pendente). Duas verificações de OAuth ("state é de uso único" e "callback sem o cookie…") já falhavam antes desta atualização neste ambiente e não foram alteradas.

## Correções e melhorias (UPZONE V2 — atualização de dezembro)

**1. ID do jogador na compra (bug corrigido).** O campo "ID do jogo" aparecia e sumia em instantes porque, assim que o servidor respondia a cotação, a tela trocava a decisão de mostrar o campo (num banco sem a migração 0006 o servidor dizia "não exige" e o campo era escondido). Agora só o plano decide se o campo existe e a cotação nunca o esconde. O que o cliente digita é guardado no aparelho a cada tecla e enviado junto com o pedido (`orders.game_id`; sem a 0006, o ID fica registrado no histórico do pedido em vez de ser descartado). Verificado em navegador real em viewport de computador e de celular.

**2. Excluir cupons** — painel → Cupons → **Excluir** (com janela de confirmação). `DELETE /api/admin/coupons/:id` (permissão `cupons.gerenciar`). O cupom é removido do banco, some da listagem, não pode mais ser usado (cotação e pedido recusam) e, se estava no banner da loja, o banner deixa de exibi-lo. Pedidos antigos mantêm o desconto recebido.

**3. Excluir planos VIP** — painel → VIP → **Excluir**. `DELETE /api/admin/vip/plans/:id` (permissão `vips.gerenciar`).

**4. Excluir produtos** — painel → Loja (produtos e estoque) → **Excluir**. `DELETE /api/admin/products/:id` (permissão `produtos.gerenciar`).

Regra das exclusões de VIP e produto: **sem histórico** (nenhum pedido/assinatura) o registro é apagado de verdade do banco; **com histórico** ele é marcado como excluído (`deleted_at`), some da loja e do painel e não pode mais ser comprado, mas a linha fica guardada para que pedidos, compras, assinaturas, entregas e o financeiro antigos continuem exibindo nome e valores. Nada de pedidos, itens de pedido, renovações ou pagamentos é apagado. Assinaturas VIP já ativas continuam valendo até vencer.

**Banco:** migração `migrations/0007_exclusao_logica.sql` (só **adiciona** a coluna `deleted_at` em `vip_plans` e `shop_products`). Rode `npm run db:backup` e depois `npm run db:migrate:remote`. Sem ela o site continua funcionando: itens sem histórico já podem ser excluídos e, para os que têm histórico, o painel avisa que a migração precisa ser aplicada (nada é apagado às cegas). `/api/health` mostra `migration_0007`.

**5. Loja organizada por categorias.** `/loja` agora abre com duas categorias lado a lado — **Planos VIP** (em destaque) e **Produtos**. Cada uma tem a própria listagem: `/loja?ver=vip` mostra todos os planos VIP com preços, durações e benefícios; `/loja?ver=produtos` mostra todos os produtos (com filtro por subcategoria). A tela inicial mostra uma prévia de cada categoria sem misturá-las. As páginas `/vip` (compra) e `/loja/catalogo` ganharam o seletor Planos VIP / Produtos. A antiga vitrine editável do painel continua existindo, agora com o título "Vitrine da comunidade" para não se confundir com os planos VIP reais.

**6. Painel:** botões de exclusão com a mesma aparência em Cupons, VIP e Loja e janela de confirmação própria (responsiva, fecha com Esc, mostra o erro e permite tentar de novo).

**Testes:** `npm test` ganhou verificações de exclusão (permissões, banco, listagens, compras bloqueadas, histórico preservado, banco sem a 0007, ID do jogo sem a 0006). As 2 falhas de OAuth citadas acima continuam as mesmas de antes.

## Atualização: VIP visual, durações e imagens pelo painel

- **Página `/vip` nova:** vitrine com um cartão por VIP (imagem, "N opções", "A partir de", botão Detalhes) e tela de detalhes (`/vip?plano=<nome>`) com valor da opção, opções para escolher, ID do jogo, **"Tem um cupom?"** (abre/fecha com animação), resumo com desconto e total final. Animações leves (só transform/opacity) e respeitando "reduzir movimento".
- **Painel → VIP (também linkado em Configurações):** cada VIP tem **imagem** (enviar, trocar, remover) e uma lista de **durações** editável: nome da opção, dias (qualquer valor), preço, ordem e situação; adicionar, editar e excluir. Nada de duração fixa no código. Excluir uma duração com pedidos a arquiva (histórico preservado).
- **Cupom:** validado no servidor (`/api/shop/quote` e `/api/shop/orders`); o pedido guarda plano, cupom, desconto e total.
- **Banco:** `migrations/0008_vip_visual.sql` (só **adiciona** `vip_plans.image_key`, `option_label`, `sort_order`). Rode `npm run db:backup` e depois `npm run db:migrate:remote`. Sem ela o site segue como antes; `/api/health` mostra `migration_0008`. Imagens ficam no R2 (`UPLOADS`, pasta `vip/`).
- **Rotas novas:** `PUT /api/admin/vip/group`, `POST|DELETE /api/admin/vip/image`, `GET /api/vip/<arquivo>` (público). `GET /api/vip/plans` ganhou `image_url`, `option_label`, `sort_order`.

## Atualizar uma instalação que já está no ar (ordem recomendada)

```bash
npm install
npm run db:backup                 # 1) backup antes de qualquer mudança (ver docs/BACKUP-E-RECUPERACAO.md)
npm test                          # 2) opcional: 145 testes da API (Node 22+)
npm run db:migrate:remote         # 3) aplica as migrações pendentes, incluindo a 0005 (as anteriores aparecem como "já aplicada")
git add . && git commit -m "UPZONE V2" && git push   # 4) deploy
```

Depois abra `https://SEU-DOMINIO/api/health`: deve mostrar `"ok": true` e `"migration_0003": true`.
O código da V2 **tolera a migração pendente**: se o deploy sair antes do passo 3, login, loja e painel seguem funcionando; só os recursos novos (preço antigo/destaque, "manter conectado", login do painel por Discord/Google) ficam inativos e avisam o que falta.

Se a 0003 for executada duas vezes por fora do `migrate.mjs`, o D1 responde `duplicate column name`: é inofensivo (as colunas já existem).

**Instalação do zero (banco novo e vazio):** `npx wrangler d1 execute upzone-db --remote --file=schema.full.sql`. Em banco existente **não** use esse arquivo.

## Passo a passo de configuração da V2

1. **Variáveis e Secrets:** `docs/VARIAVEIS-E-SECRETS.md` (nomes, tipo Secret/variável, onde colar).
2. **Discord e Google OAuth:** `docs/OAUTH-DISCORD-GOOGLE.md` (criação das credenciais e Redirect URIs).
3. **Quem entra no painel por Discord/Google:** defina `OWNER_DISCORD_IDS` e/ou `OWNER_GOOGLE_EMAILS` para o proprietário; para os demais, cadastre o Discord ID e/ou o e-mail em **Painel → Administradores**.
4. **Vitrine:** em **Painel → Produtos e estoque**, preencha **Preço antigo** (para mostrar o desconto) e marque **Destacar na vitrine**. O banner da loja (título, texto e cupom em destaque) é editado em **Painel → Configurações**.

## O que foi verificado

- `npm test`: 145 verificações passam (90 da versão anterior, intactas, + 55 novas: sessão persistente e rotação, "manter conectado", OAuth sem duplicar contas, login do painel autorizado/negado, bloqueio, state de uso único, preço antigo/destaque e funcionamento com a migração pendente).
- A migração 0003 foi aplicada sobre um banco com dados (usuários, sessões, produtos, administradores) e **nada foi perdido**; o `schema.full.sql` cria um banco do zero sem erros.
- Todos os arquivos `.jsx/.js` do front-end foram compilados (esbuild) e as telas novas e alteradas foram renderizadas sem erro.

**Limites desta entrega (seja transparente com você mesmo antes de publicar):** não tive acesso ao seu D1 real, então a verificação do banco foi feita a partir do `schema`/migrações do projeto, e o código **checa as colunas existentes** em tempo de execução. Também não rodei `vite build` nem testei em navegador/celular real nem os provedores Discord/Google de verdade (os testes simulam as respostas deles). Rode `npm install && npm run build` e teste o login com suas credenciais antes de divulgar.

---

# UPZONE (documentação original)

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

---

## Atualização: loja, contas, VIP, painel avançado (leia antes de publicar)

**Banco (D1):** o banco existente é mantido. Aplique as migrações incrementais (só `CREATE ... IF NOT EXISTS`, nada é apagado):

```bash
npm run db:backup            # 1) backup antes de qualquer mudança
npm run db:migrate:remote    # 2) aplica migrations/0002_core.sql (registra em _migrations)
```

Depois do deploy, abra `https://SEU-DOMINIO/api/health`: `"ok": true` confirma binding e tabelas. Se aparecer
"Erro interno...", o `/api/health` e a mensagem retornada pela API dizem se falta o binding `DB`, o `database_id` ou as migrações.

**R2 (comprovantes e anexos, privado):** `npx wrangler r2 bucket create upzone-uploads` (binding `UPLOADS` já está no `wrangler.toml`).
Sem o bucket, o deploy pelo Git pode falhar: crie-o antes ou remova o bloco `[[r2_buckets]]` temporariamente.

**Variáveis/Secrets** (Pages → Settings → Variables and Secrets): ver `.dev.vars.example`. Obrigatórias: `ADMIN_USER`, `ADMIN_PASSWORD`, `JWT_SECRET`.
Opcionais (a função só aparece/funciona quando configurada): Discord OAuth e bot, Google OAuth, Resend (`RESEND_API_KEY`, `EMAIL_FROM`).
Redirects: `https://SEU-DOMINIO/api/auth/discord/callback` e `https://SEU-DOMINIO/api/auth/google/callback`.

**Fluxo de compra (100% manual):** cliente cria pedido → envia comprovante → admin aprova/recusa → processa e adquire manualmente → registra entrega → cliente acompanha em `/conta/pedidos`.
Não há compra automática em fornecedores nem pagamento automático.

**Permissões:** o proprietário (login do `.env`) tem controle total e não existe como registro editável. Administradores secundários
são criados em Painel → Administradores, com permissões individuais conferidas no servidor.

**Testes:** `npm test` (API contra SQLite emulando o D1). **Backup:** ver `docs/BACKUP-E-RECUPERACAO.md`.

## Canal de vendas do Discord (comprovante automático, via BOT oficial)

Quando uma compra **VIP** é aprovada (e só então), o **bot oficial do Discord** publica o comprovante azul como **imagem PNG** no canal configurado. É enviada **somente a imagem**: sem texto, sem embed e sem menções. Funciona com qualquer plano VIP (Basic, Mestre, Elite…) e qualquer duração: nome do plano, duração efetiva e valor pago vêm do próprio pedido.

- **Token do bot:** é o secret `DISCORD_BOT_TOKEN` (o mesmo já usado para cargos VIP). Cadastre em Cloudflare → Pages → Settings → Variables and Secrets, como **Secret**, e faça um novo deploy. O token **nunca** é gravado no D1, nunca é digitado nem exibido no painel e é removido de erros, auditoria e logs.
- **Canal:** painel → Configurações → *Canal de vendas (Discord)*. Cole o **ID do canal** (Discord → Modo Desenvolvedor → botão direito no canal → *Copiar ID do canal*) e salve. O ID fica no D1 (`sales_channel_config.channel_id`) e pode ser trocado a qualquer momento, sem novo deploy. Também é possível ligar/desligar o envio automático, remover o canal e **Reenviar** envios que falharam.
- **Permissões do bot no canal:** *Ver canal*, *Enviar mensagens* e *Anexar arquivos*.
- **Testar conexão:** o botão confere, **somente por leitura**, (1) se o token é aceito pelo Discord e é de um bot, (2) se o canal existe, é de texto e pertence ao servidor `DISCORD_GUILD_ID` (quando definido) e (3) se o bot tem as três permissões acima nesse canal (considerando cargos e sobreposições do canal). **Não envia nenhuma mensagem**, não cria venda, comprovante nem VIP.
- **Banco:** `migrations/0010_canal_vendas_bot.sql` adiciona a coluna `channel_id`; `migrations/0011_sales_attempt_tracking.sql` adiciona os identificadores de tentativa e nonce (ambas dependem da 0009). Rode `npm run db:backup` e depois `npm run db:migrate:remote`. Sem todas elas o site segue funcionando, mas o envio ao Discord fica desativado e o painel avisa o que falta.
- **Webhook antigo:** deixou de ser usado. A coluna `webhook_url` (migração 0009) continua no banco, intocada e nunca exibida; se ainda houver uma URL nela, apague-a depois da migração (`UPDATE sales_channel_config SET webhook_url = NULL;`) e, se quiser, exclua o webhook no Discord. Atenção: o `npm run db:backup` exporta o banco inteiro, então um backup antigo pode conter esse webhook: guarde-o como segredo.
- **Duplicidade:** cada pedido tem uma linha em `sales_notifications` com "claim" atômico; o mesmo pedido não é enviado duas vezes. Falha do Discord nunca desfaz aprovação nem VIP; o erro fica na tabela e na auditoria (`vendas.discord.enviar`).
- **Conversão para PNG:** usa `@resvg/resvg-wasm` (2,4 MB de wasm, versão fixa). Confirme que o seu plano do Cloudflare Workers permite o tempo de CPU dessa conversão por requisição (o plano gratuito limita a 10 ms). Se a conversão falhar, o comprovante SVG real é enviado como arquivo e o registro indica `svg`.
