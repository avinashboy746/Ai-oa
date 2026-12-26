import { Check, Code2, Copy, Download, Eye, Monitor, RefreshCw, Smartphone, Tablet, X } from 'lucide-react';
import { useState } from 'react';

interface LivePreviewModalProps {
  html: string;
  onClose: () => void;
}

type ViewportMode = 'desktop' | 'tablet' | 'mobile';

export function LivePreviewModal({ html, onClose }: LivePreviewModalProps) {
  const [viewport, setViewport] = useState<ViewportMode>('desktop');
  const [viewMode, setViewMode] = useState<'preview' | 'code'>('preview');
  const [refreshKey, setRefreshKey] = useState(0);
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(html);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleDownload = () => {
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'oa-ai-website.html';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const widthClass =
    viewport === 'mobile'
      ? 'w-[390px] max-w-full'
      : viewport === 'tablet'
        ? 'w-[768px] max-w-full'
        : 'w-full';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/80 backdrop-blur-sm p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Sandboxed Live Website Preview"
    >
      <div className="flex flex-col flex-1 rounded-2xl overflow-hidden border border-slate-700/80 bg-white dark:bg-[#0B0F1A] shadow-2xl">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0F131E]">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white whitespace-nowrap">
              Live Website Preview
            </h2>
            <span className="hidden sm:inline text-xs text-slate-500 dark:text-slate-400">
              Sandboxed isolated iframe
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('preview')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  viewMode === 'preview'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Preview
              </button>
              <button
                type="button"
                onClick={() => setViewMode('code')}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  viewMode === 'code'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Code
              </button>
            </div>

            {viewMode === 'preview' && (
              <div className="inline-flex items-center rounded-lg bg-slate-200/70 dark:bg-slate-800 p-0.5">
                {(
                  [
                    { id: 'desktop', icon: Monitor, label: 'Desktop' },
                    { id: 'tablet', icon: Tablet, label: 'Tablet' },
                    { id: 'mobile', icon: Smartphone, label: 'Mobile' },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setViewport(item.id)}
                      title={item.label}
                      aria-label={`${item.label} viewport`}
                      className={`rounded-md p-1.5 cursor-pointer ${
                        viewport === item.id
                          ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-cyan-400 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setRefreshKey((k) => k + 1)}
              title="Refresh preview"
              aria-label="Refresh preview"
              className="rounded-lg border border-slate-300 dark:border-slate-700 p-1.5 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg oa-gradient-bg px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Viewport Body */}
        <div className="flex-1 overflow-auto bg-slate-200/60 dark:bg-[#05070C] flex justify-center p-4">
          {viewMode === 'preview' ? (
            <div
              className={`${widthClass} h-full min-h-[420px] rounded-xl overflow-hidden border border-slate-300 dark:border-slate-800 bg-white shadow-lg transition-[width] duration-200`}
            >
              <iframe
                key={refreshKey}
                title="OA AI Sandboxed Website Preview"
                sandbox="allow-scripts"
                srcDoc={html}
                className="w-full h-full border-0 bg-white"
              />
            </div>
          ) : (
            <pre className="w-full h-full rounded-xl overflow-auto border border-slate-300 dark:border-slate-800 bg-[#0B1120] p-5 text-xs font-mono text-slate-200 leading-relaxed">
              <code>{html}</code>
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
