
// API do UPZONE (Cloudflare Pages Functions = Workers).
// Bindings: DB (D1), UPLOADS (R2, comprovantes/anexos privados).
// Secrets: ADMIN_USER, ADMIN_PASSWORD, JWT_SECRET (proprietário) + integrações opcionais (ver README).
import {
  ADMIN_COOKIE, HttpError, audit, cleanText, cookie, fail, intIn, json, nowIso, nowSec, rateLimit, readJson, readCookie, tableCols,
} from '../_lib/core.js';
import * as A from '../_lib/auth.js';
import * as S from '../_lib/shop.js';
import * as M from '../_lib/admin.js';
import * as X from '../_lib/extras.js';
import * as V from '../_lib/avatars.js';
import * as D from '../_lib/delivery.js';
import * as VM from '../_lib/vipmedia.js';
import * as PM from '../_lib/pixmedia.js';
import * as RC from '../_lib/receipt.js';
import * as SC from '../_lib/saleschannel.js';
import { integrationStatus } from '../_lib/integrations.js';

const CONTENT_KEYS = ['settings', 'products', 'news', 'team', 'images'];
const MAX_BYTES = 200_000;
const MAX_ITEMS = 200;
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const validateContent = (key, value) => (key === 'settings' ? isPlainObject(value) : Array.isArray(value) && value.length <= MAX_ITEMS && value.every(isPlainObject));

async function handleContentGet(env) {
  const { results } = await env.DB.prepare('SELECT key, value FROM content').all();
  const out = {};
  for (const row of results || []) {
    if (!CONTENT_KEYS.includes(row.key)) continue;
    try { out[row.key] = JSON.parse(row.value); } catch { /* ignora registro corrompido */ }
  }
  return json(out, 200, { 'Cache-Control': 'public, max-age=15' });
}
async function handleSaveContent(request, env, admin, ipAddr, key) {
  if (!CONTENT_KEYS.includes(key)) return fail(404, 'Conteúdo desconhecido.');
  const text = await request.text();
  if (text.length > MAX_BYTES) return fail(413, 'Conteúdo grande demais (limite de 200 KB).');
  let value;
  try { value = JSON.parse(text); } catch { return fail(400, 'JSON inválido.'); }
  if (!validateContent(key, value)) return fail(400, 'Formato de conteúdo inválido.');
  await env.DB.prepare('INSERT INTO content (key, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at')
    .bind(key, JSON.stringify(value), nowIso()).run();
  await audit(env, A.actorLabel(admin), 'conteudo.salvar', 'content', key, null, 'ok', ipAddr);
  return json({ ok: true });
}
async function handleStats(env) {
  const { results } = await env.DB.prepare('SELECT day, count FROM views ORDER BY day DESC LIMIT 14').all();
  const total = await env.DB.prepare('SELECT COALESCE(SUM(count), 0) AS total FROM views').first();
  return json({ days: results || [], total: total?.total || 0 });
}
async function handleTrack(env) {
  const day = new Date().toISOString().slice(0, 10);
  await env.DB.prepare('INSERT INTO views (day, count) VALUES (?, 1) ON CONFLICT(day) DO UPDATE SET count = count + 1').bind(day).run();
  return json({ ok: true });
}

