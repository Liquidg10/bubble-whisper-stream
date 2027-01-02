import { AREAS, TOP_IDS, atomUrl, ballUrl, type AreaId, type LookId } from './areas';

/**
 * The atoms: every part of life is one, with everything finished today going round it.
 * They sit on a wide ring around whatever it's all for. Drawn on one canvas; the names,
 * numbers and presses are ordinary buttons on top, so they can be read out and reached.
 */
export type Atom = AreaId;
export interface AtomFrame { W: number; H: number; /** The middle. */ C: [number, number]; /** Half the width and height of the wide ring. */ R: [number, number]; /** Size of everything. */ z: number; /** The parts round the middle. Left out, it's every part that stands on its own. */ ring?: readonly AreaId[] }
export interface Fed { id: string; areas: AreaId[] }
interface Scene { frame: AtomFrame; look: LookId; dark: boolean; still: boolean; finished: Fed[]; /** The smaller parts sitting against each bigger one, and which of them got something today or would. */ moons: Record<AreaId, AreaId[]>; lit: readonly AreaId[]; hot: readonly AreaId[]; /** What the task being looked at would feed, and where its line on the list ends. */ feeds: AreaId[] | null; from: [number, number] | null; down: boolean; /** One part of life, picked. */ only: AreaId | null; /** Nothing is left for today, so the parts go round together. */ over: boolean }
interface Bit { id: string; i: number; t: number; v: number; a: number; p: number; home: boolean; gone: boolean; wait: number; long: number; x: number; y: number; show: number }
interface One { a: Atom; d: number; r: number; pic: HTMLImageElement | null; glow: HTMLCanvasElement; bump: number; heat: number; lit: number; spin: number; rings: number[]; bits: Bit[] }

export const tintOf = (a: Atom) => (a === 'middle' ? '#ffdf9f' : AREAS[a].bright);
/** More than five share the same ring, so each gets a little smaller. */
export const packed = (n = TOP_IDS.length) => Math.min(1, (5 / Math.max(1, n)) ** 0.7);
/** A part that holds others is a little bigger than one that doesn't. */
const HOLDS = 1.16;
/** Where the smaller parts sit against the bigger one, as angles. They lean away from the middle of the picture. */
export const moonsAt = (n: number, x: number, cx: number): number[] => (n === 1 ? [(x < cx - 1 ? 148 : 32)] : n === 2 ? [148, 32] : Array.from({ length: n }, (_, i) => 90 + (i + 0.5 - n / 2) * Math.min(58, 300 / n))).map((d) => d / 360 * FULL);
export const moonSize = (z: number, n: number, few: number) => 122 * few * z * (n > 4 ? 0.34 : 0.42);
const RINGS = [[1.22, 0.3], [1.22, 2.4], [1.22, 4.5], [0.7, 1.3], [0.62, 3.6], [0.16, 0]] as const;
const FULL = Math.PI * 2;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const blend = (a: string, b: string, t: number) => { const p = rgb(a), q = rgb(b); return `#${p.map((v, i) => Math.round(v + (q[i] - v) * Math.max(0, Math.min(1, t))).toString(16).padStart(2, '0')).join('')}`; };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const near = (now: number, want: number, by: number) => now + (want - now) * Math.min(1, by);
const some = (a: number, b: number) => a + Math.random() * (b - a);

/** Where an atom sits when nothing is turning. */
export const seatOf = (a: Atom, { C, R, ring = TOP_IDS }: AtomFrame, turn = 0): [number, number] => {
  if (a === 'middle') return C;
  // An even number turns half a place, so nobody sits behind the buttons at the bottom.
  const n = ring.length, t = -Math.PI / 2 + (ring.indexOf(a) + (n % 2 ? 0 : 0.5)) / n * FULL + turn;
  return [C[0] + R[0] * Math.cos(t), C[1] + R[1] * Math.sin(t)];
};
export const atomSize = (a: Atom, z: number, n = TOP_IDS.length, holds = false) => (a === 'middle' ? 220 : 122 * packed(n) * (holds ? HOLDS : 1)) * z;

/** What's behind the atoms decides which way a ring fades. */
const BACK = { garden: '#b9ab94', tide: '#9cc4b4', paper: '#0c3a47', plain: '#f3f4f2', night: '#171a18', dusk: '#34384d' } as const;

