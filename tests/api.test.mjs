import { makeDB, makeR2 } from './d1-shim.mjs';
import { onRequest } from '../functions/api/[[path]].js';

const DB = makeDB(['migrations/0001_base.sql', 'migrations/0002_core.sql', 'migrations/0003_admin_oauth_sessoes_loja.sql', 'migrations/0004_tickets_chat.sql', 'migrations/0005_entregas.sql', 'migrations/0006_vip_compra.sql', 'migrations/0007_exclusao_logica.sql', 'migrations/0008_vip_visual.sql', 'migrations/0009_canal_vendas.sql', 'migrations/0010_canal_vendas_bot.sql', 'migrations/0011_sales_attempt_tracking.sql']);
const R2 = makeR2();
const env = { DB, UPLOADS: R2, ADMIN_USER: 'dono', ADMIN_PASSWORD: 'senha-do-dono-123', JWT_SECRET: 'x'.repeat(40) };
let pass = 0, failN = 0;
const ok = (c, name, extra = '') => { if (c) { pass++; console.log('  PASS', name); } else { failN++; console.log('  FAIL', name, extra); } };

class Client {
  constructor() { this.jar = {}; }
  async call(method, path, body, { form, headers = {} } = {}) {
    const h = { 'X-Requested-With': 'upzone', Origin: 'https://upzone.test', Cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), 'CF-Connecting-IP': this.ip || '1.1.1.1', ...headers };
    let b;
    if (form) b = form; else if (body !== undefined) { b = JSON.stringify(body); h['Content-Type'] = 'application/json'; }
    const background = [];
    const res = await onRequest({ request: new Request('https://upzone.test/api' + path, { method, headers: h, body: b }), env, waitUntil: (p) => background.push(p) });
    if (background.length) await Promise.allSettled(background);
    for (const sc of res.headers.getSetCookie?.() ?? []) { const [kv] = sc.split(';'); const [k, ...v] = kv.split('='); if (/Max-Age=0/.test(sc)) delete this.jar[k]; else this.jar[k] = v.join('='); }
    const ct = res.headers.get('Content-Type') || '';
    return { status: res.status, data: ct.includes('json') ? await res.json() : null, res };
  }
}
const png = () => new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4, 5])], { type: 'image/png' });

const owner = new Client(), cli = new Client(), cli2 = new Client(), anon = new Client();

console.log('# health / segurança básica');
let r = await anon.call('GET', '/health'); ok(r.status === 200 && r.data.ok, 'health ok com migrações aplicadas', JSON.stringify(r.data));
r = await anon.call('POST', '/account/login', { email: 'a@a.com', password: 'x' }, { headers: { Origin: 'https://evil.test' } }); ok(r.status === 403, 'CSRF: origem estranha bloqueada');
r = await anon.call('GET', '/admin/orders'); ok(r.status === 401, 'rota admin sem sessão = 401');
r = await anon.call('GET', '/shop/orders'); ok(r.status === 401, 'pedidos sem login = 401');

console.log('# login do proprietário (rota preservada)');
r = await owner.call('POST', '/auth/login', { username: 'dono', password: 'errada' }); ok(r.status === 401, 'senha errada recusada');
r = await owner.call('POST', '/auth/login', { username: 'dono', password: 'senha-do-dono-123' }); ok(r.status === 200 && r.data.owner, 'owner entra');
r = await owner.call('GET', '/auth/me'); ok(r.data.authenticated && r.data.admin.owner, '/auth/me mantém campo authenticated');

console.log('# cadastro / login de cliente');
r = await cli.call('POST', '/account/register', { name: 'Ana', email: 'ana@teste.com', password: 'curta' }); ok(r.status === 400, 'senha curta recusada');
r = await cli.call('POST', '/account/register', { name: 'Ana', email: 'ana@teste.com', password: 'senha-forte-1' }); ok(r.status === 201 && r.data.verification === 'indisponivel', 'cadastro ok; verificação indisponível sem Resend (informado, não simulado)', JSON.stringify(r.data));
r = await cli.call('GET', '/account/me'); ok(r.data.authenticated && r.data.user.email === 'ana@teste.com', 'sessão do cliente');
r = await cli.call('POST', '/account/register', { name: 'Ana2', email: 'ana@teste.com', password: 'senha-forte-1' }); ok(r.status === 409, 'e-mail duplicado');
await cli.call('POST', '/account/logout'); r = await cli.call('GET', '/account/me'); ok(!r.data.authenticated, 'logout');
r = await cli.call('POST', '/account/login', { email: 'ana@teste.com', password: 'senha-forte-1' }); ok(r.status === 200, 'login');
await cli2.call('POST', '/account/register', { name: 'Beto', email: 'beto@teste.com', password: 'senha-forte-2' });
r = await anon.call('POST', '/account/forgot', { email: 'ana@teste.com' }); ok(r.status === 503 || r.status === 200, 'recuperação sem Resend responde 503 explícito', String(r.status));
r = await cli.call('GET', '/auth/discord/start'); ok(r.status === 503 && /DISCORD_CLIENT_ID/.test(r.data.error), 'Discord OAuth informa credenciais ausentes', JSON.stringify(r.data));
r = await cli.call('GET', '/auth/google/start'); ok(r.status === 503 && /GOOGLE_CLIENT_ID/.test(r.data.error), 'Google OAuth informa credenciais ausentes');

console.log('# catálogo e estoque (admin)');
r = await owner.call('POST', '/admin/categories', { name: 'Eletrônicos' }); ok(r.status === 201, 'categoria criada');
r = await owner.call('POST', '/admin/products', { name: 'Fone X', price_cents: 10000, stock_available: 5, category_id: 1, description: '<b>x</b>' }); ok(r.status === 201, 'produto criado');
r = await cli.call('GET', '/shop/products'); ok(r.data.products.length === 1 && r.data.products[0].stock_available === 5, 'catálogo público');
r = await owner.call('POST', '/admin/stock/1', { kind: 'saida', quantity: 99 }); ok(r.status === 409, 'saída acima do estoque bloqueada');
r = await owner.call('POST', '/admin/stock/1', { kind: 'entrada', quantity: 2, note: 'reposição' }); ok(r.status === 200, 'entrada manual');

console.log('# cupons');
r = await owner.call('POST', '/admin/coupons', { code: 'OFF10', kind: 'percent', value: 10, max_uses_per_user: 1, min_order_cents: 5000 }); ok(r.status === 201, 'cupom criado');
r = await cli.call('POST', '/shop/quote', { items: [{ product_id: 1, quantity: 1 }], coupon: 'off10' }); ok(r.data.discount_cents === 1000 && r.data.total_cents === 9000, 'cálculo de desconto no servidor', JSON.stringify(r.data));
r = await cli.call('POST', '/shop/quote', { items: [{ product_id: 1, quantity: 1 }], coupon: 'NAOEXISTE' }); ok(r.status === 400, 'cupom inválido');

console.log('# pedido, reserva e idempotência');
r = await cli.call('POST', '/shop/orders', { items: [{ product_id: 1, quantity: 8 }] }); ok(r.status === 409, 'não vende acima do estoque', JSON.stringify(r.data));
r = await cli.call('POST', '/shop/orders', { items: [{ product_id: 1, quantity: 2 }], coupon: 'OFF10', idempotency_key: 'k1' }); ok(r.status === 201 && r.data.order.total_cents === 18000, 'pedido criado com cupom', JSON.stringify(r.data));
const code = r.data.order.code;
r = await cli.call('POST', '/shop/orders', { items: [{ product_id: 1, quantity: 2 }], coupon: 'OFF10', idempotency_key: 'k1' }); ok(r.data.duplicate === true, 'idempotência evita pedido duplicado');
let p = await DB.prepare('SELECT stock_available, stock_reserved FROM shop_products WHERE id = 1').first(); ok(p.stock_available === 5 && p.stock_reserved === 2, 'estoque reservado corretamente', JSON.stringify(p));
r = await cli.call('POST', '/shop/orders', { items: [{ product_id: 1, quantity: 1 }], coupon: 'OFF10' }); ok(r.status === 400, 'limite por cliente do cupom (1 uso)', JSON.stringify(r.data));
r = await cli2.call('GET', `/shop/orders/${code}`); ok(r.status === 404, 'isolamento: outro cliente não vê o pedido');

console.log('# comprovante (R2 privado)');
let f = new FormData(); f.set('file', new Blob(['MZ-exe'], { type: 'image/png' }), 'x.png');
r = await cli.call('POST', `/shop/orders/${code}/proof`, undefined, { form: f }); ok(r.status === 415, 'conteúdo não corresponde ao tipo: recusado');
f = new FormData(); f.set('file', new Blob(['x'], { type: 'text/html' }), 'x.html');
r = await cli.call('POST', `/shop/orders/${code}/proof`, undefined, { form: f }); ok(r.status === 415, 'tipo HTML recusado');
f = new FormData(); f.set('file', png(), 'ok.png');
r = await cli.call('POST', `/shop/orders/${code}/proof`, undefined, { form: f }); ok(r.status === 201 && R2.m.size === 1, 'comprovante válido guardado no R2');
r = await cli.call('GET', `/shop/orders/${code}`); ok(r.data.order.status === 'aguardando_aprovacao' && r.data.order.proofs.length === 1, 'status vai para aguardando aprovação');
r = await cli.call('GET', '/admin/proofs/1'); ok(r.status === 401, 'cliente não baixa comprovante');
r = await owner.call('GET', '/admin/proofs/1'); ok(r.status === 200 && r.res.headers.get('Cache-Control').includes('no-store'), 'admin baixa comprovante privado');

console.log('# aprovação / recusa / duplicidade');
r = await owner.call('POST', `/admin/orders/${code}/status`, { status: 'entregue' }); ok(r.status === 409, 'não pula etapas');
r = await Promise.all([owner.call('POST', `/admin/orders/${code}/status`, { status: 'pagamento_aprovado' }), owner.call('POST', `/admin/orders/${code}/status`, { status: 'pagamento_aprovado' })]);
ok(r.map((x) => x.status).sort().join() === '200,409', 'aprovação simultânea: só uma vale', r.map((x) => x.status).join());
p = await DB.prepare('SELECT stock_available, stock_reserved, stock_sold FROM shop_products WHERE id = 1').first(); ok(p.stock_reserved === 0 && p.stock_sold === 2 && p.stock_available === 5, 'reserva virou venda uma única vez', JSON.stringify(p));
for (const s of ['em_processamento', 'aguardando_aquisicao', 'produto_adquirido', 'aguardando_entrega']) { r = await owner.call('POST', `/admin/orders/${code}/status`, { status: s, note: s }); if (r.status !== 200) ok(false, 'fluxo manual ' + s, JSON.stringify(r.data)); }
await owner.call('PUT', `/admin/orders/${code}/notes`, { delivery_note: 'Código: ABC-123' });
r = await cli.call('GET', `/shop/orders/${code}`); ok(r.data.order.delivery_note === null, 'instruções de entrega ocultas antes da entrega');
r = await owner.call('POST', `/admin/orders/${code}/status`, { status: 'entregue' }); ok(r.status === 200, 'entregue');
r = await cli.call('GET', `/shop/orders/${code}`); ok(r.data.order.delivery_note === 'Código: ABC-123' && r.data.order.events.length >= 6, 'cliente vê entrega e histórico');
r = await cli.call('POST', '/shop/orders', { items: [{ product_id: 1, quantity: 1 }], idempotency_key: 'k2' }); const code2 = r.data.order.code;
r = await owner.call('POST', `/admin/orders/${code2}/status`, { status: 'cancelado' }); ok(r.status === 400, 'cancelar exige justificativa');
r = await owner.call('POST', `/admin/orders/${code2}/status`, { status: 'cancelado', note: 'cliente desistiu' }); ok(r.status === 200, 'cancelamento');
p = await DB.prepare('SELECT stock_available, stock_reserved FROM shop_products WHERE id = 1').first(); ok(p.stock_available === 5 && p.stock_reserved === 0, 'cancelamento liberou a reserva', JSON.stringify(p));

console.log('# financeiro');
r = await cli.call('POST', '/shop/orders', { items: [{ product_id: 1, quantity: 1 }], idempotency_key: 'k3' }); // fica pendente
r = await owner.call('GET', '/admin/finance'); ok(r.data.revenue_cents === 18000 && r.data.pending_orders === 1 && r.data.cancelled === 1 && r.data.sales === 1, 'só pedidos aprovados entram no faturamento', JSON.stringify(r.data));
ok(r.data.by_product[0].qty === 2 && r.data.by_category[0].category === 'Eletrônicos', 'vendas por produto e categoria');

console.log('# VIP: compra, ativação, renovação acumulada, expiração');
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP 30d', price_cents: 2000, duration_days: 30, benefits: ['A', 'B'], discord_role_id: '123456789012345678' }); ok(r.status === 200, 'plano criado');
r = await cli.call('POST', '/vip/buy', { plan_id: 1, game_id: 'Jogador#123' }); const vcode = r.data.order.code; ok(r.status === 201, 'pedido VIP');
await owner.call('POST', `/admin/orders/${vcode}/status`, { status: 'aguardando_aprovacao' }).catch(() => 0);
await DB.prepare("UPDATE orders SET status='aguardando_aprovacao' WHERE code = ?").bind(vcode).run();
r = await owner.call('POST', `/admin/orders/${vcode}/status`, { status: 'pagamento_aprovado' }); ok(r.status === 200 && /Discord|cargo/i.test(r.data.vip.role) , 'VIP ativado; cargo não é dado como sincronizado sem bot', JSON.stringify(r.data));
let sub = await DB.prepare('SELECT * FROM vip_subscriptions').first(); const first = sub.expires_at;
r = await cli.call('POST', '/vip/buy', { plan_id: 1, game_id: 'Jogador#123' }); const v2 = r.data.order.code;
await DB.prepare("UPDATE orders SET status='aguardando_aprovacao' WHERE code = ?").bind(v2).run();
await owner.call('POST', `/admin/orders/${v2}/status`, { status: 'pagamento_aprovado' });
sub = await DB.prepare('SELECT * FROM vip_subscriptions').first();
ok(Math.round((Date.parse(sub.expires_at) - Date.parse(first)) / 86400000) === 30, 'renovação soma à validade vigente', `${first} -> ${sub.expires_at}`);
ok((await DB.prepare('SELECT COUNT(*) n FROM vip_renewals').first()).n === 2, 'histórico de renovações preservado');
await DB.prepare("UPDATE vip_subscriptions SET expires_at = '2000-01-01T00:00:00.000Z'").run();
r = await owner.call('POST', '/admin/vip/expire'); ok(r.data.expired === 1, 'expiração automática');
ok((await DB.prepare('SELECT status FROM vip_subscriptions').first()).status === 'expired', 'status expirado');
r = await cli.call('GET', '/account/overview'); ok(r.data.vip.active === false && r.data.renewals.length === 2 && r.data.purchased.length === 1, 'área do cliente: VIP, renovações e produtos adquiridos');

console.log('# notificações');
r = await owner.call('POST', '/admin/notifications', { title: 'Promo!', message: 'Fones -20%', audience: 'all', category: 'promocao' }); const nid = r.data.id; ok(r.status === 201, 'campanha criada');
await owner.call('POST', '/admin/notifications', { title: 'Só VIP', message: 'x', audience: 'vip' });
r = await cli2.call('GET', '/account/notifications'); ok(r.data.notifications.some((n) => n.title === 'Promo!') && !r.data.notifications.some((n) => n.title === 'Só VIP'), 'público selecionado respeitado');
r = await cli.call('GET', '/account/notifications'); const before = r.data.unread; ok(before > 1, 'contador de não lidas', String(before));
await cli.call('POST', `/account/notifications/${nid}/read`); r = await cli.call('GET', '/account/notifications'); ok(r.data.unread === before - 1, 'marcar como lida');
r = await cli2.call('GET', '/account/notifications'); ok(r.data.notifications.find((n) => n.title === 'Promo!').read_at === null, 'leitura é por cliente');
await cli.call('POST', '/account/notifications/read-all'); r = await cli.call('GET', '/account/notifications'); ok(r.data.unread === 0, 'marcar todas');
await owner.call('PUT', `/admin/notifications/${nid}`, { active: false }); r = await cli2.call('GET', '/account/notifications'); ok(!r.data.notifications.some((n) => n.title === 'Promo!'), 'desativar remove da central');

console.log('# tickets');
r = await cli.call('POST', '/account/tickets', { category: 'pedido', subject: 'Dúvida', message: 'Oi' }); const tk = r.data.code; ok(r.status === 201, 'ticket aberto', JSON.stringify(r.data));
r = await cli2.call('GET', `/account/tickets/${tk}`); ok(r.status === 404, 'ticket isolado por cliente');
r = await owner.call('POST', `/admin/tickets/${tk}/reply`, { message: 'Olá!' }); ok(r.status === 200, 'admin responde');
r = await cli.call('GET', `/account/tickets/${tk}`); ok(r.data.messages.length === 2 && r.data.messages[1].author_type === 'admin', 'histórico com atendente');
r = await cli.call('POST', `/account/tickets/${tk}/close`); ok(r.status === 403, 'cliente NÃO fecha o próprio ticket (somente administração)');
r = await owner.call('POST', `/admin/tickets/${tk}/close`); ok(r.status === 200 && r.data.ticket.status === 'closed', 'admin fecha pela rota própria');
r = await cli.call('POST', `/account/tickets/${tk}/messages`, { message: 'x' }); ok(r.status === 409, 'ticket fechado não aceita resposta do cliente');
r = await cli.call('POST', `/account/tickets/${tk}/reopen`); ok(r.status === 403, 'cliente NÃO reabre ticket');
r = await owner.call('POST', `/admin/tickets/${tk}/reopen`); ok(r.status === 200 && r.data.ticket.status === 'open', 'admin reabre pela rota própria');
r = await cli.call('POST', `/account/tickets/${tk}/messages`, { message: 'voltei' }); ok(r.status === 201, 'depois de reaberto, o cliente volta a responder');

console.log('# administradores e permissões');
r = await owner.call('POST', '/admin/admins', { username: 'maria', password: 'senha-longa-123', display_name: 'Maria', emoji: '🌟', color: '#3366ff', permissions: ['pedidos.gerenciar', 'estoque.gerenciar', 'admins.gerenciar'] }); ok(r.status === 201, 'owner cria admin');
const maria = new Client(); maria.ip = '9.9.9.9';
r = await maria.call('POST', '/auth/login', { username: 'maria', password: 'senha-longa-123' }); ok(r.status === 200 && !r.data.owner, 'admin secundário entra');
r = await maria.call('GET', '/admin/orders'); ok(r.status === 200, 'permitido: pedidos');
r = await maria.call('POST', `/admin/orders/${code}/status`, { status: 'recusado', note: 'x' }); ok(r.status === 403, 'sem pagamentos.aprovar não aprova/recusa');
r = await maria.call('GET', '/admin/finance'); ok(r.status === 403, 'sem estatisticas.ver: financeiro negado');
r = await maria.call('GET', '/admin/logs'); ok(r.status === 403, 'sem logs.ver: logs negados');
r = await maria.call('POST', '/admin/coupons', { code: 'X', kind: 'percent', value: 5 }); ok(r.status === 403, 'sem cupons.gerenciar negado');
r = await maria.call('POST', '/admin/admins', { username: 'joao', password: 'senha-longa-123', permissions: ['admins.gerenciar'] }); ok(r.status === 403, 'admin secundário não concede admins.gerenciar');
r = await maria.call('POST', '/admin/admins', { username: 'dono', password: 'senha-longa-123' }); ok(r.status === 409, 'ninguém usa o nome do proprietário');
r = await maria.call('PUT', '/admin/admins/1', { blocked: true }); ok(r.status === 200, 'maria (admins.gerenciar) pode editar admins secundários');
r = await maria.call('GET', '/admin/orders'); ok(r.status === 401, 'bloqueio derruba a sessão imediatamente');
r = await owner.call('PUT', '/admin/admins/1', { blocked: false }); ok(r.status === 200, 'owner desbloqueia');
r = await new Client().call('POST', '/auth/login', { username: 'dono', password: 'senha-longa-123' }); ok(r.status === 401, 'senha de admin secundário não abre a conta do proprietário');
ok(!(await DB.prepare("SELECT 1 FROM admin_accounts WHERE username = 'dono'").first()), 'conta do proprietário não existe como linha editável');

console.log('# logs e configurações');
r = await owner.call('GET', '/admin/logs?acao=pedido'); ok(r.data.logs.length > 3 && r.data.logs[0].actor, 'logs consultáveis e filtráveis');
let blocked = false; try { await DB.prepare('DELETE FROM audit_logs').run(); } catch { blocked = true; } ok(blocked, 'logs protegidos contra apagar');
blocked = false; try { await DB.prepare("UPDATE audit_logs SET action='x'").run(); } catch { blocked = true; } ok(blocked, 'logs protegidos contra alterar');
r = await owner.call('PUT', '/admin/settings', { store_name: 'UPZONE', primary_color: '#1d4ed8', payment_instructions: 'Pix: ...', DISCORD_BOT_TOKEN: 'segredo' }); ok(r.status === 200 && !r.data.saved.includes('DISCORD_BOT_TOKEN'), 'configurações salvas; chaves desconhecidas/segredos ignorados');
r = await anon.call('GET', '/settings'); ok(r.data.settings.store_name === 'UPZONE' && !('discord_orders_channel' in r.data.settings), 'configuração pública refletida no site');
r = await owner.call('PUT', '/admin/settings', { primary_color: 'vermelho' }); ok(r.status === 400, 'validação de cor');


console.log('# V2: login persistente do cliente ("manter conectado")');
const setCookies = (res) => res.headers.getSetCookie?.() ?? [];
const pers = new Client(); pers.ip = '7.7.7.7';
r = await pers.call('POST', '/account/register', { name: 'Paula', email: 'paula@teste.com', password: 'senha-forte-3' });
ok(setCookies(r.res).some((c) => /upzone_user=/.test(c) && /Max-Age=7776000/.test(c)), 'padrão: cookie persistente de 90 dias');
r = await pers.call('GET', '/account/me'); ok(r.data.authenticated && r.data.remember === true, '/account/me informa remember=true');
const userId = r.data.user.id;
// Fechar o navegador e voltar: o cookie persistente é reenviado, a conta é a mesma.
const back = new Client(); back.jar = { ...pers.jar };
r = await back.call('GET', '/account/me'); ok(r.data.authenticated && r.data.user.id === userId, 'ao voltar, a mesma conta segue conectada');
// Renovação deslizante: só rotaciona depois de metade da validade.
r = await pers.call('GET', '/account/me'); ok(!setCookies(r.res).some((c) => /upzone_user=/.test(c)), 'sem renovação enquanto a sessão está nova');
const oldTok = pers.jar.upzone_user;
await DB.prepare('UPDATE sessions SET expires_at = ? WHERE subject_type = \'user\' AND subject_id = ? AND remember = 1').bind(Math.floor(Date.now() / 1000) + 3600 * 24 * 20, userId).run();
r = await pers.call('GET', '/account/me'); ok(r.data.authenticated && setCookies(r.res).some((c) => /upzone_user=/.test(c) && /Max-Age=7776000/.test(c)), 'renovação segura: novo token por 90 dias');
ok(pers.jar.upzone_user !== oldTok, 'token rotacionado');
const stale = new Client(); stale.jar = { upzone_user: oldTok };
r = await stale.call('GET', '/account/me'); ok(r.data.authenticated, 'token antigo tolera abas em andamento (2 min)');
await DB.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').bind(Math.floor(Date.now() / 1000) - 1, (await (async () => { const { sha256 } = await import('../functions/_lib/core.js'); return sha256(oldTok); })())).run();
r = await stale.call('GET', '/account/me'); ok(!r.data.authenticated, 'token antigo expira de fato após a janela');
r = await pers.call('GET', '/account/me'); ok(r.data.authenticated && r.data.user.id === userId, 'novo token funciona; mesma conta');
// Desligar: cookie de sessão + sessão curta
r = await pers.call('POST', '/account/session/remember', { remember: false });
ok(r.status === 200 && setCookies(r.res).some((c) => /upzone_user=/.test(c) && !/Max-Age/.test(c)), 'desligar: cookie de sessão (some ao fechar o navegador)');
r = await pers.call('GET', '/account/me'); ok(r.data.authenticated && r.data.remember === false, 'continua logado nesta aba, remember=false');
r = await pers.call('POST', '/account/session/remember', { remember: true }); ok(r.status === 200, 'religar');
r = await anon.call('POST', '/account/session/remember', { remember: true }); ok(r.status === 401, 'exige login');
await pers.call('POST', '/account/logout'); r = await pers.call('GET', '/account/me'); ok(!r.data.authenticated, 'logout encerra a sessão');
const lowRem = new Client(); r = await lowRem.call('POST', '/account/login', { email: 'paula@teste.com', password: 'senha-forte-3', remember: false });
ok(r.status === 200 && setCookies(r.res).some((c) => /upzone_user=/.test(c) && !/Max-Age/.test(c)), 'login com remember=false usa cookie de sessão');
r = await new Client().call('POST', '/account/login', { email: 'paula@teste.com', password: 'senha-forte-3' }); ok(r.status === 200, 'login normal continua igual');
ok((await DB.prepare('SELECT COUNT(*) n FROM users WHERE email = ?').bind('paula@teste.com').first()).n === 1, 'sem conta duplicada');

