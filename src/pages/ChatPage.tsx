import {
  ArrowDown,
  Bot,
  ChevronRight,
  Code2,
  Download,
  History,
  Loader2,
  LogOut,
  Menu,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Puzzle,
  RotateCcw,
  Search,
  Settings,
  SquarePen,
  Trash2,
  User,
  WifiOff,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChatComposer,
  type ChatComposerHandle,
  type ComposerPayload,
} from '../components/ChatComposer.tsx';
import { ChatMessageRow } from '../components/ChatMessageRow.tsx';
import { LivePreviewModal } from '../components/LivePreviewModal.tsx';
import { MarkdownMessage } from '../components/MarkdownMessage.tsx';
import { ModelSelector } from '../components/ModelSelector.tsx';
import { OALogo } from '../components/OALogo.tsx';
import { ThemeToggle } from '../components/ThemeToggle.tsx';
import { getTodayDateKey, useAuth } from '../contexts/AuthContext.tsx';
import { useRouter } from '../contexts/RouterContext.tsx';
import { useOnlineStatus } from '../hooks/usePWAInstall.ts';
import { useSpeechPlayback } from '../hooks/useSpeechPlayback.ts';
import { apiFetch, friendlyHttpError, timestampToMs } from '../lib/api.ts';
import {
  getDefaultPresetForTier,
  MODEL_PRESETS,
  type ModelPreset,
} from '../lib/models.ts';
import { loadPreferences, type ChatMode, type PreferredLanguage } from '../lib/preferences.ts';
import type {
  ChatAttachment,
  ChatMessage,
  Conversation,
  KnowledgeDoc,
  ModelId,
  ProviderStatus,
} from '../types/oa.ts';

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

interface SendOptions {
  overrideText?: string;
  overrideHistory?: ChatMessage[];
  overridePreset?: ModelPreset;
  overrideChatMode?: ChatMode;
  skipPersistUserMsg?: boolean;
  existingConvId?: string | null;
  composerPayload?: ComposerPayload;
}

interface FailedAttempt {
  text: string;
  history: ChatMessage[];
  preset: ModelPreset;
  convId: string | null;
  skipPersistUserMsg: boolean;
  mediaAttachments?: ChatAttachment[];
  clientMessageId?: string;
}

const PAGE_SIZE = 40;
const IDLE_STREAM_TIMEOUT_MS = 50_000;
const MAX_STREAM_DURATION_MS = 210_000;
const STREAM_RENDER_INTERVAL_MS = 75;

function parseSseBlock(block: string): { event: string; payload: Record<string, unknown> } | null {
  let event = '';
  const dataLines: string[] = [];
  for (const rawLine of block.split('\n')) {
    const line = rawLine.replace(/\r$/, '');
    if (line.startsWith('event:')) {
      event = line.slice(6).trim();
    } else if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trim());
    }
  }
  if (!event || dataLines.length === 0) return null;
  try {
    return { event, payload: JSON.parse(dataLines.join('\n')) as Record<string, unknown> };
  } catch {
    return null;
  }
}

