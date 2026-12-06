// UPZONE commerce, customer identity, Discord and operations API.
// All secrets remain in Cloudflare bindings / environment secrets.
const enc = new TextEncoder();
const dec = new TextDecoder();
const CUSTOMER_COOKIE = 'upzone_customer_session';
const ADMIN_COOKIE = 'upzone_session';
const SESSION_SECONDS = 60 * 60 * 24 * 14;
const PASSWORD_ITERATIONS = 210000;
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const ALL_PERMISSIONS = ['manage_content','manage_customers','manage_orders','manage_vips','manage_coupons','manage_tickets','manage_staff','manage_integrations','view_activity'];

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers },
});
const fail = (status, error, extra = {}) => json({ error, ...extra }, status);
const nowIso = () => new Date().toISOString();
const uuid = () => crypto.randomUUID();
const randomToken = (bytes = 32) => {
  const value = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(value, (b) => b.toString(16).padStart(2, '0')).join('');
};
const sha256 = async (value) => new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(value)));
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const tokenHash = async (value) => hex(await sha256(value));
const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
const fromBase64url = (value) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=')), (c) => c.charCodeAt(0));
const cookie = (name, value, maxAge, secure) => `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
const clearCookie = (name, secure) => cookie(name, '', 0, secure);
const readCookie = (request, name) => (request.headers.get('Cookie') || '').split(';').map((p) => p.trim()).find((p) => p.startsWith(`${name}=`))?.slice(name.length + 1) || '';
const appUrl = (env, request) => (env.APP_URL || new URL(request.url).origin).replace(/\/$/, '');
const safeReturnPath = (value) => { const path = cleanText(value, 1200); if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return '/conta'; try { const parsed = new URL(path, 'https://upzone.invalid'); return parsed.origin === 'https://upzone.invalid' && !parsed.pathname.startsWith('/api/') ? `${parsed.pathname}${parsed.search}${parsed.hash}` : '/conta'; } catch { return '/conta'; } };
const parseJson = async (request) => { try { return await request.json(); } catch { return null; } };
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim()) && String(value).length <= 254;
const cleanText = (value, max = 500) => String(value ?? '').trim().slice(0, max);
const escapeHtml = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;').replace(/'/g, '&#39;');
const isUuid = (value) => /^[0-9a-f-]{20,40}$/i.test(String(value || ''));


async function allowCustomerAction(env, key, maxAttempts = 5, windowSeconds = 3600) {
  const now = Math.floor(Date.now() / 1000);
  const loginKey = await tokenHash(key);
  const row = await env.DB.prepare('SELECT count,window_start FROM customer_login_attempts WHERE login_key=?').bind(loginKey).first();
  if (row && now - row.window_start <= windowSeconds && row.count >= maxAttempts) return false;
  if (!row || now - row.window_start > windowSeconds) {
    await env.DB.prepare('INSERT INTO customer_login_attempts (login_key,count,window_start) VALUES (?,1,?) ON CONFLICT(login_key) DO UPDATE SET count=1,window_start=excluded.window_start').bind(loginKey, now).run();
  } else {
    await env.DB.prepare('UPDATE customer_login_attempts SET count=count+1 WHERE login_key=?').bind(loginKey).run();
  }
  return true;
}

async function derivePassword(password, saltHex) {
  const salt = saltHex ? Uint8Array.from(saltHex.match(/.{2}/g).map((x) => parseInt(x, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PASSWORD_ITERATIONS, hash: 'SHA-256' }, material, 256);
  return { hash: hex(new Uint8Array(bits)), salt: hex(salt) };
}
async function verifyPassword(password, hash, salt) {
  if (!password || !hash || !salt) return false;
  const computed = await derivePassword(password, salt);
  const a = enc.encode(computed.hash); const b = enc.encode(hash);
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function signSession(payload, secret) {
  const body = base64url(enc.encode(JSON.stringify(payload)));
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  return `${body}.${base64url(sig)}`;
}
async function readSession(token, secret) {
  if (!token || !secret) return null;
  const [body, sig] = token.split('.'); if (!body || !sig) return null;
  try {
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('HMAC', key, fromBase64url(sig), enc.encode(body)))) return null;
    const payload = JSON.parse(dec.decode(fromBase64url(body)));
    return payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
  } catch { return null; }
}
async function customerSession(request, env) {
  const payload = await readSession(readCookie(request, CUSTOMER_COOKIE), env.JWT_SECRET);
  if (!payload || payload.typ !== 'customer' || !payload.sub) return null;
  const customer = await env.DB.prepare('SELECT id,email,display_name,email_verified_at,discord_id,discord_username,avatar_url,status,created_at FROM customers WHERE id = ?').bind(payload.sub).first();
  return customer && customer.status === 'active' ? customer : null;
}
async function adminActor(request, env) {
  const payload = await readSession(readCookie(request, ADMIN_COOKIE), env.JWT_SECRET);
  if (!payload?.sub) return null;
  if (payload.sub === 'admin') return { id: 'owner', username: env.ADMIN_USER || 'owner', display_name: 'Proprietário', color: '#3b82f6', emoji: '👑', avatar_url: null, permissions: ALL_PERMISSIONS, isOwner: true };
  if (!String(payload.sub).startsWith('staff:')) return null;
  const id = String(payload.sub).slice(6);
  const row = await env.DB.prepare('SELECT id,username,display_name,color,emoji,avatar_url,permissions,active FROM admin_accounts WHERE id = ?').bind(id).first();
  if (!row || !row.active) return null;
  let permissions = []; try { permissions = JSON.parse(row.permissions); } catch { permissions = []; }
  return { ...row, permissions: permissions.filter((p) => ALL_PERMISSIONS.includes(p)), isOwner: false };
}
function can(actor, permission) { return Boolean(actor?.isOwner || actor?.permissions?.includes(permission)); }
async function requireAdmin(request, env, permission) {
  const actor = await adminActor(request, env);
  if (!actor) return { error: fail(401, 'Sessão administrativa inválida ou expirada.') };
  if (permission && !can(actor, permission)) return { error: fail(403, 'Sua conta não tem permissão para esta ação.') };
  return { actor };
}
async function logActivity(env, actor, action, targetType = null, targetId = null, details = {}) {
  await env.DB.prepare('INSERT INTO activity_logs (id,actor_type,actor_id,actor_name,action,target_type,target_id,details,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(uuid(), actor?.isOwner ? 'owner' : actor?.type || 'admin', actor?.id || 'system', actor?.display_name || actor?.username || 'Sistema', action, targetType, targetId, JSON.stringify(details), nowIso()).run();
}
async function sendEmail(env, to, subject, html) {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) return { sent: false, reason: 'resend_not_configured' };
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, html }),
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error('Resend error', response.status, detail.slice(0, 500));
      return { sent: false, reason: 'email_provider_error' };
    }
    return { sent: true };
  } catch (error) {
    console.error('Resend network error', error);
    return { sent: false, reason: 'email_network_error' };
  }
}
async function createEmailToken(env, customerId, purpose) {
  const token = randomToken(32); const expires = Math.floor(Date.now() / 1000) + (purpose === 'verify' ? 86400 : 3600);
  await env.DB.prepare('INSERT INTO customer_tokens (id,customer_id,token_hash,purpose,expires_at,created_at) VALUES (?,?,?,?,?,?)')
    .bind(uuid(), customerId, await tokenHash(token), purpose, expires, nowIso()).run();
  return token;
}
async function getProducts(env) {
  const row = await env.DB.prepare("SELECT value FROM content WHERE key = 'products'").first();
  try { const list = JSON.parse(row?.value || '[]'); return Array.isArray(list) ? list : []; } catch { return []; }
}
function priceToCents(product) {
  if (Number.isFinite(Number(product.priceAmount)) && Number(product.priceAmount) >= 0 && String(product.priceAmount).trim() !== '') return Math.round(Number(product.priceAmount) * 100);
  if (Number.isInteger(product.priceCents) && product.priceCents >= 0) return product.priceCents;
  const match = String(product.price || '').replace(/\s/g, '').match(/(?:R\$)?([0-9.]+),([0-9]{2})/i);
  if (!match) return null;
  return Math.round(Number(match[1].replace(/\./g, '')) * 100 + Number(match[2]));
}
function productDays(product) {
  if (Number.isFinite(Number(product.vipDays)) && Number(product.vipDays) > 0) return Math.min(3650, Math.floor(Number(product.vipDays)));
  return /ano|annual|year/i.test(String(product.period || '')) ? 365 : 30;
}
async function sendDiscord(env, path, method = 'POST', body = null) {
  if (!env.DISCORD_BOT_TOKEN) return { ok: false, reason: 'discord_bot_not_configured' };
  try {
    const response = await fetch(`https://discord.com/api/v10${path}`, {
      method,
      headers: { Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`, 'Content-Type': 'application/json' },
      body: body === null ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error('Discord API error', response.status, detail.slice(0, 500));
      return { ok: false, status: response.status, reason: 'discord_api_error' };
    }
    if (response.status === 204) return { ok: true };
    return { ok: true, data: await response.json().catch(() => ({})) };
  } catch (error) {
    console.error('Discord network error', error);
    return { ok: false, reason: 'discord_network_error' };
  }
}
async function grantDiscordRole(env, guildId, userId, roleId) {
  if (!guildId || !userId || !roleId) return { ok: false, reason: 'missing_discord_configuration' };
  return sendDiscord(env, `/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleId)}`, 'PUT', {});
}
async function removeDiscordRole(env, guildId, userId, roleId) {
  if (!guildId || !userId || !roleId) return { ok: false, reason: 'missing_discord_configuration' };
  return sendDiscord(env, `/guilds/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}/roles/${encodeURIComponent(roleId)}`, 'DELETE');
}
async function syncPendingDiscordRoles(env) {
  if (!env.DISCORD_BOT_TOKEN || !env.DISCORD_GUILD_ID) return 0;
  const pending = await env.DB.prepare("SELECT o.id,c.discord_id FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.status='approved' AND o.discord_role_sync='pending' AND c.discord_id IS NOT NULL ORDER BY o.approved_at ASC LIMIT 100").all();
  let synced = 0;
  for (const order of pending.results || []) {
    const rows = await env.DB.prepare("SELECT DISTINCT discord_role_id FROM vip_entitlements WHERE order_id=? AND status='active' AND expires_at>? AND discord_role_id IS NOT NULL").bind(order.id, nowIso()).all();
    const roles = (rows.results || []).map((row) => row.discord_role_id).filter(Boolean);
    if (!roles.length) {
      await env.DB.prepare("UPDATE orders SET discord_role_sync='not_required' WHERE id=? AND discord_role_sync='pending'").bind(order.id).run();
      continue;
    }
    const results = await Promise.all(roles.map((role) => grantDiscordRole(env, env.DISCORD_GUILD_ID, order.discord_id, role)));
    if (results.every((result) => result.ok)) {
      const update = await env.DB.prepare("UPDATE orders SET discord_role_sync='synced' WHERE id=? AND discord_role_sync='pending'").bind(order.id).run();
      if (Number(update.meta?.changes || 0) === 1) synced += 1;
    }
  }
  return synced;
}
async function expirePendingOrders(env) {
  const cutoff = new Date(Date.now() - 7 * 86400000).toISOString();
  const stale = await env.DB.prepare("SELECT id,coupon_code FROM orders WHERE status IN ('pending_payment','proof_rejected') AND created_at<?").bind(cutoff).all();
  for (const order of stale.results || []) {
    const expired = await env.DB.prepare("UPDATE orders SET status='expired',updated_at=? WHERE id=? AND status IN ('pending_payment','proof_rejected')").bind(nowIso(), order.id).run();
    if (Number(expired.meta?.changes || 0) === 1 && order.coupon_code) {
      await env.DB.prepare('UPDATE coupons SET used_count=MAX(0,used_count-1),updated_at=? WHERE code=?').bind(nowIso(), order.coupon_code).run();
    }
  }
  return stale.results?.length || 0;
}
async function expireVips(env) {
  const now = nowIso();
  const expired = await env.DB.prepare("SELECT v.id,v.discord_role_id,c.discord_id FROM vip_entitlements v JOIN customers c ON c.id=v.customer_id WHERE v.status='active' AND v.expires_at <= ?").bind(now).all();
  for (const vip of expired.results || []) {
    await env.DB.prepare("UPDATE vip_entitlements SET status='expired',updated_at=? WHERE id=? AND status='active'").bind(now, vip.id).run();
    if (vip.discord_role_id && vip.discord_id && env.DISCORD_GUILD_ID) {
      const stillValid = await env.DB.prepare("SELECT COUNT(*) AS n FROM vip_entitlements WHERE customer_id=(SELECT customer_id FROM vip_entitlements WHERE id=?) AND discord_role_id=? AND status='active' AND expires_at>?").bind(vip.id, vip.discord_role_id, now).first();
      if (!stillValid?.n) await removeDiscordRole(env, env.DISCORD_GUILD_ID, vip.discord_id, vip.discord_role_id);
    }
  }
  return expired.results?.length || 0;
}
async function discordTicketChannel(env, ticket, customer) {
  if (!env.DISCORD_BOT_TOKEN || !env.DISCORD_GUILD_ID || !env.DISCORD_TICKET_CATEGORY_ID || !env.DISCORD_SUPPORT_ROLE_ID || !customer.discord_id) return null;
  const safeName = `ticket-${ticket.id.slice(0, 7)}`;
  const created = await sendDiscord(env, `/guilds/${env.DISCORD_GUILD_ID}/channels`, 'POST', {
    name: safeName, type: 0, parent_id: env.DISCORD_TICKET_CATEGORY_ID,
    topic: `UPZONE ticket ${ticket.id} | Cliente ${customer.email}`,
    permission_overwrites: [
      { id: env.DISCORD_GUILD_ID, type: 0, deny: '1024' },
      { id: customer.discord_id, type: 1, allow: '68608' },
      ...(env.DISCORD_SUPPORT_ROLE_ID ? [{ id: env.DISCORD_SUPPORT_ROLE_ID, type: 0, allow: '68608' }] : []),
    ],
  });
  if (!created.ok || !created.data?.id) return null;
  await sendDiscord(env, `/channels/${created.data.id}/messages`, 'POST', { content: `**Novo ticket UPZONE**\nAssunto: ${ticket.subject}\nCliente: ${customer.display_name} (${customer.email})\nID: ${ticket.id}`, allowed_mentions: { parse: [] } });
  return created.data.id;
}
async function discordTicketMessage(env, channelId, author, message) {
  if (!channelId) return false;
  const result = await sendDiscord(env, `/channels/${channelId}/messages`, 'POST', { content: `**${author}**\n${message.slice(0, 1800)}`, allowed_mentions: { parse: [] } });
  return result.ok;
}
async function readCustomerOrder(env, orderId, customerId) {
  return env.DB.prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ?').bind(orderId, customerId).first();
}
async function customerMe(request, env, secure) {
  const customer = await customerSession(request, env);
  if (!customer) return json({ authenticated: false });
  await Promise.all([expireVips(env), expirePendingOrders(env)]);
  await syncPendingDiscordRoles(env);
  const [orders, vips, tickets, orderItems] = await Promise.all([
    env.DB.prepare('SELECT id,status,total_cents,currency,created_at,updated_at,(SELECT COUNT(*) FROM order_items i WHERE i.order_id=orders.id) AS item_count FROM orders WHERE customer_id=? ORDER BY created_at DESC LIMIT 30').bind(customer.id).all(),
    env.DB.prepare("SELECT id,product_name,starts_at,expires_at,status FROM vip_entitlements WHERE customer_id=? ORDER BY created_at DESC LIMIT 30").bind(customer.id).all(),
    env.DB.prepare('SELECT id,subject,category,status,created_at,updated_at FROM tickets WHERE customer_id=? ORDER BY updated_at DESC LIMIT 30').bind(customer.id).all(),
    env.DB.prepare('SELECT i.order_id,i.product_name,i.quantity,i.unit_price_cents,i.vip_days FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.customer_id=? ORDER BY o.created_at DESC').bind(customer.id).all(),
  ]);
  const productsByOrder = new Map();
  for (const item of orderItems.results || []) { const group = productsByOrder.get(item.order_id) || []; group.push(item); productsByOrder.set(item.order_id, group); }
  const purchases = (orders.results || []).map((order) => ({ ...order, items: productsByOrder.get(order.id) || [] }));
  return json({ authenticated: true, customer, orders: purchases, vips: vips.results || [], tickets: tickets.results || [] });
}

async function registerCustomer(request, env, secure) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (!(await allowCustomerAction(env, `register:${ip}`, 5, 3600))) return fail(429, 'Muitas tentativas de cadastro. Tente novamente mais tarde.');
  const body = await parseJson(request);
  const email = cleanText(body?.email, 254).toLowerCase(); const name = cleanText(body?.displayName, 80); const password = String(body?.password || '');
  if (!isEmail(email) || name.length < 2 || password.length < 10 || password.length > 128) return fail(400, 'Informe um e-mail válido, nome e senha com pelo menos 10 caracteres.');
  const exists = await env.DB.prepare('SELECT id FROM customers WHERE email=?').bind(email).first();
  if (exists) return fail(409, 'Já existe uma conta com este e-mail.');
  const pass = await derivePassword(password);
  const id = uuid(); const now = nowIso();
  await env.DB.prepare('INSERT INTO customers (id,email,display_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
    .bind(id, email, name, pass.hash, pass.salt, now, now).run();
  const customer = { id, email, display_name: name };
  const token = await createEmailToken(env, id, 'verify');
  const link = `${appUrl(env, request)}/verificar-email?token=${encodeURIComponent(token)}`;
  const mail = await sendEmail(env, email, 'Confirme seu e-mail — UPZONE', `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#111"><h1>Bem-vindo à UPZONE, ${name.replace(/[<>]/g, '')}!</h1><p>Confirme seu endereço de e-mail para ativar sua conta:</p><p><a href="${link}" style="display:inline-block;padding:13px 20px;background:#2563eb;color:white;text-decoration:none;border-radius:8px">Confirmar e-mail</a></p><p>Este link expira em 24 horas. Se você não criou esta conta, ignore esta mensagem.</p></div>`);
  await logActivity(env, { id, display_name: name, type: 'customer' }, 'customer.registered', 'customer', id);
  return json({ ok: true, verificationRequired: true, verificationSent: mail.sent, message: mail.sent ? 'Conta criada. Confira seu e-mail para confirmar o cadastro.' : 'Conta criada, mas o envio de e-mail ainda não está configurado no servidor.' }, 201);
}
async function verifyEmail(request, env) {
  const body = await parseJson(request); const token = cleanText(body?.token, 128);
  if (token.length < 32) return fail(400, 'Link de confirmação inválido.');
  const row = await env.DB.prepare("SELECT id,customer_id FROM customer_tokens WHERE token_hash=? AND purpose='verify' AND used_at IS NULL AND expires_at>? ").bind(await tokenHash(token), Math.floor(Date.now() / 1000)).first();
  if (!row) return fail(400, 'Link inválido ou expirado. Solicite um novo e-mail.');
  const now = nowIso();
  const consumed = await env.DB.prepare("UPDATE customer_tokens SET used_at=? WHERE id=? AND used_at IS NULL AND expires_at>? RETURNING customer_id")
    .bind(now, row.id, Math.floor(Date.now() / 1000)).first();
  if (!consumed) return fail(400, 'Link inválido ou já utilizado. Solicite um novo e-mail.');
  await env.DB.prepare('UPDATE customers SET email_verified_at=?,updated_at=? WHERE id=?').bind(now, now, consumed.customer_id).run();
  return json({ ok: true, message: 'E-mail confirmado. Você já pode entrar na sua conta.' });
}
async function resendVerification(request, env) {
  const body = await parseJson(request); const email = cleanText(body?.email, 254).toLowerCase();
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (!(await allowCustomerAction(env, `resend:${ip}:${email}`, 3, 3600))) return fail(429, 'Muitos pedidos de reenvio. Aguarde antes de tentar novamente.');
  if (isEmail(email)) {
    const c = await env.DB.prepare('SELECT id,email,display_name,email_verified_at FROM customers WHERE email=?').bind(email).first();
    if (c && !c.email_verified_at) {
      const token = await createEmailToken(env, c.id, 'verify');
      const link = `${appUrl(env, request)}/verificar-email?token=${encodeURIComponent(token)}`;
      await sendEmail(env, c.email, 'Confirme seu e-mail — UPZONE', `<p>Olá ${escapeHtml(c.display_name)},</p><p><a href="${link}">Confirmar meu e-mail</a></p>`);
    }
  }
  return json({ ok: true, message: 'Se existir uma conta pendente com esse e-mail, enviaremos um novo link.' });
}
async function customerLogin(request, env, secure) {
  const body = await parseJson(request); const email = cleanText(body?.email, 254).toLowerCase(); const password = String(body?.password || '');
  const loginKey = await tokenHash(`${request.headers.get('CF-Connecting-IP') || 'local'}|${email}`); const nowSeconds = Math.floor(Date.now()/1000);
  const throttle = await env.DB.prepare('SELECT count,window_start FROM customer_login_attempts WHERE login_key=?').bind(loginKey).first();
  if (throttle && nowSeconds - throttle.window_start <= 900 && throttle.count >= 10) return fail(429, 'Muitas tentativas. Aguarde 15 minutos.');
  if (!throttle || nowSeconds - throttle.window_start > 900) await env.DB.prepare('INSERT INTO customer_login_attempts (login_key,count,window_start) VALUES (?,1,?) ON CONFLICT(login_key) DO UPDATE SET count=1,window_start=excluded.window_start').bind(loginKey, nowSeconds).run();
  else await env.DB.prepare('UPDATE customer_login_attempts SET count=count+1 WHERE login_key=?').bind(loginKey).run();
  const customer = await env.DB.prepare('SELECT id,email,display_name,password_hash,password_salt,email_verified_at,status FROM customers WHERE email=?').bind(email).first();
  const valid = customer ? await verifyPassword(password, customer.password_hash, customer.password_salt) : false;
  if (!valid || customer.status !== 'active') return fail(401, 'E-mail ou senha incorretos.');
  await env.DB.prepare('DELETE FROM customer_login_attempts WHERE login_key=?').bind(loginKey).run();
  if (!customer.email_verified_at) return fail(403, 'Confirme seu e-mail antes de entrar.', { verificationRequired: true });
  const token = await signSession({ sub: customer.id, typ: 'customer', exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }, env.JWT_SECRET);
  await env.DB.prepare('INSERT INTO customer_sessions_audit (id,customer_id,created_at,ip_hash,user_agent) VALUES (?,?,?,?,?)')
    .bind(uuid(), customer.id, nowIso(), await tokenHash(request.headers.get('CF-Connecting-IP') || 'local'), cleanText(request.headers.get('User-Agent'), 250)).run();
  await logActivity(env, { id: customer.id, display_name: customer.display_name, type: 'customer' }, 'customer.login', 'customer', customer.id);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(CUSTOMER_COOKIE, token, SESSION_SECONDS, secure) });
}
async function forgotPassword(request, env) {
  const body = await parseJson(request); const email = cleanText(body?.email, 254).toLowerCase();
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  if (!(await allowCustomerAction(env, `forgot:${ip}:${email}`, 3, 3600))) return fail(429, 'Muitos pedidos de recuperação. Aguarde antes de tentar novamente.');
  if (isEmail(email)) {
    const customer = await env.DB.prepare('SELECT id,email,display_name FROM customers WHERE email=? AND status=\'active\'').bind(email).first();
    if (customer) {
      const token = await createEmailToken(env, customer.id, 'reset');
      const link = `${appUrl(env, request)}/redefinir-senha?token=${encodeURIComponent(token)}`;
      await sendEmail(env, email, 'Redefinição de senha — UPZONE', `<div style="font-family:Arial,sans-serif"><h2>Redefinir senha</h2><p>Olá ${escapeHtml(customer.display_name)},</p><p><a href="${link}">Criar uma nova senha</a></p><p>O link expira em uma hora. Se não foi você, ignore esta mensagem.</p></div>`);
    }
  }
  return json({ ok: true, message: 'Se existir uma conta com esse e-mail, enviaremos as instruções.' });
}
async function resetPassword(request, env) {
  const body = await parseJson(request); const token = cleanText(body?.token, 128); const password = String(body?.password || '');
  if (password.length < 10 || password.length > 128) return fail(400, 'A nova senha deve ter entre 10 e 128 caracteres.');
  const row = await env.DB.prepare("SELECT id,customer_id FROM customer_tokens WHERE token_hash=? AND purpose='reset' AND used_at IS NULL AND expires_at>? ").bind(await tokenHash(token), Math.floor(Date.now() / 1000)).first();
  if (!row) return fail(400, 'Link inválido ou expirado. Solicite outra redefinição.');
  const pass = await derivePassword(password); const now = nowIso();
  const consumed = await env.DB.prepare("UPDATE customer_tokens SET used_at=? WHERE id=? AND used_at IS NULL AND expires_at>? RETURNING customer_id")
    .bind(now, row.id, Math.floor(Date.now() / 1000)).first();
  if (!consumed) return fail(400, 'Link inválido ou já utilizado. Solicite outra redefinição.');
  await env.DB.prepare('UPDATE customers SET password_hash=?,password_salt=?,updated_at=? WHERE id=?').bind(pass.hash, pass.salt, now, consumed.customer_id).run();
  return json({ ok: true, message: 'Senha alterada. Entre novamente.' });
}

