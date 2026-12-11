import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, CalendarClock, Check, Crown, Headphones, Layers, Minus, Plus, ShieldCheck, ShoppingCart, Truck } from 'lucide-react';
import PageHero from '../../components/ui/PageHero.jsx';
import { Async, Empty } from '../../components/kit/Kit.jsx';
import VipCheckout, { durLabel, optName } from '../../components/shop/VipCheckout.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import useAsync from '../../lib/useAsync.js';
import usePageTitle from '../../lib/usePageTitle.js';
import { get } from '../../lib/api.js';
import { groupPlans, vipSlug } from '../../lib/vipGroups.js';
import { CategorySwitch } from '../../components/shop/StoreCategories.jsx';
import SmartImage from '../../components/ui/SmartImage.jsx';
import ImageZoom from '../../components/ui/ImageZoom.jsx';
import { brl } from '../../lib/money.js';

// ---------- vitrine: um cartão por VIP, com imagem, nº de opções, preço inicial e botão Detalhes ----------
function VipShowCard({ group, index }) {
  const from = group.options.reduce((m, o) => (o.price_cents < m.price_cents ? o : m), group.options[0]);
  const n = group.options.length;
  return (
    <article className="vip-card" style={{ '--i': index }}>
      <Link to={`?plano=${encodeURIComponent(vipSlug(group.name))}`} className="vip-media block" aria-label={`Ver detalhes de ${group.name}`}>
        {group.image_url ? <SmartImage src={group.image_url} alt={group.name} ratio="aspect-[16/10]" className="h-full" />
          : <div className="grid h-full w-full place-items-center bg-gradient-to-br from-brand-800/70 via-ink-900 to-ink-950"><Crown className="h-14 w-14 text-amber-300/80" aria-hidden="true" /></div>}
      </Link>
      <div className="flex flex-1 flex-col gap-3 px-2 pb-2 pt-5 sm:px-3">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-widest text-silver-400"><Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />VIP</span>
          <span className="inline-flex items-center gap-2 text-silver-200"><span className="vip-dot" data-on="true" aria-hidden="true" />Disponível</span>
        </div>
        <h2 className="font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl [overflow-wrap:anywhere]">{group.name}</h2>
        {group.description && <p className="line-clamp-2 text-sm text-silver-300 sm:text-base">{group.description}</p>}
        <p className="flex items-center gap-2 text-sm text-silver-200"><Truck className="h-4 w-4 text-brand-300" aria-hidden="true" />Entrega pela equipe</p>
        <p className="flex items-center gap-2 text-sm text-silver-200"><Layers className="h-4 w-4 text-brand-300" aria-hidden="true" />{n} {n === 1 ? 'opção' : 'opções'}</p>
        <div className="mt-auto flex items-end justify-between gap-3 border-t border-silver-400/10 pt-4">
          <div><p className="text-sm text-silver-400">{n > 1 ? 'A partir de' : 'Valor'}</p><p className="font-display text-3xl font-extrabold text-white">{brl(from.price_cents)}</p></div>
          <Link to={`?plano=${encodeURIComponent(vipSlug(group.name))}`} className="vip-btn !bg-emerald-700/40 !border-emerald-400/40 hover:!bg-emerald-600/50">Detalhes<ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link>
        </div>
      </div>
    </article>
  );
}

