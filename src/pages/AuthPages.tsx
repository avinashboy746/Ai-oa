import { ShieldCheck } from 'lucide-react';
import { useEffect } from 'react';
import { OALogo } from '../components/OALogo.tsx';
import { SocialAuthButtons } from '../components/SocialAuthButtons.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';

const CARD_BASE =
  'w-full max-w-md rounded-3xl border border-[var(--oa-border)] bg-[var(--oa-card-bg)] p-8 sm:p-9 shadow-xl shadow-black/20';

function OAuthCard({ title, subtitle }: { title: string; subtitle: string }) {
  const { navigate } = useRouter();
  const { profile, authReady } = useAuth();

  useEffect(() => {
    if (authReady && profile) {
      navigate('/chat', true);
    }
  }, [authReady, profile, navigate]);

  return (
    <div className="min-h-[100dvh] flex items-center justify-center px-5 py-12 bg-[var(--oa-page-bg)] text-[#11141c] dark:text-white transition-colors">
      <div className={CARD_BASE}>
        <div className="text-center">
          <div className="flex justify-center">
            <OALogo size={52} showWordmark={false} variant="gradient" />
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
          <ShieldCheck className="h-3.5 w-3.5 text-[#5865f2] dark:text-[#7986ff] shrink-0" />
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
            className="underline hover:text-[#11141c] dark:hover:text-white"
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
            className="underline hover:text-[#11141c] dark:hover:text-white"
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
