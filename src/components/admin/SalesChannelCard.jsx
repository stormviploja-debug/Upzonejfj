import { useState } from 'react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../kit/Kit.jsx';
import ConfirmDialog from '../kit/ConfirmDialog.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, post, put } from '../../lib/api.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');
const STATUS = { sent: ['green', 'Enviado'], failed: ['red', 'Falhou'], sending: ['amber', 'Enviando'] };

// Configurações → Canal de vendas. O envio é feito pelo BOT do Discord: o token fica só no servidor (secret DISCORD_BOT_TOKEN da
// Cloudflare) e nunca é digitado, exibido nem recebido por esta tela. Aqui só se configura o ID do canal.
export default function SalesChannelCard() {
  const state = useAsync(() => get('/admin/sales-channel'), []);
  const [channel, setChannel] = useState(null); // null = ainda não editado (mostra o valor salvo)
  const [askRemove, setAskRemove] = useState(false);
  const save = useAction(), toggle = useAction(), test = useAction(), resend = useAction(), remove = useAction();
  const reload = () => state.reload();

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Canal de vendas (Discord)</h2>
        {state.data?.available && (
          <div className="flex flex-wrap gap-2">
            <Badge tone={state.data.bot_token_configured ? 'green' : 'amber'}>{state.data.bot_token_configured ? 'Bot: token configurado' : 'Bot: token ausente'}</Badge>
            <Badge tone={state.data.configured ? 'green' : 'amber'}>{state.data.configured ? 'Canal configurado' : 'Canal não configurado'}</Badge>
            {state.data.configured && <Badge tone={state.data.enabled ? 'green' : 'gray'}>{state.data.enabled ? 'Envio automático ligado' : 'Envio automático desligado'}</Badge>}
          </div>
        )}
      </div>
      <Async state={state}>{(d) => {
        const saved = d.channel_id || '';
        const value = channel ?? saved;
        const dirty = value.trim() !== saved;
        return (
          <div className="space-y-4">
            <p className="text-sm text-silver-300">Quando uma compra VIP é aprovada, o bot oficial do Discord publica somente a imagem do comprovante no canal abaixo. Pedidos pendentes, recusados ou não pagos nunca são enviados.</p>
            {!d.available ? (
              <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">{d.hint}</p>
            ) : (
              <>
                {!d.bot_token_configured && (
                  <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">O token do bot não está configurado no servidor. Cadastre o secret <b>DISCORD_BOT_TOKEN</b> em Cloudflare → Pages → Settings → Variables and Secrets e faça um novo deploy. Por segurança, o token nunca é digitado nem exibido neste painel.</p>
                )}
                <Label text="ID do canal de vendas">
                  <input type="text" inputMode="numeric" autoComplete="off" spellCheck={false} maxLength={25} className={inputCls} value={value} onChange={(e) => setChannel(e.target.value.replace(/\s+/g, ''))}
                    placeholder="Ex.: 123456789012345678" />
                </Label>
                <p className="text-xs text-silver-400">No Discord, ative o Modo Desenvolvedor (Configurações → Avançado), clique com o botão direito no canal e escolha “Copiar ID do canal”. O bot precisa estar no servidor com as permissões Ver canal, Enviar mensagens e Anexar arquivos nesse canal.</p>
                <div className="flex flex-wrap gap-2">
                  <Btn busy={save.busy} disabled={!value.trim() || !dirty} onClick={async () => { const r = await save.run(() => put('/admin/sales-channel', { channel_id: value.trim() }), 'ID do canal salvo.'); if (r) { setChannel(null); reload(); } }}>Salvar canal</Btn>
                  <Btn variant="ghost" busy={test.busy} disabled={!d.configured || dirty} title={dirty ? 'Salve o canal antes de testar' : undefined}
                    onClick={async () => { const r = await test.run(() => post('/admin/sales-channel/test')); if (r?.ok) test.setMsg({ ok: true, msg: `Conexão verificada: bot ${r.bot} pode enviar imagens em #${r.channel}. Nenhuma mensagem foi enviada.` }); reload(); }}>Testar conexão</Btn>
                  {d.configured && (
                    <Btn variant="ghost" busy={toggle.busy} onClick={async () => { const r = await toggle.run(() => put('/admin/sales-channel', { enabled: !d.enabled }), d.enabled ? 'Envio automático desativado.' : 'Envio automático ativado.'); if (r) reload(); }}>{d.enabled ? 'Desativar envio automático' : 'Ativar envio automático'}</Btn>
                  )}
                  {d.configured && <Btn variant="danger" onClick={() => setAskRemove(true)}>Remover canal</Btn>}
                </div>
                <Msg m={save.msg} /><Msg m={test.msg} /><Msg m={toggle.msg} />
                {d.last_test && <p className="text-xs text-silver-400">Último teste: {when(d.last_test.at)} — {d.last_test.ok ? 'token, canal e permissões conferidos' : `falhou (${d.last_test.error || 'sem detalhes'})`}.</p>}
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
                            <Badge tone={tone}>{label}{r.status === 'sent' && r.format === 'svg' ? ' (SVG)' : ''}</Badge>
                            {r.status === 'failed' && <Btn variant="ghost" className="!px-3 !py-1.5" busy={resend.busy} onClick={async () => { await resend.run(() => post(`/admin/sales-channel/resend/${r.order_code}`), `Pedido ${r.order_code} reenviado.`); reload(); }}>Reenviar</Btn>}
                          </span>
                        </li>); })}
                    </ul>
                  )}
                  <div className="mt-2"><Msg m={resend.msg} /></div>
                </div>
              </>
            )}
            <ConfirmDialog open={askRemove} title="Remover o canal?" confirmLabel="Remover" busy={remove.busy} error={remove.msg && !remove.msg.ok ? remove.msg.msg : ''}
              onCancel={() => setAskRemove(false)} onConfirm={async () => { const r = await remove.run(() => del('/admin/sales-channel')); if (r) { setAskRemove(false); setChannel(null); reload(); } }}>
              O ID do canal será apagado e o envio automático para o Discord será desligado até você configurar um novo canal. O token do bot não é afetado. Pedidos e VIPs não são afetados.
            </ConfirmDialog>
          </div>
        );
      }}</Async>
    </Card>
  );
}
