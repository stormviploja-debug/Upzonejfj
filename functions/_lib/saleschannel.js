// Bot de vendas do Discord: envia a IMAGEM do comprovante de cada compra VIP APROVADA para um canal, usando o bot oficial da UPZONE
// (API de bots do Discord, autenticação pelo token do bot). Webhooks não são mais usados.
//
// Regras que este módulo garante:
//  - O token do bot é o Secret DISCORD_BOT_TOKEN do Cloudflare Pages. Ele só é lido aqui, no servidor: nunca é gravado no D1, nunca vai ao
//    navegador, às respostas da API, ao log de auditoria nem ao console (toda mensagem de erro passa por scrub() antes de ser gravada).
//  - A mensagem do Discord contém SOMENTE o arquivo PNG do comprovante: sem texto, sem embed, sem menções. Todos os dados da venda
//    ficam dentro da imagem (receipt.js).
//  - O bot só escreve no canal salvo em sales_channel_config.channel_id (nunca num ID vindo da requisição de teste ou de reenvio).
//  - Só envia pedido VIP com pagamento efetivamente aprovado (a mesma checagem do comprovante: loadReceiptData).
//  - Um controle por pedido (sales_notifications) com "claim" atômico: o mesmo pedido nunca é enviado duas vezes,
//    mesmo que seja processado de novo ou que duas requisições cheguem juntas.
//  - Nada aqui lança erro para quem chama e nada aqui toca em pedidos, assinaturas ou VIP: se o Discord estiver fora do ar,
//    a aprovação e a ativação continuam valendo e a falha fica registrada (tabela + auditoria) para nova tentativa.
//  - O teste de conexão só LÊ (token, canal, permissões do bot): não envia mensagem, não cria venda, não gera comprovante e não ativa VIP.
import { HttpError, audit, json, limitOrThrow, nowIso, nowSec, readJson } from './core.js';
import { buildReceiptSvg, loadReceiptData, receiptKey } from './receipt.js';
import { svgToPng } from './receiptpng.js';

const DISCORD = 'https://discord.com/api/v10';
const USER_AGENT = 'DiscordBot (https://upzone.pages.dev, 1.0)';
const CHANNEL_ID_RE = /^\d{17,20}$/;
const LEASE_SEC = 120; // um envio "em andamento" há mais que isso é considerado travado e pode ser retomado
const HTTP_TIMEOUT_MS = 10_000;
const MIGRATION_MSG = 'Aplique as migrações 0009 e 0010 (npm run db:migrate:remote) para ativar o bot de vendas. O restante do site continua funcionando.';
const NO_TOKEN_MSG = 'O token do bot não está configurado. Defina o Secret DISCORD_BOT_TOKEN em Cloudflare → Pages → Settings → Variables and Secrets e faça um novo deploy.';
const NO_CHANNEL_MSG = 'Informe e salve o ID do canal de vendas antes.';

// Permissões do Discord que o bot precisa no canal (bits oficiais).
const P = { ADMINISTRATOR: 1n << 3n, VIEW_CHANNEL: 1n << 10n, SEND_MESSAGES: 1n << 11n, ATTACH_FILES: 1n << 15n };
const CHECKS = [['view', 'Ver canal', P.VIEW_CHANNEL], ['send', 'Enviar mensagens', P.SEND_MESSAGES], ['attach', 'Anexar arquivos', P.ATTACH_FILES]];

export const pngKey = (code) => `receipts/${code}.png`;
const botToken = (env) => String(env?.DISCORD_BOT_TOKEN || '').trim().replace(/^Bot\s+/i, '');

