/**
 * Where everything sits. Pure geometry, so it can be tested without a screen.
 * In Bubbles, up is how much it matters and across is when.
 */
import scenes from './scenes.json';
import { AREA_IDS, type AreaId, type LookId } from './areas';
import { areasOf, mainArea, weightOf, type GardenTask } from './model';

export type Point = [number, number];
interface SceneShape { aspect: number; center: Point; rings: Point[][] }
const SCENES = scenes as unknown as Record<Exclude<LookId, 'plain'>, { d: SceneShape; p: SceneShape }>;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export interface Frame {
  W: number; H: number; small: boolean; portrait: boolean;
  /** Height of a creature, or 0 when they are not here. */
  friend: number;
  top: number; floor: number; l: number; r: number;
  large: boolean;
}
export function frameOf(W: number, H: number, friends: boolean, large: boolean): Frame {
  const small = W < 760;
  return {
    W, H, small, large, portrait: W / H < 1.02,
    friend: friends ? clamp(Math.min(H * 0.155, W * 0.2), small ? 62 : 80, small ? 84 : 132) : 0,
    top: small ? 118 : 128, floor: H - (small ? 84 : 92),
    l: small ? 8 : W * 0.125, r: small ? W - 8 : W * 0.875,
  };
}

export interface LifeLayout { W: number; H: number; C: Point; R: Point; z: number; /** The list sits under the picture on a screen held upright. */ down: boolean; rowH: number; rowW: number; most: number; list: { left: number; top: number; width: number }; /** Where the picture ends. */ foot: number }
/** The atoms get everything the narrow list doesn't need. */
export function layLife({ W, H }: Frame, lines: number): LifeLayout {
  const head = 62, acts = 84;
  if (W / H < 0.95) {
    const rowH = clamp(W * 0.115, 44, 62), gap = 8, fit = clamp(Math.floor((H * 0.34) / (rowH + gap)), 2, 4), rows = clamp(Math.ceil(lines / 2), 1, fit), top = H - acts - 60 - rows * (rowH + gap), tall = top - 10 - head, z = Math.min(W / 900, tall / 960);
    return { W, H, down: true, z, C: [W / 2, head + tall / 2], R: [W / 2 - 146 * z, tall / 2 - 134 * z], rowH, rowW: (W - 24 - gap) / 2, most: rows * 2, list: { left: 12, top, width: W - 24 }, foot: top };
  }
  const wide = clamp(W * 0.168, 214, 330), x0 = 16 + wide, tall = H - head - 10, rowH = clamp(H * 0.056, 44, 60), z = Math.min((W - x0) / 1302, tall / 852) * 1.2, r = 128 * z;
  return { W, H, down: false, z, C: [(x0 + W) / 2 + 4, head + tall / 2], R: [(W - x0) / 2 - r - 22 * z, tall / 2 - r - 4 * z], rowH, rowW: wide, most: clamp(Math.floor((H - 84 - 104) / (rowH + 8)), 3, 8), list: { left: 16, top: 76, width: wide }, foot: H };
}

export interface Spot { task: GardenTask; x: number; y: number; d: number }

/** Bigger takes longer. A task nobody has timed gets the middle size. */
export function sizeOf(t: GardenTask, F: Frame): number {
  const m = t.minutes ?? 30, n = m <= 10 ? 0 : m <= 30 ? 1 : m <= 60 ? 2 : 3;
  return (F.small ? [80, 84, 92, 104] : [104, 116, 134, 158])[n] * (F.large && !F.small ? 1.08 : 1);
}

