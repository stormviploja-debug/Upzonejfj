import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Crown, Lock, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import PageHero from '../../components/ui/PageHero.jsx';
import SmartImage from '../../components/ui/SmartImage.jsx';
import { Async, Btn, Card, Empty, Label, Msg, inputCls, useAction } from '../../components/kit/Kit.jsx';
import VipCheckout, { optName } from '../../components/shop/VipCheckout.jsx';
import useAsync from '../../lib/useAsync.js';
import { useCustomer } from '../../context/CustomerContext.jsx';
import usePageTitle from '../../lib/usePageTitle.js';
import { get, post } from '../../lib/api.js';
import { brl } from '../../lib/money.js';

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
  return (
    <>
      <PageHero title="Carrinho" subtitle="Revise seu plano VIP e finalize o pedido." />
      <section className="container-page py-10">
        <Async state={state}>{(d) => {
          const plan = d.plans.find((p) => p.id === line.vip_plan_id);
          if (!plan) return (<Card className="space-y-3"><p className="text-sm text-silver-300">Este plano VIP não está mais disponível.</p><Btn onClick={clearCart}>Esvaziar carrinho</Btn></Card>);
          return (
            <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
              <Card className="fade-in flex h-fit items-center gap-4 !p-4">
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
              </Card>
              <Card className="h-fit space-y-4 !border-brand-400/30 lg:sticky lg:top-24">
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

  if (!cart.length) return (<><PageHero title="Carrinho" /><section className="container-page py-10"><Empty>Seu carrinho está vazio. <Link className="text-brand-300 underline" to="/loja/catalogo">Ver catálogo</Link></Empty></section></>);
  return (
    <>
      <PageHero title="Carrinho" subtitle="Revise seus itens e finalize o pedido." />
      <section className="container-page grid gap-6 py-10 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          {cart.map((i) => { const p = prices[i.product_id]; return (
            <Card key={i.product_id} className="fade-in flex items-center gap-3 !p-3 sm:gap-4 sm:!p-4">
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
            </Card>); })}
        </div>
        <Card className="h-fit space-y-4 !border-brand-400/30 lg:sticky lg:top-24">
          <h2 className="flex items-center gap-2 text-lg font-bold"><ShoppingBag className="h-5 w-5 text-brand-400" />Resumo do pedido</h2>
          <Label text="Cupom"><div className="flex gap-2"><input className={inputCls} value={coupon} onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setQuote(null); }} placeholder="CÓDIGO" /><Btn variant="ghost" busy={q.busy} onClick={calc}>Aplicar</Btn></div></Label>
          <Msg m={q.msg} />
          {quote && (<dl className="space-y-1 text-sm"><div className="flex justify-between"><dt>Subtotal</dt><dd>{brl(quote.subtotal_cents)}</dd></div>{quote.discount_cents > 0 && <div className="flex justify-between text-emerald-300"><dt>Desconto ({quote.coupon})</dt><dd>− {brl(quote.discount_cents)}</dd></div>}<div className="flex justify-between border-t border-silver-400/10 pt-2 text-base font-bold text-white"><dt>Total</dt><dd>{brl(quote.total_cents)}</dd></div></dl>)}
          {!quote && <p className="text-xs text-silver-400">Clique em Aplicar para calcular o total com o servidor.</p>}
          {status === 'in' ? <button type="button" disabled={o.busy} onClick={finish} className="btn-buy py-3 text-base"><Lock className="h-4 w-4" />{o.busy ? 'Enviando...' : 'Finalizar pedido'}</button> : <Link to="/conta/entrar?voltar=/carrinho" className="btn-buy py-3 text-base">Entrar para finalizar</Link>}
          <Msg m={o.msg} />
          <p className="text-xs text-silver-400">Depois do pedido você receberá as instruções de pagamento e poderá enviar o comprovante.</p>
        </Card>
      </section>
    </>
  );
}
