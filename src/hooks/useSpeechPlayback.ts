import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/api.ts';

function stripMarkdownForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, ' Code block skipped. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const MAX_CACHE_ENTRIES = 12;

export function useSpeechPlayback() {
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const requestSeqRef = useRef(0);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const mountedRef = useRef(true);

  const stop = useCallback(() => {
    requestSeqRef.current += 1;
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cleanup errors
      }
    }
    if (mountedRef.current) {
      setSpeakingId(null);
      setLoadingId(null);
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestSeqRef.current += 1;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, []);

  const speakWithBrowserFallback = useCallback(
    (id: string, cleanText: string, langHint: 'en-IN' | 'hi-IN', seq: number) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        if (mountedRef.current && requestSeqRef.current === seq) {
          setLoadingId(null);
          setSpeakingId(null);
        }
        return false;
      }

      try {
        const utterance = new SpeechSynthesisUtterance(cleanText.slice(0, 1800));
        const hasDevanagari = /[\u0900-\u097F]/.test(cleanText);
        const targetLang = hasDevanagari || langHint === 'hi-IN' ? 'hi-IN' : 'en-IN';
        utterance.lang = targetLang;
        utterance.rate = 1.02;

        const voices = window.speechSynthesis.getVoices();
        const match =
          voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.slice(0, 2)));
        if (match) utterance.voice = match;

        utterance.onstart = () => {
          if (mountedRef.current && requestSeqRef.current === seq) {
            setLoadingId(null);
            setSpeakingId(id);
          }
        };
        utterance.onend = () => {
          if (mountedRef.current && requestSeqRef.current === seq) {
            setSpeakingId(null);
          }
        };
        utterance.onerror = () => {
          if (mountedRef.current && requestSeqRef.current === seq) {
            setLoadingId(null);
            setSpeakingId(null);
          }
        };

        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
        if (mountedRef.current && requestSeqRef.current === seq) {
          setLoadingId(null);
          setSpeakingId(id);
        }
        return true;
      } catch {
        if (mountedRef.current && requestSeqRef.current === seq) {
          setLoadingId(null);
          setSpeakingId(null);
        }
        return false;
      }
    },
    [],
  );

  const speak = useCallback(
    async (id: string, rawText: string, langHint: 'en-IN' | 'hi-IN' = 'en-IN') => {
      if (speakingId === id || loadingId === id) {
        stop();
        return;
      }

      stop();
      const cleanText = stripMarkdownForSpeech(rawText);
      if (!cleanText) return;

      const seq = ++requestSeqRef.current;
      if (mountedRef.current) setLoadingId(id);

      const cacheKey = `${langHint}:${id}:${cleanText.slice(0, 60)}`;
      let dataUrl = cacheRef.current.get(cacheKey);

      if (!dataUrl) {
        try {
          const res = await apiFetch<{ audioBase64: string; mimeType: string }>(
            '/api/audio/speak',
            {
              method: 'POST',
              body: JSON.stringify({ text: cleanText.slice(0, 1600), language: langHint }),
            },
          );
          if (res.audioBase64) {
            const mime = res.mimeType || 'audio/wav';
            dataUrl = `data:${mime};base64,${res.audioBase64}`;
            if (cacheRef.current.size >= MAX_CACHE_ENTRIES) {
              const oldest = cacheRef.current.keys().next().value;
              if (oldest !== undefined) cacheRef.current.delete(oldest);
            }
            cacheRef.current.set(cacheKey, dataUrl);
          }
        } catch {
          // Smoothly fall back to browser SpeechSynthesis
        }
      }

      if (!mountedRef.current || requestSeqRef.current !== seq) return;

      if (dataUrl) {
        try {
          const audio = new Audio(dataUrl);
          audioRef.current = audio;
          audio.onended = () => {
            if (mountedRef.current && requestSeqRef.current === seq) {
              audioRef.current = null;
              setSpeakingId(null);
            }
          };
          audio.onerror = () => {
            if (mountedRef.current && requestSeqRef.current === seq) {
              audioRef.current = null;
              speakWithBrowserFallback(id, cleanText, langHint, seq);
            }
          };
          await audio.play();
          if (mountedRef.current && requestSeqRef.current === seq) {
            setLoadingId(null);
            setSpeakingId(id);
          }
          return;
        } catch {
          audioRef.current = null;
        }
      }

      speakWithBrowserFallback(id, cleanText, langHint, seq);
    },
    [loadingId, speakingId, speakWithBrowserFallback, stop],
  );

  return { speakingId, loadingId, speak, stop };
}
