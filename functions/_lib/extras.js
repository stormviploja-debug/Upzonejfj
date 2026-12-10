import { HttpError, audit, cleanText, intIn, json, limitOrThrow, nowIso, randomToken, readJson, tableCols } from './core.js';
import { actorLabel } from './auth.js';
import { notifyUser, storeUpload } from './shop.js';
import { discordNotify } from './integrations.js';

// ---------- notificações do cliente ----------
// Mostra: notificações individuais + campanhas ativas, dentro da validade, para o público do cliente.
const VISIBLE = `(
  (n.user_id = ?1) OR (n.user_id IS NULL AND n.active = 1
    AND (n.starts_at IS NULL OR n.starts_at <= ?2) AND (n.ends_at IS NULL OR n.ends_at >= ?2)
    AND (n.audience = 'all'
      OR (n.audience = 'customers' AND EXISTS (SELECT 1 FROM orders o WHERE o.user_id = ?1 AND o.status IN ('pagamento_aprovado','em_processamento','aguardando_aquisicao','produto_adquirido','aguardando_entrega','entregue')))
      OR (n.audience = 'vip' AND EXISTS (SELECT 1 FROM vip_subscriptions s WHERE s.user_id = ?1 AND s.status = 'active' AND s.expires_at > ?2)))))`;
export async function listNotifications(env, user) {
  const { results } = await env.DB.prepare(
    `SELECT n.id, n.category, n.title, n.message, n.info, n.created_at,
       CASE WHEN n.user_id IS NOT NULL THEN n.read_at ELSE r.read_at END AS read_at
     FROM notifications n LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ?1
     WHERE n.created_at >= (SELECT created_at FROM users WHERE id = ?1) AND ${VISIBLE.replaceAll('?2', '?2')}
     ORDER BY n.id DESC LIMIT 100`).bind(user.id, nowIso()).all();
  const rows = results || [];
  return json({ notifications: rows, unread: rows.filter((r) => !r.read_at).length });
}
export async function markRead(env, user, id) {
  const n = await env.DB.prepare('SELECT id, user_id FROM notifications WHERE id = ?').bind(id).first();
  if (!n || (n.user_id !== null && n.user_id !== user.id)) throw new HttpError(404, 'Notificação não encontrada.');
  if (n.user_id === null) await env.DB.prepare('INSERT OR IGNORE INTO notification_reads (notification_id, user_id, read_at) VALUES (?, ?, ?)').bind(id, user.id, nowIso()).run();
  else await env.DB.prepare('UPDATE notifications SET read_at = COALESCE(read_at, ?) WHERE id = ? AND user_id = ?').bind(nowIso(), id, user.id).run();
  return json({ ok: true });
}
export async function markAllRead(env, user) {
  const now = nowIso();
  await env.DB.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').bind(now, user.id).run();
  await env.DB.prepare(
    `INSERT OR IGNORE INTO notification_reads (notification_id, user_id, read_at)
     SELECT n.id, ?1, ?2 FROM notifications n WHERE n.user_id IS NULL AND n.active = 1 AND (n.ends_at IS NULL OR n.ends_at >= ?2)`).bind(user.id, now).run();
  return json({ ok: true });
}

