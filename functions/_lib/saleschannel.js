
// Canal de vendas do Discord: envia somente a foto do comprovante de cada compra VIP APROVADA.
//
// Regras que este módulo garante:
//  - O webhook fica só no D1 (sales_channel_config) e só é lido aqui, no servidor.
//  - Só envia pedido VIP com pagamento efetivamente aprovado.
//  - Um controle por pedido (sales_notifications) com claim atômico.
//  - Se o Discord estiver fora do ar, a aprovação e a ativação continuam valendo.
//  - O teste não cria venda, não gera comprovante e não ativa VIP.

import { HttpError, audit, cleanText, json, limitOrThrow, nowIso, nowSec, readJson } from './core.js';
import { buildReceiptSvg, loadReceiptData, receiptKey } from './receipt.js';
import { svgToPng } from './receiptpng.js';

const WEBHOOK_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d{15,25})\/([A-Za-z0-9._-]{30,150})$/;
const LEASE_SEC = 120;
const HTTP_TIMEOUT_MS = 10_000;
// Envio interrompido no meio (Worker encerrado depois do "sending"): não dá para saber se o Discord recebeu.
const STALE_MSG = 'Envio interrompido antes de confirmar o resultado: a imagem pode ou não ter chegado ao Discord. Confira o canal antes de reenviar.';
const MIGRATION_MSG = 'Aplique a migração 0009 (npm run db:migrate:remote) para ativar o canal de vendas. O restante do site continua funcionando.';

const isMissingTable = (e) => /no such table/i.test(String(e?.message || e));
export const pngKey = (code) => `receipts/${code}.png`;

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

