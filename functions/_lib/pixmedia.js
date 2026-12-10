// QR Code do PIX. O arquivo fica no R2 (binding UPLOADS, pasta pix/) e a chave dele fica em app_settings.pix_qr_key
// (pública, para a tela de pagamento). Não exige migração: usa a tabela app_settings que já existe.
// O arquivo tem nome aleatório e muda a cada troca; o anterior é apagado do R2.
import { HttpError, audit, json, limitOrThrow, nowIso } from './core.js';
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
const currentKey = async (env) => (await env.DB.prepare("SELECT value FROM app_settings WHERE key = 'pix_qr_key'").first())?.value || null;
async function dropFile(env, key) {
  if (!key || !env.UPLOADS || !/^pix\/[a-f0-9]{16,32}\.(?:jpg|png|webp)$/.test(key)) return;
  try { await env.UPLOADS.delete(key); } catch { /* sobra no R2 sem afetar a loja */ }
}

// POST /api/admin/pix/qr  (multipart: file)
export async function adminUploadPixQr(request, env, admin, ip) {
  if (!env.UPLOADS) throw new HttpError(503, 'Armazenamento de imagens (R2) não configurado. Crie o binding "UPLOADS".');
  await limitOrThrow(env, `pixqr:${admin.id ?? 'owner'}`, 30, 3600, 'Muitos envios de imagem. Tente novamente mais tarde.');
  if (!(request.headers.get('Content-Type') || '').includes('multipart/form-data')) throw new HttpError(400, 'Envie a imagem no campo "file".');
  const file = (await request.formData()).get('file');
  if (!(file && typeof file === 'object' && file.size != null)) throw new HttpError(400, 'Escolha a imagem do QR Code.');
  if (file.size === 0 || file.size > MAX) throw new HttpError(413, 'A imagem está vazia ou passa de 5 MB.');
  const buf = await file.arrayBuffer();
  const ext = sniff(buf);
  if (!ext) throw new HttpError(415, 'Use uma imagem JPG, PNG ou WEBP.');
  const old = await currentKey(env);
  const key = `pix/${randomHex(12)}.${ext}`;
  await env.UPLOADS.put(key, buf, { httpMetadata: { contentType: MIME[ext] } });
  await env.DB.prepare('INSERT INTO app_settings (key, value, is_public, updated_at) VALUES (?, ?, 1, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, is_public = 1, updated_at = excluded.updated_at')
    .bind('pix_qr_key', key, nowIso()).run();
  if (old && old !== key) await dropFile(env, old);
  await audit(env, actorLabel(admin), 'pix.qr.salvar', 'settings', 'pix_qr_key', null, 'ok', ip);
  return json({ ok: true, qr_key: key, qr_url: `/api/${key}` }, 201);
}

// DELETE /api/admin/pix/qr
export async function adminRemovePixQr(env, admin, ip) {
  const old = await currentKey(env);
  await env.DB.prepare("DELETE FROM app_settings WHERE key = 'pix_qr_key'").run();
  await dropFile(env, old);
  await audit(env, actorLabel(admin), 'pix.qr.remover', 'settings', 'pix_qr_key', null, 'ok', ip);
  return json({ ok: true });
}

// GET /api/pix/<arquivo>: público (o QR Code aparece na tela de pagamento). Só serve o arquivo atualmente configurado.
export async function streamPixQr(env, file) {
  const ext = file.split('.').pop();
  if (!env.UPLOADS || !MIME[ext] || (await currentKey(env)) !== `pix/${file}`) throw new HttpError(404, 'Imagem não encontrada.');
  const obj = await env.UPLOADS.get(`pix/${file}`);
  if (!obj) throw new HttpError(404, 'Imagem não encontrada.');
  return new Response(obj.body, { headers: { 'Content-Type': MIME[ext], 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Cache-Control': 'public, max-age=3600' } });
}
