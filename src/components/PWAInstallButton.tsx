import { Download, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';

interface PWAInstallButtonProps {
  variant?: 'default' | 'compact' | 'card';
  className?: string;
}

export function PWAInstallButton({
  variant = 'default',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  const buttonClasses =
    variant === 'compact'
      ? 'inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700/80 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer'
      : variant === 'card'
        ? 'inline-flex items-center justify-center gap-2 rounded-xl oa-gradient-bg px-5 py-2.5 text-sm font-semibold text-white hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 cursor-pointer'
        : 'inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition-colors whitespace-nowrap shrink-0 cursor-pointer';

  return (
    <>
      <button type="button" onClick={() => void handleClick()} className={`${buttonClasses} ${className}`}>
        <Download className="h-4 w-4 shrink-0" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-guide-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0F131E] border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 id="pwa-guide-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Install OA AI App
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Launch OA AI in standalone mode using the same account and chat history.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-4 space-y-2 text-sm text-slate-700 dark:text-slate-300 list-decimal pl-5">
                <li>Tap the <strong>Share</strong> icon in Safari.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Confirm by tapping <strong>Add</strong> to install OA AI.</li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2 text-sm text-slate-700 dark:text-slate-300 list-decimal pl-5">
                <li>Open Chrome&apos;s three-dot menu in the top-right corner.</li>
                <li>Select <strong>Cast, save, and share</strong> → <strong>Install OA AI</strong> (or <strong>Add to Home screen</strong> on mobile).</li>
                <li>OA AI will open in its own dedicated window without browser toolbars.</li>
              </ol>
            )}

            <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
              OA AI installs as a Progressive Web App (PWA) ready for future native Android packaging.
            </p>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-5 w-full rounded-xl bg-slate-900 dark:bg-slate-100 py-2.5 text-sm font-semibold text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
