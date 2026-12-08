import { useState } from 'react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, statusTone, useAction } from '../../components/kit/Kit.jsx';
import { H1, Pager, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, post, put, upload } from '../../lib/api.js';
import { brl, dt, toCents } from '../../lib/money.js';

const STATUS = { aguardando_pagamento: 'Aguardando pagamento', aguardando_aprovacao: 'Aguardando aprovação', pagamento_aprovado: 'Pagamento aprovado', em_processamento: 'Em processamento', aguardando_aquisicao: 'Aguardando aquisição manual', produto_adquirido: 'Produto adquirido', aguardando_entrega: 'Aguardando entrega', entregue: 'Entregue', recusado: 'Recusado', cancelado: 'Cancelado' };
// Espelha o fluxo do servidor (que é quem realmente valida a transição).
const NEXT = { aguardando_pagamento: ['aguardando_aprovacao', 'cancelado'], aguardando_aprovacao: ['pagamento_aprovado', 'recusado', 'cancelado'], pagamento_aprovado: ['em_processamento', 'aguardando_aquisicao', 'cancelado'], em_processamento: ['aguardando_aquisicao', 'cancelado'], aguardando_aquisicao: ['produto_adquirido', 'cancelado'], produto_adquirido: ['aguardando_entrega', 'entregue'], aguardando_entrega: ['entregue'], entregue: [], recusado: [], cancelado: [] };

const KINDS = [['link', 'Link'], ['code', 'Código'], ['file', 'Arquivo'], ['instructions', 'Instruções']];
const DELIVERABLE = ['pagamento_aprovado', 'em_processamento', 'aguardando_aquisicao', 'produto_adquirido', 'aguardando_entrega', 'entregue'];

// Registro do que foi realmente entregue ao cliente. O cliente só vê depois que o pedido é marcado como Entregue.
function Entregas({ o, onChanged }) {
  const [f, setF] = useState({ kind: 'link', title: '', content: '', order_item_id: '' });
  const [file, setFile] = useState(null);
  const a = useAction();
  const set = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }));
  if (o.kind !== 'product' || !o.deliveries_enabled) return o.kind === 'product' ? <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">Para registrar link, código ou arquivo de entrega, aplique a migração 0005 (npm run db:migrate:remote). Enquanto isso, use o campo de entrega ao lado.</p> : null;
  const open = DELIVERABLE.includes(o.status), delivered = o.status === 'entregue';
  const add = async () => {
    const extra = { kind: f.kind, title: f.title, ...(f.order_item_id && { order_item_id: f.order_item_id }) };
    if (f.kind === 'file' && !file) return a.setMsg({ ok: false, msg: 'Escolha o arquivo da entrega.' });
    if (f.kind !== 'file' && !f.content.trim()) return a.setMsg({ ok: false, msg: 'Informe o conteúdo da entrega.' });
    const r = await a.run(() => (f.kind === 'file' ? upload(`/admin/orders/${o.code}/deliveries`, file, extra) : post(`/admin/orders/${o.code}/deliveries`, { ...extra, content: f.content })), 'Entrega registrada.');
    if (r) { setF({ kind: f.kind, title: '', content: '', order_item_id: '' }); setFile(null); onChanged(); }
  };
  const remove = async (d) => { if (window.confirm('Remover esta entrega?')) { const r = await a.run(() => del(`/admin/orders/${o.code}/deliveries/${d.id}`), 'Entrega removida.'); if (r) onChanged(); } };
  return (
    <div className="space-y-3 rounded-md border border-brand-400/20 p-3">
      <p className="text-sm font-semibold">Entregas registradas (o que o cliente recebe)</p>
      {o.deliveries.length === 0 ? <p className="text-sm text-silver-400">Nada registrado ainda. Para marcar como Entregue, registre ao menos uma entrega (ou preencha a observação de entrega).</p> : (
        <ul className="space-y-1.5 text-sm">{o.deliveries.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-ink-900 px-3 py-2">
            <span className="min-w-0 break-words"><b>{d.kind_label}</b>{d.title ? ` · ${d.title}` : ''}: <span className="text-silver-300">{d.kind === 'file' ? `${d.file?.name} (${Math.round((d.file?.size || 0) / 1024)} KB)` : d.content}</span><span className="block text-xs text-silver-500">{o.items.find((i) => i.id === d.item_id)?.name || 'Pedido todo'} · {d.created_by} · {dt(d.created_at)}</span></span>
            <span className="flex gap-2">{d.kind === 'file' && <a className="text-brand-300 underline" href={`/api/admin/deliveries/${d.id}/file`} target="_blank" rel="noopener noreferrer">Baixar</a>}{!delivered && <button type="button" className="text-red-300 underline" onClick={() => remove(d)}>Remover</button>}</span>
          </li>))}</ul>
      )}
      {open ? (<div className="space-y-2">
        <div className="grid gap-2 sm:grid-cols-3">
          <Label text="Tipo"><select className={inputCls} value={f.kind} onChange={set('kind')}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Label>
          <Label text="Título (opcional)"><input className={inputCls} value={f.title} onChange={set('title')} maxLength={120} placeholder="Ex.: Chave de ativação" /></Label>
          <Label text="Produto"><select className={inputCls} value={f.order_item_id} onChange={set('order_item_id')}><option value="">Pedido todo</option>{o.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</select></Label>
        </div>
        {f.kind === 'file' ? <Label text="Arquivo (JPG, PNG, WEBP, PDF ou ZIP, até 10 MB; fica em armazenamento privado)"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf,application/zip" onChange={(e) => setFile(e.target.files?.[0] || null)} className="block w-full text-sm" /></Label>
          : <Label text={f.kind === 'link' ? 'Link (https://...)' : f.kind === 'code' ? 'Código / chave' : 'Instruções para o cliente'}>{f.kind === 'instructions' ? <textarea className={inputCls} rows={3} value={f.content} onChange={set('content')} maxLength={4000} /> : <input className={inputCls} value={f.content} onChange={set('content')} maxLength={2000} />}</Label>}
        <Btn variant="ghost" busy={a.busy} onClick={add}>{delivered ? 'Complementar entrega' : 'Registrar entrega'}</Btn>
      </div>) : <p className="text-xs text-silver-400">Disponível depois da aprovação do pagamento.</p>}
      <Msg m={a.msg} />
    </div>
  );
}

