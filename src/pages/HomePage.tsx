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
      <section className="relative overflow-hidden border-b border-slate-200 dark:border-slate-800/80">
        <div className="mx-auto max-w-6xl px-6 py-20 lg:py-28">
          <div className="grid lg:grid-cols-12 gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-blue-600 dark:text-cyan-400">
                OA AI Platform
              </p>
              <h1
                className="mt-4 font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-slate-900 dark:text-white leading-[1.08]"
                style={{ textWrap: 'balance' }}
              >
                One AI. <span className="oa-gradient-text">Unlimited Possibilities.</span>
              </h1>
              <p className="mt-6 text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
                Meet OA AI V1 for fast everyday intelligence, Minecraft servers, and Discord bots — and OA AI V2 for deep reasoning, full-stack coding, and sandboxed live website previews.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => navigate(profile ? '/chat' : '/register')}
                  className="inline-flex items-center gap-2 rounded-xl oa-gradient-bg px-6 py-3 text-sm font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{profile ? 'Launch AI Workspace' : 'Start Free Account'}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <PWAInstallButton />
              </div>
              <p className="mt-6 text-xs text-slate-500 dark:text-slate-400">
                Available on web &amp; installable PWA · Synced chat history · Server-side API security
              </p>
            </div>

            <div className="lg:col-span-6 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0B1120] min-h-[320px] lg:min-h-[420px]">
              <img
                src="/src/assets/images/oa_hero_backdrop_1798268315929.jpg"
                alt="Architectural prism sculpture representing OA AI intelligence"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#07090F]/85 via-[#07090F]/20 to-transparent" />
              <div className="absolute bottom-6 left-6 right-6">
                <p className="text-xs font-medium text-cyan-300">Sandboxed Code &amp; Chat Workspace</p>
                <p className="mt-1 font-display text-lg font-semibold text-white">
                  Write full websites, preview them safely in desktop or mobile viewports, and export cleanly.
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
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Two branded models built for different speeds of thought
            </h2>
            <p className="mt-4 text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Switch models directly inside any conversation. Administrators control which external AI providers power each tier behind server-side adapters with automatic fallback.
            </p>
            <div className="mt-8 space-y-6">
              <div className="pb-6 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    OA AI V1
                  </h3>
                  <span className="text-xs font-medium text-blue-600 dark:text-cyan-400">Free &amp; Premium</span>
                </div>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Fast, witty everyday assistant tuned for general questions, Minecraft mechanics, Discord moderation, and quick coding answers.
                </p>
              </div>
              <div>
                <div className="flex items-baseline justify-between gap-4">
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    OA AI V2
                  </h3>
                  <span className="text-xs font-medium text-purple-600 dark:text-purple-400">Premium Tier</span>
                </div>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  Advanced reasoning and engineering focus for full-stack apps, website generation, debugging, VPS scripts, and Minecraft plugins.
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#0B1120] min-h-[300px]">
            <img
              src="/src/assets/images/oa_models_showcase_1798268317422.jpg"
              alt="OA AI computing monolith hardware visualization"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section className="border-y border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0B0F1A]">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <div className="max-w-2xl">
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Everything required to build, debug, and ship faster
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-400">
              Text-based AI engineered specifically for developers, server owners, and creators — no bloated gimmicks.
            </p>
          </div>

          <div className="mt-12 grid md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-10">
            {[
              {
                icon: Eye,
                title: 'Sandboxed Live Website Preview',
                desc: 'Generated HTML, CSS, and JavaScript launches in an isolated preview iframe with desktop, tablet, and mobile modes plus one-click export.',
              },
              {
                icon: Code2,
                title: '15+ Languages & Frameworks',
                desc: 'Complete support for TypeScript, React, Next.js, Node.js, Python, PHP, SQL, Java, C++, Minecraft plugins, Discord bots, and VPS scripts.',
              },
              {
                icon: Layers,
                title: 'Multi-Provider AI Routing',
                desc: 'Server-side adapters for Google Gemini, OpenAI, Anthropic, and custom OpenAI-compatible endpoints with automatic provider fallback.',
              },
              {
                icon: Terminal,
                title: 'Extensible Tools & Plugins',
                desc: 'Enable administrator-approved plugins like Website Builder, Bug Fixer, Minecraft Assistant, Discord Assistant, and JSON Formatter.',
              },
              {
                icon: Smartphone,
                title: 'Website & Installable PWA',
                desc: 'Install OA AI directly from Chrome or Safari home screen for standalone window mode sharing the exact same account and chat history.',
              },
              {
                icon: ShieldCheck,
                title: 'Practical Security Hygiene',
                desc: 'API keys remain strictly server-side, requests are rate-limited and validated, and generated previews never access your session origin.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="space-y-3">
                  <Icon className="h-5 w-5 text-blue-600 dark:text-cyan-400" />
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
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
            <h2 className="font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Simple, transparent plans
            </h2>
            <p className="mt-2 text-base text-slate-600 dark:text-slate-400">
              Start free with OA AI V1 and upgrade when you need OA AI V2 and expanded limits.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('/pricing')}
            className="text-sm font-semibold text-blue-600 dark:text-cyan-400 hover:underline self-start sm:self-auto cursor-pointer"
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
                  ? 'border-blue-500/50 bg-white dark:bg-[#0F131E]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F1A]'
              }`}
            >
              <div className="flex items-baseline justify-between gap-4">
                <h3 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  {plan.name}
                </h3>
                <span className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                  ${plan.monthlyPrice}
                  <span className="text-sm font-normal text-slate-500 dark:text-slate-400">/mo</span>
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{plan.tagline}</p>
              <ul className="mt-6 space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
                {plan.features.map((feat) => (
                  <li key={feat} className="flex items-start gap-2.5">
                    <span className="text-blue-600 dark:text-cyan-400 font-bold">·</span>
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => navigate(plan.id === 'premium' ? '/upgrade' : profile ? '/chat' : '/register')}
                className={`mt-8 w-full rounded-xl py-2.5 text-sm font-semibold transition-colors cursor-pointer ${
                  plan.id === 'premium'
                    ? 'oa-gradient-bg text-white hover:opacity-95'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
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
