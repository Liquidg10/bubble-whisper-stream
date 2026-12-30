import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBubbleStore } from '@/stores/bubbleStore';
import { storageService } from '@/services/storage';
import type { Bubble } from '@/types/bubble';
import { readGarden } from './model';

/** One press of undo: every bubble as it was, or null where there was none. */
type Before = Map<string, Bubble | null>;
const MOST_UNDO = 20;

/** Collects changes to several tasks, so they are saved and undone together. */
export interface Draft {
  get: (id: string) => Bubble | null;
  all: () => Bubble[];
  put: (bubble: Bubble) => void;
  drop: (id: string) => void;
}

const stored = () => useBubbleStore.getState().bubbles;

/** Puts one bubble back exactly as it was, without the picture reading a new bubble would get. */
async function restore(id: string, was: Bubble | null) {
  const store = useBubbleStore.getState(), here = store.bubbles.some((b) => b.id === id);
  if (!was) { if (here) await store.deleteBubble(id); return; }
  if (here) return store.updateBubbleStrict(was);
  await storageService.createBubble(was);
  useBubbleStore.setState((s) => ({ bubbles: [...s.bubbles, was] }));
}

export function useGardenTasks() {
  const bubbles = useBubbleStore((s) => s.bubbles), loading = useBubbleStore((s) => s.isLoading);
  const [now, setNow] = useState(() => new Date());
  const past = useRef<Before[]>([]), queue = useRef<Promise<unknown>>(Promise.resolve());

  // Days turn over while the garden is open.
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNow(new Date()); };
    const timer = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, []);

  const tasks = useMemo(() => readGarden(bubbles, now), [bubbles, now]);

  /** Runs one change after another, so a quick second press never overwrites the first. */
  const inTurn = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(work, work);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  /** Saves a set of changes. Resolves to false, with nothing half done, if saving fails. */
  const change = useCallback((edit: (draft: Draft) => void) => inTurn(async () => {
    const next = new Map<string, Bubble | null>();
    const get = (id: string) => (next.has(id) ? next.get(id) : stored().find((b) => b.id === id)) ?? null;
    try {
      edit({
        get, put: (b) => next.set(b.id, b), drop: (id) => next.set(id, null),
        all: () => [...stored().filter((b) => !next.has(b.id)), ...[...next.values()].filter((b): b is Bubble => !!b)],
      });
    } catch { return false; }
    if (!next.size) return true;
    const before: Before = new Map([...next.keys()].map((id) => [id, stored().find((b) => b.id === id) ?? null]));
    const saved: string[] = [];
    try {
      for (const [id, bubble] of next) {
        const store = useBubbleStore.getState();
        saved.push(id);
        if (!bubble) { await store.deleteBubble(id); if (stored().some((b) => b.id === id)) throw new Error('not removed'); }
        else if (before.get(id)) await store.updateBubbleStrict(bubble);
        else await store.addBubble(bubble);
      }
    } catch {
      for (const id of saved.reverse()) await restore(id, before.get(id) ?? null).catch(() => undefined);
      return false;
    }
    past.current.push(before);
    if (past.current.length > MOST_UNDO) past.current.shift();
    return true;
  }), [inTurn]);

  /** Resolves to false when there is nothing to put back. */
  const undo = useCallback(() => inTurn(async () => {
    const before = past.current.pop();
    if (!before) return false;
    try { for (const [id, was] of before) await restore(id, was); return true; }
    catch { past.current.push(before); return false; }
  }), [inTurn]);

  return { tasks, now, loading, change, undo };
}
export type GardenStore = ReturnType<typeof useGardenTasks>;