// Remove o token do bot (e qualquer coisa com cara de token ou de URL de webhook) de qualquer texto antes de ele ser gravado ou exibido.
export function scrub(text, token) {
  let s = String(text ?? '');
  if (token && token.length >= 8) s = s.split(token).join('[token]');
  return s
    .replace(/\bBot\s+[A-Za-z0-9._-]{20,}/g, 'Bot [token]')
    .replace(/[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{20,}/g, '[token]')
    .replace(/https?:\/\/[^\s"']*discord(?:app)?\.com\/api\/[^\s"']*webhooks[^\s"']*/gi, '[webhook]');
}

export function parseChannelId(raw) {
  const id = typeof raw === 'string' ? raw.trim() : '';
  if (!id) throw new HttpError(400, 'Informe o ID do canal.');
  if (!CHANNEL_ID_RE.test(id)) throw new HttpError(400, 'ID do canal inválido: use só os números (17 a 20 dígitos). No Discord, ative o Modo desenvolvedor, clique com o botão direito no canal e escolha "Copiar ID do canal".');
  return id;
}

// ---------- configuração ----------
async function readConfig(env) {
  try {
    const r = await env.DB.prepare('SELECT channel_id, webhook_url, enabled, updated_by, updated_at, last_test_at, last_test_ok, last_test_error FROM sales_channel_config WHERE id = 1').first();
    return { available: true, channel: r?.channel_id || null, enabled: r ? Boolean(r.enabled) : false, legacyWebhook: Boolean(r?.webhook_url), row: r || null };
  } catch (e) {
    if (/no such (table|column)/i.test(String(e?.message || e))) return { available: false, channel: null, enabled: false, legacyWebhook: false, row: null };
    throw e;
  }
}

// Painel: devolve só o estado. O token nunca passa por aqui (só se existe ou não); o ID do canal não é segredo.
export async function adminGetSalesChannel(env) {
  const c = await readConfig(env);
  const tokenOk = Boolean(botToken(env));
  if (!c.available) return json({ available: false, token_configured: tokenOk, configured: false, enabled: false, status: 'not_configured', hint: MIGRATION_MSG, recent: [] });
  const last = c.row?.last_test_at ? { at: c.row.last_test_at, ok: Boolean(c.row.last_test_ok), error: c.row.last_test_error || null } : null;
  const configured = tokenOk && Boolean(c.channel);
  const { results } = await env.DB.prepare('SELECT order_code, status, attempts, sent_at, format, last_error, updated_at FROM sales_notifications ORDER BY updated_at DESC, order_id DESC LIMIT 20').all();
  return json({
    available: true,
    token_configured: tokenOk,
    channel_id: c.channel,
    configured,
    enabled: Boolean(c.channel) && c.enabled,
    active: configured && c.enabled, // envio automático realmente em funcionamento (token + canal + ligado)
    status: !configured ? 'not_configured' : !last ? 'untested' : last.ok ? 'connected' : 'error',
    legacy_webhook_ignored: c.legacyWebhook, // havia um webhook salvo na versão anterior: ele não é mais usado
    updated_at: c.row?.updated_at || null,
    updated_by: c.row?.updated_by || null,
    last_test: last,
    recent: results || [],
  });
}

export async function adminSaveSalesChannel(request, env, actor, ip) {
  const b = await readJson(request, 5_000);
  const hasChannel = b.channel_id !== undefined && b.channel_id !== null && String(b.channel_id).trim() !== '';
  const hasEnabled = typeof b.enabled === 'boolean';
  if (!hasChannel && !hasEnabled) throw new HttpError(400, 'Nada para salvar: informe o ID do canal ou ative/desative o envio.');
  const channel = hasChannel ? parseChannelId(b.channel_id) : null;
  const cur = await readConfig(env);
  if (!cur.available) throw new HttpError(503, MIGRATION_MSG);
  if (hasEnabled && b.enabled && !channel && !cur.channel) throw new HttpError(409, 'Salve o ID do canal antes de ativar o envio automático.');
  const now = nowIso();
  // Primeira gravação: com canal novo o envio nasce ativado. Trocar o canal zera o resultado do último teste (canal novo = ainda não testado)
  // e apaga o webhook da versão anterior (credencial que não é mais usada).
  await env.DB.prepare(
    `INSERT INTO sales_channel_config (id, channel_id, enabled, updated_by, updated_at) VALUES (1, ?1, ?2, ?3, ?4)
     ON CONFLICT(id) DO UPDATE SET channel_id = COALESCE(?1, channel_id), enabled = COALESCE(?5, enabled), updated_by = ?3, updated_at = ?4,
       webhook_url = CASE WHEN ?1 IS NOT NULL THEN NULL ELSE webhook_url END,
       last_test_at = CASE WHEN ?1 IS NOT NULL AND ?1 <> COALESCE(channel_id, '') THEN NULL ELSE last_test_at END,
       last_test_ok = CASE WHEN ?1 IS NOT NULL AND ?1 <> COALESCE(channel_id, '') THEN NULL ELSE last_test_ok END,
       last_test_error = CASE WHEN ?1 IS NOT NULL AND ?1 <> COALESCE(channel_id, '') THEN NULL ELSE last_test_error END`,
  ).bind(channel, hasEnabled ? (b.enabled ? 1 : 0) : 1, String(actor), now, hasEnabled ? (b.enabled ? 1 : 0) : null).run();
  await audit(env, actor, 'vendas.canal.salvar', 'sales_channel', null, { canal: channel || undefined, enabled: hasEnabled ? b.enabled : undefined }, 'ok', ip);
  return adminGetSalesChannel(env);
}

export async function adminRemoveSalesChannel(env, actor, ip) {
  const cur = await readConfig(env);
  if (!cur.available) throw new HttpError(503, MIGRATION_MSG);
  await env.DB.prepare('UPDATE sales_channel_config SET channel_id = NULL, webhook_url = NULL, enabled = 0, updated_by = ?, updated_at = ?, last_test_at = NULL, last_test_ok = NULL, last_test_error = NULL WHERE id = 1').bind(String(actor), nowIso()).run();
  await audit(env, actor, 'vendas.canal.remover', 'sales_channel', null, null, 'ok', ip);
  return adminGetSalesChannel(env);
}

// ---------- API do Discord (autenticada pelo token do bot) ----------
async function discord(token, method, path, form) {
  try {
    const res = await fetch(`${DISCORD}${path}`, { method, headers: { Authorization: `Bot ${token}`, 'User-Agent': USER_AGENT }, body: form, signal: AbortSignal.timeout(HTTP_TIMEOUT_MS) });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data, retryAfter: Number(data?.retry_after) || 0 };
  } catch (e) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    return { ok: false, status: 0, data: null, unconfirmed: timedOut, network: scrub(timedOut ? `Sem resposta do Discord em ${HTTP_TIMEOUT_MS / 1000}s (a mensagem pode ou não ter chegado: confira o canal antes de reenviar)` : `Falha de rede ao falar com o Discord: ${e?.message || e}`, token) };
  }
}
const hintFor = (r) => {
  if (r.status === 401) return 'token do bot inválido ou revogado (confira o Secret DISCORD_BOT_TOKEN)';
  if (r.status === 403) return 'o bot não tem acesso ao canal ou falta permissão (precisa de Ver canal, Enviar mensagens e Anexar arquivos)';
  if (r.status === 404) return 'canal não encontrado: confira o ID e se o bot está no servidor';
  if (r.status === 429) return 'Discord limitou os envios (tente de novo em instantes)';
  if (r.status === 413) return 'imagem grande demais para o Discord';
  return String(r.data?.message || 'recusado');
};
const failure = (r, token) => (r.network ? { ok: false, status: 0, unconfirmed: r.unconfirmed, error: r.network.slice(0, 300) } : { ok: false, status: r.status, error: scrub(`Discord respondeu HTTP ${r.status}: ${hintFor(r)}`, token).slice(0, 300) });

