import type {
  ModelConfig,
  PluginDefinition,
  SubscriptionPlan,
  SystemSettings,
} from '../types/oa.ts';

export const DEFAULT_PLANS: SubscriptionPlan[] = [
  {
    id: 'free',
    name: 'Free Plan',
    tagline: 'For everyday questions, Minecraft servers, and getting started with coding.',
    monthlyPrice: 0,
    dailyMessageLimit: 30,
    allowV2: false,
    historyLimit: 25,
    features: [
      'OA AI V1 fast responses',
      '30 daily messages (resets daily)',
      'Up to 25 saved conversations',
      'Basic coding & debugging help',
      'Sandboxed live HTML preview',
      'Core developer & community tools',
    ],
  },
  {
    id: 'premium',
    name: 'Premium Plan',
    tagline: 'For developers, builders, and power users running full-stack workflows.',
    monthlyPrice: 12,
    dailyMessageLimit: 500,
    allowV2: true,
    historyLimit: 1000,
    features: [
      'Full OA AI V2 advanced reasoning & coding',
      '500 daily messages with priority routing',
      'Expanded 1,000-chat persistent history',
      'Complete website & VPS script generation',
      'All approved plugins and specialist tools',
      'Early access to future OA AI capabilities',
    ],
  },
];

export const DEFAULT_MODEL_CONFIGS: ModelConfig[] = [
  {
    id: 'OA_AI_V1',
    displayName: 'OA AI V1',
    provider: 'gemini',
    modelName: 'gemini-3.5-flash-lite',
    fallbackProvider: 'none',
    thinkingLevel: 'minimal',
    systemPrompt:
      'Reply fast to every message with a smart, friendly, and funny desi/witty vibe in Hindi, Hinglish, or English. Always answer greetings like "hi" warmly with humor, and excel at general chat, Minecraft, Discord, VPS/Linux, DNS, and everyday coding.',
    enabled: true,
  },
  {
    id: 'OA_AI_V2',
    displayName: 'OA AI V2',
    provider: 'gemini',
    modelName: 'gemini-helium',
    fallbackProvider: 'none',
    thinkingLevel: 'low',
    systemPrompt:
      'Prioritize deep technical reasoning, clean production-ready code, architecture explanations, debugging, full website generation, Minecraft plugins, Discord bots, and VPS automation.',
    enabled: true,
  },
];

export const DEFAULT_SETTINGS: SystemSettings = {
  maintenanceMode: false,
  announcementActive: false,
  announcementText: '',
  allowSignups: true,
  defaultPlan: 'free',
};

