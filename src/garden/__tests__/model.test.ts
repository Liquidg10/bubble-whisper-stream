import { describe, expect, it } from 'vitest';
import type { Bubble } from '@/types/bubble';
import { belongsInGarden, changeBubble, firstStep, inOrder, isPersonal, isStarted, newBubble, readFinished, readGarden, whyHere, readGardenTask, touchBubble, tieBubbles, untieBubble, weightOf } from '../model';

const now = new Date(2026, 11, 30, 10, 0), DAY = 864e5;
const old = (over: Partial<Bubble> = {}): Bubble => ({ id: 'a', type: 'Task', content: 'Send tax papers', createdAt: 1, updatedAt: 1, x: 100, y: 50, size: 0.5, tags: [], ...over } as Bubble);
const due = (days: number) => ({ canonicalTask: { schemaVersion: 1, type: 'task', completed: false, due: now.getTime() + days * DAY } }) as unknown as Bubble['metadata'];
const read = (b: Bubble) => readGardenTask(b, now);

describe('tasks saved before the garden', () => {
  it('reads the old day tags', () => { expect(read(old({ tags: [{ id: 't', name: 'today', emoji: '' }] })).level).toBe(0); expect(read(old({ tags: [{ id: 't', name: 'Week', emoji: '' }] })).level).toBe(1); });
  it('leaves out moods, memories and finished things', () => { expect([old({ type: 'Mood' }), old({ type: 'Memory' }), old({ completed: true }), old()].map(belongsInGarden)).toEqual([false, false, false, true]); });
  it('lets a long overdue task rest instead of piling onto today', () => { expect(read(old({ metadata: due(-3) })).level).toBe(0); expect(read(old({ metadata: due(-60) }))).toMatchObject({ level: 3, day: null }); });
  it('keeps everything else in the bubble when one thing changes', () => {
    const bubble = old({ type: 'Thought', content: 'Podcast intro\nsecond line stays', metadata: { custom: { keep: 'me' } } as unknown as Bubble['metadata'] });
    const next = changeBubble(bubble, { day: 0 }, now);
    expect(next).toMatchObject({ id: 'a', type: 'Thought', x: 100, y: 50, size: 0.5, metadata: { custom: { keep: 'me' } } });
    expect(next.content).toBe(bubble.content);
    expect(next.updatedAt).toBeGreaterThan(1);
  });
});

describe('changing a task', () => {
  const fresh = newBubble({ title: 'Fix the tap', day: 2, time: '16:00', minutes: 30, areas: ['home'], steps: ['Buy a washer', 'Swap it'] }, now);
  it('comes back the way it was made', () => { expect(read(fresh)).toMatchObject({ title: 'Fix the tap', day: 2, time: '16:00', level: 1, minutes: 30, touches: [{ area: 'home', sure: true }], steps: [{ title: 'Buy a washer', done: false }, { title: 'Swap it' }] }); });
  it.each([[0, 0], [6, 1], [7, 2], [null, 3]])('day %s sits at height %s', (day, level) => { expect(read(changeBubble(fresh, { day }, now))).toMatchObject({ day, level }); });
  it('forgets the clock time with the date', () => { expect(read(changeBubble(fresh, { day: null }, now)).time).toBeNull(); });
  it('done and not done', () => { const done = changeBubble(fresh, { done: true }, now); expect(belongsInGarden(done)).toBe(false); expect(belongsInGarden(changeBubble(done, { done: false }, now))).toBe(true); });
  it('what matters shows in the matrix too', () => { const b = changeBubble(fresh, { matters: true, soon: true }, now); expect(read(b).matters).toBe(true); expect(b.metadata?.canonicalTask?.view?.matrix).toMatchObject({ importance: 3, urgency: 3, quadrant: 1 }); });
});

describe('pins, reasons and finished things', () => {
  const later = newBubble({ title: 'Cancel the gym', day: 9 }, now), soon = newBubble({ title: 'Call the dentist', day: 0, time: '15:00' }, now);
  it('a pin comes first and keeps the date', () => {
    const [first] = readGarden([soon, changeBubble(later, { pin: true }, now)], now);
    expect(first).toMatchObject({ title: 'Cancel the gym', pinned: true, day: 9, level: 2 });
    expect(weightOf(first)).toBe(1);
    expect(whyHere(first, now)).toMatch(/^You pinned it to the top\. It’s for /);
  });
  it('says why, and the reason moves with the day', () => {
    expect(whyHere(read(soon), now)).toBe('At the top because it’s for today at 3 PM.');
    expect(whyHere(read(changeBubble(soon, { day: 2 }, now)), now)).toBe('It’s for Friday. It rises as the day gets closer.');
    expect(whyHere(read(changeBubble(soon, { day: null }, now)), now)).toMatch(/^No date/);
  });
  it('today comes before a day that went by', () => { expect(readGarden([old({ metadata: due(-3) }), soon], now)[0].title).toBe('Call the dentist'); });
  it('finished things can be seen for a week, however they were finished', () => {
    const here = changeBubble(soon, { done: true }, now), board = { ...later, completed: true, updatedAt: now.getTime() - DAY }, ago = old({ completed: true, updatedAt: now.getTime() - 9 * DAY });
    expect(readFinished([here, board, ago], now).map((d) => d.title)).toEqual(['Call the dentist', 'Cancel the gym']);
  });
  it('offers a first step only when it has a real one', () => { expect(firstStep(old({ content: 'Tidy the garage' }))).toBe('Choose one small surface or area to start with'); expect(firstStep(old({ content: 'Fix the tap' }))).toBeNull(); });
});

