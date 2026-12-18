'use client';

import { useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { Mic, Sparkles, Square } from 'lucide-react';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';

type Props = {
  /** Called with the raw line (typed and submitted, or spoken). */
  onLine: (line: string) => void;
};

const SPEECH_ERROR_TEXT: Record<string, string> = {
  'not-allowed': 'אין הרשאה למיקרופון. אפשרו גישה בהגדרות הדפדפן.',
  'service-not-allowed': 'זיהוי דיבור לא זמין בדפדפן הזה.',
  'no-speech': 'לא שמענו כלום. נסו שוב.',
  network: 'זיהוי דיבור דורש חיבור לאינטרנט.',
};

/**
 * One-line "say it or type it" entry: "סופר 240 משותף", "נטפליקס 50 כל חודש".
 * The parent parses the line (lib/expense-parser.ts) and fills the form.
 */
export default function SmartEntryBar({ onLine }: Props) {
  const [text, setText] = useState('');
  // Don't re-apply the same line on every blur: that would undo edits made in the form below.
  const lastAppliedRef = useRef('');
  const reduceMotion = useReducedMotion();
  const speech = useSpeechRecognition({
    onFinal: (spoken) => {
      setText(spoken);
      lastAppliedRef.current = spoken.trim();
      onLine(spoken);
    },
  });
  const listening = speech.status === 'listening';

  const submit = () => {
    const line = text.trim();
    if (!line || line === lastAppliedRef.current) return;
    lastAppliedRef.current = line;
    onLine(line);
  };

  return (
    <div className="bg-ios-card dark:bg-ios-dark-card rounded-2xl shadow-card mb-4 p-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Sparkles className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ios-purple" aria-hidden="true" />
          <input
            data-testid="quickadd-smart-input"
            type="text"
            enterKeyHint="done"
            value={listening ? speech.interim : text}
            readOnly={listening}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
            onBlur={submit}
            placeholder={listening ? 'מקשיבים…' : 'למשל: סופר 240 משותף'}
            aria-label="הקלדה או הקלטה של הוצאה במשפט אחד"
            className="w-full bg-ios-gray-6 dark:bg-ios-dark-fill rounded-xl py-3 ps-9 pe-3 text-[15px] text-ios-text dark:text-ios-dark-text placeholder:text-ios-subtle dark:placeholder:text-ios-dark-subtle focus:outline-none focus:ring-2 focus:ring-ios-purple/30"
          />
        </div>
        {speech.isSupported && (
          <motion.button
            type="button"
            data-testid="quickadd-voice"
            onClick={listening ? speech.stop : speech.start}
            aria-label={listening ? 'עצירת הקלטה' : 'הקלטת הוצאה בקול'}
            aria-pressed={listening}
            animate={listening && !reduceMotion ? { scale: [1, 1.08, 1] } : { scale: 1 }}
            transition={listening ? { duration: 1.2, repeat: Infinity, ease: 'easeInOut' } : { type: 'spring', bounce: 0 }}
            className={`shrink-0 w-11 h-11 rounded-full flex items-center justify-center active:scale-[0.96] transition-[background-color,color] ${
              listening ? 'bg-ios-red text-white' : 'bg-ios-purple/12 dark:bg-ios-purple/25 text-ios-purple'
            }`}
          >
            {listening ? <Square className="w-4 h-4" fill="currentColor" aria-hidden="true" /> : <Mic className="w-5 h-5" aria-hidden="true" />}
          </motion.button>
        )}
      </div>
      {speech.status === 'error' && speech.errorCode && (
        <p className="text-xs text-ios-red mt-2 px-1" role="alert">
          {SPEECH_ERROR_TEXT[speech.errorCode] ?? 'זיהוי הדיבור נכשל. אפשר להקליד במקום.'}
        </p>
      )}
      {speech.status !== 'error' && (
        <p className="text-xs text-ios-subtle dark:text-ios-dark-subtle mt-2 px-1 text-pretty">
          {speech.isSupported ? 'הקלידו או אמרו: מה, כמה, ואם זה משותף / כל חודש / מי שילם' : 'הקלידו: מה, כמה, ואם זה משותף / כל חודש / מי שילם'}
        </p>
      )}
    </div>
  );
}
