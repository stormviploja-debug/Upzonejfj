import { useEffect, useRef } from 'react';
import { Async, Badge, Card, Empty } from '../../components/kit/Kit.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import useAsync from '../../lib/useAsync.js';
import { get, post } from '../../lib/api.js';
import { dt } from '../../lib/money.js';

const LABEL = { promocao: 'Promoção', pedido: 'Pedido', vip: 'VIP', ticket: 'Ticket', novidade: 'Novidade', cupom: 'Cupom' };

// Abrir a aba "Avisos" já marca tudo como lido (sem botão). A lista mostrada continua destacando o que era novo
// nesta abertura; o contador do menu zera assim que o servidor confirma.
export default function Notificacoes() {
  const { setUnread } = useCustomer();
  const state = useAsync(() => get('/account/notifications'), []);
  const marked = useRef(false);

  useEffect(() => {
    const d = state.data;
    if (!d || marked.current) return;
    marked.current = true;
    if (!(d.unread > 0)) { setUnread(d.unread || 0); return; }
    post('/account/notifications/read-all')
      .then(() => setUnread(0))
      .catch(() => { marked.current = false; setUnread(d.unread); }); // falhou: o aviso continua não lido e tenta de novo na próxima abertura
  }, [state.data, setUnread]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Notificações{state.data?.unread > 0 && <span className="ml-2 text-base text-brand-300">({state.data.unread} {state.data.unread === 1 ? 'nova' : 'novas'})</span>}</h1>
      <Async state={state}>{(d) => d.notifications.length === 0 ? <Empty>Você não tem notificações.</Empty> : (
        <ul className="space-y-2">{d.notifications.map((n) => (
          <li key={n.id}><Card className={`space-y-1 ${n.read_at ? 'opacity-70' : 'border-brand-400/40'}`}>
            <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><Badge tone={n.read_at ? 'gray' : 'blue'}>{n.read_at ? (LABEL[n.category] || n.category) : `Novo · ${LABEL[n.category] || n.category}`}</Badge><h2 className="font-semibold text-silver-100">{n.title}</h2></div><span className="text-xs text-silver-400">{dt(n.created_at)}</span></div>
            <p className="text-sm text-silver-300">{n.message}</p>
            {n.info && <p className="text-sm text-brand-300">{n.info}</p>}
          </Card></li>))}</ul>
      )}</Async>
    </div>
  );
}
