# Project memory

## Product intent & audience

- UPZONE: plataforma real de loja digital (não demonstrativa) com área do cliente, sistema VIP, cupons e tickets, integrada ao Discord.
- Público: clientes finais que compram produtos/VIPs via site e via bot do Discord; equipe administrativa com múltiplas contas e permissões.
- Usuário exige entrega honesta: nada de dados fictícios, integrações só marcadas como concluídas se testadas, relatório final com o que funciona/testa/pende.

## Brand personality & voice

- Identidade "azul premium" com logo "U" (logo ainda não fornecida — pending).
- Tom de comunicação: direto, transparente, orientado a confiabilidade (relatórios de status reais, sem exageros).

## Visual design & UX direction

- Design premium com animações, responsivo para mobile e desktop.
- Painel administrativo em 10 seções com avatares, cores e emojis personalizados por staff.
- Preservar rotas existentes e compatibilidade; evitar refactors visuais que quebrem páginas atuais.

## Decisions, constraints & rationale

- Stack: Vite + React (frontend), backend Cloudflare Workers/Pages com D1, R2 para comprovantes, Resend para e-mail.
- Regra central do usuário: preservação integral do projeto existente — sem recriar, sem drops de banco, apenas migrações incrementais (`migrations/0001_upzone_platform.sql` aplicada via `db:migrate:remote`).
- Login administrativo atual do proprietário deve ser preservado como conta raiz com controle total de permissões.
- Segurança: sessões HMAC assinadas, cookies HttpOnly, validação server-side, rate limit em login, comprovantes validados por assinatura de arquivo (≤5 MB), logs de atividades admin, reserva atômica de cupons contra uso duplicado.
- Interações do Discord verificadas via Ed25519; compra via `/comprar` gera link seguro de uso único.
- Renovação VIP acumula a partir da validade atual; expiração via cron worker agendado; cargos VIP sincronizados com Discord.
- Credenciais apenas via secrets/`.dev.vars` (template: `.dev.vars.example`); nunca no código ou frontend.
- Divergências cosméticas conhecidas entre `schema.sql` e migração (default de `discord_role_sync`, coluna `priority` de tickets) — intencionalmente não tocadas.

## Open questions & assumptions

- Pendências do usuário: preencher `ADMIN_USER/PASSWORD`, `JWT_SECRET`, `DISCORD_*` (client, secret, bot token, public key, guild, ticket category, support role, VIP role), `GOOGLE_CLIENT_ID/SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL`, `CRON_SECRET`; vincular R2 ao binding `R2_BUCKET`; registrar webhook `/api/discord/interactions` no Discord.
- Logo "U" ainda não fornecida — aguardando asset para aplicar identidade visual.
- Fluxos reais (OAuth, e-mail, R2, Discord) não testados até haver deploy com credenciais; só declarar concluído após teste real.