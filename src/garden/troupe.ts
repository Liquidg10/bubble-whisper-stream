/**
 * The creatures. They look around, wave when something is said to them and are glad when
 * something gets done. They never ask for anything and never point at what is late.
 */
import { AREA_IDS, faceUrl, type AreaId, type Pose } from './areas';

interface Mate { img: HTMLImageElement; pose: Pose; until: number }

export class Troupe {
  private mates = new Map<AreaId, Mate>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  private look: number | null = null;
  private lastSeen = Date.now();
  private turn = false;
  still = false;
  thinking = false;
  /** Awake while someone is talking, even if nothing moves. */
  listening = false;

  hold(area: AreaId, img: HTMLImageElement | null) {
    if (img) this.mates.set(area, { img, pose: 'idle', until: 0 }); else this.mates.delete(area);
  }
  private after(ms: number, run: () => void) {
    const t = setTimeout(() => { this.timers.delete(t); run(); }, ms);
    this.timers.add(t);
  }
  pose(area: AreaId, pose: Pose, ms = 0) {
    const m = this.mates.get(area);
    if (!m) return;
    if (m.pose !== pose) { m.img.src = faceUrl(area, pose); m.pose = pose; }
    if (ms) m.until = Date.now() + ms;
  }
  wave(area: AreaId | null) { if (area) this.pose(area, 'wave', 1300); }
  cheer(areas: AreaId[]) {
    areas.forEach((area, i) => this.after(i * 140, () => {
      const m = this.mates.get(area);
      if (!m) return;
      this.pose(area, 'cheer', 1750);
      if (this.still) return;
      const spot = m.img.parentElement;
      spot?.classList.remove('hop'); void spot?.offsetWidth; spot?.classList.add('hop');
      for (let f = 1; f < 10; f++) this.after(f * 170, () => this.pose(area, f % 2 ? 'cheer2' : 'cheer', 400));
      this.after(1800, () => { spot?.classList.remove('hop'); m.until = 0; this.pose(area, 'idle'); });
    }));
  }
  seen(x: number) { this.lastSeen = Date.now(); this.look = x; }
  private tick = () => {
    if (document.hidden || this.still) return;
    if (this.thinking) { this.turn = !this.turn; for (const area of this.mates.keys()) this.pose(area, this.turn ? 'left' : 'right'); return; }
    const now = Date.now(), quiet = now - this.lastSeen > 45_000 && !this.listening;
    for (const [area, m] of this.mates) {
      if (m.until > now) continue;
      if (quiet && area === 'home') { this.pose(area, 'sleep'); continue; }
      if (m.pose === 'idle' && Math.random() < 0.16) { this.pose(area, 'blink', 130); this.after(140, () => { m.until = 0; this.pose(area, 'idle'); }); continue; }
      if (this.look != null && Math.random() < 0.7) {
        const dx = this.look - m.img.getBoundingClientRect().left;
        this.pose(area, Math.abs(dx) < 120 ? 'idle' : dx < 0 ? 'left' : 'right', 500);
      } else if (m.pose !== 'idle') this.pose(area, 'idle');
    }
  };
  /** Starts them looking around. Returns the way to stop. */
  wake(): () => void {
    const timer = setInterval(this.tick, 420);
    for (const area of AREA_IDS) for (const pose of ['blink', 'cheer', 'cheer2', 'left', 'right', 'wave'] as const) new Image().src = faceUrl(area, pose);
    return () => { clearInterval(timer); this.timers.forEach(clearTimeout); this.timers.clear(); };
  }
}
