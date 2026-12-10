-- 0010 — Canal de vendas via BOT oficial do Discord (aditiva: só ADICIONA uma coluna; nenhum dado existente é alterado ou apagado).
-- Aplicada uma única vez por `npm run db:migrate:remote` (registrada em _migrations). Faça `npm run db:backup` antes.
--  sales_channel_config.channel_id   ID do canal de texto onde o bot publica o comprovante (editável no painel ADMIN).
-- O TOKEN do bot NÃO fica no banco: é o secret DISCORD_BOT_TOKEN da Cloudflare (Pages → Settings → Variables and Secrets).
-- A coluna webhook_url (migração 0009) continua existindo, mas deixou de ser usada para enviar vendas.
-- Sem esta migração o site continua funcionando: aprovação de pagamento, ativação do VIP e comprovante seguem como antes; só não há envio ao Discord.
ALTER TABLE sales_channel_config ADD COLUMN channel_id TEXT;
