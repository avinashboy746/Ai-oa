import { Check, Copy, Eye } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';
import { buildPreviewDocument } from '../lib/previewUtils.ts';

interface MarkdownMessageProps {
  content: string;
  onPreviewHtml: (html: string) => void;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (node && typeof node === 'object' && 'props' in node) {
    return extractText((node as { props?: { children?: ReactNode } }).props?.children);
  }
  return '';
}

function CodeBlockHeader({
  lang,
  code,
  fullMarkdown,
  onPreviewHtml,
}: {
  lang: string;
  code: string;
  fullMarkdown: string;
  onPreviewHtml: (html: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const canPreview =
    lang === 'html' || lang === 'htm' || (lang === 'xml' && /<html|<body|<div/i.test(code));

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
    <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-slate-800 bg-slate-900/90 text-xs text-slate-300">
      <span className="font-mono uppercase tracking-wider text-[11px] text-slate-400">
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
            className="inline-flex items-center gap-1 rounded-md bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/40 px-2.5 py-1 text-[11px] font-medium text-cyan-300 transition-colors cursor-pointer"
          >
            <Eye className="h-3 w-3" />
            <span>Preview Website</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 rounded-md hover:bg-slate-800 px-2 py-1 text-[11px] font-medium text-slate-300 transition-colors cursor-pointer"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy Code'}</span>
        </button>
      </div>
    </div>
  );
}

export function MarkdownMessage({ content, onPreviewHtml }: MarkdownMessageProps) {
  return (
    <div className="prose-oa text-[15px] text-slate-800 dark:text-slate-100 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          a({ href, children }) {
            const safe =
              href && (href.startsWith('https://') || href.startsWith('http://')) ? href : '#';
            return (
              <a
                href={safe}
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 dark:text-cyan-400 underline hover:opacity-80"
              >
                {children}
              </a>
            );
          },
          pre({ children }) {
            let lang = 'code';
            let rawCode = '';
            if (children && typeof children === 'object' && 'props' in children) {
              const codeProps = (children as { props?: { className?: string; children?: ReactNode } })
                .props;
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
                />
                {children}
              </pre>
            );
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