// ---------- área do cliente ----------
// Histórico completo de renovações do VIP (página própria): plano, pedido, valor, dias somados e validade antes/depois.
export async function listMyVipRenewals(env, user) {
  const now = nowIso();
  const sub = await env.DB.prepare("SELECT s.id, s.starts_at, s.expires_at, s.status, p.name AS plan FROM vip_subscriptions s JOIN vip_plans p ON p.id = s.plan_id WHERE s.user_id = ? ORDER BY s.id DESC LIMIT 1").bind(user.id).first();
  const { results } = await env.DB.prepare('SELECT r.id, r.days_added, r.previous_expires_at, r.new_expires_at, r.created_at, p.name AS plan, o.code AS order_code, o.total_cents FROM vip_renewals r JOIN vip_subscriptions s ON s.id = r.subscription_id LEFT JOIN vip_plans p ON p.id = s.plan_id LEFT JOIN orders o ON o.id = r.order_id AND o.user_id = s.user_id WHERE s.user_id = ? ORDER BY r.id DESC LIMIT 200').bind(user.id).all();
  return json({ vip: sub ? { ...sub, active: sub.status === 'active' && sub.expires_at > now } : null, renewals: results || [] });
}
export async function accountOverview(env, user) {
  const vip = await env.DB.prepare("SELECT s.id, s.starts_at, s.expires_at, s.status, p.name AS plan FROM vip_subscriptions s JOIN vip_plans p ON p.id = s.plan_id WHERE s.user_id = ? ORDER BY s.id DESC LIMIT 1").bind(user.id).first();
  const renewals = await env.DB.prepare('SELECT r.days_added, r.previous_expires_at, r.new_expires_at, r.created_at FROM vip_renewals r JOIN vip_subscriptions s ON s.id = r.subscription_id WHERE s.user_id = ? ORDER BY r.id DESC LIMIT 50').bind(user.id).all();
  const purchased = await env.DB.prepare("SELECT DISTINCT i.product_id, i.name FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.user_id = ? AND o.status IN ('pagamento_aprovado','em_processamento','aguardando_aquisicao','produto_adquirido','aguardando_entrega','entregue') LIMIT 100").bind(user.id).all();
  const now = nowIso();
  const coupons = await env.DB.prepare('SELECT code, kind, value, min_order_cents, ends_at FROM coupons WHERE active = 1 AND (starts_at IS NULL OR starts_at <= ?1) AND (ends_at IS NULL OR ends_at >= ?1) AND (max_uses IS NULL OR uses < max_uses) AND (max_uses_per_user IS NULL OR (SELECT COUNT(*) FROM orders WHERE user_id = ?2 AND coupon_id = coupons.id AND status NOT IN (\'recusado\',\'cancelado\')) < max_uses_per_user) ORDER BY id DESC LIMIT 50').bind(now, user.id).all();
  return json({ vip: vip ? { ...vip, active: vip.status === 'active' && vip.expires_at > now } : null, renewals: renewals.results || [], purchased: purchased.results || [], coupons: coupons.results || [] });
}
export async function updateProfile(request, env, user, ip) {
  const b = await readJson(request);
  const name = cleanText(b.name, 80);
  if (name.length < 2) throw new HttpError(400, 'Informe seu nome.');
  await env.DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, user.id).run();
  return json({ ok: true });
}

