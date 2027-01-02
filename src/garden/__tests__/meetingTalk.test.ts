import { describe, expect, it } from 'vitest';
import { already, readyIn, seatsFor } from '../table';
import type { Frame } from '../layout';
import { readMeeting } from '../meeting';
import { newBubble, readGarden } from '../model';
import { understandHere, type Scene } from '../talk';
import type { Item } from '../useMeetings';

const now = new Date(2026, 11, 30, 10, 0);
const tasks = readGarden([newBubble({ title: 'Call the dentist', day: 0 }, now), newBubble({ title: 'Send the invoice', day: 1 }, now), newBubble({ title: 'Send the contract', day: 1, who: 'Dana' }, now)], now);
const scene: Scene = { tasks, now, last: null, center: null, looking: 'home' }, there: Scene = { ...scene, meeting: { people: ['Dana Reyes', 'Lee'] } };
const answer = (words: string, at = there) => understandHere(words, at)?.ops[0];

describe('talking through a meeting', () => {
  it.each(['yes', 'Yeah.', 'yep', 'keep it', 'sounds right', 'push it'])('“%s” is a yes', (w) => { expect(answer(w)).toEqual({ op: 'meet', answer: 'yes' }); });
  it.each(['no', 'nope', 'leave it out', 'skip', 'skip it', 'not that one'])('“%s” leaves it out', (w) => { expect(answer(w)).toEqual({ op: 'meet', answer: 'no' }); });
  it.each(["that's mine", 'mine', "I'll do it", 'yes, mine'])('“%s” is yours', (w) => { expect(answer(w)).toEqual({ op: 'meet', answer: 'yes', who: 'me' }); });
  it.each(["that's Lee's", 'give it to Lee', 'Lee', 'no, that one’s Lee’s', "it's for Lee"])('“%s” goes to Lee', (w) => { expect(answer(w)).toEqual({ op: 'meet', answer: 'yes', who: 'Lee' }); });
  it('knows a person by a first name', () => { expect(answer("that's Dana's")).toMatchObject({ who: 'Dana Reyes' }); });
  it.each(['yes to all', 'add them all', 'all of them'])('“%s” takes the rest', (w) => { expect(answer(w)).toEqual({ op: 'meet', answer: 'all' }); });
  it('hears none of it anywhere else', () => { expect([answer('yes', scene), answer('Lee', scene), answer('skip', scene)].every((o) => o?.op !== 'meet')).toBe(true); });
  it.each(['bring in a meeting', 'show me the meeting', 'go through my meeting notes', 'meeting assignments'])('“%s” opens the meeting', (w) => { expect(answer(w, scene)).toEqual({ op: 'meeting' }); });
  it('leaves a task about a meeting alone', () => { expect(answer('add plan the meeting', scene)?.op).not.toBe('meeting'); });
  it('never offers somebody else’s task as what’s next', () => { expect(understandHere("what's next", { ...scene, tasks: tasks.filter((t) => t.who) })?.say ?? '').not.toContain('contract'); });
});

describe('around the table', () => {
  const frame = (W: number, H: number) => ({ W, H, top: 70, floor: H - 90, small: W < 760 }) as Frame;
  it.each([[360, 640], [390, 780], [1280, 800], [1920, 1080]])('everyone fits at %i by %i without touching', (W, H) => {
    for (let n = 1; n <= (W < 760 ? 10 : 9); n++) {
      const { d, spots } = seatsFor(n, frame(W, H));
      spots.forEach(([x, y], i) => { expect(x - d / 2).toBeGreaterThanOrEqual(0); expect(x + d / 2).toBeLessThanOrEqual(W); spots.slice(i + 1).forEach(([a, b]) => expect(Math.hypot(a - x, b - y)).toBeGreaterThan(d)); });
    }
  });
  it('says so only when a task is plainly the same', () => { expect(already('Call the printer', tasks)).toBeNull(); expect(already('Send the invoice', tasks)?.title).toBe('Send the invoice'); });
  it('takes only clear lines with a yes to all', () => { const i = { id: '1', title: 'x', who: 'me' } as Item; expect(readyIn([i, { ...i, who: null }, { ...i, unclear: { ask: 'Which?', days: [] } }])).toEqual([i]); });
});

describe('sentences that start mid-thought', () => {
  it.each(['And Lee will fix the form.', 'Okay, so Lee can fix the form.', 'Then Lee should fix the form.', 'And then I asked, and Lee will fix the form.'])('“%s” is Lee’s', (w) => { expect(readMeeting(`Check-in\n\nDana: I'll send the contract.\nDana: ${w}`, { now }).items.at(-1)).toMatchObject({ who: 'Lee', title: 'Fix the form' }); });
  it('does not take the start of a sentence for a person', () => { expect(readMeeting("Check-in\n\nDana: Now we wait. Well, I'll call the printer.", { now }).items).toMatchObject([{ who: 'Dana', title: 'Call the printer' }]); });
});
