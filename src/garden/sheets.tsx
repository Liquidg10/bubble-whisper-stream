import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Link } from 'react-router-dom';
import { AREAS, AREA_IDS, CREATURES, LOOK_IDS, LOOKS, thumbUrl, type AreaId } from './areas';
import { daysFrom, isStarted, LEVELS, listOf, newStep, sayDay, sayExactDay, sayLength, sayWhen, stepsDone, sayAlong, sayTrail, stageOf, STAGES, whyHere, type Change, type GardenTask, type Level, type NewTask, type Touch } from './model';
import { Ball, Choice, Face, Orb, Pin, Track } from './pieces';
import type { GardenSettings } from './settings';
import { canSpeak } from './speech';
import { fromKey, lifeDay, readThought, sayTime } from './thinking';

/** A sheet over the garden. Esc, the backdrop and Close all put it away. */
export function Sheet({ title, middle, hideTitle, autoFocus, inside, onClose, children }: { title: string; middle?: boolean; hideTitle?: boolean; /** Put the cursor in the first field. Off by default, so a phone's keyboard stays down. */ autoFocus?: boolean; inside: HTMLElement | null; onClose: () => void; children: React.ReactNode }) {
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) onClose(); }}>
      <Dialog.Portal container={inside}>
        <Dialog.Overlay className="veil" />
        <Dialog.Content className={`sheet ${middle ? 'mid' : ''}`} aria-describedby={undefined} tabIndex={-1} onOpenAutoFocus={(e) => { if (autoFocus) return; e.preventDefault(); (e.currentTarget as HTMLElement).focus({ preventScroll: true }); }}>
          <Dialog.Title className={hideTitle ? 'sr-only' : ''}>{title}</Dialog.Title>
          {children}
          <Dialog.Close className="x">Close</Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Words that save themselves when you leave them. */
