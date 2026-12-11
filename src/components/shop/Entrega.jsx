import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Copy, ExternalLink, FileDown, KeyRound, Link2, ListChecks, Package } from 'lucide-react';
import { Badge } from '../kit/Kit.jsx';
import SmartImage from '../ui/SmartImage.jsx';
import { safeUrl } from '../../lib/safeUrl.js';
import { brl } from '../../lib/money.js';

// Etapas mostradas ao cliente (vêm do servidor, derivadas do status real do pedido).
export const STAGE_TONE = { aguardando_pagamento: 'gray', aguardando_entrega: 'blue', em_processamento: 'amber', entregue: 'green', cancelado: 'red' };
export const StageBadge = ({ stage, label }) => <Badge tone={STAGE_TONE[stage] || 'blue'}>{label}</Badge>;

const KIND_ICON = { link: Link2, code: KeyRound, file: FileDown, instructions: ListChecks };
const size = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);

function CopyBtn({ text }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); } catch { /* sem permissão */ } t.remove();
    }
    setDone(true); setTimeout(() => setDone(false), 2000);
  };
  return <button type="button" onClick={copy} className="tap inline-flex shrink-0 items-center gap-1.5 rounded-md border border-silver-400/30 px-3 py-1.5 text-xs font-semibold text-silver-100 hover:border-brand-400 hover:bg-brand-500/10">{done ? <><Check className="h-3.5 w-3.5 text-emerald-300" />Copiado</> : <><Copy className="h-3.5 w-3.5" />Copiar</>}</button>;
}

// Uma entrega real registrada pela equipe: link, código, arquivo ou instruções.
export function DeliveryItem({ d, fileUrl }) {
  const Icon = KIND_ICON[d.kind] || Package;
  const href = d.kind === 'link' ? safeUrl(d.content) : '';
  return (
    <li className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-emerald-500/[0.03] p-3.5">
      <p className="mb-1.5 flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-300"><Icon className="h-4 w-4" aria-hidden="true" />{d.kind_label}{d.title && <span className="normal-case tracking-normal text-emerald-100">· {d.title}</span>}</p>
      {d.kind === 'link' && (href && /^https?:/i.test(href)
        ? <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-2 break-all rounded-md bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-500"><ExternalLink className="h-4 w-4 shrink-0" />Abrir link<span className="hidden font-normal opacity-80 sm:inline">· {d.content}</span></a>
        : <p className="break-all text-sm text-silver-100">{d.content}</p>)}
      {d.kind === 'code' && <div className="flex flex-wrap items-center gap-2"><code className="min-w-0 flex-1 select-all break-all rounded-md bg-ink-900 px-3 py-2 font-mono text-sm text-emerald-100">{d.content}</code><CopyBtn text={d.content} /></div>}
      {d.kind === 'instructions' && <p className="whitespace-pre-line text-sm text-emerald-50 [overflow-wrap:anywhere]">{d.content}</p>}
      {d.kind === 'file' && d.file && <a href={fileUrl(d.id)} className="inline-flex max-w-full items-center gap-2 rounded-md bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-500"><FileDown className="h-4 w-4 shrink-0" /><span className="truncate">{d.file.name}</span><span className="font-normal opacity-80">· {size(d.file.size)}</span></a>}
    </li>
  );
}

// Tudo o que o cliente recebeu em uma compra, organizado por produto.
export function DeliveryContent({ deliveries = [], items = [], note, autoNote, fileUrl = (id) => `/api/account/deliveries/${id}/file` }) {
  const byItem = new Map();
  for (const d of deliveries) { const k = d.item_id ?? 'geral'; byItem.set(k, [...(byItem.get(k) || []), d]); }
  const groups = [...items.filter((i) => byItem.has(i.id)).map((i) => ({ k: i.id, name: `${i.quantity}× ${i.name}`, list: byItem.get(i.id) })), ...(byItem.has('geral') ? [{ k: 'geral', name: items.length > 1 ? 'Geral do pedido' : null, list: byItem.get('geral') }] : [])];
  const empty = !groups.length && !note && !autoNote;
  return (
    <div className="space-y-3">
      {autoNote && <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-100">{autoNote}</p>}
      {groups.map((g) => (
        <div key={g.k} className="space-y-2">
          {g.name && <p className="text-sm font-semibold text-silver-100">{g.name}</p>}
          <ul className="space-y-2">{g.list.map((d) => <DeliveryItem key={d.id} d={d} fileUrl={fileUrl} />)}</ul>
        </div>
      ))}
      {note && <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm"><p className="mb-1 font-semibold text-emerald-200">Observação da entrega</p><p className="whitespace-pre-line text-emerald-100 [overflow-wrap:anywhere]">{note}</p></div>}
      {empty && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">Este pedido consta como entregue, mas a equipe não registrou detalhes. <Link to="/conta/tickets" className="underline">Abra um ticket</Link> para recebê-los.</p>}
    </div>
  );
}

// Linha de produto com miniatura, quantidade e status individual.
export function ItemRow({ i }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-silver-400/15"><SmartImage src={i.image_url} alt="" ratio="aspect-square" /></div>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-white">{i.name}</p><p className="text-xs text-silver-400">{i.quantity}× · {brl(i.unit_cents)}{i.detail ? ` · ${i.detail}` : ''}</p></div>
      <StageBadge stage={i.stage} label={i.stage_label} />
    </li>
  );
}