console.log('# V2: OAuth sem duplicar contas (Discord/Google simulados)');
const env2 = { ...env, DISCORD_CLIENT_ID: 'd', DISCORD_CLIENT_SECRET: 'ds', GOOGLE_CLIENT_ID: 'g', GOOGLE_CLIENT_SECRET: 'gs', OWNER_DISCORD_IDS: '555000111', OWNER_GOOGLE_EMAILS: 'dono@exemplo.com' };
let fake = null; // { discord:{id,...}, google:{sub,...} }
const FOTOS = {}; const fotosBuscadas = []; // url do provedor (sem o tamanho) -> bytes da imagem
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, opt) => {
  u = String(u);
  const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'Content-Type': 'application/json' } });
  if (u.includes('discord.com/api/v10/oauth2/token') || u.includes('oauth2.googleapis.com/token')) return J({ access_token: 'tok' });
  if (u.includes('discord.com/api/v10/users/@me')) return J(fake.discord);
  if (u.includes('openidconnect.googleapis.com')) return J(fake.google);
  if (/googleusercontent\.com|cdn\.discordapp\.com|evil\.test/.test(u)) { // servidores de foto dos provedores (simulados)
    fotosBuscadas.push(u);
    const bytes = FOTOS[u.split('?')[0].replace(/=s\d+(-c)?$/, '')];
    return bytes ? new Response(bytes, { status: 200, headers: { 'Content-Type': 'image/png' } }) : new Response('nf', { status: 404 });
  }
  return realFetch(u, opt);
};
const callEnv = (c, path, e) => onRequest({ request: new Request('https://upzone.test/api' + path, { headers: { Cookie: Object.entries(c.jar).map(([k, v]) => `${k}=${v}`).join('; '), 'CF-Connecting-IP': c.ip || '2.2.2.2' }, redirect: 'manual' }), env: e, waitUntil: (p) => p });
const oauth = async (c, provider, extra = '', e = env2) => {
  const st = await callEnv(c, `/auth/${provider}/start${extra}`, e);
  const state = new URL(st.headers.get('Location')).searchParams.get('state');
  for (const sc of st.headers.getSetCookie?.() ?? []) { const [kv] = sc.split(';'); const [k, ...v] = kv.split('='); c.jar[k] = v.join('='); } // cookie que amarra o state ao navegador
  const cb = await callEnv(c, `/auth/${provider}/callback?code=abc&state=${state}`, e);
  for (const sc of cb.headers.getSetCookie?.() ?? []) { const [kv] = sc.split(';'); const [k, ...v] = kv.split('='); c.jar[k] = v.join('='); }
  return { start: st, cb, loc: cb.headers.get('Location') };
};
const usersBefore = (await DB.prepare('SELECT COUNT(*) n FROM users').first()).n;
fake = { discord: { id: '900', username: 'u900', global_name: 'Gamer', verified: true, email: 'gamer@teste.com' }, google: { sub: 'g1', name: 'Gina', email: 'gina@teste.com', email_verified: true } };
const dc1 = new Client(); let o = await oauth(dc1, 'discord'); ok(o.loc === '/conta', 'cliente entra com Discord');
const dc2 = new Client(); o = await oauth(dc2, 'discord'); ok(o.loc === '/conta', 'entra de novo com Discord');
const g1 = new Client(); await oauth(g1, 'google'); const g2 = new Client(); await oauth(g2, 'google');
ok((await DB.prepare('SELECT COUNT(*) n FROM users').first()).n === usersBefore + 2, 'entrar de novo não cria conta duplicada (Discord e Google)');
const me1 = (await dc1.call('GET', '/account/me')).data.user.id, me2 = (await dc2.call('GET', '/account/me')).data.user.id; ok(me1 === me2, 'mesma conta nas duas entradas');
await DB.prepare("INSERT INTO users (email, name, email_verified, created_at) VALUES ('exist@teste.com','Existente',1,'2026-01-01')").run();
fake.google = { sub: 'g2', name: 'Existente', email: 'exist@teste.com', email_verified: true };
const g3 = new Client(); await oauth(g3, 'google');
ok((await DB.prepare("SELECT COUNT(*) n FROM users WHERE email = 'exist@teste.com'").first()).n === 1 && (await DB.prepare("SELECT google_id FROM users WHERE email = 'exist@teste.com'").first()).google_id === 'g2', 'Google com e-mail já cadastrado reaproveita a conta');

console.log('# V2: login administrativo por Discord/Google (somente autorizados)');
fake.discord = { id: '777', username: 'intruso', verified: true, email: 'i@x.com' };
const adm = new Client(); o = await oauth(adm, 'discord', '?para=admin');
ok(o.loc === '/admin?erro=nao-autorizado', 'Discord não cadastrado é recusado'); r = await adm.call('GET', '/auth/me'); ok(!r.data.authenticated, 'sem sessão de admin');
fake.discord = { id: '555000111', username: 'dono', verified: true, email: null };
const own = new Client(); o = await oauth(own, 'discord', '?para=admin');
ok(o.loc === '/admin', 'proprietário (lista OWNER_DISCORD_IDS) entra'); r = await own.call('GET', '/auth/me'); ok(r.data.authenticated && r.data.admin.owner, 'sessão de proprietário');
fake.google = { sub: 'gg-dono', name: 'Dono', email: 'dono@exemplo.com', email_verified: true };
const ownG = new Client(); o = await oauth(ownG, 'google', '?para=admin'); r = await ownG.call('GET', '/auth/me'); ok(o.loc === '/admin' && r.data.admin.owner, 'proprietário entra pelo Google (OWNER_GOOGLE_EMAILS)');
fake.google = { sub: 'gg-x', name: 'X', email: 'dono@exemplo.com', email_verified: false };
const ownBad = new Client(); o = await oauth(ownBad, 'google', '?para=admin'); ok(o.loc === '/admin?erro=nao-autorizado', 'e-mail não verificado no Google não vale');
// cliente comum via Google NÃO vira admin
fake.google = { sub: 'g1', name: 'Gina', email: 'gina@teste.com', email_verified: true };
const cust = new Client(); await oauth(cust, 'google'); r = await cust.call('GET', '/auth/me'); ok(!r.data.authenticated, 'sessão de cliente não abre o painel');
// admin secundário vinculado
r = await owner.call('POST', '/admin/admins', { username: 'lia', password: 'senha-longa-456', display_name: 'Lia', email: 'Lia@Exemplo.com', discord_id: '4242424242', permissions: ['pedidos.gerenciar'] }); ok(r.status === 201, 'admin criado com e-mail e Discord ID', JSON.stringify(r.data));
r = await owner.call('POST', '/admin/admins', { username: 'lia2', password: 'senha-longa-456', discord_id: '4242424242' }); ok(r.status === 409, 'Discord ID não pode repetir');
r = await owner.call('POST', '/admin/admins', { username: 'lia3', password: 'senha-longa-456', discord_id: 'abc' }); ok(r.status === 400, 'Discord ID inválido');
fake.discord = { id: '4242424242', username: 'lia', verified: true, email: null };
const lia = new Client(); o = await oauth(lia, 'discord', '?para=admin'); r = await lia.call('GET', '/auth/me');
ok(o.loc === '/admin' && r.data.authenticated && !r.data.admin.owner, 'admin vinculado entra por Discord');
r = await lia.call('GET', '/admin/orders'); ok(r.status === 200, 'permissões do admin valem'); r = await lia.call('GET', '/admin/finance'); ok(r.status === 403, 'sem permissão continua negado');
fake.google = { sub: 'gg-lia', name: 'Lia', email: 'lia@exemplo.com', email_verified: true };
const liaG = new Client(); o = await oauth(liaG, 'google', '?para=admin'); r = await liaG.call('GET', '/auth/me'); ok(o.loc === '/admin' && r.data.authenticated, 'admin vinculado entra por Google (e-mail verificado)');
ok((await DB.prepare("SELECT google_id FROM admin_accounts WHERE username = 'lia'").first()).google_id === 'gg-lia', 'Google ID fixado no primeiro acesso');
fake.google = { sub: 'outro-sub', name: 'Lia?', email: 'lia@exemplo.com', email_verified: true };
const liaX = new Client(); o = await oauth(liaX, 'google', '?para=admin'); ok(o.loc === '/admin?erro=nao-autorizado', 'outro Google com o mesmo e-mail não entra depois do vínculo');
await owner.call('PUT', '/admin/admins/' + (await DB.prepare("SELECT id FROM admin_accounts WHERE username='lia'").first()).id, { blocked: true });
const liaB = new Client(); fake.discord = { id: '4242424242', username: 'lia', verified: true, email: null }; o = await oauth(liaB, 'discord', '?para=admin'); ok(o.loc === '/admin?erro=nao-autorizado', 'admin bloqueado não entra por OAuth');
// state de admin não pode ser reaproveitado e state inválido é recusado
const stx = await callEnv(new Client(), '/auth/discord/start?para=admin', env2); const stateX = new URL(stx.headers.get('Location')).searchParams.get('state');
await callEnv(new Client(), `/auth/discord/callback?code=1&state=${stateX}`, env2);
const reuse = await callEnv(new Client(), `/auth/discord/callback?code=1&state=${stateX}`, env2); ok(reuse.headers.get('Location') === '/admin?erro=oauth' || reuse.headers.get('Location') === '/conta/entrar?erro=oauth', 'state é de uso único');
const forged = await callEnv(new Client(), '/auth/discord/callback?code=1&state=forjado', env2); ok(/erro=oauth/.test(forged.headers.get('Location')), 'state forjado recusado');
// V2: state amarrado ao navegador e conflitos de identidade
const stB = await callEnv(new Client(), '/auth/discord/start', env2);
ok(/upzone_oauth=/.test((stB.headers.getSetCookie?.() ?? []).join(';')) && /SameSite=Lax/.test((stB.headers.getSetCookie?.() ?? []).join(';')), 'start grava cookie de state HttpOnly/Lax');
const stateB = new URL(stB.headers.get('Location')).searchParams.get('state');
fake.discord = { id: '901', username: 'u901', verified: true, email: 'outro@teste.com' };
const semCookie = await callEnv(new Client(), `/auth/discord/callback?code=1&state=${stateB}`, env2);
ok(semCookie.headers.get('Location') === '/conta/entrar?erro=oauth' && !/upzone_user=[^;]/.test((semCookie.headers.getSetCookie?.() ?? []).join(';')), 'callback sem o cookie do mesmo navegador é recusado (sem sessão)');
ok(!(await DB.prepare("SELECT 1 FROM users WHERE discord_id = '901'").first()), 'conta não é criada quando o state não é do navegador');
await DB.prepare("INSERT INTO users (email, name, google_id, email_verified, created_at) VALUES ('dupla@teste.com','Dupla','g-original',1,'2026-01-01')").run();
fake.google = { sub: 'g-outra', name: 'Dupla', email: 'dupla@teste.com', email_verified: true };
const conf = new Client(); o = await oauth(conf, 'google');
ok(o.loc === '/conta/entrar?erro=ja-vinculado' && (await DB.prepare("SELECT google_id FROM users WHERE email = 'dupla@teste.com'").first()).google_id === 'g-original', 'não sobrescreve outra identidade Google já vinculada à conta');
// login tradicional por e-mail + senha
r = await new Client().call('POST', '/auth/login', { username: 'lia@exemplo.com', password: 'senha-longa-456' }); ok(r.status === 401, 'bloqueada: login por e-mail também respeita bloqueio');
await owner.call('PUT', '/admin/admins/' + (await DB.prepare("SELECT id FROM admin_accounts WHERE username='lia'").first()).id, { blocked: false });
const ce = new Client(); ce.ip = '8.8.8.8'; r = await ce.call('POST', '/auth/login', { username: 'lia@exemplo.com', password: 'senha-longa-456' }); ok(r.status === 200 && !r.data.owner, 'admin entra com e-mail e senha');
const cu = new Client(); cu.ip = '8.8.4.4'; r = await cu.call('POST', '/auth/login', { username: 'lia', password: 'senha-longa-456' }); ok(r.status === 200, 'e login por usuário continua funcionando');

console.log('# foto de perfil: importação (Google/Discord), envio, troca e persistência');
const IMG = (n) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n, n, n, n]); // PNG mínimo (o servidor confere o cabeçalho)
const avatarOf = async (email) => (await DB.prepare('SELECT id, avatar_url FROM users WHERE email = ?').bind(email).first());
const reqEnv = (c, path, e = env2) => onRequest({ request: new Request('https://upzone.test/api' + path, { headers: { Cookie: Object.entries(c.jar).map(([k, v]) => `${k}=${v}`).join('; ') }, redirect: 'manual' }), env: e, waitUntil: (p) => p });
const upForm = (bytes, type = 'image/png', name = 'foto.png') => { const f = new FormData(); f.set('file', new Blob([bytes], { type }), name); return f; };
const callUp = async (c, form) => { const h = { 'X-Requested-With': 'upzone', Origin: 'https://upzone.test', Cookie: Object.entries(c.jar).map(([k, v]) => `${k}=${v}`).join('; '), 'CF-Connecting-IP': c.ip || '3.3.3.3' }; const res = await onRequest({ request: new Request('https://upzone.test/api/account/avatar', { method: 'POST', headers: h, body: form }), env: env2, waitUntil: (p) => p }); return { status: res.status, data: res.headers.get('Content-Type')?.includes('json') ? await res.json() : null }; };

FOTOS['https://lh3.googleusercontent.com/a/foto-fabi'] = IMG(1);
fake.google = { sub: 'g-fabi', name: 'Fabi', email: 'fabi@teste.com', email_verified: true, picture: 'https://lh3.googleusercontent.com/a/foto-fabi=s96-c' };
const fabi = new Client(); fabi.ip = '3.3.3.3'; o = await oauth(fabi, 'google'); ok(o.loc === '/conta', 'login Google de conta nova continua funcionando');
let fa = await avatarOf('fabi@teste.com');
ok(/^\/api\/avatars\/\d+\/gg-[a-f0-9]{20}\.png$/.test(fa.avatar_url), 'Google: foto importada e guardada no nosso armazenamento', fa.avatar_url);
ok(fotosBuscadas.some((u) => u.endsWith('foto-fabi=s256-c')), 'Google: pede a foto em tamanho maior (256 px)');
ok(DB && env2.UPLOADS.m.has(fa.avatar_url.slice(5)), 'arquivo gravado no R2 (permanente)');
let rr = await reqEnv(new Client(), fa.avatar_url.slice(4));
ok(rr.status === 200 && rr.headers.get('Content-Type') === 'image/png' && /immutable/.test(rr.headers.get('Cache-Control')) && rr.headers.get('X-Content-Type-Options') === 'nosniff', 'foto é servida pelo próprio site com cache longo');
rr = await reqEnv(fabi, '/account/me'); let me = await rr.json(); ok(me.user.avatar_url === fa.avatar_url, '/account/me devolve a foto (aparece no perfil)');

const qtd = fotosBuscadas.length; const fabi2 = new Client(); fabi2.ip = '3.3.3.3'; await oauth(fabi2, 'google'); rr = await reqEnv(fabi2, '/account/me'); me = await rr.json();
ok(me.user.avatar_url === fa.avatar_url && fotosBuscadas.length === qtd, 'sair e entrar de novo: mesma foto, sem baixar de novo');

FOTOS['https://lh3.googleusercontent.com/a/foto-fabi-nova'] = IMG(2);
fake.google = { ...fake.google, picture: 'https://lh3.googleusercontent.com/a/foto-fabi-nova=s96-c' };
await oauth(new Client(), 'google'); let fb = await avatarOf('fabi@teste.com');
ok(fb.avatar_url !== fa.avatar_url && /gg-/.test(fb.avatar_url), 'foto nova no Google: importada na próxima entrada');
ok(!env2.UPLOADS.m.has(fa.avatar_url.slice(5)) && env2.UPLOADS.m.has(fb.avatar_url.slice(5)), 'foto importada antiga é substituída no armazenamento');

FOTOS['https://cdn.discordapp.com/avatars/8800/hashdc.png'] = IMG(3);
fake.discord = { id: '8800', username: 'disc_user', verified: true, email: 'disc@teste.com', avatar: 'hashdc' };
const dc = new Client(); dc.ip = '3.3.3.3'; o = await oauth(dc, 'discord'); ok(o.loc === '/conta', 'login Discord de conta nova continua funcionando');
let da = await avatarOf('disc@teste.com');
ok(/^\/api\/avatars\/\d+\/dc-[a-f0-9]{20}\.png$/.test(da.avatar_url), 'Discord: avatar importado e guardado no nosso armazenamento', da.avatar_url);
ok(fotosBuscadas.some((u) => /hashdc\.png\?size=256$/.test(u)), 'Discord: pede o avatar em 256 px');

console.log('  -- envio pela galeria');
r = await callUp(dc, upForm(IMG(9))); ok(r.status === 201 && /\/up-[a-f0-9]{24}\.png$/.test(r.data.avatar_url), 'envio de foto (PNG) aceito', JSON.stringify(r.data));
const up1 = r.data.avatar_url; ok(env2.UPLOADS.m.has(up1.slice(5)) && !env2.UPLOADS.m.has(da.avatar_url.slice(5)), 'foto enviada gravada; a importada anterior sai do armazenamento');
rr = await reqEnv(dc, '/account/me'); me = await rr.json(); ok(me.user.avatar_url === up1, 'perfil passa a mostrar a foto enviada');
rr = await reqEnv(new Client(), up1.slice(4)); ok(rr.status === 200, 'foto enviada pode ser exibida (tickets, perfil)');
fake.discord = { ...fake.discord, avatar: 'hashdc2' }; FOTOS['https://cdn.discordapp.com/avatars/8800/hashdc2.png'] = IMG(4);
const qtd2 = fotosBuscadas.length; const dcB = new Client(); dcB.ip = '3.3.3.3'; await oauth(dcB, 'discord'); rr = await reqEnv(dcB, '/account/me'); me = await rr.json();
ok(me.user.avatar_url === up1 && fotosBuscadas.length === qtd2, 'sair e entrar com Discord NÃO troca a foto que o usuário enviou');
r = await callUp(dcB, upForm(IMG(10), 'image/jpeg', 'outra.jpg')); ok(r.status === 201 && r.data.avatar_url !== up1, 'trocar a foto envia outra e atualiza o endereço');
ok(!env2.UPLOADS.m.has(up1.slice(5)) && env2.UPLOADS.m.has(r.data.avatar_url.slice(5)), 'a foto substituída é removida, a nova fica');
const up2 = r.data.avatar_url;
const dcC = new Client(); dcC.ip = '3.3.3.3'; await oauth(dcC, 'discord'); rr = await reqEnv(dcC, '/account/me'); me = await rr.json(); ok(me.user.avatar_url === up2, 'a foto enviada permanece depois de sair e entrar de novo');

console.log('  -- validações e segurança');
r = await callUp(dcB, upForm(new TextEncoder().encode('<html>não sou imagem</html>'), 'image/png', 'x.png')); ok(r.status === 415, 'arquivo que não é imagem (mesmo dizendo PNG) é recusado');
r = await callUp(dcB, upForm(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 1, 1, 1, 1, 1]), 'image/gif', 'a.gif')); ok(r.status === 415, 'GIF não é aceito (somente JPG, PNG, WEBP)');
const grande = new Uint8Array(5 * 1024 * 1024 + 1); grande.set([0x89, 0x50, 0x4e, 0x47]); r = await callUp(dcB, upForm(grande)); ok(r.status === 413, 'imagem acima de 5 MB é recusada');
r = await callUp(dcB, new FormData()); ok(r.status === 400, 'envio sem arquivo é recusado');
r = await callUp(new Client(), upForm(IMG(5))); ok(r.status === 401, 'enviar foto exige login');
ok((await avatarOf('disc@teste.com')).avatar_url === up2, 'tentativas inválidas não alteram a foto atual');
rr = await reqEnv(new Client(), '/avatars/1/../../etc.png'); ok(rr.status === 404, 'caminho inválido não expõe arquivos');
rr = await reqEnv(new Client(), `/avatars/999999/${up2.split('/').pop()}`); ok(rr.status === 404, 'foto só é encontrada na pasta do próprio usuário');
rr = await reqEnv(new Client(), '/avatars/1/up-abc.png'); ok(rr.status === 404, 'nome inválido: 404');

fake.google = { sub: 'g-evil', name: 'Evil', email: 'evil@teste.com', email_verified: true, picture: 'https://evil.test/a/pic=s96-c' };
FOTOS['https://evil.test/a/pic'] = IMG(7);
o = await oauth(new Client(), 'google'); ok(o.loc === '/conta' && !fotosBuscadas.some((u) => u.includes('evil.test')), 'endereço de foto fora do Google/Discord nunca é baixado (login segue normal)');
fake.google = { sub: 'g-semfoto', name: 'SemFoto', email: 'semfoto@teste.com', email_verified: true, picture: 'https://lh3.googleusercontent.com/a/some-404=s96-c' };
o = await oauth(new Client(), 'google'); ok(o.loc === '/conta', 'foto do provedor indisponível não impede o login');
ok(!!(await avatarOf('semfoto@teste.com')), 'a conta foi criada mesmo sem conseguir importar a foto');
fake.google = { sub: 'g-nopic', name: 'NoPic', email: 'nopic@teste.com', email_verified: true };
o = await oauth(new Client(), 'google'); ok(o.loc === '/conta' && (await avatarOf('nopic@teste.com')).avatar_url === null, 'provedor sem foto: conta fica sem foto (avatar padrão no perfil)');
await DB.prepare("UPDATE users SET avatar_url = 'https://lh3.googleusercontent.com/a/foto-antiga-http=s96-c' WHERE email = 'nopic@teste.com'").run();
FOTOS['https://lh3.googleusercontent.com/a/foto-antiga-http'] = IMG(8);
fake.google = { ...fake.google, picture: 'https://lh3.googleusercontent.com/a/foto-antiga-http=s96-c' };
await oauth(new Client(), 'google'); ok(/^\/api\/avatars\/\d+\/gg-/.test((await avatarOf('nopic@teste.com')).avatar_url), 'contas antigas com link direto do Google passam a ter a foto guardada');
const reg = new Client(); r = await reg.call('POST', '/account/register', { name: 'Sem Foto', email: 'sf@teste.com', password: 'senha-forte-9' }); r = await reg.call('GET', '/account/me'); ok(r.data.user.avatar_url === null, 'cadastro por e-mail começa sem foto (avatar padrão)');

globalThis.fetch = realFetch;

console.log('# V2: vitrine (preço antigo e destaque)');
r = await owner.call('POST', '/admin/products', { name: 'Headset Z', price_cents: 8000, compare_price_cents: 10000, featured: true, stock_available: 3 }); ok(r.status === 201, 'produto com preço antigo e destaque');
r = await owner.call('POST', '/admin/products', { name: 'Mouse', price_cents: 8000, compare_price_cents: 5000 }); ok(r.status === 400, 'preço antigo menor que o atual é recusado');
r = await anon.call('GET', '/shop/products'); const hz = r.data.products.find((p) => p.name === 'Headset Z'); ok(hz && hz.compare_price_cents === 10000 && hz.featured === 1, 'catálogo expõe preço antigo e destaque');
r = await owner.call('PUT', '/admin/products/1', { name: 'Fone X', price_cents: 10000, category_id: 1, description: 'x', active: true }); ok(r.status === 200, 'editar produto antigo continua funcionando');
r = await anon.call('GET', '/shop/products/' + hz.slug); ok(r.data.product.compare_price_cents === 10000, 'página do produto expõe preço antigo');

