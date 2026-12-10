
// Canal de vendas do Discord: envia somente a foto do comprovante de cada compra VIP APROVADA.
//
// Regras:
// - Webhook armazenado somente no D1.
// - Só envia pedidos VIP com pagamento aprovado.
// - Um controle por pedido em sales_notifications.
// - Falhas no Discord não cancelam a aprovação ou ativação VIP.
// - O teste não cria venda, comprovante ou VIP.

import {
  HttpError, audit, cleanText, json, limitOrThrow,
  nowIso, nowSec, readJson
} from './core.js';

import {
  buildReceiptSvg, loadReceiptData, receiptKey
} from './receipt.js';

import { svgToPng } from './receiptpng.js';

const WEBHOOK_RE = /^https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api\/(?:v\d+\/)?webhooks\/(\d{15,25})\/([A-Za-z0-9._-]{30,150})$/;

const LEASE_SEC = 120;
const HTTP_TIMEOUT_MS = 10_000;

const MIGRATION_MSG =
  'Aplique a migração 0009 (npm run db:migrate:remote) para ativar o canal de vendas. O restante do site continua funcionando.';

const isMissingTable = (e) =>
  /no such table/i.test(String(e?.message || e));

export const pngKey = (code) => `receipts/${code}.png`;

export function scrub(text, webhookUrl) {
  let s = String(text ?? '');

  if (webhookUrl) {
    s = s.split(webhookUrl).join('[webhook]');

    const token = webhookUrl.split('/').pop();

    if (token && token.length >= 8) {
      s = s.split(token).join('[token]');
    }
  }

  return s.replace(
    /https?:\/\/[^\s"']*discord(?:app)?\.com\/api\/[^\s"']*webhooks[^\s"']*/gi,
    '[webhook]'
  );
}

export function parseWebhook(raw) {
  const url = String(raw ?? '').trim();

  if (!url) {
    throw new HttpError(400, 'Informe a URL do webhook.');
  }

  if (url.length > 400) {
    throw new HttpError(400, 'URL do webhook grande demais.');
  }

  const m = url.match(WEBHOOK_RE);

  if (!m) {
    throw new HttpError(
      400,
      'Webhook inválido. Use a URL completa gerada no Discord, sem parâmetros no final.'
    );
  }

  return { url, id: m[1] };
}

// ---------- configuração ----------

async function readConfig(env) {
  try {
    const r = await env.DB.prepare(
      `SELECT webhook_url, enabled, updated_by, updated_at,
       last_test_at, last_test_ok, last_test_error
       FROM sales_channel_config WHERE id = 1`
    ).first();

    return {
      available: true,
      url: r?.webhook_url || null,
      enabled: r ? Boolean(r.enabled) : false,
      row: r || null
    };
  } catch (e) {
    if (isMissingTable(e)) {
      return {
        available: false,
        url: null,
        enabled: false,
        row: null
      };
    }

    throw e;
  }
}

export async function adminGetSalesChannel(env) {
  const c = await readConfig(env);

  if (!c.available) {
    return json({
      available: false,
      configured: false,
      enabled: false,
      hint: MIGRATION_MSG,
      recent: []
    });
  }

  const m = c.url ? c.url.match(WEBHOOK_RE) : null;

  const { results } = await env.DB.prepare(
    `SELECT order_code, status, attempts, sent_at, format,
     last_error, updated_at
     FROM sales_notifications
     ORDER BY updated_at DESC, order_id DESC LIMIT 20`
  ).all();

  return json({
    available: true,
    configured: Boolean(c.url),
    enabled: Boolean(c.url) && c.enabled,
    webhook_hint: m
      ? `…/webhooks/••••${m[1].slice(-4)}`
      : null,
    updated_at: c.row?.updated_at || null,
    updated_by: c.row?.updated_by || null,
    last_test: c.row?.last_test_at
      ? {
          at: c.row.last_test_at,
          ok: Boolean(c.row.last_test_ok),
          error: c.row.last_test_error || null
        }
      : null,
    recent: results || []
  });
}

