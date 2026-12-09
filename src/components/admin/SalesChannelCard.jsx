import { useState } from 'react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../kit/Kit.jsx';
import ConfirmDialog from '../kit/ConfirmDialog.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, post, put } from '../../lib/api.js';

const when = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR') : '—');
const STATUS = { sent: ['green', 'Enviado'], failed: ['red', 'Falhou'], sending: ['amber', 'Enviando'] };

// Configurações → Canal de vendas. A URL do webhook só é digitada aqui e enviada ao servidor: ela nunca volta para esta tela.
export default function SalesChannelCard() {
  const state = useAsync(() => get('/admin/sales-channel'), []);
  const [hook, setHook] = useState('');
  const [askRemove, setAskRemove] = useState(false);
  const save = useAction(), toggle = useAction(), test = useAction(), resend = useAction(), remove = useAction();
  const reload = () => state.reload();

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold">Canal de vendas (Discord)</h2>
        {state.data?.available && (
          <div className="flex gap-2">
            <Badge tone={state.data.configured ? 'green' : 'amber'}>{state.data.configured ? 'Integração configurada' : 'Integração não configurada'}</Badge>
            {state.data.configured && <Badge tone={state.data.enabled ? 'green' : 'gray'}>{state.data.enabled ? 'Envio automático ligado' : 'Envio automático desligado'}</Badge>}
          </div>
        )}
      </div>
      <Async state={state}>{(d) => (
        <div className="space-y-4">
          <p className="text-sm text-silver-300">Quando uma compra VIP é aprovada, o comprovante é enviado sozinho para o canal do Discord ligado ao webhook abaixo. Pedidos pendentes, recusados ou não pagos nunca são enviados.</p>
          {!d.available ? (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">{d.hint}</p>
          ) : (
            <>
              <Label text={d.configured ? 'Trocar o webhook do canal' : 'Webhook do canal de vendas'}>
                <input type="password" autoComplete="off" spellCheck={false} className={inputCls} value={hook} onChange={(e) => setHook(e.target.value)}
                  placeholder={d.configured ? `Webhook atual ${d.webhook_hint} (por segurança não é exibido)` : 'https://discord.com/api/webhooks/…'} />
              </Label>
              <div className="flex flex-wrap gap-2">
                <Btn busy={save.busy} disabled={!hook.trim()} onClick={async () => { const r = await save.run(() => put('/admin/sales-channel', { webhook_url: hook.trim() }), 'Webhook salvo.'); if (r) { setHook(''); reload(); } }}>Salvar webhook</Btn>
                <Btn variant="ghost" busy={test.busy} disabled={!d.configured || Boolean(hook.trim())} title={hook.trim() ? 'Salve o webhook antes de testar' : undefined}
                  onClick={async () => { await test.run(() => post('/admin/sales-channel/test'), 'Mensagem de TESTE enviada ao canal.'); reload(); }}>Testar envio</Btn>
                {d.configured && (
                  <Btn variant="ghost" busy={toggle.busy} onClick={async () => { const r = await toggle.run(() => put('/admin/sales-channel', { enabled: !d.enabled }), d.enabled ? 'Envio automático desativado.' : 'Envio automático ativado.'); if (r) reload(); }}>{d.enabled ? 'Desativar envio automático' : 'Ativar envio automático'}</Btn>
                )}
                {d.configured && <Btn variant="danger" onClick={() => setAskRemove(true)}>Remover webhook</Btn>}
              </div>
              <Msg m={save.msg} /><Msg m={test.msg} /><Msg m={toggle.msg} />
              {d.last_test && <p className="text-xs text-silver-400">Último teste: {when(d.last_test.at)} — {d.last_test.ok ? 'recebido pelo Discord' : `falhou (${d.last_test.error || 'sem detalhes'})`}.</p>}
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
          <ConfirmDialog open={askRemove} title="Remover o webhook?" confirmLabel="Remover" busy={remove.busy} error={remove.msg && !remove.msg.ok ? remove.msg.msg : ''}
            onCancel={() => setAskRemove(false)} onConfirm={async () => { const r = await remove.run(() => del('/admin/sales-channel')); if (r) { setAskRemove(false); reload(); } }}>
            O envio automático para o Discord será desligado até você configurar um novo webhook. Pedidos e VIPs não são afetados.
          </ConfirmDialog>
        </div>
      )}</Async>
    </Card>
  );
}
