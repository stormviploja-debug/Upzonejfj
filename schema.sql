
-- ==========================================
-- UPZONE V2 — BANCO DE DADOS COMPLETO
-- Cloudflare D1 / SQLite
-- ==========================================

PRAGMA foreign_keys = ON;

-- ==========================================
-- 1. CONTEÚDO DO SITE
-- ==========================================

CREATE TABLE IF NOT EXISTS content (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS views (
  day TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0
);

-- Tabela antiga preservada
CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);

-- ==========================================
-- 2. CLIENTES
-- ==========================================

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT,
  password_salt TEXT,
  email_verified_at TEXT,
  discord_id TEXT UNIQUE,
  discord_username TEXT,
  google_sub TEXT UNIQUE,
  avatar_url TEXT,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_tokens (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  purpose TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id)
    ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customer_login_attempts (
  login_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS customer_sessions_audit (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  ip_hash TEXT,
  user_agent TEXT,
  FOREIGN KEY (customer_id) REFERENCES customers(id)
    ON DELETE CASCADE
);

-- ==========================================
-- 3. LOGIN GOOGLE E DISCORD
-- ==========================================

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  redirect_to TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS discord_purchase_links (
  token_hash TEXT PRIMARY KEY,
  discord_user_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);

-- ==========================================
-- 4. PEDIDOS
-- ==========================================

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  subtotal_cents INTEGER NOT NULL DEFAULT 0,
  discount_cents INTEGER NOT NULL DEFAULT 0,
  total_cents INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'BRL',
  coupon_code TEXT,
  payment_method TEXT NOT NULL DEFAULT 'manual',
  proof_key TEXT,
  proof_content_type TEXT,
  proof_uploaded_at TEXT,
  approved_by TEXT,
  approved_at TEXT,
  admin_note TEXT,
  discord_user_id TEXT,
  discord_role_sync TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS order_items (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL,
  vip_days INTEGER NOT NULL DEFAULT 30,
  discord_role_id TEXT,
  FOREIGN KEY (order_id) REFERENCES orders(id)
    ON DELETE CASCADE
);

-- ==========================================
-- 5. CUPONS
-- ==========================================

CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  discount_type TEXT NOT NULL,
  discount_value INTEGER NOT NULL,
  min_total_cents INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER,
  used_count INTEGER NOT NULL DEFAULT 0,
  starts_at TEXT,
  expires_at TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ==========================================
-- 6. VIPS
-- ==========================================

CREATE TABLE IF NOT EXISTS vip_entitlements (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  order_id TEXT,
  product_id TEXT NOT NULL,
  product_name TEXT NOT NULL,
  discord_role_id TEXT,
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id),
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

-- ==========================================
-- 7. TICKETS
-- ==========================================

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Geral',
  status TEXT NOT NULL DEFAULT 'open',
  discord_channel_id TEXT,
  assigned_to TEXT,
  closed_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (customer_id) REFERENCES customers(id)
);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  sender_type TEXT NOT NULL,
  sender_id TEXT,
  sender_name TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (ticket_id) REFERENCES tickets(id)
    ON DELETE CASCADE
);

-- ==========================================
-- 8. CONTAS ADMINISTRATIVAS
-- ==========================================

CREATE TABLE IF NOT EXISTS admin_accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#3b82f6',
  emoji TEXT NOT NULL DEFAULT '🛡️',
  avatar_url TEXT,
  permissions TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS staff_login_attempts (
  ip TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  window_start INTEGER NOT NULL
);

-- ==========================================
-- 9. REGISTRO DE ATIVIDADES
-- ==========================================

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  actor_type TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT,
  target_id TEXT,
  details TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

-- ==========================================
-- 10. ÍNDICES DE DESEMPENHO
-- ==========================================

CREATE INDEX IF NOT EXISTS idx_customers_email
ON customers(email);

CREATE INDEX IF NOT EXISTS idx_customers_discord
ON customers(discord_id);

CREATE INDEX IF NOT EXISTS idx_orders_customer
ON orders(customer_id, created_at);

CREATE INDEX IF NOT EXISTS idx_orders_status
ON orders(status, created_at);

CREATE INDEX IF NOT EXISTS idx_order_items_order
ON order_items(order_id);

CREATE INDEX IF NOT EXISTS idx_vips_customer
ON vip_entitlements(customer_id, created_at);

CREATE INDEX IF NOT EXISTS idx_vips_expiration
ON vip_entitlements(status, expires_at);

CREATE INDEX IF NOT EXISTS idx_tickets_customer
ON tickets(customer_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_tickets_status
ON tickets(status, updated_at);

CREATE INDEX IF NOT EXISTS idx_ticket_messages
ON ticket_messages(ticket_id, created_at);

CREATE INDEX IF NOT EXISTS idx_activity_created
ON activity_logs(created_at);

CREATE INDEX IF NOT EXISTS idx_customer_tokens
ON customer_tokens(token_hash, purpose, expires_at);

CREATE INDEX IF NOT EXISTS idx_oauth_expiration
ON oauth_states(expires_at);

CREATE INDEX IF NOT EXISTS idx_discord_purchase_expiration
ON discord_purchase_links(expires_at);

CREATE INDEX IF NOT EXISTS idx_sessions_customer
ON customer_sessions_audit(customer_id, created_at);

CREATE INDEX IF NOT EXISTS idx_admin_active
ON admin_accounts(active, username);

-- ==========================================
-- FIM DO UPZONE V2
-- ==========================================
