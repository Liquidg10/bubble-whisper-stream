import { inOrder } from '../model';
import { describe, expect, it } from 'vitest';
import { newBubble, readGarden, tieBubbles, type NewTask } from '../model';
import { addedHere, checkAnswer, helperPrompt, pickDay, severalHere, understandHere, type Scene } from '../talk';
import { lifeDay } from '../thinking';

const now = new Date(2026, 11, 30, 10, 0); // Wednesday
const make = (id: string, from: NewTask) => ({ ...newBubble(from, now), id });
const BUBBLES = [
  make('dentist', { title: 'Call the dentist', day: 0 }), make('invoice', { title: 'Send the invoice', day: 0, areas: ['work', 'money'] }), make('dinner', { title: 'Get food for dinner', day: 0 }),
  make('form', { title: 'Sign the trip form', day: 1 }), make('brakes', { title: 'Get the brakes fixed', day: 2, steps: ['Call the garage'] }), make('walk', { title: 'Walk with Sam', day: 3 }),
  make('deck', { title: 'Finish the pitch', day: 4 }), make('tap', { title: 'Fix the leaky tap', day: 6 }), make('gym', { title: 'Cancel the gym', day: 9 }),
  make('mom', { title: 'Plan Mom’s birthday', day: 12 }), make('flights', { title: 'Book summer flights', day: 26 }), make('garage', { title: 'Sort the garage', day: null }),
];
const scene: Scene = { tasks: readGarden(BUBBLES, now), now, last: null, center: null, looking: 'bubbles' };
const today = lifeDay(now).getDay(), fri = ((5 - today + 7) % 7) || 7, mon = ((1 - today + 7) % 7) || 7;
const nick = (id: string) => `t${scene.tasks.findIndex((t) => t.id === id) + 1}`;

type Case = [said: string, op: string | null, id?: string, day?: number | null];
const CASES: Case[] = [
  ["what's next",'home'],["What should I do first?",'home'],["I'm overwhelmed",'home'],
  ["What do I have today?",'show'],["what's happening this week",'show'],["what's on tomorrow",'show'],
  ["move the brakes to Friday",'move','brakes',fri],["Push the dentist until tomorrow.",'move','dentist',1],["the pitch can wait until Monday",'move','deck',mon],["the garage can wait",'move','garage',null],["Mom's birthday can wait",'move','mom',null],["the leaky tap can wait",'move','tap',8],["bring the gym up to today",'move','gym',0],["put the flights on no date",'move','flights',null],
  ["I finished the invoice",'done','invoice'],["the trip form is done",'done','form'],["I'm done with the pitch",'done','deck'],["just did the dentist",'done','dentist'],["mark dinner as done",'done','dinner'],["Send the invoice is done",'done','invoice'],
  ["start the invoice",'start','invoice'],["let's start the pitch",'start','deck'],
  ["what does the brakes affect",'atom','brakes'],["why should I cancel the gym",'atom','gym'],
  ["show me family stuff",'show'],["show me atoms",'show'],["go home",'show'],["show me the list",'show'],["take me to bubbles",'show'],["open the brakes",'open','brakes'],
  ["make it evening",'set'],["go dark",'set'],["switch to cut paper",'set'],["show me the tide pool",'set'],["stop moving",'set'],
  ["the pitch really matters",'matters','deck'],["delete the gym",'remove','gym'],["undo",'undo'],["Undo that.",'undo'],["help me sort",'sort'],["that's all",'END'],["Okay, thanks",'END'],
  // these must NOT be taken as a plain request
  ["I need to call the plumber tomorrow",null],["buy milk",null],["show up early to the meeting",null],["I did a lot today and I'm tired",null],["get tickets for the show on Friday",null],["put up the shelf on Friday",null],["finish the taxes",null],["start running",null],["I had a dentist who was mean",null],["do the laundry on Friday",null],["change the oil on Friday",null],
  ['pin the brakes', 'pin', 'brakes'], ['keep the gym at the top', 'pin', 'gym'], ['unpin the brakes', 'pin', 'brakes'], ['why is the brakes at the top', 'show'], ['what did I finish this week', 'show'],
  ['Move “Get the brakes fixed” to next Monday', 'move', 'brakes'], ['Mark “Send the invoice” as done', 'done', 'invoice'],
];

