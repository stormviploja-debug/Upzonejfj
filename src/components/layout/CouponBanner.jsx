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
    <div className="relative flex items-center gap-3 overflow-hidden rounded-2xl border border-amber-300/35 bg-gradient-to-r from-ink-800 via-brand-900 to-ink-800 p-3 shadow-[0_10px_34px_rgba(37,99,235,0.22)] sm:gap-4 sm:p-3.5">
      <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-12 h-32 w-32 rounded-full bg-brand-500/20 blur-2xl" />
      <span className="relative grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-amber-300/40 bg-ink-950/60 text-amber-200 sm:h-12 sm:w-12">
        <Gift className="h-5 w-5 sm:h-6 sm:w-6" aria-hidden="true" />
      </span>
      <div className="relative min-w-0 flex-1">
        <p className="text-xs font-semibold text-amber-200/90">{many ? t('couponMany') : t('couponOne')}</p>
        <p className="font-display text-lg font-bold leading-tight text-white sm:text-xl">{t('off', { v: discount })}</p>
        {state === 'failed' ? (
          <p className="mt-0.5 text-xs font-semibold leading-snug text-amber-200">{t('copyFail')}: {c.code}</p>
        ) : details.length > 0 && <p className="mt-0.5 text-xs leading-snug text-silver-300">{details.join(' · ')}</p>}
      </div>
      <button
        type="button"
        onClick={copy}
        aria-label={t('copyAria', { code: c.code })}
        className="tap relative inline-flex shrink-0 items-center gap-2 rounded-xl bg-gradient-to-b from-amber-100 to-amber-300 px-3 py-2 font-display text-base font-bold tracking-wide text-ink-950 shadow-[0_4px_16px_rgba(251,191,36,0.25)] transition hover:brightness-105 active:scale-95 sm:px-4 sm:text-lg"
      >
        {state === 'copied' ? (
          <><Check className="pop h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" /><span>{t('copied')}</span></>
        ) : (
          <><span>{c.code}</span><Copy className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden="true" /></>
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