export const DEFAULT_PLUGINS: PluginDefinition[] = [
  {
    id: 'code-assistant',
    name: 'Code Assistant',
    description: 'Generate clean, typed code across JS, TS, Python, PHP, SQL, Java, and C++.',
    category: 'Development',
    permissions: ['Inject task guidance into chat prompt'],
    systemPromptAddon:
      'Act as a senior software engineer. Output clean, well-commented, copy-ready code with concise setup steps.',
    enabledByDefault: true,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'website-builder',
    name: 'Website Builder',
    description: 'Build responsive HTML, CSS, and JavaScript pages ready for sandboxed live preview.',
    category: 'Web',
    permissions: ['Inject layout guidance into chat prompt'],
    systemPromptAddon:
      'Generate a complete, polished, self-contained HTML5 document (CSS and JS inline inside one ```html block) with responsive styling.',
    enabledByDefault: true,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'code-explainer',
    name: 'Code Explainer',
    description: 'Break down complex functions, algorithms, and frameworks into plain language.',
    category: 'Development',
    permissions: ['Inject explanation structure into chat prompt'],
    systemPromptAddon:
      'Explain code step-by-step clearly, pointing out inputs, outputs, edge cases, and performance trade-offs.',
    enabledByDefault: true,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'bug-fixer',
    name: 'Bug Fixer',
    description: 'Diagnose stack traces, logic flaws, and runtime errors with direct fixes.',
    category: 'Development',
    permissions: ['Inject debugging checklist into chat prompt'],
    systemPromptAddon:
      'Identify the root cause first, explain why it breaks, then provide the exact patched code and how to verify the fix.',
    enabledByDefault: false,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'minecraft-assistant',
    name: 'Minecraft Assistant',
    description: 'Help with commands, redstone, Paper/Spigot/Fabric plugins, and server optimization.',
    category: 'Gaming',
    permissions: ['Inject Minecraft version awareness into chat prompt'],
    systemPromptAddon:
      'Provide accurate Minecraft Java and Bedrock guidance, server configs, plugin code, and spark/TPS optimization tips.',
    enabledByDefault: true,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'discord-assistant',
    name: 'Discord Assistant',
    description: 'Build discord.js and discord.py bots, slash commands, embeds, and moderation systems.',
    category: 'Community',
    permissions: ['Inject Discord API v10 guidance into chat prompt'],
    systemPromptAddon:
      'Help build modern Discord bots with slash commands, intents best practices, permissions, and secure token env handling.',
    enabledByDefault: true,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'json-formatter',
    name: 'JSON Formatter',
    description: 'Validate, pretty-print, minify, and transform JSON payloads and schemas.',
    category: 'Utilities',
    permissions: ['Format text inside chat responses'],
    systemPromptAddon:
      'Strictly validate JSON syntax, highlight errors with line references, and output cleanly formatted JSON blocks.',
    enabledByDefault: false,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'text-summarizer',
    name: 'Text Summarizer',
    description: 'Distill long documents, logs, and articles into concise actionable takeaways.',
    category: 'Productivity',
    permissions: ['Inject summarization format into chat prompt'],
    systemPromptAddon:
      'Summarize supplied text clearly with key facts, decisions, and next actions without omitting critical numbers.',
    enabledByDefault: false,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'translator',
    name: 'Translator',
    description: 'Translate technical docs, chats, and copy while keeping tone and formatting intact.',
    category: 'Productivity',
    permissions: ['Inject localization rules into chat prompt'],
    systemPromptAddon:
      'Translate naturally while preserving technical terms, code snippets, Markdown formatting, and intended tone.',
    enabledByDefault: false,
    isPremium: false,
    approved: true,
    version: '1.0.0',
  },
  {
    id: 'developer-assistant',
    name: 'Developer Assistant',
    description: 'VPS scripts, Dockerfiles, Nginx configs, CI/CD pipelines, and SQL optimization.',
    category: 'DevOps',
    permissions: ['Inject DevOps safety checklist into chat prompt'],
    systemPromptAddon:
      'Focus on production-safe VPS scripts, Nginx reverse proxy configs, Docker deployments, SQL indexing, and environment hygiene.',
    enabledByDefault: false,
    isPremium: true,
    approved: true,
    version: '1.0.0',
  },
];

export const STARTER_PROMPTS = [
  {
    title: 'Build a Website',
    subtitle: 'Responsive landing page ready for live preview',
    model: 'OA_AI_V1' as const,
    toolId: 'website-builder',
    prompt:
      'Build a sleek, responsive portfolio landing page for a developer named Alex in a single self-contained HTML file with modern dark styling, subtle blue gradients, a projects section, and a contact card.',
  },
  {
    title: 'Write Code',
    subtitle: 'Full-stack TypeScript, Python, SQL, or Java',
    model: 'OA_AI_V1' as const,
    toolId: 'code-assistant',
    prompt:
      'Write a clean TypeScript Express middleware that validates request bodies, adds per-IP sliding-window rate limiting, and returns typed JSON errors.',
  },
  {
    title: 'Fix My Bug',
    subtitle: 'Paste an error log and get a clean root-cause fix',
    model: 'OA_AI_V1' as const,
    toolId: 'bug-fixer',
    prompt:
      'Help me debug a React useEffect infinite loop where fetching user profile data updates state and re-triggers the effect. Explain the cause and show the exact fix.',
  },
  {
    title: 'Ask About Minecraft',
    subtitle: 'Commands, redstone, plugins, and server tuning',
    model: 'OA_AI_V1' as const,
    toolId: 'minecraft-assistant',
    prompt:
      'Create a lightweight Paper 1.21 Java plugin class that adds a /spawn command with a 3-second cooldown and clean colored chat feedback.',
  },
  {
    title: 'Create a Discord Bot',
    subtitle: 'Slash commands, moderation, and embeds',
    model: 'OA_AI_V1' as const,
    toolId: 'discord-assistant',
    prompt:
      'Write a discord.js v14 starter bot with a /ping command and a /serverinfo embed command that reads its token strictly from process.env.DISCORD_TOKEN.',
  },
];
