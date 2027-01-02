/**
 * Reads a meeting's notes or transcript into the things people agreed to do.
 *
 * It runs on the device and sends nothing anywhere. What it finds is only ever a
 * suggestion: each one waits for a yes before it becomes a task, a name it can't tell is
 * left open, and a day that could be two days is asked about.
 */
import { dayKey, fromKey, readThought } from './thinking';
import { keys } from './talk';

/** How the person themselves is written down. */
export const ME = 'me';
export interface Said {
  id: string;
  title: string;
  /** Whose it is: a name, ME, or null when the words don't say. */
  who: string | null;
  /** A calendar day, as YYYY-MM-DD. */
  date: string | null;
  time: string | null;
  minutes: number | null;
  /** The words fit two days. Nothing is saved until one is picked. */
  unclear: { ask: string; days: string[] } | null;
  /** The words it came from, and who said them. */
  heard: string;
  by: string | null;
}
export interface Reading {
  title: string; date: string;
  /** Everyone named, apart from the person. */
  people: string[];
  /** People whose own words are in it. One of them may be the person. */
  speakers: string[];
  items: Said[];
  /** Found, but past the most one meeting can hold. */
  more: number;
}
/** More than this is more likely a bad reading than a busy meeting. */
const MOST = 30, LONGEST = 200_000;

const WORD = "\\p{Lu}[\\p{L}'’.-]*", NAME = `${WORD}(?:[ ]${WORD}){0,2}`, NAMES = `${NAME}(?:\\s*(?:,|&|/|\\band\\b)\\s*${NAME})*`;
const rx = (src: string, flags = 'u') => new RegExp(src, flags);
/** Capitalized words that open a line without being anybody. */
const NOBODY = new Set(('note notes summary agenda decision decisions topic topics date time location action actions overview update updates question questions risk risks budget goal goals next follow meeting key discussion background link links recording transcript subject re from to cc when where why what how who owner due status also blockers today tomorrow tonight yesterday sunday monday tuesday wednesday thursday friday saturday january february march april may june july august september october november december task tasks todo item items outcome outcomes attendees participants present people project deadline priority timeline next-steps recap context i we you they he she it the a an and but so if then yes yeah no ok okay great thanks hi hey hello sure right well alright cool perfect this that these those there here let please someone somebody everyone everybody all team nobody anyone maybe also actually oh um uh q a jan feb mar apr jun jul aug sep sept oct nov dec mon tue tues wed thu thur thurs fri sat sun asap tbd eod eow remember reminder fyi ps idea ideas issue issues problem problems example warning important tip result results').split(' '));
const VERBS = 'send|write|call|email|e-mail|text|message|book|fix|check|draft|finish|set up|set|schedule|talk to|talk with|speak to|speak with|ask|order|pay|buy|review|update|share|put together|put|get|make|bring|pick up|pick|confirm|follow up|find|look into|look at|look for|sign|print|move|cancel|test|build|design|record|edit|post|publish|upload|invite|reach out|prepare|prep|plan|clean|drop|drop off|take|handle|organize|sort|create|add|remove|change|research|read|go through|go over|run|start|submit|file|return|collect|track down|figure out|work on|work out|compare|price|quote|measure|photograph|shoot|cook|drive|ship|mail|deliver|install|renew|register|circle back|connect|introduce|own|lead|host|present|summarize|type up|wrap up|knock out|deal with|take care of|arrange|reserve|request|hire|interview|train|replace|repair|paint|pull|grab|double[- ]check|nail down|line up|clear|close|open|apply|chase|ping|loop in|cover|babysit|pack';
const VERB = `(?:${VERBS})(?![\\p{L}'’])`, LATELY = 4;
const SOFT = "(?:(?:just|also|definitely|probably|go ahead and|try to|please|then|maybe|actually|quickly|happily|try and|be sure to|make sure to|get to)\\s+)*";

