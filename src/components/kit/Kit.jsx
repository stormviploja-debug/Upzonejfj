import { Loader2 } from 'lucide-react';
import { inputCls } from '../admin/Field.jsx';
export { inputCls };

export const Spinner = () => <div className="flex justify-center py-10 text-brand-400"><Loader2 className="h-6 w-6 animate-spin" aria-label="Carregando" /></div>;

export function Async({ state, children }) {
  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">{state.error}</p>;
  return children(state.data);
}
export const Empty = ({ children }) => <p className="panel p-6 text-center text-sm text-silver-300">{children}</p>;
export const Card = ({ className = '', children }) => <div className={`panel p-5 ${className}`}>{children}</div>;
export function Badge({ children, tone = 'blue' }) {
  const t = { blue: 'bg-brand-500/15 text-brand-300', green: 'bg-emerald-500/15 text-emerald-300', red: 'bg-red-500/15 text-red-300', amber: 'bg-amber-500/15 text-amber-300', gray: 'bg-silver-400/15 text-silver-300' }[tone];
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${t}`}>{children}</span>;
}
export const statusTone = (s) => (['entregue', 'pagamento_aprovado', 'produto_adquirido', 'active', 'open'].includes(s) ? 'green' : ['recusado', 'cancelado', 'expired', 'cancelled', 'closed'].includes(s) ? 'red' : ['aguardando_pagamento', 'aguardando_aprovacao'].includes(s) ? 'amber' : 'blue');

export function Btn({ variant = 'primary', className = '', busy, children, ...p }) {
  const v = { primary: 'bg-brand-600 text-white shadow-neon hover:bg-brand-500', ghost: 'border border-silver-400/30 text-silver-100 hover:border-brand-400 hover:bg-brand-500/10', danger: 'border border-red-500/40 text-red-300 hover:bg-red-500/10' }[variant];
  return <button type="button" disabled={busy || p.disabled} className={`tap inline-flex items-center justify-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${v} ${className}`} {...p}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}{children}</button>;
}
export function Label({ text, children }) {
  return <label className="block"><span className="mb-1.5 block text-sm font-semibold text-silver-200">{text}</span>{children}</label>;
}
export function Msg({ m }) {
  if (!m) return null;
  return <p role="status" className={`rounded-md border px-3 py-2 text-sm ${m.ok ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : 'border-red-500/40 bg-red-500/10 text-red-200'}`}>{m.msg}</p>;
}
// Executa uma ação assíncrona controlando "busy" e mensagem de resultado.
import { useState } from 'react';
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const run = async (fn, okMsg) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); if (okMsg) setMsg({ ok: true, msg: okMsg }); return r; }
    catch (e) { setMsg({ ok: false, msg: e.message }); return undefined; }
    finally { setBusy(false); }
  };
  return { busy, msg, run, setMsg };
}
