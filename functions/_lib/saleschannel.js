// Canal de vendas do Discord: envia o comprovante de cada compra VIP APROVADA para um webhook configurado no painel.
//
// Regras que este módulo garante:
//  - O webhook fica só no D1 (sales_channel_config) e só é lido aqui, no servidor. Nunca vai ao navegador, às respostas da API,
//    ao log de auditoria nem ao console: toda mensagem de erro passa por scrub() antes de ser gravada.
//  - Só envia pedido VIP com pagamento efetivamente aprovado (a mesma checagem do comprovante: loadReceiptData).
//  - Um controle por pedido (sales_notifications) com "claim" atômico: o mesmo pedido nunca é enviado duas vezes,
//    mesmo que seja processado de novo ou que duas requisições cheguem juntas.
//  - Nada aqui lança erro para quem chama e nada aqui toca em pedidos, assinaturas ou VIP: se o Discord estiver fora do ar,
//    a aprovação e a ativação continuam valendo e a falha fica registrada (tabela + auditoria) para nova tentativa.
//  - O teste não cria venda, não gera comprovante e não ativa VIP.
import { HttpError, audit, cleanText, json, limitOrThrow, nowIso, nowSec, readJson } from './core.js';
import { buildReceiptSvg, formatBRL, formatDays, loadReceiptData, receiptKey } from './receipt.js';
import { svgToPng } from './receiptpng.js';

const WEBHOOK_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d{15,25})\/([A-Za-z0-9._-]{30,150})$/;
const LEASE_SEC = 120; // um envio "em andamento" há mais que isso é considerado travado e pode ser retomado
const HTTP_TIMEOUT_MS = 10_000;
const MIGRATION_MSG = 'Aplique a migração 0009 (npm run db:migrate:remote) para ativar o canal de vendas. O restante do site continua funcionando.';

const isMissingTable = (e) => /no such table/i.test(String(e?.message || e));
export const pngKey = (code) => `receipts/${code}.png`;

// Remove o webhook (inteiro, só o token ou qualquer URL de webhook) de qualquer texto antes de ele ser gravado ou exibido.
export function scrub(text, webhookUrl) {
  let s = String(text ?? '');
  if (webhookUrl) {
    s = s.split(webhookUrl).join('[webhook]');
    const token = webhookUrl.split('/').pop();
    if (token && token.length >= 8) s = s.split(token).join('[token]');
  }
  return s.replace(/https?:\/\/[^\s"']*discord(?:app)?\.com\/api\/[^\s"']*webhooks[^\s"']*/gi, '[webhook]');
}

export function parseWebhook(raw) {
  const url = String(raw ?? '').trim();
  if (!url) throw new HttpError(400, 'Informe a URL do webhook.');
  if (url.length > 400) throw new HttpError(400, 'URL do webhook grande demais.');
  const m = url.match(WEBHOOK_RE);
  if (!m) throw new HttpError(400, 'Webhook inválido. Use a URL completa gerada no Discord (Configurações do canal → Integrações → Webhooks), no formato https://discord.com/api/webhooks/ID/TOKEN, sem parâmetros no final.');
  return { url, id: m[1] };
}

// ---------- configuração ----------
async function readConfig(env) {
  try {
    const r = await env.DB.prepare('SELECT webhook_url, enabled, updated_by, updated_at, last_test_at, last_test_ok, last_test_error FROM sales_channel_config WHERE id = 1').first();
    return { available: true, url: r?.webhook_url || null, enabled: r ? Boolean(r.enabled) : false, row: r || null };
  } catch (e) {
    if (isMissingTable(e)) return { available: false, url: null, enabled: false, row: null };
    throw e;
  }
}

// Painel: devolve só o estado. A URL nunca sai daqui (somente um sufixo do ID, que sozinho não permite enviar nada).
export async function adminGetSalesChannel(env) {
  const c = await readConfig(env);
  if (!c.available) return json({ available: false, configured: false, enabled: false, hint: MIGRATION_MSG, recent: [] });
  const m = c.url ? c.url.match(WEBHOOK_RE) : null;
  const { results } = await env.DB.prepare('SELECT order_code, status, attempts, sent_at, format, last_error, updated_at FROM sales_notifications ORDER BY updated_at DESC, order_id DESC LIMIT 20').all();
  return json({
    available: true,
    configured: Boolean(c.url),
    enabled: Boolean(c.url) && c.enabled,
    webhook_hint: m ? `…/webhooks/••••${m[1].slice(-4)}` : null,
    updated_at: c.row?.updated_at || null,
    updated_by: c.row?.updated_by || null,
    last_test: c.row?.last_test_at ? { at: c.row.last_test_at, ok: Boolean(c.row.last_test_ok), error: c.row.last_test_error || null } : null,
    recent: results || [],
  });
}

