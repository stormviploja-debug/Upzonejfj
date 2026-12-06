import PageHero from '../components/ui/PageHero.jsx';
import ProductCard from '../components/cards/ProductCard.jsx';
import { useContent } from '../context/ContentContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';

export default function Store() {
  usePageTitle('Loja');
  const { content } = useContent();
  const s = content.settings;

  return (
    <>
      <PageHero title="Loja VIP" subtitle="Apoie a UPZONE e receba benefícios exclusivos." />

      <section className="container-page py-14">
        {content.products.length === 0 ? (
          <p className="panel p-8 text-center text-silver-300">Nenhum produto disponível no momento. Volte em breve.</p>
        ) : (
          <div className="grid gap-6 pt-3 md:grid-cols-2 lg:grid-cols-3">
            {content.products.map((p) => <ProductCard key={p.id} product={p} fallbackUrl={s.discordUrl} />)}
          </div>
        )}
        {s.storeNote && <p className="mt-8 max-w-2xl text-sm text-silver-400">{s.storeNote}</p>}
      </section>

      {s.storeSteps?.length > 0 && (
        <section className="container-page pb-8" aria-labelledby="como-comprar">
          <h2 id="como-comprar" className="text-2xl font-bold">Como comprar</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-3">
            {s.storeSteps.map((step, i) => (
              <li key={step} className="panel flex gap-4 p-5">
                <span className="font-display text-2xl font-bold text-brand-400">{i + 1}</span>
                <span className="text-silver-200">{step}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
