import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, BadgeCheck, Minus, Plus, ShoppingBag, Trash2, UploadCloud } from 'lucide-react';
import { useCart } from '../context/CartContext.jsx';
import { useCustomer } from '../context/CustomerContext.jsx';
import { useContent } from '../context/ContentContext.jsx';
import { createOrder, uploadOrderProof, validateCoupon } from '../lib/api.js';
import usePageTitle from '../lib/usePageTitle.js';
const centsFor = (p) => (p.priceAmount !== undefined && p.priceAmount !== null && String(p.priceAmount).trim() !== '' && Number.isFinite(Number(p.priceAmount))) ? Math.round(Number(p.priceAmount) * 100) : Number.isInteger(p.priceCents) ? p.priceCents : (() => { const m = String(p.price || '').replace(/\s/g,'').match(/(?:R\$)?([0-9.]+),([0-9]{2})/i); return m ? Math.round(Number(m[1].replace(/\./g,''))*100+Number(m[2])) : null; })();
const brl = (n) => (n/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export default function Checkout() {
  usePageTitle('Finalizar compra'); const navigate = useNavigate(); const location = useLocation(); const [params] = useSearchParams(); const { content } = useContent(); const { items, setQuantity, remove, clear, add } = useCart(); const customerState = useCustomer();
  const [coupon, setCoupon] = useState(''); const [discount, setDiscount] = useState(0); const [notice, setNotice] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [order, setOrder] = useState(null); const [proof, setProof] = useState(null);
  const products = content.products.filter((p) => p.available !== false);
  const cart = useMemo(() => items.map((item) => ({ ...item, product: products.find((p) => String(p.id) === item.productId) })).filter((item) => item.product), [items, content.products]);
  const selectedId = params.get('produto');
  const subtotal = cart.reduce((sum, item) => sum + (centsFor(item.product) || 0) * item.quantity, 0);
  const total = Math.max(0, subtotal - discount);
  useEffect(() => { if (selectedId && !items.some((item) => item.productId === selectedId)) { const product = products.find((item) => String(item.id) === selectedId); if (product) add(product); } }, [selectedId, items, products, add]);
  const applyCoupon = async () => { try { const r = await validateCoupon(coupon, subtotal); setDiscount(r.discountCents); setNotice(`Cupom aplicado: desconto de ${brl(r.discountCents)}.`); setError(''); } catch (e) { setDiscount(0); setNotice(''); setError(e.message); } };
  const placeOrder = async () => {
    if (customerState.status !== 'in') { navigate(`/entrar?redirect=${encodeURIComponent(location.pathname + location.search)}`); return; }
    if (!cart.length) return; setBusy(true); setError('');
    try {
      const r = await createOrder({ items: cart.map((item) => ({ productId: item.productId, quantity: item.quantity })), coupon: coupon || undefined, discordToken: params.get('discordToken') || undefined });
      setOrder(r.order); clear(); setNotice(content.settings.paymentInstructions || 'O pagamento é manual. Envie o comprovante para que a equipe aprove seu pedido.');
      customerState.refresh();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  };
  const sendProof = async (e) => { e.preventDefault(); if (!proof || !order) return; setBusy(true); setError(''); try { await uploadOrderProof(order.id, proof); setNotice('Comprovante enviado! O pedido está aguardando análise.'); setProof(null); customerState.refresh(); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  return <section className="container-page py-10 sm:py-14">
    <Link to="/loja" className="inline-flex items-center gap-2 text-sm text-silver-400 hover:text-white"><ArrowLeft className="h-4 w-4"/> Voltar à loja</Link>
    <div className="mt-5 grid gap-7 lg:grid-cols-[1.2fr_.8fr]">
      <div><p className="text-xs font-bold uppercase tracking-[.2em] text-brand-300">Checkout seguro</p><h1 className="mt-2 text-3xl font-bold">{order ? 'Pedido criado' : 'Seu carrinho'}</h1>
      {order ? <div className="panel mt-6 p-6"><BadgeCheck className="h-10 w-10 text-emerald-300"/><h2 className="mt-3 text-xl font-bold">Pedido #{order.id.slice(0,8)}</h2><p className="mt-2 text-silver-300">Total: <strong>{brl(order.total_cents)}</strong>. Status: aguardando pagamento.</p><p className="mt-4 whitespace-pre-wrap text-sm text-silver-300">{notice}</p><form onSubmit={sendProof} className="mt-6 space-y-3"><label className="block text-sm font-semibold">Comprovante (JPG, PNG, WEBP ou PDF, até 5 MB)<input className="form-control mt-2" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setProof(e.target.files?.[0] || null)} required/></label><button disabled={!proof || busy} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-3 font-bold text-white disabled:opacity-50"><UploadCloud className="h-4 w-4"/> Enviar comprovante</button></form><p className="mt-4 text-xs text-silver-500">O envio só fica disponível quando o Cloudflare R2 estiver vinculado.</p><Link to="/conta" className="mt-5 inline-block text-sm text-brand-300">Acompanhar pedido na minha conta</Link></div> : <div className="mt-6 space-y-3">{cart.length === 0 ? <div className="panel p-8 text-center"><ShoppingBag className="mx-auto h-10 w-10 text-silver-500"/><p className="mt-3 text-silver-300">Seu carrinho está vazio.</p><Link to="/loja" className="mt-4 inline-block text-brand-300">Explorar a loja</Link></div> : cart.map((item) => <div key={item.productId} className="panel flex flex-wrap items-center gap-4 p-4"><div className="min-w-0 flex-1"><h3 className="font-bold">{item.product.name}</h3><p className="text-sm text-silver-400">{item.product.price}</p></div><div className="flex items-center gap-2"><button aria-label="Diminuir quantidade" className="rounded border border-white/10 p-2" onClick={() => setQuantity(item.productId,item.quantity-1)}><Minus className="h-3 w-3"/></button><span className="min-w-5 text-center">{item.quantity}</span><button aria-label="Aumentar quantidade" className="rounded border border-white/10 p-2" onClick={() => setQuantity(item.productId,item.quantity+1)}><Plus className="h-3 w-3"/></button><button aria-label="Remover produto" className="ml-2 text-red-300" onClick={() => remove(item.productId)}><Trash2 className="h-4 w-4"/></button></div></div>)}</div>}
      </div>
      {!order && <aside className="panel h-fit p-6"><h2 className="text-xl font-bold">Resumo do pedido</h2><div className="mt-5 flex justify-between text-sm text-silver-300"><span>Subtotal</span><strong>{brl(subtotal)}</strong></div><div className="mt-2 flex justify-between text-sm text-silver-300"><span>Desconto</span><strong>- {brl(discount)}</strong></div><div className="my-5 h-px bg-white/10"/><div className="flex justify-between text-lg font-bold"><span>Total</span><span>{brl(total)}</span></div><div className="mt-5 flex gap-2"><input className="form-control min-w-0" placeholder="Cupom" value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())}/><button onClick={applyCoupon} disabled={!coupon || !subtotal} className="rounded-lg border border-brand-400/40 px-3 text-sm font-semibold text-brand-200">Aplicar</button></div>{notice && <p className="mt-3 text-sm text-emerald-200">{notice}</p>}{error && <p className="mt-3 text-sm text-red-200">{error}</p>}<button onClick={placeOrder} disabled={!cart.length || busy} className="mt-5 w-full rounded-lg bg-brand-600 px-4 py-3.5 font-bold text-white hover:bg-brand-500 disabled:opacity-50">{busy ? 'Processando...' : customerState.status === 'in' ? 'Criar pedido manual' : 'Entrar para finalizar'}</button><p className="mt-4 text-xs leading-relaxed text-silver-500">A confirmação do pagamento é feita pela equipe após conferência do comprovante. Nenhuma cobrança automática é realizada.</p></aside>}
    </div>
  </section>;
}
