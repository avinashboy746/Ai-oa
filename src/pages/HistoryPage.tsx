import { MessageSquare, Pin, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { apiFetch, timestampToMs } from '../lib/api.ts';
import type { Conversation } from '../types/oa.ts';

export function HistoryPage() {
  const { profile } = useAuth();
  const { navigate } = useRouter();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modelFilter, setModelFilter] = useState<'all' | 'OA_AI_V1' | 'OA_AI_V2'>('all');

  useEffect(() => {
    if (!profile) {
      setLoading(false);
      return;
    }
    const fetchAll = async () => {
      setLoading(true);
      try {
        const data = await apiFetch<{ conversations: Conversation[] }>('/api/conversations');
        const list = [...data.conversations].sort(
          (a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt),
        );
        setConversations(list);
      } catch {
        setConversations([]);
      } finally {
        setLoading(false);
      }
    };
    void fetchAll();
  }, [profile]);

  const filtered = useMemo(() => {
    return conversations.filter((c) => {
      if (modelFilter !== 'all' && c.model !== modelFilter) return false;
      if (search.trim()) {
        const s = search.toLowerCase();
        return (
          c.title.toLowerCase().includes(s) ||
          c.lastMessagePreview.toLowerCase().includes(s)
        );
      }
      return true;
    });
  }, [conversations, modelFilter, search]);

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
    setConversations((prev) => prev.filter((c) => c.id !== id));
  };

  const handlePin = async (conv: Conversation) => {
    await apiFetch(`/api/conversations/${encodeURIComponent(conv.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ pinned: !conv.pinned }),
    });
    setConversations((prev) =>
      prev.map((c) => (c.id === conv.id ? { ...c, pinned: !conv.pinned } : c)),
    );
  };

  if (!profile) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-24 text-center">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Sign in to view chat history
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

  return (
    <div className="mx-auto max-w-5xl px-6 py-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-slate-900 dark:text-white">
            Chat History
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Search, pin, reopen, or delete your saved OA AI conversations.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="rounded-xl oa-gradient-bg px-5 py-2.5 text-sm font-semibold text-white self-start sm:self-auto cursor-pointer"
        >
          New Chat
        </button>
      </div>

      <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0F131E] pl-10 pr-4 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="inline-flex items-center rounded-lg bg-slate-200/70 dark:bg-slate-800 p-1 self-start">
          {(
            [
              { id: 'all', label: 'All Models' },
              { id: 'OA_AI_V1', label: 'OA AI V1' },
              { id: 'OA_AI_V2', label: 'OA AI V2' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setModelFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                modelFilter === tab.id
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">Loading chat history...</div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <MessageSquare className="h-6 w-6 mx-auto text-slate-400" />
            <p className="text-sm text-slate-600 dark:text-slate-400">
              No conversations match your filter yet.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800">
            {filtered.map((conv) => (
              <div
                key={conv.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-6 py-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => navigate(`/chat?c=${conv.id}`)}
                  className="text-left flex-1 min-w-0 cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    {conv.pinned && <Pin className="h-3.5 w-3.5 text-blue-500 shrink-0" />}
                    <span className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {conv.title}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
                    {conv.lastMessagePreview || 'No messages yet'}
                  </p>
                  <p className="mt-1 text-[11px] font-mono tabular-nums text-slate-400">
                    {conv.model === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1'} · {conv.messageCount} messages
                  </p>
                </button>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handlePin(conv)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    title={conv.pinned ? 'Unpin' : 'Pin'}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(conv.id)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 p-2 text-red-500 hover:bg-red-500/10 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