describe('plain requests, worked out on the device', () => {
  it.each(CASES)('%s', (said, op, id, day) => {
    const plan = understandHere(said, scene), [first] = plan?.ops ?? [];
    expect(plan?.end ? 'END' : first?.op ?? null).toBe(op);
    if (id) expect(first).toMatchObject({ id });
    if (day !== undefined) expect(first).toMatchObject({ day });
  });
  it('knows what "it" is', () => { expect(understandHere('move it to tomorrow', { ...scene, last: 'gym' })?.ops).toEqual([{ op: 'move', id: 'gym', day: 1 }]); });
  it('adds clearly new things, and not a sigh', () => {
    expect(addedHere('remind me to call mom Sunday for 20 minutes', now)?.ops).toMatchObject([{ op: 'add', title: 'Call mom', minutes: 20 }]);
    expect(addedHere('I need to call the plumber tomorrow and I need to buy stamps', now)?.ops).toHaveLength(2);
    expect(addedHere('so tired today', now)).toBeNull();
  });
});

describe('going down the list', () => {
  const op = (said: string, c = scene) => understandHere(said, c)?.ops[0];
  it.each([
    ['the brakes need attention', 'matters', 'brakes', true], ['make the gym red', 'matters', 'gym', true], ['mark the brakes red', 'matters', 'brakes', true], ['flag the invoice', 'matters', 'invoice', true],
    ['take the red off the brakes', 'matters', 'brakes', false], ["the gym doesn't need attention", 'matters', 'gym', false],
    ["I'm working on the brakes", 'working', 'brakes', true], ['put the invoice aside', 'working', 'invoice', false], ["I'm done working on the brakes", 'working', 'brakes', false],
  ])('%s', (said, name, id, yes) => { expect(op(said)).toEqual({ op: name, id, yes }); });
  it.each(['pull up the brakes', 'let me see the brakes', 'let me read the brakes', 'throw up the brakes on the screen', 'put the brakes up on the screen', 'show me the notes on the brakes'])('%s', (said) => { expect(op(said)).toEqual({ op: 'read', id: 'brakes' }); });
  it('"let me see that shit" is the last thing talked about', () => { expect(op('let me see that shit', { ...scene, last: 'gym' })).toEqual({ op: 'read', id: 'gym' }); });
  it('never makes up an email', () => {
    for (const said of ['pull up the email from Kimberly', 'let me see my inbox', 'open that email']) expect(understandHere(said, scene)).toEqual({ say: 'I can’t see your email from here yet.', ops: [{ op: 'mail' }] });
  });
  it('"okay" puts a held-up thing away, and otherwise is not a request', () => {
    expect(op('got it', { ...scene, reading: true })).toEqual({ op: 'put-away' });
    expect(understandHere('okay', scene)).toBeNull();
  });
  it('numbers are the ones on the list', () => {
    const order = inOrder(scene.tasks).flatMap((s) => s.tasks);
    expect(op('finish number 2')).toEqual({ op: 'done', id: order[1].id });
    expect(op('blow up 1')).toEqual({ op: 'done', id: order[0].id });
    expect(op('let me see number three')).toEqual({ op: 'read', id: order[2].id });
    expect(op('finish number 40')).toBeUndefined();
  });
  it('sorts several things said in one breath, only when every part is clear', () => {
    expect(understandHere('I finished the invoice, move the gym to next Monday and the brakes need attention', scene)?.ops.map((o) => [o.op, (o as { id: string }).id])).toEqual([['done', 'invoice'], ['move', 'gym'], ['matters', 'brakes']]);
    expect(severalHere('I finished the invoice and the weather is weird', scene)).toBeNull();
    expect(severalHere('add milk and add bread', scene)).toBeNull();
  });
});

it('says the creatures are away while they are switched off', () => { for (const said of ['hide the creatures', 'bring back the little guys']) expect(understandHere(said, scene)).toEqual({ say: 'The creatures are away for now.', ops: [] }); });

