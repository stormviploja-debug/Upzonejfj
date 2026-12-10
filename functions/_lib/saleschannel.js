
// Canal de vendas do Discord: envia somente a foto do comprovante de cada compra VIP APROVADA.
// O envio é feito pelo BOT oficial do Discord (API v10, POST /channels/{id}/messages), não mais por webhook.
//
// Regras que este módulo garante:
//  - O token do bot é o secret DISCORD_BOT_TOKEN da Cloudflare: nunca vai ao D1, ao frontend, à auditoria nem aos logs.
//  - Só o ID do canal fica no D1 (sales_channel_config.channel_id) e é editável pelo painel ADMIN.
//  - Só envia pedido VIP com pagamento efetivamente aprovado.
//  - Um controle por pedido (sales_notifications) com claim atômico.
//  - Se o Discord estiver fora do ar, a aprovação e a ativação continuam valendo.
//  - O teste de conexão só LÊ (token, canal e permissões): não envia mensagem, não cria venda, não gera comprovante e não ativa VIP.

import { HttpError, audit, cleanText, json, limitOrThrow, nowIso, nowSec, readJson } from './core.js';
import { buildReceiptSvg, loadReceiptData, receiptKey } from './receipt.js';
import { svgToPng } from './receiptpng.js';

const DISCORD_API = 'https://discord.com/api/v10';
const USER_AGENT = 'DiscordBot (https://upzone.pages.dev, 1.0)'; // o Discord exige um User-Agent identificável nas chamadas de bot
const CHANNEL_ID_RE = /^\d{15,25}$/;
const LEASE_SEC = 180;
const ATTEMPT_ID_LENGTH = 32;
const HTTP_TIMEOUT_MS = 10_000;
// Envio interrompido no meio (Worker encerrado depois do "sending"): não dá para saber se o Discord recebeu.
const STALE_MSG = 'Envio interrompido antes de confirmar o resultado: a imagem pode ou não ter chegado ao Discord. Confira o canal antes de reenviar.';
const MIGRATION_MSG = 'Aplique as migrações 0009, 0010 e 0011 (npm run db:migrate:remote) para ativar o canal de vendas. O restante do site continua funcionando.';
const NO_TOKEN_MSG = 'O secret DISCORD_BOT_TOKEN não está configurado no servidor. Cadastre-o em Cloudflare → Pages → Settings → Variables and Secrets (como Secret) e faça um novo deploy.';

const isMissingTable = (e) => /no such (?:table|column)/i.test(String(e?.message || e)); // tabelas/colunas das migrações 0009, 0010 ou 0011 ainda não aplicadas
export const pngKey = (code) => `receipts/${code}.png`;

// Remove qualquer segredo de um texto antes de ele ir para o banco, para a auditoria ou para o console:
// o token informado, qualquer coisa com cara de token de bot do Discord e URLs de webhook antigas.
export function scrub(text, ...secrets) {
  let s = String(text ?? '');
  for (const secret of secrets) {
    if (typeof secret === 'string' && secret.length >= 8) s = s.split(secret).join('[token]');
  }
  s = s.replace(/[MNO][A-Za-z\d_-]{23,27}\.[A-Za-z\d_-]{6}\.[A-Za-z\d_-]{27,}/g, '[token]');
  return s.replace(/https?:\/\/[^\s"']*discord(?:app)?\.com\/api\/[^\s"']*webhooks[^\s"']*/gi, '[webhook]');
}

// O token vem só do ambiente do servidor (Secret da Cloudflare). Aceita o valor com ou sem o prefixo "Bot ".
export const botToken = (env) => String(env?.DISCORD_BOT_TOKEN ?? '').trim().replace(/^Bot\s+/i, '');

export function parseChannelId(raw) {
  const id = String(raw ?? '').trim();
  if (!id) throw new HttpError(400, 'Informe o ID do canal.');
  if (!CHANNEL_ID_RE.test(id)) throw new HttpError(400, 'ID do canal inválido. No Discord, ative o Modo Desenvolvedor, clique com o botão direito no canal e escolha "Copiar ID do canal" (só números).');
  return id;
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
    const r = await env.DB.prepare('SELECT channel_id, enabled, updated_by, updated_at, last_test_at, last_test_ok, last_test_error FROM sales_channel_config WHERE id = 1').first();
    // Confere também a migração 0011 antes de habilitar o envio com controle por tentativa.
    await env.DB.prepare('SELECT attempt_id, discord_nonce FROM sales_notifications LIMIT 0').all();
    return { available: true, channelId: r?.channel_id || null, enabled: r ? Boolean(r.enabled) : false, row: r || null };
  } catch (e) {
    if (isMissingTable(e)) return { available: false, channelId: null, enabled: false, row: null };
    throw e;
  }
}

