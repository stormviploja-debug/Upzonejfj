import { useEffect, useState } from 'react';
import { Eye, Image, Newspaper, Package, Users } from 'lucide-react';
import { useContent } from '../../context/ContentContext.jsx';
import { getStats } from '../../lib/api.js';

function Stat({ icon: Icon, label, value }) {
  return (
    <div className="panel p-5">
      <Icon className="h-5 w-5 text-brand-400" aria-hidden="true" />
      <p className="mt-3 font-display text-3xl font-bold text-silver-100">{value}</p>
      <p className="text-sm text-silver-400">{label}</p>
    </div>
  );
}

export default function Dashboard() {
  const { content } = useContent();
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    getStats()
      .then((d) => !cancelled && setStats(d))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, []);

  const days = stats?.days || [];
  const max = Math.max(1, ...days.map((d) => d.count));
  const s = content.settings;
  const checklist = [
    { ok: s.discordUrl && s.discordUrl !== 'https://discord.com/', text: 'Link do Discord configurado' },
    { ok: content.products.some((p) => p.available !== false && p.priceAmount !== '' && Number.isFinite(Number(p.priceAmount)) && Number(p.priceAmount) > 0), text: 'Pelo menos um produto com preço de checkout configurado' },
    { ok: (s.mapImages || []).length > 0, text: 'Imagens do mapa adicionadas' },
    { ok: content.team.some((m) => m.avatar), text: 'Avatares da equipe definidos' },
  ];

  return (
    <div>
      <h1 className="text-2xl font-bold">Dashboard</h1>
      <p className="mt-1 text-sm text-silver-400">Resumo do conteúdo e das visitas.</p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Stat icon={Package} label="Produtos" value={content.products.length} />
        <Stat icon={Newspaper} label="Notícias" value={content.news.length} />
        <Stat icon={Users} label="Membros da equipe" value={content.team.length} />
        <Stat icon={Image} label="Imagens na biblioteca" value={content.images.length} />
        <Stat icon={Eye} label="Visitas (total)" value={stats ? stats.total : '-'} />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <section className="panel p-6" aria-labelledby="visitas">
          <h2 id="visitas" className="text-lg font-bold">Visitas nos últimos dias</h2>
          <p className="mt-1 text-xs text-silver-400">Conta uma visita por sessão de navegador.</p>
          {error && <p className="mt-4 text-sm text-red-300">Não foi possível carregar: {error}</p>}
          {!error && days.length === 0 && <p className="mt-6 text-sm text-silver-400">Ainda não há visitas registradas.</p>}
          {days.length > 0 && (
            <div className="mt-6 flex h-40 items-end gap-2" role="img" aria-label="Gráfico de visitas por dia">
              {[...days].reverse().map((d) => (
                <div key={d.day} className="flex flex-1 flex-col items-center gap-1">
                  <span className="text-xs text-silver-300">{d.count}</span>
                  <div className="w-full rounded-t bg-brand-500/80" style={{ height: `${Math.max(4, (d.count / max) * 100)}px` }} />
                  <span className="text-[10px] text-silver-500">{d.day.slice(8)}/{d.day.slice(5, 7)}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="panel p-6" aria-labelledby="checklist">
          <h2 id="checklist" className="text-lg font-bold">Para configurar</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {checklist.map((c) => (
              <li key={c.text} className="flex items-center gap-3">
                <span className={`h-2.5 w-2.5 rounded-full ${c.ok ? 'bg-emerald-400' : 'bg-silver-500'}`} aria-hidden="true" />
                <span className={c.ok ? 'text-silver-200' : 'text-silver-400'}>{c.text}</span>
                <span className="sr-only">{c.ok ? '(feito)' : '(pendente)'}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
