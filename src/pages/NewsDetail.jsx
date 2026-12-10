import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarDays } from 'lucide-react';
import SmartImage from '../components/ui/SmartImage.jsx';
import NotFound from './NotFound.jsx';
import { useContent } from '../context/ContentContext.jsx';
import usePageTitle from '../lib/usePageTitle.js';
import { formatDate, paragraphs } from '../lib/format.js';

export default function NewsDetail() {
  const { id } = useParams();
  const { content } = useContent();
  const post = content.news.find((n) => n.id === id);
  usePageTitle(post?.title || 'Notícia');

  if (!post) return <NotFound />;

  return (
    <article className="container-page max-w-3xl py-14">
      <Link to="/noticias" className="inline-flex items-center gap-2 text-sm text-silver-300 hover:text-white">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Todas as notícias
      </Link>
      <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-silver-400">
        {post.category && <span className="rounded bg-brand-500/15 px-2 py-0.5 text-brand-200">{post.category}</span>}
        <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" aria-hidden="true" />{formatDate(post.date)}</span>
      </div>
      <h1 className="mt-4 text-4xl font-bold">{post.title}</h1>
      {post.image && <SmartImage src={post.image} alt="" className="mt-8 rounded-lg border border-silver-400/10" />}
      <div className="mt-8 space-y-5 text-lg leading-relaxed text-silver-200">
        {paragraphs(post.content || post.summary).map((p) => <p key={p}>{p}</p>)}
      </div>
    </article>
  );
}