export async function adminSaveSalesChannel(
  request, env, actor, ip
) {
  const b = await readJson(request, 5_000);

  const hasUrl =
    typeof b.webhook_url === 'string' &&
    b.webhook_url.trim() !== '';

  const hasEnabled = typeof b.enabled === 'boolean';

  if (!hasUrl && !hasEnabled) {
    throw new HttpError(
      400,
      'Nada para salvar: informe o webhook ou ative/desative o envio.'
    );
  }

  const url = hasUrl
    ? parseWebhook(b.webhook_url).url
    : null;

  const cur = await readConfig(env);

  if (!cur.available) {
    throw new HttpError(503, MIGRATION_MSG);
  }

  if (hasEnabled && b.enabled && !url && !cur.url) {
    throw new HttpError(
      409,
      'Configure o webhook antes de ativar o envio automático.'
    );
  }

  const now = nowIso();

  await env.DB.prepare(
    `INSERT INTO sales_channel_config
      (id, webhook_url, enabled, updated_by, updated_at)
     VALUES (1, ?1, ?2, ?3, ?4)
     ON CONFLICT(id) DO UPDATE SET
       webhook_url = COALESCE(?1, webhook_url),
       enabled = COALESCE(?5, enabled),
       updated_by = ?3,
       updated_at = ?4,
       last_test_at = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_at END,
       last_test_ok = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_ok END,
       last_test_error = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_error END`
  ).bind(
    url,
    hasEnabled ? (b.enabled ? 1 : 0) : 1,
    String(actor),
    now,
    hasEnabled ? (b.enabled ? 1 : 0) : null
  ).run();

  await audit(
    env,
    actor,
    'vendas.canal.salvar',
    'sales_channel',
    null,
    {
      webhook_alterado: hasUrl,
      enabled: hasEnabled ? b.enabled : undefined
    },
    'ok',
    ip
  );

  return adminGetSalesChannel(env);
}

export async function adminRemoveSalesChannel(env, actor, ip) {
  const cur = await readConfig(env);

  if (!cur.available) {
    throw new HttpError(503, MIGRATION_MSG);
  }

  await env.DB.prepare(
    `UPDATE sales_channel_config
     SET webhook_url = NULL,
         enabled = 0,
         updated_by = ?,
         updated_at = ?,
         last_test_at = NULL,
         last_test_ok = NULL,
         last_test_error = NULL
     WHERE id = 1`
  ).bind(String(actor), nowIso()).run();

  await audit(
    env,
    actor,
    'vendas.canal.remover',
    'sales_channel',
    null,
    null,
    'ok',
    ip
  );

  return adminGetSalesChannel(env);
}

// ---------- Discord ----------

async function postWebhook(url, payload, file) {
  const target = `${url}?wait=true`;
  let init;

  if (file) {
    const form = new FormData();

    form.set('payload_json', JSON.stringify(payload));

    form.set(
      'files[0]',
      new Blob([file.bytes], { type: file.type }),
      file.name
    );

    init = {
      method: 'POST',
      body: form
    };
  } else {
    init = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    };
  }

  try {
    const res = await fetch(target, {
      ...init,
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS)
    });

    const data = await res.json().catch(() => null);

    if (res.ok) {
      return {
        ok: true,
        status: res.status,
        messageId: data?.id
          ? String(data.id)
          : null
      };
    }

    const hint =
      res.status === 401 || res.status === 404
        ? 'webhook inválido ou removido no Discord'
        : res.status === 429
          ? 'Discord limitou os envios (tente novamente em instantes)'
          : res.status === 413
            ? 'imagem grande demais para o Discord'
            : String(data?.message || 'recusado');

    return {
      ok: false,
      status: res.status,
      retryAfter: Number(data?.retry_after) || 0,
      error: scrub(
        `Discord respondeu HTTP ${res.status}: ${hint}`,
        url
      ).slice(0, 300)
    };
  } catch (e) {
    const timedOut =
      e?.name === 'TimeoutError' ||
      e?.name === 'AbortError';

    return {
      ok: false,
      status: 0,
      unconfirmed: timedOut,
      error: scrub(
        timedOut
          ? `Sem resposta do Discord em ${HTTP_TIMEOUT_MS / 1000}s. A mensagem pode ou não ter chegado. Confira o canal antes de reenviar.`
          : `Falha de rede ao falar com o Discord: ${e?.message || e}`,
        url
      ).slice(0, 300)
    };
  }
}

