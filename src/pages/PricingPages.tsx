import { Check, Info } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';

export function PricingPage() {
  const { plans, profile } = useAuth();
  const { navigate } = useRouter();

  const freePlan = plans.find((p) => p.id === 'free') ?? plans[0];
  const proPlan = plans.find((p) => p.id === 'premium') ?? plans[1] ?? plans[0];

  return (
    <div className="mx-auto max-w-5xl px-6 py-16 space-y-12">
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="font-display text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
          Subscription Plans
        </h1>
        <p className="mt-3 text-base text-slate-600 dark:text-slate-400">
          Start free with OA AI V1 and scale to OA AI V2 when you need deeper engineering reasoning and higher limits.
        </p>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        {plans.map((plan) => {
          const isCurrent = profile?.plan === plan.id;
          return (
            <div
              key={plan.id}
              className={`rounded-2xl p-8 border ${
                plan.id === 'premium'
                  ? 'border-blue-500/60 bg-white dark:bg-[#0F131E]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0B0F1A]'
              }`}
            >
              <div className="flex items-baseline justify-between gap-4">
                <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
                  {plan.name}
                </h2>
                <span className="font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  ${plan.monthlyPrice}
                  <span className="text-sm font-normal text-slate-500">/mo</span>
                </span>
              </div>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{plan.tagline}</p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700 dark:text-slate-300">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5">
                    <Check className="h-4 w-4 text-blue-600 dark:text-cyan-400 shrink-0 mt-0.5" />
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() =>
                  navigate(plan.id === 'premium' ? '/upgrade' : profile ? '/chat' : '/register')
                }
                className={`mt-8 w-full rounded-xl py-3 text-sm font-semibold transition-colors cursor-pointer ${
                  plan.id === 'premium'
                    ? 'oa-gradient-bg text-white hover:opacity-95'
                    : 'border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {isCurrent
                  ? 'Current Plan'
                  : plan.id === 'premium'
                    ? 'Upgrade to Premium'
                    : 'Start Free'}
              </button>
            </div>
          );
        })}
      </div>

      {/* Comparison Matrix */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500 dark:text-slate-400">
            <tr>
              <th className="px-6 py-4 font-semibold">Capability</th>
              <th className="px-6 py-4 font-semibold">{freePlan.name}</th>
              <th className="px-6 py-4 font-semibold">{proPlan.name}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            <tr>
              <td className="px-6 py-3.5">OA AI V1 (Fast Everyday)</td>
              <td className="px-6 py-3.5">Included</td>
              <td className="px-6 py-3.5">Included</td>
            </tr>
            <tr>
              <td className="px-6 py-3.5">OA AI V2 (Advanced Coding &amp; Reasoning)</td>
              <td className="px-6 py-3.5 text-slate-500">Locked</td>
              <td className="px-6 py-3.5 font-medium text-blue-600 dark:text-cyan-400">Included</td>
            </tr>
            <tr>
              <td className="px-6 py-3.5">Daily Message Limit</td>
              <td className="px-6 py-3.5 font-mono tabular-nums">{freePlan.dailyMessageLimit} / day</td>
              <td className="px-6 py-3.5 font-mono tabular-nums">{proPlan.dailyMessageLimit} / day</td>
            </tr>
            <tr>
              <td className="px-6 py-3.5">Saved Chat History</td>
              <td className="px-6 py-3.5 font-mono tabular-nums">{freePlan.historyLimit} chats</td>
              <td className="px-6 py-3.5 font-mono tabular-nums">{proPlan.historyLimit} chats</td>
            </tr>
            <tr>
              <td className="px-6 py-3.5">Sandboxed Live Website Preview</td>
              <td className="px-6 py-3.5">Included</td>
              <td className="px-6 py-3.5">Included</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function UpgradePage() {
  const { profile, plans } = useAuth();
  const { navigate } = useRouter();
  const proPlan = plans.find((p) => p.id === 'premium') ?? plans[1] ?? plans[0];

  return (
    <div className="mx-auto max-w-2xl px-6 py-16 space-y-6">
      <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
        Upgrade to {proPlan.name}
      </h1>
      <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
        Current subscription:{' '}
        <strong className="capitalize text-slate-900 dark:text-white">
          {profile?.plan || 'Guest'}
        </strong>
        . {proPlan.name} unlocks OA AI V2, {proPlan.dailyMessageLimit} daily messages, and up to{' '}
        {proPlan.historyLimit} persisted conversations.
      </p>

      <div className="rounded-2xl border border-blue-500/40 bg-blue-500/5 p-6 space-y-3">
        <div className="flex items-start gap-3">
          <Info className="h-5 w-5 text-blue-600 dark:text-cyan-400 shrink-0 mt-0.5" />
          <div className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
            <p className="font-semibold text-slate-900 dark:text-white">
              Payment provider not connected yet
            </p>
            <p>
              OA AI does not simulate payment success. To accept live Premium subscriptions, configure a billing provider (such as Stripe) using server-side environment variables (<code className="font-mono text-xs">STRIPE_SECRET_KEY</code>, <code className="font-mono text-xs">STRIPE_WEBHOOK_SECRET</code>) and update user plans via verified webhooks.
            </p>
            <p>
              In the meantime, platform administrators can grant or revoke Premium access directly inside the Admin Dashboard.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/pricing')}
          className="rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2.5 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Back to Plans
        </button>
        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="rounded-xl oa-gradient-bg px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
        >
          Return to Chat
        </button>
      </div>
    </div>
  );
}