export async function adminSaveSalesChannel(request, env, actor, ip) {
  const b = await readJson(request, 5_000);
  const hasUrl = typeof b.webhook_url === 'string' && b.webhook_url.trim() !== '';
  const hasEnabled = typeof b.enabled === 'boolean';
  if (!hasUrl && !hasEnabled) throw new HttpError(400, 'Nada para salvar: informe o webhook ou ative/desative o envio.');
  const url = hasUrl ? parseWebhook(b.webhook_url).url : null;
  const cur = await readConfig(env);
  if (!cur.available) throw new HttpError(503, MIGRATION_MSG);
  if (hasEnabled && b.enabled && !url && !cur.url) throw new HttpError(409, 'Configure o webhook antes de ativar o envio automático.');
  const now = nowIso();
  // Primeira gravação: com webhook novo o envio nasce ativado. Trocar o webhook zera o resultado do último teste (canal novo = ainda não testado).
  await env.DB.prepare(
    `INSERT INTO sales_channel_config (id, webhook_url, enabled, updated_by, updated_at) VALUES (1, ?1, ?2, ?3, ?4)
     ON CONFLICT(id) DO UPDATE SET webhook_url = COALESCE(?1, webhook_url), enabled = COALESCE(?5, enabled), updated_by = ?3, updated_at = ?4,
       last_test_at = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_at END,
       last_test_ok = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_ok END,
       last_test_error = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_error END`,
  ).bind(url, hasEnabled ? (b.enabled ? 1 : 0) : 1, String(actor), now, hasEnabled ? (b.enabled ? 1 : 0) : null).run();
  await audit(env, actor, 'vendas.canal.salvar', 'sales_channel', null, { webhook_alterado: hasUrl, enabled: hasEnabled ? b.enabled : undefined }, 'ok', ip); // nunca a URL
  return adminGetSalesChannel(env);
}

export async function adminRemoveSalesChannel(env, actor, ip) {
  const cur = await readConfig(env);
  if (!cur.available) throw new HttpError(503, MIGRATION_MSG);
  await env.DB.prepare('UPDATE sales_channel_config SET webhook_url = NULL, enabled = 0, updated_by = ?, updated_at = ?, last_test_at = NULL, last_test_ok = NULL, last_test_error = NULL WHERE id = 1').bind(String(actor), nowIso()).run();
  await audit(env, actor, 'vendas.canal.remover', 'sales_channel', null, null, 'ok', ip);
  return adminGetSalesChannel(env);
}