export async function adminGetSalesChannel(env) {
  const c = await readConfig(env);
  const hasToken = Boolean(botToken(env));
  if (!c.available) return json({ available: false, configured: false, enabled: false, bot_token_configured: hasToken, hint: MIGRATION_MSG, recent: [] });
  await recoverStaleSending(env);
  const { results } = await env.DB.prepare('SELECT order_code, status, attempts, sent_at, format, last_error, updated_at FROM sales_notifications ORDER BY updated_at DESC, order_id DESC LIMIT 20').all();
  return json({
    available: true,
    configured: Boolean(c.channelId),
    // Só um booleano: o token em si nunca sai do servidor.
    bot_token_configured: hasToken,
    enabled: Boolean(c.channelId) && c.enabled,
    channel_id: c.channelId, // o ID do canal não é segredo e precisa aparecer para ser conferido/alterado
    updated_at: c.row?.updated_at || null,
    updated_by: c.row?.updated_by || null,
    last_test: c.row?.last_test_at ? { at: c.row.last_test_at, ok: Boolean(c.row.last_test_ok), error: c.row.last_test_error || null } : null,
    recent: results || [],
  });
}

export async function adminSaveSalesChannel(request, env, actor, ip) {
  const b = await readJson(request, 5_000);
  const hasChannel = typeof b.channel_id === 'string' && b.channel_id.trim() !== '';
  const hasEnabled = typeof b.enabled === 'boolean';
  if (!hasChannel && !hasEnabled) throw new HttpError(400, 'Nada para salvar: informe o ID do canal ou ative/desative o envio.');

  const channelId = hasChannel ? parseChannelId(b.channel_id) : null;
  const cur = await readConfig(env);
  if (!cur.available) throw new HttpError(503, MIGRATION_MSG);
  if (hasEnabled && b.enabled && !channelId && !cur.channelId) throw new HttpError(409, 'Configure o ID do canal antes de ativar o envio automático.');

  const now = nowIso();

  await env.DB.prepare(
    `INSERT INTO sales_channel_config (id, channel_id, enabled, updated_by, updated_at) VALUES (1, ?1, ?2, ?3, ?4)
     ON CONFLICT(id) DO UPDATE SET channel_id = COALESCE(?1, channel_id), enabled = COALESCE(?5, enabled), updated_by = ?3, updated_at = ?4,
       last_test_at = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_at END,
       last_test_ok = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_ok END,
       last_test_error = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE last_test_error END`,
  ).bind(channelId, hasEnabled ? (b.enabled ? 1 : 0) : 1, String(actor), now, hasEnabled ? (b.enabled ? 1 : 0) : null).run();

  await audit(env, actor, 'vendas.canal.salvar', 'sales_channel', null, { canal_alterado: hasChannel, channel_id: channelId || undefined, enabled: hasEnabled ? b.enabled : undefined }, 'ok', ip);
  return adminGetSalesChannel(env);
}

export async function adminRemoveSalesChannel(env, actor, ip) {
  const cur = await readConfig(env);
  if (!cur.available) throw new HttpError(503, MIGRATION_MSG);

  await env.DB.prepare('UPDATE sales_channel_config SET channel_id = NULL, enabled = 0, updated_by = ?, updated_at = ?, last_test_at = NULL, last_test_ok = NULL, last_test_error = NULL WHERE id = 1').bind(String(actor), nowIso()).run();

  await audit(env, actor, 'vendas.canal.remover', 'sales_channel', null, null, 'ok', ip);
  return adminGetSalesChannel(env);
}

// ---------- Discord (API oficial, autenticada com o token do bot) ----------
const authHeaders = (token) => ({ Authorization: `Bot ${token}`, 'User-Agent': USER_AGENT });

function sendHint(status, data) {
  if (status === 401) return 'token do bot inválido ou revogado (confira o secret DISCORD_BOT_TOKEN)';
  if (status === 403) return 'o bot não tem acesso a este canal (precisa de Ver canal, Enviar mensagens e Anexar arquivos)';
  if (status === 404) return 'canal não encontrado (confira o ID do canal e se o bot está no servidor)';
  if (status === 429) return 'Discord limitou os envios (tente de novo em instantes)';
  if (status === 413) return 'imagem grande demais para o Discord';
  return String(data?.message || 'recusado');
}

