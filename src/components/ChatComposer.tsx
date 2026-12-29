import {
  ImagePlus,
  Loader2,
  Mic,
  Paperclip,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { apiFetch } from '../lib/api.ts';
import type { ChatMode } from '../lib/preferences.ts';
import type { ChatAttachment } from '../types/oa.ts';
import {
  VoiceInputButton,
  type VoiceControls,
  type VoiceState,
} from './VoiceInputButton.tsx';

export interface ComposerPayload {
  text: string;
  textAttachment: { name: string; content: string } | null;
  mediaAttachments: ChatAttachment[];
}

export interface ChatComposerHandle {
  setText: (next: string) => void;
  appendText: (snippet: string) => void;
  restorePayload: (payload: ComposerPayload) => void;
  clearDraft: () => void;
  focus: () => void;
}

interface ChatComposerProps {
  conversationKey: string;
  chatMode: ChatMode;
  isStreaming: boolean;
  voiceLang: 'en-IN' | 'hi-IN';
  autoSpeakReplies: boolean;
  onToggleVoiceLang: () => void;
  onToggleAutoSpeak: () => void;
  onSend: (payload: ComposerPayload) => void;
  onDirectVoiceSend: (spoken: string) => void;
  onStop: () => void;
  onError: (message: string) => void;
  onVoiceActiveChange?: (listening: boolean) => void;
}

function readDraft(key: string): string {
  try {
    return sessionStorage.getItem(`oa_draft_${key}`) || '';
  } catch {
    return '';
  }
}

function writeDraft(key: string, value: string): void {
  try {
    if (value) sessionStorage.setItem(`oa_draft_${key}`, value);
    else sessionStorage.removeItem(`oa_draft_${key}`);
  } catch {
    // Ignore storage quota errors
  }
}

export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(
  function ChatComposer(
    {
      conversationKey,
      chatMode,
      isStreaming,
      voiceLang,
      autoSpeakReplies,
      onToggleVoiceLang,
      onToggleAutoSpeak,
      onSend,
      onDirectVoiceSend,
      onStop,
      onError,
      onVoiceActiveChange,
    },
    ref,
  ) {
    const [input, setInput] = useState(() => readDraft(conversationKey));
    const [textAttachment, setTextAttachment] = useState<{ name: string; content: string } | null>(
      null,
    );
    const [mediaAttachments, setMediaAttachments] = useState<ChatAttachment[]>([]);
    const [uploadingImage, setUploadingImage] = useState(false);
    const [voiceState, setVoiceState] = useState<VoiceState | null>(null);
    const [autoSendVoice, setAutoSendVoice] = useState(false);

    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const imageInputRef = useRef<HTMLInputElement | null>(null);
    const voiceControlsRef = useRef<VoiceControls | null>(null);
    const prevKeyRef = useRef(conversationKey);

    // Load per-conversation draft when switching chats
    useEffect(() => {
      if (prevKeyRef.current !== conversationKey) {
        prevKeyRef.current = conversationKey;
        setInput(readDraft(conversationKey));
      }
    }, [conversationKey]);

    // Save unsent text draft safely in sessionStorage so refreshes never lose typed prompts
    useEffect(() => {
      writeDraft(conversationKey, input);
    }, [conversationKey, input]);

    // Auto-resize textarea height cleanly up to 160px
    useEffect(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${Math.min(160, Math.max(38, el.scrollHeight))}px`;
    }, [input]);

    useImperativeHandle(
      ref,
      () => ({
        setText: (next: string) => setInput(next),
        appendText: (snippet: string) => {
          const clean = snippet.trim();
          if (!clean) return;
          setInput((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
        },
        restorePayload: (payload: ComposerPayload) => {
          setInput(payload.text);
          setTextAttachment(payload.textAttachment);
          setMediaAttachments(payload.mediaAttachments);
        },
        clearDraft: () => {
          setInput('');
          setTextAttachment(null);
          setMediaAttachments([]);
          writeDraft(conversationKey, '');
        },
        focus: () => textareaRef.current?.focus(),
      }),
      [conversationKey],
    );

    const handleVoiceText = useCallback((spoken: string) => {
      const clean = spoken.trim();
      if (!clean) return;
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
    }, []);

    const handleVoiceStateChange = useCallback(
      (next: VoiceState) => {
        setVoiceState(next);
        onVoiceActiveChange?.(next.isListening);
      },
      [onVoiceActiveChange],
    );

    const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 150_000) {
        onError('Attached text or code file must be under 150 KB.');
        e.target.value = '';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const content = typeof reader.result === 'string' ? reader.result : '';
        setTextAttachment({ name: file.name, content: content.slice(0, 24000) });
      };
      reader.onerror = () => onError('Unable to read the selected file.');
      reader.readAsText(file);
      e.target.value = '';
    };

    const handleImageChange = async (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
        onError('Please upload a PNG, JPG, WebP, or GIF image.');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        onError('Image must be 10 MB or smaller.');
        return;
      }
      if (mediaAttachments.length >= 4) {
        onError('You can attach up to 4 images per message.');
        return;
      }

      setUploadingImage(true);
      try {
        const dataBase64 = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
          reader.onerror = () => reject(new Error('Failed to read image file.'));
          reader.readAsDataURL(file);
        });

        const res = await apiFetch<{
          file: {
            id: string;
            originalName: string;
            mimeType: string;
            sizeBytes: number;
            kind: 'image' | 'video' | 'document';
            url: string;
          };
        }>('/api/media/upload', {
          method: 'POST',
          body: JSON.stringify({
            filename: file.name,
            mimeType: file.type,
            dataBase64,
            conversationId: conversationKey !== 'new' ? conversationKey : undefined,
          }),
        });

        setMediaAttachments((prev) => [
          ...prev,
          {
            id: res.file.id,
            name: res.file.originalName,
            mimeType: res.file.mimeType,
            kind: res.file.kind,
            url: res.file.url,
            sizeBytes: res.file.sizeBytes,
          },
        ]);
      } catch (err) {
        onError(err instanceof Error ? err.message : 'Image upload failed. Please try again.');
      } finally {
        setUploadingImage(false);
      }
    };

    const submitCurrent = () => {
      if (isStreaming || uploadingImage) return;
      const trimmed = input.trim();
      if (!trimmed && !textAttachment && mediaAttachments.length === 0) return;
      onSend({
        text: trimmed || (mediaAttachments.length > 0 ? 'Analyze the attached image(s).' : ''),
        textAttachment,
        mediaAttachments,
      });
    };

    const handleFormSubmit = (e: FormEvent) => {
      e.preventDefault();
      submitCurrent();
    };

    const canSend =
      !uploadingImage &&
      (Boolean(input.trim()) || Boolean(textAttachment) || mediaAttachments.length > 0);

    return (
      <div className="shrink-0 bg-gradient-to-t from-[#f4f5f9] via-[#f4f5f9] to-[#f4f5f9]/0 dark:from-[#090b10] dark:via-[#090b10] dark:to-[#090b10]/0 px-3 sm:px-6 pt-2 pb-4">
        <form onSubmit={handleFormSubmit} className="mx-auto max-w-3xl space-y-2">
          {/* Attachment Previews */}
          {(textAttachment || mediaAttachments.length > 0 || uploadingImage) && (
            <div className="flex flex-wrap items-center gap-2 px-1">
              {mediaAttachments.map((img) => (
                <div
                  key={img.id}
                  className="group relative h-14 w-14 overflow-hidden rounded-xl border border-slate-200 dark:border-white/[0.12] bg-slate-100 dark:bg-[#141822]"
                >
                  <img src={img.url} alt={img.name} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setMediaAttachments((prev) => prev.filter((x) => x.id !== img.id))}
                    aria-label={`Remove ${img.name}`}
                    className="absolute right-0.5 top-0.5 rounded-full bg-black/75 p-0.5 text-white hover:bg-red-600 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {uploadingImage && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141822] px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#5865f2]" />
                  <span>Uploading image...</span>
                </div>
              )}
              {textAttachment && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#141822] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200">
                  <Paperclip className="h-3.5 w-3.5 text-[#5865f2] dark:text-[#7986ff]" />
                  <span className="truncate max-w-[180px]">{textAttachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setTextAttachment(null)}
                    className="p-0.5 hover:text-red-500 cursor-pointer"
                    aria-label="Remove file attachment"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Voice Recording Banner */}
          {(voiceState?.isListening || voiceState?.isTranscribing) && (
            <div
              role="status"
              aria-live="polite"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#141822] px-3 py-2 text-xs shadow-sm"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {voiceState.isTranscribing ? (
                  <Loader2 className="h-3.5 w-3.5 text-[#5865f2] animate-spin shrink-0" />
                ) : (
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75 animate-ping" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                  </span>
                )}
                <Mic className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                <span className="text-slate-700 dark:text-slate-200 truncate">
                  {voiceState.isTranscribing
                    ? 'Transcribing audio...'
                    : voiceState.interimText
                      ? voiceState.interimText
                      : voiceState.mode === 'server'
                        ? `Recording (${voiceState.lang === 'hi-IN' ? 'Hindi' : 'English'}) — tap Send when done`
                        : `Listening (${voiceState.lang === 'hi-IN' ? 'Hindi' : 'English'})...`}
                </span>
              </div>
              {!voiceState.isTranscribing && (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-[#9298a8]">
                    {`${Math.floor(voiceState.elapsedSec / 60)}:${String(voiceState.elapsedSec % 60).padStart(2, '0')}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAutoSendVoice((prev) => !prev)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                      autoSendVoice
                        ? 'bg-[#5865f2]/15 text-[#5865f2] dark:text-[#b4bcff] border border-[#5865f2]/35'
                        : 'border border-slate-200 dark:border-white/[0.1] text-slate-500 dark:text-[#9298a8]'
                    }`}
                  >
                    {autoSendVoice ? 'Auto-Send: ON' : 'Auto-Send'}
                  </button>
                  <button
                    type="button"
                    onClick={() => voiceControlsRef.current?.stopAndSend()}
                    className="inline-flex items-center gap-1 rounded-lg oa-gradient-bg px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <Send className="h-3 w-3" />
                    <span>Send</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Floating Rounded Composer Shell */}
          <div className="rounded-2xl border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#141822] shadow-lg shadow-slate-900/5 dark:shadow-black/40 px-3 py-2.5 focus-within:border-[#6366f1]/70 focus-within:ring-2 focus-within:ring-[#6366f1]/25 transition-shadow">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  submitCurrent();
                }
              }}
              rows={1}
              placeholder={
                voiceState?.isListening
                  ? 'Listening... speak your message'
                  : voiceState?.isTranscribing
                    ? 'Transcribing voice...'
                    : chatMode === 'coding'
                      ? 'Describe a feature, paste an error, or build a full website...'
                      : 'Ask OA AI anything in Hindi, English, or Hinglish...'
              }
              className="w-full resize-none bg-transparent px-1.5 py-1 text-sm sm:text-[15px] leading-relaxed text-[#11141c] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#848b9e] focus:outline-none max-h-40"
            />

            <div className="mt-1.5 flex items-center justify-between gap-2">
              {/* Left Action Controls */}
              <div className="flex items-center gap-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.js,.ts,.tsx,.jsx,.html,.css,.json,.py,.java,.cpp,.sql,.php,.yml,.yaml,.sh"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach text or code file (max 150 KB)"
                  aria-label="Attach file"
                  className="inline-flex items-center justify-center rounded-xl p-2 text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
                >
                  <Paperclip className="h-4 w-4" />
                </button>

                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleImageChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={uploadingImage}
                  title="Upload image (PNG, JPG, WebP, GIF)"
                  aria-label="Upload image"
                  className="inline-flex items-center justify-center rounded-xl p-2 text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ImagePlus className="h-4 w-4" />
                </button>

                <button
                  type="button"
                  onClick={onToggleVoiceLang}
                  disabled={
                    isStreaming ||
                    Boolean(voiceState?.isListening) ||
                    Boolean(voiceState?.isTranscribing)
                  }
                  title={`Voice language: ${voiceLang === 'hi-IN' ? 'Hindi' : 'English'} (click to switch)`}
                  aria-label={`Switch voice language (currently ${voiceLang === 'hi-IN' ? 'Hindi' : 'English'})`}
                  className="px-2 py-1.5 rounded-xl text-[11px] font-semibold tracking-wide text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  {voiceLang === 'hi-IN' ? 'HI' : 'EN'}
                </button>

                <button
                  type="button"
                  onClick={onToggleAutoSpeak}
                  aria-pressed={autoSpeakReplies}
                  title={
                    autoSpeakReplies ? 'Auto-read replies: ON' : 'Auto-read replies: OFF'
                  }
                  aria-label={
                    autoSpeakReplies ? 'Turn off auto-read replies' : 'Turn on auto-read replies'
                  }
                  className={`p-2 rounded-xl transition-colors cursor-pointer ${
                    autoSpeakReplies
                      ? 'bg-[#5865f2]/15 text-[#5865f2] dark:text-[#7986ff]'
                      : 'text-slate-500 dark:text-[#9298a8] hover:text-[#11141c] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06]'
                  }`}
                >
                  {autoSpeakReplies ? (
                    <Volume2 className="h-4 w-4" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                </button>
              </div>

              {/* Right Voice + Send/Stop */}
              <div className="flex items-center gap-1.5">
                <VoiceInputButton
                  disabled={isStreaming}
                  lang={voiceLang}
                  autoSend={autoSendVoice}
                  controlsRef={voiceControlsRef}
                  onAppendText={handleVoiceText}
                  onDirectSend={onDirectVoiceSend}
                  onError={onError}
                  onStateChange={handleVoiceStateChange}
                />

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStop}
                    aria-label="Stop generation"
                    title="Stop generation"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-red-600 hover:bg-red-700 text-white shrink-0 transition-colors cursor-pointer"
                  >
                    <Square className="h-3.5 w-3.5 fill-current" />
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!canSend}
                    aria-label="Send message"
                    title="Send message (Enter)"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl oa-gradient-bg text-white disabled:opacity-35 shrink-0 transition-colors cursor-pointer"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] text-slate-500 dark:text-[#7f8699]">
            OA AI can make mistakes — review generated code before production use · Shift+Enter for new line
          </p>
        </form>
      </div>
    );
  },
);
