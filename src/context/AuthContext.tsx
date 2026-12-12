import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { rememberUserPreview } from '../lib/avatarHelper';
import { marketplace } from '../lib/marketplace';
import { createClient } from '../lib/supabase/client';
import { formatSupabaseAuthError, sbGetCurrentSession } from '../lib/supabase/dataService';
import { PublicSiteInfo, UserProfile } from '../types';

export type AppRoute =
  | { page: 'home' }
  | { page: 'explore'; query?: string; category?: string }
  | { page: 'details'; id: string }
  | { page: 'auth'; mode?: 'login' | 'register' | 'forgot' | 'admin' }
  | { page: 'auth-callback' }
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
  authReady: boolean;
  siteInfo: PublicSiteInfo | null;
  favoriteIds: string[];
  supabaseLive: boolean;
  recoveryMode: boolean;
  callbackStatus: 'idle' | 'verifying' | 'error';
  callbackError: string | null;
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

function getDashboardRouteForRole(user: UserProfile): AppRoute {
  if (user.role === 'admin') return { page: 'admin' };
  if (user.role === 'seller') return { page: 'seller' };
  return { page: 'buyer' };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [siteInfo, setSiteInfo] = useState<PublicSiteInfo | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [supabaseLive, setSupabaseLive] = useState<boolean>(false);
  const [recoveryMode, setRecoveryMode] = useState<boolean>(false);
  const [callbackStatus, setCallbackStatus] = useState<'idle' | 'verifying' | 'error'>('idle');
  const [callbackError, setCallbackError] = useState<string | null>(null);
  const [route, setRoute] = useState<AppRoute>(() => {
    if (typeof window === 'undefined') return { page: 'home' };
    const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
    if (cleanPath === '/auth/callback') return { page: 'auth-callback' };
    if (cleanPath === '/register') return { page: 'auth', mode: 'register' };
    if (cleanPath === '/login' || cleanPath === '/auth') return { page: 'auth', mode: 'login' };
    if (cleanPath === '/admin') return { page: 'auth', mode: 'admin' };
    return { page: 'home' };
  });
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

  const hydrateAuthorizedAdminIfNeeded = useCallback(
    async (sessionData: { token: string; user: UserProfile }): Promise<{ token: string; user: UserProfile }> => {
      if (sessionData.user.role === 'admin') return sessionData;
      try {
        const isAllowedAdmin = await marketplace.isAuthorizedAdminEmail(sessionData.user.email);
        if (isAllowedAdmin) {
          const claimed = await marketplace.claimAdminFromSession(
            sessionData.token,
            sessionData.user.full_name
          );
          if (claimed.role === 'admin') {
            return { token: sessionData.token, user: claimed };
          }
        }
      } catch {
        // Keep standard user role if claim is unavailable
      }
      return sessionData;
    },
    []
  );

  const refreshSupabaseConnection = useCallback(async () => {
    const ready = await marketplace.isSupabaseLive(true);
    setSupabaseLive(ready);
    if (ready) {
      const current = await sbGetCurrentSession();
      if (current) {
        const hydrated = await hydrateAuthorizedAdminIfNeeded(current);
        setToken(hydrated.token);
        setUser(hydrated.user);
      }
      await refreshSiteInfo();
    }
    return ready;
  }, [refreshSiteInfo, hydrateAuthorizedAdminIfNeeded]);

  useEffect(() => {
    let active = true;
    const client = createClient();

    const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/';
    const isCallbackPath = cleanPath === '/auth/callback';
    const searchParams = new URLSearchParams(window.location.search);
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);

    const urlErrorDesc =
      hashParams.get('error_description') ||
      searchParams.get('error_description') ||
      hashParams.get('error') ||
      searchParams.get('error');
    const urlErrorCode = (
      hashParams.get('error_code') ||
      searchParams.get('error_code') ||
      ''
    ).toLowerCase();
    const urlType = (hashParams.get('type') || searchParams.get('type') || '').toLowerCase();
    const hasAccessToken = Boolean(hashParams.get('access_token'));
    const tokenHash = searchParams.get('token_hash');
    const pkceCode = searchParams.get('code');
    const cameFromEmailLink =
      isCallbackPath ||
      hasAccessToken ||
      Boolean(tokenHash) ||
      Boolean(pkceCode) ||
      urlType === 'signup' ||
      urlType === 'magiclink' ||
      urlType === 'email';

    const cleanAuthUrl = () => {
      if (window.location.pathname !== '/' || window.location.hash || window.location.search) {
        window.history.replaceState(null, '', '/');
      }
    };

    if (cameFromEmailLink && urlType !== 'recovery') {
      setCallbackStatus('verifying');
      setCallbackError(null);
      setRoute({ page: 'auth-callback' });
    }

    (async () => {
      let verificationFailureMsg: string | null = null;

      if (urlErrorDesc) {
        const rawErr = decodeURIComponent(urlErrorDesc.replace(/\+/g, ' '));
        verificationFailureMsg = formatSupabaseAuthError(
          { code: urlErrorCode, message: rawErr },
          rawErr
        );
        cleanAuthUrl();
      } else if (client && cameFromEmailLink) {
        try {
          // Wait once for Supabase detectSessionInUrl before manually exchanging tokens
          const { data: preSessionData } = await client.auth.getSession();

          if (!preSessionData.session) {
            if (tokenHash) {
              const candidateTypes = urlType
                ? [urlType]
                : ['magiclink', 'email', 'signup'];
              let lastErr: any = null;
              let verified = false;
              for (const otpType of candidateTypes) {
                const { error: otpErr } = await client.auth.verifyOtp({
                  token_hash: tokenHash,
                  type: otpType as any,
                });
                if (!otpErr) {
                  verified = true;
                  break;
                }
                lastErr = otpErr;
              }
              if (!verified && lastErr) {
                throw lastErr;
              }
            } else if (pkceCode) {
              const { error: codeErr } = await client.auth.exchangeCodeForSession(pkceCode);
              if (codeErr) throw codeErr;
            } else if (hasAccessToken) {
              const accessToken = hashParams.get('access_token') || '';
              const refreshToken = hashParams.get('refresh_token') || '';
              if (accessToken && refreshToken) {
                const { error: sessErr } = await client.auth.setSession({
                  access_token: accessToken,
                  refresh_token: refreshToken,
                });
                if (sessErr) throw sessErr;
              }
            }
          }
          cleanAuthUrl();
        } catch (err: any) {
          verificationFailureMsg = formatSupabaseAuthError(
            err,
            'This magic login link is invalid, expired, or has already been used.'
          );
          cleanAuthUrl();
        }
      }

      const ready = await marketplace.isSupabaseLive(true);
      if (!active) return;
      setSupabaseLive(ready);

      if (ready || client) {
        const current = await sbGetCurrentSession();
        if (active && current) {
          const hydrated = await hydrateAuthorizedAdminIfNeeded(current);
          if (!active) return;
          setToken(hydrated.token);
          setUser(hydrated.user);
          setCallbackStatus('idle');
          setCallbackError(null);

          if (urlType === 'recovery') {
            setRecoveryMode(true);
            setRoute({ page: 'auth', mode: 'forgot' });
          } else if (
            cameFromEmailLink ||
            cleanPath === '/login' ||
            cleanPath === '/register' ||
            cleanPath === '/auth' ||
            cleanPath === '/dashboard'
          ) {
            if (cameFromEmailLink) {
              notify('success', `Welcome to WebMarket, ${hydrated.user.full_name}.`);
            }
            setRoute(getDashboardRouteForRole(hydrated.user));
          } else if (cleanPath === '/buyer') {
            setRoute({ page: 'buyer' });
          } else if (cleanPath === '/seller') {
            setRoute({ page: 'seller' });
          } else if (cleanPath === '/admin') {
            setRoute({ page: 'admin' });
          }
        } else if (active && (verificationFailureMsg || cameFromEmailLink)) {
          const msg =
            verificationFailureMsg ||
            'Your magic login link is missing, expired, or has already been used. Request a fresh link below.';
          setCallbackStatus('error');
          setCallbackError(msg);
          setRoute({ page: 'auth-callback' });
          notify('error', msg);
        } else if (active) {
          if (cleanPath === '/register') {
            setRoute({ page: 'auth', mode: 'register' });
          } else if (cleanPath === '/login' || cleanPath === '/auth' || cleanPath === '/dashboard' || cleanPath === '/buyer' || cleanPath === '/seller') {
            setRoute({ page: 'auth', mode: 'login' });
          } else if (cleanPath === '/admin') {
            setRoute({ page: 'auth', mode: 'admin' });
          }
        }
      } else if (active && verificationFailureMsg) {
        setCallbackStatus('error');
        setCallbackError(verificationFailureMsg);
        setRoute({ page: 'auth-callback' });
        notify('error', verificationFailureMsg);
      }

      if (active) {
        setAuthReady(true);
        refreshSiteInfo();
      }
    })();

    const authSub = client?.auth.onAuthStateChange(async (event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true);
        setRoute({ page: 'auth', mode: 'forgot' });
      } else if (event === 'SIGNED_OUT') {
        setToken(null);
        setUser(null);
        setFavoriteIds([]);
      } else if (event === 'SIGNED_IN' && session?.access_token) {
        const current = await sbGetCurrentSession();
        if (active && current) {
          const hydrated = await hydrateAuthorizedAdminIfNeeded(current);
          if (!active) return;
          setToken(hydrated.token);
          setUser(hydrated.user);
          setCallbackStatus('idle');
          setCallbackError(null);
          setRoute((prev) => {
            if (
              prev.page === 'auth-callback' ||
              (prev.page === 'auth' && prev.mode !== 'forgot')
            ) {
              return getDashboardRouteForRole(hydrated.user);
            }
            return prev;
          });
        }
      } else if (event === 'TOKEN_REFRESHED' && session?.access_token) {
        setToken(session.access_token);
      }
    });

    return () => {
      active = false;
      authSub?.data.subscription.unsubscribe();
    };
  }, [refreshSiteInfo, notify, hydrateAuthorizedAdminIfNeeded]);

  // Redirect already-logged-in users away from Auth or Callback pages straight to their dashboard
  useEffect(() => {
    if (!authReady || !user || !token || recoveryMode) return;
    if (route.page === 'auth' || route.page === 'auth-callback') {
      setRoute(getDashboardRouteForRole(user));
    }
  }, [authReady, user, token, recoveryMode, route.page]);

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
    rememberUserPreview(nextUser);
    setAuthReady(true);
  }, []);

  const updateUser = useCallback((nextUser: UserProfile) => {
    setUser(nextUser);
    rememberUserPreview(nextUser);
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
        authReady,
        siteInfo,
        favoriteIds,
        supabaseLive,
        recoveryMode,
        callbackStatus,
        callbackError,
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