function Words({ value, label, placeholder, big, onSave }: { value: string; label: string; placeholder?: string; big?: boolean; onSave: (v: string) => void }) {
  const [text, setText] = useState(value), latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  useEffect(() => setText(value), [value]);
  const save = () => { const t = latest.current.text.trim(); if (t !== latest.current.value) latest.current.onSave(t); };
  // Closing the sheet with the words still open keeps them too.
  useEffect(() => () => save(), []);
  return <input type="text" className={big ? 'big' : 'words'} aria-label={label} placeholder={placeholder} value={text} maxLength={160} autoComplete="off" onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

export function Notes({ value, label = 'Notes', placeholder = 'Paste an email or a list, anything you’ll want to read later.', most = 20000, onSave }: { value: string; label?: string; placeholder?: string; most?: number; onSave: (v: string) => void }) {
  const [text, setText] = useState(value), latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  useEffect(() => setText(value), [value]);
  const save = () => { const t = latest.current.text.trim(); if (t !== latest.current.value) latest.current.onSave(t); };
  useEffect(() => () => save(), []);
  return <textarea aria-label={label} placeholder={placeholder} value={text} rows={Math.min(8, Math.max(2, text.split('\n').length + 1, Math.ceil(text.length / 44)))} maxLength={most} onChange={(e) => setText(e.target.value)} onBlur={save} />;
}

const LEVEL_DAY: Record<Level, number | null> = { 0: 0, 1: 3, 2: 12, 3: null };
const LENGTHS = [[10, '10 min'], [30, '30 min'], [60, '1 hour'], [180, 'Longer']] as const;
const lengthOf = (m: number | null) => (m == null ? null : m <= 10 ? 10 : m <= 30 ? 30 : m <= 60 ? 60 : 180);

/** Ticks right away, then follows what was saved. */
function Tick({ done, title, onTick }: { done: boolean; title: string; onTick: (done: boolean) => void }) {
  const [on, setOn] = useState(done);
  useEffect(() => { setOn(done); }, [done]);
  return <label><input type="checkbox" checked={on} onChange={(e) => { setOn(e.target.checked); onTick(e.target.checked); }} /><span>{title}</span></label>;
}

interface TaskSheetProps {
  task: GardenTask; tasks: GardenTask[]; now: Date; friends: boolean; inside: HTMLElement | null;
  onChange: (change: Change, glad?: boolean) => void;
  onTouch: (area: AreaId, to: { on: boolean; why?: string; takes?: boolean }) => void;
  onUntie: (linkId: string, ownerId: string) => void;
  onTie: (id: string) => void;
  /** One small way to begin, when there are no steps yet. */
  idea: string | null;
  onDone: () => void; onRemove: () => void; onAtom: () => void; onRead: () => void; onParts: () => void; onOpen: (id: string) => void; onClose: () => void;
}
export function TaskSheet({ task: t, tasks, now, friends, inside, idea, onChange, onTouch, onUntie, onTie, onDone, onRemove, onAtom, onRead, onParts, onOpen, onClose }: TaskSheetProps) {
  const [step, setStep] = useState(''), [tying, setTying] = useState(false);
  const trail = sayTrail(t, now);
  const free = AREA_IDS.filter((a) => !t.touches.some((x) => x.area === a));
  const addStep = () => { if (!step.trim()) return; onChange({ steps: [...t.steps, newStep(step.trim())] }); setStep(''); };
  const pickDate = (key: string) => { if (key) onChange({ day: Math.round((fromKey(key).getTime() - lifeDay(now).getTime()) / 864e5), time: t.time }); };
  const dateValue = t.day == null ? '' : (() => { const d = lifeDay(now); d.setDate(d.getDate() + t.day); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
  return (
    <Sheet title={t.title} hideTitle inside={inside} onClose={onClose}>
      <Words big value={t.title} label="What it’s called" onSave={(title) => { if (title) onChange({ title }); }} />
      <p>{[sayLength(t.minutes), sayAlong(t).toLowerCase(), t.spent > 0 && `${sayLength(t.spent)} on it so far`].filter(Boolean).join(', ').replace(/^./, (c) => c.toUpperCase())}</p>

      <h2>How far along</h2>
      <Track along={t.along} />
      <Choice label="How far along" value={stageOf(t.along)} options={STAGES.slice(0, 4).map(([, name], i) => [i, name] as const)} onPick={(i) => onChange({ along: STAGES[i][0] }, i > stageOf(t.along))} />
      {trail && <p>{trail}</p>}

      <h2>Who has it</h2>
      <Words value={t.who ?? ''} label="Who has it" placeholder="You do. Type a name to hand it over." onSave={(who) => onChange({ who: who || null })} />
      {t.who && <p>{t.who} has this one, so it stays out of your way, under Waiting on others. <button type="button" className="less" onClick={() => onChange({ who: null })}>It’s mine</button></p>}

      <h2>When</h2>
      {t.fixed ? <p>{sayWhen(t, now)}. It comes from your calendar, so its day changes there.</p> : <>
        <Choice label="When" value={Math.max(1, t.level) as Level} options={LEVELS.slice(1).map((n, i) => [(i + 1) as Level, n] as const)} onPick={(l) => { if (l !== Math.max(1, t.level)) onChange({ day: LEVEL_DAY[l], time: null }); }} />
        <div className="when">
          <p>{whyHere(t, now)}</p>
          <label className="date">Pick a day<input type="date" value={dateValue} onChange={(e) => pickDate(e.target.value)} /></label>
        </div>
      </>}
      <button type="button" className="plain pinit" aria-pressed={isStarted(t)} onClick={() => onChange({ working: !isStarted(t) })}>{isStarted(t) ? 'Working on it now' : 'I’m working on it'}</button>{' '}
      <button type="button" className="plain pinit" aria-pressed={t.pinned} onClick={() => onChange({ pin: !t.pinned })}><Pin />{t.pinned ? 'Pinned to the top' : 'Pin it to the top'}</button>

      <h2>Notes</h2>
      <Notes value={t.notes} onSave={(notes) => onChange({ notes })} />
      {t.notes && <button type="button" className="plain" onClick={onRead}>Hold it up to read</button>}

      <h2>What it does for you</h2>
      {t.touches.map((x) => <TouchRow key={x.area} touch={x} friends={friends} onTouch={(to) => onTouch(x.area, to)} />)}
      {t.others.length > 0 && <p>Also tied to {listOf(t.others)}.</p>}
      <div className="adds" role="group" aria-label="Add a part of life">{free.map((a) => <button key={a} type="button" onClick={() => onTouch(a, { on: true })}><Face area={a} friends={friends} />{AREAS[a].name}</button>)}<button type="button" className="own" onClick={onParts}>Name your own</button></div>

      <h2>Steps</h2>
      <ul className="steps">
        {t.steps.map((s) => (
          <li key={s.id}>
            <Tick done={s.done} title={s.title} onTick={(done) => onChange({ steps: t.steps.map((o) => (o.id === s.id ? { ...o, done } : o)) }, done)} />
            <button type="button" className="less" aria-label={`Take out “${s.title}”`} onClick={() => onChange({ steps: t.steps.filter((o) => o.id !== s.id) })}>Take out</button>
          </li>
        ))}
      </ul>
      <form className="newstep" onSubmit={(e) => { e.preventDefault(); addStep(); }}>
        <input type="text" className="words" aria-label="Add a step" placeholder={t.steps.length ? 'What’s after that?' : 'What’s the first tiny thing?'} value={step} maxLength={120} autoComplete="off" onChange={(e) => setStep(e.target.value)} />
        {step.trim() && <button type="submit">Add</button>}
      </form>
      {idea && !t.steps.length && !step && <div className="idea"><span>Maybe start with: {idea.replace(/^./, (c) => c.toLowerCase())}</span><button type="button" onClick={() => onChange({ steps: [newStep(idea)] })}>Use it</button></div>}

      <h2>Tied to</h2>
      {t.ties.map((tie) => {
        const other = tasks.find((x) => x.id === tie.id);
        return other && <div key={tie.linkId} className="link"><button type="button" onClick={() => onOpen(tie.id)}><b>{other.title}</b><span>{tie.why}</span></button><button type="button" className="less" aria-label={`Untie “${other.title}”`} onClick={() => onUntie(tie.linkId, tie.ownerId)}>Untie</button></div>;
      })}
      {tying
        ? <select aria-label="Which task?" autoFocus defaultValue="" onChange={(e) => { onTie(e.target.value); setTying(false); }} onBlur={() => setTying(false)}><option value="" disabled>Which task?</option>{tasks.filter((x) => x.id !== t.id && !t.ties.some((y) => y.id === x.id)).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select>
        : tasks.length > t.ties.length + 1 && <button type="button" className="plain" onClick={() => setTying(true)}>Tie it to another task</button>}

      <h2>How long it takes</h2>
      <Choice label="How long it takes" value={lengthOf(t.minutes)} options={LENGTHS} onPick={(minutes) => onChange({ minutes })} />
      <h2>Does it need more attention?</h2>
      <Choice label="Does it need more attention?" value={t.matters} options={[[true, 'Yes, make it red'], [false, 'Not really']]} onPick={(matters) => onChange({ matters })} />

      <div className="ends"><button type="button" className="go" onClick={onDone}>Done</button><button type="button" onClick={onAtom}>See it in Atoms</button><button type="button" onClick={onRemove}>Remove</button></div>
    </Sheet>
  );
}

function TouchRow({ touch: x, friends, onTouch }: { touch: Touch; friends: boolean; onTouch: (to: { on: boolean; why?: string; takes?: boolean }) => void }) {
  const name = AREAS[x.area].name;
  if (!x.sure) return (
    <div className="touch maybe">
      <Face area={x.area} friends={friends} />
      <div><b>Maybe {name}</b>{x.why && <span>{x.why}</span>}<div className="yesno"><button type="button" aria-label={`Yes, it’s for ${name}`} onClick={() => onTouch({ on: true })}>Yes</button><button type="button" aria-label={`No, it isn’t for ${name}`} onClick={() => onTouch({ on: false })}>No</button></div></div>
    </div>
  );
  return (
    <div className="touch">
      <Face area={x.area} friends={friends} />
      <div>
        <b>{x.takes ? `Takes from ${name}` : name}</b>
        <Words value={x.why} label={`What it does for ${name}`} placeholder={x.takes ? 'What does it take?' : 'What does it do there?'} onSave={(why) => onTouch({ on: true, why })} />
        <div className="quiet"><button type="button" className="less" onClick={() => onTouch({ on: true, takes: !x.takes })}>{x.takes ? 'It helps instead' : 'It takes from this instead'}</button><button type="button" className="less" aria-label={`Take ${name} off`} onClick={() => onTouch({ on: false })}>Take off</button></div>
      </div>
    </div>
  );
}

const EXAMPLE = 'Pay the water bill Friday';
export function AddSheet({ now, look, friends, inside, onAdd, onTalk, onClose }: { now: Date; look: GardenSettings['look']; friends: boolean; inside: HTMLElement | null; onAdd: (t: NewTask) => void; onTalk: () => void; onClose: () => void }) {
  const [text, setText] = useState(''), [picked, setPicked] = useState<AreaId[] | null>(null);
  const read = useMemo(() => readThought(text.trim() || EXAMPLE, now), [text, now]);
  const away = (key: string) => daysFrom(fromKey(key), lifeDay(now)), unclear = text.trim() ? read.unclear : null;
  const day = read.date ? away(read.date) : null, areas = picked ?? read.areas;
  const touches = areas.map((area): Touch => ({ area, sure: true, why: '', takes: false }));
  const add = (on = day) => { if (text.trim()) onAdd({ title: read.title, day: on, time: read.time, minutes: read.minutes, areas }); };
  return (
    <Sheet title="Add a task" middle autoFocus inside={inside} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (unclear) (e.currentTarget.querySelector('.which button') as HTMLElement)?.focus(); else add(); }}>
        <input type="text" className="big" aria-label="What is it?" placeholder={EXAMPLE} value={text} maxLength={300} autoComplete="off" autoFocus onChange={(e) => setText(e.target.value)} />
        <div className="prev" style={text.trim() ? undefined : { opacity: 0.55 }}>
          <Orb task={{ title: read.title, touches, steps: [] }} look={look} d={108} />
          <div><b>{unclear ? unclear.ask : day == null ? 'No date' : sayDay(day, now)}{!unclear && read.time ? ` at ${sayTime(read.time)}` : ''}</b>{read.minutes ? <><br />{sayLength(read.minutes)}</> : null}<br />{areas.length ? listOf(areas.map((a) => AREAS[a].name)) : 'Which part of life?'}</div>
        </div>
        {text.trim() && <div className="adds" role="group" aria-label="Parts of life">{AREA_IDS.map((a) => <button key={a} type="button" aria-pressed={areas.includes(a)} onClick={() => setPicked(areas.includes(a) ? areas.filter((x) => x !== a) : [...areas, a])}><Face area={a} friends={friends} />{AREAS[a].name}</button>)}</div>}
        {unclear && <div className="ends which" role="group" aria-label={unclear.ask}>{unclear.days.map((key) => <button key={key} type="button" className="go" onClick={() => add(away(key))}>{sayExactDay(away(key), now)}</button>)}</div>}
        <div className="ends">{!unclear && <button type="submit" className="go" disabled={!text.trim()}>Add it</button>}<button type="button" onClick={onTalk}>Say it instead</button></div>
      </form>
    </Sheet>
  );
}

/** Two questions, one task at a time. */
export function SortSheet({ task, at, of, look, inside, onAnswer, onClose }: { task: GardenTask; at: number; of: number; look: GardenSettings['look']; inside: HTMLElement | null; onAnswer: (matters: boolean, soon: boolean) => void; onClose: () => void }) {
  const [matters, setMatters] = useState<boolean | null>(null), first = matters == null;
  return (
    <Sheet title="Help me sort" hideTitle middle inside={inside} onClose={onClose}>
      <div className="ask">
        <Orb task={task} look={look} d={150} />
        <h3 aria-live="polite">{first ? 'Does this one need more attention?' : 'Does it have to be soon?'}</h3>
        <p>{at} of {of}</p>
        <div className="ends">{first ? <><button type="button" onClick={() => setMatters(true)}>Yes, make it red</button><button type="button" onClick={() => setMatters(false)}>Not really</button></> : <><button type="button" onClick={() => onAnswer(matters, true)}>Soon</button><button type="button" onClick={() => onAnswer(matters, false)}>It can wait</button></>}</div>
      </div>
    </Sheet>
  );
}

export function YoursSheet({ settings: s, onChange, canListen, helperNote, lastChange, onUndo, onParts, onFolds, onOldHome, inside, onClose }: { settings: GardenSettings; onParts: () => void; /** The change undo would take back. */ lastChange: string | null; onUndo: () => void; onChange: (next: Partial<GardenSettings>) => void; canListen: boolean; helperNote: string | null; onFolds: () => void; onOldHome: (() => void) | null; inside: HTMLElement | null; onClose: () => void }) {
  return (
    <Sheet title="Make it yours" inside={inside} onClose={onClose}>
      <p>There’s no standard way to think, so nothing here is the right setting.</p>
      {lastChange && <div className="idea"><span>Last change: {lastChange}</span><button type="button" onClick={onUndo}>Undo</button></div>}
      <h2>Your parts of life</h2>
      <button type="button" className="yourparts" aria-label={`Change your parts of life: ${listOf(AREA_IDS.map((a) => AREAS[a].name))}`} onClick={onParts}><span aria-hidden="true">{AREA_IDS.map((a) => <Ball key={a} color={AREAS[a].color} />)}</span><b>{AREA_IDS.map((a) => AREAS[a].name).join(', ')}</b><u>Change them</u></button>
      <h2>Look</h2>
      <div className="looks" role="group" aria-label="Look">
        {LOOK_IDS.map((k) => (
          <button key={k} type="button" aria-pressed={s.look === k} onClick={() => onChange({ look: k })}>
            <i style={k === 'plain' ? undefined : { backgroundImage: `url(${thumbUrl(k)})` }}>{k === 'plain' && <span className="pdots">{AREA_IDS.map((a) => <u key={a} style={{ background: AREAS[a].tint[0] }} />)}</span>}</i>
            <b>{LOOKS[k].name}</b><span>{LOOKS[k].note}</span>
          </button>
        ))}
      </div>
      {CREATURES && <>
        <h2>Creatures</h2>
        <Choice label="Creatures" value={s.friends} options={[[true, 'Living here'], [false, 'Not here']]} onPick={(friends) => onChange({ friends })} />
        {s.look === 'plain' && s.friends && <p className="small">They stay out of the plain look.</p>}
      </>}
      <h2>Movement</h2>
      <Choice label="Movement" value={s.move} options={[[0, 'Still'], [1, 'Gentle'], [2, 'Lively']]} onPick={(move) => onChange({ move })} />
      <h2>How much at once</h2>
      <Choice label="How much at once" value={s.crowd} options={[['few', '5 tasks'], ['some', '8 tasks'], ['all', 'What fits']]} onPick={(crowd) => onChange({ crowd })} />
      <h2>Timer</h2>
      <Choice label="Work for" value={s.work} options={[[15, '15 minutes'], [25, '25 minutes'], [45, '45 minutes']]} onPick={(work) => onChange({ work })} /><div className="space" />
      <Choice label="Then a break of" value={s.rest} options={[[5, '5 minute break'], [10, '10 minute break']]} onPick={(rest) => onChange({ rest })} /><div className="space" />
      <Choice label="When the time is up" value={s.chime} options={[[true, 'A soft chime'], [false, 'No sound']]} onPick={(chime) => onChange({ chime })} />
      <p className="small">After four stretches of work the break is three times as long.</p>
      <h2>Contrast</h2>
      <Choice label="Contrast" value={s.contrast} options={[['normal', 'Natural'], ['strong', 'Strong']]} onPick={(contrast) => onChange({ contrast })} />
      <h2>Light</h2>
      <Choice label="Light" value={s.light} options={[['day', 'Day'], ['evening', 'Evening']]} onPick={(light) => onChange({ light })} />
      <h2>Words</h2>
      <Choice label="Size of words" value={s.text} options={[['normal', 'Regular'], ['large', 'Larger']]} onPick={(text) => onChange({ text })} />
      <div className="space" />
      <Choice label="Letters" value={s.letters} options={[['look', 'Match the look'], ['legible', 'Extra clear letters']]} onPick={(letters) => onChange({ letters })} />
      <h2>Talking</h2>
      <Choice label="Typing" value={s.letterOpens} options={[[true, 'Just start typing'], [false, 'Press Type first']]} onPick={(letterOpens) => onChange({ letterOpens })} /><div className="space" />
      {canSpeak() && <><Choice label="Answers when you talk" value={s.loud} options={[[false, 'Answers in words'], [true, 'Out loud too']]} onPick={(loud) => onChange({ loud })} /><div className="space" /></>}
      {helperNote && <Choice label="Longer sentences" value={s.helper === true} options={[[false, 'Plain requests only'], [true, 'AI helper too']]} onPick={(helper) => onChange({ helper })} />}
      <p className="small">{canListen ? 'Your browser turns speech into words, and some browsers send the sound to their maker to do it. ' : ''}Plain requests are worked out on this device.{helperNote ? ` ${helperNote.replace(/^That one needs the AI helper\. It sends/, 'The AI helper sends')}` : ''}</p>
      <h2>The rest of the app</h2>
      <nav className="rest" aria-label="The rest of the app"><Link to="/calendar">Calendar</Link><Link to="/reminders">Reminders</Link><Link to="/reflection">Reflect</Link><Link to="/search">Search</Link><Link to="/settings">Settings</Link></nav>
      <div className="ends"><button type="button" onClick={onFolds}>Where each view went</button>{onOldHome && <button type="button" onClick={onOldHome}>Use the old home</button>}</div>
    </Sheet>
  );
}

const FOLDS: [string, string][] = [
  ['Matrix', 'Bubbles. What matters more floats higher and what’s sooner sits further left, with no boxes to choose between.'],
  ['Board', 'How far along, on every task. It shows where something started and how far it has come. Columns you named yourself are still in the old Board.'],
  ['Pinboard', 'Drag a bubble up or down and it stays at that height.'],
  ['List', 'Line them up, in Bubbles. This week, then what you’re working on, then the rest. Press a number and it’s done.'],
  ['Calendar', 'Day by day, in Bubbles, and the rings in Atoms. Hours and months are still in Calendar.'],
  ['Timeline', 'What you finished this week is at the end of the list. The moods it used to show were guesswork, so they’re gone.'],
];
export function FoldsSheet({ inside, onClose }: { inside: HTMLElement | null; onClose: () => void }) {
  return <Sheet title="Where each view went" inside={inside} onClose={onClose}><dl className="fold">{FOLDS.map(([a, b]) => <React.Fragment key={a}><dt>{a}</dt><dd>{b}</dd></React.Fragment>)}</dl></Sheet>;
}

/** What everything they do is for. Theirs to word, and theirs to leave alone. */
export function MiddleSheet({ value, inside, onSave, onParts, onClose }: { value: string; onParts: () => void; inside: HTMLElement | null; onSave: (v: string) => void; onClose: () => void }) {
  const [text, setText] = useState(value);
  return (
    <Sheet title="What goes in the middle?" middle autoFocus inside={inside} onClose={onClose}>
      <p>Who you want to be, or what it’s all for. Everything you finish goes round it.</p>
      <form className="bring" onSubmit={(e) => { e.preventDefault(); onSave(text.trim().slice(0, 30)); }}>
        <input type="text" className="big" autoFocus aria-label="What goes in the middle" placeholder="A good dad" value={text} maxLength={30} autoComplete="off" onChange={(e) => setText(e.target.value)} />
        <div className="ends"><button type="submit" className="go">Keep it</button>{value && <button type="button" onClick={() => onSave('')}>Just me</button>}<button type="button" onClick={onParts}>Name the parts around it</button></div>
      </form>
    </Sheet>
  );
}
