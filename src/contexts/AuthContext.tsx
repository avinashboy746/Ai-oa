import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { ApiError, apiFetch, getAuthToken, setAuthToken } from '../lib/api.ts';
import {
  clearGoogleRedirectPending,
  consumeGoogleRedirectResult,
  getCurrentFirebaseIdToken,
  isGoogleRedirectPending,
  signInWithGooglePopup,
  signOutFirebaseQuietly,
  subscribeFirebaseAuthUser,
} from '../lib/firebase.ts';
import {
  DEFAULT_MODEL_CONFIGS,
  DEFAULT_PLANS,
  DEFAULT_PLUGINS,
  DEFAULT_SETTINGS,
} from '../lib/defaults.ts';
import type {
  ModelConfig,
  PluginDefinition,
  SubscriptionPlan,
  SystemSettings,
  ThemeMode,
  UserProfile,
} from '../types/oa.ts';
import { useTheme } from './ThemeContext.tsx';

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

interface AuthContextValue {
  profile: UserProfile | null;
  authReady: boolean;
  authError: string | null;
  clearAuthError: () => void;
  isAdmin: boolean;
  plans: SubscriptionPlan[];
  modelConfigs: ModelConfig[];
  plugins: PluginDefinition[];
  settings: SystemSettings;
  refreshProfile: () => Promise<UserProfile | null>;
  refreshCatalog: () => Promise<void>;
  signInWithPassword: (identifier: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<UserProfile>;
  registerAccount: (username: string, email: string, password: string) => Promise<void>;
  completeAdminSetup: (username: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateUserProfileData: (updates: {
    displayName?: string;
    username?: string;
    bio?: string;
    avatarUrl?: string;
    theme?: ThemeMode;
  }) => Promise<void>;
  changeAccountPassword: (currentPassword: string, newPassword: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<string>;
  resetPasswordWithToken: (token: string, newPassword: string) => Promise<string>;
  deleteCurrentAccount: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setTheme } = useTheme();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const profileRef = useRef<UserProfile | null>(null);
  const exchangePromiseRef = useRef<Promise<UserProfile | null> | null>(null);
  const signingOutRef = useRef(false);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const clearAuthError = useCallback(() => setAuthError(null), []);
  const [isAdmin, setIsAdmin] = useState(false);
  const [plans, setPlans] = useState<SubscriptionPlan[]>(DEFAULT_PLANS);
  const [modelConfigs, setModelConfigs] = useState<ModelConfig[]>(DEFAULT_MODEL_CONFIGS);
  const [plugins, setPlugins] = useState<PluginDefinition[]>(DEFAULT_PLUGINS);
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);

  const applyUser = useCallback(
    (user: UserProfile | null) => {
      profileRef.current = user;
      setProfile(user);
      setIsAdmin(user?.role === 'admin');
      if (user?.theme === 'dark' || user?.theme === 'light') {
        setTheme(user.theme);
      }
    },
    [setTheme],
  );

  const refreshCatalog = useCallback(async () => {
    try {
      const data = await apiFetch<{
        plans?: SubscriptionPlan[];
        plugins?: PluginDefinition[];
        modelConfigs?: ModelConfig[];
        settings?: SystemSettings;
      }>('/api/catalog');
      if (Array.isArray(data.plans) && data.plans.length) setPlans(data.plans);
      if (Array.isArray(data.plugins) && data.plugins.length) setPlugins(data.plugins);
      if (Array.isArray(data.modelConfigs) && data.modelConfigs.length) {
        setModelConfigs(data.modelConfigs);
      }
      if (data.settings) setSettings(data.settings);
    } catch {
      // Keep built-in defaults if offline
    }
  }, []);

  const refreshProfile = useCallback(async (): Promise<UserProfile | null> => {
    try {
      const data = await apiFetch<{ authenticated?: boolean; user: UserProfile }>(
        '/api/auth/session',
      );
      if (data.user) {
        applyUser(data.user);
        return data.user;
      }
      setAuthToken(null);
      applyUser(null);
      return null;
    } catch (err) {
      // Clear session only when the server explicitly rejects it (401/403).
      // Transient network hiccups or timeouts should not sign the user out.
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthToken(null);
        applyUser(null);
        return null;
      }
      return null;
    }
  }, [applyUser]);

