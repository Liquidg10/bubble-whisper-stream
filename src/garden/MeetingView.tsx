import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { orbUrl, type LookId } from './areas';
import type { Frame } from './layout';
import { daysFrom, listOf, sayDay, sayExactDay, type GardenTask } from './model';
import { ME, readMeeting, sameName, type Reading } from './meeting';
import { SAMPLES } from './sampleMeetings';
import { Sheet } from './sheets';
import { already, readyIn, seatsFor } from './table';
import { fromKey, guessAreas, lifeDay, sayTime } from './thinking';
import { waitingIn, type Item, type Meeting } from './useMeetings';

const nameOf = (who: string) => (who === ME ? 'You' : who);
/** Room for a name inside its circle. */
const letters = (name: string, d: number) => Math.max(11, Math.min(d * 0.23, (d * 1.42) / Math.max(4, Math.max(...name.split(' ').map((w) => w.length)))));
const ballOf = (i: Item, look: LookId) => orbUrl(look, guessAreas(i.title)[0] ?? null, false);

export interface MeetingProps {
  meeting: Meeting | null; /** The line being answered now. */ item: Item | null;
  tasks: GardenTask[]; now: Date; F: Frame; look: LookId; still: boolean;
  onYes: (items: Item[]) => void; onNo: (i: Item) => void; onPick: (id: string) => void;
  onChange: (i: Item, part: Partial<Item>) => void; onPerson: (name: string) => void; onLine: (words: string) => void;
  onBring: () => void; onSee: () => void; onCopy: (who: string) => void;
}

