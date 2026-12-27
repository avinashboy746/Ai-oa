import { ArrowRight, Check, Lock } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { MediaVaultSection } from '../components/MediaVaultSection.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { apiFetch } from '../lib/api.ts';
import type { UserPluginState } from '../types/oa.ts';

export function ToolsPage() {
  const { plugins, profile } = useAuth();
  const { navigate } = useRouter();
  const [jsonInput, setJsonInput] = useState('{"platform":"OA AI","models":["OA AI V1","OA AI V2"]}');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(jsonInput);
      setJsonInput(JSON.stringify(parsed, null, 2));
      setJsonError(null);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : 'Invalid JSON');
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-12 space-y-12">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          AI Tools
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Launch specialized assistant workflows directly inside OA AI Chat.
        </p>
      </div>

      <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
        {plugins.map((tool) => {
          const locked = tool.isPremium && profile?.plan !== 'premium';
          return (
            <div
              key={tool.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 flex flex-col justify-between gap-5"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span>{tool.category}</span>
                  {tool.isPremium && (
                    <span className="text-purple-600 dark:text-purple-400 font-medium inline-flex items-center gap-1">
                      {locked && <Lock className="h-3 w-3" />}
                      Premium
                    </span>
                  )}
                </div>
                <h2 className="mt-2 font-display text-lg font-bold text-slate-900 dark:text-white">
                  {tool.name}
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                  {tool.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/chat?tool=${encodeURIComponent(tool.id)}`)}
                className="inline-flex items-center justify-between rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span>Open in Chat</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Quick Built-in JSON Formatter */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Quick JSON Formatter
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Validate and pretty-print JSON locally right in your browser.
            </p>
          </div>
          <button
            type="button"
            onClick={handleFormatJson}
            className="rounded-xl oa-gradient-bg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
          >
            Format JSON
          </button>
        </div>
        <textarea
          value={jsonInput}
          onChange={(e) => setJsonInput(e.target.value)}
          rows={6}
          className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] p-4 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {jsonError && <p className="text-xs text-red-500">{jsonError}</p>}
      </div>

      {/* Private Media & Document Manager */}
      <MediaVaultSection />
    </div>
  );
}

export function PluginsPage() {
  const { plugins, profile } = useAuth();
  const { navigate } = useRouter();
  const [userPlugins, setUserPlugins] = useState<Record<string, UserPluginState>>({});
  const [categoryFilter, setCategoryFilter] = useState('All');

  useEffect(() => {
    if (!profile) return;
    const loadStates = async () => {
      try {
        const data = await apiFetch<{ states: UserPluginState[] }>('/api/user-plugins');
        const map: Record<string, UserPluginState> = {};
        for (const s of data.states) map[s.pluginId] = s;
        setUserPlugins(map);
      } catch {
        setUserPlugins({});
      }
    };
    void loadStates();
  }, [profile]);

  const categories = useMemo(() => {
    const set = new Set<string>(['All']);
    plugins.forEach((p) => set.add(p.category));
    return Array.from(set);
  }, [plugins]);

  const filtered = plugins.filter((p) => categoryFilter === 'All' || p.category === categoryFilter);

  const toggleInstall = async (pluginId: string, defaultEnabled: boolean) => {
    if (!profile) {
      navigate('/login');
      return;
    }
    const existing = userPlugins[pluginId];
    const nextInstalled = existing ? !existing.installed : true;
    const nextEnabled = nextInstalled ? (existing ? existing.enabled : defaultEnabled || true) : false;
    const data = await apiFetch<{ state: UserPluginState }>(
      `/api/user-plugins/${encodeURIComponent(pluginId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ installed: nextInstalled, enabled: nextEnabled }),
      },
    );
    setUserPlugins((prev) => ({ ...prev, [pluginId]: data.state }));
  };

  const toggleEnable = async (pluginId: string) => {
    if (!profile) return;
    const existing = userPlugins[pluginId];
    const nextEnabled = !(existing?.enabled ?? false);
    const data = await apiFetch<{ state: UserPluginState }>(
      `/api/user-plugins/${encodeURIComponent(pluginId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ installed: true, enabled: nextEnabled }),
      },
    );
    setUserPlugins((prev) => ({ ...prev, [pluginId]: data.state }));
  };

  return (
    <div className="mx-auto max-w-6xl px-6 py-12 space-y-8">
      <div>
        <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
          Plugin Center
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
          Install and toggle administrator-approved OA AI plugins. Arbitrary third-party code execution is blocked for safety.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              categoryFilter === cat
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                : 'border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        {filtered.map((plugin) => {
          const state = userPlugins[plugin.id];
          const installed = state?.installed ?? plugin.enabledByDefault;
          const enabled = state?.enabled ?? plugin.enabledByDefault;

          return (
            <div
              key={plugin.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 space-y-4"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {plugin.category} · v{plugin.version}
                    {plugin.isPremium ? ' · Premium' : ''}
                  </p>
                  <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {plugin.name}
                  </h2>
                </div>
                <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium shrink-0">
                  <Check className="h-3.5 w-3.5" />
                  Approved
                </span>
              </div>

              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {plugin.description}
              </p>

              <p className="text-xs text-slate-500 dark:text-slate-500">
                Permissions: {plugin.permissions.join(', ')}
              </p>

              <div className="flex items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => void toggleInstall(plugin.id, plugin.enabledByDefault)}
                  className={`rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
                    installed
                      ? 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      : 'oa-gradient-bg text-white'
                  }`}
                >
                  {installed ? 'Remove' : 'Install'}
                </button>
                {installed && (
                  <button
                    type="button"
                    onClick={() => void toggleEnable(plugin.id)}
                    className={`rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
                      enabled
                        ? 'bg-emerald-600/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    {enabled ? 'Enabled' : 'Disabled'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