async function startOAuth(request, env, provider) {
  const isDiscord = provider === 'discord';
  const clientId = isDiscord ? env.DISCORD_CLIENT_ID : env.GOOGLE_CLIENT_ID;
  if (!clientId || !(isDiscord ? env.DISCORD_CLIENT_SECRET : env.GOOGLE_CLIENT_SECRET)) return fail(503, `Login ${provider} ainda não está configurado no servidor.`);
  const state = randomToken(24); const expires = Math.floor(Date.now() / 1000) + 600;
  const returnTo = safeReturnPath(new URL(request.url).searchParams.get('return_to') || '/conta');
  await env.DB.prepare('INSERT INTO oauth_states (state,provider,redirect_to,expires_at,created_at) VALUES (?,?,?,?,?)').bind(state, provider, returnTo, expires, nowIso()).run();
  const callback = `${appUrl(env, request)}/api/oauth/${provider}/callback`;
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: callback, response_type: 'code', state });
  if (isDiscord) params.set('scope', 'identify email');
  else { params.set('scope', 'openid email profile'); params.set('access_type', 'online'); }
  const host = isDiscord ? 'https://discord.com/oauth2/authorize' : 'https://accounts.google.com/o/oauth2/v2/auth';
  return new Response(null, { status: 302, headers: { Location: `${host}?${params.toString()}`, 'Set-Cookie': cookie('upzone_oauth_state', state, 600, new URL(request.url).protocol === 'https:') } });
}
async function oauthCallback(request, env, provider, secure) {
  const url = new URL(request.url); const code = url.searchParams.get('code'); const state = url.searchParams.get('state');
  if (!code || !state) return Response.redirect(`${appUrl(env, request)}/entrar?erro=oauth_cancelado`, 302);
  const stateRow = await env.DB.prepare('SELECT state,redirect_to FROM oauth_states WHERE state=? AND provider=? AND expires_at>?').bind(state, provider, Math.floor(Date.now() / 1000)).first();
  if (!stateRow || readCookie(request, 'upzone_oauth_state') !== state) return new Response(null, { status: 302, headers: { Location: `${appUrl(env, request)}/entrar?erro=oauth_state`, 'Set-Cookie': clearCookie('upzone_oauth_state', secure) } });
  await env.DB.prepare('DELETE FROM oauth_states WHERE state=?').bind(state).run();
  const discord = provider === 'discord'; const callback = `${appUrl(env, request)}/api/oauth/${provider}/callback`;
  const params = new URLSearchParams({ client_id: discord ? env.DISCORD_CLIENT_ID : env.GOOGLE_CLIENT_ID, client_secret: discord ? env.DISCORD_CLIENT_SECRET : env.GOOGLE_CLIENT_SECRET, code, grant_type: 'authorization_code', redirect_uri: callback });
  const tokenResponse = await fetch(discord ? 'https://discord.com/api/v10/oauth2/token' : 'https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: params.toString() });
  if (!tokenResponse.ok) return Response.redirect(`${appUrl(env, request)}/entrar?erro=oauth_token`, 302);
  const tokenData = await tokenResponse.json();
  const profileResponse = await fetch(discord ? 'https://discord.com/api/v10/users/@me' : 'https://www.googleapis.com/oauth2/v2/userinfo', { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
  if (!profileResponse.ok) return Response.redirect(`${appUrl(env, request)}/entrar?erro=oauth_profile`, 302);
  const profile = await profileResponse.json();
  const email = cleanText(profile.email, 254).toLowerCase();
  if (!isEmail(email) || (discord && profile.verified !== true) || (!discord && profile.verified_email !== true)) return Response.redirect(`${appUrl(env, request)}/entrar?erro=email_nao_verificado`, 302);
  const externalId = String(profile.id || profile.sub || '');
  const existing = await env.DB.prepare(discord ? 'SELECT * FROM customers WHERE discord_id=? OR email=?' : 'SELECT * FROM customers WHERE google_sub=? OR email=?').bind(externalId, email).first();
  const now = nowIso(); let customerId;
  if (existing) {
    customerId = existing.id;
    await env.DB.prepare(discord
      ? 'UPDATE customers SET discord_id=?,discord_username=?,email_verified_at=COALESCE(email_verified_at,?),avatar_url=COALESCE(?,avatar_url),updated_at=? WHERE id=?'
      : 'UPDATE customers SET google_sub=?,email_verified_at=COALESCE(email_verified_at,?),avatar_url=COALESCE(?,avatar_url),updated_at=? WHERE id=?')
      .bind(...(discord ? [externalId, cleanText(profile.username, 100), now, discordAvatar(profile), now, customerId] : [externalId, now, cleanText(profile.picture, 500), now, customerId])).run();
  } else {
    customerId = uuid();
    await env.DB.prepare('INSERT INTO customers (id,email,display_name,email_verified_at,discord_id,discord_username,google_sub,avatar_url,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(customerId, email, cleanText(discord ? profile.global_name || profile.username : profile.name, 80) || email.split('@')[0], now, discord ? externalId : null, discord ? cleanText(profile.username, 100) : null, discord ? null : externalId, discord ? discordAvatar(profile) : cleanText(profile.picture, 500), now, now).run();
  }
  const token = await signSession({ sub: customerId, typ: 'customer', exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }, env.JWT_SECRET);
  const headers = new Headers({ Location: `${appUrl(env, request)}${safeReturnPath(stateRow.redirect_to)}` });
  headers.append('Set-Cookie', cookie(CUSTOMER_COOKIE, token, SESSION_SECONDS, secure));
  headers.append('Set-Cookie', clearCookie('upzone_oauth_state', secure));
  return new Response(null, { status: 302, headers });
}
function discordAvatar(profile) { return profile.avatar ? `https://cdn.discordapp.com/avatars/${profile.id}/${profile.avatar}.png?size=256` : null; }

async function createOrder(request, env, customer) {
  const body = await parseJson(request); const items = Array.isArray(body?.items) ? body.items : [];
  if (!items.length || items.length > 20) return fail(400, 'Carrinho vazio ou inválido.');
  const products = await getProducts(env); const orderItems = []; let subtotal = 0;
  for (const entry of items) {
    const product = products.find((p) => String(p.id) === String(entry.productId) && p.available !== false);
    const quantity = Math.max(1, Math.min(10, Math.floor(Number(entry.quantity) || 1)));
    if (!product) return fail(400, 'Um dos produtos não está mais disponível. Atualize a loja.');
    const price = priceToCents(product);
    if (price === null || price <= 0) return fail(409, `O preço de ${product.name} não tem valor numérico configurado no painel.`);
    subtotal += price * quantity;
    orderItems.push({ product, quantity, price, days: productDays(product) });
  }
  if (subtotal > 100000000) return fail(400, 'Valor do carrinho excede o limite permitido.');
  let discordUserId = customer.discord_id || null;
  let discordPurchaseHash = null;
  if (body?.discordToken) {
    discordPurchaseHash = await tokenHash(cleanText(body.discordToken, 128));
    const purchaseLink = await env.DB.prepare('SELECT discord_user_id,product_id FROM discord_purchase_links WHERE token_hash=? AND used_at IS NULL AND expires_at>?').bind(discordPurchaseHash, Math.floor(Date.now() / 1000)).first();
    if (!purchaseLink || !orderItems.some((entry) => String(entry.product.id) === purchaseLink.product_id)) return fail(400, 'Link de compra do Discord inválido, expirado ou associado a outro produto.');
    discordUserId = purchaseLink.discord_user_id;
    const linkedElsewhere = await env.DB.prepare('SELECT id FROM customers WHERE discord_id=? AND id<>?').bind(discordUserId, customer.id).first();
    if (linkedElsewhere) return fail(409, 'Esta conta Discord já está vinculada a outro cliente. Entre com a conta correspondente.');
  }
  let discount = 0; let couponCode = null;
  if (body?.coupon) {
    couponCode = cleanText(body.coupon, 40).toUpperCase();
    const coupon = await env.DB.prepare("SELECT * FROM coupons WHERE code=? AND active=1 AND (starts_at IS NULL OR starts_at<=?) AND (expires_at IS NULL OR expires_at>=?)").bind(couponCode, nowIso(), nowIso()).first();
    if (!coupon || (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) || subtotal < coupon.min_total_cents) return fail(400, 'Cupom inválido, expirado ou fora das condições de uso.');
    discount = coupon.discount_type === 'percent' ? Math.floor(subtotal * Math.min(100, coupon.discount_value) / 100) : Math.min(subtotal, coupon.discount_value);
  }
  if (discount > subtotal) discount = subtotal;
  const total = subtotal - discount;
  const orderId = uuid(); const now = nowIso();
  let couponReserved = false; let discordReserved = false;
  if (discordPurchaseHash) {
    const reserved = await env.DB.prepare('UPDATE discord_purchase_links SET used_at=? WHERE token_hash=? AND used_at IS NULL AND expires_at>? RETURNING token_hash')
      .bind(now, discordPurchaseHash, Math.floor(Date.now() / 1000)).first();
    if (!reserved) return fail(409, 'Este link de compra do Discord já foi usado ou expirou. Gere um novo comando /comprar.');
    discordReserved = true;
  }
  if (couponCode) {
    const reserved = await env.DB.prepare('UPDATE coupons SET used_count=used_count+1,updated_at=? WHERE code=? AND active=1 AND (starts_at IS NULL OR starts_at<=?) AND (expires_at IS NULL OR expires_at>=?) AND (max_uses IS NULL OR used_count<max_uses) RETURNING id')
      .bind(now, couponCode, now, now).first();
    if (!reserved) {
      if (discordReserved) await env.DB.prepare('UPDATE discord_purchase_links SET used_at=NULL WHERE token_hash=?').bind(discordPurchaseHash).run();
      return fail(409, 'O cupom acabou de esgotar ou deixou de ser válido.');
    }
    couponReserved = true;
  }
  const statements = [env.DB.prepare('INSERT INTO orders (id,customer_id,status,subtotal_cents,discount_cents,total_cents,currency,coupon_code,payment_method,created_at,updated_at,discord_user_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
    .bind(orderId, customer.id, 'pending_payment', subtotal, discount, total, 'BRL', couponCode, 'manual', now, now, discordUserId)];
  for (const item of orderItems) statements.push(env.DB.prepare('INSERT INTO order_items (id,order_id,product_id,product_name,quantity,unit_price_cents,vip_days,discord_role_id) VALUES (?,?,?,?,?,?,?,?)')
    .bind(uuid(), orderId, String(item.product.id), cleanText(item.product.name, 100), item.quantity, item.price, item.days, cleanText(item.product.discordRoleId || env.DISCORD_VIP_ROLE_DEFAULT, 40) || null));
  if (discordPurchaseHash) statements.push(env.DB.prepare('UPDATE customers SET discord_id=COALESCE(discord_id,?),updated_at=? WHERE id=?').bind(discordUserId, now, customer.id));
  try {
    await env.DB.batch(statements);
  } catch (error) {
    if (couponReserved) await env.DB.prepare('UPDATE coupons SET used_count=MAX(0,used_count-1),updated_at=? WHERE code=?').bind(nowIso(), couponCode).run();
    if (discordReserved) await env.DB.prepare('UPDATE discord_purchase_links SET used_at=NULL WHERE token_hash=?').bind(discordPurchaseHash).run();
    throw error;
  }
  await logActivity(env, { id: customer.id, display_name: customer.display_name, type: 'customer' }, 'order.created', 'order', orderId, { total_cents: total, items: orderItems.length });
  return json({ ok: true, order: { id: orderId, status: 'pending_payment', subtotal_cents: subtotal, discount_cents: discount, total_cents: total, currency: 'BRL' }, payment: { method: 'manual', instructions: 'A loja informará os dados de pagamento configurados pelo proprietário. Envie o comprovante nesta página.' } }, 201);
}
async function uploadProof(request, env, customer, orderId) {
  const order = await readCustomerOrder(env, orderId, customer.id);
  if (!order) return fail(404, 'Pedido não encontrado.');
  if (!['pending_payment','proof_rejected'].includes(order.status)) return fail(409, 'Este pedido não aceita novos comprovantes.');
  if (!env.R2_BUCKET) return fail(503, 'Upload não configurado: vincule um bucket R2 ao binding R2_BUCKET.');
  const form = await request.formData(); const file = form.get('proof');
  if (!file || typeof file.arrayBuffer !== 'function') return fail(400, 'Selecione um arquivo de comprovante.');
  if (file.size <= 0 || file.size > MAX_PROOF_BYTES) return fail(413, 'O comprovante deve ter até 5 MB.');
  const allowed = ['image/jpeg','image/png','image/webp','application/pdf'];
  if (!allowed.includes(file.type)) return fail(400, 'Formato inválido. Envie JPG, PNG, WEBP ou PDF.');
  const bytes = await file.arrayBuffer();
  const head = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 12));
  const isJpeg = head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  const isPng = head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
  const isWebp = head.length >= 12 && String.fromCharCode(...head.slice(0, 4)) === 'RIFF' && String.fromCharCode(...head.slice(8, 12)) === 'WEBP';
  const isPdf = head.length >= 5 && String.fromCharCode(...head.slice(0, 5)) === '%PDF-';
  if ((file.type === 'image/jpeg' && !isJpeg) || (file.type === 'image/png' && !isPng) || (file.type === 'image/webp' && !isWebp) || (file.type === 'application/pdf' && !isPdf)) {
    return fail(400, 'O conteúdo do arquivo não corresponde ao formato informado.');
  }
  const key = `proofs/${customer.id}/${orderId}/${uuid()}`;
  try {
    await env.R2_BUCKET.put(key, bytes, { httpMetadata: { contentType: file.type } });
  } catch (error) {
    console.error('R2 proof upload failed', error);
    return fail(502, 'Não foi possível armazenar o comprovante. Tente novamente.');
  }
  const now = nowIso();
  try {
    const updated = await env.DB.prepare("UPDATE orders SET proof_key=?,proof_content_type=?,proof_uploaded_at=?,status='pending_review',updated_at=? WHERE id=? AND customer_id=? AND status=?")
      .bind(key, file.type, now, now, orderId, customer.id, order.status).run();
    if (Number(updated.meta?.changes || 0) !== 1) {
      await env.R2_BUCKET.delete(key).catch(() => {});
      return fail(409, 'O pedido foi atualizado por outro processo. Atualize a página e tente novamente.');
    }
  } catch (error) {
    await env.R2_BUCKET.delete(key).catch(() => {});
    throw error;
  }
  return json({ ok: true, message: 'Comprovante enviado para análise administrativa.' });
}

async function readProof(env, orderId) {
  if (!env.R2_BUCKET) return fail(503, 'R2 não configurado.');
  const order = await env.DB.prepare('SELECT proof_key,proof_content_type FROM orders WHERE id=?').bind(orderId).first();
  if (!order?.proof_key) return fail(404, 'Comprovante não encontrado.');
  const object = await env.R2_BUCKET.get(order.proof_key);
  if (!object) return fail(404, 'Arquivo não encontrado no R2.');
  return new Response(object.body, { headers: { 'Content-Type': order.proof_content_type || 'application/octet-stream', 'Content-Disposition': 'attachment; filename=upzone-comprovante', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } });
}
async function createTicket(request, env, customer) {
  const body = await parseJson(request); const subject = cleanText(body?.subject, 120); const message = cleanText(body?.message, 3000); const category = cleanText(body?.category || 'Geral', 40);
  if (subject.length < 4 || message.length < 5) return fail(400, 'Informe um assunto e uma mensagem com pelo menos 5 caracteres.');
  const id = uuid(); const now = nowIso();
  await env.DB.prepare('INSERT INTO tickets (id,customer_id,subject,category,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').bind(id, customer.id, subject, category, 'open', now, now).run();
  await env.DB.prepare('INSERT INTO ticket_messages (id,ticket_id,sender_type,sender_id,sender_name,message,created_at) VALUES (?,?,?,?,?,?,?)').bind(uuid(), id, 'customer', customer.id, customer.display_name, message, now).run();
  const channelId = await discordTicketChannel(env, { id, subject }, customer);
  if (channelId) await env.DB.prepare('UPDATE tickets SET discord_channel_id=? WHERE id=?').bind(channelId, id).run();
  await logActivity(env, { id: customer.id, display_name: customer.display_name, type: 'customer' }, 'ticket.created', 'ticket', id, { discord_sync: Boolean(channelId) });
  return json({ ok: true, ticket: { id, subject, category, status: 'open', discordSynced: Boolean(channelId) }, warning: channelId ? null : 'Ticket salvo no site. A sincronização com Discord depende da configuração do bot e permissões.' }, 201);
}
async function ticketMessages(request, env, customer, ticketId) {
  const ticket = await env.DB.prepare('SELECT id,customer_id,subject,category,status,discord_channel_id,created_at,updated_at FROM tickets WHERE id=? AND customer_id=?').bind(ticketId, customer.id).first();
  if (!ticket) return fail(404, 'Ticket não encontrado.');
  if (request.method === 'GET') {
    const rows = await env.DB.prepare('SELECT id,sender_type,sender_name,message,created_at FROM ticket_messages WHERE ticket_id=? ORDER BY created_at ASC').bind(ticketId).all();
    return json({ ticket, messages: rows.results || [] });
  }
  const body = await parseJson(request); const message = cleanText(body?.message, 3000);
  if (message.length < 2) return fail(400, 'Escreva uma mensagem.');
  if (ticket.status === 'closed') return fail(409, 'Este ticket está fechado.');
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO ticket_messages (id,ticket_id,sender_type,sender_id,sender_name,message,created_at) VALUES (?,?,?,?,?,?,?)').bind(uuid(), ticketId, 'customer', customer.id, customer.display_name, message, now),
    env.DB.prepare('UPDATE tickets SET updated_at=? WHERE id=?').bind(now, ticketId),
  ]);
  const synced = await discordTicketMessage(env, ticket.discord_channel_id, customer.display_name, message);
  return json({ ok: true, discordSynced: synced });
}

async function adminOverview(env) {
  const queries = await Promise.all([
    env.DB.prepare('SELECT COUNT(*) AS n FROM customers').first(),
    env.DB.prepare('SELECT COUNT(*) AS n FROM orders').first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE status='pending_review'").first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM vip_entitlements WHERE status='active' AND expires_at>?").bind(nowIso()).first(),
    env.DB.prepare("SELECT COUNT(*) AS n FROM tickets WHERE status IN ('open','in_progress')").first(),
    env.DB.prepare('SELECT COALESCE(SUM(total_cents),0) AS n FROM orders WHERE status=\'approved\'').first(),
  ]);
  return { customers: queries[0]?.n || 0, orders: queries[1]?.n || 0, pendingOrders: queries[2]?.n || 0, activeVips: queries[3]?.n || 0, openTickets: queries[4]?.n || 0, revenueCents: queries[5]?.n || 0 };
}
async function approveOrder(env, actor, orderId, action, body = {}) {
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(orderId).first();
  if (!order) return fail(404, 'Pedido não encontrado.');
  if (action === 'reject') {
    if (!['pending_payment','pending_review'].includes(order.status)) return fail(409, 'Este pedido não pode ser recusado neste estado.');
    const now = nowIso();
    const rejected = await env.DB.prepare("UPDATE orders SET status='proof_rejected',admin_note=?,updated_at=? WHERE id=? AND status IN ('pending_payment','pending_review')").bind(cleanText(body.note || 'Comprovante não aprovado.', 500), now, orderId).run();
    if (Number(rejected.meta?.changes || 0) !== 1) return fail(409, 'Este pedido já foi processado por outro administrador.');
    // Keep the coupon reservation while the customer can still submit a corrected proof.
    // It is released only when the unpaid order expires.
    await logActivity(env, actor, 'order.rejected', 'order', orderId, { note: cleanText(body.note, 500) });
    const customer = await env.DB.prepare('SELECT email,display_name FROM customers WHERE id=?').bind(order.customer_id).first();
    if (customer) await sendEmail(env, customer.email, 'Comprovante precisa de ajuste — UPZONE', `<p>Olá ${escapeHtml(customer.display_name)}, o comprovante do pedido <strong>${orderId}</strong> não foi aprovado.</p><p>Motivo: ${escapeHtml(body.note || 'Comprovante não aprovado.')}</p><p>Entre na sua conta para enviar um novo comprovante.</p>`);
    return json({ ok: true });
  }
  if (order.status !== 'pending_review' && order.status !== 'pending_payment') return fail(409, 'Este pedido já foi processado.');
  const [customer, items] = await Promise.all([
    env.DB.prepare('SELECT id,email,display_name,discord_id FROM customers WHERE id=?').bind(order.customer_id).first(),
    env.DB.prepare('SELECT * FROM order_items WHERE order_id=?').bind(orderId).all(),
  ]);
  if (!customer) return fail(404, 'Cliente associado ao pedido não encontrado.');
  const now = nowIso(); const statements = []; const roles = new Set(); const latestByProduct = new Map();
  for (const item of items.results || []) {
    const role = item.discord_role_id;
    if (role) roles.add(role);
    let latest = latestByProduct.get(item.product_id);
    if (!latest) {
      const previous = await env.DB.prepare("SELECT expires_at FROM vip_entitlements WHERE customer_id=? AND product_id=? AND status='active' AND expires_at>? ORDER BY expires_at DESC LIMIT 1").bind(customer.id, item.product_id, now).first();
      latest = previous?.expires_at || now;
    }
    for (let i = 0; i < item.quantity; i += 1) {
      const start = latest; const expires = new Date(new Date(start).getTime() + Math.max(1, item.vip_days) * 86400000).toISOString(); latest = expires;
      statements.push(env.DB.prepare('INSERT INTO vip_entitlements (id,customer_id,order_id,product_id,product_name,discord_role_id,starts_at,expires_at,status,created_at,updated_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM orders WHERE id=? AND status IN (\'pending_review\',\'pending_payment\'))')
        .bind(uuid(), customer.id, orderId, item.product_id, item.product_name, role, start, expires, 'active', now, now, orderId));
    }
    latestByProduct.set(item.product_id, latest);
  }
  statements.push(env.DB.prepare("UPDATE orders SET status='approved',approved_by=?,approved_at=?,admin_note=?,updated_at=? WHERE id=? AND status IN ('pending_review','pending_payment')")
    .bind(actor.id, now, cleanText(body.note, 500) || null, now, orderId));
  const results = await env.DB.batch(statements);
  if (Number(results.at(-1)?.meta?.changes || 0) !== 1) return fail(409, 'Este pedido já foi processado por outro administrador.');
  const roleSyncResults = [];
  for (const role of roles) {
    if (customer.discord_id && env.DISCORD_GUILD_ID && env.DISCORD_BOT_TOKEN) {
      const result = await grantDiscordRole(env, env.DISCORD_GUILD_ID, customer.discord_id, role);
      roleSyncResults.push(result.ok);
      if (!result.ok) console.error('VIP role sync pending', orderId, result.reason);
    } else roleSyncResults.push(false);
  }
  const discordRoleSync = roleSyncResults.length === 0 ? 'not_required' : roleSyncResults.every(Boolean) ? 'synced' : 'pending';
  await env.DB.prepare('UPDATE orders SET discord_role_sync=? WHERE id=?').bind(discordRoleSync, orderId).run();
  await logActivity(env, actor, 'order.approved', 'order', orderId, { customer_id: customer.id, total_cents: order.total_cents });
  await sendEmail(env, customer.email, 'Pagamento aprovado — UPZONE', `<p>Olá ${escapeHtml(customer.display_name)}, seu pedido <strong>${orderId}</strong> foi aprovado. Os benefícios VIP foram ativados.</p>`);
  return json({ ok: true, discordRoleSync });
}
async function adminRoute(request, env, path, method, secure) {
  const route = path.replace(/^\/admin\/platform\/?/, '');
  if (route === 'me' && method === 'GET') {
    const { actor, error } = await requireAdmin(request, env); if (error) return error;
    return json({ actor, permissions: actor.permissions, isOwner: actor.isOwner });
  }
  if (route === 'overview' && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'view_activity'); if (error) return error;
    await Promise.all([expireVips(env), expirePendingOrders(env)]);
  await syncPendingDiscordRoles(env); return json(await adminOverview(env));
  }
  if (route === 'customers' && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'manage_customers'); if (error) return error;
    const rows = await env.DB.prepare('SELECT c.id,c.email,c.display_name,c.email_verified_at,c.discord_id,c.discord_username,c.status,c.created_at,(SELECT COUNT(*) FROM orders o WHERE o.customer_id=c.id) AS orders_count FROM customers c ORDER BY c.created_at DESC LIMIT 250').all();
    return json({ customers: rows.results || [] });
  }
  if (route === 'customers' && method === 'PATCH') {
    const { actor, error } = await requireAdmin(request, env, 'manage_customers'); if (error) return error;
    const body = await parseJson(request); if (!body?.id || !['active','blocked'].includes(body.status)) return fail(400, 'Dados inválidos.');
    await env.DB.prepare('UPDATE customers SET status=?,updated_at=? WHERE id=?').bind(body.status, nowIso(), body.id).run();
    await logActivity(env, actor, 'customer.status_changed', 'customer', body.id, { status: body.status }); return json({ ok: true });
  }
  if (route === 'orders' && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'manage_orders'); if (error) return error;
    const [rows, items] = await Promise.all([
      env.DB.prepare('SELECT o.*,c.email,c.display_name,c.discord_id,(SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count FROM orders o JOIN customers c ON c.id=o.customer_id ORDER BY o.created_at DESC LIMIT 250').all(),
      env.DB.prepare('SELECT i.* FROM order_items i JOIN orders o ON o.id=i.order_id ORDER BY o.created_at DESC').all(),
    ]);
    const grouped = new Map(); for (const item of items.results || []) { const list = grouped.get(item.order_id) || []; list.push(item); grouped.set(item.order_id, list); }
    return json({ orders: (rows.results || []).map((order) => ({ ...order, items: grouped.get(order.id) || [] })) });
  }
  const orderAction = route.match(/^orders\/([0-9a-f-]+)\/(approve|reject|proof)$/i);
  if (orderAction) {
    const { actor, error } = await requireAdmin(request, env, 'manage_orders'); if (error) return error;
    if (orderAction[2] === 'proof' && method === 'GET') return readProof(env, orderAction[1]);
    if (method === 'POST' && ['approve','reject'].includes(orderAction[2])) return approveOrder(env, actor, orderAction[1], orderAction[2], await parseJson(request) || {});
  }
  if (route === 'vips' && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'manage_vips'); if (error) return error;
    await Promise.all([expireVips(env), expirePendingOrders(env)]);
  await syncPendingDiscordRoles(env);
    const rows = await env.DB.prepare('SELECT v.*,c.email,c.display_name,c.discord_id FROM vip_entitlements v JOIN customers c ON c.id=v.customer_id ORDER BY v.created_at DESC LIMIT 300').all();
    return json({ vips: rows.results || [] });
  }
  if (route === 'vips/grant' && method === 'POST') {
    const { actor, error } = await requireAdmin(request, env, 'manage_vips'); if (error) return error;
    const body = await parseJson(request); const customerId = cleanText(body?.customerId, 50); const productName = cleanText(body?.productName || 'VIP manual', 100); const days = Math.max(1, Math.min(3650, Math.floor(Number(body?.days) || 30)));
    const customer = await env.DB.prepare('SELECT id,discord_id FROM customers WHERE id=?').bind(customerId).first(); if (!customer) return fail(404, 'Cliente não encontrado.');
    const now = nowIso(); const expires = new Date(Date.now() + days * 86400000).toISOString(); const role = cleanText(body?.discordRoleId || env.DISCORD_VIP_ROLE_DEFAULT, 40) || null; const id = uuid();
    await env.DB.prepare('INSERT INTO vip_entitlements (id,customer_id,product_id,product_name,discord_role_id,starts_at,expires_at,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(id, customerId, 'manual', productName, role, now, expires, 'active', now, now).run();
    let roleSynced = false; if (role && customer.discord_id && env.DISCORD_GUILD_ID) roleSynced = (await grantDiscordRole(env, env.DISCORD_GUILD_ID, customer.discord_id, role)).ok;
    await logActivity(env, actor, 'vip.granted', 'vip', id, { customerId, days }); return json({ ok: true, id, roleSynced });
  }
  const vipRevoke = route.match(/^vips\/([0-9a-f-]+)\/revoke$/i);
  if (vipRevoke && method === 'POST') {
    const { actor, error } = await requireAdmin(request, env, 'manage_vips'); if (error) return error;
    const vip = await env.DB.prepare('SELECT v.*,c.discord_id FROM vip_entitlements v JOIN customers c ON c.id=v.customer_id WHERE v.id=?').bind(vipRevoke[1]).first(); if (!vip) return fail(404, 'VIP não encontrado.');
    await env.DB.prepare("UPDATE vip_entitlements SET status='revoked',updated_at=? WHERE id=?").bind(nowIso(), vip.id).run();
    const others = await env.DB.prepare("SELECT COUNT(*) AS n FROM vip_entitlements WHERE customer_id=? AND discord_role_id=? AND status='active' AND expires_at>?").bind(vip.customer_id, vip.discord_role_id, nowIso()).first();
    let roleRemoved = false; if (!others?.n && vip.discord_role_id && vip.discord_id && env.DISCORD_GUILD_ID) roleRemoved = (await removeDiscordRole(env, env.DISCORD_GUILD_ID, vip.discord_id, vip.discord_role_id)).ok;
    await logActivity(env, actor, 'vip.revoked', 'vip', vip.id); return json({ ok: true, roleRemoved });
  }
  if (route === 'coupons' && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'manage_coupons'); if (error) return error;
    const rows = await env.DB.prepare('SELECT * FROM coupons ORDER BY created_at DESC').all(); return json({ coupons: rows.results || [] });
  }
  if (route === 'coupons' && ['POST','PUT'].includes(method)) {
    const { actor, error } = await requireAdmin(request, env, 'manage_coupons'); if (error) return error;
    const body = await parseJson(request); const code = cleanText(body?.code, 40).toUpperCase(); const type = body?.discountType === 'fixed' ? 'fixed' : 'percent'; const value = Math.floor(Number(body?.discountValue));
    if (!/^[A-Z0-9_-]{3,40}$/.test(code) || !Number.isInteger(value) || value <= 0 || (type === 'percent' && value > 100)) return fail(400, 'Código ou desconto inválido.');
    const id = body.id || uuid(); const now = nowIso();
    try {
      await env.DB.prepare('INSERT INTO coupons (id,code,discount_type,discount_value,min_total_cents,max_uses,starts_at,expires_at,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET code=excluded.code,discount_type=excluded.discount_type,discount_value=excluded.discount_value,min_total_cents=excluded.min_total_cents,max_uses=excluded.max_uses,starts_at=excluded.starts_at,expires_at=excluded.expires_at,active=excluded.active,updated_at=excluded.updated_at')
        .bind(id, code, type, value, Math.max(0, Math.floor(Number(body.minTotalCents) || 0)), body.maxUses === '' || body.maxUses == null ? null : Math.max(1, Math.floor(Number(body.maxUses))), body.startsAt || null, body.expiresAt || null, body.active === false ? 0 : 1, now, now).run();
    } catch { return fail(409, 'Já existe um cupom com esse código.'); }
    await logActivity(env, actor, 'coupon.saved', 'coupon', id, { code }); return json({ ok: true, id });
  }
  const couponDelete = route.match(/^coupons\/([0-9a-f-]+)$/i);
  if (couponDelete && method === 'DELETE') {
    const { actor, error } = await requireAdmin(request, env, 'manage_coupons'); if (error) return error;
    await env.DB.prepare('UPDATE coupons SET active=0,updated_at=? WHERE id=?').bind(nowIso(), couponDelete[1]).run(); await logActivity(env, actor, 'coupon.disabled', 'coupon', couponDelete[1]); return json({ ok: true });
  }
  if (route === 'tickets' && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'manage_tickets'); if (error) return error;
    const rows = await env.DB.prepare('SELECT t.*,c.email,c.display_name FROM tickets t JOIN customers c ON c.id=t.customer_id ORDER BY CASE t.status WHEN \'open\' THEN 0 ELSE 1 END,t.updated_at DESC LIMIT 250').all(); return json({ tickets: rows.results || [] });
  }
  const ticketAdmin = route.match(/^tickets\/([0-9a-f-]+)$/i);
  if (ticketAdmin && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'manage_tickets'); if (error) return error;
    const [ticket, messages] = await Promise.all([env.DB.prepare('SELECT t.*,c.email,c.display_name FROM tickets t JOIN customers c ON c.id=t.customer_id WHERE t.id=?').bind(ticketAdmin[1]).first(), env.DB.prepare('SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY created_at').bind(ticketAdmin[1]).all()]);
    if (!ticket) return fail(404, 'Ticket não encontrado.'); return json({ ticket, messages: messages.results || [] });
  }
  if (ticketAdmin && method === 'PATCH') {
    const { actor, error } = await requireAdmin(request, env, 'manage_tickets'); if (error) return error;
    const body = await parseJson(request); const status = ['open','in_progress','closed'].includes(body?.status) ? body.status : null;
    if (!status) return fail(400, 'Status inválido.'); const now = nowIso();
    const ticket = await env.DB.prepare('SELECT t.discord_channel_id,c.display_name,c.discord_id FROM tickets t JOIN customers c ON c.id=t.customer_id WHERE t.id=?').bind(ticketAdmin[1]).first();
    if (!ticket) return fail(404, 'Ticket não encontrado.');
    await env.DB.prepare('UPDATE tickets SET status=?,assigned_to=?,updated_at=?,closed_at=? WHERE id=?').bind(status, actor.id, now, status === 'closed' ? now : null, ticketAdmin[1]).run();
    if (ticket.discord_channel_id && ticket.discord_id && env.DISCORD_BOT_TOKEN) {
      await sendDiscord(env, `/channels/${ticket.discord_channel_id}/permissions/${ticket.discord_id}`, 'PUT', { type: 1, allow: '68608', deny: status === 'closed' ? '2048' : '0' });
    }
    if (body.message) {
      const message = cleanText(body.message, 3000);
      await env.DB.prepare('INSERT INTO ticket_messages (id,ticket_id,sender_type,sender_id,sender_name,message,created_at) VALUES (?,?,?,?,?,?,?)').bind(uuid(), ticketAdmin[1], 'admin', actor.id, actor.display_name, message, now).run();
      await discordTicketMessage(env, ticket.discord_channel_id, `Equipe UPZONE · ${actor.display_name}`, message);
    }
    await logActivity(env, actor, 'ticket.updated', 'ticket', ticketAdmin[1], { status }); return json({ ok: true });
  }
  if (route === 'staff' && method === 'GET') {
    const { actor, error } = await requireAdmin(request, env, 'manage_staff'); if (error) return error;
    if (!actor.isOwner) return fail(403, 'Somente o proprietário pode gerenciar contas administrativas.');
    const rows = await env.DB.prepare('SELECT id,username,display_name,color,emoji,avatar_url,permissions,active,created_at FROM admin_accounts ORDER BY created_at DESC').all(); return json({ staff: rows.results || [] });
  }
  if (route === 'staff' && method === 'POST') {
    const { actor, error } = await requireAdmin(request, env, 'manage_staff'); if (error) return error;
    if (!actor.isOwner) return fail(403, 'Somente o proprietário pode gerenciar contas administrativas.');
    const body = await parseJson(request); const username = cleanText(body?.username, 40); const displayName = cleanText(body?.displayName, 80); const password = String(body?.password || '');
    if (!/^[a-zA-Z0-9_.-]{3,40}$/.test(username) || displayName.length < 2 || password.length < 12) return fail(400, 'Usuário inválido, nome curto ou senha inferior a 12 caracteres.');
    const permissions = Array.isArray(body.permissions) ? [...new Set(body.permissions.filter((p) => ALL_PERMISSIONS.includes(p)))] : [];
    const pass = await derivePassword(password); const id = uuid(); const now = nowIso();
    try { await env.DB.prepare('INSERT INTO admin_accounts (id,username,display_name,password_hash,password_salt,color,emoji,avatar_url,permissions,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,1,?,?)')
      .bind(id, username, displayName, pass.hash, pass.salt, /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : '#3b82f6', cleanText(body.emoji || '🛡️', 8), cleanText(body.avatarUrl, 500) || null, JSON.stringify(permissions), now, now).run(); }
    catch { return fail(409, 'Já existe uma conta com esse usuário.'); }
    await logActivity(env, actor, 'staff.created', 'admin', id, { username, permissions }); return json({ ok: true, id }, 201);
  }
  const staffId = route.match(/^staff\/([0-9a-f-]+)$/i);
  if (staffId && method === 'PATCH') {
    const { actor, error } = await requireAdmin(request, env, 'manage_staff'); if (error) return error;
    if (!actor.isOwner) return fail(403, 'Somente o proprietário pode gerenciar contas administrativas.');
    const body = await parseJson(request); const permissions = Array.isArray(body.permissions) ? [...new Set(body.permissions.filter((p) => ALL_PERMISSIONS.includes(p)))] : [];
    await env.DB.prepare('UPDATE admin_accounts SET display_name=?,color=?,emoji=?,avatar_url=?,permissions=?,active=?,updated_at=? WHERE id=?')
      .bind(cleanText(body.displayName, 80), /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : '#3b82f6', cleanText(body.emoji, 8), cleanText(body.avatarUrl, 500) || null, JSON.stringify(permissions), body.active === false ? 0 : 1, nowIso(), staffId[1]).run();
    await logActivity(env, actor, 'staff.updated', 'admin', staffId[1]); return json({ ok: true });
  }
  if (route === 'config' && method === 'GET') {
    const { actor, error } = await requireAdmin(request, env, 'manage_integrations'); if (error) return error;
    return json({ integrations: { discordOAuth: Boolean(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET), discordBot: Boolean(env.DISCORD_BOT_TOKEN && env.DISCORD_GUILD_ID), discordTickets: Boolean(env.DISCORD_BOT_TOKEN && env.DISCORD_GUILD_ID && env.DISCORD_TICKET_CATEGORY_ID && env.DISCORD_SUPPORT_ROLE_ID), googleOAuth: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), resend: Boolean(env.RESEND_API_KEY && env.EMAIL_FROM), r2: Boolean(env.R2_BUCKET) }, appUrl: appUrl(env, request) });
  }
  if (route === 'upload' && method === 'POST') {
    const { error } = await requireAdmin(request, env, 'manage_content'); if (error) return error;
    if (!env.R2_BUCKET) return fail(503, 'Upload não configurado: vincule o bucket Cloudflare R2 ao binding R2_BUCKET.');
    const form = await request.formData(); const file = form.get('file');
    if (!file || typeof file.arrayBuffer !== 'function' || file.size <= 0 || file.size > MAX_PROOF_BYTES) return fail(400, 'Arquivo inválido ou acima de 5 MB.');
    if (!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type)) return fail(400, 'Envie uma imagem JPG, PNG, WEBP ou AVIF.');
    const extension = ({'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/avif':'avif'})[file.type];
    const key = `assets/${new Date().toISOString().slice(0,10)}/${uuid()}.${extension}`;
    await env.R2_BUCKET.put(key, await file.arrayBuffer(), { httpMetadata: { contentType: file.type, cacheControl: 'public, max-age=31536000, immutable' } });
    const publicBase = String(env.R2_PUBLIC_BASE_URL || '').replace(/\/$/,'');
    const imageUrl = publicBase ? `${publicBase}/${key}` : `${appUrl(env, request)}/api/media/${key}`;
    return json({ ok: true, key, url: imageUrl });
  }
  if (route === 'settings' && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'manage_content'); if (error) return error;
    const row = await env.DB.prepare("SELECT value FROM content WHERE key='settings'").first();
    let settings = {}; try { settings = JSON.parse(row?.value || '{}'); } catch { settings = {}; }
    const safe = {}; for (const key of ['termsText','privacyText','rulesText','paymentInstructions','storeNote','contactEmail','discordUrl']) safe[key] = settings[key] || '';
    return json({ settings: safe });
  }
  if (route === 'settings' && method === 'PUT') {
    const { actor, error } = await requireAdmin(request, env, 'manage_content'); if (error) return error;
    const body = await parseJson(request); if (!body || typeof body !== 'object') return fail(400, 'Configuração inválida.');
    const row = await env.DB.prepare("SELECT value FROM content WHERE key='settings'").first(); let current = {}; try { current = JSON.parse(row?.value || '{}'); } catch { current = {}; }
    const allowed = ['termsText','privacyText','rulesText','paymentInstructions','storeNote','contactEmail','discordUrl','storeSteps'];
    const next = { ...current }; for (const key of allowed) if (body[key] !== undefined) next[key] = typeof body[key] === 'string' ? body[key].slice(0, 10000) : body[key];
    await env.DB.prepare("INSERT INTO content (key,value,updated_at) VALUES ('settings',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(JSON.stringify(next), nowIso()).run();
    await logActivity(env, actor, 'store.settings_updated', 'settings', 'settings'); return json({ ok: true });
  }
  if (route === 'activity' && method === 'GET') {
    const { error } = await requireAdmin(request, env, 'view_activity'); if (error) return error;
    const rows = await env.DB.prepare('SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT 150').all(); return json({ activities: rows.results || [] });
  }
  return null;
}

