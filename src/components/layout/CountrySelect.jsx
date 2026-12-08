import { Check, ChevronDown } from 'lucide-react';
import { COUNTRY_CODES, useCountry } from '../../lib/locale.js';

// Bandeiras em SVG (emoji de bandeira não aparece no Windows).
export function Flag({ code, className = 'h-4 w-6' }) {
  const common = { viewBox: '0 0 24 16', className: `${className} shrink-0 rounded-[3px] shadow-[0_0_0_1px_rgba(255,255,255,.18)]`, 'aria-hidden': 'true' };
  if (code === 'US') {
    return (
      <svg {...common}>
        <rect width="24" height="16" fill="#fff" />
        {[0, 2, 4, 6, 8, 10, 12].map((i) => <rect key={i} y={i * 16 / 13} width="24" height={16 / 13} fill="#b22234" />)}
        <rect width="10.5" height="8.6" fill="#3c3b6e" />
        {[1.6, 4, 6.4, 8.8].flatMap((x) => [1.5, 3.5, 5.5, 7.3].map((y) => <circle key={`${x}-${y}`} cx={x} cy={y} r=".5" fill="#fff" />))}
      </svg>
    );
  }
  if (code === 'ES') {
    return (
      <svg {...common}>
        <rect width="24" height="16" fill="#c60b1e" />
        <rect y="4" width="24" height="8" fill="#ffc400" />
        <rect x="5" y="6.6" width="2.6" height="2.8" rx=".5" fill="#ad1519" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <rect width="24" height="16" fill="#009c3b" />
      <path d="M12 2 22 8 12 14 2 8z" fill="#ffdf00" />
      <circle cx="12" cy="8" r="3.4" fill="#002776" />
      <path d="M8.9 7.4c2.2-.6 4.5-.3 6.3 1" stroke="#fff" strokeWidth=".7" fill="none" />
    </svg>
  );
}

// Botão do cabeçalho + painel. O painel se posiciona em relação à barra do cabeçalho (ancestral "relative").
export default function CountrySelect({ open, onToggle, onClose, btnClass }) {
  const { code, setCountry, t } = useCountry();
  const name = t(`country.${code}`);
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="painel-pais"
        aria-label={`${t('country')}: ${name}. ${t('changeCountry')}`}
        className={`${btnClass} sm:w-auto sm:gap-2 sm:px-3 ${open ? 'border-brand-400 bg-ink-700' : ''}`}
      >
        <Flag code={code} />
        <span className="hidden max-w-[7.5rem] truncate text-sm font-semibold text-silver-100 sm:inline">{name}</span>
        <ChevronDown className={`hidden h-4 w-4 text-silver-400 transition-transform sm:block ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div
          id="painel-pais"
          className="fade-in absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(18rem,calc(100vw-1.5rem))] rounded-2xl border border-brand-400/25 bg-ink-900/95 p-2 shadow-[0_20px_60px_rgba(4,8,19,0.7)] backdrop-blur-xl"
        >
          <p className="px-3 pb-1.5 pt-2 text-xs font-semibold text-silver-400">{t('country')}</p>
          <ul className="space-y-1">
            {COUNTRY_CODES.map((c) => {
              const active = c === code;
              return (
                <li key={c}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => { setCountry(c); onClose(); }}
                    className={`tap flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm font-semibold transition ${active ? 'border-brand-400/60 bg-brand-500/15 text-white' : 'border-transparent text-silver-200 hover:border-silver-400/20 hover:bg-white/5'}`}
                  >
                    <Flag code={c} className="h-5 w-7" />
                    <span className="flex-1">{t(`country.${c}`)}</span>
                    {active && <Check className="h-4 w-4 text-brand-300" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
