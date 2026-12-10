import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { marketplace } from '../lib/marketplace';
import { createClient } from '../lib/supabase/client';
import { sbGetCurrentSession } from '../lib/supabase/dataService';
import { PublicSiteInfo, UserProfile } from '../types';

export type AppRoute =
  | { page: 'home' }
  | { page: 'explore'; query?: string; category?: string }
  | { page: 'details'; id: string }
  | { page: 'auth'; mode?: 'login' | 'register' | 'forgot' | 'admin' }
  | { page: 'seller' }
  | { page: 'buyer' }
  | { page: 'admin' };

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  token: string | null;
  siteInfo: PublicSiteInfo | null;
  favoriteIds: string[];
  supabaseLive: boolean;
  recoveryMode: boolean;
  clearRecoveryMode: () => void;
  refreshSupabaseConnection: () => Promise<boolean>;
  route: AppRoute;
  navigate: (next: AppRoute) => void;
  setSession: (token: string, user: UserProfile) => void;
  updateUser: (user: UserProfile) => void;
  logout: () => void;
  refreshSiteInfo: () => Promise<void>;
  refreshFavorites: () => Promise<void>;
  toggleFavorite: (websiteId: string) => Promise<void>;
  toasts: ToastMessage[];
  notify: (type: ToastMessage['type'], text: string) => void;
  dismissToast: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [siteInfo, setSiteInfo] = useState<PublicSiteInfo | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [supabaseLive, setSupabaseLive] = useState<boolean>(false);
  const [recoveryMode, setRecoveryMode] = useState<boolean>(false);
  const [route, setRoute] = useState<AppRoute>({ page: 'home' });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((type: ToastMessage['type'], text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, type, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const refreshSiteInfo = useCallback(async () => {
    try {
      const info = await marketplace.getSiteInfo();
      setSiteInfo(info);
    } catch (err) {
      console.error('Failed to load site info:', err);
    }
  }, []);

  const refreshSupabaseConnection = useCallback(async () => {
    const ready = await marketplace.isSupabaseLive(true);
    setSupabaseLive(ready);
    if (ready) {
      const current = await sbGetCurrentSession();
      if (current) {
        setToken(current.token);
        setUser(current.user);
      }
      await refreshSiteInfo();
    }
    return ready;
  }, [refreshSiteInfo]);

  useEffect(() => {
    let active = true;
    (async () => {
      const ready = await marketplace.isSupabaseLive(true);
      if (!active) return;
      setSupabaseLive(ready);
      if (ready) {
        const current = await sbGetCurrentSession();
        if (active && current) {
          setToken(current.token);
          setUser(current.user);
        }
      }
      if (active) {
        refreshSiteInfo();
      }
    })();

    const client = createClient();
    const authSub = client?.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        setRoute({ page: 'auth', mode: 'forgot' });
      } else if (event === 'SIGNED_OUT') {
        setToken(null);
        setUser(null);
        setFavoriteIds([]);
      } else if (event === 'TOKEN_REFRESHED' && session?.access_token) {
        setToken(session.access_token);
      }
    });

    return () => {
      active = false;
      authSub?.data.subscription.unsubscribe();
    };
  }, [refreshSiteInfo]);

  const refreshFavorites = useCallback(async () => {
    if (!token || !user) {
      setFavoriteIds([]);
      return;
    }
    try {
      const data = await marketplace.getFavorites(user.id, token);
      setFavoriteIds(data.favoriteIds || []);
    } catch {
      setFavoriteIds([]);
    }
  }, [token, user]);

  useEffect(() => {
    refreshFavorites();
  }, [refreshFavorites]);

  const setSession = useCallback((nextToken: string, nextUser: UserProfile) => {
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const updateUser = useCallback((nextUser: UserProfile) => {
    setUser(nextUser);
  }, []);

  const clearRecoveryMode = useCallback(() => {
    setRecoveryMode(false);
  }, []);

  const logout = useCallback(async () => {
    await marketplace.logout();
    setToken(null);
    setUser(null);
    setFavoriteIds([]);
    setRoute({ page: 'home' });
    notify('info', 'Signed out safely.');
  }, [notify]);

  const toggleFavorite = useCallback(
    async (websiteId: string) => {
      if (!token || !user) {
        notify('info', 'Sign in to save websites to your favorites.');
        navigate({ page: 'auth', mode: 'login' });
        return;
      }
      try {
        const res = await marketplace.toggleFavorite(user.id, token, websiteId);
        setFavoriteIds((prev) =>
          res.favorited ? [...new Set([...prev, websiteId])] : prev.filter((id) => id !== websiteId)
        );
        notify('success', res.favorited ? 'Saved to favorites.' : 'Removed from favorites.');
      } catch (err: any) {
        notify('error', err.message || 'Could not update favorite.');
      }
    },
    [token, user, notify, navigate]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        siteInfo,
        favoriteIds,
        supabaseLive,
        recoveryMode,
        clearRecoveryMode,
        refreshSupabaseConnection,
        route,
        navigate,
        setSession,
        updateUser,
        logout,
        refreshSiteInfo,
        refreshFavorites,
        toggleFavorite,
        toasts,
        notify,
        dismissToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