// ---------- detalhes: imagem, valor da opção, opções para escolher, ID do jogo, cupom e confirmação ----------
function VipDetail({ group }) {
  const { addVipToCart } = useCustomer();
  const [sel, setSel] = useState(group.options[0].id);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const plan = group.options.find((o) => o.id === sel) || group.options[0];
  const base = group.options[0];
  const perDay = (o) => o.price_cents / o.duration_days;
  const save = (o) => (o !== base && o.duration_days < 3650 && perDay(base) > perDay(o) ? Math.round((1 - perDay(o) / perDay(base)) * 100) : 0);
  const pick = (id) => { setSel(id); setAdded(false); };
  return (
    <div className="space-y-6">
      <Link to="/vip" className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-brand-300 hover:text-white"><ArrowLeft className="h-4 w-4" aria-hidden="true" />Todos os planos VIP</Link>

      <section className="vip-hero">
        {group.image_url && <div className="vip-media mb-5"><SmartImage src={group.image_url} alt={group.name} ratio="aspect-[16/10]" className="h-full" /><ImageZoom src={group.image_url} alt={group.name} /></div>}
        <div className="relative">
          <div className="mb-3 flex flex-wrap items-center gap-2 text-sm font-semibold">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/40 bg-amber-300/10 px-3.5 py-1.5 text-amber-200"><Crown className="h-4 w-4" aria-hidden="true" />VIP</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-silver-400/25 px-3.5 py-1.5 text-silver-200"><span className="vip-dot" data-on="true" aria-hidden="true" />Disponível</span>
          </div>
          <h1 className="font-display text-3xl font-extrabold text-white sm:text-5xl [overflow-wrap:anywhere]">{group.name}</h1>
          {group.description && <p className="mt-3 max-w-2xl text-base text-silver-300 sm:text-lg [overflow-wrap:anywhere]">{group.description}</p>}
          {group.benefits.length > 0 && (
            <ul className="mt-4 grid gap-2 text-sm text-silver-200 sm:grid-cols-2">
              {group.benefits.map((b) => <li key={b} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" /><span className="[overflow-wrap:anywhere]">{b}</span></li>)}
            </ul>
          )}
          <div className="mt-6 border-t border-silver-400/15 pt-5">
            <p className="mb-3 text-base text-silver-300">Valor da opção selecionada · <span className="font-semibold text-white">{optName(plan)}</span></p>
            <p key={`${plan.id}-${qty}`} className="vip-price pop">{brl(plan.price_cents * qty)}</p>
            <p className="mt-3 text-sm text-silver-300">Pagamento no checkout · a validade soma {durLabel(plan.duration_days * qty)} à sua conta</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="vip-opts">
        <h2 id="vip-opts" className="mb-4 flex items-center gap-2 text-xl font-bold text-white sm:text-2xl"><Layers className="h-6 w-6 text-brand-300" aria-hidden="true" />Escolha sua opção</h2>
        <div role="radiogroup" aria-label={`Opções de ${group.name}`} className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3">
          {group.options.map((o, i) => (
            <button key={o.id} type="button" role="radio" aria-checked={o.id === sel} className="vip-opt" style={{ '--i': i }} onClick={() => pick(o.id)}>
              {save(o) > 0 && <span className="absolute -top-2.5 right-3 rounded-full bg-emerald-500 px-2.5 py-0.5 text-[11px] font-extrabold text-ink-950">-{save(o)}%</span>}
              <span className="flex items-start justify-between gap-2">
                <span className="min-w-0"><span className="block font-display text-xl font-bold text-white [overflow-wrap:anywhere]">{optName(o)}</span>{o.option_label && <span className="block text-xs text-silver-400">{durLabel(o.duration_days)}</span>}</span>
                <span className="vip-radio">{o.id === sel && <Check className="h-3.5 w-3.5 text-white" aria-hidden="true" />}</span>
              </span>
              <span className="font-display text-2xl font-extrabold text-white">{brl(o.price_cents)}</span>
              <span className="flex items-center gap-2 text-sm text-silver-200"><Check className="h-4 w-4 text-emerald-400" aria-hidden="true" />Entrega pela equipe</span>
              <span className="flex items-center gap-2 text-sm text-silver-200"><Headphones className="h-4 w-4 text-brand-300" aria-hidden="true" />Suporte</span>
              <span className="vip-opt-btn">{o.id === sel ? 'Selecionado' : 'Selecionar'}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="panel space-y-5 !border-brand-400/30 p-4 sm:p-6" aria-label="Finalizar compra">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-silver-300">Períodos</span>
          <div className="inline-flex items-center rounded-lg border border-silver-400/20 bg-ink-900">
            <button type="button" className="tap grid w-11 place-items-center disabled:opacity-40" aria-label="Diminuir períodos" disabled={qty <= 1} onClick={() => { setQty((n) => n - 1); setAdded(false); }}><Minus className="h-4 w-4" /></button>
            <span className="w-9 text-center text-sm font-semibold" aria-live="polite">{qty}</span>
            <button type="button" className="tap grid w-11 place-items-center disabled:opacity-40" aria-label="Aumentar períodos" disabled={qty >= 12} onClick={() => { setQty((n) => n + 1); setAdded(false); }}><Plus className="h-4 w-4" /></button>
          </div>
        </div>
        <VipCheckout plan={plan} quantity={qty} />
        <div className="grid gap-2 border-t border-silver-400/10 pt-4">
          <button type="button" className={`tap inline-flex items-center justify-center gap-2 rounded-lg border border-brand-400/40 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-brand-500/15 ${added ? '!border-emerald-400/60 !text-emerald-200' : ''}`} onClick={() => { if (addVipToCart(plan.id, qty) !== false) setAdded(true); }}>
            {added ? <><Check className="pop h-4 w-4" />Adicionado ao carrinho</> : <><ShoppingCart className="h-4 w-4" />Adicionar ao carrinho</>}
          </button>
          {added && <Link to="/carrinho" className="text-center text-sm font-semibold text-brand-300 underline">Ver carrinho e finalizar →</Link>}
        </div>
      </section>
    </div>
  );
}

export default function Vip() {
  usePageTitle('VIP');
  const [params] = useSearchParams();
  const state = useAsync(() => get('/vip/plans'), []);
  const slug = params.get('plano');
  useEffect(() => { window.scrollTo({ top: 0 }); }, [slug]);
  return (
    <>
      <PageHero title="Planos VIP" subtitle="Benefícios exclusivos. A renovação soma o tempo à sua validade atual." />
      <section className="container-page py-8 sm:py-10">
        <CategorySwitch active="vip" className="mb-6" />
        <Async state={state}>{(d) => <VipArea plans={d.plans} slug={slug} />}</Async>
        <div className="mt-12 grid gap-4 md:grid-cols-3">
          <div className="panel p-5"><Truck className="h-5 w-5 text-brand-300" /><h3 className="mt-2 text-base font-bold">Como funciona a entrega</h3><p className="mt-1 text-sm text-silver-300">Você faz o pedido, paga e envia o comprovante. Depois que a equipe aprova o pagamento, o VIP é ativado automaticamente na sua conta. Acompanhe tudo em Conta → Pedidos.</p></div>
          <div className="panel p-5"><CalendarClock className="h-5 w-5 text-brand-300" /><h3 className="mt-2 text-base font-bold">Validade e renovação</h3><p className="mt-1 text-sm text-silver-300">A validade conta a partir da ativação. Ao renovar, o novo período é somado ao tempo que você ainda tem, sem perder nada.</p></div>
          <div className="panel p-5"><ShieldCheck className="h-5 w-5 text-brand-300" /><h3 className="mt-2 text-base font-bold">Regras e condições</h3><p className="mt-1 text-sm text-silver-300">O pagamento é conferido manualmente pela equipe. Consulte os termos da loja no rodapé e, em caso de dúvida, use o botão de ajuda.</p></div>
        </div>
      </section>
    </>
  );
}

function VipArea({ plans, slug }) {
  const groups = useMemo(() => groupPlans(plans), [plans]);
  if (!groups.length) return <Empty>Nenhum plano disponível no momento.</Empty>;
  const chosen = slug ? groups.find((g) => vipSlug(g.name) === slug) : null;
  if (chosen) return <VipDetail key={chosen.key} group={chosen} />;
  return (
    <>
      {slug && <p className="mb-4 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-100">Esse plano não está mais disponível. Veja os outros abaixo.</p>}
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{groups.map((g, i) => <VipShowCard key={g.key} group={g} index={i} />)}</div>
    </>
  );
}