export class Atoms {
  private g: CanvasRenderingContext2D | null;
  private all: Record<Atom, One>;
  private s: Scene | null = null;
  private timer = 0; private was = 0; private clock = 0; private turn = 0; private pace = 0; private share = 0; private first = true;
  private stars: [number, number, number][];
  private papers: { x: number; y: number; vx: number; vy: number; s: number; t: number; life: number; c: string; w: number; a: number }[] = [];

  private grown = 0; private glows = new Map<AreaId, number>();
  /** `hub` is the bigger part that's been opened, so it sits in the middle with the smaller ones round it. */
  constructor(private canvas: HTMLCanvasElement, private ids: readonly AreaId[], private hub: AreaId | null, private moved: (a: Atom, x: number, y: number) => void) {
    this.g = canvas.getContext?.('2d') ?? null;
    let seed = 5;
    const rand = () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
    this.stars = Array.from({ length: 54 }, () => [rand(), rand(), 2.5 + rand() ** 2 * 6]);
    this.all = Object.fromEntries((['middle', ...ids] as Atom[]).map((a): [Atom, One] => {
      const glow = document.createElement('canvas'), h = (glow.width = glow.height = 128, glow.getContext?.('2d'));
      if (h) { const c = h.createRadialGradient(64, 64, 0, 64, 64, 64); c.addColorStop(0, '#fff8e4'); c.addColorStop(0.22, this.bright(a)); c.addColorStop(0.55, `${this.bright(a)}55`); c.addColorStop(1, `${this.bright(a)}00`); h.fillStyle = c; h.fillRect(0, 0, 128, 128); }
      return [a, { a, d: 0, r: 0, pic: null, glow, bump: 0, heat: 0, lit: 0, spin: some(0, 6), rings: [], bits: [] }];
    })) as Record<Atom, One>;
  }

  private bright(a: Atom) { return tintOf(a === 'middle' ? this.hub ?? a : a); }
  private tint(a: Atom): readonly [string, string] { const id = a === 'middle' ? this.hub : a; return id ? AREAS[id].tint : ['#f1e6cd', '#8a6a34']; }

  /** Everything on screen, each time any of it changes. New finished things fly in from where they were struck off. */
  set(s: Scene, struck: (id: string) => { x: number; y: number; w: number } | null) {
    const look = this.s?.look, k = Math.min(2, window.devicePixelRatio || 1);
    this.s = s;
    if (this.canvas.width !== Math.round(s.frame.W * k) || this.canvas.height !== Math.round(s.frame.H * k)) { this.canvas.width = Math.round(s.frame.W * k); this.canvas.height = Math.round(s.frame.H * k); }
    for (const m of Object.values(this.all)) {
      const n = this.ids.length, holds = !!s.moons[m.a]?.length; m.d = atomSize(m.a, s.frame.z, n, holds); m.r = (m.a === 'middle' ? 142 : 114 * packed(n) * (holds ? 1.06 : 1)) * s.frame.z;
      if (look !== s.look) { const src = m.a === 'middle' && this.hub ? ballUrl(s.look, AREAS[this.hub].color) : atomUrl(s.look, m.a); m.pic = src ? Object.assign(new Image(), { src, onload: () => { if (s.still) this.draw(10); } }) : null; }
      const its = m.a === 'middle' ? s.finished : s.finished.filter((f) => f.areas.includes(m.a as AreaId));
      for (const b of m.bits) if (!its.some((f) => f.id === b.id)) b.gone = true;
      its.forEach((f) => {
        if (m.bits.some((b) => b.id === f.id && !b.gone)) return;
        const at = this.first || s.still ? null : struck(f.id), n = f.areas.indexOf(m.a as AreaId), mid = m.a === 'middle';
        m.bits.push({ id: f.id, i: this.free(m), t: some(0, FULL), v: some(1.7, 2.5) * (m.bits.length % 2 ? -1 : 1), a: 1, p: 0, home: !at, gone: false, show: at ? 0 : 1, wait: mid ? 1 : 0.22 + n * 0.16, long: 1.15, x: at ? (mid ? at.x : at.x + at.w * ((n + 0.5) / f.areas.length - 0.5)) : 0, y: at?.y ?? 0 });
      });
    }
    this.first = false;
    if (s.still) { cancelAnimationFrame(this.timer); this.timer = 0; this.draw(10); } else if (!this.timer) { this.was = performance.now(); this.timer = requestAnimationFrame(this.step); }
  }
  stop() { cancelAnimationFrame(this.timer); this.timer = 0; }
  private step = (now: number) => { this.timer = requestAnimationFrame(this.step); if (!document.hidden) this.draw(Math.min(0.05, (now - this.was) / 1000)); this.was = now; };
  private free(m: One) { for (let i = 0; i < 6; i++) if (!m.bits.some((b) => !b.gone && b.i === i)) return i; return m.bits.length % 6; }