const ACTION_HEAD = /^(?:action items?|actions|next steps?|to[- ]?dos?|follow[- ]?ups?|tasks|assignments|who(?:['’]s| is) doing what|who does what|what(?:['’]s| is) next)\b/i;
const PEOPLE_HEAD = /^(?:attendees|participants|present|people|in the room|who was there|attending|with)\s*:?\s*(.*)$/i;
const YES = /^(?:yes|yeah|yep|yup|sure|of course|absolutely|will do|on it|ok(?:ay)?|no problem|happy to|i can|i['’]ll|got it|definitely|you got it|for sure|can do)\b/i;
const NO = /^(?:no\b(?! problem)|nope|i can['’]?t|sorry|not (?:me|this week))/i;
const SCRAP = /^(?:actually|no|wait|oh|you know what|hmm)?[,\s]*(?:scrap|forget|never ?mind|skip|don['’]t worry about|leave|cancel)(?: about)? ?(?:that|it)?(?: one)?[.!]*$/i;
const plain = (s: string) => s.replace(/\*\*|__|`/g, '').replace(/\s+/g, ' ').trim();
const unbullet = (s: string) => s.replace(/^\s*(?:[-*•◦▪☐☑✓–]|\d{1,2}[.)])\s+/, '').replace(/^\[[ xX]?\]\s*/, '').trim();
const first = (n: string) => n.split(' ')[0].toLowerCase();
export const sameName = (a: string | null, b: string | null) => !!a && !!b && (a.toLowerCase() === b.toLowerCase() || ((!a.includes(' ') || !b.includes(' ')) && first(a) === first(b)));
const isName = (s: string) => rx(`^${NAME}$`).test(s) && s.split(' ').every((w) => !NOBODY.has(w.toLowerCase().replace(/[.:]$/, ''))) && !rx(`^${VERB}`, 'iu').test(s) && s.length < 40;
const split = (s: string) => s.split(/\s*(?:,|&|\/|\band\b)\s*/).map((x) => x.trim()).filter(Boolean);
const areNames = (s: string) => split(s).length > 0 && split(s).every(isName);

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** The day a meeting says it was on. Without a year, the nearest one that has already come. */
function dateIn(line: string, now: Date): { date: Date; text: string } | null {
  let m = line.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/), y: number | null = null, mo = -1, d = 0;
  if (m) { y = +m[1]; mo = +m[2] - 1; d = +m[3]; }
  else if ((m = line.match(/\b(?:(?:mon|tues?|wednes|thurs|fri|satur|sun)(?:day)?,?\s+)?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(20\d{2}))?\b/i))) { mo = MONTHS.indexOf(m[1].toLowerCase()); d = +m[2]; y = m[3] ? +m[3] : null; }
  else if ((m = line.match(/\b(\d{1,2})\/(\d{1,2})\/(20)?(\d{2})\b/))) { mo = +m[1] - 1; d = +m[2]; y = 2000 + +m[4]; }
  if (!m) return null;
  const at = new Date(y ?? now.getFullYear(), mo, d);
  if (at.getMonth() !== mo || at.getDate() !== d) return null;
  if (y == null && at.getTime() - now.getTime() > 30 * 864e5) at.setFullYear(at.getFullYear() - 1);
  return { date: at, text: m[0] };
}

interface Turn { kind: 'talk' | 'item'; text: string; by: string | null }

/** Takes off the marks that recorders and note apps leave, and works out who is talking. */
function turnsOf(text: string, now: Date) {
  const turns: Turn[] = [], people: string[] = [], speakers: string[] = [];
  let section: 'talk' | 'item' | 'people' = 'talk', by: string | null = null, title = '', date: Date | null = null, seen = 0;
  const met = (name: string, talks = false) => { if (!people.some((p) => p === name)) people.push(name); if (talks && !speakers.includes(name)) speakers.push(name); };
  const stamp = '[[(]?\\d{1,2}:\\d{2}(?::\\d{2})?(?:[.,]\\d+)?(?:\\s*[AaPp][Mm])?[\\])]?';
  for (const raw of text.slice(0, LONGEST).split(/\r?\n/)) {
    if (!raw.trim() || /^\s*(?:WEBVTT\b.*|\d+|NOTE\b.*)\s*$/.test(raw) || /-->/.test(raw)) continue;
    let line = raw.replace(/<v\s+([^>]+)>/i, '$1: ').replace(/<[^>]{1,40}>/g, '').trim();
    const heading = /^#{1,6}\s/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line), bullet = /^(?:[-*•◦▪☐☑✓–]|\d{1,2}[.)]|\[[ xX]?\])\s/.test(line);
    line = plain(line.replace(/^#{1,6}\s*/, ''));
    // "Dana Ruiz  0:34", the way Otter and others start each turn.
    const turn = line.match(rx(`^(${NAME})\\s*[-–|]?\\s*${stamp}$`)) ?? line.match(rx(`^${stamp}\\s*[-–|]?\\s*(${NAME})$`));
    if (turn && isName(turn[1])) { by = turn[1]; met(by, true); section = 'talk'; seen++; continue; }
    line = line.replace(rx(`^${stamp}\\s*[-–|]?\\s*`), '').replace(rx(`\\s*[[(]${stamp.replace(/^\[\[\(\]\?|\[\\\]\)\]\?$/g, '')}[\\])]$`), '').trim();
    if (!line) continue;
    if (seen++ < 8 && !date && !turns.length && section === 'talk' && !bullet) { const d = dateIn(line, now); if (d && line.length < 90) { date = d.date; line = line.replace(d.text, '').replace(/\(\s*\)/g, '').replace(/^(?:date|when)\s*:?\s*/i, '').replace(/^[\s,:|–-]+|[\s,:|–-]+$/g, ''); if (!line) continue; } }
    const head = unbullet(line).replace(/:$/, '');
    if (ACTION_HEAD.test(head) && !/:\s*\S/.test(head) && head.split(' ').length < 6) { section = 'item'; by = null; continue; }
    const one = line.match(/^(?:action(?: item)?|to-?do|follow[- ]?up|next step)\s*(?::|[-–])\s*(.+)$/i);
    if (one) { turns.push({ kind: 'item', text: one[1], by: null }); continue; }
    const who = !rx(`^${NAME}\\s*:`).test(line) || PEOPLE_HEAD.test(line) ? line.match(PEOPLE_HEAD) : null;
    if (who && /:/.test(line) || (who && !who[1])) { section = 'people'; if (who[1]) split(who[1].replace(/\([^)]*\)/g, '')).filter(isName).forEach((n) => met(n)); continue; }
    if (section === 'people') { const names = split(unbullet(line).replace(/\([^)]*\)|\s[-–].*$/g, '')); if (names.every(isName)) { names.forEach((n) => met(n)); continue; } section = 'talk'; }
    if (section === 'item') {
      const b = unbullet(line), alone = b.replace(/:$/, '');
      // A name on its own line owns what comes under it.
      if (isName(alone) && (heading || /:$/.test(b) || !bullet)) { by = alone; met(by); continue; }
      if (heading || (!bullet && /:$/.test(line) && !areNames(alone))) { section = 'talk'; by = null; continue; }
      turns.push({ kind: 'item', text: b, by }); continue;
    }
    const said = line.match(rx(`^(${NAME})(?:\\s*\\([^)]*\\))?\\s*:\\s+(.+)$`));
    if (said && isName(said[1])) { by = said[1]; met(by, true); turns.push({ kind: 'talk', text: said[2], by }); continue; }
    if (heading || /:$/.test(line)) { by = null; if (!title && !turns.length) title = head; continue; }
    if (!title && !turns.length && !bullet && line.split(' ').length < 11 && !/[.!?]$/.test(line) && !rx(`\\b(?:I|we)(?:['’]|\\s)`, 'iu').test(line)) { title = line; continue; }
    turns.push({ kind: 'talk', text: bullet ? unbullet(line) : line, by });
  }
  return { turns, people, speakers, title: title.replace(/^(?:meeting notes|notes|transcript|meeting)\s*(?::|[-–])\s*/i, '').slice(0, 80), date };
}

export function readMeeting(text: string, { now = new Date(), me = null, people: known = [] }: { now?: Date; me?: string | null; people?: string[] } = {}): Reading {
  const { turns, people, speakers, title, date } = turnsOf(text, now), day = date ?? now, at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 10);
  for (const p of known) if (!people.some((x) => sameName(x, p))) people.push(p);
  const found: (Said & { near: number; listed: boolean; /** Somebody was asked, rather than offering. */ asked: boolean })[] = [];
  /** Who was talking just before. “I’ll send you that” usually answers them. */
  let answers: string | null = null;
  let n = 0, asked: { body: string; heard: string; by: string | null } | null = null;
  const isMe = (name: string | null) => !!name && (name === ME || sameName(name, me));
  /** The one person a short name means. Two who share it stay as they were said. */
  const full = (name: string) => { const like = people.filter((p) => sameName(p, name)); return like.find((p) => p === name && p.includes(' ')) ?? (like.filter((p) => p.includes(' ')).length === 1 ? like.find((p) => p.includes(' ')) : name); };
  const called = (name: string | null) => (isMe(name) ? 'me' : name ? name.split(' ')[0] : 'them'), owned = (name: string | null) => (isMe(name) ? 'my' : name ? `${name.split(' ')[0]}’s` : 'their');

  const note = (owner: string | null, body: string, heard: string, by: string | null, listed: boolean, asked = false) => {
    const owners = owner && owner !== ME ? split(owner).map((o) => (/^(?:me|i)$/i.test(o) ? ME : o)) : [owner];
    let words = body.replace(/^\s*(?:to\s+)?/i, '').replace(rx(`^${SOFT}`, 'iu'), '').replace(/\b(?:due|deadline|by|when)\s*[:=]\s*/gi, 'by ')
      .replace(/\b(?:the )?end of next week\b/i, () => { const d = new Date(at); d.setDate(d.getDate() + 12 - (d.getDay() || 7)); return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric' }); }).replace(/\b(?:the )?(?:end of (?:the )?day|eod|cob)\b/i, 'today');
    // Spoken reasons and little endings stay in what was heard, not in the name of the task.
    if (!listed) words = words.replace(/\s*(?:,\s*(?:so|but|because|since|if|and then|which|right|okay|ok|you know)\b|\s(?:because|so that|so we|so you|but|since)\b).*$/i, '');
    words = words.replace(/[,\s]+(?:please|okay|ok|right|if (?:that(?:['’]s| is) (?:ok|okay|fine)|you can|possible)|too|as well)\s*[?.!]*$/i, '').replace(/[?.!\s]+$/, '');
    for (const o of owners) {
      const self = o != null && (sameName(o, by) || (o === ME && isMe(by)) || (o === ME && !by));
      const other = self ? (speakers.length === 2 ? speakers.find((s) => !sameName(s, by)) : answers) : null;
      const said = self
        ? words.replace(/\byou(?: guys| all)?\b/gi, other ? called(other) : 'them').replace(/\byour\b/gi, other ? owned(other) : 'their').replace(/\bmy\b/gi, isMe(o) ? 'my' : 'their')
        : words.replace(/\bme\b/gi, by ? called(by) : 'me').replace(/\bmy\b/gi, by ? owned(by) : 'my').replace(/\byour\b/gi, isMe(o) ? 'my' : 'their');
      const r = readThought(said, at), who = o == null ? null : isMe(o) ? ME : full(o), vague = /^\p{L}+(?: \p{L}+)? (?:it|that|this|them|those|these|her|him)\b/iu.test(r.title);
      if (!/[\p{L}]{2}/u.test(r.title)) continue;
      // "Sure, I'll send it Friday" finishes the thing that was just asked for.
      const last = found.at(-1);
      if (!listed && vague && last && n - last.near < LATELY && (last.who === who || last.who == null) && (last.asked || !last.date || !r.date)) { Object.assign(last, { who, near: n, ...(r.date && { date: r.date, time: r.time, unclear: r.unclear }) }); continue; }
      found.push({ id: crypto.randomUUID(), title: r.title.slice(0, 140), who, date: r.date, time: r.time, minutes: r.minutes, unclear: r.unclear, heard: heard.slice(0, 300), by: by && !isMe(by) ? full(by) : by ? ME : null, near: n, listed, asked });
    }
  };

  /** One line from a list of things to do. Somebody already decided these matter. */
  const listed = (text: string, group: string | null) => {
    const t = text.replace(/^@/, ''), own = (s: string) => areNames(s.replace(/^@/, ''));
    let m: RegExpMatchArray | null;
    if ((m = t.match(rx(`^(${NAMES})\\s*(?::|\\s[-–—]\\s|→|->)\\s*(.+)$`))) && own(m[1])) return note(m[1], m[2], text, null, true);
    if ((m = t.match(rx(`^(${NAMES})\\s+(?:to|will|is going to|are going to|needs? to|should|has to|have to|must|can)\\s+(.+)$`))) && own(m[1])) return note(m[1], m[2], text, null, true);
    if ((m = t.match(/^(?:I['’]ll|I will|I need to|I have to|I should|me\s*(?::|[-–])|I to)\s+(.+)$/i))) return note(group ?? ME, m[1], text, null, true);
    // "(Dana, Friday)" or "- Dana - Friday" at the end: names own it, and the rest says when.
    const ends = t.match(/^(.+?)\s*[([]([^()[\]]{2,60})[)\]]\s*(.*)$/) ?? t.match(rx(`^(.+?)(?:\\s+[-–—|]\\s*|,?\\s+(?:owner|assigned to)\\s*[:=]?\\s*|\\s@)(.{2,60})$`));
    if (ends) {
      const bits = ends[2].split(/\s*(?:[,;|]|\s[-–—]\s|\s(?=due\b|by\b))\s*/).map((b) => b.replace(/^(?:owner|assigned to|who|due|by|when)\s*[:=]?\s+|^@/i, '').trim()).filter(Boolean);
      const whose = bits.filter((b) => b.toLowerCase() === 'me' || own(b)), when = bits.filter((b) => !whose.includes(b));
      if (whose.length) return note(whose.join(', '), `${ends[1]}${ends[3] ? ` ${ends[3]}` : ''}${when.length ? ` by ${when.join(' ').replace(/^(?:on|before|in)\s+/i, '')}` : ''}`, text, null, true);
    }
    note(group, t.replace(/^(?:we|someone|somebody) (?:need to|should|have to|needs to|has to)\s+/i, ''), text, null, true);
  };

  /** One sentence of talk. Only plain promises and plain asks count. */
  const spoken = (s: string, by: string | null, heard: string) => {
    // "And Lee will" is about Lee. Quick notes are often all in small letters.
    s = s.replace(/^(?:(?:ok(?:ay)?|so|and|but|great|yeah|then|also|plus|now|oh|well|right|alright)[,\s]+)+(?=\S)/i, '').replace(/(^|\s)i(?=['’\s])/g, '$1I').replace(rx(`^(\\p{Ll}[\\p{L}'’-]+)(?=(?:['’]ll|['’]s going to|\\s+(?:will|is going to|needs to|has to|should|can))\\s+${SOFT}${VERB})`), (w) => (NOBODY.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
    let m: RegExpMatchArray | null;
    const question = /\?\s*$/.test(s), open = '(?:(?:[Oo]k(?:ay)?|[Ss]o|[Aa]nd|[Gg]reat|[Yy]eah|[Hh]ey|[Cc]ool|[Tt]hen|[Aa]lso|[Aa]lright|[Tt]hanks|[Pp]erfect)[,\\s]+)*';
    if (SCRAP.test(s)) { const last = found.at(-1); if (last && !last.listed && n - last.near < LATELY) found.pop(); return; }
    if ((m = s.match(rx(`^${open}(${NAME}),?\\s+(?:can|could|would|will)\\s+you\\s+${SOFT}(${VERB}.*)$`))) && isName(m[1])) return note(m[1], m[2], heard, by, false, true);
    if ((m = s.match(rx(`^${open}(?:[Cc]an|[Cc]ould|[Ww]ould|[Ww]ill)\\s+you\\s+${SOFT}(${VERB}.*?),\\s*(${NAME})\\s*\\??$`))) && isName(m[2])) return note(m[2], m[1], heard, by, false, true);
    if ((m = s.match(rx(`(?:^|[\\s,])(?:[Cc]an|[Cc]ould|[Ww]ould)\\s+you\\s+${SOFT}(${VERB}.*)$`)))) { asked = { body: m[1], heard, by }; return; }
    if (question) return;
    if ((m = s.match(rx(`(?:^|[\\s,])(${NAMES}) and I(?:['’]ll| will| can| need to| should| have to| are going to)\\s+${SOFT}(${VERB}.*)$`))) && areNames(m[1])) return note(`${m[1]}, ${by ?? ME}`, m[2], heard, by, false);
    if ((m = s.match(rx(`(?:^|[\\s,])(?:I['’]ll|I will|I['’]m going to|I am going to|I['’]m gonna|I can|I need to|I have to|I should|I['’]ve got to|I gotta|[Ll]et me)\\s+${SOFT}(${VERB}.*)$`)))) return note(by ?? ME, m[1], heard, by, false);
    if ((m = s.match(rx(`(?:^|[\\s,])(${NAMES})(?:['’]ll|['’]s going to|\\s+(?:will|is going to|are going to|needs? to|has to|have to|should|is supposed to|can))\\s+${SOFT}(${VERB}.*)$`))) && areNames(m[1])) return note(m[1], m[2], heard, by, false);
    if ((m = s.match(rx(`(?:^|[\\s,])(${NAME}) (?:said|says|offered|agreed|promised|volunteered|wants)(?: that)? (?:(?:he|she|they)(?:['’]ll|['’](?:s|re) going to| will| can| would)|to)\\s+${SOFT}(${VERB}.*)$`))) && isName(m[1])) return note(m[1], m[2], heard, by, false);
    if ((m = s.match(rx(`^(?:(?:[Aa]lso|[Aa]nd|[Oo]h)[,\\s]+)?(?:[Nn]eed to|[Gg]otta|[Hh]ave to|[Rr]emember to|[Dd]on['’]t forget to|[Mm]ake sure to)\\s+${SOFT}(${VERB}.*)$`)))) return note(by ?? ME, m[1], heard, by, false);
    if ((m = s.match(rx(`(?:^|[\\s,])(?:[Hh]e|[Ss]he|[Tt]hey)(?:['’]ll|['’](?:s|re) going to|\\s+(?:will|is going to|are going to|needs? to|has to|have to))\\s+${SOFT}(${VERB}.*)$`)))) return note(null, m[1], heard, by, false);
    if ((m = s.match(rx(`(?:^|[\\s,])(?:[Ww]e (?:need to|have to|should|gotta)|[Ss]ome(?:one|body) (?:should|needs to|has to))\\s+${SOFT}(${VERB}.*)$`)))) return note(null, m[1], heard, by, false);
  };

  let before: string | null = null;
  for (const [i, t] of turns.entries()) {
    if (t.kind === 'talk' && i && turns[i - 1].by !== t.by) answers = turns[i - 1].by;
    if (t.kind === 'item') { if (!/^(?:none|n\/a|tbd)\.?$/i.test(t.text)) listed(t.text, t.by); continue; }
    const more = rx(`(?<!(?:^|[,.]\\s)${NAME})(?:,?\\s+(?:and|then|but|so)|,)\\s+(?=(?:I['’]ll|I will|I can|can you|could you|${NAME}(?:['’]ll|,? (?:can you|could you|will)))\\s)`);
    for (const whole of t.text.split(/(?<=[.!?])\s+/)) {
      if (asked && t.by !== before) { const a = asked; asked = null; if (!NO.test(whole)) note(YES.test(whole) ? t.by : null, a.body, a.heard, a.by, false, true); }
      before = t.by;
      for (const part of whole.split(more)) { n++; spoken(part.trim(), t.by, whole); }
    }
  }
  if (asked) note(null, asked.body, asked.heard, asked.by, false, true);

  // A recap repeats what was said earlier. The recap's words win, and keep a day only the talk gave.
  const like = (a: (typeof found)[number], b: (typeof found)[number]) => {
    const x = keys(a.title), y = keys(b.title), hit = x.filter((w) => y.includes(w)).length, loose = a.listed !== b.listed || a.who == null || b.who == null;
    // "Call Dana" and "Call Lee" are two things, however alike they look.
    const names = (k: string[]) => people.flatMap((p) => keys(p.split(' ')[0])).filter((w) => k.includes(w)).sort().join();
    return hit > 0 && names(x) === names(y) && hit / (loose ? Math.min(x.length, y.length) : Math.max(x.length, y.length)) >= (a.listed && b.listed ? 1 : 0.6) && (a.who === b.who || (!(a.listed && b.listed) && (a.who == null || b.who == null)));
  };
  const kept: typeof found = [];
  for (const f of [...found.filter((x) => x.listed), ...found.filter((x) => !x.listed)]) {
    const had = kept.find((k) => like(k, f));
    if (!had) kept.push(f);
    else { had.who ??= f.who; if (!had.date) Object.assign(had, { date: f.date, time: f.time, unclear: f.unclear }); if (had.listed && !f.listed) Object.assign(had, { heard: f.heard, by: f.by }); }
  }
  const names = [...new Set([...people.map(full), ...kept.flatMap((k) => (k.who && k.who !== ME ? [k.who] : []))])].filter((p) => !isMe(p) && !/^me$/i.test(p));
  return { title: title || 'Meeting', date: dayKey(at), people: names, speakers: speakers.map(full), items: kept.slice(0, MOST).map(({ near: _near, listed: _listed, asked: _asked, ...k }) => k), more: Math.max(0, kept.length - MOST) };
}

/** What one person took on, in words that can be pasted into a message. */
export const partOf = (meeting: { title: string; items: Said[] }, who: string, now: Date) => [`From ${meeting.title}:`, ...meeting.items.filter((i) => i.who === who).map((i) => `- ${i.title}${i.date ? `, by ${fromKey(i.date).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', ...(fromKey(i.date).getFullYear() !== now.getFullYear() && { year: 'numeric' }) })}` : ''}`)].join('\n');
