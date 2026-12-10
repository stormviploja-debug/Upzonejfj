import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, CalendarPlus, Crown, Receipt, ShieldOff, Wallet } from 'lucide-react';
import { Async, Badge } from '../../components/kit/Kit.jsx';
import useAsync from '../../lib/useAsync.js';
import usePageTitle from '../../lib/usePageTitle.js';
import { get } from '../../lib/api.js';
import { brl, day, dt } from '../../lib/money.js';

const PAGE = 8;

const Stat = ({ icon: Icon, label, value, hint }) => (
  <div className="rounded-2xl border border-brand-400/15 bg-ink-900/60 p-4">
    <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/15 text-brand-300"><Icon className="h-5 w-5" aria-hidden="true" /></span>
    <p className="mt-3 font-display text-2xl font-extrabold leading-none text-white">{value}</p>
    <p className="mt-1.5 text-xs font-semibold uppercase tracking-wide text-silver-400">{label}</p>
    {hint && <p className="mt-0.5 text-xs text-silver-500">{hint}</p>}
  </div>
);

// Histórico completo de renovações do VIP do cliente (somente leitura).
export default function VipHistorico() {
  usePageTitle('Histórico de renovações');
  const state = useAsync(() => get('/account/vip/renewals'), []);
  const [shown, setShown] = useState(PAGE);

  return (
    <div className="space-y-5">
      <Link to="/conta" className="text-sm text-silver-400 hover:text-white">← Perfil</Link>
      <Async state={state}>{({ vip, renewals }) => {
        const total = renewals.length;
        const days = renewals.reduce((n, r) => n + (Number(r.days_added) || 0), 0);
        const paid = renewals.reduce((n, r) => n + (Number(r.total_cents) || 0), 0);
        const last = renewals[0];
        return (<>
          <header className="vip-hero">
            <p className="relative inline-flex items-center gap-2 font-display text-xs font-semibold uppercase tracking-widest text-brand-300"><Crown className="h-4 w-4" aria-hidden="true" />Meus benefícios</p>
            <h1 className="relative mt-1 font-display text-2xl font-extrabold text-white sm:text-3xl">Histórico de renovações</h1>
            <div className="relative mt-4">
              {vip?.active ? (
                <p className="inline-flex flex-wrap items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/10 px-4 py-2 text-sm font-semibold text-emerald-200">
                  <span className="vip-dot" data-on="true" aria-hidden="true" />VIP {vip.plan} ativo · válido até {day(vip.expires_at)}
                </p>
              ) : (
                <p className="inline-flex flex-wrap items-center gap-2 rounded-full border border-red-400/40 bg-red-500/10 px-4 py-2 text-sm font-semibold text-red-200">
                  <ShieldOff className="h-4 w-4" aria-hidden="true" />Você não possui nenhum VIP ativo{vip ? (vip.status === 'cancelled' ? ' · último VIP cancelado' : ` · último VIP venceu em ${day(vip.expires_at)}`) : ''}
                </p>
              )}
            </div>
          </header>

          {total === 0 ? (
            <div className="rounded-2xl border border-dashed border-brand-400/25 p-8 text-center">
              <p className="font-display text-lg font-bold text-white">Nenhuma renovação registrada</p>
              <p className="mx-auto mt-1 max-w-sm text-sm text-silver-400">Quando um pagamento de VIP for aprovado, a ativação ou renovação aparece aqui com as datas e os valores.</p>
              <Link to="/vip" className="vip-btn mt-4">Ver planos VIP<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            </div>
          ) : (<>
            <section aria-label="Resumo" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat icon={CalendarClock} label="Renovações" value={total} />
              <Stat icon={CalendarPlus} label="Dias adicionados" value={days} />
              <Stat icon={Wallet} label="Total em compras" value={paid > 0 ? brl(paid) : '—'} />
              <Stat icon={Receipt} label="Última renovação" value={day(last.created_at)} hint={last.plan ? `VIP ${last.plan}` : undefined} />
            </section>

            <ol className="relative space-y-4 border-l border-brand-400/25 pl-5 sm:pl-7" aria-label="Linha do tempo das renovações">
              {renewals.slice(0, shown).map((r, i) => (
                <li key={r.id} className="relative">
                  <span aria-hidden="true" className="absolute -left-[1.78rem] top-5 grid h-4 w-4 place-items-center rounded-full border-2 border-brand-300 bg-ink-950 sm:-left-[2.28rem]"><span className="h-1.5 w-1.5 rounded-full bg-brand-300" /></span>
                  <article className="panel fade-in overflow-hidden p-0 transition hover:border-brand-400/40">
                    <header className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-400/15 bg-gradient-to-r from-brand-900/60 to-ink-800/40 px-4 py-3">
                      <div className="min-w-0">
                        <p className="font-display text-xs font-semibold tracking-wide text-brand-300">RENOVAÇÃO #{total - i}</p>
                        <p className="truncate font-display text-base font-bold text-white">{r.plan ? `VIP ${r.plan}` : 'VIP'}</p>
                      </div>
                      <Badge tone="green">+{r.days_added} {Number(r.days_added) === 1 ? 'dia' : 'dias'}</Badge>
                    </header>
                    <div className="grid items-center gap-3 px-4 py-4 sm:grid-cols-[1fr_auto_1fr]">
                      <div className="rounded-xl bg-ink-900/60 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-silver-400">{r.previous_expires_at ? 'Vencimento anterior' : 'Início'}</p>
                        <p className="mt-0.5 font-semibold text-silver-100">{r.previous_expires_at ? day(r.previous_expires_at) : 'Primeira ativação'}</p>
                      </div>
                      <ArrowRight className="mx-auto hidden h-5 w-5 text-brand-300 sm:block" aria-hidden="true" />
                      <div className="rounded-xl border border-brand-400/30 bg-brand-500/10 p-3">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-200">Novo vencimento</p>
                        <p className="mt-0.5 font-display text-lg font-bold text-white">{day(r.new_expires_at)}</p>
                      </div>
                    </div>
                    <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-silver-400/10 px-4 py-2.5 text-xs text-silver-400">
                      <time dateTime={r.created_at}>{dt(r.created_at)}</time>
                      <span className="flex flex-wrap items-center gap-x-3">
                        {r.total_cents > 0 && <span className="font-semibold text-silver-200">{brl(r.total_cents)}</span>}
                        {r.order_code && <Link to={`/conta/pedidos/${r.order_code}`} className="font-semibold text-brand-300 hover:underline">Pedido {r.order_code} →</Link>}
                      </span>
                    </footer>
                  </article>
                </li>
              ))}
            </ol>
            {shown < total && (
              <div className="text-center">
                <button type="button" onClick={() => setShown((n) => n + PAGE)} className="vip-btn">Mostrar mais ({total - shown})</button>
              </div>
            )}
          </>)}
        </>);
      }}</Async>
    </div>
  );
}
