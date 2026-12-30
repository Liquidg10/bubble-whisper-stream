/**
 * Reads plain language: days, times, lengths and lists, the way people say them.
 * No screen or storage code lives here, so it can be tested alone.
 */
import type { AreaId } from './areas';

export interface Thought {
  title: string;
  /** A calendar day, as YYYY-MM-DD. */
  date: string | null;
  /** A clock time, as HH:MM. */
  time: string | null;
  minutes: number | null;
  areas: AreaId[];
  /** The words fit more than one day. The person picks, sooner day first; `date` is only the likelier one. */
  unclear: { ask: string; days: string[] } | null;
}

/** Someone up at 1 AM is still in yesterday's day. The day turns over at this hour. */
const DAY_START = 4;

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k: string): Date => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

export function lifeDay(now: Date, dayStart = DAY_START): Date {
  return addDays(now, now.getHours() < dayStart ? -1 : 0);
}

const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WD_RX = '(sunday|monday|tuesday|tues?day|wednesday|wensday|wednsday|wendsday|thursday|thrusday|thurday|friday|firday|saturday|saterday|saturaday)';
const WD_FIX: Record<string, string> = { tueday: 'tuesday', wensday: 'wednesday', wednsday: 'wednesday', wendsday: 'wednesday', thrusday: 'thursday', thurday: 'thursday', firday: 'friday', saterday: 'saturday', saturaday: 'saturday' };
const WD_SHORT: Record<string, number> = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, weds: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
const MO = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MO_RX = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, 'a couple of': 2, 'a couple': 2, 'a few': 3 };
const N_RX = '(\\d+(?:\\.\\d+)?|a couple of|a couple|a few|an?|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)';
const num = (s: string): number => (s in NUM ? NUM[s] : parseFloat(s));

const TOPICS: { id: AreaId; words: string }[] = [
  { id: 'home', words: 'house|home|laundry|dishes|trash|clean|vacuum|kitchen|garage|yard|plumber|groceries|grocery|dog|vet|cat|fridge|repair|fix the|tidy|mail the|package|dinner|cook|tap' },
  { id: 'work', words: 'client|meeting|invoice|deck|proposal|report|email|website|deploy|boss|project|contract|pitch|slides|spreadsheet|work|presentation|deadline' },
  { id: 'family', words: 'mom|dad|mum|sister|brother|daughter|son|kids?|birthday|friend|family|school|teacher|dinner with|lunch with|coffee with|gift|present' },
  { id: 'body', words: 'dentist|doctor|gym|walk|run|sleep|meds|medicine|pharmacy|stretch|swim|shower|appointment|haircut|refill|exercise' },
  { id: 'money', words: 'bank|pay|bills?|rent|tax(?:es)?|budget|refund|insurance|receipt|mortgage|cancel (?:the )?subscription|invoice' },
];

/** Guesses from ordinary words. A guess is only ever shown as a guess. */
export function guessAreas(text: string): AreaId[] {
  const t = text.toLowerCase();
  return TOPICS.filter((a) => new RegExp(`\\b(?:${a.words})\\b`).test(t)).map((a) => a.id).slice(0, 2);
}

