import {
  ArrowDown,
  BookOpen,
  Code2,
  Download,
  History,
  Loader2,
  Menu,
  MessageSquare,
  PenLine,
  Pencil,
  Pin,
  Plus,
  Puzzle,
  RotateCcw,
  Search,
  Settings,
  Sparkles,
  Trash2,
  User,
  WifiOff,
  Wrench,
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
import { ModelPresetIcon, ModelSelector } from '../components/ModelSelector.tsx';
import { OALogo } from '../components/OALogo.tsx';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { ThemeToggle } from '../components/ThemeToggle.tsx';
import { UserAvatar } from '../components/UserAvatar.tsx';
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

type WelcomeCategoryId = 'coding' | 'writing' | 'learning' | 'general';

interface WelcomePromptCard {
  title: string;
  subtitle: string;
  prompt: string;
  presetId?: ModelPreset['id'];
  chatMode?: ChatMode;
}

const WELCOME_CATEGORIES: Array<{
  id: WelcomeCategoryId;
  label: string;
  icon: typeof Code2;
  accent: string;
  prompts: WelcomePromptCard[];
}> = [
  {
    id: 'coding',
    label: 'Coding',
    icon: Code2,
    accent: 'text-sky-500 dark:text-sky-400',
    prompts: [
      {
        title: 'Build a responsive landing page',
        subtitle: 'Complete single-file HTML, CSS & JS with live preview',
        prompt:
          'Build a clean, modern responsive SaaS landing page in a single HTML file with dark theme, hero section, feature grid, pricing cards, and smooth mobile navigation.',
        presetId: 'atlas-code',
        chatMode: 'coding',
      },
      {
        title: 'Debug my React or JS error',
        subtitle: 'Find root causes and write a safe, minimal fix',
        prompt:
          'Help me debug a React TypeScript issue. First ask me for the error message and relevant snippet, then explain the root cause and fix step by step.',
        presetId: 'oa-reasoning',
        chatMode: 'coding',
      },
      {
        title: 'Design a REST API backend',
        subtitle: 'Node.js, validation, auth middleware & error handling',
        prompt:
          'Write a production-ready Express + TypeScript REST API route pattern with input validation, error handling, pagination, and rate limiting.',
        presetId: 'atlas-code',
        chatMode: 'coding',
      },
      {
        title: 'Refactor messy code cleanly',
        subtitle: 'Improve readability, performance & type safety',
        prompt:
          'I want to refactor a large messy component into clean modular functions without breaking existing features. Share a checklist and ask me to paste the code.',
        presetId: 'oa-core',
        chatMode: 'coding',
      },
    ],
  },
  {
    id: 'writing',
    label: 'Writing',
    icon: PenLine,
    accent: 'text-amber-500 dark:text-amber-400',
    prompts: [
      {
        title: 'Draft a professional email',
        subtitle: 'Clear, concise, polite tone tailored to your audience',
        prompt:
          'Draft a crisp, polite follow-up email to a client about a project timeline update. Provide a formal version and a friendly version.',
        presetId: 'oa-core',
        chatMode: 'chat',
      },
      {
        title: 'Write in Hindi / Hinglish',
        subtitle: 'Natural captions, scripts, and announcements',
        prompt:
          'Write an engaging Hinglish launch announcement for a new tech community server — keep it natural, short, and punchy without cringe.',
        presetId: 'helios-flash',
        chatMode: 'chat',
      },
      {
        title: 'Polish my rough notes',
        subtitle: 'Turn bullets into a structured doc or proposal',
        prompt:
          'I have rough bullet points that I want turned into a clean, executive-ready summary. Ask me to paste them and suggest a structure.',
        presetId: 'veritas-studio',
        chatMode: 'chat',
      },
      {
        title: 'Create a README file',
        subtitle: 'Setup, features, env vars & deployment guide',
        prompt:
          'Write a clean GitHub README.md template for a modern full-stack web app including setup instructions, environment variables, and scripts.',
        presetId: 'atlas-code',
        chatMode: 'coding',
      },
    ],
  },
  {
    id: 'learning',
    label: 'Learning',
    icon: BookOpen,
    accent: 'text-emerald-500 dark:text-emerald-400',
    prompts: [
      {
        title: 'Explain a concept simply',
        subtitle: 'Clear analogy + real example, zero fluff',
        prompt:
          'Explain how async/await and Promises work in JavaScript in simple Hinglish with one practical API fetch example.',
        presetId: 'helios-flash',
        chatMode: 'chat',
      },
      {
        title: 'Create a 14-day study plan',
        subtitle: 'Actionable daily milestones with practice tasks',
        prompt:
          'Create a practical 14-day learning roadmap to go from beginner to confident in TypeScript with one small project each week.',
        presetId: 'oa-core',
        chatMode: 'chat',
      },
      {
        title: 'Quiz me on a topic',
        subtitle: 'Interactive multiple-choice practice questions',
        prompt:
          'Quiz me with 5 practical questions on HTTP status codes, cookies, and authentication security. Ask one question at a time and wait for my answer.',
        presetId: 'oa-reasoning',
        chatMode: 'chat',
      },
      {
        title: 'Compare two technologies',
        subtitle: 'Honest trade-offs, performance & when to pick each',
        prompt:
          'Compare PostgreSQL vs MongoDB in a concise table covering schema, scaling, queries, and real-world use cases.',
        presetId: 'helios-pro',
        chatMode: 'chat',
      },
    ],
  },
  {
    id: 'general',
    label: 'General AI',
    icon: Sparkles,
    accent: 'text-indigo-500 dark:text-indigo-400',
    prompts: [
      {
        title: 'Brainstorm product ideas',
        subtitle: 'Practical apps you can actually build & ship fast',
        prompt:
          'Suggest 5 practical micro-SaaS or Discord utility ideas that a solo developer can build in one weekend and explain who pays for each.',
        presetId: 'oa-core',
        chatMode: 'chat',
      },
      {
        title: 'Plan a project step by step',
        subtitle: 'Scope, architecture, risks & launch checklist',
        prompt:
          'Help me break down a new web app idea into an MVP roadmap. Ask me 3 quick clarifying questions first so the plan fits my goal.',
        presetId: 'oa-reasoning',
        chatMode: 'chat',
      },
      {
        title: 'Summarize a long text',
        subtitle: 'Key takeaways, action items & next steps',
        prompt:
          'Ask me to paste a long article, error log, or meeting note and summarize it into key points, decisions, and action items.',
        presetId: 'helios-flash',
        chatMode: 'chat',
      },
      {
        title: 'Quick math & daily help',
        subtitle: 'Fast calculations, conversions & clear answers',
        prompt:
          'Help me calculate monthly hosting and API budget for 1,000 active users with free vs paid tier assumptions.',
        presetId: 'oa-core',
        chatMode: 'chat',
      },
    ],
  },
];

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
  const [welcomeCategory, setWelcomeCategory] = useState<WelcomeCategoryId>('coding');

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

  const activeWelcomeCat = useMemo(
    () => WELCOME_CATEGORIES.find((c) => c.id === welcomeCategory) ?? WELCOME_CATEGORIES[0],
    [welcomeCategory],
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
    setShowScrollBottom(false);
    isNearBottomRef.current = true;
    navigate('/chat', true);
  }, [stopSpeaking, clearFlushTimer, navigate]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSidebarOpen(true);
        window.setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if (e.altKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        handleNewChat();
      } else if (e.key === 'Escape' && isStreaming) {
        handleStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleNewChat, handleStop, isStreaming]);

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
      setChatError('You are offline right now. Your draft is saved — reconnect and click Send.');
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

      // Clear composer only after message save succeeded so nothing is ever lost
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
        ? `\n\nActive Tool (${activeTool.name}): ${activeTool.systemPromptAddon}`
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
          'The response reached the maximum time limit. Partial output was saved — click Continue to finish.';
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
          setChatError(`${streamError} Click Continue on the message to resume.`);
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
        setChatError(`${errText} Click Continue to resume from the saved output.`);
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
      <div className="min-h-screen flex items-center justify-center bg-[#f4f5f9] dark:bg-[#090b10]">
        <div className="h-7 w-7 rounded-full border-2 border-[#5865f2] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f4f5f9] dark:bg-[#090b10] px-6 text-center">
        <OALogo size={42} />
        <h1 className="mt-6 font-display text-2xl font-bold text-[#11141c] dark:text-white">
          Sign in to open OA AI Chat
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-[#9298a8] max-w-sm">
          Your conversations, saved drafts, models, and daily usage stay synced securely across devices.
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
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 backdrop-blur-[1px] lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[276px] shrink-0 flex flex-col border-r border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0e1118] transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.07]">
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
              className="w-full rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#090b10] pl-8 pr-3 py-2 text-xs text-[#11141c] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#7f8699] focus:outline-none focus:ring-2 focus:ring-[#5865f2]/50"
            />
          </div>
        </div>

        {/* Recent Conversations */}
        <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-[#7f8699]">
          Recent Chats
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
                  className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm transition-colors ${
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

        {/* Sidebar Model Selection Quick Trigger */}
        <div className="border-t border-slate-200 dark:border-white/[0.07] px-3 py-2.5">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400 dark:text-[#7f8699]">
            Active Model
          </div>
          <ModelSelector
            selected={selectedPreset}
            onSelect={handleSelectPreset}
            allowV2={allowV2}
            providerStatuses={providerStatuses}
            compact
            direction="up"
            onLockedSelect={() => setUpgradePrompt(true)}
          />
        </div>

        {/* Clear Chat History */}
        {conversations.length > 0 && (
          <div className="px-3 pb-2">
            {!confirmClearAll ? (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/[0.08] py-1.5 text-[11px] font-medium text-slate-500 dark:text-[#9298a8] hover:text-red-500 hover:border-red-500/35 transition-colors cursor-pointer"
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
        <div className="border-t border-slate-200 dark:border-white/[0.07] px-2 py-2 grid grid-cols-2 gap-1 text-xs">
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
        <div className="border-t border-slate-200 dark:border-white/[0.07] p-3 space-y-2.5">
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
              className="w-full rounded-xl border border-[#5865f2]/40 bg-[#5865f2]/10 py-1.5 text-xs font-semibold text-[#5865f2] dark:text-[#b4bcff] hover:bg-[#5865f2]/20 cursor-pointer"
            >
              Upgrade to Pro Models
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="flex items-center gap-2.5 min-w-0 flex-1 rounded-xl p-1 hover:bg-slate-100 dark:hover:bg-white/[0.05] transition-colors cursor-pointer"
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
        {/* Clean Minimal Header */}
        <header className="h-14 shrink-0 px-3 sm:px-5 border-b border-slate-200 dark:border-white/[0.07] bg-white/95 dark:bg-[#0e1118]/95 backdrop-blur-sm flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-1.5 text-slate-600 dark:text-[#9298a8] hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
              aria-label="Open sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>

            <ModelSelector
              selected={selectedPreset}
              onSelect={handleSelectPreset}
              allowV2={allowV2}
              providerStatuses={providerStatuses}
              onLockedSelect={() => setUpgradePrompt(true)}
            />

            {/* Chat Mode Toggle */}
            <div
              role="group"
              aria-label="Assistant mode"
              className="hidden sm:inline-flex items-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-100 dark:bg-[#090b10] p-0.5 shrink-0"
            >
              <button
                type="button"
                onClick={() => setChatMode('chat')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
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
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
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
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/[0.08] px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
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
              className="hidden md:inline-flex rounded-xl border border-slate-200 dark:border-white/[0.08] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer"
            >
              Logout
            </button>
          </div>
        </header>

        {/* Connection Dropped Warning */}
        {!isOnline && (
          <div
            role="status"
            className="shrink-0 flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-700 dark:text-amber-300"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            <span>You are currently offline. Saved chats remain visible and your unsent draft is preserved.</span>
          </div>
        )}

        {/* Messages Viewport */}
        <div
          ref={scrollContainerRef}
          onScroll={handleViewportScroll}
          className="relative flex-1 overflow-y-auto px-4 sm:px-6 py-6"
        >
          <div className="mx-auto max-w-3xl space-y-6">
            {messages.length === 0 && !isStreaming ? (
              <div className="py-6 sm:py-12 text-center">
                <div className="flex justify-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#131722] shadow-lg shadow-black/10">
                    <OALogo size={32} showWordmark={false} />
                  </div>
                </div>
                <h1 className="mt-5 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#11141c] dark:text-white">
                  What are we building today?
                </h1>
                <p className="mx-auto mt-2.5 max-w-lg text-sm sm:text-[15px] text-slate-600 dark:text-[#9298a8]">
                  Ask OA AI in Hindi, English, or Hinglish — long code tasks save automatically as they stream.
                </p>

                {/* Mobile Mode Switch */}
                <div className="mt-4 inline-flex sm:hidden items-center rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131722] p-0.5">
                  <button
                    type="button"
                    onClick={() => setChatMode('chat')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      chatMode === 'chat' ? 'bg-[#5865f2] text-white' : 'text-[#9298a8]'
                    }`}
                  >
                    Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatMode('coding')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      chatMode === 'coding' ? 'bg-[#5865f2] text-white' : 'text-[#9298a8]'
                    }`}
                  >
                    Coding
                  </button>
                </div>

                {/* 4 Category Shortcuts */}
                <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
                  {WELCOME_CATEGORIES.map((cat) => {
                    const Icon = cat.icon;
                    const active = welcomeCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setWelcomeCategory(cat.id)}
                        className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                          active
                            ? 'border-[#6366f1]/60 bg-[#6366f1]/12 text-[#424ec7] dark:text-white'
                            : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131722] text-slate-600 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:border-slate-300 dark:hover:border-white/[0.16]'
                        }`}
                      >
                        <Icon className={`h-4 w-4 ${active ? cat.accent : ''}`} />
                        <span>{cat.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Dynamic Prompt Cards */}
                <div className="mt-5 grid sm:grid-cols-2 gap-3 text-left">
                  {activeWelcomeCat.prompts.map((starter) => {
                    const preset =
                      MODEL_PRESETS.find((m) => m.id === starter.presetId) ?? selectedPreset;
                    const isLocked = preset.tier === 'OA_AI_V2' && !allowV2;
                    return (
                      <button
                        key={starter.title}
                        type="button"
                        onClick={() => {
                          const usePreset = isLocked ? MODEL_PRESETS[0] : preset;
                          if (!isLocked) setSelectedPreset(usePreset);
                          if (starter.chatMode) setChatMode(starter.chatMode);
                          void sendMessage({
                            overrideText: starter.prompt,
                            overrideHistory: [],
                            overridePreset: usePreset,
                            overrideChatMode: starter.chatMode,
                          });
                        }}
                        className="group rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131722] p-4 hover:border-[#6366f1]/55 hover:bg-slate-50/70 dark:hover:bg-[#171c29] transition-colors cursor-pointer text-left"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display text-sm font-semibold text-[#11141c] dark:text-white">
                            {starter.title}
                          </h3>
                          <span
                            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border ${preset.accentBgClass} ${preset.accentBorderClass} ${preset.accentTextClass}`}
                          >
                            <ModelPresetIcon icon={preset.icon} className="h-3.5 w-3.5" />
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-[#9298a8] leading-relaxed">
                          {starter.subtitle}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <>
                {hasMoreMessages && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      disabled={loadingOlder}
                      onClick={() => void handleLoadOlderMessages()}
                      className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#131722] px-4 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-[#6366f1]/60 disabled:opacity-50 cursor-pointer"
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
              </>
            )}

            {isStreaming && (
              <div className="flex gap-3 justify-start">
                <div className="pt-1 shrink-0">
                  <OALogo size={28} showWordmark={false} />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131722] px-5 py-4 overflow-hidden">
                    {streamingContent ? (
                      <MarkdownMessage
                        content={streamingContent}
                        onPreviewHtml={handlePreviewHtml}
                        isStreaming
                      />
                    ) : (
                      <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-[#9298a8]">
                        <span className="h-4 w-4 rounded-full border-2 border-[#6366f1] border-t-transparent animate-spin shrink-0" />
                        <span>
                          Thinking with {streamPresetRef.current.name}
                          {chatMode === 'coding' ? ' · Coding Mode' : ''}...
                        </span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between px-1 text-[11px] font-mono tabular-nums text-[#9298a8]">
                    <span>
                      {streamPresetRef.current.name} · {(streamElapsedMs / 1000).toFixed(1)}s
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
              className="sticky bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#141822] px-3.5 py-1.5 text-xs font-medium text-[#11141c] dark:text-white shadow-lg hover:border-[#6366f1] cursor-pointer"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Latest</span>
            </button>
          )}
        </div>

        {/* Isolated Floating Composer */}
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
          <div className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141822] p-6">
            <h2 className="font-display text-xl font-bold text-[#11141c] dark:text-white">
              Unlock Pro Models
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-[#9298a8]">
              OA Reasoning, Helios Pro, and Veritas Studio are included with the Premium Plan and give you deeper coding accuracy and higher daily limits.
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
