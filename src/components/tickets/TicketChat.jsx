import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Loader2, Lock, Paperclip, RotateCcw, Send, UserCheck } from 'lucide-react';
import { Badge, Btn, Msg } from '../kit/Kit.jsx';
import { get, post } from '../../lib/api.js';
import { safeUrl } from '../../lib/safeUrl.js';
import { TICKET_CATS, getSeen, markSeen, ticketStatus, usePolling } from '../../lib/tickets.js';

const hhmm = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const dayLabel = (iso) => {
  const d = new Date(iso), n = new Date(), y = new Date(n);
  y.setDate(n.getDate() - 1);
  if (d.toDateString() === n.toDateString()) return 'Hoje';
  if (d.toDateString() === y.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
};

export function Avatar({ src, name, color, size = 36 }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  const url = safeUrl(src);
  const initials = String(name || '?').replace(/^[^\p{L}\p{N}]+/u, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.36), ...(color && /^#[0-9a-f]{3,8}$/i.test(color) ? { background: color } : {}) };
  if (url && !bad) return <img src={url} alt="" referrerPolicy="no-referrer" onError={() => setBad(true)} className="shrink-0 rounded-full object-cover ring-2 ring-brand-400/30" style={style} />;
  return <span aria-hidden="true" className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-brand-600 to-brand-400 font-bold text-white ring-2 ring-brand-400/30" style={style}>{initials}</span>;
}

const Tag = ({ children, tone }) => <span className={`rounded-full px-2 py-px text-[10px] font-bold uppercase tracking-wide ${tone === 'staff' ? 'bg-brand-500/20 text-brand-300' : 'bg-silver-400/15 text-silver-300'}`}>{children}</span>;

// Chat de atendimento (cliente e equipe usam o mesmo componente; muda só o lado e as ações).
// Envia sem recarregar a página, atualiza sozinho a cada poucos segundos e guarda todo o histórico.
export default function TicketChat({ viewer, code, onChanged, onSeen }) {
  const isAdmin = viewer === 'admin';
  const other = isAdmin ? 'user' : 'admin';
  const base = isAdmin ? '/admin/tickets' : '/account/tickets';
  const [ticket, setTicket] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState(null);
  const [text, setText] = useState('');
  const [pending, setPending] = useState(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [unseen, setUnseen] = useState(0);
  const [firstNew, setFirstNew] = useState(null);
  const lastId = useRef(0), ids = useRef(new Set()), gen = useRef(0), sig = useRef(''), atBottom = useRef(true);
  const box = useRef(null), area = useRef(null);

  const toBottom = useCallback((smooth) => { const el = box.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }); }, []);
  const markIfSeen = useCallback(() => {
    if (atBottom.current && document.visibilityState === 'visible' && lastId.current) { markSeen(viewer, code, lastId.current); onSeen?.(); }
  }, [viewer, code, onSeen]);

  // Junta o que chegou do servidor (sem duplicar) e sinaliza novidades do outro lado.
  const apply = useCallback((d, initial = false) => {
    setTicket(d.ticket);
    const add = d.messages.filter((m) => !ids.current.has(m.id));
    add.forEach((m) => ids.current.add(m.id));
    if (add.length) setMessages((cur) => [...cur, ...add]);
    lastId.current = Math.max(lastId.current, d.last_id || 0);
    const incoming = add.filter((m) => m.author_type === other);
    if (!initial && incoming.length && !(atBottom.current && document.visibilityState === 'visible')) {
      setUnseen((n) => n + incoming.length);
      setFirstNew((f) => f ?? incoming[0].id);
    }
    const s = `${d.ticket.status}|${d.ticket.assigned_to}|${d.ticket.updated_at}`;
    if (sig.current && sig.current !== s) onChanged?.(d.ticket);
    sig.current = s;
    return d;
  }, [other, onChanged]);

  useEffect(() => {
    const my = ++gen.current;
    setTicket(null); setMessages([]); setLoading(true); setLoadErr(null); setErr(null); setUnseen(0); setFirstNew(null);
    ids.current = new Set(); lastId.current = 0; sig.current = ''; atBottom.current = true;
    const seen = getSeen(viewer, code);
    get(`${base}/${code}`).then((d) => {
      if (my !== gen.current) return;
      const idx = d.messages.findIndex((m) => m.author_type === other && m.id > seen);
      apply(d, true);
      setFirstNew(seen && idx > 0 ? d.messages[idx].id : null);
      setLoading(false);
      requestAnimationFrame(() => { toBottom(false); markIfSeen(); });
    }).catch((e) => { if (my === gen.current) { setLoadErr(e.message); setLoading(false); } });
  }, [code, viewer, base, other]); // eslint-disable-line react-hooks/exhaustive-deps

  usePolling(async () => {
    if (loading || loadErr || !lastId.current) return;
    const my = gen.current;
    const d = await get(`${base}/${code}?after=${lastId.current}`);
    if (my === gen.current) apply(d);
  }, 4000);

  useLayoutEffect(() => { if (atBottom.current) toBottom(false); }, [messages.length, pending, toBottom]);
  useEffect(() => { if (atBottom.current) markIfSeen(); }, [messages.length, markIfSeen]);
  useEffect(() => {
    const el = area.current;
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 140)}px`; }
  }, [text]);

  const onScroll = () => {
    const el = box.current;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current) { setUnseen(0); markIfSeen(); }
  };

  const send = async () => {
    const body = text.trim();
    if (!body || sending || !ticket || ticket.status === 'closed') return;
    setSending(true); setErr(null); setPending(body); setText(''); atBottom.current = true;
    try {
      const d = await post(isAdmin ? `${base}/${code}/reply` : `${base}/${code}/messages`, { message: body });
      setPending(null); apply(d);
    } catch (e) { setPending(null); setText(body); setErr(e.message); }
    finally { setSending(false); area.current?.focus(); }
  };
  const act = async (fn) => {
    setBusy(true); setErr(null);
    try { const d = await fn(); atBottom.current = true; apply(d); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  // Fechar e reabrir são ações EXCLUSIVAS da administração (o servidor também recusa qualquer outra origem).
  const close = () => { if (isAdmin && window.confirm('Fechar este ticket? O cliente não poderá enviar mensagens até que um administrador o reabra. Nada é apagado.')) act(() => post(`${base}/${code}/close`)); };
  const reopen = () => { if (isAdmin) act(() => post(`${base}/${code}/reopen`)); };
  const claim = () => act(() => post(`${base}/${code}/reply`, { status: 'in_progress', claim: true }));

  // Linhas do chat: separador de dia, divisor "novas mensagens", eventos do sistema e mensagens agrupadas por autor.
  const rows = useMemo(() => {
    const out = [];
    let prev = null, lastDay = null;
    for (const m of messages) {
      const day = new Date(m.created_at).toDateString();
      if (day !== lastDay) { out.push({ k: `d${m.id}`, type: 'day', label: dayLabel(m.created_at) }); lastDay = day; prev = null; }
      if (m.id === firstNew) out.push({ k: 'new', type: 'new' });
      if (m.author_type === 'system') { out.push({ k: m.id, type: 'system', m }); prev = null; continue; }
      const head = !prev || prev.author_type !== m.author_type || prev.author_label !== m.author_label || new Date(m.created_at) - new Date(prev.created_at) > 5 * 60 * 1000 || out[out.length - 1].type !== 'msg';
      out.push({ k: m.id, type: 'msg', m, head, mine: isAdmin ? m.author_type === 'admin' : m.author_type === 'user' });
      prev = m;
    }
    return out;
  }, [messages, firstNew, isAdmin]);

  if (loading) return <div className="panel flex justify-center p-10 text-brand-400"><Loader2 className="h-6 w-6 animate-spin" aria-label="Carregando conversa" /></div>;
  if (loadErr) return <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">{loadErr}</p>;
  if (!ticket) return null;
  const st = ticketStatus(ticket.status), closed = ticket.status === 'closed';
  const Title = isAdmin ? 'h2' : 'h1';

  return (
    <section className={`panel fade-in flex min-w-0 flex-col overflow-hidden p-0 ${closed ? '!border-red-500/60 shadow-[0_0_0_1px_rgba(239,68,68,0.25)]' : ''}`} aria-label={`Conversa do ticket ${ticket.code}`}>
      <header className={`flex flex-wrap items-start justify-between gap-3 border-b p-4 ${closed ? 'border-red-500/30 bg-gradient-to-r from-red-950/60 to-ink-800/40' : 'border-brand-400/15 bg-gradient-to-r from-brand-900/60 to-ink-800/40'}`}>
        <div className="min-w-0">
          <p className="font-display text-xs font-semibold tracking-wide text-brand-300">{ticket.code} · {TICKET_CATS[ticket.category] || ticket.category}</p>
          <Title className="break-words text-lg font-bold leading-tight">{ticket.subject}</Title>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Badge tone={st.tone}>{st.label}</Badge>
            {ticket.assignee
              ? <span className="inline-flex items-center gap-2 text-silver-300"><Avatar src={ticket.assignee.avatar_url} name={ticket.assignee.name} color={ticket.assignee.color} size={24} />Atendente: <b className="text-white">{ticket.assignee.emoji ? `${ticket.assignee.emoji} ` : ''}{ticket.assignee.name}</b></span>
              : <span className="text-silver-400">{closed ? 'Sem atendente' : 'Aguardando atendente'}</span>}
            {isAdmin && <span className="inline-flex items-center gap-2 text-silver-300"><Avatar src={ticket.customer.avatar_url} name={ticket.customer.name} size={24} />Cliente: <b className="text-white">{ticket.customer.name}</b></span>}
          </div>
        </div>
        {isAdmin && (
          <div className="flex flex-wrap gap-2">
            {!closed && (!ticket.assignee || ticket.status === 'open') && <Btn variant="ghost" busy={busy} onClick={claim}><UserCheck className="h-4 w-4" />Assumir atendimento</Btn>}
            {closed ? <Btn variant="ghost" busy={busy} onClick={reopen}><RotateCcw className="h-4 w-4" />Reabrir ticket</Btn> : <Btn variant="danger" busy={busy} onClick={close}><Lock className="h-4 w-4" />Fechar ticket</Btn>}
          </div>
        )}
      </header>
      {closed && (
        <div role="alert" className="flex items-center gap-3 border-b border-red-500/40 bg-red-600/20 px-4 py-3">
          <Lock className="h-6 w-6 shrink-0 text-red-300" aria-hidden="true" />
          <div>
            <p className="font-display text-base font-extrabold uppercase tracking-wider text-red-300">TICKET FECHADO</p>
            <p className="text-xs text-red-100/80">{isAdmin ? 'Conversa bloqueada. Todo o histórico foi mantido. Reabra o ticket para voltar a responder.' : 'Este atendimento foi encerrado pela equipe. Não é possível enviar novas mensagens, mas você pode consultar toda a conversa.'}</p>
          </div>
        </div>
      )}

      <div className="relative bg-ink-900/60">
        <div ref={box} onScroll={onScroll} role="log" aria-live="polite" aria-label="Mensagens" className="h-[58vh] min-h-[300px] max-h-[640px] space-y-1.5 overflow-y-auto overscroll-contain px-3 py-4 sm:px-5">
          {rows.map((r) => {
            if (r.type === 'day') return <div key={r.k} className="flex justify-center py-2"><span className="rounded-full bg-ink-700/80 px-3 py-0.5 text-[11px] font-semibold text-silver-300">{r.label}</span></div>;
            if (r.type === 'new') return <div key={r.k} className="flex items-center gap-3 py-2 text-[11px] font-bold uppercase tracking-wide text-brand-300"><span className="h-px flex-1 bg-brand-400/40" />Novas mensagens<span className="h-px flex-1 bg-brand-400/40" /></div>;
            if (r.type === 'system') return <p key={r.k} className="py-1.5 text-center text-xs text-silver-400">{r.m.body} · {hhmm(r.m.created_at)}</p>;
            const { m, head, mine } = r;
            const staff = m.author_type === 'admin';
            return (
              <div key={r.k} className={`flex items-start gap-2.5 ${mine ? 'flex-row-reverse' : ''} ${head ? 'pt-2' : ''}`}>
                <div className="w-9 shrink-0">{head && <Avatar src={m.avatar_url} name={m.author_label} color={m.color} />}</div>
                <div className={`flex min-w-0 max-w-[82%] flex-col sm:max-w-[72%] ${mine ? 'items-end' : 'items-start'}`}>
                  {head && <p className="mb-1 flex flex-wrap items-center gap-1.5 text-xs text-silver-400"><span className="font-semibold text-silver-200">{!isAdmin && mine ? 'Você' : m.author_label}</span>{staff ? <Tag tone="staff">Equipe</Tag> : isAdmin ? <Tag>Cliente</Tag> : null}</p>}
                  <div className={`whitespace-pre-wrap rounded-2xl px-3.5 py-2 text-sm leading-relaxed [overflow-wrap:anywhere] ${mine ? 'rounded-tr-md bg-gradient-to-br from-brand-600 to-brand-500 text-white shadow-neon' : 'rounded-tl-md border border-brand-400/20 bg-ink-700/80 text-silver-100'}`}>
                    {m.body}
                    {m.has_file && <span className="mt-1.5 flex items-center gap-1 text-xs opacity-80"><Paperclip className="h-3.5 w-3.5" />com anexo</span>}
                  </div>
                  <time dateTime={m.created_at} className="mt-1 text-[11px] text-silver-500">{hhmm(m.created_at)}</time>
                </div>
              </div>
            );
          })}
          {pending && (
            <div className="flex flex-row-reverse items-start gap-2.5 pt-2" aria-label="Enviando">
              <div className="w-9 shrink-0" />
              <div className="flex max-w-[82%] flex-col items-end sm:max-w-[72%]">
                <div className="whitespace-pre-wrap rounded-2xl rounded-tr-md bg-brand-600/60 px-3.5 py-2 text-sm text-white/90 [overflow-wrap:anywhere]">{pending}</div>
                <span className="mt-1 text-[11px] text-silver-500">Enviando…</span>
              </div>
            </div>
          )}
        </div>
        {unseen > 0 && (
          <button type="button" onClick={() => { atBottom.current = true; setUnseen(0); toBottom(true); markIfSeen(); }} className="tap absolute bottom-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-brand-600 px-4 py-2 text-xs font-bold text-white shadow-neon-lg hover:bg-brand-500">
            <ArrowDown className="h-4 w-4" />{unseen === 1 ? '1 nova mensagem' : `${unseen} novas mensagens`}
          </button>
        )}
      </div>

      <footer className="space-y-2 border-t border-brand-400/15 bg-ink-800/60 p-3 sm:p-4">
        <Msg m={err ? { ok: false, msg: err } : null} />
        {closed ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-red-500/50 bg-red-500/10 px-4 py-3 text-sm text-red-100">
            <span className="inline-flex items-center gap-2 font-semibold"><Lock className="h-4 w-4" />TICKET FECHADO{isAdmin ? ' · reabra para continuar a conversa.' : ' · somente a administração pode reabrir.'}</span>
            {isAdmin && <Btn busy={busy} onClick={reopen}><RotateCcw className="h-4 w-4" />Reabrir ticket</Btn>}
          </div>
        ) : (
          <div className="flex items-end gap-2">
            <textarea ref={area} rows={1} value={text} maxLength={4000} aria-label="Mensagem" placeholder={isAdmin ? 'Responder ao cliente…' : 'Escreva sua mensagem…'}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
              className="max-h-36 min-h-[44px] flex-1 resize-none rounded-md border border-silver-400/25 bg-ink-900 px-3 py-2.5 text-sm text-white placeholder:text-silver-500 focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-500/30" />
            <Btn aria-label="Enviar mensagem" busy={sending} disabled={!text.trim()} onClick={send} className="shrink-0"><Send className="h-4 w-4" /><span className="hidden sm:inline">Enviar</span></Btn>
          </div>
        )}
        {!closed && <p className="hidden text-[11px] text-silver-500 sm:block">Enter envia · Shift+Enter quebra a linha</p>}
      </footer>
    </section>
  );
}
