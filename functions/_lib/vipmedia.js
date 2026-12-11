// Imagens dos planos VIP. Arquivos ficam no R2 (binding UPLOADS, pasta vip/) e a chave fica em vip_plans.image_key (migração 0008).
// Todas as durações de um mesmo VIP (mesmo nome) compartilham a imagem. O arquivo tem nome aleatório e muda a cada troca.
import { HttpError, audit, cleanText, json, limitOrThrow, tableCols } from './core.js';
import { actorLabel } from './auth.js';

const MAX = 5 * 1024 * 1024;
const MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
const randomHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
function sniff(buf) { // descobre o tipo pelo conteúdo, não pelo que o navegador informa
  const h = new Uint8Array(buf.slice(0, 12));
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'jpg';
  if (h[0] === 0x89 && h[1] === 0x50 && h[2] === 0x4e && h[3] === 0x47) return 'png';
  if (h[0] === 0x52 && h[1] === 0x49 && h[2] === 0x46 && h[3] === 0x46 && h[8] === 0x57 && h[9] === 0x45 && h[10] === 0x42 && h[11] === 0x50) return 'webp';
  return null;
}
export const vipImageUrl = (key) => (key ? `/api/${key}` : null);

async function needCol(env) {
  if (!(await tableCols(env, 'vip_plans')).has('image_key')) throw new HttpError(503, 'Aplique a migração 0008 (npm run db:migrate:remote) para usar imagens nos planos VIP.');
}
async function dropIfUnused(env, key) {
  if (!key || !env.UPLOADS) return;
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM vip_plans WHERE image_key = ?').bind(key).first();
  if (!n.n) { try { await env.UPLOADS.delete(key); } catch { /* sobra no R2 sem afetar a loja */ } }
}
async function groupRows(env, name) {
  const del = (await tableCols(env, 'vip_plans')).has('deleted_at') ? ' AND deleted_at IS NULL' : '';
  const { results } = await env.DB.prepare(`SELECT id, image_key FROM vip_plans WHERE lower(name) = lower(?)${del}`).bind(name).all();
  return results || [];
}

// POST /api/admin/vip/image  (multipart: file + name do VIP)
export async function adminUploadVipImage(request, env, admin, ip) {
  await needCol(env);
  if (!env.UPLOADS) throw new HttpError(503, 'Armazenamento de imagens (R2) não configurado. Crie o binding "UPLOADS".');
  await limitOrThrow(env, `vipimg:${admin.id ?? 'owner'}`, 60, 3600, 'Muitos envios de imagem. Tente novamente mais tarde.');
  if (!(request.headers.get('Content-Type') || '').includes('multipart/form-data')) throw new HttpError(400, 'Envie a imagem no campo "file".');
  const form = await request.formData();
  const name = cleanText(form.get('name'), 80), file = form.get('file');
  if (name.length < 2) throw new HttpError(400, 'Informe o VIP.');
  if (!(file && typeof file === 'object' && file.size != null)) throw new HttpError(400, 'Escolha uma imagem.');
  if (file.size === 0 || file.size > MAX) throw new HttpError(413, 'A imagem está vazia ou passa de 5 MB.');
  const rows = await groupRows(env, name);
  if (!rows.length) throw new HttpError(404, 'VIP não encontrado.');
  const buf = await file.arrayBuffer();
  const ext = sniff(buf);
  if (!ext) throw new HttpError(415, 'Use uma imagem JPG, PNG ou WEBP.');
  const key = `vip/${randomHex(12)}.${ext}`;
  await env.UPLOADS.put(key, buf, { httpMetadata: { contentType: MIME[ext] } });
  await env.DB.prepare('UPDATE vip_plans SET image_key = ? WHERE lower(name) = lower(?)').bind(key, name).run();
  for (const old of new Set(rows.map((r) => r.image_key).filter((k) => k && k !== key))) await dropIfUnused(env, old);
  await audit(env, actorLabel(admin), 'vip.imagem.salvar', 'vip_plan', rows[0].id, { name }, 'ok', ip);
  return json({ ok: true, image_url: vipImageUrl(key) }, 201);
}

// DELETE /api/admin/vip/image?name=...
export async function adminRemoveVipImage(request, env, admin, ip) {
  await needCol(env);
  const name = cleanText(new URL(request.url).searchParams.get('name'), 80);
  const rows = await groupRows(env, name);
  if (!rows.length) throw new HttpError(404, 'VIP não encontrado.');
  await env.DB.prepare('UPDATE vip_plans SET image_key = NULL WHERE lower(name) = lower(?)').bind(name).run();
  for (const old of new Set(rows.map((r) => r.image_key).filter(Boolean))) await dropIfUnused(env, old);
  await audit(env, actorLabel(admin), 'vip.imagem.remover', 'vip_plan', rows[0].id, { name }, 'ok', ip);
  return json({ ok: true });
}

// GET /api/vip/images/<arquivo>: público (a imagem aparece na loja).
export async function streamVipImage(env, file) {
  const ext = file.split('.').pop();
  let obj = null;
  if (env.UPLOADS && MIME[ext]) obj = (await env.UPLOADS.get(`vip/${file}`)) || (await env.UPLOADS.get(`vip/images/${file}`)); // 2º: nome do formato antigo
  if (!obj) throw new HttpError(404, 'Imagem não encontrada.');
  return new Response(obj.body, { headers: { 'Content-Type': MIME[ext], 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'public, max-age=31536000, immutable' } });
}
