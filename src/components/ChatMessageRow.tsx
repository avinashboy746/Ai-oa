import {
  Check,
  Copy,
  Edit3,
  Eye,
  FileText,
  Loader2,
  PlayCircle,
  RefreshCw,
  Square,
  Volume2,
} from 'lucide-react';
import { memo, useMemo } from 'react';
import { timestampToMs } from '../lib/api.ts';
import { buildPreviewDocument } from '../lib/previewUtils.ts';
import type { ChatMessage, UserProfile } from '../types/oa.ts';
import { MarkdownMessage } from './MarkdownMessage.tsx';
import { OALogo } from './OALogo.tsx';
import { UserAvatar } from './UserAvatar.tsx';

interface ChatMessageRowProps {
  msg: ChatMessage;
  isLast: boolean;
  isStreaming: boolean;
  profile: UserProfile;
  copiedId: string | null;
  speakingId: string | null;
  speakingLoadingId: string | null;
  isEditing: boolean;
  editingText: string;
  onChangeEditingText: (val: string) => void;
  onCancelEdit: () => void;
  onSaveEdit: (msg: ChatMessage) => void;
  onStartEdit: (msg: ChatMessage) => void;
  onCopy: (id: string, text: string) => void;
  onSpeak: (id: string, text: string) => void;
  onPreviewHtml: (html: string) => void;
  onRegenerate: () => void;
  onResumePartial: (msg: ChatMessage) => void;
}

function isInterruptedReply(msg: ChatMessage): boolean {
  if (msg.role !== 'assistant') return false;
  if (msg.partial) return true;
  const tail = msg.content.slice(-160).toLowerCase();
  return (
    tail.includes('generation stopped') ||
    tail.includes('timed out') ||
    tail.includes('connection timeout') ||
    tail.includes('maximum time limit') ||
    tail.includes('interrupted')
  );
}

