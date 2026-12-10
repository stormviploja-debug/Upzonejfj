// Comprovante automático de compra VIP.
//
// Como funciona:
//  - A arte azul da UPZONE (receiptassets.js) tem os campos CLIENTE, PRODUTO e VALOR PAGO vazios e o selo PAGO.
//  - Por cima dela este módulo desenha, com os dados REAIS do pedido aprovado, o nome do cliente, o plano VIP, a duração
//    efetiva e o valor pago. O texto é convertido em vetor (receiptfont.js), então a imagem fica idêntica em qualquer
//    aparelho e nenhum texto do cliente vira marcação (não há como injetar nada no arquivo).
//  - O arquivo é gravado no R2 (UPLOADS) em receipts/<código do pedido>.svg. Não precisa de migração.
//  - Nada aqui lança erro para quem chama: se falhar, a aprovação e a ativação do VIP continuam valendo.
import { HttpError, audit } from './core.js';
import { GLYPHS, FONT_METRICS } from './receiptfont.js';
import { RECEIPT_BG_JPEG_BASE64 } from './receiptassets.js';

const W = 1378, H = 704;
// Áreas de conteúdo medidas na arte de referência (px): caixa CLIENTE, caixa PRODUTO e barra VALOR PAGO.
const AREA = {
  cliente: { cx: 290, cy: 402, maxW: 405 },
  produto: { cx: 1096, cy: 386, maxW: 395 },
  duracao: { cx: 1096, cy: 431, maxW: 395 },
  valor: { cx: 762, cy: 558, maxW: 380 },
};
const WHITE = '#eef5ff', BLUE = '#79c3ff', GLOW = '#2f93ff';
const ELLIPSIS = '…';

export const receiptKey = (code) => `receipts/${code}.svg`;