function makeClientMessageId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `cm_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function ChatPage() {
  const { navigate, query: routeQuery } = useRouter();
  const isOnline = useOnlineStatus();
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

  const initialPrefs = useMemo(() => loadPreferences(), []);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);
  const [nextBeforeCursor, setNextBeforeCursor] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [loadingChats, setLoadingChats] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const [selectedPreset, setSelectedPreset] = useState<ModelPreset>(MODEL_PRESETS[0]);
  const [providerStatuses, setProviderStatuses] = useState<ProviderStatus[]>([]);

  const [chatMode, setChatMode] = useState<ChatMode>(initialPrefs.defaultChatMode);
  const [preferredLang, setPreferredLang] = useState<PreferredLanguage>(initialPrefs.language);
  const [autoScrollEnabled, setAutoScrollEnabled] = useState<boolean>(initialPrefs.autoScroll);
  const [selectedToolId, setSelectedToolId] = useState<string>('');
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>(
    initialPrefs.language === 'hi' ? 'hi-IN' : 'en-IN',
  );
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(initialPrefs.autoReadReplies);

  const composerRef = useRef<ChatComposerHandle | null>(null);
  const sendMessageRef = useRef<((opts?: SendOptions) => Promise<void>) | null>(null);
  const autoSpeakRepliesRef = useRef(initialPrefs.autoReadReplies);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  const {
    speakingId,
    loadingId: speakingLoadingId,
    speak: speakMessage,
    stop: stopSpeaking,
  } = useSpeechPlayback();

  useEffect(() => {
    autoSpeakRepliesRef.current = autoSpeakReplies;
  }, [autoSpeakReplies]);

  useEffect(() => {
    const syncPrefs = () => {
      const p = loadPreferences();
      setPreferredLang(p.language);
      setAutoScrollEnabled(p.autoScroll);
      setAutoSpeakReplies(p.autoReadReplies);
    };
    window.addEventListener('focus', syncPrefs);
    return () => window.removeEventListener('focus', syncPrefs);
  }, []);

  useEffect(() => {
    if (!moreMenuOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreMenuOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreMenuOpen]);

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingContent, setStreamingContent] = useState('');
  const [streamElapsedMs, setStreamElapsedMs] = useState(0);
  const [chatError, setChatError] = useState<string | null>(null);
  const [lastFailedAttempt, setLastFailedAttempt] = useState<FailedAttempt | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingMsgText, setEditingMsgText] = useState('');

  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [upgradePrompt, setUpgradePrompt] = useState(false);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDoc[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const sendingRef = useRef(false);
  const streamedTextRef = useRef('');
  const streamFlushTimerRef = useRef<number | null>(null);
  const activeConvIdRef = useRef<string | null>(null);
  const streamPresetRef = useRef<ModelPreset>(MODEL_PRESETS[0]);
  const streamMsgIdRef = useRef<string>('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);

  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === (profile?.plan || 'free')) ?? plans[0],
    [plans, profile?.plan],
  );

  const allowV2 = Boolean(activePlan.allowV2 || isAdmin);

  const activeTool = useMemo(
    () => plugins.find((p) => p.id === selectedToolId),
    [plugins, selectedToolId],
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeConversationId) ?? null,
    [conversations, activeConversationId],
  );

  const clearFlushTimer = useCallback(() => {
    if (streamFlushTimerRef.current !== null) {
      window.clearTimeout(streamFlushTimerRef.current);
      streamFlushTimerRef.current = null;
    }
  }, []);

  const scheduleStreamRender = useCallback((text: string) => {
    streamedTextRef.current = text;
    if (streamFlushTimerRef.current !== null) return;
    streamFlushTimerRef.current = window.setTimeout(() => {
      streamFlushTimerRef.current = null;
      setStreamingContent(streamedTextRef.current);
    }, STREAM_RENDER_INTERVAL_MS);
  }, []);

  useEffect(() => {
    return () => {
      clearFlushTimer();
      abortRef.current?.abort();
    };
  }, [clearFlushTimer]);

  const handleViewportScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 150;
    isNearBottomRef.current = near;
    setShowScrollBottom(!near);
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
  }, []);

  useEffect(() => {
    if (!autoScrollEnabled || !isNearBottomRef.current) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, streamingContent, autoScrollEnabled]);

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
        const data = await apiFetch<{
          messages: ChatMessage[];
          hasMore?: boolean;
          nextBefore?: string | null;
        }>(`/api/conversations/${encodeURIComponent(convId)}/messages?limit=${PAGE_SIZE}`);
        const loaded = [...(data.messages || [])].sort(
          (a, b) => timestampToMs(a.createdAt) - timestampToMs(b.createdAt),
        );
        setMessages(loaded);
        setHasMoreMessages(Boolean(data.hasMore));
        setNextBeforeCursor(data.nextBefore ?? null);
        window.requestAnimationFrame(() => scrollToBottom('auto'));
      } catch (error) {
        setChatError(error instanceof Error ? error.message : 'Unable to load chat messages.');
      }
    },
    [profile, scrollToBottom],
  );

  const handleLoadOlderMessages = async () => {
    if (!activeConversationId || !nextBeforeCursor || loadingOlder) return;
    const container = scrollContainerRef.current;
    const prevScrollHeight = container?.scrollHeight ?? 0;
    const prevScrollTop = container?.scrollTop ?? 0;
    setLoadingOlder(true);
    try {
      const data = await apiFetch<{
        messages: ChatMessage[];
        hasMore?: boolean;
        nextBefore?: string | null;
      }>(
        `/api/conversations/${encodeURIComponent(activeConversationId)}/messages?limit=${PAGE_SIZE}&before=${encodeURIComponent(nextBeforeCursor)}`,
      );
      const older = [...(data.messages || [])].sort(
        (a, b) => timestampToMs(a.createdAt) - timestampToMs(b.createdAt),
      );
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id));
        return [...older.filter((m) => !existingIds.has(m.id)), ...prev];
      });
      setHasMoreMessages(Boolean(data.hasMore));
      setNextBeforeCursor(data.nextBefore ?? null);
      window.requestAnimationFrame(() => {
        if (container) {
          container.scrollTop = container.scrollHeight - prevScrollHeight + prevScrollTop;
        }
      });
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to load earlier messages.');
    } finally {
      setLoadingOlder(false);
    }
  };

  useEffect(() => {
    if (!profile) return;
    void loadConversations();
    void apiFetch<{ docs: KnowledgeDoc[] }>('/api/knowledge')
      .then((data) => setKnowledgeDocs(data.docs || []))
      .catch(() => undefined);
    void apiFetch<{ providers: ProviderStatus[] }>('/api/providers/status')
      .then((data) => setProviderStatuses(data.providers || []))
      .catch(() => undefined);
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
    if (promptParam) {
      window.requestAnimationFrame(() => composerRef.current?.setText(promptParam));
    }
  }, [routeQuery, profile, loadMessages]);

  useEffect(() => {
    if (!isStreaming) {
      setStreamElapsedMs(0);
      return;
    }
    const start = Date.now();
    setStreamElapsedMs(0);
    const id = window.setInterval(() => setStreamElapsedMs(Date.now() - start), 100);
    return () => window.clearInterval(id);
  }, [isStreaming]);

  const handleSelectPreset = useCallback(
    (preset: ModelPreset) => {
      if (preset.tier === 'OA_AI_V2' && !allowV2) {
        setUpgradePrompt(true);
        return;
      }
      setSelectedPreset(preset);
      if (preset.defaultChatMode) {
        setChatMode(preset.defaultChatMode);
      }
    },
    [allowV2],
  );

  const commitPartialStream = useCallback(
    (markPartial = true) => {
      const partial = streamedTextRef.current.trim();
      if (!partial || !profile) return;
      const nowIso = new Date().toISOString();
      const id = streamMsgIdRef.current || `partial_${Date.now()}`;
      const partialMsg: ChatMessage = {
        id,
        ownerId: profile.uid,
        conversationId: activeConvIdRef.current || '',
        role: 'assistant',
        content: partial,
        model: streamPresetRef.current.tier,
        partial: markPartial,
        createdAt: nowIso,
      };
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = partialMsg;
          return copy;
        }
        return [...prev, partialMsg];
      });
    },
    [profile],
  );

  const handleStop = useCallback(() => {
    if (!isStreaming) return;
    clearFlushTimer();
    abortRef.current?.abort();
    abortRef.current = null;
    commitPartialStream(true);
    streamedTextRef.current = '';
    streamMsgIdRef.current = '';
    setStreamingContent('');
    setIsStreaming(false);
    sendingRef.current = false;
  }, [isStreaming, clearFlushTimer, commitPartialStream]);

  const handleNewChat = useCallback(() => {
    stopSpeaking();
    clearFlushTimer();
    abortRef.current?.abort();
    abortRef.current = null;
    sendingRef.current = false;
    streamedTextRef.current = '';
    streamMsgIdRef.current = '';
    setIsStreaming(false);
    setStreamingContent('');
    setActiveConversationId(null);
    setMessages([]);
    setHasMoreMessages(false);
    setNextBeforeCursor(null);
    setChatError(null);
    setLastFailedAttempt(null);
    setSidebarOpen(false);
    setMoreMenuOpen(false);
    setShowScrollBottom(false);
    isNearBottomRef.current = true;
    navigate('/chat', true);
  }, [stopSpeaking, clearFlushTimer, navigate]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarOpen(true);
        setSearchOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 80);
      } else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
      } else if (e.key === 'Escape') {
        if (moreMenuOpen) setMoreMenuOpen(false);
        else if (sidebarOpen) setSidebarOpen(false);
        else if (isStreaming) handleStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNewChat, handleStop, isStreaming, moreMenuOpen, sidebarOpen]);

  const handleSelectConversation = (conv: Conversation) => {
    clearFlushTimer();
    abortRef.current?.abort();
    abortRef.current = null;
    sendingRef.current = false;
    streamedTextRef.current = '';
    streamMsgIdRef.current = '';
    setIsStreaming(false);
    setStreamingContent('');
    setActiveConversationId(conv.id);
    if (conv.model !== selectedPreset.tier) {
      setSelectedPreset(getDefaultPresetForTier(conv.model));
    }
    if (conv.toolId) setSelectedToolId(conv.toolId);
    setChatError(null);
    setLastFailedAttempt(null);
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

  const handleClearAllChats = async () => {
    if (!profile || clearingAll) return;
    setClearingAll(true);
    setChatError(null);
    try {
      await apiFetch('/api/conversations', { method: 'DELETE' });
      setConversations([]);
      setConfirmClearAll(false);
      setMoreMenuOpen(false);
      handleNewChat();
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to clear chat history.');
    } finally {
      setClearingAll(false);
    }
  };

  const handleExportConversation = () => {
    if (messages.length === 0) return;
    setMoreMenuOpen(false);
    const title = activeConversation?.title || 'OA AI Chat';
    const mdLines = [
      `# ${title}`,
      '',
      `Exported from OA AI on ${new Date().toLocaleString()}`,
      '',
      '---',
      '',
      ...messages.map((m) => {
        const who = m.role === 'user' ? 'You' : `OA AI (${m.model === 'OA_AI_V2' ? 'Pro' : 'Core'})`;
        return `### ${who}\n\n${m.content}\n`;
      }),
    ];
    const blob = new Blob([mdLines.join('\n')], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 48) || 'oa-ai-chat';
    a.download = `${slug}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const sendMessage = async (opts: SendOptions = {}) => {
    const {
      overrideText,
      overrideHistory,
      overridePreset,
      overrideChatMode,
      skipPersistUserMsg = false,
      existingConvId,
      composerPayload,
    } = opts;

    if (sendingRef.current) return;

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
    if (!navigator.onLine) {
      setChatError('You are offline right now. Your draft is saved — reconnect and tap Send.');
      return;
    }

    const baseText = (overrideText ?? composerPayload?.text ?? '').trim();
    const pendingFile = composerPayload?.textAttachment ?? null;
    const mediaAttachments = composerPayload?.mediaAttachments ?? [];
    const combinedText = pendingFile
      ? `${baseText}\n\n[Attached file: ${pendingFile.name}]\n\`\`\`\n${pendingFile.content}\n\`\`\``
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

    const presetToUse = overridePreset ?? selectedPreset;
    const modelToUse: ModelId = presetToUse.tier;
    const modeToUse: ChatMode = overrideChatMode ?? chatMode;
    if (modelToUse === 'OA_AI_V2' && !allowV2) {
      setUpgradePrompt(true);
      return;
    }

    sendingRef.current = true;
    streamPresetRef.current = presetToUse;
    streamMsgIdRef.current = '';
    setChatError(null);
    setLastFailedAttempt(null);

    let convId = existingConvId !== undefined ? existingConvId : activeConversationId;
    const baseMessages = overrideHistory ?? messages;
    let userMsgPersisted = skipPersistUserMsg;
    let updatedHistory: ChatMessage[] = baseMessages;
    const clientMessageId = makeClientMessageId();
    let idleTimer: number | null = null;
    let maxTimer: number | null = null;
    let timedOutReason: string | null = null;

    const clearWatchdogs = () => {
      if (idleTimer !== null) {
        window.clearTimeout(idleTimer);
        idleTimer = null;
      }
      if (maxTimer !== null) {
        window.clearTimeout(maxTimer);
        maxTimer = null;
      }
    };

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
        activeConvIdRef.current = convId;
        setConversations((prev) => [created.conversation, ...prev]);
      }

      if (!skipPersistUserMsg) {
        const savedMsg = await apiFetch<{ message: ChatMessage }>(
          `/api/conversations/${encodeURIComponent(convId)}/messages`,
          {
            method: 'POST',
            body: JSON.stringify({
              content: combinedText.slice(0, 120000),
              model: modelToUse,
              clientMessageId,
              attachments: mediaAttachments.map((a) => ({ id: a.id })),
            }),
          },
        );
        userMsgPersisted = true;
        updatedHistory = [...baseMessages, savedMsg.message];
        setMessages(updatedHistory);
      } else {
        updatedHistory = [...baseMessages];
        setMessages(updatedHistory);
      }

      if (composerPayload) {
        composerRef.current?.clearDraft();
      }

      streamedTextRef.current = '';
      setStreamingContent('');
      setIsStreaming(true);
      isNearBottomRef.current = true;
      setShowScrollBottom(false);

      const modelCfg = modelConfigs.find((m) => m.id === modelToUse);
      const toolAddon = activeTool?.systemPromptAddon
        ? `\n\nActive Agent (${activeTool.name}): ${activeTool.systemPromptAddon}`
        : '';
      const systemPrompt = `${modelCfg?.systemPrompt || ''}${toolAddon}`.trim();
      const ragContext = buildRagContext(combinedText, knowledgeDocs);

      const idToken = await getIdToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'oa-ai',
      };
      if (idToken) headers['Authorization'] = `Bearer ${idToken}`;

      const controller = new AbortController();
      abortRef.current = controller;

      const resetIdleTimer = () => {
        if (idleTimer !== null) window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(() => {
          timedOutReason =
            'The AI response stalled due to a connection timeout. Any partial output was saved.';
          controller.abort();
        }, IDLE_STREAM_TIMEOUT_MS);
      };

      resetIdleTimer();
      maxTimer = window.setTimeout(() => {
        timedOutReason =
          'The response reached the maximum time limit. Partial output was saved — tap Continue to finish.';
        controller.abort();
      }, MAX_STREAM_DURATION_MS);

      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          conversationId: convId,
          modelId: modelToUse,
          provider: presetToUse.preferredProvider,
          fallbackProvider: presetToUse.fallbackProvider,
          modelName: presetToUse.defaultModelName || modelCfg?.modelName,
          thinkingLevel: presetToUse.thinkingLevel || modelCfg?.thinkingLevel || 'minimal',
          systemPrompt,
          ragContext,
          chatMode: modeToUse,
          language: preferredLang,
          messages: updatedHistory.slice(-22).map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content:
              m.attachments && m.attachments.length > 0
                ? `${m.content}\n\n[Attached images: ${m.attachments.map((a) => a.name).join(', ')}]`
                : m.content,
          })),
        }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const rawErr = await response.text().catch(() => '');
        let serverMsg: string | undefined;
        try {
          const parsed = JSON.parse(rawErr) as { error?: unknown };
          if (typeof parsed.error === 'string') serverMsg = parsed.error;
        } catch {
          serverMsg = rawErr;
        }
        if (response.status === 401) {
          void refreshProfile();
        }
        throw new Error(friendlyHttpError(response.status, serverMsg));
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let metaProvider = String(presetToUse.preferredProvider);
      let metaLatency = 0;
      let metaTokens = 0;
      let metaMessageId = '';
      let streamError: string | null = null;
      let saveWarning: string | null = null;

      const handleBlock = (block: string) => {
        const parsed = parseSseBlock(block);
        if (!parsed) return;
        const { event: ev, payload } = parsed;
        if (ev === 'meta' && typeof payload.messageId === 'string' && payload.messageId) {
          streamMsgIdRef.current = payload.messageId;
          metaMessageId = payload.messageId;
        } else if (ev === 'delta' && typeof payload.text === 'string') {
          accumulated += payload.text;
          scheduleStreamRender(accumulated);
        } else if (ev === 'done') {
          if (typeof payload.provider === 'string') metaProvider = payload.provider;
          if (typeof payload.latencyMs === 'number') metaLatency = payload.latencyMs;
          if (typeof payload.tokenEstimate === 'number') metaTokens = payload.tokenEstimate;
          if (typeof payload.messageId === 'string' && payload.messageId) {
            metaMessageId = payload.messageId;
          }
          if (typeof payload.saveWarning === 'string' && payload.saveWarning) {
            saveWarning = payload.saveWarning;
          }
        } else if (ev === 'error' && typeof payload.message === 'string') {
          streamError = payload.message;
          if (typeof payload.savedMessageId === 'string' && payload.savedMessageId) {
            streamMsgIdRef.current = payload.savedMessageId;
            metaMessageId = payload.savedMessageId;
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        resetIdleTimer();
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? '';
        for (const block of blocks) handleBlock(block);
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const block of buffer.split(/\r?\n\r?\n/)) handleBlock(block);
      }

      clearWatchdogs();
      clearFlushTimer();

      if (streamError) {
        if (accumulated.trim()) {
          commitPartialStream(true);
          setChatError(`${streamError} Tap Continue on the message to resume.`);
        } else {
          setChatError(streamError);
          setLastFailedAttempt({
            text: combinedText,
            history: updatedHistory,
            preset: presetToUse,
            convId,
            skipPersistUserMsg: true,
          });
        }
        return;
      }

      if (!accumulated.trim()) {
        setChatError('No reply received from the AI. Please retry your message.');
        setLastFailedAttempt({
          text: combinedText,
          history: updatedHistory,
          preset: presetToUse,
          convId,
          skipPersistUserMsg: true,
        });
        return;
      }

      const nowIso = new Date().toISOString();
      const assistantMsg: ChatMessage = {
        id: metaMessageId || streamMsgIdRef.current || `msg_${Date.now()}`,
        ownerId: profile.uid,
        conversationId: convId,
        role: 'assistant',
        content: accumulated,
        model: modelToUse,
        provider: metaProvider,
        latencyMs: metaLatency,
        tokenEstimate: metaTokens || Math.max(1, Math.round(accumulated.length / 4)),
        partial: false,
        createdAt: nowIso,
      };

      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === assistantMsg.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = assistantMsg;
          return copy;
        }
        return [...prev, assistantMsg];
      });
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

      if (saveWarning) {
        setChatError(saveWarning);
      }

      void refreshProfile();
      if (autoSpeakRepliesRef.current) {
        void speakMessage(assistantMsg.id, accumulated, voiceLang);
      }
    } catch (err) {
      clearWatchdogs();
      clearFlushTimer();
      const isAbort = (err as { name?: string })?.name === 'AbortError';

      if (isAbort && !timedOutReason) {
        return;
      }

      const errText = timedOutReason
        ? timedOutReason
        : err instanceof Error
          ? err.message
          : 'Unable to complete AI request. Please try again.';

      if (streamedTextRef.current.trim()) {
        commitPartialStream(true);
        setChatError(`${errText} Tap Continue to resume from the saved output.`);
      } else {
        setChatError(errText);
        if (!userMsgPersisted && composerPayload) {
          composerRef.current?.restorePayload(composerPayload);
        }
        setLastFailedAttempt({
          text: combinedText,
          history: updatedHistory,
          preset: presetToUse,
          convId,
          skipPersistUserMsg: userMsgPersisted,
          mediaAttachments,
          clientMessageId,
        });
      }
    } finally {
      clearWatchdogs();
      clearFlushTimer();
      streamedTextRef.current = '';
      streamMsgIdRef.current = '';
      setIsStreaming(false);
      setStreamingContent('');
      abortRef.current = null;
      sendingRef.current = false;
    }
  };

  sendMessageRef.current = (opts?: SendOptions) => sendMessage(opts);

  const handleComposerSend = useCallback((payload: ComposerPayload) => {
    void sendMessageRef.current?.({ composerPayload: payload });
  }, []);

  const handleDirectVoiceSend = useCallback((spoken: string) => {
    const clean = spoken.trim();
    if (!clean) return;
    setChatError(null);
    void sendMessageRef.current?.({ overrideText: clean });
  }, []);

  const handleComposerError = useCallback((message: string) => {
    setChatError(message);
  }, []);

  const handleVoiceActiveChange = useCallback(
    (listening: boolean) => {
      if (listening) stopSpeaking();
    },
    [stopSpeaking],
  );

  const handleRetryFailed = () => {
    if (!lastFailedAttempt || isStreaming) return;
    const attempt = lastFailedAttempt;
    setLastFailedAttempt(null);
    setChatError(null);
    void sendMessage({
      overrideText: attempt.text,
      overrideHistory: attempt.history,
      overridePreset: attempt.preset,
      existingConvId: attempt.convId,
      skipPersistUserMsg: attempt.skipPersistUserMsg,
    });
  };

  const handleCopyMessage = useCallback(async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  }, []);

  const handleSpeakRow = useCallback(
    (id: string, text: string) => {
      void speakMessage(id, text, voiceLang);
    },
    [speakMessage, voiceLang],
  );

  const handleStartEdit = useCallback((msg: ChatMessage) => {
    setEditingMsgId(msg.id);
    setEditingMsgText(msg.content);
  }, []);

  const handleCancelEdit = useCallback(() => {
    setEditingMsgId(null);
  }, []);

  const handlePreviewHtml = useCallback((html: string) => {
    setPreviewHtml(html);
  }, []);

  const handleRegenerate = useCallback(async () => {
    if (isStreaming || messages.length === 0) return;
    const lastUserIdx = [...messages].map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return;
    const lastUserMsg = messages[lastUserIdx];
    const historyUpToUser = messages.slice(0, lastUserIdx + 1);
    await sendMessageRef.current?.({
      overrideText: lastUserMsg.content,
      overrideHistory: historyUpToUser,
      overridePreset: selectedPreset,
      existingConvId: activeConversationId,
      skipPersistUserMsg: true,
    });
  }, [isStreaming, messages, selectedPreset, activeConversationId]);

  const handleResumePartial = useCallback(
    (msg: ChatMessage) => {
      if (isStreaming) return;
      const tailSnippet = msg.content.slice(-260).replace(/\n+/g, ' ').trim();
      const continuePrompt = `Continue exactly where you left off without repeating earlier text. Last snippet: "${tailSnippet}"`;
      void sendMessageRef.current?.({
        overrideText: continuePrompt,
        overridePreset: selectedPreset,
        existingConvId: activeConversationId,
      });
    },
    [isStreaming, selectedPreset, activeConversationId],
  );

  const handleSaveEditedMessage = useCallback(
    async (msg: ChatMessage) => {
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
        const updatedMsg: ChatMessage = { ...msg, content: clean };
        const historyUpToEdited =
          idx >= 0 ? [...messages.slice(0, idx), updatedMsg] : [updatedMsg];
        setMessages(historyUpToEdited);
        if (msg.role === 'user') {
          await sendMessageRef.current?.({
            overrideText: clean,
            overrideHistory: historyUpToEdited,
            overridePreset: selectedPreset,
            existingConvId: activeConversationId,
            skipPersistUserMsg: true,
          });
        }
      } catch (error) {
        setChatError(error instanceof Error ? error.message : 'Unable to save edited message.');
      }
    },
    [editingMsgText, activeConversationId, messages, selectedPreset],
  );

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
      <div className="min-h-[100dvh] flex items-center justify-center bg-[#f4f5f9] dark:bg-[var(--oa-chat-bg)]">
        <div className="h-7 w-7 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#f4f5f9] dark:bg-[var(--oa-chat-bg)] px-6 text-center">
        <OALogo size={54} showWordmark={false} variant="gradient" />
        <h1 className="mt-6 font-display text-2xl font-semibold text-[#11141c] dark:text-white">
          Sign in to open OA AI
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-[#A5A6AF] max-w-sm">
          Your conversations, saved drafts, and preferred models stay synced across every device.
        </p>
        <div className="mt-7 flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="rounded-full bg-[#25262B] dark:bg-white px-7 py-2.5 text-sm font-semibold text-white dark:text-[#25262B] hover:opacity-90 transition-opacity cursor-pointer"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => navigate('/register')}
            className="rounded-full oa-glass-btn px-7 py-2.5 text-sm font-medium text-[#11141c] dark:text-white cursor-pointer"
          >
            Create Account
          </button>
        </div>
      </div>
    );
  }

  const usedToday = profile.dailyResetDate === getTodayDateKey() ? profile.dailyMessagesUsed : 0;

  return (
    <div className="relative h-[100dvh] w-full flex overflow-hidden bg-[#f4f5f9] dark:bg-[var(--oa-chat-bg)] text-[#11141c] dark:text-white">
      {/* Backdrop Dim + Floating Close Button When Sidebar Slides In */}
      <div
        onClick={() => setSidebarOpen(false)}
        aria-hidden={!sidebarOpen}
        className={`fixed inset-0 z-30 bg-black/50 backdrop-blur-[2px] transition-opacity duration-300 ${
          sidebarOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      />

      {/* Circular Glass Close Button floating just outside the right edge of the open sidebar */}
      <button
        type="button"
        onClick={() => setSidebarOpen(false)}
        aria-label="Close sidebar"
        className={`fixed top-5 left-[min(82vw+14px,344px)] z-50 flex h-11 w-11 items-center justify-center rounded-full oa-glass-btn text-white transition-all duration-300 cursor-pointer ${
          sidebarOpen
            ? 'opacity-100 scale-100 pointer-events-auto'
            : 'opacity-0 scale-75 pointer-events-none'
        }`}
      >
        <X className="h-5 w-5" />
      </button>

      {/* Modern Slide-In Navigation Sidebar (#303139) */}
      <aside
        aria-label="Navigation sidebar"
        className={`fixed inset-y-0 left-0 z-40 w-[82vw] max-w-[330px] flex flex-col bg-white dark:bg-[var(--oa-sidebar-bg)] border-r border-slate-200 dark:border-white/[0.06] shadow-2xl shadow-black/50 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Top Brand Row */}
        <div className="px-6 pt-3 pb-6 flex items-center justify-between">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              setSidebarOpen(false);
              navigate('/');
            }}
            className="shrink-0"
          >
            <OALogo size={36} variant="gradient" />
          </a>
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Search chats"
            title="Search chats (Ctrl+K)"
            className="flex h-9 w-9 items-center justify-center rounded-full text-slate-500 dark:text-[#A5A6AF] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {/* Agents Navigation Item */}
        <div className="px-4 mb-5">
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              navigate('/tools');
            }}
            className="group flex w-full items-center justify-between rounded-2xl px-3.5 py-3 text-left text-[17px] font-medium text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.07] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-3.5">
              <Bot className="h-6 w-6 text-slate-700 dark:text-white/95 stroke-[1.9]" />
              <span>Agents</span>
            </span>
            <ChevronRight className="h-4 w-4 text-slate-400 dark:text-[#A5A6AF] group-hover:translate-x-0.5 transition-transform" />
          </button>
        </div>

        {/* Optional Clean Search Bar */}
        {searchOpen && (
          <div className="px-5 mb-3">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#A5A6AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search chats..."
                className="w-full rounded-xl bg-slate-100 dark:bg-[#41434B]/80 border border-slate-200 dark:border-white/[0.08] pl-8 pr-8 py-2 text-sm text-[#11141c] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#A5A6AF] focus:outline-none focus:ring-2 focus:ring-indigo-400/40"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#A5A6AF] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Chats Section */}
        <div className="px-6 pb-2.5 flex items-center justify-between">
          <span className="text-[13px] font-medium text-slate-500 dark:text-[#A5A6AF]">
            Chats
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-3.5 pb-4 space-y-1">
          {loadingChats && conversations.length === 0 ? (
            <div className="px-3 py-4 text-sm text-slate-500 dark:text-[#A5A6AF]">
              Loading chats...
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="px-3 py-6 text-sm text-slate-500 dark:text-[#A5A6AF]">
              {searchTerm ? 'No matching chats.' : 'Your conversations will appear here.'}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const active = conv.id === activeConversationId;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1.5 rounded-2xl px-3.5 py-2.5 transition-colors ${
                    active
                      ? 'bg-slate-200/80 dark:bg-[var(--oa-composer-bg)] text-[#11141c] dark:text-white font-medium'
                      : 'text-slate-700 dark:text-white/90 hover:bg-slate-100 dark:hover:bg-white/[0.06]'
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
                      className="flex-1 min-w-0 rounded-lg border border-indigo-400 bg-white dark:bg-[var(--oa-chat-bg)] px-2 py-0.5 text-sm text-[#11141c] dark:text-white focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectConversation(conv)}
                      className="flex-1 min-w-0 text-left truncate text-[15px] cursor-pointer"
                      title={conv.title}
                    >
                      {conv.pinned && (
                        <Pin className="h-3.5 w-3.5 inline mr-1.5 text-indigo-400" />
                      )}
                      {conv.title}
                    </button>
                  )}

                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(conv)}
                      title={conv.pinned ? 'Unpin' : 'Pin'}
                      className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/[0.1] cursor-pointer"
                    >
                      <Pin className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingChatId(conv.id);
                        setEditingTitle(conv.title);
                      }}
                      title="Rename"
                      className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/[0.1] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteConversation(conv.id)}
                      title="Delete"
                      className="p-1.5 rounded-lg hover:bg-red-500/20 text-red-400 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Circular Glass Settings (Left) & New Chat (Right) */}
        <div className="px-5 pt-3 flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              navigate('/settings');
            }}
            aria-label="Settings"
            title="Settings"
            className="flex h-12 w-12 items-center justify-center rounded-full oa-glass-btn text-[#11141c] dark:text-white transition-transform active:scale-95 cursor-pointer"
          >
            <Settings className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={handleNewChat}
            aria-label="New Chat"
            title="New Chat"
            className="flex h-12 w-12 items-center justify-center rounded-full oa-glass-btn text-[#11141c] dark:text-white transition-transform active:scale-95 cursor-pointer"
          >
            <SquarePen className="h-5 w-5" />
          </button>
        </div>
      </aside>

      {/* Main Full-Screen Minimal Chat Pane (#25262B) */}
      <div className="flex-1 flex flex-col min-w-0 h-full">
        {/* Floating Minimal Top Bar */}
        <header className="relative z-20 shrink-0 px-4 sm:px-6 pt-[max(0.85rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-3">
          {/* Top-Left Circular Glass Hamburger Menu Button */}
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open menu"
            className="flex h-11 w-11 items-center justify-center rounded-full oa-glass-btn text-[#11141c] dark:text-white transition-transform active:scale-95 cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>

          {/* Subtle Active Agent / Model Indicator (only when conversing or tool active) */}
          {(messages.length > 0 || activeTool) && (
            <div className="min-w-0 flex items-center gap-2">
              <span className="truncate text-sm font-medium text-slate-700 dark:text-[#A5A6AF]">
                {activeTool ? activeTool.name : selectedPreset.name}
              </span>
              {activeTool && (
                <button
                  type="button"
                  onClick={() => setSelectedToolId('')}
                  aria-label="Clear active agent"
                  className="text-[#A5A6AF] hover:text-white cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Top-Right Unified Rounded Glass Pill (New Chat + More Options) */}
          <div ref={moreMenuRef} className="relative">
            <div className="flex h-11 items-center rounded-full oa-glass-btn px-1">
              <button
                type="button"
                onClick={handleNewChat}
                aria-label="New Chat"
                title="New Chat (Alt+N)"
                className="flex h-9 w-10 items-center justify-center rounded-full text-[#11141c] dark:text-white hover:bg-black/5 dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
              >
                <SquarePen className="h-[18px] w-[18px]" />
              </button>
              <span className="h-4 w-px bg-slate-300/70 dark:bg-white/[0.14]" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setMoreMenuOpen((v) => !v)}
                aria-label="More options"
                aria-expanded={moreMenuOpen}
                className="flex h-9 w-10 items-center justify-center rounded-full text-[#11141c] dark:text-white hover:bg-black/5 dark:hover:bg-white/[0.1] transition-colors cursor-pointer"
              >
                <MoreHorizontal className="h-5 w-5" />
              </button>
            </div>

            {/* More Options Popover — Keeps Every Existing Control Accessible Without Clutter */}
            {moreMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2.5 w-72 rounded-2xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[var(--oa-sidebar-bg)] shadow-2xl shadow-black/50 p-2 z-50 space-y-2"
              >
                {/* Model Picker */}
                <div className="px-1.5 pt-1">
                  <div className="mb-1.5 px-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-[#A5A6AF]">
                    Model
                  </div>
                  <ModelSelector
                    selected={selectedPreset}
                    onSelect={(preset) => {
                      handleSelectPreset(preset);
                      setMoreMenuOpen(false);
                    }}
                    allowV2={allowV2}
                    providerStatuses={providerStatuses}
                    compact
                    align="right"
                    onLockedSelect={() => {
                      setMoreMenuOpen(false);
                      setUpgradePrompt(true);
                    }}
                  />
                </div>

                {/* Chat / Coding Mode Switch */}
                <div className="px-1.5">
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 dark:bg-[var(--oa-chat-bg)] p-1">
                    <button
                      type="button"
                      onClick={() => setChatMode('chat')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        chatMode === 'chat'
                          ? 'bg-white dark:bg-[var(--oa-composer-bg)] text-[#11141c] dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-[#A5A6AF]'
                      }`}
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>Chat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setChatMode('coding')}
                      className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                        chatMode === 'coding'
                          ? 'bg-white dark:bg-[var(--oa-composer-bg)] text-[#11141c] dark:text-white shadow-sm'
                          : 'text-slate-500 dark:text-[#A5A6AF]'
                      }`}
                    >
                      <Code2 className="h-3.5 w-3.5" />
                      <span>Coding</span>
                    </button>
                  </div>
                </div>

                <div className="border-t border-slate-200 dark:border-white/[0.08] pt-1 space-y-0.5">
                  {messages.length > 0 && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleExportConversation}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
                    >
                      <Download className="h-4 w-4 text-[#A5A6AF]" />
                      <span>Export Chat</span>
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      navigate('/history');
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <History className="h-4 w-4 text-[#A5A6AF]" />
                    <span>All History</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      navigate('/plugins');
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <Puzzle className="h-4 w-4 text-[#A5A6AF]" />
                    <span>Plugins</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      navigate('/profile');
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-sm text-slate-700 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <User className="h-4 w-4 text-[#A5A6AF] shrink-0" />
                      <span className="truncate">{profile.displayName}</span>
                    </span>
                    <span className="text-[11px] font-mono text-[#A5A6AF] tabular-nums">
                      {usedToday}/{isAdmin ? '∞' : activePlan.dailyMessageLimit}
                    </span>
                  </button>

                  {conversations.length > 0 && (
                    <div className="px-1 pt-0.5">
                      {!confirmClearAll ? (
                        <button
                          type="button"
                          onClick={() => setConfirmClearAll(true)}
                          className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-sm text-red-500 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                          <span>Clear All Chats</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 px-1 py-1">
                          <button
                            type="button"
                            disabled={clearingAll}
                            onClick={() => void handleClearAllChats()}
                            className="flex-1 rounded-lg bg-red-600 hover:bg-red-700 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                          >
                            {clearingAll ? 'Clearing...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearAll(false)}
                            className="rounded-lg border border-white/[0.14] px-3 py-1.5 text-xs text-white cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-200 dark:border-white/[0.08] pt-1.5 px-1.5 flex items-center justify-between">
                  <ThemeToggle />
                  <button
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false);
                      void logout().then(() => navigate('/'));
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-[#A5A6AF] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Logout</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Connection Dropped Notice */}
        {!isOnline && (
          <div
            role="status"
            className="shrink-0 mx-4 mt-1 flex items-center justify-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-700 dark:text-amber-300"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>Offline — your unsent draft and loaded chats stay safe.</span>
          </div>
        )}

        {/* Messages / Minimal Centered Empty State */}
        <div
          ref={scrollContainerRef}
          onScroll={handleViewportScroll}
          className="relative flex-1 overflow-y-auto px-4 sm:px-6"
        >
          {messages.length === 0 && !isStreaming && !chatError ? (
            <div className="h-full flex flex-col items-center justify-center pb-12 text-center select-none">
              <div className="relative flex items-center justify-center">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute h-28 w-28 rounded-full bg-gradient-to-tr from-indigo-500/25 via-sky-400/20 to-indigo-400/20 blur-2xl"
                />
                <OALogo size={64} showWordmark={false} variant="gradient" className="relative" />
              </div>
              <h1 className="mt-5 font-display text-[22px] sm:text-2xl font-medium tracking-tight text-[#11141c] dark:text-white">
                Ask Your AI
              </h1>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl py-4 space-y-6">
              {hasMoreMessages && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={loadingOlder}
                    onClick={() => void handleLoadOlderMessages()}
                    className="inline-flex items-center gap-2 rounded-full oa-glass-btn px-4 py-1.5 text-xs font-medium text-slate-700 dark:text-white disabled:opacity-50 cursor-pointer"
                  >
                    {loadingOlder && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    <span>{loadingOlder ? 'Loading...' : 'Load earlier messages'}</span>
                  </button>
                </div>
              )}

              {messages.map((msg, idx) => (
                <ChatMessageRow
                  key={msg.id}
                  msg={msg}
                  isLast={idx === messages.length - 1}
                  isStreaming={isStreaming}
                  profile={profile}
                  copiedId={copiedId}
                  speakingId={speakingId}
                  speakingLoadingId={speakingLoadingId}
                  isEditing={editingMsgId === msg.id}
                  editingText={editingMsgId === msg.id ? editingMsgText : ''}
                  onChangeEditingText={setEditingMsgText}
                  onCancelEdit={handleCancelEdit}
                  onSaveEdit={(m) => void handleSaveEditedMessage(m)}
                  onStartEdit={handleStartEdit}
                  onCopy={(id, text) => void handleCopyMessage(id, text)}
                  onSpeak={handleSpeakRow}
                  onPreviewHtml={handlePreviewHtml}
                  onRegenerate={() => void handleRegenerate()}
                  onResumePartial={handleResumePartial}
                />
              ))}

              {isStreaming && (
                <div className="flex gap-3 justify-start">
                  <div className="pt-0.5 shrink-0">
                    <OALogo size={28} showWordmark={false} variant="gradient" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="px-1 py-0.5 overflow-hidden">
                      {streamingContent ? (
                        <MarkdownMessage
                          content={streamingContent}
                          onPreviewHtml={handlePreviewHtml}
                          isStreaming
                        />
                      ) : (
                        <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-[#A5A6AF]">
                          <span className="h-4 w-4 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin shrink-0" />
                          <span>Thinking with {streamPresetRef.current.name}...</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center justify-between px-1 text-[11px] font-mono tabular-nums text-[#A5A6AF]">
                      <span>
                        {streamPresetRef.current.name} · {(streamElapsedMs / 1000).toFixed(1)}s
                        {streamingContent
                          ? ` · ${streamingContent.length.toLocaleString()} chars`
                          : ''}
                      </span>
                      <button
                        type="button"
                        onClick={handleStop}
                        className="text-red-400 hover:underline font-sans font-medium cursor-pointer"
                      >
                        Stop
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {chatError &&
                (() => {
                  const isAuthErr = /please sign in|session expired|sign in again/i.test(chatError);
                  return (
                    <div
                      role="alert"
                      className="rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-200 flex flex-wrap items-center justify-between gap-3"
                    >
                      <span className="flex-1 min-w-[200px] leading-relaxed">{chatError}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        {isAuthErr ? (
                          <button
                            type="button"
                            onClick={() => navigate('/login')}
                            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-[#25262B] cursor-pointer"
                          >
                            <span>Sign In</span>
                          </button>
                        ) : (
                          lastFailedAttempt &&
                          !isStreaming && (
                            <button
                              type="button"
                              onClick={handleRetryFailed}
                              className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-[#25262B] cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                              <span>Retry</span>
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setChatError(null);
                            setLastFailedAttempt(null);
                          }}
                          className="p-1 hover:opacity-75 cursor-pointer"
                          aria-label="Dismiss error"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })()}

              <div ref={messagesEndRef} />
            </div>
          )}

          {showScrollBottom && messages.length > 0 && (
            <button
              type="button"
              onClick={() => scrollToBottom('smooth')}
              aria-label="Jump to latest message"
              className="sticky bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full oa-glass-btn px-3.5 py-1.5 text-xs font-medium text-[#11141c] dark:text-white cursor-pointer"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Latest</span>
            </button>
          )}
        </div>

        {/* Fixed Floating Charcoal Input Bar */}
        <ChatComposer
          ref={composerRef}
          conversationKey={activeConversationId ?? 'new'}
          chatMode={chatMode}
          isStreaming={isStreaming}
          voiceLang={voiceLang}
          autoSpeakReplies={autoSpeakReplies}
          onToggleVoiceLang={() => setVoiceLang((prev) => (prev === 'en-IN' ? 'hi-IN' : 'en-IN'))}
          onToggleAutoSpeak={() =>
            setAutoSpeakReplies((prev) => {
              if (prev) stopSpeaking();
              return !prev;
            })
          }
          onSend={handleComposerSend}
          onDirectVoiceSend={handleDirectVoiceSend}
          onStop={handleStop}
          onError={handleComposerError}
          onVoiceActiveChange={handleVoiceActiveChange}
        />
      </div>

      {/* Sandboxed Live Website Preview Modal */}
      {previewHtml && <LivePreviewModal html={previewHtml} onClose={() => setPreviewHtml(null)} />}

      {/* Upgrade Prompt Modal */}
      {upgradePrompt && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[var(--oa-sidebar-bg)] p-6 shadow-2xl">
            <h2 className="font-display text-xl font-semibold text-[#11141c] dark:text-white">
              Unlock Pro Models
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-[#A5A6AF]">
              OA Reasoning, Helios Pro, and Veritas Studio are included with the Premium Plan for deeper coding accuracy and higher daily limits.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setUpgradePrompt(false);
                  navigate('/upgrade');
                }}
                className="flex-1 rounded-full bg-[#25262B] dark:bg-white py-2.5 text-sm font-semibold text-white dark:text-[#25262B] cursor-pointer"
              >
                View Premium Plan
              </button>
              <button
                type="button"
                onClick={() => setUpgradePrompt(false)}
                className="rounded-full oa-glass-btn px-5 py-2.5 text-sm font-medium text-[#11141c] dark:text-white cursor-pointer"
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