/* ---------- Bubbles ---------- */
/** 0 soon, 1 this week, 2 later, 3 no date. */
export type When = 0 | 1 | 2 | 3;
export const WHENS = ['Soon', 'This week', 'Later', 'No date'] as const;
export interface Column { when: When; x0: number; x1: number }
export interface BubbleLayout {
  spots: Spot[];
  cols: Column[];
  /** Where the highest and lowest bubbles reach. */
  top: number; floor: number;
  hidden: number;
}
/** Today and tomorrow are both soon. */
const whenOf = (t: GardenTask): When => (t.day != null ? (t.day <= 1 ? 0 : t.day <= 6 ? 1 : 2) : t.level);
/** Further along a column is further off, so things due around the same time hang together. */
const within = (t: GardenTask, when: When) => (t.day == null ? null : when === 0 ? (t.day <= 0 ? 0.28 : 0.72) : when === 1 ? (t.day - 1.5) / 5 : when === 2 ? Math.min(0.92, 0.1 + Math.log2(Math.max(1, t.day / 7)) / 4) : null);

/**
 * Up is how much it matters, across is when. What matters most is placed first and everything else
 * finds the nearest free room, so nothing overlaps and nothing has to be first.
 */
export function layBubbles(tasks: GardenTask[], F: Frame): BubbleLayout {
  const at = layAt(tasks, F, 1);
  // A full screen draws everything a little smaller before it leaves anything out.
  // If some still don't fit, a line at the bottom says how many, and it needs its own room.
  return at.hidden ? [0.9, 0.8].map((by) => layAt(tasks, F, by)).find((o) => !o.hidden) ?? layAt(tasks, { ...F, floor: F.floor - 50 }, 0.8) : at;
}
function layAt(tasks: GardenTask[], F: Frame, by: number): BubbleLayout {
  // A phone has room for three columns, so what has no date waits with what's later.
  const l = F.small ? F.l : F.W * 0.06, r = F.small ? F.r : F.W * 0.94, top = F.top + 34, floor = F.floor - 2;
  const inCol = (t: GardenTask): When => (F.small && whenOf(t) === 3 ? 2 : whenOf(t)), kinds: When[] = F.small ? [0, 1, 2] : [0, 1, 2, 3];
  const load = kinds.map((k) => tasks.filter((t) => inCol(t) === k).reduce((sum, t) => sum + sizeOf(t, F) ** 2, 0)), all = load.reduce((a, b) => a + b, 0) || 1, least = load.map((n) => (F.small ? (n ? 0.29 : 0.2) : n ? 0.17 : 0.1)), spare = 1 - least.reduce((a, b) => a + b, 0);
  let x = l;
  const cols = kinds.map((when, i): Column => { const w = (r - l) * (least[i] + spare * (load[i] / all)), x0 = x; x += w; return { when, x0, x1: x }; });
  const spots: Spot[] = [], order = tasks.map((t, i) => ({ t, i, w: weightOf(t) })).sort((a, b) => b.w - a.w || a.i - b.i), most = Math.max(0.3, ...order.filter(({ t }) => t.lift == null && !t.pinned).map((o) => o.w));
  for (const { when, x0, x1 } of cols) {
    const its = order.filter(({ t }) => inCol(t) === when), here: Spot[] = [], free = its.filter(({ t }) => t.lift == null && !t.pinned);
    its.forEach(({ t, w }) => {
      const d = Math.min(sizeOf(t, F) * by, x1 - x0 - 4), rad = d / 2, tall = Math.max(1, floor - top - d), rank = free.length > 1 ? 1 - free.findIndex((o) => o.t === t) / (free.length - 1) : w;
      // Half by how much it matters, half by where that puts it among the others, so a column never bunches up.
      const high = t.lift != null || t.pinned ? w : w / most * 0.55 + rank * 0.45, ty = top + rad + (1 - high) * tall;
      const area = mainArea(t), lean = within(t, when) ?? (area ? (AREA_IDS.indexOf(area) + 0.5) / AREA_IDS.length : 0.5), tx = x0 + 2 + rad + clamp(lean, 0, 1) * Math.max(0, x1 - x0 - 4 - d);
      let best: [number, number, number] | null = null;
      for (let y = top + rad; y <= floor - rad + 0.5; y += 7) for (let px = x0 + 2 + rad; px <= x1 - 2 - rad + 0.5; px += 7) {
        // Being at the right height matters more than being at the right day within a column. Alike ones pull together.
        let cost = (y < ty ? (ty - y) * 3.2 : (y - ty) * 1.5) + Math.abs(px - tx) * 0.8;
        if (best && cost - 24 * here.length >= best[2]) continue;
        let hit = false;
        for (const o of here) { const gap = Math.hypot(o.x - px, o.y - y) - o.d / 2 - rad; if (gap < 3) { hit = true; break; } if (area && mainArea(o.task) === area) cost += Math.min(24, gap * 0.12) - 24; }
        if (!hit && (!best || cost < best[2])) best = [px, y, cost];
      }
      if (best) here.push({ task: t, x: best[0], y: best[1], d });
    });
    spots.push(...here);
  }
  return { spots, cols, top, floor, hidden: tasks.length - spots.length };
}
/** What letting go of a bubble here means: a new day, a new height, or both. Small slips change nothing. */
export function dropAt(x: number, y: number, by: { x: number; y: number }, at: BubbleLayout, was: Spot): { day?: number | null; lift?: number } {
  const col = at.cols.find((c) => x < c.x1) ?? at.cols.at(-1), from = at.cols.find((c) => was.x < c.x1) ?? at.cols.at(-1), half = was.d / 2, f = clamp((x - col.x0) / (col.x1 - col.x0), 0, 1);
  const day = col === from ? undefined : [f < 0.5 ? 0 : 1, 2 + Math.min(4, Math.floor(f * 5)), 12, null][col.when];
  return { ...(day !== undefined && { day }), ...(Math.abs(by.y) > 26 && { lift: 1 - clamp((y - at.top - half) / Math.max(1, at.floor - at.top - was.d), 0, 1) }) };
}

