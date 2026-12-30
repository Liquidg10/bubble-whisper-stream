import { describe, expect, it } from 'vitest';
import { readThought, splitDump, type Thought } from '../thinking';

const now = new Date(2026, 11, 25, 15, 0); // Friday, 3 PM
const CASES: [string, Partial<Thought>][] = [
  ['Call the dentist tomorrow at 3pm', { title: 'Call the dentist', date: '2026-12-26', time: '15:00' }],
  ['call dentist tommorow 3', { title: 'Call dentist', date: '2026-12-26', time: '15:00' }], ['meet Jo at 5 stores', { time: null }],
  ['remind me to pay rent on the 1st', { title: 'Pay rent', date: '2027-01-01' }],
  ['I should know what to say', { date: null, title: 'Know what to say' }],
  ['Buy snow boots', { title: 'Buy snow boots', date: null }],
  ['email Sam by friday', { title: 'Email Sam', date: '2027-01-01' }],
  ['lunch with mom next tuesday at noon', { title: 'Lunch with mom', date: '2026-12-29', time: '12:00' }],
  ['walk the dog in 20 minutes', { title: 'Walk the dog', time: '15:20', date: '2026-12-25' }],
  ['write for 45 minutes tonight', { title: 'Write', minutes: 45, date: '2026-12-25', time: '20:00' }],
  ['taxes by april 15', { title: 'Taxes', date: '2027-04-15' }],
  ['dinner jan 4 7:30pm', { title: 'Dinner', date: '2027-01-04', time: '19:30' }],
  ['meeting at 2pm', { date: '2026-12-26', time: '14:00' }],
  ['meeting at 4pm', { date: '2026-12-25', time: '16:00' }],
  ['May the fourth party ideas', { date: null }],
  ['I may march in the parade', { date: null }],
  ['clean the kitchen this weekend', { date: '2026-12-26', title: 'Clean the kitchen' }],
  ['send 3 invoices', { title: 'Send 3 invoices', date: null, time: null, minutes: null }],
  ['fix 2 bugs in 3 days', { title: 'Fix 2 bugs', date: '2026-12-28' }],
  ['read a book', { title: 'Read a book', minutes: null }],
  ['tomorrow morning call Lucas', { title: 'Call Lucas', date: '2026-12-26', time: '09:00' }],
  ['renew passport 2/30', { date: null }],
  ['tonight', { title: 'Tonight', date: '2026-12-25' }],
  ['Plan a night out', { title: 'Plan a night out', date: null, time: null }],
  ["Mom's birthday 12/26", { title: "Mom's birthday", date: '2026-12-26' }],
];

describe('reading a thought', () => {
  it.each(CASES)('%s', (said, want) => { expect(readThought(said, now)).toMatchObject(want); });

  it('keeps 1 AM in the day before', () => {
    const late = new Date(2026, 11, 26, 1, 0);
    expect(readThought('dentist tomorrow at 3pm', late).date).toBe('2026-12-26');
    expect(readThought('finish this today', late).date).toBe('2026-12-25');
  });
});

describe('words that fit two days', () => {
  const on = (said: string, at = now) => readThought(said, at).unclear;
  it('asks which one', () => {
    const monday = new Date(2026, 11, 21, 10, 0);
    expect(on('lunch next friday', monday)).toEqual({ ask: 'Which Friday?', days: ['2026-12-25', '2027-01-01'] });
    expect(on('call the bank friday')).toEqual({ ask: 'Which Friday?', days: ['2026-12-25', '2027-01-01'] });
    expect(on('hike next weekend', monday)?.days).toEqual(['2026-12-26', '2027-01-02']);
    expect(on('dentist tomorrow', new Date(2026, 11, 30, 0, 30))?.days).toEqual(['2026-12-30', '2026-12-31']);
  });
  it('does not ask when only one day fits', () => {
    for (const said of ['call the bank monday', 'this friday lunch', 'next monday report', 'pay rent on the 1st', 'trash every friday', 'dentist tomorrow at 3pm', 'buy milk']) expect(on(said)).toBeNull();
    expect(readThought('this friday lunch', now).date).toBe('2026-12-25');
  });
  it('keeps the local time', () => {
    const at = new Date(2026, 11, 27, 9, 58);
    expect(readThought('Finish the print draft tomorrow at 3pm', at)).toMatchObject({ title: 'Finish the print draft', date: '2026-12-28', time: '15:00' });
    expect(readThought('Finish the print draft tomorrow at three', at)).toMatchObject({ title: 'Finish the print draft', date: '2026-12-28', time: '15:00' });
    expect(readThought('call at half past two', at).time).toBe('14:30');
    expect(readThought('look at three houses', at)).toMatchObject({ title: 'Look at three houses', time: null });
  });
});

describe('splitting a run of things', () => {
  it('makes one task out of each', () => {
    expect(splitDump('call the dentist, pick up the dry cleaning, and email Sam')).toHaveLength(3);
    expect(splitDump('- one thing\n- two things\n\n3. three')).toHaveLength(3);
    expect(splitDump('I need to call the vet and then pay the water bill. Also write the song')).toHaveLength(3);
  });
  it('leaves a shopping list whole', () => { expect(splitDump('buy milk, eggs and bread')).toEqual(['buy milk, eggs and bread']); });
});
