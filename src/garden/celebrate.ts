/**
 * How a finished task leaves: it bursts like a paper lantern, or folds into paper birds
 * and flies off. Drawn on one canvas over the garden, which is gone when they are.
 */
export type Leaving = 'burst' | 'birds';
export interface From { x: number; y: number; w: number; h: number; tint: readonly [string, string] | null }
interface Bit { x: number; y: number; vx: number; vy: number; size: number; turn: number; spin: number; color: string; wait: number; life: number; kind: 'paper' | 'spark' | 'bird'; sway: number }

const PAPER = ['#fbf6ec', '#f3e3c4', '#ffd98a'];
const LASTS: Record<Leaving, number> = { burst: 2300, birds: 4600 };
const some = (a: number, b: number) => a + Math.random() * (b - a);
const oneOf = <T,>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];

function bits(from: From, how: Leaving, wait: number, W: number): Bit[] {
  const colors = [...PAPER, ...(from.tint ?? ['#dcd9d0', '#6f6a60'])], wide = from.w > from.h * 2, out: Bit[] = [];
  const start = () => ({ x: wide ? some(from.x - from.w * 0.42, from.x + from.w * 0.42) : from.x + some(-0.2, 0.2) * from.w, y: from.y + some(-0.2, 0.2) * from.h });
  const push = (n: number, make: () => Partial<Bit>) => { for (let i = 0; i < n; i++) out.push({ ...start(), vx: 0, vy: 0, size: 8, turn: some(0, 6.3), spin: some(-9, 9), color: oneOf(colors), wait, life: 1.5, kind: 'paper', sway: some(0, 6.3), ...make() }); };
  const fling = (fast: number) => { const a = some(0, Math.PI * 2), v = fast * some(0.35, 1); return { vx: Math.cos(a) * v, vy: Math.sin(a) * v - fast * 0.3 }; };
  push(how === 'burst' ? 90 : 16, () => ({ ...fling(how === 'burst' ? 1500 : 460), size: some(7, how === 'burst' ? 27 : 12), life: some(1.2, 2.2) }));
  push(how === 'burst' ? 60 : 14, () => ({ ...fling(how === 'burst' ? 1900 : 620), size: some(1.8, 4.6), life: some(0.6, 1.5), kind: 'spark', color: oneOf(['#ffe9b0', '#ffc861', '#fff']) }));
  if (how === 'birds') {
    // They dip into the garden first, then climb away on the side with more sky.
    const side = from.x < W / 2 ? 1 : -1;
    push(15, () => ({ kind: 'bird', vx: side * some(90, 330), vy: some(-90, 260), size: some(20, 46) * Math.min(1, W / 900 + 0.35), wait: wait + some(40, 800), life: 3.8, color: oneOf(colors) }));
  }
  return out;
}

function paper(g: CanvasRenderingContext2D, b: Bit, t: number) {
  g.save(); g.translate(b.x, b.y); g.rotate(b.turn + b.spin * t * 0.4); g.scale(1, Math.cos(b.sway + b.spin * t));
  g.fillStyle = b.color; g.beginPath(); g.moveTo(-b.size * 0.6, -b.size * 0.34); g.lineTo(b.size * 0.55, -b.size * 0.44); g.lineTo(b.size * 0.62, b.size * 0.3); g.lineTo(-b.size * 0.5, b.size * 0.42); g.closePath(); g.fill(); g.restore();
}
function bird(g: CanvasRenderingContext2D, b: Bit, t: number) {
  const s = b.size * Math.min(1, t * 4), flap = Math.sin(b.sway + t * 13) * 0.9;
  g.save(); g.translate(b.x, b.y); g.scale(Math.sign(b.vx) || 1, 1); g.rotate(-0.22 + Math.sin(b.sway + t * 2) * 0.1);
  g.shadowColor = '#0004'; g.shadowBlur = 4;
  const fold = (color: string, shade: number, ...p: number[]) => { g.fillStyle = color; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i] * s, p[i + 1] * s); g.closePath(); g.fill(); g.shadowBlur = 0; if (shade) { g.fillStyle = `rgba(43,28,16,${shade})`; g.fill(); } };
  fold(b.color, 0.2, -0.1, 0, 0.3, 0.02, -0.25, -0.95 * flap - 0.12);
  fold(b.color, 0, -0.9, -0.24, -0.1, -0.06, 0.32, 0.02, 0.1, 0.24, -0.2, 0.2);
  fold(b.color, 0, 0.2, 0.06, 0.74, -0.42, 0.98, -0.3, 0.76, -0.27, 0.34, 0.16);
  fold(b.color, 0.07, -0.22, 0.02, 0.26, 0.04, 0.02, -1.05 * flap - 0.05);
  g.restore();
}

