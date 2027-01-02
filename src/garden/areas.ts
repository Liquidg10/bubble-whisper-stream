import { matcher, packFor } from './words';

/**
 * The parts of life the garden draws, and the looks it can wear.
 *
 * It starts with five, and the person names their own from there. Parts are stored as the
 * app's own life domains (`TaskDomainLink`), so everything confirmed here also shows in
 * the older views, and the other way round.
 */
export type AreaId = string;
export type Creature = 'moss' | 'drip' | 'bean' | 'ember' | 'nub';
export type Pose = 'idle' | 'blink' | 'wave' | 'cheer' | 'cheer2' | 'left' | 'right' | 'sleep';

/** The colors a part can be. Each has its own felt ball, sea glass and paper bag, and the first five are named for the parts that start with them. */
export const COLORS = {
  family: { name: 'Coral', tint: ['#ffc3b1', '#c4523a'], bright: '#f58a6f' },
  money: { name: 'Gold', tint: ['#f1d199', '#a06c1f'], bright: '#f0b84a' },
  home: { name: 'Moss', tint: ['#d3dba0', '#6d7f2c'], bright: '#b9cc5e' },
  work: { name: 'Blue', tint: ['#b4d0ee', '#2f66a3'], bright: '#7fb2ea' },
  body: { name: 'Seafoam', tint: ['#aee3da', '#1f8276'], bright: '#6fd0c3' },
  plum: { name: 'Plum', tint: ['#d9c6ee', '#74509f'], bright: '#b692e2' },
  rose: { name: 'Rose', tint: ['#f6c3d6', '#b0446f'], bright: '#ee86ae' },
  clay: { name: 'Clay', tint: ['#dcbba6', '#86523a'], bright: '#c58d6c' },
  stone: { name: 'Stone', tint: ['#d5dade', '#5b6873'], bright: '#b3bec9' },
  lemon: { name: 'Lemon', tint: ['#f2e6a0', '#857214'], bright: '#ecd75a' },
  indigo: { name: 'Indigo', tint: ['#bcc0ee', '#454aa0'], bright: '#8086dc' },
  wine: { name: 'Wine', tint: ['#e3b4b8', '#8b2f40'], bright: '#c9646f' },
} as const;
export type ColorId = keyof typeof COLORS;
export const COLOR_IDS = Object.keys(COLORS) as ColorId[];

/** One part of life as the person keeps it. */
export interface Part { id: AreaId; name: string; color: ColorId; /** Words that point a task here, with commas between. */ words: string; /** The bigger part it sits inside, whose color it wears. Left out when it stands on its own. */ in?: AreaId }

interface Area {
  name: string;
  color: ColorId;
  creature: Creature;
  /** The domain a new link is saved under. */
  domainId: string;
  domainLabel: string;
  /** Other saved domains that belong to the same part of life. */
  also: readonly string[];
  /** Pale and deep tints, used where there are no pictures, and the bright one light is made of. */
  tint: readonly [string, string];
  bright: string;
  /** What a task has to say to be a maybe for it. */
  says: RegExp;
  /** Their own life, as opposed to work and money. */
  own: boolean;
  /** The bigger part it sits inside. */
  in: AreaId | null;
  /** Still means what the app's own guesses take it to mean. */
  known: boolean;
}

type Start = Pick<Area, 'name' | 'creature' | 'domainId' | 'domainLabel' | 'also'>;
/** What everyone begins with. */
export const STARTS: Record<string, Start> = {
  family: { name: 'Family', creature: 'ember', domainId: 'family', domainLabel: 'Family', also: ['friends-community', 'friends'] },
  money: { name: 'Money', creature: 'nub', domainId: 'financial-wellbeing', domainLabel: 'Financial wellbeing', also: ['money', 'finance'] },
  home: { name: 'Home', creature: 'moss', domainId: 'home-personal', domainLabel: 'Home & personal', also: ['home'] },
  work: { name: 'Work', creature: 'bean', domainId: 'career', domainLabel: 'Career', also: ['education', 'work'] },
  body: { name: 'Body', creature: 'drip', domainId: 'physical-health', domainLabel: 'Physical health', also: ['mindfulness', 'health', 'body'] },
};
export const isStart = (id: string) => Object.prototype.hasOwnProperty.call(STARTS, id);
export const START_PARTS: readonly Part[] = Object.keys(STARTS).map((id) => ({ id, name: STARTS[id].name, color: id as ColorId, words: packFor(STARTS[id].name)?.words ?? '' }));

/** Every part there is or has been, so something tied to one that was taken out can still say its name. */
export const AREAS: Record<AreaId, Area> = Object.create(null);
/** The ones in use. Each bigger part is followed by the smaller ones inside it. */
export const AREA_IDS: AreaId[] = [];
/** The ones that stand on their own, in the order they sit round the middle: from the top, and clockwise. */
export const TOP_IDS: AreaId[] = [];
export const insideOf = (id: AreaId): AreaId[] => AREA_IDS.filter((a) => AREAS[a].in === id);
/** The bigger part this one is in, or itself. */
export const topOf = (id: AreaId): AreaId => AREAS[id]?.in ?? id;
/** A part and everything inside it. */
export const within = (id: AreaId) => (a: AreaId) => a === id || AREAS[a]?.in === id;

