import {
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { UserAiConfigPublic, UserAiProviderMode } from '../types/oa.ts';

type EditableTab = 'openai' | 'anthropic' | 'custom';

interface ApiConfigModalProps {
  open: boolean;
  initialConfig: UserAiConfigPublic;
  onClose: () => void;
  onSaved: (config: UserAiConfigPublic) => void;
}

interface ProviderDraft {
  enabled: boolean;
  apiKey: string;
  clearKey: boolean;
  model: string;
  endpoint: string;
}

interface TestState {
  loading: boolean;
  ok?: boolean;
  message?: string;
}

export function ApiConfigModal({ open, initialConfig, onClose, onSaved }: ApiConfigModalProps) {
  const [activeProvider, setActiveProvider] = useState<UserAiProviderMode>(
    initialConfig.activeProvider,
  );
  const [activeTab, setActiveTab] = useState<EditableTab>(
    initialConfig.activeProvider === 'default' ? 'openai' : initialConfig.activeProvider,
  );

  const [drafts, setDrafts] = useState<Record<EditableTab, ProviderDraft>>({
    openai: {
      enabled: initialConfig.openai.enabled,
      apiKey: '',
      clearKey: false,
      model: initialConfig.openai.model || 'gpt-4o-mini',
      endpoint: '',
    },
    anthropic: {
      enabled: initialConfig.anthropic.enabled,
      apiKey: '',
      clearKey: false,
      model: initialConfig.anthropic.model || 'claude-sonnet-4-20250514',
      endpoint: '',
    },
    custom: {
      enabled: initialConfig.custom.enabled,
      apiKey: '',
      clearKey: false,
      model: initialConfig.custom.model || '',
      endpoint: initialConfig.custom.endpoint || '',
    },
  });

  const [showKey, setShowKey] = useState<Record<EditableTab, boolean>>({
    openai: false,
    anthropic: false,
    custom: false,
  });

  const [tests, setTests] = useState<Record<EditableTab, TestState>>({
    openai: { loading: false },
    anthropic: { loading: false },
    custom: { loading: false },
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setActiveProvider(initialConfig.activeProvider);
    setActiveTab(
      initialConfig.activeProvider === 'default' ? 'openai' : initialConfig.activeProvider,
    );
    setDrafts({
      openai: {
        enabled: initialConfig.openai.enabled,
        apiKey: '',
        clearKey: false,
        model: initialConfig.openai.model || 'gpt-4o-mini',
        endpoint: '',
      },
      anthropic: {
        enabled: initialConfig.anthropic.enabled,
        apiKey: '',
        clearKey: false,
        model: initialConfig.anthropic.model || 'claude-sonnet-4-20250514',
        endpoint: '',
      },
      custom: {
        enabled: initialConfig.custom.enabled,
        apiKey: '',
        clearKey: false,
        model: initialConfig.custom.model || '',
        endpoint: initialConfig.custom.endpoint || '',
      },
    });
    setShowKey({ openai: false, anthropic: false, custom: false });
    setTests({ openai: { loading: false }, anthropic: { loading: false }, custom: { loading: false } });
    setError(null);
  }, [open, initialConfig]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const updateDraft = (tab: EditableTab, patch: Partial<ProviderDraft>) => {
    setError(null);
    setTests((prev) => ({ ...prev, [tab]: { loading: false } }));
    setDrafts((prev) => ({ ...prev, [tab]: { ...prev[tab], ...patch } }));
  };

  const hasSavedKey = (tab: EditableTab) =>
    !drafts[tab].clearKey && initialConfig[tab].hasKey;

  const canActivate = (mode: UserAiProviderMode): boolean => {
    if (mode === 'default') return true;
    const d = drafts[mode];
    if (!d.enabled) return false;
    if (mode === 'custom') return Boolean(d.endpoint.trim());
    return Boolean(d.apiKey.trim() || hasSavedKey(mode));
  };

  const handleToggleProvider = (tab: EditableTab) => {
    const nextEnabled = !drafts[tab].enabled;
    updateDraft(tab, { enabled: nextEnabled });
    if (!nextEnabled && activeProvider === tab) {
      setActiveProvider('default');
    }
  };

  const handleTest = async (tab: EditableTab) => {
    const d = drafts[tab];
    setError(null);
    setTests((prev) => ({ ...prev, [tab]: { loading: true } }));
    try {
      const res = await apiFetch<{
        ok: boolean;
        latencyMs: number;
        model: string;
        error?: string;
      }>('/api/auth/ai-config/test', {
        method: 'POST',
        body: JSON.stringify({
          provider: tab,
          apiKey: d.apiKey.trim() || undefined,
          model: d.model.trim() || undefined,
          endpoint: tab === 'custom' ? d.endpoint.trim() : undefined,
        }),
      });
      setTests((prev) => ({
        ...prev,
        [tab]: {
          loading: false,
          ok: true,
          message: `Connected (${res.latencyMs}ms) using ${res.model}`,
        },
      }));
    } catch (err) {
      setTests((prev) => ({
        ...prev,
        [tab]: {
          loading: false,
          ok: false,
          message: err instanceof Error ? err.message : 'Connection test failed.',
        },
      }));
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ config: UserAiConfigPublic }>('/api/auth/ai-config', {
        method: 'PUT',
        body: JSON.stringify({
          activeProvider,
          openai: {
            enabled: drafts.openai.enabled,
            model: drafts.openai.model.trim(),
            clearKey: drafts.openai.clearKey,
            apiKey: drafts.openai.apiKey.trim() || undefined,
          },
          anthropic: {
            enabled: drafts.anthropic.enabled,
            model: drafts.anthropic.model.trim(),
            clearKey: drafts.anthropic.clearKey,
            apiKey: drafts.anthropic.apiKey.trim() || undefined,
          },
          custom: {
            enabled: drafts.custom.enabled,
            model: drafts.custom.model.trim(),
            endpoint: drafts.custom.endpoint.trim(),
            clearKey: drafts.custom.clearKey,
            apiKey: drafts.custom.apiKey.trim() || undefined,
          },
        }),
      });
      onSaved(res.config);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save API configuration.');
    } finally {
      setSaving(false);
    }
  };

  const tabMeta: Array<{ id: EditableTab; label: string; hint: string }> = [
    { id: 'openai', label: 'OpenAI', hint: 'GPT-4o & o-series' },
    { id: 'anthropic', label: 'Anthropic', hint: 'Claude models' },
    { id: 'custom', label: 'Custom / Local', hint: 'OpenAI-compatible URL' },
  ];

  const currentDraft = drafts[activeTab];
  const currentTest = tests[activeTab];
  const savedHint = !currentDraft.clearKey ? initialConfig[activeTab].keyHint : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="api-config-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0F131E] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl oa-gradient-bg text-white shrink-0">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="api-config-modal-title"
                className="font-display text-lg font-bold text-slate-900 dark:text-white"
              >
                API Configuration
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Toggle providers and connect your own API keys or compatible endpoints.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API configuration modal"
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Active Provider Routing */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Active Chat Provider
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'default', label: 'OA AI Default', icon: Sparkles },
                  { id: 'openai', label: 'OpenAI', icon: Zap },
                  { id: 'anthropic', label: 'Anthropic', icon: KeyRound },
                  { id: 'custom', label: 'Custom / Local', icon: Globe },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const selected = activeProvider === opt.id;
                const allowed = canActivate(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (opt.id !== 'default') setActiveTab(opt.id);
                      if (allowed) {
                        setError(null);
                        setActiveProvider(opt.id);
                      } else if (opt.id !== 'default') {
                        setError(
                          opt.id === 'custom'
                            ? 'Enable Custom / Local and enter an endpoint URL to activate it.'
                            : `Enable ${opt.label} and enter an API key to activate it.`,
                        );
                      }
                    }}
                    className={`flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      selected
                        ? 'border-blue-500 bg-blue-500/10 text-blue-700 dark:text-cyan-300 ring-1 ring-blue-500/40'
                        : allowed
                          ? 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          : 'border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-500 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="text-xs font-semibold leading-tight">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Provider Tabs */}
          <div className="space-y-4">
            <div className="flex gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-[#07090F] p-1">
              {tabMeta.map((tab) => {
                const isSelected = activeTab === tab.id;
                const enabled = drafts[tab.id].enabled;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex-1 flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-white dark:bg-[#0F131E] text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                      }`}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Tab Panel */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#07090F]/70 p-4 space-y-4">
              {/* Toggle Row */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {activeTab === 'openai'
                      ? 'OpenAI API'
                      : activeTab === 'anthropic'
                        ? 'Anthropic API'
                        : 'Custom / Local OpenAI-Compatible Endpoint'}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeTab === 'openai'
                      ? 'Routes directly to https://api.openai.com/v1 using your key.'
                      : activeTab === 'anthropic'
                        ? 'Routes directly to https://api.anthropic.com/v1 using your key.'
                        : 'Connect OpenRouter, Groq, Together, or a tunneled Ollama / LM Studio server.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={currentDraft.enabled}
                  aria-label={`Toggle ${activeTab} provider`}
                  onClick={() => handleToggleProvider(activeTab)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    currentDraft.enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      currentDraft.enabled ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Custom Endpoint Field */}
              {activeTab === 'custom' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="api-custom-endpoint"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Base URL
                  </label>
                  <input
                    id="api-custom-endpoint"
                    type="url"
                    value={currentDraft.endpoint}
                    onChange={(e) => updateDraft('custom', { endpoint: e.target.value })}
                    placeholder="https://openrouter.ai/api/v1"
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F131E] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/70"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    Use a public http(s) URL. For a local Ollama or LM Studio server running on your computer, expose it through a tunnel URL such as Cloudflare Tunnel or ngrok.
                  </p>
                </div>
              )}

              {/* API Key Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`api-key-${activeTab}`}
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    API Key {activeTab === 'custom' ? '(optional for open endpoints)' : ''}
                  </label>
                  {hasSavedKey(activeTab) && (
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                        Saved: {savedHint || 'encrypted'}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateDraft(activeTab, { clearKey: true, apiKey: '' })}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-red-500 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Remove</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="relative">
                  <input
                    id={`api-key-${activeTab}`}
                    type={showKey[activeTab] ? 'text' : 'password'}
                    autoComplete="off"
                    value={currentDraft.apiKey}
                    onChange={(e) =>
                      updateDraft(activeTab, { apiKey: e.target.value, clearKey: false })
                    }
                    placeholder={
                      hasSavedKey(activeTab)
                        ? 'Leave blank to keep saved key, or paste a new one'
                        : activeTab === 'openai'
                          ? 'sk-...'
                          : activeTab === 'anthropic'
                            ? 'sk-ant-...'
                            : 'Bearer token or API key'
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F131E] pl-3 pr-10 py-2 text-sm font-mono text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/70"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setShowKey((prev) => ({ ...prev, [activeTab]: !prev[activeTab] }))
                    }
                    aria-label={showKey[activeTab] ? 'Hide API key' : 'Show API key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                  >
                    {showKey[activeTab] ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Model Name Input */}
              <div className="space-y-1.5">
                <label
                  htmlFor={`api-model-${activeTab}`}
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Model Name
                </label>
                <input
                  id={`api-model-${activeTab}`}
                  type="text"
                  value={currentDraft.model}
                  onChange={(e) => updateDraft(activeTab, { model: e.target.value })}
                  placeholder={
                    activeTab === 'openai'
                      ? 'gpt-4o-mini'
                      : activeTab === 'anthropic'
                        ? 'claude-sonnet-4-20250514'
                        : 'llama-3.3-70b-versatile'
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F131E] px-3 py-2 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/70"
                />
              </div>

              {/* Test Connection */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  disabled={currentTest.loading}
                  onClick={() => void handleTest(activeTab)}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F131E] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {currentTest.loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wifi className="h-3.5 w-3.5" />
                  )}
                  <span>{currentTest.loading ? 'Testing...' : 'Test Connection'}</span>
                </button>

                {currentTest.message && (
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs ${
                      currentTest.ok
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {currentTest.ok && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                    <span>{currentTest.message}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Security Assurance */}
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-300">
            <Lock className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>
              Your API keys are encrypted on the server, never stored in your browser, and never sent back in plaintext after saving.
            </span>
          </div>

          {error && (
            <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-600 dark:text-red-300">
              {error}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="inline-flex items-center gap-2 rounded-xl oa-gradient-bg px-5 py-2 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>{saving ? 'Saving...' : 'Save Configuration'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
