import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { apiFetch, setAuthToken } from '../lib/api.ts';
import { signInWithGoogleRedirect } from '../lib/firebase.ts';

interface SocialAuthButtonsProps {
  onSuccess: () => void;
  disabled?: boolean;
}

function isTrustedOAuthOrigin(origin: string): boolean {
  return origin === window.location.origin;
}

function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function GoogleIcon() {
  return (
    <svg className="h-[18px] w-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29A7.12 7.12 0 0 1 4.9 12c0-.8.14-1.57.37-2.29V6.62H1.29A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

export function DiscordIcon({ className = 'h-[18px] w-[18px] shrink-0' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

export function SocialAuthButtons({ onSuccess, disabled = false }: SocialAuthButtonsProps) {
  const {
    signInWithGoogle,
    signInWithPassword,
    registerAccount,
    refreshProfile,
    refreshCatalog,
    authError,
    clearAuthError,
  } = useAuth();
  const [activeProvider, setActiveProvider] = useState<'google' | 'discord' | 'oa' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState<boolean | null>(null);
  const [showOALogin, setShowOALogin] = useState(false);
  const [oaMode, setOaMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (authError) {
      setError(authError);
      clearAuthError();
    }
  }, [authError, clearAuthError]);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    void apiFetch<{ googleOAuth?: boolean }>('/api/auth/providers')
      .then((res) => {
        if (active) setGoogleOAuthEnabled(Boolean(res.googleOAuth));
      })
      .catch(() => {
        if (active) setGoogleOAuthEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const urlAuthError = params.get('auth_error');
      if (urlAuthError) {
        setError(urlAuthError.slice(0, 220));
        params.delete('auth_error');
        const query = params.toString();
        const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore URL parse errors
    }
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setError(null);
        if (typeof event.data.token === 'string' && event.data.token.length >= 20) {
          setAuthToken(event.data.token);
        }
        void (async () => {
          try {
            const [user] = await Promise.all([refreshProfile(), refreshCatalog()]);
            if (user) {
              setActiveProvider(null);
              onSuccess();
            } else {
              setActiveProvider(null);
              setError(
                'Sign-in completed, but your browser session could not be verified. Please refresh and try again.',
              );
            }
          } catch {
            setActiveProvider(null);
            setError('Could not load your account after sign-in. Please try again.');
          }
        })();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setActiveProvider(null);
        setError(
          typeof event.data.error === 'string' && event.data.error
            ? event.data.error
            : 'Sign-in failed. Please try again.',
        );
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onSuccess, refreshCatalog, refreshProfile]);

  const startDirectOAuth = async (provider: 'google' | 'discord'): Promise<boolean> => {
    const usePopup = isRunningInIframe();
    const flow = usePopup ? 'popup' : 'redirect';
    const endpoint =
      provider === 'google'
        ? `/api/auth/google/url?flow=${flow}`
        : `/api/auth/discord/url?flow=${flow}`;
    const label = provider === 'google' ? 'Google' : 'Discord';
    const data = await apiFetch<{ url: string }>(endpoint);
    if (!data.url) throw new Error(`Unable to start ${label} sign-in.`);

    if (!usePopup) {
      window.location.assign(data.url);
      return true;
    }

    const popup = window.open(data.url, `oa_${provider}_oauth`, 'width=560,height=720');
    if (!popup) {
      setActiveProvider(null);
      setError(`Please allow popups for this site to sign in with ${label}.`);
      return false;
    }

    popupRef.current = popup;
    stopPolling();
    pollTimerRef.current = window.setInterval(() => {
      if (!popup.closed) return;
      stopPolling();
      popupRef.current = null;
      void (async () => {
        try {
          const [user] = await Promise.all([refreshProfile(), refreshCatalog()]);
          setActiveProvider(null);
          if (user) {
            onSuccess();
          }
        } catch {
          setActiveProvider(null);
        }
      })();
    }, 500);
    return true;
  };

  const handleGoogleSignIn = async () => {
    if (activeProvider || disabled) return;
    setError(null);
    setActiveProvider('google');
    let keepingLoader = false;
    try {
      let useDirectOAuth = googleOAuthEnabled;
      if (useDirectOAuth === null) {
        try {
          const providers = await apiFetch<{ googleOAuth?: boolean }>('/api/auth/providers');
          useDirectOAuth = Boolean(providers.googleOAuth);
          setGoogleOAuthEnabled(useDirectOAuth);
        } catch {
          useDirectOAuth = false;
        }
      }

      if (useDirectOAuth) {
        keepingLoader = await startDirectOAuth('google');
        return;
      }

      const user = await signInWithGoogle();
      if (user) onSuccess();
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setError(null);
      } else if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        try {
          keepingLoader = true;
          await signInWithGoogleRedirect();
          return;
        } catch {
          keepingLoader = false;
          setError('Please allow popups for this site to sign in with Google.');
        }
      } else if (code === 'auth/unauthorized-domain') {
        const host = window.location.hostname;
        setError(
          `Google sign-in is blocked for "${host}". Either add GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in Vercel, or add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`,
        );
      } else {
        setError(
          err instanceof Error ? err.message : 'Unable to sign in with Google. Please try again.',
        );
      }
    } finally {
      if (!keepingLoader) {
        setActiveProvider(null);
      }
    }
  };

  const handleDiscordSignIn = async () => {
    if (activeProvider || disabled) return;
    setError(null);
    setActiveProvider('discord');
    try {
      await startDirectOAuth('discord');
    } catch (err) {
      setActiveProvider(null);
      setError(
        err instanceof Error ? err.message : 'Unable to start Discord sign-in.',
      );
    }
  };

  const handleOASubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (activeProvider || disabled) return;
    setError(null);

    if (oaMode === 'login') {
      const cleanId = identifier.trim();
      if (!cleanId) {
        setError('Please enter your username or email.');
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      setActiveProvider('oa');
      try {
        await signInWithPassword(cleanId, password);
        onSuccess();
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Invalid username, email, or password.',
        );
      } finally {
        setActiveProvider(null);
      }
      return;
    }

    const cleanUser = username.trim();
    const cleanEmail = email.trim();
    if (cleanUser.length < 2) {
      setError('Username must be at least 2 characters.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setActiveProvider('oa');
    try {
      await registerAccount(cleanUser, cleanEmail, password);
      onSuccess();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not create your OA account. Please try again.',
      );
    } finally {
      setActiveProvider(null);
    }
  };

  const isBusy = disabled || activeProvider !== null;

  if (showOALogin) {
    return (
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setError(null);
              setShowOALogin(false);
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-[#8ea0bd] hover:text-[#0c1a2e] dark:hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back</span>
          </button>

          <div className="inline-flex items-center gap-2">
            <img
              src="/assets/v1-model-logo.png"
              alt="V1"
              className="h-5 w-5 rounded-md object-contain shrink-0"
            />
            <span className="text-sm font-semibold text-[#0c1a2e] dark:text-white">OA Login</span>
          </div>
        </div>

        <div className="grid grid-cols-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-100/80 dark:bg-white/[0.03] p-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setError(null);
              setOaMode('login');
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              oaMode === 'login'
                ? 'bg-white dark:bg-sky-500/20 text-[#0c1a2e] dark:text-sky-300 shadow-sm'
                : 'text-slate-500 dark:text-[#7e8ba1] hover:text-[#0c1a2e] dark:hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => {
              setError(null);
              setOaMode('register');
            }}
            className={`rounded-lg py-1.5 text-xs font-semibold transition-all cursor-pointer ${
              oaMode === 'register'
                ? 'bg-white dark:bg-sky-500/20 text-[#0c1a2e] dark:text-sky-300 shadow-sm'
                : 'text-slate-500 dark:text-[#7e8ba1] hover:text-[#0c1a2e] dark:hover:text-white'
            }`}
          >
            Create Account
          </button>
        </div>

        <form onSubmit={(e) => void handleOASubmit(e)} className="space-y-3" noValidate>
          {oaMode === 'login' ? (
            <div>
              <label
                htmlFor="oa-login-identifier"
                className="block text-xs font-medium text-slate-600 dark:text-[#96a6c0] mb-1.5"
              >
                Username or Email
              </label>
              <input
                id="oa-login-identifier"
                type="text"
                autoComplete="username"
                disabled={isBusy}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com or username"
                className="w-full rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.03] px-3.5 py-2.5 text-sm text-[#0c1a2e] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#5c687d] focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 transition-all disabled:opacity-60"
              />
            </div>
          ) : (
            <>
              <div>
                <label
                  htmlFor="oa-register-username"
                  className="block text-xs font-medium text-slate-600 dark:text-[#96a6c0] mb-1.5"
                >
                  Username
                </label>
                <input
                  id="oa-register-username"
                  type="text"
                  autoComplete="username"
                  disabled={isBusy}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Choose a username"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.03] px-3.5 py-2.5 text-sm text-[#0c1a2e] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#5c687d] focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 transition-all disabled:opacity-60"
                />
              </div>
              <div>
                <label
                  htmlFor="oa-register-email"
                  className="block text-xs font-medium text-slate-600 dark:text-[#96a6c0] mb-1.5"
                >
                  Email
                </label>
                <input
                  id="oa-register-email"
                  type="email"
                  autoComplete="email"
                  disabled={isBusy}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.03] px-3.5 py-2.5 text-sm text-[#0c1a2e] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#5c687d] focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 transition-all disabled:opacity-60"
                />
              </div>
            </>
          )}

          <div>
            <label
              htmlFor="oa-login-password"
              className="block text-xs font-medium text-slate-600 dark:text-[#96a6c0] mb-1.5"
            >
              Password
            </label>
            <div className="relative">
              <input
                id="oa-login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete={oaMode === 'login' ? 'current-password' : 'new-password'}
                disabled={isBusy}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password (min 6 chars)"
                className="w-full rounded-xl border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.03] pl-3.5 pr-10 py-2.5 text-sm text-[#0c1a2e] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#5c687d] focus:outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/20 transition-all disabled:opacity-60"
              />
              <button
                type="button"
                tabIndex={-1}
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isBusy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 py-3 px-4 text-[15px] font-semibold text-white shadow-lg shadow-sky-600/25 disabled:opacity-60 transition-all active:scale-[0.99] cursor-pointer"
          >
            {activeProvider === 'oa' ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" />
            ) : (
              <img
                src="/assets/v1-model-logo.png"
                alt="V1"
                className="h-5 w-5 rounded-md object-contain shrink-0"
              />
            )}
            <span>
              {activeProvider === 'oa'
                ? oaMode === 'login'
                  ? 'Signing in...'
                  : 'Creating account...'
                : oaMode === 'login'
                  ? 'Sign in with OA'
                  : 'Create OA Account'}
            </span>
          </button>
        </form>

        {error && (
          <p
            role="alert"
            className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 leading-relaxed"
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3">
        <button
          type="button"
          onClick={() => void handleDiscordSignIn()}
          disabled={isBusy}
          className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl border border-[#6c7bff]/35 bg-[#5b6bfa] hover:bg-[#4e5de8] py-3.5 px-4 text-[15px] font-semibold text-white shadow-lg shadow-[#5b6bfa]/20 disabled:opacity-60 transition-all active:scale-[0.99] cursor-pointer"
        >
          {activeProvider === 'discord' ? (
            <Loader2 className="h-[18px] w-[18px] animate-spin" />
          ) : (
            <DiscordIcon className="h-5 w-5 shrink-0" />
          )}
          <span>{activeProvider === 'discord' ? 'Connecting Discord...' : 'Continue with Discord'}</span>
        </button>

        <button
          type="button"
          onClick={() => void handleGoogleSignIn()}
          disabled={isBusy}
          className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.02] hover:bg-slate-50 dark:hover:bg-white/[0.06] py-3.5 px-4 text-[15px] font-semibold text-[#0c1a2e] dark:text-white disabled:opacity-60 transition-all active:scale-[0.99] cursor-pointer"
        >
          {activeProvider === 'google' ? (
            <Loader2 className="h-[18px] w-[18px] animate-spin" />
          ) : (
            <GoogleIcon />
          )}
          <span>{activeProvider === 'google' ? 'Connecting Google...' : 'Continue with Google'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setShowOALogin(true);
          }}
          disabled={isBusy}
          className="w-full inline-flex items-center justify-center gap-2.5 rounded-2xl border border-sky-500/35 bg-sky-500/[0.08] hover:bg-sky-500/[0.15] py-3.5 px-4 text-[15px] font-semibold text-[#0c1a2e] dark:text-sky-100 disabled:opacity-60 transition-all active:scale-[0.99] cursor-pointer"
        >
          <img
            src="/assets/v1-model-logo.png"
            alt="V1"
            className="h-5 w-5 rounded-md object-contain shrink-0"
          />
          <span>OA Login</span>
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 leading-relaxed"
        >
          {error}
        </p>
      )}
    </div>
  );
}
