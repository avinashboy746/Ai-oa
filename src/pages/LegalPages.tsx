import { useRouter } from '../contexts/RouterContext.tsx';

export function PrivacyPolicyPage() {
  return (
    <article className="mx-auto max-w-3xl px-6 py-16 space-y-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
        Privacy Policy
      </h1>
      <p className="text-xs text-slate-500 dark:text-slate-400">Effective Date: 2026</p>
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          1. Data We Collect
        </h2>
        <p>
          OA AI stores your account profile (username, display name, email, avatar, bio, theme preference), saved chat conversations, messages, and daily usage counters so your account stays synced across the web and installed PWA.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          2. AI Processing &amp; API Security
        </h2>
        <p>
          Prompts sent to OA AI V1 and OA AI V2 are forwarded strictly through our backend server to the configured AI provider adapter. Provider API keys are never exposed in client-side code or browser responses.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          3. Account Control &amp; Deletion
        </h2>
        <p>
          You may edit your profile, delete individual conversations, or permanently delete your account at any time from your Profile and Settings pages.
        </p>
      </section>
    </article>
  );
}

export function TermsOfServicePage() {
  return (
    <article className="mx-auto max-w-3xl px-6 py-16 space-y-6 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
      <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
        Terms of Service
      </h1>
      <p className="text-xs text-slate-500 dark:text-slate-400">Effective Date: 2026</p>
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          1. Platform Identity
        </h2>
        <p>
          OA AI V1 and OA AI V2 are OA AI&apos;s branded model tiers powered by administrator-configured external AI providers through server-side adapters.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          2. Acceptable Use
        </h2>
        <p>
          Do not abuse rate limits, attempt to bypass authentication or subscription boundaries, or generate harmful or illegal content. Generated code tested inside the Live Website Preview executes inside a sandboxed iframe for safety.
        </p>
      </section>
      <section className="space-y-2">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          3. Availability &amp; Quotas
        </h2>
        <p>
          Daily message quotas reset automatically each day. External AI provider rate limits or outages are surfaced directly as errors without simulated replies.
        </p>
      </section>
    </article>
  );
}

export function NotFoundPage() {
  const { navigate } = useRouter();
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center px-6 py-24 text-center">
      <p className="font-mono text-sm text-blue-600 dark:text-cyan-400">404</p>
      <h1 className="mt-2 font-display text-3xl font-bold text-slate-900 dark:text-white">
        Page not found
      </h1>
      <p className="mt-3 text-sm text-slate-600 dark:text-slate-400 max-w-md">
        The page you requested does not exist or may have moved.
      </p>
      <div className="mt-6 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate('/')}
          className="rounded-xl oa-gradient-bg px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 cursor-pointer"
        >
          Go Home
        </button>
        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Open Chat
        </button>
      </div>
    </div>
  );
}
