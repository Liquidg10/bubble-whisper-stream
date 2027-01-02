import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AREAS, AREA_IDS, atomSceneUrl, CREATURES, faceUrl, isArea, LOOKS, sceneUrl, type AreaId } from './areas';
import type { Helper } from './helper';
import { FRIEND_ORDER, frameOf, friendSpot, layBubbles, layLife } from './layout';
import { areasOf, changeBubble, firstStep, isStarted, listOf, lookLike, mainArea, newBubble, daysFrom, sayDay, sayWhen, stepsDone, tieBubbles, touchBubble, untieBubble, weightOf, type Change, type GardenTask, type NewTask } from './model';
import { LookContext, startedWordOf } from './pieces';
import { useGardenSettings, type GardenSettings } from './settings';
import { AddSheet, FoldsSheet, MiddleSheet, SortSheet, TaskSheet, YoursSheet } from './sheets';
import { browserEar, type MakeEar } from './speech';
import { loadGardenFonts } from './loadGardenFonts';
import { doneLine, type Op, type Plan } from './talk';
import { TalkBar } from './TalkBar';
import { Troupe } from './troupe';
import { useGardenTasks, type Draft, type Undone } from './useGardenTasks';
import { Reader, type Reading } from './Reader';
import { celebrate, type From } from './celebrate';
import { ME, partOf, readMeeting, sameName } from './meeting';
import { LifeView } from './LifeView';
import { MeetingSheet, MeetingView } from './MeetingView';
import { NAME } from './name';
import { fromKey, lifeDay } from './thinking';
import { readyIn } from './table';
import { useMeetings, waitingIn, type Item } from './useMeetings';
import { addPart, changeParts, lastPartsChange, movePart, namePart, takeOut, undoParts, useParts } from './parts';
import { PartsSheet } from './PartsSheet';
import { restFor, sayLeft, useTimer } from './timer';
import { useReturn } from './useReturn';
import { useTalk } from './useTalk';
import { BubblesView, DaysView, FocusView, HomeView, ListView, OneAtomView, type Moved, type ViewProps } from './views';
import './garden.css';

/** Some frames turn the clipboard off, so the older way is tried as well. */
const copyWords = async (words: string) => {
  try { await navigator.clipboard.writeText(words); } catch {
    const box = Object.assign(document.createElement('textarea'), { value: words });
    document.body.append(box); box.select();
    const copied = document.execCommand('copy');
    box.remove();
    if (!copied) throw new Error('not copied');
  }
};

type Screen = 'home' | 'bubbles' | 'atoms' | 'focus' | 'meeting';
type Open = { kind: 'task'; id: string } | { kind: 'add' } | { kind: 'meeting' } | { kind: 'middle' } | { kind: 'parts'; at: AreaId | null } | { kind: 'yours' } | { kind: 'folds' } | { kind: 'sort'; ids: string[]; at: number };
const SORT_AT_ONCE = 5;
const UNDONE: Record<Undone, string> = { back: 'Put back.', none: 'There’s nothing to put back.', changed: 'That one has changed since, so I left it alone.', failed: 'That didn’t save. Nothing changed, so try it again.' };
/** A reload this soon after a change still offers to undo it. */
const JUST_NOW = 10 * 60_000;
const screenOf = (hash: string): Screen => (hash === '#bubbles' ? 'bubbles' : hash === '#atoms' ? 'atoms' : hash === '#meeting' ? 'meeting' : 'home');

function useSize() {
  const [size, setSize] = useState(() => ({ W: window.innerWidth, H: window.innerHeight }));
  useEffect(() => {
    let wait: ReturnType<typeof setTimeout>;
    const fit = () => { clearTimeout(wait); wait = setTimeout(() => setSize((s) => {
      // A phone's keyboard makes the window shorter. The garden stays put behind it.
      const typing = document.activeElement instanceof HTMLInputElement && window.innerWidth === s.W;
      return typing || (s.W === window.innerWidth && s.H === window.innerHeight) ? s : { W: window.innerWidth, H: window.innerHeight };
    }), 120); };
    window.addEventListener('resize', fit);
    return () => { clearTimeout(wait); window.removeEventListener('resize', fit); };
  }, []);
  return size;
}

export interface GardenProps {
  makeEar?: MakeEar;
  helper?: Helper | null;
  /** The app's own wish for less movement, on top of the garden's setting and the device's. */
  still?: boolean;
  onOldHome?: (() => void) | null;
}

