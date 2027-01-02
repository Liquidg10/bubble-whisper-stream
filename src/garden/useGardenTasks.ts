import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBubbleStore } from '@/stores/bubbleStore';
import { storageService } from '@/services/storage';
import type { Bubble } from '@/types/bubble';
import { readFinished, readGarden } from './model';
import { useParts } from './parts';
import { readSteps, saveSteps, untouched, withStep, type Step } from './undo';

type Before = Map<string, Bubble | null>;
/** back: put back. none: nothing to undo. changed: something else has changed it since. failed: not saved. */
export type Undone = 'back' | 'none' | 'changed' | 'failed';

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
  const parts = useParts();
  const [now, setNow] = useState(() => new Date());
  const [past, setPast] = useState<Step[]>(readSteps), steps = useRef(past), queue = useRef<Promise<unknown>>(Promise.resolve());

  const remember = useCallback((next: Step[]) => { steps.current = next; setPast(next); saveSteps(next); }, []);

  // Days turn over while the garden is open.
  useEffect(() => {
    const tick = () => { if (!document.hidden) setNow(new Date()); };
    const timer = setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, []);

  const tasks = useMemo(() => parts && readGarden(bubbles, now), [bubbles, now, parts]), finished = useMemo(() => parts && readFinished(bubbles, now), [bubbles, now, parts]);

  /** Runs one change after another, so a quick second press never overwrites the first. */
  const inTurn = useCallback(<T,>(work: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(work, work);
    queue.current = next.catch(() => undefined);
    return next;
  }, []);

  /** Saves a set of changes. Resolves to false, with nothing half done, if saving fails. */
  const change = useCallback((edit: (draft: Draft) => void, words = 'Your last change') => inTurn(async () => {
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
    const stamp = (id: string) => stored().find((b) => b.id === id)?.updatedAt ?? null;
    remember(withStep(steps.current, { at: Date.now(), words, before: [...before], after: [...before.keys()].map((id) => [id, stamp(id)]) }));
    return true;
  }), [inTurn, remember]);

  /** Works after a reload too, and never writes over something that changed since. */
  const undo = useCallback((): Promise<Undone> => inTurn(async () => {
    const step = steps.current.at(-1);
    if (!step) return 'none';
    if (!untouched(step, stored())) { remember(steps.current.slice(0, -1)); return 'changed'; }
    try { for (const [id, was] of step.before) await restore(id, was); } catch { return 'failed'; }
    remember(steps.current.slice(0, -1));
    return 'back';
  }), [inTurn, remember]);

  const bubble = useCallback((id: string) => stored().find((b) => b.id === id) ?? null, []);
  return { tasks, finished, now, loading, change, undo, bubble, lastChange: past.at(-1) ?? null };
}
export type GardenStore = ReturnType<typeof useGardenTasks>;
