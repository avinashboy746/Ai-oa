export type PreferredLanguage = 'auto' | 'en' | 'hi' | 'hinglish';
export type ChatMode = 'chat' | 'coding';

export interface OAPreferences {
  language: PreferredLanguage;
  defaultChatMode: ChatMode;
  autoScroll: boolean;
  autoReadReplies: boolean;
}

const PREFS_STORAGE_KEY = 'oa_ai_prefs';

export const DEFAULT_PREFERENCES: OAPreferences = {
  language: 'auto',
  defaultChatMode: 'chat',
  autoScroll: true,
  autoReadReplies: false,
};

export function loadPreferences(): OAPreferences {
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<OAPreferences>;
    const language: PreferredLanguage =
      parsed.language === 'en' || parsed.language === 'hi' || parsed.language === 'hinglish'
        ? parsed.language
        : 'auto';
    const defaultChatMode: ChatMode = parsed.defaultChatMode === 'coding' ? 'coding' : 'chat';
    return {
      language,
      defaultChatMode,
      autoScroll: typeof parsed.autoScroll === 'boolean' ? parsed.autoScroll : true,
      autoReadReplies: typeof parsed.autoReadReplies === 'boolean' ? parsed.autoReadReplies : false,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(updates: Partial<OAPreferences>): OAPreferences {
  const next: OAPreferences = {
    ...loadPreferences(),
    ...updates,
  };
  try {
    window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage restrictions
  }
  return next;
}
