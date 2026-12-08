import { useState } from 'react';
import { Async, Badge, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import { H1, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import useAsync from '../../lib/useAsync.js';
import { get, post, put } from '../../lib/api.js';
import { dt, day } from '../../lib/money.js';

const AUD = { all: 'Todos os clientes', customers: 'Clientes com compra aprovada', vip: 'VIPs ativos' };
const CAT = { promocao: 'Promoção', cupom: 'Cupom', novidade: 'Novidade', vip: 'VIP' };

export default function AvisosAdmin() {
  const state = useAsync(() => get('/admin/notifications'), []);
  const [f, setF] = useState({ title: '', message: '', info: '', audience: 'all', category: 'promocao', starts_at: '', ends_at: '' });
  const a = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const publish = async (e) => {
    e.preventDefault();
    const r = await a.run(() => post('/admin/notifications', { ...f, starts_at: f.starts_at || null, ends_at: f.ends_at ? `${f.ends_at}T23:59:59Z` : null }), 'Notificação publicada.');
    if (r) { setF({ ...f, title: '', message: '', info: '' }); state.reload(); }
  };
  const toggle = async (n) => { await a.run(() => put(`/admin/notifications/${n.id}`, { active: !n.active })); state.reload(); };
  return (
    <div className="space-y-6">
      <H1>Notificações e promoções</H1>
      <Card><form onSubmit={publish} className="grid gap-3 md:grid-cols-2">
        <Label text="Título"><input className={inputCls} value={f.title} onChange={set('title')} required maxLength={120} /></Label>
        <Label text="Tipo"><select className={inputCls} value={f.category} onChange={set('category')}>{Object.entries(CAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Label>
        <div className="md:col-span-2"><Label text="Mensagem"><textarea className={inputCls} rows={3} value={f.message} onChange={set('message')} required maxLength={1500} /></Label></div>
        <div className="md:col-span-2"><Label text="Informações da promoção (opcional: cupom, produtos, condições)"><input className={inputCls} value={f.info} onChange={set('info')} maxLength={500} /></Label></div>
        <Label text="Público"><select className={inputCls} value={f.audience} onChange={set('audience')}>{Object.entries(AUD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Label>
        <div className="grid grid-cols-2 gap-3"><Label text="Início (opcional)"><input type="date" className={inputCls} value={f.starts_at} onChange={set('starts_at')} /></Label><Label text="Término (opcional)"><input type="date" className={inputCls} value={f.ends_at} onChange={set('ends_at')} /></Label></div>
        <div className="md:col-span-2 space-y-2"><Msg m={a.msg} /><Btn type="submit" busy={a.busy}>Publicar</Btn></div>
      </form></Card>
      <Async state={state}>{(d) => (<TableWrap><thead><tr><Th>Criada</Th><Th>Título</Th><Th>Público</Th><Th>Validade</Th><Th>Por</Th><Th>Situação</Th><Th /></tr></thead>
        <tbody className="divide-y divide-silver-400/10">{d.notifications.map((n) => <tr key={n.id}><Td>{dt(n.created_at)}</Td><Td>{n.title}<br /><span className="text-xs text-silver-400">{CAT[n.category]}</span></Td><Td>{AUD[n.audience]}</Td><Td>{day(n.starts_at) || '—'} → {day(n.ends_at) || '—'}</Td><Td>{n.created_by}</Td><Td><Badge tone={n.active ? 'green' : 'gray'}>{n.active ? 'Publicada' : 'Desativada'}</Badge></Td><Td><Btn variant="ghost" onClick={() => toggle(n)}>{n.active ? 'Desativar' : 'Publicar'}</Btn></Td></tr>)}</tbody></TableWrap>)}</Async>
    </div>
  );
}
