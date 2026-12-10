import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, BadgePercent, Check, Copy, Crown, Flame, Package, ShieldCheck, Sparkles, Truck, Zap } from 'lucide-react';
import ProductCard from '../components/cards/ProductCard.jsx';
import ShopCard, { ShopCardSkeleton, discountOf } from '../components/cards/ShopCard.jsx';
import { CategoryCard, CategorySwitch, VipPlanCard } from '../components/shop/StoreCategories.jsx';
import { Empty } from '../components/kit/Kit.jsx';
import { useContent } from '../context/ContentContext.jsx';
import { groupPlans } from '../lib/vipGroups.js';
import { brl } from '../lib/money.js';
import useAsync from '../lib/useAsync.js';
import usePageTitle from '../lib/usePageTitle.js';
import usePublicSettings from '../lib/publicSettings.js';
import { apiEnabled, get } from '../lib/api.js';

function SectionHead({ icon: Icon, title, to, linkLabel = 'Ver tudo' }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3">
      <h2 className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><Icon className="h-5 w-5 text-brand-400" aria-hidden="true" />{title}</h2>
      {to && <Link to={to} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-300 hover:text-white">{linkLabel}<ArrowRight className="h-4 w-4" /></Link>}
    </div>
  );
}
const Grid = ({ children }) => <div className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">{children}</div>;

