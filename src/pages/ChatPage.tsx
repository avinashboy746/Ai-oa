import {
  ArrowDown,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  Edit3,
  Eye,
  History,
  Loader2,
  Lock,
  Menu,
  MessageSquare,
  Mic,
  Paperclip,
  Pencil,
  Pin,
  Plus,
  Puzzle,
  RefreshCw,
  RotateCcw,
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
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react';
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
import { apiFetch, friendlyHttpError, timestampToMs } from '../lib/api.ts';
import { loadPreferences, type ChatMode, type PreferredLanguage } from '../lib/preferences.ts';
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

interface SendOptions {
  overrideText?: string;
  overrideHistory?: ChatMessage[];
  overrideModel?: ModelId;
  skipPersistUserMsg?: boolean;
  existingConvId?: string | null;
}

interface FailedAttempt {
  text: string;
  history: ChatMessage[];
  model: ModelId;
  convId: string | null;
  skipPersistUserMsg: boolean;
}

const IDLE_STREAM_TIMEOUT_MS = 45_000;
const MAX_STREAM_DURATION_MS = 180_000;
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

  const initialPrefs = useMemo(() => loadPreferences(), []);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingChats, setLoadingChats] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const [selectedModel, setSelectedModel] = useState<ModelId>('OA_AI_V1');
  const [chatMode, setChatMode] = useState<ChatMode>(initialPrefs.defaultChatMode);
  const [preferredLang, setPreferredLang] = useState<PreferredLanguage>(initialPrefs.language);
  const [autoScrollEnabled, setAutoScrollEnabled] = useState<boolean>(initialPrefs.autoScroll);
  const [selectedToolId, setSelectedToolId] = useState<string>('');
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [input, setInput] = useState('');
  const [attachment, setAttachment] = useState<{ name: string; content: string } | null>(null);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'hi-IN'>(
    initialPrefs.language === 'hi' ? 'hi-IN' : 'en-IN',
  );
  const [voiceState, setVoiceState] = useState<VoiceState | null>(null);
  const [autoSendVoice, setAutoSendVoice] = useState(false);
  const [autoSpeakReplies, setAutoSpeakReplies] = useState(initialPrefs.autoReadReplies);

  const voiceControlsRef = useRef<VoiceControls | null>(null);
  const sendMessageRef = useRef<((opts?: SendOptions) => Promise<void>) | null>(null);
  const autoSpeakRepliesRef = useRef(initialPrefs.autoReadReplies);
  const {
    speakingId,
    loadingId: speakingLoadingId,
    speak: speakMessage,
    stop: stopSpeaking,
  } = useSpeechPlayback();

  useEffect(() => {
    autoSpeakRepliesRef.current = autoSpeakReplies;
  }, [autoSpeakReplies]);

  // Sync preferences when returning from Settings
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
    void sendMessageRef.current?.({ overrideText: clean });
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
  const streamModelRef = useRef<ModelId>('OA_AI_V1');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const modelMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    activeConvIdRef.current = activeConversationId;
  }, [activeConversationId]);

  const activePlan = useMemo(
    () => plans.find((p) => p.id === (profile?.plan || 'free')) ?? plans[0],
    [plans, profile?.plan],
  );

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

  const scheduleStreamRender = useCallback(
    (text: string) => {
      streamedTextRef.current = text;
      if (streamFlushTimerRef.current !== null) return;
      streamFlushTimerRef.current = window.setTimeout(() => {
        streamFlushTimerRef.current = null;
        setStreamingContent(streamedTextRef.current);
      }, STREAM_RENDER_INTERVAL_MS);
    },
    [],
  );

  useEffect(() => {
    return () => {
      clearFlushTimer();
      abortRef.current?.abort();
    };
  }, [clearFlushTimer]);

  // Close model menu on outside click
  useEffect(() => {
    if (!modelMenuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (modelMenuRef.current && !modelMenuRef.current.contains(e.target as Node)) {
        setModelMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [modelMenuOpen]);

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
    // Instant scroll while actively streaming avoids jitter & fighting user scroll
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
        const data = await apiFetch<{ messages: ChatMessage[] }>(
          `/api/conversations/${encodeURIComponent(convId)}/messages`,
        );
        const loaded = [...(data.messages || [])].sort(
          (a, b) => timestampToMs(a.createdAt) - timestampToMs(b.createdAt),
        );
        setMessages(loaded);
        window.requestAnimationFrame(() => scrollToBottom('auto'));
      } catch (error) {
        setChatError(error instanceof Error ? error.message : 'Unable to load chat messages.');
      }
    },
    [profile, scrollToBottom],
  );

  useEffect(() => {
    if (profile) {
      void loadConversations();
      void apiFetch<{ docs: KnowledgeDoc[] }>('/api/knowledge')
        .then((data) => {
          setKnowledgeDocs(data.docs || []);
        })
        .catch(() => {
          // RAG knowledge base optional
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

  const commitPartialStream = useCallback(
    (labelSuffix: string) => {
      const partial = streamedTextRef.current.trim();
      if (!partial || !profile) return;
      const nowIso = new Date().toISOString();
      const partialMsg: ChatMessage = {
        id: `partial_${Date.now()}`,
        ownerId: profile.uid,
        conversationId: activeConvIdRef.current || '',
        role: 'assistant',
        content: `${partial}\n\n*${labelSuffix}*`,
        model: streamModelRef.current,
        createdAt: nowIso,
      };
      setMessages((prev) => [...prev, partialMsg]);
    },
    [profile],
  );

  const handleStop = useCallback(() => {
    if (!isStreaming) return;
    clearFlushTimer();
    abortRef.current?.abort();
    abortRef.current = null;
    commitPartialStream('Generation stopped.');
    streamedTextRef.current = '';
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
    setIsStreaming(false);
    setStreamingContent('');
    setActiveConversationId(null);
    setMessages([]);
    setChatError(null);
    setLastFailedAttempt(null);
    setSidebarOpen(false);
    setShowScrollBottom(false);
    isNearBottomRef.current = true;
    navigate('/chat', true);
  }, [stopSpeaking, clearFlushTimer, navigate]);

  // Keyboard shortcuts: Ctrl/Cmd+K search, Alt+N new chat, Esc stop/close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
      } else if (e.key === 'Escape') {
        if (modelMenuOpen) {
          setModelMenuOpen(false);
        } else if (isStreaming) {
          handleStop();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNewChat, handleStop, isStreaming, modelMenuOpen]);

  const handleSelectConversation = (conv: Conversation) => {
    clearFlushTimer();
    abortRef.current?.abort();
    abortRef.current = null;
    sendingRef.current = false;
    streamedTextRef.current = '';
    setIsStreaming(false);
    setStreamingContent('');
    setActiveConversationId(conv.id);
    setSelectedModel(conv.model);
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
      handleNewChat();
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Unable to clear chat history.');
    } finally {
      setClearingAll(false);
    }
  };

  const handleExportConversation = () => {
    if (messages.length === 0) return;
    const title = activeConversation?.title || 'OA AI Chat';
    const mdLines = [
      `# ${title}`,
      '',
      `Exported from OA AI on ${new Date().toLocaleString()}`,
      '',
      '---',
      '',
      ...messages.map((m) => {
        const who = m.role === 'user' ? 'You' : `OA AI (${m.model === 'OA_AI_V2' ? 'V2' : 'V1'})`;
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

  const sendMessage = async (opts: SendOptions = {}) => {
    const {
      overrideText,
      overrideHistory,
      overrideModel,
      skipPersistUserMsg = false,
      existingConvId,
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

    const usingComposer = overrideText === undefined;
    const baseText = (overrideText ?? input).trim();
    const pendingAttachment = usingComposer ? attachment : null;
    const combinedText = pendingAttachment
      ? `${baseText}\n\n[Attached file: ${pendingAttachment.name}]\n\`\`\`\n${pendingAttachment.content}\n\`\`\``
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

    sendingRef.current = true;
    streamModelRef.current = modelToUse;
    setChatError(null);
    setLastFailedAttempt(null);

    let convId = existingConvId !== undefined ? existingConvId : activeConversationId;
    const baseMessages = overrideHistory ?? messages;
    let userMsgPersisted = skipPersistUserMsg;
    let updatedHistory: ChatMessage[] = baseMessages;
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
              role: 'user',
              content: combinedText.slice(0, 60000),
              model: modelToUse,
            }),
          },
        );
        userMsgPersisted = true;
        updatedHistory = [...baseMessages, savedMsg.message];
        setMessages(updatedHistory);
      } else {
        // Retry / regenerate reuses the existing user message at the end of history
        updatedHistory = [...baseMessages];
        setMessages(updatedHistory);
      }

      // Clear composer only AFTER conversation/message save succeeded so user never loses input
      if (usingComposer) {
        setInput('');
        setAttachment(null);
      }

      streamedTextRef.current = '';
      setStreamingContent('');
      setIsStreaming(true);
      isNearBottomRef.current = true;
      setShowScrollBottom(false);

      const modelCfg = modelConfigs.find((m) => m.id === modelToUse);
      const toolAddon = activeTool?.systemPromptAddon
        ? `\n\nActive Tool (${activeTool.name}): ${activeTool.systemPromptAddon}`
        : '';
      const systemPrompt = `${modelCfg?.systemPrompt || ''}${toolAddon}`.trim();
      const ragContext = buildRagContext(combinedText, knowledgeDocs);

      // Optional Bearer token (only present immediately after login/register);
      // Primary auth uses the HttpOnly session cookie via credentials: 'include'.
      const idToken = await getIdToken();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'oa-ai',
      };
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
      }

      const controller = new AbortController();
      abortRef.current = controller;

      const resetIdleTimer = () => {
        if (idleTimer !== null) window.clearTimeout(idleTimer);
        idleTimer = window.setTimeout(() => {
          timedOutReason = 'The AI response stalled (connection timeout). Please retry.';
          controller.abort();
        }, IDLE_STREAM_TIMEOUT_MS);
      };

      resetIdleTimer();
      maxTimer = window.setTimeout(() => {
        timedOutReason = 'The response reached the maximum time limit. Partial output has been kept.';
        controller.abort();
      }, MAX_STREAM_DURATION_MS);

      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({
          conversationId: convId,
          modelId: modelToUse,
          provider: modelCfg?.provider || 'gemini',
          fallbackProvider: modelCfg?.fallbackProvider || 'none',
          modelName:
            modelCfg?.modelName ||
            (modelToUse === 'OA_AI_V2' ? 'gemini-helium' : 'gemini-3.5-flash-lite'),
          thinkingLevel: modelCfg?.thinkingLevel || (modelToUse === 'OA_AI_V2' ? 'low' : 'minimal'),
          systemPrompt,
          ragContext,
          chatMode,
          language: preferredLang,
          messages: updatedHistory.slice(-20).map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.content,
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
        throw new Error(friendlyHttpError(response.status, serverMsg));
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

      const handleBlock = (block: string) => {
        const parsed = parseSseBlock(block);
        if (!parsed) return;
        const { event: ev, payload } = parsed;
        if (ev === 'delta' && typeof payload.text === 'string') {
          accumulated += payload.text;
          scheduleStreamRender(accumulated);
        } else if (ev === 'done') {
          if (typeof payload.provider === 'string') {
            metaProvider = payload.provider as typeof metaProvider;
          }
          if (typeof payload.latencyMs === 'number') metaLatency = payload.latencyMs;
          if (typeof payload.tokenEstimate === 'number') metaTokens = payload.tokenEstimate;
          if (typeof payload.messageId === 'string') metaMessageId = payload.messageId;
        } else if (ev === 'error' && typeof payload.message === 'string') {
          streamError = payload.message;
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        resetIdleTimer();
        buffer += decoder.decode(value, { stream: true });
        const blocks = buffer.split(/\r?\n\r?\n/);
        buffer = blocks.pop() ?? '';
        for (const block of blocks) {
          handleBlock(block);
        }
      }

      // Flush any trailing bytes left at stream EOF
      buffer += decoder.decode();
      if (buffer.trim()) {
        for (const block of buffer.split(/\r?\n\r?\n/)) {
          handleBlock(block);
        }
      }

      clearWatchdogs();
      clearFlushTimer();

      if (streamError) {
        if (accumulated.trim()) {
          commitPartialStream(streamError);
        } else {
          setChatError(streamError);
          setLastFailedAttempt({
            text: combinedText,
            history: updatedHistory,
            model: modelToUse,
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
          model: modelToUse,
          convId,
          skipPersistUserMsg: true,
        });
        return;
      }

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
    } catch (err) {
      clearWatchdogs();
      clearFlushTimer();
      const isAbort = (err as { name?: string })?.name === 'AbortError';

      if (isAbort && !timedOutReason) {
        // User clicked Stop (handleStop already handled partial commit)
        return;
      }

      const errText = timedOutReason
        ? timedOutReason
        : err instanceof Error
          ? err.message
          : 'Unable to complete AI request. Please try again.';

      if (streamedTextRef.current.trim()) {
        commitPartialStream(errText);
      } else {
        setChatError(errText);
        // Restore user input only if the message was never saved yet
        if (!userMsgPersisted && usingComposer) {
          setInput(baseText);
          if (pendingAttachment) setAttachment(pendingAttachment);
        }
        setLastFailedAttempt({
          text: combinedText,
          history: updatedHistory,
          model: modelToUse,
          convId,
          skipPersistUserMsg: userMsgPersisted,
        });
      }
    } finally {
      clearWatchdogs();
      clearFlushTimer();
      streamedTextRef.current = '';
      setIsStreaming(false);
      setStreamingContent('');
      abortRef.current = null;
      sendingRef.current = false;
    }
  };

  sendMessageRef.current = (opts?: SendOptions) => sendMessage(opts);

  const handleRetryFailed = () => {
    if (!lastFailedAttempt || isStreaming) return;
    const attempt = lastFailedAttempt;
    setLastFailedAttempt(null);
    setChatError(null);
    void sendMessage({
      overrideText: attempt.text,
      overrideHistory: attempt.history,
      overrideModel: attempt.model,
      existingConvId: attempt.convId,
      skipPersistUserMsg: attempt.skipPersistUserMsg,
    });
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
    const historyUpToUser = messages.slice(0, lastUserIdx + 1);
    await sendMessage({
      overrideText: lastUserMsg.content,
      overrideHistory: historyUpToUser,
      overrideModel: selectedModel,
      existingConvId: activeConversationId,
      skipPersistUserMsg: true,
    });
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
      const updatedMsg: ChatMessage = { ...msg, content: clean };
      const historyUpToEdited =
        idx >= 0 ? [...messages.slice(0, idx), updatedMsg] : [updatedMsg];
      setMessages(historyUpToEdited);
      if (msg.role === 'user') {
        await sendMessage({
          overrideText: clean,
          overrideHistory: historyUpToEdited,
          overrideModel: selectedModel,
          existingConvId: activeConversationId,
          skipPersistUserMsg: true,
        });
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
      <div className="min-h-screen flex items-center justify-center bg-[#f4f5f9] dark:bg-[#090b10]">
        <div className="h-7 w-7 rounded-full border-2 border-[#5865f2] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f4f5f9] dark:bg-[#090b10] px-6 text-center">
        <OALogo size={40} />
        <h1 className="mt-6 font-display text-2xl font-bold text-[#11141c] dark:text-white">
          Sign in to open OA AI Chat
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-[#9298a8] max-w-sm">
          Your conversations, Coding Mode preferences, and daily usage sync across the website and installed app.
        </p>
        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="rounded-xl oa-gradient-bg px-6 py-2.5 text-sm font-semibold text-white cursor-pointer"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => navigate('/register')}
            className="rounded-xl border border-slate-300 dark:border-white/[0.1] px-6 py-2.5 text-sm font-semibold text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
          >
            Create Account
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex overflow-hidden bg-[#f4f5f9] dark:bg-[#090b10] text-[#11141c] dark:text-white">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[272px] shrink-0 flex flex-col border-r border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11141c] transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08]">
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
            className="lg:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-3 space-y-2.5">
          <button
            type="button"
            onClick={handleNewChat}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl oa-gradient-bg py-2.5 px-4 text-sm font-semibold text-white transition-colors cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>New Chat</span>
          </button>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 dark:text-[#9298a8] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search chats (Ctrl+K)"
              className="w-full rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] pl-8 pr-3 py-1.5 text-xs text-[#11141c] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#9298a8]/70 focus:outline-none focus:ring-2 focus:ring-[#5865f2]/60"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-0.5">
          {loadingChats && conversations.length === 0 ? (
            <div className="px-3 py-4 text-xs text-slate-500 dark:text-[#9298a8]">
              Loading conversations...
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="px-3 py-6 text-center text-xs text-slate-500 dark:text-[#9298a8]">
              {searchTerm ? 'No matching chats.' : 'No saved conversations yet.'}
            </div>
          ) : (
            filteredConversations.map((conv) => {
              const active = conv.id === activeConversationId;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                    active
                      ? 'bg-[#5865f2]/15 text-[#424ec7] dark:text-[#b4bcff] font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.05]'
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
                      className="flex-1 min-w-0 rounded border border-[#5865f2] bg-white dark:bg-[#090b10] px-2 py-0.5 text-xs text-[#11141c] dark:text-white"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleSelectConversation(conv)}
                      className="flex-1 min-w-0 text-left truncate text-xs cursor-pointer"
                      title={conv.title}
                    >
                      {conv.pinned && (
                        <Pin className="h-3 w-3 inline mr-1.5 text-[#5865f2] dark:text-[#7986ff]" />
                      )}
                      {conv.title}
                    </button>
                  )}

                  <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleTogglePin(conv)}
                      title={conv.pinned ? 'Unpin' : 'Pin'}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/[0.1] cursor-pointer"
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
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-white/[0.1] cursor-pointer"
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

        {/* Clear Chat History */}
        {conversations.length > 0 && (
          <div className="px-3 pb-2">
            {!confirmClearAll ? (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] py-1.5 text-[11px] font-medium text-slate-500 dark:text-[#9298a8] hover:text-red-500 hover:border-red-500/35 transition-colors cursor-pointer"
              >
                <Trash2 className="h-3 w-3" />
                <span>Clear chat history</span>
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={clearingAll}
                  onClick={() => void handleClearAllChats()}
                  className="flex-1 rounded-lg bg-red-600 hover:bg-red-700 py-1.5 text-[11px] font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  {clearingAll ? 'Clearing...' : 'Confirm Clear'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearAll(false)}
                  className="rounded-lg border border-slate-300 dark:border-white/[0.1] px-2.5 py-1.5 text-[11px] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}

        {/* Navigation Links */}
        <div className="border-t border-slate-200 dark:border-white/[0.08] px-2 py-2 grid grid-cols-2 gap-1 text-xs">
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
                className="inline-flex items-center gap-2 rounded-lg px-2.5 py-2 text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Account Footer */}
        <div className="border-t border-slate-200 dark:border-white/[0.08] p-3 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-[#9298a8]">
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
              className="w-full rounded-lg border border-[#5865f2]/40 bg-[#5865f2]/10 py-1.5 text-xs font-semibold text-[#5865f2] dark:text-[#b4bcff] hover:bg-[#5865f2]/20 cursor-pointer"
            >
              Upgrade to OA AI V2
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="flex items-center gap-2.5 min-w-0 flex-1 rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <UserAvatar
                src={profile.avatarUrl}
                initials={profile.initials}
                alt={profile.displayName}
                size="sm"
              />
              <span className="min-w-0 text-left">
                <span className="block truncate text-xs font-semibold text-[#11141c] dark:text-white">
                  {profile.displayName}
                </span>
                <span className="block truncate text-[11px] text-slate-500 dark:text-[#9298a8] capitalize">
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
        <header className="h-14 shrink-0 px-4 border-b border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11141c] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-slate-600 dark:text-[#9298a8] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Model Selector */}
            <div className="relative" ref={modelMenuRef}>
              <button
                type="button"
                onClick={() => setModelMenuOpen((o) => !o)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#151923] px-3 py-1.5 text-sm font-semibold text-[#11141c] dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{selectedModel === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1'}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 dark:text-[#9298a8]" />
              </button>

              {modelMenuOpen && (
                <div className="absolute left-0 mt-2 w-72 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#151923] shadow-2xl p-1.5 z-30">
                  {(
                    [
                      {
                        id: 'OA_AI_V1' as const,
                        title: 'OA AI V1',
                        desc: 'Fast everyday assistant · Hindi, English, Hinglish, Minecraft & Discord.',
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
                          ? 'bg-[#5865f2]/15 text-[#424ec7] dark:text-[#b4bcff]'
                          : 'hover:bg-slate-100 dark:hover:bg-white/[0.05]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold">{item.title}</span>
                        {item.locked && <Lock className="h-3.5 w-3.5 text-amber-500" />}
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-[#9298a8]">
                        {item.desc}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Chat Mode Toggle: Normal Chat vs Coding Assistant */}
            <div
              role="group"
              aria-label="Assistant mode"
              className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#090b10] p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => setChatMode('chat')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  chatMode === 'chat'
                    ? 'bg-[#5865f2] text-white'
                    : 'text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white'
                }`}
              >
                <MessageSquare className="h-3 w-3" />
                <span>Chat</span>
              </button>
              <button
                type="button"
                onClick={() => setChatMode('coding')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  chatMode === 'coding'
                    ? 'bg-[#5865f2] text-white'
                    : 'text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white'
                }`}
              >
                <Code2 className="h-3 w-3" />
                <span>Coding</span>
              </button>
            </div>

            {activeTool && (
              <button
                type="button"
                onClick={() => setSelectedToolId('')}
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-[#5865f2]/35 bg-[#5865f2]/10 px-2.5 py-1 text-xs font-medium text-[#5865f2] dark:text-[#b4bcff] cursor-pointer"
                title="Clear active tool"
              >
                <span>{activeTool.name}</span>
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleExportConversation}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
                title="Export conversation as Markdown"
                aria-label="Export conversation"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Export</span>
              </button>
            )}
            <PWAInstallButton variant="compact" className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="rounded-lg p-1.5 text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              title="Profile"
              aria-label="Open profile"
            >
              <User className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => void logout().then(() => navigate('/'))}
              className="hidden md:inline-flex rounded-lg border border-slate-200 dark:border-white/[0.08] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Logout
            </button>
          </div>
        </header>

        {/* Messages Viewport */}
        <div
          ref={scrollContainerRef}
          onScroll={handleViewportScroll}
          className="relative flex-1 overflow-y-auto px-4 sm:px-6 py-6"
        >
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.length === 0 && !isStreaming ? (
              <div className="py-12 sm:py-20 text-center">
                <div className="flex justify-center">
                  <OALogo size={46} showWordmark={false} />
                </div>
                <h1 className="mt-6 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#11141c] dark:text-white">
                  Welcome to OA AI
                </h1>
                <p className="mt-2 text-sm sm:text-base text-slate-600 dark:text-[#9298a8]">
                  Ask in Hindi, English, or Hinglish · {chatMode === 'coding' ? 'Coding Assistant Mode active' : 'Normal Chat Mode active'}
                </p>

                {/* Mobile Mode Toggle */}
                <div className="mt-5 inline-flex sm:hidden items-center rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11141c] p-0.5">
                  <button
                    type="button"
                    onClick={() => setChatMode('chat')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      chatMode === 'chat' ? 'bg-[#5865f2] text-white' : 'text-[#9298a8]'
                    }`}
                  >
                    Normal Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatMode('coding')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      chatMode === 'coding' ? 'bg-[#5865f2] text-white' : 'text-[#9298a8]'
                    }`}
                  >
                    Coding Mode
                  </button>
                </div>

                <div className="mt-10 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-left">
                  {STARTER_PROMPTS.map((starter) => (
                    <button
                      key={starter.title}
                      type="button"
                      onClick={() => {
                        setSelectedToolId(starter.toolId);
                        void sendMessage({
                          overrideText: starter.prompt,
                          overrideHistory: [],
                          overrideModel: starter.model,
                        });
                      }}
                      className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#151923] p-4 hover:border-[#5865f2]/60 transition-colors cursor-pointer text-left"
                    >
                      <h3 className="font-display text-sm font-semibold text-[#11141c] dark:text-white">
                        {starter.title}
                      </h3>
                      <p className="mt-1 text-xs text-slate-500 dark:text-[#9298a8] leading-relaxed">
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
                      className={`max-w-[90%] sm:max-w-[84%] space-y-1.5 min-w-0 ${
                        isUser ? 'items-end flex flex-col' : 'flex-1'
                      }`}
                    >
                      <div
                        className={
                          isUser
                            ? 'rounded-2xl rounded-tr-sm bg-[#5865f2] text-white px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap break-words max-w-full overflow-hidden'
                            : 'rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#151923] px-5 py-4 max-w-full overflow-hidden'
                        }
                      >
                        {editingMsgId === msg.id ? (
                          <div className="space-y-2 min-w-[240px]">
                            <textarea
                              value={editingMsgText}
                              onChange={(e) => setEditingMsgText(e.target.value)}
                              rows={3}
                              className="w-full rounded-lg bg-black/20 border border-white/25 px-3 py-2 text-sm text-white focus:outline-none"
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
                                className="px-2.5 py-1 text-xs font-semibold rounded-md bg-white text-[#424ec7] cursor-pointer"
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

                      <div className="flex flex-wrap items-center gap-3 px-1 text-[11px] text-slate-500 dark:text-[#9298a8]">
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
                          className="inline-flex items-center gap-1 hover:text-[#11141c] dark:hover:text-white cursor-pointer"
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
                              ? 'text-[#5865f2] dark:text-[#7986ff] font-semibold'
                              : 'hover:text-[#11141c] dark:hover:text-white'
                          }`}
                        >
                          {speakingLoadingId === msg.id ? (
                            <Loader2 className="h-3 w-3 animate-spin text-[#5865f2]" />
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
                        {isUser && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(msg.id);
                              setEditingMsgText(msg.content);
                            }}
                            className="inline-flex items-center gap-1 hover:text-[#11141c] dark:hover:text-white cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                        )}
                        {!isUser && previewDoc && (
                          <button
                            type="button"
                            onClick={() => setPreviewHtml(previewDoc)}
                            className="inline-flex items-center gap-1 font-medium text-[#5865f2] dark:text-[#7986ff] hover:underline cursor-pointer"
                          >
                            <Eye className="h-3 w-3" />
                            <span>Preview Website</span>
                          </button>
                        )}
                        {!isUser && idx === messages.length - 1 && !isStreaming && (
                          <button
                            type="button"
                            onClick={() => void handleRegenerate()}
                            className="inline-flex items-center gap-1 hover:text-[#11141c] dark:hover:text-white cursor-pointer"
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
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#151923] px-5 py-4 overflow-hidden">
                    {streamingContent ? (
                      <MarkdownMessage
                        content={streamingContent}
                        onPreviewHtml={(html) => setPreviewHtml(html)}
                        isStreaming
                      />
                    ) : (
                      <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-[#9298a8]">
                        <span className="h-4 w-4 rounded-full border-2 border-[#5865f2] border-t-transparent animate-spin shrink-0" />
                        <span>
                          Generating with {selectedModel === 'OA_AI_V2' ? 'OA AI V2' : 'OA AI V1'}
                          {chatMode === 'coding' ? ' (Coding Mode)' : ''}...
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between px-1 text-[11px] font-mono tabular-nums text-[#9298a8]">
                    <span>
                      Streaming · {(streamElapsedMs / 1000).toFixed(1)}s
                      {streamingContent ? ` · ${streamingContent.length.toLocaleString()} chars` : ''}
                    </span>
                    <button
                      type="button"
                      onClick={handleStop}
                      className="text-red-500 dark:text-red-400 hover:underline font-sans font-medium cursor-pointer"
                    >
                      Stop generating
                    </button>
                  </div>
                </div>
              </div>
            )}

            {chatError && (
              <div
                role="alert"
                className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-3"
              >
                <span className="flex-1 min-w-[200px] leading-relaxed">{chatError}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {lastFailedAttempt && !isStreaming && (
                    <button
                      type="button"
                      onClick={handleRetryFailed}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#5865f2] hover:bg-[#4f5be0] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Retry</span>
                    </button>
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
            )}

            <div ref={messagesEndRef} />
          </div>

          {showScrollBottom && messages.length > 0 && (
            <button
              type="button"
              onClick={() => scrollToBottom('smooth')}
              aria-label="Jump to latest message"
              className="sticky bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#151923] px-3.5 py-1.5 text-xs font-medium text-[#11141c] dark:text-white shadow-lg hover:border-[#5865f2] cursor-pointer"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Latest</span>
            </button>
          )}
        </div>

        {/* Bottom Composer */}
        <div className="shrink-0 border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#11141c] px-4 py-3">
          <form onSubmit={handleFormSubmit} className="mx-auto max-w-3xl space-y-2">
            {attachment && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#151923] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200">
                <Paperclip className="h-3.5 w-3.5 text-[#5865f2] dark:text-[#7986ff]" />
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
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#151923] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {voiceState.isTranscribing ? (
                    <Loader2 className="h-3.5 w-3.5 text-[#5865f2] animate-spin shrink-0" />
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
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#9298a8]">
                      {`${Math.floor(voiceState.elapsedSec / 60)}:${String(voiceState.elapsedSec % 60).padStart(2, '0')}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setAutoSendVoice((prev) => !prev)}
                      title="Automatically send message when microphone stops"
                      className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                        autoSendVoice
                          ? 'bg-[#5865f2]/15 text-[#5865f2] dark:text-[#b4bcff] border border-[#5865f2]/35'
                          : 'border border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white'
                      }`}
                    >
                      {autoSendVoice ? 'Auto-Send: ON' : 'Auto-Send'}
                    </button>
                    <button
                      type="button"
                      onClick={() => voiceControlsRef.current?.stopAndSend()}
                      className="inline-flex items-center gap-1 rounded-lg oa-gradient-bg px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                    >
                      <Send className="h-3 w-3" />
                      <span>Send</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="flex items-end gap-2 rounded-2xl border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#090b10] px-3 py-2 focus-within:ring-2 focus-within:ring-[#5865f2]/60 focus-within:border-[#5865f2]">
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
                className="p-2 rounded-xl text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] transition-colors shrink-0 cursor-pointer"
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
                      : chatMode === 'coding'
                        ? 'Describe code, bug, or website to build...'
                        : 'Ask OA AI anything in Hindi, English, or Hinglish...'
                }
                className="flex-1 resize-none bg-transparent py-2 text-sm text-[#11141c] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#9298a8]/70 focus:outline-none max-h-36"
              />

              <button
                type="button"
                onClick={() => setVoiceLang((prev) => (prev === 'en-IN' ? 'hi-IN' : 'en-IN'))}
                disabled={
                  isStreaming ||
                  Boolean(voiceState?.isListening) ||
                  Boolean(voiceState?.isTranscribing)
                }
                title={
                  voiceLang === 'hi-IN'
                    ? 'Voice language: Hindi (click to switch to English)'
                    : 'Voice language: English (click to switch to Hindi)'
                }
                aria-label={`Switch voice language (currently ${voiceLang === 'hi-IN' ? 'Hindi' : 'English'})`}
                className="px-1.5 py-1.5 mb-0.5 rounded-lg text-[10px] font-semibold tracking-wide text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors shrink-0 cursor-pointer"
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
                    ? 'bg-[#5865f2]/15 text-[#5865f2] dark:text-[#7986ff]'
                    : 'text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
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
                  className="inline-flex items-center justify-center rounded-xl oa-gradient-bg p-2.5 text-white disabled:opacity-40 shrink-0 transition-colors cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              )}
            </div>
            <p className="text-center text-[11px] text-slate-500 dark:text-[#9298a8]/80">
              OA AI can make mistakes and does not execute generated code. Review before production use · Built by ØG CODES
            </p>
          </form>
        </div>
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
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#151923] p-6">
            <h2 className="font-display text-xl font-bold text-[#11141c] dark:text-white">
              Unlock OA AI V2
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-[#9298a8]">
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
                className="rounded-xl border border-slate-300 dark:border-white/[0.1] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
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
