/**
 * EG-fork: Natural continuous-voice conversation orchestrator
 * (Gemini-Live-style hands-free chat).
 *
 * Composes useSpeechToText (STT) + useTextToSpeech (TTS) into a turn-taking
 * loop on top of ordinary provider chat — NO new provider plumbing. The
 * provider the user already picked (default gemini; ollama→NUC, claude, etc.)
 * has full project tool access, so speaking "add a dark-mode toggle" runs the
 * same code path as typing it.
 *
 * Loop:
 *   listen → on a final transcript, the caller's STT onFinalTranscript drops
 *   the text into the composer and (after ~700ms of silence) calls submit →
 *   the assistant streams a reply → useTextToSpeech auto-speaks it → mic
 *   resumes once the assistant is idle.
 *
 * Barge-in: if the user starts speaking while TTS is talking, TTS is cancelled
 * immediately so the user can interrupt naturally.
 *
 * Turn-taking: the mic is paused while the assistant is streaming or speaking,
 * and resumed when both are idle.
 *
 * Gated: `supported` is false unless BOTH SpeechRecognition and speechSynthesis
 * exist in a secure context; the composer toggle hides otherwise. Fully
 * client-side, no server dependency.
 */
import { useEffect, useState } from 'react';
import type { UseTextToSpeechResult } from './useTextToSpeech';

type SttLike = {
  supported: boolean;
  listening: boolean;
  start: () => void;
  stop: () => void;
};

export type UseVoiceConversationResult = {
  active: boolean;
  supported: boolean;
  toggle: () => void;
};

export function useVoiceConversation({
  tts,
  stt,
  isStreaming,
}: {
  tts: UseTextToSpeechResult;
  stt: SttLike; // pass a continuous instance
  isStreaming: boolean; // true while the assistant is replying (use isLoading)
}): UseVoiceConversationResult {
  const [active, setActive] = useState(false);

  // BARGE-IN: if the user starts speaking while TTS is talking, cancel TTS.
  useEffect(() => {
    if (active && stt.listening && tts.speaking) tts.stop();
  }, [active, stt.listening, tts.speaking, tts]);

  // TURN-TAKING: pause mic while the assistant is streaming/speaking, resume when idle.
  useEffect(() => {
    if (!active) {
      stt.stop();
      return;
    }
    if (isStreaming || tts.speaking) {
      stt.stop();
    } else {
      stt.start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, isStreaming, tts.speaking]);

  // Ensure TTS auto-speak is on whenever conversation mode is on.
  useEffect(() => {
    if (active && tts.supported && !tts.enabled) tts.setEnabled(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return {
    active,
    supported: stt.supported && tts.supported,
    toggle: () => setActive((v) => !v),
  };
}
