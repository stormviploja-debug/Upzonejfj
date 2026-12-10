import { useState } from 'react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { H1, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import ConfirmDialog, { DeleteBtn } from '../../components/kit/ConfirmDialog.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import useAsync from '../../lib/useAsync.js';
import { del, get, post, put } from '../../lib/api.js';
import { dt, fromCents, toCents } from '../../lib/money.js';

const empty = { name: '', description: '', image_url: '', price: '', compare: '', featured: false, category_id: '', stock_available: '0', low_stock_threshold: '3', active: true };

export default function LojaAdmin() {
  const { can } = useAuth();
  const [q, setQ] = useState('');
  const state = useAsync(() => get(`/admin/products?q=${encodeURIComponent(q)}`), [q]);
  const hist = useAsync(() => (can('estoque.gerenciar') ? get('/admin/stock/history') : Promise.resolve({ movements: [] })), []);
  const [form, setForm] = useState(null); // produto em edição/criação
  const [cat, setCat] = useState('');
  const [mv, setMv] = useState({ id: null, kind: 'entrada', quantity: '1', note: '' });
  const a = useAction();
  const [rm, setRm] = useState(null); // produto aguardando confirmação de exclusão
  const rmAct = useAction();
  const reloadAll = () => { state.reload(); hist.reload(); };
  const [catEdit, setCatEdit] = useState(null); // categoria em edição: { id, name, active }
  const [catRm, setCatRm] = useState(null); // categoria aguardando confirmação de remoção
  const catRmAct = useAction();
  const saveCat = async (e) => {
    e.preventDefault();
    const r = await a.run(() => put(`/admin/categories/${catEdit.id}`, { name: catEdit.name, active: catEdit.active }), 'Categoria atualizada.');
    if (r) { setCatEdit(null); reloadAll(); }
  };
  const confirmRemoveCat = async () => {
    const r = await catRmAct.run(() => del(`/admin/categories/${catRm.id}`));
    if (!r) return; // o erro aparece dentro da janela; ela continua aberta
    if (catEdit?.id === catRm.id) setCatEdit(null);
    if (String(form?.category_id || '') === String(catRm.id)) setForm({ ...form, category_id: '' });
    a.setMsg({ ok: true, msg: `Categoria ${catRm.name} removida.${r.products_uncategorized ? ` ${r.products_uncategorized} produto(s) continuam na loja, agora sem categoria.` : ''}` });
    setCatRm(null); reloadAll();
  };

  const save = async (e) => {
    e.preventDefault();
    const price_cents = toCents(form.price);
    if (price_cents === null) return a.setMsg({ ok: false, msg: 'Preço inválido.' });
    const compare_price_cents = form.compare ? toCents(form.compare) : null;
    if (form.compare && compare_price_cents === null) return a.setMsg({ ok: false, msg: 'Preço antigo inválido.' });
    const body = { compare_price_cents, featured: Boolean(form.featured), name: form.name, description: form.description, image_url: form.image_url, price_cents, category_id: form.category_id || null, low_stock_threshold: Number(form.low_stock_threshold), active: form.active, stock_available: Number(form.stock_available) };
    const r = await a.run(() => (form.id ? put(`/admin/products/${form.id}`, body) : post('/admin/products', body)), 'Produto salvo.');
    if (r) { setForm(null); reloadAll(); }
  };
  const confirmRemove = async () => {
    const r = await rmAct.run(() => del(`/admin/products/${rm.id}`));
    if (!r) return; // o erro aparece dentro da janela; ela continua aberta
    if (form?.id === rm.id) setForm(null);
    if (mv.id === rm.id) setMv({ ...mv, id: null });
    a.setMsg({ ok: true, msg: `Produto ${rm.name} excluído.${r.history_preserved ? ' Os pedidos e compras antigas foram preservados.' : ''}` });
    setRm(null); reloadAll();
  };
  const move = async () => { const r = await a.run(() => post(`/admin/stock/${mv.id}`, { kind: mv.kind, quantity: Number(mv.quantity), note: mv.note }), 'Estoque atualizado.'); if (r) { setMv({ ...mv, id: null }); reloadAll(); } };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  return (
    <div className="space-y-6">
      <H1>Produtos e estoque da loja</H1>
      <Msg m={a.msg} />
      <div className="flex flex-wrap gap-2">
        <input className={`${inputCls} sm:max-w-xs`} placeholder="Buscar produto" value={q} onChange={(e) => setQ(e.target.value)} />
        <Btn onClick={() => setForm({ ...empty })}>Novo produto</Btn>
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); const r = await a.run(() => post('/admin/categories', { name: cat }), 'Categoria criada.'); if (r) { setCat(''); state.reload(); } }}>
          <input className={inputCls} placeholder="Nova categoria" value={cat} onChange={(e) => setCat(e.target.value)} required /><Btn type="submit" variant="ghost">Criar</Btn></form>
      </div>

      <section aria-label="Categorias da loja" className="panel space-y-4 p-5">
        <div>
          <h2 className="text-lg font-bold">Categorias</h2>
          <p className="text-sm text-silver-400">{(state.data?.categories || []).length} cadastrada(s). Remover uma categoria não apaga produtos: eles continuam na loja como “Sem categoria”.</p>
        </div>
        {(state.data?.categories || []).length === 0 ? <p className="text-sm text-silver-300">Nenhuma categoria cadastrada. Use o campo “Nova categoria” acima.</p> : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{state.data.categories.map((c) => (
            <li key={c.id} className="rounded-xl border border-brand-400/15 bg-ink-800/50 p-4">
              {catEdit?.id === c.id ? (
                <form onSubmit={saveCat} className="space-y-3">
                  <Label text="Nome da categoria"><input className={inputCls} value={catEdit.name} onChange={(e) => setCatEdit({ ...catEdit, name: e.target.value })} minLength={2} maxLength={60} required autoFocus /></Label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={catEdit.active} onChange={(e) => setCatEdit({ ...catEdit, active: e.target.checked })} className="accent-brand-500" /> Visível na loja</label>
                  <div className="flex gap-2"><Btn type="submit" busy={a.busy}>Salvar</Btn><Btn variant="ghost" onClick={() => setCatEdit(null)}>Cancelar</Btn></div>
                </form>
              ) : (<>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0"><p className="truncate font-display font-bold text-white">{c.name}</p><p className="text-xs text-silver-400">{c.product_count ?? 0} produto(s)</p></div>
                  {c.active ? <Badge tone="green">Visível</Badge> : <Badge tone="gray">Oculta</Badge>}
                </div>
                <div className="mt-3 flex flex-wrap gap-2"><Btn variant="ghost" onClick={() => setCatEdit({ id: c.id, name: c.name, active: Boolean(c.active) })}>Editar</Btn><DeleteBtn label="Remover" onClick={() => setCatRm(c)} /></div>
              </>)}
            </li>))}</ul>
        )}
      </section>

      {form && (<Card><form onSubmit={save} className="grid gap-3 md:grid-cols-2">
        <Label text="Nome"><input className={inputCls} value={form.name} onChange={set('name')} required /></Label>
        <Label text="Preço (R$)"><input className={inputCls} value={form.price} onChange={set('price')} placeholder="0,00" required /></Label>
        <Label text="Preço antigo (R$, opcional — mostra o desconto)"><input className={inputCls} value={form.compare || ''} onChange={set('compare')} placeholder="0,00" /></Label>
        <Label text="Categoria"><select className={inputCls} value={form.category_id || ''} onChange={set('category_id')}><option value="">Sem categoria</option>{(state.data?.categories || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Label>
        <Label text="Imagem (link https)"><input className={inputCls} value={form.image_url || ''} onChange={set('image_url')} placeholder="https://..." /></Label>
        {!form.id && <Label text="Estoque inicial"><input type="number" min="0" className={inputCls} value={form.stock_available} onChange={set('stock_available')} /></Label>}
        <Label text="Alerta de estoque baixo (≤)"><input type="number" min="0" className={inputCls} value={form.low_stock_threshold} onChange={set('low_stock_threshold')} /></Label>
        <div className="md:col-span-2"><Label text="Descrição"><textarea className={inputCls} rows={4} value={form.description} onChange={set('description')} /></Label></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(form.featured)} onChange={set('featured')} className="accent-brand-500" /> Destacar na vitrine</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.active} onChange={set('active')} className="accent-brand-500" /> Ativo na loja</label>
        <div className="flex gap-2 md:col-span-2"><Btn type="submit" busy={a.busy}>Salvar produto</Btn><Btn variant="ghost" onClick={() => setForm(null)}>Cancelar</Btn></div>
      </form></Card>)}

      {mv.id && (<Card className="flex flex-wrap items-end gap-3">
        <Label text="Movimentação"><select className={inputCls} value={mv.kind} onChange={(e) => setMv({ ...mv, kind: e.target.value })}><option value="entrada">Entrada</option><option value="saida">Saída</option><option value="ajuste">Ajuste (define o total)</option></select></Label>
        <Label text="Quantidade"><input type="number" min="0" className={inputCls} value={mv.quantity} onChange={(e) => setMv({ ...mv, quantity: e.target.value })} /></Label>
        <Label text="Motivo"><input className={inputCls} value={mv.note} onChange={(e) => setMv({ ...mv, note: e.target.value })} /></Label>
        <Btn busy={a.busy} onClick={move}>Registrar</Btn><Btn variant="ghost" onClick={() => setMv({ ...mv, id: null })}>Cancelar</Btn></Card>)}

      <Async state={state}>{(d) => (
        <TableWrap><thead><tr><Th>Produto</Th><Th>Preço</Th><Th>Disponível</Th><Th>Reservado</Th><Th>Vendido</Th><Th>Situação</Th><Th /></tr></thead>
          <tbody className="divide-y divide-silver-400/10">{d.products.map((p) => (<tr key={p.id}><Td>{p.name}<br /><span className="text-xs text-silver-400">{p.category || 'Sem categoria'}</span></Td><Td>{fromCents(p.price_cents)}</Td>
            <Td>{p.stock_available} {p.low_stock && <Badge tone="amber">baixo</Badge>}</Td><Td>{p.stock_reserved}</Td><Td>{p.stock_sold}</Td><Td>{p.active ? <Badge tone="green">Ativo</Badge> : <Badge tone="gray">Inativo</Badge>}</Td>
            <Td><div className="flex flex-wrap gap-2"><Btn variant="ghost" onClick={() => setForm({ ...p, price: fromCents(p.price_cents), compare: p.compare_price_cents ? fromCents(p.compare_price_cents) : '', featured: Boolean(p.featured), active: Boolean(p.active), category_id: p.category_id || '' })}>Editar</Btn>{can('estoque.gerenciar') && <Btn variant="ghost" onClick={() => setMv({ id: p.id, kind: 'entrada', quantity: '1', note: '' })}>Estoque</Btn>}<DeleteBtn onClick={() => { rmAct.setMsg(null); setRm(p); }} /></div></Td></tr>))}</tbody></TableWrap>
      )}</Async>

      {can('estoque.gerenciar') && (<div><h2 className="mb-2 text-lg font-bold">Histórico de movimentações</h2>
        <Async state={hist}>{(d) => (<TableWrap><thead><tr><Th>Data</Th><Th>Produto</Th><Th>Tipo</Th><Th>Qtd</Th><Th>Responsável</Th><Th>Motivo</Th></tr></thead>
          <tbody className="divide-y divide-silver-400/10">{d.movements.map((m) => <tr key={m.id}><Td>{dt(m.created_at)}</Td><Td>{m.product}</Td><Td>{m.kind}</Td><Td>{m.quantity}</Td><Td>{m.actor}</Td><Td>{m.note}</Td></tr>)}</tbody></TableWrap>)}</Async></div>)}
      <ConfirmDialog open={Boolean(catRm)} title="Remover esta categoria?" confirmLabel="Remover categoria" busyLabel="Removendo..." busy={catRmAct.busy} error={catRmAct.msg && !catRmAct.msg.ok ? catRmAct.msg.msg : ''} onCancel={() => setCatRm(null)} onConfirm={confirmRemoveCat}>
        <p>A categoria <b className="text-white">{catRm?.name}</b> será removida{catRm?.product_count ? <> e os <b className="text-white">{catRm.product_count} produto(s)</b> dela ficarão sem categoria</> : ''}.</p>
        <p>Nenhum produto, estoque, pedido ou histórico é apagado.</p>
      </ConfirmDialog>
      <ConfirmDialog open={Boolean(rm)} title="Excluir este produto?" busy={rmAct.busy} error={rmAct.msg && !rmAct.msg.ok ? rmAct.msg.msg : ''} onCancel={() => setRm(null)} onConfirm={confirmRemove}>
        <p>O produto <b className="text-white">{rm?.name}</b> será removido do catálogo e deixará de poder ser comprado.</p>
        <p>Pedidos e compras antigas que incluem este produto <b className="text-white">não são apagados</b>: continuam no histórico com nome e valores.</p>
      </ConfirmDialog>
    </div>
  );
}
