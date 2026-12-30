import type { Bubble } from '@/types/bubble';

/** One press of undo: what changed, every bubble as it was, and the stamp each one was left with. */
export interface Step { at: number; words: string; before: [id: string, was: Bubble | null][]; after: [id: string, stamp: number | null][] }

const KEY = 'mind-manual.garden.undo', MOST = 20, KEPT = 10, FOR = 7 * 864e5, ROOM = 400_000;

/** Changes from earlier visits, so a reload never takes undo away. */
export function readSteps(now = Date.now()): Step[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]') as Step[];
    return Array.isArray(saved) ? saved.filter((s) => s && now - s.at < FOR && Array.isArray(s.before) && Array.isArray(s.after)) : [];
  } catch { return []; }
}

/** Saves the newest changes that fit. Photos can make one too big, and then only this visit remembers it. */
export function saveSteps(steps: readonly Step[]) {
  const text: string[] = [];
  let size = 0;
  for (const step of steps.slice(-KEPT).reverse()) {
    const one = JSON.stringify(step);
    size += one.length;
    if (size > ROOM) break;
    text.unshift(one);
  }
  try { localStorage.setItem(KEY, `[${text.join(',')}]`); } catch { /* This visit still has them. */ }
}
export const withStep = (steps: readonly Step[], step: Step) => [...steps, step].slice(-MOST);

/** True when nobody has changed these since, here or in another view. */
export function untouched(step: Step, bubbles: readonly Bubble[]): boolean {
  return step.after.every(([id, stamp]) => { const here = bubbles.find((b) => b.id === id); return stamp == null ? !here : here?.updatedAt === stamp; });
}
