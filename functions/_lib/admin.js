import { HttpError, PERMISSIONS, audit, cleanText, hashPassword, intIn, isEmail, json, nowIso, readJson, slugify, tableCols } from './core.js';
import { actorLabel } from './auth.js';
import { STATUS, expireVips, notifyUser, syncVipRole } from './shop.js';
import { dropAvatarFile } from './avatars.js';

const page = (url, def = 25) => {
  const size = Math.min(100, Math.max(1, Number(url.searchParams.get('limit')) || def));
  const p = Math.max(1, Number(url.searchParams.get('page')) || 1);
  return { size, offset: (p - 1) * size, p };
};
const like = (s) => `%${cleanText(s, 60).replace(/[%_]/g, '')}%`;

// ---------- clientes ----------
export async function adminCustomers(env, url) {
  const { size, offset, p } = page(url);
  const q = cleanText(url.searchParams.get('q'), 60);
  const where = q ? "WHERE (name LIKE ? OR email LIKE ?) AND status <> 'deleted'" : "WHERE status <> 'deleted'";
  const args = q ? [like(q), like(q)] : [];
  const { results } = await env.DB.prepare(`SELECT id, name, email, avatar_url, discord_username, email_verified, status, created_at, last_login_at FROM users ${where} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...args, size, offset).all();
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM users ${where}`).bind(...args).first();
  return json({ customers: results || [], total: total.n, page: p, size });
}
export async function adminCustomerUpdate(request, env, admin, ip, id) {
  const b = await readJson(request);
  const status = b.status === 'blocked' ? 'blocked' : b.status === 'active' ? 'active' : null;
  if (!status) throw new HttpError(400, 'Status inválido.');
  const r = await env.DB.prepare("UPDATE users SET status = ? WHERE id = ? AND status <> 'deleted'").bind(status, id).run();
  if (!r.meta.changes) throw new HttpError(404, 'Cliente não encontrado.');
  if (status === 'blocked') await env.DB.prepare("DELETE FROM sessions WHERE subject_type = 'user' AND subject_id = ?").bind(id).run();
  await audit(env, actorLabel(admin), 'cliente.status', 'user', id, { status }, 'ok', ip);
  return json({ ok: true });
}

// Alterar o e-mail de uma conta: exclusivo da administração (o cliente só visualiza o e-mail no perfil).
export async function adminCustomerEmail(request, env, admin, ip, id) {
  const b = await readJson(request);
  const email = cleanText(b.email, 254).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Informe um e-mail válido.');
  const u = await env.DB.prepare("SELECT id, email FROM users WHERE id = ? AND status <> 'deleted'").bind(id).first();
  if (!u) throw new HttpError(404, 'Cliente não encontrado.');
  if ((u.email || '').toLowerCase() === email) return json({ ok: true, email });
  if (await env.DB.prepare('SELECT id FROM users WHERE email = ? AND id <> ?').bind(email, id).first()) throw new HttpError(409, 'Já existe outra conta com este e-mail.');
  await env.DB.batch([
    env.DB.prepare('UPDATE users SET email = ?, email_verified = 0 WHERE id = ?').bind(email, id),
    env.DB.prepare('DELETE FROM email_tokens WHERE user_id = ?').bind(id), // links de verificação/redefinição enviados ao e-mail antigo deixam de valer
  ]);
  await audit(env, actorLabel(admin), 'cliente.email', 'user', id, { de: u.email || null, para: email }, 'ok', ip);
  return json({ ok: true, email });
}

// Excluir conta de cliente. Sem nenhum histórico (pedidos, VIP, tickets) a conta é apagada de verdade.
// Com histórico, os dados pessoais são removidos e a linha fica anonimizada (status "deleted"), para que pedidos,
// financeiro e tickets antigos continuem consistentes. O e-mail e os vínculos Discord/Google ficam livres para novo cadastro.
export async function adminCustomerDelete(env, admin, ip, id) {
  const u = await env.DB.prepare('SELECT id, name, email, avatar_url, status FROM users WHERE id = ?').bind(id).first();
  if (!u || u.status === 'deleted') throw new HttpError(404, 'Cliente não encontrado.');
  const count = async (sql) => (await env.DB.prepare(sql).bind(id).first())?.n || 0;
  const history = (await count('SELECT COUNT(*) AS n FROM orders WHERE user_id = ?')) + (await count('SELECT COUNT(*) AS n FROM vip_subscriptions WHERE user_id = ?')) + (await count('SELECT COUNT(*) AS n FROM tickets WHERE user_id = ?'));
  // VIP ativo: cancela e retira o cargo no Discord antes de desvincular a conta.
  const { results: subs } = await env.DB.prepare("SELECT s.id, p.discord_role_id FROM vip_subscriptions s JOIN vip_plans p ON p.id = s.plan_id WHERE s.user_id = ? AND s.status = 'active'").bind(id).all();
  for (const s of subs || []) {
    await env.DB.prepare("UPDATE vip_subscriptions SET status = 'cancelled' WHERE id = ?").bind(s.id).run();
    await syncVipRole(env, id, s.discord_role_id, false, s.id);
  }
  const common = [
    env.DB.prepare("DELETE FROM sessions WHERE subject_type = 'user' AND subject_id = ?").bind(id),
    env.DB.prepare('DELETE FROM email_tokens WHERE user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM oauth_states WHERE link_user_id = ?').bind(id),
    env.DB.prepare('DELETE FROM notification_reads WHERE user_id = ?').bind(id),
  ];
  if (history === 0) await env.DB.batch([...common, env.DB.prepare('DELETE FROM notifications WHERE user_id = ?').bind(id), env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id)]);
  else await env.DB.batch([...common, env.DB.prepare("UPDATE users SET status = 'deleted', name = ?, email = NULL, password_hash = NULL, avatar_url = NULL, discord_id = NULL, discord_username = NULL, google_id = NULL, email_verified = 0 WHERE id = ?").bind(`Conta excluída #${id}`, id)]);
  await dropAvatarFile(env, id, u.avatar_url);
  await audit(env, actorLabel(admin), 'cliente.excluir', 'user', id, { nome: u.name, email: u.email || null, modo: history === 0 ? 'removida' : 'anonimizada (histórico preservado)' }, 'ok', ip);
  return json({ ok: true, mode: history === 0 ? 'removed' : 'anonymized' });
}

