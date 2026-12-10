import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LayoutGrid, Package, Store, User } from 'lucide-react';
import { useCustomer } from '../../context/CustomerContext.jsx';

// Menu fixo inferior (celular e computador). Quatro abas, destaque deslizante na aba atual e some enquanto o teclado está em uso.
export default function BottomNav() {
  const { pathname } = useLocation();
  const { status, unread } = useCustomer();
  const [typing, setTyping] = useState(false);

  useEffect(() => {
    const isField = (el) => el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) && !['checkbox', 'radio', 'button', 'submit'].includes(el.type);
    const on = (e) => setTyping(isField(e.target));
    const off = () => setTyping(false);
    document.addEventListener('focusin', on);
    document.addEventListener('focusout', off);
    return () => { document.removeEventListener('focusin', on); document.removeEventListener('focusout', off); };
  }, []);

  const logged = status === 'in';
  const tabs = [
    { key: 'loja', to: '/loja', label: 'Loja', icon: Store, active: pathname === '/loja' || pathname.startsWith('/loja/produto') || pathname === '/carrinho' || pathname === '/vip' },
    { key: 'catalogo', to: '/loja/catalogo', label: 'Catálogo', icon: LayoutGrid, active: pathname.startsWith('/loja/catalogo') },
    { key: 'compras', to: logged ? '/conta/pedidos' : '/conta/entrar?voltar=/conta/pedidos', label: 'Compras', icon: Package, active: pathname.startsWith('/conta/pedidos') || pathname.startsWith('/conta/entregas') },
    { key: 'perfil', to: logged ? '/conta' : '/conta/entrar', label: 'Perfil', icon: User, active: pathname.startsWith('/conta') && !pathname.startsWith('/conta/pedidos') && !pathname.startsWith('/conta/entregas') },
  ];
  const index = tabs.findIndex((t) => t.active);

  return (
    <div className={`bottom-nav-wrap pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 md:px-6 ${typing ? 'bottom-nav-hidden' : ''}`}>
      <nav
        aria-label="Navegação principal"
        className="pointer-events-auto relative mx-auto grid max-w-md grid-cols-4 rounded-2xl md:max-w-xl border border-brand-400/25 bg-gradient-to-b from-ink-700/95 to-ink-900/95 p-1.5 shadow-[0_10px_40px_rgba(29,78,216,0.35)] backdrop-blur-xl"
      >
        <span
          aria-hidden="true"
          className="bottom-nav-indicator pointer-events-none absolute inset-y-1.5 left-1.5 w-[calc((100%-0.75rem)/4)] rounded-xl bg-gradient-to-b from-brand-500 to-brand-700 shadow-neon"
          style={{ transform: `translateX(${Math.max(index, 0) * 100}%)`, opacity: index < 0 ? 0 : 1 }}
        />
        {tabs.map(({ key, to, label, icon: Icon, active }) => (
          <Link
            key={key}
            to={to}
            data-active={active}
            aria-current={active ? 'page' : undefined}
            className={`bottom-nav-item tap relative z-10 flex flex-col items-center justify-center gap-0.5 rounded-xl py-2 text-[11px] font-medium transition-colors md:flex-row md:gap-2 md:py-3 md:text-sm md:font-semibold ${active ? 'text-white' : 'text-silver-400 active:text-white'}`}
          >
            <span className="relative">
              <Icon className="bottom-nav-icon h-[22px] w-[22px]" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
              {key === 'perfil' && unread > 0 && <span className="pop absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-amber-400 px-1 text-[10px] font-bold text-ink-950">{unread > 9 ? '9+' : unread}</span>}
            </span>
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
