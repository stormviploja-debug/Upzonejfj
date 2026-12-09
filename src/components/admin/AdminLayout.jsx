import { NavLink, Outlet } from 'react-router-dom';
import {
  BarChart3, Bell, Boxes, ClipboardList, Image, LayoutDashboard, LifeBuoy, Link2, LogOut, Newspaper, Package, Percent,
  ScrollText, Settings, Shield, Crown, Users, UserCog, ExternalLink, FileText, QrCode,
} from 'lucide-react';
import Logo from '../Logo.jsx';
import { useAuth } from '../../context/AuthContext.jsx';

// "perm": permissão exigida para ver o item (o servidor confere de novo em cada chamada).
const items = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/pedidos', label: 'Pedidos', icon: ClipboardList, perm: 'pedidos.gerenciar' },
  { to: '/admin/loja', label: 'Produtos e estoque', icon: Boxes, perm: 'produtos.gerenciar' },
  { to: '/admin/clientes', label: 'Clientes', icon: Users, perm: 'clientes.ver' },
  { to: '/admin/cupons', label: 'Cupons', icon: Percent, perm: 'cupons.gerenciar' },
  { to: '/admin/vip', label: 'VIP', icon: Crown, perm: 'vips.gerenciar' },
  { to: '/admin/avisos', label: 'Notificações', icon: Bell, perm: 'notificacoes.criar' },
  { to: '/admin/tickets', label: 'Tickets', icon: LifeBuoy, perm: 'tickets.gerenciar' },
  { to: '/admin/financeiro', label: 'Financeiro', icon: BarChart3, perm: 'estatisticas.ver' },
  { to: '/admin/logs', label: 'Logs', icon: ScrollText, perm: 'logs.ver' },
  { to: '/admin/administradores', label: 'Administradores', icon: UserCog, perm: 'admins.gerenciar' },
  { to: '/admin/configuracoes', label: 'Configurações', icon: Shield, perm: 'configuracoes.gerenciar' },
  { to: '/admin/termos', label: 'Termos', icon: FileText, perm: 'configuracoes.gerenciar' },
  { to: '/admin/pix', label: 'PIX', icon: QrCode, perm: 'configuracoes.gerenciar' },
  { to: '/admin/produtos', label: 'Vitrine (site)', icon: Package, perm: 'produtos.gerenciar' },
  { to: '/admin/noticias', label: 'Notícias', icon: Newspaper, perm: 'produtos.gerenciar' },
  { to: '/admin/equipe', label: 'Equipe', icon: Users, perm: 'produtos.gerenciar' },
  { to: '/admin/imagens', label: 'Imagens', icon: Image, perm: 'produtos.gerenciar' },
  { to: '/admin/site', label: 'Site', icon: Settings, perm: 'produtos.gerenciar' },
  { to: '/admin/links', label: 'Links', icon: Link2, perm: 'produtos.gerenciar' },
];

export default function AdminLayout() {
  const { logout, admin, can } = useAuth();
  const linkClass = ({ isActive }) =>
    `flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium transition ${
      isActive ? 'bg-brand-500/20 text-white' : 'text-silver-300 hover:bg-white/5 hover:text-white'
    }`;
  const visible = items.filter((i) => !i.perm || can(i.perm));

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[250px_1fr]">
      <aside className="border-b border-silver-400/10 bg-ink-900/80 p-4 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between lg:block">
          <Logo />
          <button type="button" onClick={logout} className="inline-flex items-center gap-2 rounded-md border border-silver-400/20 px-3 py-2 text-sm text-silver-200 hover:border-brand-400 lg:hidden">
            <LogOut className="h-4 w-4" aria-hidden="true" /> Sair
          </button>
        </div>
        {admin && (
          <p className="mt-3 truncate rounded-md px-3 py-2 text-sm" style={admin.color ? { background: `${admin.color}22`, color: admin.color } : undefined}>
            {admin.emoji} {admin.display_name}{admin.role_title ? ` · ${admin.role_title}` : ''}{admin.owner ? ' (proprietário)' : ''}
          </p>
        )}
        <nav className="mt-3 flex gap-1 overflow-x-auto lg:flex-col" aria-label="Painel administrativo">
          {visible.map(({ to, label, icon: Icon, end }) => (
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
