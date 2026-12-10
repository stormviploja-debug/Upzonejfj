import { useState } from 'react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { H1, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import ConfirmDialog, { DeleteBtn } from '../../components/kit/ConfirmDialog.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, post, put } from '../../lib/api.js';
import { brl, day, fromCents, toCents } from '../../lib/money.js';

const empty = { id: null, code: '', kind: 'percent', value: '10', starts_at: '', ends_at: '', max_uses: '', max_uses_per_user: '', min: '0', products: '', active: true };
const dateIn = (iso) => (iso ? iso.slice(0, 10) : '');

export default function CuponsAdmin() {
  const state = useAsync(() => get('/admin/coupons'), []);
  const [f, setF] = useState(null);
  const a = useAction();
  const [rm, setRm] = useState(null); // cupom aguardando confirmação de exclusão
  const rmAct = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async (e) => {
    e.preventDefault();
    const value = f.kind === 'percent' ? Number(f.value) : toCents(f.value);
    const min = toCents(f.min);
    if (!value || min === null) return a.setMsg({ ok: false, msg: 'Valor do desconto ou compra mínima inválidos.' });
    const body = { code: f.code, kind: f.kind, value, starts_at: f.starts_at || null, ends_at: f.ends_at ? `${f.ends_at}T23:59:59Z` : null, max_uses: f.max_uses || null, max_uses_per_user: f.max_uses_per_user || null, min_order_cents: min, allowed_product_ids: f.products.split(',').map((s) => Number(s.trim())).filter(Boolean), active: f.active };
    const r = await a.run(() => (f.id ? put(`/admin/coupons/${f.id}`, body) : post('/admin/coupons', body)), 'Cupom salvo.');
    if (r) { setF(null); state.reload(); }
  };
  const edit = (c) => setF({ id: c.id, code: c.code, kind: c.kind, value: c.kind === 'percent' ? String(c.value) : fromCents(c.value), starts_at: dateIn(c.starts_at), ends_at: dateIn(c.ends_at), max_uses: c.max_uses ?? '', max_uses_per_user: c.max_uses_per_user ?? '', min: fromCents(c.min_order_cents), products: c.allowed_product_ids ? JSON.parse(c.allowed_product_ids).join(', ') : '', active: Boolean(c.active) });
  const confirmRemove = async () => {
    const r = await rmAct.run(() => del(`/admin/coupons/${rm.id}`));
    if (!r) return; // o erro aparece dentro da janela; ela continua aberta
    if (f?.id === rm.id) setF(null);
    a.setMsg({ ok: true, msg: `Cupom ${rm.code} excluído. Ele não aparece mais e não pode ser usado em compras.` });
    setRm(null); state.reload();
  };
  return (
    <div className="space-y-5">
      <H1>Cupons</H1><Msg m={a.msg} />
      <Btn onClick={() => setF({ ...empty })}>Novo cupom</Btn>
      {f && (<Card><form onSubmit={save} className="grid gap-3 md:grid-cols-3">
        <Label text="Código"><input className={inputCls} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} disabled={Boolean(f.id)} required /></Label>
        <Label text="Tipo"><select className={inputCls} value={f.kind} onChange={set('kind')}><option value="percent">Porcentagem</option><option value="fixed">Valor fixo (R$)</option></select></Label>
        <Label text={f.kind === 'percent' ? 'Desconto (%)' : 'Desconto (R$)'}><input className={inputCls} value={f.value} onChange={set('value')} required /></Label>
        <Label text="Início"><input type="date" className={inputCls} value={f.starts_at} onChange={set('starts_at')} /></Label>
        <Label text="Término"><input type="date" className={inputCls} value={f.ends_at} onChange={set('ends_at')} /></Label>
        <Label text="Compra mínima (R$)"><input className={inputCls} value={f.min} onChange={set('min')} /></Label>
        <Label text="Limite global de usos"><input type="number" min="1" className={inputCls} value={f.max_uses} onChange={set('max_uses')} placeholder="sem limite" /></Label>
        <Label text="Limite por cliente"><input type="number" min="1" className={inputCls} value={f.max_uses_per_user} onChange={set('max_uses_per_user')} placeholder="sem limite" /></Label>
        <Label text="IDs de produtos permitidos (vírgula)"><input className={inputCls} value={f.products} onChange={set('products')} placeholder="todos" /></Label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={set('active')} className="accent-brand-500" /> Ativo</label>
        <div className="flex gap-2 md:col-span-3"><Btn type="submit" busy={a.busy}>Salvar</Btn><Btn variant="ghost" onClick={() => setF(null)}>Cancelar</Btn></div>
      </form></Card>)}
      <Async state={state}>{(d) => (<TableWrap><thead><tr><Th>Código</Th><Th>Desconto</Th><Th>Validade</Th><Th>Usos</Th><Th>Mínimo</Th><Th>Situação</Th><Th /></tr></thead>
        <tbody className="divide-y divide-silver-400/10">{d.coupons.map((c) => <tr key={c.id}><Td className="font-display font-bold">{c.code}</Td><Td>{c.kind === 'percent' ? `${c.value}%` : brl(c.value)}</Td><Td>{day(c.starts_at) || '—'} → {day(c.ends_at) || '—'}</Td><Td>{c.uses}{c.max_uses ? `/${c.max_uses}` : ''}{c.max_uses_per_user ? ` (${c.max_uses_per_user}/cliente)` : ''}</Td><Td>{brl(c.min_order_cents)}</Td><Td><Badge tone={c.active ? 'green' : 'gray'}>{c.active ? 'Ativo' : 'Inativo'}</Badge></Td><Td><div className="flex flex-wrap gap-2"><Btn variant="ghost" onClick={() => edit(c)}>Editar</Btn><DeleteBtn onClick={() => { rmAct.setMsg(null); setRm(c); }} label="Excluir" /></div></Td></tr>)}</tbody></TableWrap>)}</Async>
      <ConfirmDialog open={Boolean(rm)} title="Excluir este cupom?" busy={rmAct.busy} error={rmAct.msg && !rmAct.msg.ok ? rmAct.msg.msg : ''} onCancel={() => setRm(null)} onConfirm={confirmRemove}>
        <p>O cupom <b className="text-white">{rm?.code}</b> será removido do banco de dados e deixará de ser aceito em novas compras.</p>
        <p>Pedidos que já usaram este cupom continuam no histórico, com o desconto que receberam.</p>
      </ConfirmDialog>
    </div>
  );
}
