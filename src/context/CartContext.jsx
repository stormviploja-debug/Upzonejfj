import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
const CartContext = createContext(null);
function readCart() { try { const value = JSON.parse(localStorage.getItem('upzone_cart') || '[]'); return Array.isArray(value) ? value : []; } catch { return []; } }
export function CartProvider({ children }) {
  const [items, setItems] = useState(readCart);
  useEffect(() => { try { localStorage.setItem('upzone_cart', JSON.stringify(items)); } catch { /* storage opcional */ } }, [items]);
  const add = useCallback((product) => setItems((current) => {
    const found = current.find((item) => item.productId === String(product.id));
    return found ? current.map((item) => item.productId === String(product.id) ? { ...item, quantity: Math.min(10, item.quantity + 1) } : item) : [...current, { productId: String(product.id), quantity: 1 }];
  }), []);
  const setQuantity = useCallback((id, quantity) => setItems((current) => quantity <= 0 ? current.filter((item) => item.productId !== id) : current.map((item) => item.productId === id ? { ...item, quantity: Math.min(10, Math.floor(quantity)) } : item)), []);
  const remove = useCallback((id) => setItems((current) => current.filter((item) => item.productId !== id)), []);
  const clear = useCallback(() => setItems([]), []);
  const value = useMemo(() => ({ items, add, setQuantity, remove, clear, count: items.reduce((sum, item) => sum + item.quantity, 0) }), [items, add, setQuantity, remove, clear]);
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
export function useCart() { const value = useContext(CartContext); if (!value) throw new Error('useCart deve ser usado dentro de CartProvider'); return value; }