  const silentRefreshSession = useCallback(async () => {
    try {
      const data = await apiFetch<{ authenticated?: boolean; token?: string; user?: UserProfile }>(
        '/api/auth/refresh',
        { method: 'POST' },
      );
      if (data.token) {
        setAuthToken(data.token);
      }
      if (data.user) {
        applyUser(data.user);
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setAuthToken(null);
        applyUser(null);
      }
    }
  }, [applyUser]);

  const exchangeFirebaseToken = useCallback(
    async (idToken: string, surfaceErrors = false): Promise<UserProfile | null> => {
      if (signingOutRef.current) return null;
      if (exchangePromiseRef.current) {
        return exchangePromiseRef.current;
      }

      const promise = (async (): Promise<UserProfile | null> => {
        try {
          const data = await apiFetch<{ token?: string; user: UserProfile }>(
            '/api/auth/firebase',
            {
              method: 'POST',
              body: JSON.stringify({ idToken }),
            },
          );
          if (data.token) setAuthToken(data.token);
          if (data.user) {
            applyUser(data.user);
            clearGoogleRedirectPending();
            setAuthError(null);
            return data.user;
          }
          return null;
        } catch (err) {
          if (surfaceErrors) {
            setAuthError(
              err instanceof Error
                ? err.message
                : 'Google sign-in could not be verified. Please try again.',
            );
          }
          return null;
        } finally {
          exchangePromiseRef.current = null;
        }
      })();

      exchangePromiseRef.current = promise;
      return promise;
    },
    [applyUser],
  );

