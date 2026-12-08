import { Check, MessageCircle, Play } from 'lucide-react';
import PageHero from '../components/ui/PageHero.jsx';
import SmartImage from '../components/ui/SmartImage.jsx';
import SectionTitle from '../components/ui/SectionTitle.jsx';
import Button from '../components/ui/Button.jsx';
import { useContent } from '../context/ContentContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';
import { paragraphs } from '../lib/format.js';

export default function MapPage() {
  usePageTitle('Mapa');
  const { content } = useContent();
  const s = content.settings;
  const images = s.mapImages?.length ? s.mapImages : [null, null, null];
  const playUrl = s.mapPlayUrl || s.discordUrl;

  return (
    <>
      <PageHero title={s.mapTitle} subtitle="Conheça o mundo da UPZONE antes de entrar.">
        <Button href={playUrl}><Play className="h-4 w-4" aria-hidden="true" /> {s.mapPlayUrl ? 'Jogar agora' : 'Como acessar'}</Button>
        <Button href={s.discordUrl} variant="ghost"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Entrar no Discord</Button>
      </PageHero>

      <section className="container-page grid gap-10 py-16 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="text-2xl font-bold">Sobre o projeto</h2>
          <div className="mt-4 space-y-4 text-silver-300">
            {paragraphs(s.mapDescription).map((p) => <p key={p}>{p}</p>)}
          </div>
          {s.mapFeatures?.length > 0 && (
            <ul className="mt-8 grid gap-3 sm:grid-cols-2">
              {s.mapFeatures.map((f) => (
                <li key={f} className="panel flex items-start gap-3 p-4 text-sm text-silver-200">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-400" aria-hidden="true" />
                  {f}
                </li>
              ))}
            </ul>
          )}
        </div>

        {s.mapInfo?.length > 0 && (
          <aside className="panel h-fit p-6" aria-label="Informações do mapa">
            <h2 className="text-lg font-bold">Informações</h2>
            <dl className="mt-4 divide-y divide-silver-400/10">
              {s.mapInfo.map((i) => (
                <div key={i.label} className="py-3">
                  <dt className="text-sm text-silver-400">{i.label}</dt>
                  <dd className="mt-0.5 font-semibold text-silver-100">{i.value}</dd>
                </div>
              ))}
            </dl>
          </aside>
        )}
      </section>

      <section className="container-page pb-8">
        <SectionTitle title="Galeria" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {images.map((src, i) => (
            <SmartImage key={src || i} src={src} alt={`Imagem ${i + 1} do mapa UPZONE`} className="rounded-lg border border-silver-400/10" />
          ))}
        </div>
      </section>
    </>
  );
}
