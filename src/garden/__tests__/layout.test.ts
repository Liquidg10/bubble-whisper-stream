import { describe, expect, it } from 'vitest';
import { dayAtHeight, frameOf, layAtoms, layBubbles, layDays, layOneAtom, type Spot } from '../layout';
import { newBubble, readGarden } from '../model';

const now = new Date(2026, 11, 30, 10, 0);
const many = (n: number, day: (i: number) => number | null) => readGarden(Array.from({ length: n }, (_, i) => ({ ...newBubble({ title: `Task ${i}`, day: day(i), minutes: [5, 30, 60, 200][i % 4], areas: i % 2 ? ['home'] : ['work', 'money'] }, now), id: `b${i}` })), now);
const mixed = (n: number) => many(n, (i) => [0, 3, 12, null][i % 4]);
const SCREENS = [['phone', 390, 780], ['small phone', 360, 640], ['tablet', 820, 1100], ['computer', 1280, 800], ['wide', 1920, 992]] as const;
const crowded = (spots: Spot[], F: { small: boolean }) => spots.flatMap((a, i) => spots.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.d + b.d) / 2 * (F.small ? 0.72 : 0.8)));

describe.each(SCREENS)('on a %s', (_, W, H) => {
  const F = frameOf(W, H, true, false);
  it.each([0, 1, 12, 60])('%s bubbles keep to the screen and to their height', (n) => {
    const at = layBubbles(mixed(n), F);
    expect(at.spots.length + at.hidden).toBe(n);
    for (const s of at.spots) { expect(s.x).toBeGreaterThan(0); expect(s.x).toBeLessThan(W); expect(s.y).toBeGreaterThan(0); expect(s.y).toBeLessThan(H); }
    const mean = [0, 1, 2].map((l) => at.spots.filter((s) => s.task.level === l).map((s) => s.y)).filter((a) => a.length).map((a) => a.reduce((x, y) => x + y) / a.length);
    expect([...mean].sort((a, b) => a - b)).toEqual(mean);
    expect(crowded(at.spots, F).length).toBeLessThanOrEqual(1);
  });
  it('a very full today never piles up', () => { const at = layBubbles(many(40, () => 0), F); expect(crowded(at.spots, F)).toHaveLength(0); expect(at.hidden).toBeGreaterThan(0); });
  it('atoms and days hold together, empty or full', () => {
    for (const n of [0, 1, 40]) {
      const tasks = mixed(n), atoms = layAtoms(tasks, 'garden', null, F), days = layDays(tasks, F);
      expect(atoms.spots.every((s) => Number.isFinite(s.x + s.y))).toBe(true);
      expect(days.rows).toHaveLength(7);
      expect(days.spots.length + days.hidden).toBe(n);
    }
    expect(layOneAtom(mixed(1)[0], 'garden', F).touches.length).toBeGreaterThan(0);
  });
});

it('letting go somewhere means a day', () => {
  const F = frameOf(1280, 800, true, false), tasks = mixed(8), at = layBubbles(tasks, F), week = tasks.find((t) => t.level === 1);
  expect(dayAtHeight(at.bands[0][0] + 5, at, week)).toBe(0);
  expect(dayAtHeight(at.bands[2][0] + 5, at, week)).toBe(12);
  expect(dayAtHeight(at.looseTop + 60, at, week)).toBeNull();
  expect(dayAtHeight(at.bands[0][0] + 5, at, tasks[0])).toBeUndefined();
});
