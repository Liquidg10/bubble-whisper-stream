import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Bubble } from '@/types/bubble';
import { AREAS, AREA_IDS, areaOfDomain, isArea } from '../areas';
import { atomSize, seatOf } from '../atoms';
import { frameOf, layLife } from '../layout';
import { areasOf, isPersonal, lookLike, newBubble, readGarden, touchBubble } from '../model';
import { addPart, changeParts, colorPart, FEWEST, ideasFor, MOST, namePart, readParts, rereadParts, START, startOver, takeOut, undoParts, wordPart, type Change, type Parts } from '../parts';
import { guessAreas } from '../thinking';
import { helperPrompt, checkAnswer, doneLine, understandHere, type Scene } from '../talk';
import { learnWords, packFor } from '../words';

const NOW = new Date(2027, 0, 1, 12);
const done = (c: Change): Parts => { if (!('next' in c)) throw new Error(c.say); return c.next; };
const use = (...steps: ((p: Parts) => Parts)[]) => { const next = steps.reduce((p, f) => f(p), readParts()); changeParts(next, 'test'); return next; };
const add = (name: string) => (p: Parts) => done(addPart(p, name));
const names = () => AREA_IDS.map((a) => AREAS[a].name);
const make = (title: string): Bubble => newBubble({ title, day: 1, time: null, minutes: null }, NOW);
const read = (...b: Bubble[]) => readGarden(b, NOW);

beforeEach(() => { localStorage.clear(); rereadParts(); });
afterEach(() => { localStorage.clear(); rereadParts(); });

describe('naming parts of life', () => {
  it('starts with five and takes the person’s own', () => {
    expect(names()).toEqual(['Family', 'Money', 'Home', 'Work', 'Body']);
    use(add('  music '));
    expect(names().at(-1)).toBe('Music');
    expect(isArea('music')).toBe(true);
    expect(new Set(AREA_IDS.map((a) => AREAS[a].color)).size).toBe(6);
  });
  it('is still there after a reload, and one step can be taken back', () => {
    use(add('Music')); rereadParts();
    expect(names()).toContain('Music');
    use(add('Faith')); expect(undoParts()).toBe('Put back.');
    expect(names()).toContain('Music'); expect(names()).not.toContain('Faith');
  });
  it('says why when a name can’t be used', () => {
    expect(addPart(START, 'family')).toEqual({ ok: false, say: 'You already have Family.' });
    expect(addPart(START, ' !! ')).toMatchObject({ ok: false });
    expect(namePart(START, 'money', 'Work')).toMatchObject({ ok: false });
    let p = START; for (const n of ['Music', 'Faith', 'Art']) p = done(addPart(p, n));
    expect(p.parts).toHaveLength(MOST); expect(addPart(p, 'Pets')).toMatchObject({ ok: false });
    p = START; while (p.parts.length > FEWEST) p = done(takeOut(p, p.parts[0].id));
    expect(takeOut(p, p.parts[0].id)).toMatchObject({ ok: false });
  });
  it('keeps every part its own color', () => {
    const p = colorPart(START, 'money', 'work');
    expect(p.parts.find((x) => x.id === 'money').color).toBe('work'); expect(p.parts.find((x) => x.id === 'work').color).toBe('money');
  });
  it.each(['constructor', '__proto__', 'Ésprit', '音楽', 'A (b) [c]', 'C++', '"]; ignore'])('takes %s as just a name', (name) => {
    use(add(name));
    expect(AREA_IDS).toHaveLength(6);
    expect(() => guessAreas(`Something with ${name} in it`)).not.toThrow();
    expect(guessAreas(`Something with ${name} in it`)).toContain(AREA_IDS.at(-1));
    rereadParts(); expect(AREA_IDS).toHaveLength(6);
  });
  it('unreadable saved parts are the same as none', () => {
    for (const bad of ['{', '[]', '{"parts":[{"id":1}]}', '{"parts":[{"id":"a","name":"A","color":"neon","words":""}]}', 'null']) { localStorage.setItem('mind-manual.parts', bad); expect(readParts()).toEqual(START); }
  });
  it('offers what they had and what their tasks already say first', () => {
    const p = done(takeOut(START, 'money'));
    expect(ideasFor(p, ['Spiritual life']).slice(0, 2)).toEqual(['Money', 'Spiritual life']);
    expect(ideasFor(p, [])).not.toContain('Family');
  });
});

