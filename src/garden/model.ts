/**
 * How the garden reads and changes a saved task.
 *
 * The bubble in `BubbleStore` stays the only saved copy. The garden derives what it
 * draws from it, and every change goes back through the canonical task adapter, so the
 * list, board, matrix and atomic views keep showing the same thing.
 */
import type { Bubble } from '@/types/bubble';
import type { Task, TaskDomainLink, TaskRelationship, TimeHorizon } from '@/types/task';
import { bubbleToTask, mergeTaskIntoBubble, taskToBubble } from '@/adapters/taskAdapter';
import { createConfirmedDomainLink, proposeLifeDomainLinks } from '@/domain/lifeDomains';
import { createConfirmedTaskRelationship, isRelationshipTask, validateTaskRelationship } from '@/domain/taskRelationships';
import { suggestBubbleSprouts } from '@/domain/bubbleGarden';
import { getHorizon } from '@/lib/horizon';
import { AREAS, areaOfDomain, isArea, nameOfDomain, type AreaId } from './areas';
import { addDays, guessAreas, lifeDay, sayTime } from './thinking';
import { learned, learnWords, readWords } from './words';

/** 0 today, 1 this week, 2 later, 3 no date. Across in Bubbles, rings in Atoms. */
export type Level = 0 | 1 | 2 | 3;
export const LEVELS = ['Today', 'This week', 'Later', 'No date'] as const;
/** A date this far behind stops pulling on a task, so an old pile never fills today. */
const LET_GO_AFTER = 14;
const HORIZON_LEVEL: Record<TimeHorizon, Level> = { today: 0, week: 1, later: 2 };

export interface Touch {
  area: AreaId;
  /** False until the person says so. Guesses are drawn as guesses. */
  sure: boolean;
  /** What finishing the task does there, in the person's words, or a suggested wording. */
  why: string;
  takes: boolean;
  linkId?: string;
}
export interface Tie { id: string; why: string; linkId: string; ownerId: string }
export interface Step { id: string; title: string; done: boolean }
/** One move forward, or back. `to` is how far along it was after it, 0 to 1. */
export interface Hop { at: number; to: number }
/** The places something passes on its way. The first is where everything begins. */
export const STAGES = [[0, 'Not started'], [0.2, 'Started'], [0.5, 'Halfway'], [0.85, 'Nearly there'], [1, 'Done']] as const;

export interface GardenTask {
  id: string;
  title: string;
  /** Days from today. Negative is past, null is no date. */
  day: number | null;
  time: string | null;
  level: Level;
  /** Null when nobody has said how long it takes. */
  minutes: number | null;
  touches: Touch[];
  /** Parts of life the person named that have no creature. */
  others: string[];
  steps: Step[];
  ties: Tie[];
  /** Needs more attention than the rest, so it wears red. Only ever the person's own call. */
  matters: boolean;
  /** Said to be under way, or set aside. Null means the steps tell. */
  working: boolean | null;
  /** Everything after the first line, and whatever was written about it. */
  notes: string;
  /** Kept at the top by the person, whatever its date. */
  pinned: boolean;
  /** Not yet looked at in the quick sort. */
  unsorted: boolean;
  /** Belongs to a calendar event, so its day changes there. */
  fixed: boolean;
  /** Somebody else has this one. Null when it's the person's own. */
  who: string | null;
  /** How far along it is, 0 to 1. The steps tell, unless the person has said. */
  along: number;
  /** How it got there, oldest first. */
  trail: Hop[];
  /** Minutes worked on it with the timer. */
  spent: number;
  /** How high the person put it in Bubbles, 0 to 1, or null to let it find its own height. */
  lift: number | null;
}

