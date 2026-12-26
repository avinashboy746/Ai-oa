import {
  Check,
  ChevronDown,
  Copy,
  Edit3,
  Eye,
  History,
  Loader2,
  Lock,
  Menu,
  Mic,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Puzzle,
  RefreshCw,
  Search,
  Send,
  Settings,
  Square,
  Trash2,
  User,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { LivePreviewModal } from '../components/LivePreviewModal.tsx';
import { MarkdownMessage } from '../components/MarkdownMessage.tsx';
import { OALogo } from '../components/OALogo.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { ThemeToggle } from '../components/ThemeToggle.tsx';
import { UserAvatar } from '../components/UserAvatar.tsx';
import {
  VoiceInputButton,
  type VoiceControls,
  type VoiceState,
} from '../components/VoiceInputButton.tsx';
import { useSpeechPlayback } from '../hooks/useSpeechPlayback.ts';
import { getTodayDateKey, useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { STARTER_PROMPTS } from '../lib/defaults.ts';
import { apiFetch, timestampToMs } from '../lib/api.ts';
import { buildPreviewDocument } from '../lib/previewUtils.ts';
import type { ChatMessage, Conversation, KnowledgeDoc, ModelId } from '../types/oa.ts';

function buildRagContext(queryText: string, docs: KnowledgeDoc[]): string {
  if (!docs.length || !queryText.trim()) return '';
  const terms = queryText
    .toLowerCase()
    .replace(/[^\p{L}\p{N}._-]+/gu, ' ')
    .split(' ')
    .filter((t) => t.length >= 3);
  if (!terms.length) return '';

  const scored = docs
    .map((docItem) => {
      const title = docItem.title.toLowerCase();
      const cat = docItem.category.toLowerCase();
      const tags = docItem.tags.map((t) => t.toLowerCase());
      const content = docItem.content.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (title.includes(term)) score += 4;
        if (tags.some((tag) => tag.includes(term) || term.includes(tag))) score += 3;
        if (cat.includes(term)) score += 2;
        if (content.includes(term)) score += 1;
      }
      return { docItem, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);

  if (!scored.length) return '';
  return scored
    .map((entry) => `[${entry.docItem.category}] ${entry.docItem.title}: ${entry.docItem.content}`)
    .join('\n\n')
    .slice(0, 3800);
}

export function ChatPage() {
  const { navigate, query: routeQuery } = useRouter();
  const {
    profile,
    authReady,
    isAdmin,
    plans,
    modelConfigs,
    plugins,
    settings,
    refreshProfile,
    getIdToken,
    logout,
  } = useAuth();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingChats, setLoadingChats] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const [selectedModel, setSelectedModel] = useState<ModelId>('OA_AI_V1');
  const [selectedToolId, setSelectedToolId] = useState<string>('');
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<{ name: string; content: string } | null>(null);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [voiceState, setVoiceState] = useState<VoiceState | null>(null);
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(false);
  const voiceControlsRef = useRef<VoiceControls | null>(null);
  const sendMessageRef = useRef<((overrideText?: string) => Promise<void>) | null>(null);
  const autoSpeakRepliesRef = useRef(false);
  const {
    speakingId,
    loadingId: speakingLoadingId,
    speak: speakMessage,
    stop: stopSpeaking,
  } = useSpeechPlayback();

  useEffect(() => {
    autoSpeakRepliesRef.current = autoSpeakReplies;
  }, [autoSpeakReplies]);

  const handleVoiceText = useCallback((spoken: string) => {
    const clean = spoken.trim();
    if (!clean) return;
    setChatError(null);
    setInput((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
  }, []);

  const handleDirectVoiceSend = useCallback((spoken: string) => {
    const clean = spoken.trim();
    if (!clean) return;
    setChatError(null);
    setInput('');
    void sendMessageRef.current?.(clean);
  }, []);

  const handleVoiceError = useCallback((message: string) => {
    setChatError(message);
  }, []);

  const handleVoiceStateChange = useCallback(
    (next: VoiceState) => {
      if (next.isListening) stopSpeaking();
      setVoiceState(next);
    },
    [stopSpeaking],
  );

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamElapsedMs, setStreamElapsedMs] = useState(0);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');

  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState(false);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === (profile?.plan || 'free')) ?? plans[0],
    [plans, profile?.plan],
  );

  const activeTool = useMemo(
    () => plugins.find((p) => p.id === selectedToolId),
    [plugins, selectedToolId],
  );

  const loadConversations = useCallback(async () => {
    if (!profile) return;
    setLoadingChats(true);
    try {
      const data = await apiFetch<{ conversations: Conversation[] }>('/api/conversations');
      const loaded = [...(data.conversations || [])].sort(
        (a, b) => timestampToMs(b.updatedAt) - timestampToMs(a.updatedAt),
      );
      setConversations(loaded);
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to load conversations.');
    } finally {
      setLoadingChats(false);
    }
  }, [profile]);

  const loadMessages = useCallback(
    async (convId: string) => {
      if (!profile) return;
      try {
        const data = await apiFetch<{ messages: ChatMessage[] }>(
          `/api/conversations/${encodeURIComponent(convId)}/messages`,
        );
        const loaded = [...(data.messages || [])].sort(
          (a, b) => timestampToMs(a.createdAt) - timestampToMs(b.createdAt),
        );
        setMessages(loaded);
      } catch (error) {
        setChatError(error instanceof Error ? error.message : 'Unable to load chat messages.');
      }
    },
    [profile],
  );

  useEffect(() => {
    if (profile) {
      void loadConversations();
      void apiFetch<{ docs: KnowledgeDoc[] }>('/api/knowledge')
        .then((data) => {
          setKnowledgeDocs(data.docs || []);
        })
        .catch(() => {
          // RAG knowledge base optional until docs are added
        });
    }
  }, [profile, loadConversations]);

  useEffect(() => {
    const cid = routeQuery.get('c');
    const toolParam = routeQuery.get('tool');
    const promptParam = routeQuery.get('prompt');
    if (cid && profile) {
      setActiveConversationId(cid);
      void loadMessages(cid);
    }
    if (toolParam) setSelectedToolId(toolParam);
    if (promptParam) setInput(promptParam);
  }, [routeQuery, profile, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  useEffect(() => {
    if (!isStreaming) {
      setStreamElapsedMs(0);
      return;
    }
    const start = Date.now();
    setStreamElapsedMs(0);
    const id = window.setInterval(() => {
      setStreamElapsedMs(Date.now() - start);
    }, 100);
    return () => window.clearInterval(id);
  }, [isStreaming]);

  const handleSelectModel = (model: ModelId) => {
    setModelMenuOpen(false);
    if (model === 'OA_AI_V2' && !activePlan.allowV2 && !isAdmin) {
      setUpgradePrompt(true);
      return;
    }
    setSelectedModel(model);
  };

  const handleNewChat = () => {
    stopSpeaking();
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingContent('');
    setActiveConversationId(null);
    setMessages([]);
    setChatError(null);
    setSidebarOpen(false);
    navigate('/chat', true);
  };

  const handleSelectConversation = (conv: Conversation) => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingContent('');
    setActiveConversationId(conv.id);
    setSelectedModel(conv.model);
    if (conv.toolId) setSelectedToolId(conv.toolId);
    setChatError(null);
    setSidebarOpen(false);
    void loadMessages(conv.id);
  };

  const handleRenameConversation = async (convId: string) => {
    const clean = editingTitle.trim().slice(0, 120);
    setEditingChatId(null);
    if (!clean) return;
    try {
      await apiFetch(`/api/conversations/${encodeURIComponent(convId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ title: clean }),
      });
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, title: clean } : c)));
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to rename conversation.');
    }
  };

  const handleTogglePin = async (conv: Conversation) => {
    try {
      await apiFetch(`/api/conversations/${encodeURIComponent(conv.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ pinned: !conv.pinned }),
      });
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, pinned: !conv.pinned } : c)),
      );
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to update pin state.');
    }
  };

  const handleDeleteConversation = async (convId: string) => {
    try {
      await apiFetch(`/api/conversations/${encodeURIComponent(convId)}`, {
        method: 'DELETE',
      });
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConversationId === convId) {
        handleNewChat();
      }
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to delete conversation.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 150_000) {
      setChatError('Attached text file must be under 150 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setAttachment({ name: file.name, content: content.slice(0, 20000) });
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const sendMessage = async (
    overrideText?: string,
    overrideHistory?: ChatMessage[],
    overrideModel?: ModelId,
  ) => {
    if (!profile) {
      navigate('/login');
      return;
    }
    if (profile.status === 'banned') {
      setChatError('Your account has been suspended by an administrator.');
      return;
    }
    if (settings.maintenanceMode && !isAdmin) {
      setChatError('OA AI is currently in maintenance mode. Please check back shortly.');
      return;
    }

    const baseText = (overrideText ?? input).trim();
    const combinedText =
      !overrideText && attachment
        ? `${baseText}\n\n[Attached file: ${attachment.name}]\n\`\`\`\n${attachment.content}\n\`\`\``
        : baseText;

    if (!combinedText) return;

    const today = getTodayDateKey();
    const usedToday = profile.dailyResetDate === today ? profile.dailyMessagesUsed : 0;
    if (!isAdmin && usedToday >= activePlan.dailyMessageLimit) {
      setChatError(
        `Daily message limit reached (${activePlan.dailyMessageLimit}/${activePlan.dailyMessageLimit}). Upgrade to Premium for higher limits or wait for tomorrow's reset.`,
      );
      return;
    }

    const modelToUse: ModelId = overrideModel ?? selectedModel;
    if (modelToUse === 'OA_AI_V2' && !activePlan.allowV2 && !isAdmin) {
      setUpgradePrompt(true);
      return;
    }

    setChatError(null);
    if (!overrideText) {
      setInput('');
      setAttachment(null);
    }

    let convId = activeConversationId;
    const baseMessages = overrideHistory ?? messages;

    try {
      if (!convId) {
        const title = baseText.slice(0, 60) || 'New Conversation';
        const created = await apiFetch<{ conversation: Conversation }>('/api/conversations', {
          method: 'POST',
          body: JSON.stringify({
            title,
            model: modelToUse,
            toolId: selectedToolId || '',
            lastMessagePreview: combinedText.slice(0, 120),
          }),
        });
        convId = created.conversation.id;
        setActiveConversationId(convId);
        setConversations((prev) => [created.conversation, ...prev]);
      }

      const savedMsg = await apiFetch<{ message: ChatMessage }>(
        `/api/conversations/${encodeURIComponent(convId)}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            role: 'user',
            content: combinedText.slice(0, 60000),
            model: modelToUse,
          }),
        },
      );

      const userMsg: ChatMessage = savedMsg.message;

      const updatedHistory = [...baseMessages, userMsg];
      setMessages(updatedHistory);
      setIsStreaming(true);
      setStreamingContent('');

      const modelCfg = modelConfigs.find((m) => m.id === modelToUse);
      const toolAddon = activeTool?.systemPromptAddon ? `\n\nActive Tool (${activeTool.name}): ${activeTool.systemPromptAddon}` : '';
      const systemPrompt = `${modelCfg?.systemPrompt || ''}${toolAddon}`.trim();
      const ragContext = buildRagContext(combinedText, knowledgeDocs);

      const idToken = await getIdToken();
      if (!idToken) throw new Error('Unable to verify session token. Please sign in again.');

      const controller = new AbortController();
      abortRef.current = controller;

      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          conversationId: convId,
          modelId: modelToUse,
          provider: modelCfg?.provider || 'gemini',
          fallbackProvider: modelCfg?.fallbackProvider || 'none',
          modelName: modelCfg?.modelName || (modelToUse === 'OA_AI_V2' ? 'gemini-helium' : 'gemini-3.5-flash-lite'),
          thinkingLevel: modelCfg?.thinkingLevel || (modelToUse === 'OA_AI_V2' ? 'low' : 'minimal'),
          systemPrompt,
          ragContext,
          messages: updatedHistory.slice(-20).map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
          })),
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(errPayload.error || `Server error (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let metaProvider = modelCfg?.provider || 'gemini';
      let metaLatency = 0;
      let metaTokens = 0;
      let metaMessageId = '';
      let streamError: string | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const eventMatch = chunk.match(/^event:\s*(.+)$/m);
          const dataMatch = chunk.match(/^data:\s*(.+)$/m);
          if (!eventMatch || !dataMatch) continue;
          const ev = eventMatch[1].trim();
          try {
            const payload = JSON.parse(dataMatch[1]) as Record<string, unknown>;
            if (ev === 'delta' && typeof payload.text === 'string') {
              accumulated += payload.text;
              setStreamingContent(accumulated);
            } else if (ev === 'done') {
              if (typeof payload.provider === 'string') metaProvider = payload.provider as typeof metaProvider;
              if (typeof payload.latencyMs === 'number') metaLatency = payload.latencyMs;
              if (typeof payload.tokenEstimate === 'number') metaTokens = payload.tokenEstimate;
              if (typeof payload.messageId === 'string') metaMessageId = payload.messageId;
            } else if (ev === 'error' && typeof payload.message === 'string') {
              streamError = payload.message;
            }
          } catch {
            // Ignore malformed SSE event
          }
        }
      }

      if (streamError) {
        setChatError(streamError);
        return;
      }

      if (!accumulated.trim()) {
        setChatError('No reply received from the AI. Please try sending your message again.');
        return;
      }

      if (accumulated.trim()) {
        const nowIso = new Date().toISOString();
        const assistantMsg: ChatMessage = {
          id: metaMessageId || `msg_${Date.now()}`,
          ownerId: profile.uid,
          conversationId: convId,
          role: 'assistant',
          content: accumulated,
          model: modelToUse,
          provider: metaProvider,
          latencyMs: metaLatency,
          tokenEstimate: metaTokens || Math.max(1, Math.round(accumulated.length / 4)),
          createdAt: nowIso,
        };

        setMessages((prev) => [...prev, assistantMsg]);

        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messageCount: updatedHistory.length + 1,
                  lastMessagePreview: accumulated.slice(0, 120),
                  model: modelToUse,
                  updatedAt: nowIso,
                }
              : c,
          ),
        );

        void refreshProfile();
        if (autoSpeakRepliesRef.current) {
          void speakMessage(assistantMsg.id, accumulated, voiceLang);
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
      setChatError(err instanceof Error ? err.message : 'Unable to complete AI request.');
    } finally {
      setIsStreaming(false);
      setStreamingContent('');
      abortRef.current = null;
    }
  };

  sendMessageRef.current = (overrideText?: string) => sendMessage(overrideText);

  const handleStop = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleRegenerate = async () => {
    if (isStreaming || messages.length === 0) return;
    const lastUserIdx = [...messages].map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return;
    const lastUserMsg = messages[lastUserIdx];
    const priorHistory = messages.slice(0, lastUserIdx);
    await sendMessage(lastUserMsg.content, priorHistory, selectedModel);
  };

  const handleSaveEditedMessage = async (msg: ChatMessage) => {
    const clean = editingMsgText.trim();
    setEditingMsgId(null);
    if (!clean || !activeConversationId) return;
    try {
      await apiFetch(
        `/api/conversations/${encodeURIComponent(activeConversationId)}/messages/${encodeURIComponent(msg.id)}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ content: clean }),
        },
      );
      const idx = messages.findIndex((m) => m.id === msg.id);
      const prior = idx > 0 ? messages.slice(0, idx) : [];
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, content: clean } : m)));
      if (msg.role === 'user') {
        await sendMessage(clean, prior, selectedModel);
      }
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to save edited message.');
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isStreaming) void sendMessage();
  };

  const filteredConversations = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const list = term
      ? conversations.filter(
          (c) =>
            c.title.toLowerCase().includes(term) ||
            c.lastMessagePreview.toLowerCase().includes(term),
        )
      : conversations;
    return [...list].sort((a, b) => Number(b.pinned) - Number(a.pinned));
  }, [conversations, searchTerm]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#07090F]">
        <div className="h-8 w-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-[#07090F] px-6 text-center">
        <OALogo size={40} />
        <h1 className="mt-6 font-display text-2xl font-bold text-slate-900 dark:text-white">
          Sign in to open OA AI Chat
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-sm">
          Your conversations, model preferences, and daily usage sync across the website and installed app.
        </p>
        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="rounded-xl oa-gradient-bg px-6 py-2.5 text-sm font-semibold text-white hover:opacity-95 cursor-pointer"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => navigate('/register')}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-6 py-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Create Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex overflow-hidden bg-slate-50 dark:bg-[#07090F] text-slate-900 dark:text-slate-100">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[272px] shrink-0 flex flex-col border-r border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0B0F1A] transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-slate-800/80">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate('/');
            }}
            className="shrink-0"
          >
            <OALogo size={24} />
          </a>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3 space-y-2.5">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl oa-gradient-bg py-2.5 px-4 text-sm font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>New Chat</span>
          </button>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search chats..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090F] pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
          {loadingChats && conversations.length === 0 ? (
            <div className="px-3 py-4 text-xs text-slate-500">Loading conversations...</div>
          ) : filteredConversations.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-slate-500">
              No saved conversations yet.
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const active = conv.id === activeConversationId;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                    active
                      ? 'bg-blue-600/12 text-blue-700 dark:text-cyan-300 font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                  }`}
                >
                  {editingChatId === conv.id ? (
                    <input
                      autoFocus
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onBlur={() => void handleRenameConversation(conv.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void handleRenameConversation(conv.id);
                        if (e.key === 'Escape') setEditingChatId(null);
                      }}
                      className="flex-1 min-w-0 rounded border border-blue-500 bg-white dark:bg-[#07090F] px-2 py-0.5 text-xs"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectConversation(conv)}
                      className="flex-1 min-w-0 text-left truncate text-xs cursor-pointer"
                      title={conv.title}
                    >
                      {conv.pinned && <Pin className="h-3 w-3 inline mr-1.5 text-blue-500" />}
                      {conv.title}
                    </button>
                  )}

                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(conv)}
                      title={conv.pinned ? 'Unpin' : 'Pin'}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Pin className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingChatId(conv.id);
                        setEditingTitle(conv.title);
                      }}
                      title="Rename"
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteConversation(conv.id)}
                      title="Delete"
                      className="p-1 rounded hover:bg-red-500/20 text-red-500 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Navigation Links */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 px-2 py-2 grid grid-cols-2 gap-1 text-xs">
          {[
            { label: 'History', icon: History, to: '/history' },
            { label: 'Tools', icon: Wrench, to: '/tools' },
            { label: 'Plugins', icon: Puzzle, to: '/plugins' },
            { label: 'Settings', icon: Settings, to: '/settings' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.to}
                type="button"
                onClick={() => navigate(item.to)}
                className="inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Account Footer */}
        <div className="border-t border-slate-200 dark:border-slate-800/80 p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
            <span>Daily usage</span>
            <span className="font-mono tabular-nums">
              {profile.dailyResetDate === getTodayDateKey() ? profile.dailyMessagesUsed : 0} /{' '}
              {isAdmin ? '∞' : activePlan.dailyMessageLimit}
            </span>
          </div>
          {!isAdmin && profile.plan === 'free' && (
            <button
              type="button"
              onClick={() => navigate('/upgrade')}
              className="w-full rounded-lg border border-blue-500/40 bg-blue-500/10 py-1.5 text-xs font-semibold text-blue-600 dark:text-cyan-400 hover:bg-blue-500/20 cursor-pointer"
            >
              Upgrade to OA AI V2
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="flex items-center gap-2.5 min-w-0 flex-1 rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors cursor-pointer"
            >
              <UserAvatar
                src={profile.avatarUrl}
                initials={profile.initials}
                alt={profile.displayName}
                size="sm"
              />
              <span className="min-w-0 text-left">
                <span className="block truncate text-xs font-semibold text-slate-900 dark:text-white">
                  {profile.displayName}
                </span>
                <span className="block truncate text-[11px] text-slate-500 capitalize">
                  {profile.plan} plan
                </span>
              </span>
            </button>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      {/* Main Chat Pane */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Chat Header */}
        <header className="h-14 shrink-0 px-4 border-b border-slate-200 dark:border-slate-800/80 bg-white/80 dark:bg-[#0B0F1A]/80 backdrop-blur flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Model Selector */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setModelMenuOpen((o) => !o)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F131E] px-3 py-1.5 text-sm font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{selectedModel === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1'}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {modelMenuOpen && (
                <div className="absolute left-0 mt-2 w-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0F131E] shadow-xl p-1.5 z-30">
                  {(
                    [
                      {
                        id: 'OA_AI_V1' as const,
                        title: 'OA AI V1',
                        desc:
                          modelConfigs.find((m) => m.id === 'OA_AI_V1')?.provider === 'oa_self_hosted'
                            ? 'Self-hosted Qwen3 0.6B engine · Hindi, English, Discord & Minecraft.'
                            : 'Fast, witty everyday assistant, Minecraft & Discord.',
                        locked: false,
                      },
                      {
                        id: 'OA_AI_V2' as const,
                        title: 'OA AI V2',
                        desc: 'Advanced reasoning, full-stack coding & debugging.',
                        locked: !activePlan.allowV2 && !isAdmin,
                      },
                    ]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectModel(item.id)}
                      className={`w-full text-left rounded-lg px-3 py-2.5 transition-colors cursor-pointer ${
                        selectedModel === item.id
                          ? 'bg-blue-600/10 text-blue-700 dark:text-cyan-300'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">{item.title}</span>
                        {item.locked && <Lock className="h-3.5 w-3.5 text-amber-500" />}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {item.desc}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {activeTool && (
              <button
                type="button"
                onClick={() => setSelectedToolId('')}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-blue-500/30 bg-blue-500/10 px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-cyan-300 cursor-pointer"
                title="Clear active tool"
              >
                <span>{activeTool.name}</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="compact" className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              title="Profile"
              aria-label="Open profile"
            >
              <User className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/'))}
              className="hidden md:inline-flex rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Logout
            </button>
          </div>
        </header>

        {/* Messages Viewport */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.length === 0 && !isStreaming ? (
              <div className="py-12 sm:py-20 text-center">
                <div className="flex justify-center">
                  <OALogo size={46} showWordmark={false} />
                </div>
                <h1 className="mt-6 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Welcome to OA AI
                </h1>
                <p className="mt-2 text-base text-slate-600 dark:text-slate-400">
                  Your Intelligence. Your Creativity. Your AI.
                </p>

                <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-left">
                  {STARTER_PROMPTS.map((starter) => (
                    <button
                      key={starter.title}
                      type="button"
                      onClick={() => {
                        setSelectedToolId(starter.toolId);
                        void sendMessage(starter.prompt, [], starter.model);
                      }}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-4 hover:border-blue-500/50 transition-colors cursor-pointer text-left"
                    >
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                        {starter.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        {starter.subtitle}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                const previewDoc = !isUser ? buildPreviewDocument(msg.content) : null;
                const tsMs = timestampToMs(msg.createdAt);
                const formattedTime = tsMs
                  ? new Date(tsMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                  : '';

                return (
                  <div
                    key={msg.id}
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="pt-1 shrink-0">
                        <OALogo size={28} showWordmark={false} />
                      </div>
                    )}

                    <div
                      className={`max-w-[88%] sm:max-w-[82%] space-y-1.5 ${
                        isUser ? 'items-end flex flex-col' : 'flex-1 min-w-0'
                      }`}
                    >
                      <div
                        className={
                          isUser
                            ? 'rounded-2xl rounded-tr-sm bg-blue-600 text-white px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap'
                            : 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] px-5 py-4'
                        }
                      >
                        {editingMsgId === msg.id ? (
                          <div className="space-y-2 min-w-[240px]">
                            <textarea
                              value={editingMsgText}
                              onChange={(e) => setEditingMsgText(e.target.value)}
                              rows={3}
                              className="w-full rounded-lg bg-slate-900/20 border border-white/30 px-3 py-2 text-sm text-white focus:outline-none"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMsgId(null)}
                                className="px-2.5 py-1 text-xs rounded-md bg-white/15 hover:bg-white/25 cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveEditedMessage(msg)}
                                className="px-2.5 py-1 text-xs font-semibold rounded-md bg-white text-blue-700 cursor-pointer"
                              >
                                Save &amp; Resend
                              </button>
                            </div>
                          </div>
                        ) : isUser ? (
                          msg.content
                        ) : (
                          <MarkdownMessage
                            content={msg.content}
                            onPreviewHtml={(html) => setPreviewHtml(html)}
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 px-1 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          {msg.model === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1'}
                          {formattedTime ? ` · ${formattedTime}` : ''}
                          {!isUser && typeof msg.latencyMs === 'number' && msg.latencyMs > 0
                            ? ` · ${(msg.latencyMs / 1000).toFixed(1)}s`
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                        >
                          {copiedId === msg.id ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void speakMessage(msg.id, msg.content, voiceLang)}
                          aria-label={
                            speakingId === msg.id
                              ? 'Stop reading message'
                              : speakingLoadingId === msg.id
                                ? 'Loading voice playback'
                                : 'Listen to message'
                          }
                          className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            speakingId === msg.id
                              ? 'text-blue-600 dark:text-cyan-400 font-semibold'
                              : 'hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {speakingLoadingId === msg.id ? (
                            <Loader2 className="h-3 w-3 animate-spin text-blue-500" />
                          ) : speakingId === msg.id ? (
                            <Square className="h-2.5 w-2.5 fill-current" />
                          ) : (
                            <Volume2 className="h-3 w-3" />
                          )}
                          <span>
                            {speakingLoadingId === msg.id
                              ? 'Loading...'
                              : speakingId === msg.id
                                ? 'Stop'
                                : 'Listen'}
                          </span>
                        </button>
                        {isUser && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingMsgText(msg.content);
                            }}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {!isUser && previewDoc && (
                          <button
                            type="button"
                            onClick={() => setPreviewHtml(previewDoc)}
                            className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-cyan-400 hover:underline cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Preview Website</span>
                          </button>
                        )}
                        {!isUser && idx === messages.length - 1 && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => void handleRegenerate()}
                            className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {isUser && (
                      <div className="pt-1 shrink-0">
                        <UserAvatar
                          src={profile.avatarUrl}
                          initials={profile.initials}
                          alt={profile.displayName}
                          size="sm"
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {isStreaming && (
              <div className="flex gap-3 justify-start">
                <div className="pt-1 shrink-0">
                  <OALogo size={28} showWordmark={false} />
                </div>
                <div className="flex-1 min-w-0 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] px-5 py-4">
                  {streamingContent ? (
                    <MarkdownMessage
                      content={streamingContent}
                      onPreviewHtml={(html) => setPreviewHtml(html)}
                    />
                  ) : (
                    <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
                      <span className="h-4 w-4 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
                      <span>
                        Thinking with {selectedModel === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1'}...
                      </span>
                      <span className="ml-auto font-mono text-xs tabular-nums text-blue-600 dark:text-cyan-400">
                        {(streamElapsedMs / 1000).toFixed(1)}s
                      </span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {chatError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-600 dark:text-red-400 flex items-start justify-between gap-4"
              >
                <span>{chatError}</span>
                <button
                  type="button"
                  onClick={() => setChatError(null)}
                  className="shrink-0 p-0.5 hover:opacity-75 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Bottom Composer */}
        <div className="shrink-0 border-t border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0B0F1A] px-4 py-3">
          <form
            onSubmit={handleFormSubmit}
            className="mx-auto max-w-3xl space-y-2"
          >
            {attachment && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0F131E] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300">
                <Paperclip className="h-3.5 w-3.5 text-blue-500" />
                <span className="truncate max-w-[200px]">{attachment.name}</span>
                <button
                  type="button"
                  onClick={() => setAttachment(null)}
                  className="p-0.5 hover:text-red-500 cursor-pointer"
                  aria-label="Remove attachment"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}

            {(voiceState?.isListening || voiceState?.isTranscribing) && (
              <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50 dark:bg-[#0F131E] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {voiceState.isTranscribing ? (
                    <Loader2 className="h-3.5 w-3.5 text-blue-500 animate-spin shrink-0" />
                  ) : (
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      <span className="absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75 animate-ping" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                    </span>
                  )}
                  <Mic className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                  <span className="text-slate-700 dark:text-slate-200 truncate">
                    {voiceState.isTranscribing
                      ? 'Transcribing audio...'
                      : voiceState.interimText
                        ? voiceState.interimText
                        : voiceState.mode === 'server'
                          ? `Recording (${voiceState.lang === 'hi-IN' ? 'Hindi' : 'English'}) — tap Send when done`
                          : `Listening (${voiceState.lang === 'hi-IN' ? 'Hindi' : 'English'})...`}
                  </span>
                </div>
                {!voiceState.isTranscribing && (
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      {`${Math.floor(voiceState.elapsedSec / 60)}:${String(voiceState.elapsedSec % 60).padStart(2, '0')}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAutoSendVoice((prev) => !prev)}
                      title="Automatically send message when microphone stops"
                      className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                        autoSendVoice
                          ? 'bg-blue-500/15 text-blue-600 dark:text-cyan-400 border border-blue-500/30'
                          : 'border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {autoSendVoice ? 'Auto-Send: ON' : 'Auto-Send'}
                    </button>
                    <button
                      type="button"
                      onClick={() => voiceControlsRef.current?.stopAndSend()}
                      className="inline-flex items-center gap-1 rounded-lg oa-gradient-bg px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-95 cursor-pointer"
                    >
                      <Send className="h-3 w-3" />
                      <span>Send</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-end gap-2 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#07090F] px-3 py-2 focus-within:ring-2 focus-within:ring-blue-500/70">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.js,.ts,.tsx,.jsx,.html,.css,.json,.py,.java,.cpp,.sql,.php,.yml,.yaml,.sh"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach text or code file"
                aria-label="Attach text or code file"
                className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors shrink-0 cursor-pointer"
              >
                <Paperclip className="h-4 w-4" />
              </button>

              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (!isStreaming) void sendMessage();
                  }
                }}
                rows={1}
                placeholder={
                  voiceState?.isListening
                    ? 'Listening... speak your prompt'
                    : voiceState?.isTranscribing
                      ? 'Transcribing voice...'
                      : 'Ask OA AI anything...'
                }
                className="flex-1 resize-none bg-transparent py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none max-h-36"
              />

              <button
                type="button"
                onClick={() => setVoiceLang((prev) => (prev === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                disabled={isStreaming || Boolean(voiceState?.isListening) || Boolean(voiceState?.isTranscribing)}
                title={
                  voiceLang === 'hi-IN'
                    ? 'Voice language: Hindi (click to switch to English)'
                    : 'Voice language: English (click to switch to Hindi)'
                }
                aria-label={`Switch voice language (currently ${voiceLang === 'hi-IN' ? 'Hindi' : 'English'})`}
                className="px-1.5 py-1.5 mb-0.5 rounded-lg text-[10px] font-semibold tracking-wide text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
              >
                {voiceLang === 'hi-IN' ? 'HI' : 'EN'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setAutoSpeakReplies((prev) => {
                    if (prev) stopSpeaking();
                    return !prev;
                  });
                }}
                aria-pressed={autoSpeakReplies}
                title={
                  autoSpeakReplies
                    ? 'Auto-read AI replies aloud: ON (click to turn off)'
                    : 'Auto-read AI replies aloud: OFF (click to turn on)'
                }
                aria-label={
                  autoSpeakReplies ? 'Turn off auto-read replies' : 'Turn on auto-read replies'
                }
                className={`p-2 rounded-xl shrink-0 transition-colors cursor-pointer ${
                  autoSpeakReplies
                    ? 'bg-blue-500/15 text-blue-600 dark:text-cyan-400'
                    : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                {autoSpeakReplies ? (
                  <Volume2 className="h-4 w-4" />
                ) : (
                  <VolumeX className="h-4 w-4" />
                )}
              </button>

              <VoiceInputButton
                disabled={isStreaming}
                lang={voiceLang}
                autoSend={autoSendVoice}
                controlsRef={voiceControlsRef}
                onAppendText={handleVoiceText}
                onDirectSend={handleDirectVoiceSend}
                onError={handleVoiceError}
                onStateChange={handleVoiceStateChange}
              />

              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label="Stop generation"
                  className="inline-flex items-center justify-center rounded-xl bg-red-600 hover:bg-red-700 p-2.5 text-white shrink-0 transition-colors cursor-pointer"
                >
                  <Square className="h-4 w-4 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!input.trim() && !attachment}
                  aria-label="Send message"
                  className="inline-flex items-center justify-center rounded-xl oa-gradient-bg p-2.5 text-white hover:opacity-95 disabled:opacity-40 shrink-0 transition-opacity cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              )}
            </div>
            <p className="text-center text-[11px] text-slate-500 dark:text-slate-500">
              OA AI can make mistakes. Always review generated code and scripts before production deployment.
            </p>
          </form>
        </div>
      </div>

      {/* Sandboxed Live Website Preview Modal */}
      {previewHtml && <LivePreviewModal html={previewHtml} onClose={() => setPreviewHtml(null)} />}

      {/* Upgrade Prompt Modal */}
      {upgradePrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F131E] p-6">
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Unlock OA AI V2
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              OA AI V2 is included with the Premium Plan and provides advanced reasoning, complex debugging, and higher daily message limits.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setUpgradePrompt(false);
                  navigate('/upgrade');
                }}
                className="flex-1 rounded-xl oa-gradient-bg py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                View Premium Plan
              </button>
              <button
                type="button"
                onClick={() => setUpgradePrompt(false)}
                className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