// Diagnóstico real do D1: aponta binding ausente ou tabelas que faltam (sem expor segredos).
const REQUIRED_TABLES = ['content', 'views', 'login_attempts', 'users', 'sessions', 'admin_accounts', 'shop_products', 'orders', 'audit_logs', 'app_settings'];
async function handleHealth(env) {
  const out = { d1_binding: Boolean(env.DB), integrations: integrationStatus(env) };
  if (!env.DB) return json({ ...out, ok: false, hint: 'Binding "DB" ausente: confira [[d1_databases]] no wrangler.toml ou Settings → Bindings no painel do Pages.' }, 500);
  try {
    const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all();
    const have = new Set((results || []).map((r) => r.name));
    const missingTables = REQUIRED_TABLES.filter((t) => !have.has(t));
    if (!missingTables.length) {
      const sess = await tableCols(env, 'sessions');
      out.migration_0003 = sess.has('remember') && (await tableCols(env, 'admin_accounts')).has('discord_id') && (await tableCols(env, 'shop_products')).has('featured') && (await tableCols(env, 'oauth_states')).has('purpose');
      out.migration_0004 = (await tableCols(env, 'ticket_messages')).has('author_id') && (await tableCols(env, 'tickets')).has('assigned_admin_id');
      out.migration_0005 = (await tableCols(env, 'order_deliveries')).has('order_item_id');
      out.migration_0006 = (await tableCols(env, 'orders')).has('game_id') && (await tableCols(env, 'vip_plans')).has('requires_game_id');
      out.migration_0008 = (await tableCols(env, 'vip_plans')).has('image_key') && (await tableCols(env, 'vip_plans')).has('option_label');
      out.migration_0007 = (await tableCols(env, 'vip_plans')).has('deleted_at') && (await tableCols(env, 'shop_products')).has('deleted_at');
    }
    return json({ ...out, ok: !missingTables.length, missing_tables: missingTables, hint: missingTables.length ? 'Rode as migrações: npm run db:migrate:remote' : out.migration_0003 === false ? 'Aplique a migração 0003 (npm run db:migrate:remote) para ativar login persistente, login do painel por Discord/Google e destaques/ofertas da loja. O site continua funcionando sem ela.' : out.migration_0005 === false ? 'Aplique a migração 0005 (npm run db:migrate:remote) para registrar o conteúdo das entregas (link, código, arquivo, instruções). O site continua funcionando sem ela.' : out.migration_0006 === false ? 'Aplique a migração 0006 (npm run db:migrate:remote) para o ID do jogo e a compra de vários períodos de VIP. O site continua funcionando sem ela.' : out.migration_0007 === false ? 'Aplique a migração 0007 (npm run db:migrate:remote) para excluir planos VIP e produtos que já têm pedidos, sem perder o histórico. Itens sem histórico já podem ser excluídos.' : out.migration_0008 === false ? 'Aplique a migração 0008 (npm run db:migrate:remote) para imagens, nomes de opção e ordem das durações dos planos VIP. O site continua funcionando sem ela.' : out.migration_0004 === false ? 'Aplique a migração 0004 (npm run db:migrate:remote) para mostrar avatar da equipe e o atendente responsável nos tickets. Os tickets continuam funcionando sem ela.' : undefined }, missingTables.length ? 500 : 200);
  } catch (e) {
    return json({ ...out, ok: false, error: String(e.message).slice(0, 200), hint: 'O binding existe mas a consulta falhou: confira se o database_id do wrangler.toml é o do banco upzone-db.' }, 500);
  }
}
const explain = (err) => {
  const m = String(err?.message || '');
  if (/no such table/i.test(m)) return 'Tabelas do banco ausentes. Rode as migrações: npm run db:migrate:remote (consulte /api/health).';
  if (/no such column/i.test(m)) return 'O schema do banco está desatualizado. Rode as migrações: npm run db:migrate:remote.';
  if (/D1_ERROR|database|D1/i.test(m) && /not found|unknown|no such database|binding/i.test(m)) return 'Banco D1 inacessível: confira o database_id e o binding "DB" (consulte /api/health).';
  return 'Erro interno. Consulte /api/health e os logs do Worker para detalhes.';
};

