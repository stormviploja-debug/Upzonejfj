import { NavLink, Navigate, Outlet } from 'react-router-dom';
import { Bell, ClipboardList, LifeBuoy, LogOut, Package, PackageCheck, User } from 'lucide-react';
import Splash from '../../components/ui/Splash.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import usePageTitle from '../../lib/usePageTitle.js';

const tabs = [
  { to: '/conta', label: 'Perfil', icon: User, end: true },
  { to: '/conta/resumo', label: 'Resumo', icon: ClipboardList },
  { to: '/conta/pedidos', label: 'Compras', icon: Package },
  { to: '/conta/entregas', label: 'Entregas', icon: PackageCheck },
  { to: '/conta/notificacoes', label: 'Avisos', icon: Bell },
  { to: '/conta/tickets', label: 'Suporte', icon: LifeBuoy },
];

// Rota privada: sem sessão, volta ao login (o servidor também valida cada chamada).
export default function AccountLayout() {
  usePageTitle('Minha conta');
  const { status, unread, logout } = useCustomer();
  if (status === 'loading') return <Splash />;
  if (status === 'out') return <Navigate to="/conta/entrar" replace />;
  const cls = ({ isActive }) => `tap relative flex items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium transition ${isActive ? 'bg-brand-500/20 text-white' : 'text-silver-300 hover:bg-white/5 hover:text-white'}`;
  return (
    <div className="container-page grid gap-6 py-6 md:py-8 md:grid-cols-[210px_1fr]">
      {/* celular: abas da conta no topo (o menu fixo inferior é o global do site) */}
      <nav className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:hidden" aria-label="Minha conta (celular)">
        {tabs.map(({ to, label, icon: Icon, end }) => (
          <NavLink key={to} to={to} end={end} className={({ isActive }) => `chip shrink-0 ${isActive ? '!border-brand-400 !bg-brand-500/20 !text-white' : ''}`}>
            <Icon className="h-4 w-4" />{label}{to.endsWith('notificacoes') && unread > 0 && <span className="rounded-full bg-brand-500 px-1.5 text-xs text-white">{unread}</span>}
          </NavLink>
        ))}
        <button type="button" onClick={logout} className="chip shrink-0"><LogOut className="h-4 w-4" />Sair</button>
      </nav>
      {/* desktop/tablet: menu lateral */}
      <aside className="hidden md:block">
        <nav className="space-y-1" aria-label="Minha conta">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={cls}><Icon className="h-4 w-4" /> {label}{to.endsWith('notificacoes') && unread > 0 && <span className="ml-auto rounded-full bg-brand-500 px-2 text-xs text-white">{unread}</span>}</NavLink>
          ))}
          <button type="button" onClick={logout} className="tap flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm text-silver-300 hover:bg-white/5"><LogOut className="h-4 w-4" /> Sair</button>
        </nav>
      </aside>
      <main className="min-w-0 fade-in"><Outlet /></main>
    </div>
  );
}