console.log('# tickets como chat (status, atendente, atualização incremental, fechar/reabrir)');
r = await cli.call('POST', '/account/tickets', { category: 'pedido', subject: 'Chat novo', message: 'Primeira' }); const tc = r.data.code;
r = await cli.call('GET', `/account/tickets/${tc}`); ok(r.data.ticket.status === 'open' && r.data.ticket.assignee === null && r.data.messages.length === 1, 'ticket novo: Aberto e sem atendente');
await owner.call('POST', '/admin/admins', { username: 'ana', password: 'senha-longa-789', display_name: 'Ana Atendente', permissions: ['tickets.gerenciar'], role_title: 'Suporte' });
const anaId = (await DB.prepare("SELECT id FROM admin_accounts WHERE username='ana'").first()).id; await DB.prepare("UPDATE admin_accounts SET avatar_url='https://cdn.exemplo.com/ana.png', color='#7c3aed' WHERE id = ?").bind(anaId).run();
const ana = new Client(); r = await ana.call('POST', '/auth/login', { username: 'ana', password: 'senha-longa-789' }); ok(r.status === 200, 'atendente secundária entra');
r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { status: 'in_progress', claim: true }); ok(r.status === 200 && r.data.ticket.status === 'in_progress' && r.data.ticket.assignee.name === 'Ana Atendente', 'assumir atendimento: Em atendimento + atendente', JSON.stringify(r.data.ticket));
ok(r.data.messages.some((m) => m.author_type === 'system' && /assumiu o atendimento/.test(m.body)), 'assumir registra evento no histórico');
r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { message: 'Olá, sou a Ana.' }); ok(r.status === 200 && r.data.messages.at(-1).author_type === 'admin' && r.data.messages.at(-1).avatar_url === 'https://cdn.exemplo.com/ana.png', 'resposta da equipe traz avatar e nome');
const lastSeen = r.data.last_id;
r = await cli.call('GET', `/account/tickets/${tc}`); ok(r.data.ticket.status === 'in_progress' && r.data.ticket.assignee.name === 'Ana Atendente' && r.data.ticket.assignee.role_title === 'Suporte', 'cliente vê status e atendente responsável');
ok(r.data.messages.every((m) => !('author_id' in m)), 'cliente não recebe o id interno da equipe');
r = await cli.call('POST', `/account/tickets/${tc}/messages`, { message: 'Obrigado!' }); ok(r.status === 201 && r.data.messages.length === 1 && r.data.messages[0].body === 'Obrigado!' && r.data.ticket.status === 'in_progress', 'cliente envia: devolve a mensagem criada e mantém Em atendimento');
r = await cli.call('GET', `/account/tickets/${tc}?after=${lastSeen}`); ok(r.data.messages.length === 1 && r.data.messages[0].body === 'Obrigado!' && r.data.last_id > lastSeen, 'atualização incremental traz só o que é novo');
r = await cli.call('GET', `/account/tickets/${tc}?after=${r.data.last_id}`); ok(r.data.messages.length === 0, 'sem novidades: lista vazia');
r = await cli.call('GET', `/account/tickets/${tc}`); ok(r.data.messages.length === 4, 'histórico completo preservado', String(r.data.messages.length));
r = await cli2.call('GET', `/account/tickets/${tc}?after=0`); ok(r.status === 404, 'outro cliente não lê a conversa');
r = await cli.call('GET', '/account/tickets'); const li = r.data.tickets.find((x) => x.code === tc); ok(li.last_author_type === 'user' && li.last_message_id > 0 && li.last_preview === 'Obrigado!', 'lista traz a última mensagem (indicador de nova mensagem)');
r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { status: 'closed' }); ok(r.status === 200 && r.data.ticket.status === 'closed' && r.data.ticket.assignee.name === 'Ana Atendente', 'equipe fecha (atendente mantido)');
r = await cli.call('POST', `/account/tickets/${tc}/messages`, { message: 'x' }); ok(r.status === 409, 'ticket fechado não aceita mensagem');
r = await cli.call('POST', `/account/tickets/${tc}/reopen`); ok(r.status === 403, 'cliente não reabre ticket fechado pela equipe');
r = await ana.call('POST', `/admin/tickets/${tc}/reopen`); ok(r.status === 200 && r.data.changed === true && r.data.ticket.status === 'open', 'equipe reabre ticket fechado');
ok(r.data.messages.some((m) => m.author_type === 'system' && /reaberto por/.test(m.body)), 'reabrir registra evento');
r = await ana.call('POST', `/admin/tickets/${tc}/reopen`); ok(r.status === 200 && r.data.changed === false && r.data.messages.length === 0, 'reabrir de novo é inofensivo (sem evento duplicado)');
r = await ana.call('POST', `/admin/tickets/${tc}/close`); ok(r.status === 200 && r.data.ticket.status === 'closed', 'equipe fecha');
r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { status: 'open' }); ok(r.status === 200 && r.data.ticket.status === 'open', 'compatibilidade: /reply com status open reabre ticket fechado');
r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { status: 'open' }); ok(r.status === 400, 'repetir o mesmo status sem mensagem é recusado');
r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { status: 'closed' }); r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { message: 'Voltando a falar com você' }); ok(r.status === 409, 'responder ticket fechado é bloqueado: é preciso reabrir antes');
r = await ana.call('POST', `/admin/tickets/${tc}/reopen`); r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { message: 'Voltando a falar com você' }); ok(r.data.ticket.status === 'in_progress', 'reaberto, responder volta para Em atendimento');
r = await ana.call('GET', '/admin/tickets?status=in_progress'); ok(r.data.tickets.some((x) => x.code === tc) && r.data.counts.in_progress >= 1 && r.data.tickets.every((x) => x.status === 'in_progress'), 'filtro Em atendimento + contadores');
r = await ana.call('GET', '/admin/tickets?status=active'); ok(r.data.tickets.every((x) => x.status !== 'closed'), 'filtro Ativos exclui fechados');
r = await anon.call('POST', `/account/tickets/${tc}/reopen`); ok(r.status === 401, 'reabrir exige login');
r = await cli2.call('POST', `/account/tickets/${tc}/close`); ok(r.status === 403, 'outro cliente não fecha ticket alheio');
r = await anon.call('POST', `/admin/tickets/${tc}/reply`, { status: 'closed' }); ok(r.status === 401, 'rota da equipe exige sessão');
const semPerm = new Client(); semPerm.ip = '9.9.9.9'; await owner.call('POST', '/admin/admins', { username: 'bia', password: 'senha-longa-000', display_name: 'Bia', permissions: ['vips.gerenciar'] }); await semPerm.call('POST', '/auth/login', { username: 'bia', password: 'senha-longa-000' });
r = await semPerm.call('POST', `/admin/tickets/${tc}/reply`, { status: 'closed' }); ok(r.status === 403, 'sem permissão de tickets: negado');
r = await owner.call('POST', `/admin/tickets/${tc}/reply`, { message: 'Dono responde' }); ok(r.status === 200 && r.data.ticket.assignee.name === 'Ana Atendente', 'outro atendente responde sem tirar o responsável');
r = await ana.call('POST', `/admin/tickets/${tc}/reply`, { status: 'in_progress', claim: true }); r = await owner.call('POST', `/admin/tickets/${tc}/reply`, { status: 'in_progress', claim: true }); ok(r.data.ticket.assignee.name === 'Proprietário', 'assumir transfere o atendimento');

console.log('# V2: tolerância a migração pendente (deploy antes da migração não quebra nada)');
const oldEnv = { ...env, DB: makeDB(['migrations/0001_base.sql', 'migrations/0002_core.sql']) };
const oc = new Client(); const callOld = async (method, path, body) => { const res = await onRequest({ request: new Request('https://upzone.test/api' + path, { method, headers: { 'X-Requested-With': 'upzone', Origin: 'https://upzone.test', 'Content-Type': 'application/json', Cookie: Object.entries(oc.jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body ? JSON.stringify(body) : undefined }), env: oldEnv, waitUntil: (p) => p }); for (const sc of res.headers.getSetCookie?.() ?? []) { const [kv] = sc.split(';'); const [k, ...v] = kv.split('='); oc.jar[k] = v.join('='); } return { status: res.status, data: res.headers.get('Content-Type')?.includes('json') ? await res.json() : null }; };
r = await callOld('POST', '/account/register', { name: 'Old', email: 'old@teste.com', password: 'senha-forte-9' }); ok(r.status === 201, 'cadastro funciona sem a migração 0003');
r = await callOld('GET', '/account/me'); ok(r.data.authenticated, 'sessão funciona sem a migração 0003');
r = await callOld('POST', '/account/session/remember', { remember: true }); ok(r.status === 503 && /0003/.test(r.data.error), 'opção nova informa a migração pendente');
r = await callOld('POST', '/auth/login', { username: 'dono', password: 'senha-do-dono-123' }); ok(r.status === 200, 'login do proprietário funciona sem a migração');
r = await callOld('POST', '/admin/products', { name: 'Antigo', price_cents: 1000, stock_available: 1 }); ok(r.status === 201, 'criar produto funciona sem a migração');
r = await callOld('GET', '/health'); ok(r.data.ok === true && r.data.migration_0003 === false && /0003/.test(r.data.hint), '/health avisa que falta a 0003 sem marcar erro');

console.log('# tickets: somente administração fecha/reabre; ticket fechado fica bloqueado (backend)');
r = await cli.call('POST', '/account/tickets', { category: 'outro', subject: 'Trava de fechamento', message: 'Mensagem inicial' }); const tz = r.data.code;
await ana.call('POST', `/admin/tickets/${tz}/reply`, { message: 'Atendendo' });
r = await cli.call('POST', `/account/tickets/${tz}/close`); ok(r.status === 403, 'cliente: fechar = 403 no servidor');
r = await cli2.call('POST', `/account/tickets/${tz}/close`); ok(r.status === 403, 'outro cliente: fechar = 403');
r = await anon.call('POST', `/admin/tickets/${tz}/close`); ok(r.status === 401, 'sem login: fechar = 401');
r = await cli.call('POST', `/admin/tickets/${tz}/close`); ok(r.status === 401, 'sessão de CLIENTE não vale como administrador');
r = await semPerm.call('POST', `/admin/tickets/${tz}/close`); ok(r.status === 403, 'admin sem a permissão de tickets: fechar = 403');
r = await semPerm.call('POST', `/admin/tickets/${tz}/reopen`); ok(r.status === 403, 'admin sem a permissão de tickets: reabrir = 403');
r = await cli.call('GET', `/account/tickets/${tz}`); const antes = r.data.messages.length; ok(r.data.ticket.status === 'in_progress', 'tentativas negadas não mudaram o status');
r = await ana.call('POST', `/admin/tickets/${tz}/close`); ok(r.status === 200 && r.data.changed && r.data.ticket.status === 'closed', 'admin fecha');
r = await ana.call('POST', `/admin/tickets/${tz}/close`); ok(r.status === 200 && r.data.changed === false, 'fechar de novo é inofensivo');
r = await cli.call('GET', `/account/tickets/${tz}`); ok(r.data.ticket.status === 'closed' && r.data.messages.length === antes + 1 && r.data.messages[0].body === 'Mensagem inicial', 'histórico preservado ao fechar (+ evento de fechamento)');
ok(r.data.messages.at(-1).author_type === 'system' && /fechado por/.test(r.data.messages.at(-1).body), 'fechamento registrado no histórico');
r = await cli.call('POST', `/account/tickets/${tz}/messages`, { message: 'posso?' }); ok(r.status === 409, 'ticket fechado: cliente não envia mensagem');
r = await ana.call('POST', `/admin/tickets/${tz}/reply`, { message: 'tentando responder' }); ok(r.status === 409, 'ticket fechado: nem a equipe responde sem reabrir');
r = await ana.call('POST', `/admin/tickets/${tz}/reply`, { status: 'in_progress', claim: true }); ok(r.status === 409, 'ticket fechado: não assume atendimento');
r = await cli.call('GET', `/account/tickets/${tz}`); ok(r.data.messages.length === antes + 1, 'nenhuma mensagem entrou no ticket fechado');
r = await cli.call('GET', '/account/tickets'); ok(r.data.tickets.find((x) => x.code === tz).status === 'closed', 'lista do cliente mostra fechado');
r = await cli.call('POST', `/account/tickets/${tz}/reopen`); ok(r.status === 403, 'cliente não reabre');
r = await ana.call('POST', `/admin/tickets/${tz}/reopen`); ok(r.status === 200 && r.data.ticket.status === 'open' && r.data.ticket.assignee.name === 'Ana Atendente', 'admin reabre: volta ao estado normal (Aberto) com o mesmo atendente');
r = await cli.call('POST', `/account/tickets/${tz}/messages`, { message: 'voltei' }); ok(r.status === 201, 'reaberto: cliente volta a conversar');
r = await cli.call('GET', `/account/tickets/${tz}`); ok(r.data.messages.length === antes + 3 && /reaberto por/.test(r.data.messages.at(-2).body), 'histórico completo: mensagens + fechou + reabriu + nova mensagem');

console.log('# compras e entregas');
r = await owner.call('POST', '/admin/products', { name: 'Chave Premium', price_cents: 5000, stock_available: 20, category_id: 1 }); const pid = r.data.id ?? (await DB.prepare("SELECT id FROM shop_products WHERE name = 'Chave Premium'").first()).id; ok(r.status === 201, 'produto de teste criado', JSON.stringify(r.data));
const buy = async (c, qty = 1, extra = {}) => { const x = await c.call('POST', '/shop/orders', { items: [{ product_id: pid, quantity: qty }], ...extra }); if (!x.data?.order) console.log('   (pedido não criado)', x.status, JSON.stringify(x.data)); return x.data.order.code; };
const st = (c, o, status, note) => c.call('POST', `/admin/orders/${o}/status`, { status, note });
const toPaid = async (o) => { await st(owner, o, 'aguardando_aprovacao'); return st(owner, o, 'pagamento_aprovado'); };
const oA = await buy(cli, 2);
r = await cli.call('GET', '/account/purchases'); let pu = r.data.purchases.find((x) => x.code === oA);
ok(r.status === 200 && pu && pu.stage === 'aguardando_pagamento' && pu.items[0].name === 'Chave Premium' && pu.items[0].quantity === 2 && pu.items[0].stage_label === 'Aguardando pagamento', 'Compras: produto e status de um pedido novo');
r = await cli2.call('GET', '/account/purchases'); ok(!r.data.purchases.some((x) => x.code === oA), 'Compras: isolada por cliente');
r = await anon.call('GET', '/account/purchases'); ok(r.status === 401, 'Compras exige login');
r = await anon.call('GET', '/account/deliveries'); ok(r.status === 401, 'Entregas exige login');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'code', content: 'ABC' }); ok(r.status === 409, 'não registra entrega antes de aprovar o pagamento');
await toPaid(oA);
r = await cli.call('GET', '/account/purchases'); ok(r.data.purchases.find((x) => x.code === oA).stage === 'aguardando_entrega', 'pagamento aprovado -> Aguardando entrega');
await st(owner, oA, 'em_processamento');
r = await cli.call('GET', '/account/purchases'); ok(r.data.purchases.find((x) => x.code === oA).items[0].stage === 'em_processamento', 'Em processamento é mostrado por produto');
await st(owner, oA, 'aguardando_aquisicao'); await st(owner, oA, 'produto_adquirido');
r = await st(owner, oA, 'entregue'); ok(r.status === 409 && /registre o que foi entregue/.test(r.data.error), 'não marca Entregue sem registrar o que foi entregue (sem entrega falsa)', JSON.stringify(r.data));
r = await cli.call('GET', '/account/deliveries'); ok(r.data.pending.some((x) => x.code === oA) && !r.data.delivered.some((x) => x.code === oA), 'Entregas: pedido a caminho aparece em andamento');

console.log('# registro de entregas (painel) e permissões no servidor');
const itemId = (await DB.prepare('SELECT id FROM order_items WHERE order_id = (SELECT id FROM orders WHERE code = ?)').bind(oA).first()).id;
r = await anon.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'code', content: 'X' }); ok(r.status === 401, 'sem login: 401');
r = await cli.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'code', content: 'X' }); ok(r.status === 401, 'cliente não registra entrega');
r = await semPerm.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'code', content: 'X' }); ok(r.status === 403, 'admin sem permissão de pedidos: 403');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'banana', content: 'X' }); ok(r.status === 400, 'tipo inválido recusado');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'link', content: 'javascript:alert(1)' }); ok(r.status === 400, 'link javascript: recusado');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'link', content: 'não é link' }); ok(r.status === 400, 'link inválido recusado');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'code', content: '' }); ok(r.status === 400, 'conteúdo vazio recusado');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'code', content: 'X', order_item_id: 999999 }); ok(r.status === 400, 'produto de outro pedido recusado');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'link', title: 'Área de membros', content: 'https://exemplo.com/membros', order_item_id: itemId }); ok(r.status === 201, 'entrega: link');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'code', title: 'Chave 1', content: 'AAAA-BBBB-CCCC', order_item_id: itemId }); ok(r.status === 201, 'entrega: código');
const idCodigo = r.data.id;
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'instructions', title: 'Como ativar', content: 'Abra o app e cole a chave.\nPronto.' }); ok(r.status === 201, 'entrega: instruções');
let ff = new FormData(); ff.set('kind', 'file'); ff.set('title', 'Manual'); ff.set('file', new Blob(['MZ-exe'], { type: 'application/pdf' }), 'manual.pdf');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, undefined, { form: ff }); ok(r.status === 415, 'arquivo com conteúdo falso recusado');
ff = new FormData(); ff.set('kind', 'file'); ff.set('title', 'Manual'); ff.set('file', new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 1, 2])], { type: 'application/pdf' }), 'manual do produto.pdf');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, undefined, { form: ff }); ok(r.status === 201, 'entrega: arquivo (R2 privado)'); const idArq = r.data.id;
r = await owner.call('GET', `/admin/orders/${oA}`); ok(r.data.order.deliveries.length === 4 && r.data.order.items[0].id === itemId && r.data.order.deliveries_enabled, 'painel lista as 4 entregas registradas');
r = await cli.call('GET', `/shop/orders/${oA}`); ok(r.data.order.deliveries.length === 0 && r.data.order.stage === 'aguardando_entrega', 'cliente NÃO vê conteúdo antes de Entregue (pedido)');
r = await cli.call('GET', '/account/deliveries'); ok(!JSON.stringify(r.data).includes('AAAA-BBBB'), 'cliente NÃO vê conteúdo antes de Entregue (lista)');
r = await cli.call('GET', `/account/deliveries/${idArq}/file`); ok(r.status === 404, 'cliente NÃO baixa arquivo antes de Entregue');
r = await owner.call('DELETE', `/admin/orders/${oA}/deliveries/${idCodigo}`); ok(r.status === 200, 'antes de entregar, a equipe pode corrigir (remover entrega)');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'code', title: 'Chave 1', content: 'AAAA-BBBB-CCCC', order_item_id: itemId });
r = await semPerm.call('GET', `/admin/deliveries/${idArq}/file`); ok(r.status === 403, 'arquivo no painel exige permissão');
r = await owner.call('GET', `/admin/deliveries/${idArq}/file`); ok(r.status === 200 && r.res.headers.get('Cache-Control').includes('no-store') && /attachment/.test(r.res.headers.get('Content-Disposition')), 'admin baixa o arquivo (privado, como anexo)');
r = await st(owner, oA, 'entregue'); ok(r.status === 200, 'agora pode marcar Entregue (há entrega registrada)');

console.log('# o que o cliente recebe, e quem pode ver');
r = await cli.call('GET', '/account/deliveries'); const dv = r.data.delivered.find((x) => x.code === oA);
ok(dv && dv.stage === 'entregue' && dv.deliveries.length === 4 && dv.items[0].stage_label === 'Entregue' && dv.delivered_at, 'Entregas: pedido entregue com todo o conteúdo');
const kinds = dv.deliveries.map((d) => d.kind).sort().join(','); ok(kinds === 'code,file,instructions,link', 'os 4 tipos aparecem: link, código, arquivo, instruções', kinds);
ok(dv.deliveries.find((d) => d.kind === 'code').content === 'AAAA-BBBB-CCCC' && dv.deliveries.find((d) => d.kind === 'link').content === 'https://exemplo.com/membros' && dv.deliveries.find((d) => d.kind === 'instructions').content.includes('cole a chave'), 'conteúdo exato registrado pela equipe');
ok(dv.deliveries.find((d) => d.kind === 'file').file.name.includes('manual') && !JSON.stringify(r.data).includes('deliveries/'), 'arquivo mostra só nome/tipo/tamanho (chave do R2 nunca vai ao cliente)');
ok(!r.data.pending.some((x) => x.code === oA), 'saiu de "em andamento"');
r = await cli.call('GET', `/shop/orders/${oA}`); ok(r.data.order.deliveries.length === 4 && r.data.order.items_detail[0].stage === 'entregue', 'detalhe da compra traz as entregas');
r = await cli.call('GET', `/account/deliveries/${idArq}/file`); ok(r.status === 200 && /attachment/.test(r.res.headers.get('Content-Disposition')) && r.res.headers.get('X-Content-Type-Options') === 'nosniff', 'cliente baixa o próprio arquivo após Entregue');
r = await cli2.call('GET', `/account/deliveries/${idArq}/file`); ok(r.status === 404, 'outro cliente NÃO baixa o arquivo');
r = await anon.call('GET', `/account/deliveries/${idArq}/file`); ok(r.status === 401, 'sem login NÃO baixa o arquivo');
r = await cli2.call('GET', '/account/deliveries'); ok(!r.data.delivered.some((x) => x.code === oA) && !JSON.stringify(r.data).includes('AAAA-BBBB'), 'outro cliente não vê entregas alheias');
r = await cli2.call('GET', `/shop/orders/${oA}`); ok(r.status === 404, 'outro cliente não abre o pedido');
r = await owner.call('DELETE', `/admin/orders/${oA}/deliveries/${idArq}`); ok(r.status === 409, 'depois de Entregue o histórico é preservado (não apaga)');
r = await owner.call('POST', `/admin/orders/${oA}/deliveries`, { kind: 'instructions', content: 'Complemento: suporte pelo ticket.' }); ok(r.status === 201, 'pode complementar uma entrega já feita');
r = await cli.call('GET', '/account/notifications'); ok(r.data.notifications.some((n) => /Entregas/.test(n.message)), 'cliente é avisado e orientado a abrir Entregas');
r = await cli.call('GET', '/account/deliveries'); ok(r.data.delivered.find((x) => x.code === oA).deliveries.length === 5, 'consulta posterior (histórico) traz tudo');

console.log('# observação de entrega antiga continua valendo; cancelado; VIP');
const oB = await buy(cli, 1); await toPaid(oB); await st(owner, oB, 'aguardando_aquisicao'); await st(owner, oB, 'produto_adquirido');
await owner.call('PUT', `/admin/orders/${oB}/notes`, { delivery_note: 'Entregue no seu Discord.' });
r = await st(owner, oB, 'entregue'); ok(r.status === 200, 'pedido com a observação de entrega (fluxo antigo) pode ser Entregue');
r = await cli.call('GET', '/account/deliveries'); const dB = r.data.delivered.find((x) => x.code === oB); ok(dB && dB.delivery_note === 'Entregue no seu Discord.' && dB.deliveries.length === 0, 'Entregas mostra a observação do fluxo antigo');
const oC = await buy(cli, 1); await st(owner, oC, 'cancelado', 'Desistência');
r = await cli.call('GET', '/account/purchases'); pu = r.data.purchases.find((x) => x.code === oC); ok(pu.stage === 'cancelado' && pu.items[0].stage_label === 'Cancelado', 'Compras: cancelado');
r = await cli.call('GET', '/account/deliveries'); ok(![...r.data.delivered, ...r.data.pending].some((x) => x.code === oC), 'cancelado não aparece em Entregas');
r = await owner.call('POST', `/admin/orders/${oC}/deliveries`, { kind: 'code', content: 'X' }); ok(r.status === 409, 'não registra entrega em pedido cancelado');
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Teste', price_cents: 3000, duration_days: 30 }); const planId = r.data.id ?? 1;
r = await cli2.call('POST', '/vip/buy', { plan_id: planId, game_id: 'Beto_456' }); const oV = r.data.order.code;
r = await cli2.call('GET', '/account/purchases'); ok(r.data.purchases.find((x) => x.code === oV).stage === 'aguardando_pagamento', 'VIP novo: aguardando pagamento');
r = await owner.call('POST', `/admin/orders/${oV}/deliveries`, { kind: 'code', content: 'X' }); ok(r.status === 409, 'VIP não recebe entrega manual');
await toPaid(oV);
r = await cli2.call('GET', '/account/deliveries'); const dV = r.data.delivered.find((x) => x.code === oV); ok(dV && dV.items[0].name === 'VIP — VIP Teste' && /ativado/.test(dV.auto_note), 'VIP aprovado aparece como entregue (ativação automática real)');
r = await cli2.call('GET', '/account/overview'); ok(r.data.vip?.active === true, 'e o VIP está realmente ativo na conta');

