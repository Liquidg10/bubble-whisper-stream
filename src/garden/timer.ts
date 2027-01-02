/**
 * Work a while, then take a break. The times are kept as clock times, so a reload, a sleeping
 * laptop or a hidden tab never loses them. Nothing starts by itself and nothing scolds.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface Timer {
  kind: 'work' | 'rest';
  /** What is being worked on, or was before the break. */
  task: string | null;
  minutes: number;
  /** When the time is up, or null while it's paused. */
  ends: number | null;
  /** What was left when it was paused, in ms. */
  left: number;
  /** Stretches of work finished since the last long break. */
  rounds: number;
  /** The time is up and nobody has said what's next. */
  over: boolean;
}
export interface Spans { work: number; rest: number }
/** After this many stretches the break is a longer one. */
export const ROUNDS = 4;
const LONG = 3, MIN = 60_000, STALE = 6 * 60 * MIN, KEY = 'mind-manual.garden.timer';

export const beginWork = (task: string | null, minutes: number, now: number, was: Timer | null): Timer => ({ kind: 'work', task, minutes, ends: now + minutes * MIN, left: minutes * MIN, rounds: was?.rounds ?? 0, over: false });
/** The break that has been earned, or the one that was asked for. */
export const restFor = (was: Timer | null, rest: number) => (was && was.rounds >= ROUNDS ? rest * LONG : rest);
export const beginRest = (minutes: number, now: number, was: Timer | null): Timer => ({ kind: 'rest', task: was?.task ?? null, minutes, ends: now + minutes * MIN, left: minutes * MIN, rounds: (was?.rounds ?? 0) >= ROUNDS ? 0 : was?.rounds ?? 0, over: false });
export const leftOf = (t: Timer, now: number) => Math.max(0, t.ends == null ? t.left : t.ends - now);
export const hold = (t: Timer, now: number): Timer => (t.over || t.ends == null ? t : { ...t, left: leftOf(t, now), ends: null });
export const carryOn = (t: Timer, now: number): Timer => (t.over || t.ends != null ? t : { ...t, ends: now + t.left });
/** Notices that the time is up. The same timer comes back when it isn't. */
export const look = (t: Timer, now: number): Timer => (t.over || t.ends == null || now < t.ends ? t : { ...t, over: true, left: 0, rounds: t.rounds + (t.kind === 'work' ? 1 : 0) });
/** Whole minutes worked so far. */
export const worked = (t: Timer, now: number) => (t.kind === 'work' ? Math.floor((t.minutes * MIN - leftOf(t, now)) / MIN + 0.02) : 0);
/** Minutes only, so nothing on the screen races. */
export function sayLeft(t: Timer, now: number): string {
  const ms = leftOf(t, now), m = Math.ceil(ms / MIN);
  return t.over ? 'Time’s up' : ms < MIN ? 'Under a minute left' : `${m} ${m === 1 ? 'minute' : 'minutes'} left`;
}

export function readTimer(now: number): Timer | null {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Timer | null, n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
    if (!t || (t.kind !== 'work' && t.kind !== 'rest') || !n(t.minutes) || !t.minutes || !n(t.left) || !(t.ends == null || n(t.ends)) || !(t.task == null || typeof t.task === 'string')) return null;
    // One left running overnight is let go of without a word.
    if (t.ends != null && now - t.ends > STALE) return null;
    return look({ kind: t.kind, task: t.task, minutes: t.minutes, ends: t.ends, left: t.left, rounds: n(t.rounds) ? t.rounds : 0, over: !!t.over }, now);
  } catch { return null; }
}
const keep = (t: Timer | null) => { try { if (t) localStorage.setItem(KEY, JSON.stringify(t)); else localStorage.removeItem(KEY); } catch { /* It still runs for this visit. */ } };

/** Two soft notes, made here, so there is no sound file to fetch. */
let speaker: AudioContext | null = null;
/** Browsers only allow sound after a press, so the press that starts the timer opens it. */
export function readySound() { try { speaker ??= new AudioContext(); void speaker.resume(); } catch { /* No sound here. The words still say it. */ } }
export function chime() {
  if (!speaker || speaker.state !== 'running') return;
  const at = speaker.currentTime;
  [523.25, 783.99].forEach((hz, i) => {
    const tone = speaker.createOscillator(), soft = speaker.createGain(), from = at + i * 0.34;
    tone.frequency.value = hz;
    soft.gain.setValueAtTime(0, from); soft.gain.linearRampToValueAtTime(0.11, from + 0.05); soft.gain.exponentialRampToValueAtTime(0.0001, from + 1.7);
    tone.connect(soft).connect(speaker.destination); tone.start(from); tone.stop(from + 1.8);
  });
}

interface Options { sound: boolean; /** A stretch of work ended, by itself or by hand. */ onWorked: (task: string, minutes: number) => void }
export function useTimer({ sound, onWorked }: Options) {
  const [timer, setTimer] = useState(() => readTimer(Date.now())), [now, setNow] = useState(() => Date.now());
  const here = useRef(timer), latest = useRef({ sound, onWorked });
  latest.current = { sound, onWorked };
  const set = useCallback((next: Timer | null) => { here.current = next; keep(next); setTimer(next); setNow(Date.now()); }, []);
  const log = useCallback((t: Timer | null, at: number) => { const n = t && !t.over ? worked(t, at) : 0; if (n > 0 && t.task) latest.current.onWorked(t.task, n); }, []);

  const running = !!timer && timer.ends != null && !timer.over;
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const at = Date.now(), t = here.current, next = t && look(t, at);
      setNow(at);
      if (!next || next === t) return;
      if (latest.current.sound) chime();
      if (t.kind === 'work' && t.task) latest.current.onWorked(t.task, t.minutes);
      set(next);
    };
    const every = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(every); document.removeEventListener('visibilitychange', tick); };
  }, [running, set]);

  return useMemo(() => ({
    timer, now,
    work(task: string | null, minutes: number) { const at = Date.now(); log(here.current, at); readySound(); set(beginWork(task, minutes, at, here.current)); },
    rest(minutes: number) { const at = Date.now(); log(here.current, at); readySound(); set(beginRest(minutes, at, here.current)); },
    hold() { if (here.current) set(hold(here.current, Date.now())); },
    carryOn() { if (here.current) { readySound(); set(carryOn(here.current, Date.now())); } },
    /** Puts it away. Minutes already worked are kept, unless whoever asks is keeping them. */
    stop(kept = false) { const t = here.current, at = Date.now(), n = t && !t.over ? worked(t, at) : 0; if (!kept) log(t, at); set(null); return n; },
  }), [timer, now, set, log]);
}
export type Timing = ReturnType<typeof useTimer>;
