import {
  ADMIN_COOKIE, USER_COOKIE, ADMIN_SESSION_SECONDS, USER_REMEMBER_SECONDS, USER_SHORT_SECONDS, HttpError, PERMISSIONS,
  audit, cleanText, cookie, createSession, destroySession, fail, hashPassword, isEmail, json, limitOrThrow,
  loadSession, nowIso, nowSec, randomToken, rateLimit, readCookie, readJson, safeEqual, sha256, signToken, tableCols, verifyPassword, verifyToken,
} from './core.js';
import { importProviderAvatar } from './avatars.js';
import { discordAuthUrl, discordExchange, esc, googleAuthUrl, googleExchange, sendEmail } from './integrations.js';

export const ip = (request) => request.headers.get('CF-Connecting-IP') || 'local';

// ---------- contexto do administrador ----------
export async function getAdmin(request, env) {
  const raw = readCookie(request, ADMIN_COOKIE);
  if (!raw) return null;
  if (raw.includes('.')) {
    if (!env.JWT_SECRET) return null;
    const p = await verifyToken(raw, env.JWT_SECRET);
    return p && p.sub === 'admin'
      ? { id: 'owner', label: 'Proprietário', isOwner: true, permissions: PERMISSIONS, display_name: 'Proprietário' }
      : null;
  }
  const s = await loadSession(env, raw, 'admin');
  if (!s) return null;
  const a = await env.DB.prepare('SELECT * FROM admin_accounts WHERE id = ?').bind(s.subject_id).first();
  if (!a || a.blocked) return null;
  let permissions = [];
  try { permissions = JSON.parse(a.permissions).filter((p) => PERMISSIONS.includes(p)); } catch { /* vazio */ }
  return { id: a.id, label: a.display_name, isOwner: false, permissions, display_name: a.display_name, avatar_url: a.avatar_url, color: a.color, emoji: a.emoji, role_title: a.role_title };
}

export async function requireAdmin(request, env, permission) {
  const a = await getAdmin(request, env);
  if (!a) throw new HttpError(401, 'Sessão expirada. Entre novamente.');
  if (permission && !a.isOwner && !a.permissions.includes(permission)) throw new HttpError(403, 'Você não tem permissão para esta ação.');
  return a;
}

export const actorLabel = (a) => (a.isOwner ? 'owner' : `admin:${a.id}:${a.display_name}`);

export async function handleAdminLogin(request, env, secure) {
  const body = await readJson(request);
  const username = cleanText(body.username, 80);
  const password = String(body.password ?? '').slice(0, 200);
  await limitOrThrow(env, `adminlogin:${ip(request)}`, 5, 15 * 60, 'Muitas tentativas. Aguarde 15 minutos e tente novamente.');

  if (env.ADMIN_USER && env.ADMIN_PASSWORD && env.JWT_SECRET) {
    const userOk = await safeEqual(username, env.ADMIN_USER, env.JWT_SECRET);
    const passOk = await safeEqual(password, env.ADMIN_PASSWORD, env.JWT_SECRET);
    if (userOk && passOk) {
      const token = await signToken({ sub: 'admin', exp: nowSec() + ADMIN_SESSION_SECONDS }, env.JWT_SECRET);
      await audit(env, 'owner', 'admin.login', 'admin', 'owner', null, 'ok', ip(request));
      return json({ ok: true, owner: true }, 200, { 'Set-Cookie': cookie(ADMIN_COOKIE, token, ADMIN_SESSION_SECONDS, secure) });
    }
  } else if (!(await env.DB.prepare('SELECT 1 FROM admin_accounts LIMIT 1').first())) {
    return fail(500, 'Login administrativo não configurado no servidor (ADMIN_USER, ADMIN_PASSWORD, JWT_SECRET).');
  }

  const login = username.toLowerCase();
  const hasEmail = (await tableCols(env, 'admin_accounts')).has('email');
  const a = hasEmail && login.includes('@')
    ? await env.DB.prepare('SELECT * FROM admin_accounts WHERE email = ? OR username = ?').bind(login, login).first()
    : await env.DB.prepare('SELECT * FROM admin_accounts WHERE username = ?').bind(login).first();
  const ok = a ? await verifyPassword(password, a.password_hash) : (await hashPassword(password), false);

  if (!a || !ok || a.blocked) {
    await audit(env, `login:${username.slice(0, 40)}`, 'admin.login', 'admin', null, null, 'falha', ip(request));
    return fail(401, 'Usuário ou senha incorretos.');
  }

  const token = await createSession(env, 'admin', a.id, ADMIN_SESSION_SECONDS, ip(request));
  await audit(env, `admin:${a.id}:${a.display_name}`, 'admin.login', 'admin', a.id, null, 'ok', ip(request));
  return json({ ok: true, owner: false }, 200, { 'Set-Cookie': cookie(ADMIN_COOKIE, token, ADMIN_SESSION_SECONDS, secure) });
}

