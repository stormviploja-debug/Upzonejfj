// Fotos de perfil. Arquivos ficam no R2 (binding UPLOADS, pasta avatars/<id do usuário>/) e o endereço fica em
// users.avatar_url (coluna que já existia): nenhuma tabela ou migração nova.
// O nome do arquivo diz a origem: up-… = enviada pelo usuário (nunca é trocada por importação);
// gg-… / dc-… = importada do Google / Discord (o trecho depois do prefixo identifica a foto do provedor).
import { HttpError, json, limitOrThrow } from './core.js';

const MAX = 5 * 1024 * 1024;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const PREFIX = { google: 'gg', discord: 'dc' };
// Só baixa de endereços oficiais de cada provedor (evita usar a importação para acessar outros servidores).
const HOSTS = { google: /^[a-z0-9-]+\.googleusercontent\.com$/i, discord: /^cdn\.discordapp\.com$/i };

const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
const sha256Hex = async (t) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t))));

// Descobre o tipo pelo conteúdo (não confia no tipo informado pelo cliente).
function sniff(buf) {
  const h = new Uint8Array(buf.slice(0, 12));
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'jpg';
  if (h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47) return 'png';
  if (h[0] === 0x52 && h[1] === 0x49 && h[2] === 0x46 && h[3] === 0x46 && h[8] === 0x57 && h[9] === 0x45 && h[10] === 0x42 && h[11] === 0x50) return 'webp';
  return null;
}
const own = (url, userId) => typeof url === 'string' && url.startsWith(`/api/avatars/${userId}/`);
export const isUploadedAvatar = (url, userId) => typeof url === 'string' && url.startsWith(`/api/avatars/${userId}/up-`);
async function dropOld(env, userId, oldUrl, keepKey) {
  if (!own(oldUrl, userId)) return; // só apaga arquivos de foto que o próprio sistema guardou para este usuário
  const key = oldUrl.slice('/api/'.length);
  if (key === keepKey || !key.startsWith(`avatars/${userId}/`)) return;
  try { await env.UPLOADS.delete(key); } catch { /* arquivo antigo some na próxima limpeza; não afeta o usuário */ }
}

// Envio pelo perfil (galeria do celular/computador). Troca a foto atual.
export async function uploadAvatar(request, env, user) {
  if (!env.UPLOADS) throw new HttpError(503, 'Armazenamento de fotos (R2) não configurado. Crie o binding "UPLOADS".');
  await limitOrThrow(env, `avatar:${user.id}`, 10, 3600, 'Você trocou a foto muitas vezes. Tente novamente mais tarde.');
  if (!(request.headers.get('Content-Type') || '').includes('multipart/form-data')) throw new HttpError(400, 'Envie a imagem no campo "file".');
  const file = (await request.formData()).get('file');
  if (!(file && typeof file === 'object' && file.size != null)) throw new HttpError(400, 'Escolha uma imagem.');
  if (file.size === 0 || file.size > MAX) throw new HttpError(413, 'A imagem está vazia ou passa de 5 MB.');
  const buf = await file.arrayBuffer();
  const ext = sniff(buf);
  if (!ext) throw new HttpError(415, 'Use uma imagem JPG, PNG ou WEBP.');
  const key = `avatars/${user.id}/up-${randomHex(12)}.${ext}`;
  await env.UPLOADS.put(key, buf, { httpMetadata: { contentType: MIME[ext] } });
  const cur = (await env.DB.prepare('SELECT avatar_url FROM users WHERE id = ?').bind(user.id).first())?.avatar_url;
  await env.DB.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').bind(`/api/${key}`, user.id).run();
  await dropOld(env, user.id, cur, key);
  return json({ ok: true, avatar_url: `/api/${key}`, source: 'upload' }, 201);
}

// Remover a foto: volta ao avatar padrão. avatar_url fica vazio ('') em vez de NULL para lembrar que foi uma escolha
// da pessoa (a importação do Google/Discord só age em contas que nunca tiveram foto removida). Enviar outra foto volta ao normal.
export async function removeAvatar(env, user) {
  const cur = (await env.DB.prepare('SELECT avatar_url FROM users WHERE id = ?').bind(user.id).first())?.avatar_url;
  await env.DB.prepare("UPDATE users SET avatar_url = '' WHERE id = ?").bind(user.id).run();
  await dropOld(env, user.id, cur, null);
  return json({ ok: true, avatar_url: null });
}
// Apaga o arquivo da foto de uma conta (usado na exclusão de conta pela administração).
export const dropAvatarFile = (env, userId, url) => dropOld(env, userId, url, null);

// Importação automática no login com Google/Discord. Nunca atrapalha o login: qualquer falha é ignorada
// (a conta continua usando a foto que já tinha, ou o avatar padrão).
export async function importProviderAvatar(env, userId, provider, rawUrl) {
  try {
    const pre = PREFIX[provider];
    if (!env.UPLOADS || !pre || !rawUrl) return;
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' || !HOSTS[provider].test(u.hostname)) return;
    const row = await env.DB.prepare('SELECT avatar_url FROM users WHERE id = ?').bind(userId).first();
    if (row?.avatar_url === '') return; // a pessoa removeu a foto de propósito (avatar_url vazio): o login não a traz de volta
    const cur = row?.avatar_url || '';
    if (isUploadedAvatar(cur, userId)) return; // a foto que a pessoa enviou manda: login não a substitui
    const id = (await sha256Hex(`${provider}:${rawUrl}`)).slice(0, 20);
    if (cur.startsWith(`/api/avatars/${userId}/${pre}-${id}.`)) return; // esta mesma foto já foi importada
    const want = new URL(rawUrl);
    if (provider === 'google') want.href = want.href.replace(/=s\d+(-c)?$/, '=s256-c'); // pede a foto em 256 px
    else want.searchParams.set('size', '256');
    const res = await fetch(want.href, { redirect: 'manual', signal: AbortSignal.timeout(4000) });
    if (!res.ok || Number(res.headers.get('Content-Length') || 0) > MAX) return;
    const buf = await res.arrayBuffer();
    const ext = buf.byteLength && buf.byteLength <= MAX ? sniff(buf) : null;
    if (!ext) return;
    const key = `avatars/${userId}/${pre}-${id}.${ext}`;
    await env.UPLOADS.put(key, buf, { httpMetadata: { contentType: MIME[ext] } });
    await env.DB.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').bind(`/api/${key}`, userId).run();
    await dropOld(env, userId, cur, key);
  } catch (e) { console.error('Importação de foto:', e?.message); }
}

// GET /api/avatars/<id>/<arquivo>: público (a foto aparece em tickets e no perfil); o nome do arquivo é aleatório
// e muda a cada troca, então pode ficar em cache por muito tempo.
export async function streamAvatar(env, userId, file) {
  const ext = file.split('.').pop();
  const obj = env.UPLOADS ? await env.UPLOADS.get(`avatars/${userId}/${file}`) : null;
  if (!obj || !MIME[ext]) throw new HttpError(404, 'Foto não encontrada.');
  return new Response(obj.body, { headers: { 'Content-Type': MIME[ext], 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'public, max-age=31536000, immutable' } });
}
