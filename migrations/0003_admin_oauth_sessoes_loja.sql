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