export async function handleAdminLogout(request, env, secure) {
  const raw = readCookie(request, ADMIN_COOKIE);
  if (raw && !raw.includes('.')) await destroySession(env, raw);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(ADMIN_COOKIE, '', 0, secure) });
}

// ---------- clientes ----------
export async function getUserSession(request, env) {
  const s = await loadSession(env, readCookie(request, USER_COOKIE), 'user');
  if (!s) return null;
  const u = await env.DB.prepare('SELECT id, email, name, avatar_url, discord_id, discord_username, google_id, email_verified, status, created_at, (password_hash IS NOT NULL AND length(password_hash) > 0) AS has_password FROM users WHERE id = ?').bind(s.subject_id).first();
  return u && u.status === 'active' ? { user: u, session: s } : null;
}

export async function getUser(request, env) {
  return (await getUserSession(request, env))?.user ?? null;
}

export async function requireUser(request, env) {
  const u = await getUser(request, env);
  if (!u) throw new HttpError(401, 'Entre na sua conta para continuar.');
  return u;
}

export const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, avatar_url: u.avatar_url, email_verified: Boolean(u.email_verified),
  discord_linked: Boolean(u.discord_id), discord_username: u.discord_username, google_linked: Boolean(u.google_id), created_at: u.created_at,
  needs_password: Boolean(u.google_id) && u.has_password !== undefined && !u.has_password,
});

const userCookieHeader = (token, remember, secure) =>
  ({ 'Set-Cookie': cookie(USER_COOKIE, token, remember ? USER_REMEMBER_SECONDS : null, secure, 'Lax') });

const loginHeaders = async (env, userId, request, secure, remember = true) => {
  const token = await createSession(env, 'user', userId, remember ? USER_REMEMBER_SECONDS : USER_SHORT_SECONDS, ip(request), { remember });
  await env.DB.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').bind(nowIso(), userId).run();
  return userCookieHeader(token, remember, secure);
};

const wantsRemember = (b) => b?.remember !== false;

export async function renewUserSession(request, env, secure, found) {
  const { session } = found;
  if (!session.remember) return null;
  const now = nowSec();
  if (session.expires_at - now > USER_REMEMBER_SECONDS / 2) return null;
  const oldId = await sha256(readCookie(request, USER_COOKIE));
  const r = await env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE id = ? AND expires_at > ?').bind(now + 120, oldId, now + 120).run();
  if (!r.meta.changes) return null;
  const token = await createSession(env, 'user', session.subject_id, USER_REMEMBER_SECONDS, ip(request), { remember: true });
  return userCookieHeader(token, true, secure);
}

export async function handleMe(request, env, secure) {
  const found = await getUserSession(request, env);
  if (!found) return json({ authenticated: false, user: null });
  let headers = {};
  try { headers = (await renewUserSession(request, env, secure, found)) || {}; } catch (e) { console.error('renovação de sessão:', e); }
  return json({ authenticated: true, user: publicUser(found.user), remember: Boolean(found.session.remember) }, 200, headers);
}

export async function handleSetRemember(request, env, secure, user) {
  const b = await readJson(request);
  const remember = b.remember === true;
  const raw = readCookie(request, USER_COOKIE);
  const cols = await tableCols(env, 'sessions');
  if (!cols.has('remember')) throw new HttpError(503, 'Aplique a migração 0003 (npm run db:migrate:remote) para usar esta opção.');
  const token = await createSession(env, 'user', user.id, remember ? USER_REMEMBER_SECONDS : USER_SHORT_SECONDS, ip(request), { remember });
  await destroySession(env, raw);
  return json({ ok: true, remember }, 200, userCookieHeader(token, remember, secure));
}

