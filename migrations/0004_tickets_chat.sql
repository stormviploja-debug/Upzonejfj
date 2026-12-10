-- 0004 — Tickets como chat de atendimento (aditiva: nada é apagado ou alterado nos dados existentes).
-- Aplicada uma única vez por `npm run db:migrate:remote` (registrada em _migrations).
-- Sem ela os tickets continuam funcionando (só ficam sem avatar da equipe e sem vínculo do atendente).

-- Quem da equipe escreveu cada mensagem (avatar/nome atuais) e qual atendente é o responsável pelo ticket.
ALTER TABLE ticket_messages ADD COLUMN author_id INTEGER;
ALTER TABLE tickets ADD COLUMN assigned_admin_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_ticket_messages_ticket ON ticket_messages(ticket_id, id);
CREATE INDEX IF NOT EXISTS idx_tickets_user_updated ON tickets(user_id, updated_at);
