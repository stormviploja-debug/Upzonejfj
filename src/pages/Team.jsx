import PageHero from '../components/ui/PageHero.jsx';
import TeamCard from '../components/cards/TeamCard.jsx';
import { useContent } from '../context/ContentContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';

export default function Team() {
  usePageTitle('Equipe');
  const { content } = useContent();

  return (
    <>
      <PageHero title="Nossa equipe" subtitle="As pessoas que mantêm a UPZONE funcionando." />
      <section className="container-page py-14">
        {content.team.length === 0 ? (
          <p className="panel p-8 text-center text-silver-300">A equipe será apresentada em breve.</p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {content.team.map((m) => <TeamCard key={m.id} member={m} />)}
          </div>
        )}
      </section>
    </>
  );
}
