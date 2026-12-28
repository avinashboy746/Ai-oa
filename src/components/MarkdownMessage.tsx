import { Check, Copy, Eye, Play, Youtube } from 'lucide-react';
import { memo, useMemo, useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { buildPreviewDocument } from '../lib/previewUtils.ts';

interface MarkdownMessageProps {
  content: string;
  onPreviewHtml: (html: string) => void;
  isStreaming?: boolean;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    return extractText((node as { props?: { children?: ReactNode } }).props?.children);
  }
  return '';
}

function extractYouTubeIds(text: string): string[] {
  const regex =
    /https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/g;
  const found = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) found.add(match[1]);
    if (found.size >= 3) break;
  }
  return Array.from(found);
}

function YouTubePreviewCard({ videoId }: { videoId: string }) {
  const [playing, setPlaying] = useState(false);
  const safeUrl = `https://www.youtube.com/watch?v=${videoId}`;

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-white/[0.08] bg-[#11141c]">
      {playing ? (
        <div className="aspect-video w-full">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1`}
            title="YouTube video preview"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className="group relative flex w-full items-center gap-3 p-2.5 text-left hover:bg-[#151923] transition-colors cursor-pointer"
        >
          <div className="relative h-16 w-28 shrink-0 overflow-hidden rounded-lg bg-black">
            <img
              src={`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`}
              alt="YouTube thumbnail"
              loading="lazy"
              className="h-full w-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
            />
            <span className="absolute inset-0 flex items-center justify-center bg-black/35">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#5865f2] text-white">
                <Play className="h-3.5 w-3.5 fill-current ml-0.5" />
              </span>
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#7986ff]">
              <Youtube className="h-3.5 w-3.5" />
              <span>YouTube Preview</span>
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-300 font-mono">{safeUrl}</p>
            <p className="mt-0.5 text-[11px] text-[#9298a8]">Click to play inline</p>
          </div>
        </button>
      )}
    </div>
  );
}

function CodeBlockHeader({
  lang,
  code,
  fullMarkdown,
  onPreviewHtml,
  disablePreview,
}: {
  lang: string;
  code: string;
  fullMarkdown: string;
  onPreviewHtml: (html: string) => void;
  disablePreview?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const canPreview =
    !disablePreview &&
    (lang === 'html' || lang === 'htm' || (lang === 'xml' && /<html|<body|<div/i.test(code)));

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-white/[0.08] bg-[#11141c] text-xs text-[#9298a8]">
      <span className="font-mono uppercase tracking-wider text-[11px] text-[#7986ff]">
        {lang || 'code'}
      </span>
      <div className="flex items-center gap-2">
        {canPreview && (
          <button
            type="button"
            onClick={() => {
              const doc = buildPreviewDocument(fullMarkdown, code);
              if (doc) onPreviewHtml(doc);
            }}
            className="inline-flex items-center gap-1 rounded-md bg-[#5865f2]/15 hover:bg-[#5865f2]/25 border border-[#5865f2]/40 px-2.5 py-1 text-[11px] font-medium text-[#b4bcff] transition-colors cursor-pointer"
          >
            <Eye className="h-3 w-3" />
            <span>Preview Website</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-md hover:bg-white/[0.07] px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy Code'}</span>
        </button>
      </div>
    </div>
  );
}

const REMARK_PLUGINS = [remarkGfm];
const REHYPE_PLUGINS_HIGHLIGHT = [rehypeHighlight];
const EMPTY_PLUGINS: never[] = [];

function MarkdownMessageBase({
  content,
  onPreviewHtml,
  isStreaming = false,
}: MarkdownMessageProps) {
  const youtubeIds = useMemo(
    () => (isStreaming ? [] : extractYouTubeIds(content)),
    [content, isStreaming],
  );

  // Skip expensive highlight.js AST parsing while actively streaming large code blocks
  // so the browser stays responsive; full syntax highlighting renders as soon as done.
  const rehypePlugins = isStreaming ? EMPTY_PLUGINS : REHYPE_PLUGINS_HIGHLIGHT;

  return (
    <div className="prose-oa text-[15px] text-slate-800 dark:text-[#eef0f6] break-words">
      <ReactMarkdown
        remarkPlugins={REMARK_PLUGINS}
        rehypePlugins={rehypePlugins}
        components={{
          a({ href, children }) {
            const safe =
              href && (href.startsWith('https://') || href.startsWith('http://')) ? href : '#';
            return (
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#5865f2] dark:text-[#7986ff] underline underline-offset-2 hover:opacity-80"
              >
                {children}
              </a>
            );
          },
          pre({ children }) {
            let lang = 'code';
            let rawCode = '';
            if (children && typeof children === 'object' && 'props' in children) {
              const codeProps = (
                children as { props?: { className?: string; children?: ReactNode } }
              ).props;
              const match = codeProps?.className?.match(/language-([a-zA-Z0-9_+-]+)/);
              if (match) lang = match[1].toLowerCase();
              rawCode = extractText(codeProps?.children).replace(/\n$/, '');
            } else {
              rawCode = extractText(children);
            }

            return (
              <pre>
                <CodeBlockHeader
                  lang={lang}
                  code={rawCode}
                  fullMarkdown={content}
                  onPreviewHtml={onPreviewHtml}
                  disablePreview={isStreaming}
                />
                {children}
              </pre>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>

      {youtubeIds.length > 0 && (
        <div className="mt-2 space-y-2">
          {youtubeIds.map((vid) => (
            <YouTubePreviewCard key={vid} videoId={vid} />
          ))}
        </div>
      )}
    </div>
  );
}

export const MarkdownMessage = memo(MarkdownMessageBase);
