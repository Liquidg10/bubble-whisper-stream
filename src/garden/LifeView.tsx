import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AREAS, AREA_IDS, grainUrl, type AreaId, type LookId } from './areas';
import { Atoms, atomSize, packed, seatOf, tintOf, type Atom } from './atoms';
import { layLife, type Frame } from './layout';
import type { Parts } from './parts';
import { areasOf, listOf, type Finished, type GardenTask } from './model';

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const times = (n: number) => (n ? ['', 'Once', 'Twice'][n] ?? `${COUNT[n] ?? n} times` : '');
const named = (its: readonly AreaId[]) => listOf(its.map((a) => AREAS[a].name.toLowerCase()));

interface LifeProps {
  tasks: GardenTask[]; /** What got done today. */ done: Finished[]; F: Frame; look: LookId; dark: boolean; still: boolean; talking: boolean;
  /** What it's all for, in their own words. */
  middle: string; /** The parts in use. A new set builds new atoms. */ parts: Parts; only: AreaId | null; touched: Map<string, number>;
  onOnly: (a: AreaId | null) => void; onDone: (t: GardenTask) => Promise<unknown> | void; onBack: (f: Finished) => void; onClose: (id: string) => void; onMiddle: () => void; onParts: (at: AreaId | null) => void;
}

