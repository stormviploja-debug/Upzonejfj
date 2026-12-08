import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as api from '../lib/api.js';

const AuthContext = createContext(null);

// Sessão do painel. "admin" traz nome, emoji, cor e permissões (a validação real é sempre feita no servidor).
export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading'); // loading | in | out
  const [admin, setAdmin] = useState(null);

  const apply = (r) => { setAdmin(r?.admin || null); setStatus(r?.authenticated ? 'in' : 'out'); };

  useEffect(() => {
    let cancelled = false;
    api.me().then((r) => !cancelled && apply(r)).catch(() => !cancelled && setStatus('out'));
    return () => { cancelled = true; };
  }, []);

  const login = useCallback(async (username, password) => {
    await api.login(username, password);
    apply(await api.me());
  }, []);

  const logout = useCallback(async () => {
    try { await api.logout(); } finally { setStatus('out'); setAdmin(null); }
  }, []);

  const can = useCallback((perm) => Boolean(admin && (admin.owner || admin.permissions?.includes(perm))), [admin]);
  const value = useMemo(() => ({ status, admin, can, login, logout }), [status, admin, can, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider');
  return ctx;
}
