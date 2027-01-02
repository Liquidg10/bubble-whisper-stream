import type { Frame, Point } from './layout';
import type { GardenTask } from './model';
import { keys } from './talk';
import type { Item } from './useMeetings';

/** A task that is plainly the same thing, and not just the same verb. */
export const already = (title: string, tasks: GardenTask[]) => { const a = keys(title); return tasks.find((t) => { const b = keys(t.title), same = a.filter((w) => b.includes(w)).length; return same >= Math.min(2, a.length) && same / Math.max(a.length, b.length, 1) >= 0.6; }) ?? null; };
/** Lines that need nothing but a yes. */
export const readyIn = (items: Item[]) => items.filter((i) => i.who && !i.unclear);

/** Seats in an arc around the table, or in rows along the top of a phone. */
export function seatsFor(n: number, F: Frame): { d: number; spots: Point[]; under: number } {
  if (F.small) {
    const per = Math.min(n, F.W < 350 ? 4 : 5), d = Math.min(62, (F.W - 24) / per - 16), rows = Math.ceil(n / per);
    return { d, spots: Array.from({ length: n }, (_, i) => { const row = Math.floor(i / per), its = Math.min(per, n - row * per); return [F.W / 2 + (i - row * per - (its - 1) / 2) * ((F.W - 24) / per), F.top + 16 + d / 2 + row * (d + 24)]; }), under: F.top + 16 + rows * (d + 24) };
  }
  const big = F.W >= 1500 && F.H >= 850, card = (big ? 860 : 560) / 2, top0 = F.top + 18, room = F.floor - F.top;
  const d = Math.max(64, Math.min(128, room * 0.16, (F.W - 60) / n - 14)), mid = (n - 1) / 2, top = top0 + d / 2, half = (F.W - 40 - d) / 2;
  // The end seats sit beside the card, and the ones between keep clear above it.
  const step = mid ? Math.min(half / mid, Math.max(d * 1.3, (card + d / 2 + 18) / mid)) : 0;
  return { d, spots: Array.from({ length: n }, (_, i) => { const x = (i - mid) * step, dip = Math.min(room * 0.24, n * 30) * (mid ? (x / (mid * step)) ** 2 : 0); return [F.W / 2 + x, top + (Math.abs(x) > card + d / 2 ? dip : Math.min(dip, 14))]; }), under: top + d / 2 + 24 };
}
