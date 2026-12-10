import { useCallback, useEffect, useRef, useState } from 'react';
import { Async, Badge, Empty } from '../../components/kit/Kit.jsx';
import { H1 } from '../../components/kit/Admin.jsx';
import TicketChat, { Avatar } from '../../components/tickets/TicketChat.jsx';
import useAsync from '../../lib/useAsync.js';
import { get } from '../../lib/api.js';
import { dt } from '../../lib/money.js';
import { hasUnread, ticketStatus, usePolling } from '../../lib/tickets.js';

const FILTROS = [['active', 'Ativos'], ['open', 'Abertos'], ['in_progress', 'Em atendimento'], ['closed', 'Fechados'], ['', 'Todos']];

export default function TicketsAdmin() {
  const [status, setStatus] = useState('active');
  const [sel, setSel] = useState(null);
  const [, setTick] = useState(0); // re-renderiza a lista quando uma conversa é marcada como vista
  const chatRef = useRef(null);
  const url = `/admin/tickets?status=${status}`;
  const state = useAsync(() => get(url), [status]);
  const [live, setLive] = useState(null); // { status, data }: lista atualizada automaticamente
  const refresh = useCallback(async () => { const d = await get(url); setLive({ status, data: d }); }, [url, status]);
  usePolling(refresh, 8000);
  const data = live && live.status === status ? live.data : state.data;
  useEffect(() => { if (sel && window.matchMedia('(max-width: 1023px)').matches) chatRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [sel]);

  return (
    <div>
      <H1>Tickets</H1>
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Filtrar por status">
        {FILTROS.map(([v, l]) => {
          const c = data?.counts;
          const n = c ? (v === 'active' ? c.open + c.in_progress : v ? c[v] : c.open + c.in_progress + c.closed) : null;
          return <button key={v} type="button" role="tab" aria-selected={status === v} onClick={() => setStatus(v)} className={`tap rounded-full border px-4 py-2 text-sm font-semibold transition ${status === v ? 'border-brand-400 bg-brand-500/20 text-white shadow-neon' : 'border-silver-400/25 text-silver-300 hover:border-brand-400/60'}`}>{l}{n !== null && <span className="ml-2 rounded-full bg-ink-700 px-2 py-0.5 text-xs">{n}</span>}</button>;
        })}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div>
          <Async state={data && !state.error ? { ...state, data, loading: false } : state}>{(d) => (d.tickets.length === 0 ? <Empty>Nenhum ticket.</Empty> : (
            <ul className="space-y-2 lg:max-h-[75vh] lg:overflow-y-auto lg:pr-1">{d.tickets.map((t) => {
              const st = ticketStatus(t.status), unread = hasUnread('admin', t);
              return (
                <li key={t.code}>
                  <button type="button" onClick={() => setSel(t.code)} aria-current={sel === t.code} className={`panel panel-hover flex w-full items-start gap-3 p-3 text-left ${sel === t.code ? 'border-brand-400/70 bg-brand-500/10' : t.status === 'closed' ? '!border-red-500/40' : unread ? 'border-brand-400/40' : ''}`}>
                    <Avatar src={t.customer_avatar} name={t.customer} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2"><span className="truncate text-sm font-bold">{t.customer}</span><span className="shrink-0 text-[11px] text-silver-400">{dt(t.updated_at)}</span></span>
                      <span className="block truncate text-sm text-silver-100">{t.code} · {t.subject}</span>
                      {t.last_preview && <span className={`block truncate text-xs ${unread ? 'font-semibold text-white' : 'text-silver-400'}`}>{t.last_author_type === 'admin' ? 'Equipe: ' : ''}{t.last_preview}</span>}
                      <span className="mt-1.5 flex flex-wrap items-center gap-2"><Badge tone={st.tone}>{st.label}</Badge>{t.assigned_to && <span className="text-xs text-silver-400">{t.assigned_to}</span>}{unread && <span className="rounded-full bg-brand-500 px-2 py-0.5 text-[11px] font-bold text-white">Nova</span>}</span>
                    </span>
                  </button>
                </li>
              );
            })}</ul>
          ))}</Async>
        </div>
        <div ref={chatRef} className="min-w-0 scroll-mt-4 lg:sticky lg:top-4 lg:self-start">
          {sel ? <TicketChat key={sel} viewer="admin" code={sel} onChanged={refresh} onSeen={() => setTick((n) => n + 1)} /> : <Empty>Selecione um ticket para abrir a conversa.</Empty>}
        </div>
      </div>
    </div>
  );
}
