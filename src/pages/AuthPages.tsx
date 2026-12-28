import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { OALogo } from '../components/OALogo.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';

const INPUT_BASE =
  'w-full rounded-xl border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] py-2.5 text-sm text-[#11141c] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#9298a8]/60 focus:outline-none focus:ring-2 focus:ring-[#5865f2]/60 focus:border-[#5865f2] disabled:opacity-60 transition-colors';

const CARD_BASE =
  'w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#151923] p-8 oa-blue-ring';

const LABEL_BASE =
  'block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9298a8] mb-1.5';

function getPasswordStrength(password: string): { score: number; label: string; color: string } {
  if (!password) return { score: 0, label: '', color: 'bg-slate-700' };
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;
  if (score <= 1) return { score: 1, label: 'Weak', color: 'bg-red-500' };
  if (score === 2) return { score: 2, label: 'Fair', color: 'bg-amber-500' };
  if (score === 3) return { score: 3, label: 'Strong', color: 'bg-emerald-500' };
  return { score: 4, label: 'Excellent', color: 'bg-[#5865f2]' };
}

function isValidEmailFormat(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

export function LoginPage() {
  const { navigate } = useRouter();
  const { signInWithPassword } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    setError(null);

    const cleanId = identifier.trim();
    if (!cleanId) {
      setError('Please enter your email address or username.');
      return;
    }
    if (cleanId.includes('@') && !isValidEmailFormat(cleanId)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    try {
      await signInWithPassword(cleanId, password);
      navigate('/chat');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to sign in. Please check your credentials and try again.',
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-6 py-16 bg-[#f4f5f9] dark:bg-[#090b10]">
      <div className={CARD_BASE}>
        <div className="text-center">
          <div className="flex justify-center">
            <OALogo size={40} showWordmark={false} />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#11141c] dark:text-white">
            Sign in to OA <span className="text-[#5865f2] dark:text-[#7986ff]">AI</span>
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#9298a8]">
            Secure access with encrypted passwords and HttpOnly sessions.
          </p>
        </div>

        <form onSubmit={(e) => void handleLogin(e)} className="mt-7 space-y-4" noValidate>
          <div>
            <label htmlFor="login-identifier" className={LABEL_BASE}>
              Email or Username
            </label>
            <div className="relative">
              <Mail className="pointer-events-none h-4 w-4 text-[#5865f2] dark:text-[#7986ff] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-identifier"
                type="text"
                autoComplete="username"
                required
                disabled={loading}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com or username"
                className={`${INPUT_BASE} pl-10 pr-3.5`}
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-[#9298a8]"
              >
                Password
              </label>
              <a
                href="/forgot-password"
                onClick={(e) => {
                  e.preventDefault();
                  navigate('/forgot-password');
                }}
                className="text-xs font-medium text-[#5865f2] dark:text-[#7986ff] hover:underline"
              >
                Forgot password?
              </a>
            </div>
            <div className="relative">
              <Lock className="pointer-events-none h-4 w-4 text-[#5865f2] dark:text-[#7986ff] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                disabled={loading}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className={`${INPUT_BASE} pl-10 pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#7986ff] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 leading-relaxed"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold disabled:opacity-60 transition-colors cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{loading ? 'Signing in...' : 'Sign In'}</span>
          </button>
        </form>

        <div className="mt-5 flex items-center justify-center gap-1.5 text-[11px] text-slate-500 dark:text-[#9298a8]">
          <ShieldCheck className="h-3.5 w-3.5 text-[#5865f2] dark:text-[#7986ff]" />
          <span>Protected by server-verified encrypted sessions</span>
        </div>

        <p className="mt-5 text-center text-sm text-slate-600 dark:text-[#9298a8]">
          New to OA AI?{' '}
          <a
            href="/register"
            onClick={(e) => {
              e.preventDefault();
              navigate('/register');
            }}
            className="font-semibold text-[#5865f2] dark:text-[#7986ff] hover:underline"
          >
            Create an account
          </a>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { navigate } = useRouter();
  const { registerAccount } = useAuth();
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const strength = getPasswordStrength(password);

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    setError(null);

    const cleanUsername = username.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (cleanUsername.length < 2 || cleanUsername.length > 40) {
      setError('Username must be between 2 and 40 characters.');
      return;
    }
    if (!/^[a-zA-Z0-9_.-]+$/.test(cleanUsername)) {
      setError('Username can only contain letters, numbers, dots, underscores, and hyphens.');
      return;
    }
    if (!isValidEmailFormat(cleanEmail)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    submittingRef.current = true;
    setLoading(true);
    try {
      await registerAccount(cleanUsername, cleanEmail, password);
      navigate('/chat');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to create account. Please try again.',
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-6 py-16 bg-[#f4f5f9] dark:bg-[#090b10]">
      <div className={CARD_BASE}>
        <div className="text-center">
          <div className="flex justify-center">
            <OALogo size={40} showWordmark={false} />
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#11141c] dark:text-white">
            Create your OA <span className="text-[#5865f2] dark:text-[#7986ff]">AI</span> Account
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#9298a8]">
            Private AI workspace with synced chat history and coding tools.
          </p>
        </div>

        <form onSubmit={(e) => void handleRegister(e)} className="mt-7 space-y-4" noValidate>
          <div>
            <label htmlFor="reg-username" className={LABEL_BASE}>
              Username
            </label>
            <div className="relative">
              <User className="pointer-events-none h-4 w-4 text-[#5865f2] dark:text-[#7986ff] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="reg-username"
                type="text"
                autoComplete="username"
                required
                disabled={loading}
                minLength={2}
                maxLength={40}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="alex_dev"
                className={`${INPUT_BASE} pl-10 pr-3.5`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className={LABEL_BASE}>
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none h-4 w-4 text-[#5865f2] dark:text-[#7986ff] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="reg-email"
                type="email"
                autoComplete="email"
                required
                disabled={loading}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={`${INPUT_BASE} pl-10 pr-3.5`}
              />
            </div>
          </div>

          <div>
            <label htmlFor="reg-password" className={LABEL_BASE}>
              Password
            </label>
            <div className="relative">
              <Lock className="pointer-events-none h-4 w-4 text-[#5865f2] dark:text-[#7986ff] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                disabled={loading}
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className={`${INPUT_BASE} pl-10 pr-10`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#7986ff] cursor-pointer"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {password && (
              <div className="mt-2 flex items-center gap-2">
                <div className="flex flex-1 gap-1">
                  {[1, 2, 3, 4].map((lvl) => (
                    <span
                      key={lvl}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        lvl <= strength.score ? strength.color : 'bg-slate-300 dark:bg-white/[0.1]'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[10px] font-semibold text-slate-500 dark:text-[#9298a8]">
                  {strength.label}
                </span>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="reg-confirm-password" className={LABEL_BASE}>
              Confirm Password
            </label>
            <input
              id="reg-confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              disabled={loading}
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter your password"
              className={`${INPUT_BASE} px-3.5`}
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 leading-relaxed"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold disabled:opacity-60 transition-colors cursor-pointer"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{loading ? 'Creating account...' : 'Create Account'}</span>
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-slate-600 dark:text-[#9298a8]">
          Already have an account?{' '}
          <a
            href="/login"
            onClick={(e) => {
              e.preventDefault();
              navigate('/login');
            }}
            className="font-semibold text-[#5865f2] dark:text-[#7986ff] hover:underline"
          >
            Sign in
          </a>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { navigate, query } = useRouter();
  const { requestPasswordReset, resetPasswordWithToken } = useAuth();

  const initialToken = query.get('token') || '';
  const [step, setStep] = useState<'request' | 'reset'>(initialToken ? 'reset' : 'request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(initialToken);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const submittingRef = useRef(false);

  const handleRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    setError(null);
    setMessage(null);
    if (!isValidEmailFormat(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    submittingRef.current = true;
    setLoading(true);
    try {
      const msg = await requestPasswordReset(email);
      setMessage(msg);
      setStep('reset');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to request password reset.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || loading) return;
    setError(null);
    setMessage(null);
    if (!token.trim()) {
      setError('Please enter your single-use reset token.');
      return;
    }
    if (newPassword.length < 6) {
      setError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    submittingRef.current = true;
    setLoading(true);
    try {
      const msg = await resetPasswordWithToken(token, newPassword);
      setMessage(msg);
      setNewPassword('');
      setConfirmPassword('');
      setToken('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired reset token.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-6 py-16 bg-[#f4f5f9] dark:bg-[#090b10]">
      <div className={`${CARD_BASE} space-y-6`}>
        <div className="text-center">
          <div className="flex justify-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#5865f2] text-white">
              <KeyRound className="h-5 w-5" />
            </div>
          </div>
          <h1 className="mt-4 font-display text-2xl font-bold text-[#11141c] dark:text-white">
            {step === 'request' ? 'Reset Your Password' : 'Enter Reset Token'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-[#9298a8]">
            {step === 'request'
              ? 'We will generate a single-use expiring reset token for your account.'
              : 'Paste your single-use token and choose a new password.'}
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] p-1">
          {(['request', 'reset'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setStep(tab);
                setError(null);
              }}
              className={`flex-1 rounded-lg py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                step === tab
                  ? 'bg-[#5865f2] text-white'
                  : 'text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white'
              }`}
            >
              {tab === 'request' ? '1. Request Token' : '2. Set New Password'}
            </button>
          ))}
        </div>

        {step === 'request' ? (
          <form onSubmit={(e) => void handleRequest(e)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="forgot-email" className={LABEL_BASE}>
                Account Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                disabled={loading}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={`${INPUT_BASE} px-3.5`}
              />
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
            {message && (
              <p className="flex items-start gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{message}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{loading ? 'Sending...' : 'Request Reset Token'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleReset(e)} className="space-y-4" noValidate>
            <div>
              <label htmlFor="reset-token" className={LABEL_BASE}>
                Reset Token
              </label>
              <input
                id="reset-token"
                type="text"
                required
                disabled={loading}
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="Paste your 30-minute reset token"
                className={`${INPUT_BASE} px-3.5 font-mono`}
              />
            </div>

            <div>
              <label htmlFor="reset-password" className={LABEL_BASE}>
                New Password
              </label>
              <div className="relative">
                <input
                  id="reset-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  disabled={loading}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className={`${INPUT_BASE} pl-3.5 pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-[#7986ff] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reset-confirm" className={LABEL_BASE}>
                Confirm New Password
              </label>
              <input
                id="reset-confirm"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                disabled={loading}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className={`${INPUT_BASE} px-3.5`}
              />
            </div>

            {error && (
              <p role="alert" className="rounded-xl bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
            {message && (
              <p className="flex items-start gap-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{message}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{loading ? 'Updating password...' : 'Update Password'}</span>
            </button>
          </form>
        )}

        <button
          type="button"
          onClick={() => navigate('/login')}
          className="w-full rounded-xl border border-slate-300 dark:border-white/[0.1] py-2.5 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
        >
          Back to Sign In
        </button>
      </div>
    </div>
  );
}
