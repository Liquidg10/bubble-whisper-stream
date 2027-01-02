import { describe, expect, it } from 'vitest';
import { readGarden } from '../model';
import { afterActing, peek, soonFor, understandHere, type Scene } from '../talk';
import type { Bubble } from '@/types/bubble';

const now = new Date(2026, 11, 30, 12);
const task = (id: string, content: string, day: number | null): Bubble => ({ id, type: 'Task', content, createdAt: 1, updatedAt: 1, x: 0, y: 0, size: 0.5, tags: [], completed: false, metadata: { canonicalTask: { schemaVersion: 1, type: 'task', completed: false, actionability: 'actionable', ...(day != null && { due: new Date(2026, 11, 30 + day, 12).getTime() }) } } } as unknown as Bubble);
const bubbles = [task('dentist', 'Call the dentist', 0), task('invoice', 'Send the invoice', 0), task('form', 'Sign the trip form', 1), task('brakes', 'Get the brakes fixed', 2), task('garage', 'Sort the garage', null)];
const scene = (more: Partial<Scene> = {}, without: string[] = []): Scene => ({ tasks: readGarden(bubbles.filter((b) => !without.includes(b.id)), now), now, last: null, center: null, looking: 'atoms', ...more });
const ops = (said: string, c = scene()) => understandHere(said, c)?.ops;

describe('everyday words act before the sentence is over', () => {
  it.each(['cross off the dentist', 'the dentist is done', 'cross the dentist off my list', 'scratch the dentist', 'take the dentist off the list', 'strike off the dentist', 'check the dentist off'])('%s', (said) => {
    expect(ops(said)).toEqual([{ op: 'done', id: 'dentist' }]); expect(soonFor(said, scene(), false)).toBeLessThan(300);
  });
  it.each(['show me the list', 'pull up the brakes', 'pull up the atoms', 'go to bubbles', 'undo that', 'make it evening', 'scroll down', 'something else', 'what’s next'])('%s', (said) => { expect(soonFor(said, scene(), false)).toBeLessThan(300); });
  it.each(['cross off the', 'show me', 'pull up', 'move the brakes to', 'go to the', 'cross off the dentist and', 'mark the invoice as'])('%s waits, since it hangs', (said) => { expect(soonFor(said, scene(), false)).toBeNull(); });
  it.each(['delete the garage', 'that’s all', 'stop', 'remind me to call Sam tomorrow', 'I need milk'])('%s waits for the end of the sentence', (said) => { expect(soonFor(said, scene(), false)).toBeNull(); });
  it('gives a day a little longer, since more may follow', () => { expect(soonFor('move the brakes to Monday', scene(), false)).toBe(520); expect(soonFor('move the brakes to Monday', scene(), true)).toBeLessThan(100); });
});

describe('the rest of the sentence', () => {
  const was = scene(), after = scene({ last: 'dentist', lastOp: { op: 'done', id: 'dentist' } }, ['dentist']);
  const then = (acted: string, full: string, a = was, b = after) => afterActing(acted, full, a, b);
  it.each(['cross off the dentist', 'Cross off the dentist.', 'cross off the dentist please', 'cross off the dentist, thanks'])('“%s” is the same thing, done once', (full) => { expect(then('cross off the dentist', full)).toEqual({ how: 'same' }); });
  it('a second request after it is its own', () => {
    expect(then('cross off the dentist', 'cross off the dentist and move the brakes to Monday')).toEqual({ how: 'more', said: 'and move the brakes to Monday' });
    expect(then('cross off the dentist', 'cross off the dentist show me the list')).toEqual({ how: 'more', said: 'show me the list' });
    expect(then('cross off the dentist', 'cross off the dentist and the invoice')).toEqual({ how: 'more', said: 'and the invoice' });
  });
  it('words that change what was meant take its place', () => {
    const moved = scene({ last: 'brakes' });
    expect(then('move the brakes to Monday', 'move the brakes to Monday at 3', was, moved)).toEqual({ how: 'instead', said: 'move the brakes to Monday at 3' });
    expect(then('cross off the invoice', 'cross off the dentist', was, was)).toEqual({ how: 'instead', said: 'cross off the dentist' });
  });
  it('a smaller correction by the recognizer changes nothing', () => { expect(then('cross off the dentist', 'cross of the dentist')).toEqual({ how: 'same' }); });
  it('“and the invoice” means the same again, and only for a name that fits', () => {
    expect(ops('and the invoice', after)).toEqual([{ op: 'done', id: 'invoice' }]); expect(ops('the invoice too', after)).toEqual([{ op: 'done', id: 'invoice' }]);
    expect(ops('invoice', after)).toEqual([{ op: 'read', id: 'invoice' }]);
    expect(ops('and a sandwich', after)).toBeUndefined(); expect(ops('and the invoice', scene())).toBeUndefined(); expect(ops('and the invoice for the new client', after)).toBeUndefined();
    expect(ops('the form as well', scene({ lastOp: { op: 'move', id: 'brakes', day: 5 } }))).toEqual([{ op: 'move', id: 'form', day: 5 }]);
  });
  it('several at once still come in one go', () => { expect(ops('cross off the dentist and the invoice and move the brakes to Friday')).toEqual([{ op: 'done', id: 'dentist' }, { op: 'done', id: 'invoice' }, { op: 'move', id: 'brakes', day: 2 }]); });
});

describe('moving around', () => {
  it('goes back to where they were, and undoes when there is nowhere to go', () => {
    expect(ops('go back', scene({ back: true }))).toEqual([{ op: 'back' }]); expect(ops('go back')).toEqual([{ op: 'undo' }]); expect(ops('undo that', scene({ back: true }))).toEqual([{ op: 'undo' }]);
  });
  it('closes what is open before it stops listening', () => { expect(ops('close it', scene({ opened: true }))).toEqual([{ op: 'put-away' }]); expect(understandHere('close', scene())?.end).toBe(true); });
  it.each([['scroll down', 'down'], ['scroll up a bit', 'up'], ['go to the top', 'top'], ['scroll to the bottom', 'bottom'], ['show me more', 'down'], ['what else', 'down']])('%s', (said, to) => { expect(ops(said)).toEqual([{ op: 'scroll', to }]); });
  it('says what Enter will do', () => {
    expect(peek('cross off dentist', scene())).toBe('Cross off “Call the dentist”'); expect(peek('pull up the brakes', scene())).toBe('Pull up “Get the brakes fixed”'); expect(peek('show money', scene())).toBe('Show Money');
    expect(peek('list', scene())).toBe('Go to the list'); expect(peek('invoice', scene())).toBe('Pull up “Send the invoice”'); expect(soonFor('the invoice', scene(), false)).toBeNull(); expect(peek('buy milk', scene())).toBeNull();
  });
});
