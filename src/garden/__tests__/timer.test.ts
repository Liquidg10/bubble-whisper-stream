import { beforeEach, describe, expect, it } from 'vitest';
import { beginRest, beginWork, carryOn, hold, leftOf, look, readTimer, restFor, ROUNDS, sayLeft, worked } from '../timer';

const MIN = 60_000, at = Date.UTC(2026, 11, 30, 20, 0), KEY = 'mind-manual.garden.timer';
beforeEach(() => localStorage.clear());

describe('work a while, then a break', () => {
  it('counts by the clock, so a sleeping laptop loses nothing', () => {
    const t = beginWork('a', 25, at, null);
    expect(sayLeft(t, at + 9.5 * MIN)).toBe('16 minutes left');
    expect(sayLeft(t, at + 24.2 * MIN)).toBe('Under a minute left');
    expect(worked(t, at + 9.5 * MIN)).toBe(9);
    expect(look(t, at + 24 * MIN)).toBe(t);
    expect(look(t, at + 40 * MIN)).toMatchObject({ over: true, left: 0, rounds: 1 });
  });
  it('holds and carries on where it was', () => {
    const held = hold(beginWork('a', 25, at, null), at + 10 * MIN);
    expect(leftOf(held, at + 300 * MIN)).toBe(15 * MIN);
    expect(carryOn(held, at + 300 * MIN).ends).toBe(at + 315 * MIN);
  });
  it('gives a longer break after enough stretches, then starts the count again', () => {
    let t = beginWork('a', 25, at, null);
    for (let i = 1; i <= ROUNDS; i++) { t = look(t, at + 25 * MIN); expect(restFor(t, 5)).toBe(i < ROUNDS ? 5 : 15); if (i < ROUNDS) t = beginWork('a', 25, at, beginRest(5, at, t)); }
    expect(beginRest(15, at, t).rounds).toBe(0);
  });
  it('comes back after a reload, and lets go of one left overnight or broken', () => {
    const t = beginWork('a', 25, at, null), save = (v: unknown) => localStorage.setItem(KEY, JSON.stringify(v));
    save(t);
    expect(readTimer(at + 5 * MIN)).toEqual(t);
    expect(readTimer(at + 60 * MIN)?.over).toBe(true);
    expect(readTimer(at + 12 * 60 * MIN)).toBeNull();
    for (const bad of ['x', {}, { ...t, minutes: 0 }, { ...t, kind: 'nap' }, { ...t, left: 'soon' }]) { save(bad); expect(readTimer(at)).toBeNull(); }
  });
});