// Publica no canal UMA mensagem que contém só o arquivo PNG (nenhum texto, embed ou menção).
async function sendImage(token, channelId, file) {
  const build = () => {
    const form = new FormData();
    form.set('payload_json', JSON.stringify({ allowed_mentions: { parse: [] }, attachments: [{ id: 0, filename: file.name }] }));
    form.set('files[0]', new Blob([file.bytes], { type: file.type }), file.name);
    return form;
  };
  let r = await discord(token, 'POST', `/channels/${channelId}/messages`, build());
  if (!r.ok && r.status === 429 && r.retryAfter > 0 && r.retryAfter <= 5) { // um único novo envio, só quando o Discord pede uma espera curta
    await new Promise((ok) => setTimeout(ok, Math.ceil(r.retryAfter * 1000) + 100));
    r = await discord(token, 'POST', `/channels/${channelId}/messages`, build());
  }
  if (r.ok) return { ok: true, messageId: r.data?.id ? String(r.data.id) : null };
  return failure(r, token);
}

// ---------- imagem do comprovante (somente PNG) ----------
const toBytes = async (body) => new Uint8Array(await new Response(body).arrayBuffer());
// Usa o comprovante já gerado (R2: receipts/<código>.svg) e guarda o PNG ao lado (receipts/<código>.png) para as próximas tentativas.
// Se não houver PNG, lança erro: o Discord só mostra PNG como imagem e esta integração nunca envia outro formato.
async function receiptImage(env, data) {
  const pk = pngKey(data.code);
  const name = `comprovante-${data.code}.png`;
  try { const hit = env.UPLOADS ? await env.UPLOADS.get(pk) : null; if (hit) return { bytes: await toBytes(hit.body), type: 'image/png', name, format: 'png' }; } catch { /* sem cache: gera de novo */ }
  let svg = null;
  try { const o = env.UPLOADS ? await env.UPLOADS.get(receiptKey(data.code)) : null; if (o) svg = await new Response(o.body).text(); } catch { /* cai para o SVG montado dos dados do pedido */ }
  if (!svg) svg = buildReceiptSvg(data);
  let bytes;
  try { bytes = await svgToPng(svg); } catch (e) { throw new Error(`não foi possível gerar a imagem PNG do comprovante (${String(e?.message || e).slice(0, 160)})`); }
  try { if (env.UPLOADS) await env.UPLOADS.put(pk, bytes, { httpMetadata: { contentType: 'image/png' } }); } catch { /* o cache é só um ganho de tempo */ }
  return { bytes, type: 'image/png', name, format: 'png' };
}

