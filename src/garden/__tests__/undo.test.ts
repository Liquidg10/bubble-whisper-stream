import { beforeEach, describe, expect, it } from 'vitest';
import type { Bubble } from '@/types/bubble';
import { readSteps, saveSteps, untouched, withStep, type Step } from '../undo';
import { daysAway } from '../useReturn';

const bubble = (id: string, updatedAt: number) => ({ id, updatedAt, content: id } as Bubble);
const step = (id: string, at = Date.now()): Step => ({ at, words: id, before: [[id, bubble(id, 1)]], after: [[id, 2]] });
beforeEach(() => localStorage.clear());

describe('undo that outlives a reload', () => {
  it('comes back newest last, and forgets after a week', () => {
    saveSteps([step('old', Date.now() - 8 * 864e5), step('a'), step('b')]);
    expect(readSteps().map((s) => s.words)).toEqual(['a', 'b']);
  });
  it('knows when something else changed the task since', () => {
    expect(untouched(step('a'), [bubble('a', 2)])).toBe(true);
    expect(untouched(step('a'), [bubble('a', 3)])).toBe(false);
    expect(untouched({ ...step('a'), after: [['a', null]] }, [])).toBe(true);
  });
  it('keeps twenty, and survives junk', () => {
    expect(Array.from({ length: 30 }, (_, i) => step(`${i}`)).reduce<Step[]>(withStep, [])).toHaveLength(20);
    localStorage.setItem('mind-manual.garden.undo', '{"nope');
    expect(readSteps()).toEqual([]);
  });
});

it('a return is counted in days, and a first visit is not one', () => {
  const now = new Date(2026, 11, 30, 10, 0);
  expect(daysAway(now)).toBe(0);
  localStorage.setItem('mind-manual.garden.seen', '2026-12-26');
  expect(daysAway(now)).toBe(4);
  expect(daysAway(new Date(2026, 11, 28, 1, 0))).toBe(1);
});