// POST /channels/{id}/messages com a imagem anexada. Sem content, sem embed e sem menções.
async function postMessage(token, channelId, payload, file) {
  const form = new FormData();
  form.set('payload_json', JSON.stringify(payload));
  form.set('files[0]', new Blob([file.bytes], { type: file.type }), file.name);

  try {
    const res = await fetch(`${DISCORD_API}/channels/${channelId}/messages`, {
      method: 'POST',
      headers: authHeaders(token), // sem Content-Type: o fetch define o multipart com o boundary
      body: form,
      signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    const data = await res.json().catch(() => null);

    if (res.ok) return { ok: true, status: res.status, messageId: data?.id ? String(data.id) : null };

    const uncertain = res.status === 408 || res.status >= 500;
    return {
      ok: false,
      status: res.status,
      retryAfter: Number(data?.retry_after) || 0,
      unconfirmed: uncertain,
      error: scrub(uncertain
        ? `Discord respondeu HTTP ${res.status}; resultado incerto: a mensagem pode ou não ter chegado. Confira o canal antes de reenviar. (${sendHint(res.status, data)})`
        : `Discord respondeu HTTP ${res.status}: ${sendHint(res.status, data)}`, token).slice(0, 300),
    };
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';

    return {
      ok: false,
      status: 0,
      // Qualquer erro de transporte pode ocorrer depois de o Discord ter recebido o POST.
      unconfirmed: true,
      error: scrub(
        timedOut
          ? `Sem resposta do Discord em ${HTTP_TIMEOUT_MS / 1000}s; resultado incerto: a mensagem pode ou não ter chegado. Confira o canal antes de reenviar.`
          : `Falha de rede ao falar com o Discord; resultado incerto: a mensagem pode ou não ter chegado. Confira o canal antes de reenviar. (${e?.message || e})`,
        token,
      ).slice(0, 300),
    };
  }
}

async function postWithRetry(token, channelId, payload, file) {
  let r = await postMessage(token, channelId, payload, file);

  if (!r.ok && r.status === 429 && r.retryAfter > 0 && r.retryAfter <= 5) {
    await new Promise((ok) => setTimeout(ok, Math.ceil(r.retryAfter * 1000) + 100));
    r = await postMessage(token, channelId, payload, file);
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

// Somente o arquivo é enviado. Sem conteúdo, sem embed, sem texto de venda e sem menções.
function salePayload(img, nonce) {
  return {
    allowed_mentions: { parse: [] },
    attachments: [{ id: 0, filename: img.name }],
    nonce,
    enforce_nonce: true,
  };
}

function makeAttemptId() { return crypto.randomUUID().replace(/-/g, '').slice(0, ATTEMPT_ID_LENGTH); }
function makeDiscordNonce() { return crypto.randomUUID().replace(/-/g, '').slice(0, 25); }

// ---------- envio do comprovante (um por pedido) ----------
// Grava o 'sent' depois que o Discord aceitou a imagem. Tenta algumas vezes, porque uma falha aqui
// não pode deixar o pedido como 'failed' (isso liberaria um reenvio e duplicaria a mensagem).
async function markSent(env, orderId, attemptId, messageId, format) {
  let last = null;
  for (const wait of [0, 200, 600]) {
    if (wait) await new Promise((ok) => setTimeout(ok, wait));
    try {
      const r = await env.DB.prepare("UPDATE sales_notifications SET status = 'sent', sent_at = ?, discord_message_id = ?, format = ?, last_error = NULL, updated_at = ? WHERE order_id = ? AND status = 'sending' AND attempt_id = ?")
        .bind(nowIso(), messageId, format, nowIso(), orderId, attemptId).run();
      if (r.meta?.changes === 1) return { ok: true };
      const current = await env.DB.prepare('SELECT status, attempt_id FROM sales_notifications WHERE order_id = ?').bind(orderId).first();
      if (current?.status === 'sent' && current?.attempt_id === attemptId) return { ok: true };
      return { ok: false, error: 'A tentativa foi substituída antes de registrar o sucesso.' };
    } catch (e) { last = e; }
  }
  // Guarda o ID apenas se esta ainda for a tentativa ativa; nunca sobrescreve uma tentativa nova.
  if (messageId) {
    try {
      await env.DB.prepare("UPDATE sales_notifications SET discord_message_id = ?, updated_at = ? WHERE order_id = ? AND status = 'sending' AND attempt_id = ?")
        .bind(messageId, nowIso(), orderId, attemptId).run();
    } catch {}
  }
  return { ok: false, error: String(last?.message || last || 'Falha ao confirmar o envio no D1').slice(0, 200) };
}

async function deliver(env, orderId, token, channelId, actor, ip, manual = false) {
  await recoverStaleSending(env);
  const data = await loadReceiptData(env, orderId);
  const code = data.code;
  const attemptId = makeAttemptId();
  const nonce = makeDiscordNonce();
  const t = nowSec();
  const now = nowIso();

  const claim = await env.DB.prepare(
    `INSERT INTO sales_notifications (order_id, order_code, status, attempts, claimed_at, attempt_id, discord_nonce, created_at, updated_at)
     VALUES (?1, ?2, 'sending', 1, ?3, ?4, ?5, ?6, ?6)
     ON CONFLICT(order_id) DO UPDATE SET status = 'sending', attempts = sales_notifications.attempts + 1,
       claimed_at = ?3, attempt_id = ?4,
       discord_nonce = CASE WHEN sales_notifications.last_error LIKE '%resultado incerto%' OR sales_notifications.last_error LIKE '%pode ou não ter chegado%' THEN sales_notifications.discord_nonce ELSE ?5 END,
       updated_at = ?6, last_error = NULL
     WHERE ?7 = 1 AND sales_notifications.status = 'failed'`,
  ).bind(orderId, code, t, attemptId, nonce, now, manual ? 1 : 0).run();

  if (claim.meta.changes !== 1) return { ok: false, skipped: 'duplicado', code, message: 'Este pedido já foi enviado (ou está sendo enviado agora).' };

  const claimed = await env.DB.prepare('SELECT attempts, discord_nonce FROM sales_notifications WHERE order_id = ? AND attempt_id = ?').bind(orderId, attemptId).first();
  if (!claimed) return { ok: false, skipped: 'tentativa substituída', code };
  const attempts = Number(claimed.attempts) || 1;
  const activeNonce = claimed.discord_nonce || nonce;

  const fail = async (error, uncertain = false) => {
    const msg = scrub(error, token).slice(0, 300);
    const result = await env.DB.prepare("UPDATE sales_notifications SET status = 'failed', last_error = ?, updated_at = ? WHERE order_id = ? AND status = 'sending' AND attempt_id = ?")
      .bind(msg, nowIso(), orderId, attemptId).run();
    if (result.meta?.changes === 1) {
      try { await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, tentativa_id: attemptId, erro: msg, resultado_incerto: uncertain }, 'erro', ip); } catch {}
    }
    return { ok: false, code, error: msg, uncertain, superseded: result.meta?.changes !== 1 };
  };

  let img, r;
  try {
    img = await receiptImage(env, data);
    r = await postWithRetry(token, channelId, salePayload(img, activeNonce), { bytes: img.bytes, type: img.type, name: img.name });
  } catch (e) { return await fail(`Erro ao preparar o envio: ${e?.message || e}`); }

  if (!r.ok) return await fail(r.error, Boolean(r.unconfirmed));
  if (!r.messageId) return await fail('O Discord respondeu sucesso, mas não retornou o ID da mensagem. Resultado incerto; confira o canal antes de reenviar.', true);

  const saved = await markSent(env, orderId, attemptId, r.messageId, img.format);
  if (!saved.ok) {
    const msg = scrub(saved.error, token).slice(0, 200);
    console.error('Canal de vendas: Discord aceitou a imagem, mas a tentativa não conseguiu confirmar no D1:', msg);
    try { await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, tentativa_id: attemptId, formato: img.format, mensagem_id: r.messageId, aviso: msg }, 'erro', ip); } catch {}
    return { ok: false, code, error: 'Discord aceitou a imagem, mas o registro desta tentativa não pôde ser confirmado. Confira o canal antes de reenviar.', uncertain: true };
  }

  try {
    await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, tentativa_id: attemptId, formato: img.format, mensagem_id: r.messageId, aviso: img.pngError ? `PNG indisponível (${scrub(img.pngError, token)}); enviado como SVG` : undefined }, 'ok', ip);
  } catch {}
  return { ok: true, code, format: img.format, warning: img.pngError ? 'A imagem foi enviada como arquivo SVG porque a conversão para PNG falhou.' : undefined };
}