// ---------- envio do comprovante (um por pedido) ----------
async function deliver(env, orderId, token, channelId, actor, ip) {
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
    const msg = scrub(error, token).slice(0, 300);
    await env.DB.prepare("UPDATE sales_notifications SET status = 'failed', last_error = ?, updated_at = ? WHERE order_id = ? AND status = 'sending'").bind(msg, nowIso(), orderId).run();
    await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, erro: msg }, 'erro', ip);
    return { ok: false, code, error: msg };
  };
  try {
    const img = await receiptImage(env, data);
    const r = await sendImage(token, channelId, img);
    if (!r.ok) return await fail(r.error);
    await env.DB.prepare("UPDATE sales_notifications SET status = 'sent', sent_at = ?, discord_message_id = ?, format = ?, last_error = NULL, updated_at = ? WHERE order_id = ?").bind(nowIso(), r.messageId, img.format, nowIso(), orderId).run();
    await audit(env, actor, 'vendas.discord.enviar', 'order', code, { tentativa: attempts, formato: img.format, mensagem_id: r.messageId }, 'ok', ip);
    return { ok: true, code, format: img.format };
  } catch (e) {
    return await fail(`Erro ao preparar o envio: ${e?.message || e}`);
  }
}

// Automático: chamado após a aprovação efetiva do pagamento. Nunca lança erro.
export async function sendSalesReceipt(env, orderId, { actor = 'sistema', ip = null, manual = false } = {}) {
  const token = botToken(env);
  try {
    const c = await readConfig(env);
    if (!c.available) return { ok: false, skipped: 'migrações 0009/0010 pendentes' };
    if (!token) return { ok: false, skipped: 'token do bot não configurado' };
    if (!c.channel) return { ok: false, skipped: 'canal não configurado' };
    if (!c.enabled && !manual) return { ok: false, skipped: 'envio automático desativado' };
    return await deliver(env, orderId, token, c.channel, actor, ip);
  } catch (e) {
    const msg = scrub(String(e?.message || e), token).slice(0, 300);
    try { await audit(env, actor, 'vendas.discord.enviar', 'order', String(orderId), { erro: msg }, 'erro', ip); } catch { /* auditoria é melhor-esforço */ }
    console.error('Bot de vendas:', msg);
    return { ok: false, error: msg };
  }
}

