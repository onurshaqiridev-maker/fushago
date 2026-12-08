// Who is signed in, shared with every screen.
// Use it in a component like this:  const { user, signIn, signOut } = useAuth();
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null); // null = not signed in
  const [loading, setLoading] = useState(true); // true until we asked the server once

  // Ask the server "who am I?" (the cookie tells it).
  const refreshUser = useCallback(async () => {
    try {
      const data = await api('/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refreshUser().finally(() => setLoading(false));
  }, [refreshUser]);

  async function signIn(email, password) {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    setUser(data.user);
    return data.user;
  }

  // owner = true → a venue owner account (flow 3), otherwise a player.
  async function signUp(details, { owner = false } = {}) {
    const data = await api(owner ? '/auth/register-owner' : '/auth/register', { method: 'POST', body: details });
    setUser(data.user);
    return data.user;
  }

  async function signOut() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext);
}
