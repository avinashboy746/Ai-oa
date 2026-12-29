import { Check, Circle, Monitor, Moon, Sun } from 'lucide-react';
import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useTheme, type AppearanceMode } from '../contexts/ThemeContext.tsx';

interface AppearanceSheetProps {
  open: boolean;
  onClose: () => void;
}

const OPTIONS: Array<{
  id: AppearanceMode;
  label: string;
  icon: typeof Moon;
}> = [
  { id: 'dark', label: 'Dark', icon: Moon },
  { id: 'gray', label: 'Gray', icon: Circle },
  { id: 'light', label: 'Light', icon: Sun },
  { id: 'system', label: 'System', icon: Monitor },
];

export function AppearanceSheet({ open, onClose }: AppearanceSheetProps) {
  const { appearance, setAppearance } = useTheme();
  const { profile, updateUserProfileData } = useAuth();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSelect = (mode: AppearanceMode) => {
    setAppearance(mode);
    if (profile) {
      const serverPolarity =
        mode === 'light'
          ? 'light'
          : mode === 'system'
            ? typeof window !== 'undefined' &&
              window.matchMedia &&
              !window.matchMedia('(prefers-color-scheme: dark)').matches
              ? 'light'
              : 'dark'
            : 'dark';
      void updateUserProfileData({ theme: serverPolarity }).catch(() => undefined);
    }
    window.setTimeout(onClose, 120);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="oa-appearance-sheet-title"
    >
      {/* Dimmed Backdrop */}
      <button
        type="button"
        aria-label="Close appearance selector"
        onClick={onClose}
        className="oa-backdrop-enter absolute inset-0 bg-black/65 backdrop-blur-[2px] cursor-pointer"
      />

      {/* Slide-up Bottom Sheet */}
      <div
        className="oa-sheet-enter relative w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-[var(--oa-sheet-bg)] border-t sm:border border-[var(--oa-border-strong)] shadow-2xl shadow-black/60 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-hidden"
      >
        {/* Drag Handle */}
        <div className="flex justify-center pt-3 pb-1">
          <span className="h-1 w-10 rounded-full bg-slate-300 dark:bg-white/25" />
        </div>

        {/* Title */}
        <div className="px-6 pt-3 pb-4 border-b border-[var(--oa-border)]">
          <h2
            id="oa-appearance-sheet-title"
            className="font-display text-lg font-bold tracking-tight text-[#11141c] dark:text-white"
          >
            Appearance
          </h2>
        </div>

        {/* Options */}
        <div className="py-2">
          {OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = appearance === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => handleSelect(option.id)}
                className="w-full flex items-center justify-between gap-4 px-6 py-4 text-left transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.05] active:bg-black/[0.06] dark:active:bg-white/[0.08] cursor-pointer"
              >
                <div className="flex items-center gap-4">
                  <Icon
                    className={`h-5 w-5 transition-colors ${
                      selected
                        ? 'text-[#11141c] dark:text-white'
                        : 'text-slate-500 dark:text-[#8b8d98]'
                    }`}
                    strokeWidth={1.75}
                  />
                  <span
                    className={`text-[15px] transition-colors ${
                      selected
                        ? 'font-semibold text-[#11141c] dark:text-white'
                        : 'font-medium text-slate-700 dark:text-white/90'
                    }`}
                  >
                    {option.label}
                  </span>
                </div>

                {selected ? (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#11141c] text-white dark:bg-white dark:text-[#0d0e12] shadow-sm">
                    <Check className="h-4 w-4" strokeWidth={2.5} />
                  </span>
                ) : (
                  <span className="h-7 w-7" aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
