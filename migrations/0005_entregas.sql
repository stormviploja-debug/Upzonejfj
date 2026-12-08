-- 0005 — Entregas (aditiva: só CRIA uma tabela nova; nenhum dado existente é alterado ou apagado).
-- Aplicada uma única vez por `npm run db:migrate:remote` (registrada em _migrations).
-- Cada linha é UMA entrega real registrada pela equipe para um pedido: link, código, arquivo ou instruções.
-- O cliente só enxerga o conteúdo quando o pedido está "Entregue". Sem esta tabela o site continua funcionando
-- (as telas de Entregas mostram apenas o status e a observação de entrega que já existia em orders.delivery_note).
CREATE TABLE IF NOT EXISTS order_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  order_item_id INTEGER,            -- NULL = vale para o pedido todo
  kind TEXT NOT NULL,               -- link | code | file | instructions
  title TEXT,
  content TEXT,                     -- URL (link), código ou texto das instruções
  file_key TEXT,                    -- chave privada no R2 (kind = file)
  file_name TEXT,
  file_mime TEXT,
  file_size INTEGER,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_deliveries_order ON order_deliveries(order_id, id);
