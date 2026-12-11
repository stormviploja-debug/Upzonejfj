// Compras e entregas (cliente) + registro de entregas (painel).
// Tudo vem do banco real de pedidos: nada é simulado. O conteúdo entregue só aparece para o cliente quando o pedido está "Entregue".
import { HttpError, audit, cleanText, intIn, json, nowIso, randomToken, tableCols } from './core.js';
import { actorLabel } from './auth.js';
import { STATUS, notifyUser } from './shop.js';
import * as S from './shop.js';
import * as M from './admin.js';
import { vipImageUrl } from './vipmedia.js';

// ---------- etapas de entrega mostradas ao cliente (derivadas do status real do pedido) ----------
export const STAGE = {
  aguardando_pagamento: 'Aguardando pagamento',
  aguardando_entrega: 'Aguardando entrega',
  em_processamento: 'Em processamento',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};
const STAGE_OF = {
  aguardando_pagamento: 'aguardando_pagamento', aguardando_aprovacao: 'aguardando_pagamento',
  pagamento_aprovado: 'aguardando_entrega', produto_adquirido: 'aguardando_entrega', aguardando_entrega: 'aguardando_entrega',
  em_processamento: 'em_processamento', aguardando_aquisicao: 'em_processamento',
  entregue: 'entregue', recusado: 'cancelado', cancelado: 'cancelado',
};
const UNPAID = ['aguardando_pagamento', 'aguardando_aprovacao', 'recusado', 'cancelado'];
// VIP é entregue automaticamente quando o pagamento é aprovado (activateVip); produtos só quando a equipe marca "Entregue".
export const stageOf = (o) => (o.kind === 'vip' && !UNPAID.includes(o.status) ? 'entregue' : STAGE_OF[o.status] || 'em_processamento');

export const KINDS = { link: 'Link', code: 'Código', file: 'Arquivo', instructions: 'Instruções' };
const hasTable = async (env) => (await tableCols(env, 'order_deliveries')).size > 0; // migração 0005 é opcional para o site continuar de pé

