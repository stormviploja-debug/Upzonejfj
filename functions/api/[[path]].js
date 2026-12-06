
// API do UPZONE V2 (Cloudflare Pages Functions).
// Binding: DB (D1). Secrets: ADMIN_USER, ADMIN_PASSWORD, JWT_SECRET.

const CONTENT_KEYS = ['settings', 'products', 'news', 'team', 'images'];
const MAX_BYTES = 200_000;
const MAX_ITEMS = 200;
const SESSION_SECONDS = 60 * 60 * 8;
const LOGIN_WINDOW = 15 * 60;
const LOGIN_MAX_ATTEMPTS = 5;
const COOKIE = 'upzone_session';

const enc = new TextEncoder();

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });

const fail = (status, error) => json({ error }, status);

const toB64Url = (buf) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const fromB64Url = (s) => {
  const padded = s.replace(/-/g, '+').replace(/_/g, '/')
    .padEnd(Math.ceil(s.length / 4) * 4, '=');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
};

const hmacKey = (secret) =>
  crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );

async function safeEqual(a, b, secret) {
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(String(a)));
  return crypto.subtle.verify('HMAC', key, sig, enc.encode(String(b)));
}

async function signToken(payload, secret) {
  const body = toB64Url(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign(
    'HMAC',
    await hmacKey(secret),
    enc.encode(body)
  );
  return `${body}.${toB64Url(sig)}`;
}

async function verifyToken(token, secret) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;

  try {
    const ok = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      fromB64Url(sig),
      enc.encode(body)
    );

    if (!ok) return null;

    const payload = JSON.parse(
      new TextDecoder().decode(fromB64Url(body))
    );

    return payload.exp > Math.floor(Date.now() / 1000)
      ? payload
      : null;
  } catch {
    return null;
  }
}

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';

  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return v.join('=');
  }

  return null;
}