/** Everyone around the table, and one thing at a time in the middle. A yes pushes it across to whoever has it. */
export function MeetingView({ meeting: m, item, tasks, now, F, look, still, onYes, onNo, onPick, onChange, onPerson, onLine, onBring, onSee, onCopy }: MeetingProps) {
  const [typing, setTyping] = useState<'person' | 'line' | 'words' | null>(null), [text, setText] = useState('');
  const box = useRef<HTMLDivElement>(null), ball = useRef<HTMLImageElement>(null), was = useRef<Map<string, Item['answer']>>();
  const people = useMemo(() => [ME, ...(m?.people ?? [])].slice(0, F.small ? 10 : 9), [m, F.small]), seats = useMemo(() => seatsFor(people.length, F), [people.length, F]);
  const waiting = waitingIn(m), ready = readyIn(waiting), out = m?.items.filter((i) => i.answer === 'no' && i !== item) ?? [], kept = m?.items.filter((i) => i.answer === 'yes') ?? [];
  useEffect(() => { setTyping(null); setText(''); }, [item?.id]);

  // The push itself: a ball leaves the middle and settles with the person who has it.
  useLayoutEffect(() => {
    const before = was.current, here = new Map(m?.items.map((i) => [i.id, i.answer]) ?? []);
    was.current = here;
    if (!before || still || !box.current?.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    m.items.filter((i) => i.answer === 'yes' && before.has(i.id) && before.get(i.id) !== 'yes').forEach((i, n) => {
      const at = people.indexOf(i.who), src = ballOf(i, look);
      if (at < 0) return;
      const el = document.createElement(src ? 'img' : 'u'), [x1, y1] = seats.spots[at], x0 = F.W / 2, y0 = seats.under + 34, mx = (x0 + x1) / 2, my = Math.max(y0, y1) + 40;
      if (src) { (el as HTMLImageElement).src = src; (el as HTMLImageElement).alt = ''; }
      el.className = 'pushed'; box.current.append(el);
      const place = (x: number, y: number, s: number) => ({ transform: `translate(${x - 32}px,${y - 32}px) scale(${s})` });
      const run = el.animate([place(x0, y0, 1), place(x0 * 0.25 + mx * 0.5 + x1 * 0.25, y0 * 0.25 + my * 0.5 + y1 * 0.25, 0.8), { ...place(x1, y1, 0.36), opacity: 1 }], { duration: 820, delay: n * 110, easing: 'cubic-bezier(.45,.05,.25,1)', fill: 'backwards' });
      run.onfinish = run.oncancel = () => el.remove();
    });
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (t) { if (typing === 'person') onPerson(t); else if (typing === 'line') onLine(t); else if (item) onChange(item, { title: t }); }
    setTyping(null); setText('');
  };
  const ask = { person: ['Who is it?', 'A name'], line: ['What did it miss?', 'Dana: send the photos by Friday'], words: ['What should it say?', ''] } as const;
  const form = typing && <form className="say-it" onSubmit={submit}><input type="text" className="big" autoFocus aria-label={ask[typing][0]} placeholder={ask[typing][1]} value={text} maxLength={160} autoComplete="off" onChange={(e) => setText(e.target.value)} /><div className="row"><button type="submit" className="go" disabled={!text.trim()}>{typing === 'words' ? 'Keep it' : 'Add'}</button><button type="button" onClick={() => setTyping(null)}>Never mind</button></div></form>;
  if (!m) return <div className="next meet" style={{ top: F.H * 0.28 }}><h1>Bring in a meeting</h1><p>Paste the notes, and each thing someone agreed to do waits here for your yes.</p><div className="row"><button type="button" className="go" onClick={onBring}>Bring one in</button></div></div>;

  const day = item?.date ? daysFrom(fromKey(item.date), lifeDay(now)) : null, had = item && already(item.title, tasks), chosen = item?.who ? people.indexOf(item.who) : -1, top = seats.under;
  const others = [...new Set(kept.flatMap((i) => (i.who && i.who !== ME ? [i.who] : [])))], mine = kept.filter((i) => i.who === ME).length;
  return (
    <div ref={box} className="meeting">
      <div className="table" aria-hidden="true" style={{ left: F.W / 2, top: top - 30, width: Math.min(F.W * (F.small ? 1.25 : 0.72), F.small ? 980 : 1250) }} />
      {item && chosen >= 0 && <svg className="threads" aria-hidden="true" viewBox={`0 0 ${F.W} ${F.H}`}><path className="toward" d={`M${F.W / 2} ${top + 34}Q${(F.W / 2 + seats.spots[chosen][0]) / 2} ${Math.max(top + 34, seats.spots[chosen][1]) + 30} ${seats.spots[chosen].join(' ')}`} /></svg>}
      <div className="seats" role="group" aria-label={item ? 'Who has this one?' : 'Who was there'}>
        {people.map((who, i) => {
          const its = kept.filter((k) => k.who === who), name = nameOf(who);
          return (
            <button key={who} type="button" className="seat" aria-pressed={item ? item.who === who : undefined} disabled={!item} aria-label={`${name}${its.length ? `, has ${its.length}` : ''}`} style={{ left: seats.spots[i][0], top: seats.spots[i][1], '--d': `${seats.d}px`, '--f': `${letters(name, seats.d).toFixed(1)}px` } as React.CSSProperties} onClick={() => item && onChange(item, { who })}>
              {its.slice(0, 8).map((k, n) => { const src = ballOf(k, look); return <span key={k.id} className="round" aria-hidden="true" style={{ '--at': n / Math.min(8, its.length), '--wait': still ? '0s' : '.72s' } as React.CSSProperties}>{src ? <img alt="" src={src} /> : <u />}</span>; })}
              <b>{name}</b>
            </button>
          );
        })}
      </div>
      <div className="mid" style={{ top }}>
        {item ? <>
          {ballOf(item, look) ? <img ref={ball} key={item.id} className="now" alt="" src={ballOf(item, look)} /> : <u key={item.id} className="now" />}
          <section className="next meet" aria-label="One thing from the meeting" key={`card ${item.id}`}>
            <p className="from">{m.title}. {waiting.length === 1 ? 'Last one' : `${waiting.length} to go`}</p>
            {form ?? <>
              <h1>{item.title}</h1>
              {item.heard && item.heard.replace(/[.?!]$/, '').toLowerCase() !== item.title.toLowerCase() && <p className="heard-it">{item.by ? `${nameOf(item.by)} said: ` : ''}“{item.heard}”</p>}
              <p className="for">{item.unclear ? item.unclear.ask : `${day == null ? 'No day was given' : `For ${sayDay(day, now).replace(/^(T(?=o)|Y|L)/, (c) => c.toLowerCase())}${item.time ? ` at ${sayTime(item.time)}` : ''}`}.`}{!item.who && !item.unclear ? ' Who is it for?' : ''}{had && !had.who ? ` You already have “${had.title}”.` : ''}</p>
              <div className="row">
                {item.unclear ? item.unclear.days.map((k) => <button key={k} type="button" className="go" onClick={() => onChange(item, { date: k, unclear: null })}>{sayExactDay(daysFrom(fromKey(k), lifeDay(now)), now)}</button>)
                  : item.who ? <button type="button" className="go" onClick={() => onYes([item])}>{item.who === ME ? 'Yes, that’s mine' : `Yes, that’s ${item.who.split(' ')[0]}’s`}</button>
                  : <button type="button" className="go" onClick={() => onChange(item, { who: ME })}>I’ve got it</button>}
                <button type="button" onClick={() => onNo(item)}>Leave it out</button>
              </div>
              <div className="little"><button type="button" onClick={() => { setText(item.title); setTyping('words'); }}>Edit</button><button type="button" onClick={() => setTyping('person')}>Someone else</button>{ready.length > 1 && <button type="button" onClick={() => onYes(ready)}>Yes to all {ready.length}</button>}</div>
            </>}
          </section>
        </> : (
          <section className="next meet" aria-label="What came out of the meeting">
            <p className="from">{m.title}</p>
            {form ?? <>
              <h1>{kept.length ? 'That’s all of it' : 'Nothing kept from this one'}</h1>
              {kept.length > 0 && <p>{[mine && `${mine} ${mine === 1 ? 'is' : 'are'} yours`, others.length && `${kept.length - mine} ${kept.length - mine === 1 ? 'is' : 'are'} with ${listOf(others)}`].filter(Boolean).join('. ').replace(/^./, (c) => c.toUpperCase())}.{others.length > 0 && ' Nothing was sent to anyone.'}</p>}
              <div className="row"><button type="button" className="go" onClick={onSee}>See my tasks</button><button type="button" onClick={onBring}>Bring in another</button></div>
              <div className="little">{others.slice(0, 4).map((who) => <button key={who} type="button" onClick={() => onCopy(who)}>Copy {who.split(' ')[0]}’s part</button>)}<button type="button" onClick={() => setTyping('line')}>It missed one</button></div>
            </>}
          </section>
        )}
        {(waiting.length > 1 || out.length > 0) && (
          <div className="queue" role="group" aria-label="The rest">
            {waiting.filter((i) => i !== item).map((i) => { const src = ballOf(i, look); return <button key={i.id} type="button" title={i.title} aria-label={`Go to “${i.title}”`} onClick={() => onPick(i.id)}>{src ? <img alt="" src={src} /> : <u />}</button>; })}
            {out.map((i) => { const src = ballOf(i, look); return <button key={i.id} type="button" className="out" title={`Left out: ${i.title}`} aria-label={`Left out: “${i.title}”. Look again`} onClick={() => onPick(i.id)}>{src ? <img alt="" src={src} /> : <u />}</button>; })}
          </div>
        )}
      </div>
    </div>
  );
}

const TOO_BIG = 2_000_000;
/** Where a meeting's words go in. They are read on this device and not kept. */
export function MeetingSheet({ now, me, inside, onUse, onClose }: { now: Date; /** What they were called last time. */ me: string; inside: HTMLElement | null; onUse: (r: Reading, me: string) => void; onClose: () => void }) {
  const [text, setText] = useState(''), [picked, setPicked] = useState<string | null>(null), [trouble, setTrouble] = useState(''), file = useRef<HTMLInputElement>(null);
  const words = useDeferredValue(text), first = useMemo(() => readMeeting(words, { now }), [words, now]), names = first.speakers.length ? first.speakers : first.people;
  const known = names.find((n) => sameName(n, me)) ?? null, self = picked ?? known, must = first.speakers.length > 0 && self == null;
  const r = useMemo(() => (self ? readMeeting(words, { now, me: self }) : first), [words, now, self, first]);
  const whose = [...new Set(r.items.map((i) => i.who))], who = [...(whose.includes(ME) ? ['you'] : []), ...whose.filter((w): w is string => !!w && w !== ME)];
  const put = (t: string) => { setText(t); setPicked(null); setTrouble(''); };
  const open = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > TOO_BIG) { setTrouble('That file is too long to read here. Paste the part you need.'); return; }
    const t = await f.text().catch(() => '');
    if (!t.trim() || t.includes('\u0000')) setTrouble('I can only read plain words: .txt, .md, .vtt or .srt.'); else put(t);
  };
  return (
    <Sheet title="Bring in a meeting" middle autoFocus inside={inside} onClose={onClose}>
      <p>Paste the notes or the transcript. It’s read right here, and nothing is sent to anyone.</p>
      <form className="bring" onSubmit={(e) => { e.preventDefault(); if (r.items.length && !must) onUse(r, self ?? ''); }}>
        <textarea aria-label="The meeting’s notes or transcript" autoFocus rows={7} placeholder={'Dana: I’ll send the contract by Wednesday.\nYou: Great, I’ll write the headline tomorrow.'} value={text} maxLength={200000} onChange={(e) => put(e.target.value)} />
        <input ref={file} type="file" accept=".txt,.md,.vtt,.srt,text/plain,text/vtt" hidden aria-hidden="true" tabIndex={-1} onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ''; }} />
        {!text.trim() && <div className="adds"><button type="button" onClick={() => file.current?.click()}>Open a file</button>{SAMPLES.map((s) => <button key={s.name} type="button" onClick={() => { put(s.text); if (s.me) setPicked(s.me); }}>Sample: {s.name.toLowerCase()}</button>)}</div>}
        {trouble && <p role="alert">{trouble}</p>}
        {words.trim() && names.length > 0 && <div className="which-one"><h2 id="which-one">Which one is you?</h2><div className="adds" role="group" aria-labelledby="which-one">{names.slice(0, 12).map((n) => <button key={n} type="button" aria-pressed={self === n} onClick={() => setPicked(self === n && picked ? '' : n)}>{n}</button>)}<button type="button" aria-pressed={self === ''} onClick={() => setPicked('')}>None of them</button></div></div>}
        {words.trim() && <p className="found" role="status">{r.items.length ? `${r.items.length} ${r.items.length === 1 ? 'thing' : 'things'} to go through${who.length ? `, for ${listOf(who)}` : ''}.${r.more ? ` ${r.more} more didn’t fit, so bring those in on their own.` : ''}` : 'I couldn’t find anything someone agreed to do. A line like “Dana: send the contract by Friday” works best.'}</p>}
        <div className="ends"><button type="submit" className="go" disabled={!r.items.length || must}>Go through {r.items.length === 1 ? 'it' : 'them'}</button></div>
      </form>
    </Sheet>
  );
}
