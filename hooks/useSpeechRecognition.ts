'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/*
 * Minimal typings for the Web Speech API's SpeechRecognition. TypeScript's DOM lib does not ship
 * them (the API is still prefixed `webkitSpeechRecognition` in Chrome and Safari).
 * Docs: https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition
 */
type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; length: number; [index: number]: SpeechAlternative };
type SpeechResultList = { length: number; [index: number]: SpeechResult };
type SpeechRecognitionEventLike = { resultIndex: number; results: SpeechResultList };
type SpeechRecognitionErrorLike = { error: string };

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type SpeechStatus = 'idle' | 'listening' | 'error';

/**
 * Push-to-talk speech recognition. `onFinal` fires once with the full transcript when the user
 * stops talking. `isSupported` is false on browsers without the API (e.g. Firefox) — hide the mic.
 */
export function useSpeechRecognition({ lang = 'he-IL', onFinal }: { lang?: string; onFinal: (text: string) => void }) {
  const [isSupported, setIsSupported] = useState(false);
  const [status, setStatus] = useState<SpeechStatus>('idle');
  const [interim, setInterim] = useState('');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const finalTextRef = useRef('');
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;

  useEffect(() => {
    setIsSupported(getRecognitionCtor() !== null);
    return () => recognitionRef.current?.abort();
  }, []);

  const start = useCallback(() => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    recognitionRef.current?.abort();

    const recognition = new Ctor();
    recognition.lang = lang;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    finalTextRef.current = '';
    setInterim('');
    setErrorCode(null);

    recognition.onresult = (event) => {
      let interimText = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result?.[0]?.transcript ?? '';
        if (result?.isFinal) finalTextRef.current += transcript;
        else interimText += transcript;
      }
      setInterim(`${finalTextRef.current}${interimText}`.trim());
    };
    recognition.onerror = (event) => {
      setErrorCode(event.error);
      setStatus('error');
    };
    recognition.onend = () => {
      recognitionRef.current = null;
      const text = finalTextRef.current.trim();
      setStatus((prev) => (prev === 'error' ? 'error' : 'idle'));
      setInterim('');
      if (text) onFinalRef.current(text);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setStatus('listening');
    } catch {
      setStatus('error');
      setErrorCode('start-failed');
    }
  }, [lang]);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
  }, []);

  return { isSupported, status, interim, errorCode, start, stop };
}
