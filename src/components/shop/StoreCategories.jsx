import { Link } from 'react-router-dom';
import { ArrowRight, Check, Crown, Package } from 'lucide-react';
import { durLabel, optName } from './VipCheckout.jsx';
import { vipSlug } from '../../lib/vipGroups.js';
import { brl } from '../../lib/money.js';
import SmartImage from '../ui/SmartImage.jsx';

// Alternância clara entre as duas categorias da loja. VIP e produtos nunca ficam misturados na mesma listagem.
export function CategorySwitch({ active, className = '' }) {
  const base = 'tap inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-lg px-4 text-sm font-bold transition sm:flex-none sm:px-6';
  const on = 'bg-brand-600 text-white shadow-neon';
  const off = 'text-silver-300 hover:bg-white/5 hover:text-white';
  return (
    <nav aria-label="Categorias da loja" className={`inline-flex w-full gap-1 rounded-xl border border-brand-400/20 bg-ink-900/80 p-1 sm:w-auto ${className}`}>
      <Link to="/loja?ver=vip" aria-current={active === 'vip' ? 'page' : undefined} className={`${base} ${active === 'vip' ? on : off}`}><Crown className="h-4 w-4 text-amber-300" aria-hidden="true" />Planos VIP</Link>
      <Link to="/loja?ver=produtos" aria-current={active === 'produtos' ? 'page' : undefined} className={`${base} ${active === 'produtos' ? on : off}`}><Package className="h-4 w-4" aria-hidden="true" />Produtos</Link>
    </nav>
  );
}

// Cartão grande de categoria da tela inicial da loja (o de VIP tem destaque visual).
export function CategoryCard({ to, active, vip, icon: Icon, title, text, meta }) {
  return (
    <Link to={to} aria-current={active ? 'page' : undefined}
      className={`group relative flex min-h-[148px] flex-col justify-between overflow-hidden rounded-2xl border p-5 transition duration-300 hover:-translate-y-0.5 sm:p-6 ${vip
        ? 'border-amber-300/40 bg-gradient-to-br from-brand-700/60 via-brand-900/60 to-ink-900 shadow-neon hover:border-amber-300/70'
        : 'border-brand-400/25 bg-gradient-to-br from-ink-800 to-ink-900 hover:border-brand-400/60 hover:shadow-neon'} ${active ? 'ring-2 ring-brand-400' : ''}`}>
      {vip && <span className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-amber-300/15 blur-3xl" aria-hidden="true" />}
      <div className="relative flex items-start justify-between gap-3">
        <span className={`grid h-12 w-12 place-items-center rounded-xl ${vip ? 'bg-amber-300/15 text-amber-300' : 'bg-brand-500/15 text-brand-300'}`}><Icon className="h-6 w-6" aria-hidden="true" /></span>
        {vip && <span className="rounded-full bg-gradient-to-r from-amber-300 to-orange-400 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-ink-950">Destaque</span>}
      </div>
      <div className="relative mt-4">
        <h3 className="font-display text-xl font-bold text-white sm:text-2xl">{title}</h3>
        <p className="mt-1 text-sm text-silver-300">{text}</p>
        <p className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-200 group-hover:text-white">{meta}<ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" aria-hidden="true" /></p>
      </div>
    </Link>
  );
}

// Plano VIP na loja: nome, descrição, benefícios e TODAS as durações com preço. A compra acontece em /vip.
export function VipPlanCard({ group, compact = false }) {
  const base = group.options[0];
  const perDay = (o) => o.price_cents / o.duration_days;
  const save = (o) => (o !== base && perDay(base) > perDay(o) ? Math.round((1 - perDay(o) / perDay(base)) * 100) : 0);
  const cheapest = group.options.reduce((m, o) => (o.price_cents < m.price_cents ? o : m), base);
  const benefits = compact ? group.benefits.slice(0, 4) : group.benefits;
  return (
    <article className="fade-in group relative flex flex-col overflow-hidden rounded-2xl border border-brand-400/25 bg-gradient-to-b from-ink-800/95 to-ink-900/95 shadow-lg transition hover:border-amber-300/50 hover:shadow-neon">
      {group.image_url && <SmartImage src={group.image_url} alt={group.name} ratio="aspect-[16/9]" className="border-b border-silver-400/10" />}
      <div className="relative border-b border-silver-400/10 bg-gradient-to-br from-brand-700/50 via-brand-900/30 to-transparent p-5">
        <Crown className="absolute right-4 top-4 h-8 w-8 text-amber-300/80" aria-hidden="true" />
        <h3 className="max-w-[80%] font-display text-xl font-bold text-white sm:text-2xl">{group.name}</h3>
        {group.description && <p className="mt-1 max-w-[85%] text-sm text-silver-300">{group.description}</p>}
        <p className="mt-3 text-xs text-silver-400">A partir de</p>
        <p className="font-display text-3xl font-bold text-white">{brl(cheapest.price_cents)}<span className="ml-1.5 text-sm font-medium text-silver-300">/ {durLabel(cheapest.duration_days)}</span></p>
      </div>
      <div className="flex flex-1 flex-col gap-4 p-5">
        {benefits.length > 0 && (
          <ul className="space-y-2 text-sm text-silver-200">
            {benefits.map((b) => <li key={b} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" /><span className="[overflow-wrap:anywhere]">{b}</span></li>)}
            {compact && group.benefits.length > benefits.length && <li className="pl-6 text-xs text-silver-400">+ {group.benefits.length - benefits.length} benefício(s)</li>}
          </ul>
        )}
        <div className="mt-auto">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-silver-400">Duração e preço</p>
          <ul className="divide-y divide-silver-400/10 overflow-hidden rounded-xl border border-silver-400/15 bg-ink-950/40">
            {group.options.map((o) => (
              <li key={o.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm">
                <span className="font-semibold text-white">{optName(o)}</span>
                <span className="flex items-center gap-2">
                  {save(o) > 0 && <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-extrabold text-ink-950">-{save(o)}%</span>}
                  <span className="font-bold text-brand-200">{brl(o.price_cents)}</span>
                </span>
              </li>
            ))}
          </ul>
          <Link to={`/vip?plano=${encodeURIComponent(vipSlug(group.name))}`} className="btn-buy mt-4 py-3 text-base"><Crown className="h-4 w-4" aria-hidden="true" />Escolher este plano</Link>
        </div>
      </div>
    </article>
  );
}
