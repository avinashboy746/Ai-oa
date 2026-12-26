import { Eye, EyeOff, KeyRound, Lock, Shield, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ModelStudioPanel } from '../components/admin/ModelStudioPanel.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { apiFetch } from '../lib/api.ts';
import type {
  AuditLog,
  ModelConfig,
  ProviderId,
  ProviderStatus,
  SubscriptionPlan,
  SystemSettings,
  ThinkingLevel,
  UserProfile,
} from '../types/oa.ts';

type AdminTab = 'overview' | 'models' | 'studio' | 'users' | 'plans' | 'plugins' | 'settings';

export function AdminPage() {
  const { navigate } = useRouter();
  const {
    profile,
    isAdmin,
    authReady,
    plans,
    modelConfigs,
    plugins,
    settings,
    refreshCatalog,
    signInWithPassword,
    completeAdminSetup,
  } = useAuth();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [providerStatuses, setProviderStatuses] = useState<ProviderStatus[]>([]);
  const [totalChats, setTotalChats] = useState(0);
  const [totalMessages, setTotalMessages] = useState(0);
  const [reviewsCount, setReviewsCount] = useState(0);
  const [averageRating, setAverageRating] = useState(0);

  const [editingModels, setEditingModels] = useState<ModelConfig[]>(modelConfigs);
  const [editingPlans, setEditingPlans] = useState<SubscriptionPlan[]>(plans);
  const [editingSettings, setEditingSettings] = useState<SystemSettings>(settings);

  const [newPluginName, setNewPluginName] = useState('');
  const [newPluginCategory, setNewPluginCategory] = useState('Development');
  const [newPluginDesc, setNewPluginDesc] = useState('');
  const [newPluginPrompt, setNewPluginPrompt] = useState('');
  const [newPluginPremium, setNewPluginPremium] = useState(false);

  // Admin gate (first-run setup vs sign-in)
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);
  const [gateIdentifier, setGateIdentifier] = useState('');
  const [gateUsername, setGateUsername] = useState('');
  const [gateEmail, setGateEmail] = useState('');
  const [gatePassword, setGatePassword] = useState('');
  const [gateConfirm, setGateConfirm] = useState('');
  const [gateShowPass, setGateShowPass] = useState(false);
  const [gateBusy, setGateBusy] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);

  // Edit User (Email / Username / Password Reset) modal
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editNewPassword, setEditNewPassword] = useState('');
  const [editShowPass, setEditShowPass] = useState(false);
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => setEditingModels(modelConfigs), [modelConfigs]);
  useEffect(() => setEditingPlans(plans), [plans]);
  useEffect(() => setEditingSettings(settings), [settings]);

  useEffect(() => {
    if (!isAdmin && authReady) {
      void apiFetch<{ setupRequired: boolean }>('/api/admin/status')
        .then((d) => setSetupRequired(Boolean(d.setupRequired)))
        .catch(() => setSetupRequired(false));
    }
  }, [isAdmin, authReady]);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const data = await apiFetch<{
        users: UserProfile[];
        totalChats: number;
        totalMessages: number;
        reviewsCount?: number;
        averageRating?: number;
        auditLogs: AuditLog[];
        providers: ProviderStatus[];
      }>('/api/admin/overview');
      setUsersList(data.users);
      setTotalChats(data.totalChats);
      setTotalMessages(data.totalMessages);
      setReviewsCount(data.reviewsCount ?? 0);
      setAverageRating(data.averageRating ?? 0);
      setAuditLogs(data.auditLogs);
      setProviderStatuses(data.providers);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to load admin overview.');
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isAdmin) {
      void loadAdminData();
    }
  }, [isAdmin, loadAdminData]);

  const handleAdminSetupSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setGateError(null);
    if (gateUsername.trim().length < 2) {
      setGateError('Username must be at least 2 characters.');
      return;
    }
    if (!gateEmail.trim().includes('@')) {
      setGateError('Please enter a valid admin email address.');
      return;
    }
    if (gatePassword.length < 6) {
      setGateError('Password must be at least 6 characters.');
      return;
    }
    if (gatePassword !== gateConfirm) {
      setGateError('Passwords do not match.');
      return;
    }
    setGateBusy(true);
    try {
      await completeAdminSetup(gateUsername, gateEmail, gatePassword);
      setSetupRequired(false);
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Unable to complete admin setup.');
    } finally {
      setGateBusy(false);
    }
  };

  const handleAdminLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setGateError(null);
    if (!gateIdentifier.trim() || !gatePassword) {
      setGateError('Enter your admin username or email and password.');
      return;
    }
    setGateBusy(true);
    try {
      await signInWithPassword(gateIdentifier, gatePassword);
      // If signed-in account is not admin, show clear feedback
      const check = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      if (check.user.role !== 'admin') {
        setGateError('This account does not have administrator privileges.');
      }
      setGatePassword('');
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Invalid username/email or password.');
    } finally {
      setGateBusy(false);
    }
  };

  const openEditUserModal = (u: UserProfile) => {
    setEditingUser(u);
    setEditUsername(u.username);
    setEditEmail(u.email);
    setEditNewPassword('');
    setEditShowPass(false);
    setEditError(null);
  };

  const handleSaveUserCredentials = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditError(null);
    if (editNewPassword && editNewPassword.length < 6) {
      setEditError('New password must be at least 6 characters long.');
      return;
    }
    setEditBusy(true);
    try {
      const payload: { username?: string; email?: string; password?: string } = {
        username: editUsername.trim(),
        email: editEmail.trim(),
      };
      if (editNewPassword.length > 0) {
        payload.password = editNewPassword;
      }
      const res = await apiFetch<{ user: UserProfile }>(
        `/api/admin/users/${encodeURIComponent(editingUser.uid)}`,
        {
          method: 'PATCH',
          body: JSON.stringify(payload),
        },
      );
      setUsersList((prev) => prev.map((x) => (x.uid === editingUser.uid ? res.user : x)));
      setStatusMsg(
        `Updated credentials for ${res.user.username}${editNewPassword ? ' (password reset)' : ''}.`,
      );
      setEditingUser(null);
      setEditNewPassword('');
      await loadAdminData();
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update user credentials.');
    } finally {
      setEditBusy(false);
    }
  };

  const logAdminAction = async () => {
    // Audit logs are recorded automatically server-side
  };

  const handleSeedDefaults = async () => {
    try {
      await apiFetch('/api/admin/seed-defaults', { method: 'POST' });
      await refreshCatalog();
      await loadAdminData();
      setStatusMsg('Default OA AI catalog restored.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to initialize defaults.');
    }
  };

  const handleSaveModel = async (cfg: ModelConfig) => {
    try {
      await apiFetch(`/api/admin/models/${encodeURIComponent(cfg.id)}`, {
        method: 'PUT',
        body: JSON.stringify(cfg),
      });
      await refreshCatalog();
      await loadAdminData();
      setStatusMsg(`Saved ${cfg.displayName} configuration.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to save model configuration.');
    }
  };

  const handleSavePlan = async (plan: SubscriptionPlan) => {
    try {
      await apiFetch(`/api/admin/plans/${encodeURIComponent(plan.id)}`, {
        method: 'PUT',
        body: JSON.stringify(plan),
      });
      await refreshCatalog();
      await loadAdminData();
      setStatusMsg(`Saved ${plan.name}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to save plan.');
    }
  };

  const handleToggleUserStatus = async (u: UserProfile) => {
    const nextStatus = u.status === 'active' ? 'banned' : 'active';
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(u.uid)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      setUsersList((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, status: nextStatus } : x)));
      setStatusMsg(`${u.displayName} is now ${nextStatus}.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  const handleToggleUserPlan = async (u: UserProfile) => {
    const nextPlan = u.plan === 'free' ? 'premium' : 'free';
    try {
      await apiFetch(`/api/admin/users/${encodeURIComponent(u.uid)}`, {
        method: 'PATCH',
        body: JSON.stringify({ plan: nextPlan }),
      });
      setUsersList((prev) => prev.map((x) => (x.uid === u.uid ? { ...x, plan: nextPlan } : x)));
      setStatusMsg(`${u.displayName} moved to ${nextPlan} plan.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to update user plan.');
    }
  };

  const handleSaveSettings = async () => {
    try {
      await apiFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(editingSettings),
      });
      await refreshCatalog();
      await loadAdminData();
      setStatusMsg('Global system settings updated.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to update system settings.');
    }
  };

  const handleCreatePlugin = async () => {
    const cleanName = newPluginName.trim();
    if (!cleanName) return;
    try {
      await apiFetch('/api/admin/plugins', {
        method: 'POST',
        body: JSON.stringify({
          name: cleanName,
          category: newPluginCategory,
          description: newPluginDesc,
          systemPromptAddon: newPluginPrompt,
          isPremium: newPluginPremium,
        }),
      });
      setNewPluginName('');
      setNewPluginDesc('');
      setNewPluginPrompt('');
      await refreshCatalog();
      await loadAdminData();
      setStatusMsg(`Added plugin "${cleanName}".`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to add plugin.');
    }
  };

  const handleDeletePlugin = async (pluginId: string) => {
    try {
      await apiFetch(`/api/admin/plugins/${encodeURIComponent(pluginId)}`, {
        method: 'DELETE',
      });
      await refreshCatalog();
      await loadAdminData();
      setStatusMsg('Plugin removed.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Unable to remove plugin.');
    }
  };

  if (!authReady || (!isAdmin && setupRequired === null)) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="h-8 w-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md px-6 py-16">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-7 space-y-6">
          <div className="text-center space-y-2">
            <div className="mx-auto h-11 w-11 rounded-xl bg-blue-600/10 text-blue-600 dark:text-cyan-400 flex items-center justify-center">
              {setupRequired ? <Shield className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {setupRequired ? 'Create Admin Account' : 'Administrator Sign In'}
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {setupRequired
                ? 'One-time setup: choose your admin username, email, and password. After this, setup locks automatically.'
                : 'Sign in with your administrator username or email and password.'}
            </p>
          </div>

          {profile && !setupRequired && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-700 dark:text-amber-300">
              Signed in as <strong>{profile.username}</strong> (standard user). Enter admin credentials below to switch.
            </div>
          )}

          {setupRequired ? (
            <form onSubmit={handleAdminSetupSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Admin Username
                </label>
                <input
                  type="text"
                  required
                  value={gateUsername}
                  onChange={(e) => setGateUsername(e.target.value)}
                  placeholder="e.g. oa_owner"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Admin Email
                </label>
                <input
                  type="email"
                  required
                  value={gateEmail}
                  onChange={(e) => setGateEmail(e.target.value)}
                  placeholder="admin@example.com"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Admin Password
                </label>
                <div className="relative">
                  <input
                    type={gateShowPass ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={gatePassword}
                    onChange={(e) => setGatePassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setGateShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Toggle password visibility"
                  >
                    {gateShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Confirm Password
                </label>
                <input
                  type={gateShowPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={gateConfirm}
                  onChange={(e) => setGateConfirm(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {gateError && (
                <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                  {gateError}
                </p>
              )}

              <button
                type="submit"
                disabled={gateBusy}
                className="w-full rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {gateBusy ? 'Creating Admin...' : 'Create Admin Account'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleAdminLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Admin Username or Email
                </label>
                <input
                  type="text"
                  required
                  value={gateIdentifier}
                  onChange={(e) => setGateIdentifier(e.target.value)}
                  placeholder="Username or email"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={gateShowPass ? 'text' : 'password'}
                    required
                    value={gatePassword}
                    onChange={(e) => setGatePassword(e.target.value)}
                    placeholder="Enter admin password"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setGateShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Toggle password visibility"
                  >
                    {gateShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {gateError && (
                <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                  {gateError}
                </p>
              )}

              <button
                type="submit"
                disabled={gateBusy}
                className="w-full rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
              >
                {gateBusy ? 'Verifying...' : 'Unlock Admin Panel'}
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={() => navigate('/')}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            Return Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-6 py-10 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Admin Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Manage OA AI models, user emails &amp; passwords, plans, plugins, and platform settings.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleSeedDefaults()}
          className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Initialize Default Catalog
        </button>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg(null)} className="cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 dark:border-slate-800 pb-3">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'models', label: 'Models & Providers' },
            { id: 'studio', label: 'Model Studio' },
            { id: 'users', label: 'Users & Passwords' },
            { id: 'plans', label: 'Plans' },
            { id: 'plugins', label: 'Plugins' },
            { id: 'settings', label: 'Settings & Logs' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview */}
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Registered Users', value: usersList.length },
              { label: 'Total Chats', value: totalChats },
              { label: 'Total Messages', value: totalMessages },
              {
                label: 'Reviews & Avg Rating',
                value: reviewsCount > 0 ? `${averageRating.toFixed(1)}★ (${reviewsCount})` : '0',
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5"
              >
                <p className="text-xs text-slate-500 dark:text-slate-400">{kpi.label}</p>
                <p className="mt-1.5 font-display text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {kpi.value}
                </p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Server Provider Availability
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                API keys are read strictly from server environment variables and are never sent to the browser.
              </p>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {providerStatuses.map((p) => (
                <div key={p.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-medium text-slate-900 dark:text-white">{p.label}</p>
                    <p className="text-xs text-slate-500">{p.endpointLabel}</p>
                  </div>
                  <span
                    className={`text-xs font-semibold ${
                      p.configured ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {p.configured ? 'Configured' : 'Not Configured'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Models */}
      {tab === 'models' && (
        <div className="space-y-6">
          {editingModels.map((cfg, idx) => (
            <div
              key={cfg.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {cfg.displayName} Routing
              </h2>
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Primary Provider</label>
                  <select
                    value={cfg.provider}
                    onChange={(e) => {
                      const next = [...editingModels];
                      next[idx] = { ...cfg, provider: e.target.value as ProviderId };
                      setEditingModels(next);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm"
                  >
                    <option value="oa_self_hosted">OA AI V1 Self-Hosted (Qwen3 0.6B)</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="custom">Custom Endpoint</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Fallback Provider</label>
                  <select
                    value={cfg.fallbackProvider}
                    onChange={(e) => {
                      const next = [...editingModels];
                      next[idx] = {
                        ...cfg,
                        fallbackProvider: e.target.value as 'none' | ProviderId,
                      };
                      setEditingModels(next);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm"
                  >
                    <option value="none">None</option>
                    <option value="oa_self_hosted">OA AI V1 Self-Hosted (Qwen3 0.6B)</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="custom">Custom Endpoint</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Provider Model ID</label>
                  <input
                    type="text"
                    value={cfg.modelName}
                    onChange={(e) => {
                      const next = [...editingModels];
                      next[idx] = { ...cfg, modelName: e.target.value };
                      setEditingModels(next);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Reasoning Level</label>
                  <select
                    value={cfg.thinkingLevel}
                    onChange={(e) => {
                      const next = [...editingModels];
                      next[idx] = { ...cfg, thinkingLevel: e.target.value as ThinkingLevel };
                      setEditingModels(next);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm"
                  >
                    <option value="minimal">Minimal (Fastest)</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">System Guidance</label>
                <textarea
                  rows={3}
                  value={cfg.systemPrompt}
                  onChange={(e) => {
                    const next = [...editingModels];
                    next[idx] = { ...cfg, systemPrompt: e.target.value };
                    setEditingModels(next);
                  }}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleSaveModel(cfg)}
                className="rounded-xl oa-gradient-bg px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save {cfg.displayName}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Model Studio */}
      {tab === 'studio' && (
        <ModelStudioPanel
          onStatus={(msg) => setStatusMsg(msg)}
          onLogAdminAction={logAdminAction}
        />
      )}

      {/* Users & Passwords */}
      {tab === 'users' && (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-left text-xs text-slate-500">
              <tr>
                <th className="px-5 py-3">User</th>
                <th className="px-5 py-3">Role</th>
                <th className="px-5 py-3">Plan</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Messages</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {usersList.map((u) => (
                <tr key={u.uid}>
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {u.displayName}{' '}
                      <span className="text-xs font-mono text-slate-400">@{u.username}</span>
                    </p>
                    <p className="text-xs text-slate-500">{u.email}</p>
                  </td>
                  <td className="px-5 py-3.5 capitalize text-xs font-semibold">
                    {u.role === 'admin' ? (
                      <span className="text-purple-600 dark:text-purple-400">Admin</span>
                    ) : (
                      <span className="text-slate-500">User</span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 capitalize">{u.plan}</td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`text-xs font-medium capitalize ${
                        u.status === 'active'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-500'
                      }`}
                    >
                      {u.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right font-mono tabular-nums">{u.totalMessages}</td>
                  <td className="px-5 py-3.5 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEditUserModal(u)}
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-500/40 px-2.5 py-1 text-xs font-medium text-blue-600 dark:text-cyan-400 hover:bg-blue-500/10 cursor-pointer"
                    >
                      <KeyRound className="h-3 w-3" />
                      <span>Edit Email / Pass</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleUserPlan(u)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {u.plan === 'free' ? 'Grant Premium' : 'Set Free'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleUserStatus(u)}
                      className="rounded-lg border border-red-500/40 px-2.5 py-1 text-xs text-red-500 hover:bg-red-500/10 cursor-pointer"
                    >
                      {u.status === 'active' ? 'Ban' : 'Unban'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Plans */}
      {tab === 'plans' && (
        <div className="grid md:grid-cols-2 gap-6">
          {editingPlans.map((plan, idx) => (
            <div
              key={plan.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold capitalize text-slate-900 dark:text-white">
                {plan.name}
              </h2>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Monthly Price ($)</label>
                  <input
                    type="number"
                    min={0}
                    value={plan.monthlyPrice}
                    onChange={(e) => {
                      const next = [...editingPlans];
                      next[idx] = { ...plan, monthlyPrice: Number(e.target.value) };
                      setEditingPlans(next);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Daily Messages</label>
                  <input
                    type="number"
                    min={1}
                    value={plan.dailyMessageLimit}
                    onChange={(e) => {
                      const next = [...editingPlans];
                      next[idx] = { ...plan, dailyMessageLimit: Number(e.target.value) };
                      setEditingPlans(next);
                    }}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={plan.allowV2}
                  onChange={(e) => {
                    const next = [...editingPlans];
                    next[idx] = { ...plan, allowV2: e.target.checked };
                    setEditingPlans(next);
                  }}
                />
                <span>Allow OA AI V2 access</span>
              </label>
              <button
                type="button"
                onClick={() => void handleSavePlan(plan)}
                className="rounded-xl oa-gradient-bg px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Save {plan.name}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Plugins */}
      {tab === 'plugins' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Add Approved Plugin
            </h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Plugin name"
                value={newPluginName}
                onChange={(e) => setNewPluginName(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
              />
              <input
                type="text"
                placeholder="Category"
                value={newPluginCategory}
                onChange={(e) => setNewPluginCategory(e.target.value)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
              />
            </div>
            <input
              type="text"
              placeholder="Short description"
              value={newPluginDesc}
              onChange={(e) => setNewPluginDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
            />
            <textarea
              rows={2}
              placeholder="System prompt guidance for this plugin"
              value={newPluginPrompt}
              onChange={(e) => setNewPluginPrompt(e.target.value)}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={newPluginPremium}
                  onChange={(e) => setNewPluginPremium(e.target.checked)}
                />
                <span>Premium only</span>
              </label>
              <button
                type="button"
                onClick={() => void handleCreatePlugin()}
                className="rounded-xl oa-gradient-bg px-5 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Approve &amp; Add Plugin
              </button>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] divide-y divide-slate-200 dark:divide-slate-800">
            {plugins.map((pl) => (
              <div key={pl.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                <div>
                  <p className="font-medium text-sm text-slate-900 dark:text-white">{pl.name}</p>
                  <p className="text-xs text-slate-500">
                    {pl.category} · v{pl.version}
                    {pl.isPremium ? ' · Premium' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeletePlugin(pl.id)}
                  className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 cursor-pointer"
                  title="Remove plugin"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Settings & Audit Logs */}
      {tab === 'settings' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              System Controls
            </h2>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={editingSettings.maintenanceMode}
                onChange={(e) =>
                  setEditingSettings({ ...editingSettings, maintenanceMode: e.target.checked })
                }
              />
              <span>Maintenance mode (blocks normal user chat requests)</span>
            </label>
            <label className="flex items-center gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={editingSettings.announcementActive}
                onChange={(e) =>
                  setEditingSettings({ ...editingSettings, announcementActive: e.target.checked })
                }
              />
              <span>Show top announcement banner</span>
            </label>
            <input
              type="text"
              value={editingSettings.announcementText}
              onChange={(e) =>
                setEditingSettings({ ...editingSettings, announcementText: e.target.value })
              }
              maxLength={240}
              placeholder="Announcement banner message..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => void handleSaveSettings()}
              className="rounded-xl oa-gradient-bg px-5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Save System Settings
            </button>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Audit Logs
              </h2>
            </div>
            {auditLogs.length === 0 ? (
              <div className="p-6 text-xs text-slate-500">No audit entries recorded yet.</div>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {auditLogs.map((log) => (
                  <div key={log.id} className="px-6 py-3 flex items-center justify-between gap-4">
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-white">{log.action}</span>
                      <span className="text-slate-500"> — {log.details}</span>
                    </div>
                    <span className="font-mono text-slate-400">{log.targetType}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit User Email / Username / Password Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Edit User Credentials
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Update username, email, or reset password for <strong>{editingUser.displayName}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close modal"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUserCredentials} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Username</label>
                <input
                  type="text"
                  required
                  value={editUsername}
                  onChange={(e) => setEditUsername(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  New Password <span className="text-slate-400">(leave blank to keep current)</span>
                </label>
                <div className="relative">
                  <input
                    type={editShowPass ? 'text' : 'password'}
                    value={editNewPassword}
                    onChange={(e) => setEditNewPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setEditShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    aria-label="Toggle password visibility"
                  >
                    {editShowPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {editError && (
                <p className="rounded-lg bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
                  {editError}
                </p>
              )}

              <div className="flex items-center gap-3 pt-1">
                <button
                  type="submit"
                  disabled={editBusy}
                  className="flex-1 rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {editBusy ? 'Saving...' : 'Save Changes'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