// ---------- Discord ----------
async function postWebhook(url, payload, file) {
  const target = `${url}?wait=true`;
  let init;
  if (file) {
    const form = new FormData();
    form.set('payload_json', JSON.stringify(payload));
    form.set('files[0]', new Blob([file.bytes], { type: file.type }), file.name);
    init = { method: 'POST', body: form };
  } else {
    init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
  }
  try {
    const res = await fetch(target, { ...init, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ok: true, status: res.status, messageId: data?.id ? String(data.id) : null };
    const hint = res.status === 401 || res.status === 404 ? 'webhook inválido ou removido no Discord' : res.status === 429 ? 'Discord limitou os envios (tente de novo em instantes)' : res.status === 413 ? 'imagem grande demais para o Discord' : String(data?.message || 'recusado');
    return { ok: false, status: res.status, retryAfter: Number(data?.retry_after) || 0, error: scrub(`Discord respondeu HTTP ${res.status}: ${hint}`, url).slice(0, 300) };
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    return { ok: false, status: 0, unconfirmed: timedOut, error: scrub(timedOut ? `Sem resposta do Discord em ${HTTP_TIMEOUT_MS / 1000}s (a mensagem pode ou não ter chegado: confira o canal antes de reenviar)` : `Falha de rede ao falar com o Discord: ${e?.message || e}`, url).slice(0, 300) };
  }
}
async function postWithRetry(url, payload, file) {
  let r = await postWebhook(url, payload, file);
  if (!r.ok && r.status === 429 && r.retryAfter > 0 && r.retryAfter <= 5) { // um único novo envio, só quando o Discord pede uma espera curta
    await new Promise((ok) => setTimeout(ok, Math.ceil(r.retryAfter * 1000) + 100));
    r = await postWebhook(url, payload, file);
  }
  return r;
}
const mdEscape = (s) => String(s).replace(/([\\*_~`|>#\[\]()])/g, '\\$1');

// ---------- imagem do comprovante ----------
const toBytes = async (body) => new Uint8Array(await new Response(body).arrayBuffer());
// Usa o comprovante já gerado (R2: receipts/<código>.svg) e guarda o PNG ao lado (receipts/<código>.png) para as próximas tentativas.
async function receiptImage(env, data) {
  const pk = pngKey(data.code);
  try { const hit = env.UPLOADS ? await env.UPLOADS.get(pk) : null; if (hit) return { bytes: await toBytes(hit.body), type: 'image/png', name: `comprovante-${data.code}.png`, format: 'png' }; } catch { /* sem cache: gera de novo */ }
  let svg = null;
  try { const o = env.UPLOADS ? await env.UPLOADS.get(receiptKey(data.code)) : null; if (o) svg = await new Response(o.body).text(); } catch { /* cai para o SVG montado dos dados do pedido */ }
  if (!svg) svg = buildReceiptSvg(data);
  try {
    const bytes = await svgToPng(svg);
    try { if (env.UPLOADS) await env.UPLOADS.put(pk, bytes, { httpMetadata: { contentType: 'image/png' } }); } catch { /* o cache é só um ganho de tempo */ }
    return { bytes, type: 'image/png', name: `comprovante-${data.code}.png`, format: 'png', };
  } catch (e) {
    // Sem PNG o Discord não mostra a imagem, mas a venda não pode ficar sem aviso: vai o próprio comprovante (SVG) como arquivo.
    return { bytes: new TextEncoder().encode(svg), type: 'image/svg+xml', name: `comprovante-${data.code}.svg`, format: 'svg', pngError: String(e?.message || e).slice(0, 200) };
  }
}

function salePayload(data, img, approvedAt) {
  const embed = {
    title: 'Nova venda VIP aprovada',
    color: 0x2f93ff,
    fields: [
      { name: 'Pedido', value: data.code, inline: true },
      { name: 'Cliente', value: mdEscape(data.clientName).slice(0, 200) || '—', inline: true },
      { name: 'Plano VIP', value: mdEscape(data.productName).slice(0, 200) || '—', inline: true },
      { name: 'Duração', value: formatDays(data.days), inline: true },
      { name: 'Valor pago', value: formatBRL(data.totalCents), inline: true },
    ],
    footer: { text: 'UPZONE · Loja oficial' },
  };
  if (approvedAt) embed.timestamp = approvedAt;
  if (img.format === 'png') embed.image = { url: `attachment://${img.name}` };
  else embed.fields.push({ name: 'Comprovante', value: 'Anexado como arquivo SVG.', inline: false });
  return { username: 'UPZONE Vendas', content: '🟢 **Nova venda VIP aprovada!**', embeds: [embed], allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: img.name }] };
}

// ---------- envio do comprovante (um por pedido) ----------
async function deliver(env, orderId, url, actor, ip) {
  const data = await loadReceiptData(env, orderId); // lança se não for VIP com pagamento aprovado: nada é reivindicado nem enviado
  const code = data.code;
  const t = nowSec(), now = nowIso();
  // "Claim" atômico: só uma requisição passa. Já enviado ('sent') ou em andamento recente ('sending') não entra, então não há duplicidade.
  const claim = await env.DB.prepare(
    `INSERT INTO sales_notifications (order_id, order_code, status, attempts, claimed_at, created_at, updated_at) VALUES (?1, ?2, 'sending', 1, ?3, ?4, ?4)
     ON CONFLICT(order_id) DO UPDATE SET status = 'sending', attempts = sales_notifications.attempts + 1, claimed_at = ?3, updated_at = ?4, last_error = NULL
     WHERE sales_notifications.status = 'failed' OR (sales_notifications.status = 'sending' AND sales_notifications.claimed_at < ?5)`,
  ).bind(orderId, code, t, now, t - LEASE_SEC).run();
  if (claim.meta.changes !== 1) return { ok: false, skipped: 'duplicado', code, message: 'Este pedido já foi enviado (ou está sendo enviado agora).' };
  const attempts = (await env.DB.prepare('SELECT attempts FROM sales_notifications WHERE order_id = ?').bind(orderId).first())?.attempts ?? 1;
  const fail = async (error) => {
    const msg = scrub(error, url).slice(0, 300);
    await env.DB.prepare("UPDATE sales_notifications SET status = 'failed', last_error = ?, updated_at = ? WHERE order_id = ? AND status = 'sending'").bind(msg, nowIso(), orderId).run();
    await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, erro: msg }, 'erro', ip);
    return { ok: false, code, error: msg };
  };
  try {
    const approvedAt = (await env.DB.prepare('SELECT approved_at FROM orders WHERE id = ?').bind(orderId).first())?.approved_at || null;
    const img = await receiptImage(env, data);
    const r = await postWithRetry(url, salePayload(data, img, approvedAt), { bytes: img.bytes, type: img.type, name: img.name });
    if (!r.ok) return await fail(r.error);
    await env.DB.prepare("UPDATE sales_notifications SET status = 'sent', sent_at = ?, discord_message_id = ?, format = ?, last_error = NULL, updated_at = ? WHERE order_id = ?").bind(nowIso(), r.messageId, img.format, nowIso(), orderId).run();
    await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, formato: img.format, mensagem_id: r.messageId, aviso: img.pngError ? `PNG indisponível (${scrub(img.pngError, url)}); enviado como SVG` : undefined }, 'ok', ip);
    return { ok: true, code, format: img.format, warning: img.pngError ? 'A imagem foi enviada como arquivo SVG porque a conversão para PNG falhou.' : undefined };
  } catch (e) {
    return await fail(`Erro ao preparar o envio: ${e?.message || e}`);
  }
}

