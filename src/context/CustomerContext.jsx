import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api.js';

const CustomerContext = createContext(null);
export function CustomerProvider({ children }) {
  const [session, setSession] = useState({ status: 'loading', customer: null, orders: [], vips: [], tickets: [] });
  const refresh = useCallback(async () => {
    try {
      const data = await api.customerMe();
      setSession(data.authenticated ? { status: 'in', ...data } : { status: 'out', customer: null, orders: [], vips: [], tickets: [] });
      return data;
    } catch {
      setSession({ status: 'out', customer: null, orders: [], vips: [], tickets: [] });
      return null;
    }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const login = useCallback(async (email, password) => { await api.customerLogin({ email, password }); return refresh(); }, [refresh]);
  const logout = useCallback(async () => { await api.customerLogout(); setSession({ status: 'out', customer: null, orders: [], vips: [], tickets: [] }); }, []);
  const value = useMemo(() => ({ ...session, refresh, login, logout }), [session, refresh, login, logout]);
  return <CustomerContext.Provider value={value}>{children}</CustomerContext.Provider>;
}
export function useCustomer() {
  const value = useContext(CustomerContext);
  if (!value) throw new Error('useCustomer deve ser usado dentro de CustomerProvider');
  return value;
}