function Detalhe({ code, onChanged }) {
  const { can } = useAuth();
  const state = useAsync(() => get(`/admin/orders/${code}`), [code]);
  const [note, setNote] = useState('');
  const [supplier, setSupplier] = useState(null);
  const [delivery, setDelivery] = useState(null);
  const [refund, setRefund] = useState('');
  const a = useAction();
  const act = async (fn, ok) => { const r = await a.run(fn, ok); if (r !== undefined) { state.reload(); onChanged(); } };
  return (
    <Async state={state}>{({ order: o }) => (
      <Card className="mt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{o.code} · {o.customer} ({o.email || 'sem e-mail'})</h2><Badge tone={statusTone(o.status)}>{o.status_label}</Badge></div>
        {o.discord_username && <p className="text-sm text-silver-400">Discord: {o.discord_username}</p>}
        {o.game_id && <p className="rounded-md border border-brand-400/30 bg-brand-500/10 px-3 py-2 text-sm">ID do jogo: <b className="select-all text-white">{o.game_id}</b></p>}
        <ul className="divide-y divide-silver-400/10 text-sm">{o.items.map((i) => <li key={i.product_id} className="flex justify-between py-1.5"><span>{i.quantity}× {i.name}</span><span>{brl(i.unit_cents * i.quantity)}</span></li>)}{o.kind === 'vip' && <li className="py-1.5">Pedido de VIP{o.vip_quantity > 1 ? ` · ${o.vip_quantity} períodos` : ''}</li>}</ul>
        <p className="text-sm">Subtotal {brl(o.subtotal_cents)} · Desconto {brl(o.discount_cents)} · <strong>Total {brl(o.total_cents)}</strong>{o.refunded_cents > 0 && ` · Reembolsado ${brl(o.refunded_cents)}`}</p>

        {can('pagamentos.aprovar') && o.proofs.length > 0 && <div><p className="mb-1 text-sm font-semibold">Comprovantes (arquivo privado)</p><ul className="space-y-1 text-sm">{o.proofs.map((p) => <li key={p.id}><a className="text-brand-300 underline" href={`/api/admin/proofs/${p.id}`} target="_blank" rel="noopener noreferrer">Baixar comprovante #{p.id}</a> ({p.mime}, {Math.round(p.size / 1024)} KB, {dt(p.created_at)})</li>)}</ul></div>}
        {!can('pagamentos.aprovar') && o.proofs.length > 0 && <p className="text-sm text-silver-400">Há comprovante(s); seu perfil não tem permissão para abri-los.</p>}

        {NEXT[o.status].length > 0 && (<div className="space-y-2">
          <Label text="Justificativa / observação (obrigatória para recusar ou cancelar; o cliente vê)"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Label>
          <div className="flex flex-wrap gap-2">{NEXT[o.status].map((s) => (
            <Btn key={s} variant={['recusado', 'cancelado'].includes(s) ? 'danger' : 'primary'} busy={a.busy}
              disabled={['pagamento_aprovado', 'recusado'].includes(s) && !can('pagamentos.aprovar')}
              onClick={() => { if (window.confirm(`Mover para "${STATUS[s]}"?`)) act(() => post(`/admin/orders/${o.code}/status`, { status: s, note }), 'Status atualizado.'); }}>{STATUS[s]}</Btn>))}</div></div>)}

        <Entregas o={o} onChanged={() => { state.reload(); onChanged(); }} />
        <div className="grid gap-3 md:grid-cols-2">
          <Label text="Aquisição manual no fornecedor (interno)"><textarea className={inputCls} rows={3} defaultValue={o.supplier_note || ''} onChange={(e) => setSupplier(e.target.value)} /></Label>
          <Label text="Observação geral de entrega (aparece ao cliente só quando Entregue)"><textarea className={inputCls} rows={3} defaultValue={o.delivery_note || ''} onChange={(e) => setDelivery(e.target.value)} /></Label>
        </div>
        <Btn variant="ghost" busy={a.busy} disabled={supplier === null && delivery === null} onClick={() => act(() => put(`/admin/orders/${o.code}/notes`, { ...(supplier !== null && { supplier_note: supplier }), ...(delivery !== null && { delivery_note: delivery }) }), 'Anotações salvas.')}>Salvar anotações</Btn>

        {can('pagamentos.aprovar') && !['aguardando_pagamento', 'aguardando_aprovacao', 'recusado'].includes(o.status) && (
          <div className="flex flex-wrap items-end gap-2"><Label text="Registrar reembolso (R$)"><input className={inputCls} value={refund} onChange={(e) => setRefund(e.target.value)} placeholder="0,00" /></Label>
            <Btn variant="danger" busy={a.busy} onClick={() => { const c = toCents(refund); if (!c) return a.setMsg({ ok: false, msg: 'Valor inválido.' }); if (window.confirm(`Registrar reembolso de ${brl(c)}? (não devolve dinheiro: apenas registra)`)) act(() => post(`/admin/orders/${o.code}/refund`, { amount_cents: c, note }), 'Reembolso registrado.'); }}>Registrar</Btn></div>)}
        <Msg m={a.msg} />
        <div><p className="mb-1 text-sm font-semibold">Histórico</p><ol className="space-y-1 text-xs text-silver-300">{o.events.map((e, i) => <li key={i}>{dt(e.created_at)} — {STATUS[e.status] || e.status} ({e.actor}){e.note ? `: ${e.note}` : ''}</li>)}</ol></div>
      </Card>
    )}</Async>
  );
}

export default function PedidosAdmin() {
  const [f, setF] = useState({ status: '', q: '', page: 1 });
  const [sel, setSel] = useState(null);
  const qs = new URLSearchParams({ ...(f.status && { status: f.status }), ...(f.q && { q: f.q }), page: f.page });
  const state = useAsync(() => get(`/admin/orders?${qs}`), [f.status, f.q, f.page]);
  return (
    <div>
      <H1>Pedidos</H1>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row">
        <input className={inputCls} placeholder="Buscar por código, cliente ou e-mail" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value, page: 1 })} />
        <select className={`${inputCls} sm:max-w-xs`} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value, page: 1 })}><option value="">Todos os status</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </div>
      <Async state={state}>{(d) => (<>
        <TableWrap><thead><tr><Th>Pedido</Th><Th>Cliente</Th><Th>Total</Th><Th>Status</Th><Th>Data</Th><Th /></tr></thead>
          <tbody className="divide-y divide-silver-400/10">{d.orders.length === 0 ? <tr><Td className="text-center text-silver-400" >Nenhum pedido encontrado.</Td></tr> : d.orders.map((o) => <tr key={o.code}><Td className="font-display font-bold">{o.code}{o.kind === 'vip' && ' · VIP'}</Td><Td>{o.customer}<br /><span className="text-xs text-silver-400">{o.email}</span></Td><Td>{brl(o.total_cents)}</Td><Td><Badge tone={statusTone(o.status)}>{o.status_label}</Badge></Td><Td>{dt(o.created_at)}</Td><Td><Btn variant="ghost" onClick={() => setSel(sel === o.code ? null : o.code)}>{sel === o.code ? 'Fechar' : 'Abrir'}</Btn></Td></tr>)}</tbody></TableWrap>
        <Pager page={d.page} size={d.size} total={d.total} onPage={(p) => setF({ ...f, page: p })} />
      </>)}</Async>
      {sel && <Detalhe code={sel} onChanged={state.reload} />}
    </div>
  );
}