async function postWithRetry(url, payload, file) {
  let r = await postWebhook(url, payload, file);

  if (
    !r.ok &&
    r.status === 429 &&
    r.retryAfter > 0 &&
    r.retryAfter <= 5
  ) {
    await new Promise((resolve) =>
      setTimeout(
        resolve,
        Math.ceil(r.retryAfter * 1000) + 100
      )
    );

    r = await postWebhook(url, payload, file);
  }

  return r;
}

// ---------- imagem do comprovante ----------

const toBytes = async (body) =>
  new Uint8Array(
    await new Response(body).arrayBuffer()
  );

async function receiptImage(env, data) {
  const pk = pngKey(data.code);

  // Primeiro tenta aproveitar o PNG já armazenado.
  try {
    const hit = env.UPLOADS
      ? await env.UPLOADS.get(pk)
      : null;

    if (hit) {
      return {
        bytes: await toBytes(hit.body),
        type: 'image/png',
        name: `comprovante-${data.code}.png`,
        format: 'png'
      };
    }
  } catch (e) {
    console.warn(
      'Cache PNG indisponível:',
      String(e?.message || e).slice(0, 200)
    );
  }

  // Procura o SVG original.
  let svg = null;

  try {
    const o = env.UPLOADS
      ? await env.UPLOADS.get(receiptKey(data.code))
      : null;

    if (o) {
      svg = await new Response(o.body).text();
    }
  } catch (e) {
    console.warn(
      'SVG armazenado indisponível:',
      String(e?.message || e).slice(0, 200)
    );
  }

  // Se não houver SVG no R2, gera com os dados do pedido.
  if (!svg) {
    svg = buildReceiptSvg(data);
  }

  // Tenta converter para PNG.
  try {
    const bytes = await svgToPng(svg);

    // O armazenamento do cache não pode impedir o envio.
    try {
      if (env.UPLOADS) {
        await env.UPLOADS.put(
          pk,
          bytes,
          {
            httpMetadata: {
              contentType: 'image/png'
            }
          }
        );
      }
    } catch (e) {
      console.warn(
        'Não foi possível salvar o cache PNG:',
        String(e?.message || e).slice(0, 200)
      );
    }

    return {
      bytes,
      type: 'image/png',
      name: `comprovante-${data.code}.png`,
      format: 'png'
    };
  } catch (e) {
    // Se o PNG falhar, ainda tenta enviar o SVG.
    return {
      bytes: new TextEncoder().encode(svg),
      type: 'image/svg+xml',
      name: `comprovante-${data.code}.svg`,
      format: 'svg',
      pngError: String(e?.message || e).slice(0, 200)
    };
  }
}

// Somente o arquivo é enviado.
function salePayload(img) {
  return {
    username: 'UPZONE Vendas',
    allowed_mentions: {
      parse: []
    },
    attachments: [
      {
        id: 0,
        filename: img.name
      }
    ]
  };
}

// ---------- envio do comprovante ----------

