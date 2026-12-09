import { useState } from 'react';
import { Async, Card, Label, inputCls } from '../../components/kit/Kit.jsx';
import { H1, TableWrap, Td, Th } from '../../components/kit/Admin.jsx';
import useAsync from '../../lib/useAsync.js';
import { get } from '../../lib/api.js';
import { brl, day } from '../../lib/money.js';

const Stat = ({ label, value, hint }) => <Card><p className="text-xs uppercase tracking-wide text-silver-400">{label}</p><p className="mt-1 font-display text-2xl font-bold text-white">{value}</p>{hint && <p className="mt-1 text-xs text-silver-400">{hint}</p>}</Card>;

export default function FinanceiroAdmin() {
  const [r, setR] = useState({ de: '', ate: '' });
  const state = useAsync(() => get(`/admin/finance?${new URLSearchParams(Object.fromEntries(Object.entries(r).filter(([, v]) => v)))}`), [r.de, r.ate]);
  return (
    <div className="space-y-5">
      <H1>Financeiro</H1>
      <div className="flex flex-wrap gap-3"><Label text="De"><input type="date" className={inputCls} value={r.de} onChange={(e) => setR({ ...r, de: e.target.value })} /></Label><Label text="Até"><input type="date" className={inputCls} value={r.ate} onChange={(e) => setR({ ...r, ate: e.target.value })} /></Label></div>
      <Async state={state}>{(d) => (<>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Faturamento confirmado" value={brl(d.revenue_cents)} hint="Só pedidos com pagamento aprovado, já descontados reembolsos" />
          <Stat label="Valores recebidos" value={brl(d.received_cents)} hint="Bruto aprovado" />
          <Stat label="Vendas realizadas" value={d.sales} />
          <Stat label="Pagamentos aprovados" value={d.approved_payments} />
          <Stat label="Pedidos pendentes" value={d.pending_orders} />
          <Stat label="Valores pendentes" value={brl(d.pending_cents)} hint="Não contam como faturamento" />
          <Stat label="Recusados" value={d.rejected} />
          <Stat label="Cancelamentos" value={d.cancelled} />
          <Stat label="Reembolsos registrados" value={brl(d.refunded_cents)} />
        </div>
        <h2 className="text-lg font-bold">Produtos mais vendidos</h2>
        <TableWrap><thead><tr><Th>Produto</Th><Th>Quantidade</Th><Th>Total (bruto)</Th></tr></thead><tbody className="divide-y divide-silver-400/10">{d.by_product.length === 0 ? <tr><Td>Sem vendas no período.</Td></tr> : d.by_product.map((p) => <tr key={p.name}><Td>{p.name}</Td><Td>{p.qty}</Td><Td>{brl(p.cents)}</Td></tr>)}</tbody></TableWrap>
        <h2 className="text-lg font-bold">Vendas por categoria</h2>
        <TableWrap><thead><tr><Th>Categoria</Th><Th>Quantidade</Th><Th>Total (bruto)</Th></tr></thead><tbody className="divide-y divide-silver-400/10">{d.by_category.map((c) => <tr key={c.category}><Td>{c.category}</Td><Td>{c.qty}</Td><Td>{brl(c.cents)}</Td></tr>)}</tbody></TableWrap>
        <h2 className="text-lg font-bold">Histórico financeiro (por dia)</h2>
        <TableWrap><thead><tr><Th>Dia</Th><Th>Pedidos aprovados</Th><Th>Valor</Th></tr></thead><tbody className="divide-y divide-silver-400/10">{d.by_day.map((x) => <tr key={x.day}><Td>{day(x.day)}</Td><Td>{x.orders}</Td><Td>{brl(x.cents)}</Td></tr>)}</tbody></TableWrap>
        <p className="text-xs text-silver-400">Totais por produto/categoria somam preço × quantidade antes de cupons; o faturamento confirmado já considera os descontos.</p>
      </>)}</Async>
    </div>
  );
}