describe('the order someone goes down', () => {
  const make = (title: string, day: number | null, how: Parameters<typeof changeBubble>[1] = {}) => changeBubble(newBubble({ title, day }, now), how, now);
  it('is this week, then what is under way, then the rest, and nothing is called Today', () => {
    const tasks = readGarden([make('Later thing', 20), make('Someday', null), make('Under way', 12, { working: true }), make('For today', 0), make('Friday thing', 2), make('Held', 30, { pin: true })], now);
    expect(inOrder(tasks).map((s) => [s.name, s.tasks.map((t) => t.title)])).toEqual([['Pinned', ['Held']], ['This week', ['For today', 'Friday thing']], ['Working on now', ['Under way']], ['Later', ['Later thing']], ['No date', ['Someday']]]);
  });
  it('setting something aside wins over its ticked steps', () => {
    const b = make('Taxes', 2, { steps: [{ id: '1', title: 'a', done: true }, { id: '2', title: 'b', done: false }] });
    expect(isStarted(read(b))).toBe(true);
    expect(isStarted(read(changeBubble(b, { working: false }, now)))).toBe(false);
  });
  it('a new name keeps the notes, and notes can be changed on their own', () => {
    const b = old({ content: 'Call Sam\nabout the car', caption: 'He is in after two' });
    expect(read(b).notes).toBe('about the car\n\nHe is in after two');
    expect(read(changeBubble(b, { title: 'Ring Sam' }, now))).toMatchObject({ title: 'Ring Sam', notes: 'about the car\n\nHe is in after two' });
    expect(read(changeBubble(b, { notes: 'Just the car' }, now))).toMatchObject({ title: 'Call Sam', notes: 'Just the car' });
  });
  it('their own life is told apart from work and money', () => { expect(['Buy groceries', 'Send the invoice to the client'].map((title) => isPersonal(read(make(title, 1))))).toEqual([true, false]); });
});

describe('parts of life', () => {
  const plumber = old({ content: 'Call the plumber about the leak' });
  it('a guess stays a guess until the person says so', () => {
    expect(read(plumber).touches).toMatchObject([{ area: 'home', sure: false }]);
    expect(read(touchBubble(plumber, 'home', { on: true, why: 'No more dripping' })).touches).toMatchObject([{ area: 'home', sure: true, why: 'No more dripping' }]);
  });
  it('a refused guess does not come back', () => { expect(read(touchBubble(plumber, 'home', { on: false })).touches).toEqual([]); });
  it('can take from a part of life instead', () => { expect(read(touchBubble(plumber, 'money', { on: true, takes: true })).touches.find((t) => t.area === 'money')).toMatchObject({ takes: true, sure: true }); });
});

it('ties can be made once and undone', () => {
  const a = newBubble({ title: 'A', day: 0 }, now), b = newBubble({ title: 'B', day: 1 }, now), tied = tieBubbles(a, b, [a, b], 'Same trip');
  expect(tieBubbles(tied, b, [tied, b], 'again')).toBeNull();
  const [{ ties: [tie] }] = readGarden([tied, b], now);
  expect(readGarden([untieBubble(tied, tie.linkId), b], now)[0].ties).toEqual([]);
});

describe('a task somebody else has', () => {
  const theirs = newBubble({ title: 'Send the contract', day: 0, who: 'Dana', notes: 'From the launch check-in' }, now), mine = newBubble({ title: 'Water the plants', day: 5 }, now);
  it('keeps the name and where it came from', () => { expect(read(theirs)).toMatchObject({ who: 'Dana', unsorted: false }); expect(JSON.stringify(theirs)).toContain('From the launch check-in'); expect(whyHere(read(theirs), now)).toContain('Dana has this one'); });
  it('waits after everything of yours, in its own part of the list', () => { const all = readGarden([theirs, mine], now); expect(all.map((t) => t.title)).toEqual(['Water the plants', 'Send the contract']); expect(inOrder(all).at(-1).tasks.map((t) => t.who)).toEqual(['Dana']); });
  it('comes back to you when you take it', () => { expect(read(changeBubble(theirs, { who: null }, now)).who).toBeNull(); expect(read(mine).who).toBeNull(); });
});
