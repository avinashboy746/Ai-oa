import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Download,
  FileText,
  Gauge,
  Globe,
  LogOut,
  MessageSquare,
  Palette,
  Puzzle,
  Shield,
  Sliders,
  Sparkles,
  Star,
  Trash2,
  User,
} from 'lucide-react';
import { useState } from 'react';
import { AppearanceSheet } from '../components/AppearanceSheet.tsx';
import { ModelBenchmarkTab } from '../components/ModelBenchmarkTab.tsx';
import { OALogo } from '../components/OALogo.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { ReviewsSection } from '../components/ReviewsSection.tsx';
import { UserAvatar } from '../components/UserAvatar.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { APPEARANCE_LABELS, useTheme } from '../contexts/ThemeContext.tsx';
import { apiFetch } from '../lib/api.ts';
import {
  loadPreferences,
  savePreferences,
  type ChatMode,
  type OAPreferences,
  type PreferredLanguage,
} from '../lib/preferences.ts';

const SECTION_LABEL_CLS =
  'px-1 text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--oa-text-muted)]';

const GROUP_CARD_CLS =
  'rounded-[20px] border border-[var(--oa-border)] bg-[var(--oa-card-bg)] overflow-hidden';

const ROW_CLS =
  'w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-black/[0.03] dark:hover:bg-white/[0.04] active:bg-black/[0.05] dark:active:bg-white/[0.06] cursor-pointer';

