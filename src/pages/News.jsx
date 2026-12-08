import PageHero from '../components/ui/PageHero.jsx';
import NewsCard from '../components/cards/NewsCard.jsx';
import { useContent } from '../context/ContentContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';
import { byDateDesc } from '../lib/format.js';

export default function News() {
  usePageTitle('Notícias');
  const { content } = useContent();
  const posts = [...content.news].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || byDateDesc(a, b));

  return (
    <>
      <PageHero title="Notícias" subtitle="Atualizações, eventos e anúncios importantes da UPZONE." />
      <section className="container-page py-14">
        {posts.length === 0 ? (
          <p className="panel p-8 text-center text-silver-300">Ainda não há notícias publicadas.</p>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => <NewsCard key={post.id} post={post} />)}
          </div>
        )}
      </section>
    </>
  );
}
