import { useEffect, useState } from 'react';
import { Bot, CheckCircle2, Hash, KeyRound, Power, XCircle } from 'lucide-react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../kit/Kit.jsx';
import ConfirmDialog from '../kit/ConfirmDialog.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, post, put } from '../../lib/api.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');
const STATUS = { sent: ['green', 'Enviado'], failed: ['red', 'Falhou'], sending: ['amber', 'Enviando'] };
const BOT_STATE = {
  connected: ['bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,.8)]', 'Conectado', 'green'],
  untested: ['bg-amber-400', 'Configurado — ainda não testado', 'amber'],
  error: ['bg-red-400', 'Falha na última verificação', 'red'],
  not_configured: ['bg-silver-500', 'Não configurado', 'gray'],
};

// Bloco numerado da tela (mesmo visual azul dos demais cartões do painel).
function Section({ icon: Icon, title, badge, children }) {
  return (
    <section className="rounded-xl border border-brand-400/20 bg-ink-900/60 p-4 sm:p-5">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-brand-300"><Icon className="h-4 w-4" aria-hidden="true" />{title}</h3>
        {badge}
      </header>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

// Configurações → Bot de vendas. O token do bot NUNCA aparece aqui (é um Secret do Cloudflare); o ID do canal não é segredo.
export default function SalesChannelCard() {
  const state = useAsync(() => get('/admin/sales-channel'), []);
  const [channel, setChannel] = useState('');
  const [checks, setChecks] = useState(null);
  const [askRemove, setAskRemove] = useState(false);
  const save = useAction(), toggle = useAction(), test = useAction(), resend = useAction(), remove = useAction();
  const reload = () => state.reload();
  const savedChannel = state.data?.channel_id || '';
  useEffect(() => { setChannel(savedChannel); }, [savedChannel]);

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-bold"><Bot className="h-5 w-5 text-brand-400" aria-hidden="true" />Bot de vendas (Discord)</h2>
        {state.data?.available && <Badge tone={BOT_STATE[state.data.status]?.[2] || 'gray'}>{BOT_STATE[state.data.status]?.[1]}</Badge>}
      </div>
      <Async state={state}>{(d) => (
        <div className="space-y-4">
          <p className="text-sm text-silver-300">Quando uma compra VIP é aprovada, o bot oficial da UPZONE publica no canal escolhido <b className="text-silver-100">somente a imagem do comprovante</b> (sem texto). Pedidos pendentes, recusados ou não pagos nunca são enviados.</p>
          {!d.available ? (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">{d.hint}</p>
          ) : (
            <>
              <Section icon={KeyRound} title="Token do bot" badge={<Badge tone={d.token_configured ? 'green' : 'amber'}>{d.token_configured ? 'Configurado no Cloudflare' : 'Não configurado'}</Badge>}>
                <div className="flex items-center gap-3 rounded-md bg-ink-950 px-3 py-2.5 font-mono text-sm tracking-widest text-silver-400" aria-hidden="true">{d.token_configured ? '••••••••••••••••••••••••••••' : '—'}</div>
                <p className="text-xs text-silver-400">O token é um segredo privado: nunca é exibido, gravado no banco nem enviado ao navegador. Para definir ou trocar, edite o Secret <code className="rounded bg-ink-950 px-1 py-0.5 text-silver-200">DISCORD_BOT_TOKEN</code> em Cloudflare → Pages → Settings → Variables and Secrets e faça um novo deploy.</p>
              </Section>

              <Section icon={Hash} title="ID do canal Discord">
                <Label text={d.channel_id ? 'Canal de vendas atual (altere e salve para trocar)' : 'Canal onde os comprovantes serão enviados'}>
                  <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={20} className={`${inputCls} font-mono`} value={channel} onChange={(e) => setChannel(e.target.value.replace(/\s+/g, ''))} placeholder="Ex.: 123456789012345678" />
                </Label>
                <p className="text-xs text-silver-400">No Discord, ative o Modo desenvolvedor (Configurações → Avançado), clique com o botão direito no canal e escolha “Copiar ID do canal”. O bot só envia para este canal.</p>
                <div className="flex flex-wrap gap-2">
                  <Btn busy={save.busy} disabled={!channel.trim() || channel.trim() === savedChannel} onClick={async () => { setChecks(null); const r = await save.run(() => put('/admin/sales-channel', { channel_id: channel.trim() }), 'Canal salvo. Teste a conexão para confirmar as permissões do bot.'); if (r) reload(); }}>Salvar canal</Btn>
                  {d.channel_id && <Btn variant="danger" onClick={() => setAskRemove(true)}>Remover canal</Btn>}
                </div>
                <Msg m={save.msg} />
                {d.legacy_webhook_ignored && <p className="text-xs text-amber-200">Havia um webhook salvo na versão anterior. Ele não é mais usado e será apagado ao salvar o canal do bot.</p>}
              </Section>

              <Section icon={Bot} title="Status do bot" badge={<span className="flex items-center gap-2 text-sm text-silver-200"><span className={`h-2.5 w-2.5 rounded-full ${BOT_STATE[d.status]?.[0]}`} aria-hidden="true" />{BOT_STATE[d.status]?.[1]}</span>}>
                <p className="text-xs text-silver-400">“Conectado” só aparece depois de um teste bem-sucedido. O teste confere o token, o acesso ao canal e as permissões <b className="text-silver-200">Ver canal</b>, <b className="text-silver-200">Enviar mensagens</b> e <b className="text-silver-200">Anexar arquivos</b>. Ele <b className="text-silver-200">não envia nenhuma mensagem</b>, não cria venda e não ativa VIP.</p>
                <div className="flex flex-wrap gap-2">
                  <Btn variant="ghost" busy={test.busy} disabled={!d.token_configured || !d.channel_id || channel.trim() !== savedChannel} title={channel.trim() !== savedChannel ? 'Salve o canal antes de testar' : undefined}
                    onClick={async () => { setChecks(null); const r = await test.run(() => post('/admin/sales-channel/test'), 'Conexão verificada. Nenhuma mensagem foi enviada ao canal.'); if (r) setChecks(r); reload(); }}>Testar conexão</Btn>
                </div>
                <Msg m={test.msg} />
                {checks?.ok && (
                  <ul className="grid gap-1.5 sm:grid-cols-3" aria-label="Permissões do bot no canal">
                    {checks.checks.map((c) => <li key={c.key} className="flex items-center gap-2 rounded-md bg-ink-950 px-3 py-2 text-sm">{c.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" /> : <XCircle className="h-4 w-4 text-red-400" aria-hidden="true" />}{c.label}</li>)}
                  </ul>
                )}
                {checks?.ok && <p className="text-xs text-silver-400">Bot “{checks.bot?.name}” com acesso ao canal “{checks.channel?.name}”.</p>}
                {d.last_test && <p className="text-xs text-silver-400">Último teste: {when(d.last_test.at)} — {d.last_test.ok ? 'bot com acesso e permissões corretas' : `falhou (${d.last_test.error || 'sem detalhes'})`}.</p>}
                {!d.token_configured && <p className="text-xs text-amber-200">Defina o Secret DISCORD_BOT_TOKEN para poder testar e enviar.</p>}
              </Section>

              <Section icon={Power} title="Envio automático" badge={<Badge tone={d.active ? 'green' : 'gray'}>{d.active ? 'Ligado e funcionando' : d.enabled ? 'Ligado (falta o token do bot)' : 'Desligado'}</Badge>}>
                <div className="flex items-center justify-between gap-4">
                  <p className="text-sm text-silver-300">Enviar o comprovante ao canal assim que o pagamento for aprovado, sem nenhuma ação do administrador. A escolha fica salva no banco.</p>
                  <button type="button" role="switch" aria-checked={d.enabled} aria-label="Envio automático" disabled={toggle.busy || !d.channel_id}
                    onClick={async () => { const r = await toggle.run(() => put('/admin/sales-channel', { enabled: !d.enabled }), d.enabled ? 'Envio automático desativado.' : 'Envio automático ativado.'); if (r) reload(); }}
                    className={`relative h-7 w-12 shrink-0 rounded-full border transition disabled:cursor-not-allowed disabled:opacity-50 ${d.enabled ? 'border-brand-400 bg-brand-600 shadow-neon' : 'border-silver-400/30 bg-ink-950'}`}>
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${d.enabled ? 'left-6' : 'left-0.5'}`} />
                  </button>
                </div>
                {!d.channel_id && <p className="text-xs text-silver-400">Salve o ID do canal para poder ativar.</p>}
                <Msg m={toggle.msg} />
              </Section>

              {d.updated_at && <p className="text-xs text-silver-400">Configuração alterada em {when(d.updated_at)}{d.updated_by ? ` por ${d.updated_by.replace(/^admin:\d+:/, '')}` : ''}.</p>}
              <div>
                <h3 className="mb-2 text-sm font-bold text-silver-200">Últimos envios</h3>
                {d.recent.length === 0 ? <p className="text-sm text-silver-400">Nenhum envio registrado ainda.</p> : (
                  <ul className="space-y-1.5">
                    {d.recent.map((r) => { const [tone, label] = STATUS[r.status] || ['gray', r.status]; return (
                      <li key={r.order_code} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-ink-900 px-3 py-2 text-sm">
                        <span className="font-mono">{r.order_code}</span>
                        <span className="flex flex-wrap items-center gap-2">
                          {r.status === 'failed' && r.last_error && <span className="max-w-xs truncate text-xs text-red-300" title={r.last_error}>{r.last_error}</span>}
                          <span className="text-xs text-silver-400">{when(r.sent_at || r.updated_at)}</span>
                          <Badge tone={tone}>{label}{r.status === 'sent' && r.format === 'svg' ? ' (SVG, versão anterior)' : ''}</Badge>
                          {r.status === 'failed' && <Btn variant="ghost" className="!px-3 !py-1.5" busy={resend.busy} onClick={async () => { await resend.run(() => post(`/admin/sales-channel/resend/${r.order_code}`), `Pedido ${r.order_code} reenviado.`); reload(); }}>Reenviar</Btn>}
                        </span>
                      </li>); })}
                  </ul>
                )}
                <div className="mt-2"><Msg m={resend.msg} /></div>
              </div>
            </>
          )}
          <ConfirmDialog open={askRemove} title="Remover o canal de vendas?" confirmLabel="Remover" busy={remove.busy} error={remove.msg && !remove.msg.ok ? remove.msg.msg : ''}
            onCancel={() => setAskRemove(false)} onConfirm={async () => { const r = await remove.run(() => del('/admin/sales-channel')); if (r) { setAskRemove(false); setChecks(null); reload(); } }}>
            O envio automático para o Discord será desligado até você salvar um novo canal. O histórico de envios, os pedidos e os VIPs não são afetados.
          </ConfirmDialog>
        </div>
      )}</Async>
    </Card>
  );
}
