import { LogOut, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { UserAvatar } from '../components/UserAvatar.tsx';
import { getTodayDateKey, useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { formatRecordDate } from '../lib/api.ts';

export function ProfilePage() {
  const { navigate } = useRouter();
  const {
    profile,
    plans,
    isAdmin,
    updateUserProfileData,
    changeAccountPassword,
    deleteCurrentAccount,
    logout,
  } = useAuth();

  const [displayName, setDisplayName] = useState(profile?.displayName || '');
  const [username, setUsername] = useState(profile?.username || '');
  const [bio, setBio] = useState(profile?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatarUrl || '');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-24 text-center">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Sign in to view your profile
        </h1>
        <button
          type="button"
          onClick={() => navigate('/login')}
          className="mt-6 rounded-xl oa-gradient-bg px-6 py-2.5 text-sm font-semibold text-white cursor-pointer"
        >
          Sign In
        </button>
      </div>
    );
  }

  const activePlan = plans.find((p) => p.id === profile.plan) ?? plans[0];
  const createdDate = formatRecordDate(profile.createdAt, 'Recently');
  const usedToday = profile.dailyResetDate === getTodayDateKey() ? profile.dailyMessagesUsed : 0;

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

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);
    if (newPwd.length < 6) {
      setPwdErr('New password must be at least 6 characters.');
      return;
    }
    try {
      await changeAccountPassword(currentPwd, newPwd);
      setCurrentPwd('');
      setNewPwd('');
      setPwdMsg('Password updated successfully.');
    } catch (err) {
      setPwdErr(err instanceof Error ? err.message : 'Failed to change password.');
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
    <div className="mx-auto max-w-4xl px-6 py-12 space-y-8">
      {/* Header Summary */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
        <div className="flex items-center gap-5">
          <UserAvatar
            src={profile.avatarUrl}
            initials={profile.initials}
            alt={profile.displayName}
            size="xl"
          />
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
              {profile.displayName}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              @{profile.username} · {profile.email}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Joined {createdDate} · {profile.plan.toUpperCase()} Plan
              {isAdmin ? ' · Administrator' : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void logout().then(() => navigate('/'))}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </button>
      </div>

      {/* Usage Stats */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Total Messages</p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {profile.totalMessages}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s Usage</p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {usedToday} / {isAdmin ? '∞' : activePlan.dailyMessageLimit}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Current Subscription</p>
          <p className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-white capitalize">
            {profile.plan}
          </p>
        </div>
      </div>

      {/* Edit Profile */}
      <form
        onSubmit={(e) => void handleSaveProfile(e)}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 sm:p-8 space-y-5"
      >
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Edit Profile
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Display name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={80}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Username
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              maxLength={40}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Custom avatar / profile logo URL (optional — initials used when empty)
          </label>
          <input
            type="url"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            placeholder="https://..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
            Bio
          </label>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            maxLength={300}
            rows={3}
            placeholder="Tell OA AI a bit about what you build..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm"
          />
        </div>
        {saveMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{saveMsg}</p>}
        {saveErr && <p className="text-xs text-red-600 dark:text-red-400">{saveErr}</p>}
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl oa-gradient-bg px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-60 cursor-pointer"
        >
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {/* Password Change */}
      <form
        onSubmit={(e) => void handlePasswordChange(e)}
        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6 sm:p-8 space-y-4"
      >
        <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
          Change Password
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <input
            type="password"
            required
            value={currentPwd}
            onChange={(e) => setCurrentPwd(e.target.value)}
            placeholder="Current password"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm"
          />
          <input
            type="password"
            required
            minLength={6}
            value={newPwd}
            onChange={(e) => setNewPwd(e.target.value)}
            placeholder="New password (min 6 chars)"
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3.5 py-2.5 text-sm"
          />
        </div>
        {pwdMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400">{pwdMsg}</p>}
        {pwdErr && <p className="text-xs text-red-600 dark:text-red-400">{pwdErr}</p>}
        <button
          type="submit"
          className="rounded-xl border border-slate-300 dark:border-slate-700 px-5 py-2 text-sm font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          Update Password
        </button>
      </form>

      {/* Delete Account */}
      <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-red-600 dark:text-red-400">
            Delete Account
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Permanently remove your profile document and login credentials.
          </p>
        </div>
        {confirmDelete ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Confirm Delete
            </button>
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs cursor-pointer"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="rounded-xl border border-red-500/40 px-4 py-2 text-xs font-semibold text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
          >
            Delete Account
          </button>
        )}
      </div>
    </div>
  );
}