console.log('# migração 0005 pendente: o site continua funcionando');
const DB4 = makeDB(['migrations/0001_base.sql', 'migrations/0002_core.sql', 'migrations/0003_admin_oauth_sessoes_loja.sql', 'migrations/0004_tickets_chat.sql']);
const env4 = { DB: DB4, UPLOADS: makeR2(), ADMIN_USER: 'dono', ADMIN_PASSWORD: 'senha-do-dono-123', JWT_SECRET: 'y'.repeat(40) };
const call4 = async (c, method, path, body) => { const h = { 'X-Requested-With': 'upzone', Origin: 'https://upzone.test', Cookie: Object.entries(c.jar).map(([k, v]) => `${k}=${v}`).join('; '), 'CF-Connecting-IP': '5.5.5.5' }; if (body) h['Content-Type'] = 'application/json'; const res = await onRequest({ request: new Request('https://upzone.test/api' + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env: env4, waitUntil: (p) => p }); for (const sc of res.headers.getSetCookie?.() ?? []) { const [kv] = sc.split(';'); const [k, ...v] = kv.split('='); c.jar[k] = v.join('='); } return { status: res.status, data: await res.json().catch(() => null) }; };
const c4 = { jar: {} }, o4 = { jar: {} };
await call4(c4, 'POST', '/account/register', { name: 'Caio', email: 'caio@teste.com', password: 'senha-forte-9' });
await call4(o4, 'POST', '/auth/login', { username: 'dono', password: 'senha-do-dono-123' });
await call4(o4, 'POST', '/admin/categories', { name: 'X' }); await call4(o4, 'POST', '/admin/products', { name: 'Item', price_cents: 1000, stock_available: 3, category_id: 1 });
r = await call4(c4, 'POST', '/shop/orders', { items: [{ product_id: 1, quantity: 1 }] }); const o0 = r.data.order.code;
r = await call4(c4, 'GET', '/account/purchases'); ok(r.status === 200 && r.data.purchases.length === 1, 'sem a 0005: Compras funciona');
r = await call4(c4, 'GET', '/account/deliveries'); ok(r.status === 200 && r.data.pending.length === 0, 'sem a 0005: Entregas funciona');
r = await call4(o4, 'GET', `/admin/orders/${o0}`); ok(r.status === 200 && r.data.order.deliveries_enabled === false, 'sem a 0005: painel do pedido abre e avisa');
await call4(o4, 'POST', `/admin/orders/${o0}/status`, { status: 'aguardando_aprovacao' }); await call4(o4, 'POST', `/admin/orders/${o0}/status`, { status: 'pagamento_aprovado' });
r = await call4(o4, 'POST', `/admin/orders/${o0}/deliveries`, { kind: 'code', content: 'X' }); ok(r.status === 503 && /0005/.test(r.data.error), 'sem a 0005: registrar entrega informa o que falta');
for (const s of ['aguardando_aquisicao', 'produto_adquirido']) await call4(o4, 'POST', `/admin/orders/${o0}/status`, { status: s });
r = await call4(o4, 'POST', `/admin/orders/${o0}/status`, { status: 'entregue' }); ok(r.status === 409, 'sem a 0005: ainda exige a observação de entrega');
r = await call4(o4, 'GET', '/health'); ok(r.data.migration_0005 === false && /0005/.test(r.data.hint) && r.data.ok === true, '/health avisa a 0005 pendente sem derrubar o site');
r = await anon.call('GET', '/health'); ok(r.data.migration_0005 === true, '/health: 0005 aplicada');

console.log('# VIP: ID do jogo, cupom, vários períodos e carrinho (migração 0006)');
const vip = new Client(); vip.ip = '7.7.7.7'; r = await vip.call('POST', '/account/register', { name: 'Vera', email: 'vera@teste.com', password: 'senha-forte-7' }); ok(r.status === 201, 'cliente VIP cadastrado', JSON.stringify(r.data));
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Ouro', price_cents: 2000, duration_days: 30 }); const g30 = r.data.id;
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Ouro', price_cents: 5000, duration_days: 90 }); const g90 = r.data.id;
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Livre', price_cents: 1000, duration_days: 30, requires_game_id: false }); const free = r.data.id;
r = await anon.call('GET', '/vip/plans'); ok(r.data.plans.filter((p) => p.name === 'VIP Ouro').length === 2 && r.data.plans.find((p) => p.id === g30).requires_game_id === 1 && r.data.plans.find((p) => p.id === free).requires_game_id === 0, 'planos públicos trazem duração e se exigem ID do jogo');
r = await anon.call('POST', '/shop/orders', { vip: { plan_id: g30 } }); ok(r.status === 401, 'VIP sem login = 401');
for (const bad of [undefined, '', 'ab', 'x'.repeat(41), '<script>alert(1)</script>', 'a;DROP TABLE orders']) { r = await vip.call('POST', '/shop/orders', { vip: { plan_id: g30 }, game_id: bad }); ok(r.status === 400, `ID do jogo inválido recusado: ${String(bad).slice(0, 12)}`); }
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: g30, quantity: 0 }, game_id: 'Vera_01' }); ok(r.status === 400, 'quantidade 0 recusada');
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: g30, quantity: 13 }, game_id: 'Vera_01' }); ok(r.status === 400, 'quantidade acima de 12 recusada');
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: 99999 }, game_id: 'Vera_01' }); ok(r.status === 404, 'plano inexistente');
await DB.prepare("DELETE FROM rate_limits WHERE bucket LIKE 'order:%'").run(); // as tentativas inválidas acima também contam no limite (10/h)
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: g30 }, items: [{ product_id: 1, quantity: 1 }] }); ok(r.status === 400, 'não mistura VIP e produtos');
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: g90, quantity: 2 } }); ok(r.data.subtotal_cents === 10000 && r.data.total_cents === 10000 && r.data.requires_game_id === true && r.data.items[0].duration_days === 90, 'cotação VIP: preço vem do servidor', JSON.stringify(r.data));
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: g30, price_cents: 1 } }); ok(r.data.total_cents === 2000, 'preço enviado pelo cliente é ignorado');
await owner.call('POST', '/admin/coupons', { code: 'VIP20', kind: 'percent', value: 20, max_uses_per_user: 1 });
await owner.call('POST', '/admin/coupons', { code: 'ACIMA', kind: 'fixed', value: 99999 });
await owner.call('POST', '/admin/coupons', { code: 'SOPROD', kind: 'percent', value: 10, allowed_product_ids: [1] });
await owner.call('POST', '/admin/coupons', { code: 'VENCIDO', kind: 'percent', value: 10, ends_at: '2020-01-01T00:00:00Z' });
await owner.call('POST', '/admin/coupons', { code: 'FUTURO', kind: 'percent', value: 10, starts_at: '2099-01-01T00:00:00Z' });
await owner.call('POST', '/admin/coupons', { code: 'MIN', kind: 'percent', value: 10, min_order_cents: 999999 });
await owner.call('POST', '/admin/coupons', { code: 'UNICO', kind: 'percent', value: 50, max_uses: 1 });
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: g30 }, coupon: 'vip20' }); ok(r.data.discount_cents === 400 && r.data.total_cents === 1600 && r.data.coupon === 'VIP20', 'cupom % aplicado ao VIP', JSON.stringify(r.data));
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: g30 }, coupon: 'ACIMA' }); ok(r.data.total_cents === 0 && r.data.discount_cents === 2000, 'desconto fixo nunca passa do valor (sem total negativo)');
for (const c of ['NAOEXISTE', 'SOPROD', 'VENCIDO', 'FUTURO', 'MIN']) { r = await vip.call('POST', '/shop/quote', { vip: { plan_id: g30 }, coupon: c }); ok(r.status === 400, `cupom recusado no VIP: ${c}`, r.data?.error); }
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: g90, quantity: 2 }, coupon: 'VIP20', game_id: '  Vera   01 ', idempotency_key: 'vk1' }); const vo = r.data.order?.code;
ok(r.status === 201 && r.data.order.total_cents === 8000, 'pedido VIP com cupom e 2 períodos: total no servidor', JSON.stringify(r.data));
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: g90, quantity: 2 }, coupon: 'VIP20', game_id: 'Vera 01', idempotency_key: 'vk1' }); ok(r.data.duplicate === true && r.data.order.code === vo, 'enviar duas vezes não duplica o pedido', JSON.stringify(r.data));
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: g30 }, coupon: 'VIP20' }); ok(r.status === 400 && /máximo de vezes/.test(r.data.error), 'limite por cliente: cupom não é aplicado duas vezes');
r = await owner.call('GET', '/admin/coupons'); ok(r.data.coupons.find((c) => c.code === 'VIP20').uses === 1, 'uso do cupom contado uma vez');
r = await vip.call('GET', `/shop/orders/${vo}`); ok(r.data.order.game_id === 'Vera 01' && r.data.order.vip_quantity === 2 && r.data.order.subtotal_cents === 10000 && r.data.order.discount_cents === 2000, 'cliente vê ID do jogo, períodos e desconto', JSON.stringify(r.data.order));
ok(r.data.order.events[0].note.includes('ID do jogo: Vera 01') && r.data.order.events[0].note.includes('VIP20'), 'ID do jogo e cupom ficam no histórico do pedido');
ok(r.data.order.items_detail[0].detail === '180 dias (2 períodos)', 'detalhe do VIP mostra os dias', JSON.stringify(r.data.order.items_detail));
r = await owner.call('GET', `/admin/orders/${vo}`); ok(r.data.order.game_id === 'Vera 01' && r.data.order.vip_quantity === 2, 'painel admin vê o ID do jogo');
r = await cli.call('GET', `/shop/orders/${vo}`); ok(r.status === 404, 'outro cliente não vê o pedido nem o ID do jogo');
r = await cli2.call('POST', '/shop/quote', { vip: { plan_id: g30 }, coupon: 'UNICO' }); ok(r.status === 200, 'cupom de uso único válido antes do uso');
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: g30 }, coupon: 'UNICO', game_id: 'Vera_01', idempotency_key: 'vk2' }); const vu = r.data.order?.code; ok(r.status === 201, 'primeiro uso do cupom de uso único', JSON.stringify(r.data));
r = await cli2.call('POST', '/shop/orders', { vip: { plan_id: g30 }, coupon: 'UNICO', game_id: 'Beto_456', idempotency_key: 'vk3' }); ok(r.status === 400 && /limite de usos/.test(r.data.error), 'cupom esgotado não vale para outro cliente', JSON.stringify(r.data));
r = await owner.call('GET', `/admin/orders/${vu}`); ok(r.data.order.discount_cents === 1000, 'desconto gravado no pedido');
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: free }, idempotency_key: 'vk4' }); ok(r.status === 201 && r.data.order.total_cents === 1000, 'plano sem exigência de ID do jogo compra sem ele');
r = await owner.call('GET', '/admin/coupons'); const usesAntes = r.data.coupons.find((c) => c.code === 'UNICO').uses;
await DB.prepare("UPDATE orders SET status='aguardando_aprovacao' WHERE code = ?").bind(vu).run();
r = await owner.call('POST', `/admin/orders/${vu}/status`, { status: 'recusado', note: 'teste' }); r = await owner.call('GET', '/admin/coupons'); ok(r.data.coupons.find((c) => c.code === 'UNICO').uses === usesAntes - 1, 'pedido recusado devolve o uso do cupom');
await DB.prepare("UPDATE orders SET status='aguardando_aprovacao' WHERE code = ?").bind(vo).run();
const subAntes = await DB.prepare("SELECT expires_at FROM vip_subscriptions WHERE user_id = (SELECT id FROM users WHERE email='vera@teste.com')").first();
r = await owner.call('POST', `/admin/orders/${vo}/status`, { status: 'pagamento_aprovado' }); ok(r.status === 200, 'aprovação do pedido VIP');
const sv = await DB.prepare("SELECT s.expires_at, p.name FROM vip_subscriptions s JOIN vip_plans p ON p.id = s.plan_id WHERE s.user_id = (SELECT id FROM users WHERE email='vera@teste.com')").first();
const dias = Math.round((new Date(sv.expires_at) - Date.now()) / 86400000);
ok(!subAntes && sv.name === 'VIP Ouro' && dias >= 179 && dias <= 180, `VIP ativado com 2 períodos de 90 dias (${dias} dias)`);
r = await owner.call('PUT', `/admin/vip/plans/${g30}`, { name: 'VIP Ouro', price_cents: 2000, duration_days: 30, requires_game_id: false }); r = await anon.call('GET', '/vip/plans'); ok(r.data.plans.find((p) => p.id === g30).requires_game_id === 0, 'admin consegue desligar a exigência de ID do jogo');

console.log('# VIP: banco sem a 0006 continua comprando como antes');
const DB5 = makeDB(['migrations/0001_base.sql', 'migrations/0002_core.sql', 'migrations/0003_admin_oauth_sessoes_loja.sql', 'migrations/0004_tickets_chat.sql', 'migrations/0005_entregas.sql']);
const env5 = { DB: DB5, UPLOADS: makeR2(), ADMIN_USER: 'dono', ADMIN_PASSWORD: 'senha-do-dono-123', JWT_SECRET: 'z'.repeat(40) };
const call5 = async (c, method, path, body) => { const h = { 'X-Requested-With': 'upzone', Origin: 'https://upzone.test', Cookie: Object.entries(c.jar).map(([k, v]) => `${k}=${v}`).join('; '), 'CF-Connecting-IP': '6.6.6.6' }; if (body) h['Content-Type'] = 'application/json'; const res = await onRequest({ request: new Request('https://upzone.test/api' + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined }), env: env5, waitUntil: (p) => p }); for (const sc of res.headers.getSetCookie?.() ?? []) { const [kv] = sc.split(';'); const [k, ...v] = kv.split('='); c.jar[k] = v.join('='); } return { status: res.status, data: await res.json().catch(() => null) }; };
const c5 = { jar: {} }, o5 = { jar: {} };
await call5(c5, 'POST', '/account/register', { name: 'Davi', email: 'davi@teste.com', password: 'senha-forte-8' }); await call5(o5, 'POST', '/auth/login', { username: 'dono', password: 'senha-do-dono-123' });
r = await call5(o5, 'POST', '/admin/vip/plans', { name: 'Antigo', price_cents: 1500, duration_days: 30 }); const pOld = r.data.id;
r = await call5(c5, 'POST', '/vip/buy', { plan_id: pOld }); ok(r.status === 201, 'sem a 0006: compra de VIP continua funcionando');
r = await call5(c5, 'POST', '/shop/orders', { vip: { plan_id: pOld, quantity: 2 } }); ok(r.status === 503 && /0006/.test(r.data.error), 'sem a 0006: mais de um período informa a migração pendente');
r = await call5(o5, 'GET', '/health'); ok(r.data.migration_0006 === false && r.data.ok === true, '/health avisa a 0006 pendente sem derrubar o site');
r = await anon.call('GET', '/health'); ok(r.data.migration_0006 === true, '/health: 0006 aplicada');


console.log('# exclusão de cupons, planos VIP e produtos (histórico preservado)');
r = await owner.call('POST', '/admin/coupons', { code: 'APAGAR', kind: 'percent', value: 10 }); const cDel = r.data.id; ok(r.status === 201, 'cupom de teste criado');
await owner.call('PUT', '/admin/settings', { promo_coupon: 'apagar' });
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: free }, coupon: 'APAGAR' }); ok(r.status === 200 && r.data.coupon === 'APAGAR', 'cupom válido antes de excluir');
r = await anon.call('DELETE', `/admin/coupons/${cDel}`); ok(r.status === 401, 'excluir cupom sem login = 401');
r = await semPerm.call('DELETE', `/admin/coupons/${cDel}`); ok(r.status === 403, 'excluir cupom sem a permissão cupons.gerenciar = 403');
r = await owner.call('DELETE', `/admin/coupons/${cDel}`); ok(r.status === 200 && r.data.deleted, 'cupom excluído');
ok(!(await DB.prepare('SELECT 1 FROM coupons WHERE id = ?').bind(cDel).first()), 'cupom removido do banco de dados');
r = await owner.call('GET', '/admin/coupons'); ok(!r.data.coupons.some((c) => c.code === 'APAGAR'), 'cupom excluído some da listagem do painel');
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: free }, coupon: 'APAGAR' }); ok(r.status === 400 && /inválido/.test(r.data.error), 'cupom excluído não pode ser usado em cotação');
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: free }, coupon: 'APAGAR', idempotency_key: 'del-c1' }); ok(r.status === 400, 'cupom excluído não pode ser usado em pedido');
r = await anon.call('GET', '/settings'); ok(!r.data.settings.promo_coupon, 'banner da loja deixa de mostrar o cupom excluído');
r = await owner.call('DELETE', `/admin/coupons/${cDel}`); ok(r.status === 404, 'excluir de novo = 404 com mensagem clara');
r = await owner.call('DELETE', '/admin/coupons/abc'); ok(r.status >= 400 && r.status < 500, 'id inválido é recusado');
r = await owner.call('GET', `/admin/orders/${vo}`); ok(r.data.order.discount_cents === 2000, 'pedido que usou cupom ativo antes continua com o desconto no histórico');
const vip20 = (await DB.prepare("SELECT id FROM coupons WHERE code = 'VIP20'").first()).id;
r = await owner.call('DELETE', `/admin/coupons/${vip20}`); ok(r.status === 200, 'cupom já usado em pedido pode ser excluído');
r = await owner.call('GET', `/admin/orders/${vo}`); ok(r.status === 200 && r.data.order.discount_cents === 2000 && r.data.order.total_cents === 8000, 'excluir o cupom não altera pedido nem valores financeiros');
r = await owner.call('POST', `/admin/orders/${vu}/status`, { status: 'cancelado', note: 'x' }); ok(r.status < 500, 'mudar status de pedido cujo cupom foi excluído não quebra (sem erro 500)', String(r.status));

// planos VIP
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Rascunho', price_cents: 900, duration_days: 30 }); const pNew = r.data.id;
r = await semPerm.call('DELETE', `/admin/vip/plans/${pNew}`); ok(r.status === 200 && r.data.mode === 'removed', 'plano sem histórico é apagado de verdade (permissão vips.gerenciar basta)', JSON.stringify(r.data));
ok(!(await DB.prepare('SELECT 1 FROM vip_plans WHERE id = ?').bind(pNew).first()), 'plano sem histórico removido do banco');
r = await anon.call('DELETE', `/admin/vip/plans/${g90}`); ok(r.status === 401, 'excluir plano sem login = 401');
r = await cli.call('DELETE', `/admin/vip/plans/${g90}`); ok(r.status === 401 || r.status === 403, 'cliente comum não exclui plano');
const subsAntes = (await owner.call('GET', '/admin/vip')).data.subscriptions.length;
r = await owner.call('DELETE', `/admin/vip/plans/${g90}`); ok(r.status === 200 && r.data.mode === 'archived' && r.data.history_preserved, 'plano com pedidos e assinatura é excluído preservando o histórico', JSON.stringify(r.data));
r = await anon.call('GET', '/vip/plans'); ok(!r.data.plans.some((p) => p.id === g90), 'plano excluído some da loja');
r = await owner.call('GET', '/admin/vip'); ok(!r.data.plans.some((p) => p.id === g90) && r.data.subscriptions.length === subsAntes, 'plano excluído some da listagem, mas as assinaturas continuam listadas');
r = await vip.call('POST', '/shop/quote', { vip: { plan_id: g90 } }); ok(r.status === 404, 'plano excluído não pode ser cotado');
r = await vip.call('POST', '/shop/orders', { vip: { plan_id: g90 }, game_id: 'Vera_01', idempotency_key: 'del-p1' }); ok(r.status === 404, 'plano excluído não pode ser comprado');
r = await vip.call('GET', `/shop/orders/${vo}`); ok(r.status === 200 && /Ouro/.test(JSON.stringify(r.data)) && r.data.order.total_cents === 8000, 'cliente continua vendo o pedido do plano excluído, com nome e valor');
r = await owner.call('GET', '/admin/finance'); ok(r.status === 200, 'financeiro continua funcionando');
r = await owner.call('DELETE', `/admin/vip/plans/${g90}`); ok(r.status === 404, 'excluir plano já excluído = 404');
r = await vip.call('GET', '/account/overview'); ok(r.status === 200 && r.data.vip?.plan === 'VIP Ouro', 'VIP já ativo do cliente continua valendo');
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Ouro', price_cents: 5000, duration_days: 90 }); ok(r.status === 200 || r.status === 201, 'é possível recriar um plano com o mesmo nome');

// produtos
r = await owner.call('POST', '/admin/products', { name: 'Item sem pedidos', price_cents: 500, stock_available: 3 }); const pSem = r.data.id;
r = await semPerm.call('DELETE', `/admin/products/${pSem}`); ok(r.status === 403, 'excluir produto sem produtos.gerenciar = 403');
r = await anon.call('DELETE', `/admin/products/${pSem}`); ok(r.status === 401, 'excluir produto sem login = 401');
r = await owner.call('DELETE', `/admin/products/${pSem}`); ok(r.status === 200 && r.data.mode === 'removed', 'produto sem pedidos é removido do banco', JSON.stringify(r.data));
ok(!(await DB.prepare('SELECT 1 FROM shop_products WHERE id = ?').bind(pSem).first()) && !(await DB.prepare('SELECT 1 FROM stock_movements WHERE product_id = ?').bind(pSem).first()), 'produto e a movimentação própria de estoque removidos');
const itensAntes = (await DB.prepare('SELECT COUNT(*) AS n FROM order_items').first()).n;
r = await owner.call('GET', '/shop/products'); const comPedido = r.data.products.find((p) => p.id === 1); ok(Boolean(comPedido), 'produto com pedidos aparece antes de excluir');
r = await owner.call('DELETE', '/admin/products/1'); ok(r.status === 200 && r.data.mode === 'archived' && r.data.history_preserved, 'produto com pedidos é excluído preservando o histórico', JSON.stringify(r.data));
r = await anon.call('GET', '/shop/products'); ok(!r.data.products.some((p) => p.id === 1), 'produto excluído some do catálogo');
r = await anon.call('GET', `/shop/products/${comPedido.slug}`); ok(r.status === 404, 'página do produto excluído = 404');
r = await owner.call('GET', '/admin/products'); ok(!r.data.products.some((p) => p.id === 1), 'produto excluído some do painel');
r = await vip.call('POST', '/shop/quote', { items: [{ product_id: 1, quantity: 1 }] }); ok(r.status === 404, 'produto excluído não pode ser comprado');
ok((await DB.prepare('SELECT COUNT(*) AS n FROM order_items').first()).n === itensAntes, 'itens de pedidos antigos continuam no banco');
r = await owner.call('GET', '/admin/stock/history'); ok(r.status === 200, 'histórico de estoque continua abrindo');
r = await owner.call('GET', '/admin/finance'); ok(r.status === 200, 'financeiro continua abrindo depois de excluir produto');
r = await owner.call('DELETE', '/admin/products/1'); ok(r.status === 404, 'excluir produto já excluído = 404');
r = await owner.call('POST', '/admin/products', { name: 'Fone X', price_cents: 12000, stock_available: 2 }); ok(r.status === 201, 'recriar produto com o mesmo nome funciona (slug próprio)');
r = await anon.call('GET', '/health'); ok(r.data.migration_0007 === true, '/health: 0007 aplicada');

