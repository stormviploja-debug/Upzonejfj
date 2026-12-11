import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Crown, Gift, Home, LayoutGrid, LogOut, MapPin, MessageCircle, MoreVertical, Newspaper, ShoppingCart, Store, User, Users, X } from 'lucide-react';
import { LogoMark } from '../Logo.jsx';
import Button from '../ui/Button.jsx';
import UserAvatar from '../ui/UserAvatar.jsx';
import LogoutDialog from './LogoutDialog.jsx';
import CountrySelect from './CountrySelect.jsx';
import { useContent } from '../../context/ContentContext.jsx';
import { useCustomer } from '../../context/CustomerContext.jsx';
import { useCountry } from '../../lib/locale.js';

// "k" liga cada item à tradução do cabeçalho; "label" (português) segue sendo usado pelo rodapé.
export const navLinks = [
  { to: '/', label: 'Início', k: 'nav.home', end: true, Icon: Home },
  { to: '/mapa', label: 'Mapa', k: 'nav.map', Icon: MapPin },
  { to: '/loja', label: 'Loja', k: 'nav.store', end: true, Icon: Store },
  { to: '/loja/catalogo', label: 'Catálogo', k: 'nav.catalog', Icon: LayoutGrid },
  { to: '/vip', label: 'VIP', k: 'nav.vip', Icon: Crown },
  { to: '/noticias', label: 'Notícias', k: 'nav.news', Icon: Newspaper },
  { to: '/equipe', label: 'Equipe', k: 'nav.team', Icon: Users },
  { to: '/discord', label: 'Discord', k: 'nav.discord', Icon: MessageCircle },
];

const btn =
  'relative grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-brand-400/20 bg-ink-800/70 text-silver-100 transition hover:border-brand-400/60 hover:bg-ink-700 active:scale-95 sm:h-10 sm:w-10';

// Perfil com a pessoa conectada: foto sempre; nome a partir de telas maiores.
const btnUser =
  'relative flex h-9 w-9 shrink-0 items-center justify-center gap-2 rounded-xl border border-brand-400/20 bg-ink-800/70 text-silver-100 transition hover:border-brand-400/60 hover:bg-ink-700 active:scale-95 sm:h-10 sm:w-auto sm:px-2';

