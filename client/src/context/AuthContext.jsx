import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { auth } from '../api/endpoints.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    auth.session().then((r) => setUser(r.user)).catch(() => setUser(null)).finally(() => setReady(true));
  }, []);

  const login = useCallback(async (credentials) => { const r = await auth.login(credentials); setUser(r.user); return r.user; }, []);
  const register = useCallback(async (details) => { const r = await auth.register(details); setUser(r.user); return r.user; }, []);
  const logout = useCallback(async () => { try { await auth.logout(); } finally { setUser(null); } }, []);
  /* Re-reads the signed-in user, for example after the organisation name changes. */
  const refresh = useCallback(async () => { const r = await auth.session(); setUser(r.user); return r.user; }, []);

  const value = useMemo(() => ({ user, ready, login, register, logout, refresh }), [user, ready, login, register, logout, refresh]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