/** The colored list, and every part of life as an atom. Strike something off and it goes round each part it feeds. */
export function LifeView({ tasks, done, F, look, dark, still, talking, middle, parts, only, touched, onOnly, onDone, onBack, onClose, onMiddle, onParts }: LifeProps) {
  const open = useMemo(() => (only ? tasks.filter((t) => areasOf(t).includes(only)) : tasks), [tasks, only]), over = done.length > 0 && !tasks.some((t) => t.level === 0);
  const at = useMemo(() => layLife(F, open.length + Math.min(2, done.length)), [F, open.length, done.length]);
  const [order, setOrder] = useState<string[]>([]), [cur, setCur] = useState<string | null>(null), [just, setJust] = useState<Finished['areas'] | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null), atoms = useRef<Atoms>(), spots = useRef<Partial<Record<Atom, HTMLElement>>>({}), mine = useRef<string | null>(null), hand = useRef('mouse'), busy = useRef(new Set<string>());

  // A line keeps its place once it's on the list, so striking it off doesn't shuffle the rest.
  const rows = useMemo(() => {
    const all = new Map<string, { t?: GardenTask; f?: Finished }>();
    open.forEach((t) => all.set(t.id, { t })); done.forEach((f) => { if (!only || f.areas.includes(only)) all.set(f.id, { f }); });
    const kept = order.filter((id) => all.has(id)), room = at.most - Math.min(2, done.length);
    const fresh = [...open.map((t) => t.id).slice(0, kept.length ? undefined : room), ...done.slice(0, 2).map((f) => f.id)].filter((id) => all.has(id) && !kept.includes(id));
    return [...kept, ...fresh].slice(0, at.most).map((id) => ({ id, ...all.get(id) }));
  }, [open, done, only, order, at.most]);
  const key = rows.map((r) => r.id).join(' ');
  useEffect(() => setOrder(key ? key.split(' ') : []), [key]);
  const wasOnly = useRef(only);
  useEffect(() => { if (wasOnly.current === only) return; wasOnly.current = only; setOrder([]); setCur(null); setJust(null); mine.current = null; }, [only]);
  const shownOpen = rows.filter((r) => r.t), more = open.length - shownOpen.length;
  const task = shownOpen.find((r) => r.id === cur)?.t ?? null, feeds = useMemo(() => (task ? areasOf(task) : null), [task]);

  const placeOfRow = useCallback((id: string) => {
    const r = box.current?.querySelector(`.strike[data-task="${CSS.escape(id)}"]`)?.getBoundingClientRect(), b = box.current?.getBoundingClientRect();
    return r && b ? { x: r.x - b.x + r.width / 2, y: r.y - b.y + r.height / 2, w: r.width, top: r.y - b.y, right: r.right - b.x } : null;
  }, []);
  useLayoutEffect(() => {
    const a = (atoms.current = new Atoms(canvas.current, (who, x, y) => {
      const el = spots.current[who];
      if (el) el.style.transform = `translate(-50%,-50%) translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    }));
    return () => a.stop();
  }, [parts]);
  useLayoutEffect(() => {
    const line = task && placeOfRow(task.id);
    atoms.current?.set({ frame: at, look, dark, still, finished: done, feeds, from: line ? (at.down ? [line.x, line.top] : [line.right + 12, line.y]) : null, down: at.down, only, over: over && !task && !only }, placeOfRow);
  }, [at, look, dark, still, done, feeds, task, only, over, placeOfRow, key, parts]);

  // With nothing touched yet, the first line shows what it's about.
  const first = shownOpen[0]?.id, quiet = !cur && !only && !over && !talking;
  useEffect(() => { if (!quiet || !first) return; const wait = setTimeout(() => setCur(first), just ? 4200 : 900); return () => clearTimeout(wait); }, [quiet, first, just]);

  const strike = async (t: GardenTask) => {
    if (busy.current.has(t.id)) return;
    busy.current.add(t.id); mine.current = null; setCur(null); setJust(areasOf(t));
    await onDone(t);
    busy.current.delete(t.id);
  };
  const press = (e: React.MouseEvent, t: GardenTask) => {
    // A finger has no way to point first, so its first tap shows and its second strikes.
    if (hand.current !== 'touch' || e.detail === 0 || mine.current === t.id) { void strike(t); return; }
    mine.current = t.id; setCur(t.id);
  };
  const count = (a: AreaId) => done.filter((f) => f.areas.includes(a)).length, top = AREA_IDS.map((a) => [count(a), a] as const).sort((p, q) => q[0] - p[0])[0];
  const few = packed(), z = at.z, type = at.down ? 1.16 : 1, sub = times(done.length) && `${times(done.length)} today`;
  const words = task ? <><b>{task.title}</b> {feeds.length ? `feeds ${named(feeds)}.` : task.others.length ? `is tied to ${listOf(task.others)}, which isn’t up here.` : 'isn’t tied to a part of life yet.'} {hand.current === 'touch' ? 'Tap it again to strike it off.' : 'Press it to strike it off.'}</>
    : only ? <><b>{AREAS[only].name}:</b> {open.length ? `${COUNT[open.length]?.toLowerCase() ?? open.length} ${open.length === 1 ? 'thing feeds' : 'things feed'} it.` : 'nothing right now.'}</>
    : over ? <><b>That’s today done.</b>{top[0] ? ` Most of it went to ${AREAS[top[1]].name.toLowerCase()}.` : ''}</>
    : just ? <><b>Struck off.</b> {just.length ? `Now it’s going round ${named(just)}.` : 'One less thing.'}</>
    : tasks.length ? <><b>Point at a line</b> to see what it feeds.</> : <><b>Nothing here yet.</b> Add something, and it shows what it feeds.</>;

  return (
    <div ref={box} className={`life ${at.down ? 'down' : ''}`} style={{ '--z': z, '--rh': `${at.rowH}px` } as React.CSSProperties}>
      <canvas ref={canvas} aria-hidden="true" />
      <div role="group" aria-label="Parts of your life">
        {(['middle', ...AREA_IDS] as Atom[]).map((a) => {
          const [x, y] = seatOf(a, at), n = a === 'middle' ? 0 : count(a), name = a === 'middle' ? middle || 'You' : AREAS[a].name, d = Math.max(44, atomSize(a, z)), fit = a === 'middle' ? Math.min(38 * z, d * 1.5 / Math.max(6, ...name.split(' ').map((w) => w.length))) * (name.length > 14 ? 0.85 : 1) : Math.min(28 * z * type * few, d * 1.5 / Math.max(5, ...name.split(' ').map((w) => w.length))), tag = a !== 'middle' && Math.max(...name.split(' ').map((w) => w.length)) * Math.max(12, fit) * 0.56 > d * 0.94;
          return (
            <button key={a} ref={(el) => { spots.current[a] = el ?? undefined; }} type="button" className={`atom ${a === 'middle' ? 'midst' : ''}`} style={{ width: d, height: d, transform: `translate(-50%,-50%) translate(${x}px,${y}px)`, '--f': `${Math.max(12, fit).toFixed(1)}px` } as React.CSSProperties}
              aria-pressed={a === 'middle' ? undefined : only === a} aria-label={a === 'middle' ? `${name}${sub ? `. ${sub}` : ''}. Change what’s in the middle` : `${name}${n ? `, ${n} done today` : ''}`} onClick={() => (a === 'middle' ? onMiddle() : onOnly(only === a ? null : a))}>
              <b className={tag ? 'tagged' : undefined}>{name}</b>{a === 'middle' ? sub && <span>{sub}</span> : n > 0 && <i>{n}</i>}
            </button>
          );
        })}
      </div>
      {task?.touches.map((t) => {
        const [x, y] = seatOf(t.area, at), text = t.sure ? t.why && `${t.takes ? 'Takes: ' : ''}${t.why}` : 'Maybe', w = at.down ? Math.min(150, F.W * 0.37) : Math.max(150, 224 * z), low = y > at.C[1] + 20, out = low ? Math.sign(x - at.C[0]) * w * 0.24 : 0, up = low && !at.down && y + 62 * z * few + 66 > F.H - 150 && Math.abs(x + out - F.W / 2) < w / 2 + 200;
        return text && <div key={`${task.id} ${t.area}`} className="because" style={{ width: w, left: Math.max(6, Math.min(F.W - w - 6, x - w / 2 + out)), top: up ? y - 62 * z * few - 4 : y + 62 * z * few + 4, translate: up ? '0 -100%' : undefined, '--c': tintOf(t.area) } as React.CSSProperties}>{text}</div>;
      })}
      {!(talking && at.down) && <button type="button" className="namer" onClick={() => onParts(null)} aria-label="Name your parts of life"><span className="wide">Name your parts</span><span className="slim">Parts</span></button>}
      <div className="todo" role="group" aria-label={only ? `What feeds ${AREAS[only].name.toLowerCase()}` : 'Things to do'} style={at.list}>
        {rows.map(({ id, t, f }, i) => {
          const its = t ? areasOf(t) : f.areas, title = t?.title ?? f.title, size = Math.max(14, Math.min(at.rowH * 0.44, (at.rowW - 30 - (t?.matters ? 20 : 0)) / (title.length * 0.54)));
          return (
            <div key={id} className={`job ${id === cur ? 'on' : ''} ${f ? 'did' : ''} ${touched.get(id) ? 'hit' : ''}`} style={{ '--tilt': `${[0.5, -0.4, 0.25, -0.55, 0.4, -0.2, 0.5, -0.35][i % 8]}deg` } as React.CSSProperties}>
              <button type="button" className="strike" data-task={id} aria-pressed={!!f} aria-label={f ? `${title}. Struck off. Bring it back` : `${title}. ${its.length ? `Feeds ${named(its)}. ` : ''}Strike it off`}
                onPointerDown={(e) => { hand.current = e.pointerType; }} onPointerEnter={(e) => { if (e.pointerType === 'mouse' && t) { hand.current = 'mouse'; setCur(id); } }} onFocus={(e) => { if (t && e.currentTarget.matches(':focus-visible')) setCur(id); }}
                onClick={(e) => (t ? press(e, t) : onBack(f))}>
                <span className="cols" aria-hidden="true">{its.map((a) => <i key={a} style={{ '--c': tintOf(a) } as React.CSSProperties} />)}{look === 'paper' && <u style={{ backgroundImage: `url(${grainUrl()})` }} />}</span>
                <span className="nm" style={{ fontSize: `${size.toFixed(1)}px` }}>{title}</span>
                {t?.matters && <span className="seal" aria-hidden="true" />}
                <svg viewBox="0 0 440 90" preserveAspectRatio="none" aria-hidden="true">
                  <defs><linearGradient id={`strike-${i}`}>{(its.length ? its.map((a) => tintOf(a)) : ['#8b8f8a']).flatMap((c, j, all) => [<stop key={`${j}a`} offset={(j + 0.2) / all.length} stopColor={c} />, <stop key={`${j}b`} offset={(j + 0.8) / all.length} stopColor={c} />])}</linearGradient></defs>
                  <path className="sh" pathLength={1} d={`M10 ${50 + i % 3}C120 ${38 + (i % 2) * 8} 210 ${56 - (i % 3) * 4} 430 ${42 + (i % 2) * 6}`} /><path pathLength={1} stroke={`url(#strike-${i})`} d={`M10 ${50 + i % 3}C120 ${38 + (i % 2) * 8} 210 ${56 - (i % 3) * 4} 430 ${42 + (i % 2) * 6}`} />
                </svg>
              </button>
              {t && id === cur && <button type="button" className="closer" aria-label={`Up close: ${title}`} title="Up close" onClick={() => onClose(id)}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg></button>}
            </div>
          );
        })}
        {!(talking && at.down) && <div className="cap"><p>{words}</p>{(more > 0 || only) && <div>{only && <><button type="button" onClick={() => onOnly(null)}>Show everything</button><button type="button" onClick={() => onParts(only)}>Change {AREAS[only].name}</button></>}{more > 0 && <button type="button" onClick={() => { const now = new Set(rows.map((r) => r.id)); setCur(null); setOrder([...open.filter((t) => !now.has(t.id)), ...open.filter((t) => now.has(t.id))].map((t) => t.id)); }}>See {more} more</button>}</div>}</div>}
      </div>
    </div>
  );
}
