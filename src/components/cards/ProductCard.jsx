import { Check, Crown, ShoppingCart } from 'lucide-react';
import SmartImage from '../ui/SmartImage.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { Link } from 'react-router-dom';
export default function ProductCard({ product }) {
  const available = product.available !== false; const { add, items } = useCart();
  const quantity = items.find((item) => item.productId === String(product.id))?.quantity || 0;
  return <article className={`panel relative flex flex-col p-6 transition duration-300 hover:-translate-y-1 ${product.featured ? 'border-brand-400/60 shadow-neon-lg' : 'hover:border-brand-400/30'}`}>
    {product.featured && <span className="absolute -top-3 left-6 rounded bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white">Mais escolhido</span>}
    {product.image && <SmartImage src={product.image} alt={product.name} className="mb-5 rounded" ratio="aspect-[16/9]"/>}
    <div className="flex items-center gap-2 text-brand-300"><Crown className="h-5 w-5"/><h3 className="text-xl font-bold">{product.name}</h3></div>
    <p className="mt-4 flex items-baseline gap-2"><span className="font-display text-4xl font-bold text-silver-100">{product.price}</span>{product.period&&<span className="text-sm text-silver-400">{product.period}</span>}</p>
    {product.description&&<p className="mt-3 text-sm text-silver-300">{product.description}</p>}
    <ul className="mt-5 flex-1 space-y-2.5 text-sm">{(product.perks||[]).map((perk)=><li key={perk} className="flex items-start gap-2.5 text-silver-200"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-400"/>{perk}</li>)}</ul>
    <div className="mt-6">{available?<><button onClick={()=>add(product)} className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 py-3 font-bold text-white shadow-neon transition hover:bg-brand-500"><ShoppingCart className="h-4 w-4"/>{quantity?'Adicionar mais':'Adicionar ao carrinho'}</button>{quantity>0&&<Link to="/checkout" className="mt-3 block text-center text-xs font-semibold text-brand-200">{quantity} no carrinho · Finalizar</Link>}{product.buyUrl&&<a href={product.buyUrl} target="_blank" rel="noreferrer" className="mt-3 block text-center text-xs text-silver-500 hover:text-silver-200">Link externo de compra (legado)</a>}</>:<button disabled className="w-full rounded-lg border border-white/10 px-4 py-3 text-sm text-silver-500">Indisponível</button>}</div>
  </article>;
}