export function SettingsPage() {
  const { navigate, query } = useRouter();
  const { appearance } = useTheme();
  const { profile, isAdmin, logout, deleteCurrentAccount } = useAuth();

  const [activeTab, setActiveTab] = useState<'general' | 'benchmarks' | 'reviews'>(
    query.get('tab') === 'benchmarks'
      ? 'benchmarks'
      : query.get('tab') === 'reviews'
        ? 'reviews'
        : 'general',
  );
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [prefs, setPrefs] = useState<OAPreferences>(() => loadPreferences());

  const [exporting, setExporting] = useState(false);
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);
  const [prefSavedMsg, setPrefSavedMsg] = useState<string | null>(null);

  const updatePref = <K extends keyof OAPreferences>(key: K, value: OAPreferences[K]) => {
    const next = savePreferences({ [key]: value });
    setPrefs(next);
    setPrefSavedMsg('Saved');
    window.setTimeout(() => setPrefSavedMsg(null), 1600);
  };

  const handleExportData = async () => {
    if (!profile) {
      navigate('/login');
      return;
    }
    setExporting(true);
    setStatusMsg(null);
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
      setStatusMsg({ text: 'Your data export downloaded successfully.' });
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Unable to export data.',
        isError: true,
      });
    } finally {
      setExporting(false);
    }
  };

  const handleClearAllChats = async () => {
    if (!profile) return;
    setClearing(true);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{ deletedCount: number }>('/api/conversations', {
        method: 'DELETE',
      });
      setConfirmClearChats(false);
      setStatusMsg({ text: `Deleted ${res.deletedCount} saved conversation(s).` });
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Unable to clear chat history.',
        isError: true,
      });
    } finally {
      setClearing(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const handleDeleteAccount = async () => {
    if (!profile) return;
    setDeletingAccount(true);
    setStatusMsg(null);
    try {
      await deleteCurrentAccount();
      navigate('/');
    } catch (err) {
      setStatusMsg({
        text:
          err instanceof Error
            ? err.message
            : 'Please sign in again before deleting your account.',
        isError: true,
      });
      setConfirmDeleteAccount(false);
    } finally {
      setDeletingAccount(false);
    }
  };

  const planLabel = profile ? profile.plan.charAt(0).toUpperCase() + profile.plan.slice(1) : 'Guest';

  return (
    <div className="min-h-[100dvh] bg-[var(--oa-page-bg)] text-[#11141c] dark:text-white transition-colors">
      {/* Minimal Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--oa-border)] bg-[var(--oa-page-bg)]/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-2xl flex items-center justify-between gap-3 px-4 h-14">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/chat')}
              aria-label="Back to chat"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-600 dark:text-white/80 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors shrink-0 cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <OALogo size={24} variant="gradient" showWordmark={false} />
            <h1 className="font-display text-[17px] font-bold tracking-tight truncate">
              Settings
            </h1>
          </div>

          <div
            role="tablist"
            aria-label="Settings view"
            className="inline-flex rounded-full border border-[var(--oa-border)] bg-[var(--oa-card-bg)] p-0.5 shrink-0"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'general'}
              onClick={() => setActiveTab('general')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'general'
                  ? 'bg-sky-600 text-white'
                  : 'text-[var(--oa-text-muted)] hover:text-[#0c1a2e] dark:hover:text-white'
              }`}
            >
              <Sliders className="h-3 w-3" />
              <span>General</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'benchmarks'}
              onClick={() => setActiveTab('benchmarks')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'benchmarks'
                  ? 'bg-sky-600 text-white'
                  : 'text-[var(--oa-text-muted)] hover:text-[#0c1a2e] dark:hover:text-white'
              }`}
            >
              <Gauge className="h-3 w-3" />
              <span className="hidden sm:inline">Benchmarks</span>
              <span className="sm:hidden">Speed</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'reviews'}
              onClick={() => setActiveTab('reviews')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                activeTab === 'reviews'
                  ? 'bg-sky-600 text-white'
                  : 'text-[var(--oa-text-muted)] hover:text-[#0c1a2e] dark:hover:text-white'
              }`}
            >
              <Star className="h-3 w-3" />
              <span>Reviews</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-6 pb-[max(2.5rem,env(safe-area-inset-bottom))] space-y-6">
        {activeTab === 'benchmarks' ? (
          <ModelBenchmarkTab />
        ) : activeTab === 'reviews' ? (
          <div className="rounded-[24px] border border-[var(--oa-border)] bg-[var(--oa-card-bg)] overflow-hidden -mx-1">
            <ReviewsSection />
          </div>
        ) : (
          <>
            {/* Top Profile Summary Card */}
            {profile ? (
              <button
                type="button"
                onClick={() => navigate('/profile')}
                className="w-full flex items-center justify-between gap-4 rounded-[22px] border border-[var(--oa-border)] bg-[var(--oa-card-bg)] px-4 py-4 text-left hover:bg-black/[0.02] dark:hover:bg-white/[0.03] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <UserAvatar
                    src={profile.avatarUrl}
                    initials={profile.initials}
                    alt={profile.displayName}
                    size="lg"
                    className="h-12 w-12"
                  />
                  <div className="min-w-0">
                    <p className="font-display text-[15px] font-bold text-[#11141c] dark:text-white truncate">
                      {profile.displayName}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--oa-text-muted)] truncate">
                      <Sparkles className="h-3 w-3 shrink-0" />
                      <span>
                        {planLabel} · {isAdmin ? 'Admin' : 'OA AI'}
                      </span>
                    </p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)] shrink-0" />
              </button>
            ) : (
              <div className="flex items-center justify-between gap-4 rounded-[22px] border border-[var(--oa-border)] bg-[var(--oa-card-bg)] px-5 py-4">
                <div className="min-w-0">
                  <p className="font-display text-[15px] font-bold">Welcome to OA AI</p>
                  <p className="mt-0.5 text-xs text-[var(--oa-text-muted)]">
                    Sign in to sync your profile and chat history.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/login')}
                  className="rounded-full bg-[#11141c] dark:bg-white px-4 py-2 text-xs font-semibold text-white dark:text-[#0d0e12] shrink-0 cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            )}

            {/* Status Toast */}
            {statusMsg && (
              <div
                className={`rounded-2xl border px-4 py-3 text-xs font-medium ${
                  statusMsg.isError
                    ? 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-300'
                    : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            {/* PREFERENCES */}
            <section className="space-y-2">
              <h2 className={SECTION_LABEL_CLS}>Preferences</h2>
              <div className={GROUP_CARD_CLS}>
                <button type="button" onClick={() => navigate('/profile')} className={ROW_CLS}>
                  <span className="flex items-center gap-3.5 text-[15px] font-medium">
                    <User className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                    <span>Profile</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)]" />
                </button>

                <div className="mx-4 h-px bg-[var(--oa-border)]" />

                <button
                  type="button"
                  onClick={() => setAppearanceOpen(true)}
                  className={ROW_CLS}
                >
                  <span className="flex items-center gap-3.5 text-[15px] font-medium">
                    <Palette className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                    <span>Appearance</span>
                  </span>
                  <span className="flex items-center gap-2 text-sm text-[var(--oa-text-muted)]">
                    <span>{APPEARANCE_LABELS[appearance]}</span>
                    <ChevronRight className="h-4 w-4" />
                  </span>
                </button>
              </div>
            </section>

            {/* ASSISTANT & CHAT */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h2 className={SECTION_LABEL_CLS}>Assistant &amp; Chat</h2>
                {prefSavedMsg && (
                  <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    {prefSavedMsg}
                  </span>
                )}
              </div>

              <div className={`${GROUP_CARD_CLS} p-4 space-y-5`}>
                {/* Response Language */}
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <Globe className="h-4 w-4 text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                    <span>Preferred Response Language</span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {(
                      [
                        { id: 'auto', label: 'Auto Match' },
                        { id: 'en', label: 'English' },
                        { id: 'hi', label: 'Hindi' },
                        { id: 'hinglish', label: 'Hinglish' },
                      ] as Array<{ id: PreferredLanguage; label: string }>
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => updatePref('language', item.id)}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                          prefs.language === item.id
                            ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                            : 'border-[var(--oa-border)] bg-transparent text-[var(--oa-text-muted)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Default Mode */}
                <div className="space-y-2.5">
                  <p className="text-sm font-medium">Default Chat Mode</p>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'chat', label: 'Normal Chat', icon: MessageSquare },
                        { id: 'coding', label: 'Coding', icon: Code2 },
                      ] as Array<{ id: ChatMode; label: string; icon: typeof MessageSquare }>
                    ).map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => updatePref('defaultChatMode', item.id)}
                          className={`inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                            prefs.defaultChatMode === item.id
                              ? 'border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-300'
                              : 'border-[var(--oa-border)] bg-transparent text-[var(--oa-text-muted)] hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="h-px bg-[var(--oa-border)]" />

                {/* Toggles */}
                <div className="space-y-3.5">
                  <label className="flex items-center justify-between gap-4 cursor-pointer">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Auto-scroll to latest message</p>
                      <p className="text-xs text-[var(--oa-text-muted)]">
                        Pauses automatically when you scroll up.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.autoScroll}
                      onChange={(e) => updatePref('autoScroll', e.target.checked)}
                      className="h-4 w-4 accent-sky-500 shrink-0 cursor-pointer"
                    />
                  </label>

                  <label className="flex items-center justify-between gap-4 cursor-pointer">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">Auto-read AI replies aloud</p>
                      <p className="text-xs text-[var(--oa-text-muted)]">
                        Speaks new responses when playback is ready.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.autoReadReplies}
                      onChange={(e) => updatePref('autoReadReplies', e.target.checked)}
                      className="h-4 w-4 accent-sky-500 shrink-0 cursor-pointer"
                    />
                  </label>
                </div>
              </div>
            </section>

            {/* DATA & SHORTCUTS */}
            <section className="space-y-2">
              <h2 className={SECTION_LABEL_CLS}>Workspace &amp; Data</h2>
              <div className={GROUP_CARD_CLS}>
                <button type="button" onClick={() => navigate('/pricing')} className={ROW_CLS}>
                  <span className="flex items-center gap-3.5 text-[15px] font-medium">
                    <Sparkles className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                    <span>Subscription Plans</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)]" />
                </button>

                <div className="mx-4 h-px bg-[var(--oa-border)]" />

                <button type="button" onClick={() => navigate('/plugins')} className={ROW_CLS}>
                  <span className="flex items-center gap-3.5 text-[15px] font-medium">
                    <Puzzle className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                    <span>Plugin Center</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)]" />
                </button>

                {profile && (
                  <>
                    <div className="mx-4 h-px bg-[var(--oa-border)]" />
                    <button
                      type="button"
                      disabled={exporting}
                      onClick={() => void handleExportData()}
                      className={`${ROW_CLS} disabled:opacity-50`}
                    >
                      <span className="flex items-center gap-3.5 text-[15px] font-medium">
                        <Download className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                        <span>{exporting ? 'Exporting Data...' : 'Download My Data (JSON)'}</span>
                      </span>
                      <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)]" />
                    </button>

                    <div className="mx-4 h-px bg-[var(--oa-border)]" />
                    {!confirmClearChats ? (
                      <button
                        type="button"
                        onClick={() => setConfirmClearChats(true)}
                        className={ROW_CLS}
                      >
                        <span className="flex items-center gap-3.5 text-[15px] font-medium">
                          <Trash2 className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                          <span>Clear All Chat History</span>
                        </span>
                        <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)]" />
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 bg-red-500/[0.06]">
                        <span className="text-xs font-medium text-red-600 dark:text-red-300">
                          Delete all saved chats permanently?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={clearing}
                            onClick={() => void handleClearAllChats()}
                            className="rounded-full bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
                          >
                            {clearing ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearChats(false)}
                            className="rounded-full border border-[var(--oa-border-strong)] px-3 py-1.5 text-xs font-medium cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </>
                )}

                <div className="mx-4 h-px bg-[var(--oa-border)]" />
                <div className="px-4 py-3.5">
                  <PWAInstallButton variant="card" />
                </div>
              </div>
            </section>

            {/* LEGAL */}
            <section className="space-y-2">
              <h2 className={SECTION_LABEL_CLS}>Legal</h2>
              <div className={GROUP_CARD_CLS}>
                <button type="button" onClick={() => navigate('/privacy')} className={ROW_CLS}>
                  <span className="flex items-center gap-3.5 text-[15px] font-medium">
                    <Shield className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                    <span>Privacy Policy</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)]" />
                </button>

                <div className="mx-4 h-px bg-[var(--oa-border)]" />

                <button type="button" onClick={() => navigate('/terms')} className={ROW_CLS}>
                  <span className="flex items-center gap-3.5 text-[15px] font-medium">
                    <FileText className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                    <span>Terms of Service</span>
                  </span>
                  <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)]" />
                </button>
              </div>
            </section>

            {/* SIGN OUT & DELETE ACCOUNT */}
            {profile && (
              <div className="space-y-3 pt-1">
                <div className={GROUP_CARD_CLS}>
                  <button type="button" onClick={() => void handleLogout()} className={ROW_CLS}>
                    <span className="flex items-center gap-3.5 text-[15px] font-medium">
                      <LogOut className="h-[18px] w-[18px] text-[var(--oa-text-muted)]" strokeWidth={1.75} />
                      <span>Sign Out</span>
                    </span>
                    <ChevronRight className="h-4 w-4 text-[var(--oa-text-muted)]" />
                  </button>
                </div>

                <div className="rounded-[20px] border border-red-500/25 bg-red-500/[0.06] overflow-hidden">
                  {!confirmDeleteAccount ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(true)}
                      className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-red-500/[0.09] transition-colors cursor-pointer"
                    >
                      <span className="flex items-center gap-3.5 text-[15px] font-medium text-red-600 dark:text-red-400">
                        <Trash2 className="h-[18px] w-[18px]" strokeWidth={1.75} />
                        <span>Delete Account</span>
                      </span>
                      <ChevronRight className="h-4 w-4 text-red-500/70" />
                    </button>
                  ) : (
                    <div className="px-4 py-4 space-y-3">
                      <p className="text-xs leading-relaxed text-red-600 dark:text-red-300">
                        This permanently removes your OA AI account, profile, and login credentials.
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deletingAccount}
                          onClick={() => void handleDeleteAccount()}
                          className="rounded-full bg-red-600 hover:bg-red-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                        >
                          {deletingAccount ? 'Deleting...' : 'Confirm Delete'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAccount(false)}
                          className="rounded-full border border-[var(--oa-border-strong)] px-4 py-2 text-xs font-medium cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Minimal OA AI Footer */}
            <footer className="pt-4 pb-2 text-center space-y-1 text-[11px] text-[var(--oa-text-muted)]">
              <p>OA AI can make mistakes. Verify important info.</p>
              <p className="opacity-75">© {new Date().getFullYear()} ØG CODES · OA AI</p>
            </footer>
          </>
        )}
      </main>

      <AppearanceSheet open={appearanceOpen} onClose={() => setAppearanceOpen(false)} />
    </div>
  );
}