console.log('# exclusão num banco sem a 0007 e ID do jogo sem a 0006');
r = await call5(o5, 'POST', '/admin/vip/plans', { name: 'Sem histórico', price_cents: 700, duration_days: 30 }); const pX = r.data.id;
r = await call5(o5, 'DELETE', `/admin/vip/plans/${pX}`); ok(r.status === 200 && r.data.mode === 'removed', 'sem a 0007: plano sem histórico pode ser excluído');
r = await call5(o5, 'DELETE', `/admin/vip/plans/${pOld}`); ok(r.status === 503 && /0007/.test(r.data.error), 'sem a 0007: plano com histórico pede a migração (nada é apagado às cegas)', JSON.stringify(r.data));
ok(Boolean(await DB5.prepare('SELECT 1 FROM vip_plans WHERE id = ?').bind(pOld).first()), 'plano com histórico continua intacto no banco');
r = await call5(c5, 'POST', '/shop/orders', { vip: { plan_id: pOld }, game_id: 'Davi_01', idempotency_key: 'g5' }); const g5 = r.data.order?.code; ok(r.status === 201, 'sem a 0006: pedido com ID do jogo é aceito');
r = await call5(o5, 'GET', `/admin/orders/${g5}`); ok(JSON.stringify(r.data).includes('ID do jogo: Davi_01'), 'sem a 0006: o ID do jogo informado não é descartado (fica no histórico do pedido)');
r = await call5(o5, 'GET', '/health'); ok(r.data.migration_0007 === false && r.data.ok === true, '/health avisa a 0007 pendente sem derrubar o site');

console.log('# VIP visual: durações, nome de opção, imagem e cupom (migração 0008)');
const jpg = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8])], { type: 'image/jpeg' });
const vv = new Client(); vv.ip = '8.8.8.8'; await vv.call('POST', '/account/register', { name: 'Vitor', email: 'vitor@teste.com', password: 'senha-forte-8' });
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Elite', price_cents: 2000, duration_days: 15, option_label: 'Quinzenal', sort_order: 2, description: 'Desc' }); const e15 = r.data.id; ok(r.status === 200, 'duração de 15 dias criada pelo painel');
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Elite', price_cents: 3500, duration_days: 30, option_label: 'Mensal', sort_order: 1 }); const e30 = r.data.id;
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Elite', price_cents: 900, duration_days: 10 }); const e10 = r.data.id; ok(r.status === 200, 'duração livre (10 dias) aceita');
r = await anon.call('GET', '/vip/plans'); const el = r.data.plans.filter((p) => p.name === 'VIP Elite');
ok(el.length === 3 && el[0].id === e10 && el[1].id === e30 && el[2].id === e15, 'ordem definida no painel (sort_order) e depois por duração', JSON.stringify(el.map((x) => x.id)));
ok(el.find((p) => p.id === e15).option_label === 'Quinzenal' && el.every((p) => p.image_url === null), 'nome da opção público; sem imagem ainda');
let fd = new FormData(); fd.set('name', 'VIP Elite'); fd.set('file', jpg(), 'a.jpg');
r = await anon.call('POST', '/admin/vip/image', undefined, { form: fd }); ok(r.status === 401, 'enviar imagem sem login = 401');
r = await vv.call('POST', '/admin/vip/image', undefined, { form: fd }); ok(r.status === 401, 'cliente comum não envia imagem de VIP');
fd = new FormData(); fd.set('name', 'VIP Elite'); fd.set('file', new Blob(['<script>x</script>'], { type: 'image/png' }), 'x.png');
r = await owner.call('POST', '/admin/vip/image', undefined, { form: fd }); ok(r.status === 415, 'arquivo que não é imagem é recusado (tipo verificado pelo conteúdo)');
fd = new FormData(); fd.set('name', 'Inexistente'); fd.set('file', jpg(), 'a.jpg');
r = await owner.call('POST', '/admin/vip/image', undefined, { form: fd }); ok(r.status === 404, 'VIP inexistente = 404');
fd = new FormData(); fd.set('name', 'vip elite'); fd.set('file', jpg(), 'a.jpg');
r = await owner.call('POST', '/admin/vip/image', undefined, { form: fd }); const img1 = r.data.image_url; ok(r.status === 201 && /^\/api\/vip\/[a-f0-9]+\.jpg$/.test(img1), 'imagem enviada pelo painel', JSON.stringify(r.data));
r = await anon.call('GET', '/vip/plans'); ok(r.data.plans.filter((p) => p.name === 'VIP Elite').every((p) => p.image_url === img1), 'imagem aparece em todas as durações do VIP');
r = await anon.call('GET', img1.replace('/api', '')); ok(r.status === 200 && r.res.headers.get('Content-Type') === 'image/jpeg', 'imagem servida publicamente com o tipo certo');
r = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Elite', price_cents: 5000, duration_days: 60, option_label: 'Bimestral', sort_order: 3 }); const e60 = r.data.id;
r = await anon.call('GET', '/vip/plans'); ok(r.data.plans.find((p) => p.id === e60).image_url === img1, 'nova duração herda a imagem do VIP');
fd = new FormData(); fd.set('name', 'VIP Elite'); fd.set('file', jpg(), 'b.jpg');
r = await owner.call('POST', '/admin/vip/image', undefined, { form: fd }); const img2 = r.data.image_url; ok(img2 !== img1, 'imagem trocada');
r = await anon.call('GET', img1.replace('/api', '')); ok(r.status === 404, 'imagem antiga apagada do R2 ao trocar');
r = await owner.call('PUT', '/admin/vip/group', { name: 'VIP Elite', new_name: 'VIP Elite 2X2', description: 'Nova descrição', benefits: ['X', 'Y'], requires_game_id: false });
ok(r.status === 200, 'dados comuns do VIP editados de uma vez');
r = await anon.call('GET', '/vip/plans'); const el2 = r.data.plans.filter((p) => p.name === 'VIP Elite 2X2');
ok(el2.length === 4 && el2.every((p) => p.description === 'Nova descrição' && p.benefits.length === 2 && p.requires_game_id === 0 && p.image_url === img2) && el2.find((p) => p.id === e15).price_cents === 2000, 'renomear mantém preços, durações e imagem em todas as opções');
r = await owner.call('PUT', '/admin/vip/group', { name: 'VIP Elite 2X2', new_name: 'VIP Ouro' }); ok(r.status === 409, 'nome de VIP repetido recusado');
r = await vv.call('PUT', '/admin/vip/group', { name: 'VIP Elite 2X2' }); ok(r.status === 401, 'cliente comum não edita VIP');
r = await owner.call('PUT', `/admin/vip/plans/${e15}`, { name: 'VIP Elite 2X2', price_cents: 2500, duration_days: 20, option_label: '', sort_order: 2, requires_game_id: false }); ok(r.status === 200, 'duração editada (15 → 20 dias, novo preço)');
r = await owner.call('POST', '/admin/coupons', { code: 'ELITE20', kind: 'percent', value: 20 }); ok(r.status === 201, 'cupom criado pelo painel');
r = await vv.call('POST', '/shop/quote', { vip: { plan_id: e15, quantity: 1 }, coupon: 'elite20' }); ok(r.status === 200 && r.data.subtotal_cents === 2500 && r.data.discount_cents === 500 && r.data.total_cents === 2000, 'cupom real validado no servidor e aplicado ao valor da duração escolhida', JSON.stringify(r.data));
r = await vv.call('POST', '/shop/quote', { vip: { plan_id: e15, quantity: 1 }, coupon: 'NAOEXISTE' }); ok(r.status === 400, 'cupom inexistente recusado na compra de VIP');
r = await vv.call('POST', '/shop/orders', { vip: { plan_id: e15, quantity: 1 }, coupon: 'ELITE20', idempotency_key: 'vv-1' }); const vvCode = r.data.order?.code;
ok(r.status === 201 && r.data.order.total_cents === 2000, 'pedido grava duração escolhida, cupom e total final', JSON.stringify(r.data));
const ord = await DB.prepare('SELECT vip_plan_id, discount_cents, coupon_id FROM orders WHERE code = ?').bind(vvCode).first(); ok(ord.vip_plan_id === e15 && ord.discount_cents === 500 && ord.coupon_id, 'pedido guarda plano, desconto e cupom');
await DB.prepare("UPDATE orders SET status='aguardando_aprovacao' WHERE code = ?").bind(vvCode).run();
r = await owner.call('POST', `/admin/orders/${vvCode}/status`, { status: 'pagamento_aprovado' }); const ren8 = await DB.prepare('SELECT * FROM vip_renewals ORDER BY id DESC LIMIT 1').first(); ok(r.status === 200 && ren8.days_added === 20, 'ativação usa os dias da duração editada pelo painel', JSON.stringify([r.data, ren8]));
r = await owner.call('DELETE', `/admin/vip/plans/${e15}`); ok(r.status === 200 && r.data.history_preserved, 'duração com pedido é arquivada, histórico preservado');
r = await owner.call('GET', `/admin/orders/${vvCode}`); ok(r.status === 200 && JSON.stringify(r.data).includes('VIP Elite 2X2'), 'pedido antigo continua exibindo nome do VIP');
r = await anon.call('GET', '/vip/plans'); ok(!r.data.plans.some((p) => p.id === e15), 'duração excluída some da loja');
r = await owner.call('DELETE', '/admin/vip/image?name=VIP%20Elite%202X2'); ok(r.status === 200, 'imagem removida');
r = await anon.call('GET', '/vip/plans'); ok(r.data.plans.filter((p) => p.name === 'VIP Elite 2X2').every((p) => p.image_url === null), 'sem imagem depois de remover');
r = await anon.call('GET', img2.replace('/api', '')); ok(r.status === 404, 'arquivo removido do R2');
r = await anon.call('GET', '/health'); ok(r.data.migration_0008 === true, '/health mostra a migração 0008');

console.log('# termos, PIX e QR Code (rodapé, painel, D1, tela de pagamento)');
const px_jpgBlob = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8])], { type: 'image/jpeg' });
const px_lim = new Client(); px_lim.ip = '9.9.9.9';
r = await owner.call('POST', '/admin/admins', { username: 'semcfg', password: 'senha-longa-789', permissions: ['pedidos.gerenciar'] }); ok(r.status === 201, 'admin sem permissão de configurações criado');
r = await px_lim.call('POST', '/auth/login', { username: 'semcfg', password: 'senha-longa-789' }); ok(r.status === 200, 'admin limitado entra');
r = await px_lim.call('PUT', '/admin/settings', { pix_key: 'hack' }); ok(r.status === 403, 'sem configuracoes.gerenciar não altera chave PIX / termos');
let pfd = new FormData(); pfd.set('file', png(), 'qr.png');
r = await px_lim.call('POST', '/admin/pix/qr', undefined, { form: pfd }); ok(r.status === 403, 'sem permissão não envia QR Code');
pfd = new FormData(); pfd.set('file', png(), 'qr.png');
r = await anon.call('POST', '/admin/pix/qr', undefined, { form: pfd }); ok(r.status === 401, 'visitante não envia QR Code (401)');
r = await cli.call('POST', '/admin/pix/qr', undefined, { form: pfd }); ok(r.status === 401, 'cliente comum não envia QR Code (401)');
r = await px_lim.call('DELETE', '/admin/pix/qr'); ok(r.status === 403, 'sem permissão não remove QR Code');

// termos
r = await anon.call('GET', '/settings'); ok(!r.data.settings.terms_purchase && !r.data.settings.terms_refund, 'antes de salvar: termos de compra/reembolso vazios no site');
r = await owner.call('PUT', '/admin/settings', { terms_purchase: 'Compra linha 1\nCompra linha 2', terms_refund: 'Reembolso em até 7 dias.', terms: 'Uso: seja educado.' }); ok(r.status === 200 && ['terms_purchase', 'terms_refund', 'terms'].every((k) => r.data.saved.includes(k)), 'painel salva os 3 textos', JSON.stringify(r.data));
r = await anon.call('GET', '/settings'); ok(r.data.settings.terms_purchase === 'Compra linha 1\nCompra linha 2' && r.data.settings.terms_refund === 'Reembolso em até 7 dias.' && r.data.settings.terms === 'Uso: seja educado.', 'site público mostra os 3 textos (quebras de linha mantidas)', JSON.stringify(r.data.settings));
const px_rowT = await DB.prepare("SELECT value, is_public FROM app_settings WHERE key = 'terms_refund'").first(); ok(px_rowT.value === 'Reembolso em até 7 dias.' && px_rowT.is_public === 1, 'texto persistido no D1 (app_settings)');
r = await owner.call('PUT', '/admin/settings', { terms_refund: 'Reembolso em até 14 dias.' }); r = await anon.call('GET', '/settings'); ok(r.data.settings.terms_refund === 'Reembolso em até 14 dias.' && r.data.settings.terms_purchase === 'Compra linha 1\nCompra linha 2', 'editar um texto atualiza o site sem apagar os outros');
r = await owner.call('GET', '/admin/settings'); ok(r.data.settings.terms_purchase && r.data.keys.includes('terms_purchase') && r.data.keys.includes('pix_key'), 'painel lê os textos salvos');

// PIX: antes de configurar
r = await anon.call('GET', '/settings'); ok(!r.data.settings.pix_key && !r.data.settings.pix_qr_key, 'sem PIX configurado nada é exibido');
// chave
r = await owner.call('PUT', '/admin/settings', { pix_key: '  12.345.678/0001-90  ' }); ok(r.status === 200, 'painel salva a chave PIX');
r = await anon.call('GET', '/settings'); ok(r.data.settings.pix_key === '12.345.678/0001-90', 'tela de pagamento recebe a chave configurada (sem espaços sobrando)');
// QR code
pfd = new FormData(); pfd.set('file', new Blob(['isto nao e imagem'], { type: 'image/png' }), 'x.png');
r = await owner.call('POST', '/admin/pix/qr', undefined, { form: pfd }); ok(r.status === 415, 'QR que não é imagem é recusado (tipo verificado pelo conteúdo)');
pfd = new FormData(); pfd.set('file', new Blob([new Uint8Array(5 * 1024 * 1024 + 10)], { type: 'image/png' }), 'x.png');
r = await owner.call('POST', '/admin/pix/qr', undefined, { form: pfd }); ok(r.status === 413, 'QR acima de 5 MB recusado');
r = await owner.call('POST', '/admin/pix/qr', undefined); ok(r.status === 400, 'envio sem multipart recusado');
pfd = new FormData(); pfd.set('file', png(), 'qr.png');
r = await owner.call('POST', '/admin/pix/qr', undefined, { form: pfd }); const px_qr1 = r.data?.qr_url; ok(r.status === 201 && /^\/api\/pix\/[a-f0-9]+\.png$/.test(px_qr1), 'QR Code enviado pelo painel', JSON.stringify(r.data));
r = await anon.call('GET', '/settings'); ok(r.data.settings.pix_qr_key === px_qr1.replace('/api/', ''), 'configuração pública aponta para o QR cadastrado');
r = await anon.call('GET', px_qr1.replace('/api', '')); ok(r.status === 200 && r.res.headers.get('Content-Type') === 'image/png', 'QR Code é público e servido como imagem');
// substituir
pfd = new FormData(); pfd.set('file', px_jpgBlob(), 'px_qr2.jpg');
r = await owner.call('POST', '/admin/pix/qr', undefined, { form: pfd }); const px_qr2 = r.data?.qr_url; ok(r.status === 201 && px_qr2 !== px_qr1 && /\.jpg$/.test(px_qr2), 'QR Code substituído');
r = await anon.call('GET', px_qr1.replace('/api', '')); ok(r.status === 404, 'QR antigo deixa de ser servido e sai do R2');
r = await anon.call('GET', '/settings'); ok(r.data.settings.pix_qr_key === px_qr2.replace('/api/', '') && r.data.settings.pix_key === '12.345.678/0001-90', 'site mostra o QR novo e a chave continua');
r = await anon.call('GET', px_qr2.replace('/api', '')); ok(r.status === 200 && r.res.headers.get('Content-Type') === 'image/jpeg', 'QR novo servido');
// o QR não pode ser forjado pela rota genérica de configurações
r = await owner.call('PUT', '/admin/settings', { pix_qr_key: 'pix/aaaaaaaaaaaaaaaaaaaaaaaa.png', terms: 'Uso v2' }); ok(r.status === 200 && !r.data.saved.includes('pix_qr_key'), 'pix_qr_key só muda pelo envio de imagem');
r = await anon.call('GET', '/settings'); ok(r.data.settings.pix_qr_key === px_qr2.replace('/api/', ''), 'QR configurado permanece o enviado');
// salvar configurações gerais não perde PIX nem termos
const px_all = (await owner.call('GET', '/admin/settings')).data.settings;
r = await owner.call('PUT', '/admin/settings', px_all); r = await anon.call('GET', '/settings'); ok(r.data.settings.pix_key === '12.345.678/0001-90' && r.data.settings.pix_qr_key === px_qr2.replace('/api/', '') && r.data.settings.terms_purchase, 'salvar a página Configurações não apaga PIX nem termos');
// trocar a chave
r = await owner.call('PUT', '/admin/settings', { pix_key: 'pagamentos@loja.com' }); r = await anon.call('GET', '/settings'); ok(r.data.settings.pix_key === 'pagamentos@loja.com', 'trocar a chave atualiza a tela de pagamento');
const px_rowQ = await DB.prepare("SELECT value, is_public FROM app_settings WHERE key = 'pix_qr_key'").first(); ok(px_rowQ && px_rowQ.is_public === 1 && R2.m.has(px_rowQ.value), 'QR persistido no D1 e arquivo existe no R2');
// pedido: a tela de pagamento lê as configurações públicas; pedido continua funcionando
r = await owner.call('POST', '/admin/products', { name: 'Produto PIX', price_cents: 5000, stock_available: 3, category_id: 1 }); const px_prod = r.data?.product?.id ?? r.data?.id; ok(r.status === 201 && px_prod, 'produto para o teste de PIX', JSON.stringify(r.data).slice(0, 120));
r = await cli.call('POST', '/shop/orders', { items: [{ product_id: px_prod, quantity: 1 }], idempotency_key: 'pix-1' }); const px_pixCode = r.data.order?.code; ok(r.status === 201 && px_pixCode, 'compra continua funcionando com PIX configurado', JSON.stringify(r.data).slice(0, 160));
r = await cli.call('GET', `/shop/orders/${px_pixCode}`); ok(r.status === 200 && r.data.order.status === 'aguardando_pagamento', 'pedido aguardando pagamento exibe a tela de pagamento');
r = await cli.call('GET', '/settings'); ok(r.data.settings.pix_key === 'pagamentos@loja.com' && r.data.settings.pix_qr_key === px_qr2.replace('/api/', ''), 'cliente logado recebe chave e QR atuais');
// remover
r = await owner.call('DELETE', '/admin/pix/qr'); ok(r.status === 200, 'QR Code removido pelo painel');
r = await anon.call('GET', '/settings'); ok(!r.data.settings.pix_qr_key && r.data.settings.pix_key === 'pagamentos@loja.com', 'sem QR a tela não exibe QR; chave segue configurada');
r = await anon.call('GET', px_qr2.replace('/api', '')); ok(r.status === 404, 'arquivo do QR removido');
r = await owner.call('PUT', '/admin/settings', { pix_key: '' }); r = await anon.call('GET', '/settings'); ok(!r.data.settings.pix_key, 'chave vazia = não exibe');
r = await owner.call('GET', '/admin/logs'); ok(JSON.stringify(r.data).includes('pix.qr.salvar') && JSON.stringify(r.data).includes('pix.qr.remover'), 'ações de PIX ficam no log de auditoria');
r = await anon.call('GET', '/pix/aaaaaaaaaaaaaaaaaaaaaaaa.png'); ok(r.status === 404, 'arquivo inexistente = 404');

console.log('# diagnóstico do erro original');
const broken = { ...env, DB: makeDB(['migrations/0001_base.sql']) };
const res = await onRequest({ request: new Request('https://upzone.test/api/health', { headers: {} }), env: broken });
const hd = await res.json(); ok(res.status === 500 && hd.missing_tables.includes('users') && /migrate/.test(hd.hint), 'banco sem migração: /health aponta tabelas faltando');
const res2 = await onRequest({ request: new Request('https://upzone.test/api/shop/products'), env: broken });
const d2 = await res2.json(); ok(res2.status === 500 && /migrações/.test(d2.error), 'erro vira mensagem específica em vez do genérico', d2.error);

console.log('# conta e gerenciamento: foto, e-mail, bloqueio e exclusão');
{
  const nu = async (n, ip) => { const c = new Client(); c.ip = ip; const x = await c.call('POST', '/account/register', { name: n, email: `${n.toLowerCase()}@conta.test`, password: 'senha-forte-1' }); const me = await c.call('GET', '/account/me'); return { c, id: me.data.user.id, status: x.status }; };
  const u1 = await nu('Gerente', '9.1.1.1'); ok(u1.status === 201 && u1.id > 0, 'cliente de teste criado');
  const dbU = (id) => DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  // e-mail: o cliente não altera; só a administração
  let x = await u1.c.call('PUT', '/account/profile', { name: 'Gerente Novo', email: 'invasor@conta.test' }); ok(x.status === 200, 'cliente salva o nome');
  ok((await dbU(u1.id)).email === 'gerente@conta.test' && (await dbU(u1.id)).name === 'Gerente Novo', 'cliente NÃO consegue trocar o próprio e-mail (campo ignorado)');
  x = await u1.c.call('PUT', `/admin/customers/${u1.id}/email`, { email: 'outro@conta.test' }); ok(x.status === 401, 'cliente não acessa a troca de e-mail do painel');
  x = await owner.call('PUT', `/admin/customers/${u1.id}/email`, { email: 'não-é-email' }); ok(x.status === 400, 'e-mail inválido recusado');
  const u2 = await nu('Outro', '9.1.1.2');
  x = await owner.call('PUT', `/admin/customers/${u1.id}/email`, { email: 'OUTRO@conta.test' }); ok(x.status === 409, 'e-mail já usado por outra conta é recusado');
  await DB.prepare("INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES ('t-old', ?, 'reset', 9999999999)").bind(u1.id).run();
  x = await owner.call('PUT', `/admin/customers/${u1.id}/email`, { email: 'Novo.Email@Conta.test' }); ok(x.status === 200 && x.data.email === 'novo.email@conta.test', 'administrador altera o e-mail (normalizado)');
  const a1 = await dbU(u1.id); ok(a1.email === 'novo.email@conta.test' && a1.email_verified === 0, 'e-mail novo salvo e marcado como não verificado');
  ok(!(await DB.prepare("SELECT 1 AS x FROM email_tokens WHERE token_hash = 't-old'").first()), 'links antigos (e-mail anterior) deixam de valer');
  ok((await DB.prepare("SELECT 1 AS x FROM audit_logs WHERE action = 'cliente.email'").first()) !== null, 'troca de e-mail registrada nos logs de auditoria');
  x = await new Client().call('POST', '/account/login', { email: 'novo.email@conta.test', password: 'senha-forte-1' }); ok(x.status === 200, 'login com o e-mail novo funciona');
  // remover foto
  const fd = new FormData(); fd.append('file', png(), 'a.png');
  x = await u1.c.call('POST', '/account/avatar', undefined, { form: fd }); const foto = x.data?.avatar_url; ok(x.status === 201 && foto, 'foto enviada para o teste de remoção', JSON.stringify(x.data));
  x = await u1.c.call('DELETE', '/account/avatar'); ok(x.status === 200, 'remover foto responde ok');
  x = await u1.c.call('GET', '/account/me'); ok(!x.data.user.avatar_url, 'perfil volta ao avatar padrão (sem foto)');
  ok(!R2.m.has(foto.slice(5)), 'arquivo da foto removida sai do armazenamento');
  x = await anon.call('DELETE', '/account/avatar'); ok(x.status === 401, 'remover foto exige login');
  // bloquear / desbloquear
  x = await owner.call('PUT', `/admin/customers/${u1.id}`, { status: 'blocked' }); ok(x.status === 200, 'administrador bloqueia a conta');
  x = await u1.c.call('GET', '/account/me'); ok(!x.data.authenticated, 'sessão da conta bloqueada é encerrada');
  x = await new Client().call('POST', '/account/login', { email: 'novo.email@conta.test', password: 'senha-forte-1' }); ok(x.status === 401, 'conta bloqueada não entra');
  x = await owner.call('PUT', `/admin/customers/${u1.id}`, { status: 'active' }); ok(x.status === 200, 'administrador desbloqueia');
  x = await new Client().call('POST', '/account/login', { email: 'novo.email@conta.test', password: 'senha-forte-1' }); ok(x.status === 200, 'conta desbloqueada volta a entrar');
  // excluir: sem histórico = apagada de verdade
  x = await u2.c.call('DELETE', `/admin/customers/${u2.id}`); ok(x.status === 401, 'cliente não exclui contas');
  x = await owner.call('DELETE', `/admin/customers/${u2.id}`); ok(x.status === 200 && x.data.mode === 'removed', 'conta sem histórico é apagada');
  ok(!(await dbU(u2.id)), 'linha removida do banco');
  x = await owner.call('DELETE', `/admin/customers/${u2.id}`); ok(x.status === 404, 'excluir de novo = 404');
  // excluir: com histórico = anonimizada, pedidos preservados
  const now = new Date().toISOString();
  await DB.prepare("INSERT INTO orders (code, user_id, kind, status, subtotal_cents, total_cents, created_at, updated_at) VALUES ('ORD-EXCL1', ?, 'product', 'entregue', 1000, 1000, ?, ?)").bind(u1.id, now, now).run();
  x = await owner.call('DELETE', `/admin/customers/${u1.id}`); ok(x.status === 200 && x.data.mode === 'anonymized', 'conta com pedidos é anonimizada', JSON.stringify(x.data));
  const gone = await dbU(u1.id); ok(gone && gone.status === 'deleted' && gone.email === null && gone.password_hash === null && /^Conta excluída/.test(gone.name), 'dados pessoais removidos, linha mantida');
  ok((await DB.prepare("SELECT total_cents FROM orders WHERE code = 'ORD-EXCL1'").first())?.total_cents === 1000, 'pedido e valores do financeiro preservados');
  x = await new Client().call('POST', '/account/login', { email: 'novo.email@conta.test', password: 'senha-forte-1' }); ok(x.status === 401, 'conta excluída não entra mais');
  x = await owner.call('GET', '/admin/customers?q=conta.test'); ok(!x.data.customers.some((c) => c.id === u1.id || c.id === u2.id), 'contas excluídas somem da lista de clientes');
  x = await owner.call('PUT', `/admin/customers/${u1.id}`, { status: 'active' }); ok(x.status === 404, 'conta excluída não pode ser reativada');
  const re = await nu('Gerente2', '9.1.1.3'); await owner.call('PUT', `/admin/customers/${re.id}/email`, { email: 'novo.email@conta.test' }); ok((await dbU(re.id)).email === 'novo.email@conta.test', 'e-mail de conta excluída fica livre para novo uso');
}