// ---------- tickets ----------
// Status: open (Aberto, aguardando a equipe) | in_progress (Em atendimento) | closed (Fechado).
const CLOSED_MSG = 'Este ticket foi fechado pela administração e não aceita novas mensagens. Somente a administração pode reabri-lo.';
const T_CATS = ['pedido', 'pagamento', 'vip', 'produto', 'conta', 'outro'];
const T_STATUS = ['open', 'in_progress', 'closed'];
const tstatus = (s) => (T_STATUS.includes(s) ? s : 'open'); // linhas antigas/inesperadas valem como "Aberto"
const tcode = () => 'TKT-' + randomToken(5).replace(/[-_]/g, 'Y').toUpperCase().slice(0, 7);
// A migração 0004 (autor da equipe + atendente responsável) é opcional: sem ela tudo funciona, só sem avatar da equipe.
const tchat = async (env) => ({ author: (await tableCols(env, 'ticket_messages')).has('author_id'), assignee: (await tableCols(env, 'tickets')).has('assigned_admin_id') });
const adminLabel = (a) => `${a.emoji ? a.emoji + ' ' : ''}${a.display_name}`;
const lastMsgId = async (env, ticketId) => (await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM ticket_messages WHERE ticket_id = ?').bind(ticketId).first())?.n ?? 0;
// Evento do sistema no histórico ("fechado por…", "reaberto por…"): fica registrado junto das mensagens.
const eventStmt = (env, c, ticketId, label, authorId, text, now) => (c.author
  ? env.DB.prepare("INSERT INTO ticket_messages (ticket_id, author_type, author_label, author_id, body, created_at) VALUES (?, 'system', ?, ?, ?, ?)").bind(ticketId, label, authorId, text, now)
  : env.DB.prepare("INSERT INTO ticket_messages (ticket_id, author_type, author_label, body, created_at) VALUES (?, 'system', ?, ?, ?)").bind(ticketId, label, text, now));
const afterId = (url) => { const n = Number(url?.searchParams?.get('after')); return Number.isInteger(n) && n > 0 ? n : 0; };
// Subconsultas da lista: última mensagem (para o indicador de "nova mensagem"), sem eventos do sistema.
const LAST = "(SELECT id FROM ticket_messages m WHERE m.ticket_id = t.id AND m.author_type <> 'system' ORDER BY m.id DESC LIMIT 1) AS last_message_id, (SELECT author_type FROM ticket_messages m WHERE m.ticket_id = t.id AND m.author_type <> 'system' ORDER BY m.id DESC LIMIT 1) AS last_author_type, (SELECT substr(body, 1, 90) FROM ticket_messages m WHERE m.ticket_id = t.id AND m.author_type <> 'system' ORDER BY m.id DESC LIMIT 1) AS last_preview";

export async function createTicket(request, env, user) {
  await limitOrThrow(env, `ticket:${user.id}`, 5, 3600, 'Você abriu muitos tickets recentemente. Aguarde um pouco.');
  const ct = request.headers.get('Content-Type') || '';
  let b, file = null;
  if (ct.includes('multipart/form-data')) { const f = await request.formData(); b = Object.fromEntries([...f].filter(([, v]) => typeof v === 'string')); file = f.get('file'); } else b = await readJson(request);
  const category = T_CATS.includes(b.category) ? b.category : null;
  const subject = cleanText(b.subject, 140), body = cleanText(b.message, 4000);
  if (!category || subject.length < 3 || body.length < 2) throw new HttpError(400, 'Informe categoria, assunto e mensagem.');
  const att = file && file.size ? await storeUpload(env, 'tickets', file) : null;
  const code = tcode(), now = nowIso();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO tickets (code, user_id, category, subject, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'open', ?, ?)").bind(code, user.id, category, subject, now, now),
    env.DB.prepare('INSERT INTO ticket_messages (ticket_id, author_type, author_label, body, attachment_key, attachment_mime, created_at) VALUES ((SELECT id FROM tickets WHERE code = ?), \'user\', ?, ?, ?, ?, ?)').bind(code, user.name || 'Cliente', body, att?.key ?? null, att?.mime ?? null, now),
  ]);
  try { await discordNotify(env, env.DISCORD_TICKETS_CHANNEL_ID, `🎫 Novo ticket **${code}** (${category}): ${subject}`); } catch { /* integração opcional */ }
  return json({ ok: true, code }, 201);
}
export async function listMyTickets(env, user) {
  const { results } = await env.DB.prepare(`SELECT t.code, t.category, t.subject, t.status, t.assigned_to, t.created_at, t.updated_at, ${LAST} FROM tickets t WHERE t.user_id = ? ORDER BY t.updated_at DESC LIMIT 100`).bind(user.id).all();
  return json({ tickets: (results || []).map((t) => ({ ...t, status: tstatus(t.status) })) });
}
// Conversa completa (after = 0) ou só o que chegou depois de `after` (atualização automática). O histórico nunca é cortado.
async function ticketWithMessages(env, t, after = 0) {
  const c = await tchat(env);
  const { results } = await env.DB.prepare(`SELECT id, author_type, author_label, ${c.author ? 'author_id' : 'NULL AS author_id'}, body, attachment_mime, attachment_key IS NOT NULL AS has_file, created_at FROM ticket_messages WHERE ticket_id = ? AND id > ? ORDER BY id`).bind(t.id, after).all();
  const rows = results || [];
  const cust = await env.DB.prepare('SELECT name, avatar_url FROM users WHERE id = ?').bind(t.user_id).first();
  const ids = [...new Set([...rows.map((m) => m.author_id), t.assigned_admin_id].filter((x) => Number.isInteger(x)))];
  const staff = new Map();
  if (ids.length) {
    const { results: admins } = await env.DB.prepare(`SELECT id, display_name, avatar_url, color, emoji, role_title FROM admin_accounts WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
    for (const a of admins || []) staff.set(a.id, a);
  }
  const person = (a) => (a ? { name: a.display_name, avatar_url: a.avatar_url || null, color: a.color || null, emoji: a.emoji || null, role_title: a.role_title || null } : null);
  const boss = staff.get(t.assigned_admin_id);
  const messages = rows.map((m) => {
    const a = m.author_type === 'admin' ? staff.get(m.author_id) : null;
    return {
      id: m.id, author_type: m.author_type, author_label: a ? `${a.emoji ? a.emoji + ' ' : ''}${a.display_name}` : m.author_label, body: m.body,
      attachment_mime: m.attachment_mime, has_file: Boolean(m.has_file), created_at: m.created_at,
      avatar_url: m.author_type === 'user' ? cust?.avatar_url || null : a?.avatar_url || null, color: a?.color || null,
    };
  });
  return {
    ticket: {
      code: t.code, category: t.category, subject: t.subject, status: tstatus(t.status), assigned_to: t.assigned_to, assignee: t.assigned_to ? (person(boss) || { name: t.assigned_to, avatar_url: null, color: null, emoji: null, role_title: null }) : null,
      customer: { name: cust?.name || 'Cliente', avatar_url: cust?.avatar_url || null }, created_at: t.created_at, updated_at: t.updated_at,
    },
    messages,
    last_id: rows.length ? rows[rows.length - 1].id : after,
  };
}
export async function getMyTicket(env, user, code, url) {
  const t = await env.DB.prepare('SELECT * FROM tickets WHERE code = ? AND user_id = ?').bind(code, user.id).first();
  if (!t) throw new HttpError(404, 'Ticket não encontrado.');
  return json(await ticketWithMessages(env, t, afterId(url)));
}
export async function replyMyTicket(request, env, user, code) {
  const t = await env.DB.prepare('SELECT * FROM tickets WHERE code = ? AND user_id = ?').bind(code, user.id).first();
  if (!t) throw new HttpError(404, 'Ticket não encontrado.');
  if (tstatus(t.status) === 'closed') throw new HttpError(409, CLOSED_MSG);
  await limitOrThrow(env, `ticketmsg:${user.id}`, 60, 3600); // conversa em tempo real: limite maior que o de uma resposta avulsa
  const b = await readJson(request);
  const body = cleanText(b.message, 4000);
  if (body.length < 1) throw new HttpError(400, 'Escreva uma mensagem.');
  const now = nowIso();
  const before = await lastMsgId(env, t.id);
  // A mensagem do cliente não muda o status (Em atendimento continua Em atendimento); só atualiza a data da conversa.
  // As duas gravações são condicionadas a "não fechado": se a equipe fechar no meio do caminho, nada é gravado.
  const res = await env.DB.batch([
    env.DB.prepare("INSERT INTO ticket_messages (ticket_id, author_type, author_label, body, created_at) SELECT ?, 'user', ?, ?, ? WHERE (SELECT status FROM tickets WHERE id = ?) <> 'closed'").bind(t.id, user.name || 'Cliente', body, now, t.id),
    env.DB.prepare("UPDATE tickets SET updated_at = ? WHERE id = ? AND status <> 'closed'").bind(now, t.id),
  ]);
  if (res?.[0]?.meta?.changes === 0) throw new HttpError(409, CLOSED_MSG);
  return json({ ok: true, ...(await ticketWithMessages(env, { ...t, updated_at: now }, before)) }, 201);
}
// Clientes NÃO fecham nem reabrem tickets: só a administração. A rota antiga continua respondendo, mas sempre recusa.
export async function denyCustomerTicketStatus() {
  throw new HttpError(403, 'Somente a administração pode fechar ou reabrir tickets.');
}
// painel
export async function adminTickets(env, url) {
  const q = url.searchParams.get('status');
  const st = T_STATUS.includes(q) ? q : null;
  const where = st ? 'WHERE t.status = ?' : q === 'active' ? "WHERE t.status <> 'closed'" : ''; // active = Abertos + Em atendimento
  const { results } = await env.DB.prepare(`SELECT t.code, t.category, t.subject, t.status, t.assigned_to, t.updated_at, u.name AS customer, u.avatar_url AS customer_avatar, ${LAST} FROM tickets t JOIN users u ON u.id = t.user_id ${where} ORDER BY t.updated_at DESC LIMIT 100`).bind(...(st ? [st] : [])).all();
  const { results: cnt } = await env.DB.prepare('SELECT status, COUNT(*) AS n FROM tickets GROUP BY status').all();
  const counts = { open: 0, in_progress: 0, closed: 0 };
  for (const r of cnt || []) counts[tstatus(r.status)] += r.n;
  return json({ tickets: (results || []).map((t) => ({ ...t, status: tstatus(t.status) })), counts });
}
export async function adminTicket(env, code, url) {
  const t = await env.DB.prepare('SELECT * FROM tickets WHERE code = ?').bind(code).first();
  if (!t) throw new HttpError(404, 'Ticket não encontrado.');
  return json(await ticketWithMessages(env, t, afterId(url)));
}
// Fechar e reabrir: rotas próprias do painel (/admin/tickets/:code/close e /reopen). A permissão é exigida no roteador.
// Fechar NÃO apaga nada: mensagens e histórico continuam, e o fechamento fica registrado no próprio histórico.
export async function adminSetTicketStatus(env, admin, ip, code, status) {
  if (!['closed', 'open'].includes(status)) throw new HttpError(400, 'Status inválido.');
  const t = await env.DB.prepare('SELECT * FROM tickets WHERE code = ?').bind(code).first();
  if (!t) throw new HttpError(404, 'Ticket não encontrado.');
  const cur = tstatus(t.status);
  const before = await lastMsgId(env, t.id);
  if (cur === status) return json({ ok: true, changed: false, ...(await ticketWithMessages(env, t, before)) }); // já está assim: nada a fazer
  const c = await tchat(env), label = adminLabel(admin), authorId = Number.isInteger(admin.id) ? admin.id : null, now = nowIso();
  // Reabrir devolve o ticket ao estado normal (Aberto, aguardando a equipe); o atendente responsável é mantido.
  const res = await env.DB.batch([
    env.DB.prepare('UPDATE tickets SET status = ?, updated_at = ? WHERE id = ? AND status = ?').bind(status, now, t.id, t.status),
    eventStmt(env, c, t.id, label, authorId, status === 'closed' ? `Ticket fechado por ${label}` : `Ticket reaberto por ${label}`, now),
  ]);
  if (res?.[0]?.meta?.changes === 0) throw new HttpError(409, 'O ticket já foi atualizado por outra pessoa. Recarregue.');
  await notifyUser(env, t.user_id, 'ticket', `Ticket ${code}`, status === 'closed' ? 'Seu ticket foi fechado pela equipe.' : 'Seu ticket foi reaberto pela equipe.');
  await audit(env, actorLabel(admin), status === 'closed' ? 'ticket.fechar' : 'ticket.reabrir', 'ticket', code, { de: cur, para: status }, 'ok', ip);
  try { await discordNotify(env, env.DISCORD_TICKETS_CHANNEL_ID, `${status === 'closed' ? '🔒' : '🔁'} Ticket **${code}** ${status === 'closed' ? 'fechado' : 'reaberto'} por ${label}`); } catch { /* integração opcional */ }
  return json({ ok: true, changed: true, ...(await ticketWithMessages(env, { ...t, status, updated_at: now }, before)) });
}
// Responder, assumir o atendimento, fechar e reabrir passam por aqui (mesma rota de antes).
//  - com mensagem: o ticket fica "Em atendimento" (ou "Fechado", se status = closed vier junto)
//  - sem mensagem: aplica o status pedido (open | in_progress | closed); claim = true assume o atendimento
export async function adminReplyTicket(request, env, admin, ip, code) {
  const t = await env.DB.prepare('SELECT * FROM tickets WHERE code = ?').bind(code).first();
  if (!t) throw new HttpError(404, 'Ticket não encontrado.');
  const b = await readJson(request);
  const body = cleanText(b.message, 4000);
  const cur = tstatus(t.status);
  const wanted = T_STATUS.includes(b.status) ? b.status : null;
  // Compatibilidade: fechar/reabrir sem mensagem delega às rotas próprias.
  if (!body && wanted === 'closed') return adminSetTicketStatus(env, admin, ip, code, 'closed');
  // Ticket fechado fica BLOQUEADO: nada de responder nem assumir enquanto não for reaberto de forma explícita.
  if (cur === 'closed') {
    if (!body && wanted === 'open') return adminSetTicketStatus(env, admin, ip, code, 'open');
    throw new HttpError(409, 'Ticket fechado. Reabra o ticket antes de responder ou alterar o atendimento.');
  }
  const claim = b.claim === true && cur !== 'closed' && !(wanted === 'closed');
  let status = wanted ?? cur;
  if (body && wanted !== 'closed') status = 'in_progress';
  if (claim) status = 'in_progress';
  if (!body && !claim && status === cur) throw new HttpError(400, 'Escreva uma mensagem ou altere o status.');
  const c = await tchat(env);
  const label = adminLabel(admin), authorId = Number.isInteger(admin.id) ? admin.id : null, now = nowIso();
  const takes = claim || (!t.assigned_to && (Boolean(body) || status === 'in_progress')); // quem assume (ou responde primeiro) vira o responsável
  const assignTo = takes ? label : t.assigned_to;
  const assignId = takes ? authorId : t.assigned_admin_id ?? null;
  const pre = [], post = [];
  if (status === 'in_progress' && (claim || cur === 'open') && !body) pre.push(eventStmt(env, c, t.id, label, authorId, `${label} assumiu o atendimento`, now));
  if (status === 'closed' && cur !== 'closed') post.push(eventStmt(env, c, t.id, label, authorId, `Ticket fechado por ${label}`, now));
  const upd = c.assignee
    ? env.DB.prepare('UPDATE tickets SET updated_at = ?, status = ?, assigned_to = ?, assigned_admin_id = ? WHERE id = ?').bind(now, status, assignTo ?? null, assignId, t.id)
    : env.DB.prepare('UPDATE tickets SET updated_at = ?, status = ?, assigned_to = ? WHERE id = ?').bind(now, status, assignTo ?? null, t.id);
  const msg = body ? [c.author
    ? env.DB.prepare("INSERT INTO ticket_messages (ticket_id, author_type, author_label, author_id, body, created_at) VALUES (?, 'admin', ?, ?, ?, ?)").bind(t.id, label, authorId, body, now)
    : env.DB.prepare("INSERT INTO ticket_messages (ticket_id, author_type, author_label, body, created_at) VALUES (?, 'admin', ?, ?, ?)").bind(t.id, label, body, now)] : [];
  const before = await lastMsgId(env, t.id);
  await env.DB.batch([upd, ...pre, ...msg, ...post]);
  const note = body ? 'Você recebeu uma resposta no seu ticket.' : status === 'closed' ? 'Seu ticket foi fechado.' : 'Seu ticket está em atendimento.';
  if (body || status !== cur) await notifyUser(env, t.user_id, 'ticket', `Ticket ${code}`, note);
  await audit(env, actorLabel(admin), 'ticket.responder', 'ticket', code, { status, de: cur, assumiu: claim || undefined }, 'ok', ip);
  return json({ ok: true, ...(await ticketWithMessages(env, { ...t, status, assigned_to: assignTo ?? null, assigned_admin_id: assignId, updated_at: now }, before)) });
}

// ---------- configurações centralizadas ----------
// Chaves públicas aparecem no site; segredos NUNCA ficam aqui (somente em env do servidor).
export const SETTING_KEYS = {
  store_name: 1, logo_url: 1, primary_color: 1, description: 1, business_info: 1, terms: 1, privacy: 1, rules: 1,
  payment_instructions: 1, contact_email: 1, contact_whatsapp: 1, discord_invite: 1, notifications_enabled: 0,
  promo_title: 1, promo_text: 1, promo_coupon: 1, terms_purchase: 1, terms_refund: 1, pix_key: 1, discord_orders_channel: 0, discord_tickets_channel: 0, email_sender_name: 0, storage_note: 0,
};
export async function publicSettings(env) {
  const { results } = await env.DB.prepare('SELECT key, value FROM app_settings WHERE is_public = 1').all();
  return json({ settings: Object.fromEntries((results || []).map((r) => [r.key, r.value])) }, 200, { 'Cache-Control': 'public, max-age=30' });
}
export async function adminSettings(env) {
  const { results } = await env.DB.prepare('SELECT key, value FROM app_settings').all();
  return json({ settings: Object.fromEntries((results || []).map((r) => [r.key, r.value])), keys: Object.keys(SETTING_KEYS) });
}
export async function saveSettings(request, env, admin, ip) {
  const b = await readJson(request, 200_000);
  const stmts = [], changed = [];
  for (const [k, v] of Object.entries(b)) {
    if (!(k in SETTING_KEYS)) continue;
    const val = cleanText(v, ['terms', 'terms_purchase', 'terms_refund', 'privacy', 'rules', 'payment_instructions', 'business_info'].includes(k) ? 20000 : 500);
    if (k === 'primary_color' && val && !/^#[0-9a-fA-F]{6}$/.test(val)) throw new HttpError(400, 'Cor inválida (use #RRGGBB).');
    if ((k === 'logo_url') && val && !/^https:\/\//.test(val)) throw new HttpError(400, 'A logo deve ser um link https.');
    stmts.push(env.DB.prepare('INSERT INTO app_settings (key, value, is_public, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(k, val, SETTING_KEYS[k], nowIso()));
    changed.push(k);
  }
  if (!stmts.length) throw new HttpError(400, 'Nenhuma configuração válida enviada.');
  await env.DB.batch(stmts);
  await audit(env, actorLabel(admin), 'configuracoes.salvar', 'settings', null, { chaves: changed }, 'ok', ip);
  return json({ ok: true, saved: changed });
}

// ---------- cupons ativos para o banner da loja (somente leitura; usa a tabela coupons existente) ----------
// Mesmas regras de validade do sistema atual (ativo, dentro do período, sem esgotar o limite global de usos).
// Só devolve o que o banner precisa; nada de contagem de usos nem dados de clientes.
export async function publicCoupons(env) {
  const now = nowIso();
  const { results } = await env.DB.prepare(
    'SELECT code, kind, value, min_order_cents, ends_at, allowed_product_ids FROM coupons WHERE active = 1 AND (starts_at IS NULL OR starts_at <= ?1) AND (ends_at IS NULL OR ends_at >= ?1) AND (max_uses IS NULL OR uses < max_uses) ORDER BY id DESC LIMIT 3',
  ).bind(now).all();
  const coupons = (results || []).map((c) => ({
    code: c.code, kind: c.kind, value: c.value, min_order_cents: c.min_order_cents || 0, ends_at: c.ends_at || null, restricted: Boolean(c.allowed_product_ids),
  }));
  return json({ coupons }, 200, { 'Cache-Control': 'public, max-age=30' });
}