/** The garden's own small record, kept inside the bubble's metadata. */
interface GardenNote { pin?: boolean; working?: boolean; lift?: number; along?: number; trail?: Hop[]; time?: string | null; matters?: boolean; doneAt?: number; noGuess?: boolean; who?: string }
const noteOf = (task: Pick<Task, 'metadata'>): GardenNote => {
  const note = task.metadata?.garden as unknown;
  return note && typeof note === 'object' && !Array.isArray(note) ? note as GardenNote : {};
};
const isClock = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const clockOf = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const part = (v: unknown): number | null => (finite(v) ? Math.max(0, Math.min(1, v)) : null);
const stepsOf = (task: Pick<Task, 'metadata'>) => (Array.isArray(task.metadata?.outliner?.steps) ? task.metadata.outliner.steps.filter((s) => s && typeof s.title === 'string') : []);
/** What the person said wins until the next step is ticked. Being under way counts as having started. */
function alongOf(task: Pick<Task, 'metadata'>): number {
  const note = noteOf(task), steps = stepsOf(task), said = part(note.along);
  const told = said ?? (steps.length ? steps.filter((s) => s.completed).length / steps.length : 0);
  return told || (note.working && said == null ? STAGES[1][0] : 0);
}
const hopsOf = (note: GardenNote): Hop[] => (Array.isArray(note.trail) ? note.trail.filter((h) => h && finite(h.at) && part(h.to) != null) : []);

export const daysFrom = (date: Date, today: Date) => Math.round((addDays(date, 0).getTime() - today.getTime()) / 864e5);

/** Everything the person could act on. Moods, memories and reference notes live elsewhere. */
export function belongsInGarden(bubble: Bubble): boolean {
  if (bubble.completed || bubble.type === 'Mood' || bubble.type === 'Memory') return false;
  const envelope = bubble.metadata?.canonicalTask;
  return !envelope?.completed && envelope?.actionability !== 'reference';
}

const NO_HABITS: ReadonlyMap<string, string> = new Map();
/** `habits` are words that only turn up in one part's tasks, learned from what the person tied. */
function readTouches(task: Task, habits = NO_HABITS): { touches: Touch[]; others: string[] } {
  const touches: Touch[] = [], others: string[] = [];
  const links = Array.isArray(task.domainLinks) ? task.domainLinks.filter((l) => l && typeof l.domainId === 'string') : [];
  const add = (touch: Touch) => {
    const had = touches.find((t) => t.area === touch.area);
    if (!had) touches.push(touch);
    else if (!had.why && had.sure === touch.sure) had.why = touch.why;
  };
  for (const link of links.filter((l) => l.userConfirmed)) {
    const area = areaOfDomain(link.domainId);
    if (area) add({ area, sure: true, why: link.reason ?? '', takes: link.effect === 'tradeoff', linkId: link.id });
    else others.push(nameOfDomain(link.domainId) ?? (link.label?.trim() || link.domainId));
  }
  for (const link of links.filter((l) => !l.userConfirmed)) {
    const area = areaOfDomain(link.domainId);
    if (area) add({ area, sure: false, why: link.reason ?? link.suggestionReason ?? '', takes: link.effect === 'tradeoff', linkId: link.id });
  }
  if (!touches.length && !noteOf(task).noGuess) {
    const guesses = [...guessAreas(task.title), ...proposeLifeDomainLinks(task).map((p) => areaOfDomain(p.domainId)).filter((a) => a && AREAS[a].known), ...learned(task.title, habits).filter(isArea)];
    for (const area of guesses) if (area && touches.length < 2) add({ area, sure: false, why: '', takes: false });
  }
  return { touches, others };
}

