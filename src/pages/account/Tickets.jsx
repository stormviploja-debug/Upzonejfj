import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Headset, LifeBuoy, MessageSquare, Send } from 'lucide-react';
import PageHeader from '../../components/account/PageHeader.jsx';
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
      <PageHeader icon={LifeBuoy} title="Suporte" subtitle="Fale com a equipe UPZONE. Acompanhe cada atendimento em um só lugar." />
      <section className="panel relative overflow-hidden !border-brand-400/30 p-0">
        <div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-brand-600 via-brand-400 to-amber-300" />
        <form onSubmit={create} className="space-y-4 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-500/15 text-brand-300"><MessageSquare className="h-5 w-5" aria-hidden="true" /></span>
            <div><h2 className="font-display text-lg font-bold leading-tight">Abrir ticket</h2><p className="text-xs text-silver-400">Conte o que aconteceu e responderemos por aqui.</p></div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2"><Label text="Categoria"><select className={inputCls} value={f.category} onChange={set('category')}>{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Label>
            <Label text="Assunto"><input className={inputCls} value={f.subject} onChange={set('subject')} required minLength={3} maxLength={140} /></Label></div>
          <Label text="Mensagem"><textarea className={inputCls} rows={4} value={f.message} onChange={set('message')} required maxLength={4000} /></Label>
          <Label text="Anexo (opcional: JPG, PNG, WEBP ou PDF, até 5 MB)"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full rounded-xl border border-dashed border-silver-400/25 bg-ink-900/50 p-3 text-sm text-silver-300 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-500/20 file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-brand-200" /></Label>
          <Msg m={a.msg} /><Btn type="submit" busy={a.busy} className="w-full sm:w-auto"><Send className="h-4 w-4" aria-hidden="true" />Enviar</Btn>
        </form>
      </section>
      <div>
        <h2 className="mb-2 flex items-center gap-2 font-display text-lg font-bold"><Headset className="h-5 w-5 text-brand-300" aria-hidden="true" />Meus atendimentos</h2>
        <Async state={live ? { ...state, data: live, loading: false, error: null } : state}>{(d) => d.tickets.length === 0 ? <Empty>Você não tem tickets.</Empty> : (
          <ul className="space-y-2.5">{d.tickets.map((t) => {
            const st = ticketStatus(t.status), unread = hasUnread('user', t);
            const bar = t.status === 'closed' ? 'bg-red-500' : unread ? 'bg-brand-400' : 'bg-silver-400/25';
            return (<li key={t.code}><Link to={`/conta/tickets/${t.code}`} className={`panel panel-hover group relative flex items-center gap-3 overflow-hidden py-4 pl-5 pr-3 sm:pr-4 ${t.status === 'closed' ? '!border-red-500/40' : unread ? '!border-brand-400/60' : ''}`}>
              <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="rounded-md bg-brand-500/15 px-2 py-0.5 font-display text-xs font-bold tracking-wide text-brand-200">{t.code}</span><span className="font-display font-bold [overflow-wrap:anywhere]">{t.subject}</span>{unread && <span className="rounded-full bg-brand-500 px-2 py-0.5 font-sans text-[11px] font-bold text-white">Nova mensagem</span>}</p>
                {t.last_preview && <p className={`truncate text-sm ${unread ? 'text-white' : 'text-silver-300'}`}>{t.last_author_type === 'user' ? 'Você: ' : ''}{t.last_preview}</p>}
                <p className="text-xs text-silver-400">{t.assigned_to ? `Atendente: ${t.assigned_to} · ` : ''}Atualizado em {dt(t.updated_at)}</p>
              </div>
              <div className="flex shrink-0 items-center gap-2"><Badge tone={st.tone}>{st.label}</Badge><ChevronRight className="h-4 w-4 text-silver-400 transition group-hover:translate-x-0.5 group-hover:text-white" aria-hidden="true" /></div>
            </Link></li>);
          })}</ul>
        )}</Async>
      </div>
    </div>
  );
}

export function TicketDetalhe() {
  const { code } = useParams();
  return (
    <div className="space-y-4">
      <Link to="/conta/tickets" className="tap inline-flex items-center gap-2 rounded-full border border-silver-400/20 bg-ink-800/70 px-4 text-sm font-semibold text-silver-200 transition hover:border-brand-400/60 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Suporte</Link>
      <TicketChat key={code} viewer="user" code={code} />
    </div>
  );
}