  /** A point on one ring: turned about the atom's upright axis, seen from a little above. */
  private on(m: One, i: number, t: number, k = 1): [number, number, number, number] {
    const [th, ph0] = RINGS[i % RINGS.length], ph = ph0 + m.spin * (i % 2 ? -1 : 1), st = Math.sin(th), n = [st * Math.cos(ph), Math.cos(th), st * Math.sin(ph)], h = Math.hypot(n[2], n[0]) || 1;
    const u = [-n[2] / h, 0, n[0] / h], v = [n[1] * u[2], n[2] * u[0] - n[0] * u[2], -n[1] * u[0]], r = m.r * k * (1 + (i % 3) * 0.05 - (i > 2 ? 0.1 : 0)), c = Math.cos(t), q = Math.sin(t);
    const x = r * (u[0] * c + v[0] * q), y = r * (u[1] * c + v[1] * q), z = r * (u[2] * c + v[2] * q), Z = y * 0.36 + z * 0.93, f = 1 / (1 - Z / (750 * this.s.frame.z));
    return [x * f, (y * 0.93 - z * 0.36) * f, Z, f];
  }
  private light() { const { look, dark } = this.s; return look !== 'paper' && !dark; }

  /** One ring, one color. It is cut where it crosses the middle depth, and each half shades along its length, so near and far meet in the same tone. */
  private ring(g: CanvasRenderingContext2D, m: One, i: number, x: number, y: number, k: number, front: boolean, strong: number, seen: number) {
    if (seen <= 0) return;
    const { frame: { z }, look, dark } = this.s, w = (m.a === 'middle' ? 6.2 : 5.6) * k * z, t0 = Math.atan2(-this.on(m, i, 0, k)[2], this.on(m, i, Math.PI / 2, k)[2]) + (front ? 0 : Math.PI);
    const P = Array.from({ length: 41 }, (_, j) => { const p = this.on(m, i, t0 + j / 40 * Math.PI, k); return [x + p[0], y + p[1]]; }), A = P[0], B = P[40];
    const path = (dx: number, dy: number) => { g.beginPath(); P.forEach((p, n) => (n ? g.lineTo(p[0] + dx, p[1] + dy) : g.moveTo(p[0] + dx, p[1] + dy))); };
    const along = (f: (v: number) => string, dx = 0, dy = 0) => { const h = g.createLinearGradient(A[0] + dx, A[1] + dy, B[0] + dx, B[1] + dy); for (let j = 0; j <= 8; j++) { const q = j / 8 * Math.PI; h.addColorStop((1 - Math.cos(q)) / 2, f(Math.sin(q))); } return h; };
    const light = this.light(), back = BACK[!dark || look === 'paper' ? look : look === 'plain' ? 'night' : 'dusk'], base = light ? this.tint(m.a)[1] : blend(this.bright(m.a), '#f2dfc4', m.a === 'middle' && !this.hub ? 0.25 : 0.12), deep = blend(base, back, 0.72);
    const close = blend(deep, base, strong), mid = blend(deep, base, strong * 0.76), far = blend(deep, base, strong * 0.42);
    g.globalAlpha = seen; g.lineCap = 'butt'; g.lineJoin = 'round'; g.lineWidth = w;
    if (front && look !== 'plain') { path(3 * z, 7 * z); g.strokeStyle = along((v) => `rgba(2,20,26,${(v * (light ? 0.14 : 0.26)).toFixed(3)})`, 3 * z, 7 * z); g.stroke(); }
    path(0, 0); g.strokeStyle = along((v) => blend(mid, front ? close : far, v)); g.stroke(); g.globalAlpha = 1;
  }
  private ball(g: CanvasRenderingContext2D, m: One, x: number, y: number, d: number, a = 1) {
    const flat = !m.pic;
    if (m.pic && !(m.pic.complete && m.pic.naturalWidth)) return;
    if (!flat) { g.globalAlpha = a * (this.light() ? 0.22 : 0.4); g.fillStyle = '#02141a'; g.beginPath(); g.arc(x + d * 0.09, y + d * 0.16, d * 0.47, 0, FULL); g.fill(); }
    g.globalAlpha = a;
    if (!flat) g.drawImage(m.pic, x - d / 2, y - d / 2, d, d);
    else { [g.fillStyle, g.strokeStyle] = this.tint(m.a); g.lineWidth = Math.max(1.5, d * 0.03); g.beginPath(); g.arc(x, y, d * 0.48, 0, FULL); g.fill(); g.stroke(); }
    g.globalAlpha = 1;
  }
  private shine(g: CanvasRenderingContext2D, m: One, x: number, y: number, r: number, a: number) {
    if (a <= 0.01 || this.s.look === 'plain') return;
    g.globalCompositeOperation = this.light() ? 'source-over' : 'lighter'; g.globalAlpha = Math.min(1, a); g.drawImage(m.glow, x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
  /** One finished thing on its way round, with its light behind it. */
  private speck(g: CanvasRenderingContext2D, m: One, b: Bit, x: number, y: number, k: number) {
    const { z } = this.s.frame, tail = Array.from({ length: 17 }, (_, j) => this.on(m, b.i, b.t - Math.sign(b.v) * 0.95 * (1 - j / 16), k)), u = tail[0], v = tail[16], h = g.createLinearGradient(x + u[0], y + u[1], x + v[0], y + v[1]), [r1, g1, b1] = rgb(this.light() && (m.a !== 'middle' || this.hub) ? this.tint(m.a)[1] : this.bright(m.a));
    h.addColorStop(0, `rgba(${r1},${g1},${b1},0)`); h.addColorStop(1, `rgba(${r1},${g1},${b1},.85)`);
    g.globalAlpha = b.a; g.lineCap = 'butt'; g.strokeStyle = h; g.lineWidth = 12 * k * z; g.beginPath(); tail.forEach((p, j) => (j ? g.lineTo(x + p[0], y + p[1]) : g.moveTo(x + p[0], y + p[1]))); g.stroke(); g.globalAlpha = 1;
    const p = this.on(m, b.i, b.t, k), d = 37 * k * p[3] * z;
    this.shine(g, m, x + p[0], y + p[1], d * 1.15, 0.55 * b.a); this.ball(g, m, x + p[0], y + p[1], d, b.a);
  }
  private burst(x: number, y: number, c: string, n: number, fast: number) { for (let i = 0; i < n; i++) { const a = some(0, FULL), v = fast * this.s.frame.z * some(0.3, 1); this.papers.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - fast * 0.25, s: some(i % 3 ? 7 : 2, i % 3 ? 17 : 5) * this.s.frame.z, t: 0, life: some(0.8, 1.6), c: ['#fff4e2', '#ffe2a8', c, c][i % 4], w: some(-9, 9), a: some(0, FULL) }); } }