/** Plays one leaving for each place, a beat apart. Resolves when the air is clear. */
export function celebrate(host: HTMLElement, from: From[], how: Leaving = Math.random() < 0.5 ? 'burst' : 'birds'): Promise<void> {
  const canvas = document.createElement('canvas'), W = window.innerWidth, H = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
  const g = canvas.getContext?.('2d');
  if (!g || !from.length) return Promise.resolve();
  canvas.className = 'leaving'; canvas.dataset.how = how; canvas.setAttribute('aria-hidden', 'true');
  canvas.width = W * dpr; canvas.height = H * dpr;
  host.append(canvas);
  const all = from.slice(0, 4).flatMap((f, i) => bits(f, how, i * 170, W)), total = LASTS[how] + from.length * 170, t0 = performance.now();
  let was = t0;
  return new Promise((over) => {
    const frame = (now: number) => {
      const dt = Math.min(0.04, (now - was) / 1000), age = now - t0;
      was = now;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
      from.slice(0, 4).forEach((f, i) => {
        const t = (age - i * 170) / (how === 'burst' ? 560 : 300);
        if (t < 0 || t > 1) return;
        const r = (0.3 + t * (how === 'burst' ? 2.6 : 0.9)) * Math.min(150, Math.max(f.h, f.w * 0.5)), glow = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        glow.addColorStop(0, `rgba(255,248,222,${0.95 * (1 - t)})`); glow.addColorStop(0.45, `rgba(255,205,112,${0.6 * (1 - t)})`); glow.addColorStop(1, 'rgba(255,190,96,0)');
        g.fillStyle = glow; g.fillRect(f.x - r, f.y - r, r * 2, r * 2);
        g.strokeStyle = `rgba(255,246,220,${0.9 * (1 - t)})`; g.lineWidth = 5 * (1 - t); g.beginPath(); g.arc(f.x, f.y, r * 0.95, 0, 7); g.stroke();
      });
      for (const b of all) {
        const t = (age - b.wait) / 1000;
        if (t < 0 || t > b.life) continue;
        if (b.kind === 'bird') { b.vy += (t < 0.5 ? 60 : -210) * dt; b.vx *= 1 + 0.3 * dt; b.y += Math.sin(b.sway + t * 3) * 26 * dt; }
        else { const drag = Math.exp(-(b.kind === 'spark' ? 2.6 : 3.1) * dt); b.vx *= drag; b.vy = b.vy * drag + (b.kind === 'spark' ? 260 : 620) * dt; if (b.kind === 'paper') b.x += Math.sin(b.sway + t * 5) * 40 * dt; }
        b.x += b.vx * dt; b.y += b.vy * dt;
        g.globalAlpha = Math.max(0, Math.min(1, (b.life - t) / (b.life * 0.3)));
        if (b.kind === 'paper') paper(g, b, t);
        else if (b.kind === 'bird') bird(g, b, t);
        else { g.fillStyle = b.color; g.beginPath(); g.arc(b.x, b.y, b.size, 0, 7); g.fill(); }
      }
      g.globalAlpha = 1;
      if (age < total && canvas.isConnected) requestAnimationFrame(frame); else { canvas.remove(); over(); }
    };
    requestAnimationFrame(frame);
  });
}
