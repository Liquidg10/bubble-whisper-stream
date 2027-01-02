import { useCallback, useState } from 'react';
import { LOOK_IDS, type LookId } from './areas';

/** How the garden looks and behaves for this person, on this device. None of these is the right setting. */
export interface GardenSettings {
  look: LookId;
  light: 'day' | 'evening';
  friends: boolean;
  move: 0 | 1 | 2;
  crowd: 'few' | 'some' | 'all';
  contrast: 'normal' | 'strong';
  text: 'normal' | 'large';
  letters: 'look' | 'legible';
  /** Read answers out loud after someone talks. */
  loud: boolean;
  /** Longer sentences may go to the AI helper. Null means nobody has asked yet. */
  helper: boolean | null;
  /** What they're called in a meeting's notes, so their own part is theirs. */
  me: string;
  /** Typing a letter anywhere opens the line to type in. */
  letterOpens: boolean;
  /** Minutes of work, then minutes of break. */
  work: 15 | 25 | 45;
  rest: 5 | 10;
  /** A soft sound when the time is up. */
  chime: boolean;
  /** What sits in the middle of the atoms, in their own words. Empty means them. */
  middle: string;
}
const DEFAULTS: GardenSettings = { look: 'paper', light: 'day', friends: true, move: 1, crowd: 'all', contrast: 'normal', text: 'normal', letters: 'look', loud: false, letterOpens: true, work: 25, rest: 5, chime: true, helper: null, me: '', middle: '' };
const ALLOWED: { [K in Exclude<keyof GardenSettings, 'me' | 'middle'>]: readonly GardenSettings[K][] } = {
  look: LOOK_IDS, light: ['day', 'evening'], friends: [true, false], move: [0, 1, 2], crowd: ['few', 'some', 'all'],
  contrast: ['normal', 'strong'], text: ['normal', 'large'], letters: ['look', 'legible'], loud: [true, false], letterOpens: [true, false], work: [15, 25, 45], rest: [5, 10], chime: [true, false], helper: [true, false, null],
};
const KEY = 'mind-manual.garden';

export function readSettings(): GardenSettings {
  const settings = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    for (const key of ['me', 'middle'] as const) if (typeof saved?.[key] === 'string') settings[key] = (saved[key] as string).slice(0, 60);
    for (const key of Object.keys(ALLOWED) as (keyof typeof ALLOWED)[]) {
      if ((ALLOWED[key] as readonly unknown[]).includes(saved?.[key])) Object.assign(settings, { [key]: saved[key] });
    }
  } catch { /* Unreadable settings are the same as none. */ }
  return settings;
}

export function useGardenSettings() {
  const [settings, setSettings] = useState(readSettings);
  const change = useCallback((next: Partial<GardenSettings>) => setSettings((was) => {
    const now = { ...was, ...next };
    try { localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* Private windows still get the setting for this visit. */ }
    return now;
  }), []);
  return [settings, change] as const;
}
