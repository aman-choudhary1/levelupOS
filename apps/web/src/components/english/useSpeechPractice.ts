import { useCallback, useEffect, useRef, useState } from 'react';

/* Minimal typings for the Web Speech API (Chrome/Edge expose it as webkitSpeechRecognition). */
interface RecognitionResult {
  isFinal: boolean;
  0: { transcript: string };
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => Recognition;
const getRecognition = (): RecognitionCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

export const speechSupport = () => ({
  record: typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined',
  transcript: typeof window !== 'undefined' && Boolean(getRecognition()),
});

const PREF = 'levelup.english.liveTranscript';
export function useLiveTranscriptPref(): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(() => {
    try {
      return localStorage.getItem(PREF) !== 'off';
    } catch {
      return true;
    }
  });
  return [
    v,
    (next) => {
      setV(next);
      try {
        localStorage.setItem(PREF, next ? 'on' : 'off');
      } catch {
        /* storage unavailable */
      }
    },
  ];
}

export interface Take {
  durationSeconds: number;
  transcript: string;
  audioUrl: string | null;
}

/**
 * Record yourself answering. Audio stays in this browser tab (a blob URL for playback / download).
 * With live transcript on, Chrome's speech service turns speech into text (English – India).
 */
export function useSpeechPractice({ liveTranscript }: { liveTranscript: boolean }) {
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [finalText, setFinalText] = useState('');
  const [interim, setInterim] = useState('');
  const [error, setError] = useState('');
  const [take, setTake] = useState<Take | null>(null);
  const media = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<Recognition | null>(null);
  const chunks = useRef<Blob[]>([]);
  const startedAt = useRef(0);
  const timer = useRef<number | null>(null);
  const active = useRef(false);
  const textRef = useRef('');
  const audioUrl = useRef<string | null>(null);

  const cleanup = useCallback(() => {
    active.current = false;
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
    try {
      rec.current?.abort();
    } catch {
      /* already stopped */
    }
    rec.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  useEffect(
    () => () => {
      cleanup();
      if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    },
    [cleanup],
  );

  const startRecognition = useCallback(() => {
    const Ctor = getRecognition();
    if (!Ctor || !liveTranscript) return;
    const r = new Ctor();
    r.lang = 'en-IN';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let interimNow = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]!;
        const t = res[0].transcript.trim();
        if (res.isFinal) {
          const sentence = t ? t.charAt(0).toUpperCase() + t.slice(1) + (/[.?!]$/.test(t) ? '' : '.') : '';
          textRef.current = `${textRef.current} ${sentence}`.trim();
          setFinalText(textRef.current);
        } else interimNow += `${t} `;
      }
      setInterim(interimNow.trim());
    };
    r.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') setError('Speech-to-text was blocked. You can still record and type a short summary of what you said.');
      else if (e.error === 'network') setError('Speech-to-text needs an internet connection. Recording still works.');
    };
    // Chrome ends recognition after a pause — restart while we are still recording.
    r.onend = () => {
      if (active.current) {
        try {
          r.start();
        } catch {
          /* ignore */
        }
      }
    };
    rec.current = r;
    try {
      r.start();
    } catch {
      /* ignore */
    }
  }, [liveTranscript]);

  const start = useCallback(async () => {
    setError('');
    setTake(null);
    setFinalText('');
    setInterim('');
    textRef.current = '';
    chunks.current = [];
    if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
    audioUrl.current = null;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      const mr = new MediaRecorder(s);
      mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      mr.start(1000);
      media.current = mr;
    } catch {
      setError('Microphone permission is needed. Allow it in the address bar, or use “Type instead”.');
      return;
    }
    active.current = true;
    startedAt.current = Date.now();
    setElapsed(0);
    timer.current = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt.current) / 1000)), 250);
    startRecognition();
    setRecording(true);
  }, [startRecognition]);

  const stop = useCallback(
    () =>
      new Promise<Take>((resolve) => {
        const durationSeconds = Math.max(1, Math.round((Date.now() - startedAt.current) / 1000));
        const finish = () => {
          const blob = chunks.current.length ? new Blob(chunks.current, { type: media.current?.mimeType || 'audio/webm' }) : null;
          audioUrl.current = blob ? URL.createObjectURL(blob) : null;
          // Keep any interim words that had not been finalised yet.
          const transcript = [textRef.current, interim].filter(Boolean).join(' ').trim();
          const t = { durationSeconds, transcript, audioUrl: audioUrl.current };
          setTake(t);
          setInterim('');
          resolve(t);
        };
        const mr = media.current;
        cleanup();
        setRecording(false);
        if (mr && mr.state !== 'inactive') {
          mr.onstop = finish;
          mr.stop();
        } else finish();
      }),
    [cleanup, interim],
  );

  const reset = useCallback(() => {
    cleanup();
    setRecording(false);
    setTake(null);
    setFinalText('');
    setInterim('');
    setElapsed(0);
    textRef.current = '';
  }, [cleanup]);

  return { recording, elapsed, transcript: finalText, interim, error, take, start, stop, reset, setTake };
}
