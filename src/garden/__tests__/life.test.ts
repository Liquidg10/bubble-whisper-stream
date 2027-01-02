import { describe, expect, it } from 'vitest';
import { AROUND, atomSize, seatOf } from '../atoms';
import { AREA_IDS } from '../areas';
import { frameOf, layLife } from '../layout';
import { changeBubble, newBubble, readFinished } from '../model';

const now = new Date(2026, 11, 30, 10, 0);

describe('the atoms', () => {
  it('has a place for every part of life', () => { expect([...AROUND].sort()).toEqual([...AREA_IDS].sort()); });
  it.each([[360, 640], [390, 780], [820, 1180], [1024, 768], [1280, 720], [1920, 1080], [2560, 1080]])('fits at %i by %i, with no atom on another and none on the list', (W, H) => {
    for (const lines of [0, 1, 5, 30]) {
      const at = layLife(frameOf(W, H, false, false), lines), all = (['middle', ...AROUND] as const).map((a) => ({ a, p: seatOf(a, at), d: atomSize(a, at.z) }));
      for (const { p, d } of all) {
        expect(p[0] - d / 2).toBeGreaterThanOrEqual(at.down ? 0 : at.list.left + at.list.width); expect(p[0] + d / 2).toBeLessThanOrEqual(W);
        expect(p[1] - d / 2).toBeGreaterThanOrEqual(56); expect(p[1] + d / 2).toBeLessThanOrEqual(at.foot);
      }
      all.forEach((x, i) => all.slice(i + 1).forEach((y) => expect(Math.hypot(x.p[0] - y.p[0], x.p[1] - y.p[1])).toBeGreaterThan((x.d + y.d) / 2)));
      expect(at.most).toBeGreaterThanOrEqual(2);
    }
  });
});

it('remembers which parts of life a finished task fed', () => {
  const made = newBubble({ title: 'Send the invoice', day: 0, areas: ['work', 'money'] }, now), theirs = newBubble({ title: 'Send the contract', day: 0, who: 'Dana' }, now);
  const done = readFinished([changeBubble(made, { done: true }, now), changeBubble(theirs, { done: true }, now)], now);
  expect(done.find((f) => f.title === 'Send the invoice')).toMatchObject({ areas: ['work', 'money'], who: null });
  expect(done.find((f) => f.title === 'Send the contract').who).toBe('Dana');
  expect(Object.keys(done[0])).not.toContain('bubble');
});
