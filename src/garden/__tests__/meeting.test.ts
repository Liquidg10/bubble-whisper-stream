import { describe, expect, it } from 'vitest';
import { ME, partOf, readMeeting, sameName } from '../meeting';
import { SAMPLES } from '../sampleMeetings';

// Friday, January 1, 2027, in the morning.
const now = new Date(2027, 0, 1, 10);
const read = (text: string, me: string | null = null) => readMeeting(text, { now, me });
const short = (text: string, me: string | null = null) => read(text, me).items.map((i) => [i.who, i.title, i.date]);

describe('a list of things to do', () => {
  it.each([
    ['- Dana: send the contract by Wednesday', 'Dana', 'Send the contract', '2027-01-06'],
    ['- Dana to send the contract by Wednesday', 'Dana', 'Send the contract', '2027-01-06'],
    ['- Dana will send the contract', 'Dana', 'Send the contract', null],
    ['* [ ] Send the contract (Dana, Jan 6)', 'Dana', 'Send the contract', '2027-01-06'],
    ['1. Send the contract - Dana - Wednesday', 'Dana', 'Send the contract', '2027-01-06'],
    ['- Send the contract (owner: Dana Ruiz)', 'Dana Ruiz', 'Send the contract', null],
    ['- Send the contract @Dana', 'Dana', 'Send the contract', null],
    ['- I need to send the contract tomorrow', ME, 'Send the contract', '2027-01-02'],
    ['- Me: send the contract', ME, 'Send the contract', null],
    ['- Send the contract', null, 'Send the contract', null],
    ['- We need to send the contract', null, 'Send the contract', null],
  ])('%s', (line, who, title, date) => { expect(short(`Check-in\n\nAction items:\n${line}`)).toEqual([[who, title, date]]); });
  it('gives each of two people their own', () => { expect(short('Next steps\n- Dana and Lee: call the printer Monday')).toEqual([['Dana', 'Call the printer', '2027-01-04'], ['Lee', 'Call the printer', '2027-01-04']]); });
  it('lets a name on its own line own what is under it', () => { expect(short('## Action items\n**Dana Ruiz**\nSend the contract (12:03)\n**Lee**\n- Fix the form')).toEqual([['Dana Ruiz', 'Send the contract', null], ['Lee', 'Fix the form', null]]); });
  it('stops at the next heading', () => { expect(short('Action items:\n- Dana: send the contract\n\n## Parking lot\n- New office paint')).toHaveLength(1); });
});

describe('people talking', () => {
  it('hears promises and asks, and who made them', () => {
    expect(short('Dana: I’ll send the contract by Wednesday.\nSam: Lee, can you fix the form?\nLee: Will do.', 'Sam')).toEqual([['Dana', 'Send the contract', '2027-01-06'], ['Lee', 'Fix the form', null]]);
  });
  it('gives an open ask to whoever says yes, with the day they give', () => {
    expect(short('Lee: Can you send me the logo files?\nSam: Yeah, I’ll send them tomorrow.', 'Sam')).toEqual([[ME, 'Send Lee the logo files', '2027-01-02']]);
    expect(short('Lee: Can you send me the logo files?\nSam: No, I don’t have them.', 'Sam')).toEqual([]);
  });
  it('hears two people take something together, and two alike things apart', () => {
    expect(short('Lee: Dana and I can call the printer on Monday.', 'Sam')).toEqual([['Dana', 'Call the printer', '2027-01-04'], ['Lee', 'Call the printer', '2027-01-04']]);
    expect(short('Dana: Hi.\nLee: Hi.\nSam: I’ll call Dana tomorrow. I’ll call Lee on Monday.', 'Sam')).toHaveLength(2);
  });
  it('says “me” for the person and names for everyone else', () => { expect(short('Dana: I’ll send you the draft.\nSam: Thanks.', 'Sam')).toEqual([['Dana', 'Send me the draft', null]]); });
  it('drops what was taken back', () => { expect(short('Sam: I’ll order lunch. Actually, scrap that.')).toEqual([]); });
  it('leaves chatter alone', () => {
    expect(short('Sam: I’ll be honest, I can see that. Let me think.\nDana: Should I send it? I’ll let you go.\nLee: I won’t send the contract. You’ll love it. We should be fine.')).toEqual([]);
  });
  it('asks which day when the words fit two', () => { const [i] = read('Monday sync\nDate: Jan 4, 2027\nDana: I’ll send the contract next Friday.').items; expect(i.unclear).toEqual({ ask: 'Which Friday?', days: ['2027-01-08', '2027-01-15'] }); });
  it('counts days from the day of the meeting', () => { expect(read('Sync, December 28, 2026\nDana: I’ll send the contract tomorrow.')).toMatchObject({ date: '2026-12-28', items: [{ date: '2026-12-29' }] }); });
  it('keeps the recap and not a second copy', () => {
    const r = read('Dana: I’ll send the contract by Wednesday.\n\nAction items:\n- Dana: send the signed contract');
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ title: 'Send the signed contract', date: '2027-01-06', by: 'Dana' });
  });
});