async function deliver(env, orderId, url, actor, ip) {
  // Carrega e valida o pedido antes de reservar o envio.
  const data = await loadReceiptData(env, orderId);

  const code = data.code;
  const t = nowSec();
  const now = nowIso();

  // Reserva atômica: impede dois envios simultâneos.
  const claim = await env.DB.prepare(
    `INSERT INTO sales_notifications
      (order_id, order_code, status, attempts, claimed_at, created_at, updated_at)
     VALUES (?1, ?2, 'sending', 1, ?3, ?4, ?4)
     ON CONFLICT(order_id) DO UPDATE SET
       status = 'sending',
       attempts = sales_notifications.attempts + 1,
       claimed_at = ?3,
       updated_at = ?4,
       last_error = NULL
     WHERE sales_notifications.status = 'failed'
       OR (
         sales_notifications.status = 'sending'
         AND sales_notifications.claimed_at < ?5
       )`
  ).bind(
    orderId,
    code,
    t,
    now,
    t - LEASE_SEC
  ).run();

  if (claim.meta.changes !== 1) {
    return {
      ok: false,
      skipped: 'duplicado',
      code,
      message:
        'Este pedido já foi enviado ou está sendo enviado agora.'
    };
  }

  let attempts = 1;
  let stage = 'consultar_tentativa';

  // Marca a falha sem deixar erros de auditoria esconderem o erro original.
  const fail = async (error) => {
    const msg = scrub(
      `[${stage}] ${error}`,
      url
    ).slice(0, 300);

    try {
      await env.DB.prepare(
        `UPDATE sales_notifications
         SET status = 'failed',
             last_error = ?,
             updated_at = ?
         WHERE order_id = ?
           AND status = 'sending'`
      ).bind(
        msg,
        nowIso(),
        orderId
      ).run();
    } catch (dbError) {
      console.error(
        'Falha ao registrar erro da notificação:',
        scrub(
          dbError?.message || dbError,
          url
        )
      );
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
          etapa: stage,
          erro: msg
        },
        'erro',
        ip
      );
    } catch (auditError) {
      console.error(
        'Falha na auditoria do envio:',
        auditError?.message || auditError
      );
    }

    return {
      ok: false,
      code,
      error: msg
    };
  };

  try {
    // Consulta protegida: não deixa erro escapar sem diagnóstico.
    const attemptRow = await env.DB.prepare(
      'SELECT attempts FROM sales_notifications WHERE order_id = ?'
    ).bind(orderId).first();

    attempts = attemptRow?.attempts ?? 1;

    // Preparação da imagem.
    stage = 'preparar_imagem';

    const img = await receiptImage(env, data);

    // Comunicação com o Discord.
    stage = 'enviar_discord';

    const r = await postWithRetry(
      url,
      salePayload(img),
      {
        bytes: img.bytes,
        type: img.type,
        name: img.name
      }
    );

    if (!r.ok) {
      return await fail(r.error);
    }

    // O Discord confirmou o recebimento.
    // Se a gravação no D1 falhar, não fingimos que o Discord recusou.
    stage = 'registrar_sucesso';

    try {
      await env.DB.prepare(
        `UPDATE sales_notifications
         SET status = 'sent',
             sent_at = ?,
             discord_message_id = ?,
             format = ?,
             last_error = NULL,
             updated_at = ?
         WHERE order_id = ?`
      ).bind(
        nowIso(),
        r.messageId,
        img.format,
        nowIso(),
        orderId
      ).run();
    } catch (dbError) {
      const msg = scrub(
        `Discord aceitou a mensagem, mas o D1 não confirmou o registro: ${dbError?.message || dbError}`,
        url
      ).slice(0, 300);

      console.error(
        'Discord enviou, mas houve falha ao registrar sucesso:',
        msg
      );

      try {
        await audit(
          env,
          actor,
          'vendas.discord.enviar',
          'order',
          code,
          {
            tentativa: attempts,
            etapa: stage,
            mensagem_id: r.messageId,
            erro: msg
          },
          'erro',
          ip
        );
      } catch {
        // Auditoria melhor-esforço.
      }

      // Mantém sending para não declarar falha no Discord
      // quando ele já confirmou o recebimento.
      return {
        ok: false,
        code,
        error: msg,
        unconfirmed: true
      };
    }

    // Auditoria de sucesso.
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
            : undefined
        },
        'ok',
        ip
      );
    } catch (auditError) {
      console.error(
        'Falha na auditoria do envio concluído:',
        auditError?.message || auditError
      );
    }

    return {
      ok: true,
      code,
      format: img.format,
      warning: img.pngError
        ? 'A conversão para PNG falhou. O comprovante foi enviado como SVG.'
        : undefined
    };
  } catch (e) {
    return await fail(
      `Erro durante ${stage}: ${e?.message || e}`
    );
  }
}