  useEffect(() => {
    let active = true;
    const boot = async () => {
      const hadPendingRedirect = isGoogleRedirectPending();
      const redirectResult = await consumeGoogleRedirectResult();
      if (!active) return;

      if (redirectResult && 'idToken' in redirectResult) {
        const signedIn = await exchangeFirebaseToken(redirectResult.idToken, true);
        if (!active) return;
        if (signedIn) {
          await refreshCatalog();
          setAuthReady(true);
          return;
        }
      } else if (redirectResult && 'error' in redirectResult) {
        if (redirectResult.code === 'auth/unauthorized-domain') {
          const host = window.location.hostname;
          setAuthError(
            `Google sign-in is blocked for "${host}". Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`,
          );
        } else if (
          redirectResult.code !== 'auth/popup-closed-by-user' &&
          redirectResult.code !== 'auth/cancelled-popup-request'
        ) {
          setAuthError(redirectResult.error);
        }
      }

      const [, existingUser] = await Promise.all([refreshCatalog(), refreshProfile()]);
      if (!active) return;

      // If server cookie is missing/expired after a cold restart or mobile Gmail 2FA switch,
      // silently restore the OA AI session using the user's verified Firebase Auth session.
      let restoredUser = existingUser;
      if (!restoredUser) {
        const firebaseToken = await getCurrentFirebaseIdToken(true);
        if (firebaseToken && active) {
          restoredUser = await exchangeFirebaseToken(firebaseToken, hadPendingRedirect);
        }
      }

      if (!restoredUser && hadPendingRedirect && active) {
        clearGoogleRedirectPending();
        setAuthError(
          'Your browser blocked the Google redirect session (common on mobile Chrome). Please tap Continue with Google again with popups allowed, or sign in with Discord.',
        );
      }

      if (active) setAuthReady(true);
    };
    void boot();

    // Also catch delayed Firebase Auth hydration (e.g. after returning from Gmail Yes/No 2FA prompt)
    const unsubscribe = subscribeFirebaseAuthUser((fbUser) => {
      if (!active || !fbUser || !fbUser.emailVerified) return;
      if (profileRef.current || signingOutRef.current || exchangePromiseRef.current) return;
      void fbUser
        .getIdToken()
        .then((idToken) => exchangeFirebaseToken(idToken, true))
        .catch(() => undefined);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [exchangeFirebaseToken, refreshCatalog, refreshProfile]);

  // Keep active user sessions alive across long coding sessions and reconnects
  useEffect(() => {
    if (!profile) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void silentRefreshSession();
      }
    }, 1000 * 60 * 20); // Refresh every 20 minutes

    const handleOnline = () => {
      void silentRefreshSession();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void silentRefreshSession();
      }
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [profile, silentRefreshSession]);

  const signInWithPassword = useCallback(
    async (identifier: string, password: string) => {
      setAuthError(null);
      const data = await apiFetch<{ token?: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      setAuthToken(data.token || null);
      applyUser(data.user);
      await refreshCatalog();
    },
    [applyUser, refreshCatalog],
  );

  const registerAccount = useCallback(
    async (username: string, email: string, password: string) => {
      setAuthError(null);
      const data = await apiFetch<{ token?: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          email: email.trim(),
          password,
        }),
      });
      setAuthToken(data.token || null);
      applyUser(data.user);
      await refreshCatalog();
    },
    [applyUser, refreshCatalog],
  );

  const completeAdminSetup = useCallback(
    async (username: string, email: string, password: string) => {
      const data = await apiFetch<{ token?: string; user: UserProfile }>('/api/admin/setup', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          email: email.trim(),
          password,
        }),
      });
      setAuthToken(data.token || null);
      applyUser(data.user);
      await refreshCatalog();
    },
    [applyUser, refreshCatalog],
  );

  const signInWithGoogle = useCallback(async (): Promise<UserProfile> => {
    setAuthError(null);
    const { idToken } = await signInWithGooglePopup();
    const user = await exchangeFirebaseToken(idToken, true);
    if (!user) {
      throw new Error('Google sign-in could not be verified. Please try again.');
    }
    await refreshCatalog();
    return user;
  }, [exchangeFirebaseToken, refreshCatalog]);

  const logout = useCallback(async () => {
    signingOutRef.current = true;
    try {
      await Promise.all([
        apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined),
        signOutFirebaseQuietly(),
      ]);
      setAuthToken(null);
      applyUser(null);
    } finally {
      window.setTimeout(() => {
        signingOutRef.current = false;
      }, 500);
    }
  }, [applyUser]);

  const updateUserProfileData = useCallback(
    async (updates: {
      displayName?: string;
      username?: string;
      bio?: string;
      avatarUrl?: string;
      theme?: ThemeMode;
    }) => {
      const data = await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });
      applyUser(data.user);
    },
    [applyUser],
  );

  const changeAccountPassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
    },
    [],
  );

  const requestPasswordReset = useCallback(async (email: string) => {
    const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim() }),
    });
    return res.message;
  }, []);

  const resetPasswordWithToken = useCallback(async (token: string, newPassword: string) => {
    const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token: token.trim(), newPassword }),
    });
    setAuthToken(null);
    applyUser(null);
    return res.message;
  }, [applyUser]);

  const deleteCurrentAccount = useCallback(async () => {
    await apiFetch('/api/auth/account', { method: 'DELETE' });
    setAuthToken(null);
    applyUser(null);
  }, [applyUser]);

  const getIdToken = useCallback(async () => getAuthToken(), []);

  return (
    <AuthContext.Provider
      value={{
        profile,
        authReady,
        authError,
        clearAuthError,
        isAdmin,
        plans,
        modelConfigs,
        plugins,
        settings,
        refreshProfile,
        refreshCatalog,
        signInWithPassword,
        signInWithGoogle,
        registerAccount,
        completeAdminSetup,
        logout,
        updateUserProfileData,
        changeAccountPassword,
        requestPasswordReset,
        resetPasswordWithToken,
        deleteCurrentAccount,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