describe('rough notes', () => {
  it('reads small letters and half sentences', () => { expect(short('notes from call w/ jenna\nshe’s going to send the vendor list\ni need to call the printer tomorrow\ntrevor will fix the calendar\nneed to follow up with eric monday')).toEqual([[null, 'Send the vendor list', null], [ME, 'Call the printer', '2027-01-02'], ['Trevor', 'Fix the calendar', null], [ME, 'Follow up with eric', '2027-01-04']]); });
  it('takes a marked line, and who said they would', () => { expect(short('TODO: renew the domain\nAction: Kim to email the caterer by 1/15\nRemember: we love the blue one\nKim said she’ll order the plates.')).toEqual([[null, 'Renew the domain', null], ['Kim', 'Email the caterer', '2027-01-15'], ['Kim', 'Order the plates', null]]); });
  it('keeps the day someone gave when they add another step', () => { expect(short('Mark: I’ll put together the draft tomorrow and then I can send it to you on Monday.\nJared: I’ll get the quote by end of next week.', 'Mark')).toEqual([[ME, 'Put together the draft', '2027-01-02'], [ME, 'Send it to Jared', '2027-01-04'], ['Jared', 'Get the quote', '2027-01-08']]); });
});

describe('files from recorders', () => {
  it.each([
    ['Otter', 'Dana Ruiz  0:05\nI’ll send the contract.\n\nSam Cole  0:12\nThanks.'],
    ['captions', 'WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.000\n<v Dana Ruiz>I’ll send the contract.</v>\n\n2\n00:00:05.000 --> 00:00:06.000\n<v Sam Cole>Thanks.</v>'],
    ['stamps in front', '[00:00:05] Dana Ruiz: I’ll send the contract.\n[00:00:09] Sam Cole: Thanks.'],
  ])('%s', (_, text) => { const r = read(text, 'Sam Cole'); expect(r.speakers).toEqual(['Dana Ruiz', 'Sam Cole']); expect(r.people).toEqual(['Dana Ruiz']); expect(r.items.map((i) => [i.who, i.title])).toEqual([['Dana Ruiz', 'Send the contract']]); });
});

it('reads both sample meetings the way a person would', () => {
  const [work, family] = SAMPLES.map((s) => readMeeting(s.text, { now, me: s.me || null }));
  expect(work.title).toBe('Harlow launch check-in');
  expect(work.items.map((i) => `${i.who}: ${i.title}${i.date ? `, ${i.date}` : ''}${i.unclear ? '?' : ''}`)).toMatchInlineSnapshot(`
    [
      "Dana: Send me the contract, 2027-01-06",
      "Dana: Book the photographer, 2027-01-08",
      "me: Write the new headline, 2027-01-02",
      "me: Send Lee the logo files, 2027-01-01",
      "null: Order the signs for the front door, 2027-01-31",
      "Dana: Call the printer, 2027-01-04",
      "Lee: Call the printer, 2027-01-04",
      "Lee: Fix the contact form, 2027-01-07",
    ]
  `);
  expect(family.people).toEqual(['Priya', 'Leo']);
  expect(family.items.map((i) => `${i.who}: ${i.title}${i.date ? `, ${i.date}` : ''}${i.unclear ? '?' : ''}`)).toMatchInlineSnapshot(`
    [
      "Priya: Ask the garden cafe about the back room, 2027-01-05",
      "Leo: Make the playlist",
      "me: Order the chocolate cake, 2027-01-20",
      "Priya: Find the box of old photos, 2027-01-09?",
      "null: Pick up Aunt Rose from the airport",
    ]
  `);
});

it('never makes up a task from nothing, and holds only so many', () => {
  expect(read('').items).toEqual([]);
  expect(read('The weather was lovely and everyone had cake.').items).toEqual([]);
  const r = read(`Action items:\n${Array.from({ length: 40 }, (_, i) => `- Dana: paint ${'abcdefghij'[i % 10]}${'klmn'[Math.floor(i / 10)]}zu`).join('\n')}`);
  expect(r.items.length + r.more).toBe(40);
  expect(r.items).toHaveLength(30);
});
it('writes one person’s part as plain words', () => { const r = read('Launch\n\nAction items:\n- Dana: send the contract by Wednesday\n- Lee: fix the form'); expect(partOf(r, 'Dana', now)).toBe('From Launch:\n- Send the contract, by Wednesday, Jan 6'); });
it('knows a first name from a full one', () => { expect(sameName('Dana', 'Dana Ruiz')).toBe(true); expect(sameName('Dana Ruiz', 'Dana Cole')).toBe(false); expect(sameName(null, 'Dana')).toBe(false); });