export function readGardenTask(bubble: Bubble, now: Date, habits = NO_HABITS): GardenTask {
  const task = bubbleToTask(bubble), note = noteOf(task), today = lifeDay(now);
  const fixed = finite(task.start) || task.type === 'event';
  const stamp = finite(task.start) ? task.start : finite(task.due) ? task.due : null;
  const date = stamp == null ? null : new Date(stamp);
  const time = finite(task.start) ? clockOf(date) : isClock(note.time) && date ? note.time : null;
  let day = date && !Number.isNaN(date.getTime()) ? daysFrom(date, today) : null;
  if (day != null && day < -LET_GO_AFTER) day = null;
  const horizon = getHorizon(bubble);
  const level: Level = day != null ? (day <= 0 ? 0 : day <= 6 ? 1 : 2) : date ? 3 : horizon ? HORIZON_LEVEL[horizon] : 3;
  const matrix = task.view?.matrix;
  return {
    id: bubble.id,
    title: (bubble.content ?? '').split('\n')[0].trim() || 'Untitled',
    day, time, level, fixed,
    minutes: finite(task.estimatedMinutes) && task.estimatedMinutes > 0 ? task.estimatedMinutes : null,
    ...readTouches(task, habits),
    steps: stepsOf(task).map((s) => ({ id: s.id, title: s.title, done: !!s.completed })),
    ties: [],
    matters: note.matters ?? (matrix?.importance ?? 0) >= 2,
    working: typeof note.working === 'boolean' ? note.working : null,
    notes: [(bubble.content ?? '').split('\n').slice(1).join('\n'), bubble.caption ?? ''].map((s) => s.trim()).filter(Boolean).join('\n\n'),
    pinned: !!note.pin,
    who: typeof note.who === 'string' && note.who.trim() ? note.who.trim() : null,
    unsorted: !matrix && !date && !horizon && !note.who,
    along: alongOf(task), trail: hopsOf(note), lift: part(note.lift),
    spent: finite(task.metadata?.focusSession?.actualMin) ? Math.max(0, Math.round(task.metadata.focusSession.actualMin)) : 0,
  };
}

/** How much a task matters, 0 to 1, and so how high it floats in Bubbles. The list and Atoms go by the date. */
export function weightOf(t: GardenTask): number {
  if (t.pinned) return 1;
  if (t.lift != null) return t.lift;
  const sure = t.touches.filter((x) => x.sure).length;
  return Math.min(0.98, 0.1 + (t.matters ? 0.42 : 0) + Math.min(3, sure) * 0.11 + (sure ? 0 : Math.min(1, t.touches.length) * 0.05) + Math.min(2, t.ties.length) * 0.05 + (isStarted(t) ? 0.06 : 0));
}
/** What is alike: mostly for the same part of life, or tied together. */
export const alike = (a: GardenTask, b: GardenTask) => a.id === b.id || a.ties.some((t) => t.id === b.id) || (!!mainArea(a) && mainArea(a) === mainArea(b));
// Something for today comes before something whose day has gone by, so a return never opens on old news.
const rank = (t: GardenTask) => (t.who ? 5000 : 0) + (t.pinned ? -1000 : 0) + (t.day != null ? Math.max(t.day, 0) * 10 + (t.day < 0 ? 1 : 0) : [4, 45, 160, 900][t.level]) - (t.matters ? 5 : 0) - (isStarted(t) ? 2 : 0);

function readHabits(bubbles: readonly Bubble[]) {
  return learnWords(bubbles.flatMap((b) => {
    const links = b.metadata?.canonicalTask?.domainLinks, areas = Array.isArray(links) ? links.flatMap((l) => (l?.userConfirmed && typeof l.domainId === 'string' ? areaOfDomain(l.domainId) ?? [] : [])) : [];
    return areas.length ? [{ title: (b.content ?? '').split('\n')[0], areas: [...new Set(areas)] }] : [];
  }));
}

