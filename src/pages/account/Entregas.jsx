import { Link } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { Async, Card, Empty } from '../../components/kit/Kit.jsx';
import { DeliveryContent, ItemRow, StageBadge } from '../../components/shop/Entrega.jsx';
import useAsync from '../../lib/useAsync.js';
import { usePolling } from '../../lib/tickets.js';
import { useState } from 'react';
import { get } from '../../lib/api.js';
import { brl, dt } from '../../lib/money.js';

// Aba Entregas: o que já foi entregue (com o conteúdo e onde acessar) e o que ainda está a caminho.
// Tudo vem das entregas registradas pela equipe no sistema de vendas; nada é simulado.
export default function Entregas() {
  const state = useAsync(() => get('/account/deliveries'), []);
  const [live, setLive] = useState(null); // atualiza sozinha quando a equipe entrega enquanto a tela está aberta
  usePolling(async () => setLive(await get('/account/deliveries')), 20000);
  return (
    <div className="space-y-6">
      <div><h1 className="text-2xl font-bold">Entregas</h1><p className="text-sm text-silver-400">Veja o que você recebeu e acompanhe o que ainda está a caminho. As entregas anteriores ficam sempre disponíveis aqui.</p></div>
      <Async state={live ? { ...state, data: live, loading: false, error: null } : state}>{(d) => (<>
        {d.pending.length > 0 && (
          <section className="space-y-2" aria-labelledby="andamento">
            <h2 id="andamento" className="text-lg font-bold">Em andamento <span className="text-sm font-normal text-silver-400">({d.pending.length})</span></h2>
            <ul className="space-y-2">{d.pending.map((o) => (
              <li key={o.code} className="panel px-4 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2"><Link to={`/conta/pedidos/${o.code}`} className="font-display font-bold hover:text-brand-300">{o.code}</Link><StageBadge stage={o.stage} label={o.stage_label} /></div>
                <ul className="divide-y divide-silver-400/10">{o.items.map((i, n) => <ItemRow key={`${i.id ?? 'v'}-${n}`} i={i} />)}</ul>
              </li>))}</ul>
          </section>
        )}
        <section className="space-y-2" aria-labelledby="entregues">
          <h2 id="entregues" className="text-lg font-bold">Entregues <span className="text-sm font-normal text-silver-400">({d.delivered.length})</span></h2>
          {d.delivered.length === 0 ? <Empty>{d.pending.length ? 'Nada foi entregue ainda. Quando a equipe entregar, tudo aparece aqui.' : <>Você ainda não tem entregas. <Link to="/loja/catalogo" className="text-brand-300 underline">Ver catálogo</Link></>}</Empty> : (
            <ul className="space-y-3">{d.delivered.map((o, n) => (
              <li key={o.code}>
                <details open={n === 0} className="panel group overflow-hidden !border-emerald-500/30">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-3 [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0"><p className="font-display font-bold">{o.code}{o.kind === 'vip' && ' · VIP'}</p><p className="truncate text-xs text-silver-400">{o.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</p><p className="text-xs text-silver-400">Entregue em {dt(o.delivered_at)} · {brl(o.total_cents)}</p></div>
                    <div className="flex items-center gap-2"><StageBadge stage={o.stage} label={o.stage_label} /><ChevronDown className="h-5 w-5 text-silver-400 transition group-open:rotate-180" aria-hidden="true" /></div>
                  </summary>
                  <div className="space-y-3 border-t border-emerald-500/20 p-4">
                    <DeliveryContent deliveries={o.deliveries} items={o.items} note={o.delivery_note} autoNote={o.auto_note} />
                    <Link to={`/conta/pedidos/${o.code}`} className="inline-block text-sm font-semibold text-brand-300 hover:underline">Ver detalhes da compra →</Link>
                  </div>
                </details>
              </li>))}</ul>
          )}
        </section>
        <Card className="text-sm text-silver-300">Algum problema com uma entrega? <Link to="/conta/tickets" className="text-brand-300 underline">Abra um ticket de suporte</Link> informando o código do pedido.</Card>
      </>)}</Async>
    </div>
  );
}
