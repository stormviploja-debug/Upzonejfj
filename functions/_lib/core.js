// Utilidades compartilhadas da API UPZONE (Workers). Nenhum segredo é enviado ao navegador.

export const enc = new TextEncoder();
export const nowIso = () => new Date().toISOString();
export const nowSec = () => Math.floor(Date.now() / 1000);

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
export const fail = (status, error) => json({ error }, status);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ---------- base64url / hash ----------
export const toB64Url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const fromB64Url = (s) => {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};
export async function sha256(text) {
  return toB64Url(await crypto.subtle.digest('SHA-256', enc.encode(text)));
}
export const randomToken = (bytes = 32) => toB64Url(crypto.getRandomValues(new Uint8Array(bytes)));

// ---------- senhas (PBKDF2-SHA256) ----------
const PBKDF2_ITER = 100_000; // limite do Workers: 100.000
async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}
export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const bits = await pbkdf2(password, salt, PBKDF2_ITER);
  return `pbkdf2$${PBKDF2_ITER}$${toB64Url(salt)}$${toB64Url(bits)}`;
}
export async function verifyPassword(password, stored) {
  const [alg, iter, salt, hash] = String(stored || '').split('$');
  if (alg !== 'pbkdf2' || !salt || !hash) return false;
  const bits = new Uint8Array(await pbkdf2(password, fromB64Url(salt), Number(iter)));
  const expected = fromB64Url(hash);
  if (bits.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < bits.length; i++) diff |= bits[i] ^ expected[i];
  return diff === 0;
}

// ---------- HMAC (sessão legada do proprietário) ----------
const hmacKey = (secret) =>
  crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
export async function safeEqual(a, b, secret) {
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(a)));
  return crypto.subtle.verify('HMAC', key, sig, enc.encode(String(b)));
}
export async function signToken(payload, secret) {
  const body = toB64Url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body));
  return `${body}.${toB64Url(sig)}`;
}
export async function verifyToken(token, secret) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), fromB64Url(sig), enc.encode(body));
    if (!ok) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64Url(body)));
    return payload.exp > nowSec() ? payload : null;
  } catch {
    return null;
  }
}

// ---------- cookies ----------
export function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }
  return null;
}
// maxAge === null -> cookie de sessão (some ao fechar o navegador).
export const cookie = (name, value, maxAge, secure, sameSite = 'Strict') =>
  `${name}=${value}; HttpOnly; SameSite=${sameSite}; Path=/;${maxAge === null ? '' : ` Max-Age=${maxAge}`}${secure ? '; Secure' : ''}`;

export const ADMIN_COOKIE = 'upzone_session'; // mantido: sessão do painel já existente
export const USER_COOKIE = 'upzone_user';
export const USER_SESSION_SECONDS = 60 * 60 * 24 * 14;
export const USER_REMEMBER_SECONDS = 60 * 60 * 24 * 90; // "manter conectado": renovada de forma deslizante
export const USER_SHORT_SECONDS = 60 * 60 * 24; // sem "manter conectado": cookie de sessão + 24 h no servidor
export const ADMIN_SESSION_SECONDS = 60 * 60 * 8;

// ---------- colunas existentes (tolerância a migração pendente) ----------
// O código novo só usa colunas da migração 0003 quando elas existem, assim um deploy feito antes da
// migração nunca derruba login, loja ou painel. Cache curto por isolate.
const colCache = new WeakMap(); // por binding do banco -> { tabela: { at, cols } }
export async function tableCols(env, table) {
  let per = colCache.get(env.DB);
  if (!per) { per = new Map(); colCache.set(env.DB, per); }
  const hit = per.get(table);
  if (hit && Date.now() - hit.at < 30_000) return hit.cols;
  const { results } = await env.DB.prepare(`SELECT name FROM pragma_table_info('${table}')`).all();
  const cols = new Set((results || []).map((r) => r.name));
  per.set(table, { at: Date.now(), cols });
  return cols;
}
export const resetColCache = (env) => colCache.delete(env.DB);

// ---------- sessões em D1 (revogáveis) ----------
export async function createSession(env, subjectType, subjectId, seconds, ip, { remember = false } = {}) {
  const token = randomToken();
  const cols = await tableCols(env, 'sessions');
  const base = [await sha256(token), subjectType, subjectId, nowSec() + seconds, nowSec(), ip || null];
  if (cols.has('remember')) {
    await env.DB.prepare('INSERT INTO sessions (id, subject_type, subject_id, expires_at, created_at, ip, remember, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(...base, remember ? 1 : 0, nowSec()).run();
  } else {
    await env.DB.prepare('INSERT INTO sessions (id, subject_type, subject_id, expires_at, created_at, ip) VALUES (?, ?, ?, ?, ?, ?)').bind(...base).run();
  }
  return token;
}
export async function loadSession(env, token, subjectType) {
  if (!token) return null;
  const row = await env.DB.prepare('SELECT * FROM sessions WHERE id = ? AND subject_type = ?')
    .bind(await sha256(token), subjectType)
    .first();
  if (!row || row.expires_at <= nowSec()) return null;
  return row;
}
export async function destroySession(env, token) {
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(await sha256(token)).run();
}

// ---------- rate limit ----------
export async function rateLimit(env, bucket, max, windowSec) {
  const now = nowSec();
  const row = await env.DB.prepare('SELECT count, window_start FROM rate_limits WHERE bucket = ?').bind(bucket).first();
  if (!row || now - row.window_start > windowSec) {
    await env.DB.prepare('INSERT INTO rate_limits (bucket, count, window_start) VALUES (?, 1, ?) ON CONFLICT(bucket) DO UPDATE SET count = 1, window_start = excluded.window_start')
      .bind(bucket, now)
      .run();
    return true;
  }
  if (row.count >= max) return false;
  await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE bucket = ?').bind(bucket).run();
  return true;
}
export async function limitOrThrow(env, bucket, max, windowSec, msg = 'Muitas tentativas. Aguarde e tente novamente.') {
  if (!(await rateLimit(env, bucket, max, windowSec))) throw new HttpError(429, msg);
}

// ---------- auditoria ----------
export async function audit(env, actor, action, entity, entityId, details, result = 'ok', ip = null) {
  try {
    await env.DB.prepare('INSERT INTO audit_logs (actor, action, entity, entity_id, details, result, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(String(actor), action, entity || null, entityId == null ? null : String(entityId), details ? JSON.stringify(details).slice(0, 4000) : null, result, ip, nowIso())
      .run();
  } catch (e) {
    console.error('Falha ao gravar auditoria:', e);
  }
}

// ---------- validação ----------
export const isEmail = (s) => typeof s === 'string' && s.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s);
export const cleanText = (s, max = 500) => String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
export const intIn = (v, min, max) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
};
export async function readJson(request, maxBytes = 100_000) {
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, 'Requisição grande demais.');
  try {
    const v = JSON.parse(text || '{}');
    if (v === null || typeof v !== 'object') throw new Error();
    return v;
  } catch {
    throw new HttpError(400, 'JSON inválido.');
  }
}
export const slugify = (s) =>
  String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'item';

// ---------- permissões ----------
export const PERMISSIONS = [
  'clientes.ver', 'clientes.editar', 'produtos.gerenciar', 'estoque.gerenciar', 'pedidos.gerenciar',
  'pagamentos.aprovar', 'vips.gerenciar', 'cupons.gerenciar', 'tickets.gerenciar', 'notificacoes.criar',
  'admins.gerenciar', 'configuracoes.gerenciar', 'estatisticas.ver', 'logs.ver',
];