/** Every open task, soonest first, with the ties between them filled in both ways. */
export function readGarden(bubbles: readonly Bubble[], now: Date): GardenTask[] {
  const open = bubbles.filter(belongsInGarden), habits = readHabits(bubbles);
  const tasks = open.map((b) => readGardenTask(b, now, habits));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  for (const bubble of open) {
    const links = bubble.metadata?.canonicalTask?.relationships;
    for (const link of Array.isArray(links) ? links : []) {
      const a = byId.get(bubble.id), b = byId.get(link?.targetTaskId);
      if (!link?.userConfirmed || !a || !b || a === b || a.ties.some((t) => t.id === b.id)) continue;
      const said = link.reason?.trim();
      const why: Record<string, [string, string]> = { 'depends-on': ['Waits for this', 'Has to wait for it'], tradeoff: ['Pulls against this', 'Pulls against this'], supports: ['Helps with this', 'Helps with this'] };
      const [there, here] = why[link.kind] ?? why.supports;
      a.ties.push({ id: b.id, why: said || (link.kind === 'depends-on' ? 'This has to happen first' : there), linkId: link.id, ownerId: a.id });
      b.ties.push({ id: a.id, why: said || here, linkId: link.id, ownerId: a.id });
    }
  }
  return tasks.map((t, i) => [t, i] as const).sort(([a, i], [b, j]) => rank(a) - rank(b) || i - j).map(([t]) => t);
}

export interface Finished { id: string; title: string; at: number; /** The parts of life it fed. */ areas: AreaId[]; who: string | null }
const LATELY = 7 * 864e5;
/** What got done this week, newest first, so it can be brought back or simply seen. */
export function readFinished(bubbles: readonly Bubble[], now: Date): Finished[] {
  return bubbles.filter((b) => (b.completed || b.metadata?.canonicalTask?.completed) && b.type !== 'Mood' && b.type !== 'Memory')
    .map((b) => ({ id: b.id, title: (b.content ?? '').split('\n')[0].trim() || 'Untitled', at: noteOf({ metadata: b.metadata as Task['metadata'] }).doneAt ?? b.updatedAt ?? 0, areas: [] as AreaId[], who: noteOf({ metadata: b.metadata as Task['metadata'] }).who ?? null, bubble: b }))
    .filter((d) => now.getTime() - d.at < LATELY).sort((a, b) => b.at - a.at).slice(0, 30).map(({ bubble, ...d }) => ({ ...d, areas: readTouches(bubbleToTask(bubble)).touches.map((t) => t.area) }));
}

/** One small way in, from the person's own notes or a pattern on this device. Nothing is sent anywhere. */
export function firstStep(bubble: Bubble): string | null {
  const [idea] = suggestBubbleSprouts(bubbleToTask(bubble), []);
  if (!idea) return null;
  if (idea.origin === 'notes') return idea.title;
  const [step, name] = idea.title.split(' — ');
  return name ? step : null;
}

export const areasOf = (t: GardenTask): AreaId[] => t.touches.map((x) => x.area);
export const mainArea = (t: GardenTask): AreaId | null => t.touches[0]?.area ?? null;
/** Open tasks whose words point to a part they aren't tied to yet. */
export const lookLike = (tasks: readonly GardenTask[], area: AreaId) => tasks.filter((t) => !t.touches.some((x) => x.area === area && x.sure) && AREAS[area]?.says.test(readWords(t.title)));
export const nextStep = (t: GardenTask): Step | null => t.steps.find((s) => !s.done) ?? null;
export const stepsDone = (t: GardenTask) => t.steps.filter((s) => s.done).length;
export const isStarted = (t: GardenTask) => t.working ?? (t.steps.some((s) => s.done) && t.steps.some((s) => !s.done));
/** The last place it passed. */
export const stageOf = (along: number) => STAGES.reduce((at, [from], i) => (along >= from - 0.001 ? i : at), 0);
export const sayAlong = (t: GardenTask) => (t.steps.length && stepsDone(t) && Math.abs(t.along - stepsDone(t) / t.steps.length) < 0.001 ? `${stepsDone(t)} of ${t.steps.length} steps done` : t.along > 0 ? (t.along >= 1 ? 'All but done' : STAGES[stageOf(t.along)][1]) : '');
/** What moved forward in the last week without being finished, furthest first. */
export function movedLately(tasks: readonly GardenTask[], now: Date): { task: GardenTask; from: number }[] {
  const since = now.getTime() - LATELY;
  return tasks.flatMap((task) => {
    const first = task.trail.findIndex((h) => h.at >= since), from = first > 0 ? task.trail[first - 1].to : 0;
    return first >= 0 && task.along > from + 0.001 ? [{ task, from }] : [];
  }).sort((a, b) => b.task.along - b.from - (a.task.along - a.from));
}
/** "Started Tuesday, halfway yesterday." The way it came, in a few words. */
export function sayTrail(t: GardenTask, now: Date): string {
  const today = lifeDay(now), seen: string[] = [];
  let stage = 0;
  for (const h of t.trail) {
    const to = stageOf(h.to);
    if (to > stage) seen.push(`${STAGES[to][1].toLowerCase()} ${sayDay(daysFrom(new Date(h.at), today), now).replace(/^(T|Y|L)/, (c) => c.toLowerCase())}`);
    else if (to < stage) seen.length = Math.min(seen.length, to);
    stage = to;
  }
  return seen.length ? `${listOf(seen).replace(/^./, (c) => c.toUpperCase())}.` : '';
}