// Rotina oportunista: expira VIPs vencidos no máximo uma vez a cada 10 minutos (Pages não tem cron próprio).
async function maybeExpireVips(env, ctx) {
  try {
    if (await rateLimit(env, 'vip-expire-sweep', 1, 600)) {
      const job = Promise.all([
        S.expireVips(env),
        env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(nowSec()).run(), // limpa sessões vencidas
      ]).catch((e) => console.error('expireVips:', e));
      ctx?.waitUntil ? ctx.waitUntil(job) : await job;
    }
  } catch { /* nunca bloqueia a requisição */ }
}

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const method = request.method;
  const secure = url.protocol === 'https:';
  const origin = url.origin;
  const ip = A.ip(request);

  if (!env.DB) return fail(500, 'Banco D1 não configurado (binding "DB"). Consulte /api/health.');
  if (path === '/health' && method === 'GET') return handleHealth(env);

  // Proteção CSRF: requisições que alteram dados precisam vir do próprio site.
  if (method !== 'GET' && method !== 'HEAD') {
    const o = request.headers.get('Origin');
    if (request.headers.get('X-Requested-With') !== 'upzone' || (o && o !== url.origin)) return fail(403, 'Origem não permitida.');
  }

  try {
    await maybeExpireVips(env, context);
    const id = (re) => { const m = path.match(re); return m ? m : null; };
    let m;

    // ----- público -----
    if (path === '/content' && method === 'GET') return await handleContentGet(env);
    if (path === '/track' && method === 'POST') return await handleTrack(env);
    if (path === '/settings' && method === 'GET') return await X.publicSettings(env);
    if (path === '/coupons/active' && method === 'GET') return await X.publicCoupons(env);

    // Corrigido: integrationStatus usa email_brevo, não email_resend.
    if (path === '/auth/providers' && method === 'GET') {
      const i = integrationStatus(env);
      return json({
        discord: i.discord_oauth,
        google: i.google_oauth,
        email: i.email_brevo
      }); // só booleanos, nunca segredos
    }

    if ((m = id(/^\/avatars\/(\d+)\/((?:up|gg|dc)-[a-f0-9]{8,32}\.(?:jpg|png|webp))$/)) && method === 'GET') return await V.streamAvatar(env, m[1], m[2]);
    if (path === '/shop/products' && method === 'GET') return await S.listProducts(env, url);
    if ((m = id(/^\/shop\/products\/([a-z0-9-]+)$/)) && method === 'GET') return await S.getProduct(env, m[1]);
    if ((m = id(/^\/vip\/(?:images\/)?([a-f0-9]{16,32}\.(?:jpg|png|webp))$/)) && method === 'GET') return await VM.streamVipImage(env, m[1]);
    if ((m = id(/^\/pix\/([a-f0-9]{16,32}\.(?:jpg|png|webp))$/)) && method === 'GET') return await PM.streamPixQr(env, m[1]);
    if (path === '/vip/plans' && method === 'GET') {
      const cols = await tableCols(env, 'vip_plans');
      const extra = (cols.has('requires_game_id') ? ', requires_game_id' : '') + (cols.has('option_label') ? ', option_label, sort_order' : '') + (cols.has('image_key') ? ', image_key' : '');
      const { results } = await env.DB.prepare(`SELECT id, name, description, price_cents, duration_days, benefits${extra} FROM vip_plans WHERE active = 1${cols.has('deleted_at') ? ' AND deleted_at IS NULL' : ''} ORDER BY name, ${cols.has('sort_order') ? 'sort_order, ' : ''}duration_days`).all();
      return json({ plans: (results || []).map(({ image_key, ...p }) => ({ ...p, benefits: JSON.parse(p.benefits || '[]'), image_url: VM.vipImageUrl(image_key) })) });
    }

    // ----- autenticação do proprietário/administradores (rotas existentes preservadas) -----
    if (path === '/auth/login' && method === 'POST') return await A.handleAdminLogin(request, env, secure);
    if (path === '/auth/logout' && method === 'POST') return await A.handleAdminLogout(request, env, secure);
    if (path === '/auth/me' && method === 'GET') {
      const a = await A.getAdmin(request, env);
      return json({ authenticated: Boolean(a), admin: a ? { id: a.id, owner: a.isOwner, display_name: a.display_name, avatar_url: a.avatar_url || null, color: a.color || null, emoji: a.emoji || null, role_title: a.role_title || null, permissions: a.permissions } : null });
    }

    // ----- autenticação de clientes -----
    if (path === '/account/register' && method === 'POST') return await A.handleRegister(request, env, secure, origin);
    if (path === '/account/login' && method === 'POST') return await A.handleLogin(request, env, secure);
    if (path === '/account/logout' && method === 'POST') return await A.handleLogout(request, env, secure);
    if (path === '/account/verify-email' && method === 'POST') return await A.handleVerifyEmail(request, env);
    if (path === '/account/forgot' && method === 'POST') return await A.handleForgot(request, env, origin);
    if (path === '/account/reset' && method === 'POST') return await A.handleReset(request, env);
    if (path === '/account/me' && method === 'GET') return await A.handleMe(request, env, secure); // também renova a sessão "manter conectado"

    if ((m = id(/^\/auth\/(discord|google)\/start$/)) && method === 'GET') return await A.handleOAuthStart(request, env, m[1], origin, secure);
    if ((m = id(/^\/auth\/(discord|google)\/callback$/)) && method === 'GET') return await A.handleOAuthCallback(request, env, m[1], url, secure);

    // ----- área do cliente (sempre filtrada pelo cliente da sessão) -----
    if (path.startsWith('/account/') || path === '/shop/quote' || path === '/shop/orders' || path.startsWith('/shop/orders/') || path === '/vip/buy') {
      const user = await A.requireUser(request, env);
      if (path === '/account/set-password' && method === 'POST') return await A.handleSetPassword(request, env, user);
      // Conta do Google sem senha própria: nada além da etapa de senha (e do logout, que é público) até ela ser definida.
      if (user.google_id && !user.has_password) return json({ error: 'Defina sua senha para continuar.', needs_password: true }, 403);
      if (path === '/account/overview' && method === 'GET') return await X.accountOverview(env, user);
      if (path === '/account/vip/renewals' && method === 'GET') return await X.listMyVipRenewals(env, user);
      if (path === '/account/session/remember' && method === 'POST') return await A.handleSetRemember(request, env, secure, user);
      if (path === '/account/avatar' && method === 'POST') return await V.uploadAvatar(request, env, user);
      if (path === '/account/avatar' && method === 'DELETE') return await V.removeAvatar(env, user);
      if (path === '/account/profile' && method === 'PUT') return await X.updateProfile(request, env, user, ip);
      if (path === '/account/notifications' && method === 'GET') return await X.listNotifications(env, user);
      if (path === '/account/notifications/read-all' && method === 'POST') return await X.markAllRead(env, user);
      if ((m = id(/^\/account\/notifications\/(\d+)\/read$/)) && method === 'POST') return await X.markRead(env, user, Number(m[1]));
      if (path === '/account/tickets' && method === 'GET') return await X.listMyTickets(env, user);
      if (path === '/account/tickets' && method === 'POST') return await X.createTicket(request, env, user);
      if ((m = id(/^\/account\/tickets\/(TKT-[A-Z0-9]+)$/)) && method === 'GET') return await X.getMyTicket(env, user, m[1], url);
      if ((m = id(/^\/account\/tickets\/(TKT-[A-Z0-9]+)\/messages$/)) && method === 'POST') return await X.replyMyTicket(request, env, user, m[1]);
      if ((m = id(/^\/account\/tickets\/(TKT-[A-Z0-9]+)\/(close|reopen)$/)) && method === 'POST') return await X.denyCustomerTicketStatus();
      if (path === '/account/purchases' && method === 'GET') return await D.listMyPurchases(env, user);
      if (path === '/account/deliveries' && method === 'GET') return await D.listMyDeliveries(env, user);
      if ((m = id(/^\/account\/deliveries\/(\d+)\/file$/)) && method === 'GET') return await D.streamMyDeliveryFile(env, user, Number(m[1]));
      if (path === '/shop/quote' && method === 'POST') return await S.handleQuote(request, env, user);
      if (path === '/shop/orders' && method === 'POST') { await (async () => { if (!(await rateLimit(env, `order:${user.id}`, 10, 3600))) throw new HttpError(429, 'Muitos pedidos em pouco tempo.'); })(); return await S.handleCreateOrder(request, env, user); }
      if (path === '/shop/orders' && method === 'GET') return await S.listMyOrders(env, user);
      if ((m = id(/^\/shop\/orders\/(UPZ-[A-Z0-9]+)$/)) && method === 'GET') return await D.getMyOrder(env, user, m[1]);
      if ((m = id(/^\/shop\/orders\/(UPZ-[A-Z0-9]+)\/proof$/)) && method === 'POST') return await S.handleProofUpload(request, env, user, m[1]);
      if (path === '/vip/buy' && method === 'POST') return await S.handleBuyVip(request, env, user);
      return fail(404, 'Rota não encontrada.');
    }

    // ----- painel administrativo: cada rota exige a permissão correspondente, verificada aqui no servidor -----
    if (path.startsWith('/admin/')) {
      const need = async (perm) => A.requireAdmin(request, env, perm);
      const num = (s) => intIn(s, 1, 1e12);
      if (path === '/admin/stats' && method === 'GET') { await need('estatisticas.ver'); return await handleStats(env); }
      if ((m = id(/^\/admin\/content\/([a-z]+)$/)) && method === 'PUT') { const a = await need('produtos.gerenciar'); return await handleSaveContent(request, env, a, ip, m[1]); }
      if (path === '/admin/integrations' && method === 'GET') { await need('configuracoes.gerenciar'); return json(integrationStatus(env)); }

      if (path === '/admin/customers' && method === 'GET') { await need('clientes.ver'); return await M.adminCustomers(env, url); }
      if ((m = id(/^\/admin\/customers\/(\d+)$/)) && method === 'PUT') { const a = await need('clientes.editar'); return await M.adminCustomerUpdate(request, env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/customers\/(\d+)\/email$/)) && method === 'PUT') { const a = await need('clientes.editar'); return await M.adminCustomerEmail(request, env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/customers\/(\d+)$/)) && method === 'DELETE') { const a = await need('clientes.editar'); return await M.adminCustomerDelete(env, a, ip, num(m[1])); }

      if (path === '/admin/admins' && method === 'GET') { await need('admins.gerenciar'); return await M.adminList(env); }
      if (path === '/admin/admins' && method === 'POST') { const a = await need('admins.gerenciar'); return await M.adminCreate(request, env, a, ip); }
      if ((m = id(/^\/admin\/admins\/(\d+)$/)) && method === 'PUT') { const a = await need('admins.gerenciar'); return await M.adminUpdate(request, env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/admins\/(\d+)$/)) && method === 'DELETE') { const a = await need('admins.gerenciar'); return await M.adminDelete(env, a, ip, num(m[1])); }

      if (path === '/admin/products' && method === 'GET') { await need('produtos.gerenciar'); return await M.adminProducts(env, url); }
      if (path === '/admin/products' && method === 'POST') { const a = await need('produtos.gerenciar'); return await M.adminSaveProduct(request, env, a, ip, null); }
      if ((m = id(/^\/admin\/products\/(\d+)$/)) && method === 'PUT') { const a = await need('produtos.gerenciar'); return await M.adminSaveProduct(request, env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/products\/(\d+)$/)) && method === 'DELETE') { const a = await need('produtos.gerenciar'); return await M.adminDeleteProduct(env, a, ip, num(m[1])); }
      if (path === '/admin/categories' && method === 'POST') { const a = await need('produtos.gerenciar'); return await M.adminSaveCategory(request, env, a, ip); }
      if ((m = id(/^\/admin\/categories\/(\d+)$/)) && method === 'PUT') { const a = await need('produtos.gerenciar'); return await M.adminUpdateCategory(request, env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/categories\/(\d+)$/)) && method === 'DELETE') { const a = await need('produtos.gerenciar'); return await M.adminDeleteCategory(env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/stock\/(\d+)$/)) && method === 'POST') { const a = await need('estoque.gerenciar'); return await M.adminStockMove(request, env, a, ip, num(m[1])); }
      if (path === '/admin/stock/history' && method === 'GET') { await need('estoque.gerenciar'); return await M.adminStockHistory(env, url, null); }

      if (path === '/admin/orders' && method === 'GET') { await need('pedidos.gerenciar'); return await M.adminOrders(env, url); }
      if ((m = id(/^\/admin\/orders\/(UPZ-[A-Z0-9]+)$/)) && method === 'GET') { await need('pedidos.gerenciar'); return await D.adminOrderDetail(env, m[1]); }
      if ((m = id(/^\/admin\/orders\/(UPZ-[A-Z0-9]+)\/deliveries$/)) && method === 'POST') { const a = await need('pedidos.gerenciar'); return await D.adminAddDelivery(request, env, a, ip, m[1]); }
      if ((m = id(/^\/admin\/orders\/(UPZ-[A-Z0-9]+)\/deliveries\/(\d+)$/)) && method === 'DELETE') { const a = await need('pedidos.gerenciar'); return await D.adminDeleteDelivery(env, a, ip, m[1], Number(m[2])); }
      if ((m = id(/^\/admin\/deliveries\/(\d+)\/file$/)) && method === 'GET') { const a = await need('pedidos.gerenciar'); await audit(env, A.actorLabel(a), 'entrega.arquivo.ver', 'order_delivery', m[1], null, 'ok', ip); return await D.streamAdminDeliveryFile(env, Number(m[1])); }
      if ((m = id(/^\/admin\/orders\/(UPZ-[A-Z0-9]+)\/receipt$/)) && method === 'GET') { const a = await need('pedidos.gerenciar'); await audit(env, A.actorLabel(a), 'comprovante.ver', 'order', m[1], null, 'ok', ip); return await RC.streamVipReceipt(env, m[1]); }
      if ((m = id(/^\/admin\/orders\/(UPZ-[A-Z0-9]+)\/status$/)) && method === 'POST') {
        const b = await readJson(request);
        const a = await need(['pagamento_aprovado', 'recusado'].includes(b.status) ? 'pagamentos.aprovar' : 'pedidos.gerenciar');
        return json(await S.transitionOrder(env, A.actorLabel(a), ip, m[1], b.status, cleanText(b.note, 500), context));
      }
      if ((m = id(/^\/admin\/orders\/(UPZ-[A-Z0-9]+)\/notes$/)) && method === 'PUT') { const a = await need('pedidos.gerenciar'); return await M.adminOrderNotes(request, env, a, ip, m[1]); }
      if ((m = id(/^\/admin\/orders\/(UPZ-[A-Z0-9]+)\/refund$/)) && method === 'POST') { const a = await need('pagamentos.aprovar'); return await M.adminRefund(request, env, a, ip, m[1]); }
      if ((m = id(/^\/admin\/proofs\/(\d+)$/)) && method === 'GET') { const a = await need('pagamentos.aprovar'); await audit(env, A.actorLabel(a), 'comprovante.ver', 'payment_proof', m[1], null, 'ok', ip); return await S.streamProof(env, num(m[1])); }

      if (path === '/admin/coupons' && method === 'GET') { await need('cupons.gerenciar'); return await M.adminCoupons(env); }
      if (path === '/admin/coupons' && method === 'POST') { const a = await need('cupons.gerenciar'); return await M.adminSaveCoupon(request, env, a, ip, null); }
      if ((m = id(/^\/admin\/coupons\/(\d+)$/)) && method === 'PUT') { const a = await need('cupons.gerenciar'); return await M.adminSaveCoupon(request, env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/coupons\/(\d+)$/)) && method === 'DELETE') { const a = await need('cupons.gerenciar'); return await M.adminDeleteCoupon(env, a, ip, num(m[1])); }

      if (path === '/admin/vip' && method === 'GET') { await need('vips.gerenciar'); return await M.adminVip(env); }
      if (path === '/admin/vip/plans' && method === 'POST') { const a = await need('vips.gerenciar'); return await M.adminSavePlan(request, env, a, ip, null); }
      if ((m = id(/^\/admin\/vip\/plans\/(\d+)$/)) && method === 'PUT') { const a = await need('vips.gerenciar'); return await M.adminSavePlan(request, env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/vip\/plans\/(\d+)$/)) && method === 'DELETE') { const a = await need('vips.gerenciar'); return await M.adminDeletePlan(env, a, ip, num(m[1])); }
      if ((m = id(/^\/admin\/vip\/subscriptions\/(\d+)\/cancel$/)) && method === 'POST') { const a = await need('vips.gerenciar'); return await M.adminVipCancel(env, a, ip, num(m[1])); }
      if (path === '/admin/vip/group' && method === 'PUT') { const a = await need('vips.gerenciar'); return await M.adminSaveVipGroup(request, env, a, ip); }
      if (path === '/admin/vip/image' && method === 'POST') { const a = await need('vips.gerenciar'); return await VM.adminUploadVipImage(request, env, a, ip); }
      if (path === '/admin/vip/image' && method === 'DELETE') { const a = await need('vips.gerenciar'); return await VM.adminRemoveVipImage(request, env, a, ip); }
      if (path === '/admin/vip/logs' && method === 'DELETE') { const a = await need('vips.gerenciar'); return await M.adminClearVipLogs(env, a, ip); }
      if (path === '/admin/vip/expire' && method === 'POST') { const a = await need('vips.gerenciar'); return await M.adminVipExpireNow(env, a, ip); }

      if (path === '/admin/tickets' && method === 'GET') { await need('tickets.gerenciar'); return await X.adminTickets(env, url); }
      if ((m = id(/^\/admin\/tickets\/(TKT-[A-Z0-9]+)$/)) && method === 'GET') { await need('tickets.gerenciar'); return await X.adminTicket(env, m[1], url); }
      if ((m = id(/^\/admin\/tickets\/(TKT-[A-Z0-9]+)\/(close|reopen)$/)) && method === 'POST') { const a = await need('tickets.gerenciar'); return await X.adminSetTicketStatus(env, a, ip, m[1], m[2] === 'close' ? 'closed' : 'open'); }
      if ((m = id(/^\/admin\/tickets\/(TKT-[A-Z0-9]+)\/reply$/)) && method === 'POST') { const a = await need('tickets.gerenciar'); return await X.adminReplyTicket(request, env, a, ip, m[1]); }

      if (path === '/admin/notifications' && method === 'GET') { await need('notificacoes.criar'); return await M.adminNotifications(env, url); }
      if (path === '/admin/notifications' && method === 'POST') { const a = await need('notificacoes.criar'); return await M.adminCreateNotification(request, env, a, ip); }
      if ((m = id(/^\/admin\/notifications\/(\d+)$/)) && method === 'PUT') { const a = await need('notificacoes.criar'); return await M.adminToggleNotification(request, env, a, ip, num(m[1])); }

      if (path === '/admin/finance' && method === 'GET') { await need('estatisticas.ver'); return await M.adminFinance(env, url); }
      if (path === '/admin/logs' && method === 'GET') { await need('logs.ver'); return await M.adminLogs(env, url); }
      if (path === '/admin/settings' && method === 'GET') { await need('configuracoes.gerenciar'); return await X.adminSettings(env); }
      if (path === '/admin/settings' && method === 'PUT') { const a = await need('configuracoes.gerenciar'); return await X.saveSettings(request, env, a, ip); }
      if (path === '/admin/sales-channel' && method === 'GET') { await need('configuracoes.gerenciar'); return await SC.adminGetSalesChannel(env); }
      if (path === '/admin/sales-channel' && method === 'PUT') { const a = await need('configuracoes.gerenciar'); return await SC.adminSaveSalesChannel(request, env, A.actorLabel(a), ip); }
      if (path === '/admin/sales-channel' && method === 'DELETE') { const a = await need('configuracoes.gerenciar'); return await SC.adminRemoveSalesChannel(env, A.actorLabel(a), ip); }
      if (path === '/admin/sales-channel/test' && method === 'POST') { const a = await need('configuracoes.gerenciar'); return await SC.adminTestSalesChannel(env, A.actorLabel(a), ip); }
      if ((m = id(/^\/admin\/sales-channel\/resend\/(UPZ-[A-Z0-9]+)$/)) && method === 'POST') { const a = await need('configuracoes.gerenciar'); return await SC.adminResendSalesReceipt(env, A.actorLabel(a), ip, m[1]); }
      if (path === '/admin/pix/qr' && method === 'POST') { const a = await need('configuracoes.gerenciar'); return await PM.adminUploadPixQr(request, env, a, ip); }
      if (path === '/admin/pix/qr' && method === 'DELETE') { const a = await need('configuracoes.gerenciar'); return await PM.adminRemovePixQr(env, a, ip); }
      await need(null);
    }

    if (path === '/checkout') return fail(410, 'Use /api/shop/orders: os pagamentos são conferidos manualmente pela administração.');
    return fail(404, 'Rota não encontrada.');
  } catch (err) {
    if (err instanceof HttpError) return fail(err.status, err.message);
    console.error('Erro na API:', err);
    return fail(500, explain(err));
  }
}
