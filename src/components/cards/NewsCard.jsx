import { Link } from 'react-router-dom';
import { CalendarDays, Pin } from 'lucide-react';
import SmartImage from '../ui/SmartImage.jsx';
import { formatDate } from '../../lib/format.js';

export default function NewsCard({ post }) {
  return (
    <article className="panel panel-hover flex flex-col overflow-hidden">
      <Link to={`/noticias/${post.id}`} className="flex h-full flex-col" aria-label={post.title}>
        <SmartImage src={post.image} alt="" />
        <div className="flex flex-1 flex-col p-5">
          <div className="flex flex-wrap items-center gap-3 text-xs text-silver-400">
            {post.category && <span className="rounded bg-brand-500/15 px-2 py-0.5 text-brand-200">{post.category}</span>}
            {post.pinned && (
              <span className="inline-flex items-center gap-1 text-silver-200"><Pin className="h-3 w-3" aria-hidden="true" /> Fixada</span>
            )}
            <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />{formatDate(post.date)}</span>
          </div>
          <h3 className="mt-3 text-lg font-bold">{post.title}</h3>
          <p className="mt-2 flex-1 text-sm text-silver-300">{post.summary}</p>
          <span className="mt-4 text-sm font-semibold text-brand-300">Ler notícia</span>
        </div>
      </Link>
    </article>
  );
}