const validPassword = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 128;

async function issueEmailToken(env, userId, purpose, seconds) {
  const token = randomToken();
  await env.DB.prepare('INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256(token), userId, purpose, nowSec() + seconds).run();
  return token;
}

// ---------- cadastro e confirmação de e-mail ----------
export async function handleRegister(request, env, secure, origin) {
  const b = await readJson(request);
  await limitOrThrow(env, `register:${ip(request)}`, 5, 3600);
  const email = cleanText(b.email, 254).toLowerCase();
  const name = cleanText(b.name, 80);
  if (!isEmail(email)) throw new HttpError(400, 'E-mail inválido.');
  if (name.length < 2) throw new HttpError(400, 'Informe seu nome.');
  if (!validPassword(b.password)) throw new HttpError(400, 'A senha deve ter de 8 a 128 caracteres.');
  if (await env.DB.prepare('SELECT 1 FROM users WHERE email = ?').bind(email).first()) throw new HttpError(409, 'Este e-mail já está cadastrado.');

  const hash = await hashPassword(b.password);
  const r = await env.DB.prepare('INSERT INTO users (email, password_hash, name, created_at) VALUES (?, ?, ?, ?)').bind(email, hash, name, nowIso()).run();
  const id = r.meta.last_row_id;

  let verification = 'enviado';

  try {
    const t = await issueEmailToken(env, id, 'verify', 60 * 60 * 24);
    const link = `${origin}/conta/verificar?token=${t}`;

    await sendEmail(env, {
      to: email,
      subject: 'Bem-vindo à UPZONE — Confirme seu e-mail',
      html: `
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Confirme seu e-mail — UPZONE</title>
</head>
<body style="margin:0;padding:0;background:#08090c;font-family:Arial,Helvetica,sans-serif;color:#ffffff;">
  <div style="padding:35px 15px;background:#08090c;">
    <div style="max-width:560px;margin:0 auto;background:#111318;border:1px solid #292c34;border-radius:14px;overflow:hidden;">

      <div style="padding:30px 25px;text-align:center;background:#17191f;border-bottom:1px solid #292c34;">
        <div style="font-size:28px;font-weight:bold;letter-spacing:7px;color:#ffffff;">
          UPZONE
        </div>
        <div style="margin-top:9px;font-size:10px;letter-spacing:4px;color:#9297a2;">
          SUA EXPERIÊNCIA COMEÇA AQUI
        </div>
      </div>

      <div style="padding:35px 28px;text-align:center;">
        <h1 style="margin:0 0 12px;font-size:25px;letter-spacing:1px;color:#ffffff;">
          BEM-VINDO À UPZONE!
        </h1>

        <p style="margin:0 0 28px;font-size:14px;color:#aeb3bd;">
          É muito bom ter você com a gente!
        </p>

        <p style="margin:0 0 16px;text-align:left;font-size:15px;line-height:1.7;color:#eeeeee;">
          Olá, ${esc(name)}! 👋
        </p>

        <p style="margin:0 0 15px;text-align:left;font-size:14px;line-height:1.8;color:#b8bdc7;">
          Sua conta UPZONE foi criada com sucesso. Estamos felizes em ter você fazendo parte da nossa comunidade.
        </p>

        <p style="margin:0 0 28px;text-align:left;font-size:14px;line-height:1.8;color:#b8bdc7;">
          Para começar, precisamos confirmar seu endereço de e-mail. Clique no botão abaixo para ativar a confirmação da sua conta.
        </p>

        <a href="${esc(link)}"
           style="display:inline-block;padding:16px 30px;background:#eeeeee;color:#08090c;text-decoration:none;font-size:13px;font-weight:bold;letter-spacing:1px;border-radius:7px;">
          CONFIRMAR MEU E-MAIL
        </a>

        <p style="margin:28px 0 10px;font-size:12px;line-height:1.7;color:#858b96;">
          Se o botão não funcionar, copie e cole este link no navegador:
        </p>

        <p style="margin:0;word-break:break-all;font-size:11px;line-height:1.7;color:#aeb3bd;">
          ${esc(link)}
        </p>

        <p style="margin:28px 0 0;font-size:12px;line-height:1.7;color:#858b96;">
          Se você não criou uma conta na UPZONE, pode ignorar este e-mail.
        </p>
      </div>

      <div style="padding:22px 20px;text-align:center;background:#17191f;border-top:1px solid #292c34;">
        <div style="font-size:13px;font-weight:bold;letter-spacing:3px;color:#d5d8df;">
          UPZONE
        </div>
        <p style="margin:9px 0;font-size:11px;color:#858b96;">
          Qualidade, confiança e experiência.
        </p>
        <p style="margin:0;font-size:10px;color:#626873;">
          © 2026 UPZONE — Todos os direitos reservados.
        </p>
      </div>

    </div>
  </div>
</body>
</html>
      `
    });
  } catch (e) {
    verification = e instanceof HttpError && e.status === 503 ? 'indisponivel' : 'falhou';
  }

  return json(
    { ok: true, verification },
    201,
    await loginHeaders(env, id, request, secure, wantsRemember(b))
  );
}

// ---------- senha para contas Google ----------
export async function handleSetPassword(request, env, user) {
  const b = await readJson(request);
  await limitOrThrow(env, `setpass:${user.id}`, 10, 15 * 60);
  if (!user.google_id) throw new HttpError(400, 'Esta conta não precisa desta etapa.');
  if (user.has_password) throw new HttpError(409, 'Esta conta já tem uma senha cadastrada.');
  if (typeof b.password !== 'string' || b.password.length < 8) throw new HttpError(400, 'Use uma senha com pelo menos 8 caracteres.');
  if (!validPassword(b.password)) throw new HttpError(400, 'A senha deve ter de 8 a 128 caracteres.');
  if (b.password !== b.confirm) throw new HttpError(400, 'As senhas não são iguais.');
  const hash = await hashPassword(b.password);
  const r = await env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ? AND (password_hash IS NULL OR password_hash = '')").bind(hash, user.id).run();
  if (!r.meta.changes) throw new HttpError(409, 'Esta conta já tem uma senha cadastrada.');
  await audit(env, `user:${user.id}`, 'user.password_set', 'user', user.id, { origem: 'google' }, 'ok', ip(request));
  return json({ ok: true });
}

export async function handleLogin(request, env, secure) {
  const b = await readJson(request);
  const email = cleanText(b.email, 254).toLowerCase();
  await limitOrThrow(env, `login:${ip(request)}`, 10, 15 * 60);
  await limitOrThrow(env, `loginmail:${email}`, 8, 15 * 60);
  const u = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first();
  const ok = u?.password_hash ? await verifyPassword(String(b.password ?? ''), u.password_hash) : (await hashPassword('x'), false);
  if (!u || !ok || u.status !== 'active') return fail(401, 'E-mail ou senha incorretos.');
  return json({ ok: true, user: publicUser(u) }, 200, await loginHeaders(env, u.id, request, secure, wantsRemember(b)));
}

export async function handleLogout(request, env, secure) {
  await destroySession(env, readCookie(request, USER_COOKIE));
  return json({ ok: true }, 200, { 'Set-Cookie': cookie(USER_COOKIE, '', 0, secure, 'Lax') });
}

// ---------- validação do e-mail ----------
export async function handleVerifyEmail(request, env) {
  const { token } = await readJson(request);
  const row = await env.DB.prepare("SELECT * FROM email_tokens WHERE token_hash = ? AND purpose = 'verify'").bind(await sha256(String(token || ''))).first();
  if (!row || row.used_at || row.expires_at <= nowSec()) throw new HttpError(400, 'Link inválido ou expirado.');
  await env.DB.batch([
    env.DB.prepare('UPDATE email_tokens SET used_at = ? WHERE token_hash = ?').bind(nowSec(), row.token_hash),
    env.DB.prepare('UPDATE users SET email_verified = 1 WHERE id = ?').bind(row.user_id),
  ]);
  return json({ ok: true });
}

// ---------- redefinição de senha ----------
export async function handleForgot(request, env, origin) {
  const b = await readJson(request);
  const email = cleanText(b.email, 254).toLowerCase();
  await limitOrThrow(env, `forgot:${ip(request)}`, 5, 3600);
  await limitOrThrow(env, `forgotmail:${email}`, 3, 3600);
  const u = isEmail(email) ? await env.DB.prepare("SELECT id, name FROM users WHERE email = ? AND status = 'active'").bind(email).first() : null;

  if (u) {
    const t = await issueEmailToken(env, u.id, 'reset', 3600);
    const link = `${origin}/conta/redefinir?token=${t}`;

    await sendEmail(env, {
      to: email,
      subject: 'Redefina sua senha — UPZONE',
      html: `
        <div style="margin:0;padding:35px 15px;background:#080808;font-family:Arial,Helvetica,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;background:#111111;border:1px solid #333333;border-radius:14px;overflow:hidden;">

            <div style="padding:28px 25px;text-align:center;border-bottom:1px solid #292929;">
              <div style="font-size:13px;letter-spacing:5px;font-weight:bold;color:#bdbdbd;">UPZONE</div>
              <div style="width:55px;height:2px;background:#bdbdbd;margin:17px auto 0;"></div>
            </div>

            <div style="padding:35px 28px;text-align:center;">
              <h1 style="margin:0 0 22px;font-size:25px;letter-spacing:1px;color:#ffffff;">
                REDEFINIR SENHA
              </h1>

              <p style="margin:0 0 15px;font-size:15px;line-height:1.7;color:#dddddd;">
                Olá, ${esc(u.name)}!
              </p>

              <p style="margin:0 0 28px;font-size:14px;line-height:1.7;color:#aaaaaa;">
                Recebemos uma solicitação para redefinir a senha da sua conta UPZONE.
                Clique no botão abaixo para criar uma nova senha.
              </p>

              <a href="${esc(link)}"
                 style="display:inline-block;padding:15px 32px;background:#eeeeee;color:#080808;text-decoration:none;font-size:13px;font-weight:bold;letter-spacing:1px;border-radius:7px;">
                REDEFINIR MINHA SENHA
              </a>

              <p style="margin:28px 0 0;font-size:12px;line-height:1.7;color:#888888;">
                Este link é válido por apenas <strong style="color:#dddddd;">1 hora</strong>.
                Se você não solicitou a redefinição, ignore este e-mail.
              </p>
            </div>

            <div style="padding:18px 20px;text-align:center;border-top:1px solid #292929;">
              <p style="margin:0;font-size:11px;color:#777777;">
                UPZONE — Todos os direitos reservados.
              </p>
            </div>

          </div>
        </div>
      `
    });
  }

  return json({ ok: true });
}

export async function handleReset(request, env) {
  const b = await readJson(request);
  if (!validPassword(b.password)) throw new HttpError(400, 'A senha deve ter de 8 a 128 caracteres.');
  const row = await env.DB.prepare("SELECT * FROM email_tokens WHERE token_hash = ? AND purpose = 'reset'").bind(await sha256(String(b.token || ''))).first();
  if (!row || row.used_at || row.expires_at <= nowSec()) throw new HttpError(400, 'Link inválido ou expirado.');
  await env.DB.batch([
    env.DB.prepare('UPDATE email_tokens SET used_at = ? WHERE token_hash = ?').bind(nowSec(), row.token_hash),
    env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(await hashPassword(b.password), row.user_id),
    env.DB.prepare("DELETE FROM sessions WHERE subject_type = 'user' AND subject_id = ?").bind(row.user_id),
  ]);
  return json({ ok: true });
}

// ---------- OAuth (Discord / Google) ----------
const PROVIDERS = {
  discord: { url: discordAuthUrl, exchange: discordExchange, idCol: 'discord_id' },
  google: { url: googleAuthUrl, exchange: googleExchange, idCol: 'google_id' },
};

const OAUTH_COOKIE = 'upzone_oauth';

export async function handleOAuthStart(request, env, provider, origin, secure) {
  const P = PROVIDERS[provider];
  const forAdmin = new URL(request.url).searchParams.get('para') === 'admin';
  const user = forAdmin ? null : await getUser(request, env);
  const state = randomToken(24);
  const authUrl = P.url(env, origin, state);
  await limitOrThrow(env, `oauthstart:${ip(request)}`, 40, 15 * 60, 'Muitas tentativas. Aguarde alguns minutos.');
  const hasPurpose = (await tableCols(env, 'oauth_states')).has('purpose');

  if (forAdmin && !hasPurpose) {
    throw new HttpError(503, 'Aplique a migração 0003 (npm run db:migrate:remote) para habilitar o login administrativo por Discord/Google.');
  }

  if (hasPurpose) {
    await env.DB.prepare('INSERT INTO oauth_states (state, provider, link_user_id, expires_at, purpose) VALUES (?, ?, ?, ?, ?)')
      .bind(await sha256(state), provider, user?.id ?? null, nowSec() + 600, forAdmin ? 'admin' : null).run();
  } else {
    await env.DB.prepare('INSERT INTO oauth_states (state, provider, link_user_id, expires_at) VALUES (?, ?, ?, ?)')
      .bind(await sha256(state), provider, user?.id ?? null, nowSec() + 600).run();
  }

  const headers = new Headers({ Location: authUrl, 'Cache-Control': 'no-store' });
  headers.append('Set-Cookie', cookie(OAUTH_COOKIE, state, 600, secure, 'Lax'));
  return new Response(null, { status: 302, headers });
}

const csv = (v) => String(v || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

async function adminOAuthLogin(env, provider, p, request, secure) {
  const to = (path, headers = {}) => new Response(null, {
    status: 302,
    headers: { Location: path, 'Cache-Control': 'no-store', ...headers }
  });

  const adminCookie = (token, seconds) => ({
    'Set-Cookie': cookie(ADMIN_COOKIE, token, seconds, secure, 'Lax')
  });

  const deny = async (motivo) => {
    await audit(env, `oauth:${provider}:${cleanText(p.username, 40)}`, 'admin.login', 'admin', null, { provedor: provider, motivo }, 'falha', ip(request));
    return to('/admin?erro=nao-autorizado');
  };

  if (!p.id) return deny('sem-identificador');

  const ownerOk = provider === 'discord'
    ? csv(env.OWNER_DISCORD_IDS).includes(String(p.id).toLowerCase())
    : Boolean(p.email) && csv(env.OWNER_GOOGLE_EMAILS).includes(p.email);

  if (ownerOk) {
    if (!env.JWT_SECRET) return to('/admin?erro=servidor');
    const token = await signToken({ sub: 'admin', exp: nowSec() + ADMIN_SESSION_SECONDS }, env.JWT_SECRET);
    await audit(env, 'owner', 'admin.login', 'admin', 'owner', { provedor: provider }, 'ok', ip(request));
    return to('/admin', adminCookie(token, ADMIN_SESSION_SECONDS));
  }

  const cols = await tableCols(env, 'admin_accounts');
  if (!cols.has('discord_id')) return deny('migracao-pendente');

  let a = null;

  if (provider === 'discord') {
    a = await env.DB.prepare('SELECT * FROM admin_accounts WHERE discord_id = ?').bind(String(p.id)).first();
  } else {
    a = await env.DB.prepare('SELECT * FROM admin_accounts WHERE google_id = ?').bind(String(p.id)).first();
    if (!a && p.email) {
      a = await env.DB.prepare('SELECT * FROM admin_accounts WHERE email = ? AND google_id IS NULL').bind(p.email).first();
      if (a) await env.DB.prepare('UPDATE admin_accounts SET google_id = ? WHERE id = ?').bind(String(p.id), a.id).run();
    }
  }

  if (!a) return deny('conta-nao-autorizada');
  if (a.blocked) return deny('bloqueado');

  const token = await createSession(env, 'admin', a.id, ADMIN_SESSION_SECONDS, ip(request));
  await audit(env, `admin:${a.id}:${a.display_name}`, 'admin.login', 'admin', a.id, { provedor: provider }, 'ok', ip(request));
  return to('/admin', adminCookie(token, ADMIN_SESSION_SECONDS));
}

export async function handleOAuthCallback(request, env, provider, url, secure) {
  const bound = Boolean(url.searchParams.get('state')) &&
    readCookie(request, OAUTH_COOKIE) === url.searchParams.get('state');

  const res = await oauthCallback(request, env, provider, url, secure, bound);
  res.headers.append('Set-Cookie', cookie(OAUTH_COOKIE, '', 0, secure, 'Lax'));
  return res;
}

async function oauthCallback(request, env, provider, url, secure, bound) {
  const P = PROVIDERS[provider];

  const to = (path, headers = {}) => new Response(null, {
    status: 302,
    headers: { Location: path, 'Cache-Control': 'no-store', ...headers }
  });

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');

  if (!state) {
    console.error(`OAuth ${provider}: callback sem state`);
    return to('/conta/entrar?erro=oauth_state');
  }

  const stateHash = await sha256(state);

  const st = await env.DB.prepare(
    'SELECT * FROM oauth_states WHERE state = ? AND provider = ?'
  ).bind(stateHash, provider).first();

  await env.DB.prepare(
    'DELETE FROM oauth_states WHERE state = ?'
  ).bind(stateHash).run();

  const isAdmin = st?.purpose === 'admin';

  const back = (erro) => to(
    isAdmin ? `/admin?erro=${erro}` : `/conta/entrar?erro=${erro}`
  );

  if (!code) {
    console.error(`OAuth ${provider}: callback sem code`);
    return back('oauth_code');
  }

  if (!st) {
    console.error(`OAuth ${provider}: state não encontrado no D1`);
    return back('oauth_state_db');
  }

  if (st.expires_at <= nowSec()) {
    console.error(`OAuth ${provider}: state expirado`);
    return back('oauth_expired');
  }

  if (!bound) {
    console.error(`OAuth ${provider}: cookie não corresponde ao state`);
    return back('oauth_cookie');
  }

  if (!(await rateLimit(
    env,
    `${isAdmin ? 'adminoauth' : 'useroauth'}:${ip(request)}`,
    isAdmin ? 20 : 30,
    15 * 60
  ))) return back('muitas');

  let p;

  try {
    p = await P.exchange(env, url.origin, code);
  } catch (e) {
    console.error(`OAuth ${provider} exchange falhou:`, e.message);
    return back('oauth_exchange');
  }

  if (isAdmin) return adminOAuthLogin(env, provider, p, request, secure);

  let user = await env.DB.prepare(
    `SELECT * FROM users WHERE ${P.idCol} = ?`
  ).bind(p.id).first();

  if (st.link_user_id) {
    if (user && user.id !== st.link_user_id) {
      return to('/conta?erro=ja-vinculado');
    }

    await env.DB.prepare(
      `UPDATE users SET ${P.idCol} = ?, ${provider === 'discord' ? 'discord_username = ?,' : ''} avatar_url = COALESCE(avatar_url, ?) WHERE id = ?`
    ).bind(
      ...[p.id, ...(provider === 'discord' ? [p.username] : []), p.avatar, st.link_user_id]
    ).run();

    await importProviderAvatar(env, st.link_user_id, provider, p.avatar);
    return to('/conta?vinculado=' + provider);
  }

  if (!user && p.email) {
    user = await env.DB.prepare(
      'SELECT * FROM users WHERE email = ?'
    ).bind(p.email).first();
  }

  if (!user) {
    const r = await env.DB.prepare(
      `INSERT INTO users (email, name, avatar_url, ${P.idCol}, ${provider === 'discord' ? 'discord_username,' : ''} email_verified, created_at) VALUES (?, ?, ?, ?, ${provider === 'discord' ? '?,' : ''} ?, ?)`
    ).bind(
      ...[p.email, cleanText(p.username, 80) || 'Cliente', p.avatar, p.id,
      ...(provider === 'discord' ? [p.username] : []), p.email ? 1 : 0, nowIso()]
    ).run();

    user = { id: r.meta.last_row_id, status: 'active' };
  } else {
    if (user.status !== 'active') {
      return to('/conta/entrar?erro=bloqueado');
    }

    if (user[P.idCol] && user[P.idCol] !== p.id) {
      return to('/conta/entrar?erro=ja-vinculado');
    }

    await env.DB.prepare(
      `UPDATE users SET ${P.idCol} = ?, email_verified = CASE WHEN ? IS NOT NULL THEN 1 ELSE email_verified END WHERE id = ?`
    ).bind(p.id, p.email, user.id).run();
  }

  await importProviderAvatar(env, user.id, provider, p.avatar);
  return to('/conta', await loginHeaders(env, user.id, request, secure));
}
