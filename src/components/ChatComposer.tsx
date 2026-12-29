import {
  ArrowUp,
  ImagePlus,
  Languages,
  Loader2,
  Mic,
  Paperclip,
  Plus,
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
    const [attachMenuOpen, setAttachMenuOpen] = useState(false);
    const [voiceState, setVoiceState] = useState<VoiceState | null>(null);
    const [autoSendVoice, setAutoSendVoice] = useState(false);
    const [isTouchDevice, setIsTouchDevice] = useState(() => {
      if (typeof window === 'undefined' || !window.matchMedia) return false;
      return window.matchMedia('(pointer: coarse)').matches;
    });

    const textareaRef = useRef<HTMLTextAreaElement | null>(null);
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const imageInputRef = useRef<HTMLInputElement | null>(null);
    const attachMenuRef = useRef<HTMLDivElement | null>(null);
    const voiceControlsRef = useRef<VoiceControls | null>(null);
    const prevKeyRef = useRef(conversationKey);

    useEffect(() => {
      if (typeof window === 'undefined' || !window.matchMedia) return;
      const mq = window.matchMedia('(pointer: coarse)');
      const onChange = (ev: MediaQueryListEvent) => setIsTouchDevice(ev.matches);
      setIsTouchDevice(mq.matches);
      mq.addEventListener?.('change', onChange);
      return () => mq.removeEventListener?.('change', onChange);
    }, []);

    useEffect(() => {
      if (!attachMenuOpen) return;
      const onOutside = (e: MouseEvent) => {
        if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
          setAttachMenuOpen(false);
        }
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setAttachMenuOpen(false);
      };
      document.addEventListener('mousedown', onOutside);
      document.addEventListener('keydown', onKey);
      return () => {
        document.removeEventListener('mousedown', onOutside);
        document.removeEventListener('keydown', onKey);
      };
    }, [attachMenuOpen]);

    useEffect(() => {
      if (prevKeyRef.current !== conversationKey) {
        prevKeyRef.current = conversationKey;
        setInput(readDraft(conversationKey));
      }
    }, [conversationKey]);

    useEffect(() => {
      writeDraft(conversationKey, input);
    }, [conversationKey, input]);

    useEffect(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.style.height = 'auto';
      el.style.height = `${Math.min(156, Math.max(24, el.scrollHeight))}px`;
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
      e.target.value = '';
      if (!file) return;
      if (file.size > 150_000) {
        onError('Attached text or code file must be under 150 KB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const content = typeof reader.result === 'string' ? reader.result : '';
        setTextAttachment({ name: file.name, content: content.slice(0, 24000) });
      };
      reader.onerror = () => onError('Unable to read the selected file.');
      reader.readAsText(file);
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
      setAttachMenuOpen(false);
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
      <div className="shrink-0 px-3 sm:px-6 pt-2 pb-[max(0.95rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#f4f5f9] via-[#f4f5f9]/95 to-transparent dark:from-[var(--oa-chat-bg)] dark:via-[var(--oa-chat-bg)]/95 dark:to-transparent">
        <form onSubmit={handleFormSubmit} className="mx-auto max-w-3xl space-y-2.5">
          {/* Attachment Previews */}
          {(textAttachment || mediaAttachments.length > 0 || uploadingImage) && (
            <div className="flex flex-wrap items-center gap-2 px-1.5">
              {mediaAttachments.map((img) => (
                <div
                  key={img.id}
                  className="group relative h-14 w-14 overflow-hidden rounded-2xl border border-white/[0.14] bg-[#303139] shadow-md"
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
                <div className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.12] bg-[#303139] px-3 py-2 text-xs text-white/90">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                  <span>Uploading image...</span>
                </div>
              )}
              {textAttachment && (
                <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[var(--oa-sidebar-bg)] px-3 py-1.5 text-xs text-slate-800 dark:text-white">
                  <Paperclip className="h-3.5 w-3.5 text-indigo-400" />
                  <span className="truncate max-w-[180px]">{textAttachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setTextAttachment(null)}
                    className="p-0.5 hover:text-red-400 cursor-pointer"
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
              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[var(--oa-sidebar-bg)] px-3.5 py-2 text-xs shadow-lg"
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {voiceState.isTranscribing ? (
                  <Loader2 className="h-3.5 w-3.5 text-indigo-400 animate-spin shrink-0" />
                ) : (
                  <span className="relative flex h-2.5 w-2.5 shrink-0">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75 animate-ping" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
                  </span>
                )}
                <Mic className="h-3.5 w-3.5 text-[#A5A6AF] shrink-0" />
                <span className="text-slate-700 dark:text-white truncate">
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
                  <span className="font-mono text-[11px] tabular-nums text-[#A5A6AF]">
                    {`${Math.floor(voiceState.elapsedSec / 60)}:${String(voiceState.elapsedSec % 60).padStart(2, '0')}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAutoSendVoice((prev) => !prev)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer ${
                      autoSendVoice
                        ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-400/40'
                        : 'border border-white/[0.14] text-[#A5A6AF]'
                    }`}
                  >
                    {autoSendVoice ? 'Auto-Send: ON' : 'Auto-Send'}
                  </button>
                  <button
                    type="button"
                    onClick={() => voiceControlsRef.current?.stopAndSend()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-[#25262B] cursor-pointer"
                  >
                    <Send className="h-3 w-3" />
                    <span>Send</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Hidden File Inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md,.js,.ts,.tsx,.jsx,.html,.css,.json,.py,.java,.cpp,.sql,.php,.yml,.yaml,.sh"
            onChange={handleFileChange}
            className="hidden"
          />
          <input
            ref={imageInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={(e) => void handleImageChange(e)}
            className="hidden"
          />

          {/* Floating Rounded Input Bar (#41434B) */}
          <div className="relative flex items-end gap-2 rounded-[28px] border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[var(--oa-composer-bg)] px-2.5 py-2 shadow-xl shadow-black/15 dark:shadow-black/35 focus-within:border-indigo-400/60 focus-within:ring-2 focus-within:ring-indigo-400/20 transition-all">
            {/* Left Plus (+) Attachments Popover Button */}
            <div ref={attachMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setAttachMenuOpen((v) => !v)}
                aria-label="Add attachment or voice options"
                aria-expanded={attachMenuOpen}
                className={`flex h-9 w-9 items-center justify-center rounded-full border border-slate-300 dark:border-white/[0.16] bg-slate-100/80 dark:bg-white/[0.06] text-slate-700 dark:text-white/95 hover:bg-slate-200 dark:hover:bg-white/[0.14] transition-all cursor-pointer ${
                  attachMenuOpen ? 'rotate-45 dark:bg-white/[0.14]' : ''
                }`}
              >
                <Plus className="h-[18px] w-[18px]" />
              </button>

              {attachMenuOpen && (
                <div
                  role="menu"
                  className="absolute bottom-full left-0 mb-3 w-56 rounded-2xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[var(--oa-sidebar-bg)] shadow-2xl shadow-black/45 p-1.5 z-50"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      imageInputRef.current?.click();
                    }}
                    disabled={uploadingImage}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <ImagePlus className="h-4 w-4 text-sky-400" />
                    <span>Upload Image</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <Paperclip className="h-4 w-4 text-indigo-400" />
                    <span>Attach Code / File</span>
                  </button>
                  <div className="my-1 border-t border-slate-200 dark:border-white/[0.08]" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleVoiceLang();
                    }}
                    disabled={
                      isStreaming ||
                      Boolean(voiceState?.isListening) ||
                      Boolean(voiceState?.isTranscribing)
                    }
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      <Languages className="h-4 w-4 text-emerald-400" />
                      <span>Voice Language</span>
                    </span>
                    <span className="text-xs font-mono text-slate-500 dark:text-[#A5A6AF]">
                      {voiceLang === 'hi-IN' ? 'HI' : 'EN'}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleAutoSpeak();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3">
                      {autoSpeakReplies ? (
                        <Volume2 className="h-4 w-4 text-indigo-400" />
                      ) : (
                        <VolumeX className="h-4 w-4 text-[#A5A6AF]" />
                      )}
                      <span>Auto-Read Replies</span>
                    </span>
                    <span className="text-xs font-medium text-slate-500 dark:text-[#A5A6AF]">
                      {autoSpeakReplies ? 'ON' : 'OFF'}
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Clean Textarea */}
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                // Never submit while IME / mobile autocorrect composition is active
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key !== 'Enter') return;

                // Ctrl+Enter / Cmd+Enter always sends on any device
                if (e.ctrlKey || e.metaKey) {
                  e.preventDefault();
                  submitCurrent();
                  return;
                }

                // On mobile/touch screens, Enter inserts a new line so users never send by accident
                if (isTouchDevice) return;

                // On desktop, don't accidentally send while typing long or multiline messages
                if (e.shiftKey || input.includes('\n') || input.length > 220) return;

                e.preventDefault();
                submitCurrent();
              }}
              enterKeyHint={isTouchDevice ? 'enter' : 'send'}
              rows={1}
              placeholder={
                voiceState?.isListening
                  ? 'Listening...'
                  : voiceState?.isTranscribing
                    ? 'Transcribing...'
                    : 'Ask for something'
              }
              className="flex-1 resize-none bg-transparent py-[7px] px-1 text-[15px] leading-[1.45] text-[#11141c] dark:text-white placeholder:text-slate-400 dark:placeholder:text-[#A5A6AF] focus:outline-none max-h-[156px]"
            />

            {/* Right Voice + Send Arrow Button */}
            <div className="flex items-center gap-1 shrink-0">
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
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-red-500 hover:bg-red-600 text-white transition-transform active:scale-95 cursor-pointer"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!canSend}
                  aria-label="Send message"
                  title={isTouchDevice ? 'Send' : 'Send (Enter / Ctrl+Enter)'}
                  className={`flex h-9 w-9 items-center justify-center rounded-full transition-all active:scale-95 cursor-pointer ${
                    canSend
                      ? 'bg-[#25262B] dark:bg-white text-white dark:text-[#25262B] hover:opacity-90'
                      : 'border border-slate-300 dark:border-white/[0.1] bg-slate-200/70 dark:bg-white/[0.08] text-slate-400 dark:text-white/45 cursor-not-allowed'
                  }`}
                >
                  <ArrowUp className="h-[18px] w-[18px] stroke-[2.2]" />
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    );
  },
);
