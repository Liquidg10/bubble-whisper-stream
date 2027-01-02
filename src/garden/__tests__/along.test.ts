import { describe, expect, it } from 'vitest';
import { changeBubble, isStarted, movedLately, newBubble, newStep, readGarden, readGardenTask, sayAlong, sayTrail, weightOf, whyFloats, type GardenTask } from '../model';
import { soonFor, understandHere, type Op, type Scene } from '../talk';

const now = new Date(2026, 11, 30, 10, 0), DAY = 864e5, on = (d: number) => new Date(now.getTime() + d * DAY);
const make = (title: string, steps: string[] = []) => newBubble({ title, day: 3, steps }, now), read = (b: ReturnType<typeof make>, when = now) => readGardenTask(b, when);

describe('how far along', () => {
  it('follows the steps', () => {
    let b = make('Write the pitch', ['One', 'Two', 'Three', 'Four']);
    expect(read(b).along).toBe(0);
    b = changeBubble(b, { steps: read(b).steps.map((s, i) => ({ ...s, done: i < 1 })) }, on(0));
    b = changeBubble(b, { steps: read(b).steps.map((s, i) => ({ ...s, done: i < 2 })) }, on(1));
    expect(read(b)).toMatchObject({ along: 0.5, trail: [{ to: 0.25 }, { to: 0.5 }] });
    expect(sayAlong(read(b))).toBe('2 of 4 steps done');
    expect(sayTrail(read(b), on(1))).toBe('Started yesterday and halfway today.');
  });
  it('takes the person’s word until the next step is ticked', () => {
    let b = changeBubble(make('Write the pitch', ['One', 'Two', 'Three']), { along: 0.85 }, now);
    expect(sayAlong(read(b))).toBe('Nearly there');
    expect(isStarted(read(b))).toBe(true);
    b = changeBubble(b, { steps: read(b).steps.map((s, i) => ({ ...s, done: i < 1 })) }, now);
    expect(read(b).along).toBeCloseTo(1 / 3);
  });
  it('keeps how far it got when it is set aside', () => {
    const b = changeBubble(changeBubble(make('Paint the hall'), { working: true }, now), { working: false }, now);
    expect(read(b)).toMatchObject({ along: 0.2, trail: [{ to: 0.2 }] });
    expect(isStarted(read(b))).toBe(false);
  });
  it('shows what moved this week, from where it was', () => {
    const old = changeBubble(make('Old one'), { along: 0.2 }, on(-12)), on2 = changeBubble(old, { along: 0.5 }, on(-1)), still = changeBubble(make('Still'), { along: 0.5 }, on(-20));
    const tasks = readGarden([on2, still, make('New')], now);
    expect(movedLately(tasks, now)).toMatchObject([{ from: 0.2, task: { title: 'Old one' } }]);
  });
  it('adds up the minutes and survives odd records', () => {
    const b = changeBubble(changeBubble(make('Paint'), { worked: 25 }, now), { worked: 10 }, now);
    expect(read(b).spent).toBe(35);
    expect(read({ ...b, metadata: { ...b.metadata, focusSession: { actualMin: 'x' }, garden: { trail: [null, { at: 'x' }], along: 'far', lift: NaN } } as never })).toMatchObject({ spent: 0, along: 0, trail: [], lift: null });
  });
});

describe('how high it floats', () => {
  it('goes by what the person said, then by what it feeds', () => {
    const plain = read(make('Water the plants')), red = read(changeBubble(make('Fix the brakes'), { matters: true }, now)), put = read(changeBubble(make('Put'), { lift: 0.9 }, now)), pin = read(changeBubble(make('Pin'), { pin: true }, now));
    expect([plain, red, put, pin].map(weightOf)).toEqual([...[plain, red, put, pin].map(weightOf)].sort((a, b) => a - b));
    expect(whyFloats(red, now)).toBe('It floats high because you said it needs more attention. It’s for Saturday.');
    expect(whyFloats(put, now)).toMatch(/^You put it at this height/);
  });
  it('a new answer about attention lets go of an old height', () => expect(read(changeBubble(changeBubble(make('A'), { lift: 0.1 }, now), { matters: true }, now)).lift).toBeNull());
});

describe('said out loud', () => {
  const tasks = readGarden([make('Write the pitch'), make('Call the dentist'), make('Sort the garage')].map((b, i) => ({ ...b, id: 'pdg'[i] })), now);
  const scene = (o: Partial<Scene> = {}): Scene => ({ tasks: tasks as GardenTask[], now, last: null, center: null, looking: 'bubbles', ...o }), ops = (s: string, o?: Partial<Scene>) => understandHere(s, scene(o))?.ops ?? [];
  it.each<[string, Op]>([
    ['I’m halfway through the pitch', { op: 'along', id: 'p', to: 0.5 }], ['the garage is half done', { op: 'along', id: 'g', to: 0.5 }], ['I’m almost done with the pitch', { op: 'along', id: 'p', to: 0.85 }],
    ['the garage is nearly there', { op: 'along', id: 'g', to: 0.85 }], ['I started the garage', { op: 'along', id: 'g', to: 0.2 }], ['the pitch is at 70 percent', { op: 'along', id: 'p', to: 0.7 }], ['I haven’t started the pitch yet', { op: 'along', id: 'p', to: 0 }],
    ['work on the pitch for 25 minutes', { op: 'timer', how: 'work', id: 'p', minutes: 25 }], ['give me ten minutes on the garage', { op: 'timer', how: 'work', id: 'g', minutes: 10 }], ['start a 15 minute timer for the dentist', { op: 'timer', how: 'work', id: 'd', minutes: 15 }],
    ['start a timer for twenty minutes', { op: 'timer', how: 'work', minutes: 20 }], ['start the timer', { op: 'timer', how: 'work', minutes: undefined }], ['take a break', { op: 'timer', how: 'rest', minutes: undefined }], ['I need a ten minute break', { op: 'timer', how: 'rest', minutes: 10 }],
    ['pause the timer', { op: 'timer', how: 'hold' }], ['stop the timer', { op: 'timer', how: 'stop' }], ['how long is left', { op: 'timer', how: 'left' }], ['how much time do I have left', { op: 'timer', how: 'left' }],
  ])('%s', (said, op) => expect(ops(said)).toEqual([op]));
  it('means the timer by "keep going" only when there is one', () => { expect(ops('keep going', { timer: 'held' })).toEqual([{ op: 'timer', how: 'go' }]); expect(ops('keep going')).toEqual([{ op: 'scroll', to: 'down' }]); });
  it('leaves other words alone', () => {
    expect(ops('the pitch is done')).toEqual([{ op: 'done', id: 'p' }]);
    expect(ops('start the pitch')).toEqual([{ op: 'start', id: 'p' }]);
    expect(ops('pause the garage')).toEqual([{ op: 'working', id: 'g', yes: false }]);
    expect(ops('move the pitch to Friday')[0]).toMatchObject({ op: 'move' });
  });
  it('waits a moment in case a length is coming', () => { expect(soonFor('start a timer', scene(), false)).toBe(520); expect(soonFor('I’m halfway through the pitch', scene(), false)).toBe(260); });
});