// Reenvio manual (painel): só pedidos que ainda não foram enviados com sucesso. Não mexe em pedido, assinatura nem VIP.
export async function adminResendSalesReceipt(env, actor, ip, code) {
  const o = await env.DB.prepare('SELECT id FROM orders WHERE code = ?').bind(code).first();
  if (!o) throw new HttpError(404, 'Pedido não encontrado.');
  const c = await readConfig(env);
  if (!c.available) throw new HttpError(503, MIGRATION_MSG);
  if (!botToken(env)) throw new HttpError(409, NO_TOKEN_MSG);
  if (!c.channel) throw new HttpError(409, 'Configure o ID do canal de vendas antes de reenviar.');
  const r = await sendSalesReceipt(env, o.id, { actor, ip, manual: true });
  if (r.skipped === 'duplicado') return json({ ok: false, error: r.message }, 409);
  if (r.skipped) return json({ ok: false, error: `Não enviado: ${r.skipped}.` }, 409);
  if (!r.ok) return json({ ok: false, error: r.error || 'Falha ao enviar.' }, /aprovad|VIP|não encontrado/i.test(r.error || '') ? 409 : 502);
  return json({ ok: true, format: r.format });
}

// ---------- teste da conexão (somente leitura) ----------
// Permissões efetivas do bot no canal, calculadas como o Discord calcula: cargos do servidor + regras do canal (@everyone, cargos, membro).
export function channelPermissions({ guildId, ownerId, botId, memberRoleIds = [], roles = [], overwrites = [] }) {
  const ALL = -1n; // todos os bits ligados
  if (ownerId && String(ownerId) === String(botId)) return ALL;
  const byId = new Map(roles.map((r) => [String(r.id), BigInt(r.permissions || 0)]));
  let perms = byId.get(String(guildId)) || 0n;
  for (const id of memberRoleIds) perms |= byId.get(String(id)) || 0n;
  if (perms & P.ADMINISTRATOR) return ALL;
  const rule = (id, type) => overwrites.find((o) => String(o.id) === String(id) && Number(o.type) === type);
  const apply = (o) => { if (o) { perms &= ~BigInt(o.deny || 0); perms |= BigInt(o.allow || 0); } };
  apply(rule(guildId, 0));
  let allow = 0n, deny = 0n;
  for (const id of memberRoleIds) { const o = rule(id, 0); if (o) { allow |= BigInt(o.allow || 0); deny |= BigInt(o.deny || 0); } }
  perms &= ~deny; perms |= allow;
  apply(rule(botId, 1));
  return perms & P.VIEW_CHANNEL ? perms : 0n; // sem "Ver canal" o Discord nega tudo no canal
}