/* ---------- Day by day ---------- */
export interface DayRow { day: number; y: number; h: number }
export interface DayLayout { spots: (Spot & { labelW: number })[]; rows: DayRow[]; hidden: number }
export function layDays(tasks: GardenTask[], F: Frame): DayLayout {
  const items = tasks.filter((t) => t.day != null && t.day < 7), cols = F.small ? 2 : 3, x0 = F.small ? 84 : F.l + 110, cw = (F.r - x0) / cols;
  const days = Array.from({ length: 7 }, (_, day) => ({ day, items: items.filter((t) => Math.max(0, t.day) === day) }));
  const bottom = F.floor - (F.friend ? F.friend * 0.74 : 46), lines = days.map((d) => Math.max(1, Math.ceil(d.items.length / cols)));
  const rh = (bottom - F.top - 4) / lines.reduce((a, b) => a + b, 0), d = Math.min(F.small ? 54 : 66, rh - 4);
  const rows: DayRow[] = [], spots: DayLayout['spots'] = [];
  let y = F.top + 2;
  days.forEach((row, i) => {
    rows.push({ day: row.day, y, h: rh * lines[i] });
    row.items.forEach((task, j) => spots.push({ task, d, x: x0 + (j % cols) * cw + d / 2, y: y + rh * (Math.floor(j / cols) + 0.5), labelW: cw - d - 10 }));
    y += rh * lines[i];
  });
  return { spots, rows, hidden: tasks.length - items.length };
}
export const dayOfRow = (y: number, rows: DayRow[]) => rows.reduce((day, r) => (y > r.y ? r.day : day), 0);

