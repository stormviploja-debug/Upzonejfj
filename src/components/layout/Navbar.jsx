import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Menu, X, ShoppingCart, UserRound } from 'lucide-react';
import Logo from '../Logo.jsx';
import Button from '../ui/Button.jsx';
import { useContent } from '../../context/ContentContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';

export const navLinks = [
  { to: '/', label: 'Início', end: true },
  { to: '/mapa', label: 'Mapa' },
  { to: '/loja', label: 'Loja' },
  { to: '/noticias', label: 'Notícias' },
  { to: '/equipe', label: 'Equipe' },
  { to: '/discord', label: 'Discord' },
];

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();
  const { content } = useContent();
  const { count } = useCart();
  const customer = useCustomer();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const linkClass = ({ isActive }) =>
    `relative px-3 py-2 text-sm font-medium transition-colors ${isActive ? 'text-white' : 'text-silver-300 hover:text-white'}`;

  return (
    <header
      className={`sticky top-0 z-40 border-b transition-colors duration-300 ${
        scrolled || open ? 'border-silver-400/10 bg-ink-950/85 backdrop-blur-xl' : 'border-transparent bg-transparent'
      }`}
    >
      <div className="container-page flex h-16 items-center justify-between">
        <Link to="/" aria-label="UPZONE, página inicial">
          <Logo />
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Principal">
          {navLinks.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={linkClass}>
              {({ isActive }) => (
                <>
                  {l.label}
                  {isActive && <span className="absolute inset-x-3 -bottom-0.5 h-px bg-brand-400 shadow-neon" />}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="hidden items-center gap-2 md:flex">
          <Link to="/checkout" aria-label={`Carrinho com ${count} itens`} className="relative grid h-10 w-10 place-items-center rounded-lg border border-white/10 text-silver-200 hover:border-brand-400/50"><ShoppingCart className="h-4 w-4"/>{count>0&&<span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-brand-500 px-1 text-[10px] font-bold text-white">{count}</span>}</Link>
          <Link to={customer.status==='in'?'/conta':'/entrar'} aria-label="Área do cliente" className="grid h-10 w-10 place-items-center rounded-lg border border-white/10 text-silver-200 hover:border-brand-400/50"><UserRound className="h-4 w-4"/></Link>
          <Button href={content.settings.discordUrl} className="px-4 py-2">Entrar no Discord</Button>
        </div>

        <button
          type="button"
          className="grid h-10 w-10 place-items-center rounded-md border border-silver-400/20 text-silver-100 md:hidden"
          aria-label={open ? 'Fechar menu' : 'Abrir menu'}
          aria-expanded={open}
          aria-controls="menu-mobile"
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {open && (
        <nav id="menu-mobile" className="container-page flex flex-col gap-1 pb-5 md:hidden" aria-label="Menu mobile">
          {navLinks.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                `rounded-md px-3 py-3 text-base font-medium ${isActive ? 'bg-brand-500/15 text-white' : 'text-silver-300'}`
              }
            >
              {l.label}
            </NavLink>
          ))}
          <Link to="/checkout" className="mt-2 flex items-center gap-2 rounded-md px-3 py-3 text-silver-200"><ShoppingCart className="h-4 w-4"/> Carrinho ({count})</Link>
          <Link to={customer.status==='in'?'/conta':'/entrar'} className="flex items-center gap-2 rounded-md px-3 py-3 text-silver-200"><UserRound className="h-4 w-4"/> {customer.status==='in'?'Minha conta':'Entrar / Criar conta'}</Link>
          <Button href={content.settings.discordUrl} className="mt-3">Entrar no Discord</Button>
        </nav>
      )}
    </header>
  );
}