// Automático: chamado após a aprovação efetiva do pagamento. Nunca lança erro.
export async function sendSalesReceipt(env, orderId, { actor = 'sistema', ip = null, manual = false } = {}) {
  let url = null;
  try {
    const c = await readConfig(env);
    if (!c.available) return { ok: false, skipped: 'migração 0009 pendente' };
    if (!c.url) return { ok: false, skipped: 'canal não configurado' };
    if (!c.enabled && !manual) return { ok: false, skipped: 'envio automático desativado' };
    url = c.url;
    return await deliver(env, orderId, url, actor, ip);
  } catch (e) {
    const msg = scrub(String(e?.message || e), url).slice(0, 300);
    try { await audit(env, actor, 'vendas.discord.enviar', 'order', String(orderId), { erro: msg }, 'erro', ip); } catch { /* auditoria é melhor-esforço */ }
    console.error('Canal de vendas:', msg);
    return { ok: false, error: msg };
  }
}

// Reenvio manual (painel): só pedidos que ainda não foram enviados com sucesso. Não mexe em pedido, assinatura nem VIP.
export async function adminResendSalesReceipt(env, actor, ip, code) {
  const o = await env.DB.prepare('SELECT id FROM orders WHERE code = ?').bind(code).first();
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');
  const c = await readConfig(env);
  if (!c.available) throw new HttpError(503, MIGRATION_MSG);
  if (!c.url) throw new HttpError(409, 'Configure o webhook do canal de vendas antes de reenviar.');
  const r = await sendSalesReceipt(env, o.id, { actor, ip, manual: true });
  if (r.skipped === 'duplicado') return json({ ok: false, error: r.message }, 409);
  if (r.skipped) return json({ ok: false, error: `Não enviado: ${r.skipped}.` }, 409);
  if (!r.ok) return json({ ok: false, error: r.error || 'Falha ao enviar.' }, /aprovad|VIP|não encontrado/i.test(r.error || '') ? 409 : 502);
  return json({ ok: true, format: r.format, warning: r.warning });
}

// ---------- teste do webhook (não cria venda, comprovante nem VIP; só grava o resultado do teste na configuração) ----------
export async function adminTestSalesChannel(env, actor, ip) {
  await limitOrThrow(env, `saleschannel-test:${actor}`, 6, 60, 'Muitos testes seguidos. Aguarde um minuto.');
  const c = await readConfig(env);
  if (!c.available) throw new HttpError(503, MIGRATION_MSG);
  if (!c.url) throw new HttpError(409, 'Configure e salve o webhook antes de testar.');
  const payload = {
    username: 'UPZONE Vendas',
    content: '🧪 **TESTE** — mensagem de teste do canal de vendas da UPZONE.',
    embeds: [{
      title: 'TESTE DE INTEGRAÇÃO',
      description: 'Isto é apenas um teste. **Não é uma venda**: não há pedido, não há comprovante e nenhum VIP foi ativado.',
      color: 0xf5a524,
      fields: [{ name: 'Enviado por', value: mdEscape(cleanText(actor.replace(/^admin:\d+:/, ''), 80)) || 'painel', inline: true }],
      footer: { text: 'TESTE · UPZONE' },
      timestamp: nowIso(),
    }],
    allowed_mentions: { parse: [] },
  };
  const r = await postWithRetry(c.url, payload, null);
  const err = r.ok ? null : scrub(r.error, c.url).slice(0, 300);
  await env.DB.prepare('UPDATE sales_channel_config SET last_test_at = ?, last_test_ok = ?, last_test_error = ? WHERE id = 1').bind(nowIso(), r.ok ? 1 : 0, err).run();
  await audit(env, actor, 'vendas.canal.testar', 'sales_channel', null, r.ok ? null : { erro: err }, r.ok ? 'ok' : 'erro', ip);
  return json(r.ok ? { ok: true } : { ok: false, error: err }, r.ok ? 200 : 502);
}
