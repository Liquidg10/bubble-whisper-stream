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
}
const DEFAULTS: GardenSettings = { look: 'garden', light: 'day', friends: true, move: 1, crowd: 'all', contrast: 'normal', text: 'normal', letters: 'look', loud: false, helper: null };
const ALLOWED: { [K in keyof GardenSettings]: readonly GardenSettings[K][] } = {
  look: LOOK_IDS, light: ['day', 'evening'], friends: [true, false], move: [0, 1, 2], crowd: ['few', 'some', 'all'],
  contrast: ['normal', 'strong'], text: ['normal', 'large'], letters: ['look', 'legible'], loud: [true, false], helper: [true, false, null],
};
const KEY = 'mind-manual.garden';

export function readSettings(): GardenSettings {
  const settings = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>;
    for (const key of Object.keys(DEFAULTS) as (keyof GardenSettings)[]) {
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