/** The person's own life, as opposed to work and money. */
export const isPersonal = (t: GardenTask) => !t.who && !!AREAS[mainArea(t) ?? '']?.own;

/** The list, in the order someone goes down it. Nothing is called Today: this week is enough. */
export const SECTIONS = ['Pinned', 'This week', 'Working on now', 'Later', 'No date', 'Waiting on others'] as const;
export function inOrder(tasks: readonly GardenTask[]): { name: (typeof SECTIONS)[number]; tasks: GardenTask[] }[] {
  const of = (t: GardenTask) => (t.who ? 5 : t.pinned ? 0 : isStarted(t) ? 2 : t.level < 2 ? 1 : t.level + 1);
  return SECTIONS.map((name, i) => ({ name, tasks: tasks.filter((t) => of(t) === i) })).filter((s) => s.tasks.length);
}

/* ---------- saying it ---------- */
export function sayDay(day: number, now: Date, short = false): string {
  const date = addDays(lifeDay(now), day);
  if (day === 0) return 'Today';
  if (day === 1) return 'Tomorrow';
  if (day === -1) return 'Yesterday';
  if (Math.abs(day) < 7) return (day < 0 ? 'Last ' : '') + date.toLocaleDateString('en-US', { weekday: short ? 'short' : 'long' });
  return date.toLocaleDateString('en-US', { ...(day > 0 && day < 14 && { weekday: 'short' }), month: 'short', day: 'numeric' });
}
/** A day with its date, for choosing between two that share a name. */
export const sayExactDay = (day: number, now: Date) => `${day === 0 ? 'Today' : addDays(lifeDay(now), day).toLocaleDateString('en-US', { weekday: 'long' })}, ${addDays(lifeDay(now), day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
export function sayWhen(t: Pick<GardenTask, 'day' | 'time' | 'level'>, now: Date): string {
  if (t.day == null) return LEVELS[t.level];
  const day = sayDay(t.day, now);
  return (t.day < 0 ? `From ${day.replace(/^Y/, 'y').replace(/^L/, 'l')}` : day) + (t.time && t.day >= 0 ? ` at ${sayTime(t.time)}` : '');
}
/** Why a task is where it is, in words the person can check. */
export function whyHere(t: GardenTask, now: Date): string {
  const day = t.day == null ? '' : `${sayDay(t.day, now)}${t.time && t.day >= 0 ? ` at ${sayTime(t.time)}` : ''}`.replace(/^(T|L|Y)(?=oday|omorrow|ast|esterday)/, (c) => c.toLowerCase());
  const and = isStarted(t) ? ' and you’ve started it' : '', red = t.matters ? ' It needs more attention.' : '';
  if (t.who) return `${t.who} has this one.${day ? ` It’s for ${day}.` : ''}${red}`;
  if (t.pinned) return `You pinned it to the top${day ? `. It’s for ${day}` : ''}.${red}`;
  if (t.level === 3) return `No date, so it can wait until you want it.${red}`;
  if (t.day == null) return t.level ? `You put it in ${LEVELS[t.level]}${and}.${red}` : `You put it near the top${and}.${red}`;
  if (t.day < 0) return `It was for ${day}, so it stays near the top.${red}`;
  if (t.level === 0) return `At the top because it’s for ${day}${and}.${red}`;
  return `It’s for ${day}${and}.${red || ' It rises as the day gets closer.'}`;
}
/** Why a task floats where it does in Bubbles: what makes it matter first, then when it's for. */
export function whyFloats(t: GardenTask, now: Date): string {
  const sure = t.touches.filter((x) => x.sure).map((x) => AREAS[x.area].name), feeds = sure.length > 1 ? `it feeds ${listOf(sure)}` : '';
  const why = [t.matters && 'you said it needs more attention', feeds, t.ties.length > 1 && `it’s tied to ${t.ties.length} others`, isStarted(t) && 'you’ve started it'].filter((x): x is string => !!x).slice(0, 2);
  const high = weightOf(t) >= 0.5, when = t.day == null ? '' : ` It’s for ${sayDay(t.day, now).replace(/^(T|L|Y)(?=oday|omorrow|ast|esterday)/, (c) => c.toLowerCase())}.`;
  if (t.pinned) return `You pinned it, so it stays at the top.${when}`;
  if (t.lift != null) return `You put it at this height.${when}`;
  return `${why.length ? `${high ? 'It floats high' : 'It floats here'} because ${listOf(why)}.` : 'It floats low because nothing says it matters more than the rest.'}${when}`;
}
export function sayLength(minutes: number | null): string {
  if (minutes == null) return '';
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m ? `${h} h ${m} min` : h === 1 ? '1 hour' : `${h} hours`;
}
export const listOf = (a: string[]) => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;

/* ---------- changing it ---------- */
export interface Change {
  title?: string;
  day?: number | null;
  /** Used only together with `day`. */
  time?: string | null;
  minutes?: number;
  /** How high it floats in Bubbles. Null lets it find its own height again. */
  lift?: number | null;
  /** How far along it is, in the person's own judgment. */
  along?: number;
  /** Minutes just worked on it. */
  worked?: number;
  matters?: boolean;
  soon?: boolean;
  steps?: Step[];
  done?: boolean;
  pin?: boolean;
  working?: boolean;
  notes?: string;
  /** Who has it. Null makes it the person's own again. */
  who?: string | null;
}
export const newStep = (title: string): Step => ({ id: crypto.randomUUID(), title, done: false });

function edited(bubble: Bubble, edit: (task: Task) => void): Bubble {
  const task = bubbleToTask(bubble);
  edit(task);
  task.updatedAt = Math.max(Date.now(), (bubble.updatedAt ?? 0) + 1);
  return mergeTaskIntoBubble(bubble, task);
}
const jot = (task: Task, note: GardenNote) => { task.metadata = { ...task.metadata, garden: { ...noteOf(task), ...note } }; };
const isHorizonTag = (name: string) => ['today', 'week', 'later'].includes(name.toLowerCase());

function setDay(task: Task, day: number | null, time: string | null, now: Date) {
  const view = { ...task.view };
  if (day == null) {
    task.due = undefined;
    task.tags = task.tags.filter((tag) => !isHorizonTag(tag.name));
    delete view.atomic;
  } else {
    // Noon keeps an all-day date on its own day when clocks or time zones shift.
    const at = addDays(lifeDay(now), day), [h, m] = (time ?? '12:00').split(':').map(Number);
    at.setHours(h, m);
    task.due = at.getTime();
    view.atomic = { ...view.atomic, shell: day <= 0 ? 'today' : day <= 6 ? 'week' : 'later' };
  }
  task.view = view;
  jot(task, { time: day == null ? null : time });
}

export function changeBubble(bubble: Bubble, change: Change, now: Date): Bubble {
  return edited(bubble, (task) => {
    const was = alongOf(task);
    // Only the first line is the name. What comes after it is notes, and a new name leaves those alone.
    const [name, ...rest] = (task.title ?? '').split('\n');
    if (change.title?.trim()) task.title = [change.title.trim(), ...rest].join('\n');
    if (change.notes !== undefined) { task.title = change.title?.trim() || name; task.description = change.notes.trim() || undefined; }
    if (change.working !== undefined) {
      // Setting something aside never undoes how far it got.
      if (!change.working && was && noteOf(task).along === undefined && !stepsOf(task).some((s) => s.completed)) jot(task, { along: was });
      jot(task, { working: change.working });
    }
    if (change.who !== undefined) jot(task, { who: change.who?.trim() || undefined });
    if (change.day !== undefined && !finite(task.start)) setDay(task, change.day, change.time ?? null, now);
    if (change.minutes) {
      task.estimatedMinutes = change.minutes;
      if (task.metadata?.outliner) task.metadata = { ...task.metadata, outliner: { ...task.metadata.outliner, estimateMin: change.minutes } };
    }
    if (change.lift !== undefined) jot(task, { lift: change.lift == null ? undefined : Math.round((part(change.lift) ?? 0) * 1000) / 1000 });
    if (change.matters !== undefined) {
      const urgency = change.soon === undefined ? task.view?.matrix?.urgency ?? 1 : change.soon ? 3 : 1, importance = change.matters ? 3 : 1;
      // A height given by hand was about how much it mattered then.
      jot(task, { matters: change.matters, lift: undefined });
      task.view = { ...task.view, matrix: { urgency, importance, quadrant: urgency >= 2 ? (importance >= 2 ? 1 : 3) : importance >= 2 ? 2 : 4 } };
    }
    if (change.pin !== undefined) jot(task, { pin: change.pin || undefined });
    if (change.steps) task.metadata = { ...task.metadata, outliner: { ...task.metadata?.outliner, steps: change.steps.map((s) => ({ ...task.metadata?.outliner?.steps?.find((o) => o.id === s.id), id: s.id, title: s.title, completed: s.done })) } };
    // Ticking a step says how far along it is, so an older answer makes way.
    if (change.steps && change.along === undefined) jot(task, { along: undefined });
    if (change.along !== undefined) jot(task, { along: part(change.along) ?? 0, working: change.along > 0 });
    if (change.worked) {
      const had = task.metadata?.focusSession, end = now.getTime();
      task.metadata = { ...task.metadata, focusSession: { ...had, actualMin: (finite(had?.actualMin) ? had.actualMin : 0) + Math.round(change.worked), startedAt: had?.startedAt ?? end - change.worked * 60_000, completedAt: end } };
    }
    const to = alongOf(task);
    if (to !== was) jot(task, { trail: [...hopsOf(noteOf(task)), { at: now.getTime(), to }].slice(-24) });
    if (change.done !== undefined) { task.completed = change.done; jot(task, { doneAt: change.done ? now.getTime() : undefined, working: undefined }); }
  });
}

/** Sets one part of life on or off, or changes what the task does there. Always the person's own choice. */
export function touchBubble(bubble: Bubble, area: AreaId, to: { on: boolean; why?: string; takes?: boolean }): Bubble {
  return edited(bubble, (task) => {
    const links = Array.isArray(task.domainLinks) ? [...task.domainLinks] : [];
    const mine = links.filter((l) => areaOfDomain(l?.domainId) === area), rest = links.filter((l) => !mine.includes(l));
    if (!to.on) {
      // Turning off the only guess has to be remembered, or the guess would come straight back.
      if (!mine.length && !links.length) {
        const kept = readTouches(task).touches.filter((t) => t.area !== area);
        task.domainLinks = kept.map((t) => maybeLink(t.area, t.why));
        if (!kept.length) jot(task, { noGuess: true });
      } else task.domainLinks = rest;
      return;
    }
    const had = mine.find((l) => l.userConfirmed) ?? mine[0], now = Date.now();
    // Saying yes to one part leaves the other guesses where they were.
    if (!links.length) links.push(...readTouches(task).touches.filter((t) => t.area !== area).map((t) => maybeLink(t.area, t.why)));
    const link: TaskDomainLink = had
      ? { ...had, userConfirmed: true, updatedAt: now }
      : createConfirmedDomainLink({ domainId: AREAS[area].domainId, label: AREAS[area].domainLabel, source: 'user' }, { now });
    const why = to.why ?? had?.reason ?? had?.suggestionReason;
    if (why?.trim()) link.reason = why.trim(); else delete link.reason;
    if (to.takes !== undefined) link.effect = to.takes ? 'tradeoff' : 'supports';
    task.domainLinks = had ? links.filter((l) => l === had || !mine.includes(l)).map((l) => (l === had ? link : l)) : [...links, link];
  });
}
function maybeLink(area: AreaId, why: string): TaskDomainLink {
  return { id: crypto.randomUUID(), domainId: AREAS[area].domainId, label: AREAS[area].domainLabel, userConfirmed: false, source: 'assistant', ...(why && { suggestionReason: why }), createdAt: Date.now() };
}

export interface NewTask {
  title: string; day: number | null; time?: string | null; minutes?: number | null;
  /** Parts of life the person chose. */
  areas?: AreaId[];
  /** Parts of life suggested for them, still to confirm. */
  maybe?: Partial<Record<AreaId, string>>;
  steps?: string[];
  who?: string | null; notes?: string;
}
export function newBubble(from: NewTask, now: Date): Bubble {
  const stamp = now.getTime();
  const task: Task = {
    id: crypto.randomUUID(), type: 'task', title: from.title.trim(), completed: false, priority: 50, tags: [],
    createdAt: stamp, updatedAt: stamp, actionability: 'actionable',
    ...(from.minutes && { estimatedMinutes: from.minutes }),
    domainLinks: [
      ...(from.areas ?? []).map((a) => createConfirmedDomainLink({ domainId: AREAS[a].domainId, label: AREAS[a].domainLabel, source: 'user' }, { now: stamp })),
      ...Object.entries(from.maybe ?? {}).filter(([a]) => !from.areas?.includes(a as AreaId)).map(([a, why]) => maybeLink(a as AreaId, why)),
    ],
    ...(from.steps?.length && { metadata: { outliner: { steps: from.steps.map((title) => ({ id: crypto.randomUUID(), title, completed: false })) } } }),
  };
  setDay(task, from.day, from.time ?? null, now);
  if (from.who) jot(task, { who: from.who });
  if (from.notes) task.description = from.notes;
  return taskToBubble(task);
}

/** Ties two tasks together, or says why they can't be. */
export function tieBubbles(from: Bubble, to: Bubble, all: readonly Bubble[], why: string): Bubble | null {
  const tasks = all.map(bubbleToTask), a = tasks.find((t) => t.id === from.id), b = tasks.find((t) => t.id === to.id);
  if (!a || !b || !isRelationshipTask(a) || !isRelationshipTask(b) || !validateTaskRelationship(a, b.id, 'supports', tasks).valid) return null;
  const link: TaskRelationship = createConfirmedTaskRelationship(a, b.id, 'supports', tasks, { reason: why });
  return edited(from, (task) => { task.relationships = [...(Array.isArray(task.relationships) ? task.relationships : []), link]; });
}
export const untieBubble = (bubble: Bubble, linkId: string) => edited(bubble, (task) => { task.relationships = (task.relationships ?? []).filter((l) => l?.id !== linkId); });
