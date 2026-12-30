import {
  Brain,
  Check,
  ChevronDown,
  Code2,
  Compass,
  Lock,
  Orbit,
  Sparkles,
  Zap,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  MODEL_PRESETS,
  type ModelIconKey,
  type ModelPreset,
  type ModelPresetId,
} from '../lib/models.ts';
import type { ProviderStatus } from '../types/oa.ts';

export const V1_MODEL_LOGO_SRC = '/assets/v1-model-logo.png';

export function ModelPresetIcon({
  icon,
  className = 'h-4 w-4',
}: {
  icon: ModelIconKey;
  className?: string;
}) {
  switch (icon) {
    case 'v1':
      return (
        <img
          src={V1_MODEL_LOGO_SRC}
          alt="V1"
          draggable={false}
          className="h-full w-full object-contain rounded-[22%] select-none"
        />
      );
    case 'brain':
      return <Brain className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'code':
      return <Code2 className={className} />;
    case 'compass':
      return <Compass className={className} />;
    case 'orbit':
    default:
      return <Orbit className={className} />;
  }
}

interface ModelSelectorProps {
  selected: ModelPreset;
  onSelect: (preset: ModelPreset) => void;
  allowV2: boolean;
  providerStatuses: ProviderStatus[];
  compact?: boolean;
  direction?: 'down' | 'up';
  align?: 'left' | 'right';
  onLockedSelect?: (preset: ModelPreset) => void;
}

export function ModelSelector({
  selected,
  onSelect,
  allowV2,
  providerStatuses,
  compact = false,
  direction = 'down',
  align = 'left',
  onLockedSelect,
}: ModelSelectorProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const isDirectConfigured = (preset: ModelPreset) => {
    const found = providerStatuses.find((s) => s.id === preset.preferredProvider);
    return Boolean(found?.configured);
  };

  const handleChoose = (preset: ModelPreset) => {
    if (preset.tier === 'OA_AI_V2' && !allowV2) {
      setOpen(false);
      onLockedSelect?.(preset);
      return;
    }
    onSelect(preset);
    setOpen(false);
  };

  const menuPlacement =
    direction === 'up'
      ? align === 'right'
        ? 'bottom-full right-0 mb-2 origin-bottom-right'
        : 'bottom-full left-0 mb-2 origin-bottom-left'
      : align === 'right'
        ? 'top-full right-0 mt-2 origin-top-right'
        : 'top-full left-0 mt-2 origin-top-left';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className={`flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141822] hover:bg-slate-50 dark:hover:bg-[#1a1f2d] transition-colors cursor-pointer ${
          compact ? 'px-2.5 py-1.5 text-xs' : 'px-3 py-2 text-sm'
        }`}
      >
        <span
          className={`flex items-center justify-center rounded-lg overflow-hidden ${
            selected.icon === 'v1'
              ? ''
              : `border ${selected.accentBgClass} ${selected.accentBorderClass} ${selected.accentTextClass}`
          } ${compact ? 'h-5 w-5' : 'h-6 w-6'}`}
        >
          <ModelPresetIcon icon={selected.icon} className={compact ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
        </span>
        <span className="font-semibold text-slate-900 dark:text-white whitespace-nowrap">
          {selected.name}
        </span>
        {selected.badge && (
          <span className="hidden sm:inline text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-[#9298a8]">
            {selected.badge}
          </span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Select AI Model"
          className={`absolute z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#121620] shadow-2xl shadow-black/40 p-1.5 ${menuPlacement}`}
        >
          <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-[#9298a8]">
            Select Model
          </div>
          <div className="max-h-[65vh] overflow-y-auto space-y-0.5">
            {MODEL_PRESETS.map((preset) => {
              const isSelected = selected.id === preset.id;
              const locked = preset.tier === 'OA_AI_V2' && !allowV2;
              const direct = isDirectConfigured(preset);
              const needsFallbackLabel =
                preset.preferredProvider !== 'gemini' &&
                preset.preferredProvider !== 'oa_self_hosted' &&
                !direct;

              return (
                <button
                  key={preset.id as ModelPresetId}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onClick={() => handleChoose(preset)}
                  className={`flex w-full items-start gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-slate-100 dark:bg-white/[0.06]'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  } ${locked ? 'opacity-75' : ''}`}
                >
                  <span
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl overflow-hidden ${
                      preset.icon === 'v1'
                        ? ''
                        : `border ${preset.accentBgClass} ${preset.accentBorderClass} ${preset.accentTextClass}`
                    }`}
                  >
                    <ModelPresetIcon icon={preset.icon} className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {preset.name}
                        </span>
                        {preset.badge && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
                            {preset.badge}
                          </span>
                        )}
                      </div>
                      {locked ? (
                        <Lock className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                      ) : isSelected ? (
                        <Check className="h-4 w-4 shrink-0 text-sky-500 dark:text-sky-400" />
                      ) : null}
                    </div>
                    <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      {preset.tagline}
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-[#9298a8] leading-snug">
                      {preset.description}
                    </p>
                    {needsFallbackLabel && (
                      <p className="mt-1 text-[10px] text-slate-400 dark:text-[#7f8699]">
                        Routed via active OA AI server engine
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
