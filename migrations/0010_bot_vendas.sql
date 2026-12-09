-- 0010 — Bot de vendas do Discord (aditiva: só ADICIONA uma coluna; nenhum dado existente é alterado ou apagado).
-- O envio do comprovante deixa de usar webhook e passa a usar o bot oficial da UPZONE (API de bots do Discord).
--  sales_channel_config.channel_id   ID do canal de texto onde o bot publica a imagem do comprovante (não é segredo).
-- O TOKEN DO BOT nunca vai para o banco: ele é o Secret DISCORD_BOT_TOKEN do Cloudflare Pages.
-- A coluna webhook_url (0009) é mantida, mas deixa de ser lida; ela é zerada quando o canal do bot é salvo no painel.
-- sales_notifications (controle por pedido, tentativas, erros e histórico) não é tocada.
-- Pré-requisito: migração 0009. Sem esta migração o site funciona normalmente; só não há envio ao Discord.
ALTER TABLE sales_channel_config ADD COLUMN channel_id TEXT;