// Itens de vários pedidos de uma vez (com imagem do produto, quando existir).
async function itemsByOrder(env, orders) {
  const map = new Map(orders.map((o) => [o.id, []]));
  if (!orders.length) return map;
  const { results } = await env.DB.prepare(
    `SELECT i.id, i.order_id, i.product_id, i.name, i.unit_cents, i.quantity, p.image_url, p.slug
     FROM order_items i LEFT JOIN shop_products p ON p.id = i.product_id WHERE i.order_id IN (${orders.map(() => '?').join(',')}) ORDER BY i.id`).bind(...orders.map((o) => o.id)).all();
  for (const it of results || []) map.get(it.order_id)?.push(it);
  return map;
}
async function vipNames(env, orders) {
  const ids = [...new Set(orders.filter((o) => o.kind === 'vip' && o.vip_plan_id).map((o) => o.vip_plan_id))];
  const names = new Map();
  if (!ids.length) return names;
  // image_key só existe depois da migração 0008: sem ela, o site segue como antes (sem imagem).
  const hasImg = (await tableCols(env, 'vip_plans')).has('image_key');
  const { results } = await env.DB.prepare(`SELECT id, name, duration_days${hasImg ? ', image_key' : ''} FROM vip_plans WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all();
  for (const p of results || []) names.set(p.id, p);
  if (hasImg) {
    // A imagem é do VIP (todas as durações de mesmo nome compartilham): se o plano comprado não tem, usa a de outra duração do mesmo nome.
    const missing = [...new Set((results || []).filter((p) => !p.image_key).map((p) => p.name))];
    if (missing.length) {
      const { results: alt } = await env.DB.prepare(`SELECT lower(name) AS n, image_key FROM vip_plans WHERE image_key IS NOT NULL AND lower(name) IN (${missing.map(() => '?').join(',')})`).bind(...missing.map((n) => String(n).toLowerCase())).all();
      const byName = new Map((alt || []).map((r) => [r.n, r.image_key]));
      for (const p of results || []) if (!p.image_key) p.image_key = byName.get(String(p.name).toLowerCase()) || null;
    }
  }
  return names;
}
// Forma pública de um item: o status de cada produto acompanha o status real do pedido.
function shapeItems(o, items, vip) {
  const stage = stageOf(o);
  const list = o.kind === 'vip'
    ? [{ id: null, product_id: null, name: `VIP — ${vip.get(o.vip_plan_id)?.name || 'plano'}`, detail: vip.get(o.vip_plan_id) ? `${vip.get(o.vip_plan_id).duration_days * (o.vip_quantity || 1)} dias${(o.vip_quantity || 1) > 1 ? ` (${o.vip_quantity} períodos)` : ''}` : null, unit_cents: o.total_cents, quantity: 1, image_url: vipImageUrl(vip.get(o.vip_plan_id)?.image_key), slug: null }]
    : items;
  return list.map((i) => ({ id: i.id, product_id: i.product_id, name: i.name, detail: i.detail || null, unit_cents: i.unit_cents, quantity: i.quantity, image_url: i.image_url || null, slug: i.slug || null, stage, stage_label: STAGE[stage] }));
}
const publicDelivery = (d) => ({
  id: d.id, item_id: d.order_item_id, kind: d.kind, kind_label: KINDS[d.kind] || d.kind, title: d.title || null,
  content: d.kind === 'file' ? null : d.content, file: d.kind === 'file' ? { name: d.file_name, mime: d.file_mime, size: d.file_size } : null, created_at: d.created_at,
});
async function deliveriesFor(env, orderIds) {
  const map = new Map(orderIds.map((id) => [id, []]));
  if (!orderIds.length || !(await hasTable(env))) return map;
  const { results } = await env.DB.prepare(`SELECT * FROM order_deliveries WHERE order_id IN (${orderIds.map(() => '?').join(',')}) ORDER BY id`).bind(...orderIds).all();
  for (const d of results || []) map.get(d.order_id)?.push(d);
  return map;
}
const deliveredAt = (env) => env.DB.prepare("SELECT order_id, MAX(created_at) AS at FROM order_events WHERE status = 'entregue' GROUP BY order_id");

// ---------- cliente: aba Compras ----------
// Todos os pedidos do cliente da sessão, com cada produto e seu status.
export async function listMyPurchases(env, user) {
  const { results } = await env.DB.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 100').bind(user.id).all();
  const orders = results || [];
  const [items, vip] = await Promise.all([itemsByOrder(env, orders), vipNames(env, orders)]);
  return json({
    purchases: orders.map((o) => {
      const stage = stageOf(o);
      return { code: o.code, kind: o.kind, status: o.status, status_label: STATUS[o.status], stage, stage_label: STAGE[stage], total_cents: o.total_cents, discount_cents: o.discount_cents, created_at: o.created_at, items: shapeItems(o, items.get(o.id) || [], vip) };
    }),
  });
}

// ---------- cliente: aba Entregas ----------
// "delivered" = histórico de tudo que já foi entregue (com o conteúdo); "pending" = compras pagas ainda a caminho.
export async function listMyDeliveries(env, user) {
  const { results } = await env.DB.prepare("SELECT * FROM orders WHERE user_id = ? AND status NOT IN ('aguardando_pagamento','aguardando_aprovacao','recusado','cancelado') ORDER BY id DESC LIMIT 100").bind(user.id).all();
  const orders = results || [];
  const [items, vip, dels, when] = await Promise.all([itemsByOrder(env, orders), vipNames(env, orders), deliveriesFor(env, orders.map((o) => o.id)), deliveredAt(env).all()]);
  const at = new Map((when.results || []).map((r) => [r.order_id, r.at]));
  const delivered = [], pending = [];
  for (const o of orders) {
    const stage = stageOf(o), base = { code: o.code, kind: o.kind, stage, stage_label: STAGE[stage], total_cents: o.total_cents, created_at: o.created_at, items: shapeItems(o, items.get(o.id) || [], vip) };
    if (stage === 'entregue') {
      const isVip = o.kind === 'vip';
      delivered.push({
        ...base, delivered_at: isVip ? o.approved_at || o.updated_at : at.get(o.id) || o.updated_at,
        delivery_note: isVip ? null : o.delivery_note || null,
        auto_note: isVip ? 'Seu VIP foi ativado automaticamente quando o pagamento foi aprovado. A validade aparece em Minha conta → Perfil.' : null,
        deliveries: isVip ? [] : (dels.get(o.id) || []).map(publicDelivery),
      });
    } else pending.push(base);
  }
  delivered.sort((a, b) => String(b.delivered_at).localeCompare(String(a.delivered_at)));
  return json({ delivered, pending });
}

// Pedido individual (rota já existente) enriquecido com etapa, status por produto e conteúdo entregue.
export async function getMyOrder(env, user, code) {
  const res = await S.getMyOrder(env, user, code); // isolamento por cliente já é feito ali (404 para pedido alheio)
  const data = await res.json();
  const o = await env.DB.prepare('SELECT * FROM orders WHERE code = ? AND user_id = ?').bind(code, user.id).first();
  const [items, vip, dels] = await Promise.all([itemsByOrder(env, [o]), vipNames(env, [o]), deliveriesFor(env, [o.id])]);
  const stage = stageOf(o);
  data.order.stage = stage;
  data.order.stage_label = STAGE[stage];
  data.order.items_detail = shapeItems(o, items.get(o.id) || [], vip);
  data.order.deliveries = stage === 'entregue' && o.kind !== 'vip' ? (dels.get(o.id) || []).map(publicDelivery) : [];
  data.order.auto_note = stage === 'entregue' && o.kind === 'vip' ? 'Seu VIP foi ativado automaticamente quando o pagamento foi aprovado.' : null;
  return json(data);
}

const safeName = (n) => String(n || 'arquivo').replace(/[^\p{L}\p{N}._ -]+/gu, '_').slice(0, 100) || 'arquivo';
async function streamFile(env, d) {
  if (!d || d.kind !== 'file' || !d.file_key || !env.UPLOADS) throw new HttpError(404, 'Arquivo não encontrado.');
  const obj = await env.UPLOADS.get(d.file_key);
  if (!obj) throw new HttpError(404, 'Arquivo ausente no armazenamento.');
  return new Response(obj.body, { headers: { 'Content-Type': d.file_mime || 'application/octet-stream', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(safeName(d.file_name))}`, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' } });
}
// O cliente só baixa arquivo da PRÓPRIA compra e somente depois de "Entregue".
export async function streamMyDeliveryFile(env, user, id) {
  if (!(await hasTable(env))) throw new HttpError(404, 'Arquivo não encontrado.');
  const d = await env.DB.prepare('SELECT d.*, o.status AS o_status, o.kind AS o_kind FROM order_deliveries d JOIN orders o ON o.id = d.order_id WHERE d.id = ? AND o.user_id = ?').bind(id, user.id).first();
  if (!d || d.o_status !== 'entregue') throw new HttpError(404, 'Arquivo não encontrado.');
  return streamFile(env, d);
}

// ---------- painel ----------
export async function adminOrderDetail(env, code) {
  const res = await M.adminOrderDetail(env, code);
  const data = await res.json();
  const o = data.order;
  const dels = (await deliveriesFor(env, [o.id])).get(o.id) || [];
  o.stage = stageOf(o); o.stage_label = STAGE[o.stage];
  o.deliveries = dels.map((d) => ({ ...publicDelivery(d), created_by: d.created_by })); // a equipe também vê quem registrou
  o.deliveries_enabled = await hasTable(env);
  return json(data);
}
export async function streamAdminDeliveryFile(env, id) {
  if (!(await hasTable(env))) throw new HttpError(404, 'Arquivo não encontrado.');
  return streamFile(env, await env.DB.prepare('SELECT * FROM order_deliveries WHERE id = ?').bind(id).first());
}

const FILE_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf', 'application/zip': 'zip' };
const MAGIC = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/webp': [0x52, 0x49, 0x46, 0x46], 'application/pdf': [0x25, 0x50, 0x44, 0x46], 'application/zip': [0x50, 0x4b, 0x03, 0x04] };
const FILE_MAX = 10 * 1024 * 1024;
async function storeDeliveryFile(env, orderId, file) {
  if (!env.UPLOADS) throw new HttpError(503, 'Armazenamento de arquivos (R2) não configurado. Crie o binding "UPLOADS".');
  if (!(file && typeof file === 'object' && file.size != null)) throw new HttpError(400, 'Envie o arquivo da entrega.');
  if (file.size === 0 || file.size > FILE_MAX) throw new HttpError(413, 'Arquivo vazio ou maior que 10 MB.');
  const ext = FILE_TYPES[file.type];
  if (!ext) throw new HttpError(415, 'Tipo de arquivo não permitido (use JPG, PNG, WEBP, PDF ou ZIP).');
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  if (!MAGIC[file.type].every((b, i) => head[i] === b)) throw new HttpError(415, 'O conteúdo do arquivo não corresponde ao tipo informado.');
  const key = `deliveries/${orderId}/${randomToken(18)}.${ext}`;
  await env.UPLOADS.put(key, buf, { httpMetadata: { contentType: file.type } });
  return { key, mime: file.type, size: file.size, name: safeName(file.name) };
}

const DELIVERABLE = ['pagamento_aprovado', 'em_processamento', 'aguardando_aquisicao', 'produto_adquirido', 'aguardando_entrega', 'entregue'];
// Registra uma entrega REAL (link, código, arquivo ou instruções) em um pedido de produto já pago.
export async function adminAddDelivery(request, env, admin, ip, code) {
  if (!(await hasTable(env))) throw new HttpError(503, 'Aplique a migração 0005 (npm run db:migrate:remote) para registrar entregas.');
  const o = await env.DB.prepare('SELECT id, user_id, kind, status FROM orders WHERE code = ?').bind(code).first();
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');
  if (o.kind !== 'product') throw new HttpError(409, 'Pedidos de VIP são entregues automaticamente na aprovação do pagamento.');
  if (!DELIVERABLE.includes(o.status)) throw new HttpError(409, 'Só é possível registrar entrega depois que o pagamento for aprovado (e antes de cancelado/recusado).');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM order_deliveries WHERE order_id = ?').bind(o.id).first();
  if (n.n >= 20) throw new HttpError(429, 'Limite de 20 entregas por pedido.');

  let b, file = null;
  if ((request.headers.get('Content-Type') || '').includes('multipart/form-data')) { const f = await request.formData(); b = Object.fromEntries([...f].filter(([, v]) => typeof v === 'string')); file = f.get('file'); } else b = await request.json().catch(() => { throw new HttpError(400, 'Corpo inválido.'); });
  const kind = String(b.kind || '');
  if (!KINDS[kind]) throw new HttpError(400, 'Tipo de entrega inválido (link, code, file ou instructions).');
  const title = cleanText(b.title, 120) || null;
  let itemId = null;
  if (b.order_item_id !== undefined && b.order_item_id !== null && b.order_item_id !== '') {
    itemId = intIn(b.order_item_id, 1, 1e12);
    const it = itemId && await env.DB.prepare('SELECT id FROM order_items WHERE id = ? AND order_id = ?').bind(itemId, o.id).first();
    if (!it) throw new HttpError(400, 'O produto informado não pertence a este pedido.');
  }
  let content = null, up = null;
  if (kind === 'file') up = await storeDeliveryFile(env, o.id, file);
  else {
    content = cleanText(b.content, kind === 'instructions' ? 4000 : 2000);
    if (!content) throw new HttpError(400, 'Informe o conteúdo da entrega.');
    if (kind === 'link') {
      let u; try { u = new URL(content); } catch { throw new HttpError(400, 'Link inválido (use http:// ou https://).'); }
      if (!['http:', 'https:'].includes(u.protocol)) throw new HttpError(400, 'Link inválido (use http:// ou https://).');
      content = u.toString();
    }
  }
  const now = nowIso(), who = actorLabel(admin);
  const r = await env.DB.prepare('INSERT INTO order_deliveries (order_id, order_item_id, kind, title, content, file_key, file_name, file_mime, file_size, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(o.id, itemId, kind, title, content, up?.key ?? null, up?.name ?? null, up?.mime ?? null, up?.size ?? null, who, now).run();
  await audit(env, who, 'pedido.entrega.registrar', 'order', code, { kind, item: itemId }, 'ok', ip);
  if (o.status === 'entregue') await notifyUser(env, o.user_id, 'pedido', `Pedido ${code}`, 'Há uma nova informação de entrega no seu pedido. Veja em Minha conta → Entregas.');
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}
// Antes de "Entregue" a equipe pode corrigir; depois, o histórico do que o cliente recebeu é preservado.
export async function adminDeleteDelivery(env, admin, ip, code, id) {
  if (!(await hasTable(env))) throw new HttpError(404, 'Entrega não encontrada.');
  const d = await env.DB.prepare('SELECT d.*, o.status AS o_status FROM order_deliveries d JOIN orders o ON o.id = d.order_id WHERE d.id = ? AND o.code = ?').bind(id, code).first();
  if (!d) throw new HttpError(404, 'Entrega não encontrada.');
  if (d.o_status === 'entregue') throw new HttpError(409, 'O pedido já foi entregue: o histórico do que o cliente recebeu é preservado.');
  await env.DB.prepare('DELETE FROM order_deliveries WHERE id = ?').bind(id).run();
  if (d.file_key && env.UPLOADS) { try { await env.UPLOADS.delete(d.file_key); } catch { /* arquivo órfão não bloqueia */ } }
  await audit(env, actorLabel(admin), 'pedido.entrega.remover', 'order', code, { id, kind: d.kind }, 'ok', ip);
  return json({ ok: true });
}
