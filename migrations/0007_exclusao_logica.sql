-- 0007 — Exclusão de planos VIP e produtos preservando o histórico (aditiva: só ADICIONA colunas).
-- Aplicada uma única vez por `npm run db:migrate:remote` (registrada em _migrations). Faça `npm run db:backup` antes.
--  vip_plans.deleted_at / shop_products.deleted_at: preenchida quando o item é excluído mas já tem histórico
--  (pedidos, assinaturas). A linha fica guardada para que pedidos, compras e o financeiro antigos continuem
--  mostrando nome e valores; o item some da loja e do painel e não pode mais ser comprado.
-- Itens SEM nenhum histórico são apagados de verdade do banco.
-- Sem esta migração o site continua funcionando: itens sem histórico já podem ser excluídos; para excluir
-- itens com histórico o painel pede que a migração seja aplicada (nada é apagado às cegas).
ALTER TABLE vip_plans ADD COLUMN deleted_at TEXT;
ALTER TABLE shop_products ADD COLUMN deleted_at TEXT;