export function Garden({ makeEar = browserEar, helper = null, still = false, onOldHome = null }: GardenProps) {
  const { tasks, finished, now, loading, change, undo, bubble, lastChange } = useGardenTasks();
  const parts = useParts();
  const [back, settleIn] = useReturn(now);
  const [settings, setSettings] = useGardenSettings();
  const { W, H } = useSize();
  const [screen, setScreen] = useState<Screen>(() => screenOf(window.location.hash));
  const [shape, setShape] = useState<'soon' | 'days' | 'list'>('soon');
  const [picked, setFocus] = useState<AreaId | null>(null), focus = isArea(picked) ? picked : null;
  const [center, setCenter] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [skip, setSkip] = useState(0);
  const [open, setOpen] = useState<Open | null>(null);
  const [note, setNote] = useState<{ text: string; undo: boolean } | null>(null);
  const [touched, setTouched] = useState<Map<string, number>>(() => new Map());
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const [reading, setReading] = useState<Reading | null>(null);
  const last = useRef<string | null>(null), lastOp = useRef<Op | null>(null), [first, setFirst] = useState(''), noteTimer = useRef<ReturnType<typeof setTimeout>>(), talkButton = useRef<HTMLButtonElement>(null);
  const [troupe] = useState(() => new Troupe());

  const calm = !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const move = still ? 0 : settings.move, friends = CREATURES && settings.friends && settings.look !== 'plain';
  const F = useMemo(() => frameOf(W, H, friends, settings.text === 'large'), [W, H, friends, settings.text]);
  const centered = tasks.find((t) => t.id === center) ?? null;
  const shown: Screen = screen === 'focus' && !centered ? 'home' : screen;
  const life = shown === 'atoms' && !centered, today = useMemo(() => { const from = lifeDay(now).getTime(); return finished.filter((f) => !f.who && f.at >= from); }, [finished, now]);
  const inBox = shown !== 'atoms' && !(shown === 'bubbles' && shape === 'list' && F.small);
  const most = settings.crowd === 'few' ? 5 : settings.crowd === 'some' ? 8 : 999;
  /** Somebody else's part waits at the end of the list, out of the way everywhere else. */
  const own = useMemo(() => tasks.filter((t) => !t.who), [tasks]);
  const some = useMemo(() => own.slice(0, most), [own, most]);
  const meets = useMeetings(), [atLine, setAtLine] = useState<string | null>(null);
  const meeting = meets.meetings.find((m) => m.items.some((i) => i.id === atLine && i.answer !== 'yes')) ?? meets.meetings.find((m) => waitingIn(m).length) ?? meets.meetings[0] ?? null;
  const line = meeting?.items.find((i) => i.id === atLine && i.answer !== 'yes') ?? waitingIn(meeting)[0] ?? null;

  useEffect(() => loadGardenFonts(document), []);

  /* ---------- the creatures ---------- */
  useEffect(() => { troupe.still = move === 0; }, [troupe, move]);
  useEffect(() => (friends ? troupe.wake() : undefined), [troupe, friends]);
  useEffect(() => {
    if (!root || move === 0) return;
    const lean = (x: number, y: number) => { root.style.setProperty('--px', x.toFixed(3)); root.style.setProperty('--py', y.toFixed(3)); };
    const onMove = (e: PointerEvent) => {
      troupe.seen(e.clientX);
      if (e.pointerType === 'mouse') lean((e.clientX / window.innerWidth - 0.5) * -2, (e.clientY / window.innerHeight - 0.5) * -2);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    // A phone has no pointer to lean with, so the box breathes a little by itself.
    const alone = window.matchMedia?.('(hover: none)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now();
    const breathe = alone ? setInterval(() => { if (document.hidden) return; const t = performance.now() - t0; lean(Math.sin(t / 5200) * 0.56 * move, Math.cos(t / 7100) * 0.5); }, 60) : undefined;
    return () => { window.removeEventListener('pointermove', onMove); clearInterval(breathe); lean(0, 0); };
  }, [root, move, troupe]);

  /* ---------- moving around ---------- */
  const go = useCallback((to: Screen) => {
    setScreen(to); setOpen(null); setReading(null);
    if (to !== 'atoms' && to !== 'focus') setCenter(null);
    if (to !== 'focus') window.history.replaceState(window.history.state, '', to === 'home' ? window.location.pathname + window.location.search : `#${to}`);
  }, []);
  useEffect(() => { const on = () => go(screenOf(window.location.hash)); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, [go]);
  useEffect(() => () => clearTimeout(noteTimer.current), []);
  const say = useCallback((text: string, canUndo = false) => {
    clearTimeout(noteTimer.current);
    setNote({ text, undo: canUndo });
    noteTimer.current = setTimeout(() => setNote(null), canUndo ? 7000 : 3800);
  }, []);
  /** Where they have been, so "go back" works from anywhere. */
  const trail = useRef<{ screen: Screen; shape: typeof shape; picked: AreaId | null; center: string | null }[]>([]), stepping = useRef(false);
  useEffect(() => {
    if (stepping.current) { stepping.current = false; return; }
    const here = { screen, shape, picked, center }, before = trail.current.at(-1);
    if (!before || before.screen !== screen || before.shape !== shape || before.picked !== picked || before.center !== center) trail.current = [...trail.current.slice(-19), here];
  }, [screen, shape, picked, center]);
  const wayBack = () => {
    if (trail.current.length < 2) return false;
    trail.current = trail.current.slice(0, -1);
    const to = trail.current.at(-1);
    if (to.screen === screen && to.shape === shape && to.picked === picked && to.center === center) return true;
    stepping.current = true;
    go(to.screen); setShape(to.shape); setFocus(to.picked); setCenter(to.center);
    return true;
  };
  /** Moves whatever can move: a sheet, something held up, the list, or the next few lines beside the atoms. */
  const scrollTo = (to: 'down' | 'up' | 'top' | 'bottom') => {
    const el = [...(root?.querySelectorAll<HTMLElement>('.sheet, .reader .page, .reader, .lines') ?? [])].find((x) => x.scrollHeight > x.clientHeight + 4);
    if (el) { const behavior = move === 0 || calm ? 'auto' as const : 'smooth' as const; if (to === 'top' || to === 'bottom') el.scrollTo({ top: to === 'top' ? 0 : el.scrollHeight, behavior }); else el.scrollBy({ top: el.clientHeight * (to === 'down' ? 0.75 : -0.75), behavior }); return true; }
    const more = to === 'down' && root?.querySelector<HTMLButtonElement>('[data-more]');
    if (more) more.click();
    return !!more;
  };
  const ripple = useCallback((ids: Iterable<string>) => { const n = Date.now(); setTouched(new Map([...ids].map((id) => [id, n]))); }, []);

  /* ---------- changing tasks ---------- */
  /** Every change by hand goes through here: saved first, then said, with a way back. */
  const save = useCallback(async (edit: (d: Draft) => void, words: string | null, then?: () => void, quietly = 'A small change.') => {
    if (await change(edit, words ?? quietly)) { then?.(); if (words) say(words, true); } else say('That didn’t save. Nothing changed, so try it again.');
  }, [change, say]);
  const { meetings, reopen } = meets;
  const putBack = useCallback(async () => {
    // Naming a part of life has its own way back. Whichever came last goes first.
    if ((lastPartsChange()?.at ?? 0) > (lastChange?.at ?? 0)) return undoParts() ?? UNDONE.none;
    const had = meetings.flatMap((m) => m.items.flatMap((i) => (i.task && bubble(i.task) ? [i.task] : []))), how = UNDONE[await undo()];
    // A yes that was taken back waits in the meeting again.
    reopen(had.filter((id) => !bubble(id)));
    return how;
  }, [undo, meetings, reopen, bubble, lastChange]);
  const edit = (id: string, how: Change, words: string | null = null, then?: () => void) => save((d) => { const b = d.get(id); if (b) d.put(changeBubble(b, how, new Date())); }, words, then, `${how.pin ? 'Pinned' : how.pin === false ? 'Unpinned' : 'Changed'} “${bubble(id)?.content?.split('\n')[0] ?? 'a task'}”.`);
  /** Work a while, take a break. Minutes worked are kept with the task. */
  const keepTime = useRef<(id: string, minutes: number) => void>(() => {});
  keepTime.current = (id, minutes) => { if (bubble(id)) void save((d) => d.put(changeBubble(d.get(id), { worked: minutes }, new Date())), null, undefined, `${minutes} ${minutes === 1 ? 'minute' : 'minutes'} on “${bubble(id).content.split('\n')[0]}”.`); };
  const timing = useTimer({ sound: settings.chime, onWorked: useCallback((id: string, minutes: number) => keepTime.current(id, minutes), []) }), { timer } = timing;
  const timed = timer && tasks.find((t) => t.id === timer.task), spans = { work: settings.work, rest: settings.rest };
  const timeOn = (id: string | null, minutes: number) => { timing.work(id, minutes); if (id) { const t = tasks.find((x) => x.id === id); if (t && !isStarted(t)) void edit(id, { working: true }); setReading(null); setOpen(null); setCenter(id); setScreen('focus'); } };
  /** Finishing what is being timed puts the timer away, and its minutes go with the task. */
  const timeSpent = (id: string) => (timer?.kind === 'work' && timer.task === id ? timing.stop(true) : 0);
  useEffect(() => { if (!timer?.over) return; const was = document.title; document.title = timer.kind === 'work' ? 'Time for a break' : 'Ready when you are'; return () => { document.title = was; }; }, [timer?.over, timer?.kind]);
  /** Where these are on the screen right now, so they can leave from there. The middle when they aren't. */
  const placesOf = (ids: string[]): From[] => ids.map((id) => {
    const at = root?.querySelector(`.stage [data-task="${CSS.escape(id)}"]`)?.getBoundingClientRect(), t = tasks.find((x) => x.id === id), area = t && mainArea(t), tint = area ? AREAS[area].tint : null;
    return at?.width && at.bottom > 0 && at.top < H ? { x: at.x + at.width / 2, y: at.y + at.height / 2, w: at.width, h: at.height, tint } : { x: W / 2, y: H * 0.4, w: 160, h: 160, tint };
  });
  const leaveFrom = (from: From[]) => { if (root && move > 0 && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) void celebrate(root, from); };
  const finish = (t: GardenTask, from = placesOf([t.id])) => edit(t.id, { done: true, worked: timeSpent(t.id) }, doneLine(t), () => { leaveFrom(from); setReading(null); setOpen(null); setCenter(null); setPick(null); if (screen === 'focus') setScreen('home'); troupe.cheer(areasOf(t)); });
  const remove = (t: GardenTask) => save((d) => d.drop(t.id), `${t.title} is gone.`, () => { setOpen(null); setCenter(null); });
  const moveTo = (t: GardenTask, to: Moved) => {
    if (to.day !== undefined && t.fixed) { say(`${t.title} comes from your calendar, so its day changes there.`); return to.lift === undefined ? undefined : edit(t.id, { lift: to.lift }); }
    const words = to.day !== undefined ? `${t.title}: ${to.day == null ? 'no date' : sayDay(to.day, now)}.` : `${t.title} floats ${to.lift > weightOf(t) ? 'higher' : 'lower'} now.`;
    return edit(t.id, { ...(to.lift !== undefined && { lift: to.lift, ...(t.pinned && { pin: false }) }), ...(to.day !== undefined && { day: to.day, time: t.time }) }, words, () => { if (to.day != null && (t.day ?? 99) > to.day && to.day < 1) troupe.cheer(areasOf(t).slice(0, 1)); });
  };
  const add = (t: NewTask) => { const b = newBubble(t, new Date()); return save((d) => d.put(b), `Added. ${t.day == null ? 'No date, so it can wait.' : `${sayDay(t.day, now)}.`}`, () => { go('bubbles'); setShape('soon'); ripple([b.id]); troupe.cheer(t.areas ?? []); }); };
  /** Clears the days that went by while they were away. The tasks stay, with no date. */
  const gone = own.filter((t) => t.day < 0 && !t.fixed && !t.pinned);
  const letGo = () => save((d) => gone.forEach((t) => { const b = d.get(t.id); if (b) d.put(changeBubble(b, { day: null, time: null }, new Date())); }), 'Those days are let go. The tasks can wait.', settleIn);
  const bringBack = (f: { id: string; title: string }) => edit(f.id, { done: false }, `${f.title} is back.`, () => ripple([f.id]));

  /* ---------- a meeting ---------- */
  const openMeeting = () => { if (meets.waiting) go('meeting'); else { setReading(null); setOpen({ kind: 'meeting' }); } };
  /** The yes. Each line becomes a task, all together, so one undo takes them back. Nobody else is told. */
  const agree = async (items: Item[]): Promise<{ text: string; ok: boolean }> => {
    const at = new Date(), from = meeting, when = new Date(fromKey(from.date)).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    const made = items.map((i) => {
      const day = i.date ? daysFrom(fromKey(i.date), lifeDay(at)) : null, said = i.heard ? `\n\n${i.by ? `${i.by === ME ? 'You' : i.by}: ` : ''}“${i.heard}”` : '';
      return { i, day, b: newBubble({ title: i.title, day: day != null && day < -14 ? null : day, time: i.time, minutes: i.minutes, who: i.who === ME ? null : i.who, notes: `From ${from.title}, ${when}.${said}` }, at) };
    });
    const [one] = made, others = [...new Set(items.filter((i) => i.who !== ME).map((i) => i.who.split(' ')[0]))];
    const text = made.length > 1 ? `${made.length} added.${others.length ? ` ${listOf(others)} ${others.length === 1 ? 'hasn’t' : 'haven’t'} been sent anything.` : ''}` : others.length ? `That one’s with ${others[0]}. Nothing was sent.` : `Yours. ${one.day == null ? 'No day, so it can wait.' : `${sayDay(one.day, now)}.`}`;
    if (!(await change((d) => made.forEach(({ b }) => d.put(b)), text))) return { text: 'That didn’t save. Nothing changed, so try it again.', ok: false };
    made.forEach(({ i, b }) => meets.set(from.id, i.id, { answer: 'yes', task: b.id }));
    setAtLine(null); ripple(made.map(({ b }) => b.id));
    return { text, ok: true };
  };
  const leaveOut = (i: Item) => { meets.set(meeting.id, i.id, { answer: 'no' }); setAtLine(null); };
  /** What someone said about the line in the middle. */
  const meetAloud = async (answer: 'yes' | 'no' | 'all', who?: string): Promise<{ say: string; undo: boolean }> => {
    if (!line) return { say: 'Every line has its answer.', undo: false };
    if (answer === 'no') { leaveOut(line); return { say: 'Left out.', undo: false }; }
    const ready = readyIn(waitingIn(meeting)), it = who ? { ...line, who } : line;
    if (who) meets.set(meeting.id, line.id, { who });
    if (answer === 'all' ? !ready.length : !it.who) return { say: 'Who is that one for?', undo: false };
    if (answer === 'yes' && it.unclear) return { say: `${it.unclear.ask} Press the one you mean.`, undo: false };
    const { text, ok } = await agree(answer === 'all' ? ready : [it]);
    return { say: text, undo: ok };
  };
  const beginSort = () => {
    const ids = own.filter((t) => t.unsorted).slice(0, SORT_AT_ONCE).map((t) => t.id);
    if (ids.length) setOpen({ kind: 'sort', ids, at: 0 }); else { setOpen(null); say('Everything already has its place.'); }
  };
  const sortOne = (id: string, matters: boolean, soon: boolean) => {
    const at = open?.kind === 'sort' ? open.at + 1 : 0, ids = open?.kind === 'sort' ? open.ids : [];
    return edit(id, { matters, soon, day: matters ? (soon ? 1 : 5) : soon ? 3 : null, time: null }, null, () => {
      if (at < ids.length) return setOpen({ kind: 'sort', ids, at });
      setOpen(null); troupe.cheer(['home', 'body', 'family']);
      const more = tasks.filter((t) => t.unsorted && !ids.includes(t.id)).length;
      say(more ? `Sorted. ${more} more whenever you like.` : 'Sorted. What matters more floats higher.', true);
    });
  };

  /* ---------- talking ---------- */
  const sceneRef = useRef({ tasks, now, center });
  sceneRef.current = { tasks, now, center: shown === 'atoms' || shown === 'focus' ? center : null };
  const looking = shown === 'bubbles' ? { soon: 'bubbles', days: 'day by day', list: 'the list' }[shape] : shown;
  const scene = useCallback(() => ({ ...sceneRef.current, now: new Date(), last: last.current, looking, reading: !!reading, opened: !!open, back: !!open || !!reading || trail.current.length > 1, lastOp: lastOp.current, timer: timer ? (timer.over ? 'over' as const : timer.ends == null ? 'held' as const : 'running' as const) : null, meeting: shown === 'meeting' && line ? { people: meeting.people } : null }), [looking, reading, open, shown, line, meeting, timer]);

  /** Carries out what someone said, all at once, so one undo takes all of it back. */
  const carry = async (plan: Plan): Promise<{ say: string; undo: boolean } | null> => {
    if (plan.end) { closeTalk(); return null; }
    if (plan.ops.some((o) => o.op === 'sort')) { closeTalk(); beginSort(); return null; }
    if (plan.ops.some((o) => o.op === 'meeting')) { if (!meets.waiting) { closeTalk(); openMeeting(); return null; } go('meeting'); return { say: 'Say yes, no, or whose it is.', undo: false }; }
    if (plan.ops.some((o) => o.op === 'parts')) { closeTalk(); setOpen({ kind: 'parts', at: null }); return null; }
    const part = plan.ops.find((o): o is Extract<Op, { op: 'part' }> => o.op === 'part');
    if (part) {
      const how = part.how === 'add' ? addPart(parts, part.name, part.into) : part.how === 'in' ? movePart(parts, part.area, part.into) : part.how === 'name' ? namePart(parts, part.area, part.name) : takeOut(parts, part.area);
      if (!('next' in how)) return { say: how.say, undo: false };
      changeParts(how.next, how.say); setCenter(null); setFocus(part.how === 'off' ? null : how.id); go('atoms');
      const n = part.how === 'off' || part.how === 'in' ? 0 : lookLike(own, how.id).length;
      return { say: `${how.say}${n ? ` ${n === 1 ? 'One thing looks' : `${n} things look`} like it.` : ''}`, undo: true };
    }
    const heard = plan.ops.find((o): o is Extract<Op, { op: 'meet' }> => o.op === 'meet');
    if (heard) return meetAloud(heard.answer, heard.who);
    if (plan.ops.some((o) => o.op === 'back')) { if (open || reading) { setOpen(null); setReading(null); return { say: '', undo: false }; } return { say: wayBack() ? '' : 'This is as far back as it goes.', undo: false }; }
    const scroll = plan.ops.find((o): o is Extract<Op, { op: 'scroll' }> => o.op === 'scroll');
    if (scroll) return { say: scrollTo(scroll.to) ? '' : 'That’s all of it.', undo: false };
    if (plan.ops.some((o) => o.op === 'another')) { if (shown !== 'home') return { say: scrollTo('down') ? '' : 'That’s all of it.', undo: false }; setPick(null); setSkip((n) => n + 1); return { say: '', undo: false }; }
    const time = plan.ops.find((o): o is Extract<Op, { op: 'timer' }> => o.op === 'timer');
    if (time) {
      const minutes = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;
      if (time.how === 'work') { const id = time.id ?? sceneRef.current.center ?? timed?.id ?? null, n = time.minutes ?? spans.work, t = tasks.find((x) => x.id === id); timeOn(t?.id ?? null, n); return { say: `${minutes(n)}${t ? ` on ${t.title}` : ''}. I’ll tell you when.`, undo: false }; }
      if (time.how === 'rest') { const n = time.minutes ?? restFor(timer, spans.rest); timing.rest(n); return { say: `${minutes(n)} off. Nothing will happen without you.`, undo: false }; }
      if (!timer) return { say: 'No timer is running.', undo: false };
      if (time.how === 'left') return { say: `${sayLeft(timer, Date.now())}${timer.kind === 'rest' && !timer.over ? ' of your break' : ''}.`, undo: false };
      if (time.how === 'stop') { timing.stop(); return { say: 'The timer is put away.', undo: false }; }
      if (time.how === 'hold') { timing.hold(); return { say: 'Paused.', undo: false }; }
      // Keep going: on from a pause, back to work after a break, or another stretch.
      if (timer.ends == null && !timer.over) timing.carryOn(); else timeOn(timed?.id ?? null, spans.work);
      return { say: 'Off you go.', undo: false };
    }
    if (plan.ops.some((o) => o.op === 'put-away')) { setReading(null); setOpen(null); return { say: plan.say, undo: false }; }
    if (plan.ops.some((o) => o.op === 'mail')) { setOpen(null); setReading({ kind: 'mail' }); return { say: plan.say, undo: false }; }
    if (plan.ops.some((o) => o.op === 'undo')) lastOp.current = null;
    if (plan.ops.some((o) => o.op === 'undo')) return { say: await putBack(), undo: false };
    const by = new Map(sceneRef.current.tasks.map((t) => [t.id, t])), at = new Date(), hit = new Set<string>(), glad = new Set<AreaId>();
    let changes = 0, moved = false, untied = false;
    const work: ((d: Draft) => void)[] = [], then: (() => void)[] = [];
    const alter = (id: string, how: Change) => { changes++; work.push((d) => { const b = d.get(id); if (b) d.put(changeBubble(b, how, at)); }); };
    const leave = (id: string) => then.push(() => { if (sceneRef.current.center === id) { setCenter(null); setScreen((s) => (s === 'focus' ? 'home' : s)); } setPick((p) => (p === id ? null : p)); });
    const gone = new Set<string>();
    const carryOne = (o: Op) => {
      const t = 'id' in o ? by.get(o.id) : undefined;
      if ('id' in o && !t) return;
      switch (o.op) {
        case 'add': {
          const said = o.touches === undefined, b = newBubble({ title: o.title, day: o.day, time: o.time ?? null, minutes: o.minutes, steps: o.steps, ...(said ? {} : { maybe: Object.fromEntries(o.areas.map((a) => [a, o.touches[a] ?? ''])) }) }, at);
          changes++; moved = true; hit.add(b.id); o.areas.slice(0, 1).forEach((a) => then.push(() => troupe.wave(a)));
          work.push((d) => { d.put(b); for (const tie of o.ties ?? []) { const to = d.get(tie.id), from = d.get(b.id), tied = to && from && tieBubbles(from, to, d.all(), tie.why); if (tied) d.put(tied); } });
          break;
        }
        case 'move': alter(o.id, { day: o.day, time: o.time ?? (o.day == null ? null : t.time) }); hit.add(o.id); moved = true; break;
        case 'done': alter(o.id, { done: true, worked: timeSpent(o.id) }); areasOf(t).forEach((a) => glad.add(a)); gone.add(o.id); leave(o.id); break;
        case 'remove': changes++; work.push((d) => d.drop(o.id)); gone.add(o.id); leave(o.id); break;
        case 'steps': { const n = Math.min(t.steps.length, o.done); if (n > stepsDone(t)) areasOf(t).slice(0, 1).forEach((a) => glad.add(a)); alter(o.id, { steps: t.steps.map((s, i) => ({ ...s, done: i < n })) }); hit.add(o.id); break; }
        case 'matters': alter(o.id, { matters: o.yes }); hit.add(o.id); moved = true; break;
        case 'along': alter(o.id, { along: o.to }); if (o.to > t.along) areasOf(t).slice(0, 1).forEach((a) => glad.add(a)); hit.add(o.id); break;
        case 'working': alter(o.id, { working: o.yes }); hit.add(o.id); moved = true; break;
        case 'read': last.current = o.id; then.push(() => setReading({ kind: 'task', id: o.id })); break;
        case 'pin': alter(o.id, { pin: o.yes }); hit.add(o.id); moved = true; break;
        case 'change': {
          if (o.title || o.minutes) alter(o.id, { title: o.title, minutes: o.minutes });
          if (o.areas) { changes++; work.push((d) => { for (const a of AREA_IDS) { const b = d.get(o.id), has = t.touches.some((x) => x.area === a && x.sure), want = o.areas.includes(a); if (b && want !== has) d.put(touchBubble(b, a, { on: want })); } }); }
          hit.add(o.id); break;
        }
        case 'tie': work.push((d) => { const a = d.get(o.id), b = d.get(o.to), tied = a && b && tieBubbles(a, b, d.all(), o.why); if (tied) { d.put(tied); changes++; } else untied = true; }); changes++; hit.add(o.id); hit.add(o.to); break;
        case 'start': hit.add(o.id); then.push(() => { setCenter(o.id); setScreen('focus'); }); break;
        case 'atom': hit.add(o.id); then.push(() => { setFocus(null); setCenter(o.id); setScreen('atoms'); }); break;
        case 'home': hit.add(o.id); then.push(() => { setPick(o.id); go('home'); }); break;
        case 'open': last.current = o.id; then.push(() => setOpen({ kind: 'task', id: o.id })); break;
        case 'show': o.ids?.forEach((i) => hit.add(i)); then.push(() => { go(o.view === 'list' || o.view === 'days' ? 'bubbles' : o.view); if (o.view !== 'home' && o.view !== 'atoms') setShape(o.view === 'bubbles' ? 'soon' : o.view); if (o.view === 'atoms') setFocus(o.area ?? null); }); break;
        case 'set': then.push(() => setSettings({ [o.key]: o.value } as Partial<GardenSettings>)); break;
      }
    };
    plan.ops.forEach(carryOne);
    const from = placesOf(plan.ops.filter((o) => o.op === 'done').map((o) => (o as { id: string }).id));
    if (work.length && !(await change((d) => work.forEach((w) => w(d)), plan.say || undefined))) return { say: 'That didn’t save, so nothing changed. Try it again.', undo: false };
    const shows = plan.ops.some((o) => ['start', 'atom', 'home', 'show', 'open', 'read'].includes(o.op)), many = new Set(plan.ops.map((o, i) => (o.op === 'add' ? `new ${i}` : 'id' in o ? o.id : '')).filter(Boolean)).size > 1;
    setReading(null);
    if (from.length && !life) leaveFrom(from);
    // Several changes at once are easiest to follow as a list putting itself in order.
    if (changes > 1 && many && !shows) { go('bubbles'); setShape('list'); }
    else if (moved && !shows && shown !== 'atoms') { go('bubbles'); if (shape === 'days' && plan.ops.some((o) => (o.op === 'add' || o.op === 'move') && (o.day ?? 99) > 6)) setShape('soon'); }
    if (!plan.ops.some((o) => o.op === 'open')) setOpen(null);
    then.forEach((run) => run());
    lastOp.current = plan.ops.at(-1) ?? null;
    const kept = [...hit].filter((id) => !gone.has(id));
    if (kept.length) { last.current = kept.at(-1); ripple(kept); }
    if (glad.size) troupe.cheer([...glad]); else if (changes) troupe.wave(mainArea(by.get(kept[0]) ?? ({ touches: [] } as GardenTask)));
    return { say: untied && changes <= 1 ? 'Those two can’t be tied together.' : plan.say || (changes ? 'Done.' : 'Here you go.'), undo: changes > 0 };
  };
  const talk = useTalk({ makeEar, helper, allowed: settings.helper, loud: settings.loud, scene, carry, onAllow: (yes) => setSettings({ helper: yes }), takeBack: putBack });
  const talking = talk.state.open;
  const closeTalk = () => { talk.close(); requestAnimationFrame(() => talkButton.current?.focus({ preventScroll: true })); };
  const startTalk = () => { setOpen(null); setReading(null); setNote(null); setFirst(''); talk.start(); };
  /** The same line, for typing, with the microphone off. */
  const startType = useCallback((letters = '') => { setNote(null); setFirst(letters || ' '); talk.start(false); }, [talk.start]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { troupe.thinking = talk.state.busy; troupe.listening = talking; if (!talk.state.busy) AREA_IDS.forEach((a) => troupe.pose(a, 'idle')); }, [troupe, talk.state.busy, talking]);
  const tries = useMemo(() => {
    if (shown === 'meeting' && line) return [line.who && !line.unclear ? 'Yes' : 'That’s mine', ...(meeting.people.length ? [`That’s ${(meeting.people.find((p) => p !== line.who) ?? meeting.people[0]).split(' ')[0]}’s`] : []), 'Leave it out'];
    const later = own.find((t) => !t.fixed && t.matters && t.level === 1) ?? own.find((t) => !t.fixed && t.level === 1), today = own.find((t) => t.level === 0);
    return tasks.length ? ['What’s next?', later && `Move “${later.title}” to next Monday`, tasks.length > 3 ? 'Go down my list' : today && `Mark “${today.title}” as done`].filter((x): x is string => !!x && x.length < 64) : ['Remind me to call the dentist tomorrow', 'I need to pay the water bill Friday'];
  }, [tasks, own, shown, line, meeting]);

  // Right after a reload, the last change can still be taken back from where it was.
  useEffect(() => { if (lastChange && Date.now() - lastChange.at < JUST_NOW) say(`Last change: ${lastChange.words}`, true); /* once, on opening */ }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.matches('input, textarea, select');
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); void putBack().then((t) => say(t)); }
      // A letter with nothing else to go to starts the line, the way a search box does.
      if (settings.letterOpens && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !e.defaultPrevented && /^[\p{L}]$/u.test(e.key) && !(e.target instanceof HTMLElement && e.target.closest('[role=dialog], [contenteditable=true]')) && !document.querySelector('.mm-garden .sheet')) {
        const line = document.querySelector<HTMLInputElement>('.mm-garden .bar input');
        if (line) line.focus({ preventScroll: true }); else { e.preventDefault(); startType(e.key); }
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [putBack, say, settings.letterOpens, startType]);

  // Esc walks back one step at a time. Sheets handle their own.
  const stepBack = useRef(() => {});
  stepBack.current = () => { if (open) return; if (reading) setReading(null); else if (talking) closeTalk(); else if (shown === 'focus' || shown === 'meeting') go('home'); else if (center) setCenter(null); };
  useEffect(() => { const on = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) stepBack.current(); }; window.addEventListener('keydown', on); return () => window.removeEventListener('keydown', on); }, []);

  /** The timer sits above the buttons, so the bubbles make room for it. */
  const inView = useMemo(() => (timer && shown === 'bubbles' ? { ...F, floor: F.floor - 50 } : F), [F, !!timer, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const view: ViewProps = { tasks: some, now, F: inView, look: settings.look, friends, touched, onOpen: (id) => { last.current = id; setOpen({ kind: 'task', id }); } };
  const readTask = reading?.kind === 'task' ? tasks.find((t) => t.id === reading.id) ?? null : null;
  const openTask = open?.kind === 'task' ? tasks.find((t) => t.id === open.id) : null, sorting = open?.kind === 'sort' ? tasks.find((t) => t.id === open.ids[open.at]) : null;
  const hidden = shown === 'bubbles' && shape === 'soon' ? own.length - Math.min(some.length, some.length ? layBubbles(some, inView).spots.length : 0) : shown === 'bubbles' && shape === 'days' ? own.filter((t) => t.day == null || t.day > 6).length : 0;
  const friendsUp = friends && inBox && shown !== 'meeting' && !(shown === 'bubbles' && shape === 'list');
  const gap = friendsUp ? Math.round(F.friend * 1.14) + 14 : F.small && shown === 'atoms' && centered ? Math.round(H * 0.4) : 0;
  const down = shown === 'atoms', scenery = settings.look === 'plain' ? null : (layer: 'A' | 'B' | 'C' | 'X') => ({ backgroundImage: `url(${sceneUrl(settings.look, F.portrait, down, layer)})` });
  const lifeAt = life && settings.look === 'paper' ? layLife(F, own.length + Math.min(2, today.length)) : null;
  const greet = (a: AreaId) => {
    troupe.wave(a);
    const its = tasks.filter((t) => areasOf(t).includes(a));
    say(its.length ? `${AREAS[a].name}: ${its.length} ${its.length === 1 ? 'thing' : 'things'}. Next is ${its[0].title}.` : `${AREAS[a].name}: nothing right now.`);
  };

  const ideaFor = useMemo(() => { const b = openTask && !openTask.steps.length ? bubble(openTask.id) : null; return b && firstStep(b); }, [openTask, bubble]);

  return (
    <LookContext.Provider value={settings.look}>
    <div ref={setRoot} className={`mm-garden ${talking ? 'talking' : ''} ${talking && !talk.state.live && !talk.state.said && !talk.state.busy ? 'hinting' : ''}`} data-look={settings.look} data-light={settings.light} data-move={move} data-contrast={settings.contrast} data-text={settings.text} data-letters={settings.letters} data-screen={shown} data-life={life || undefined} data-shape={shown === 'bubbles' ? shape : undefined}>
      <div className="box" aria-hidden="true">
        {scenery && (lifeAt ? <div className="layer atomscene" style={{ backgroundImage: `url(${atomSceneUrl()})`, ...(lifeAt.down && { left: '-22%', right: 'auto', width: '123%', top: 0, bottom: 'auto', height: lifeAt.foot + 26 }) }} /> : down ? <div className="layer flatlayer" style={scenery('X')} /> : <><div className="layer lA" style={scenery('A')} /><div className="layer lB" style={scenery('B')} /></>)}
      </div>
      {friends && inBox && shown !== 'meeting' && (
        <div className="friends">
          {FRIEND_ORDER.map((a, i) => <button key={a} type="button" className="friend" tabIndex={-1} aria-hidden="true" style={friendSpot(i, F)} onClick={() => greet(a)}><img alt="" src={faceUrl(a)} ref={(img) => troupe.hold(a, img)} style={{ '--t': `${3.4 + a.length * 0.3}s` } as React.CSSProperties} /></button>)}
        </div>
      )}
      <div className="box front" aria-hidden="true">{scenery && !down && <div className="layer lC" style={scenery('C')} />}<div className="dusk" /></div>

      <header className="top">
        <button type="button" className="name" onClick={() => go('home')} aria-current={shown === 'home' ? 'page' : undefined}><span className="wide">{NAME}</span><span className="slim">Home</span></button>
        <nav aria-label="Views">
          <button type="button" aria-current={shown === 'bubbles' ? 'page' : undefined} onClick={() => go('bubbles')}>Bubbles</button>
          <button type="button" aria-current={shown === 'atoms' ? 'page' : undefined} onClick={() => { setCenter(null); go('atoms'); }}>Atoms</button>
        </nav>
        <button type="button" className="yours" onClick={() => setOpen({ kind: 'yours' })}><span className="wide">Make it yours</span><span className="slim">Yours</span></button>
      </header>

      {shown === 'bubbles' && (tasks.length > 0 || finished.length > 0) && (
        <div className="tools">
          <button type="button" aria-pressed={shape === 'list'} onClick={() => setShape(shape === 'list' ? 'soon' : 'list')}>Line them up</button>
          {shape !== 'list' && <button type="button" aria-pressed={shape === 'days'} onClick={() => setShape(shape === 'days' ? 'soon' : 'days')}>Day by day</button>}
          {tasks.some((t) => t.unsorted) && <button type="button" onClick={beginSort}>Help me sort</button>}
          <p className="long">{shape === 'list' ? 'Press a number and it’s done' : shape === 'days' ? 'Drag a task to another day' : `Higher matters more. Left is sooner. Bigger takes longer.${own.some((t) => t.along > 0) ? ` The ${settings.look === 'garden' ? 'line' : 'ring'} shows how far along.` : ''}${tasks.some(isStarted) ? ` ${startedWordOf(LOOKS[settings.look].started)}` : ''}`}</p>
        </div>
      )}
      {centered && shown === 'atoms' && (
        <div className="tools">
          <button type="button" onClick={() => setCenter(null)}>Back to {focus ? AREAS[focus].name : 'everything'}</button><button type="button" onClick={() => view.onOpen(centered.id)}>Open this task</button>
        </div>
      )}

      <main className="stage" aria-label={{ home: 'One thing to do', bubbles: 'Bubbles', atoms: 'Atoms', focus: 'One step at a time', meeting: 'From the meeting' }[shown]}>
        {loading && !tasks.length ? <p className="sr-only" role="status">Opening your tasks</p>
          : shown === 'home' ? <HomeView {...view} tasks={own} pick={pick} skip={skip} onStart={(id) => { settleIn(); setCenter(id); setScreen('focus'); if (!isStarted(tasks.find((t) => t.id === id))) void edit(id, { working: true }); }} onElse={() => { setPick(null); setSkip((n) => n + 1); }} onLook={() => go('bubbles')} onAdd={() => setOpen({ kind: 'add' })} onTalk={startTalk} back={back} onLetGo={gone.length ? () => void letGo() : null} />
          : shown === 'focus' ? <FocusView task={centered} F={F} look={settings.look} timing={{ ...timing, work: (id, n) => timeOn(id, n) }} spans={spans} onAlong={(along) => void edit(centered.id, { along }, null, () => troupe.cheer(areasOf(centered).slice(0, 1)))} onStep={(id) => void edit(centered.id, { steps: centered.steps.map((s) => (s.id === id ? { ...s, done: true } : s)) }, null, () => troupe.cheer(areasOf(centered).slice(0, 1)))} onDone={() => void finish(centered)} onStop={() => { timing.stop(); go('home'); }} />
          : shown === 'meeting' ? <MeetingView meeting={meeting} item={line} tasks={tasks} now={now} F={F} look={settings.look} still={move === 0}
              onYes={(items) => void agree(items).then(({ text, ok }) => say(text, ok))} onNo={leaveOut} onPick={setAtLine} onChange={(i, part) => meets.set(meeting.id, i.id, part)}
              onPerson={(name) => { const n = name.replace(/\s+/g, ' ').slice(0, 40), had = meeting.people.find((p) => sameName(p, n)); meets.change(meeting.id, (m) => ({ ...m, people: had ? m.people : [...m.people, n], items: m.items.map((i) => (i.id === line?.id ? { ...i, who: had ?? n } : i)) })); }}
              onLine={(words) => { const r = readMeeting(`Next steps\n- ${words}`, { now: fromKey(meeting.date), me: settings.me || null, people: meeting.people }); meets.change(meeting.id, (m) => ({ ...m, people: [...new Set([...m.people, ...r.people])], items: [...m.items, ...r.items] })); }}
              onBring={() => setOpen({ kind: 'meeting' })} onSee={() => { go('bubbles'); setShape('list'); }}
              onCopy={(who) => void copyWords(partOf({ title: meeting.title, items: meeting.items.filter((i) => i.answer === 'yes') }, who, now)).then(() => say(`Copied. Paste it to ${who.split(' ')[0]} whenever you like.`), () => say('I couldn’t copy that here.'))} />
          : shown === 'atoms' ? (centered ? <OneAtomView {...view} tasks={own} task={centered} onCenter={setCenter} /> : <LifeView tasks={own} done={today} F={F} look={settings.look} dark={settings.light === 'evening'} still={move === 0 || calm} talking={talking} middle={settings.middle} only={focus} parts={parts} onParts={(at) => setOpen({ kind: 'parts', at })} touched={touched} onOnly={setFocus} onPoint={(id) => { last.current = id; }} onDone={(t) => finish(t, [])} onBack={(f) => void bringBack(f)} onClose={(id) => { last.current = id; setCenter(id); }} onMiddle={() => setOpen({ kind: 'middle' })} />)
          : !(shape === 'list' ? tasks.length + finished.length : own.length) ? <div className="next" style={{ top: H * 0.3 }}><h1>Nothing here yet</h1><p>Add something and it floats: higher matters more, and further left is sooner.</p></div>
          : shape === 'list' ? <ListView {...view} tasks={tasks} finished={finished} still={move === 0} talking={talking} onDone={(t) => void finish(t)} onBack={(f) => void bringBack(f)} /> : shape === 'days' ? <DaysView {...view} onMove={moveTo} /> : <BubblesView {...view} onMove={moveTo} />}
      </main>

      <div className="foot">
        <div role="status" aria-live="polite" className="saywrap">
          {!talking && (note ? <p className="say">{note.text}{note.undo ? <button type="button" onClick={() => void putBack().then((t) => say(t))}>Undo</button> : <i />}</p>
            : timer && shown !== 'focus' ? <p className="say time">{timer.over ? <span>{timer.kind === 'work' ? `That’s ${timer.minutes} minutes.` : 'The break is over, and there’s no rush.'}</span> : <button type="button" className="at" disabled={!timed} onClick={() => { setCenter(timed.id); setScreen('focus'); }}>{timer.ends == null ? 'Paused, ' : timer.kind === 'rest' ? 'Break, ' : ''}{sayLeft(timer, timing.now).replace(/^U/, (c) => (timer.ends != null && timer.kind === 'work' ? c : 'u'))}{timer.kind === 'work' && timed ? <em> on {timed.title}</em> : ''}</button>}
                {timer.over && timer.kind === 'work' && <button type="button" onClick={() => timing.rest(restFor(timer, spans.rest))} aria-label={`Take ${restFor(timer, spans.rest)} minutes off`}>Take a break</button>}
                {timer.over ? <button type="button" onClick={() => timeOn(timed?.id ?? null, spans.work)}>{timer.kind === 'work' ? 'Keep going' : 'Back to it'}</button> : timer.ends == null ? <button type="button" onClick={() => timing.carryOn()}>Keep going</button> : null}
                <button type="button" aria-label="Put the timer away" onClick={() => timing.stop()}>Stop</button></p>
            : hidden > 0 && <p className="say quiet">{shape === 'days' ? `${hidden} more with a later day or none` : `${hidden} more. Line them up to see everything`}<i /></p>)}
        </div>
        {talking ? <TalkBar talk={{ ...talk, close: closeTalk }} tries={tries} gap={gap} first={first} aside={!F.small && (shown === 'atoms' || shown === 'meeting' || (shown === 'bubbles' && shape === 'list'))} onUndo={() => void putBack().then((t) => talk.answer(t))} />
          : <div className="acts"><button ref={talkButton} type="button" className="go" onClick={startTalk}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3" /></svg>Talk</button><button type="button" onClick={() => startType()}>Type</button>{shown === 'meeting' ? line && <button type="button" onClick={() => setOpen({ kind: 'meeting' })}>Bring in another</button> : <><button type="button" aria-label="Add a task" onClick={() => setOpen({ kind: 'add' })}><span className="wide">Add a task</span><span className="slim">Add</span></button><button type="button" onClick={openMeeting} aria-label={meets.waiting ? `Meeting, ${meets.waiting} waiting for your yes` : undefined}>Meeting{meets.waiting > 0 && <u className="count">{meets.waiting}</u>}</button></>}</div>}
      </div>

      {reading && (reading.kind === 'mail' || readTask) && <Reader key={reading.kind === 'mail' ? 'mail' : reading.id} task={readTask} now={now} friends={friends} talking={talking} onOpen={() => { setReading(null); setOpen({ kind: 'task', id: readTask.id }); }} onClose={() => setReading(null)} />}

      {openTask && <TaskSheet key={openTask.id} idea={ideaFor} task={openTask} tasks={tasks} now={now} friends={friends} inside={root} onClose={() => setOpen(null)}
        onChange={(how, happy) => void edit(openTask.id, how, null, () => { if (happy) troupe.cheer(areasOf(openTask).slice(0, 1)); })}
        onTouch={(a, to) => void save((d) => { const b = d.get(openTask.id); if (b) d.put(touchBubble(b, a, to)); }, null)}
        onUntie={(link, owner) => void save((d) => { const b = d.get(owner); if (b) d.put(untieBubble(b, link)); }, null)}
        onTie={(id) => void save((d) => { const a = d.get(openTask.id), b = d.get(id), tied = a && b && tieBubbles(a, b, d.all(), ''); if (tied) d.put(tied); else say('Those two can’t be tied together.'); }, null)}
        onRead={() => { setOpen(null); setReading({ kind: 'task', id: openTask.id }); }} onDone={() => void finish(openTask)} onRemove={() => void remove(openTask)} onParts={() => setOpen({ kind: 'parts', at: null })} onAtom={() => { setCenter(openTask.id); setFocus(null); go('atoms'); }} onOpen={(id) => setOpen({ kind: 'task', id })} />}
      {open?.kind === 'add' && <AddSheet now={now} look={settings.look} friends={friends} inside={root} onAdd={(t) => { setOpen(null); void add(t); }} onTalk={startTalk} onClose={() => setOpen(null)} />}
      {open?.kind === 'meeting' && <MeetingSheet now={now} me={settings.me} inside={root} onClose={() => setOpen(null)} onUse={(r, me) => { if (me) setSettings({ me }); meets.add(r); setAtLine(r.items[0].id); setOpen(null); go('meeting'); }} />}
      {sorting && open?.kind === 'sort' && <SortSheet key={sorting.id} task={sorting} at={open.at + 1} of={open.ids.length} look={settings.look} inside={root} onAnswer={(m, s) => void sortOne(sorting.id, m, s)} onClose={() => setOpen(null)} />}
      {open?.kind === 'yours' && <YoursSheet onParts={() => setOpen({ kind: 'parts', at: null })} lastChange={((lastPartsChange()?.at ?? 0) > (lastChange?.at ?? 0) ? lastPartsChange() : lastChange)?.words ?? null} onUndo={() => void putBack().then((t) => { setOpen(null); say(t); })} settings={settings} onChange={setSettings} canListen={talk.state.canListen} helperNote={helper?.notice ?? null} inside={root} onFolds={() => setOpen({ kind: 'folds' })} onOldHome={onOldHome} onClose={() => setOpen(null)} />}
      {open?.kind === 'middle' && <MiddleSheet onParts={() => setOpen({ kind: 'parts', at: null })} value={settings.middle} inside={root} onSave={(middle) => { setSettings({ middle }); setOpen(null); }} onClose={() => setOpen(null)} />}
      {open?.kind === 'parts' && <PartsSheet onUndo={putBack} tasks={own} over={root} at={open.at} onClose={() => setOpen(null)} onTie={(ids, a) => save((d) => { for (const id of ids) { const b = d.get(id); if (b) d.put(touchBubble(b, a, { on: true })); } }, `${ids.length === 1 ? 'One thing feeds' : `${ids.length} things feed`} ${AREAS[a].name} now.`)} />}
      {open?.kind === 'folds' && <FoldsSheet inside={root} onClose={() => setOpen(null)} />}
    </div>
    </LookContext.Provider>
  );
}