export default function Store() {
  usePageTitle('Loja');
  const { content } = useContent();
  const s = content.settings;
  const pub = usePublicSettings();
  const [copied, setCopied] = useState(false);
  const [sp] = useSearchParams();
  const ver = sp.get('ver') === 'vip' ? 'vip' : sp.get('ver') === 'produtos' ? 'produtos' : null; // null = tela inicial com as duas categorias
  const [sub, setSub] = useState(''); // subcategoria de produtos (filtro local)
  const shop = useAsync(() => (apiEnabled ? get('/shop/products') : Promise.resolve({ products: [], categories: [] })), []);
  const vipState = useAsync(() => (apiEnabled ? get('/vip/plans') : Promise.resolve({ plans: [] })), []);
  const vipGroups = useMemo(() => groupPlans(vipState.data?.plans || []), [vipState.data]);
  const vipFrom = vipGroups.length ? Math.min(...vipGroups.flatMap((g) => g.options.map((o) => o.price_cents))) : null;
  const products = shop.data?.products || [];
  const categories = shop.data?.categories || [];
  const inStock = products.filter((p) => p.stock_available > 0);
  const featured = (products.filter((p) => p.featured && p.stock_available > 0).length ? products.filter((p) => p.featured && p.stock_available > 0) : inStock).slice(0, 4);
  const offers = products.filter((p) => discountOf(p) > 0 && p.stock_available > 0).sort((a, b) => discountOf(b) - discountOf(a)).slice(0, 4);
  const coupon = (pub.promo_coupon || '').trim().toUpperCase();

  const copy = async () => {
    try { await navigator.clipboard.writeText(coupon); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* sem permissão de área de transferência */ }
  };

  return (
    <>
      {/* Banner principal */}
      <section className="relative overflow-hidden border-b border-brand-400/10">
        <div className="absolute inset-0 bg-gradient-to-br from-brand-900/70 via-ink-900 to-ink-950" aria-hidden="true" />
        <div className="grid-bg absolute inset-0 opacity-60" aria-hidden="true" />
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 animate-glow rounded-full bg-brand-500/30 blur-3xl" aria-hidden="true" />
        <div className="container-page relative py-12 sm:py-20">
          <span className="inline-flex animate-enter items-center gap-1.5 rounded-full border border-brand-400/40 bg-brand-500/10 px-3 py-1 text-xs font-bold uppercase tracking-widest text-brand-200"><Zap className="h-3.5 w-3.5" />Loja oficial</span>
          <h1 className="mt-4 max-w-2xl animate-enter text-4xl font-bold leading-tight sm:text-5xl [animation-delay:80ms]">{pub.promo_title || 'Tudo o que você precisa, em um só lugar.'}</h1>
          <p className="mt-4 max-w-xl animate-enter text-base text-silver-300 sm:text-lg [animation-delay:160ms]">{pub.promo_text || 'Produtos, planos VIP e benefícios exclusivos, com acompanhamento do pedido e suporte da equipe.'}</p>
          <div className="mt-7 flex animate-enter flex-wrap items-center gap-3 [animation-delay:240ms]">
            <Link to="/loja?ver=produtos" className="btn-buy !w-auto px-6 py-3 text-base">Ver produtos<ArrowRight className="h-4 w-4" /></Link>
            <Link to="/loja?ver=vip" className="tap inline-flex items-center gap-2 rounded-lg border border-brand-400/40 bg-brand-500/10 px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-500/20"><Crown className="h-4 w-4 text-amber-300" />Planos VIP</Link>
            {coupon && (
              <button type="button" onClick={copy} className="tap inline-flex items-center gap-2 rounded-lg border border-dashed border-amber-300/60 bg-amber-300/10 px-4 py-2.5 text-sm font-bold text-amber-200 transition hover:bg-amber-300/20" aria-label={`Copiar cupom ${coupon}`}>
                <BadgePercent className="h-4 w-4" />{coupon}{copied ? <Check className="pop h-4 w-4" /> : <Copy className="h-4 w-4" />}<span className="text-xs font-medium text-amber-100/80">{copied ? 'copiado!' : 'toque para copiar'}</span>
              </button>
            )}
          </div>
          <ul className="mt-8 grid max-w-2xl gap-3 text-sm text-silver-300 sm:grid-cols-3">
            <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-brand-300" />Pagamento conferido pela equipe</li>
            <li className="flex items-center gap-2"><Truck className="h-4 w-4 shrink-0 text-brand-300" />Entrega acompanhada</li>
            <li className="flex items-center gap-2"><Sparkles className="h-4 w-4 shrink-0 text-brand-300" />Suporte de verdade</li>
          </ul>
        </div>
      </section>

      {/* Categorias: o cliente escolhe entre Planos VIP e Produtos */}
      <section className="container-page pt-8 sm:pt-10" aria-labelledby="categorias-loja">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <h2 id="categorias-loja" className="text-xl font-bold sm:text-2xl">O que você procura?</h2>
          {ver && <Link to="/loja" className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-300 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Voltar para a loja</Link>}
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <CategoryCard vip to="/loja?ver=vip" active={ver === 'vip'} icon={Crown} title="Planos VIP" text="Benefícios exclusivos por tempo determinado, com ativação após a aprovação do pagamento."
            meta={vipState.loading && !vipState.data ? 'Carregando planos...' : vipGroups.length ? `${vipGroups.length} ${vipGroups.length === 1 ? 'plano' : 'planos'} · a partir de ${brl(vipFrom)}` : 'Ver planos'} />
          <CategoryCard to="/loja?ver=produtos" active={ver === 'produtos'} icon={Package} title="Produtos" text="Itens da loja com estoque, entrega acompanhada e suporte da equipe."
            meta={shop.loading && !shop.data ? 'Carregando produtos...' : `${products.length} ${products.length === 1 ? 'produto' : 'produtos'} disponíveis`} />
        </div>
        {ver && <div className="mt-5"><CategorySwitch active={ver} /></div>}
      </section>

      {/* Planos VIP (categoria própria, com destaque) */}
      {ver !== 'produtos' && (
        <section className="container-page pt-10" aria-labelledby="planos-vip">
          <div className="mb-5 flex items-end justify-between gap-3">
            <h2 id="planos-vip" className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><Crown className="h-5 w-5 text-amber-300" aria-hidden="true" />Planos VIP</h2>
            {!ver && vipGroups.length > 0 && <Link to="/loja?ver=vip" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-300 hover:text-white">Ver todos os planos<ArrowRight className="h-4 w-4" /></Link>}
          </div>
          {vipState.loading && !vipState.data ? (
            <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-72 animate-pulse rounded-2xl border border-silver-400/10 bg-ink-800/60" />)}</div>
          ) : vipState.error ? (
            <p role="alert" className="rounded-md border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">Não foi possível carregar os planos VIP agora. Tente novamente em instantes.</p>
          ) : vipGroups.length === 0 ? (
            <Empty>Nenhum plano VIP disponível no momento.</Empty>
          ) : (
            <>
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{(ver ? vipGroups : vipGroups.slice(0, 3)).map((g) => <VipPlanCard key={g.key} group={g} compact={!ver} />)}</div>
              {!ver && vipGroups.length > 3 && <p className="mt-4 text-center"><Link to="/loja?ver=vip" className="text-sm font-semibold text-brand-300 underline">Ver os {vipGroups.length} planos VIP</Link></p>}
            </>
          )}
        </section>
      )}

      {/* Produtos (categoria própria) */}
      {ver !== 'vip' && (
        <section className="container-page pt-12" aria-labelledby="produtos-loja">
          <div className="mb-5 flex items-end justify-between gap-3">
            <h2 id="produtos-loja" className="flex items-center gap-2 text-xl font-bold sm:text-2xl"><Package className="h-5 w-5 text-brand-400" aria-hidden="true" />{ver ? 'Todos os produtos' : 'Produtos'}</h2>
            {!ver && products.length > 0 && <Link to="/loja?ver=produtos" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-300 hover:text-white">Ver todos os produtos<ArrowRight className="h-4 w-4" /></Link>}
          </div>
          {ver === 'produtos' && categories.length > 0 && (
            <nav className="-mt-1 mb-5 flex gap-2 overflow-x-auto pb-2" aria-label="Subcategorias de produtos">
              <button type="button" onClick={() => setSub('')} aria-pressed={!sub} className={`chip ${!sub ? '!border-brand-400/60 !bg-brand-500/20 !text-white' : ''}`}>Todos</button>
              {categories.map((c) => <button key={c.slug} type="button" onClick={() => setSub(c.slug)} aria-pressed={sub === c.slug} className={`chip ${sub === c.slug ? '!border-brand-400/60 !bg-brand-500/20 !text-white' : ''}`}>{c.name}</button>)}
            </nav>
          )}
          {ver === 'produtos' ? (
            shop.loading && !shop.data ? <Grid>{[0, 1, 2, 3].map((i) => <ShopCardSkeleton key={i} />)}</Grid>
              : (sub ? products.filter((p) => p.category_slug === sub) : products).length === 0 ? <Empty>Nenhum produto disponível nesta categoria no momento.</Empty>
              : <Grid>{(sub ? products.filter((p) => p.category_slug === sub) : products).map((p) => <ShopCard key={p.id} product={p} />)}</Grid>
          ) : (
            <>
              {(shop.loading || featured.length > 0) ? (
                <>
                  <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-silver-200"><Sparkles className="h-4 w-4 text-brand-400" aria-hidden="true" />Em destaque</h3>
                  <Grid>{shop.loading && !shop.data ? [0, 1, 2, 3].map((i) => <ShopCardSkeleton key={i} />) : featured.map((p) => <ShopCard key={p.id} product={p} />)}</Grid>
                </>
              ) : <Empty>Nenhum produto disponível no momento.</Empty>}
              {offers.length > 0 && (
                <div className="mt-10">
                  <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-silver-200"><Flame className="h-4 w-4 text-amber-300" aria-hidden="true" />Ofertas e descontos</h3>
                  <Grid>{offers.map((p) => <ShopCard key={p.id} product={p} />)}</Grid>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* Vitrine/planos antigos (conteúdo editável em Painel → Vitrine), mantida como estava */}
      {!ver && (
      <section className="container-page pt-12">
        {content.products.length > 0 && <SectionHead icon={Sparkles} title="Vitrine da comunidade" />}
        {content.products.length === 0 && products.length === 0 && !shop.loading ? (
          <p className="panel p-8 text-center text-silver-300">Nenhum produto disponível no momento. Volte em breve.</p>
        ) : (
          content.products.length > 0 && <div className="grid gap-6 pt-3 md:grid-cols-2 lg:grid-cols-3">{content.products.map((p) => <ProductCard key={p.id} product={p} fallbackUrl={s.discordUrl} />)}</div>
        )}
        {s.storeNote && <p className="mt-8 max-w-2xl text-sm text-silver-400">{s.storeNote}</p>}
      </section>
      )}

      {!ver && s.storeSteps?.length > 0 && (
        <section className="container-page pb-8 pt-4" aria-labelledby="como-comprar">
          <h2 id="como-comprar" className="text-2xl font-bold">Como comprar</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {s.storeSteps.map((step, i) => (
              <li key={step} className="panel flex gap-4 p-5">
                <span className="font-display text-2xl font-bold text-brand-400">{i + 1}</span>
                <span className="text-silver-200">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
