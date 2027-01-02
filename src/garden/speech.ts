/** Listening and answering out loud, with what the browser already has. */

export interface EarEvents {
  onWords: (words: string, final: boolean) => void;
  onListening: (listening: boolean, trouble: EarTrouble | null) => void;
}
export type EarTrouble = 'blocked' | 'no-microphone' | 'offline' | 'other';
export interface Ear {
  /** Call straight from a press: browsers only open the microphone then. */
  start(): void;
  stop(): void;
  close(): void;
}
export type MakeEar = (events: EarEvents) => Ear | null;

interface Recognition extends EventTarget {
  continuous: boolean; interimResults: boolean; lang: string;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
}
type RecognitionMaker = new () => Recognition;

/** Returns null where the browser can't listen, so the screen can offer typing instead. */
export const browserEar: MakeEar = ({ onWords, onListening }) => {
  const w = window as unknown as { SpeechRecognition?: RecognitionMaker; webkitSpeechRecognition?: RecognitionMaker };
  const Maker = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Maker) return null;
  let on: Recognition | null = null;
  const start = () => {
    if (on) return;
    const r = new Maker();
    let trouble: EarTrouble | null = null;
    r.continuous = true; r.interimResults = true; r.lang = navigator.language || 'en-US';
    r.onstart = () => onListening(true, null);
    r.onresult = (e) => {
      let live = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const heard = e.results[i][0].transcript;
        if (e.results[i].isFinal) onWords(heard.trim(), true); else live += heard;
      }
      if (live) onWords(live.trim(), false);
    };
    r.onerror = ({ error }) => {
      if (error === 'no-speech' || error === 'aborted') return;
      trouble = error === 'not-allowed' || error === 'service-not-allowed' ? 'blocked' : error === 'audio-capture' ? 'no-microphone' : error === 'network' ? 'offline' : 'other';
    };
    r.onend = () => { if (on !== r) return; on = null; onListening(false, trouble); };
    on = r;
    try { r.start(); } catch { on = null; onListening(false, 'other'); }
  };
  return { start, stop: () => on?.stop(), close: () => { const r = on; on = null; r?.abort(); } };
};

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window;
export function speak(words: string, then?: () => void) {
  if (!canSpeak() || !words) { then?.(); return; }
  window.speechSynthesis.cancel();
  const say = new SpeechSynthesisUtterance(words);
  say.rate = 0.98;
  if (then) say.onend = then;
  window.speechSynthesis.speak(say);
}
export const hush = () => { if (canSpeak()) window.speechSynthesis.cancel(); };
