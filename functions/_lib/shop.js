import { HttpError, audit, cleanText, intIn, json, nowIso, randomToken, readJson, slugify, tableCols } from './core.js';
import { discordNotify, discordSetRole } from './integrations.js';
import { generateVipReceipt } from './receipt.js';
import { sendSalesReceipt } from './saleschannel.js';

export const STATUS = {
  aguardando_pagamento: 'Aguardando pagamento',
  aguardando_aprovacao: 'Aguardando aprovação',
  pagamento_aprovado: 'Pagamento aprovado',
  em_processamento: 'Em processamento',
  aguardando_aquisicao: 'Aguardando aquisição manual',
  produto_adquirido: 'Produto adquirido',
  aguardando_entrega: 'Aguardando entrega',
  entregue: 'Entregue',
  recusado: 'Recusado',
  cancelado: 'Cancelado',
};
// Transições permitidas (fluxo manual). O pagamento só é aprovado a partir de "aguardando_aprovacao".
const NEXT = {
  aguardando_pagamento: ['aguardando_aprovacao', 'cancelado'],
  aguardando_aprovacao: ['pagamento_aprovado', 'recusado', 'cancelado'],
  pagamento_aprovado: ['em_processamento', 'aguardando_aquisicao', 'cancelado'],
  em_processamento: ['aguardando_aquisicao', 'cancelado'],
  aguardando_aquisicao: ['produto_adquirido', 'cancelado'],
  produto_adquirido: ['aguardando_entrega', 'entregue'],
  aguardando_entrega: ['entregue'],
  entregue: [], recusado: [], cancelado: [],
};
const RELEASES_STOCK = new Set(['aguardando_pagamento', 'aguardando_aprovacao']); // reserva ainda não virou venda
export const money = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ---------- notificações por cliente ----------
export async function notifyUser(env, userId, category, title, message, info = null) {
  await env.DB.prepare('INSERT INTO notifications (user_id, category, title, message, info, active, created_by, created_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)')
    .bind(userId, category, cleanText(title, 120), cleanText(message, 1000), info ? cleanText(info, 500) : null, 'sistema', nowIso()).run();
}
async function discordLog(env, content) {
  try {
    const r = await discordNotify(env, env.DISCORD_ORDERS_CHANNEL_ID, content);
    return r;
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// ---------- catálogo ----------
export async function listProducts(env, url) {
  const cat = cleanText(url.searchParams.get('categoria'), 60);
  const q = cleanText(url.searchParams.get('q'), 60);
  const where = ['p.active = 1'];
  const args = [];
  if (cat) { where.push('c.slug = ?'); args.push(cat); }
  if (q) { where.push('p.name LIKE ?'); args.push(`%${q.replace(/[%_]/g, '')}%`); }
  const extra = (await tableCols(env, 'shop_products')).has('compare_price_cents') ? ', p.compare_price_cents, p.featured' : '';
  const { results } = await env.DB.prepare(
    `SELECT p.id, p.name, p.slug, p.description, p.image_url, p.price_cents, p.stock_available, c.name AS category, c.slug AS category_slug${extra}
     FROM shop_products p LEFT JOIN categories c ON c.id = p.category_id WHERE ${where.join(' AND ')} ORDER BY p.name LIMIT 200`).bind(...args).all();
  const cats = await env.DB.prepare('SELECT name, slug FROM categories WHERE active = 1 ORDER BY name').all();
  return json({ products: results || [], categories: cats.results || [] });
}
export async function getProduct(env, slug) {
  const extra = (await tableCols(env, 'shop_products')).has('compare_price_cents') ? ', p.compare_price_cents, p.featured' : '';
  const p = await env.DB.prepare(
    `SELECT p.id, p.name, p.slug, p.description, p.image_url, p.price_cents, p.stock_available, c.name AS category${extra}
     FROM shop_products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.slug = ? AND p.active = 1`).bind(slug).first();
  if (!p) throw new HttpError(404, 'Produto não encontrado.');
  return json({ product: p });
}

// ---------- cupons (validação sempre no servidor) ----------
export async function priceCart(env, userId, rawItems, couponCode) {
  if (!Array.isArray(rawItems) || !rawItems.length || rawItems.length > 30) throw new HttpError(400, 'Carrinho vazio ou grande demais.');
  const merged = new Map();
  for (const it of rawItems) {
    const id = intIn(it?.product_id, 1, 1e9), qty = intIn(it?.quantity, 1, 100);
    if (!id || !qty) throw new HttpError(400, 'Item inválido no carrinho.');
    merged.set(id, (merged.get(id) || 0) + qty);
  }
  const items = [];
  for (const [id, quantity] of merged) {
    const p = await env.DB.prepare('SELECT id, name, price_cents, stock_available, active FROM shop_products WHERE id = ?').bind(id).first();
    if (!p || !p.active) throw new HttpError(404, 'Um dos produtos não está mais disponível.');
    if (p.stock_available < quantity) throw new HttpError(409, `Estoque insuficiente para "${p.name}" (disponível: ${p.stock_available}).`);
    items.push({ product_id: id, name: p.name, unit_cents: p.price_cents, quantity });
  }
  const subtotal = items.reduce((s, i) => s + i.unit_cents * i.quantity, 0);
  let discount = 0, coupon = null;
  if (couponCode) {
    coupon = await validateCoupon(env, userId, cleanText(couponCode, 40).toUpperCase(), subtotal, items);
    discount = couponDiscount(coupon);
  }
  return { items, subtotal, discount, total: Math.max(0, subtotal - discount), coupon };
}
// Desconto sempre calculado no servidor e nunca maior que o valor elegível.
const couponDiscount = (c) => Math.max(0, Math.min(c.eligibleCents, c.kind === 'percent' ? Math.floor((c.eligibleCents * Math.min(c.value, 100)) / 100) : c.value));
export async function validateCoupon(env, userId, code, subtotal, items) {
  const c = await env.DB.prepare('SELECT * FROM coupons WHERE code = ?').bind(code).first();
  const now = nowIso();
  if (!c || !c.active) throw new HttpError(400, 'Cupom inválido.');
  if (c.starts_at && c.starts_at > now) throw new HttpError(400, 'Este cupom ainda não está válido.');
  if (c.ends_at && c.ends_at < now) throw new HttpError(400, 'Este cupom expirou.');
  if (c.max_uses != null && c.uses >= c.max_uses) throw new HttpError(400, 'Este cupom atingiu o limite de usos.');
  if (c.max_uses_per_user != null) {
    const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM orders WHERE user_id = ? AND coupon_id = ? AND status NOT IN ('recusado','cancelado')").bind(userId, c.id).first();
    if (used.n >= c.max_uses_per_user) throw new HttpError(400, 'Você já usou este cupom o máximo de vezes.');
  }
  if (subtotal < c.min_order_cents) throw new HttpError(400, `Compra mínima para este cupom: ${money(c.min_order_cents)}.`);
  let eligible = subtotal;
  if (c.allowed_product_ids && items) {
    const allowed = new Set(JSON.parse(c.allowed_product_ids));
    eligible = items.filter((i) => allowed.has(i.product_id)).reduce((s, i) => s + i.unit_cents * i.quantity, 0);
    if (!eligible) throw new HttpError(400, 'Este cupom não vale para os produtos do carrinho.');
  }
  return { id: c.id, code: c.code, kind: c.kind, value: c.value, eligibleCents: eligible };
}
export async function handleQuote(request, env, user) {
  const b = await readJson(request);
  if (b.vip) return await quoteVipResponse(env, user, b);
  const q = await priceCart(env, user.id, b.items, b.coupon);
  return json({ items: q.items, subtotal_cents: q.subtotal, discount_cents: q.discount, total_cents: q.total, coupon: q.coupon?.code || null });
}

// ---------- criação de pedido (reserva de estoque atômica) ----------
const orderCode = () => 'UPZ-' + randomToken(5).replace(/[-_]/g, 'X').toUpperCase().slice(0, 7);
export async function handleCreateOrder(request, env, user) {
  const b = await readJson(request);
  if (b.vip) return await createVipOrder(env, user, { ...b.vip, coupon: b.coupon, game_id: b.game_id, idempotency_key: b.idempotency_key });
  const idem = cleanText(b.idempotency_key, 80) || null;
  if (idem) {
    const prev = await env.DB.prepare('SELECT id, code FROM orders WHERE user_id = ? AND idempotency_key = ?').bind(user.id, idem).first();
    if (prev) return json({ ok: true, duplicate: true, order: prev });
  }
  const q = await priceCart(env, user.id, b.items, b.coupon);
  const code = orderCode(), now = nowIso();
  const stmts = [
    env.DB.prepare('INSERT INTO orders (code, user_id, kind, status, subtotal_cents, discount_cents, total_cents, coupon_id, idempotency_key, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(code, user.id, 'product', 'aguardando_pagamento', q.subtotal, q.discount, q.total, q.coupon?.id ?? null, idem, now, now),
  ];
  const orderRef = '(SELECT id FROM orders WHERE code = ?)';
  for (const i of q.items) {
    stmts.push(env.DB.prepare(`INSERT INTO order_items (order_id, product_id, name, unit_cents, quantity) VALUES (${orderRef}, ?, ?, ?, ?)`).bind(code, i.product_id, i.name, i.unit_cents, i.quantity));
    // CHECK (stock_available >= 0) derruba o lote inteiro se faltar estoque (corrida entre clientes).
    stmts.push(env.DB.prepare('UPDATE shop_products SET stock_available = stock_available - ?, stock_reserved = stock_reserved + ?, updated_at = ? WHERE id = ?').bind(i.quantity, i.quantity, now, i.product_id));
    stmts.push(env.DB.prepare(`INSERT INTO stock_movements (product_id, kind, quantity, note, order_id, actor, created_at) VALUES (?, 'reserva', ?, 'Reserva do pedido', ${orderRef}, ?, ?)`).bind(i.product_id, i.quantity, code, `user:${user.id}`, now));
  }
  if (q.coupon) stmts.push(env.DB.prepare('UPDATE coupons SET uses = uses + 1 WHERE id = ?').bind(q.coupon.id));
  stmts.push(env.DB.prepare(`INSERT INTO order_events (order_id, status, note, actor, created_at) VALUES (${orderRef}, 'aguardando_pagamento', 'Pedido criado', ?, ?)`).bind(code, `user:${user.id}`, now));
  try {
    await env.DB.batch(stmts);
  } catch (e) {
    if (/CHECK constraint/i.test(String(e.message))) throw new HttpError(409, 'Estoque insuficiente. Atualize o carrinho.');
    if (/UNIQUE/i.test(String(e.message)) && idem) {
      const prev = await env.DB.prepare('SELECT id, code FROM orders WHERE user_id = ? AND idempotency_key = ?').bind(user.id, idem).first();
      if (prev) return json({ ok: true, duplicate: true, order: prev });
    }
    throw e;
  }
  await notifyUser(env, user.id, 'pedido', 'Pedido realizado', `Pedido ${code} criado. Envie o comprovante de pagamento para análise.`);
  await discordLog(env, `🛒 Novo pedido **${code}** — ${money(q.total)}`);
  return json({ ok: true, order: { code, total_cents: q.total, status: 'aguardando_pagamento' } }, 201);
}

// ---------- pedidos do cliente ----------
export async function listMyOrders(env, user) {
  const { results } = await env.DB.prepare('SELECT id, code, kind, status, total_cents, discount_cents, created_at FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 100').bind(user.id).all();
  return json({ orders: (results || []).map((o) => ({ ...o, status_label: STATUS[o.status] })) });
}
export async function getMyOrder(env, user, code) {
  const o = await env.DB.prepare('SELECT * FROM orders WHERE code = ? AND user_id = ?').bind(code, user.id).first(); // isolamento por cliente
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');
  const items = await env.DB.prepare('SELECT product_id, name, unit_cents, quantity FROM order_items WHERE order_id = ?').bind(o.id).all();
  const events = await env.DB.prepare('SELECT status, note, created_at FROM order_events WHERE order_id = ? ORDER BY id').bind(o.id).all();
  const proofs = await env.DB.prepare('SELECT id, created_at FROM payment_proofs WHERE order_id = ?').bind(o.id).all();
  return json({
    order: {
      code: o.code, kind: o.kind, status: o.status, status_label: STATUS[o.status], subtotal_cents: o.subtotal_cents, discount_cents: o.discount_cents,
      total_cents: o.total_cents, game_id: o.game_id || null, vip_quantity: o.vip_quantity || 1, decision_note: o.decision_note, delivery_note: o.status === 'entregue' ? o.delivery_note : null, created_at: o.created_at,
      items: items.results || [], events: (events.results || []).map((e) => ({ ...e, status_label: STATUS[e.status] })), proofs: proofs.results || [],
    },
  });
}

// ---------- comprovantes (R2 privado) ----------
const PROOF_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const PROOF_MAX = 5 * 1024 * 1024;
const MAGIC = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/webp': [0x52, 0x49, 0x46, 0x46], 'application/pdf': [0x25, 0x50, 0x44, 0x46] };
export async function storeUpload(env, prefix, file) {
  if (!env.UPLOADS) throw new HttpError(503, 'Armazenamento de arquivos (R2) não configurado. Crie o binding "UPLOADS".');
  if (!(file && typeof file === 'object' && file.size != null)) throw new HttpError(400, 'Envie um arquivo.');
  if (file.size > PROOF_MAX || file.size === 0) throw new HttpError(413, 'Arquivo vazio ou maior que 5 MB.');
  const ext = PROOF_TYPES[file.type];
  if (!ext) throw new HttpError(415, 'Tipo de arquivo não permitido (use JPG, PNG, WEBP ou PDF).');
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf.slice(0, 4));
  if (!MAGIC[file.type].every((b, i) => head[i] === b)) throw new HttpError(415, 'O conteúdo do arquivo não corresponde ao tipo informado.');
  const key = `${prefix}/${randomToken(18)}.${ext}`;
  await env.UPLOADS.put(key, buf, { httpMetadata: { contentType: file.type } });
  return { key, mime: file.type, size: file.size };
}
export async function handleProofUpload(request, env, user, code) {
  const o = await env.DB.prepare('SELECT id, status FROM orders WHERE code = ? AND user_id = ?').bind(code, user.id).first();
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');
  if (!['aguardando_pagamento', 'aguardando_aprovacao'].includes(o.status)) throw new HttpError(409, 'Este pedido não aceita mais comprovantes.');
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM payment_proofs WHERE order_id = ?').bind(o.id).first();
  if (n.n >= 5) throw new HttpError(429, 'Limite de comprovantes por pedido atingido.');
  const form = await request.formData();
  const up = await storeUpload(env, `proofs/${o.id}`, form.get('file'));
  const now = nowIso();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO payment_proofs (order_id, user_id, r2_key, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(o.id, user.id, up.key, up.mime, up.size, now),
    env.DB.prepare("UPDATE orders SET status = 'aguardando_aprovacao', updated_at = ? WHERE id = ? AND status = 'aguardando_pagamento'").bind(now, o.id),
    env.DB.prepare("INSERT INTO order_events (order_id, status, note, actor, created_at) SELECT ?, 'aguardando_aprovacao', 'Comprovante enviado', ?, ? WHERE (SELECT status FROM orders WHERE id = ?) = 'aguardando_aprovacao' AND NOT EXISTS (SELECT 1 FROM order_events WHERE order_id = ? AND status = 'aguardando_aprovacao')").bind(o.id, `user:${user.id}`, now, o.id, o.id),
  ]);
  await discordLog(env, `🧾 Comprovante recebido no pedido **${code}**`);
  return json({ ok: true }, 201);
}
// Somente administradores com permissão baixam comprovantes (nunca URL pública).
export async function streamProof(env, proofId) {
  const p = await env.DB.prepare('SELECT r2_key, mime FROM payment_proofs WHERE id = ?').bind(proofId).first();
  if (!p || !env.UPLOADS) throw new HttpError(404, 'Comprovante não encontrado.');
  const obj = await env.UPLOADS.get(p.r2_key);
  if (!obj) throw new HttpError(404, 'Arquivo ausente no armazenamento.');
  return new Response(obj.body, { headers: { 'Content-Type': p.mime, 'Content-Disposition': 'attachment', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, no-store' } });
}

// ---------- transição administrativa (idempotente) ----------
export async function transitionOrder(env, actor, ip, code, to, note, executionContext = null) {
  if (!STATUS[to]) throw new HttpError(400, 'Status inválido.');
  const o = await env.DB.prepare('SELECT * FROM orders WHERE code = ?').bind(code).first();
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');
  if (!NEXT[o.status].includes(to)) throw new HttpError(409, `Transição não permitida: ${STATUS[o.status]} → ${STATUS[to]}.`);
  if (['recusado', 'cancelado'].includes(to) && !cleanText(note, 500)) throw new HttpError(400, 'Informe a justificativa.');
  // Nada de entrega "de mentira": para marcar um produto como Entregue, o que o cliente recebeu precisa estar registrado.
  if (to === 'entregue' && o.kind === 'product') {
    const withNote = Boolean(cleanText(o.delivery_note, 4000));
    const withItems = (await tableCols(env, 'order_deliveries')).size ? (await env.DB.prepare('SELECT COUNT(*) AS n FROM order_deliveries WHERE order_id = ?').bind(o.id).first()).n > 0 : false;
    if (!withNote && !withItems) throw new HttpError(409, 'Antes de marcar como Entregue, registre o que foi entregue ao cliente (link, código, arquivo ou instruções) ou preencha a observação de entrega.');
  }
  const now = nowIso();
  // "Claim": só uma requisição consegue sair do status atual (evita aprovação duplicada).
  const claim = await env.DB.prepare('UPDATE orders SET status = ?, updated_at = ?, decision_note = COALESCE(?, decision_note), approved_by = CASE WHEN ? = \'pagamento_aprovado\' THEN ? ELSE approved_by END, approved_at = CASE WHEN ? = \'pagamento_aprovado\' THEN ? ELSE approved_at END WHERE id = ? AND status = ?')
    .bind(to, now, note ? cleanText(note, 500) : null, to, actor, to, now, o.id, o.status).run();
  if (claim.meta.changes !== 1) throw new HttpError(409, 'O pedido já foi atualizado por outra operação.');

  const items = (await env.DB.prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?').bind(o.id).all()).results || [];
  const stmts = [env.DB.prepare('INSERT INTO order_events (order_id, status, note, actor, created_at) VALUES (?, ?, ?, ?, ?)').bind(o.id, to, note ? cleanText(note, 500) : null, actor, now)];
  if (to === 'pagamento_aprovado') {
    for (const i of items) {
      stmts.push(env.DB.prepare('UPDATE shop_products SET stock_reserved = stock_reserved - ?, stock_sold = stock_sold + ?, updated_at = ? WHERE id = ?').bind(i.quantity, i.quantity, now, i.product_id));
      stmts.push(env.DB.prepare("INSERT INTO stock_movements (product_id, kind, quantity, note, order_id, actor, created_at) VALUES (?, 'venda', ?, 'Pagamento aprovado', ?, ?, ?)").bind(i.product_id, i.quantity, o.id, actor, now));
    }
  }
  if (['recusado', 'cancelado'].includes(to) && RELEASES_STOCK.has(o.status)) {
    for (const i of items) {
      stmts.push(env.DB.prepare('UPDATE shop_products SET stock_reserved = stock_reserved - ?, stock_available = stock_available + ?, updated_at = ? WHERE id = ?').bind(i.quantity, i.quantity, now, i.product_id));
      stmts.push(env.DB.prepare("INSERT INTO stock_movements (product_id, kind, quantity, note, order_id, actor, created_at) VALUES (?, 'liberacao', ?, ?, ?, ?, ?)").bind(i.product_id, i.quantity, `Pedido ${to}`, o.id, actor, now));
    }
  }
  if (['recusado', 'cancelado'].includes(to) && o.coupon_id) stmts.push(env.DB.prepare('UPDATE coupons SET uses = MAX(uses - 1, 0) WHERE id = ?').bind(o.coupon_id));
  try {
    await env.DB.batch(stmts);
  } catch (e) {
    await env.DB.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?').bind(o.status, now, o.id, to).run(); // desfaz o claim
    await audit(env, actor, 'pedido.transicao', 'order', code, { from: o.status, to }, 'erro', ip);
    throw e;
  }
  let vipResult = null;
  if (to === 'pagamento_aprovado' && o.kind === 'vip') vipResult = await activateVip(env, o, actor);
  // Comprovante da compra VIP: só depois da aprovação e da ativação. Nunca lança erro (falha fica no log de auditoria) e não altera o retorno.
  if (to === 'pagamento_aprovado' && o.kind === 'vip') await generateVipReceipt(env, o.id, actor, ip);
  await audit(env, actor, 'pedido.transicao', 'order', code, { from: o.status, to, note: note || null }, 'ok', ip);
  const msg = { pagamento_aprovado: 'Seu pagamento foi aprovado.', recusado: `Pagamento recusado. Motivo: ${note}`, cancelado: `Pedido cancelado. Motivo: ${note}`, produto_adquirido: 'Seu produto foi adquirido.', entregue: 'Seu pedido foi entregue. Veja o que você recebeu em Minha conta → Entregas.' }[to] || `Status atualizado: ${STATUS[to]}.`;
  await notifyUser(env, o.user_id, 'pedido', `Pedido ${code}`, msg);
  // Nenhuma chamada de notificação ao Discord segura a resposta de aprovação.
  // waitUntil mantém as tarefas vivas após a resposta HTTP; falhas não desfazem a venda nem o VIP.
  const backgroundTasks = [discordLog(env, `📦 Pedido **${code}**: ${STATUS[o.status]} → **${STATUS[to]}**`)];
  if (to === 'pagamento_aprovado' && o.kind === 'vip') backgroundTasks.push(sendSalesReceipt(env, o.id, { actor, ip }));
  const background = Promise.allSettled(backgroundTasks);
  if (executionContext?.waitUntil) executionContext.waitUntil(background);
  else background.catch((e) => console.error('Notificação em segundo plano:', String(e?.message || e).slice(0, 200)));
  return { ok: true, status: to, vip: vipResult };
}

// ---------- VIP: ativação e renovação (acrescenta à validade vigente) ----------
export async function activateVip(env, order, actor) {
  const plan = await env.DB.prepare('SELECT * FROM vip_plans WHERE id = ?').bind(order.vip_plan_id).first();
  if (!plan) return { error: 'plano ausente' };
  const now = new Date();
  const cur = await env.DB.prepare("SELECT * FROM vip_subscriptions WHERE user_id = ? AND status = 'active' AND expires_at > ? ORDER BY expires_at DESC LIMIT 1").bind(order.user_id, now.toISOString()).first();
  const base = cur ? new Date(cur.expires_at) : now;
  const days = plan.duration_days * Math.max(1, Number(order.vip_quantity) || 1); // 0006: vários períodos numa compra
  const expires = new Date(base.getTime() + days * 86400000).toISOString();
  let subId;
  if (cur) {
    subId = cur.id;
    await env.DB.prepare('UPDATE vip_subscriptions SET expires_at = ?, plan_id = ? WHERE id = ?').bind(expires, plan.id, cur.id).run();
  } else {
    const r = await env.DB.prepare("INSERT INTO vip_subscriptions (user_id, plan_id, status, starts_at, expires_at, created_at) VALUES (?, ?, 'active', ?, ?, ?)").bind(order.user_id, plan.id, now.toISOString(), expires, now.toISOString()).run();
    subId = r.meta.last_row_id;
  }
  await env.DB.prepare('INSERT INTO vip_renewals (subscription_id, order_id, days_added, previous_expires_at, new_expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(subId, order.id, days, cur?.expires_at ?? null, expires, now.toISOString()).run();
  await notifyUser(env, order.user_id, 'vip', cur ? 'VIP renovado' : 'VIP ativado', `Seu plano ${plan.name} vale até ${expires.slice(0, 10)}.`);
  return syncVipRole(env, order.user_id, plan.discord_role_id, true, subId);
}
// Concede/remove o cargo e devolve a resposta REAL da API do Discord (nada é presumido).
export async function syncVipRole(env, userId, roleId, grant, subId) {
  const u = await env.DB.prepare('SELECT discord_id FROM users WHERE id = ?').bind(userId).first();
  if (!roleId) return { role: 'plano sem cargo configurado' };
  if (!u?.discord_id) return { role: 'cliente sem Discord vinculado' };
  try {
    const r = await discordSetRole(env, u.discord_id, roleId, grant);
    if (r.ok && subId) await env.DB.prepare('UPDATE vip_subscriptions SET role_synced = ? WHERE id = ?').bind(grant ? 1 : 0, subId).run();
    await audit(env, 'sistema', grant ? 'vip.cargo.conceder' : 'vip.cargo.remover', 'user', userId, { status: r.status }, r.ok ? 'ok' : 'erro');
    return { role: r.ok ? 'sincronizado' : `Discord respondeu ${r.status}` };
  } catch (e) {
    await audit(env, 'sistema', 'vip.cargo.sync', 'user', userId, { erro: e.message }, 'erro');
    return { role: e.message };
  }
}
// Executada pelo cron e também sob demanda no painel: expira VIPs vencidos e remove cargos.
export async function expireVips(env) {
  const { results } = await env.DB.prepare("SELECT s.id, s.user_id, p.discord_role_id FROM vip_subscriptions s JOIN vip_plans p ON p.id = s.plan_id WHERE s.status = 'active' AND s.expires_at <= ?").bind(nowIso()).all();
  for (const s of results || []) {
    const c = await env.DB.prepare("UPDATE vip_subscriptions SET status = 'expired' WHERE id = ? AND status = 'active'").bind(s.id).run();
    if (c.meta.changes !== 1) continue;
    await syncVipRole(env, s.user_id, s.discord_role_id, false, s.id);
    await notifyUser(env, s.user_id, 'vip', 'VIP vencido', 'Seu VIP venceu. Renove para continuar com os benefícios.');
  }
  return (results || []).length;
}
// ---------- VIP: preço, cupom e ID do jogo sempre validados no servidor ----------
const GAME_ID_RE = /^[\p{L}\p{N}_.#@:\- ]{3,40}$/u;
export function cleanGameId(v) {
  const g = cleanText(v, 60).replace(/\s+/g, ' ');
  if (!GAME_ID_RE.test(g)) throw new HttpError(400, 'ID do jogo inválido. Use de 3 a 40 caracteres (letras, números e . _ - # @ :).');
  return g;
}
export async function priceVip(env, userId, planId, qtyRaw, couponCode) {
  const plan = await env.DB.prepare('SELECT * FROM vip_plans WHERE id = ? AND active = 1').bind(intIn(planId, 1, 1e9)).first();
  if (!plan) throw new HttpError(404, 'Plano não encontrado.');
  const qty = intIn(qtyRaw ?? 1, 1, 12);
  if (!qty) throw new HttpError(400, 'Quantidade inválida (de 1 a 12 períodos).');
  const subtotal = plan.price_cents * qty;
  let discount = 0, coupon = null;
  if (couponCode) {
    // items = [] faz cupons restritos a produtos específicos não valerem para VIP.
    try { coupon = await validateCoupon(env, userId, cleanText(couponCode, 40).toUpperCase(), subtotal, []); }
    catch (e) { throw e instanceof HttpError && /não vale para os produtos/.test(e.message) ? new HttpError(400, 'Este cupom não vale para planos VIP.') : e; }
    discount = couponDiscount(coupon);
  }
  const needs = (await tableCols(env, 'vip_plans')).has('requires_game_id') ? Boolean(plan.requires_game_id) : false;
  return { plan, qty, subtotal, discount, total: Math.max(0, subtotal - discount), coupon, requiresGameId: needs };
}
async function quoteVipResponse(env, user, b) {
  if (Array.isArray(b.items) && b.items.length) throw new HttpError(400, 'Não é possível misturar VIP e produtos no mesmo pedido.');
  const q = await priceVip(env, user.id, b.vip.plan_id, b.vip.quantity, b.coupon);
  return json({
    items: [{ vip_plan_id: q.plan.id, name: `VIP — ${q.plan.name}`, duration_days: q.plan.duration_days, unit_cents: q.plan.price_cents, quantity: q.qty }],
    subtotal_cents: q.subtotal, discount_cents: q.discount, total_cents: q.total, coupon: q.coupon?.code || null, requires_game_id: q.requiresGameId,
  });
}
export async function createVipOrder(env, user, b) {
  const idem = cleanText(b.idempotency_key, 80) || null;
  if (idem) {
    const prev = await env.DB.prepare('SELECT id, code, total_cents, status FROM orders WHERE user_id = ? AND idempotency_key = ?').bind(user.id, idem).first();
    if (prev) return json({ ok: true, duplicate: true, order: { code: prev.code, total_cents: prev.total_cents, status: prev.status } });
  }
  const q = await priceVip(env, user.id, b.plan_id, b.quantity, b.coupon);
  const has6 = (await tableCols(env, 'orders')).has('game_id');
  // ID do jogo: obrigatório (e validado) quando o plano exige. Se o cliente informou mesmo assim (ou se o banco ainda não
  // tem a migração 0006 e por isso o plano não "exige"), o ID válido é guardado em vez de ser descartado em silêncio.
  let gameId = null;
  if (q.requiresGameId) gameId = cleanGameId(b.game_id);
  else if (b.game_id) { try { gameId = cleanGameId(b.game_id); } catch { gameId = null; } }
  if (!has6 && q.qty > 1) throw new HttpError(503, 'Aplique a migração 0006 (npm run db:migrate:remote) para comprar mais de um período.');
  const code = orderCode(), now = nowIso();
  const note = `Pedido de VIP: ${q.plan.name}${q.qty > 1 ? ` × ${q.qty}` : ''} (${q.plan.duration_days * q.qty} dias)${q.coupon ? ` · cupom ${q.coupon.code} (− ${money(q.discount)})` : ''}${gameId ? ` · ID do jogo: ${gameId}` : ''}`;
  const insert = has6
    ? env.DB.prepare("INSERT INTO orders (code, user_id, kind, status, subtotal_cents, discount_cents, total_cents, coupon_id, vip_plan_id, vip_quantity, game_id, idempotency_key, created_at, updated_at) VALUES (?, ?, 'vip', 'aguardando_pagamento', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(code, user.id, q.subtotal, q.discount, q.total, q.coupon?.id ?? null, q.plan.id, q.qty, gameId, idem, now, now)
    : env.DB.prepare("INSERT INTO orders (code, user_id, kind, status, subtotal_cents, discount_cents, total_cents, coupon_id, vip_plan_id, idempotency_key, created_at, updated_at) VALUES (?, ?, 'vip', 'aguardando_pagamento', ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(code, user.id, q.subtotal, q.discount, q.total, q.coupon?.id ?? null, q.plan.id, idem, now, now);
  const stmts = [insert, env.DB.prepare("INSERT INTO order_events (order_id, status, note, actor, created_at) VALUES ((SELECT id FROM orders WHERE code = ?), 'aguardando_pagamento', ?, ?, ?)").bind(code, note, `user:${user.id}`, now)];
  // Reserva o uso do cupom de forma atômica (respeita max_uses mesmo com compras simultâneas); se o pedido falhar, devolve.
  if (q.coupon) {
    const c = await env.DB.prepare('UPDATE coupons SET uses = uses + 1 WHERE id = ? AND (max_uses IS NULL OR uses < max_uses)').bind(q.coupon.id).run();
    if (c.meta.changes !== 1) throw new HttpError(400, 'Este cupom atingiu o limite de usos.');
  }
  try {
    await env.DB.batch(stmts);
  } catch (e) {
    if (q.coupon) await env.DB.prepare('UPDATE coupons SET uses = MAX(uses - 1, 0) WHERE id = ?').bind(q.coupon.id).run();
    if (/UNIQUE/i.test(String(e.message)) && idem) {
      const prev = await env.DB.prepare('SELECT id, code, total_cents, status FROM orders WHERE user_id = ? AND idempotency_key = ?').bind(user.id, idem).first();
      if (prev) return json({ ok: true, duplicate: true, order: { code: prev.code, total_cents: prev.total_cents, status: prev.status } });
    }
    throw e;
  }
  await notifyUser(env, user.id, 'pedido', 'Pedido de VIP criado', `Pedido ${code} (${q.plan.name}). Envie o comprovante para análise.`);
  await discordLog(env, `👑 Novo pedido de VIP **${code}** — ${q.plan.name}${q.qty > 1 ? ` × ${q.qty}` : ''} — ${money(q.total)}${gameId ? ` — ID do jogo: ${gameId}` : ''}`);
  return json({ ok: true, order: { code, total_cents: q.total, status: 'aguardando_pagamento' } }, 201);
}
// Rota existente /vip/buy preservada: aceita também quantidade, cupom e ID do jogo.
export async function handleBuyVip(request, env, user) {
  return await createVipOrder(env, user, await readJson(request));
}
export { slugify };