// ---------- recuperação de envios presos ----------
// Um registro em 'sending' com o prazo (LEASE_SEC) vencido significa que o Worker foi encerrado no meio do envio.
// Nunca é reenviado automaticamente: se o Discord já tinha devolvido o ID da mensagem, vira 'sent';
// caso contrário vira 'failed' com aviso de resultado incerto, e só um administrador pode reenviar (pelo painel).
export async function recoverStaleSending(env) {
  const now = nowIso();
  const cut = nowSec() - LEASE_SEC;
  try {
    const a = await env.DB.prepare(
      "UPDATE sales_notifications SET status = 'sent', sent_at = COALESCE(sent_at, ?1), last_error = NULL, updated_at = ?1 WHERE status = 'sending' AND claimed_at < ?2 AND discord_message_id IS NOT NULL",
    ).bind(now, cut).run();
    const b = await env.DB.prepare(
      "UPDATE sales_notifications SET status = 'failed', last_error = ?1, updated_at = ?2 WHERE status = 'sending' AND claimed_at < ?3 AND discord_message_id IS NULL",
    ).bind(STALE_MSG, now, cut).run();
    return { sent: a.meta?.changes || 0, failed: b.meta?.changes || 0 };
  } catch (e) {
    if (isMissingTable(e)) return { sent: 0, failed: 0 };
    console.error('Canal de vendas (recuperação):', String(e?.message || e).slice(0, 200));
    return { sent: 0, failed: 0 };
  }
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

export async function adminGetSalesChannel(env) {
  const c = await readConfig(env);
  if (!c.available) return json({ available: false, configured: false, enabled: false, hint: MIGRATION_MSG, recent: [] });
  await recoverStaleSending(env);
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

  await env.DB.prepare(
    `INSERT INTO sales_channel_config (id, webhook_url, enabled, updated_by, updated_at) VALUES (1, ?1, ?2, ?3, ?4)
     ON CONFLICT(id) DO UPDATE SET webhook_url = COALESCE(?1, webhook_url), enabled = COALESCE(?5, enabled), updated_by = ?3, updated_at = ?4,
       last_test_at = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_at END,
       last_test_ok = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_ok END,
       last_test_error = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_error END`,
  ).bind(url, hasEnabled ? (b.enabled ? 1 : 0) : 1, String(actor), now, hasEnabled ? (b.enabled ? 1 : 0) : null).run();

  await audit(env, actor, 'vendas.canal.salvar', 'sales_channel', null, { webhook_alterado: hasUrl, enabled: hasEnabled ? b.enabled : undefined }, 'ok', ip);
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
    init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    };
  }

  try {
    const res = await fetch(target, { ...init, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
    const data = await res.json().catch(() => null);

    if (res.ok) return { ok: true, status: res.status, messageId: data?.id ? String(data.id) : null };

    const hint =
      res.status === 401 || res.status === 404 ? 'webhook inválido ou removido no Discord' :
      res.status === 429 ? 'Discord limitou os envios (tente de novo em instantes)' :
      res.status === 413 ? 'imagem grande demais para o Discord' :
      String(data?.message || 'recusado');

    return {
      ok: false,
      status: res.status,
      retryAfter: Number(data?.retry_after) || 0,
      error: scrub(`Discord respondeu HTTP ${res.status}: ${hint}`, url).slice(0, 300),
    };
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';

    return {
      ok: false,
      status: 0,
      unconfirmed: timedOut,
      error: scrub(
        timedOut
          ? `Sem resposta do Discord em ${HTTP_TIMEOUT_MS / 1000}s (a mensagem pode ou não ter chegado: confira o canal antes de reenviar)`
          : `Falha de rede ao falar com o Discord: ${e?.message || e}`,
        url,
      ).slice(0, 300),
    };
  }
}

async function postWithRetry(url, payload, file) {
  let r = await postWebhook(url, payload, file);

  if (!r.ok && r.status === 429 && r.retryAfter > 0 && r.retryAfter <= 5) {
    await new Promise((ok) => setTimeout(ok, Math.ceil(r.retryAfter * 1000) + 100));
    r = await postWebhook(url, payload, file);
  }

  return r;
}

// ---------- imagem do comprovante ----------
const toBytes = async (body) => new Uint8Array(await new Response(body).arrayBuffer());

async function receiptImage(env, data) {
  const pk = pngKey(data.code);

  try {
    const hit = env.UPLOADS ? await env.UPLOADS.get(pk) : null;
    if (hit) {
      return {
        bytes: await toBytes(hit.body),
        type: 'image/png',
        name: `comprovante-${data.code}.png`,
        format: 'png',
      };
    }
  } catch {
    // Sem cache: gera novamente.
  }

  let svg = null;

  try {
    const o = env.UPLOADS ? await env.UPLOADS.get(receiptKey(data.code)) : null;
    if (o) svg = await new Response(o.body).text();
  } catch {
    // Cai para o SVG montado dos dados do pedido.
  }

  if (!svg) svg = buildReceiptSvg(data);

  try {
    const bytes = await svgToPng(svg);

    try {
      if (env.UPLOADS) {
        await env.UPLOADS.put(pk, bytes, { httpMetadata: { contentType: 'image/png' } });
      }
    } catch {
      // O cache é apenas um ganho de tempo.
    }

    return {
      bytes,
      type: 'image/png',
      name: `comprovante-${data.code}.png`,
      format: 'png',
    };
  } catch (e) {
    return {
      bytes: new TextEncoder().encode(svg),
      type: 'image/svg+xml',
      name: `comprovante-${data.code}.svg`,
      format: 'svg',
      pngError: String(e?.message || e).slice(0, 200),
    };
  }
}

// Somente o arquivo é enviado. Sem conteúdo, sem embed e sem texto de venda.
function salePayload(img) {
  return {
    username: 'UPZONE Vendas',
    allowed_mentions: { parse: [] },
    attachments: [{ id: 0, filename: img.name }],
  };
}

// ---------- envio do comprovante (um por pedido) ----------
// Grava o 'sent' depois que o Discord aceitou a imagem. Tenta algumas vezes, porque uma falha aqui
// não pode deixar o pedido como 'failed' (isso liberaria um reenvio e duplicaria a mensagem).
async function markSent(env, orderId, messageId, format) {
  let last = null;
  for (const wait of [0, 200, 600]) {
    if (wait) await new Promise((ok) => setTimeout(ok, wait));
    try {
      await env.DB.prepare("UPDATE sales_notifications SET status = 'sent', sent_at = ?, discord_message_id = ?, format = ?, last_error = NULL, updated_at = ? WHERE order_id = ?")
        .bind(nowIso(), messageId, format, nowIso(), orderId).run();
      return { ok: true };
    } catch (e) {
      last = e;
    }
  }
  // Último recurso: guardar ao menos o ID da mensagem, para a recuperação marcar como 'sent' depois.
  if (messageId) {
    try {
      await env.DB.prepare('UPDATE sales_notifications SET discord_message_id = ?, updated_at = ? WHERE order_id = ?')
        .bind(messageId, nowIso(), orderId).run();
    } catch {
      // O registro continua em 'sending' e não será reenviado automaticamente.
    }
  }
  return { ok: false, error: String(last?.message || last).slice(0, 200) };
}

async function deliver(env, orderId, url, actor, ip, manual = false) {
  // Qualquer envio que tenha ficado preso em 'sending' (Worker encerrado no meio) é resolvido aqui, a cada nova venda,
  // sem depender de alguém abrir o painel: vira 'sent' (se havia ID da mensagem) ou 'failed' (liberando o reenvio manual).
  await recoverStaleSending(env);
  const data = await loadReceiptData(env, orderId);
  const code = data.code;
  const t = nowSec();
  const now = nowIso();

  const claim = await env.DB.prepare(
    `INSERT INTO sales_notifications (order_id, order_code, status, attempts, claimed_at, created_at, updated_at) VALUES (?1, ?2, 'sending', 1, ?3, ?4, ?4)
     ON CONFLICT(order_id) DO UPDATE SET status = 'sending', attempts = sales_notifications.attempts + 1, claimed_at = ?3, updated_at = ?4, last_error = NULL
     WHERE ?5 = 1 AND sales_notifications.status = 'failed'`,
  ).bind(orderId, code, t, now, manual ? 1 : 0).run();

  if (claim.meta.changes !== 1) {
    return { ok: false, skipped: 'duplicado', code, message: 'Este pedido já foi enviado (ou está sendo enviado agora).' };
  }

  const attempts = (await env.DB.prepare('SELECT attempts FROM sales_notifications WHERE order_id = ?').bind(orderId).first())?.attempts ?? 1;

  const fail = async (error) => {
    const msg = scrub(error, url).slice(0, 300);

    await env.DB.prepare("UPDATE sales_notifications SET status = 'failed', last_error = ?, updated_at = ? WHERE order_id = ? AND status = 'sending'")
      .bind(msg, nowIso(), orderId).run();

    await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, erro: msg }, 'erro', ip);

    return { ok: false, code, error: msg };
  };

  let img, r;
  try {
    img = await receiptImage(env, data);

    r = await postWithRetry(
      url,
      salePayload(img),
      { bytes: img.bytes, type: img.type, name: img.name },
    );
  } catch (e) {
    return await fail(`Erro ao preparar o envio: ${e?.message || e}`);
  }

  if (!r.ok) return await fail(r.error);

  // A partir daqui o Discord JÁ aceitou a imagem: nenhuma falha pode virar 'failed' nem liberar reenvio.
  const saved = await markSent(env, orderId, r.messageId, img.format);

  if (!saved.ok) {
    const msg = scrub(saved.error, url).slice(0, 200);
    console.error('Canal de vendas: imagem aceita pelo Discord, mas o registro no D1 falhou:', msg);
    try {
      await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, formato: img.format, mensagem_id: r.messageId, aviso: `Enviado ao Discord, mas o registro no banco falhou (${msg}). Não reenviar sem conferir o canal.` }, 'ok', ip);
    } catch {
      // Auditoria é melhor-esforço.
    }
    return {
      ok: true,
      code,
      format: img.format,
      warning: 'A imagem foi enviada ao Discord, mas o registro no banco falhou. O pedido não será reenviado automaticamente; confira o canal antes de qualquer reenvio.',
    };
  }

  try {
    await audit(
      env,
      actor,
      'vendas.discord.enviar',
      'order',
      code,
      {
        tentativa: attempts,
        formato: img.format,
        mensagem_id: r.messageId,
        aviso: img.pngError
          ? `PNG indisponível (${scrub(img.pngError, url)}); enviado como SVG`
          : undefined,
      },
      'ok',
      ip,
    );
  } catch {
    // Auditoria é melhor-esforço: o envio já foi confirmado e registrado.
  }

  return {
    ok: true,
    code,
    format: img.format,
    warning: img.pngError
      ? 'A imagem foi enviada como arquivo SVG porque a conversão para PNG falhou.'
      : undefined,
  };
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
    return await deliver(env, orderId, url, actor, ip, manual);
  } catch (e) {
    const msg = scrub(String(e?.message || e), url).slice(0, 300);

    try {
      await audit(env, actor, 'vendas.discord.enviar', 'order', String(orderId), { erro: msg }, 'erro', ip);
    } catch {
      // Auditoria é melhor-esforço.
    }

    console.error('Canal de vendas:', msg);
    return { ok: false, error: msg };
  }
}

