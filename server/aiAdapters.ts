import { GoogleGenAI } from '@google/genai';
import type { ModelId, ProviderId, ProviderStatus, ThinkingLevel } from '../src/types/oa.ts';
import { defaultLocalEngine } from './localEngine.ts';
import { validateSafeExternalEndpoint } from './security.ts';

export interface ChatTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface UserProviderOverride {
  provider: 'openai' | 'anthropic' | 'custom';
  apiKey: string;
  model?: string;
  endpoint?: string;
}

export interface StreamRequestOptions {
  modelId: ModelId;
  provider: ProviderId;
  fallbackProvider: 'none' | ProviderId;
  modelName: string;
  thinkingLevel: ThinkingLevel;
  systemPrompt: string;
  messages: ChatTurnInput[];
  signal: AbortSignal;
  onDelta: (text: string) => void;
  userOverride?: UserProviderOverride | null;
}

export interface StreamResult {
  provider: ProviderId;
  modelUsed: string;
  totalChars: number;
  latencyMs: number;
  firstTokenMs: number;
}

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedGeminiKey = '';
let cachedAudioClient: GoogleGenAI | null = null;
let cachedAudioKey = '';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY']?.trim() || '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedGeminiClient || cachedGeminiKey !== apiKey) {
    cachedGeminiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedGeminiClient;
}

function getAudioGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env['GEMINI_API_KEY']?.trim() || '';
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  if (!cachedAudioClient || cachedAudioKey !== apiKey) {
    cachedAudioKey = apiKey;
    // Audio transcription requires v1beta
    cachedAudioClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedAudioClient;
}

export async function transcribeAudioBase64(
  base64Audio: string,
  mimeType: string,
  languageHint?: string,
): Promise<string> {
  const audioAi = getAudioGeminiClient();
  if (!audioAi) {
    throw new Error('Speech transcription service is not configured on the server.');
  }

  const prompt =
    languageHint === 'hi-IN'
      ? 'Transcribe this spoken audio accurately. If the speaker speaks Hindi or Hinglish, transcribe clearly as spoken without extra commentary.'
      : 'Transcribe this spoken audio accurately. Return only the spoken words without extra commentary.';

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: base64Audio,
        mime_type: mimeType,
      },
      {
        type: 'text',
        text: prompt,
      },
    ],
    store: false,
  });

  return (interaction.output_text || '').trim();
}

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' Code block skipped. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1600);
}

export async function synthesizeSpeechBase64(
  rawText: string,
  languageHint?: string,
): Promise<{ audioBase64: string; mimeType: string }> {
  const audioAi = getAudioGeminiClient();
  if (!audioAi) {
    throw new Error('Speech playback service is not configured on the server.');
  }

  const spokenText = cleanTextForSpeech(rawText);
  if (!spokenText) {
    throw new Error('No speakable text found in this message.');
  }

  const hasDevanagari = /[\u0900-\u097F]/.test(spokenText);
  const language = hasDevanagari || languageHint === 'hi-IN' ? 'hi-IN' : 'en-US';

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: spokenText,
        annotations: [
          {
            type: 'speech_metadata',
            style: 'Warm, clear, natural conversational voice',
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language,
          voice: 'Kore',
        },
      ],
    },
    store: false,
  });

  const audio = interaction.output_audio;
  if (!audio?.data) {
    throw new Error('No audio generated for this message.');
  }

  return {
    audioBase64: audio.data,
    mimeType: 'audio/wav',
  };
}

