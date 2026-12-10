import { Link } from 'react-router-dom';
import { Check, Crown, Gamepad2, MessageCircle, Shield, Sparkles, Users, Zap } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import AscentMark from '../components/ui/AscentMark.jsx';
import SectionTitle from '../components/ui/SectionTitle.jsx';
import NewsCard from '../components/cards/NewsCard.jsx';
import { useContent } from '../context/ContentContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';
import { byDateDesc, paragraphs } from '../lib/format.js';

const highlightIcons = [Gamepad2, Sparkles, Shield, Crown, Users, Zap];

export default function Home() {
  usePageTitle('');
  const { content } = useContent();
  const s = content.settings;
  const latest = [...content.news].sort(byDateDesc).slice(0, 3);

  return (
    <>
      <section className="relative overflow-hidden">
        <div className="grid-bg absolute inset-0" aria-hidden="true" />
        <div className="container-page relative grid items-center gap-10 py-16 sm:py-24 lg:grid-cols-[1.15fr_1fr]">
          <div>
            <p className="inline-flex animate-enter items-center gap-2 rounded-full border border-brand-400/30 bg-brand-500/10 px-3 py-1 text-sm text-brand-200">
              <span className="h-1.5 w-1.5 rounded-full bg-brand-400 shadow-neon" aria-hidden="true" />
              {s.heroBadge}
            </p>
            <h1 className="neon-text mt-6 animate-enter text-5xl font-bold leading-[1.05] [animation-delay:100ms] sm:text-6xl lg:text-7xl">
              {s.heroTitle}
            </h1>
            <p className="mt-6 max-w-xl animate-enter text-lg text-silver-300 [animation-delay:200ms]">{s.heroSubtitle}</p>
            <div className="mt-8 flex animate-enter flex-wrap gap-3 [animation-delay:300ms]">
              <Button href={s.discordUrl}><MessageCircle className="h-4 w-4" aria-hidden="true" /> Entrar no Discord</Button>
              <Button to="/mapa" variant="ghost">Conhecer o Mapa</Button>
            </div>
            {s.stats?.length > 0 && (
              <dl className="mt-12 grid max-w-xl animate-enter grid-cols-1 gap-5 border-t border-silver-400/10 pt-6 [animation-delay:400ms] sm:grid-cols-3">
                {s.stats.map((st) => (
                  <div key={st.label}>
                    <dt className="text-sm text-silver-400">{st.label}</dt>
                    <dd className="mt-1 font-display text-base font-semibold text-silver-100">{st.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
          <AscentMark />
        </div>
      </section>

      <section className="container-page py-16" aria-labelledby="sobre">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <h2 id="sobre" className="text-3xl font-bold">Conheça a comunidade</h2>
            <div className="mt-5 space-y-4 text-silver-300">
              {paragraphs(s.about).map((p) => <p key={p}>{p}</p>)}
            </div>
          </div>
          <ul className="panel space-y-4 p-6">
            {(s.aboutPoints || []).map((point) => (
              <li key={point} className="flex items-start gap-3 text-silver-200">
                <Check className="mt-0.5 h-5 w-5 shrink-0 text-brand-400" aria-hidden="true" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {s.highlights?.length > 0 && (
        <section className="container-page py-12" aria-labelledby="destaques">
          <h2 id="destaques" className="sr-only">Destaques</h2>
          <SectionTitle title="Destaques" subtitle="O que você encontra na UPZONE." />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {s.highlights.map((h, i) => {
              const Icon = highlightIcons[i % highlightIcons.length];
              return (
                <article key={h.title} className="panel panel-hover p-5">
                  <Icon className="h-6 w-6 text-brand-400" aria-hidden="true" />
                  <h3 className="mt-4 text-lg font-bold">{h.title}</h3>
                  <p className="mt-2 text-sm text-silver-300">{h.text}</p>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {latest.length > 0 && (
        <section className="container-page py-12" aria-labelledby="novidades">
          <h2 id="novidades" className="sr-only">Novidades</h2>
          <SectionTitle
            title="Novidades"
            subtitle="As últimas atualizações e anúncios."
            action={<Link to="/noticias" className="text-sm font-semibold text-brand-300 hover:text-brand-200">Ver todas as notícias</Link>}
          />
          <div className="grid gap-5 md:grid-cols-3">
            {latest.map((post) => <NewsCard key={post.id} post={post} />)}
          </div>
        </section>
      )}

      <section className="container-page py-12">
        <div className="panel relative overflow-hidden p-8 sm:p-12">
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-brand-600/25 blur-3xl" aria-hidden="true" />
          <div className="relative max-w-xl">
            <h2 className="text-3xl font-bold">Pronto para subir de nível?</h2>
            <p className="mt-3 text-silver-300">Entre no Discord, fale com a equipe e comece pelo mapa.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button href={s.discordUrl}>Entrar no Discord</Button>
              <Button to="/loja" variant="ghost">Ver a loja</Button>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