const sessionCookie = (value, maxAge, secure) =>
  `${COOKIE}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;

async function getSession(request, env) {
  if (!env.JWT_SECRET) return null;
  return verifyToken(readCookie(request, COOKIE), env.JWT_SECRET);
}

// Limite de tentativas de login
async function allowLoginAttempt(env, ip) {
  const now = Math.floor(Date.now() / 1000);

  const row = await env.DB
    .prepare('SELECT count, window_start FROM login_attempts WHERE ip = ?')
    .bind(ip)
    .first();

  if (!row || now - row.window_start > LOGIN_WINDOW) {
    await env.DB
      .prepare(`INSERT INTO login_attempts (ip, count, window_start)
        VALUES (?, 1, ?)
        ON CONFLICT(ip) DO UPDATE SET
        count = 1, window_start = excluded.window_start`)
      .bind(ip, now)
      .run();

    return true;
  }

  if (row.count >= LOGIN_MAX_ATTEMPTS) return false;

  await env.DB
    .prepare('UPDATE login_attempts SET count = count + 1 WHERE ip = ?')
    .bind(ip)
    .run();

  return true;
}

// Validação de conteúdo
const isPlainObject = (v) =>
  v !== null && typeof v === 'object' && !Array.isArray(v);

function validateContent(key, value) {
  if (key === 'settings') return isPlainObject(value);

  return Array.isArray(value) &&
    value.length <= MAX_ITEMS &&
    value.every(isPlainObject);
}

// Conteúdo público
async function handleContentGet(env) {
  const { results } = await env.DB
    .prepare('SELECT key, value FROM content')
    .all();

  const out = {};

  for (const row of results || []) {
    if (!CONTENT_KEYS.includes(row.key)) continue;

    try {
      out[row.key] = JSON.parse(row.value);
    } catch {
      // Ignora registro corrompido.
    }
  }

  return json(out, 200, { 'Cache-Control': 'public, max-age=15' });
}

// Login administrativo
async function handleLogin(request, env, secure) {
  if (!env.ADMIN_USER || !env.ADMIN_PASSWORD || !env.JWT_SECRET) {
    return fail(
      500,
      'Login administrativo não configurado no servidor (ADMIN_USER, ADMIN_PASSWORD, JWT_SECRET).'
    );
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'local';

  if (!(await allowLoginAttempt(env, ip))) {
    return fail(429, 'Muitas tentativas. Aguarde 15 minutos e tente novamente.');
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return fail(400, 'Requisição inválida.');
  }

  const userOk = await safeEqual(
    body?.username ?? '',
    env.ADMIN_USER,
    env.JWT_SECRET
  );

  const passOk = await safeEqual(
    body?.password ?? '',
    env.ADMIN_PASSWORD,
    env.JWT_SECRET
  );

  if (!(userOk && passOk)) {
    return fail(401, 'Usuário ou senha incorretos.');
  }

  await env.DB
    .prepare('DELETE FROM login_attempts WHERE ip = ?')
    .bind(ip)
    .run();

  const token = await signToken(
    {
      sub: 'admin',
      exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS
    },
    env.JWT_SECRET
  );

  return json(
    { ok: true },
    200,
    { 'Set-Cookie': sessionCookie(token, SESSION_SECONDS, secure) }
  );
}

// Salvar conteúdo
async function handleSaveContent(request, env, key) {
  if (!CONTENT_KEYS.includes(key)) {
    return fail(404, 'Conteúdo desconhecido.');
  }

  const text = await request.text();

  if (text.length > MAX_BYTES) {
    return fail(413, 'Conteúdo grande demais (limite de 200 KB).');
  }

  let value;

  try {
    value = JSON.parse(text);
  } catch {
    return fail(400, 'JSON inválido.');
  }

  if (!validateContent(key, value)) {
    return fail(400, 'Formato de conteúdo inválido.');
  }

  await env.DB
    .prepare(`INSERT INTO content (key, value, updated_at)
      VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at`)
    .bind(key, JSON.stringify(value), new Date().toISOString())
    .run();

  return json({ ok: true });
}

// Estatísticas
async function handleStats(env) {
  const { results } = await env.DB
    .prepare('SELECT day, count FROM views ORDER BY day DESC LIMIT 14')
    .all();

  const total = await env.DB
    .prepare('SELECT COALESCE(SUM(count), 0) AS total FROM views')
    .first();

  return json({
    days: results || [],
    total: total?.total || 0
  });
}

// Registrar visita
async function handleTrack(env) {
  const day = new Date().toISOString().slice(0, 10);

  await env.DB
    .prepare(`INSERT INTO views (day, count)
      VALUES (?, 1)
      ON CONFLICT(day) DO UPDATE SET count = count + 1`)
    .bind(day)
    .run();

  return json({ ok: true });
}

// Entrada principal da API
export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const method = request.method;
  const secure = url.protocol === 'https:';

  // Diagnóstico: registra somente presença das configurações.
  // Nunca registra os valores secretos.
  console.log('UPZONE V2 CONFIG:', {
    DB: Boolean(env.DB),
    ADMIN_USER: Boolean(env.ADMIN_USER),
    ADMIN_PASSWORD: Boolean(env.ADMIN_PASSWORD),
    JWT_SECRET: Boolean(env.JWT_SECRET)
  });

  if (!env.DB) {
    return fail(500, 'Banco D1 não configurado (binding "DB").');
  }

  // Proteção CSRF
  if (method !== 'GET' && method !== 'HEAD') {
    const origin = request.headers.get('Origin');

    if (
      request.headers.get('X-Requested-With') !== 'upzone' ||
      (origin && origin !== url.origin)
    ) {
      return fail(403, 'Origem não permitida.');
    }
  }

  try {
    if (path === '/content' && method === 'GET') {
      return await handleContentGet(env);
    }

    if (path === '/track' && method === 'POST') {
      return await handleTrack(env);
    }

    if (path === '/auth/login' && method === 'POST') {
      return await handleLogin(request, env, secure);
    }

    if (path === '/auth/logout' && method === 'POST') {
      return json(
        { ok: true },
        200,
        { 'Set-Cookie': sessionCookie('', 0, secure) }
      );
    }

    if (path === '/auth/me' && method === 'GET') {
      return json({
        authenticated: Boolean(await getSession(request, env))
      });
    }

    // Rotas administrativas exigem sessão válida.
    if (path.startsWith('/admin/')) {
      if (!(await getSession(request, env))) {
        return fail(401, 'Sessão expirada. Entre novamente.');
      }

      if (path === '/admin/stats' && method === 'GET') {
        return await handleStats(env);
      }

      const match = path.match(/^\/admin\/content\/([a-z]+)$/);

      if (match && method === 'PUT') {
        return await handleSaveContent(request, env, match[1]);
      }
    }

    if (path === '/checkout') {
      return fail(501, 'Pagamentos ainda não foram integrados.');
    }

    return fail(404, 'Rota não encontrada.');
  } catch (err) {
    console.error('Erro na API:', err);
    return fail(500, 'Erro interno. Verifique a configuração do banco D1.');
  }
}
