import { Check, Crown } from 'lucide-react';
import Button from '../ui/Button.jsx';
import SmartImage from '../ui/SmartImage.jsx';

export default function ProductCard({ product, fallbackUrl }) {
  const available = product.available !== false;
  const link = product.buyUrl || fallbackUrl;
  const label = product.buyUrl ? 'Comprar' : 'Comprar pelo Discord';

  return (
    <article
      className={`panel relative flex flex-col p-6 ${
        product.featured ? 'border-brand-400/60 shadow-neon-lg' : ''
      }`}
    >
      {product.featured && (
        <span className="absolute -top-3 left-6 rounded bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white">
          Mais escolhido
        </span>
      )}

      {product.image && <SmartImage src={product.image} alt={product.name} className="mb-5 rounded" ratio="aspect-[16/9]" />}

      <div className="flex items-center gap-2 text-brand-300">
        <Crown className="h-5 w-5" aria-hidden="true" />
        <h3 className="text-xl font-bold">{product.name}</h3>
      </div>

      <p className="mt-4 flex items-baseline gap-2">
        <span className="font-display text-4xl font-bold text-silver-100">{product.price}</span>
        {product.period && <span className="text-sm text-silver-400">{product.period}</span>}
      </p>

      {product.description && <p className="mt-3 text-sm text-silver-300">{product.description}</p>}

      <ul className="mt-5 flex-1 space-y-2.5 text-sm">
        {(product.perks || []).map((perk) => (
          <li key={perk} className="flex items-start gap-2.5 text-silver-200">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" aria-hidden="true" />
            {perk}
          </li>
        ))}
      </ul>

      <div className="mt-6">
        {available ? (
          <Button href={link} variant={product.featured ? 'primary' : 'ghost'} className="w-full">
            {label}
          </Button>
        ) : (
          <Button variant="ghost" className="w-full" disabled>Indisponível</Button>
        )}
      </div>
    </article>
  );
}
