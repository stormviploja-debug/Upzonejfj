import { Async, Badge, Btn, Card, Empty, useAction } from '../../components/kit/Kit.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import useAsync from '../../lib/useAsync.js';
import { get, post } from '../../lib/api.js';
import { dt } from '../../lib/money.js';

const LABEL = { promocao: 'Promoção', pedido: 'Pedido', vip: 'VIP', ticket: 'Ticket', novidade: 'Novidade', cupom: 'Cupom' };

export default function Notificacoes() {
  const { setUnread } = useCustomer();
  const state = useAsync(async () => { const r = await get('/account/notifications'); setUnread(r.unread); return r; }, []);
  const a = useAction();
  const read = async (id) => { await a.run(() => post(`/account/notifications/${id}/read`)); state.reload(); };
  const readAll = async () => { await a.run(() => post('/account/notifications/read-all')); state.reload(); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-2xl font-bold">Notificações{state.data?.unread > 0 && <span className="ml-2 text-base text-brand-300">({state.data.unread} não lidas)</span>}</h1>
        <Btn variant="ghost" busy={a.busy} disabled={!state.data?.unread} onClick={readAll}>Marcar todas como lidas</Btn></div>
      <Async state={state}>{(d) => d.notifications.length === 0 ? <Empty>Você não tem notificações.</Empty> : (
        <ul className="space-y-2">{d.notifications.map((n) => (
          <li key={n.id}><Card className={`space-y-1 ${n.read_at ? 'opacity-70' : 'border-brand-400/40'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Badge tone={n.read_at ? 'gray' : 'blue'}>{LABEL[n.category] || n.category}</Badge><h2 className="font-semibold text-silver-100">{n.title}</h2></div><span className="text-xs text-silver-400">{dt(n.created_at)}</span></div>
            <p className="text-sm text-silver-300">{n.message}</p>
            {n.info && <p className="text-sm text-brand-300">{n.info}</p>}
            {!n.read_at && <button type="button" onClick={() => read(n.id)} className="tap text-xs text-brand-300 underline">Marcar como lida</button>}
          </Card></li>))}</ul>
      )}</Async>
    </div>
  );
}
