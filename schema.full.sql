-- UPZONE V2: schema COMPLETO para instalação do ZERO (banco novo e vazio).
-- Gerado a partir de schema.sql + migrations/*.sql. Em um banco que já existe, NÃO use este arquivo:
-- use `npm run db:migrate:remote`, que aplica só o que falta.

-- ======== migrations/0001_base.sql ========
-- Conteúdo editável pelo painel (settings, products, news, team, images)
CREATE TABLE IF NOT EXISTS content (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Visitas por dia (uma por sessão)
CREATE TABLE IF NOT EXISTS views (
  day   TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0
);

-- Limite de tentativas de login por IP
CREATE TABLE IF NOT EXISTS login_attempts (
  ip           TEXT PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

-- ======== migrations/0002_core.sql ========
-- Migração incremental 0002: somente CREATE ... IF NOT EXISTS. Não altera nem apaga tabelas/dados existentes.

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE,
  password_hash TEXT,
  name TEXT NOT NULL DEFAULT '',
  avatar_url TEXT,
  discord_id TEXT UNIQUE,
  discord_username TEXT,
  google_id TEXT UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  last_login_at TEXT
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,            -- hash SHA-256 do token
  subject_type TEXT NOT NULL,     -- 'user' | 'admin'
  subject_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  ip TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_subject ON sessions(subject_type, subject_id);

CREATE TABLE IF NOT EXISTS email_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  purpose TEXT NOT NULL,          -- 'verify' | 'reset'
  expires_at INTEGER NOT NULL,
  used_at INTEGER
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  link_user_id INTEGER,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  color TEXT,
  emoji TEXT,
  role_title TEXT,
  permissions TEXT NOT NULL DEFAULT '[]',   -- JSON: lista de permissões
  blocked INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL UNIQUE,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS shop_products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT,
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  stock_available INTEGER NOT NULL DEFAULT 0 CHECK (stock_available >= 0),
  stock_reserved INTEGER NOT NULL DEFAULT 0 CHECK (stock_reserved >= 0),
  stock_sold INTEGER NOT NULL DEFAULT 0 CHECK (stock_sold >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 3,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  kind TEXT NOT NULL,             -- entrada | saida | ajuste | reserva | liberacao | venda
  quantity INTEGER NOT NULL,
  note TEXT,
  order_id INTEGER,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_stock_mov_product ON stock_movements(product_id);

CREATE TABLE IF NOT EXISTS coupons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,             -- percent | fixed
  value INTEGER NOT NULL,         -- percent (1-100) ou centavos
  starts_at TEXT,
  ends_at TEXT,
  max_uses INTEGER,
  max_uses_per_user INTEGER,
  min_order_cents INTEGER NOT NULL DEFAULT 0,
  allowed_product_ids TEXT,       -- JSON ou NULL = todos
  active INTEGER NOT NULL DEFAULT 1,
  uses INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'product',   -- product | vip
  status TEXT NOT NULL,
  subtotal_cents INTEGER NOT NULL,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL,
  coupon_id INTEGER,
  vip_plan_id INTEGER,
  vip_quantity INTEGER NOT NULL DEFAULT 1,
  game_id TEXT,
  idempotency_key TEXT,
  decision_note TEXT,
  approved_by TEXT,
  approved_at TEXT,
  supplier_note TEXT,
  delivery_note TEXT,
  refunded_cents INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  product_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  unit_cents INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE IF NOT EXISTS order_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  status TEXT NOT NULL,
  note TEXT,
  actor TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_proofs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  r2_key TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vip_plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  benefits TEXT NOT NULL DEFAULT '[]',
  discord_role_id TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  requires_game_id INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS vip_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  plan_id INTEGER NOT NULL,
  status TEXT NOT NULL,           -- active | expired | cancelled
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  role_synced INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_vip_user ON vip_subscriptions(user_id);

CREATE TABLE IF NOT EXISTS vip_renewals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subscription_id INTEGER NOT NULL,
  order_id INTEGER,
  days_added INTEGER NOT NULL,
  previous_expires_at TEXT,
  new_expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,                -- NULL = campanha para um público (ver audience)
  audience TEXT,                  -- all | vip | customers (somente campanhas)
  category TEXT NOT NULL,         -- promocao | pedido | vip | ticket | novidade | cupom
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  info TEXT,
  starts_at TEXT,
  ends_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at TEXT NOT NULL,
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);

CREATE TABLE IF NOT EXISTS notification_reads (
  notification_id INTEGER NOT NULL,
  user_id INTEGER NOT NULL,
  read_at TEXT NOT NULL,
  PRIMARY KEY (notification_id, user_id)
);

CREATE TABLE IF NOT EXISTS tickets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL,
  category TEXT NOT NULL,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  assigned_to TEXT,
  discord_channel_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id INTEGER NOT NULL,
  author_type TEXT NOT NULL,      -- user | admin
  author_label TEXT NOT NULL,
  body TEXT NOT NULL,
  attachment_key TEXT,
  attachment_mime TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  is_public INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id TEXT,
  details TEXT,
  result TEXT NOT NULL DEFAULT 'ok',
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);

-- Logs só podem ser inseridos: update e delete são bloqueados no banco.
CREATE TRIGGER IF NOT EXISTS audit_logs_no_update BEFORE UPDATE ON audit_logs
BEGIN SELECT RAISE(ABORT, 'audit_logs é somente inserção'); END;
CREATE TRIGGER IF NOT EXISTS audit_logs_no_delete BEFORE DELETE ON audit_logs
BEGIN SELECT RAISE(ABORT, 'audit_logs é somente inserção'); END;

-- ======== migrations/0003_admin_oauth_sessoes_loja.sql ========
-- Migração incremental 0003 (UPZONE V2). SOMENTE adiciona colunas e índices. Não apaga nem recria nada.
-- Aplicada uma única vez por `npm run db:migrate:remote` (registrada em _migrations).
-- Se você rodar este arquivo manualmente mais de uma vez, o D1 responderá "duplicate column name": é inofensivo.

-- 1) Login administrativo por Discord/Google: vínculo opcional das contas de administrador existentes.
ALTER TABLE admin_accounts ADD COLUMN email TEXT;
ALTER TABLE admin_accounts ADD COLUMN discord_id TEXT;
ALTER TABLE admin_accounts ADD COLUMN google_id TEXT;
CREATE INDEX IF NOT EXISTS idx_admin_email ON admin_accounts(email);
CREATE INDEX IF NOT EXISTS idx_admin_discord ON admin_accounts(discord_id);
CREATE INDEX IF NOT EXISTS idx_admin_google ON admin_accounts(google_id);

-- 2) O estado do OAuth passa a registrar a finalidade ('admin' = entrada no painel). NULL = cliente (comportamento anterior).
ALTER TABLE oauth_states ADD COLUMN purpose TEXT;

-- 3) Sessão persistente de clientes: "manter conectado" + renovação segura.
ALTER TABLE sessions ADD COLUMN remember INTEGER NOT NULL DEFAULT 0;
ALTER TABLE sessions ADD COLUMN last_seen_at INTEGER;
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- 4) Vitrine: preço "de" (para mostrar desconto) e destaque. Produtos existentes ficam como estavam (NULL / 0).
ALTER TABLE shop_products ADD COLUMN compare_price_cents INTEGER;
ALTER TABLE shop_products ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;

-- 5) Tickets como chat (migração 0004): autor da equipe em cada mensagem e atendente responsável.
ALTER TABLE ticket_messages ADD COLUMN author_id INTEGER;
ALTER TABLE tickets ADD COLUMN assigned_admin_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id, id);
CREATE INDEX IF NOT EXISTS idx_tickets_user_updated ON tickets(user_id, updated_at);

-- 6) Entregas (migração 0005): conteúdo entregue ao cliente em cada pedido.
-- O cliente só vê o conteúdo quando o pedido está "Entregue".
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

-- ======== migrations/0007_exclusao_logica.sql ========
ALTER TABLE vip_plans ADD COLUMN deleted_at TEXT;
ALTER TABLE shop_products ADD COLUMN deleted_at TEXT;

-- ======== migrations/0008_vip_visual.sql ========
ALTER TABLE vip_plans ADD COLUMN image_key TEXT;
ALTER TABLE vip_plans ADD COLUMN option_label TEXT;
ALTER TABLE vip_plans ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0;

-- ======== migrations/0009_canal_vendas.sql ========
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

-- ======== migrations/0010_canal_vendas_bot.sql ========
ALTER TABLE sales_channel_config ADD COLUMN channel_id TEXT;

-- ======== migrations/0011_sales_attempt_tracking.sql ========
ALTER TABLE sales_notifications ADD COLUMN attempt_id TEXT;
ALTER TABLE sales_notifications ADD COLUMN discord_nonce TEXT;