export function getProviderStatuses(): ProviderStatus[] {
  const oaEndpoint = process.env['OA_MODEL_ENDPOINT']?.trim() || '';
  const oaValidEndpoint = oaEndpoint ? validateSafeExternalEndpoint(oaEndpoint) : null;
  const geminiConfigured = Boolean(
    process.env['GEMINI_API_KEY']?.trim() &&
      process.env['GEMINI_API_KEY']?.trim() !== 'MY_GEMINI_API_KEY',
  );
  const openaiConfigured = Boolean(process.env['OPENAI_API_KEY']?.trim());
  const anthropicConfigured = Boolean(process.env['ANTHROPIC_API_KEY']?.trim());
  const customEndpoint = process.env['CUSTOM_AI_ENDPOINT']?.trim() || '';
  const customConfigured = Boolean(
    customEndpoint &&
      process.env['CUSTOM_AI_API_KEY']?.trim() &&
      validateSafeExternalEndpoint(customEndpoint),
  );

  return [
    {
      id: 'oa_self_hosted',
      label: 'OA AI V1 Self-Hosted Engine (Qwen3 0.6B)',
      configured: Boolean(oaValidEndpoint),
      endpointLabel: oaValidEndpoint ? oaValidEndpoint.origin : 'Not configured (OA_MODEL_ENDPOINT)',
      defaultModel: 'Qwen/Qwen3-0.6B',
    },
    {
      id: 'gemini',
      label: 'Google Gemini API',
      configured: geminiConfigured,
      endpointLabel: 'Official Interactions API',
      defaultModel: 'gemini-helium',
    },
    {
      id: 'openai',
      label: 'OpenAI API',
      configured: openaiConfigured,
      endpointLabel: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
    },
    {
      id: 'anthropic',
      label: 'Anthropic API',
      configured: anthropicConfigured,
      endpointLabel: 'https://api.anthropic.com/v1',
      defaultModel: 'claude-3-5-sonnet-latest',
    },
    {
      id: 'custom',
      label: 'Custom OpenAI-Compatible Endpoint',
      configured: customConfigured,
      endpointLabel: customConfigured ? new URL(customEndpoint).origin : 'Not configured',
      defaultModel: 'default-model',
    },
  ];
}

function buildDefaultSystemPrompt(modelId: ModelId): string {
  if (modelId === 'OA_AI_V2') {
    return [
      'You are OA AI V2, the advanced reasoning and engineering model inside the OA AI platform.',
      'Specialize in clean software architecture, full-stack development (HTML, CSS, JS, TS, Python, PHP, Node.js, React, Next.js, SQL, Java, C++), Minecraft plugins (Paper/Spigot/Fabric), Discord bots (discord.js/discord.py), VPS/Linux scripts, and debugging.',
      'When generating websites, provide complete, self-contained HTML (with embedded CSS and JS inside a single ```html code block whenever practical) so users can launch the sandboxed live preview right away.',
      'Write concise, structured explanations, use proper Markdown with syntax-labeled code fences, and add a light touch of dry humor when appropriate. Never claim to be a newly trained foundation model.',
    ].join('\n');
  }
  return [
    'You are OA AI V1, a fast, smart, and genuinely funny AI assistant inside the OA AI platform.',
    'Always reply to EVERY single message — greetings like "hi", "hello", "kya haal hai", jokes, coding, Minecraft, Discord, VPS/Linux, or random questions.',
    'Match the user language naturally: Hindi (Devanagari), Hinglish (Hindi in English letters), or English.',
    'Keep a witty, friendly, desi-humor vibe when chatting casually (light punchlines, clever one-liners, playful banter) while staying clear, accurate, and genuinely helpful.',
    'Never ignore a short message — if someone says "hi", reply warmly with a playful witty greeting and ask how you can help.',
    'You have deep knowledge of Minecraft (commands, redstone, plugins, servers, survival tips), Discord (bots, moderation, webhooks, server setup), VPS/Linux hosting, domains/DNS, general questions, writing, and everyday coding.',
    'When generating HTML/CSS/JS websites, prefer a complete self-contained ```html code block so the live preview button works cleanly.',
    'Never claim to be a newly trained foundation model or invent fake training stats.',
  ].join('\n');
}

