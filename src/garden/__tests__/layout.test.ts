import { describe, expect, it } from 'vitest';
import { dropAt, frameOf, layBubbles, layDays, layLife, layOneAtom } from '../layout';
import { newBubble, readGarden } from '../model';

const now = new Date(2026, 11, 30, 10, 0);
const many = (n: number, day: (i: number) => number | null) => readGarden(Array.from({ length: n }, (_, i) => ({ ...newBubble({ title: `Task ${i}`, day: day(i), minutes: [5, 30, 60, 200][i % 4], areas: i % 2 ? ['home'] : ['work', 'money'] }, now), id: `b${i}` })), now);
const mixed = (n: number) => many(n, (i) => [0, 3, 12, null][i % 4]);
const SCREENS = [['phone', 390, 780], ['small phone', 360, 640], ['tablet', 820, 1100], ['computer', 1280, 800], ['wide', 1920, 992]] as const;

describe.each(SCREENS)('on a %s', (_, W, H) => {
  const F = frameOf(W, H, true, false);
  it.each([0, 1, 12, 60])('%s bubbles keep to the screen, never overlap and stay in the column for when they are', (n) => {
    const at = layBubbles(mixed(n), F);
    expect(at.spots.length + at.hidden).toBe(n);
    for (const s of at.spots) { expect(s.x - s.d / 2).toBeGreaterThanOrEqual(0); expect(s.x + s.d / 2).toBeLessThanOrEqual(W); expect(s.y - s.d / 2).toBeGreaterThanOrEqual(F.top); expect(s.y + s.d / 2).toBeLessThanOrEqual(F.floor); }
    for (const s of at.spots) { const col = at.cols.find((c) => s.x < c.x1); expect(col.when).toBe(F.small && s.task.level === 3 ? 2 : s.task.level); }
    expect(at.spots.flatMap((a, i) => at.spots.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.d + b.d) / 2))).toHaveLength(0);
  });
  it('what matters more floats higher, and what was put somewhere stays there', () => {
    const tasks = many(5, () => 3).map((t, i) => ({ ...t, matters: i === 3, lift: i === 1 ? 0.02 : null })), at = layBubbles(tasks, F), y = (i: number) => at.spots.find((s) => s.task.id === `b${i}`).y;
    for (const i of [0, 1, 2, 4]) expect(y(3)).toBeLessThan(y(i));
    for (const i of [0, 2, 3, 4]) expect(y(1)).toBeGreaterThan(y(i));
  });
  it('a very full week says how many are left', () => { const at = layBubbles(many(90, () => 0), F); expect(at.hidden).toBeGreaterThan(0); expect(at.spots.length).toBeGreaterThan(6); });
  it('atoms and days hold together, empty or full', () => {
    for (const n of [0, 1, 40]) {
      const tasks = mixed(n), days = layDays(tasks, F);
      expect(days.rows).toHaveLength(7);
      expect(days.spots.length + days.hidden).toBe(n);
    }
    expect(layOneAtom(mixed(1)[0], 'garden', F).touches.length).toBeGreaterThan(0);
  });
});

it('letting go of a bubble changes its day, its height, or nothing', () => {
  const F = frameOf(1280, 800, true, false), at = layBubbles(mixed(8), F), week = at.spots.find((s) => s.task.level === 1), col = (i: number, f = 0.5) => at.cols[i].x0 + (at.cols[i].x1 - at.cols[i].x0) * f;
  const drop = (x: number, y = week.y) => dropAt(x, y, { x: x - week.x, y: y - week.y }, at, week);
  expect(drop(col(0, 0.2))).toEqual({ day: 0 });
  expect(drop(col(0, 0.8))).toEqual({ day: 1 });
  expect(drop(col(2))).toEqual({ day: 12 });
  expect(drop(col(3))).toEqual({ day: null });
  expect(drop(week.x + 12, week.y + 9)).toEqual({});
  expect(drop(week.x, at.top).lift).toBe(1);
  expect(drop(week.x, at.floor)).toEqual({ lift: 0 });
});
