import type { ModelId, ProviderId, ThinkingLevel } from '../types/oa.ts';

export type ModelPresetId =
  | 'oa-core'
  | 'oa-reasoning'
  | 'helios-flash'
  | 'helios-pro'
  | 'atlas-code'
  | 'veritas-studio';

export type ModelIconKey = 'v1' | 'orbit' | 'brain' | 'zap' | 'sparkles' | 'code' | 'compass';

export interface ModelPreset {
  id: ModelPresetId;
  name: string;
  tagline: string;
  description: string;
  badge?: string;
  icon: ModelIconKey;
  accentHex: string;
  accentTextClass: string;
  accentBgClass: string;
  accentBorderClass: string;
  tier: ModelId;
  preferredProvider: ProviderId;
  fallbackProvider: 'none' | ProviderId;
  defaultModelName: string;
  thinkingLevel: ThinkingLevel;
  defaultChatMode?: 'chat' | 'coding';
}

export const MODEL_PRESETS: ModelPreset[] = [
  {
    id: 'oa-core',
    name: 'OA Core',
    tagline: 'Balanced everyday intelligence',
    description: 'Fast, reliable answers in English, Hindi, and Hinglish.',
    badge: 'V1',
    icon: 'v1',
    accentHex: '#0ea5e9',
    accentTextClass: 'text-sky-400',
    accentBgClass: 'bg-sky-500/12',
    accentBorderClass: 'border-sky-500/35',
    tier: 'OA_AI_V1',
    preferredProvider: 'gemini',
    fallbackProvider: 'oa_self_hosted',
    defaultModelName: 'gemini-3.5-flash-lite',
    thinkingLevel: 'minimal',
  },
  {
    id: 'oa-reasoning',
    name: 'OA Reasoning',
    tagline: 'Deep logic & architecture',
    description: 'Multi-step problem solving, debugging, and system design.',
    badge: 'Pro',
    icon: 'brain',
    accentHex: '#a855f7',
    accentTextClass: 'text-purple-400',
    accentBgClass: 'bg-purple-500/12',
    accentBorderClass: 'border-purple-500/35',
    tier: 'OA_AI_V2',
    preferredProvider: 'gemini',
    fallbackProvider: 'oa_self_hosted',
    defaultModelName: 'gemini-helium',
    thinkingLevel: 'high',
    defaultChatMode: 'coding',
  },
  {
    id: 'helios-flash',
    name: 'Helios Flash',
    tagline: 'Ultra-fast responses',
    description: 'Low-latency drafts, quick Q&A, summaries, and translations.',
    icon: 'zap',
    accentHex: '#10b981',
    accentTextClass: 'text-emerald-400',
    accentBgClass: 'bg-emerald-500/12',
    accentBorderClass: 'border-emerald-500/35',
    tier: 'OA_AI_V1',
    preferredProvider: 'gemini',
    fallbackProvider: 'oa_self_hosted',
    defaultModelName: 'gemini-2.5-flash',
    thinkingLevel: 'low',
  },
  {
    id: 'helios-pro',
    name: 'Helios Pro',
    tagline: 'Research & long context',
    description: 'Thorough analysis, technical writing, and large codebases.',
    badge: 'Pro',
    icon: 'sparkles',
    accentHex: '#06b6d4',
    accentTextClass: 'text-cyan-400',
    accentBgClass: 'bg-cyan-500/12',
    accentBorderClass: 'border-cyan-500/35',
    tier: 'OA_AI_V2',
    preferredProvider: 'gemini',
    fallbackProvider: 'oa_self_hosted',
    defaultModelName: 'gemini-helium',
    thinkingLevel: 'medium',
  },
  {
    id: 'atlas-code',
    name: 'Atlas Code',
    tagline: 'Structured code builder',
    description: 'Clean HTML/CSS/JS, TypeScript, React, APIs, and refactoring.',
    icon: 'code',
    accentHex: '#38bdf8',
    accentTextClass: 'text-sky-400',
    accentBgClass: 'bg-sky-500/12',
    accentBorderClass: 'border-sky-500/35',
    tier: 'OA_AI_V1',
    preferredProvider: 'openai',
    fallbackProvider: 'gemini',
    defaultModelName: 'gpt-4o-mini',
    thinkingLevel: 'low',
    defaultChatMode: 'coding',
  },
  {
    id: 'veritas-studio',
    name: 'Veritas Studio',
    tagline: 'Editorial & connected endpoint',
    description: 'Nuanced writing and deep review routed via connected server endpoint.',
    badge: 'Pro',
    icon: 'compass',
    accentHex: '#f59e0b',
    accentTextClass: 'text-amber-400',
    accentBgClass: 'bg-amber-500/12',
    accentBorderClass: 'border-amber-500/35',
    tier: 'OA_AI_V2',
    preferredProvider: 'anthropic',
    fallbackProvider: 'gemini',
    defaultModelName: 'claude-sonnet-4-20250514',
    thinkingLevel: 'medium',
  },
];

export function getModelPreset(id?: string | null): ModelPreset {
  return MODEL_PRESETS.find((m) => m.id === id) ?? MODEL_PRESETS[0];
}

export function getDefaultPresetForTier(tier: ModelId): ModelPreset {
  return tier === 'OA_AI_V2' ? MODEL_PRESETS[1] : MODEL_PRESETS[0];
}
