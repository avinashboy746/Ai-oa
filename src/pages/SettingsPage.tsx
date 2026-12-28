import {
  Code2,
  Download,
  Gauge,
  Globe,
  LogOut,
  MessageSquare,
  ShieldCheck,
  Sliders,
  Trash2,
  User,
} from 'lucide-react';
import { useState } from 'react';
import { ModelBenchmarkTab } from '../components/ModelBenchmarkTab.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { UserAvatar } from '../components/UserAvatar.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { useTheme } from '../contexts/ThemeContext.tsx';
import { apiFetch, formatRecordDate } from '../lib/api.ts';
import {
  loadPreferences,
  savePreferences,
  type ChatMode,
  type OAPreferences,
  type PreferredLanguage,
} from '../lib/preferences.ts';

const CARD_CLS =
  'rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#151923] p-6';

export function SettingsPage() {
  const { navigate, query } = useRouter();
  const { theme, setTheme } = useTheme();
  const { profile, updateUserProfileData, logout } = useAuth();

  const [activeTab, setActiveTab] = useState<'general' | 'benchmarks'>(
    query.get('tab') === 'benchmarks' ? 'benchmarks' : 'general',
  );
  const [prefs, setPrefs] = useState<OAPreferences>(() => loadPreferences());

  const [exporting, setExporting] = useState(false);
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [privacyMsg, setPrivacyMsg] = useState<string | null>(null);
  const [prefSavedMsg, setPrefSavedMsg] = useState<string | null>(null);

  const updatePref = <K extends keyof OAPreferences>(key: K, value: OAPreferences[K]) => {
    const next = savePreferences({ [key]: value });
    setPrefs(next);
    setPrefSavedMsg('Preferences saved.');
    window.setTimeout(() => setPrefSavedMsg(null), 1800);
  };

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

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="mx-auto max-w-4xl px-6 py-10 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#11141c] dark:text-white">
            Settings
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-[#9298a8]">
            Manage your account, appearance, language, chat preferences, and model benchmarks.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Settings sections"
          className="inline-flex rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#11141c] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'general'}
            onClick={() => setActiveTab('general')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'general'
                ? 'bg-[#5865f2] text-white'
                : 'text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white'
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
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'benchmarks'
                ? 'bg-[#5865f2] text-white'
                : 'text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white'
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
          {/* Profile & Account Info */}
          <div className={`${CARD_CLS} space-y-4`}>
            <div className="flex items-center gap-2 text-[#11141c] dark:text-white">
              <User className="h-4 w-4 text-[#5865f2] dark:text-[#7986ff]" />
              <h2 className="font-display text-lg font-semibold">Profile &amp; Account</h2>
            </div>

            {profile ? (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div className="flex items-center gap-3.5 min-w-0">
                  <UserAvatar
                    src={profile.avatarUrl}
                    initials={profile.initials}
                    alt={profile.displayName}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-[#11141c] dark:text-white truncate">
                      {profile.displayName}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-[#9298a8] truncate">
                      @{profile.username} · {profile.email}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500 dark:text-[#9298a8] tabular-nums">
                      Plan: <span className="capitalize font-medium text-[#5865f2] dark:text-[#7986ff]">{profile.plan}</span> · Joined {formatRecordDate(profile.createdAt)} · {profile.totalMessages || 0} messages
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => navigate('/profile')}
                    className="rounded-xl border border-slate-300 dark:border-white/[0.1] px-3.5 py-2 text-xs font-semibold text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                  >
                    Edit Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/35 px-3.5 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <p className="text-sm text-slate-600 dark:text-[#9298a8]">
                  Sign in to sync your profile, conversations, and preferences.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="rounded-xl oa-gradient-bg px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            )}
          </div>

          {/* Appearance */}
          <div className={`${CARD_CLS} space-y-4`}>
            <h2 className="font-display text-lg font-semibold text-[#11141c] dark:text-white">
              Theme
            </h2>
            <div className="grid grid-cols-2 gap-3 max-w-sm">
              {(['dark', 'light'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => handleTheme(mode)}
                  className={`rounded-xl border py-2.5 px-4 text-sm font-semibold capitalize transition-colors cursor-pointer ${
                    theme === mode
                      ? 'border-[#5865f2] bg-[#5865f2]/15 text-[#5865f2] dark:text-[#b4bcff]'
                      : 'border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-[#9298a8] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  {mode} Mode
                </button>
              ))}
            </div>
          </div>

          {/* Language & Chat Preferences */}
          <div className={`${CARD_CLS} space-y-5`}>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[#11141c] dark:text-white">
                <Globe className="h-4 w-4 text-[#5865f2] dark:text-[#7986ff]" />
                <h2 className="font-display text-lg font-semibold">Language &amp; Chat Preferences</h2>
              </div>
              {prefSavedMsg && (
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {prefSavedMsg}
                </span>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9298a8]">
                Preferred Response Language
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {(
                  [
                    { id: 'auto', label: 'Auto Match' },
                    { id: 'en', label: 'English' },
                    { id: 'hi', label: 'Hindi (हिंदी)' },
                    { id: 'hinglish', label: 'Hinglish' },
                  ] as Array<{ id: PreferredLanguage; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => updatePref('language', item.id)}
                    className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                      prefs.language === item.id
                        ? 'border-[#5865f2] bg-[#5865f2]/15 text-[#5865f2] dark:text-[#b4bcff]'
                        : 'border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-[#9298a8] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9298a8]">
                Default Chat Mode
              </p>
              <div className="grid grid-cols-2 gap-2.5 max-w-md">
                {(
                  [
                    { id: 'chat', label: 'Normal Chat', icon: MessageSquare },
                    { id: 'coding', label: 'Coding Assistant', icon: Code2 },
                  ] as Array<{ id: ChatMode; label: string; icon: typeof MessageSquare }>
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => updatePref('defaultChatMode', item.id)}
                      className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                        prefs.defaultChatMode === item.id
                          ? 'border-[#5865f2] bg-[#5865f2]/15 text-[#5865f2] dark:text-[#b4bcff]'
                          : 'border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-[#9298a8] hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08] space-y-3">
              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-[#11141c] dark:text-white">
                    Auto-scroll to latest message
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#9298a8]">
                    Pauses automatically if you scroll up during long code replies.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.autoScroll}
                  onChange={(e) => updatePref('autoScroll', e.target.checked)}
                  className="h-4 w-4 accent-[#5865f2] cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-4 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-[#11141c] dark:text-white">
                    Auto-read AI replies aloud
                  </p>
                  <p className="text-xs text-slate-500 dark:text-[#9298a8]">
                    Uses speech playback automatically when a new reply finishes.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={prefs.autoReadReplies}
                  onChange={(e) => updatePref('autoReadReplies', e.target.checked)}
                  className="h-4 w-4 accent-[#5865f2] cursor-pointer"
                />
              </label>
            </div>
          </div>

          {/* Privacy & Data Safety */}
          <div className={`${CARD_CLS} space-y-4`}>
            <div className="flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-emerald-500 mt-0.5 shrink-0" />
              <div>
                <h2 className="font-display text-lg font-semibold text-[#11141c] dark:text-white">
                  Privacy &amp; Data Safety
                </h2>
                <p className="mt-1 text-xs text-slate-600 dark:text-[#9298a8] leading-relaxed">
                  Passwords are stored strictly as salted PBKDF2-SHA256 hashes, conversations are private per account, and AI API keys stay strictly on the server.
                </p>
              </div>
            </div>

            {profile ? (
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => void handleExportData()}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-white/[0.1] px-4 py-2 text-xs font-semibold text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{exporting ? 'Exporting...' : 'Download My Data (JSON)'}</span>
                </button>

                {!confirmClearChats ? (
                  <button
                    type="button"
                    onClick={() => setConfirmClearChats(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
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
                      className="rounded-xl border border-slate-300 dark:border-white/[0.1] px-3 py-2 text-xs text-[#11141c] dark:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-[#9298a8]">
                Sign in to download or clear your saved account data.
              </p>
            )}

            {privacyMsg && (
              <p className="text-xs rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 px-3 py-2">
                {privacyMsg}
              </p>
            )}
          </div>

          {/* Installable App */}
          <div className={`${CARD_CLS} space-y-4`}>
            <h2 className="font-display text-lg font-semibold text-[#11141c] dark:text-white">
              Install OA AI App (PWA)
            </h2>
            <p className="text-sm text-slate-600 dark:text-[#9298a8]">
              Install OA AI on desktop Chrome or mobile home screen for standalone window mode using the same account and chat history.
            </p>
            <PWAInstallButton variant="card" />
          </div>

          {/* Shortcuts */}
          <div className={`${CARD_CLS} flex flex-wrap gap-3`}>
            <button
              type="button"
              onClick={() => navigate('/chat')}
              className="rounded-xl border border-slate-300 dark:border-white/[0.1] px-4 py-2 text-sm font-medium text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Open Chat
            </button>
            <button
              type="button"
              onClick={() => navigate('/pricing')}
              className="rounded-xl border border-slate-300 dark:border-white/[0.1] px-4 py-2 text-sm font-medium text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Subscription Plans
            </button>
            <button
              type="button"
              onClick={() => navigate('/plugins')}
              className="rounded-xl border border-slate-300 dark:border-white/[0.1] px-4 py-2 text-sm font-medium text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Plugin Center
            </button>
          </div>
        </>
      )}
    </div>
  );
}
