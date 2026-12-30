import { ShieldCheck } from 'lucide-react';
import { useEffect } from 'react';
import { OALogo } from '../components/OALogo.tsx';
import { SocialAuthButtons } from '../components/SocialAuthButtons.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';

const CARD_BASE =
  'w-full max-w-md rounded-3xl border border-[var(--oa-border)] bg-[var(--oa-card-bg)] p-8 sm:p-9 shadow-xl shadow-sky-950/20';

function OAuthCard({ title, subtitle }: { title: string; subtitle: string }) {
  const { navigate } = useRouter();
  const { profile, authReady } = useAuth();

  useEffect(() => {
    if (authReady && profile) {
      navigate('/chat', true);
    }
  }, [authReady, profile, navigate]);

  return (
    <div className="min-h-[100dvh] flex items-center justify-center px-5 py-12 bg-[var(--oa-page-bg)] text-[#0c1a2e] dark:text-white transition-colors">
      <div className={CARD_BASE}>
        <div className="text-center">
          <div className="relative flex justify-center">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-3 h-20 w-20 rounded-full bg-sky-500/20 blur-2xl"
            />
            <OALogo size={64} showWordmark={false} variant="gradient" className="relative" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold tracking-tight">
            {title}
          </h1>
          <p className="mt-2 text-sm text-[var(--oa-text-muted)] leading-relaxed">
            {subtitle}
          </p>
        </div>

        <div className="mt-8">
          <SocialAuthButtons onSuccess={() => navigate('/chat', true)} />
        </div>

        <div className="mt-6 flex items-center justify-center gap-1.5 text-[11px] text-[var(--oa-text-muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
          <span>Verified Google &amp; Discord sign-in with secure sessions</span>
        </div>

        <p className="mt-5 text-center text-[11px] text-[var(--oa-text-muted)] leading-relaxed">
          By continuing, you agree to our{' '}
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              navigate('/terms');
            }}
            className="underline hover:text-[#0c1a2e] dark:hover:text-white"
          >
            Terms
          </a>{' '}
          and{' '}
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              navigate('/privacy');
            }}
            className="underline hover:text-[#0c1a2e] dark:hover:text-white"
          >
            Privacy Policy
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export function LoginPage() {
  return (
    <OAuthCard
      title="Sign in to OA AI"
      subtitle="Continue securely with your Google or Discord account."
    />
  );
}

export function RegisterPage() {
  return (
    <OAuthCard
      title="Get started with OA AI"
      subtitle="Create your account instantly using Google or Discord."
    />
  );
}

export function ForgotPasswordPage() {
  return (
    <OAuthCard
      title="No password needed"
      subtitle="OA AI uses Google and Discord sign-in. Choose your provider below to access your account."
    />
  );
}
