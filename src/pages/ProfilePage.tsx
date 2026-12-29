import { Check, ChevronLeft, Copy, Link2, Loader2, LogOut, Sparkles, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { DiscordIcon } from '../components/SocialAuthButtons.tsx';
import { UserAvatar } from '../components/UserAvatar.tsx';
import { getTodayDateKey, useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { apiFetch, formatRecordDate } from '../lib/api.ts';

function buildOaAccountId(uid: string, username: string): string {
  const cleanPrefix = (username || uid || 'USER')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(4, 'X');
  let hash = 2166136261;
  const seed = `${uid}:${username}`;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = String((hash >>> 0) % 1000000).padStart(6, '0');
  return `OA-${cleanPrefix}-${suffix}`;
}

const CARD_CLS =
  'rounded-[20px] border border-[var(--oa-border)] bg-[var(--oa-card-bg)] overflow-hidden';

const INPUT_CLS =
  'w-full rounded-xl border border-[var(--oa-border)] bg-[var(--oa-input-bg)]/60 dark:bg-[var(--oa-page-bg)] px-3.5 py-2.5 text-sm text-[#11141c] dark:text-white placeholder:text-[var(--oa-text-muted)] focus:outline-none focus:ring-2 focus:ring-indigo-400/40';

export function ProfilePage() {
  const { navigate } = useRouter();
  const {
    profile,
    plans,
    isAdmin,
    updateUserProfileData,
    deleteCurrentAccount,
    logout,
    refreshProfile,
  } = useAuth();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || '');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [discordBusy, setDiscordBusy] = useState(false);
  const [discordMsg, setDiscordMsg] = useState<string | null>(null);
  const [discordErr, setDiscordErr] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopDiscordPoll = () => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  };

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopDiscordPoll();
        popupRef.current = null;
        setDiscordBusy(false);
        setDiscordErr(null);
        setDiscordMsg('Discord account connected.');
        void refreshProfile();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopDiscordPoll();
        popupRef.current = null;
        setDiscordBusy(false);
        setDiscordErr(typeof event.data.error === 'string' ? event.data.error : 'Could not link Discord.');
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.removeEventListener('message', onMessage);
      stopDiscordPoll();
    };
  }, [refreshProfile]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const authError = params.get('auth_error');
      if (authError) {
        setDiscordErr(authError.slice(0, 220));
        params.delete('auth_error');
        const query = params.toString();
        const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    } catch {
      // Ignore URL parse errors
    }
  }, []);

  const handleConnectDiscord = async () => {
    setDiscordErr(null);
    setDiscordMsg(null);
    setDiscordBusy(true);
    try {
      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();
      const flow = inIframe ? 'popup' : 'redirect';
      const data = await apiFetch<{ url: string }>(`/api/auth/discord/url?mode=link&flow=${flow}`);
      if (!inIframe) {
        window.location.assign(data.url);
        return;
      }
      const popup = window.open(data.url, 'oa_discord_link', 'width=560,height=720');
      if (!popup) {
        setDiscordBusy(false);
        setDiscordErr('Please allow popups to connect Discord.');
        return;
      }
      popupRef.current = popup;
      stopDiscordPoll();
      pollRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopDiscordPoll();
        popupRef.current = null;
        setDiscordBusy(false);
        void refreshProfile();
      }, 500);
    } catch (err) {
      setDiscordBusy(false);
      setDiscordErr(err instanceof Error ? err.message : 'Unable to connect Discord.');
    }
  };

  const handleDisconnectDiscord = async () => {
    setDiscordErr(null);
    setDiscordMsg(null);
    setDiscordBusy(true);
    try {
      await apiFetch('/api/auth/discord/disconnect', { method: 'POST' });
      await refreshProfile();
      setDiscordMsg('Discord disconnected.');
    } catch (err) {
      setDiscordErr(err instanceof Error ? err.message : 'Unable to disconnect Discord.');
    } finally {
      setDiscordBusy(false);
    }
  };

  const oaAccountId = useMemo(
    () => (profile ? buildOaAccountId(profile.uid, profile.username) : ''),
    [profile],
  );

  const handleCopyId = async () => {
    if (!oaAccountId) return;
    try {
      await navigator.clipboard.writeText(oaAccountId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  if (!profile) {
    return (
      <div className="min-h-[100dvh] bg-[var(--oa-page-bg)] text-[#11141c] dark:text-white flex flex-col">
        <header className="border-b border-[var(--oa-border)] px-4 h-14 flex items-center gap-2.5 pt-[env(safe-area-inset-top)]">
          <button
            type="button"
            onClick={() => navigate('/settings')}
            aria-label="Back to settings"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <h1 className="font-display text-[17px] font-bold">Profile</h1>
        </header>
        <div className="flex-1 flex flex-col items-center justify-center px-6 text-center">
          <h2 className="font-display text-2xl font-bold">Sign in to view your profile</h2>
          <p className="mt-2 text-sm text-[var(--oa-text-muted)]">
            Manage your OA AI ID, account details, and preferences.
          </p>
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="mt-6 rounded-full bg-[#11141c] dark:bg-white px-7 py-2.5 text-sm font-semibold text-white dark:text-[#0d0e12] cursor-pointer"
          >
            Sign In
          </button>
        </div>
      </div>
    );
  }

  const activePlan = plans.find((p) => p.id === profile.plan) ?? plans[0];
  const createdDate = formatRecordDate(profile.createdAt, 'Recently');
  const usedToday = profile.dailyResetDate === getTodayDateKey() ? profile.dailyMessagesUsed : 0;
  const planTitle = profile.plan.charAt(0).toUpperCase() + profile.plan.slice(1);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMsg(null);
    setSaveErr(null);
    try {
      await updateUserProfileData({
        displayName: displayName || profile.displayName,
        username: username || profile.username,
        bio,
        avatarUrl,
      });
      setSaveMsg('Profile updated.');
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    try {
      await deleteCurrentAccount();
      navigate('/');
    } catch (err) {
      setSaveErr(
        err instanceof Error
          ? err.message
          : 'Please sign in again before deleting your account.',
      );
      setConfirmDelete(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[var(--oa-page-bg)] text-[#11141c] dark:text-white transition-colors">
      {/* Minimal Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--oa-border)] bg-[var(--oa-page-bg)]/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="mx-auto max-w-2xl flex items-center justify-between px-4 h-14">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('/settings')}
              aria-label="Back to settings"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-600 dark:text-white/80 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <h1 className="font-display text-[17px] font-bold tracking-tight">Profile</h1>
          </div>

          <button
            type="button"
            onClick={() => void logout().then(() => navigate('/'))}
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--oa-border-strong)] px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-white/80 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-8 pb-[max(3rem,env(safe-area-inset-bottom))] space-y-6">
        {/* Centered Avatar Hero */}
        <div className="flex flex-col items-center text-center">
          <UserAvatar
            src={profile.avatarUrl}
            initials={profile.initials}
            alt={profile.displayName}
            size="xl"
            className="h-24 w-24 text-2xl ring-2 ring-[var(--oa-border-strong)]"
          />
          <h2 className="mt-4 font-display text-2xl font-bold tracking-tight">
            {profile.displayName}
          </h2>
          <p className="mt-1 text-sm text-[var(--oa-text-muted)]">{profile.email}</p>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--oa-border-strong)] bg-[var(--oa-card-bg)] px-3 py-1 text-[11px] font-semibold uppercase tracking-wider">
              <Sparkles className="h-3 w-3" />
              <span>{profile.plan}</span>
            </span>
            <span className="inline-flex items-center rounded-full border border-[var(--oa-border)] bg-[var(--oa-card-bg)] px-3 py-1 text-[11px] font-medium text-[var(--oa-text-muted)]">
              {isAdmin ? 'Administrator' : 'OA AI Account'}
            </span>
          </div>
        </div>

        {/* OA AI ID Copy Card */}
        <div className={`${CARD_CLS} px-5 py-4`}>
          <p className="text-[11px] font-semibold uppercase tracking-[0.09em] text-[var(--oa-text-muted)]">
            OA AI ID
          </p>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="font-mono text-sm sm:text-base tracking-[0.08em] font-medium text-[#11141c] dark:text-white truncate">
              {oaAccountId}
            </span>
            <button
              type="button"
              onClick={() => void handleCopyId()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--oa-border-strong)] bg-[var(--oa-input-bg)]/50 hover:bg-[var(--oa-input-bg)] px-3.5 py-2 text-xs font-semibold transition-colors shrink-0 cursor-pointer"
            >
              {copiedId ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-[var(--oa-text-muted)]" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Grouped Account Details */}
        <div className={CARD_CLS}>
          {[
            { label: 'Name', value: profile.displayName },
            { label: 'Email', value: profile.email },
            { label: 'Username', value: `@${profile.username}` },
            {
              label: 'Provider',
              value:
                profile.authProvider === 'google'
                  ? 'Google'
                  : profile.authProvider === 'discord'
                    ? 'Discord'
                    : 'OAuth Account',
            },
            { label: 'Plan', value: planTitle },
            { label: 'Joined', value: createdDate },
          ].map((row, idx) => (
            <div key={row.label}>
              {idx > 0 && <div className="mx-5 h-px bg-[var(--oa-border)]" />}
              <div className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
                <span className="text-[var(--oa-text-muted)] shrink-0">{row.label}</span>
                <span className="font-medium text-right truncate">{row.value}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Connected Accounts */}
        <div className={`${CARD_CLS} p-5 space-y-3.5`}>
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[var(--oa-text-muted)]" />
            <h3 className="font-display text-base font-bold">Connected Accounts</h3>
          </div>

          <div className="flex items-center justify-between gap-3 py-1">
            <div className="min-w-0">
              <p className="text-sm font-medium">Google</p>
              <p className="text-xs text-[var(--oa-text-muted)]">
                {profile.googleUid ? 'Connected via Firebase Google Sign-In' : 'Not linked'}
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                profile.googleUid
                  ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                  : 'bg-black/[0.05] dark:bg-white/[0.06] text-[var(--oa-text-muted)]'
              }`}
            >
              {profile.googleUid ? 'Connected' : '—'}
            </span>
          </div>

          <div className="h-px bg-[var(--oa-border)]" />

          <div className="flex items-center justify-between gap-3 py-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#5865F2] text-white shrink-0">
                <DiscordIcon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-medium">Discord</p>
                <p className="text-xs text-[var(--oa-text-muted)] truncate">
                  {profile.discordUsername ? `Connected as @${profile.discordUsername}` : 'Not connected'}
                </p>
              </div>
            </div>
            {profile.discordId ? (
              <button
                type="button"
                disabled={discordBusy}
                onClick={() => void handleDisconnectDiscord()}
                className="rounded-full border border-[var(--oa-border-strong)] px-3.5 py-1.5 text-xs font-semibold hover:bg-black/[0.04] dark:hover:bg-white/[0.06] disabled:opacity-50 shrink-0 cursor-pointer"
              >
                Disconnect
              </button>
            ) : (
              <button
                type="button"
                disabled={discordBusy}
                onClick={() => void handleConnectDiscord()}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#5865F2] hover:bg-[#4752C4] px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 shrink-0 cursor-pointer"
              >
                {discordBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Connect</span>
              </button>
            )}
          </div>

          {discordMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{discordMsg}</p>}
          {discordErr && <p className="text-xs text-red-600 dark:text-red-400">{discordErr}</p>}
        </div>

        {/* Usage Stats */}
        <div className="grid grid-cols-3 gap-3">
          <div className={`${CARD_CLS} p-4 text-center`}>
            <p className="text-[11px] text-[var(--oa-text-muted)]">Messages</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">
              {profile.totalMessages}
            </p>
          </div>
          <div className={`${CARD_CLS} p-4 text-center`}>
            <p className="text-[11px] text-[var(--oa-text-muted)]">Today</p>
            <p className="mt-1 font-display text-xl font-bold tabular-nums">
              {usedToday}
              <span className="text-xs font-normal text-[var(--oa-text-muted)]">
                /{isAdmin ? '∞' : activePlan.dailyMessageLimit}
              </span>
            </p>
          </div>
          <div className={`${CARD_CLS} p-4 text-center`}>
            <p className="text-[11px] text-[var(--oa-text-muted)]">Plan</p>
            <p className="mt-1 font-display text-xl font-bold capitalize">{profile.plan}</p>
          </div>
        </div>

        {/* Edit Profile */}
        <form onSubmit={(e) => void handleSaveProfile(e)} className={`${CARD_CLS} p-5 space-y-4`}>
          <h3 className="font-display text-base font-bold">Edit Profile</h3>
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[var(--oa-text-muted)] mb-1.5">
                Display name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--oa-text-muted)] mb-1.5">
                Username
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                maxLength={40}
                className={INPUT_CLS}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--oa-text-muted)] mb-1.5">
              Custom avatar URL (optional)
            </label>
            <input
              type="url"
              value={avatarUrl}
              onChange={(e) => setAvatarUrl(e.target.value)}
              placeholder="https://..."
              className={INPUT_CLS}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--oa-text-muted)] mb-1.5">
              Bio
            </label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder="Tell OA AI a bit about what you build..."
              className={INPUT_CLS}
            />
          </div>
          {saveMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{saveMsg}</p>}
          {saveErr && <p className="text-xs text-red-600 dark:text-red-400">{saveErr}</p>}
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-[#11141c] dark:bg-white px-6 py-2.5 text-sm font-semibold text-white dark:text-[#0d0e12] hover:opacity-90 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>

        {/* Delete Account */}
        <div className="rounded-[20px] border border-red-500/25 bg-red-500/[0.06] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-base font-bold text-red-600 dark:text-red-400">
              Delete Account
            </h3>
            <p className="mt-0.5 text-xs text-[var(--oa-text-muted)]">
              Permanently remove your OA AI profile and login credentials.
            </p>
          </div>
          {confirmDelete ? (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 rounded-full bg-red-600 hover:bg-red-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Confirm Delete</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-full border border-[var(--oa-border-strong)] px-3.5 py-2 text-xs cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="rounded-full border border-red-500/35 px-4 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 shrink-0 cursor-pointer"
            >
              Delete Account
            </button>
          )}
        </div>
      </main>
    </div>
  );
}
