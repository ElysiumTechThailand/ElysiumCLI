/**
 * EG-fork: Speech-to-Text hook (browser-native Web Speech API).
 *
 * Replaces the OLD server-Whisper MicButton tree — NEW has no /transcribe
 * endpoint. Wraps window.SpeechRecognition || webkitSpeechRecognition for
 * continuous interim+final results, emitting each final segment via
 * onFinalTranscript. Thai/English auto-detected from navigator.language.
 *
 * No DOM lib types ship for SpeechRecognition in this repo, so the recognition
 * instance/events are typed `any`. Gracefully no-ops when unsupported or when
 * the page is not a secure context (https/localhost), which the Web Speech API
 * requires for microphone access.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

type Opts = {
  onFinalTranscript: (text: string) => void;
  lang?: string;
  continuous?: boolean;
};

type Result = {
  supported: boolean;
  listening: boolean;
  interim: string;
  start: () => void;
  stop: () => void;
  toggle: () => void;
};

export function useSpeechToText({ onFinalTranscript, lang, continuous = true }: Opts): Result {
  const SR =
    typeof window !== 'undefined'
      ? ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
      : undefined;
  const supported =
    Boolean(SR) &&
    typeof location !== 'undefined' &&
    (location.protocol === 'https:' || location.hostname === 'localhost');

  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const recRef = useRef<any>(null);
  const cbRef = useRef(onFinalTranscript);
  cbRef.current = onFinalTranscript;

  const detectLang = useCallback(
    (): string => lang ?? (navigator.language?.startsWith('th') ? 'th-TH' : 'en-US'),
    [lang],
  );

  const ensureRec = useCallback(() => {
    if (!supported) return null;
    if (recRef.current) return recRef.current;
    const r = new SR();
    r.continuous = continuous;
    r.interimResults = true;
    r.lang = detectLang();
    r.onresult = (e: any) => {
      let fin = '';
      let itm = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        if (res.isFinal) fin += res[0].transcript;
        else itm += res[0].transcript;
      }
      if (itm) setInterim(itm);
      if (fin) {
        setInterim('');
        cbRef.current(fin.trim());
      }
    };
    r.onend = () => {
      setListening(false);
    };
    r.onerror = () => {
      setListening(false);
    };
    recRef.current = r;
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported, continuous, detectLang]);

  const start = useCallback(() => {
    const r = ensureRec();
    if (!r) return;
    try {
      r.lang = detectLang();
      r.start();
      setListening(true);
    } catch {
      /* already started — ignore */
    }
  }, [ensureRec, detectLang]);

  const stop = useCallback(() => {
    const r = recRef.current;
    if (r) {
      try {
        r.stop();
      } catch {
        /* ignore */
      }
    }
    setListening(false);
    setInterim('');
  }, []);

  const toggle = useCallback(() => {
    if (listening) stop();
    else start();
  }, [listening, start, stop]);

  useEffect(
    () => () => {
      const r = recRef.current;
      if (r) {
        try {
          r.stop();
        } catch {
          /* ignore */
        }
      }
    },
    [],
  );

  return { supported, listening, interim, start, stop, toggle };
}
