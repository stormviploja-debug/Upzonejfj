// Integrações externas. Nada é simulado: sem credencial, a função informa exatamente o que falta.
import { HttpError, nowIso } from './core.js';

export const missing = (env, names) => names.filter((n) => !env[n]);

export function requireEnv(env, names, label) {
  const m = missing(env, names);
  if (m.length) {
    throw new HttpError(503, `${label} não configurado. Defina: ${m.join(', ')}.`);
  }
}

// ---------- e-mail (Brevo) ----------
export async function sendEmail(env, { to, subject, html }) {
  requireEnv(env, ['BREVO_API_KEY', 'EMAIL_FROM'], 'Envio de e-mail (Brevo)');

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': env.BREVO_API_KEY,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
    body: JSON.stringify({
      sender: {
        name: 'UPZONE',
        email: env.EMAIL_FROM,
      },
      to: [{ email: to }],
      subject,
      htmlContent: html,
    }),
  });

  if (!res.ok) {
    const detalhe = (await res.text()).slice(0, 500);

    console.error(
      'Brevo recusou o envio:',
      res.status,
      detalhe
    );

    throw new HttpError(
      502,
      `Brevo recusou o envio. HTTP ${res.status}: ${detalhe}`
    );
  }

  return true;
}

// ---------- Escape HTML ----------
export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

// ---------- Discord ----------
const DISCORD = 'https://discord.com/api/v10';

export const discordAuthUrl = (env, origin, state) => {
  requireEnv(env, ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET'], 'Discord OAuth');

  const p = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID,
    redirect_uri: `${origin}/api/auth/discord/callback`,
    response_type: 'code',
    scope: 'identify email',
    state,
    prompt: 'none',
  });

  return `https://discord.com/oauth2/authorize?${p}`;
};

export async function discordExchange(env, origin, code) {
  const res = await fetch(`${DISCORD}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: `${origin}/api/auth/discord/callback`,
    }),
  });

  if (!res.ok) throw new HttpError(502, 'Discord recusou o código de autorização.');

  const { access_token } = await res.json();

  const me = await fetch(`${DISCORD}/users/@me`, {
    headers: { Authorization: `Bearer ${access_token}` },
  });

  if (!me.ok) throw new HttpError(502, 'Não foi possível identificar o usuário no Discord.');

  const u = await me.json();

  return {
    id: u.id,
    username: u.global_name || u.username,
    email: u.verified && u.email ? String(u.email).toLowerCase() : null,
    avatar: u.avatar
      ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png`
      : null,
  };
}

async function bot(env, method, path, body) {
  requireEnv(env, ['DISCORD_BOT_TOKEN'], 'Bot do Discord');

  const res = await fetch(`${DISCORD}${path}`, {
    method,
    headers: {
      Authorization: `Bot ${env.DISCORD_BOT_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  return {
    ok: res.ok,
    status: res.status,
    data: res.status === 204 ? null : await res.json().catch(() => null),
  };
}

// Retorna { ok, status } com a resposta real da API; quem chama decide o que registrar.
export async function discordSetRole(env, discordUserId, roleId, grant) {
  requireEnv(env, ['DISCORD_GUILD_ID'], 'Servidor do Discord');

  return bot(
    env,
    grant ? 'PUT' : 'DELETE',
    `/guilds/${env.DISCORD_GUILD_ID}/members/${discordUserId}/roles/${roleId}`
  );
}

export async function discordNotify(env, channelId, content) {
  if (!channelId) return { ok: false, status: 0, skipped: true };

  return bot(env, 'POST', `/channels/${channelId}/messages`, {
    content: String(content).slice(0, 1900),
    allowed_mentions: { parse: [] },
  });
}

// ---------- Google OAuth ----------
export const googleAuthUrl = (env, origin, state) => {
  requireEnv(env, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'], 'Google OAuth');

  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: `${origin}/api/auth/google/callback`,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
};

export async function googleExchange(env, origin, code) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: `${origin}/api/auth/google/callback`,
    }),
  });

  if (!res.ok) throw new HttpError(502, 'Google recusou o código de autorização.');

  const { access_token } = await res.json();

  const me = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${access_token}` },
  });

  if (!me.ok) throw new HttpError(502, 'Não foi possível identificar o usuário no Google.');

  const u = await me.json();

  return {
    id: u.sub,
    username: u.name,
    email: u.email_verified && u.email ? String(u.email).toLowerCase() : null,
    avatar: u.picture || null,
  };
}

// ---------- Status das integrações ----------
export const integrationStatus = (env) => ({
  d1: Boolean(env.DB),
  r2: Boolean(env.UPLOADS),
  owner_login: !missing(env, ['ADMIN_USER', 'ADMIN_PASSWORD', 'JWT_SECRET']).length,
  discord_oauth: !missing(env, ['DISCORD_CLIENT_ID', 'DISCORD_CLIENT_SECRET']).length,
  discord_bot: !missing(env, ['DISCORD_BOT_TOKEN', 'DISCORD_GUILD_ID']).length,
  google_oauth: !missing(env, ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']).length,
  email_brevo: !missing(env, ['BREVO_API_KEY', 'EMAIL_FROM']).length,
  checked_at: nowIso(),
});
