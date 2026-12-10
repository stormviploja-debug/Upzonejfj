import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ShoppingCart, Sparkles } from 'lucide-react';
import SmartImage from '../ui/SmartImage.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import { brl } from '../../lib/money.js';

export const discountOf = (p) => (p.compare_price_cents > p.price_cents ? Math.round((1 - p.price_cents / p.compare_price_cents) * 100) : 0);

export function StockChip({ stock }) {
  if (stock < 1) return <span className="rounded-full bg-red-500/15 px-2.5 py-0.5 text-xs font-semibold text-red-300">Esgotado</span>;
  if (stock <= 5) return <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-300">Últimas {stock} unidades</span>;
  return <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">{stock} em estoque</span>;
}

// Card de produto da loja: preço e estoque em destaque, selo de desconto e botão de compra.
export default function ShopCard({ product: p }) {
  const { addToCart } = useCustomer();
  const [added, setAdded] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const off = discountOf(p);
  const out = p.stock_available < 1;

  const add = () => {
    if (addToCart(p.id, 1) === false) return;
    setAdded(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), 1800);
  };

  return (
    <article className="shop-card group fade-in">
      <Link to={`/loja/produto/${p.slug}`} className="relative block overflow-hidden" aria-label={p.name}>
        <SmartImage src={p.image_url} alt={p.name} ratio="aspect-[4/3]" className={`transition duration-500 group-hover:scale-105 ${out ? 'opacity-50 grayscale' : ''}`} />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-2.5">
          {off > 0 ? <span className="pop rounded-md bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-1 text-xs font-extrabold text-ink-950 shadow-lg">-{off}%</span> : <span />}
          {p.featured ? <span className="inline-flex items-center gap-1 rounded-md bg-brand-600/90 px-2 py-1 text-xs font-bold text-white backdrop-blur"><Sparkles className="h-3 w-3" />Destaque</span> : null}
        </div>
      </Link>
      <div className="flex flex-1 flex-col gap-2 p-4">
        {p.category && <p className="text-xs font-semibold uppercase tracking-wider text-brand-300">{p.category}</p>}
        <Link to={`/loja/produto/${p.slug}`} className="line-clamp-2 font-display text-base font-bold leading-snug text-silver-100 hover:text-brand-300">{p.name}</Link>
        <div className="mt-auto flex flex-wrap items-end justify-between gap-x-3 gap-y-1 pt-2">
          <div>
            {off > 0 && <p className="text-xs text-silver-500 line-through">{brl(p.compare_price_cents)}</p>}
            <p className="font-display text-2xl font-bold leading-none text-white">{brl(p.price_cents)}</p>
          </div>
          <StockChip stock={p.stock_available} />
        </div>
        <button type="button" disabled={out} onClick={add} className={`btn-buy mt-2 ${added ? 'btn-buy-done' : ''}`} aria-live="polite">
          {added ? <><Check className="pop h-4 w-4" />Adicionado!</> : out ? 'Indisponível' : <><ShoppingCart className="h-4 w-4" />Adicionar ao carrinho</>}
        </button>
      </div>
    </article>
  );
}

export function ShopCardSkeleton() {
  return (
    <div className="panel animate-pulse overflow-hidden rounded-xl" aria-hidden="true">
      <div className="aspect-[4/3] bg-ink-700" />
      <div className="space-y-3 p-4"><div className="h-3 w-1/3 rounded bg-ink-700" /><div className="h-4 w-3/4 rounded bg-ink-700" /><div className="h-7 w-1/2 rounded bg-ink-700" /><div className="h-10 rounded-lg bg-ink-700" /></div>
    </div>
  );
}