// Automático: chamado após a aprovação efetiva do pagamento.
export async function sendSalesReceipt(
  env,
  orderId,
  {
    actor = 'sistema',
    ip = null,
    manual = false
  } = {}
) {
  let url = null;

  try {
    const c = await readConfig(env);

    if (!c.available) {
      return {
        ok: false,
        skipped: 'migração 0009 pendente'
      };
    }

    if (!c.url) {
      return {
        ok: false,
        skipped: 'canal não configurado'
      };
    }

    if (!c.enabled && !manual) {
      return {
        ok: false,
        skipped: 'envio automático desativado'
      };
    }

    url = c.url;

    return await deliver(
      env,
      orderId,
      url,
      actor,
      ip
    );
  } catch (e) {
    const msg = scrub(
      String(e?.message || e),
      url
    ).slice(0, 300);

    try {
      await audit(
        env,
        actor,
        'vendas.discord.enviar',
        'order',
        String(orderId),
        {
          erro: msg,
          etapa: 'inicializacao'
        },
        'erro',
        ip
      );
    } catch {
      // Auditoria melhor-esforço.
    }

    console.error(
      'Canal de vendas:',
      msg
    );

    return {
      ok: false,
      error: msg
    };
  }
}

// Reenvio manual: só pedidos ainda não enviados com sucesso.
export async function adminResendSalesReceipt(
  env,
  actor,
  ip,
  code
) {
  const o = await env.DB.prepare(
    'SELECT id FROM orders WHERE code = ?'
  ).bind(code).first();

  if (!o) {
    throw new HttpError(
      404,
      'Pedido não encontrado.'
    );
  }

  const c = await readConfig(env);

  if (!c.available) {
    throw new HttpError(503, MIGRATION_MSG);
  }

  if (!c.url) {
    throw new HttpError(
      409,
      'Configure o webhook do canal de vendas antes de reenviar.'
    );
  }

  const r = await sendSalesReceipt(
    env,
    o.id,
    {
      actor,
      ip,
      manual: true
    }
  );

  if (r.skipped === 'duplicado') {
    return json(
      {
        ok: false,
        error: r.message
      },
      409
    );
  }

  if (r.skipped) {
    return json(
      {
        ok: false,
        error: `Não enviado: ${r.skipped}.`
      },
      409
    );
  }

  if (!r.ok) {
    return json(
      {
        ok: false,
        error: r.error || 'Falha ao enviar.'
      },
      /aprovad|VIP|não encontrado/i.test(r.error || '')
        ? 409
        : 502
    );
  }

  return json({
    ok: true,
    format: r.format,
    warning: r.warning
  });
}

// ---------- teste do webhook ----------
// O teste não cria venda, comprovante ou VIP.
export async function adminTestSalesChannel(
  env,
  actor,
  ip
) {
  await limitOrThrow(
    env,
    `saleschannel-test:${actor}`,
    6,
    60,
    'Muitos testes seguidos. Aguarde um minuto.'
  );

  const c = await readConfig(env);

  if (!c.available) {
    throw new HttpError(503, MIGRATION_MSG);
  }

  if (!c.url) {
    throw new HttpError(
      409,
      'Configure e salve o webhook antes de testar.'
    );
  }

  const payload = {
    username: 'UPZONE Vendas',
    content:
      '🧪 Teste do canal de vendas da UPZONE. Nenhuma venda ou VIP foi criado.',
    allowed_mentions: {
      parse: []
    }
  };

  const r = await postWithRetry(
    c.url,
    payload,
    null
  );

  const err = r.ok
    ? null
    : scrub(r.error, c.url).slice(0, 300);

  await env.DB.prepare(
    `UPDATE sales_channel_config
     SET last_test_at = ?,
         last_test_ok = ?,
         last_test_error = ?
     WHERE id = 1`
  ).bind(
    nowIso(),
    r.ok ? 1 : 0,
    err
  ).run();

  await audit(
    env,
    actor,
    'vendas.canal.testar',
    'sales_channel',
    null,
    r.ok ? null : { erro: err },
    r.ok ? 'ok' : 'erro',
    ip
  );

  return json(
    r.ok
      ? { ok: true }
      : { ok: false, error: err },
    r.ok ? 200 : 502
  );
}
