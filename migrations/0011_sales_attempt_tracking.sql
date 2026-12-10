-- 0011 — Isolamento de tentativas e deduplicação do envio de comprovantes.
-- Aditiva: mantém todas as linhas e estados já existentes.
-- attempt_id impede uma execução antiga de alterar o resultado de uma tentativa mais nova.
-- discord_nonce é reutilizado em reenvios de resultado incerto para aproveitar a deduplicação do Discord.
ALTER TABLE sales_notifications ADD COLUMN attempt_id TEXT;
ALTER TABLE sales_notifications ADD COLUMN discord_nonce TEXT;
