import { useEffect } from 'react';
import { OA_BLUE_LOGO_SRC } from '../components/OALogo.tsx';
import { SocialAuthButtons } from '../components/SocialAuthButtons.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';

function AnimatedBrandEmblem() {
  return (
    <div className="relative flex h-24 w-24 items-center justify-center mx-auto oa-logo-float">
      {/* Breathing sky-blue ambient halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 rounded-full bg-gradient-to-tr from-sky-500/35 via-blue-500/20 to-cyan-300/35 blur-2xl oa-halo-pulse"
      />
      {/* Rotating orbital conic ring */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-full p-[2px] oa-ring-spin"
        style={{
          background:
            'conic-gradient(from 0deg, rgba(56,189,248,0.95), rgba(37,99,235,0.2), rgba(14,165,233,0.12), rgba(125,211,252,0.95))',
        }}
      >
        <div className="h-full w-full rounded-full bg-[#f0f6fc] dark:bg-[#060911]" />
      </div>
      {/* Inner blue brand emblem */}
      <div className="relative flex h-[78px] w-[78px] items-center justify-center overflow-hidden rounded-full ring-1 ring-white/15 shadow-lg shadow-sky-950/60">
        <img
          src={OA_BLUE_LOGO_SRC}
          alt="OA AI"
          draggable={false}
          className="h-full w-full object-cover select-none scale-[1.03]"
        />
      </div>
    </div>
  );
}

function OAuthCard({ title, subtitle }: { title: string; subtitle: string }) {
  const { navigate } = useRouter();
  const { profile, authReady } = useAuth();
  const year = new Date().getFullYear();

  useEffect(() => {
    if (authReady && profile) {
      navigate('/chat', true);
    }
  }, [authReady, profile, navigate]);

  if (!authReady || profile) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#f0f6fc] dark:bg-[#060911] text-[#0c1a2e] dark:text-white transition-colors">
        <div
          className="h-9 w-9 animate-spin rounded-full border-2 border-sky-500/25 border-t-sky-500"
          role="status"
          aria-label="Checking session"
        />
      </div>
    );
  }

  return (
    <div className="relative min-h-[100dvh] flex flex-col items-center justify-center overflow-hidden px-5 py-12 bg-[#f0f6fc] dark:bg-[#060911] text-[#0c1a2e] dark:text-white transition-colors">
      {/* Subtle top-center ambient blue glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[12%] left-1/2 -translate-x-1/2 h-80 w-80 sm:h-96 sm:w-96 rounded-full bg-sky-500/[0.09] dark:bg-sky-500/[0.11] blur-[90px]"
      />

      <div className="relative z-10 w-full max-w-[420px] flex flex-col items-center">
        {/* Animated Logo + Wide Brand Name + by ØG CODES */}
        <div className="text-center oa-fade-up">
          <AnimatedBrandEmblem />
          <h1 className="mt-6 font-display text-[36px] sm:text-[42px] font-extrabold tracking-[0.07em] leading-none text-[#0c1a2e] dark:text-white">
            OA{' '}
            <span className="bg-gradient-to-r from-sky-500 to-blue-500 bg-clip-text text-transparent">
              AI
            </span>
          </h1>
          <p className="mt-2.5 text-sm font-medium tracking-wide text-slate-500 dark:text-[#7e8ba1]">
            by ØG CODES
          </p>
        </div>

        {/* Sleek Minimal Sign-In Card */}
        <div
          className="mt-9 w-full rounded-[28px] border border-slate-200/90 dark:border-white/[0.09] bg-white/90 dark:bg-[#0c101a]/90 backdrop-blur-xl p-7 sm:p-8 shadow-2xl shadow-sky-950/15 dark:shadow-black/60 oa-fade-up"
          style={{ animationDelay: '90ms' }}
        >
          <div className="text-left">
            <h2 className="font-display text-[22px] font-bold tracking-tight text-[#0c1a2e] dark:text-white">
              {title}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-[#7e8ba1]">
              {subtitle}
            </p>
          </div>

          <div className="mt-7">
            <SocialAuthButtons onSuccess={() => navigate('/chat', true)} />
          </div>
        </div>

        {/* Clean Footer Credit */}
        <div
          className="mt-8 text-center space-y-1.5 text-xs text-slate-500 dark:text-[#5c687d] oa-fade-up"
          style={{ animationDelay: '160ms' }}
        >
          <p>
            By signing in you agree to our{' '}
            <a
              href="/terms"
              onClick={(e) => {
                e.preventDefault();
                navigate('/terms');
              }}
              className="hover:text-[#0c1a2e] dark:hover:text-[#9cb0cc] underline underline-offset-2 transition-colors"
            >
              terms
            </a>
            {' '}and{' '}
            <a
              href="/privacy"
              onClick={(e) => {
                e.preventDefault();
                navigate('/privacy');
              }}
              className="hover:text-[#0c1a2e] dark:hover:text-[#9cb0cc] underline underline-offset-2 transition-colors"
            >
              privacy
            </a>
            .
          </p>
          <p>© {year} ØG CODES · OA AI</p>
        </div>
      </div>
    </div>
  );
}

export function LoginPage() {
  return (
    <OAuthCard
      title="Sign in to continue"
      subtitle="Session stays active for 7 days."
    />
  );
}

export function RegisterPage() {
  return (
    <OAuthCard
      title="Sign in to continue"
      subtitle="Session stays active for 7 days."
    />
  );
}

export function ForgotPasswordPage() {
  return (
    <OAuthCard
      title="Sign in to continue"
      subtitle="No password needed — choose Discord or Google below."
    />
  );
}