const areaFrom = (part: Part): Area => {
  const { id, name, color, words } = part;
  const start = isStart(id) ? STARTS[id] : null, pack = packFor(name), { tint, bright } = COLORS[color];
  return {
    name, color, tint, bright, in: part.in ?? null, creature: start?.creature ?? 'moss', also: start?.also ?? [], domainId: start?.domainId ?? id, domainLabel: start && name === start.name ? start.domainLabel : name,
    says: matcher(name, words), own: pack?.key !== 'work' && pack?.key !== 'money', known: !start || pack?.key === id,
  };
};
/** Puts these parts in use. Everything that draws or sorts by part of life reads the two lists above. */
export function putInUse(parts: readonly Part[], gone: readonly Part[] = []) {
  for (const id of Object.keys(AREAS)) delete AREAS[id];
  const wears = (p: Part): Part => ({ ...p, color: [...parts, ...gone].find((q) => q.id === p.in)?.color ?? p.color });
  for (const p of [...START_PARTS, ...gone, ...parts]) AREAS[p.id] = areaFrom(wears(p));
  const tops = parts.filter((p) => !p.in).map((p) => p.id);
  TOP_IDS.splice(0, TOP_IDS.length, ...tops);
  AREA_IDS.splice(0, AREA_IDS.length, ...tops.flatMap((id) => [id, ...parts.filter((p) => p.in === id).map((p) => p.id)]));
}
putInUse(START_PARTS);

export const isArea = (value: unknown): value is AreaId => typeof value === 'string' && AREA_IDS.includes(value);

/** The part of life a saved domain belongs to, or null for one that isn't in use here. */
export function areaOfDomain(domainId: string): AreaId | null {
  return AREA_IDS.find((id) => AREAS[id].domainId === domainId) ?? AREA_IDS.find((id) => AREAS[id].also.includes(domainId)) ?? null;
}
/** A part in the middle of a sentence. The everyday five go small, and a name of their own stays as they wrote it, since it may be a person. */
export const spoken = (a: AreaId) => (isStart(a) && AREAS[a].name === STARTS[a].name ? AREAS[a].name.toLowerCase() : AREAS[a].name);
/** What a part that was taken out was called, for the tasks still tied to it. */
export const nameOfDomain = (domainId: string): string | null => Object.values(AREAS).find((a) => a.domainId === domainId)?.name ?? null;

/** The creatures are resting for now. Their pictures and code stay, so turning this on brings them back. */
export const CREATURES: boolean = false;

export type LookId = 'garden' | 'tide' | 'paper' | 'plain';
export const LOOKS: Record<LookId, { name: string; note: string; orb: 'bag' | 'glass' | 'felt' | null; started: string }> = {
  paper: { name: 'Cut paper', note: 'Layered card, felt balls', orb: 'felt', started: 'Stitched' },
  garden: { name: 'Zen garden', note: 'Raked sand, moss, candles in paper bags', orb: 'bag', started: 'Bright' },
  tide: { name: 'Tide pool', note: 'Water, coral, sea glass', orb: 'glass', started: 'Glowing' },
  plain: { name: 'Plain', note: 'No scenery, almost no movement', orb: null, started: 'Outlined' },
};
export const LOOK_IDS = Object.keys(LOOKS) as LookId[];

const picture = (name: string) => `${import.meta.env.BASE_URL}garden/${name}.webp`;
export const faceUrl = (area: AreaId, pose: Pose = 'idle') => picture(`c_${AREAS[area].creature}_${pose}`);
export const thumbUrl = (look: LookId) => picture(`${look}_thumb`);
export const sceneUrl = (look: LookId, portrait: boolean, down: boolean, layer: 'A' | 'B' | 'C' | 'X') =>
  picture(`${look}${down ? '_down' : ''}_${portrait ? 'p' : 'd'}_${layer}`);
/** A color on its own, as the atoms wear it. */
export const ballUrl = (look: LookId, color: ColorId) => (look === 'plain' ? null : picture(look === 'tide' ? `o_glass_${color}_0` : `a_${color}`));
/** The ball an atom is made of, or null where it is drawn plain. Water has its own, and the rest are bright felt. */
export const atomUrl = (look: LookId, a: AreaId | 'middle') => (a !== 'middle' ? ballUrl(look, AREAS[a].color) : look === 'plain' ? null : picture('a_middle'));
export const atomSceneUrl = () => picture('paper_atoms');
export const grainUrl = () => picture('paper_grain');
/** A task with no part of life yet borrows the home picture, drawn without its color. */
export const orbUrl = (look: LookId, area: AreaId | null, started: boolean) =>
  LOOKS[look].orb ? picture(`o_${LOOKS[look].orb}_${area ? AREAS[area].color : 'home'}_${started ? 1 : 0}`) : null;
