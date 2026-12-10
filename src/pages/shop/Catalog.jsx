import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHero from '../../components/ui/PageHero.jsx';
import ShopCard, { ShopCardSkeleton } from '../../components/cards/ShopCard.jsx';
import { Async, Empty, inputCls } from '../../components/kit/Kit.jsx';
import useAsync from '../../lib/useAsync.js';
import usePageTitle from '../../lib/usePageTitle.js';
import { get } from '../../lib/api.js';
import { CategorySwitch } from '../../components/shop/StoreCategories.jsx';

export default function Catalog() {
  usePageTitle('Catálogo');
  const [sp] = useSearchParams();
  const [cat, setCat] = useState(sp.get('categoria') || '');
  const [q, setQ] = useState('');
  const state = useAsync(() => get(`/shop/products?${new URLSearchParams({ categoria: cat, q })}`), [cat, q]);

  return (
    <>
      <PageHero title="Catálogo" subtitle="Escolha seus produtos. O pagamento é conferido manualmente pela equipe." />
      <section className="container-page py-8 sm:py-10">
        <CategorySwitch active="produtos" className="mb-6" />
        <div className="mb-6 flex flex-col gap-3 sm:flex-row">
          <input className={inputCls} placeholder="Buscar produto..." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar produto" />
          <select className={`${inputCls} sm:max-w-xs`} value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {(state.data?.categories || []).map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
          </select>
        </div>
        {(state.data?.categories || []).length > 0 && (
          <div className="-mt-2 mb-6 flex gap-2 overflow-x-auto pb-2" role="tablist" aria-label="Categorias">
            <button type="button" role="tab" aria-selected={!cat} onClick={() => setCat('')} className={`chip ${!cat ? '!border-brand-400/60 !bg-brand-500/20 !text-white' : ''}`}>Todos</button>
            {state.data.categories.map((c) => <button key={c.slug} type="button" role="tab" aria-selected={cat === c.slug} onClick={() => setCat(c.slug)} className={`chip ${cat === c.slug ? '!border-brand-400/60 !bg-brand-500/20 !text-white' : ''}`}>{c.name}</button>)}
          </div>
        )}
        {state.data && <p className="mb-4 text-sm text-silver-400">{state.data.products.length} {state.data.products.length === 1 ? 'produto' : 'produtos'}</p>}
        {state.loading && !state.data ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <ShopCardSkeleton key={i} />)}</div>
        ) : (
          <Async state={state}>{(d) => d.products.length === 0 ? <Empty>Nenhum produto disponível no momento.</Empty> : (
            <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">{d.products.map((p) => <ShopCard key={p.id} product={p} />)}</div>
          )}</Async>
        )}
      </section>
    </>
  );
}
