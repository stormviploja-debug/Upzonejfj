import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Crown, Lock, Minus, Package, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import SmartImage from '../../components/ui/SmartImage.jsx';
import { Async, Btn, Card, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import VipCheckout, { optName } from '../../components/shop/VipCheckout.jsx';
import useAsync from '../../lib/useAsync.js';
import { useCustomer } from '../../context/CustomerContext.jsx';
import usePageTitle from '../../lib/usePageTitle.js';
import { get, post } from '../../lib/api.js';
import { brl } from '../../lib/money.js';

// ---------- visual do carrinho (só apresentação: não mexe em dados, preços ou pedidos) ----------
// Cabeçalho com título e subtotal. O valor aqui é só um resumo; o total final com cupom continua vindo do servidor.
function CartHeader({ count, cents }) {
  return (
    <header className="relative overflow-hidden rounded-[1.75rem] border border-brand-400/25 bg-gradient-to-br from-brand-900/50 via-ink-800/80 to-ink-900 p-5 sm:p-7">
      <span aria-hidden="true" className="pointer-events-none absolute -right-14 -top-20 h-52 w-52 rounded-full bg-brand-500/20 blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 flex-1 basis-[11rem]">
          <h1 className="font-display text-3xl font-extrabold leading-tight text-white sm:text-5xl">Meu carrinho</h1>
          <p className="mt-2 text-sm text-silver-300 sm:text-base">Confira os itens, o valor e os dados de entrega.</p>
        </div>
        <div className="flex shrink-0 items-center gap-3 rounded-2xl border border-silver-400/15 bg-ink-950/50 px-4 py-3 backdrop-blur" aria-live="polite">
          <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-amber-300/35 bg-ink-950/60 text-amber-200 shadow-[0_0_22px_rgba(251,191,36,0.12)]"><ShoppingBag className="h-5 w-5" /></span>
          <div>
            <p className="text-xs text-silver-400 sm:text-sm">Subtotal · {count} {count === 1 ? 'item' : 'itens'}</p>
            <p className="font-display text-2xl font-extrabold leading-tight text-white sm:text-3xl">{cents == null ? '—' : brl(cents)}</p>
          </div>
        </div>
      </div>
    </header>
  );
}

// Painel "Seus produtos": título, contador, atalho para continuar comprando e o conteúdo (itens ou estado vazio).
function CartPanel({ count, continueTo, children }) {
  return (
    <section aria-labelledby="cart-products" className="rounded-[1.75rem] border border-silver-400/15 bg-ink-800/60 p-4 sm:p-7">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 id="cart-products" className="font-display text-2xl font-extrabold text-white">Seus produtos</h2>
        <span className="grid h-8 min-w-8 place-items-center rounded-lg border border-brand-400/40 bg-brand-500/10 px-2 font-display text-sm font-bold text-brand-300">{count}</span>
        <Link to={continueTo} className="tap inline-flex w-full items-center gap-2 text-sm font-semibold text-brand-300 transition hover:text-white sm:ml-auto sm:w-auto">Continuar comprando<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
      </div>
      <div className="mt-4 border-t border-brand-400/15 pt-5">{children}</div>
    </section>
  );
}

function EmptyCart() {
  return (
    <div className="grid justify-items-center gap-3 py-8 text-center sm:py-12">
      <span aria-hidden="true" className="grid h-20 w-20 place-items-center rounded-3xl border border-brand-400/30 bg-brand-500/10 text-brand-300 shadow-neon"><Package className="h-9 w-9" /></span>
      <h3 className="mt-2 font-display text-2xl font-extrabold text-white">Seu carrinho está vazio</h3>
      <p className="max-w-xs text-sm text-silver-300 sm:text-base">Explore a vitrine e encontre seu próximo upgrade.</p>
      <Link to="/loja/catalogo" className="btn-buy mt-3 !w-auto px-6 py-3 text-base">Explorar produtos<ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
    </div>
  );
}

const rowCls = 'fade-in flex items-center gap-3 rounded-2xl border border-silver-400/10 bg-ink-900/60 p-3 sm:gap-4 sm:p-4';

export default function Cart() {
  const { cart } = useCustomer();
  const vip = cart.find((i) => i.vip_plan_id);
  return vip ? <VipCart line={vip} /> : <ProductCart />;
}

// Carrinho com um plano VIP: a duração foi escolhida ao adicionar; preço, cupom e ID do jogo são validados no servidor.
function VipCart({ line }) {
  usePageTitle('Carrinho');
  const { clearCart, setVipQty } = useCustomer();
  const state = useAsync(() => get('/vip/plans'), []);
  const current = state.data?.plans?.find((p) => p.id === line.vip_plan_id) || null;
  return (
    <>
      <section className="container-page space-y-5 py-6 sm:py-10">
        <CartHeader count={line.quantity} cents={current ? current.price_cents * line.quantity : null} />
        <Async state={state}>{(d) => {
          const plan = d.plans.find((p) => p.id === line.vip_plan_id);
          if (!plan) return (<Card className="space-y-3"><p className="text-sm text-silver-300">Este plano VIP não está mais disponível.</p><Btn onClick={clearCart}>Esvaziar carrinho</Btn></Card>);
          return (
            <div className="grid gap-5 lg:grid-cols-[1fr_380px]">
              <CartPanel count={line.quantity} continueTo="/vip">
              <div className={`${rowCls} !items-center`}>
                {plan.image_url ? <SmartImage src={plan.image_url} alt={plan.name} ratio="aspect-square" className="!w-20 shrink-0 rounded-lg" /> : <span className="grid h-20 w-20 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-brand-600/40 to-amber-400/20 text-amber-300"><Crown className="h-9 w-9" /></span>}
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg font-bold text-white">{plan.name}</p>
                  <p className="text-sm text-silver-400">{optName(plan)} · {brl(plan.price_cents)} por período</p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="inline-flex items-center rounded-lg border border-silver-400/20 bg-ink-900">
                      <button type="button" className="tap grid w-10 place-items-center" aria-label="Diminuir" onClick={() => setVipQty(line.quantity - 1)}><Minus className="h-4 w-4" /></button>
                      <span className="w-8 text-center text-sm font-semibold">{line.quantity}</span>
                      <button type="button" className="tap grid w-10 place-items-center disabled:opacity-40" aria-label="Aumentar" disabled={line.quantity >= 12} onClick={() => setVipQty(line.quantity + 1)}><Plus className="h-4 w-4" /></button>
                    </div>
                    <button type="button" className="tap grid w-10 place-items-center text-red-300 hover:text-red-200" aria-label="Remover" onClick={clearCart}><Trash2 className="h-4 w-4" /></button>
                  </div>
                </div>
                <p className="shrink-0 self-start font-display text-lg font-bold text-white">{brl(plan.price_cents * line.quantity)}</p>
              </div>
              </CartPanel>
              <Card className="h-fit space-y-4 !rounded-3xl !border-brand-400/30 lg:sticky lg:top-24">
                <h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingBag className="h-5 w-5 text-brand-400" />Finalizar compra</h2>
                <VipCheckout plan={plan} quantity={line.quantity} />
              </Card>
            </div>
          );
        }}</Async>
      </section>
    </>
  );
}

function ProductCart() {
  usePageTitle('Carrinho');
  const nav = useNavigate();
  const { cart, setQty, clearCart, status } = useCustomer();
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState(null);
  const [key] = useState(() => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()));
  const q = useAction();
  const o = useAction();
  const [prices, setPrices] = useState({});

  useEffect(() => { // nomes e estoque vêm do servidor (o carrinho local guarda só id/quantidade)
    get('/shop/products').then((r) => setPrices(Object.fromEntries(r.products.map((p) => [p.id, p])))).catch(() => {});
  }, []);

  const calc = () => q.run(async () => setQuote(await post('/shop/quote', { items: cart, coupon: coupon || undefined })));
  useEffect(() => { setQuote(null); }, [cart]);

  const finish = async () => {
    const r = await o.run(() => post('/shop/orders', { items: cart, coupon: coupon || undefined, idempotency_key: key }));
    if (r?.order) { clearCart(); nav(`/conta/pedidos/${r.order.code}`); }
  };

  const count = cart.reduce((n, i) => n + i.quantity, 0);
  const subtotal = cart.length === 0 ? 0 : cart.every((i) => prices[i.product_id]) ? cart.reduce((n, i) => n + prices[i.product_id].price_cents * i.quantity, 0) : null;
  if (!cart.length) return (<section className="container-page space-y-5 py-6 sm:py-10"><CartHeader count={0} cents={0} /><CartPanel count={0} continueTo="/loja/catalogo"><EmptyCart /></CartPanel></section>);
  return (
    <>
      <section className="container-page space-y-5 py-6 sm:py-10">
        <CartHeader count={count} cents={subtotal} />
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <CartPanel count={count} continueTo="/loja/catalogo">
        <div className="space-y-3">
          {cart.map((i) => { const p = prices[i.product_id]; return (
            <div key={i.product_id} className={rowCls}>
              <Link to={p ? `/loja/produto/${p.slug}` : '/loja/catalogo'} className="w-20 shrink-0 overflow-hidden rounded-lg sm:w-24"><SmartImage src={p?.image_url} alt={p?.name || ''} ratio="aspect-square" /></Link>
              <div className="min-w-0 flex-1">
                <p className="line-clamp-2 font-semibold leading-snug text-silver-100">{p?.name || `Produto #${i.product_id}`}</p>
                <p className="text-sm text-silver-400">{p ? brl(p.price_cents) : '—'} cada</p>
                <div className="mt-2 flex items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-silver-400/20 bg-ink-900">
                    <button type="button" className="tap grid w-10 place-items-center" aria-label="Diminuir" onClick={() => setQty(i.product_id, i.quantity - 1)}><Minus className="h-4 w-4" /></button>
                    <span className="w-8 text-center text-sm font-semibold">{i.quantity}</span>
                    <button type="button" className="tap grid w-10 place-items-center" aria-label="Aumentar" onClick={() => setQty(i.product_id, i.quantity + 1)}><Plus className="h-4 w-4" /></button>
                  </div>
                  <button type="button" className="tap grid w-10 place-items-center text-red-300 hover:text-red-200" aria-label="Remover" onClick={() => setQty(i.product_id, 0)}><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <p className="shrink-0 self-start font-display text-lg font-bold text-white">{p ? brl(p.price_cents * i.quantity) : ''}</p>
            </div>); })}
        </div>
        </CartPanel>
        <Card className="h-fit space-y-4 !rounded-3xl !border-brand-400/30 lg:sticky lg:top-24">
          <h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingBag className="h-5 w-5 text-brand-400" />Resumo do pedido</h2>
          <Label text="Cupom"><div className="flex gap-2"><input className={inputCls} value={coupon} onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setQuote(null); }} placeholder="CÓDIGO" /><Btn variant="ghost" busy={q.busy} onClick={calc}>Aplicar</Btn></div></Label>
          <Msg m={q.msg} />
          {quote && (<dl className="space-y-1 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{brl(quote.subtotal_cents)}</dd></div>{quote.discount_cents > 0 && <div className="flex justify-between text-emerald-300"><dt>Desconto ({quote.coupon})</dt><dd>− {brl(quote.discount_cents)}</dd></div>}<div className="flex justify-between border-t border-silver-400/10 pt-2 text-base font-bold text-white"><dt>Total</dt><dd>{brl(quote.total_cents)}</dd></div></dl>)}
          {!quote && <p className="text-xs text-silver-400">Clique em Aplicar para calcular o total com o servidor.</p>}
          {status === 'in' ? <button type="button" disabled={o.busy} onClick={finish} className="btn-buy py-3 text-base"><Lock className="h-4 w-4" />{o.busy ? 'Enviando...' : 'Finalizar pedido'}</button> : <Link to="/conta/entrar?voltar=/carrinho" className="btn-buy py-3 text-base">Entrar para finalizar</Link>}
          <Msg m={o.msg} />
          <p className="text-xs text-silver-400">Depois do pedido você receberá as instruções de pagamento e poderá enviar o comprovante.</p>
        </Card>
        </div>
      </section>
    </>
  );
}
