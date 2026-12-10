-- 0009 — Canal de vendas do Discord (aditiva: só CRIA duas tabelas novas; nenhum dado existente é alterado ou apagado).
-- Aplicada uma única vez por `npm run db:migrate:remote` (registrada em _migrations). Faça `npm run db:backup` antes.
--  sales_channel_config   configuração do canal (uma única linha, id = 1): webhook (usado SÓ no servidor), envio automático ligado/desligado e último teste.
--  sales_notifications    controle de envio por pedido (order_id é a chave): impede envio duplicado e guarda o resultado e o erro de cada tentativa.
-- Sem esta migração o site continua funcionando: aprovação de pagamento, ativação do VIP e comprovante seguem como antes; só não há envio ao Discord.
CREATE TABLE IF NOT EXISTS sales_channel_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  webhook_url TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  last_test_at TEXT,
  last_test_ok INTEGER,
  last_test_error TEXT
);

CREATE TABLE IF NOT EXISTS sales_notifications (
  order_id INTEGER PRIMARY KEY,
  order_code TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sending', 'sent', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 1,
  claimed_at INTEGER NOT NULL,
  sent_at TEXT,
  discord_message_id TEXT,
  format TEXT,
  last_error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sales_notifications_updated ON sales_notifications(updated_at);
