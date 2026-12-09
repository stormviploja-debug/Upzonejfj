import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FileText, RotateCcw, ScrollText, ShoppingBag } from 'lucide-react';
import PageHero from '../components/ui/PageHero.jsx';
import usePageTitle from '../lib/usePageTitle.js';
import usePublicSettings, { refreshPublicSettings } from '../lib/publicSettings.js';

// Os três textos vêm das configurações públicas (D1) e são editados em Painel → Termos.
const DOCS = [
  { id: 'compra', label: 'Termos de Compra', key: 'terms_purchase', icon: ShoppingBag },
  { id: 'reembolso', label: 'Política de Reembolso', key: 'terms_refund', icon: RotateCcw },
  { id: 'uso', label: 'Termos de Uso', key: 'terms', icon: ScrollText },
];

export default function Termos() {
  usePageTitle('Termos');
  const s = usePublicSettings();
  const [params, setParams] = useSearchParams();
  const doc = DOCS.find((d) => d.id === params.get('doc'));
  useEffect(() => { refreshPublicSettings(); }, []); // sempre mostra o texto mais recente salvo no painel
  const text = doc ? (s[doc.key] || '').trim() : '';

  return (
    <>
      <PageHero title="Termos" subtitle="Escolha o documento que você quer ler." />
      <section className="container-page max-w-3xl space-y-6 py-10">
        <div className="grid gap-3 sm:grid-cols-3" role="group" aria-label="Documentos">
          {DOCS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-pressed={doc?.id === id}
              onClick={() => setParams({ doc: id })}
              className={`tap flex items-center justify-center gap-2 rounded-md border px-4 py-3 text-sm font-semibold transition ${doc?.id === id ? 'border-brand-400 bg-brand-500/20 text-white' : 'border-silver-400/20 text-silver-200 hover:border-brand-400 hover:text-white'}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        {doc && (
          <article className="panel p-6" aria-live="polite">
            <h2 className="flex items-center gap-2 text-xl font-bold"><FileText className="h-5 w-5 text-brand-300" aria-hidden="true" />{doc.label}</h2>
            {text
              ? <div className="mt-4 whitespace-pre-line break-words text-sm leading-relaxed text-silver-200">{text}</div>
              : <p className="mt-4 text-sm text-silver-400">Este documento ainda não foi publicado pela equipe.</p>}
          </article>
        )}
      </section>
    </>
  );
}
