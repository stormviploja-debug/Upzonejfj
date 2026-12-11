import { useSyncExternalStore } from 'react';

// País/idioma da loja escolhido no cabeçalho. Fica salvo no aparelho (localStorage) e vale em todas as abas.
// O Brasil é o padrão. Os textos da área superior (menu, carrinho, perfil, banner de cupons) mudam de idioma;
// preços continuam em reais, pois o catálogo e o checkout são em BRL.
const KEY = 'upzone_country';
export const COUNTRIES = {
  BR: { code: 'BR', lang: 'pt', htmlLang: 'pt-BR' },
  US: { code: 'US', lang: 'en', htmlLang: 'en-US' },
  ES: { code: 'ES', lang: 'es', htmlLang: 'es-ES' },
};
export const COUNTRY_CODES = Object.keys(COUNTRIES);

const dict = {
  pt: {
    menu: 'Menu', menuOpen: 'Abrir menu', menuClose: 'Fechar menu', navTitle: 'Navegação',
    'nav.home': 'Início', 'nav.map': 'Mapa', 'nav.store': 'Loja', 'nav.catalog': 'Catálogo', 'nav.vip': 'VIP', 'nav.news': 'Notícias', 'nav.team': 'Equipe', 'nav.discord': 'Discord',
    cart: 'Carrinho', cartAria: 'Carrinho, {n} item(ns)', profile: 'Perfil', myAccount: 'Minha conta', signIn: 'Entrar / Criar conta', unread: '{n} novidade(s)',
    joinDiscord: 'Entrar no Discord', myBenefits: 'Meus benefícios', country: 'País da loja', changeCountry: 'Alterar país',
    'country.BR': 'Brasil', 'country.US': 'Estados Unidos', 'country.ES': 'Espanha',
    couponOne: 'Cupom ativo', couponMany: 'Cupons ativos', off: '{v} de desconto', copy: 'Copiar', copied: 'Copiado!', copyAria: 'Copiar cupom {code}', copyFail: 'Copie manualmente',
    minOrder: 'Compra mínima {v}', until: 'Válido até {d}', restricted: 'Produtos selecionados',
  },
  en: {
    menu: 'Menu', menuOpen: 'Open menu', menuClose: 'Close menu', navTitle: 'Navigation',
    'nav.home': 'Home', 'nav.map': 'Map', 'nav.store': 'Store', 'nav.catalog': 'Catalog', 'nav.vip': 'VIP', 'nav.news': 'News', 'nav.team': 'Team', 'nav.discord': 'Discord',
    cart: 'Cart', cartAria: 'Cart, {n} item(s)', profile: 'Profile', myAccount: 'My account', signIn: 'Sign in / Create account', unread: '{n} new',
    joinDiscord: 'Join Discord', myBenefits: 'My benefits', country: 'Store country', changeCountry: 'Change country',
    'country.BR': 'Brazil', 'country.US': 'United States', 'country.ES': 'Spain',
    couponOne: 'Active coupon', couponMany: 'Active coupons', off: '{v} off', copy: 'Copy', copied: 'Copied!', copyAria: 'Copy coupon {code}', copyFail: 'Copy it manually',
    minOrder: 'Minimum purchase {v}', until: 'Valid until {d}', restricted: 'Selected products',
  },
  es: {
    menu: 'Menú', menuOpen: 'Abrir menú', menuClose: 'Cerrar menú', navTitle: 'Navegación',
    'nav.home': 'Inicio', 'nav.map': 'Mapa', 'nav.store': 'Tienda', 'nav.catalog': 'Catálogo', 'nav.vip': 'VIP', 'nav.news': 'Noticias', 'nav.team': 'Equipo', 'nav.discord': 'Discord',
    cart: 'Carrito', cartAria: 'Carrito, {n} artículo(s)', profile: 'Perfil', myAccount: 'Mi cuenta', signIn: 'Entrar / Crear cuenta', unread: '{n} novedad(es)',
    joinDiscord: 'Unirse a Discord', myBenefits: 'Mis beneficios', country: 'País de la tienda', changeCountry: 'Cambiar país',
    'country.BR': 'Brasil', 'country.US': 'Estados Unidos', 'country.ES': 'España',
    couponOne: 'Cupón activo', couponMany: 'Cupones activos', off: '{v} de descuento', copy: 'Copiar', copied: '¡Copiado!', copyAria: 'Copiar cupón {code}', copyFail: 'Cópialo manualmente',
    minOrder: 'Compra mínima {v}', until: 'Válido hasta {d}', restricted: 'Productos seleccionados',
  },
};

function read() {
  try {
    const v = localStorage.getItem(KEY);
    return COUNTRIES[v] ? v : 'BR';
  } catch {
    return 'BR';
  }
}
let current = read();
const subs = new Set();
const notify = () => subs.forEach((f) => f());
const applyLang = () => { if (typeof document !== 'undefined') document.documentElement.lang = COUNTRIES[current].htmlLang; };
applyLang();

export function setCountry(code) {
  if (!COUNTRIES[code] || code === current) return;
  current = code;
  try { localStorage.setItem(KEY, code); } catch { /* armazenamento bloqueado: vale só nesta sessão */ }
  applyLang();
  notify();
}
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => { // mantém várias abas abertas em sincronia
    if (e.key !== KEY) return;
    const next = read();
    if (next !== current) { current = next; applyLang(); notify(); }
  });
}
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

export function useCountry() {
  const code = useSyncExternalStore(subscribe, () => current, () => 'BR');
  const { lang, htmlLang } = COUNTRIES[code];
  const t = (key, vars) => {
    let s = (dict[lang] && dict[lang][key]) ?? dict.pt[key] ?? key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v);
    return s;
  };
  return { code, lang, htmlLang, setCountry, t };
}
