import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Check, ChevronDown, Lock, Tag, X } from 'lucide-react';
import { Btn, Msg, inputCls, useAction } from '../kit/Kit.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import { post } from '../../lib/api.js';
import { brl } from '../../lib/money.js';

// O ID NÃO é mais preenchido sozinho em novas compras. O último ID usado só aparece como sugestão que a pessoa precisa tocar.
// A chave antiga (salva a cada tecla) é apagada para um ID antigo não voltar escondido.
const OLD_GAME_KEY = 'upzone_game_id';
const LAST_KEY = 'upzone_last_game_id';
const readLast = () => { try { return localStorage.getItem(LAST_KEY) || ''; } catch { return ''; } };
export const GAME_ID_RE = /^[\p{L}\p{N}_.#@:\- ]{3,40}$/u;
export const durLabel = (d) => (d % 30 === 0 && d >= 30 ? `${d / 30} ${d === 30 ? 'mês' : 'meses'}` : `${d} dias`);
// Nome da opção definido no painel (ex.: "Mensal"); sem nome, mostra a duração.
export const optName = (o) => (o.option_label && o.option_label.trim()) || durLabel(o.duration_days);

// Cupom, ID do jogo, resumo e confirmação de um pedido VIP. Todos os valores finais vêm do servidor (/shop/quote e /shop/orders).
export default function VipCheckout({ plan, quantity }) {
  const nav = useNavigate();
  const { status, cart, clearCart } = useCustomer();
  const [coupon, setCoupon] = useState('');
  const [applied, setApplied] = useState('');
  const [quote, setQuote] = useState(null);
  const [gameId, setGameId] = useState('');
  const [lastId] = useState(readLast);
  const [confirmed, setConfirmed] = useState(false); // a pessoa conferiu o ID deste pedido
  useEffect(() => { try { localStorage.removeItem(OLD_GAME_KEY); } catch { /* sem storage */ } }, []);
  const changeGame = (v) => { setGameId(v); setConfirmed(false); };
  const q = useAction();
  const o = useAction();
  const keyRef = useRef({ sig: '', key: '' });
  const logged = status === 'in';
  const [couponOpen, setCouponOpen] = useState(false);

  const requote = (code) => q.run(async () => {
    const r = await post('/shop/quote', { vip: { plan_id: plan.id, quantity }, coupon: code || undefined });
    setQuote(r); setApplied(code || '');
    return r;
  });
  // Recalcula quando o plano/quantidade mudam; se o cupom aplicado deixou de valer, segue sem ele e avisa.
  useEffect(() => {
    if (!logged) return;
    (async () => {
      const r = await requote(applied);
      if (!r && applied) { setApplied(''); setCoupon(''); await requote(''); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan.id, quantity, logged]);

  // O campo é decidido SÓ pelo plano (dado estável da lista de planos). Antes, a resposta da cotação trocava esse valor
  // alguns instantes depois de o campo aparecer e ele sumia antes de dar tempo de digitar.
  const needsGame = plan.requires_game_id !== 0 && plan.requires_game_id !== false;
  const gameOk = !needsGame || GAME_ID_RE.test(gameId.trim().replace(/\s+/g, ' '));
  const canFinish = !needsGame || (gameOk && confirmed);
  const subtotal = plan.price_cents * quantity;
  // Só mostra a cotação do servidor se ela for do plano e da quantidade atuais (sem apagar o formulário enquanto recalcula).
  const cur = quote && quote.items?.[0]?.vip_plan_id === plan.id && quote.items[0].quantity === quantity ? quote : null;

  const apply = async () => {
    if (!coupon.trim()) { if (applied) await requote(''); return; }
    const r = await requote(coupon.trim().toUpperCase());
    if (r) q.setMsg({ ok: true, msg: `Cupom ${r.coupon} aplicado.` });
  };
  const finish = async () => {
    if (needsGame && !gameOk) return o.setMsg({ ok: false, msg: 'Informe o ID do jogo (3 a 40 caracteres: letras, números e . _ - # @ :).' });
    if (needsGame && !confirmed) return o.setMsg({ ok: false, msg: 'Confirme que o ID do jogo acima está correto.' });
    const sig = [plan.id, quantity, applied, gameId.trim()].join('|');
    if (keyRef.current.sig !== sig) keyRef.current = { sig, key: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random() };
    const r = await o.run(() => post('/shop/orders', { vip: { plan_id: plan.id, quantity }, coupon: applied || undefined, game_id: needsGame ? gameId.trim() : undefined, idempotency_key: keyRef.current.key }));
    if (r?.order) {
      try { if (needsGame) localStorage.setItem(LAST_KEY, gameId.trim()); } catch { /* sem storage */ }
      if (cart.some((i) => i.vip_plan_id)) clearCart();
      nav(`/conta/pedidos/${r.order.code}`);
    }
  };

  return (
    <div className="space-y-3">
      {needsGame && (
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold text-silver-200">ID do jogo</span>
          <input id="upzone-game-id" name="game_id" type="text" inputMode="text" enterKeyHint="done" autoCapitalize="off" autoCorrect="off" spellCheck={false} className={inputCls} value={gameId} onChange={(e) => changeGame(e.target.value)} maxLength={40} placeholder="Seu ID no jogo" autoComplete="off" aria-invalid={gameId !== '' && !gameOk} />
          <span className="mt-1 block text-xs text-silver-400">Usamos este ID para ativar o VIP na conta certa. Digite o ID deste pedido e confira antes de confirmar.</span>
        </label>
      )}
      {needsGame && lastId && lastId !== gameId.trim() && (
        <button type="button" onClick={() => changeGame(lastId)} className="tap w-full rounded-xl border border-dashed border-brand-400/40 px-4 py-2.5 text-left text-sm text-silver-200 transition hover:border-brand-400 hover:bg-brand-500/10">
          Usar o ID da compra anterior: <span className="break-all font-bold text-white">{lastId}</span>
        </button>
      )}
      {needsGame && (
        <div className={`rounded-xl border p-4 ${gameOk && gameId.trim() ? 'border-brand-400/50 bg-brand-500/10' : 'border-amber-400/40 bg-amber-400/5'}`} aria-live="polite">
          <p className="text-xs font-semibold uppercase tracking-wide text-silver-300">ID que será usado neste pedido</p>
          <p className="mt-1 break-all text-lg font-bold text-white">{gameId.trim() || 'Nenhum ID informado'}</p>
          <label className="mt-3 flex cursor-pointer items-start gap-3 text-sm text-silver-200">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-500" checked={confirmed} disabled={!gameOk || !gameId.trim()} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>Conferi: este é o ID da conta onde o VIP deve ser ativado.</span>
          </label>
        </div>
      )}
      <div className={`vip-coupon rounded-xl border bg-ink-900/70 transition-colors ${cur?.coupon ? 'border-emerald-400/50' : 'border-silver-400/20'}`}>
        <button type="button" className="tap flex w-full items-center gap-2.5 px-4 py-3 text-left" aria-expanded={couponOpen} aria-controls="vip-coupon-panel" onClick={() => setCouponOpen((v) => !v)}>
          <Tag className={`h-5 w-5 shrink-0 ${cur?.coupon ? 'text-emerald-300' : 'text-brand-300'}`} aria-hidden="true" />
          <span className="min-w-0 flex-1 text-base font-bold text-white">{cur?.coupon ? <>Cupom <span className="text-emerald-300">{cur.coupon}</span> aplicado</> : 'Tem um cupom?'}</span>
          <ChevronDown className={`h-5 w-5 shrink-0 text-silver-300 transition-transform duration-300 ${couponOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        <div id="vip-coupon-panel" className="vip-collapse" data-open={couponOpen}>
          <div className="min-h-0">
            <div className="space-y-2 px-4 pb-4">
              {logged ? (
                <>
                  <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); apply(); }}>
                    <input className={inputCls} value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="Digite o código" aria-label="Código do cupom" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={40} />
                    <Btn type="submit" variant="ghost" busy={q.busy}>Aplicar</Btn>
                  </form>
                  {cur?.coupon && <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-silver-300 hover:text-white" onClick={async () => { setCoupon(''); q.setMsg(null); await requote(''); }}><X className="h-3.5 w-3.5" aria-hidden="true" />Remover cupom</button>}
                  <Msg m={q.msg} />
                </>
              ) : <p className="text-sm text-silver-300"><Link to="/conta/entrar?voltar=/carrinho" className="font-semibold text-brand-300 underline">Entre na sua conta</Link> para aplicar um cupom e ver o desconto antes de confirmar.</p>}
            </div>
          </div>
        </div>
      </div>
      <dl className="space-y-1 rounded-xl border border-silver-400/15 bg-ink-950/60 p-4 text-sm text-silver-300">
        <p className="mb-1 text-sm font-bold text-white">Resumo do pedido</p>
        <div className="flex justify-between"><dt>{plan.name}</dt><dd className="text-silver-100">{quantity > 1 ? `${quantity} × ` : ''}{optName(plan)}</dd></div>
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{brl(cur ? cur.subtotal_cents : subtotal)}</dd></div>
        {cur?.discount_cents > 0 && <div className="vip-discount flex justify-between text-emerald-300"><dt className="inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" aria-hidden="true" />Desconto ({cur.coupon})</dt><dd>− {brl(cur.discount_cents)}</dd></div>}
        <div className="flex justify-between border-t border-silver-400/10 pt-2 text-base font-bold text-white"><dt>Total</dt><dd key={cur ? cur.total_cents : subtotal} className="pop">{brl(cur ? cur.total_cents : subtotal)}</dd></div>
        {needsGame && gameId.trim() && gameOk && <div className="flex justify-between pt-1 text-xs"><dt>ID do jogo</dt><dd className="break-all text-silver-100">{gameId.trim()}</dd></div>}
      </dl>
      {logged
        ? <button type="button" disabled={o.busy || !canFinish} onClick={finish} className="btn-buy py-3 text-base"><Lock className="h-4 w-4" />{o.busy ? 'Enviando...' : 'Confirmar pedido'}</button>
        : <Link to="/conta/entrar?voltar=/carrinho" className="btn-buy py-3 text-base">Entrar para finalizar</Link>}
      <Msg m={o.msg} />
      <p className="text-xs text-silver-400">Depois do pedido você recebe as instruções de pagamento. O VIP é ativado quando a equipe aprovar o pagamento.</p>
    </div>
  );
}
