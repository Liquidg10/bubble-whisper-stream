/**
 * Where everything sits. Pure geometry, so it can be tested without a screen.
 * Up and down is always time. Sideways belongs to the person.
 */
import scenes from './scenes.json';
import type { AreaId, LookId } from './areas';
import { areasOf, placeOf, type GardenTask } from './model';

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
export interface BubbleLayout {
  spots: Spot[];
  /** Tops of the three bands, and the bottom of the last. */
  bands: Point[];
  /** Below this line a task has no date. */
  looseTop: number;
  hidden: number;
}
type Loose = Spot & { y0: number; y1: number };

/** A nearly full band starts from tidy rows, keeping everyone's left-to-right order. */
function lineUp(items: Loose[], rows: number, F: Frame) {
  const left = F.l + (F.small && items[0] && placeOf(items[0].task) < 3 ? 46 : 0), lines: Loose[][] = Array.from({ length: rows }, () => []);
  const sum = items.reduce((a, o) => a + o.d + 5, 0);
  if (rows === 1 && sum < (F.r - left) * 0.62) return;
  [...items].sort((a, b) => a.x - b.x).forEach((o) => { lines.reduce((a, b) => (b.reduce((n, x) => n + x.d, 0) < a.reduce((n, x) => n + x.d, 0) ? b : a)).push(o); });
  lines.forEach((line, k) => {
    const free = Math.max(0, F.r - left - line.reduce((a, o) => a + o.d, 0)) / Math.max(1, line.length);
    let x = left + free / 2;
    for (const o of line) { o.x = x + o.d / 2; x += o.d + free; if (rows > 1) o.y = o.y0 + (o.y1 - o.y0) * (k + 0.5) / rows; }
  });
}

/** Circles find room without leaving their height. */
function settle(items: Loose[], F: Frame, looseTop: number) {
  for (let k = 0; k < 420; k++) {
    let hit = false;
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      let dx = b.x - a.x; const dy = b.y - a.y, need = (a.d + b.d) / 2 + 5;
      if (Math.hypot(dx, dy) >= need) continue;
      hit = true;
      const push = (need - Math.hypot(dx, dy)) / 2 * 0.55;
      if (Math.abs(dx) < 1) dx = i % 2 ? 1 : -1;
      const d = Math.hypot(dx, dy);
      a.x -= dx / d * push * 1.3; b.x += dx / d * push * 1.3; a.y -= dy / d * push; b.y += dy / d * push;
    }
    for (const o of items) {
      const r = o.d / 2;
      o.x = clamp(o.x, F.l + r, F.r - r);
      o.y = clamp(o.y, o.y0 + r, Math.max(o.y0 + r, o.y1 - r));
      if (!F.small || o.y0 >= looseTop || o.x - r >= 92) continue;
      // On a phone the name of each band sits at the left edge, so nothing rests on it.
      const ex = o.x - clamp(o.x, 0, 98), ey = o.y - clamp(o.y, o.y0 - 18, o.y0 + 14), e = Math.hypot(ex, ey) || 1;
      if (e < r + 2) { hit = true; o.x += Math.max(0.6, ex / e) * 2; o.y += Math.max(0.3, ey / e) * 2; }
    }
    if (!hit) return;
  }
}

export function layBubbles(tasks: GardenTask[], F: Frame): BubbleLayout {
  // The floor holds one row of things with no date. The rest wait in the list until they're sorted.
  const onFloor = (F.r - F.l) * (F.small ? 1.05 : 0.9);
  let floor = 0;
  const friendTop = F.floor - (F.friend ? F.friend * 0.74 : F.small ? 62 : 92), room = friendTop - F.top - (F.small ? 58 : 70);
  // Each band gets as many rows as it needs while there is height for them, soonest first.
  // What doesn't fit waits in the list, so nothing is ever stacked on top of something else.
  const wide = (F.r - F.l) * (F.small ? 0.84 : 0.88), need = [0, 1, 2].map((l) => tasks.filter((t) => placeOf(t) === l).reduce((sum, t) => sum + sizeOf(t, F) + 5, 0) / wide);
  const dated = tasks.filter((t) => placeOf(t) < 3), usual = dated.length ? dated.reduce((sum, t) => sum + sizeOf(t, F), 0) / dated.length : 100;
  const rows = [1, 1, 1], most = Math.floor(room / (usual * 0.98));
  for (let left = most - 3; left > 0; left--) { const l = [0, 1, 2].reduce((b, k) => (need[k] / rows[k] > need[b] / rows[b] + 0.01 ? k : b), 0); if (need[l] <= rows[l]) break; rows[l]++; }
  const used = [0, 0, 0];
  const shown = tasks.filter((t) => {
    if (placeOf(t) === 3) return (floor += sizeOf(t, F) * (F.small ? 0.78 : 0.86)) <= onFloor;
    const d = sizeOf(t, F) + 5;
    if (used[placeOf(t)] && used[placeOf(t)] + d > wide * rows[placeOf(t)]) return false;
    used[placeOf(t)] += d;
    return true;
  });
  // A fuller band gets more height, so a busy week never squeezes today.
  const full = [0, 1, 2].map((l) => Math.max(0.9, rows[l] > 1 ? rows[l] : used[l] / wide));
  const sum = full[0] + full[1] + full[2];
  let at = F.top;
  const bands = full.map((f): Point => [at, at += room * f / sum]);
  bands[2][1] += F.small ? 26 : 40;
  const looseTop = friendTop - (F.small ? 58 : 84);
  const spots = shown.map((task): Loose => {
    const l = placeOf(task), loose = l === 3, b = loose ? [looseTop, F.floor - 2] : bands[l], d = sizeOf(task, F) * (loose ? (F.small ? 0.78 : 0.86) : 1);
    const k = l === 1 ? ((task.day ?? 4) - 1) / 6 : l === 2 ? clamp(((task.day ?? 12) - 7) / 24, 0, 1) : rows[0] > 1 ? task.x * 7 % 1 : 0.3;
    return {
      task, d, x: F.l + d / 2 + task.x * (F.r - F.l - d),
      y: loose ? F.floor - d / 2 : b[0] + d / 2 + k * (b[1] - b[0] - d) - (task.matters ? 8 : 0),
      y0: b[0] + (F.small && l > 0 && l < 3 ? 16 : 0), y1: b[1] + (F.small && l === 1 ? 6 : 0),
    };
  });
  [0, 1, 2, 3].forEach((l) => { if (l === 3 || used[l] > wide * rows[l] * 0.62) lineUp(spots.filter((s) => placeOf(s.task) === l), l === 3 ? 1 : rows[l], F); });
  settle(spots, F, looseTop);
  return { spots, bands, looseTop, hidden: tasks.length - shown.length };
}

/** What a place on the screen means when someone lets go there. Undefined means "same as before". */
export function dayAtHeight(y: number, at: Pick<BubbleLayout, 'bands' | 'looseTop'>, was: GardenTask): number | null | undefined {
  const [, week, later] = at.bands;
  if (y > at.looseTop + 30) return placeOf(was) === 3 ? undefined : null;
  if (y > later[0]) return placeOf(was) === 2 ? undefined : 12;
  if (y > week[0]) return clamp(1 + Math.round((y - week[0]) / (week[1] - week[0]) * 5), 1, 6);
  return placeOf(was) === 0 ? undefined : 0;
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
