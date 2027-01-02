/**
 * The five parts of life the garden draws, and the looks it can wear.
 *
 * Parts of life are stored as the app's own life domains (`TaskDomainLink`), so
 * everything confirmed here also shows in the older views, and the other way round.
 */
export type AreaId = 'home' | 'body' | 'work' | 'family' | 'money';
export type Creature = 'moss' | 'drip' | 'bean' | 'ember' | 'nub';
export type Pose = 'idle' | 'blink' | 'wave' | 'cheer' | 'cheer2' | 'left' | 'right' | 'sleep';

interface Area {
  name: string;
  creature: Creature;
  /** The domain a new link is saved under. */
  domainId: string;
  domainLabel: string;
  /** Other saved domains that belong to the same part of life. */
  also: readonly string[];
  /** Pale and deep tints, used where there are no pictures. */
  tint: readonly [string, string];
}

export const AREAS: Record<AreaId, Area> = {
  home: { name: 'Home', creature: 'moss', domainId: 'home-personal', domainLabel: 'Home & personal', also: ['home'], tint: ['#d3dba0', '#6d7f2c'] },
  body: { name: 'Body', creature: 'drip', domainId: 'physical-health', domainLabel: 'Physical health', also: ['mindfulness', 'health', 'body'], tint: ['#aee3da', '#1f8276'] },
  work: { name: 'Work', creature: 'bean', domainId: 'career', domainLabel: 'Career', also: ['education', 'work'], tint: ['#b4d0ee', '#2f66a3'] },
  family: { name: 'Family', creature: 'ember', domainId: 'family', domainLabel: 'Family', also: ['friends-community', 'friends'], tint: ['#ffc3b1', '#c4523a'] },
  money: { name: 'Money', creature: 'nub', domainId: 'financial-wellbeing', domainLabel: 'Financial wellbeing', also: ['money', 'finance'], tint: ['#f1d199', '#a06c1f'] },
};
export const AREA_IDS = Object.keys(AREAS) as AreaId[];
export const isArea = (value: unknown): value is AreaId => typeof value === 'string' && Object.prototype.hasOwnProperty.call(AREAS, value);

/** The part of life a saved domain belongs to, or null for one the person named themselves. */
export function areaOfDomain(domainId: string): AreaId | null {
  return AREA_IDS.find((id) => AREAS[id].domainId === domainId || AREAS[id].also.includes(domainId)) ?? null;
}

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
/** The ball an atom is made of, or null where it is drawn plain. Water has its own, and the rest are bright felt. */
export const atomUrl = (look: LookId, a: AreaId | 'middle') => (look === 'plain' ? null : look === 'tide' && a !== 'middle' ? picture(`o_glass_${a}_0`) : picture(`a_${a}`));
export const atomSceneUrl = () => picture('paper_atoms');
export const grainUrl = () => picture('paper_grain');
/** A task with no part of life yet borrows the home picture, drawn without its color. */
export const orbUrl = (look: LookId, area: AreaId | null, started: boolean) =>
  LOOKS[look].orb ? picture(`o_${LOOKS[look].orb}_${area ?? 'home'}_${started ? 1 : 0}`) : null;