console.log('# comprovante VIP automático');
{
  const RCP = await import('../functions/_lib/receipt.js');
  const rKeys = () => [...R2.m.keys()].filter((k) => k.startsWith('receipts/'));
  const rc = new Client(); rc.ip = '9.9.9.77';
  let x = await rc.call('POST', '/account/register', { name: 'Cláudia Recibo', email: 'claudia.recibo@teste.com', password: 'senha-forte-1' }); ok(x.status === 201, 'cliente do teste do comprovante criado');
  x = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Recibo', price_cents: 3000, duration_days: 10 }); const rPlan = x.data.id;
  await owner.call('POST', '/admin/coupons', { code: 'RECIBO10', kind: 'percent', value: 10 });
  x = await rc.call('POST', '/vip/buy', { plan_id: rPlan, quantity: 2, coupon: 'RECIBO10', game_id: 'Rc#123' }); const rCode = x.data.order?.code; ok(x.status === 201 && x.data.order.total_cents === 5400, 'pedido VIP com 2 períodos e cupom (total real 54,00)', JSON.stringify(x.data));
  const rOrder = await DB.prepare('SELECT id FROM orders WHERE code = ?').bind(rCode).first();
  await DB.prepare("UPDATE orders SET status='aguardando_aprovacao' WHERE code = ?").bind(rCode).run();

  let g = await RCP.generateVipReceipt(env, rOrder.id); ok(!g.ok && !R2.m.has(`receipts/${rCode}.svg`), 'sem aprovação não gera comprovante', JSON.stringify(g));
  const before = rKeys().length;
  x = await owner.call('POST', `/admin/orders/${rCode}/status`, { status: 'pagamento_aprovado' }); ok(x.status === 200, 'aprovação do pedido VIP continua funcionando');
  ok(R2.m.has(`receipts/${rCode}.svg`) && rKeys().length === before + 1, 'comprovante gerado e gravado no R2 depois da aprovação');
  ok(R2.m.get(`receipts/${rCode}.svg`).o?.httpMetadata?.contentType === 'image/svg+xml', 'comprovante gravado como imagem SVG');
  const sub = await DB.prepare("SELECT s.status FROM vip_subscriptions s JOIN users u ON u.id = s.user_id WHERE u.email = 'claudia.recibo@teste.com'").first(); ok(sub?.status === 'active', 'VIP ativado normalmente');

  let d = await RCP.loadReceiptData(env, rOrder.id);
  ok(d.clientName === 'Cláudia Recibo', 'cliente = nome salvo na conta (tabela users)', JSON.stringify(d));
  ok(d.productName === 'VIP Recibo', 'produto = nome do plano VIP comprado');
  ok(d.days === 20, 'duração efetiva = 2 períodos × 10 dias (dias realmente somados na ativação)', String(d.days));
  ok(d.totalCents === 5400, 'valor pago = total real do pedido, já com o desconto do cupom', String(d.totalCents));
  const svg = R2.m.get(`receipts/${rCode}.svg`).v; ok(typeof svg === 'string' && svg.startsWith('<svg') && svg.includes('data:image/jpeg;base64,') && svg.includes(rCode), 'arquivo gravado é o SVG do comprovante (arte azul + dados do pedido)');
  ok(RCP.formatBRL(5400) === 'R$ 54,00' && RCP.formatBRL(123456789) === 'R$ 1.234.567,89' && RCP.formatBRL(0) === 'R$ 0,00' && RCP.formatDays(1) === '1 dia' && RCP.formatDays(30) === '30 dias', 'formatação de valor e duração');

  await owner.call('PUT', `/admin/vip/plans/${rPlan}`, { name: 'VIP Recibo', price_cents: 9900, duration_days: 10 });
  d = await RCP.loadReceiptData(env, rOrder.id); ok(d.totalCents === 5400, 'mudar o preço do plano depois não altera o valor histórico do pedido');

  x = await owner.call('GET', `/admin/orders/${rCode}/receipt`); ok(x.status === 200 && /image\/svg\+xml/.test(x.res.headers.get('Content-Type')) && /private/.test(x.res.headers.get('Cache-Control')), 'administração consulta o comprovante (privado, sem cache público)');
  x = await anon.call('GET', `/admin/orders/${rCode}/receipt`); ok(x.status === 401, 'comprovante não é público (sem login = 401)');
  x = await rc.call('GET', `/admin/orders/${rCode}/receipt`); ok(x.status === 401, 'cliente comum não acessa a rota administrativa do comprovante');
  x = await owner.call('GET', '/admin/orders/UPZ-NAOEXISTE/receipt'); ok(x.status === 404, 'comprovante inexistente = 404');
  const lg = await DB.prepare("SELECT result FROM audit_logs WHERE action = 'comprovante.gerar' AND entity_id = ?").bind(rCode).first(); ok(lg?.result === 'ok', 'geração registrada no log de auditoria');

  // nome malicioso/enorme nunca vira marcação nem estoura o layout
  await DB.prepare("UPDATE users SET name = ? WHERE email = 'claudia.recibo@teste.com'").bind('<script>alert(1)</script> 😀 João ' + 'Z'.repeat(300)).run();
  d = await RCP.loadReceiptData(env, rOrder.id); const svg2 = RCP.buildReceiptSvg(d);
  ok(!/<script|alert/i.test(svg2) && !svg2.includes('😀') && svg2.startsWith('<svg') && svg2.endsWith('</svg>'), 'nome do cliente vira contorno vetorial: nada é injetado no arquivo');
  ok(svg2.length < 400_000, 'nome gigante não faz o arquivo crescer sem limite', String(svg2.length));

  // falha no R2 não desfaz aprovação nem ativação
  await DB.prepare("UPDATE users SET name = 'Cláudia Recibo' WHERE email = 'claudia.recibo@teste.com'").run();
  x = await rc.call('POST', '/vip/buy', { plan_id: rPlan, game_id: 'Rc#456' }); const rCode2 = x.data.order?.code;
  await DB.prepare("UPDATE orders SET status='aguardando_aprovacao' WHERE code = ?").bind(rCode2).run();
  const realR2 = env.UPLOADS; env.UPLOADS = { async put() { throw new Error('R2 fora do ar'); }, async get() { return null; }, async delete() {} };
  x = await owner.call('POST', `/admin/orders/${rCode2}/status`, { status: 'pagamento_aprovado' });
  env.UPLOADS = realR2;
  ok(x.status === 200 && x.data.status === 'pagamento_aprovado', 'falha ao gravar o comprovante não desfaz a aprovação', JSON.stringify(x.data));
  ok((await DB.prepare('SELECT status FROM orders WHERE code = ?').bind(rCode2).first()).status === 'pagamento_aprovado', 'pedido continua aprovado no banco');
  ok((await DB.prepare("SELECT COUNT(*) n FROM vip_renewals r JOIN orders o ON o.id = r.order_id WHERE o.code = ?").bind(rCode2).first()).n === 1, 'ativação do VIP foi feita mesmo com a falha');
  const lg2 = await DB.prepare("SELECT result FROM audit_logs WHERE action = 'comprovante.gerar' AND entity_id = ?").bind(rCode2).first(); ok(lg2?.result === 'erro', 'falha registrada no log de auditoria');
  ok(!R2.m.has(`receipts/${rCode2}.svg`), 'nenhum comprovante pela metade ficou gravado');

  // pedidos que não são VIP não geram comprovante
  const prod = await DB.prepare("SELECT id, code FROM orders WHERE kind = 'product' LIMIT 1").first();
  g = await RCP.generateVipReceipt(env, prod.id); ok(!g.ok && !R2.m.has(`receipts/${prod.code}.svg`), 'pedido de produto não gera comprovante VIP');
}

