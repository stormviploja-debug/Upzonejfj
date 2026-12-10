import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api.js';

const Ctx = createContext(null);
const CART_KEY = 'upzone_cart';

const readCart = () => {
  try {
    const v = JSON.parse(localStorage.getItem(CART_KEY) || '[]');
    if (!Array.isArray(v)) return [];
    const vip = v.find((i) => Number.isInteger(i.vip_plan_id) && Number.isInteger(i.quantity) && i.quantity > 0);
    if (vip) return [{ vip_plan_id: vip.vip_plan_id, quantity: Math.min(12, vip.quantity) }]; // o carrinho tem um único VIP
    return v.filter((i) => Number.isInteger(i.product_id) && Number.isInteger(i.quantity) && i.quantity > 0).slice(0, 30);
  } catch { return []; }
};

// Conta do cliente + carrinho. O carrinho guarda só id e quantidade: preços e estoque são sempre revalidados no servidor.
export function CustomerProvider({ children }) {
  const [status, setStatus] = useState('loading'); // loading | in | out
  const [user, setUser] = useState(null);
  const [unread, setUnread] = useState(0);
  const [cart, setCart] = useState(readCart);
  const [remember, setRemember] = useState(true);

  // Falha de rede NÃO desconecta: o cookie da sessão continua no aparelho. Só uma resposta do servidor decide.
  const refresh = useCallback(async (attempt = 0) => {
    if (!api.apiEnabled) { setStatus('out'); return; }
    try {
      const r = await api.get('/account/me'); // o servidor também renova a sessão "manter conectado" aqui
      setUser(r.user); setStatus(r.authenticated ? 'in' : 'out'); setRemember(r.remember !== false);
      if (r.authenticated) api.get('/account/notifications').then((n) => setUnread(n.unread)).catch(() => {});
      else setUnread(0);
    } catch (e) {
      if (e.status) { setStatus('out'); return; } // erro HTTP real
      if (attempt < 2) setTimeout(() => refresh(attempt + 1), 2000 * (attempt + 1)); // sem rede: tenta de novo
      else setStatus((s) => (s === 'loading' ? 'out' : s));
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  // Ao voltar para a aba/aplicativo depois de um tempo, revalida (e renova) a sessão.
  useEffect(() => {
    let last = Date.now();
    const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() - last > 10 * 60 * 1000) { last = Date.now(); refresh(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);
  useEffect(() => { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* sem storage */ } }, [cart]);

  const login = useCallback(async (email, password) => { await api.post('/account/login', { email, password }); await refresh(); }, [refresh]);
  const register = useCallback(async (data) => { const r = await api.post('/account/register', data); await refresh(); return r; }, [refresh]);
  const updateRemember = useCallback(async (value) => { await api.post('/account/session/remember', { remember: value }); setRemember(value); }, []);
  const logout = useCallback(async () => { try { await api.post('/account/logout'); } finally { setUser(null); setStatus('out'); setUnread(0); } }, []);

  const cartHasVip = cart.some((i) => i.vip_plan_id);
  // Produtos e VIP não se misturam no mesmo pedido: trocar de um para o outro pede confirmação (nada some em silêncio).
  const addToCart = useCallback((product_id, quantity = 1) => {
    if (cartHasVip && !window.confirm('Seu carrinho tem um plano VIP. VIP e produtos são pedidos separados. Substituir o carrinho por este produto?')) return false;
    setCart((c) => {
      const base = c.filter((i) => i.product_id);
      const found = base.find((i) => i.product_id === product_id);
      return found ? base.map((i) => (i.product_id === product_id ? { ...i, quantity: Math.min(100, i.quantity + quantity) } : i)) : [...base, { product_id, quantity }];
    });
    return true;
  }, [cartHasVip]);
  const addVipToCart = useCallback((vip_plan_id, quantity = 1) => {
    const hasProducts = cart.some((i) => i.product_id);
    const other = cart.find((i) => i.vip_plan_id && i.vip_plan_id !== vip_plan_id);
    if ((hasProducts || other) && !window.confirm(hasProducts ? 'Seu carrinho tem produtos. VIP e produtos são pedidos separados. Substituir o carrinho por este plano VIP?' : 'Seu carrinho já tem outro plano VIP. Substituir por este?')) return false;
    setCart([{ vip_plan_id, quantity: Math.max(1, Math.min(12, quantity)) }]);
    return true;
  }, [cart]);
  const setVipQty = useCallback((quantity) => setCart((c) => (quantity < 1 ? [] : c.map((i) => (i.vip_plan_id ? { ...i, quantity: Math.min(12, quantity) } : i)))), []);
  const setQty = useCallback((product_id, quantity) => setCart((c) => (quantity < 1 ? c.filter((i) => i.product_id !== product_id) : c.map((i) => (i.product_id === product_id ? { ...i, quantity: Math.min(100, quantity) } : i)))), []);
  const clearCart = useCallback(() => setCart([]), []);

  const value = useMemo(() => ({ status, user, unread, setUnread, refresh, remember, updateRemember, login, register, logout, cart, addToCart, addVipToCart, setVipQty, setQty, clearCart, cartCount: cart.reduce((s, i) => s + i.quantity, 0) }), [status, user, unread, refresh, remember, updateRemember, login, register, logout, cart, addToCart, addVipToCart, setVipQty, setQty, clearCart]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function useCustomer() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCustomer deve ser usado dentro de CustomerProvider');
  return c;
}