async function verifyDiscordSignature(request, env, rawBody) {
  const signature = request.headers.get('X-Signature-Ed25519'); const timestamp = request.headers.get('X-Signature-Timestamp');
  if (!env.DISCORD_PUBLIC_KEY || !signature || !timestamp || !/^[0-9a-f]{128}$/i.test(signature) || Math.abs(Math.floor(Date.now()/1000)-Number(timestamp)) > 300) return false;
  try {
    const publicKey = Uint8Array.from(env.DISCORD_PUBLIC_KEY.match(/.{2}/g).map((h) => parseInt(h, 16)));
    const key = await crypto.subtle.importKey('raw', publicKey, { name: 'Ed25519' }, false, ['verify']);
    return crypto.subtle.verify({ name: 'Ed25519' }, key, Uint8Array.from(signature.match(/.{2}/g).map((h) => parseInt(h, 16))), enc.encode(timestamp + rawBody));
  } catch { return false; }
}
async function discordInteractions(request, env) {
  const raw = await request.text(); if (!(await verifyDiscordSignature(request, env, raw))) return fail(401, 'Assinatura do Discord inválida.');
  let data; try { data = JSON.parse(raw); } catch { return fail(400, 'JSON inválido.'); }
  if (data.type === 1) return json({ type: 1 });
  if (data.type === 2) {
    const command = data.data?.name;
    if (command === 'comprar') {
      const productId = cleanText(data.data.options?.find((o) => o.name === 'produto')?.value, 80);
      const products = await getProducts(env); const product = products.find((p) => String(p.id) === productId && p.available !== false);
      if (!product) return json({ type: 4, data: { content: 'Produto não encontrado ou indisponível. Consulte a loja UPZONE.', flags: 64 } });
      const token = randomToken(24); const tokenDigest = await tokenHash(token);
      await env.DB.prepare('INSERT INTO discord_purchase_links (token_hash,discord_user_id,product_id,expires_at,created_at) VALUES (?,?,?,?,?)')
        .bind(tokenDigest, data.member?.user?.id || data.user?.id, productId, Math.floor(Date.now() / 1000) + 1800, nowIso()).run();
      const link = `${appUrl(env, request)}/checkout?produto=${encodeURIComponent(productId)}&discordToken=${encodeURIComponent(token)}`;
      return json({ type: 4, data: { content: `**${product.name}**\n${product.price || ''}\nFinalize seu pedido no site: ${link}`, flags: 64 } });
    }
    if (command === 'pedido') return json({ type: 4, data: { content: `Acompanhe seus pedidos e VIPs na sua conta: ${appUrl(env, request)}/conta`, flags: 64 } });
    if (command === 'ticket') {
      if (env.DISCORD_GUILD_ID && data.guild_id !== env.DISCORD_GUILD_ID) return json({ type: 4, data: { content: 'Este comando só funciona no servidor oficial UPZONE.', flags: 64 } });
      const user = data.member?.user || data.user || {};
      const roles = Array.isArray(data.member?.roles) ? data.member.roles : [];
      if (!env.DISCORD_SUPPORT_ROLE_ID || !roles.includes(env.DISCORD_SUPPORT_ROLE_ID)) {
        return json({ type: 4, data: { content: 'Você não tem o cargo de suporte configurado para responder tickets.', flags: 64 } });
      }
      const channelId = cleanText(data.channel_id, 30);
      const ticket = await env.DB.prepare('SELECT t.id,t.status,t.customer_id,c.discord_id,c.display_name FROM tickets t JOIN customers c ON c.id=t.customer_id WHERE t.discord_channel_id=?')
        .bind(channelId).first();
      if (!ticket) return json({ type: 4, data: { content: 'Este canal não está vinculado a um ticket UPZONE.', flags: 64 } });
      const subcommand = data.data.options?.[0]?.name;
      const now = nowIso();
      const actorName = cleanText(user.global_name || user.username || 'Suporte Discord', 80);
      if (subcommand === 'responder') {
        if (ticket.status === 'closed') return json({ type: 4, data: { content: 'Este ticket já está fechado.', flags: 64 } });
        const message = cleanText(data.data.options?.[0]?.options?.find((option) => option.name === 'mensagem')?.value, 3000);
        if (message.length < 2) return json({ type: 4, data: { content: 'Escreva uma resposta com pelo menos 2 caracteres.', flags: 64 } });
        const ticketWrite = await env.DB.batch([
          env.DB.prepare("INSERT INTO ticket_messages (id,ticket_id,sender_type,sender_id,sender_name,message,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM tickets WHERE id=? AND status<>'closed')").bind(uuid(), ticket.id, 'admin', `discord:${user.id || 'support'}`, `Discord · ${actorName}`, message, now, ticket.id),
          env.DB.prepare("UPDATE tickets SET status='in_progress',assigned_to=?,updated_at=? WHERE id=? AND status<>'closed'").bind(`discord:${user.id || 'support'}`, now, ticket.id),
        ]);
        if (Number(ticketWrite[0]?.meta?.changes || 0) !== 1) return json({ type: 4, data: { content: 'Este ticket acabou de ser fechado.', flags: 64 } });
        await logActivity(env, { id: `discord:${user.id || 'support'}`, display_name: actorName, type: 'discord_admin' }, 'ticket.discord_reply', 'ticket', ticket.id);
        return json({ type: 4, data: { content: `**Equipe UPZONE · ${actorName}:** ${message}`, allowed_mentions: { parse: [] } } });
      }
      if (subcommand === 'fechar') {
        if (ticket.status === 'closed') return json({ type: 4, data: { content: 'Este ticket já está fechado.', flags: 64 } });
        await env.DB.prepare("UPDATE tickets SET status='closed',assigned_to=?,updated_at=?,closed_at=? WHERE id=? AND status<>'closed'")
          .bind(`discord:${user.id || 'support'}`, now, now, ticket.id).run();
        if (ticket.discord_id && env.DISCORD_BOT_TOKEN) {
          await sendDiscord(env, `/channels/${channelId}/permissions/${ticket.discord_id}`, 'PUT', { type: 1, allow: '68608', deny: '2048' });
        }
        await logActivity(env, { id: `discord:${user.id || 'support'}`, display_name: actorName, type: 'discord_admin' }, 'ticket.discord_closed', 'ticket', ticket.id);
        return json({ type: 4, data: { content: `Ticket ${ticket.id} fechado por ${actorName}.`, allowed_mentions: { parse: [] } } });
      }
    }
    return json({ type: 4, data: { content: 'Comando não reconhecido.', flags: 64 } });
  }
  return json({ type: 4, data: { content: 'Interação não suportada.', flags: 64 } });
}
export async function handleExtendedApi({ request, env, path, method, secure }) {
  if (!env.DB) return null;
  // Discord Interactions Endpoint. Configure este URL no Developer Portal: /api/discord/interactions
  if (path === '/discord/interactions' && method === 'POST') return discordInteractions(request, env);
  if (path.startsWith('/media/') && method === 'GET') {
    if (!env.R2_BUCKET) return fail(503, 'Biblioteca de mídia indisponível.');
    const key = decodeURIComponent(path.slice('/media/'.length));
    if (!key.startsWith('assets/') || key.includes('..') || key.length > 300) return fail(404, 'Arquivo não encontrado.');
    const object = await env.R2_BUCKET.get(key); if (!object) return fail(404, 'Arquivo não encontrado.');
    return new Response(object.body, { headers: { 'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream', 'Cache-Control': object.httpMetadata?.cacheControl || 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (path === '/customer/register' && method === 'POST') return registerCustomer(request, env, secure);
  if (path === '/customer/verify-email' && method === 'POST') return verifyEmail(request, env);
  if (path === '/customer/resend-verification' && method === 'POST') return resendVerification(request, env);
  if (path === '/customer/login' && method === 'POST') return customerLogin(request, env, secure);
  if (path === '/customer/forgot-password' && method === 'POST') return forgotPassword(request, env);
  if (path === '/customer/reset-password' && method === 'POST') return resetPassword(request, env);
  if (path === '/customer/logout' && method === 'POST') return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(CUSTOMER_COOKIE, secure) });
  if (path === '/customer/me' && method === 'GET') return customerMe(request, env, secure);
  if (path.startsWith('/oauth/') && method === 'GET') {
    const parts = path.split('/'); const provider = parts[2];
    if (!['discord','google'].includes(provider)) return fail(404, 'Provedor não suportado.');
    if (parts[3] === 'start') return startOAuth(request, env, provider);
    if (parts[3] === 'callback') return oauthCallback(request, env, provider, secure);
  }
  const customer = await customerSession(request, env);
  if (path === '/customer/orders' && method === 'GET') {
    if (!customer) return fail(401, 'Entre na sua conta.');
    const [rows, products] = await Promise.all([
      env.DB.prepare('SELECT o.*, (SELECT COUNT(*) FROM order_items i WHERE i.order_id=o.id) AS item_count FROM orders o WHERE customer_id=? ORDER BY created_at DESC').bind(customer.id).all(),
      env.DB.prepare('SELECT i.* FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.customer_id=? ORDER BY o.created_at DESC').bind(customer.id).all(),
    ]);
    const grouped = new Map(); for (const item of products.results || []) { const list = grouped.get(item.order_id) || []; list.push(item); grouped.set(item.order_id, list); }
    return json({ orders: (rows.results || []).map((order) => ({ ...order, items: grouped.get(order.id) || [] })) });
  }
  if (path === '/customer/orders' && method === 'POST') {
    if (!customer) return fail(401, 'Entre na sua conta para finalizar o pedido.');
    return createOrder(request, env, customer);
  }
  const proofUpload = path.match(/^\/customer\/orders\/([0-9a-f-]+)\/proof$/i);
  if (proofUpload && method === 'POST') return customer ? uploadProof(request, env, customer, proofUpload[1]) : fail(401, 'Entre na sua conta.');
  const customerProof = path.match(/^\/customer\/orders\/([0-9a-f-]+)\/proof$/i);
  if (customerProof && method === 'GET') {
    if (!customer) return fail(401, 'Entre na sua conta.');
    const order = await readCustomerOrder(env, customerProof[1], customer.id); return order ? readProof(env, order.id) : fail(404, 'Pedido não encontrado.');
  }
  if (path === '/customer/tickets' && method === 'GET') {
    if (!customer) return fail(401, 'Entre na sua conta.'); const rows = await env.DB.prepare('SELECT * FROM tickets WHERE customer_id=? ORDER BY updated_at DESC').bind(customer.id).all(); return json({ tickets: rows.results || [] });
  }
  if (path === '/customer/tickets' && method === 'POST') return customer ? createTicket(request, env, customer) : fail(401, 'Entre na sua conta.');
  const ticketMatch = path.match(/^\/customer\/tickets\/([0-9a-f-]+)(?:\/messages)?$/i);
  if (ticketMatch && ['GET','POST'].includes(method)) return customer ? ticketMessages(request, env, customer, ticketMatch[1]) : fail(401, 'Entre na sua conta.');
  if (path === '/customer/profile' && method === 'PATCH') {
    if (!customer) return fail(401, 'Entre na sua conta.'); const body = await parseJson(request); const name = cleanText(body?.displayName, 80);
    if (name.length < 2) return fail(400, 'Nome muito curto.'); await env.DB.prepare('UPDATE customers SET display_name=?,updated_at=? WHERE id=?').bind(name, nowIso(), customer.id).run(); return json({ ok: true });
  }
  if (path === '/coupons/validate' && method === 'POST') {
    const body = await parseJson(request); const code = cleanText(body?.code, 40).toUpperCase(); const subtotal = Math.max(0, Math.floor(Number(body?.subtotalCents) || 0));
    const coupon = await env.DB.prepare("SELECT * FROM coupons WHERE code=? AND active=1 AND (starts_at IS NULL OR starts_at<=?) AND (expires_at IS NULL OR expires_at>=?)").bind(code, nowIso(), nowIso()).first();
    if (!coupon || (coupon.max_uses !== null && coupon.used_count >= coupon.max_uses) || subtotal < coupon.min_total_cents) return fail(400, 'Cupom não válido para este carrinho.');
    const discount = coupon.discount_type === 'percent' ? Math.floor(subtotal * Math.min(100, coupon.discount_value) / 100) : Math.min(subtotal, coupon.discount_value);
    return json({ valid: true, code, discountCents: discount });
  }
  if (path.startsWith('/admin/platform/')) return adminRoute(request, env, path, method, secure);
  if (path === '/auth/staff-login' && method === 'POST') {
    if (!env.JWT_SECRET) return fail(500, 'JWT_SECRET não está configurado.');
    const ip = request.headers.get('CF-Connecting-IP') || 'local'; const nowSeconds = Math.floor(Date.now()/1000);
    const attempt = await env.DB.prepare('SELECT count,window_start FROM staff_login_attempts WHERE ip=?').bind(ip).first();
    if (attempt && nowSeconds - attempt.window_start <= 900 && attempt.count >= 5) return fail(429, 'Muitas tentativas de login. Aguarde 15 minutos.');
    if (!attempt || nowSeconds - attempt.window_start > 900) await env.DB.prepare('INSERT INTO staff_login_attempts (ip,count,window_start) VALUES (?,1,?) ON CONFLICT(ip) DO UPDATE SET count=1,window_start=excluded.window_start').bind(ip, nowSeconds).run();
    else await env.DB.prepare('UPDATE staff_login_attempts SET count=count+1 WHERE ip=?').bind(ip).run();
    const body = await parseJson(request); const username = cleanText(body?.username, 40); const password = String(body?.password || '');
    const staff = await env.DB.prepare('SELECT * FROM admin_accounts WHERE username=? AND active=1').bind(username).first();
    if (!staff || !(await verifyPassword(password, staff.password_hash, staff.password_salt))) return fail(401, 'Usuário ou senha incorretos.');
    const token = await signSession({ sub: `staff:${staff.id}`, typ: 'admin', exp: Math.floor(Date.now() / 1000) + 8 * 3600 }, env.JWT_SECRET);
    await env.DB.prepare('DELETE FROM staff_login_attempts WHERE ip=?').bind(ip).run();
    await logActivity(env, { id: staff.id, display_name: staff.display_name }, 'admin.login', 'admin', staff.id);
    return json({ ok: true }, 200, { 'Set-Cookie': cookie(ADMIN_COOKIE, token, 8 * 3600, secure) });
  }
  if (path === '/cron/vips' && method === 'POST') {
    if (!env.CRON_SECRET || request.headers.get('Authorization') !== `Bearer ${env.CRON_SECRET}`) return fail(401, 'Não autorizado.');
    const [expiredVips, expiredOrders] = await Promise.all([expireVips(env), expirePendingOrders(env)]); const syncedDiscordOrders = await syncPendingDiscordRoles(env); return json({ ok: true, expiredVips, expiredOrders, syncedDiscordOrders });
  }
  return null;
}

export async function authorizeLegacyAdmin(request, env, requiredPermission) {
  const actor = await adminActor(request, env);
  return Boolean(actor && (!requiredPermission || can(actor, requiredPermission)));
}