async function checkConnection(env, token, channelId) {
  const me = await discord(token, 'GET', '/users/@me');
  if (!me.ok) return { ok: false, error: scrub(me.network || `Discord respondeu HTTP ${me.status}: ${hintFor(me)}`, token).slice(0, 300) };
  const botId = String(me.data?.id || '');
  const ch = await discord(token, 'GET', `/channels/${channelId}`);
  if (!ch.ok) return { ok: false, error: scrub(ch.network || `Discord respondeu HTTP ${ch.status}: ${hintFor(ch)}`, token).slice(0, 300) };
  const guildId = String(ch.data?.guild_id || '');
  if (![0, 5].includes(Number(ch.data?.type)) || !guildId) return { ok: false, error: 'O ID informado não é de um canal de texto de servidor. Copie o ID de um canal de texto (ou de avisos) do seu servidor.' };
  if (env.DISCORD_GUILD_ID && String(env.DISCORD_GUILD_ID) !== guildId) return { ok: false, error: 'Este canal pertence a outro servidor (diferente de DISCORD_GUILD_ID). Use um canal do servidor da UPZONE.' };
  const [guild, member, roles] = await Promise.all([discord(token, 'GET', `/guilds/${guildId}`), discord(token, 'GET', `/guilds/${guildId}/members/${botId}`), discord(token, 'GET', `/guilds/${guildId}/roles`)]);
  if (!member.ok) return { ok: false, error: member.status === 404 || member.status === 403 ? 'O bot não está neste servidor. Adicione o bot ao servidor antes de testar.' : scrub(member.network || `Discord respondeu HTTP ${member.status}: ${hintFor(member)}`, token).slice(0, 300) };
  if (!guild.ok || !roles.ok) return { ok: false, error: scrub((guild.ok ? roles : guild).network || `Não foi possível ler os cargos do servidor (HTTP ${(guild.ok ? roles : guild).status}).`, token).slice(0, 300) };
  const perms = channelPermissions({ guildId, ownerId: guild.data?.owner_id, botId, memberRoleIds: member.data?.roles || [], roles: roles.data || [], overwrites: ch.data?.permission_overwrites || [] });
  const timedOut = member.data?.communication_disabled_until && new Date(member.data.communication_disabled_until).getTime() > Date.now();
  const checks = CHECKS.map(([key, label, bit]) => ({ key, label, ok: !timedOut && (perms & bit) === bit }));
  const bot = { name: String(me.data?.username || '').slice(0, 80) };
  const channel = { name: String(ch.data?.name || '').slice(0, 100) };
  if (timedOut) return { ok: false, bot, channel, checks, error: 'O bot está em "castigo" (timeout) no servidor e não consegue enviar mensagens agora.' };
  const missing = checks.filter((c) => !c.ok).map((c) => c.label);
  if (missing.length) return { ok: false, bot, channel, checks, error: `Faltam permissões do bot neste canal: ${missing.join(', ')}.` };
  return { ok: true, bot, channel, checks };
}

export async function adminTestSalesChannel(env, actor, ip) {
  await limitOrThrow(env, `saleschannel-test:${actor}`, 6, 60, 'Muitos testes seguidos. Aguarde um minuto.');
  const c = await readConfig(env);
  if (!c.available) throw new HttpError(503, MIGRATION_MSG);
  const token = botToken(env);
  if (!token) throw new HttpError(409, NO_TOKEN_MSG);
  if (!c.channel) throw new HttpError(409, NO_CHANNEL_MSG);
  const r = await checkConnection(env, token, c.channel); // só o canal SALVO é consultado, nunca um ID vindo da requisição
  const err = r.ok ? null : scrub(r.error, token).slice(0, 300);
  await env.DB.prepare('UPDATE sales_channel_config SET last_test_at = ?, last_test_ok = ?, last_test_error = ? WHERE id = 1').bind(nowIso(), r.ok ? 1 : 0, err).run();
  await audit(env, actor, 'vendas.canal.testar', 'sales_channel', null, r.ok ? null : { erro: err }, r.ok ? 'ok' : 'erro', ip);
  return json({ ok: r.ok, error: err || undefined, bot: r.bot, channel: r.channel, checks: r.checks }, r.ok ? 200 : 502);
}
