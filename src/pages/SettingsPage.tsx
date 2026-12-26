import { Download, Gauge, KeyRound, Settings2, ShieldCheck, Sliders, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiConfigModal } from '../components/ApiConfigModal.tsx';
import { ModelBenchmarkTab } from '../components/ModelBenchmarkTab.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { useTheme } from '../contexts/ThemeContext.tsx';
import { apiFetch } from '../lib/api.ts';
import type { UserAiConfigPublic } from '../types/oa.ts';

const EMPTY_AI_CONFIG: UserAiConfigPublic = {
  activeProvider: 'default',
  openai: { enabled: false, hasKey: false, keyHint: '', model: 'gpt-4o-mini' },
  anthropic: { enabled: false, hasKey: false, keyHint: '', model: 'claude-sonnet-4-20250514' },
  custom: { enabled: false, hasKey: false, keyHint: '', model: '', endpoint: '' },
};

export function SettingsPage() {
  const { navigate, query } = useRouter();
  const { theme, setTheme } = useTheme();
  const { profile, updateUserProfileData } = useAuth();

  const [activeTab, setActiveTab] = useState<'general' | 'benchmarks'>(
    query.get('tab') === 'benchmarks' ? 'benchmarks' : 'general',
  );

  const [exporting, setExporting] = useState(false);
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [privacyMsg, setPrivacyMsg] = useState<string | null>(null);

  const [aiConfig, setAiConfig] = useState<UserAiConfigPublic>(EMPTY_AI_CONFIG);
  const [apiModalOpen, setApiModalOpen] = useState(false);
  const [apiMsg, setApiMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) {
      setAiConfig(EMPTY_AI_CONFIG);
      return;
    }
    let active = true;
    apiFetch<{ config: UserAiConfigPublic }>('/api/auth/ai-config')
      .then((res) => {
        if (active && res.config) setAiConfig(res.config);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [profile]);

  const activeProviderLabel =
    aiConfig.activeProvider === 'openai'
      ? `OpenAI (${aiConfig.openai.model || 'gpt-4o-mini'})`
      : aiConfig.activeProvider === 'anthropic'
        ? `Anthropic (${aiConfig.anthropic.model || 'claude-sonnet-4-20250514'})`
        : aiConfig.activeProvider === 'custom'
          ? `Custom Endpoint (${aiConfig.custom.model || 'default'})`
          : 'Default OA AI Engine';

  const enabledCount = [aiConfig.openai, aiConfig.anthropic, aiConfig.custom].filter(
    (p) => p.enabled,
  ).length;

  const handleTheme = (mode: 'dark' | 'light') => {
    setTheme(mode);
    if (profile) {
      void updateUserProfileData({ theme: mode }).catch(() => undefined);
    }
  };

  const handleExportData = async () => {
    if (!profile) {
      navigate('/login');
      return;
    }
    setExporting(true);
    setPrivacyMsg(null);
    try {
      const data = await apiFetch<Record<string, unknown>>('/api/auth/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `oa-ai-data-${profile.username}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setPrivacyMsg('Your data export downloaded successfully.');
    } catch (err) {
      setPrivacyMsg(err instanceof Error ? err.message : 'Unable to export data.');
    } finally {
      setExporting(false);
    }
  };

  const handleClearAllChats = async () => {
    if (!profile) return;
    setClearing(true);
    setPrivacyMsg(null);
    try {
      const res = await apiFetch<{ deletedCount: number }>('/api/conversations', {
        method: 'DELETE',
      });
      setConfirmClearChats(false);
      setPrivacyMsg(`Deleted ${res.deletedCount} saved conversation(s).`);
    } catch (err) {
      setPrivacyMsg(err instanceof Error ? err.message : 'Unable to clear chat history.');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-12 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Customize appearance, API providers, privacy controls, and compare OA AI V1 vs V2 speed.
          </p>
        </div>

        {/* Settings Tabs */}
        <div
          role="tablist"
          aria-label="Settings sections"
          className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-[#07090F] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            onClick={() => setActiveTab('general')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'general'
                ? 'bg-white dark:bg-[#0F131E] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>General</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'benchmarks'}
            onClick={() => setActiveTab('benchmarks')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'benchmarks'
                ? 'bg-white dark:bg-[#0F131E] text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Gauge className="h-3.5 w-3.5" />
            <span>Model Benchmarks</span>
          </button>
        </div>
      </div>

      {activeTab === 'benchmarks' ? (
        <ModelBenchmarkTab />
      ) : (
        <>
      {/* Appearance */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Appearance
        </h2>
        <div className="grid grid-cols-2 gap-3 max-w-sm">
          {(['dark', 'light'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => handleTheme(mode)}
              className={`rounded-xl border py-3 px-4 text-sm font-semibold capitalize transition-colors cursor-pointer ${
                theme === mode
                  ? 'border-blue-500 bg-blue-500/10 text-blue-600 dark:text-cyan-400'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {mode} Mode
            </button>
          ))}
        </div>
      </div>

      {/* API & Provider Configuration */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <KeyRound className="h-5 w-5 text-blue-500 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                API Configuration
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Connect your own OpenAI, Anthropic, or OpenAI-compatible endpoint. Keys stay encrypted on the server for your account only.
              </p>
            </div>
          </div>

          {profile ? (
            <button
              type="button"
              onClick={() => {
                setApiMsg(null);
                setApiModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl oa-gradient-bg px-4 py-2 text-xs font-semibold text-white hover:opacity-95 transition-opacity shrink-0 cursor-pointer"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>Configure APIs</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate('/login')}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 cursor-pointer"
            >
              Sign in to configure
            </button>
          )}
        </div>

        {profile && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#07090F]/70 px-4 py-3 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Active: </span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {activeProviderLabel}
              </span>
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Custom providers enabled: </span>
              <span className="font-semibold text-slate-900 dark:text-white">
                {enabledCount} / 3
              </span>
            </div>
          </div>
        )}

        {apiMsg && (
          <p className="text-xs rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3 py-2">
            {apiMsg}
          </p>
        )}
      </div>

      {/* Privacy & Data Safety */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 text-emerald-500 mt-0.5 shrink-0" />
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Privacy &amp; Data Safety
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Your password is stored strictly as a salted hash, conversations are isolated per account, and public reviews never display your email address.
            </p>
          </div>
        </div>

        {profile ? (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportData()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting ? 'Exporting...' : 'Download My Data (JSON)'}</span>
            </button>

            {!confirmClearChats ? (
              <button
                type="button"
                onClick={() => setConfirmClearChats(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-500 hover:bg-red-500/10 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear All My Chats</span>
              </button>
            ) : (
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  disabled={clearing}
                  onClick={() => void handleClearAllChats()}
                  className="rounded-xl bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                >
                  {clearing ? 'Deleting...' : 'Confirm Delete All'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearChats(false)}
                  className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-500">Sign in to download or clear your saved account data.</p>
        )}

        {privacyMsg && (
          <p className="text-xs rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 px-3 py-2">
            {privacyMsg}
          </p>
        )}
      </div>

      {/* Installable App */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
          Install OA AI App (PWA)
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Install OA AI on desktop Chrome or mobile home screen for standalone window mode using the same account and chat history.
        </p>
        <PWAInstallButton variant="card" />
      </div>

      {/* Shortcuts */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => navigate('/profile')}
          className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Manage Profile
        </button>
        <button
          type="button"
          onClick={() => navigate('/pricing')}
          className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Subscription Plans
        </button>
        <button
          type="button"
          onClick={() => navigate('/plugins')}
          className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Plugin Center
        </button>
      </div>
        </>
      )}

      <ApiConfigModal
        open={apiModalOpen}
        initialConfig={aiConfig}
        onClose={() => setApiModalOpen(false)}
        onSaved={(next) => {
          setAiConfig(next);
          setApiMsg('API configuration saved securely.');
        }}
      />
    </div>
  );
}
