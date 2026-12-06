import { NavLink, Outlet } from 'react-router-dom';
import { Image, LayoutDashboard, Link2, LogOut, Newspaper, Package, Settings, Users, ExternalLink } from 'lucide-react';
import Logo from '../Logo.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

const items = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/produtos', label: 'Produtos', icon: Package },
  { to: '/admin/noticias', label: 'Notícias', icon: Newspaper },
  { to: '/admin/equipe', label: 'Equipe', icon: Users },
  { to: '/admin/imagens', label: 'Imagens', icon: Image },
  { to: '/admin/site', label: 'Site', icon: Settings },
  { to: '/admin/links', label: 'Links', icon: Link2 },
];

export default function AdminLayout() {
  const { logout } = useAuth();
  const linkClass = ({ isActive }) =>
    `flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium transition ${
      isActive ? 'bg-brand-500/20 text-white' : 'text-silver-300 hover:bg-white/5 hover:text-white'
    }`;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="border-b border-silver-400/10 bg-ink-900/80 p-4 lg:sticky lg:top-0 lg:h-screen lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between lg:block">
          <Logo />
          <button type="button" onClick={logout} className="inline-flex items-center gap-2 rounded-md border border-silver-400/20 px-3 py-2 text-sm text-silver-200 hover:border-brand-400 lg:hidden">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
          </button>
        </div>
        <nav className="mt-4 flex gap-1 overflow-x-auto lg:flex-col" aria-label="Painel administrativo">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkClass}>
              <Icon className="h-4 w-4" aria-hidden="true" /> {label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-6 hidden space-y-2 border-t border-silver-400/10 pt-4 lg:block">
          <NavLink to="/" className="flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm text-silver-300 hover:bg-white/5 hover:text-white">
            <ExternalLink className="h-4 w-4" aria-hidden="true" /> Ver o site
          </NavLink>
          <button type="button" onClick={logout} className="flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm text-silver-300 hover:bg-white/5 hover:text-white">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
          </button>
        </div>
      </aside>
      <main className="min-w-0 p-5 sm:p-8">
        <Outlet />
      </main>
    </div>
  );
}
