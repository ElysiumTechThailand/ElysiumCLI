/**
 * EG-fork P7: Text-to-Speech hook for assistant replies.
 *
 * Browser-native Web Speech API. Watches the chatMessages array for new
 * assistant messages and, when enabled, speaks them via window.speechSynthesis.
 * Thai/English auto-detected from the Unicode range of the message text.
 *
 * Persisted via localStorage key `tts-enabled` (mirrors `whisperMode` for STT).
 * No server dependency.
 */
import { useEffect, useRef, useState } from 'react';

const LS_KEY = 'tts-enabled';

type Maybe<T> = T | null | undefined;

const detectLang = (s: string): string => (
  /[฀-๿]/.test(s) ? 'th-TH' : 'en-US'
);

const extractText = (msg: Maybe<{ content?: unknown; type?: string }>): string => {
  if (!msg) return '';
  const c = msg.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) {
    return c
      .filter((seg: unknown): seg is { type: string; text: string } => {
        const obj = seg as { type?: string; text?: string };
        return obj?.type === 'text' && typeof obj.text === 'string';
      })
      .map((seg) => seg.text)
      .join(' ');
  }
  return '';
};

// Strip markdown noise that doesn't read well aloud (code fences, bullets, urls).
const sanitizeForSpeech = (raw: string): string => {
  if (!raw) return '';
  return raw
    .replace(/```[\s\S]*?```/g, ' code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_#>]/g, '')
    .replace(/https?:\/\/\S+/g, ' a link. ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200); // hard cap so the synth doesn't read for minutes
};

export type UseTextToSpeechResult = {
  enabled: boolean;
  setEnabled: (v: boolean) => void;
  speaking: boolean;
  supported: boolean;
  speak: (text: string) => void;
  stop: () => void;
};

export function useTextToSpeech(
  messages: ReadonlyArray<{ type?: string; content?: unknown }>,
): UseTextToSpeechResult {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  const [enabled, setEnabledState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(LS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [speaking, setSpeaking] = useState(false);
  const lastSpokenRef = useRef<string | null>(null);

  const setEnabled = (v: boolean): void => {
    setEnabledState(v);
    try {
      window.localStorage.setItem(LS_KEY, v ? '1' : '0');
    } catch {
      /* localStorage may be blocked — ignore */
    }
    if (!v && supported) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
    }
  };

  const speak = (text: string): void => {
    const clean = sanitizeForSpeech(text);
    if (!supported || !clean) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = detectLang(clean);
    u.rate = 1.0;
    u.pitch = 1.0;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(u);
  };

  const stop = (): void => {
    if (!supported) return;
    window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  useEffect(() => {
    if (!enabled || !supported || !messages?.length) return;
    const last = messages[messages.length - 1];
    if (last?.type !== 'assistant') return;
    const text = extractText(last);
    if (!text) return;
    const sig = `${messages.length}:${text.slice(0, 96)}`;
    if (lastSpokenRef.current === sig) return;
    lastSpokenRef.current = sig;
    speak(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, enabled, supported]);

  // Stop any in-flight utterance on unmount.
  useEffect(() => () => {
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);

  return { enabled, setEnabled, speaking, supported, speak, stop };
}
