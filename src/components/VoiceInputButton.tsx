import { Loader2, Mic, Square } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import { apiFetch } from '../lib/api.ts';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionConstructor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export type VoiceState = {
  isListening: boolean;
  isTranscribing: boolean;
  elapsedSec: number;
  interimText: string;
  lang: 'en-IN' | 'hi-IN';
  mode: 'browser' | 'server';
};

export interface VoiceControls {
  stop: () => void;
  stopAndSend: () => void;
}

interface VoiceInputButtonProps {
  disabled?: boolean;
  onAppendText: (text: string) => void;
  onDirectSend?: (spokenText: string) => void;
  autoSend?: boolean;
  controlsRef?: MutableRefObject<VoiceControls | null>;
  onError: (message: string) => void;
  onStateChange?: (state: VoiceState) => void;
  lang: 'en-IN' | 'hi-IN';
}

const MAX_RECORD_SECONDS = 60;

export function VoiceInputButton({
  disabled = false,
  onAppendText,
  onDirectSend,
  autoSend = false,
  controlsRef,
  onError,
  onStateChange,
  lang,
}: VoiceInputButtonProps) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [interimText, setInterimText] = useState('');
  const [mode, setMode] = useState<'browser' | 'server'>('browser');

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const activeModeRef = useRef<'browser' | 'server'>('browser');
  const sessionFinalRef = useRef('');
  const interimTextRef = useRef('');
  const pendingSendRef = useRef(false);
  const autoSendRef = useRef(autoSend);
  const onDirectSendRef = useRef(onDirectSend);
  const sentForSessionRef = useRef(false);

  useEffect(() => {
    autoSendRef.current = autoSend;
  }, [autoSend]);

  useEffect(() => {
    onDirectSendRef.current = onDirectSend;
  }, [onDirectSend]);

  useEffect(() => {
    onStateChange?.({
      isListening,
      isTranscribing,
      elapsedSec,
      interimText,
      lang,
      mode,
    });
  }, [isListening, isTranscribing, elapsedSec, interimText, lang, mode, onStateChange]);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopMediaStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
  }, []);

  const flushBrowserSendIfNeeded = useCallback(() => {
    if (sentForSessionRef.current) return;
    const shouldSend = pendingSendRef.current || autoSendRef.current;
    pendingSendRef.current = false;
    const combined = `${sessionFinalRef.current} ${interimTextRef.current}`.trim();
    sessionFinalRef.current = '';
    interimTextRef.current = '';
    if (shouldSend && combined && onDirectSendRef.current) {
      sentForSessionRef.current = true;
      onDirectSendRef.current(combined);
    }
  }, []);

  const stopAll = useCallback(
    (sendAfterStop = false) => {
      if (sendAfterStop) pendingSendRef.current = true;
      clearTimer();
      if (recognitionRef.current) {
        const rec = recognitionRef.current;
        recognitionRef.current = null;
        try {
          rec.stop();
        } catch {
          // Ignore already-stopped recognition
        }
        flushBrowserSendIfNeeded();
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore already-stopped recorder
        }
      } else {
        stopMediaStream();
      }
      if (mountedRef.current) {
        setIsListening(false);
        setInterimText('');
      }
    },
    [clearTimer, flushBrowserSendIfNeeded, stopMediaStream],
  );

  useEffect(() => {
    if (!controlsRef) return;
    controlsRef.current = {
      stop: () => stopAll(false),
      stopAndSend: () => stopAll(true),
    };
    return () => {
      controlsRef.current = null;
    };
  }, [controlsRef, stopAll]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimer();
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.onstop = null;
          recorderRef.current.stop();
        } catch {
          // Ignore cleanup errors
        }
      }
      stopMediaStream();
    };
  }, [clearTimer, stopMediaStream]);

  const startTimer = useCallback(() => {
    clearTimer();
    const start = Date.now();
    setElapsedSec(0);
    timerRef.current = window.setInterval(() => {
      const sec = Math.floor((Date.now() - start) / 1000);
      if (mountedRef.current) setElapsedSec(sec);
      if (sec >= MAX_RECORD_SECONDS) {
        stopAll();
      }
    }, 500);
  }, [clearTimer, stopAll]);

  const startServerRecording = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4')
            ? 'audio/mp4'
            : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorderRef.current = recorder;
      activeModeRef.current = 'server';
      setMode('server');
      setInterimText('');
      setIsListening(true);
      startTimer();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        clearTimer();
        const mimeType = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        stopMediaStream();
        recorderRef.current = null;
        if (!mountedRef.current) return;
        setIsListening(false);
        setInterimText('');

        if (blob.size < 400) {
          pendingSendRef.current = false;
          onError('Recording was too short. Hold or speak clearly and try again.');
          return;
        }

        const shouldSend = pendingSendRef.current || autoSendRef.current;
        pendingSendRef.current = false;

        setIsTranscribing(true);
        const reader = new FileReader();
        reader.onerror = () => {
          if (mountedRef.current) {
            setIsTranscribing(false);
            onError('Could not read the recorded audio.');
          }
        };
        reader.onloadend = async () => {
          try {
            const dataUrl = typeof reader.result === 'string' ? reader.result : '';
            const res = await apiFetch<{ text: string }>('/api/audio/transcribe', {
              method: 'POST',
              body: JSON.stringify({
                audioBase64: dataUrl,
                mimeType,
                language: lang,
              }),
            });
            const clean = (res.text || '').trim();
            if (clean) {
              if (shouldSend && onDirectSendRef.current) {
                onDirectSendRef.current(clean);
              } else {
                onAppendText(clean);
              }
            } else {
              onError('No speech detected in the recording.');
            }
          } catch (err) {
            onError(err instanceof Error ? err.message : 'Unable to transcribe recorded audio.');
          } finally {
            if (mountedRef.current) setIsTranscribing(false);
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start(250);
    } catch (err) {
      stopMediaStream();
      clearTimer();
      setIsListening(false);
      const name = (err as { name?: string })?.name || '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        onError('Microphone access was denied. Allow microphone permission in your browser settings.');
      } else if (name === 'NotFoundError') {
        onError('No microphone detected on this device.');
      } else {
        onError('Could not start microphone recording.');
      }
    }
  }, [clearTimer, lang, onAppendText, onError, startTimer, stopMediaStream]);

  const startBrowserSpeech = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      void startServerRecording();
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = lang;
      recognitionRef.current = recognition;
      activeModeRef.current = 'browser';
      sessionFinalRef.current = '';
      interimTextRef.current = '';
      pendingSendRef.current = false;
      sentForSessionRef.current = false;
      setMode('browser');
      setInterimText('');
      setIsListening(true);
      startTimer();

      let fellBack = false;

      recognition.onresult = (event) => {
        let finalChunk = '';
        let interimChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          const transcript = result[0]?.transcript || '';
          if (result.isFinal) {
            finalChunk += transcript;
          } else {
            interimChunk += transcript;
          }
        }
        if (finalChunk.trim()) {
          const cleanFinal = finalChunk.trim();
          sessionFinalRef.current = sessionFinalRef.current
            ? `${sessionFinalRef.current} ${cleanFinal}`
            : cleanFinal;
          onAppendText(cleanFinal);
        }
        interimTextRef.current = interimChunk.trim();
        if (mountedRef.current) {
          setInterimText(interimTextRef.current);
        }
      };

      recognition.onerror = (event) => {
        const code = event.error;
        if (code === 'aborted' || code === 'no-speech') {
          return;
        }
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          fellBack = false;
          clearTimer();
          recognitionRef.current = null;
          setIsListening(false);
          setInterimText('');
          onError('Microphone permission denied. Please allow microphone access to use voice input.');
          return;
        }
        // Network or unsupported speech engine -> seamlessly fall back to server transcription
        if (code === 'network' || code === 'audio-capture') {
          fellBack = true;
          try {
            recognition.abort();
          } catch {
            // Ignore
          }
          recognitionRef.current = null;
          clearTimer();
          setIsListening(false);
          setInterimText('');
          void startServerRecording();
          return;
        }
        onError(`Voice input error (${code}). Please try again.`);
      };

      recognition.onend = () => {
        if (fellBack) return;
        clearTimer();
        recognitionRef.current = null;
        flushBrowserSendIfNeeded();
        if (mountedRef.current) {
          setIsListening(false);
          setInterimText('');
        }
      };

      recognition.start();
    } catch {
      clearTimer();
      recognitionRef.current = null;
      setIsListening(false);
      void startServerRecording();
    }
  }, [clearTimer, flushBrowserSendIfNeeded, lang, onAppendText, onError, startServerRecording, startTimer]);

  const handleToggle = () => {
    if (disabled || isTranscribing) return;
    if (isListening) {
      stopAll(false);
      return;
    }
    startBrowserSpeech();
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={disabled || isTranscribing}
      title={
        isTranscribing
          ? 'Transcribing audio...'
          : isListening
            ? 'Stop voice input'
            : 'Speak into microphone (Speech-to-Text)'
      }
      aria-label={
        isTranscribing
          ? 'Transcribing audio'
          : isListening
            ? 'Stop voice input'
            : 'Start voice input'
      }
      aria-pressed={isListening}
      className={`inline-flex items-center justify-center rounded-xl p-2 shrink-0 transition-all cursor-pointer disabled:opacity-40 ${
        isListening
          ? 'bg-red-500 text-white ring-2 ring-red-500/40 animate-pulse'
          : isTranscribing
            ? 'bg-blue-600/15 text-blue-600 dark:text-cyan-400'
            : 'text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800'
      }`}
    >
      {isTranscribing ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : isListening ? (
        <Square className="h-4 w-4 fill-current" />
      ) : (
        <Mic className="h-4 w-4" />
      )}
    </button>
  );
}
