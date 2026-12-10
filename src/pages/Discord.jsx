import { Check, MessageCircle } from 'lucide-react';
import PageHero from '../components/ui/PageHero.jsx';
import Button from '../components/ui/Button.jsx';
import { useContent } from '../context/ContentContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';

export default function Discord() {
  usePageTitle('Discord');
  const { content } = useContent();
  const s = content.settings;

  return (
    <>
      <PageHero title={s.discordTitle} subtitle={s.discordDescription}>
        <Button href={s.discordUrl}><MessageCircle className="h-4 w-4" aria-hidden="true" /> Entrar no servidor</Button>
      </PageHero>

      <section className="container-page grid gap-8 py-14 lg:grid-cols-2">
        <div>
          <h2 className="text-2xl font-bold">O que você encontra no servidor</h2>
          <ul className="mt-6 space-y-3">
            {(s.discordFeatures || []).map((f) => (
              <li key={f} className="panel flex items-start gap-3 p-4 text-silver-200">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" aria-hidden="true" />
                {f}
              </li>
            ))}
          </ul>
        </div>
        <aside className="panel h-fit p-8">
          <h2 className="text-2xl font-bold">Como entrar</h2>
          <ol className="mt-5 list-decimal space-y-3 pl-5 text-silver-200 marker:text-brand-400">
            <li>Clique em &quot;Entrar no servidor&quot;.</li>
            <li>Aceite o convite no Discord.</li>
            <li>Leia as regras e apresente-se à comunidade.</li>
          </ol>
          <Button href={s.discordUrl} className="mt-7 w-full">Entrar no servidor</Button>
        </aside>
      </section>
    </>
  );
}