describe('asking which day', () => {
  const friday = new Date(2027, 0, 1, 10, 0), c = { ...scene, now: friday };
  it('changes nothing until a day is picked', () => {
    const plan = understandHere('move the gym to friday', c);
    expect(plan?.ops).toEqual([]);
    expect(plan?.which).toMatchObject({ ask: 'Which Friday?', days: [{ name: 'Today, Jan 1', day: 0 }, { name: 'Friday, Jan 8', day: 7 }] });
    expect(plan.which.pick(7).ops).toEqual([{ op: 'move', id: 'gym', day: 7 }]);
  });
  it.each([['the first one', 0], ['today', 0], ['January 8', 7], ['the 8th', 7], ['the week after', 7], ['what is next', null]])('"%s"', (said, day) => { expect(pickDay(said, understandHere('move the gym to friday', c).which, friday)).toBe(day); });
  it('asks about only the unclear one in a list', () => {
    const plan = addedHere('Finish the print draft tomorrow at three; call the bank friday; and do something creative', friday);
    expect(plan?.which?.ask).toBe('Call the bank: which Friday?');
    const done = plan.which.pick(7);
    expect(done.ops).toMatchObject([{ title: 'Finish the print draft', day: 1, time: '15:00' }, { title: 'Call the bank', day: 7 }, { title: 'Do something creative', day: null }]);
    expect(done.say).toBe('Added three things. Finish the print draft, tomorrow at 3 PM. Call the bank, Fri, Jan 8. Do something creative.');
  });
});

describe('the AI helper', () => {
  const answer = (o: unknown) => checkAnswer(`Sure: ${JSON.stringify(o)}`, scene);
  it('is sent short names in place of real ids', () => {
    const prompt = helperPrompt('the car thing', scene, []);
    expect(prompt).toContain('"id":"t1"');
    expect(prompt).not.toContain('"id":"brakes"');
  });
  it('only changes tasks that exist, within sane limits', () => {
    const plan = answer({ say: 'x'.repeat(999), ops: [
      { op: 'move', id: 'nope', day: 2 }, { op: 'move', id: nick('gym'), day: '2' }, { op: 'move', id: nick('gym'), day: -4 }, { op: 'show', view: 'evil' }, { op: 'set', key: 'look' }, null, { op: 'remove', id: '__proto__' },
      { op: 'add', title: 'A', areas: ['__proto__', 'money', 'money', 'x'], day: 1e9, min: -5, touches: { money: 'ok', x: 1 }, links: [[nick('brakes'), 'a'], ['zz', 'b'], 7] },
    ] });
    expect(plan?.say).toHaveLength(200);
    expect(plan?.ops).toEqual([{ op: 'move', id: 'gym', day: 0 }, { op: 'add', title: 'A', day: 400, minutes: 5, areas: ['money'], touches: { money: 'ok' }, steps: [], ties: [{ id: 'brakes', why: 'a' }] }]);
  });
  it('never clears a pile on one sentence', () => { expect(answer({ say: 'All gone', ops: scene.tasks.map((t) => ({ op: 'remove', id: nick(t.id) })) })?.ops).toEqual([]); });
  it('ignores an answer it cannot read', () => { expect(checkAnswer('Sorry, I cannot', scene)).toBeNull(); expect(checkAnswer('{"say": "cut of', scene)).toBeNull(); });
  it('leaves calendar times to the calendar', () => {
    const [base] = BUBBLES, start = now.getTime(), meeting = { ...base, id: 'meet', content: 'Team standup', metadata: { ...base.metadata, calendar: { start, end: start + 36e5 } } };
    const c = { ...scene, tasks: readGarden([meeting], now) };
    expect(c.tasks[0].fixed).toBe(true);
    expect(checkAnswer('{"say":"Moved","ops":[{"op":"move","id":"t1","day":3}]}', c)).toMatchObject({ ops: [], say: expect.stringContaining('calendar') });
    expect(understandHere('move the standup to friday', c)?.ops).toEqual([]);
  });
});

it('ties read both ways', () => {
  const [a, b] = BUBBLES, tied = tieBubbles(a, b, BUBBLES, 'Same street'), tasks = readGarden([tied, b], now);
  expect(tasks.map((t) => t.ties[0]?.why)).toEqual(['Same street', 'Same street']);
});