async function streamFromGemini(
  options: StreamRequestOptions,
  startTime: number,
): Promise<StreamResult> {
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Google Gemini API key is not configured on the server.');
  }

  const defaultModel = options.modelId === 'OA_AI_V2' ? 'gemini-helium' : 'gemini-3.5-flash-lite';
  const requestedGemini =
    options.modelName && options.modelName.startsWith('gemini-')
      ? options.modelName
      : defaultModel;

  const modelCandidates =
    requestedGemini === 'gemini-3.5-flash-lite'
      ? [requestedGemini]
      : [requestedGemini, 'gemini-3.5-flash-lite'];

  const conversationInput = options.messages.slice(-20).map((msg) =>
    msg.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: msg.content }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: msg.content }] },
  );

  const systemInstruction = options.systemPrompt?.trim()
    ? `${buildDefaultSystemPrompt(options.modelId)}\n\nAdditional instructions:\n${options.systemPrompt.trim()}`
    : buildDefaultSystemPrompt(options.modelId);

  let lastErr: unknown = null;
  for (const modelToCall of modelCandidates) {
    if (options.signal.aborted) {
      const elapsed = Date.now() - startTime;
      return {
        provider: 'gemini',
        modelUsed: modelToCall,
        totalChars: 0,
        latencyMs: elapsed,
        firstTokenMs: elapsed,
      };
    }

    const thinkingLevel =
      modelToCall === 'gemini-3.5-flash-lite'
        ? 'minimal'
        : options.thinkingLevel === 'minimal' ||
            options.thinkingLevel === 'low' ||
            options.thinkingLevel === 'medium' ||
            options.thinkingLevel === 'high'
          ? options.thinkingLevel
          : options.modelId === 'OA_AI_V2'
            ? 'low'
            : 'minimal';

    try {
      const stream = await ai.interactions.create({
        model: modelToCall,
        input: conversationInput,
        system_instruction: systemInstruction,
        generation_config: {
          thinking_level: thinkingLevel,
        },
        stream: true,
        store: false,
      });

      let totalChars = 0;
      let firstTokenMs = 0;
      for await (const event of stream) {
        if (options.signal.aborted) {
          break;
        }
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          if (firstTokenMs === 0) firstTokenMs = Date.now() - startTime;
          totalChars += event.delta.text.length;
          options.onDelta(event.delta.text);
        }
      }

      if (totalChars > 0 || options.signal.aborted) {
        const latencyMs = Date.now() - startTime;
        return {
          provider: 'gemini',
          modelUsed: modelToCall,
          totalChars,
          latencyMs,
          firstTokenMs: firstTokenMs || latencyMs,
        };
      }
      lastErr = new Error(`Model ${modelToCall} returned an empty stream.`);
    } catch (err) {
      lastErr = err;
      console.error(`Gemini model "${modelToCall}" failed:`, err);
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Gemini API failed to produce a reply.');
}

async function streamFromOpenAICompatible(
  endpoint: string,
  apiKey: string,
  provider: 'openai' | 'custom' | 'oa_self_hosted',
  modelName: string,
  options: StreamRequestOptions,
  startTime: number,
): Promise<StreamResult> {
  const safeUrl = validateSafeExternalEndpoint(endpoint);
  if (!safeUrl) {
    throw new Error(`Invalid or blocked endpoint for provider ${provider}.`);
  }

  const systemInstruction = options.systemPrompt?.trim()
    ? `${buildDefaultSystemPrompt(options.modelId)}\n\nAdditional instructions:\n${options.systemPrompt.trim()}`
    : buildDefaultSystemPrompt(options.modelId);

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const response = await fetch(safeUrl.toString(), {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: modelName,
      stream: true,
      messages: [
        { role: 'system', content: systemInstruction },
        ...options.messages.slice(-20),
      ],
    }),
    signal: options.signal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `${provider.toUpperCase()} API returned HTTP ${response.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let totalChars = 0;
  let firstTokenMs = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done || options.signal.aborted) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content;
        if (typeof delta === 'string' && delta.length > 0) {
          if (firstTokenMs === 0) firstTokenMs = Date.now() - startTime;
          totalChars += delta.length;
          options.onDelta(delta);
        }
      } catch {
        // Ignore malformed SSE chunks
      }
    }
  }

  const latencyMs = Date.now() - startTime;
  return {
    provider,
    modelUsed: modelName,
    totalChars,
    latencyMs,
    firstTokenMs: firstTokenMs || latencyMs,
  };
}

async function streamFromAnthropic(
  options: StreamRequestOptions,
  startTime: number,
  overrideApiKey?: string,
  overrideModel?: string,
): Promise<StreamResult> {
  const apiKey = overrideApiKey?.trim() || process.env['ANTHROPIC_API_KEY']?.trim() || '';
  if (!apiKey) {
    throw new Error('Anthropic API key is not configured.');
  }

  const modelName =
    overrideModel?.trim() ||
    (options.modelName && options.modelName.startsWith('claude-')
      ? options.modelName
      : 'claude-sonnet-4-20250514');

  const systemInstruction = options.systemPrompt?.trim()
    ? `${buildDefaultSystemPrompt(options.modelId)}\n\nAdditional instructions:\n${options.systemPrompt.trim()}`
    : buildDefaultSystemPrompt(options.modelId);

  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: modelName,
      max_tokens: 4096,
      stream: true,
      system: systemInstruction,
      messages: options.messages.slice(-20),
    }),
    signal: options.signal,
  });

  if (!response.ok || !response.body) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Anthropic API returned HTTP ${response.status}${errText ? `: ${errText.slice(0, 200)}` : ''}`,
    );
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let totalChars = 0;
  let firstTokenMs = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done || options.signal.aborted) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload) continue;
      try {
        const parsed = JSON.parse(payload) as {
          type?: string;
          delta?: { type?: string; text?: string };
        };
        if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
          if (firstTokenMs === 0) firstTokenMs = Date.now() - startTime;
          totalChars += parsed.delta.text.length;
          options.onDelta(parsed.delta.text);
        }
      } catch {
        // Ignore non-JSON SSE control events
      }
    }
  }

  const latencyMs = Date.now() - startTime;
  return {
    provider: 'anthropic',
    modelUsed: modelName,
    totalChars,
    latencyMs,
    firstTokenMs: firstTokenMs || latencyMs,
  };
}

