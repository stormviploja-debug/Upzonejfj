import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Async, Badge, Btn, Card, Empty, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import TicketChat from '../../components/tickets/TicketChat.jsx';
import useAsync from '../../lib/useAsync.js';
import { hasUnread, ticketStatus, usePolling } from '../../lib/tickets.js';
import { get, post, upload } from '../../lib/api.js';
import { dt } from '../../lib/money.js';

const CATS = [['pedido', 'Pedido'], ['pagamento', 'Pagamento'], ['vip', 'VIP'], ['produto', 'Produto'], ['conta', 'Conta'], ['outro', 'Outro']];

export function TicketsLista() {
  const state = useAsync(() => get('/account/tickets'), []);
  const [live, setLive] = useState(null); // lista atualizada automaticamente (novas respostas e mudanças de status)
  usePolling(async () => setLive(await get('/account/tickets')), 10000);
  const [f, setF] = useState({ category: 'pedido', subject: '', message: '' });
  const [file, setFile] = useState(null);
  const a = useAction();
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const create = async (e) => { e.preventDefault(); const r = await a.run(() => (file ? upload('/account/tickets', file, f) : post('/account/tickets', f)), 'Ticket aberto.'); if (r) { setF({ category: 'pedido', subject: '', message: '' }); setFile(null); setLive(null); state.reload(); } };
  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-bold">Suporte</h1>
      <Card><form onSubmit={create} className="space-y-3">
        <h2 className="text-lg font-bold">Abrir ticket</h2>
        <div className="grid gap-3 sm:grid-cols-2"><Label text="Categoria"><select className={inputCls} value={f.category} onChange={set('category')}>{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Label>
          <Label text="Assunto"><input className={inputCls} value={f.subject} onChange={set('subject')} required minLength={3} maxLength={140} /></Label></div>
        <Label text="Mensagem"><textarea className={inputCls} rows={4} value={f.message} onChange={set('message')} required maxLength={4000} /></Label>
        <Label text="Anexo (opcional: JPG, PNG, WEBP ou PDF, até 5 MB)"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm" /></Label>
        <Msg m={a.msg} /><Btn type="submit" busy={a.busy}>Enviar</Btn>
      </form></Card>
      <Async state={live ? { ...state, data: live, loading: false, error: null } : state}>{(d) => d.tickets.length === 0 ? <Empty>Você não tem tickets.</Empty> : (
        <ul className="space-y-2">{d.tickets.map((t) => {
          const st = ticketStatus(t.status), unread = hasUnread('user', t);
          return (<li key={t.code}><Link to={`/conta/tickets/${t.code}`} className={`panel panel-hover flex flex-wrap items-center justify-between gap-2 p-4 ${t.status === 'closed' ? '!border-red-500/40' : unread ? 'border-brand-400/60' : ''}`}>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-display font-bold">{t.code} · {t.subject}{unread && <span className="rounded-full bg-brand-500 px-2 py-0.5 font-sans text-[11px] font-bold text-white">Nova mensagem</span>}</p>
              {t.last_preview && <p className={`truncate text-sm ${unread ? 'text-white' : 'text-silver-300'}`}>{t.last_author_type === 'user' ? 'Você: ' : ''}{t.last_preview}</p>}
              <p className="text-xs text-silver-400">{t.assigned_to ? `Atendente: ${t.assigned_to} · ` : ''}Atualizado em {dt(t.updated_at)}</p>
            </div>
            <Badge tone={st.tone}>{st.label}</Badge>
          </Link></li>);
        })}</ul>
      )}</Async>
    </div>
  );
}

export function TicketDetalhe() {
  const { code } = useParams();
  return (
    <div className="space-y-4">
      <Link to="/conta/tickets" className="text-sm text-silver-400 hover:text-white">← Suporte</Link>
      <TicketChat key={code} viewer="user" code={code} />
    </div>
  );
}
