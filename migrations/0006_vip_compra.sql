-- 0006 — Compra de VIP completa (aditiva: só ADICIONA colunas; nenhum dado existente é alterado ou apagado).
-- Aplicada uma única vez por `npm run db:migrate:remote` (registrada em _migrations). Faça `npm run db:backup` antes.
--  orders.game_id               ID do jogo informado pelo cliente (fica no pedido e no histórico).
--  orders.vip_quantity          quantos períodos do plano foram comprados (1 = o plano uma vez).
--  vip_plans.requires_game_id   1 = o cliente precisa informar o ID do jogo para comprar este plano.
-- Sem esta migração o site continua funcionando: a compra de VIP segue como antes (1 período, sem ID do jogo).
ALTER TABLE orders ADD COLUMN game_id TEXT;
ALTER TABLE orders ADD COLUMN vip_quantity INTEGER NOT NULL DEFAULT 1;
ALTER TABLE vip_plans ADD COLUMN requires_game_id INTEGER NOT NULL DEFAULT 1;