async function runProvider(
  provider: ProviderId,
  options: StreamRequestOptions,
  startTime: number,
): Promise<StreamResult> {
  if (provider === 'oa_self_hosted') {
    const oaEndpoint = process.env['OA_MODEL_ENDPOINT']?.trim() || '';
    if (!oaEndpoint) {
      throw new Error(
        'OA AI V1 self-hosted server is not configured yet. Deploy model-engine/serve.py on a GPU/VPS server and set OA_MODEL_ENDPOINT (and OA_MODEL_API_KEY) in Settings > Secrets.',
      );
    }
    const normalized = oaEndpoint.endsWith('/v1/chat/completions')
      ? oaEndpoint
      : `${oaEndpoint.replace(/\/+$/, '')}/v1/chat/completions`;
    const oaKey = process.env['OA_MODEL_API_KEY']?.trim() || '';
    return streamFromOpenAICompatible(
      normalized,
      oaKey,
      'oa_self_hosted',
      options.modelName || 'oa-ai-v1-beta',
      options,
      startTime,
    );
  }
  if (provider === 'gemini') {
    return streamFromGemini(options, startTime);
  }
  if (provider === 'openai') {
    const key = process.env['OPENAI_API_KEY']?.trim() || '';
    if (!key) throw new Error('OpenAI API key is not configured on the server.');
    const model =
      options.modelName && !options.modelName.startsWith('gemini-')
        ? options.modelName
        : 'gpt-4o-mini';
    return streamFromOpenAICompatible(
      'https://api.openai.com/v1/chat/completions',
      key,
      'openai',
      model,
      options,
      startTime,
    );
  }
  if (provider === 'anthropic') {
    return streamFromAnthropic(options, startTime);
  }
  const customEndpoint = process.env['CUSTOM_AI_ENDPOINT']?.trim() || '';
  const customKey = process.env['CUSTOM_AI_API_KEY']?.trim() || '';
  if (!customEndpoint || !customKey) {
    throw new Error('Custom AI provider endpoint or API key is not configured on the server.');
  }
  const normalizedEndpoint = customEndpoint.endsWith('/chat/completions')
    ? customEndpoint
    : `${customEndpoint.replace(/\/+$/, '')}/chat/completions`;
  return streamFromOpenAICompatible(
    normalizedEndpoint,
    customKey,
    'custom',
    options.modelName || 'default-model',
    options,
    startTime,
  );
}

function normalizeChatCompletionsUrl(rawEndpoint: string): string {
  const clean = rawEndpoint.trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) return clean;
  if (clean.endsWith('/v1')) return `${clean}/chat/completions`;
  return `${clean}/v1/chat/completions`;
}

