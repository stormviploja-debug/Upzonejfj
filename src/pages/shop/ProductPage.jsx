import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Check, Minus, Plus, ShieldCheck, ShoppingCart, Truck } from 'lucide-react';
import SmartImage from '../../components/ui/SmartImage.jsx';
import { Async, Badge } from '../../components/kit/Kit.jsx';
import { StockChip, discountOf } from '../../components/cards/ShopCard.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import useAsync from '../../lib/useAsync.js';
import usePageTitle from '../../lib/usePageTitle.js';
import { get } from '../../lib/api.js';
import { brl } from '../../lib/money.js';

export default function ProductPage() {
  const { slug } = useParams();
  const { addToCart } = useCustomer();
  const [qty, setQty] = useState(1);
  const [ok, setOk] = useState(false);
  const state = useAsync(() => get(`/shop/products/${encodeURIComponent(slug)}`), [slug]);
  usePageTitle(state.data?.product?.name || 'Produto');
  return (
    <section className="container-page py-8 sm:py-10">
      <Link to="/loja/catalogo" className="text-sm text-silver-400 hover:text-white">← Voltar ao catálogo</Link>
      <Async state={state}>{({ product: p }) => {
        const off = discountOf(p);
        const max = Math.max(1, p.stock_available);
        const clamp = (n) => Math.max(1, Math.min(max, n));
        return (
          <div className="mt-6 grid gap-8 md:grid-cols-2">
            <div className="relative overflow-hidden rounded-xl border border-silver-400/10">
              <SmartImage src={p.image_url} alt={p.name} ratio="aspect-[4/3]" className={p.stock_available < 1 ? 'opacity-50 grayscale' : ''} />
              {off > 0 && <span className="absolute left-3 top-3 rounded-md bg-gradient-to-r from-amber-400 to-orange-500 px-2.5 py-1 text-sm font-extrabold text-ink-950 shadow-lg">-{off}%</span>}
            </div>
            <div className="space-y-5">
              {p.category && <Badge tone="gray">{p.category}</Badge>}
              <h1 className="text-3xl font-bold leading-tight">{p.name}</h1>
              <div className="panel space-y-1 p-4">
                {off > 0 && <p className="text-sm text-silver-500 line-through">{brl(p.compare_price_cents)}</p>}
                <p className="font-display text-4xl font-bold text-white">{brl(p.price_cents)}</p>
                {off > 0 && <p className="text-sm font-semibold text-emerald-300">Você economiza {brl(p.compare_price_cents - p.price_cents)}</p>}
                <div className="pt-2"><StockChip stock={p.stock_available} /></div>
              </div>
              {p.description && <p className="whitespace-pre-line text-silver-300">{p.description}</p>}
              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex items-center rounded-lg border border-silver-400/20 bg-ink-900">
                  <button type="button" className="tap grid w-11 place-items-center text-silver-200 disabled:opacity-40" aria-label="Diminuir" disabled={qty <= 1} onClick={() => setQty((n) => clamp(n - 1))}><Minus className="h-4 w-4" /></button>
                  <input type="number" min="1" max={max} value={qty} onChange={(e) => setQty(clamp(Number(e.target.value) || 1))} className="w-14 bg-transparent text-center text-sm font-semibold outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" aria-label="Quantidade" />
                  <button type="button" className="tap grid w-11 place-items-center text-silver-200 disabled:opacity-40" aria-label="Aumentar" disabled={qty >= max} onClick={() => setQty((n) => clamp(n + 1))}><Plus className="h-4 w-4" /></button>
                </div>
                <button type="button" disabled={p.stock_available < 1} onClick={() => { if (addToCart(p.id, qty) === false) return; setOk(true); setTimeout(() => setOk(false), 2500); }} className={`btn-buy !w-auto min-w-[14rem] flex-1 py-3 text-base sm:flex-none ${ok ? 'btn-buy-done' : ''}`}>
                  {ok ? <><Check className="pop h-5 w-5" />Adicionado ao carrinho</> : <><ShoppingCart className="h-5 w-5" />Adicionar ao carrinho</>}
                </button>
              </div>
              {ok && <Link to="/carrinho" className="inline-block text-sm font-semibold text-brand-300 underline">Ver carrinho e finalizar →</Link>}
              <ul className="grid gap-2 border-t border-silver-400/10 pt-4 text-sm text-silver-300">
                <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-brand-300" />Pagamento conferido pela equipe</li>
                <li className="flex items-center gap-2"><Truck className="h-4 w-4 text-brand-300" />Acompanhe a entrega em Compras</li>
              </ul>
            </div>
            <div className="grid gap-4 md:col-span-2 md:grid-cols-3">
              <div className="panel p-5"><h3 className="text-base font-bold">Como funciona a entrega</h3><p className="mt-1 text-sm text-silver-300">Após o pedido, envie o comprovante. A equipe confere o pagamento e a entrega é feita e atualizada na sua conta, em Compras.</p></div>
              <div className="panel p-5"><h3 className="text-base font-bold">Pagamento</h3><p className="mt-1 text-sm text-silver-300">Você recebe as instruções de pagamento ao finalizar o pedido. Cupons são aplicados no carrinho.</p></div>
              <div className="panel p-5"><h3 className="text-base font-bold">Regras e condições</h3><p className="mt-1 text-sm text-silver-300">O estoque é reservado ao criar o pedido. Consulte os termos da loja no rodapé ou fale com o suporte.</p></div>
            </div>
          </div>
        );
      }}</Async>
    </section>
  );
}
