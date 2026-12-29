export type ModelId = 'OA_AI_V1' | 'OA_AI_V2';
export type PlanId = 'free' | 'premium';
export type UserRole = 'user' | 'admin';
export type UserStatus = 'active' | 'banned';
export type ThemeMode = 'dark' | 'light';
export type ProviderId = 'oa_self_hosted' | 'gemini' | 'openai' | 'anthropic' | 'custom';
export type ThinkingLevel = 'minimal' | 'low' | 'medium' | 'high';

export const BOOTSTRAPPED_ADMIN_EMAIL = 'palr03553@gmail.com';

export const FIELD_LIMITS = {
  usernameMin: 2,
  usernameMax: 40,
  displayNameMax: 80,
  bioMax: 300,
  titleMax: 120,
  messageMax: 120000,
  previewMax: 240,
  announcementMax: 240,
  systemPromptMax: 2500,
} as const;

export const USERNAME_PATTERN = /^[a-zA-Z0-9_.-]+$/;

export interface UserProfile {
  uid: string;
  email: string;
  username: string;
  displayName: string;
  bio?: string;
  avatarUrl?: string;
  initials: string;
  plan: PlanId;
  planExpiresAt?: string;
  role: UserRole;
  status: UserStatus;
  theme: ThemeMode;
  totalMessages: number;
  dailyMessagesUsed: number;
  dailyResetDate: string;
  discordId?: string;
  discordUsername?: string;
  discordAvatar?: string;
  discordConnectedAt?: string;
  googleUid?: string;
  authProvider?: 'password' | 'google' | 'discord';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Conversation {
  id: string;
  ownerId: string;
  title: string;
  model: ModelId;
  toolId?: string;
  messageCount: number;
  lastMessagePreview: string;
  pinned: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatAttachment {
  id: string;
  name: string;
  mimeType: string;
  kind: 'image' | 'video' | 'document';
  url: string;
  sizeBytes?: number;
}

export interface ChatMessage {
  id: string;
  ownerId: string;
  conversationId: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  model: ModelId;
  provider?: string;
  latencyMs?: number;
  tokenEstimate?: number;
  clientMessageId?: string;
  partial?: boolean;
  attachments?: ChatAttachment[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UsageRecord {
  id: string;
  ownerId: string;
  dateKey: string;
  messagesCount: number;
  v1Count: number;
  v2Count: number;
  tokensEstimated: number;
  updatedAt?: unknown;
}

export interface SubscriptionPlan {
  id: PlanId;
  name: string;
  tagline: string;
  monthlyPrice: number;
  dailyMessageLimit: number;
  allowV2: boolean;
  historyLimit: number;
  features: string[];
  updatedAt?: unknown;
}

export interface PluginDefinition {
  id: string;
  name: string;
  description: string;
  category: string;
  permissions: string[];
  systemPromptAddon: string;
  enabledByDefault: boolean;
  isPremium: boolean;
  approved: boolean;
  version: string;
  updatedAt?: unknown;
}

export interface UserPluginState {
  id: string;
  ownerId: string;
  pluginId: string;
  enabled: boolean;
  installed: boolean;
  note?: string;
  updatedAt?: unknown;
}

export interface ModelConfig {
  id: ModelId;
  displayName: string;
  provider: ProviderId;
  modelName: string;
  fallbackProvider: 'none' | ProviderId;
  thinkingLevel: ThinkingLevel;
  systemPrompt: string;
  enabled: boolean;
  updatedAt?: unknown;
}

export interface SystemSettings {
  maintenanceMode: boolean;
  announcementActive: boolean;
  announcementText: string;
  allowSignups: boolean;
  defaultPlan: PlanId;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  severity: 'info' | 'warning' | 'error';
  createdAt?: unknown;
}

export type AppRoute =
  | '/'
  | '/login'
  | '/register'
  | '/forgot-password'
  | '/chat'
  | '/history'
  | '/profile'
  | '/settings'
  | '/pricing'
  | '/upgrade'
  | '/tools'
  | '/plugins'
  | '/admin'
  | '/privacy'
  | '/terms';

export interface ProviderStatus {
  id: ProviderId;
  label: string;
  configured: boolean;
  endpointLabel: string;
  defaultModel: string;
}

export interface ModelEngineHealth {
  configured: boolean;
  status: 'ready' | 'loading' | 'unreachable' | 'not_configured' | 'error';
  baseModel?: string;
  modelVersion?: string;
  device?: string;
  adapterLoaded?: boolean;
  lastLatencyMs?: number | null;
  checkedLatencyMs?: number | null;
  error?: string;
}

export interface ModelVersionRecord {
  id: string;
  versionTag: string;
  baseModel: string;
  adapterPath: string;
  datasetExamplesCount: number;
  status: 'draft' | 'ready' | 'active' | 'archived';
  notes: string;
  avgLatencyMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DatasetBatchRecord {
  id: string;
  name: string;
  monthTag: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  rejectedRows: number;
  categoriesSummary: string;
  status: 'validated' | 'queued_for_training' | 'trained';
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainingJobRecord {
  id: string;
  versionId: string;
  versionTag: string;
  baseModel: string;
  batchName: string;
  method: 'lora' | 'qlora';
  epochs: number;
  learningRate: string;
  checkpointPath: string;
  status: 'awaiting_gpu' | 'queued' | 'running' | 'completed' | 'failed';
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface KnowledgeDoc {
  id: string;
  title: string;
  category: string;
  content: string;
  tags: string[];
  enabled: boolean;
  updatedAt?: unknown;
}

export interface ReviewItem {
  id: string;
  displayName: string;
  initials: string;
  rating: number;
  comment: string;
  modelTag: ModelId;
  isOwner?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewSummary {
  reviews: ReviewItem[];
  averageRating: number;
  totalCount: number;
  ratingBreakdown: Record<number, number>;
}

export type UserAiProviderMode = 'default' | 'openai' | 'anthropic' | 'custom';

export interface UserProviderPublicConfig {
  enabled: boolean;
  hasKey: boolean;
  keyHint: string;
  model: string;
  endpoint?: string;
}

export interface UserAiConfigPublic {
  activeProvider: UserAiProviderMode;
  openai: UserProviderPublicConfig;
  anthropic: UserProviderPublicConfig;
  custom: UserProviderPublicConfig;
}

export interface ModelBenchmarkSample {
  latencyMs: number;
  tokensPerSec: number;
  tokens: number;
  createdAt: string;
}

export interface ModelBenchmarkStats {
  modelId: ModelId;
  displayName: string;
  provider: string;
  modelName: string;
  thinkingLevel: ThinkingLevel;
  samples: number;
  avgLatencyMs: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  minLatencyMs: number;
  maxLatencyMs: number;
  avgTokensPerSec: number;
  peakTokensPerSec: number;
  avgResponseTokens: number;
  recentSamples: ModelBenchmarkSample[];
}

export interface ModelLiveBenchmarkResult {
  modelId: ModelId;
  displayName: string;
  modelUsed: string;
  provider: string;
  ok: boolean;
  firstTokenMs: number;
  latencyMs: number;
  tokens: number;
  tokensPerSec: number;
  error?: string;
}

export interface ModelBenchmarkResponse {
  models: Record<ModelId, ModelBenchmarkStats>;
  scope: 'all' | 'user';
  userSamplesAvailable: number;
  generatedAt: string;
}