// Automático: chamado após a aprovação efetiva do pagamento. Nunca lança erro.
export async function sendSalesReceipt(env, orderId, { actor = 'sistema', ip = null, manual = false } = {}) {
  const token = botToken(env);

  try {
    const c = await readConfig(env);

    if (!c.available) return { ok: false, skipped: 'migrações 0009/0010/0011 pendentes' };
    if (!c.channelId) return { ok: false, skipped: 'canal não configurado' };
    if (!token) return { ok: false, skipped: 'token do bot (DISCORD_BOT_TOKEN) não configurado' };
    if (!c.enabled && !manual) return { ok: false, skipped: 'envio automático desativado' };

    return await deliver(env, orderId, token, c.channelId, actor, ip, manual);
  } catch (e) {
    const msg = scrub(String(e?.message || e), token).slice(0, 300);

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
  if (!c.channelId) throw new HttpError(409, 'Configure o ID do canal de vendas antes de reenviar.');
  if (!botToken(env)) throw new HttpError(409, NO_TOKEN_MSG);

  await recoverStaleSending(env);
  const r = await sendSalesReceipt(env, o.id, { actor, ip, manual: true });

  if (r.skipped === 'duplicado') return json({ ok: false, error: r.message }, 409);
  if (r.skipped) return json({ ok: false, error: `Não enviado: ${r.skipped}.` }, 409);
  if (!r.ok) return json({ ok: false, error: r.error || 'Falha ao enviar.' }, /aprovad|VIP|não encontrado/i.test(r.error || '') ? 409 : 502);

  return json({ ok: true, format: r.format, warning: r.warning });
}

// ---------- teste de conexão ----------
// Só LÊ da API do Discord (GET): confere o token, o canal e as permissões do bot nesse canal.
// Não envia mensagem, não cria venda, não gera comprovante e não ativa VIP.
const PERM = { ADMINISTRATOR: 1n << 3n, VIEW_CHANNEL: 1n << 10n, SEND_MESSAGES: 1n << 11n, ATTACH_FILES: 1n << 15n };
const NEEDED = [['VIEW_CHANNEL', 'Ver canal'], ['SEND_MESSAGES', 'Enviar mensagens'], ['ATTACH_FILES', 'Anexar arquivos']];
const TEXT_CHANNEL_TYPES = new Set([0, 5]); // canal de texto e canal de anúncios
const ALL_PERMS = (1n << 64n) - 1n;

async function discordGet(token, path) {
  try {
    const res = await fetch(`${DISCORD_API}${path}`, { headers: authHeaders(token), signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    return {
      ok: false,
      status: 0,
      error: scrub(timedOut ? `Sem resposta do Discord em ${HTTP_TIMEOUT_MS / 1000}s.` : `Falha de rede ao falar com o Discord: ${e?.message || e}`, token),
    };
  }
}

const apiError = (r, token) => scrub(r.status === 0 ? r.error : r.status === 429 ? 'O Discord limitou as consultas. Tente de novo em instantes.' : `Discord respondeu HTTP ${r.status}: ${r.data?.message || 'erro'}`, token);

// Permissões efetivas do bot no canal, na ordem documentada pelo Discord:
// cargo @everyone + cargos do bot → (administrador libera tudo) → sobreposições do canal (@everyone, cargos, membro).
function effectivePermissions({ guildId, memberId, memberRoleIds, roles, overwrites }) {
  let perms = 0n;
  for (const r of roles) if (r.id === guildId || memberRoleIds.includes(r.id)) perms |= BigInt(r.permissions || 0);
  if (perms & PERM.ADMINISTRATOR) return ALL_PERMS;

  const apply = (o) => { if (o) perms = (perms & ~BigInt(o.deny || 0)) | BigInt(o.allow || 0); };
  apply(overwrites.find((o) => o.id === guildId));

  let deny = 0n, allow = 0n;
  for (const o of overwrites) if (o.type === 0 && memberRoleIds.includes(o.id)) { deny |= BigInt(o.deny || 0); allow |= BigInt(o.allow || 0); }
  perms = (perms & ~deny) | allow;

  apply(overwrites.find((o) => o.type === 1 && o.id === memberId));
  return perms;
}

async function testConnection(env, token, channelId) {
  const checks = [
    { id: 'token', label: 'Token do bot', ok: false, message: 'Não verificado.' },
    { id: 'channel', label: 'Canal', ok: false, message: 'Não verificado.' },
    { id: 'permissions', label: 'Permissões no canal', ok: false, message: 'Não verificado.' },
  ];
  const [tk, ch, pm] = checks;
  const out = { ok: false, checks, bot: null, channel: null };

  // 1) token
  if (!token) { tk.message = NO_TOKEN_MSG; return out; }
  const me = await discordGet(token, '/users/@me');
  if (!me.ok) {
    tk.message = me.status === 401 ? 'O Discord recusou o token (inválido ou revogado). Gere outro em Developer Portal → Bot → Reset Token e atualize o secret DISCORD_BOT_TOKEN.' : apiError(me, token);
    return out;
  }
  if (me.data?.bot !== true) { tk.message = 'O token informado não pertence a um bot.'; return out; }
  out.bot = String(me.data.username || '').slice(0, 80);
  tk.ok = true; tk.message = `Token válido (bot ${out.bot}).`;

  // 2) canal
  const chr = await discordGet(token, `/channels/${channelId}`);
  if (!chr.ok) {
    ch.message = chr.status === 404 ? 'Canal não encontrado. Confira o ID do canal.'
      : chr.status === 403 ? 'O bot não enxerga este canal: convide o bot para o servidor e dê a ele a permissão "Ver canal".'
      : apiError(chr, token);
    return out;
  }
  if (!TEXT_CHANNEL_TYPES.has(chr.data?.type)) { ch.message = 'Este ID não é de um canal de texto (use um canal de texto ou de anúncios).'; return out; }
  const guildId = String(chr.data.guild_id || '');
  const expectedGuild = String(env.DISCORD_GUILD_ID || '').trim();
  if (!guildId || (expectedGuild && guildId !== expectedGuild)) { ch.message = 'Este canal pertence a outro servidor (diferente do configurado em DISCORD_GUILD_ID).'; return out; }
  out.channel = String(chr.data.name || '').slice(0, 100);
  ch.ok = true; ch.message = `Canal encontrado (#${out.channel}).`;

  // 3) permissões (só leitura: cargos do servidor + cargos do bot + sobreposições do canal)
  const [rolesR, memR] = await Promise.all([discordGet(token, `/guilds/${guildId}/roles`), discordGet(token, `/guilds/${guildId}/members/${me.data.id}`)]);
  if (!rolesR.ok || !memR.ok) {
    pm.message = `Não foi possível ler os cargos do bot neste servidor (${apiError(!rolesR.ok ? rolesR : memR, token)}). Confira se o bot está no servidor.`;
    return out;
  }
  const perms = effectivePermissions({
    guildId,
    memberId: String(me.data.id),
    memberRoleIds: (memR.data?.roles || []).map(String),
    roles: Array.isArray(rolesR.data) ? rolesR.data : [],
    overwrites: Array.isArray(chr.data.permission_overwrites) ? chr.data.permission_overwrites : [],
  });
  const missing = NEEDED.filter(([k]) => !(perms & PERM[k])).map(([, label]) => label);
  if (missing.length) { pm.message = `Faltam permissões do bot neste canal: ${missing.join(', ')}.`; return out; }
  pm.ok = true; pm.message = 'O bot pode ver o canal, enviar mensagens e anexar arquivos.';

  out.ok = true;
  return out;
}

export async function adminTestSalesChannel(env, actor, ip) {
  await limitOrThrow(env, `saleschannel-test:${actor}`, 6, 60, 'Muitos testes seguidos. Aguarde um minuto.');

  const c = await readConfig(env);
  if (!c.available) throw new HttpError(503, MIGRATION_MSG);
  if (!c.channelId) throw new HttpError(409, 'Salve o ID do canal antes de testar.');

  const token = botToken(env);
  const r = await testConnection(env, token, c.channelId);
  const failed = r.checks.find((k) => !k.ok);
  const err = r.ok ? null : scrub(`${failed.label}: ${failed.message}`, token).slice(0, 300);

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

  return json(
    r.ok ? { ok: true, bot: r.bot, channel: r.channel, checks: r.checks } : { ok: false, error: err, checks: r.checks },
    r.ok ? 200 : 502,
  );
}