// Reads one plain sentence. Everything it takes out of the words comes back as something
// the person can see and change.
export function readThought(raw: string, now = new Date()): Thought {
  const today = lifeDay(now);
  let s = ` ${raw.replace(/\s+/g, ' ').trim()} `;
  let date: Date | null = null, time: string | null = null, minutes: number | null = null, unclear: Thought['unclear'] = null;
  const either = (ask: string, a: Date, b: Date) => { unclear = { ask, days: [dayKey(a), dayKey(b)] }; };
  const take = (rx: RegExp, fn: (m: RegExpMatchArray) => unknown): boolean => {
    const m = s.match(rx);
    if (!m) return false;
    if (fn(m) === false) return false;
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
    return true;
  };
  const B = '(?<![\\w\'-])', Z = '(?![\\w\'-])';
  const rx = (src: string) => new RegExp(B + src + Z, 'i');
  const nextWd = (i: number, skipWeek = false): Date => {
    let n = (i - today.getDay() + 7) % 7;
    if (n === 0) n = 7;
    if (skipWeek && n < 7 && i > today.getDay() && today.getDay() !== 0) n += 7;
    return addDays(today, n);
  };

  // The app has no repeating tasks, so "every Friday" keeps its words and only sets the next Friday.
  const every = s.match(new RegExp(`every\\s+${WD_RX}`, 'i'));
  if (every) { const w = every[1].toLowerCase(), i = WD.indexOf(WD_FIX[w] || w); date = today.getDay() === i ? today : nextWd(i); }

  // "in 20 minutes" is a moment, "for 20 minutes" is a length
  take(rx(`in\\s+(?:about\\s+)?${N_RX}\\s*(minutes?|mins?|hours?|hrs?)`), (m) => {
    const t = new Date(now.getTime() + num(m[1].toLowerCase()) * (/^h/i.test(m[2]) ? 3600e3 : 60e3));
    date = addDays(t, 0); time = `${pad(t.getHours())}:${pad(t.getMinutes())}`;
  });
  take(rx('(?:for\\s+)?half\\s+an?\\s+hour'), () => { minutes = 30; });
  if (minutes == null) take(rx(`(?:for\\s+|about\\s+|takes?\\s+)*${N_RX}[\\s-]*(minutes?|mins?|hours?|hrs?)`), (m) => {
    minutes = Math.round(num(m[1].toLowerCase()) * (/^h/i.test(m[2]) ? 60 : 1));
  });

  // Days
  if (!date) {
    const lead = '(?:(?:by|on|before|due|for)\\s+)?';
    void (take(rx(`${lead}(?:the\\s+)?day\\s+after\\s+tomm?orr?ow`), () => { date = addDays(today, 2); })
    || take(rx(`${lead}(?:tomm?orr?ow|tmrw|tmr|tmw)(?=\\s+(?:morning|afternoon|evening|night)|\\b)`), () => {
      date = addDays(today, 1);
      // Past midnight, "tomorrow" can mean after sleeping or the day after that.
      if (now.getHours() < DAY_START) either('Which day is tomorrow?', date, addDays(today, 2));
    })
    || take(rx(`${lead}(?:today|2day)`), () => { date = today; })
    || take(rx(`${lead}tonight`), () => { date = today; if (!time) time = '20:00'; })
    || take(rx('(?:right\\s+now|asap)'), () => { date = today; })
    || take(rx('this\\s+(morning|afternoon|evening)'), (m) => { date = today; time = { morning: '09:00', afternoon: '14:00', evening: '19:00' }[m[1].toLowerCase()]; })
    || take(rx(`${lead}(?:this|the)\\s+weekend`), () => { date = [0, 6].includes(today.getDay()) ? today : nextWd(6); })
    || take(rx(`${lead}next\\s+weekend`), () => {
      date = addDays(nextWd(6), today.getDay() === 6 ? 0 : 7);
      if (![0, 6].includes(today.getDay())) either('Which weekend?', nextWd(6), date);
    })
    || take(rx(`${lead}(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?month`), () => { date = new Date(today.getFullYear(), today.getMonth() + 1, 0); })
    || take(rx(`${lead}(?:the\\s+)?end\\s+of\\s+(?:the\\s+)?week`), () => { date = today.getDay() === 5 ? today : nextWd(5); })
    || take(rx(`${lead}next\\s+week`), () => { date = nextWd(1); })
    || take(rx(`${lead}next\\s+month`), () => { date = new Date(today.getFullYear(), today.getMonth() + 1, 1); })
    || take(rx(`in\\s+${N_RX}\\s+(days?|weeks?|months?)`), (m) => {
      const n = num(m[1].toLowerCase());
      date = /^m/i.test(m[2]) ? new Date(today.getFullYear(), today.getMonth() + n, today.getDate()) : addDays(today, n * (/^w/i.test(m[2]) ? 7 : 1));
    })
    || take(rx(`${lead}(next\\s+|this\\s+)?${WD_RX}`), (m) => {
      const w = m[2].toLowerCase(), name = WD_FIX[w] || w, i = WD.indexOf(name), next = /next/i.test(m[1] || ''), near = nextWd(i);
      date = i === today.getDay() && /this/i.test(m[1] || '') ? today : nextWd(i, next);
      const ask = `Which ${name[0].toUpperCase()}${name.slice(1)}?`;
      if (next && date.getTime() !== near.getTime()) either(ask, near, date);
      else if (!m[1] && i === today.getDay()) either(ask, today, near);
    })
    || take(rx('(?:by|on|this|next|due)\\s+(sun|mon|tues?|weds?|thurs?|thu|fri|sat)\\.?'), (m) => { date = nextWd(WD_SHORT[m[1].toLowerCase()]); })
    || take(rx(`${lead}${MO_RX}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?`), (m) => setMD(MO.indexOf(m[1].slice(0, 3).toLowerCase()), +m[2], m[3]))
    || take(rx(`${lead}(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MO_RX}`), (m) => setMD(MO.indexOf(m[2].slice(0, 3).toLowerCase()), +m[1]))
    || take(rx(`${lead}(\\d{1,2})/(\\d{1,2})(?:/(\\d{2,4}))?`), (m) => setMD(+m[1] - 1, +m[2], m[3] && (m[3].length === 2 ? '20' + m[3] : m[3])))
    || take(rx('(?:by|on|before|due)\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)'), (m) => {
      let d = new Date(today.getFullYear(), today.getMonth(), +m[1]);
      if (d < today) d = new Date(today.getFullYear(), today.getMonth() + 1, +m[1]);
      if (d.getDate() !== +m[1]) return false;
      date = d;
    }));
  }
  function setMD(mo: number, d: number, y?: string | number) {
    if (mo < 0 || mo > 11 || d < 1 || d > 31) return false;
    let r = new Date(y ? +y : today.getFullYear(), mo, d);
    if (r.getMonth() !== mo) return false;
    if (!y && r < addDays(today, 0)) r = new Date(today.getFullYear() + 1, mo, d);
    date = r;
  }

  // Times
  const clock = (hour: string | number, minute?: string | number, ap?: string | null) => {
    let h = +hour; const m = +(minute || 0);
    if (h > 23 || m > 59) return false;
    if (ap) { ap = ap[0].toLowerCase(); if (h > 12 || h === 0) return false; if (ap === 'p' && h < 12) h += 12; if (ap === 'a' && h === 12) h = 0; }
    else if (h >= 1 && h <= 7) h += 12;
    time = `${pad(h)}:${pad(m)}`;
  };
  const tl = '(?:(?:at|by|around|before|@)\\s*)?';
  // "at three", "three o'clock", "half past two"
  const HOURS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'], H_RX = `(${HOURS.join('|')})`;
  s = s.replace(rx(`(at|by|around|before)\\s+half\\s+past\\s+${H_RX}`), (_, at, h) => `${at} ${HOURS.indexOf(h.toLowerCase()) + 1}:30`)
    .replace(rx(`(at|by|around|before)\\s+${H_RX}(?:\\s+(thirty|fifteen))?(?!\\s+[a-z]+s\\b)`), (_, at, h, m) => `${at} ${HOURS.indexOf(h.toLowerCase()) + 1}${m ? (/th/i.test(m) ? ':30' : ':15') : ''}`)
    .replace(rx(`${H_RX}(?=\\s*(?:[ap]\\.?m\\.?|o'?clock))`), (h) => String(HOURS.indexOf(h.toLowerCase()) + 1));
  if (!time) {
    void (take(rx(`${tl}(\\d{1,2})(?::(\\d{2}))?\\s*([ap])\\.?m?\\.?`), (m) => clock(m[1], m[2], m[3]))
    || take(rx(`${tl}(\\d{1,2}):(\\d{2})`), (m) => clock(m[1], m[2], +m[1] === 12 ? 'p' : null))
    || take(rx('(?:at|by|around)\\s+(?:noon|midday)'), () => { time = '12:00'; })
    || take(rx('(?:at|by|around)\\s+midnight'), () => { time = '23:59'; })
    || take(rx('(?:at|around)\\s+(\\d{1,2})(?:\\s+o\'?clock)?(?!\\s+[a-z]+s\\b)'), (m) => (+m[1] > 12 ? false : clock(m[1], 0, +m[1] === 12 ? 'p' : null)))
    || (date && take(/ (\d{1,2})\s*$/, (m) => (+m[1] > 12 ? false : clock(m[1], 0, +m[1] === 12 ? 'p' : null))))
    || (date && take(rx('(?:in\\s+the\\s+|first\\s+thing\\s+in\\s+the\\s+)?(morning|afternoon|evening|night)'), (m) => {
      time = { morning: '09:00', afternoon: '14:00', evening: '19:00', night: '20:00' }[m[1].toLowerCase()];
    })));
  }
  if (time && !date) {
    date = today;
    const at = new Date(today); const [h, m] = time.split(':').map(Number); at.setHours(h, m);
    if (at < now) date = addDays(today, 1);
  }
  
  // Tidy what is left
  let title = s.replace(/\s+/g, ' ').trim()
    .replace(/^(?:(?:oh|and|also|then|so|um+|uh+|ok(?:ay)?|plus)[,\s]+)+/i, '')
    .replace(/^(?:please\s+)?(?:remind me (?:to|about)|i (?:really )?(?:need|have|want|gotta|got) to|i should|i gotta|we need to|don'?t (?:let me )?forget (?:to|about)?|remember to|need to|gotta)\s+/i, '')
    .replace(/(?:\s+(?:at|on|by|for|in|due|before|around|the|this|and))+$/i, '')
    .replace(/\s+([,.!?])/g, '$1').replace(/^[\s,.;:-]+|[\s,;:-]+$/g, '').replace(/\.$/, '');
  if (!title) title = raw.trim();
  title = title[0].toUpperCase() + title.slice(1);
  return { title, date: date && dayKey(date), time, minutes, areas: guessAreas(raw), unclear: date ? unclear : null };
}

// A messy paragraph becomes separate things.
export function splitDump(text: string): string[] {
  let parts = text.split(/\r?\n|;|(?<=[a-z)\d]{2}[.!?])\s+(?=[A-Za-z])/);
  parts = parts.flatMap((p) => p.split(/,?\s+(?:and then|oh and|and also|and i (?:also )?(?:need|have|gotta|got) to|then i (?:need|have) to|plus i (?:need|have) to)\s+/i));
  parts = parts.flatMap((p) => {
    const c = p.split(/,\s+(?:and\s+)?/);
    return c.length >= 3 && c.every((x) => x.trim().split(/\s+/).length >= 2) ? c : [p];
  });
  return parts.map((p) => p.replace(/^\s*(?:[-*•]|\d+[.)]|\[ ?\])\s*/, '').trim()).filter((p) => /[\p{L}\p{N}]/u.test(p));
}

export function sayTime(t: string | null | undefined): string {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  if (t === '23:59') return 'midnight';
  return `${h % 12 || 12}${m ? ':' + pad(m) : ''} ${h < 12 ? 'AM' : 'PM'}`;
}