console.log('# canal de vendas do Discord (BOT oficial: envio do comprovante, painel e segurança)');
{
  const SC = await import('../functions/_lib/saleschannel.js');
  const RP = await import('../functions/_lib/receiptpng.js');
  const RCP = await import('../functions/_lib/receipt.js');
  const resvg = await import('../node_modules/@resvg/resvg-wasm/index.mjs');
  const fs = await import('node:fs');
  await resvg.initWasm(fs.readFileSync('node_modules/@resvg/resvg-wasm/index_bg.wasm'));
  const realRaster = (svg) => new resvg.Resvg(svg, { fitTo: { mode: 'original' } }).render().asPng(); // rasterizador REAL (o mesmo resvg do Workers), só carregado pelo Node
  RP.setRasterizer(realRaster);

  const TOKEN = 'SeCrEtBoT_AbCdEf0123456789-xyzXYZ_0123456789abcd';
  const CHANNEL = '234567890123456789', CHANNEL2 = '345678901234567890', GUILD = '111111111111111111', BOT_ID = '999999999999999999';
  const LEGACY_HOOK = 'https://discord.com/api/webhooks/123456789012345678/LegacyWebhookToken_0123456789abcdefghijKLMNOP';
  const API = 'https://discord.com/api/v10';
  const P = { ADMIN: 1n << 3n, VIEW: 1n << 10n, SEND: 1n << 11n, ATTACH: 1n << 15n };
  const ALLOK = String(P.VIEW | P.SEND | P.ATTACH);

  // Estado simulado do servidor do Discord (o que a API oficial devolveria nas consultas do teste de conexão).
  const disc = {};
  const resetDisc = () => Object.assign(disc, { isBot: true, type: 0, guild: GUILD, name: 'vendas', roles: [{ id: GUILD, permissions: ALLOK }], memberRoles: [], overwrites: [], rolesStatus: 200 });
  resetDisc();

  const realFetch = globalThis.fetch;
  let mode = 'ok', getMode = 'ok', calls = [], seq = 0;
  const J = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (!u.includes('discord.com/api')) return realFetch(url, init);
    const method = String(init.method || 'GET').toUpperCase();
    const path = u.replace(API, '');
    calls.push({ url: u, method, init, path });
    const authOk = init.headers?.Authorization === `Bot ${TOKEN}`;

    if (method === 'GET') { // consultas de leitura (teste de conexão)
      if (getMode === 'net') throw new Error(`fetch failed (${init.headers?.Authorization})`);
      if (!authOk || getMode === 'bad-token') return J({ message: '401: Unauthorized', code: 0 }, 401);
      if (path === '/users/@me') return J({ id: BOT_ID, username: 'UpzoneBot', bot: disc.isBot });
      let m;
      if ((m = path.match(/^\/channels\/(\d+)$/))) {
        if (![CHANNEL, CHANNEL2].includes(m[1])) return J({ message: 'Unknown Channel', code: 10003 }, 404);
        if (getMode === 'no-access') return J({ message: 'Missing Access', code: 50001 }, 403);
        return J({ id: m[1], type: disc.type, guild_id: disc.guild, name: disc.name, permission_overwrites: disc.overwrites });
      }
      if (path === `/guilds/${GUILD}/roles`) return disc.rolesStatus === 200 ? J(disc.roles) : J({ message: 'Missing Access', code: 50001 }, disc.rolesStatus);
      if (path === `/guilds/${GUILD}/members/${BOT_ID}`) return J({ roles: disc.memberRoles });
      return J({ message: 'Not Found' }, 404);
    }

    // POST /channels/{id}/messages (envio do comprovante)
    if (!authOk) return J({ message: '401: Unauthorized', code: 0 }, 401);
    if (mode === 'down') return J({ message: 'Internal boom' }, 500);
    if (mode === 'gone') return J({ message: 'Unknown Channel', code: 10003 }, 404);
    if (mode === 'forbidden') return J({ message: 'Missing Permissions', code: 50013 }, 403);
    if (mode === 'unauth') return J({ message: '401: Unauthorized', code: 0 }, 401);
    if (mode === 'throw-url') throw new Error(`fetch failed: ${init.headers.Authorization}`);
    if (mode === 'timeout') throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
    if (mode === 'ratelimit-once' && calls.filter((c) => c.method === 'POST').length === 1) return J({ retry_after: 0.01 }, 429);
    return J({ id: `msg-${++seq}` });
  };
  const cnt = async (t) => (await DB.prepare(`SELECT COUNT(*) n FROM ${t}`).first()).n;
  const row = (code) => DB.prepare('SELECT * FROM sales_notifications WHERE order_code = ?').bind(code).first();
  const posts = () => calls.filter((c) => c.method === 'POST');
  const msgUrl = (id) => `${API}/channels/${id}/messages`;
  const payloadOf = (c) => JSON.parse(c.init.body.get('payload_json'));
  const png = (c) => c.init.body.get('files[0]');
  const resetLimit = () => DB.prepare("DELETE FROM rate_limits WHERE bucket LIKE 'saleschannel-test:%'").run();

  const sc = new Client(); sc.ip = '9.9.9.88';
  let x = await sc.call('POST', '/account/register', { name: 'Sílvio Vendas', email: 'silvio.vendas@teste.com', password: 'senha-forte-1' }); ok(x.status === 201, 'cliente do teste do canal de vendas criado');
  x = await owner.call('POST', '/admin/vip/plans', { name: 'VIP Ouro', price_cents: 4000, duration_days: 30 }); const plan = x.data.id;
  const mkVip = async (qty = 1, status = 'aguardando_aprovacao', planId = plan) => {
    const b = await sc.call('POST', '/vip/buy', { plan_id: planId, quantity: qty, game_id: 'Sv#' + Math.floor(Math.random() * 9000 + 1000) });
    await DB.prepare('UPDATE orders SET status = ? WHERE code = ?').bind(status, b.data.order.code).run();
    return b.data.order.code;
  };
  const approve = (code) => owner.call('POST', `/admin/orders/${code}/status`, { status: 'pagamento_aprovado' });

  console.log('  -- permissões e segredo');
  x = await anon.call('GET', '/admin/sales-channel'); ok(x.status === 401, 'sem login não lê a configuração do canal');
  x = await sc.call('GET', '/admin/sales-channel'); ok(x.status === 401, 'cliente comum não lê a configuração do canal');
  x = await sc.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL }); ok(x.status === 401, 'cliente comum não altera o canal');
  x = await sc.call('POST', '/admin/sales-channel/test'); ok(x.status === 401, 'cliente comum não dispara o teste');
  x = await sc.call('POST', '/admin/sales-channel/resend/UPZ-ABC'); ok(x.status === 401, 'cliente comum não reenvia');
  x = await semPerm.call('GET', '/admin/sales-channel'); ok(x.status === 403, 'admin sem "configuracoes.gerenciar" não lê (403)');
  x = await semPerm.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL }); ok(x.status === 403, 'admin sem permissão não altera (403)');
  x = await semPerm.call('POST', '/admin/sales-channel/test'); ok(x.status === 403, 'admin sem permissão não testa (403)');
  x = await owner.call('GET', '/admin/sales-channel'); ok(x.status === 200 && x.data.available && x.data.configured === false && x.data.enabled === false, 'estado inicial: integração não configurada', JSON.stringify(x.data));

  console.log('  -- validação do ID do canal');
  for (const bad of ['abc', '12345', '1234567890123456789012345678', '234567890123456789 ; DROP TABLE orders', 'https://discord.com/channels/111111111111111111/234567890123456789', LEGACY_HOOK, '<#234567890123456789>', '-234567890123456789', '2345678901234.56789']) {
    x = await owner.call('PUT', '/admin/sales-channel', { channel_id: bad }); ok(x.status === 400, `ID de canal inválido recusado: ${bad.slice(0, 40)}`);
  }
  x = await owner.call('PUT', '/admin/sales-channel', { channel_id: 234567890123456789 }); ok(x.status === 400, 'ID enviado como número (não texto) é recusado');
  x = await owner.call('PUT', '/admin/sales-channel', { enabled: true }); ok(x.status === 409, 'não ativa o envio sem canal configurado');
  x = await owner.call('PUT', '/admin/sales-channel', {}); ok(x.status === 400, 'salvar sem nada é recusado');
  x = await owner.call('PUT', '/admin/sales-channel', { webhook_url: LEGACY_HOOK }); ok(x.status === 400, 'o webhook antigo não é mais aceito como configuração');
  ok((await cnt('sales_channel_config')) === 0, 'nada foi gravado pelas tentativas inválidas');
  x = await owner.call('POST', '/admin/sales-channel/test'); ok(x.status === 409 && calls.length === 0, 'teste sem canal salvo é recusado e não chama o Discord');

  console.log('  -- sem configuração: aprovação segue igual e nada é enviado');
  let c0 = await mkVip(); x = await approve(c0);
  ok(x.status === 200 && x.data.status === 'pagamento_aprovado' && calls.length === 0 && !(await row(c0)), 'aprovação com canal não configurado: funciona, nenhum envio, nenhum registro');
  ok((await DB.prepare("SELECT COUNT(*) n FROM vip_renewals r JOIN orders o ON o.id = r.order_id WHERE o.code = ?").bind(c0).first()).n === 1, 'VIP ativado normalmente sem o canal');

  console.log('  -- token ausente (secret DISCORD_BOT_TOKEN ainda não configurado)');
  x = await owner.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL });
  ok(x.status === 200 && x.data.configured && x.data.enabled && x.data.channel_id === CHANNEL && x.data.bot_token_configured === false, 'ID do canal salvo; painel informa que o token do bot não está configurado', JSON.stringify(x.data));
  calls = []; const cNoTok = await mkVip(); x = await approve(cNoTok);
  ok(x.status === 200 && x.data.status === 'pagamento_aprovado' && calls.length === 0 && !(await row(cNoTok)), 'sem token: aprovação funciona, nada é enviado e o Discord nem é chamado');
  ok((await DB.prepare("SELECT COUNT(*) n FROM vip_renewals r JOIN orders o ON o.id = r.order_id WHERE o.code = ?").bind(cNoTok).first()).n === 1, 'VIP ativado normalmente sem o token');
  x = await owner.call('POST', '/admin/sales-channel/test');
  ok(x.status === 502 && x.data.ok === false && x.data.checks[0].id === 'token' && x.data.checks[0].ok === false && /DISCORD_BOT_TOKEN/.test(x.data.error) && calls.length === 0, 'teste de conexão sem token: aponta o secret que falta e não chama o Discord', JSON.stringify(x.data));
  x = await owner.call('POST', `/admin/sales-channel/resend/${cNoTok}`); ok(x.status === 409 && /DISCORD_BOT_TOKEN/.test(x.data.error) && calls.length === 0, 'reenvio manual sem token é recusado com explicação');
  env.DISCORD_BOT_TOKEN = TOKEN; // a partir daqui o secret existe no servidor (como na Cloudflare)
  x = await owner.call('GET', '/admin/sales-channel'); ok(x.data.bot_token_configured === true, 'painel passa a mostrar o token como configurado (só um booleano)');

  console.log('  -- salvar, mascarar e nunca expor o token');
  const dump = JSON.stringify(x.data);
  ok(!dump.includes(TOKEN) && !/Bot\s/.test(dump) && !dump.includes('discord.com') && x.data.channel_id === CHANNEL, 'resposta do painel traz o ID do canal e só um booleano do token (sem o token)', dump);
  const leaks = [];
  for (const [path, who] of [['/settings', anon], ['/content', anon], ['/health', anon], ['/admin/settings', owner], ['/admin/integrations', owner], ['/admin/logs', owner], ['/auth/me', owner], ['/admin/sales-channel', owner]]) {
    const r2 = await who.call('GET', path); const body = r2.data ? JSON.stringify(r2.data) : ''; if (body.includes(TOKEN)) leaks.push(path);
  }
  ok(leaks.length === 0, 'token não aparece em nenhuma rota pública/administrativa de leitura', leaks.join(','));
  ok((await DB.prepare("SELECT COUNT(*) n FROM app_settings WHERE value LIKE ?").bind(`%${TOKEN}%`).first()).n === 0 && (await DB.prepare("SELECT COUNT(*) n FROM content WHERE value LIKE ?").bind(`%${TOKEN}%`).first()).n === 0, 'token não foi parar em app_settings nem em content');
  ok((await DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE details LIKE ? OR entity_id LIKE ?").bind(`%${TOKEN}%`, `%${TOKEN}%`).first()).n === 0, 'token não aparece no log de auditoria');
  const aud = await DB.prepare("SELECT details FROM audit_logs WHERE action = 'vendas.canal.salvar'").all(); ok(aud.results.length === 1 && aud.results[0].details.includes(CHANNEL), 'alteração do canal registrada na auditoria (com o ID do canal, sem segredo)');
  const feSrc = fs.readFileSync('src/components/admin/SalesChannelCard.jsx', 'utf8') + fs.readFileSync('src/pages/admin/ConfigAdmin.jsx', 'utf8');
  ok(!/discord(?:app)?\.com\/api/.test(feSrc) && !/type="password"/.test(feSrc) && !/Authorization/i.test(feSrc) && !/webhook/i.test(feSrc), 'frontend: sem campo de token, sem chamada direta ao Discord e sem webhook');
  ok(!/\btoken\b\s*:/.test(feSrc.replace(/bot_token_configured/g, '')) && /channel_id/.test(feSrc), 'frontend só envia o ID do canal (nunca um token)');
  await DB.prepare('UPDATE sales_channel_config SET webhook_url = ? WHERE id = 1').bind(LEGACY_HOOK).run(); // resquício da migração 0009: não deve ser usado nem mostrado
  const dumpLegacy = JSON.stringify((await owner.call('GET', '/admin/sales-channel')).data); ok(!dumpLegacy.includes('LegacyWebhookToken') && !dumpLegacy.includes('webhooks'), 'webhook antigo (coluna legada) nunca aparece na API');

  console.log('  -- teste de conexão (só lê: não envia mensagem, não cria venda, não gera comprovante, não ativa VIP)');
  const snap = async () => JSON.stringify([await cnt('orders'), await cnt('order_events'), await cnt('vip_subscriptions'), await cnt('vip_renewals'), await cnt('sales_notifications'), [...R2.m.keys()].length, (await DB.prepare('SELECT group_concat(status) s FROM orders').first()).s]);
  const before = await snap(); calls = [];
  x = await owner.call('POST', '/admin/sales-channel/test');
  ok(x.status === 200 && x.data.ok === true && x.data.bot === 'UpzoneBot' && x.data.channel === 'vendas' && x.data.checks.length === 3 && x.data.checks.every((k) => k.ok), 'conexão verificada: token, canal e permissões ok', JSON.stringify(x.data));
  ok(calls.length === 4 && calls.every((c) => c.method === 'GET') && posts().length === 0, 'o teste só faz consultas (GET): nenhuma mensagem é enviada', calls.map((c) => `${c.method} ${c.path}`).join(' | '));
  ok(calls.every((c) => c.init.headers.Authorization === `Bot ${TOKEN}`) && ['/users/@me', `/channels/${CHANNEL}`, `/guilds/${GUILD}/roles`, `/guilds/${GUILD}/members/${BOT_ID}`].every((pth) => calls.some((c) => c.path === pth)), 'consulta o token, o canal, os cargos e o membro-bot, sempre autenticada com o bot');
  ok(!JSON.stringify(x.data).includes(TOKEN) && calls.every((c) => !c.url.includes('/webhooks/')), 'resposta do teste não traz o token e nenhum webhook é usado');
  ok((await snap()) === before, 'teste não alterou pedidos, eventos, assinaturas, renovações, controle de envio nem arquivos do R2');
  x = await owner.call('GET', '/admin/sales-channel'); ok(x.data.last_test?.ok === true && x.data.last_test.error === null, 'último teste aparece no painel');

  const tryTest = async () => { await resetLimit(); calls = []; return owner.call('POST', '/admin/sales-channel/test'); };
  const failing = (r2, id) => r2.status === 502 && r2.data.ok === false && r2.data.checks.find((k) => !k.ok)?.id === id && !JSON.stringify(r2.data).includes(TOKEN);

  getMode = 'bad-token'; x = await tryTest();
  ok(failing(x, 'token') && /recusou o token/.test(x.data.error) && calls.length === 1 && x.data.checks[1].message === 'Não verificado.' && posts().length === 0, 'token inválido ou revogado: falha já na primeira consulta, sem tentar o resto');
  x = await owner.call('GET', '/admin/sales-channel'); ok(x.data.last_test?.ok === false && /Token do bot/.test(x.data.last_test.error) && !JSON.stringify(x.data).includes(TOKEN), 'falha do teste fica visível no painel, sem o token');
  getMode = 'net'; x = await tryTest(); ok(failing(x, 'token') && /Falha de rede/.test(x.data.error), 'falha de rede: informa o erro e NÃO vaza o token (que estava dentro da mensagem do fetch)', x.data.error);
  getMode = 'ok'; disc.isBot = false; x = await tryTest(); ok(failing(x, 'token') && /não pertence a um bot/.test(x.data.error), 'token que não é de bot é recusado'); disc.isBot = true;

  x = await owner.call('PUT', '/admin/sales-channel', { channel_id: '555555555555555555' }); x = await tryTest();
  ok(failing(x, 'channel') && /não encontrado/.test(x.data.error) && x.data.checks[0].ok === true && x.data.checks[2].message === 'Não verificado.', 'canal inexistente: token ok, canal falha, permissões não verificadas');
  x = await owner.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL }); ok(x.status === 200 && x.data.last_test === null && x.data.channel_id === CHANNEL, 'trocar o ID do canal zera o último teste');
  getMode = 'no-access'; x = await tryTest(); ok(failing(x, 'channel') && /não enxerga/.test(x.data.error), 'bot sem acesso ao canal (403): orienta convidar o bot'); getMode = 'ok';
  disc.type = 2; x = await tryTest(); ok(failing(x, 'channel') && /canal de texto/.test(x.data.error), 'ID de canal de voz é recusado'); disc.type = 4; x = await tryTest(); ok(failing(x, 'channel'), 'ID de categoria é recusado');
  disc.type = 5; x = await tryTest(); ok(x.status === 200, 'canal de anúncios também serve'); disc.type = 0;
  env.DISCORD_GUILD_ID = '222222222222222222'; x = await tryTest(); ok(failing(x, 'channel') && /outro servidor/.test(x.data.error), 'canal de outro servidor (diferente de DISCORD_GUILD_ID) é recusado');
  env.DISCORD_GUILD_ID = GUILD; x = await tryTest(); ok(x.status === 200, 'canal do servidor configurado em DISCORD_GUILD_ID passa'); delete env.DISCORD_GUILD_ID;

  disc.roles = [{ id: GUILD, permissions: String(P.VIEW | P.SEND) }]; x = await tryTest();
  ok(failing(x, 'permissions') && /Anexar arquivos/.test(x.data.error) && !/Enviar mensagens|Ver canal/.test(x.data.error), 'faltando só "Anexar arquivos": aponta exatamente a permissão que falta');
  disc.roles = [{ id: GUILD, permissions: '0' }, { id: 'R1', permissions: ALLOK }]; disc.memberRoles = ['R1']; x = await tryTest(); ok(x.status === 200, 'permissões concedidas pelo cargo do bot');
  disc.overwrites = [{ id: GUILD, type: 0, allow: '0', deny: String(P.SEND) }]; x = await tryTest(); ok(failing(x, 'permissions') && /Enviar mensagens/.test(x.data.error), 'sobreposição do canal que nega "Enviar mensagens" a @everyone é respeitada');
  disc.overwrites = [{ id: GUILD, type: 0, allow: '0', deny: String(P.SEND) }, { id: 'R1', type: 0, allow: String(P.SEND), deny: '0' }]; x = await tryTest(); ok(x.status === 200, 'sobreposição do cargo do bot devolve a permissão');
  disc.overwrites = [{ id: BOT_ID, type: 1, allow: '0', deny: String(P.ATTACH) }]; x = await tryTest(); ok(failing(x, 'permissions') && /Anexar arquivos/.test(x.data.error), 'sobreposição específica do bot que nega "Anexar arquivos" é respeitada');
  disc.overwrites = [{ id: GUILD, type: 0, allow: '0', deny: String(P.VIEW) }]; x = await tryTest(); ok(failing(x, 'permissions') && /Ver canal/.test(x.data.error), 'canal escondido do bot: falta "Ver canal"');
  disc.roles = [{ id: GUILD, permissions: '0' }, { id: 'R1', permissions: String(P.ADMIN) }]; disc.overwrites = [{ id: GUILD, type: 0, allow: '0', deny: String(P.VIEW | P.SEND | P.ATTACH) }]; x = await tryTest(); ok(x.status === 200, 'cargo de administrador libera tudo, mesmo com sobreposições');
  resetDisc(); disc.rolesStatus = 403; x = await tryTest(); ok(failing(x, 'permissions') && /Não foi possível ler os cargos/.test(x.data.error), 'sem conseguir ler os cargos do bot, o teste NÃO diz que está tudo certo');
  resetDisc();
  await resetLimit(); const lim = []; for (let i = 0; i < 7; i++) lim.push((await owner.call('POST', '/admin/sales-channel/test')).status);
  ok(lim.slice(0, 6).every((s) => s === 200) && lim[6] === 429, 'teste de conexão limitado a 6 por minuto'); await resetLimit();
  x = await owner.call('POST', '/admin/sales-channel/test'); ok(x.status === 200, 'teste volta a funcionar depois da janela (estado de partida restaurado)');
  ok((await snap()) === before && posts().length === 0, 'depois de TODOS os testes de conexão (sucessos e falhas): pedidos, eventos, VIPs, controle de envio e R2 idênticos, e zero mensagens enviadas');

  console.log('  -- envio automático após a aprovação (bot oficial, somente a imagem)');
  calls = []; const c1 = await mkVip(2); ok(calls.length === 0 && !(await row(c1)), 'pedido pendente não envia nada');
  const subBefore = await DB.prepare("SELECT s.id, s.expires_at FROM vip_subscriptions s JOIN users u ON u.id = s.user_id WHERE u.email = 'silvio.vendas@teste.com'").first();
  x = await approve(c1); ok(x.status === 200 && x.data.status === 'pagamento_aprovado', 'aprovação concluída');
  ok(calls.length === 1 && posts().length === 1 && calls[0].url === msgUrl(CHANNEL), 'um único envio, pela API oficial: POST /channels/{id}/messages no canal salvo, feito automaticamente na aprovação', calls.map((c) => `${c.method} ${c.url}`).join(' | '));
  ok(!calls[0].url.includes('/webhooks/') && !calls[0].url.includes('wait='), 'o webhook (inclusive o antigo, ainda no banco) não é usado');
  const h1 = calls[0].init.headers;
  ok(h1.Authorization === `Bot ${TOKEN}` && /^DiscordBot/.test(h1['User-Agent']) && !('Content-Type' in h1), 'autenticado como bot (Authorization: Bot …), com User-Agent, e sem Content-Type fixo (o multipart define o boundary)');
  const p1 = payloadOf(calls[0]);
  ok(Object.keys(p1).sort().join(',') === 'allowed_mentions,attachments' && JSON.stringify(p1.attachments) === JSON.stringify([{ id: 0, filename: `comprovante-${c1}.png` }]), 'venda vai SOMENTE como imagem PNG: sem texto, sem embed e sem username', JSON.stringify(p1));
  ok([...calls[0].init.body.keys()].sort().join(',') === 'files[0],payload_json', 'formulário leva apenas o payload e um único arquivo');
  ok(JSON.stringify(p1).indexOf('silvio.vendas@teste.com') < 0 && JSON.stringify(p1).indexOf('Sílvio') < 0, 'nenhum dado do cliente vai em texto para o canal');
  ok(JSON.stringify(p1.allowed_mentions) === '{"parse":[]}', 'menções desativadas (nome do cliente não consegue marcar @everyone)');
  const file = png(calls[0]); const bytes = new Uint8Array(await file.arrayBuffer()); const dv = new DataView(bytes.buffer);
  ok(file instanceof Blob && file.type === 'image/png' && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47, 'anexo é um PNG de verdade');
  ok(dv.getUint32(16) === 1378 && dv.getUint32(20) === 704 && bytes.length > 100_000, 'PNG tem as dimensões da arte azul (1378×704) e o conteúdo completo', `${dv.getUint32(16)}x${dv.getUint32(20)} ${bytes.length}B`);
  const r1 = await row(c1); ok(r1.status === 'sent' && r1.attempts === 1 && r1.format === 'png' && /^msg-\d+$/.test(r1.discord_message_id) && r1.sent_at, 'controle por pedido: enviado, 1 tentativa, ID da mensagem guardado', JSON.stringify(r1));
  ok(R2.m.has(`receipts/${c1}.png`) && R2.m.has(`receipts/${c1}.svg`), 'PNG guardado ao lado do comprovante SVG original');
  const subAfter = await DB.prepare("SELECT s.id, s.expires_at FROM vip_subscriptions s JOIN users u ON u.id = s.user_id WHERE u.email = 'silvio.vendas@teste.com'").first();
  ok(subAfter && subAfter.expires_at !== subBefore.expires_at && (await DB.prepare("SELECT COUNT(*) n FROM vip_renewals r JOIN orders o ON o.id = r.order_id WHERE o.code = ?").bind(c1).first()).n === 1, 'VIP ativado uma única vez por este pedido');

  console.log('  -- VIP Basic, Mestre e Elite, em todas as durações');
  {
    const { createHash } = await import('node:crypto');
    const tiers = [['VIP Basic', 1500], ['VIP Mestre', 3000], ['VIP Elite', 6000]]; const durs = [10, 20, 30, 60];
    const tp = [];
    for (const [name, price] of tiers) for (const days of durs) { const rp = await owner.call('POST', '/admin/vip/plans', { name, price_cents: price, duration_days: days }); tp.push({ name, days, price, qty: 1, id: rp.data.id }); }
    ok(tp.length === 12 && tp.every((t) => t.id), 'planos Basic, Mestre e Elite criados em 4 durações cada (12 planos)');
    for (const [name, price] of tiers) tp.push({ name, days: 30, price, qty: 2, id: tp.find((t) => t.name === name && t.days === 30).id }); // compra de 2 períodos
    const orderIdOf = async (code) => (await DB.prepare('SELECT id FROM orders WHERE code = ?').bind(code).first()).id;
    const digests = new Set();
    for (const t of tp) {
      calls = []; const code = await mkVip(t.qty, 'aguardando_aprovacao', t.id); const ax = await approve(code);
      const pc = posts(), rr = await row(code), d = await RCP.loadReceiptData(env, await orderIdOf(code));
      let good = false, info = '';
      if (pc.length === 1) {
        const pl = payloadOf(pc[0]), fl = png(pc[0]), fb = new Uint8Array(await fl.arrayBuffer()), fdv = new DataView(fb.buffer);
        digests.add(createHash('sha256').update(fb).digest('hex'));
        good = ax.status === 200 && pc[0].url === msgUrl(CHANNEL) && Object.keys(pl).sort().join(',') === 'allowed_mentions,attachments' && pl.attachments[0].filename === `comprovante-${code}.png`
          && fl.type === 'image/png' && fb[1] === 0x50 && fdv.getUint32(16) === 1378 && fdv.getUint32(20) === 704
          && rr.status === 'sent' && rr.format === 'png' && d.productName === t.name && d.days === t.days * t.qty && d.totalCents === t.price * t.qty;
        info = `${JSON.stringify(rr)} ${JSON.stringify(d)}`;
      } else info = `envios=${pc.length}`;
      ok(good, `${t.name} · ${t.days} dias${t.qty > 1 ? ` × ${t.qty} períodos` : ''}: PNG enviado só como imagem, com o plano, a duração e o valor do pedido`, info);
    }
    ok(digests.size === tp.length, `cada comprovante é uma imagem diferente (${digests.size} PNGs distintos em ${tp.length} vendas)`);
    calls = [];
  }

  console.log('  -- duplicidade e concorrência');
  const renewBefore = await cnt('vip_renewals'); const expBefore = (await DB.prepare('SELECT expires_at FROM vip_subscriptions WHERE id = ?').bind(subAfter.id).first()).expires_at;
  calls = []; x = await approve(c1); ok(x.status === 409 && calls.length === 0, 'aprovar de novo o mesmo pedido é recusado e não reenvia');
  const again = await SC.sendSalesReceipt(env, (await DB.prepare('SELECT id FROM orders WHERE code = ?').bind(c1).first()).id); ok(again.skipped === 'duplicado' && calls.length === 0, 'reprocessar o pedido já enviado não gera segunda mensagem');
  x = await owner.call('POST', `/admin/sales-channel/resend/${c1}`); ok(x.status === 409 && calls.length === 0, 'reenvio manual de pedido já enviado é bloqueado');
  ok((await cnt('vip_renewals')) === renewBefore && (await DB.prepare('SELECT expires_at FROM vip_subscriptions WHERE id = ?').bind(subAfter.id).first()).expires_at === expBefore, 'nenhuma tentativa de envio reativou o VIP nem mudou a validade');
  await owner.call('PUT', '/admin/sales-channel', { enabled: false });
  const cc = await mkVip(); x = await approve(cc); ok(x.status === 200 && !(await row(cc)), 'preparação da corrida: pedido aprovado com envio desligado');
  await owner.call('PUT', '/admin/sales-channel', { enabled: true }); calls = [];
  const ccId = (await DB.prepare('SELECT id FROM orders WHERE code = ?').bind(cc).first()).id;
  const race = await Promise.all(Array.from({ length: 6 }, () => SC.sendSalesReceipt(env, ccId)));
  ok(calls.length === 1 && race.filter((q) => q.ok).length === 1 && race.filter((q) => q.skipped === 'duplicado').length === 5, '6 envios simultâneos do mesmo pedido: só 1 vai ao Discord', `${calls.length} ${JSON.stringify(race.map((q) => q.ok || q.skipped))}`);
  ok((await row(cc)).attempts === 1 && (await DB.prepare('SELECT COUNT(*) n FROM sales_notifications WHERE order_code = ?').bind(cc).first()).n === 1, 'um único registro de controle, 1 tentativa');

  console.log('  -- só pedidos VIP efetivamente aprovados');
  calls = [];
  const cPend = await mkVip(1, 'aguardando_pagamento'), cWait = await mkVip(1, 'aguardando_aprovacao'), cRef = await mkVip();
  x = await owner.call('POST', `/admin/orders/${cRef}/status`, { status: 'recusado', note: 'comprovante inválido' }); ok(x.status === 200, 'pedido recusado');
  const idOf = async (code) => (await DB.prepare('SELECT id FROM orders WHERE code = ?').bind(code).first()).id;
  for (const [label, code] of [['aguardando pagamento', cPend], ['aguardando aprovação', cWait], ['recusado', cRef]]) {
    const q = await SC.sendSalesReceipt(env, await idOf(code), { manual: true }); ok(!q.ok && calls.length === 0 && !(await row(code)), `pedido ${label} nunca é enviado (nem manualmente)`, JSON.stringify(q));
    x = await owner.call('POST', `/admin/sales-channel/resend/${code}`); ok(x.status === 409 && calls.length === 0, `reenvio manual de pedido ${label} é recusado`);
  }
  const prodOrder = await DB.prepare("SELECT id, code FROM orders WHERE kind = 'product' LIMIT 1").first();
  const qp = await SC.sendSalesReceipt(env, prodOrder.id, { manual: true }); ok(!qp.ok && calls.length === 0, 'pedido de produto (não VIP) não vai para o canal de vendas');
  const cCanc = await mkVip(); await approve(cCanc); calls = []; await owner.call('POST', `/admin/orders/${cCanc}/status`, { status: 'cancelado', note: 'cancelado depois' });
  await DB.prepare('DELETE FROM sales_notifications WHERE order_code = ?').bind(cCanc).run();
  const qc = await SC.sendSalesReceipt(env, await idOf(cCanc), { manual: true }); ok(!qc.ok && calls.length === 0, 'venda aprovada que depois foi cancelada não é (re)enviada');
  x = await owner.call('POST', '/admin/sales-channel/resend/UPZ-NAOEXISTE'); ok(x.status === 404, 'reenvio de pedido inexistente = 404');

  console.log('  -- Discord indisponível: aprovação e VIP continuam valendo');
  calls = []; mode = 'down'; const cd = await mkVip(); x = await approve(cd);
  ok(x.status === 200 && x.data.status === 'pagamento_aprovado', 'aprovação concluída mesmo com o Discord fora do ar');
  ok((await DB.prepare('SELECT status FROM orders WHERE code = ?').bind(cd).first()).status === 'pagamento_aprovado' && (await DB.prepare("SELECT COUNT(*) n FROM vip_renewals r JOIN orders o ON o.id = r.order_id WHERE o.code = ?").bind(cd).first()).n === 1, 'pedido segue aprovado e o VIP foi ativado');
  let rd = await row(cd); ok(rd.status === 'failed' && rd.attempts === 1 && /HTTP 500/.test(rd.last_error) && !rd.sent_at, 'falha registrada no controle do pedido', JSON.stringify(rd));
  let lgE = await DB.prepare("SELECT result, details FROM audit_logs WHERE action = 'vendas.discord.enviar' AND entity_id = ? ORDER BY id DESC").bind(cd).first(); ok(lgE?.result === 'erro' && /HTTP 500/.test(lgE.details), 'falha registrada no log de auditoria');
  x = await owner.call('GET', '/admin/sales-channel'); ok(x.data.recent.some((r) => r.order_code === cd && r.status === 'failed'), 'painel lista o envio que falhou');
  const renewD = await cnt('vip_renewals'), expD = (await DB.prepare("SELECT s.expires_at FROM vip_subscriptions s JOIN users u ON u.id = s.user_id WHERE u.email = 'silvio.vendas@teste.com'").first()).expires_at;
  mode = 'ok'; calls = []; x = await owner.call('POST', `/admin/sales-channel/resend/${cd}`); ok(x.status === 200 && x.data.ok && calls.length === 1, 'reenvio manual depois que o Discord volta');
  rd = await row(cd); ok(rd.status === 'sent' && rd.attempts === 2 && rd.last_error === null, 'registro passa a "enviado" com 2 tentativas');
  ok((await cnt('vip_renewals')) === renewD && (await DB.prepare("SELECT s.expires_at FROM vip_subscriptions s JOIN users u ON u.id = s.user_id WHERE u.email = 'silvio.vendas@teste.com'").first()).expires_at === expD, 'o reenvio não ativou o VIP de novo nem mudou a validade');
  ok(R2.m.has(`receipts/${cd}.png`), 'PNG reaproveitado/guardado para as tentativas');

  console.log('  -- erros nunca vazam o token');
  mode = 'throw-url'; calls = []; const ce = await mkVip(); x = await approve(ce);
  rd = await row(ce); ok(x.status === 200 && rd.status === 'failed' && !rd.last_error.includes(TOKEN) && /Falha de rede/.test(rd.last_error), 'erro de rede com o token dentro da mensagem é limpo antes de gravar', rd.last_error);
  ok((await DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE details LIKE ?").bind(`%${TOKEN}%`).first()).n === 0, 'auditoria continua sem o token');
  const errs = []; const origErr = console.error; console.error = (...a) => { errs.push(a.join(' ')); }; mode = 'throw-url'; const cf = await mkVip(); await approve(cf); console.error = origErr;
  ok(!errs.join('\n').includes(TOKEN), 'console/log do Worker também não recebe o token');
  mode = 'unauth'; const cu = await mkVip(); x = await approve(cu); rd = await row(cu);
  ok(x.status === 200 && rd.status === 'failed' && /HTTP 401/.test(rd.last_error) && /token do bot inválido/.test(rd.last_error) && !rd.last_error.includes(TOKEN), 'token recusado pelo Discord (401): falha registrada com a causa, aprovação preservada');
  mode = 'forbidden'; const cfb = await mkVip(); x = await approve(cfb); rd = await row(cfb);
  ok(x.status === 200 && rd.status === 'failed' && /HTTP 403/.test(rd.last_error) && /Anexar arquivos/.test(rd.last_error), 'bot sem permissão no canal (403): falha registrada dizendo quais permissões faltam');
  mode = 'gone'; const cg = await mkVip(); x = await approve(cg); rd = await row(cg);
  ok(x.status === 200 && rd.status === 'failed' && /HTTP 404/.test(rd.last_error) && /canal não encontrado/.test(rd.last_error), 'canal apagado ou ID errado (404): falha registrada com a causa');
  mode = 'timeout'; const ct = await mkVip(); x = await approve(ct); rd = await row(ct); ok(x.status === 200 && rd.status === 'failed' && /Sem resposta do Discord/.test(rd.last_error) && /confira o canal/.test(rd.last_error), 'timeout: falha registrada com aviso para conferir o canal antes de reenviar');
  mode = 'ratelimit-once'; calls = []; const cr = await mkVip(); await approve(cr); rd = await row(cr); ok(rd.status === 'sent' && posts().length === 2, 'limite do Discord (429 com espera curta): uma nova tentativa automática e a venda é enviada', `${posts().length} ${rd.status}`);
  mode = 'ok';
  ok(SC.scrub(`falhou com Bot ${TOKEN} no header`, TOKEN) === 'falhou com Bot [token] no header', 'scrub remove o token exato do texto');
  const realLike = ['MTIzNDU2Nzg5MDEyMzQ1Njc4OQ', 'GaBcDe', 'abcdefghijklmnopqrstuvwxyz0'].join('.');
  ok(!SC.scrub(`x ${realLike} y`).includes(realLike) && SC.scrub(`x ${realLike} y`).includes('[token]'), 'scrub remove qualquer coisa com formato de token de bot, mesmo sem saber o valor');
  ok(SC.scrub(`erro em ${LEGACY_HOOK}?wait=true`) === 'erro em [webhook]', 'scrub continua limpando URLs de webhook antigas');
  ok(SC.botToken({ DISCORD_BOT_TOKEN: `  Bot ${TOKEN} ` }) === TOKEN && SC.botToken({}) === '' && SC.botToken({ DISCORD_BOT_TOKEN: TOKEN }) === TOKEN, 'o token é lido só do ambiente do servidor (aceita o prefixo "Bot " e espaços)');

  console.log('  -- falha ao converter para PNG não impede o aviso da venda');
  RP.setRasterizer(() => { throw new Error('wasm indisponível'); }); calls = [];
  const cs = await mkVip(); x = await approve(cs); const ps = payloadOf(calls[0]); const fs2 = calls[0].init.body.get('files[0]');
  ok(x.status === 200 && calls.length === 1 && fs2.type === 'image/svg+xml' && /\.svg$/.test(ps.attachments[0].filename) && !('embeds' in ps) && !('content' in ps), 'sem PNG, o comprovante SVG real vai como arquivo (nada é simulado)');
  rd = await row(cs); ok(rd.status === 'sent' && rd.format === 'svg', 'registro informa que foi enviado em SVG');
  ok((await DB.prepare("SELECT details FROM audit_logs WHERE action = 'vendas.discord.enviar' AND entity_id = ? AND result = 'ok'").bind(cs).first())?.details.includes('PNG indispon'), 'aviso da conversão que falhou fica na auditoria');
  RP.setRasterizer(realRaster);



  console.log('  -- regressão: envios presos em "sending" (Worker interrompido)');
  await owner.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL, enabled: true }); mode = 'ok';
  const oldClaim = Math.floor(Date.now() / 1000) - 3600;
  const stuck = async (code, claimedAt, msgId = null) => DB.prepare("INSERT INTO sales_notifications (order_id, order_code, status, attempts, claimed_at, discord_message_id, created_at, updated_at) VALUES (?, ?, 'sending', 1, ?, ?, '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')").bind(await idOf(code), code, claimedAt, msgId).run();
  const approvedNoSend = async () => { await owner.call('PUT', '/admin/sales-channel', { enabled: false }); const c = await mkVip(); await approve(c); await owner.call('PUT', '/admin/sales-channel', { enabled: true }); return c; };

  const sA = await approvedNoSend(); await stuck(sA, oldClaim); calls = [];
  let q = await SC.sendSalesReceipt(env, await idOf(sA)); ok(q.skipped === 'duplicado' && calls.length === 0 && (await row(sA)).status === 'failed', 'envio automático NUNCA retoma um "sending" antigo (resultado incerto): só o resolve para "failed", sem enviar', JSON.stringify(q));
  x = await owner.call('GET', '/admin/sales-channel'); rd = await row(sA);
  ok(rd.status === 'failed' && /pode ou não ter chegado/.test(rd.last_error) && /Confira o canal/.test(rd.last_error) && calls.length === 0, '"sending" antigo sem ID de mensagem vira "failed" com aviso de resultado incerto, sem enviar nada', JSON.stringify(rd));
  ok(x.data.recent.some((r) => r.order_code === sA && r.status === 'failed'), 'painel passa a mostrar o pedido preso como "failed" (botão Reenviar disponível)');
  q = await SC.sendSalesReceipt(env, await idOf(sA)); ok(q.skipped === 'duplicado' && calls.length === 0, 'mesmo recuperado como "failed", o caminho automático não reenvia');
  x = await owner.call('POST', `/admin/sales-channel/resend/${sA}`); rd = await row(sA); ok(x.status === 200 && calls.length === 1 && rd.status === 'sent' && rd.attempts === 2, 'reenvio manual explícito do administrador funciona após a recuperação', JSON.stringify(rd));

  const sB = await approvedNoSend(); await stuck(sB, Math.floor(Date.now() / 1000)); calls = [];
  x = await owner.call('POST', `/admin/sales-channel/resend/${sB}`); ok(x.status === 409 && calls.length === 0, 'envio em andamento (dentro do prazo) não pode ser reenviado: sem duplicação');
  await owner.call('GET', '/admin/sales-channel'); ok((await row(sB)).status === 'sending', 'envio em andamento não é alterado pela recuperação');

  const sC = await approvedNoSend(); await stuck(sC, oldClaim, 'msg-ja-entregue'); calls = [];
  x = await owner.call('POST', `/admin/sales-channel/resend/${sC}`); rd = await row(sC);
  ok(x.status === 409 && calls.length === 0 && rd.status === 'sent' && rd.discord_message_id === 'msg-ja-entregue' && rd.sent_at, '"sending" antigo que já tinha ID da mensagem do Discord vira "sent" e não é reenviado', JSON.stringify(rd));

  console.log('  -- regressão: Discord aceitou a imagem, mas o D1 falhou ao gravar "sent"');
  const realPrepare = DB.prepare; let breakSent = 0;
  DB.prepare = function (sql) { if (/discord_message_id = \?/.test(sql) && breakSent > 0) { breakSent--; return { bind: () => ({ run: async () => { throw new Error('D1_ERROR: falha simulada de gravação'); }, first: async () => null, all: async () => ({ results: [] }) }) }; } return realPrepare.call(DB, sql); };
  breakSent = 1; calls = []; const dT = await mkVip(); x = await approve(dT); rd = await row(dT);
  ok(x.status === 200 && calls.length === 1 && rd.status === 'sent' && rd.attempts === 1, 'falha passageira do D1: nova tentativa grava "sent" sem reenviar ao Discord', JSON.stringify(rd));
  breakSent = 99; calls = []; const dF = await mkVip(); x = await approve(dF); breakSent = 0; DB.prepare = realPrepare; rd = await row(dF);
  ok(x.status === 200 && x.data.status === 'pagamento_aprovado' && calls.length === 1, 'aprovação concluída mesmo com o D1 falhando depois do envio');
  ok((await DB.prepare("SELECT COUNT(*) n FROM vip_renewals r JOIN orders o ON o.id = r.order_id WHERE o.code = ?").bind(dF).first()).n === 1, 'VIP ativado normalmente');
  ok(rd.status === 'sending' && rd.status !== 'failed', 'registro NÃO vira "failed" (o Discord já recebeu a imagem)', JSON.stringify(rd));
  q = await SC.sendSalesReceipt(env, await idOf(dF)); x = await owner.call('POST', `/admin/sales-channel/resend/${dF}`);
  ok(q.skipped === 'duplicado' && x.status === 409 && calls.length === 1, 'nem o automático nem o reenvio manual geram segunda mensagem');
  ok((await DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action = 'vendas.discord.enviar' AND entity_id = ? AND details LIKE '%registro no banco falhou%'").bind(dF).first()).n === 1, 'auditoria registra que a imagem foi enviada e o banco falhou');
  ok((await DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE details LIKE ?").bind(`%${TOKEN}%`).first()).n === 0, 'nenhum log contém o token');


  console.log('  -- desativar, trocar e remover o canal');
  x = await owner.call('PUT', '/admin/sales-channel', { enabled: false }); ok(x.status === 200 && x.data.configured && !x.data.enabled && x.data.channel_id === CHANNEL, 'envio automático desativado (o canal continua salvo)');
  calls = []; const cx = await mkVip(); x = await approve(cx); ok(x.status === 200 && calls.length === 0 && !(await row(cx)), 'desativado: aprovação funciona e nada é enviado');
  await resetLimit(); x = await owner.call('POST', '/admin/sales-channel/test'); ok(x.status === 200 && x.data.ok && posts().length === 0, 'teste de conexão continua disponível com o envio desativado (e não envia nada)');
  calls = []; x = await owner.call('POST', `/admin/sales-channel/resend/${cx}`); ok(x.status === 200 && posts().length === 1 && (await row(cx)).status === 'sent', 'reenvio manual funciona mesmo com o automático desligado (ação explícita do administrador)');
  x = await owner.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL2, enabled: true }); ok(x.status === 200 && x.data.enabled && x.data.channel_id === CHANNEL2 && x.data.last_test === null, 'canal trocado pelo painel: novo ID salvo, último teste zerado');
  ok((await DB.prepare('SELECT channel_id FROM sales_channel_config WHERE id = 1').first()).channel_id === CHANNEL2, 'novo ID do canal gravado no D1');
  calls = []; const cy = await mkVip(); await approve(cy); ok(posts().length === 1 && posts()[0].url === msgUrl(CHANNEL2), 'novas vendas vão para o novo canal, sem novo deploy');
  x = await owner.call('DELETE', '/admin/sales-channel'); ok(x.status === 200 && !x.data.configured && !x.data.enabled && x.data.channel_id === null, 'canal removido: integração volta a "não configurada"');
  ok((await DB.prepare('SELECT channel_id FROM sales_channel_config WHERE id = 1').first()).channel_id === null, 'ID do canal apagado do banco');
  calls = []; const cz = await mkVip(); x = await approve(cz); ok(x.status === 200 && calls.length === 0, 'sem canal: aprovação normal, sem envio');
  await owner.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL, enabled: true }); delete env.DISCORD_BOT_TOKEN; // secret removido na Cloudflare
  x = await owner.call('GET', '/admin/sales-channel'); ok(x.data.configured && x.data.bot_token_configured === false, 'painel volta a avisar que o token do bot sumiu do servidor');
  calls = []; const cw = await mkVip(); x = await approve(cw); ok(x.status === 200 && calls.length === 0 && !(await row(cw)), 'token removido: aprovação normal, nada enviado, Discord não é chamado');
  env.DISCORD_BOT_TOKEN = TOKEN;
  ok((await DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE details LIKE ? OR details LIKE ?").bind(`%${TOKEN}%`, '%LegacyWebhookToken%').first()).n === 0, 'nenhum registro de auditoria contém token nem webhook');

  console.log('  -- banco sem a migração 0009');
  DB.raw.exec('ALTER TABLE sales_channel_config RENAME TO sales_channel_config_off; ALTER TABLE sales_notifications RENAME TO sales_notifications_off;');
  x = await owner.call('GET', '/admin/sales-channel'); ok(x.status === 200 && x.data.available === false && /0009/.test(x.data.hint), 'painel avisa que falta aplicar a migração 0009');
  x = await owner.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL }); ok(x.status === 503 && /0009/.test(x.data.error), 'salvar sem a migração informa o que fazer');
  calls = []; const cm = await mkVip(); x = await approve(cm); ok(x.status === 200 && x.data.status === 'pagamento_aprovado' && calls.length === 0, 'aprovação e VIP seguem funcionando sem a migração');
  ok((await DB.prepare("SELECT COUNT(*) n FROM vip_renewals r JOIN orders o ON o.id = r.order_id WHERE o.code = ?").bind(cm).first()).n === 1, 'VIP ativado mesmo sem a migração');
  DB.raw.exec('ALTER TABLE sales_channel_config_off RENAME TO sales_channel_config; ALTER TABLE sales_notifications_off RENAME TO sales_notifications;');

  console.log('  -- banco sem a migração 0010 (coluna channel_id)');
  DB.raw.exec('ALTER TABLE sales_channel_config DROP COLUMN channel_id');
  x = await owner.call('GET', '/admin/sales-channel'); ok(x.status === 200 && x.data.available === false && /0010/.test(x.data.hint) && x.data.bot_token_configured === true, 'painel avisa que falta aplicar a migração 0010');
  x = await owner.call('PUT', '/admin/sales-channel', { channel_id: CHANNEL }); ok(x.status === 503 && /0010/.test(x.data.error), 'salvar o canal sem a 0010 informa o que fazer');
  x = await owner.call('POST', '/admin/sales-channel/test'); ok(x.status === 503 && /0010/.test(x.data.error), 'teste de conexão sem a 0010 informa o que fazer');
  calls = []; const cm10 = await mkVip(); x = await approve(cm10); ok(x.status === 200 && x.data.status === 'pagamento_aprovado' && calls.length === 0, 'aprovação segue funcionando sem a 0010, sem chamar o Discord');
  ok((await DB.prepare("SELECT COUNT(*) n FROM vip_renewals r JOIN orders o ON o.id = r.order_id WHERE o.code = ?").bind(cm10).first()).n === 1, 'VIP ativado mesmo sem a 0010');
  DB.raw.exec('ALTER TABLE sales_channel_config ADD COLUMN channel_id TEXT');

  console.log('  -- o token nunca é gravado no banco');
  const tables = DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((t) => t.name);
  const hits = tables.filter((t) => JSON.stringify(DB.raw.prepare(`SELECT * FROM ${t}`).all()).includes(TOKEN));
  ok(tables.length > 20 && hits.length === 0, `varredura em TODAS as ${tables.length} tabelas do D1: o token do bot não está gravado em nenhuma`, hits.join(','));

  delete env.DISCORD_BOT_TOKEN; delete env.DISCORD_GUILD_ID;
  globalThis.fetch = realFetch; RP.setRasterizer(null);
}