// ---------- administradores (o proprietário é intocável) ----------
const cleanPerms = (list) => (Array.isArray(list) ? [...new Set(list.filter((p) => PERMISSIONS.includes(p)))] : []);
const pubAdmin = (a) => ({ id: a.id, username: a.username, display_name: a.display_name, avatar_url: a.avatar_url, color: a.color, emoji: a.emoji, role_title: a.role_title, permissions: JSON.parse(a.permissions || '[]'), blocked: Boolean(a.blocked), created_at: a.created_at, email: a.email || null, discord_id: a.discord_id || null, google_linked: Boolean(a.google_id) });
// Vínculos para entrar no painel por Discord/Google (colunas da migração 0003; ignorados se ainda não aplicada).
// Só administradores já cadastrados entram: o vínculo é feito aqui, por quem tem permissão para gerenciar administradores.
async function linkFields(env, b, selfId) {
  const cols = await tableCols(env, 'admin_accounts');
  const out = { sets: [], args: [], cols: [] };
  if (!cols.has('email')) return out;
  const dup = async (col, val) => {
    if (val && await env.DB.prepare(`SELECT 1 FROM admin_accounts WHERE ${col} = ? AND id <> ?`).bind(val, selfId ?? 0).first()) throw new HttpError(409, 'Este vínculo já pertence a outro administrador.');
  };
  if (b.email !== undefined) {
    const email = cleanText(b.email, 254).toLowerCase();
    if (email && !isEmail(email)) throw new HttpError(400, 'E-mail inválido.');
    await dup('email', email);
    out.cols.push('email'); out.sets.push('email = ?'); out.args.push(email || null);
  }
  if (b.discord_id !== undefined) {
    const d = cleanText(b.discord_id, 30);
    if (d && !/^\d{5,25}$/.test(d)) throw new HttpError(400, 'Discord ID inválido (somente números; ative o Modo desenvolvedor no Discord e use "Copiar ID do usuário").');
    await dup('discord_id', d);
    out.cols.push('discord_id'); out.sets.push('discord_id = ?'); out.args.push(d || null);
  }
  if (b.unlink_google === true) { out.cols.push('google_id'); out.sets.push('google_id = ?'); out.args.push(null); }
  return out;
}
export async function adminList(env) {
  const { results } = await env.DB.prepare('SELECT * FROM admin_accounts ORDER BY id').all();
  return json({ admins: (results || []).map(pubAdmin), permissions: PERMISSIONS });
}
export async function adminCreate(request, env, admin, ip) {
  const b = await readJson(request);
  const username = cleanText(b.username, 40).toLowerCase();
  if (!/^[a-z0-9._-]{3,40}$/.test(username)) throw new HttpError(400, 'Usuário: 3 a 40 caracteres (letras, números, ponto, hífen ou _).');
  if (typeof b.password !== 'string' || b.password.length < 10 || b.password.length > 128) throw new HttpError(400, 'A senha do administrador deve ter de 10 a 128 caracteres.');
  if (env.ADMIN_USER && username === String(env.ADMIN_USER).toLowerCase()) throw new HttpError(409, 'Este nome pertence ao proprietário.');
  const perms = cleanPerms(b.permissions);
  // Ninguém além do proprietário concede "admins.gerenciar".
  if (!admin.isOwner && perms.includes('admins.gerenciar')) throw new HttpError(403, 'Somente o proprietário concede a permissão de gerenciar administradores.');
  const link = await linkFields(env, b, null);
  try {
    const r = await env.DB.prepare(`INSERT INTO admin_accounts (username, password_hash, display_name, avatar_url, color, emoji, role_title, permissions, created_by, created_at${link.cols.map((c) => ', ' + c).join('')}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?${link.cols.map(() => ', ?').join('')})`)
      .bind(username, await hashPassword(b.password), cleanText(b.display_name, 60) || username, safeUrl(b.avatar_url), /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : null, cleanText(b.emoji, 8) || null, cleanText(b.role_title, 60) || null, JSON.stringify(perms), actorLabel(admin), nowIso(), ...link.args).run();
    await audit(env, actorLabel(admin), 'admin.criar', 'admin', r.meta.last_row_id, { username, perms }, 'ok', ip);
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) throw new HttpError(409, 'Já existe um administrador com este usuário.');
    throw e;
  }
}
export async function adminUpdate(request, env, admin, ip, id) {
  const target = await env.DB.prepare('SELECT * FROM admin_accounts WHERE id = ?').bind(id).first();
  if (!target) throw new HttpError(404, 'Administrador não encontrado.');
  const b = await readJson(request);
  const perms = b.permissions !== undefined ? cleanPerms(b.permissions) : JSON.parse(target.permissions);
  if (!admin.isOwner && perms.includes('admins.gerenciar') && !JSON.parse(target.permissions).includes('admins.gerenciar')) throw new HttpError(403, 'Somente o proprietário concede a permissão de gerenciar administradores.');
  const blocked = b.blocked === undefined ? target.blocked : b.blocked ? 1 : 0;
  const sets = ['display_name = ?', 'avatar_url = ?', 'color = ?', 'emoji = ?', 'role_title = ?', 'permissions = ?', 'blocked = ?'];
  const args = [cleanText(b.display_name, 60) || target.display_name, b.avatar_url !== undefined ? safeUrl(b.avatar_url) : target.avatar_url, b.color !== undefined ? (/^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : null) : target.color, b.emoji !== undefined ? cleanText(b.emoji, 8) || null : target.emoji, b.role_title !== undefined ? cleanText(b.role_title, 60) || null : target.role_title, JSON.stringify(perms), blocked];
  if (typeof b.password === 'string' && b.password) {
    if (b.password.length < 10 || b.password.length > 128) throw new HttpError(400, 'A senha deve ter de 10 a 128 caracteres.');
    sets.push('password_hash = ?'); args.push(await hashPassword(b.password));
  }
  const link = await linkFields(env, b, id);
  sets.push(...link.sets); args.push(...link.args);
  await env.DB.prepare(`UPDATE admin_accounts SET ${sets.join(', ')} WHERE id = ?`).bind(...args, id).run();
  if (blocked || b.password || link.sets.length) await env.DB.prepare("DELETE FROM sessions WHERE subject_type = 'admin' AND subject_id = ?").bind(id).run();
  await audit(env, actorLabel(admin), 'admin.editar', 'admin', id, { permissions: perms, blocked: Boolean(blocked) }, 'ok', ip);
  return json({ ok: true });
}
export async function adminDelete(env, admin, ip, id) {
  const r = await env.DB.prepare('DELETE FROM admin_accounts WHERE id = ?').bind(id).run();
  if (!r.meta.changes) throw new HttpError(404, 'Administrador não encontrado.');
  await env.DB.prepare("DELETE FROM sessions WHERE subject_type = 'admin' AND subject_id = ?").bind(id).run();
  await audit(env, actorLabel(admin), 'admin.remover', 'admin', id, null, 'ok', ip);
  return json({ ok: true });
}
function safeUrl(u) {
  const s = String(u || '').trim();
  return /^https:\/\/[^\s"'<>]{1,500}$/.test(s) ? s : null;
}

// ---------- catálogo e estoque ----------
export async function adminProducts(env, url) {
  const { size, offset, p } = page(url, 50);
  const q = cleanText(url.searchParams.get('q'), 60);
  const conds = [];
  if ((await tableCols(env, 'shop_products')).has('deleted_at')) conds.push('p.deleted_at IS NULL'); // 0007: excluídos não aparecem
  if (q) conds.push('p.name LIKE ?');
  const where = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const { results } = await env.DB.prepare(`SELECT p.*, c.name AS category FROM shop_products p LEFT JOIN categories c ON c.id = p.category_id ${where} ORDER BY p.id DESC LIMIT ? OFFSET ?`).bind(...(q ? [like(q)] : []), size, offset).all();
  const live = (await tableCols(env, 'shop_products')).has('deleted_at') ? ' AND p.deleted_at IS NULL' : ''; // 0007: excluídos não contam
  const cats = await env.DB.prepare(`SELECT c.*, (SELECT COUNT(*) FROM shop_products p WHERE p.category_id = c.id${live}) AS product_count FROM categories c ORDER BY c.name`).all();
  return json({ products: (results || []).map((r) => ({ ...r, low_stock: r.stock_available <= r.low_stock_threshold })), categories: cats.results || [], page: p, size });
}
export async function adminSaveProduct(request, env, admin, ip, id) {
  const b = await readJson(request);
  const name = cleanText(b.name, 120);
  const price = intIn(b.price_cents, 0, 100_000_000);
  if (name.length < 2 || price === null) throw new HttpError(400, 'Informe nome e preço válidos (preço em centavos).');
  const cat = b.category_id ? intIn(b.category_id, 1, 1e9) : null;
  const now = nowIso();
  const fields = [cat, name, cleanText(b.description, 4000), safeUrl(b.image_url), price, intIn(b.low_stock_threshold, 0, 100000) ?? 3, b.active === false ? 0 : 1];
  // Preço "de" e destaque (migração 0003). Sem a migração, esses dois campos são ignorados e o resto continua funcionando.
  const hasExtra = (await tableCols(env, 'shop_products')).has('compare_price_cents');
  let compare = null;
  if (hasExtra && b.compare_price_cents !== undefined && b.compare_price_cents !== null && b.compare_price_cents !== '') {
    compare = intIn(b.compare_price_cents, 0, 100_000_000);
    if (compare === null) throw new HttpError(400, 'Preço antigo inválido.');
    if (compare !== 0 && compare <= price) throw new HttpError(400, 'O preço antigo deve ser maior que o preço atual.');
    if (compare === 0) compare = null;
  }
  const featured = b.featured ? 1 : 0;
  if (id) {
    const extraSql = hasExtra ? ', compare_price_cents = ?, featured = ?' : '';
    const extraArgs = hasExtra ? [compare, featured] : [];
    const r = await env.DB.prepare(`UPDATE shop_products SET category_id = ?, name = ?, description = ?, image_url = ?, price_cents = ?, low_stock_threshold = ?, active = ?, updated_at = ?${extraSql} WHERE id = ?`).bind(...fields, now, ...extraArgs, id).run();
    if (!r.meta.changes) throw new HttpError(404, 'Produto não encontrado.');
    await audit(env, actorLabel(admin), 'produto.editar', 'product', id, { name, price }, 'ok', ip);
    return json({ ok: true });
  }
  const initial = intIn(b.stock_available ?? 0, 0, 1_000_000) ?? 0;
  let slug = slugify(name);
  if (await env.DB.prepare('SELECT 1 FROM shop_products WHERE slug = ?').bind(slug).first()) slug += '-' + Date.now().toString(36);
  const r = await env.DB.prepare(`INSERT INTO shop_products (category_id, name, description, image_url, price_cents, low_stock_threshold, active, slug, stock_available, created_at, updated_at${hasExtra ? ', compare_price_cents, featured' : ''}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?${hasExtra ? ', ?, ?' : ''})`).bind(...fields, slug, initial, now, now, ...(hasExtra ? [compare, featured] : [])).run();
  if (initial) await env.DB.prepare("INSERT INTO stock_movements (product_id, kind, quantity, note, actor, created_at) VALUES (?, 'entrada', ?, 'Estoque inicial', ?, ?)").bind(r.meta.last_row_id, initial, actorLabel(admin), now).run();
  await audit(env, actorLabel(admin), 'produto.criar', 'product', r.meta.last_row_id, { name, price }, 'ok', ip);
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}
export async function adminDeleteProduct(env, admin, ip, id) {
  const hasCol = (await tableCols(env, 'shop_products')).has('deleted_at');
  const p = await env.DB.prepare(`SELECT id, name FROM shop_products WHERE id = ?${hasCol ? ' AND deleted_at IS NULL' : ''}`).bind(id).first();
  if (!p) throw new HttpError(404, 'Produto não encontrado (talvez já tenha sido excluído).');
  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM order_items WHERE product_id = ?').bind(id).first();
  // Sem pedidos: some de vez do banco, junto com a movimentação de estoque que só existia para ele.
  const mode = await removeOrArchive(env, 'shop_products', id, used.n > 0, [env.DB.prepare('DELETE FROM stock_movements WHERE product_id = ?').bind(id)]);
  await audit(env, actorLabel(admin), 'produto.excluir', 'product', id, { name: p.name, modo: mode }, 'ok', ip);
  return json({ ok: true, deleted: true, mode, history_preserved: mode === 'archived' });
}
export async function adminSaveCategory(request, env, admin, ip) {
  const b = await readJson(request);
  const name = cleanText(b.name, 60);
  if (name.length < 2) throw new HttpError(400, 'Informe o nome da categoria.');
  try {
    const r = await env.DB.prepare('INSERT INTO categories (name, slug) VALUES (?, ?)').bind(name, slugify(name)).run();
    await audit(env, actorLabel(admin), 'categoria.criar', 'category', r.meta.last_row_id, { name }, 'ok', ip);
    return json({ ok: true, id: r.meta.last_row_id }, 201);
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) throw new HttpError(409, 'Categoria já existe.');
    throw e;
  }
}
export async function adminUpdateCategory(request, env, admin, ip, id) {
  const b = await readJson(request);
  const cur = await env.DB.prepare('SELECT id, name, slug, active FROM categories WHERE id = ?').bind(id).first();
  if (!cur) throw new HttpError(404, 'Categoria não encontrada.');
  const name = b.name === undefined ? cur.name : cleanText(b.name, 60);
  if (name.length < 2) throw new HttpError(400, 'Informe o nome da categoria.');
  const active = b.active === undefined ? cur.active : (b.active === false || b.active === 0 ? 0 : 1);
  let slug = cur.slug;
  if (name !== cur.name) {
    slug = slugify(name);
    const clash = await env.DB.prepare('SELECT 1 FROM categories WHERE (slug = ? OR name = ?) AND id <> ?').bind(slug, name, id).first();
    if (clash) throw new HttpError(409, 'Já existe uma categoria com esse nome.');
  }
  try {
    await env.DB.prepare('UPDATE categories SET name = ?, slug = ?, active = ? WHERE id = ?').bind(name, slug, active, id).run();
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) throw new HttpError(409, 'Já existe uma categoria com esse nome.');
    throw e;
  }
  await audit(env, actorLabel(admin), 'categoria.editar', 'category', id, { de: cur.name, para: name, ativa: Boolean(active) }, 'ok', ip);
  return json({ ok: true });
}
// Remove só a categoria: os produtos continuam na loja (viram "Sem categoria"), com estoque e histórico intactos.
export async function adminDeleteCategory(env, admin, ip, id) {
  const cur = await env.DB.prepare('SELECT id, name FROM categories WHERE id = ?').bind(id).first();
  if (!cur) throw new HttpError(404, 'Categoria não encontrada (talvez já tenha sido removida).');
  const used = (await env.DB.prepare('SELECT COUNT(*) AS n FROM shop_products WHERE category_id = ?').bind(id).first()).n;
  await env.DB.batch([
    env.DB.prepare('UPDATE shop_products SET category_id = NULL WHERE category_id = ?').bind(id),
    env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id),
  ]);
  await audit(env, actorLabel(admin), 'categoria.excluir', 'category', id, { name: cur.name, produtos_sem_categoria: used }, 'ok', ip);
  return json({ ok: true, deleted: true, products_uncategorized: used });
}
// Movimentação manual: entrada, saída ou ajuste (valor absoluto). Nunca deixa o estoque negativo.
export async function adminStockMove(request, env, admin, ip, productId) {
  const b = await readJson(request);
  const kind = ['entrada', 'saida', 'ajuste'].includes(b.kind) ? b.kind : null;
  const qty = intIn(b.quantity, kind === 'ajuste' ? 0 : 1, 1_000_000);
  if (!kind || qty === null) throw new HttpError(400, 'Informe o tipo e uma quantidade válida.');
  const p = await env.DB.prepare('SELECT id, stock_available FROM shop_products WHERE id = ?').bind(productId).first();
  if (!p) throw new HttpError(404, 'Produto não encontrado.');
  const delta = kind === 'entrada' ? qty : kind === 'saida' ? -qty : qty - p.stock_available;
  const now = nowIso();
  try {
    await env.DB.batch([
      env.DB.prepare('UPDATE shop_products SET stock_available = stock_available + ?, updated_at = ? WHERE id = ?').bind(delta, now, productId),
      env.DB.prepare('INSERT INTO stock_movements (product_id, kind, quantity, note, actor, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(productId, kind, delta, cleanText(b.note, 300) || null, actorLabel(admin), now),
    ]);
  } catch (e) {
    if (/CHECK constraint/i.test(e.message)) throw new HttpError(409, 'A saída excede o estoque disponível.');
    throw e;
  }
  await audit(env, actorLabel(admin), 'estoque.' + kind, 'product', productId, { delta }, 'ok', ip);
  return json({ ok: true, delta });
}
export async function adminStockHistory(env, url, productId) {
  const { size, offset } = page(url, 50);
  const where = productId ? 'WHERE m.product_id = ?' : '';
  const { results } = await env.DB.prepare(`SELECT m.*, p.name AS product FROM stock_movements m JOIN shop_products p ON p.id = m.product_id ${where} ORDER BY m.id DESC LIMIT ? OFFSET ?`).bind(...(productId ? [productId] : []), size, offset).all();
  return json({ movements: results || [] });
}

// ---------- pedidos ----------
export async function adminOrders(env, url) {
  const { size, offset, p } = page(url);
  const where = [], args = [];
  const st = url.searchParams.get('status');
  if (st && STATUS[st]) { where.push('o.status = ?'); args.push(st); }
  const q = cleanText(url.searchParams.get('q'), 60);
  if (q) { where.push('(o.code LIKE ? OR u.email LIKE ? OR u.name LIKE ?)'); args.push(like(q), like(q), like(q)); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const { results } = await env.DB.prepare(`SELECT o.id, o.code, o.kind, o.status, o.total_cents, o.created_at, u.name AS customer, u.email FROM orders o JOIN users u ON u.id = o.user_id ${w} ORDER BY o.id DESC LIMIT ? OFFSET ?`).bind(...args, size, offset).all();
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM orders o JOIN users u ON u.id = o.user_id ${w}`).bind(...args).first();
  return json({ orders: (results || []).map((o) => ({ ...o, status_label: STATUS[o.status] })), total: total.n, page: p, size });
}
export async function adminOrderDetail(env, code) {
  const o = await env.DB.prepare('SELECT o.*, u.name AS customer, u.email, u.discord_username FROM orders o JOIN users u ON u.id = o.user_id WHERE o.code = ?').bind(code).first();
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');
  const items = await env.DB.prepare('SELECT id, product_id, name, unit_cents, quantity FROM order_items WHERE order_id = ?').bind(o.id).all();
  const events = await env.DB.prepare('SELECT status, note, actor, created_at FROM order_events WHERE order_id = ? ORDER BY id').bind(o.id).all();
  const proofs = await env.DB.prepare('SELECT id, mime, size, created_at FROM payment_proofs WHERE order_id = ?').bind(o.id).all();
  return json({ order: { ...o, status_label: STATUS[o.status], items: items.results || [], events: events.results || [], proofs: proofs.results || [] } });
}
export async function adminOrderNotes(request, env, admin, ip, code) {
  const b = await readJson(request);
  const r = await env.DB.prepare('UPDATE orders SET supplier_note = COALESCE(?, supplier_note), delivery_note = COALESCE(?, delivery_note), updated_at = ? WHERE code = ?')
    .bind(b.supplier_note !== undefined ? cleanText(b.supplier_note, 2000) : null, b.delivery_note !== undefined ? cleanText(b.delivery_note, 4000) : null, nowIso(), code).run();
  if (!r.meta.changes) throw new HttpError(404, 'Pedido não encontrado.');
  await audit(env, actorLabel(admin), 'pedido.notas', 'order', code, { supplier: b.supplier_note !== undefined, delivery: b.delivery_note !== undefined }, 'ok', ip);
  return json({ ok: true });
}
export async function adminRefund(request, env, admin, ip, code) {
  const b = await readJson(request);
  const o = await env.DB.prepare('SELECT id, user_id, total_cents, refunded_cents, status FROM orders WHERE code = ?').bind(code).first();
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');
  if (['aguardando_pagamento', 'aguardando_aprovacao', 'recusado'].includes(o.status)) throw new HttpError(409, 'Só é possível registrar reembolso de pedidos já pagos.');
  const cents = intIn(b.amount_cents, 1, o.total_cents - o.refunded_cents);
  if (cents === null) throw new HttpError(400, 'Valor inválido ou acima do saldo reembolsável.');
  await env.DB.batch([
    env.DB.prepare('UPDATE orders SET refunded_cents = refunded_cents + ?, updated_at = ? WHERE id = ?').bind(cents, nowIso(), o.id),
    env.DB.prepare("INSERT INTO order_events (order_id, status, note, actor, created_at) VALUES (?, ?, ?, ?, ?)").bind(o.id, o.status, `Reembolso registrado: ${cents} centavos. ${cleanText(b.note, 300)}`, actorLabel(admin), nowIso()),
  ]);
  await audit(env, actorLabel(admin), 'pedido.reembolso', 'order', code, { cents }, 'ok', ip);
  return json({ ok: true });
}

// ---------- cupons ----------
export async function adminCoupons(env) {
  const { results } = await env.DB.prepare('SELECT * FROM coupons ORDER BY id DESC LIMIT 200').all();
  return json({ coupons: results || [] });
}
export async function adminSaveCoupon(request, env, admin, ip, id) {
  const b = await readJson(request);
  const code = cleanText(b.code, 40).toUpperCase();
  if (!/^[A-Z0-9_-]{3,40}$/.test(code)) throw new HttpError(400, 'Código: 3 a 40 caracteres (A-Z, 0-9, - ou _).');
  const kind = b.kind === 'fixed' ? 'fixed' : b.kind === 'percent' ? 'percent' : null;
  const value = intIn(b.value, 1, kind === 'percent' ? 100 : 100_000_000);
  if (!kind || value === null) throw new HttpError(400, 'Tipo ou valor do desconto inválido.');
  const date = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
  const allowed = Array.isArray(b.allowed_product_ids) && b.allowed_product_ids.length ? JSON.stringify(b.allowed_product_ids.map((n) => intIn(n, 1, 1e9)).filter(Boolean)) : null;
  const vals = [kind, value, date(b.starts_at), date(b.ends_at), b.max_uses ? intIn(b.max_uses, 1, 1e9) : null, b.max_uses_per_user ? intIn(b.max_uses_per_user, 1, 1e6) : null, intIn(b.min_order_cents ?? 0, 0, 1e9) ?? 0, allowed, b.active === false ? 0 : 1];
  try {
    if (id) {
      const r = await env.DB.prepare('UPDATE coupons SET kind=?, value=?, starts_at=?, ends_at=?, max_uses=?, max_uses_per_user=?, min_order_cents=?, allowed_product_ids=?, active=? WHERE id = ?').bind(...vals, id).run();
      if (!r.meta.changes) throw new HttpError(404, 'Cupom não encontrado.');
    } else {
      const r = await env.DB.prepare('INSERT INTO coupons (kind, value, starts_at, ends_at, max_uses, max_uses_per_user, min_order_cents, allowed_product_ids, active, code, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').bind(...vals, code, nowIso()).run();
      id = r.meta.last_row_id;
    }
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) throw new HttpError(409, 'Já existe um cupom com este código.');
    throw e;
  }
  await audit(env, actorLabel(admin), id ? 'cupom.salvar' : 'cupom.criar', 'coupon', id, { code, kind, value }, 'ok', ip);
  return json({ ok: true, id }, 201);
}

// Excluir cupom: remove a linha do banco. Pedidos antigos guardam só o valor do desconto (e o id interno do cupom,
// que nunca é reaproveitado), então o histórico financeiro permanece intacto.
export async function adminDeleteCoupon(env, admin, ip, id) {
  const c = await env.DB.prepare('SELECT id, code FROM coupons WHERE id = ?').bind(id).first();
  if (!c) throw new HttpError(404, 'Cupom não encontrado (talvez já tenha sido excluído).');
  const stmts = [env.DB.prepare('DELETE FROM coupons WHERE id = ?').bind(id)];
  // O banner da loja guarda o código em texto livre: se for este cupom, deixa de ser exibido.
  stmts.push(env.DB.prepare("UPDATE app_settings SET value = '', updated_at = ? WHERE key = 'promo_coupon' AND UPPER(TRIM(value)) = ?").bind(nowIso(), c.code.toUpperCase()));
  await env.DB.batch(stmts);
  await audit(env, actorLabel(admin), 'cupom.excluir', 'coupon', id, { code: c.code }, 'ok', ip);
  return json({ ok: true, deleted: true, code: c.code });
}

// Exclusão com histórico preservado: sem pedidos/assinaturas o registro é apagado de verdade; com histórico ele é
// marcado como excluído (migração 0007), some da loja e do painel e não pode mais ser comprado.
async function removeOrArchive(env, table, id, referenced, cleanupStmts) {
  const hasCol = (await tableCols(env, table)).has('deleted_at');
  if (!referenced) {
    await env.DB.batch([...cleanupStmts, env.DB.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id)]);
    return 'removed';
  }
  if (!hasCol) throw new HttpError(503, 'Este item já tem histórico (pedidos ou assinaturas). Aplique a migração 0007 (npm run db:migrate:remote) para excluí-lo sem perder o histórico.');
  await env.DB.prepare(`UPDATE ${table} SET deleted_at = ?, active = 0 WHERE id = ?`).bind(nowIso(), id).run();
  return 'archived';
}

// ---------- VIP ----------
const VIP_LOGS_MARK = 'vip_logs_cleared_before_id'; // linha de app_settings (não pública); nenhuma tabela nova
export async function adminVip(env) {
  const hideDeleted = (await tableCols(env, 'vip_plans')).has('deleted_at') ? ' WHERE deleted_at IS NULL' : ''; // 0007
  const plans = await env.DB.prepare(`SELECT * FROM vip_plans${hideDeleted} ORDER BY id`).all();
  const subs = await env.DB.prepare('SELECT s.*, u.name, u.email, p.name AS plan FROM vip_subscriptions s JOIN users u ON u.id = s.user_id JOIN vip_plans p ON p.id = s.plan_id ORDER BY s.id DESC LIMIT 200').all();
  // Logs de assinatura (renovações) com cliente, plano e pedido. "Limpar logs" só esconde o que veio antes da marca abaixo.
  const cleared = await env.DB.prepare("SELECT value FROM app_settings WHERE key = ?").bind(VIP_LOGS_MARK).first();
  const mark = Number(cleared?.value) || 0;
  const ren = await env.DB.prepare('SELECT r.*, u.name AS customer_name, u.email AS customer_email, p.name AS plan, o.code AS order_code, o.total_cents FROM vip_renewals r LEFT JOIN vip_subscriptions s ON s.id = r.subscription_id LEFT JOIN users u ON u.id = s.user_id LEFT JOIN vip_plans p ON p.id = s.plan_id LEFT JOIN orders o ON o.id = r.order_id WHERE r.id > ? ORDER BY r.id DESC LIMIT 200').bind(mark).all();
  const visual = (await tableCols(env, 'vip_plans')).has('image_key'); // 0008
  return json({ visual, plans: (plans.results || []).map(({ image_key, ...p }) => ({ ...p, benefits: JSON.parse(p.benefits || '[]'), image_url: image_key ? `/api/${image_key}` : null })), subscriptions: subs.results || [], renewals: ren.results || [] });
}
export async function adminSavePlan(request, env, admin, ip, id) {
  const b = await readJson(request);
  const name = cleanText(b.name, 80), price = intIn(b.price_cents, 0, 1e8), days = intIn(b.duration_days, 1, 3650);
  if (name.length < 2 || price === null || days === null) throw new HttpError(400, 'Informe nome, preço e duração válidos.');
  const benefits = JSON.stringify((Array.isArray(b.benefits) ? b.benefits : []).slice(0, 20).map((x) => cleanText(x, 120)).filter(Boolean));
  const role = /^\d{5,25}$/.test(String(b.discord_role_id || '')) ? String(b.discord_role_id) : null;
  const vals = [name, cleanText(b.description, 1000), price, days, benefits, role, b.active === false ? 0 : 1];
  const cols = await tableCols(env, 'vip_plans');
  const hasGid = cols.has('requires_game_id'); // migração 0006
  const hasVis = cols.has('option_label') && cols.has('sort_order'); // migração 0008
  const gid = b.requires_game_id === false ? 0 : 1;
  const label = cleanText(b.option_label, 40), sort = intIn(b.sort_order ?? 0, -1000, 1000) ?? 0;
  if (id) {
    const r = await env.DB.prepare(`UPDATE vip_plans SET name=?, description=?, price_cents=?, duration_days=?, benefits=?, discord_role_id=?, active=?${hasGid ? ', requires_game_id=?' : ''}${hasVis ? ', option_label=?, sort_order=?' : ''} WHERE id = ?`).bind(...vals, ...(hasGid ? [gid] : []), ...(hasVis ? [label || null, sort] : []), id).run();
    if (!r.meta.changes) throw new HttpError(404, 'Plano não encontrado.');
  } else {
    // Nova duração de um VIP que já existe herda a imagem dele.
    const sib = cols.has('image_key') ? await env.DB.prepare(`SELECT image_key FROM vip_plans WHERE lower(name) = lower(?)${cols.has('deleted_at') ? ' AND deleted_at IS NULL' : ''} AND image_key IS NOT NULL LIMIT 1`).bind(name).first() : null;
    const r = await env.DB.prepare(`INSERT INTO vip_plans (name, description, price_cents, duration_days, benefits, discord_role_id, active, created_at${hasGid ? ', requires_game_id' : ''}${hasVis ? ', option_label, sort_order' : ''}${sib ? ', image_key' : ''}) VALUES (?, ?, ?, ?, ?, ?, ?, ?${hasGid ? ', ?' : ''}${hasVis ? ', ?, ?' : ''}${sib ? ', ?' : ''})`).bind(...vals, nowIso(), ...(hasGid ? [gid] : []), ...(hasVis ? [label || null, sort] : []), ...(sib ? [sib.image_key] : [])).run();
    id = r.meta.last_row_id;
  }
  await audit(env, actorLabel(admin), 'vip.plano.salvar', 'vip_plan', id, { name, price, days }, 'ok', ip);
  return json({ ok: true, id });
}
// Edita o que é comum a todas as durações de um VIP (nome, descrição, benefícios, cargo, ID do jogo, ativo). Preço e duração ficam em cada opção.
export async function adminSaveVipGroup(request, env, admin, ip) {
  const b = await readJson(request);
  const cur = cleanText(b.name, 80), name = cleanText(b.new_name ?? b.name, 80);
  if (cur.length < 2 || name.length < 2) throw new HttpError(400, 'Informe o nome do VIP.');
  const cols = await tableCols(env, 'vip_plans');
  const del = cols.has('deleted_at') ? ' AND deleted_at IS NULL' : '';
  const benefits = JSON.stringify((Array.isArray(b.benefits) ? b.benefits : []).slice(0, 20).map((x) => cleanText(x, 120)).filter(Boolean));
  const role = /^\d{5,25}$/.test(String(b.discord_role_id || '')) ? String(b.discord_role_id) : null;
  if (name.toLowerCase() !== cur.toLowerCase()) {
    const clash = await env.DB.prepare(`SELECT 1 FROM vip_plans WHERE lower(name) = lower(?)${del} LIMIT 1`).bind(name).first();
    if (clash) throw new HttpError(409, 'Já existe um VIP com esse nome.');
  }
  const sets = ['name=?', 'description=?', 'benefits=?', 'discord_role_id=?'], args = [name, cleanText(b.description, 1000), benefits, role];
  if (typeof b.active === 'boolean') { sets.push('active=?'); args.push(b.active ? 1 : 0); } // sem o campo, cada duração mantém a própria situação
  if (cols.has('requires_game_id')) { sets.push('requires_game_id=?'); args.push(b.requires_game_id === false ? 0 : 1); }
  const r = await env.DB.prepare(`UPDATE vip_plans SET ${sets.join(', ')} WHERE lower(name) = lower(?)${del}`).bind(...args, cur).run();
  if (!r.meta.changes) throw new HttpError(404, 'VIP não encontrado.');
  await audit(env, actorLabel(admin), 'vip.grupo.salvar', 'vip_plan', null, { de: cur, para: name }, 'ok', ip);
  return json({ ok: true });
}
export async function adminDeletePlan(env, admin, ip, id) {
  const hasCol = (await tableCols(env, 'vip_plans')).has('deleted_at');
  const p = await env.DB.prepare(`SELECT id, name FROM vip_plans WHERE id = ?${hasCol ? ' AND deleted_at IS NULL' : ''}`).bind(id).first();
  if (!p) throw new HttpError(404, 'Plano não encontrado (talvez já tenha sido excluído).');
  const used = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM orders WHERE vip_plan_id = ?1) + (SELECT COUNT(*) FROM vip_subscriptions WHERE plan_id = ?1) AS n').bind(id).first();
  const mode = await removeOrArchive(env, 'vip_plans', id, used.n > 0, []);
  await audit(env, actorLabel(admin), 'vip.plano.excluir', 'vip_plan', id, { name: p.name, modo: mode }, 'ok', ip);
  return json({ ok: true, deleted: true, mode, history_preserved: mode === 'archived' });
}
export async function adminVipCancel(env, admin, ip, id) {
  const s = await env.DB.prepare("SELECT s.id, s.user_id, p.discord_role_id FROM vip_subscriptions s JOIN vip_plans p ON p.id = s.plan_id WHERE s.id = ? AND s.status = 'active'").bind(id).first();
  if (!s) throw new HttpError(404, 'Assinatura ativa não encontrada.');
  await env.DB.prepare("UPDATE vip_subscriptions SET status = 'cancelled' WHERE id = ?").bind(id).run(); // histórico de renovações é preservado
  const role = await syncVipRole(env, s.user_id, s.discord_role_id, false, id);
  await notifyUser(env, s.user_id, 'vip', 'VIP cancelado', 'Seu VIP foi cancelado pela administração.');
  await audit(env, actorLabel(admin), 'vip.cancelar', 'vip_subscription', id, role, 'ok', ip);
  return json({ ok: true, role });
}
// "Limpar logs de assinatura": esvazia a lista do painel. Assinaturas, pedidos, financeiro e o histórico que o próprio cliente vê não são apagados.
export async function adminClearVipLogs(env, admin, ip) {
  const row = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM vip_renewals').first();
  const before = Number((await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?').bind(VIP_LOGS_MARK).first())?.value) || 0;
  const hidden = (await env.DB.prepare('SELECT COUNT(*) AS n FROM vip_renewals WHERE id > ? AND id <= ?').bind(before, row.max_id).first()).n;
  await env.DB.prepare('INSERT INTO app_settings (key, value, is_public, updated_at) VALUES (?, ?, 0, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at').bind(VIP_LOGS_MARK, String(row.max_id), nowIso()).run();
  await audit(env, actorLabel(admin), 'vip.limpar_logs', 'vip_renewal', null, { registros_ocultados: hidden }, 'ok', ip);
  return json({ ok: true, cleared: hidden });
}
export async function adminVipExpireNow(env, admin, ip) {
  const n = await expireVips(env);
  await audit(env, actorLabel(admin), 'vip.expirar', 'vip_subscription', null, { expirados: n }, 'ok', ip);
  return json({ ok: true, expired: n });
}

// ---------- notificações (campanhas) ----------
export async function adminNotifications(env, url) {
  const { size, offset } = page(url);
  const { results } = await env.DB.prepare('SELECT * FROM notifications WHERE user_id IS NULL ORDER BY id DESC LIMIT ? OFFSET ?').bind(size, offset).all();
  return json({ notifications: results || [] });
}
export async function adminCreateNotification(request, env, admin, ip) {
  const b = await readJson(request);
  const title = cleanText(b.title, 120), message = cleanText(b.message, 1500);
  const audience = ['all', 'vip', 'customers'].includes(b.audience) ? b.audience : null;
  const category = ['promocao', 'cupom', 'novidade', 'vip'].includes(b.category) ? b.category : 'novidade';
  if (title.length < 2 || message.length < 2 || !audience) throw new HttpError(400, 'Informe título, mensagem e público.');
  const date = (v) => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
  const r = await env.DB.prepare('INSERT INTO notifications (user_id, audience, category, title, message, info, starts_at, ends_at, active, created_by, created_at) VALUES (NULL, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)')
    .bind(audience, category, title, message, cleanText(b.info, 500) || null, date(b.starts_at), date(b.ends_at), actorLabel(admin), nowIso()).run();
  await audit(env, actorLabel(admin), 'notificacao.criar', 'notification', r.meta.last_row_id, { title, audience }, 'ok', ip);
  return json({ ok: true, id: r.meta.last_row_id }, 201);
}
export async function adminToggleNotification(request, env, admin, ip, id) {
  const b = await readJson(request);
  const r = await env.DB.prepare('UPDATE notifications SET active = ? WHERE id = ? AND user_id IS NULL').bind(b.active ? 1 : 0, id).run();
  if (!r.meta.changes) throw new HttpError(404, 'Notificação não encontrada.');
  await audit(env, actorLabel(admin), b.active ? 'notificacao.publicar' : 'notificacao.desativar', 'notification', id, null, 'ok', ip);
  return json({ ok: true });
}

// ---------- financeiro (somente pedidos com pagamento aprovado contam como faturamento) ----------
const PAID = "('pagamento_aprovado','em_processamento','aguardando_aquisicao','produto_adquirido','aguardando_entrega','entregue')";
export async function adminFinance(env, url) {
  const from = url.searchParams.get('de') && !Number.isNaN(Date.parse(url.searchParams.get('de'))) ? new Date(url.searchParams.get('de')).toISOString() : '0000';
  const to = url.searchParams.get('ate') && !Number.isNaN(Date.parse(url.searchParams.get('ate'))) ? new Date(new Date(url.searchParams.get('ate')).getTime() + 86400000).toISOString() : '9999';
  const base = [from, to];
  const one = (sql) => env.DB.prepare(sql).bind(...base).first();
  const paid = await one(`SELECT COUNT(*) AS n, COALESCE(SUM(total_cents),0) AS gross, COALESCE(SUM(refunded_cents),0) AS refunded FROM orders WHERE status IN ${PAID} AND created_at >= ? AND created_at < ?`);
  const pending = await one("SELECT COUNT(*) AS n, COALESCE(SUM(total_cents),0) AS total FROM orders WHERE status IN ('aguardando_pagamento','aguardando_aprovacao') AND created_at >= ? AND created_at < ?");
  const rej = await one("SELECT COUNT(*) AS n FROM orders WHERE status = 'recusado' AND created_at >= ? AND created_at < ?");
  const can = await one("SELECT COUNT(*) AS n FROM orders WHERE status = 'cancelado' AND created_at >= ? AND created_at < ?");
  const byProduct = await env.DB.prepare(`SELECT i.name, SUM(i.quantity) AS qty, SUM(i.quantity * i.unit_cents) AS cents FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.status IN ${PAID} AND o.created_at >= ? AND o.created_at < ? GROUP BY i.product_id, i.name ORDER BY qty DESC LIMIT 20`).bind(...base).all();
  const byCat = await env.DB.prepare(`SELECT COALESCE(c.name,'Sem categoria') AS category, SUM(i.quantity) AS qty, SUM(i.quantity * i.unit_cents) AS cents FROM order_items i JOIN orders o ON o.id = i.order_id LEFT JOIN shop_products p ON p.id = i.product_id LEFT JOIN categories c ON c.id = p.category_id WHERE o.status IN ${PAID} AND o.created_at >= ? AND o.created_at < ? GROUP BY c.name ORDER BY cents DESC`).bind(...base).all();
  const byDay = await env.DB.prepare(`SELECT substr(created_at,1,10) AS day, COUNT(*) AS orders, SUM(total_cents) AS cents FROM orders WHERE status IN ${PAID} AND created_at >= ? AND created_at < ? GROUP BY day ORDER BY day DESC LIMIT 90`).bind(...base).all();
  return json({
    revenue_cents: paid.gross - paid.refunded, gross_cents: paid.gross, refunded_cents: paid.refunded, sales: paid.n,
    pending_orders: pending.n, pending_cents: pending.total, rejected: rej.n, cancelled: can.n, approved_payments: paid.n, received_cents: paid.gross,
    by_product: byProduct.results || [], by_category: byCat.results || [], by_day: byDay.results || [],
  });
}

// ---------- logs ----------
export async function adminLogs(env, url) {
  const { size, offset, p } = page(url, 50);
  const where = [], args = [];
  for (const [param, col] of [['ator', 'actor'], ['acao', 'action'], ['entidade', 'entity'], ['resultado', 'result']]) {
    const v = cleanText(url.searchParams.get(param), 80);
    if (v) { where.push(`${col} LIKE ?`); args.push(like(v)); }
  }
  const q = cleanText(url.searchParams.get('q'), 80);
  if (q) { where.push('(details LIKE ? OR entity_id LIKE ?)'); args.push(like(q), like(q)); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const { results } = await env.DB.prepare(`SELECT * FROM audit_logs ${w} ORDER BY id DESC LIMIT ? OFFSET ?`).bind(...args, size, offset).all();
  const total = await env.DB.prepare(`SELECT COUNT(*) AS n FROM audit_logs ${w}`).bind(...args).first();
  return json({ logs: results || [], total: total.n, page: p, size });
}