// ---------- formatação ----------
export function formatBRL(cents) {
  const n = Math.max(0, Math.round(Number(cents) || 0));
  const reais = String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${reais},${String(n % 100).padStart(2, '0')}`;
}
export const formatDays = (d) => `${d} ${d === 1 ? 'dia' : 'dias'}`;

// ---------- texto vetorial ----------
// Mantém só o que a fonte do comprovante sabe desenhar (letras latinas com acento, números e pontuação comum).
function cleanForGlyphs(text) {
  let out = '';
  for (const ch of String(text ?? '').normalize('NFC').replace(/\s+/g, ' ')) if (GLYPHS[ch]) out += ch;
  return out.trim();
}
const advance = (ch) => (GLYPHS[ch] ? GLYPHS[ch][0] : 0);
const widthOf = (text, size, spacing) => {
  const chars = [...text];
  return chars.reduce((w, ch) => w + (advance(ch) * size) / 1000, 0) + spacing * Math.max(0, chars.length - 1);
};
// Escolhe o maior tamanho (entre minSize e maxSize) que cabe em maxW; se nem no mínimo couber, corta com reticências.
function fit(text, maxW, maxSize, minSize, spacing = 0) {
  const chars = [...text];
  const gaps = spacing * Math.max(0, chars.length - 1);
  const units = chars.reduce((w, ch) => w + advance(ch), 0) || 1;
  const size = Math.floor(Math.min(maxSize, Math.max(minSize, ((maxW - gaps) * 1000) / units)) * 100) / 100; // arredonda para baixo: sem estourar por erro de ponto flutuante
  if (widthOf(text, size, spacing) <= maxW) return { text, size };
  while (chars.length > 1 && widthOf(chars.join('').trimEnd() + ELLIPSIS, size, spacing) > maxW) chars.pop();
  return { text: chars.join('').trimEnd() + ELLIPSIS, size };
}
const n2 = (v) => Math.round(v * 100) / 100;
// Desenha a linha centralizada em cx, com o centro das maiúsculas em cy.
function line(text, { cx, cy, maxW }, maxSize, minSize, spacing = 0) {
  const f = fit(text, maxW, maxSize, minSize, spacing);
  const w = widthOf(f.text, f.size, spacing);
  const s = f.size / 1000;
  const baseline = cy + (FONT_METRICS.cap * f.size) / 2000;
  let x = 0, paths = '';
  for (const ch of f.text) {
    const g = GLYPHS[ch];
    if (!g) continue;
    if (g[1]) paths += `<path transform="translate(${n2(x)} 0)" d="${g[1]}"/>`;
    x += g[0] + (spacing * 1000) / f.size;
  }
  return `<g transform="translate(${n2(cx - w / 2)} ${n2(baseline)}) scale(${Math.round(s * 1e5) / 1e5})">${paths}</g>`;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Monta o SVG. Recebe só dados já lidos do pedido (nada fixo aqui dentro).
export function buildReceiptSvg({ code, clientName, productName, days, totalCents }) {
  const whiteLayer =
    line(clientName, AREA.cliente, 44, 22) +
    line(productName, AREA.produto, 38, 22) +
    line(formatBRL(totalCents), AREA.valor, 46, 10, 1); // o valor nunca é cortado: encolhe até caber
  const blueLayer = line(`DURAÇÃO · ${formatDays(days)}`.toUpperCase(), AREA.duracao, 26, 16, 2);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
    + `<title>Comprovante UPZONE ${esc(code)}</title>`
    // Brilho SEM desfoque: camadas de contorno translúcido. O feGaussianBlur em tela cheia custava ~85% do tempo de CPU da
    // conversão para PNG (o que estourava o limite do Worker); contornos translúcidos dão o mesmo efeito quase sem custo.
    + `<defs><g id="w">${whiteLayer}</g><g id="b">${blueLayer}</g></defs>`
    + `<image x="0" y="0" width="${W}" height="${H}" xlink:href="data:image/jpeg;base64,${RECEIPT_BG_JPEG_BASE64}"/>`
    + `<g fill="none" stroke="${GLOW}" stroke-linejoin="round" stroke-linecap="round">`
    + `<use xlink:href="#w" stroke-width="12" opacity=".14"/><use xlink:href="#w" stroke-width="7" opacity=".22"/><use xlink:href="#w" stroke-width="3" opacity=".35"/>`
    + `<use xlink:href="#b" stroke-width="9" opacity=".14"/><use xlink:href="#b" stroke-width="4" opacity=".25"/>`
    + `</g>`
    + `<use xlink:href="#w" fill="${WHITE}"/><use xlink:href="#b" fill="${BLUE}"/>`
    + `</svg>`;
}

// ---------- dados reais do pedido ----------
// Só pedidos VIP com pagamento efetivamente aprovado. Valor = o que ficou gravado no pedido (nunca o preço atual do plano).
const APPROVED = new Set(['pagamento_aprovado', 'em_processamento', 'aguardando_aquisicao', 'produto_adquirido', 'aguardando_entrega', 'entregue']);
export async function loadReceiptData(env, orderId) {
  const o = await env.DB.prepare('SELECT * FROM orders WHERE id = ?').bind(orderId).first();
  if (!o) throw new Error('pedido não encontrado');
  if (o.kind !== 'vip') throw new Error('o pedido não é de VIP');
  if (!APPROVED.has(o.status) || !o.approved_at) throw new Error('pagamento ainda não aprovado');
  const user = await env.DB.prepare('SELECT name, email FROM users WHERE id = ?').bind(o.user_id).first();
  if (!user) throw new Error('cliente não encontrado');
  const plan = await env.DB.prepare('SELECT name, duration_days FROM vip_plans WHERE id = ?').bind(o.vip_plan_id).first();
  if (!plan) throw new Error('plano VIP não encontrado');
  // Duração efetiva = dias realmente somados pela ativação deste pedido (quantidade × período do plano).
  const ren = await env.DB.prepare('SELECT days_added FROM vip_renewals WHERE order_id = ? ORDER BY id DESC LIMIT 1').bind(o.id).first();
  const days = ren?.days_added > 0 ? Number(ren.days_added) : Number(plan.duration_days) * Math.max(1, Number(o.vip_quantity) || 1);
  const clientName = cleanForGlyphs(user.name) || cleanForGlyphs(String(user.email || '').split('@')[0]) || '—';
  const productName = cleanForGlyphs(plan.name) || '—';
  return { code: o.code, clientName, productName, days, totalCents: Number(o.total_cents) || 0 };
}

// Gera e grava o comprovante. Nunca lança: devolve { ok, key } ou { ok:false, error } e registra no log de auditoria.
export async function generateVipReceipt(env, orderId, actor = 'sistema', ip = null) {
  let code = String(orderId);
  try {
    if (!env.UPLOADS) throw new Error('armazenamento R2 (UPLOADS) não configurado');
    const data = await loadReceiptData(env, orderId);
    code = data.code;
    const key = receiptKey(code);
    await env.UPLOADS.put(key, buildReceiptSvg(data), { httpMetadata: { contentType: 'image/svg+xml' } });
    await audit(env, actor, 'comprovante.gerar', 'order', code, { key, dias: data.days, total_cents: data.totalCents }, 'ok', ip);
    return { ok: true, key, data };
  } catch (e) {
    try { await audit(env, actor, 'comprovante.gerar', 'order', code, { erro: String(e?.message || e).slice(0, 300) }, 'erro', ip); } catch { /* auditoria é melhor-esforço */ }
    return { ok: false, error: String(e?.message || e) };
  }
}

// GET /api/admin/orders/UPZ-XXXX/receipt (somente administração; o arquivo nunca é público).
export async function streamVipReceipt(env, code) {
  const obj = env.UPLOADS ? await env.UPLOADS.get(receiptKey(code)) : null;
  if (!obj) throw new HttpError(404, 'Comprovante não encontrado para este pedido.');
  return new Response(obj.body, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Content-Disposition': `inline; filename="comprovante-${code}.svg"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
      'Cache-Control': 'private, no-store',
    },
  });
}