/* ---------- Atoms ---------- */
/** Where the drawn rings land on this screen. */
function ringsOn(look: LookId, F: Frame): { c: Point; rings: Point[][] } {
  const s = SCENES[look === 'plain' ? 'garden' : look][F.portrait ? 'p' : 'd'];
  const k = Math.max(F.W / s.aspect, F.H), iw = k * s.aspect;
  const place = (p: Point): Point => [(F.W - iw) / 2 + p[0] * iw, (F.H - k) / 2 + p[1] * k];
  return { c: place(s.center), rings: s.rings.map((r) => r.map(place)) };
}
interface Ball { x: number; y: number; d: number }
export interface Tag extends Ball { text: string; edge: boolean }
export interface Curve { from: Point; to: Point; area: AreaId | null; key: string }
export interface OneAtomLayout {
  c: Point; d: number; rings: Point[][]; curves: Curve[];
  touches: (Ball & { area: AreaId; face: number; w: number })[];
  ties: (Ball & { id: string; w: number })[];
}
/** One task in the middle: what it does for each part of life, and what it is tied to. */
export function layOneAtom(t: GardenTask, look: LookId, F: Frame): OneAtomLayout {
  const { c, rings } = ringsOn(look, F), { W, H, small } = F, topY = small ? 116 : 122, botY = H - (small ? 78 : 86);
  const who = t.touches.slice(0, small ? 3 : 5).map((x) => x.area), n = who.length, d = small ? 110 : 158;
  const at = (k: number, deg: number) => rings[k][Math.round(((deg + 360) % 360) / 3) % 120];
  const wide = n === 1 ? [90] : n === 2 ? [192, -12] : n === 3 ? [198, 270, -18] : n === 4 ? [168, 216, 324, 12] : [168, 216, 270, 324, 12];
  const touches = who.map((area, i) => {
    let x: number, y: number;
    if (small) { const side = n === 1 ? 0 : n === 2 ? [-1, 1][i] : [-1, 0, 1][i]; x = side ? clamp(c[0] + side * W, 66, W - 66) : c[0]; y = c[1] - (side ? 74 : 172); }
    else { const p = at(0, wide[i]); x = clamp(p[0], 79, W - 79); y = p[1]; x += (x - c[0]) * 0.55; y += (y - c[1]) * 0.28; }
    return { area, x, y, d: small ? 104 : 150, face: small ? 66 : 96, w: small ? 122 : 190 };
  });
  const rel = t.ties.slice(0, 3);
  const ties = rel.map((tie, i) => {
    const size = small ? 74 : 98, p = at(2, [142, 38, 90][i]);
    return small
      ? { id: tie.id, x: W * (rel.length === 1 ? [0.5] : rel.length === 2 ? [0.28, 0.72] : [0.18, 0.5, 0.82])[i], y: topY + size / 2 + 26, d: size, w: 116 }
      : { id: tie.id, x: clamp(p[0], size / 2 + 34, W - size / 2 - 34), y: clamp(p[1], topY + size / 2, botY - size), d: size, w: 180 };
  });
  const curves: Curve[] = [...touches.map((o) => ({ key: o.area, from: c, to: [o.x, o.y] as Point, area: o.area })), ...ties.map((o) => ({ key: o.id, from: c, to: [o.x, o.y] as Point, area: null }))];
  return { c, d, rings, touches, ties, curves };
}
export function curvePath({ from: [x0, y0], to: [x1, y1] }: Curve): string {
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 - Math.hypot(x1 - x0, y1 - y0) * 0.12;
  return `M${x0.toFixed(0)} ${y0.toFixed(0)}Q${mx.toFixed(0)} ${my.toFixed(0)} ${x1.toFixed(0)} ${y1.toFixed(0)}`;
}

/* ---------- creatures ---------- */
export const FRIEND_ORDER: AreaId[] = ['home', 'body', 'family', 'work', 'money'];
export const FRIEND_SIZE: Record<string, number> = { home: 0.92, body: 0.84, family: 1.12, work: 1.1, money: 0.72 };
export function friendSpot(i: number, F: Frame): { left: number; top: number; height: number } {
  const across = F.small ? [0.095, 0.235, 0.385, 0.525, 0.655] : [0.17, 0.29, 0.43, 0.69, 0.81];
  return { left: across[i] * F.W, top: F.H - (F.small ? 78 : 88) + (i % 2 ? 6 : -4), height: F.friend * FRIEND_SIZE[FRIEND_ORDER[i]] };
}
