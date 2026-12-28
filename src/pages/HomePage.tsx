import { ArrowRight, Code2, Eye, Layers, ShieldCheck, Smartphone, Terminal } from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { ReviewsSection } from '../components/ReviewsSection.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';

export function HomePage() {
  const { navigate } = useRouter();
  const { profile, plans } = useAuth();

  return (
    <div>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 dark:border-white/[0.08]">
        <div className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <div className="grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-[#5865f2] dark:text-[#7986ff]">
                OA AI Platform
              </p>
              <h1
                className="mt-4 font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-[#11141c] dark:text-white leading-[1.08]"
                style={{ textWrap: 'balance' }}
              >
                One AI. <span className="text-[#5865f2] dark:text-[#7986ff]">Unlimited Possibilities.</span>
              </h1>
              <p className="mt-6 text-base sm:text-lg text-slate-600 dark:text-[#9298a8] max-w-xl leading-relaxed">
                Switch between Normal Chat and Coding Assistant mode in Hindi, English, or Hinglish — complete with live website previews, resilient streaming, and clean developer tools.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => navigate(profile ? '/chat' : '/register')}
                  className="inline-flex items-center gap-2 rounded-xl oa-gradient-bg px-6 py-3 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{profile ? 'Launch AI Workspace' : 'Start Free Account'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <PWAInstallButton />
              </div>
              <p className="mt-6 text-xs text-slate-500 dark:text-[#9298a8]">
                Web &amp; installable PWA · Synced private chat history · Built by ØG CODES
              </p>
            </div>

            <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-[#11141c] min-h-[320px] lg:min-h-[420px]">
              <img
                src="/src/assets/images/oa_hero_backdrop_1798268315929.jpg"
                alt="OA AI workspace visualization"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#090b10]/90 via-[#090b10]/25 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6">
                <p className="text-xs font-medium text-[#7986ff]">Sandboxed Code &amp; Chat Workspace</p>
                <p className="mt-1 font-display text-lg font-semibold text-white">
                  Generate complete websites, preview them safely in desktop or mobile viewports, and export cleanly.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Models Showcase */}
      <section className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <div className="grid lg:grid-cols-12 gap-12 items-stretch">
          <div className="lg:col-span-5 flex flex-col justify-center">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#11141c] dark:text-white">
              Two branded models built for different speeds of thought
            </h2>
            <p className="mt-4 text-base text-slate-600 dark:text-[#9298a8] leading-relaxed">
              Switch models or toggle Coding Mode directly inside any conversation. All API keys stay strictly server-side behind streaming adapters with automatic timeout protection.
            </p>
            <div className="mt-8 space-y-6">
              <div className="pb-6 border-b border-slate-200 dark:border-white/[0.08]">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-lg font-semibold text-[#11141c] dark:text-white">
                    OA AI V1
                  </h3>
                  <span className="text-xs font-medium text-[#5865f2] dark:text-[#7986ff]">Free &amp; Premium</span>
                </div>
                <p className="mt-2 text-sm text-slate-600 dark:text-[#9298a8] leading-relaxed">
                  Fast everyday assistant tuned for Hindi, English, and Hinglish chat, Minecraft servers, Discord moderation, and quick coding answers.
                </p>
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-lg font-semibold text-[#11141c] dark:text-white">
                    OA AI V2
                  </h3>
                  <span className="text-xs font-medium text-[#5865f2] dark:text-[#b4bcff]">Premium Tier</span>
                </div>
                <p className="mt-2 text-sm text-slate-600 dark:text-[#9298a8] leading-relaxed">
                  Deep reasoning and engineering focus for full-stack apps, website generation, debugging, VPS scripts, and Minecraft plugins.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-slate-200 dark:border-white/[0.08] bg-[#11141c] min-h-[300px]">
            <img
              src="/src/assets/images/oa_models_showcase_1798268317422.jpg"
              alt="OA AI computing architecture"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="border-y border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11141c]">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#11141c] dark:text-white">
              Everything required to build, debug, and ship faster
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-[#9298a8]">
              Engineered specifically for developers, server owners, and creators — lightweight, responsive, and reliable on long coding tasks.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-10">
            {[
              {
                icon: Eye,
                title: 'Sandboxed Live Website Preview',
                desc: 'Generated HTML, CSS, and JavaScript opens in an isolated preview iframe with desktop, tablet, and mobile modes plus one-click export.',
              },
              {
                icon: Code2,
                title: 'Dedicated Coding Mode',
                desc: 'Switch seamlessly between Normal Chat and Coding Assistant mode with deferred highlighting so large code replies never freeze your browser.',
              },
              {
                icon: Layers,
                title: 'Crash-Safe Streaming',
                desc: 'AbortController cancellation, idle timeouts, buffered SSE flushing, partial reply preservation, and one-click retry without losing your prompt.',
              },
              {
                icon: Terminal,
                title: 'Extensible Tools & Plugins',
                desc: 'Enable approved plugins like Website Builder, Bug Fixer, Minecraft Assistant, Discord Assistant, and JSON Formatter.',
              },
              {
                icon: Smartphone,
                title: 'Website & Installable PWA',
                desc: 'Install OA AI on desktop Chrome or mobile home screen for standalone window mode sharing the exact same account and chat history.',
              },
              {
                icon: ShieldCheck,
                title: 'Practical Security Hygiene',
                desc: 'API keys stay strictly server-side, passwords use salted PBKDF2-SHA256 hashes, and sessions run on HttpOnly cookies.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="space-y-3">
                  <Icon className="h-5 w-5 text-[#5865f2] dark:text-[#7986ff]" />
                  <h3 className="font-display text-lg font-semibold text-[#11141c] dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-[#9298a8] leading-relaxed">
                    {item.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Community Reviews & Ratings */}
      <ReviewsSection />

      {/* Plans Preview */}
      <section className="mx-auto max-w-6xl px-6 py-20 lg:py-24">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-3xl font-bold tracking-tight text-[#11141c] dark:text-white">
              Simple, transparent plans
            </h2>
            <p className="mt-2 text-base text-slate-600 dark:text-[#9298a8]">
              Start free with OA AI V1 and upgrade when you need OA AI V2 and expanded limits.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/pricing')}
            className="text-sm font-semibold text-[#5865f2] dark:text-[#7986ff] hover:underline self-start sm:self-auto cursor-pointer"
          >
            Compare full limits →
          </button>
        </div>

        <div className="mt-10 grid md:grid-cols-2 gap-6">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className={`rounded-2xl p-8 border ${
                plan.id === 'premium'
                  ? 'border-[#5865f2]/60 bg-white dark:bg-[#151923]'
                  : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11141c]'
              }`}
            >
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-display text-xl font-bold text-[#11141c] dark:text-white">
                  {plan.name}
                </h3>
                <span className="font-display text-2xl font-bold tabular-nums text-[#11141c] dark:text-white">
                  ${plan.monthlyPrice}
                  <span className="text-sm font-normal text-slate-500 dark:text-[#9298a8]">/mo</span>
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600 dark:text-[#9298a8]">{plan.tagline}</p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <span className="text-[#5865f2] dark:text-[#7986ff] font-bold">·</span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => navigate(plan.id === 'premium' ? '/upgrade' : profile ? '/chat' : '/register')}
                className={`mt-8 w-full rounded-xl py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  plan.id === 'premium'
                    ? 'oa-gradient-bg text-white'
                    : 'border border-slate-300 dark:border-white/[0.1] text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                }`}
              >
                {plan.id === 'premium' ? 'Explore Premium' : 'Get Started Free'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
