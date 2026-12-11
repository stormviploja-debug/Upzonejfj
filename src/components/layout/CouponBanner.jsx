import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Gift } from 'lucide-react';
import { apiEnabled, get } from '../../lib/api.js';
import { useCountry } from '../../lib/locale.js';

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try { // alternativa para navegadores sem permissão da área de transferência
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch { return false; }
  }
}

function CouponCard({ c, many }) {
  const { htmlLang, t } = useCountry();
  const [state, setState] = useState('idle'); // idle | copied | failed
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);

  const money = (cents) => (Number(cents) / 100).toLocaleString(htmlLang, { style: 'currency', currency: 'BRL' });
  const discount = c.kind === 'percent' ? `${c.value}%` : money(c.value);
  const details = [
    c.min_order_cents > 0 && t('minOrder', { v: money(c.min_order_cents) }),
    c.ends_at && t('until', { d: new Date(c.ends_at).toLocaleDateString(htmlLang) }),
    c.restricted && t('restricted'),
  ].filter(Boolean);

  const copy = async () => {
    const ok = await copyText(c.code);
    setState(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setState('idle'), 2000);
  };

  return (
    <div className="relative flex items-center gap-2.5 overflow-hidden rounded-xl border border-amber-300/35 bg-gradient-to-r from-ink-800 via-brand-900 to-ink-800 p-1.5 pr-2 shadow-[0_6px_22px_rgba(37,99,235,0.2)] sm:gap-3 sm:p-2 sm:pr-2.5">
      <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-brand-500/20 blur-2xl" />
      <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-amber-300/40 bg-ink-950/60 text-amber-200 sm:h-10 sm:w-10">
        <Gift className="h-[18px] w-[18px] sm:h-5 sm:w-5" aria-hidden="true" />
      </span>
      <div className="relative min-w-0 flex-1">
        <p className="truncate text-[10px] font-semibold uppercase tracking-wider text-amber-200/90 sm:text-[11px]">{many ? t('couponMany') : t('couponOne')}</p>
        <p className="truncate font-display text-[15px] font-bold uppercase leading-tight text-white sm:text-lg">{t('off', { v: discount })}</p>
        {state === 'failed' ? (
          <p className="break-words text-[11px] font-semibold leading-snug text-amber-200 sm:truncate">{t('copyFail')}: {c.code}</p>
        ) : details.length > 0 && <p className="break-words text-[11px] leading-snug text-silver-300 sm:truncate">{details.join(' · ')}</p>}
      </div>
      <button
        type="button"
        onClick={copy}
        aria-label={t('copyAria', { code: c.code })}
        className="relative inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-gradient-to-b from-amber-100 to-amber-300 px-2 py-1 font-display text-xs font-bold tracking-wide text-ink-950 shadow-[0_3px_12px_rgba(251,191,36,0.25)] transition hover:brightness-105 active:scale-95 sm:min-h-[44px] sm:gap-2 sm:px-3.5 sm:py-1.5 sm:text-base"
      >
        {state === 'copied' ? (
          <><Check className="pop h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" /><span>{t('copied')}</span></>
        ) : (
          <><span>{c.code}</span><Copy className="h-3.5 w-3.5 sm:h-4 sm:w-4" aria-hidden="true" /></>
        )}
      </button>
      <span role="status" aria-live="polite" className="sr-only">{state === 'copied' ? t('copied') : state === 'failed' ? t('copyFail') : ''}</span>
    </div>
  );
}

// Banner logo abaixo do cabeçalho: mostra só cupons realmente ativos e válidos (vindos de /api/coupons/active).
// Sem cupom ativo, falha de rede ou API desligada: não renderiza nada (nunca inventa cupom).
export default function CouponBanner() {
  const [coupons, setCoupons] = useState([]);
  useEffect(() => {
    if (!apiEnabled) return undefined;
    let alive = true;
    get('/coupons/active')
      .then((r) => { if (alive && Array.isArray(r?.coupons)) setCoupons(r.coupons.filter((c) => c && typeof c.code === 'string' && c.code)); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);

  if (!coupons.length) return null;
  const cols = coupons.length === 1 ? '' : coupons.length === 2 ? 'sm:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3';
  return (
    <section aria-label="Cupons" className="mx-auto w-full max-w-6xl px-3 pb-1 pt-1 sm:px-8">
      <div className={`grid gap-2.5 ${cols}`}>
        {coupons.map((c) => <CouponCard key={c.code} c={c} many={coupons.length > 1} />)}
      </div>
    </section>
  );
}