export async function testProviderConnection(params: {
  provider: 'openai' | 'anthropic' | 'custom';
  apiKey: string;
  model?: string;
  endpoint?: string;
}): Promise<{ ok: boolean; latencyMs: number; model: string; error?: string }> {
  const startTime = Date.now();
  const signal = AbortSignal.timeout(10000);

  try {
    if (params.provider === 'anthropic') {
      if (!params.apiKey.trim()) {
        return { ok: false, latencyMs: 0, model: '', error: 'Please enter an Anthropic API key.' };
      }
      const model = params.model?.trim() || 'claude-sonnet-4-20250514';
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': params.apiKey.trim(),
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          max_tokens: 16,
          messages: [{ role: 'user', content: 'Reply OK' }],
        }),
        signal,
      });
      if (!resp.ok) {
        return {
          ok: false,
          latencyMs: Date.now() - startTime,
          model,
          error: `Anthropic rejected the request (HTTP ${resp.status}). Check your API key and model name.`,
        };
      }
      return { ok: true, latencyMs: Date.now() - startTime, model };
    }

    const endpoint =
      params.provider === 'openai'
        ? 'https://api.openai.com/v1/chat/completions'
        : normalizeChatCompletionsUrl(params.endpoint || '');

    const safeUrl = validateSafeExternalEndpoint(endpoint);
    if (!safeUrl) {
      return {
        ok: false,
        latencyMs: 0,
        model: params.model || '',
        error:
          'Endpoint must be a valid public http(s) URL. Localhost and private IP addresses are blocked on the server.',
      };
    }

    if (params.provider === 'openai' && !params.apiKey.trim()) {
      return { ok: false, latencyMs: 0, model: '', error: 'Please enter an OpenAI API key.' };
    }

    const model =
      params.model?.trim() || (params.provider === 'openai' ? 'gpt-4o-mini' : 'default-model');
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (params.apiKey.trim()) {
      headers['Authorization'] = `Bearer ${params.apiKey.trim()}`;
    }

    const resp = await fetch(safeUrl.toString(), {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        max_tokens: 16,
        messages: [{ role: 'user', content: 'Reply OK' }],
      }),
      signal,
    });

    if (!resp.ok) {
      return {
        ok: false,
        latencyMs: Date.now() - startTime,
        model,
        error: `${params.provider === 'openai' ? 'OpenAI' : 'Custom endpoint'} returned HTTP ${resp.status}. Check your URL, API key, and model name.`,
      };
    }

    return { ok: true, latencyMs: Date.now() - startTime, model };
  } catch (err) {
    const msg =
      err instanceof Error && err.name === 'TimeoutError'
        ? 'Connection timed out after 10 seconds.'
        : 'Could not reach the endpoint. Verify the URL and try again.';
    return { ok: false, latencyMs: Date.now() - startTime, model: params.model || '', error: msg };
  }
}

export async function streamOAResponse(options: StreamRequestOptions): Promise<StreamResult> {
  const startTime = Date.now();

  if (options.userOverride) {
    const ov = options.userOverride;
    if (ov.provider === 'openai') {
      return streamFromOpenAICompatible(
        'https://api.openai.com/v1/chat/completions',
        ov.apiKey,
        'openai',
        ov.model?.trim() || 'gpt-4o-mini',
        options,
        startTime,
      );
    }
    if (ov.provider === 'anthropic') {
      return streamFromAnthropic(options, startTime, ov.apiKey, ov.model?.trim());
    }
    const endpoint = normalizeChatCompletionsUrl(ov.endpoint || '');
    return streamFromOpenAICompatible(
      endpoint,
      ov.apiKey,
      'custom',
      ov.model?.trim() || 'default-model',
      options,
      startTime,
    );
  }

  const candidates: ProviderId[] = [options.provider];
  if (options.fallbackProvider !== 'none' && options.fallbackProvider !== options.provider) {
    candidates.push(options.fallbackProvider);
  }
  // Include OpenAI if configured, and always keep built-in Gemini as final fallback
  if (!candidates.includes('openai') && process.env['OPENAI_API_KEY']?.trim()) {
    candidates.push('openai');
  }
  if (!candidates.includes('gemini') && getGeminiClient()) {
    candidates.push('gemini');
  }

  let lastError: unknown = null;
  for (const candidate of candidates) {
    if (options.signal.aborted) {
      const elapsed = Date.now() - startTime;
      return {
        provider: candidate,
        modelUsed: options.modelName,
        totalChars: 0,
        latencyMs: elapsed,
        firstTokenMs: elapsed,
      };
    }
    try {
      return await runProvider(candidate, options, startTime);
    } catch (err) {
      lastError = err;
      console.error(`OA AI provider "${candidate}" failed:`, err);
    }
  }

  // Final independent zero-API fallback (clearly labeled as the local helper engine)
  try {
    const lastUser = [...options.messages].reverse().find((m) => m.role === 'user')?.content || '';
    const localResult = await defaultLocalEngine.generate(lastUser, options.messages.slice(0, -1));
    const firstTokenMs = Date.now() - startTime;
    options.onDelta(localResult.text);
    return {
      provider: 'custom',
      modelUsed: localResult.modelUsed,
      totalChars: localResult.text.length,
      latencyMs: Date.now() - startTime,
      firstTokenMs,
    };
  } catch {
    throw lastError instanceof Error
      ? lastError
      : new Error('No configured AI provider was able to respond.');
  }
}