function ChatMessageRowBase({
  msg,
  isLast,
  isStreaming,
  profile,
  copiedId,
  speakingId,
  speakingLoadingId,
  isEditing,
  editingText,
  onChangeEditingText,
  onCancelEdit,
  onSaveEdit,
  onStartEdit,
  onCopy,
  onSpeak,
  onPreviewHtml,
  onRegenerate,
  onResumePartial,
}: ChatMessageRowProps) {
  const isUser = msg.role === 'user';
  const previewDoc = useMemo(
    () => (!isUser ? buildPreviewDocument(msg.content) : null),
    [isUser, msg.content],
  );
  const tsMs = timestampToMs(msg.createdAt);
  const formattedTime = tsMs
    ? new Date(tsMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : '';
  const showResume = useMemo(() => isInterruptedReply(msg), [msg]);
  const attachments = msg.attachments ?? [];

  return (
    <div className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}>
      {!isUser && (
        <div className="pt-0.5 shrink-0">
          <OALogo size={28} showWordmark={false} variant="gradient" />
        </div>
      )}

      <div
        className={`max-w-[92%] sm:max-w-[85%] space-y-1.5 min-w-0 ${
          isUser ? 'items-end flex flex-col' : 'flex-1'
        }`}
      >
        <div
          className={
            isUser
              ? 'rounded-[22px] rounded-tr-md bg-[#1e2027] dark:bg-[var(--oa-composer-bg)] text-white border border-black/[0.08] dark:border-white/[0.08] px-4 py-3 text-[15px] leading-relaxed whitespace-pre-wrap break-words max-w-full overflow-hidden shadow-sm'
              : 'rounded-2xl border border-slate-200 dark:border-transparent bg-white dark:bg-transparent px-4 py-3 dark:px-1 dark:py-0.5 max-w-full overflow-hidden'
          }
        >
          {attachments.length > 0 && (
            <div className="mb-2.5 flex flex-wrap gap-2">
              {attachments.map((att) =>
                att.kind === 'image' ? (
                  <a
                    key={att.id}
                    href={att.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block overflow-hidden rounded-xl border border-white/15 bg-black/20 hover:opacity-95 transition-opacity"
                  >
                    <img
                      src={att.url}
                      alt={att.name}
                      loading="lazy"
                      className="max-h-48 max-w-[240px] object-cover"
                    />
                  </a>
                ) : (
                  <a
                    key={att.id}
                    href={att.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/20 px-2.5 py-1.5 text-xs text-white/95 hover:bg-black/30"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="max-w-[160px] truncate">{att.name}</span>
                  </a>
                ),
              )}
            </div>
          )}

          {isEditing ? (
            <div className="space-y-2 min-w-[240px]">
              <textarea
                value={editingText}
                onChange={(e) => onChangeEditingText(e.target.value)}
                rows={3}
                className="w-full rounded-xl bg-black/25 border border-white/20 px-3 py-2 text-sm text-white focus:outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onCancelEdit}
                  className="px-3 py-1 text-xs rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onSaveEdit(msg)}
                  className="px-3 py-1 text-xs font-semibold rounded-lg bg-white text-[#25262B] cursor-pointer"
                >
                  Save &amp; Resend
                </button>
              </div>
            </div>
          ) : isUser ? (
            msg.content
          ) : (
            <>
              <MarkdownMessage content={msg.content} onPreviewHtml={onPreviewHtml} />
              {msg.partial && (
                <p className="mt-3 pt-2.5 border-t border-slate-200 dark:border-white/[0.08] text-[11px] text-amber-600 dark:text-amber-400">
                  Partial response saved — tap Continue to pick up where this stopped.
                </p>
              )}
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-[11px] text-slate-500 dark:text-[#A5A6AF]">
          <span className="font-mono tabular-nums">
            {msg.model === 'OA_AI_V2' ? 'OA Pro' : 'OA Core'}
            {formattedTime ? ` · ${formattedTime}` : ''}
            {!isUser && typeof msg.latencyMs === 'number' && msg.latencyMs > 0
              ? ` · ${(msg.latencyMs / 1000).toFixed(1)}s`
              : ''}
          </span>
          <button
            type="button"
            onClick={() => onCopy(msg.id, msg.content)}
            className="inline-flex items-center gap-1 hover:text-[#11141c] dark:hover:text-white cursor-pointer"
          >
            {copiedId === msg.id ? (
              <Check className="h-3 w-3 text-emerald-500" />
            ) : (
              <Copy className="h-3 w-3" />
            )}
            <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={() => onSpeak(msg.id, msg.content)}
            aria-label={
              speakingId === msg.id
                ? 'Stop reading message'
                : speakingLoadingId === msg.id
                  ? 'Loading voice playback'
                  : 'Listen to message'
            }
            className={`inline-flex items-center gap-1 cursor-pointer transition-colors ${
              speakingId === msg.id
                ? 'text-[#5865f2] dark:text-[#7986ff] font-semibold'
                : 'hover:text-[#11141c] dark:hover:text-white'
            }`}
          >
            {speakingLoadingId === msg.id ? (
              <Loader2 className="h-3 w-3 animate-spin text-[#5865f2]" />
            ) : speakingId === msg.id ? (
              <Square className="h-2.5 w-2.5 fill-current" />
            ) : (
              <Volume2 className="h-3 w-3" />
            )}
            <span>
              {speakingLoadingId === msg.id
                ? 'Loading...'
                : speakingId === msg.id
                  ? 'Stop'
                  : 'Listen'}
            </span>
          </button>
          {isUser && !isStreaming && (
            <button
              type="button"
              onClick={() => onStartEdit(msg)}
              className="inline-flex items-center gap-1 hover:text-[#11141c] dark:hover:text-white cursor-pointer"
            >
              <Edit3 className="h-3 w-3" />
              <span>Edit</span>
            </button>
          )}
          {!isUser && previewDoc && (
            <button
              type="button"
              onClick={() => onPreviewHtml(previewDoc)}
              className="inline-flex items-center gap-1 font-medium text-[#5865f2] dark:text-[#7986ff] hover:underline cursor-pointer"
            >
              <Eye className="h-3 w-3" />
              <span>Preview Website</span>
            </button>
          )}
          {!isUser && showResume && !isStreaming && (
            <button
              type="button"
              onClick={() => onResumePartial(msg)}
              className="inline-flex items-center gap-1 font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
            >
              <PlayCircle className="h-3 w-3" />
              <span>Continue</span>
            </button>
          )}
          {!isUser && isLast && !isStreaming && (
            <button
              type="button"
              onClick={onRegenerate}
              className="inline-flex items-center gap-1 hover:text-[#11141c] dark:hover:text-white cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Regenerate</span>
            </button>
          )}
        </div>
      </div>

      {isUser && (
        <div className="pt-1 shrink-0">
          <UserAvatar
            src={profile.avatarUrl}
            initials={profile.initials}
            alt={profile.displayName}
            size="sm"
          />
        </div>
      )}
    </div>
  );
}

export const ChatMessageRow = memo(ChatMessageRowBase);