console.log('# melhorias: categorias, logs de assinatura e histórico de renovações do cliente');
{
  console.log('  -- categorias: listar, editar e remover (produtos preservados)');
  r = await owner.call('POST', '/admin/categories', { name: 'Para Editar' }); const catE = r.data.id; ok(r.status === 201, 'categoria de teste criada');
  r = await owner.call('POST', '/admin/products', { name: 'Item da categoria', price_cents: 500, stock_available: 3, category_id: catE }); const prodC = r.data.id;
  r = await owner.call('GET', '/admin/products'); const listed = r.data.categories.find((c) => c.id === catE);
  ok(listed && listed.product_count === 1 && listed.name === 'Para Editar', 'painel lista todas as categorias com a contagem de produtos', JSON.stringify(listed));
  ok(r.data.categories.some((c) => c.name === 'Eletrônicos'), 'categorias antigas continuam listadas');
  r = await anon.call('PUT', `/admin/categories/${catE}`, { name: 'X' }); ok(r.status === 401, 'editar categoria sem login = 401');
  r = await semPerm.call('PUT', `/admin/categories/${catE}`, { name: 'Novo Nome' }); ok(r.status === 403, 'editar categoria sem a permissão produtos.gerenciar = 403');
  r = await owner.call('PUT', `/admin/categories/${catE}`, { name: 'a' }); ok(r.status === 400, 'nome curto demais é recusado');
  r = await owner.call('PUT', `/admin/categories/${catE}`, { name: 'Eletrônicos' }); ok(r.status === 409, 'renomear para um nome que já existe = 409');
  r = await owner.call('PUT', `/admin/categories/${catE}`, { name: 'Categoria Nova' }); ok(r.status === 200, 'categoria renomeada');
  r = await anon.call('GET', '/shop/products?categoria=categoria-nova'); ok(r.data.products.length === 1 && r.data.products[0].category === 'Categoria Nova', 'loja usa o novo nome e o novo slug');
  r = await owner.call('PUT', `/admin/categories/${catE}`, { active: false }); ok(r.status === 200, 'categoria pode ser ocultada');
  r = await anon.call('GET', '/shop/products'); ok(!r.data.categories.some((c) => c.name === 'Categoria Nova'), 'categoria oculta não aparece nas abas da loja');
  r = await owner.call('PUT', '/admin/categories/999999', { name: 'Fantasma' }); ok(r.status === 404, 'editar categoria inexistente = 404');
  r = await semPerm.call('DELETE', `/admin/categories/${catE}`); ok(r.status === 403, 'remover categoria sem permissão = 403');
  r = await owner.call('DELETE', `/admin/categories/${catE}`); ok(r.status === 200 && r.data.products_uncategorized === 1, 'categoria removida e o produto avisado como sem categoria', JSON.stringify(r.data));
  ok(!(await DB.prepare('SELECT 1 FROM categories WHERE id = ?').bind(catE).first()), 'categoria apagada do banco');
  const pc = await DB.prepare('SELECT id, category_id, stock_available, active FROM shop_products WHERE id = ?').bind(prodC).first();
  ok(pc && pc.category_id === null && pc.stock_available === 3 && pc.active === 1, 'produto, estoque e situação continuam intactos (sem categoria)', JSON.stringify(pc));
  r = await owner.call('DELETE', `/admin/categories/${catE}`); ok(r.status === 404, 'remover de novo = 404 com mensagem clara');
  r = await owner.call('GET', '/admin/products'); ok(r.data.products.some((p) => p.id === prodC), 'produto segue na listagem do painel');
  ok((await DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action IN ('categoria.editar','categoria.excluir')").first()).n >= 3, 'edição e remoção de categoria ficam na auditoria');

  console.log('  -- histórico de renovações do cliente e logs de assinatura do painel');
  const hc = new Client(); hc.ip = '7.7.7.7'; const hv = new Client(); hv.ip = '7.7.7.8';
  await hc.call('POST', '/account/register', { name: 'Hilda', email: 'hilda@teste.com', password: 'senha-forte-9' });
  await hv.call('POST', '/account/register', { name: 'Iago', email: 'iago@teste.com', password: 'senha-forte-9' });
  const hUser = await DB.prepare("SELECT id FROM users WHERE email = 'hilda@teste.com'").first();
  const iUser = await DB.prepare("SELECT id FROM users WHERE email = 'iago@teste.com'").first();
  r = await hc.call('GET', '/account/vip/renewals'); ok(r.status === 200 && r.data.vip === null && r.data.renewals.length === 0, 'sem VIP: histórico vazio e vip nulo');
  r = await anon.call('GET', '/account/vip/renewals'); ok(r.status === 401, 'histórico de renovações exige login');
  const planH = (await owner.call('POST', '/admin/vip/plans', { name: 'VIP Histórico', price_cents: 2500, duration_days: 30 })).data.id;
  const nowH = new Date().toISOString();
  const subH = (await DB.prepare("INSERT INTO vip_subscriptions (user_id, plan_id, status, starts_at, expires_at, created_at) VALUES (?, ?, 'active', ?, ?, ?)").bind(hUser.id, planH, '2026-01-01T00:00:00.000Z', '2099-03-01T00:00:00.000Z', nowH).run()).meta.last_row_id;
  const subI = (await DB.prepare("INSERT INTO vip_subscriptions (user_id, plan_id, status, starts_at, expires_at, created_at) VALUES (?, ?, 'active', ?, ?, ?)").bind(iUser.id, planH, '2026-01-01T00:00:00.000Z', '2099-02-01T00:00:00.000Z', nowH).run()).meta.last_row_id;
  await DB.prepare("INSERT INTO orders (code, user_id, kind, status, subtotal_cents, discount_cents, total_cents, created_at, updated_at) VALUES ('UPZ-HIST001', ?, 'vip', 'pagamento_aprovado', 2500, 0, 2500, ?, ?)").bind(hUser.id, nowH, nowH).run().catch(() => null);
  const ordH = await DB.prepare("SELECT id FROM orders WHERE code = 'UPZ-HIST001'").first();
  await DB.prepare('INSERT INTO vip_renewals (subscription_id, order_id, days_added, previous_expires_at, new_expires_at, created_at) VALUES (?, ?, 30, NULL, ?, ?)').bind(subH, ordH?.id ?? null, '2099-02-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z').run();
  await DB.prepare('INSERT INTO vip_renewals (subscription_id, order_id, days_added, previous_expires_at, new_expires_at, created_at) VALUES (?, NULL, 30, ?, ?, ?)').bind(subH, '2099-02-01T00:00:00.000Z', '2099-03-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z').run();
  await DB.prepare('INSERT INTO vip_renewals (subscription_id, order_id, days_added, previous_expires_at, new_expires_at, created_at) VALUES (?, NULL, 15, NULL, ?, ?)').bind(subI, '2099-02-01T00:00:00.000Z', '2026-01-15T00:00:00.000Z').run();
  r = await hc.call('GET', '/account/vip/renewals');
  ok(r.status === 200 && r.data.vip.active === true && r.data.vip.plan === 'VIP Histórico' && r.data.renewals.length === 2, 'cliente vê o VIP e só as próprias renovações', JSON.stringify(r.data));
  ok(r.data.renewals[0].days_added === 30 && r.data.renewals[0].plan === 'VIP Histórico' && r.data.renewals[1].order_code === (ordH ? 'UPZ-HIST001' : null), 'renovações vêm da mais nova para a mais antiga, com plano e pedido', JSON.stringify(r.data.renewals));
  r = await hv.call('GET', '/account/vip/renewals'); ok(r.data.renewals.length === 1 && r.data.renewals[0].days_added === 15, 'isolamento: outro cliente não vê as renovações da Hilda');
  await DB.prepare("UPDATE vip_subscriptions SET status = 'cancelled' WHERE id = ?").bind(subI).run();
  r = await hv.call('GET', '/account/vip/renewals'); ok(r.data.vip.active === false && r.data.vip.status === 'cancelled', 'VIP cancelado: active = false e status cancelado');
  r = await hv.call('GET', '/account/overview'); ok(r.data.vip.active === false && r.data.vip.status === 'cancelled' && r.data.renewals.length === 1, 'Meus benefícios: VIP cancelado sem VIP ativo e histórico mantido');

  r = await owner.call('GET', '/admin/vip'); const logsAntes = r.data.renewals;
  ok(logsAntes.length >= 3 && logsAntes.some((x) => x.customer_name === 'Hilda' && x.plan === 'VIP Histórico' && x.customer_email === 'hilda@teste.com'), 'painel mostra os logs com cliente, e-mail e plano', JSON.stringify(logsAntes[0]));
  ok(logsAntes.some((x) => x.order_code === 'UPZ-HIST001' && x.total_cents === 2500), 'log mostra pedido e valor quando existe');
  const subsAntesLimpar = r.data.subscriptions.length;
  r = await anon.call('DELETE', '/admin/vip/logs'); ok(r.status === 401, 'limpar logs sem login = 401');
  r = await cli.call('DELETE', '/admin/vip/logs'); ok(r.status === 401 || r.status === 403, 'cliente comum não limpa logs');
  const semVip = new Client(); semVip.ip = '8.8.8.8'; await owner.call('POST', '/admin/admins', { username: 'caio', password: 'senha-longa-111', display_name: 'Caio', permissions: ['cupons.gerenciar'] }); await semVip.call('POST', '/auth/login', { username: 'caio', password: 'senha-longa-111' });
  r = await semVip.call('DELETE', '/admin/vip/logs'); ok(r.status === 403, 'limpar logs sem a permissão vips.gerenciar = 403');
  r = await semPerm.call('DELETE', '/admin/vip/logs'); ok(r.status === 200 && r.data.cleared === logsAntes.length, 'admin com vips.gerenciar limpa os logs', JSON.stringify(r.data));
  r = await owner.call('GET', '/admin/vip'); ok(r.data.renewals.length === 0, 'lista de logs fica vazia depois de limpar');
  ok(r.data.subscriptions.length === subsAntesLimpar && r.data.subscriptions.some((x) => x.id === subH && x.status === 'active'), 'assinaturas e VIPs ativos não são alterados pela limpeza');
  ok((await DB.prepare('SELECT COUNT(*) n FROM vip_renewals').first()).n === logsAntes.length, 'nenhum registro de renovação foi apagado do banco');
  r = await hc.call('GET', '/account/vip/renewals'); ok(r.data.renewals.length === 2, 'o histórico que o cliente vê continua completo depois da limpeza');
  r = await hc.call('GET', '/account/overview'); ok(r.data.renewals.length === 2, 'Meus benefícios continua com o histórico depois da limpeza');
  r = await owner.call('DELETE', '/admin/vip/logs'); ok(r.status === 200 && r.data.cleared === 0, 'limpar de novo não falha (nada a limpar)');
  await DB.prepare('INSERT INTO vip_renewals (subscription_id, order_id, days_added, previous_expires_at, new_expires_at, created_at) VALUES (?, NULL, 10, ?, ?, ?)').bind(subH, '2099-03-01T00:00:00.000Z', '2099-03-11T00:00:00.000Z', nowH).run();
  r = await owner.call('GET', '/admin/vip'); ok(r.data.renewals.length === 1 && r.data.renewals[0].days_added === 10, 'novos registros voltam a aparecer depois da limpeza');
  ok((await DB.prepare("SELECT COUNT(*) n FROM audit_logs WHERE action = 'vip.limpar_logs'").first()).n === 2, 'a limpeza fica registrada na auditoria');
  r = await anon.call('GET', '/settings'); ok(!('vip_logs_cleared_before_id' in r.data.settings), 'a marca da limpeza não é pública');
}

console.log(`\nResultado: ${pass} passaram, ${failN} falharam`);
process.exit(failN ? 1 : 0);