export default function Navbar() {
  const [panel, setPanel] = useState(null); // null | 'menu' | 'country'
  const [confirmOut, setConfirmOut] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const barRef = useRef(null);
  const { pathname } = useLocation();
  const { content } = useContent();
  const { status, cartCount, unread, user, logout } = useCustomer();
  const { t } = useCountry();

  useEffect(() => setPanel(null), [pathname]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  // Fecha o painel aberto ao tocar fora do cabeçalho ou ao apertar Esc.
  useEffect(() => {
    if (!panel) return undefined;
    const down = (e) => { if (barRef.current && !barRef.current.contains(e.target)) setPanel(null); };
    const key = (e) => { if (e.key === 'Escape') setPanel(null); };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [panel]);

  const toggle = (name) => () => setPanel((p) => (p === name ? null : name));
  const close = () => setPanel(null);
  const logged = status === 'in';
  const menuOpen = panel === 'menu';

  return (
    <header className="sticky top-0 z-40 pb-1 pt-3">
      <div className="mx-auto w-full max-w-6xl px-3 sm:px-8">
        <div
          ref={barRef}
          className={`relative flex h-12 items-center justify-between gap-2 rounded-2xl border bg-gradient-to-b from-ink-800/90 to-ink-900/90 px-2.5 backdrop-blur-xl transition-shadow duration-300 sm:h-14 sm:px-4 ${
            scrolled || panel ? 'border-brand-400/30 shadow-[0_12px_40px_rgba(4,8,19,0.65)]' : 'border-brand-400/20 shadow-[0_8px_30px_rgba(4,8,19,0.4)]'
          }`}
        >
          <Link to="/" aria-label="UPZONE, página inicial" className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <LogoMark className="h-8 w-8 shrink-0 sm:h-9 sm:w-9" />
            <span className="whitespace-nowrap font-display text-[19px] font-extrabold leading-none tracking-[0.1em] text-silver-100 sm:text-2xl sm:tracking-[0.16em]">
              UP<span className="text-brand-400">ZONE</span>
            </span>
          </Link>

          <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={toggle('menu')}
              aria-label={menuOpen ? t('menuClose') : t('menuOpen')}
              aria-expanded={menuOpen}
              aria-controls="menu-site"
              className={`${btn} ${menuOpen ? 'border-brand-400 bg-ink-700' : ''}`}
            >
              {menuOpen ? <X className="h-[18px] w-[18px]" /> : <MoreVertical className="h-[18px] w-[18px]" />}
            </button>

            <Link to="/carrinho" className={btn} aria-label={t('cartAria', { n: cartCount })} onClick={close}>
              <ShoppingCart className="h-[18px] w-[18px]" />
              {cartCount > 0 && <span className="pop absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-brand-500 px-1 text-xs font-semibold text-white">{cartCount}</span>}
            </Link>

            <CountrySelect open={panel === 'country'} onToggle={toggle('country')} onClose={close} btnClass={btn} />

            <Link
              to={logged ? '/conta' : '/conta/entrar'}
              className={logged ? btnUser : btn}
              aria-label={`${logged ? t('myAccount') : t('profile')}${unread > 0 ? `, ${t('unread', { n: unread })}` : ''}`}
              onClick={close}
            >
              {logged ? <UserAvatar src={user?.avatar_url} size={26} alt="" /> : <User className="h-[18px] w-[18px]" />}
              {logged && user?.name && <span className="hidden max-w-[8rem] truncate text-sm font-semibold sm:inline">{user.name}</span>}
              {logged && unread > 0 && <span className="pop absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-amber-400 px-1 text-xs font-bold text-ink-950">{unread > 9 ? '9+' : unread}</span>}
            </Link>

            {logged && (
              <button type="button" onClick={() => { close(); setConfirmOut(true); }} aria-label="Sair da conta" title="Sair da conta" className={btn}>
                <LogOut className="h-[18px] w-[18px]" />
              </button>
            )}
          </div>

          {menuOpen && (
            <nav
              id="menu-site"
              aria-label={t('navTitle')}
              className="fade-in absolute right-0 top-[calc(100%+0.5rem)] z-50 w-[min(18rem,calc(100vw-1.5rem))] rounded-2xl border border-brand-400/25 bg-ink-900/95 p-2 shadow-[0_20px_60px_rgba(4,8,19,0.7)] backdrop-blur-xl"
            >
              <p className="px-3 pb-1.5 pt-2 text-xs font-semibold text-silver-400">{t('navTitle')}</p>
              <ul className="space-y-0.5">
                {navLinks.map((l) => (
                  <li key={l.to}>
                    <NavLink
                      to={l.to}
                      end={l.end}
                      className={({ isActive }) =>
                        `tap flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors ${isActive ? 'bg-brand-500/15 text-white' : 'text-silver-300 hover:bg-white/5 hover:text-white'}`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span aria-hidden="true" className={`h-4 w-1 rounded-full transition-colors ${isActive ? 'bg-brand-400 shadow-neon' : 'bg-transparent'}`} />
                          <l.Icon className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                          {t(l.k)}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
                <li>
                  <Link
                    to="/conta#beneficios"
                    onClick={close}
                    className="tap flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium text-silver-300 transition-colors hover:bg-white/5 hover:text-white"
                  >
                    <span aria-hidden="true" className="h-4 w-1 rounded-full bg-transparent" />
                    <Gift className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    {t('myBenefits')}
                  </Link>
                </li>
              </ul>
              <div className="mt-2 border-t border-silver-400/10 p-1 pt-3">
                <Button href={content.settings.discordUrl} className="w-full">{t('joinDiscord')}</Button>
              </div>
            </nav>
          )}
        </div>
      </div>
      <LogoutDialog open={confirmOut} onCancel={() => setConfirmOut(false)} onConfirm={async () => { await logout(); setConfirmOut(false); }} />
    </header>
  );
}
