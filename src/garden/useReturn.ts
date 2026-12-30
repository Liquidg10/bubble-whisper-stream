import { useCallback, useEffect, useState } from 'react';
import { dayKey, fromKey, lifeDay } from './thinking';

const KEY = 'mind-manual.garden.seen';
/** Two nights away is a return. One is just a day. */
const AWAY = 2;

/** Whole days between the last visit and now. A first visit is not a return. */
export function daysAway(now: Date): number {
  try {
    const seen = localStorage.getItem(KEY);
    if (!/^\d{4}-\d\d-\d\d$/.test(seen ?? '')) return 0;
    return Math.max(0, Math.round((lifeDay(now).setHours(0, 0, 0, 0) - fromKey(seen).getTime()) / 864e5));
  } catch { return 0; }
}
const wasHere = (now: Date) => { try { localStorage.setItem(KEY, dayKey(lifeDay(now))); } catch { /* Then every visit is just a visit. */ } };

/** Notices someone coming back after a few days, also when the garden stayed open in a tab. */
export function useReturn(now: Date) {
  const [back, setBack] = useState(() => daysAway(new Date()) >= AWAY);
  useEffect(() => {
    if (document.hidden) return;
    if (daysAway(now) >= AWAY) setBack(true);
    wasHere(now);
  }, [now]);
  return [back, useCallback(() => setBack(false), [])] as const;
}