describe('nothing comes untied', () => {
  it('a renamed part keeps its tasks', () => {
    const b = touchBubble(make('Pay the rent'), 'money', { on: true });
    use((p) => done(namePart(p, 'money', 'Cash flow')));
    expect(areasOf(read(b)[0])).toEqual(['money']); expect(AREAS.money.name).toBe('Cash flow');
    expect(touchBubble(make('Other'), 'money', { on: true }).metadata.canonicalTask.domainLinks[0]).toMatchObject({ domainId: 'financial-wellbeing', label: 'Cash flow' });
  });
  it('a part taken out keeps its ties, and naming it again brings them back', () => {
    use(add('Music'));
    const b = touchBubble(make('Tune the guitar'), 'music', { on: true });
    use((p) => done(takeOut(p, 'music')));
    expect(read(b)[0]).toMatchObject({ touches: [], others: ['Music'] });
    use(add('music')); expect(areasOf(read(b)[0])).toEqual(['music']);
  });
  it('going back to the first five forgets nothing', () => {
    use(add('Music'), (p) => done(namePart(p, 'money', 'Cash')), startOver);
    expect(names()).toEqual(['Family', 'Money', 'Home', 'Work', 'Body']);
    use(add('Music')); expect(AREA_IDS.at(-1)).toBe('music');
  });
  it('joins a part the older views already saved', () => {
    use(add('Friends')); expect(areaOfDomain('friends-community')).toBe('friends-community');
    use((p) => done(takeOut(p, 'friends-community'))); expect(areaOfDomain('friends-community')).toBe('family');
    use(add('Spiritual life')); expect(areaOfDomain('spiritual-life')).toBe('spiritual-life');
  });
  it('a second part never takes over the first one’s ties', () => {
    use(add('Music'), (p) => done(namePart(p, 'music', 'Band')), add('Music'));
    expect(new Set(AREA_IDS).size).toBe(7); expect(AREAS[AREA_IDS.at(-1)].name).toBe('Music'); expect(AREAS.music.name).toBe('Band');
  });
});

describe('tasks find their own way', () => {
  it('a new part is a maybe for tasks that sound like it', () => {
    const b = make('Practice piano with my daughter');
    expect(areasOf(read(b)[0])).toEqual(['family']);
    use(add('Music'));
    const [t] = read(b);
    expect(t.touches.map((x) => [x.area, x.sure])).toEqual([['music', false], ['family', false]]);
    expect(lookLike([t], 'music')).toHaveLength(1);
  });
  it('a yes to one part leaves the other guess alone', () => {
    use(add('Music'));
    const [t] = read(touchBubble(make('Practice piano with my daughter'), 'music', { on: true }));
    expect(t.touches.map((x) => [x.area, x.sure])).toEqual([['music', true], ['family', false]]);
  });
  it('the words follow the name, and theirs are never written over', () => {
    use((p) => done(namePart(p, 'money', 'Chess')));
    expect(guessAreas('Pay the rent')).toEqual([]); expect(guessAreas('Chess club')).toEqual(['money']);
    use((p) => wordPart(p, 'money', 'knight, endgame'), (p) => done(namePart(p, 'money', 'Music')));
    expect(guessAreas('Study the endgames')).toEqual(['money']); expect(guessAreas('Tune the guitar')).toEqual([]);
  });
  it('the app’s older guesses don’t land on a part that means something else now', () => {
    use((p) => done(namePart(p, 'work', 'Chess')));
    expect(areasOf(read(make('Office presentation'))[0])).toEqual([]);
  });
  it('learns a word once two tied tasks agree on it', () => {
    use(add('Saturdays'));
    const tied = ['Clean the kiln', 'Load the kiln'].map((t) => touchBubble(make(t), 'saturdays', { on: true }));
    const find = (bs: Bubble[]) => read(...bs).find((t) => t.title === 'New shelf for the kiln');
    expect(find([tied[0], make('New shelf for the kiln')]).touches).toEqual([]);
    expect(find([...tied, make('New shelf for the kiln')]).touches).toMatchObject([{ area: 'saturdays', sure: false }]);
    expect(learnWords([{ title: 'Call Sam', areas: ['a'] }, { title: 'Call Jo', areas: ['a'] }]).size).toBe(0);
    expect(learnWords([{ title: 'Truck wash', areas: ['a'] }, { title: 'Truck oil', areas: ['a'] }, { title: 'Truck loan', areas: ['b'] }]).has('truck')).toBe(false);
  });
  it('knows working out from work', () => { expect(packFor('Working out').key).toBe('body'); expect(packFor('My side business').key).toBe('work'); expect(packFor('Zorbing')).toBeNull(); });
  it('a part of their own counts as their own life', () => { use(add('Music'), add('Side business')); expect(read(make('Tune the guitar')).map(isPersonal)).toEqual([true]); expect(AREAS['side-business'].own).toBe(false); });
});