// Reenvio manual: só pedidos que ainda não foram enviados com sucesso.
export async function adminResendSalesReceipt(env, actor, ip, code) {
  const o = await env.DB.prepare('SELECT id FROM orders WHERE code = ?').bind(code).first();
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');

  const c = await readConfig(env);
  if (!c.available) throw new HttpError(503, MIGRATION_MSG);
  if (!c.url) throw new HttpError(409, 'Configure o webhook do canal de vendas antes de reenviar.');

  await recoverStaleSending(env);
  const r = await sendSalesReceipt(env, o.id, { actor, ip, manual: true });

  if (r.skipped === 'duplicado') return json({ ok: false, error: r.message }, 409);
  if (r.skipped) return json({ ok: false, error: `Não enviado: ${r.skipped}.` }, 409);
  if (!r.ok) return json({ ok: false, error: r.error || 'Falha ao enviar.' }, /aprovad|VIP|não encontrado/i.test(r.error || '') ? 409 : 502);

  return json({ ok: true, format: r.format, warning: r.warning });
}

// ---------- teste do webhook ----------
// O teste envia somente uma mensagem simples, sem embed e sem criar venda.
export async function adminTestSalesChannel(env, actor, ip) {
  await limitOrThrow(env, `saleschannel-test:${actor}`, 6, 60, 'Muitos testes seguidos. Aguarde um minuto.');

  const c = await readConfig(env);
  if (!c.available) throw new HttpError(503, MIGRATION_MSG);
  if (!c.url) throw new HttpError(409, 'Configure e salve o webhook antes de testar.');

  const payload = {
    username: 'UPZONE Vendas',
    content: '🧪 Teste do canal de vendas da UPZONE. Nenhuma venda ou VIP foi criado.',
    allowed_mentions: { parse: [] },
  };

  const r = await postWithRetry(c.url, payload, null);
  const err = r.ok ? null : scrub(r.error, c.url).slice(0, 300);

  await env.DB.prepare('UPDATE sales_channel_config SET last_test_at = ?, last_test_ok = ?, last_test_error = ? WHERE id = 1')
    .bind(nowIso(), r.ok ? 1 : 0, err).run();

  await audit(
    env,
    actor,
    'vendas.canal.testar',
    'sales_channel',
    null,
    r.ok ? null : { erro: err },
    r.ok ? 'ok' : 'erro',
    ip,
  );

  return json(r.ok ? { ok: true } : { ok: false, error: err }, r.ok ? 200 : 502);
}
