import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ThemeMode } from '../types/oa.ts';

export type AppearanceMode = 'dark' | 'gray' | 'light' | 'system';
export type ResolvedAppearance = 'dark' | 'gray' | 'light';

export const APPEARANCE_LABELS: Record<AppearanceMode, string> = {
  dark: 'Dark',
  gray: 'Gray',
  light: 'Light',
  system: 'System',
};

interface ThemeContextValue {
  /** Resolved binary polarity for legacy APIs and Tailwind dark: checks */
  theme: ThemeMode;
  /** User-selected 4-way appearance mode */
  appearance: AppearanceMode;
  /** Effective applied visual appearance */
  resolvedAppearance: ResolvedAppearance;
  setTheme: (mode: ThemeMode) => void;
  setAppearance: (mode: AppearanceMode) => void;
  toggleTheme: () => void;
}

const STORAGE_KEY = 'oa_ai_theme';
const ThemeContext = createContext<ThemeContextValue | null>(null);

function isAppearanceMode(value: string | null): value is AppearanceMode {
  return value === 'dark' || value === 'gray' || value === 'light' || value === 'system';
}

function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return true;
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function resolveAppearance(mode: AppearanceMode, systemDark: boolean): ResolvedAppearance {
  if (mode === 'system') return systemDark ? 'dark' : 'light';
  return mode;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearanceState] = useState<AppearanceMode>(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isAppearanceMode(stored)) return stored;
    } catch {
      // Ignore storage access errors
    }
    return 'dark';
  });

  const [systemDark, setSystemDark] = useState<boolean>(() => getSystemPrefersDark());

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const resolvedAppearance: ResolvedAppearance = useMemo(
    () => resolveAppearance(appearance, systemDark),
    [appearance, systemDark],
  );

  const theme: ThemeMode = resolvedAppearance === 'light' ? 'light' : 'dark';

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.appearance = resolvedAppearance;

    try {
      window.localStorage.setItem(STORAGE_KEY, appearance);
    } catch {
      // Ignore storage access errors
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const color =
        resolvedAppearance === 'light'
          ? '#F4F5F9'
          : resolvedAppearance === 'gray'
            ? '#25262B'
            : '#0D0E12';
      metaTheme.setAttribute('content', color);
    }
  }, [appearance, resolvedAppearance, theme]);

  const setAppearance = useCallback((mode: AppearanceMode) => {
    setAppearanceState(mode);
  }, []);

  // Preserve explicit 'gray' or 'system' local choice when AuthContext syncs binary theme polarity
  const setTheme = useCallback((mode: ThemeMode) => {
    setAppearanceState((prev) => {
      if (prev === 'system') return prev;
      if (prev === 'gray' && mode === 'dark') return prev;
      return mode;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setAppearanceState((prev) => {
      const currentIsLight =
        prev === 'light' || (prev === 'system' && !getSystemPrefersDark());
      return currentIsLight ? 'dark' : 'light';
    });
  }, []);

  const value = useMemo(
    () => ({
      theme,
      appearance,
      resolvedAppearance,
      setTheme,
      setAppearance,
      toggleTheme,
    }),
    [theme, appearance, resolvedAppearance, setTheme, setAppearance, toggleTheme],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