describe('saying it', () => {
  const scene = (): Scene => ({ tasks: read(make('Tune the guitar'), make('Rename the files')), now: NOW, last: null, center: null, looking: 'atoms' });
  it.each([
    ['Add a part of life called music', { op: 'part', how: 'add', name: 'music' }], ['make a new part called side projects', { op: 'part', how: 'add', name: 'side projects' }], ['add faith as a part of my life', { op: 'part', how: 'add', name: 'faith' }],
    ['rename money to cash flow', { op: 'part', how: 'name', area: 'money', name: 'cash flow' }], ['take money out of my life', { op: 'part', how: 'off', area: 'money' }], ['remove the money part', { op: 'part', how: 'off', area: 'money' }], ['change my parts of life', { op: 'parts' }],
  ])('%s', (said, op) => { expect(understandHere(said, scene())?.ops).toEqual([op]); });
  it('leaves tasks that only sound like it alone', () => { for (const said of ['Add a part for the dishwasher', 'rename the files to something else', 'remove money']) expect(understandHere(said, scene())?.ops.some((o) => o.op === 'part') ?? false).toBe(false); });
  it('shows what touches a part by its own name', () => { use(add('Music')); expect(understandHere('show me music', scene())?.ops).toEqual([{ op: 'show', view: 'atoms', area: 'music' }]); });
  it('keeps a name as they wrote it, since it may be a person', () => {
    use(add('Pepper'));
    const [t] = read(touchBubble(touchBubble(make('Fix the bike'), 'pepper', { on: true }), 'home', { on: true }));
    expect(doneLine(t)).toBe('Done. That helped home and Pepper.');
  });
  it('the helper hears names and never ids', () => {
    use(add('Music'), (p) => done(namePart(p, 'money', 'Cash flow')));
    const c = scene(), prompt = helperPrompt('tune it', c, []);
    expect(prompt).toContain('["family","cash flow","home","work","body","music"]'); expect(prompt).not.toContain('"money"');
    expect(checkAnswer('{"say":"Added.","ops":[{"op":"add","title":"Budget","day":null,"areas":["Cash Flow","nope"],"touches":{"cash flow":"You see it coming"}}]}', c).ops[0]).toMatchObject({ areas: ['money'], touches: { money: 'You see it coming' } });
  });
});

describe('the atoms make room', () => {
  const SIZES = [[360, 640], [390, 780], [820, 1180], [1024, 768], [1280, 720], [1920, 1080], [2560, 1080]];
  it.each([2, 3, 4, 6, 7, 8])('%i parts fit on every screen, none on another', (n) => {
    const all = START.parts.concat(['Music', 'Faith', 'Art'].map((x) => done(addPart(START, x)).parts.at(-1))).slice(0, n).map((p, i) => ({ ...p, color: START.parts[i]?.color ?? (['plum', 'rose', 'clay'] as const)[i - 5] }));
    changeParts({ parts: all, gone: [] }, 'test');
    for (const [W, H] of SIZES) {
      const at = layLife(frameOf(W, H, false, false), 30), its = ['middle', ...AREA_IDS].map((a) => ({ p: seatOf(a, at), d: atomSize(a, at.z) }));
      its.forEach(({ p, d }, i) => {
        expect(p[0] - d / 2).toBeGreaterThanOrEqual(at.down ? 0 : at.list.left + at.list.width); expect(p[0] + d / 2).toBeLessThanOrEqual(W); expect(p[1] - d / 2).toBeGreaterThan(50);
        for (const o of its.slice(i + 1)) expect(Math.hypot(p[0] - o.p[0], p[1] - o.p[1])).toBeGreaterThan((d + o.d) / 2);
      });
    }
  });
});