  private draw(dt: number) {
    const { g, s } = this;
    if (!g || !s) return;
    const { frame, still, feeds } = s, { W, H, C: [cx, cy], R, z } = frame, step = still ? 0 : dt, k0 = this.canvas.width / W, light = this.light();
    this.clock += step; g.setTransform(k0, 0, 0, k0, 0, 0); g.clearRect(0, 0, W, H);
    if (s.look === 'paper') for (const [u, v, r] of this.stars) { const x = cx + (u - 0.5) * (R[0] + 150 * z) * 1.9, y = cy + (v - 0.5) * (R[1] + 120 * z) * 1.9; g.fillStyle = 'rgba(2,20,26,.45)'; g.beginPath(); g.arc(x + 3 * z, y + 5 * z, r * z, 0, FULL); g.fill(); g.fillStyle = '#e4d6bd'; g.beginPath(); g.arc(x, y, r * z, 0, FULL); g.fill(); }
    this.pace = near(this.pace, s.over && !still ? 0.1 : 0, dt * 0.9);
    if (s.over && !still) this.turn = (this.turn + this.pace * step) % FULL;
    else if (this.turn) { const want = this.turn > Math.PI ? FULL : 0; this.turn = near(this.turn, want, dt * 4); if (Math.abs(want - this.turn) < 0.002) this.turn = 0; }
    const here = (m: One) => m.bits.filter((b) => b.home && !b.gone).length;
    this.share = near(this.share, Math.min(1, here(this.all.middle) / 6), dt * 2.5);
    const wide = (dx: number, dy: number, c: string, w: number) => { g.beginPath(); g.ellipse(cx + dx, cy + dy, R[0], R[1], 0, 0, FULL); g.strokeStyle = c; g.lineWidth = w * z; g.stroke(); };
    if (s.look !== 'plain') wide(4 * z, 8 * z, `rgba(2,20,26,${light ? 0.16 : 0.34})`, 9);
    if (!light && s.look !== 'plain' && this.share > 0.01) { g.globalCompositeOperation = 'lighter'; wide(0, 0, `rgba(255,196,96,${this.share * 0.2})`, 33); wide(0, 0, `rgba(255,196,96,${this.share * 0.18})`, 20); g.globalCompositeOperation = 'source-over'; }
    wide(0, 0, light ? blend('#d9ccb2', '#a97b2a', this.share) : blend('#b9a588', '#ffe3a6', 0.15 + this.share * 0.85), s.look === 'plain' ? 4 : 9);

    if (feeds && s.from) feeds.forEach((a, i) => {
      const [x, y] = seatOf(a, frame, this.turn), off = (i - (feeds.length - 1) / 2) * 10 * z, x0 = s.from[0] + (s.down ? off : 0), y0 = s.from[1] + (s.down ? 0 : off);
      g.beginPath(); g.moveTo(x0, y0);
      if (s.down) g.bezierCurveTo(x0, mix(y0, y, 0.4), x, mix(y0, y, 0.5), x, y); else g.bezierCurveTo(mix(x0, x, 0.35), y0, mix(x0, x, 0.55), y, x, y);
      g.strokeStyle = light ? this.tint(a)[1] : this.bright(a); g.lineCap = 'round'; g.globalAlpha = 0.15; g.lineWidth = 20 * z; g.stroke();
      g.globalAlpha = 0.95; g.lineWidth = 7 * z; g.setLineDash([0.1, 20 * z]); g.lineDashOffset = -this.clock * 50; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
    });

    const order = (['middle', ...this.ids] as Atom[]).map((a) => ({ m: this.all[a], at: seatOf(a, frame, this.turn) })).sort((p, q) => (p.m.a === 'middle' ? -1 : q.m.a === 'middle' ? 1 : p.at[1] - q.at[1])), flying: [One, Bit, number, number, number][] = [];
    this.grown = still ? 1 : Math.min(1, this.grown + dt * 2.6);
    const grow = 0.8 + 0.2 * (1 - (1 - this.grown) ** 3);
    for (const { m, at: [x, y] } of order) {
      const mid = m.a === 'middle', n = here(m), fed = mid ? !!feeds?.length : !!feeds?.includes(m.a as AreaId) || s.only === m.a, deep = mid ? 1 : 1 + 0.04 * (y - cy) / (R[1] || 1);
      m.heat = near(m.heat, fed ? 1 : 0, dt * 6); m.bump = Math.max(0, m.bump - dt * 1.9); m.spin += step * (0.16 + Math.min(6, n) * 0.1 + m.heat * 0.5);
      const pulse = fed ? 0.5 + 0.5 * Math.sin(this.clock * 3.6) : 0, k = grow * deep * (1 + m.heat * 0.07 + Math.sin(m.bump * Math.PI) * 0.16), d = (m.d + (mid ? 0 : Math.min(8, n) * 3.5 * z)) * k;
      m.lit = near(m.lit, Math.min(1, n / 5), dt * 3); this.shine(g, m, x, y, d * 1.55, m.lit * 0.4 + m.heat * (0.34 + pulse * 0.2) + m.bump * 0.5);
      for (const b of m.bits) {
        if (b.gone) { b.a -= dt * 3.5; continue; }
        if (!b.home) {
          if (b.wait > 0 && !still) { b.wait -= dt; continue; }
          b.p = still ? 1 : Math.min(1, b.p + dt / b.long);
          if (b.p === 1) { b.home = true; m.bump = 1; const q = this.on(m, b.i, b.t, k); if (!still) this.burst(x + q[0], y + q[1], this.bright(m.a), mid ? 30 : 15, mid ? 420 : 280); }
        } else b.show = Math.min(1, b.show + dt * 0.75);
        b.t += step * b.v * (b.home ? 1 : 0.6);
      }
      m.bits = m.bits.filter((b) => b.a > 0);
      const rings = Math.max(3, ...m.bits.map((b) => b.i + 1)), seen = (i: number) => (i < 3 ? 1 : Math.max(0, ...m.bits.filter((b) => b.i === i).map((b) => (b.home ? b.show : 0))));
      for (let i = 0; i < 6; i++) m.rings[i] = near(m.rings[i] ?? 0.7, m.bits.some((b) => b.home && !b.gone && b.i === i) ? 1 : fed ? 0.88 : 0.7, dt * 4);
      for (let i = 0; i < rings; i++) this.ring(g, m, i, x, y, k, false, m.rings[i], seen(i));
      const home = m.bits.filter((b) => b.home), depth = (b: Bit) => this.on(m, b.i, b.t, k)[2];
      for (const b of home) if (depth(b) < 0) this.speck(g, m, b, x, y, k);
      const moons = s.moons[m.a] ?? [], md = moonSize(z, moons.length, packed(this.ids.length)) * k, far = d / 2 + md * 0.3;
      moonsAt(moons.length, x, cx).forEach((t, i) => {
        const id = moons[i], hot = s.hot.includes(id), glow = near(this.glows.get(id) ?? 0, hot ? 1 : s.lit.includes(id) ? 0.6 : 0, dt * 5), px = x + Math.cos(t) * far, py = y + Math.sin(t) * far;
        this.glows.set(id, glow); this.shine(g, m, px, py, md * 1.5, glow * 0.9); this.ball(g, m, px, py, md * (1 + glow * 0.12)); this.moved(id, px, py);
      });
      this.ball(g, m, x, y, d);
      for (let i = 0; i < rings; i++) this.ring(g, m, i, x, y, k, true, m.rings[i], seen(i));
      for (const b of home) if (depth(b) >= 0) this.speck(g, m, b, x, y, k);
      if (fed && feeds) { const i = this.free(m), p = this.on(m, i, this.clock * 2.4, k); g.setLineDash([5 * z, 7 * z]); g.lineWidth = 3.4 * z; g.strokeStyle = light ? '#3b2a1f' : '#fff6e2'; g.beginPath(); g.arc(x + p[0], y + p[1], 15 * z * k * p[3], 0, FULL); g.stroke(); g.setLineDash([]); this.shine(g, m, x + p[0], y + p[1], 30 * z * k, 0.6); }
      for (const b of m.bits) if (!b.home && b.wait <= 0 && !b.gone) flying.push([m, b, x, y, k]);
      this.moved(m.a, x, y);
    }
    for (const [m, b, x, y, k] of flying) {
      const p = this.on(m, b.i, b.t, k), v = ease(b.p), at = (t: number) => { const w = 1 - t, tx = x + p[0], ty = y + p[1], mx = mix(b.x, tx, 0.45), my = Math.min(b.y, ty) - 100 * z; return [w * w * b.x + 2 * w * t * mx + t * t * tx, w * w * b.y + 2 * w * t * my + t * t * ty]; };
      g.globalCompositeOperation = light ? 'source-over' : 'lighter'; g.lineCap = 'butt'; g.strokeStyle = this.bright(m.a);
      for (let j = 0; j < 12; j++) { const [ax, ay] = at(Math.max(0, v - j * 0.022)), [bx, by] = at(Math.max(0, v - (j + 1) * 0.022)); g.globalAlpha = (1 - j / 12) * 0.7; g.lineWidth = 22 * z * (1 - j / 13); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); }
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      const [ax, ay] = at(v), d = mix(60 * z, 37 * k * z, v); this.shine(g, m, ax, ay, d * 1.2, 0.7); this.ball(g, m, ax, ay, d);
    }
    this.papers = this.papers.filter((q) => (q.t += dt) < q.life);
    for (const q of this.papers) { const drag = Math.exp(-3 * dt); q.vx *= drag; q.vy = q.vy * drag + 420 * z * dt; q.x += q.vx * dt; q.y += q.vy * dt; g.save(); g.globalAlpha = Math.min(1, (q.life - q.t) / 0.4); g.translate(q.x, q.y); g.rotate(q.a + q.w * q.t * 0.4); g.scale(1, Math.cos(q.a + q.w * q.t)); g.fillStyle = q.c; g.fillRect(-q.s / 2, -q.s / 3, q.s, q.s * 0.66); g.restore(); }
  }
}
