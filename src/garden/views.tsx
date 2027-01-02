import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AREAS, faceUrl, type AreaId, type LookId } from './areas';
import { curvePath, dayAtHeight, dayOfRow, layAtoms, layBubbles, layDays, layOneAtom, sizeOf, type Curve, type Frame, type Point, type Spot } from './layout';
import { areasOf, inOrder, isPersonal, isStarted, LEVELS, listOf, nextStep, sayLength, sayWhen, stepsDone, whyHere, type Finished, type GardenTask } from './model';
import { Face, Orb, orbLabel } from './pieces';
import { addDays, lifeDay } from './thinking';

export interface ViewProps {
  tasks: GardenTask[]; now: Date; F: Frame; look: LookId; friends: boolean;
  /** Tasks that just changed, with a number that is new each time so the ripple plays again. */
  touched: Map<string, number>;
  onOpen: (id: string) => void;
}

/* ---------- moving a task by hand ---------- */
interface Drop { task: GardenTask; x: number; y: number; /** Moved only sideways, so its day stays. */ level: boolean }
function useDrag(onDrop: (d: Drop) => void) {
  const [held, setHeld] = useState<{ id: string; x: number; y: number } | null>(null);
  const from = useRef<{ spot: Spot; sx: number; sy: number; on: boolean } | null>(null), moved = useRef(false);
  const end = (e: React.PointerEvent, keep: boolean) => {
    const g = from.current;
    from.current = null;
    if (!g?.on) return;
    setHeld(null);
    moved.current = true;
    setTimeout(() => { moved.current = false; }, 60);
    if (keep) onDrop({ task: g.spot.task, x: g.spot.x + e.clientX - g.sx, y: g.spot.y + e.clientY - g.sy, level: Math.abs(e.clientY - g.sy) < 26 });
  };
  return {
    held,
    /** A press that ended a drag is not a press on the task. */
    justMoved: () => moved.current,
    grip: (spot: Spot) => ({
      onPointerDown: (e: React.PointerEvent) => { if (e.button === 0) from.current = { spot, sx: e.clientX, sy: e.clientY, on: false }; },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const g = from.current;
        if (!g) return;
        const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
        if (!g.on && Math.hypot(dx, dy) < 7) return;
        if (!g.on) { g.on = true; e.currentTarget.setPointerCapture(e.pointerId); }
        setHeld({ id: g.spot.task.id, x: g.spot.x + dx, y: g.spot.y + dy });
      },
      onPointerUp: (e: React.PointerEvent) => end(e, true),
      onPointerCancel: (e: React.PointerEvent) => end(e, false),
    }),
  };
}
export type Moved = { x: number; day?: number | null };

/* ---------- Bubbles ---------- */
export function BubblesView({ tasks, now, F, look, touched, onOpen, onMove }: ViewProps & { onMove: (t: GardenTask, to: Moved) => void }) {
  const at = useMemo(() => layBubbles(tasks, F), [tasks, F]);
  const drag = useDrag(({ task, x, y, level }) => {
    const r = sizeOf(task, F) / 2;
    onMove(task, { x: Math.max(0, Math.min(1, (x - F.l - r) / (F.r - F.l - 2 * r))), day: level ? undefined : dayAtHeight(y, at, task) });
  });
  return (
    <>
      <div className="marks" aria-hidden="true">
        {at.bands.map((b, i) => i !== 1 && <div key={i} className={`mark ${i ? '' : 'first'}`} style={{ top: b[0] }}><span className="tag">{i ? LEVELS[i] : 'This week'}</span></div>)}
      </div>
      {at.spots.map((s) => {
        const held = drag.held?.id === s.task.id ? drag.held : null;
        return <Orb key={s.task.id} data-task={s.task.id} task={s.task} look={look} d={s.d} at={held ?? s} touched={touched.get(s.task.id)} className={held ? 'drag' : ''} aria-label={orbLabel(s.task, now)} title={whyHere(s.task, now)} {...drag.grip(s)} onClick={() => { if (!drag.justMoved()) onOpen(s.task.id); }} />;
      })}
    </>
  );
}

export function DaysView({ tasks, now, F, look, touched, onOpen, onMove }: ViewProps & { onMove: (t: GardenTask, to: Moved) => void }) {
  const at = useMemo(() => layDays(tasks, F), [tasks, F]);
  const drag = useDrag(({ task, y }) => { const day = dayOfRow(y, at.rows); onMove(task, { x: task.x, day: day === Math.max(0, task.day ?? -1) ? undefined : day }); });
  return (
    <>
      <div className="marks" aria-hidden="true">
        {at.rows.map((r, i) => <div key={r.day} className={`mark ${i ? '' : 'first'}`} style={{ top: r.y }}><span className="tag">{addDays(lifeDay(now), r.day).toLocaleDateString('en-US', { weekday: 'short' })}</span></div>)}
      </div>
      {at.spots.map((s) => {
        const held = drag.held?.id === s.task.id ? drag.held : null;
        return (
          <React.Fragment key={s.task.id}>
            <Orb data-task={s.task.id} task={s.task} look={look} d={s.d} at={held ?? s} touched={touched.get(s.task.id)} className={held ? 'drag' : ''} aria-label={orbLabel(s.task, now)} {...drag.grip(s)} onClick={() => { if (!drag.justMoved()) onOpen(s.task.id); }}>{''}</Orb>
            <div className="side" aria-hidden="true" style={{ '--x': `${s.x + s.d / 2 + 5}px`, '--y': `${s.y}px`, '--w': `${s.labelW}px`, opacity: drag.held ? 0 : 1 } as React.CSSProperties}>{s.task.title}</div>
          </React.Fragment>
        );
      })}
    </>
  );
}

/** Lines glide to their new places, so a list that sorts itself can be followed by eye. */
function useGlide(still: boolean, touched: Map<string, number>) {
  const box = useRef<HTMLDivElement>(null), was = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const lines = [...box.current.querySelectorAll<HTMLElement>('.line[data-task]')], now = new Map(lines.map((el) => [el.dataset.task, el.offsetTop])), before = was.current;
    was.current = now;
    if (!before || still || !box.current.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    for (const el of lines) {
      const from = before.get(el.dataset.task), by = from === undefined ? 0 : from - el.offsetTop;
      if (from === undefined) el.animate([{ opacity: 0, transform: 'translateX(-26px)' }, { opacity: 1, transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.8,.3,1)' });
      else if (Math.abs(by) > 1) el.animate([{ transform: `translateY(${by}px)` }, { transform: 'none' }], { duration: 720, easing: 'cubic-bezier(.3,.9,.3,1)' });
    }
  });
  useEffect(() => { if (touched.size) box.current.querySelector('.line.touched')?.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' }); }, [touched, still]);
  return box;
}

interface ListProps extends ViewProps { finished: Finished[]; still: boolean; talking: boolean; onDone: (t: GardenTask) => void; onBack: (d: Finished) => void }
/** Everything in the order someone goes down it. Pressing a number finishes that one. */
export function ListView({ tasks, finished, now, F, friends, touched, still, talking, onOpen, onDone, onBack }: ListProps) {
  const box = useGlide(still, touched), sections = inOrder(tasks);
  let n = 0;
  return (
    <div ref={box} className="lines" style={{ top: F.top + 2, bottom: F.H - F.floor + (talking && F.small ? 150 : 8) }} tabIndex={-1}>
      {(tasks.some((t) => t.matters) || tasks.some(isPersonal)) && <p className="key">{tasks.some((t) => t.matters) && <span><i className="red" />Needs more attention</span>}{tasks.some(isPersonal) && <span><i className="own" />Your own life</span>}</p>}
      {sections.map(({ name, tasks: its }) => (
        <section key={name} aria-label={name}>
          <h2>{name}</h2>
          {its.map((t) => {
            n++;
            return (
              <div key={t.id} className={`line ${touched.has(t.id) ? 'touched' : ''} ${isPersonal(t) ? 'own' : ''}`} data-task={t.id}>
                <button type="button" className={`num ${t.matters ? 'red' : ''}`} aria-label={`Finish “${t.title}”`} title="Done with it" onClick={() => onDone(t)}>{n}</button>
                <button type="button" className="what" onClick={() => onOpen(t.id)}>
                  <b>{t.title}</b>
                  <span>{[t.who, t.pinned || t.day != null || t.level === 2 ? sayWhen(t, now) : '', sayLength(t.minutes), stepsDone(t) > 0 && `${stepsDone(t)} of ${t.steps.length} steps done`].filter(Boolean).join(', ')}</span>
                  <span className="sr-only">{[t.matters && 'needs more attention', isPersonal(t) && 'your own life', listOf(areasOf(t).map((a) => AREAS[a].name))].filter(Boolean).join(', ')}</span>
                </button>
                <span className="faces" aria-hidden="true">{areasOf(t).map((a) => <Face key={a} area={a} friends={friends} />)}</span>
              </div>
            );
          })}
        </section>
      ))}
      {finished.length > 0 && (
        <section aria-label="Done this week">
          <h2>Done this week</h2>
          {finished.map((d) => <div key={d.id} className="line did"><span className="what"><b>{d.title}</b></span><button type="button" className="less" aria-label={`Bring back “${d.title}”`} onClick={() => onBack(d)}>Bring back</button></div>)}
        </section>
      )}
    </div>
  );
}

/* ---------- Atoms ---------- */
function Threads({ F, curves, rings }: { F: Frame; curves: Curve[]; rings: Point[][] | null }) {
  return (
    <svg className="threads" aria-hidden="true" viewBox={`0 0 ${F.W} ${F.H}`}>
      {rings?.map((r, i) => <path key={i} className="ring" d={`M${r.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`} />)}
      {curves.map((c) => <path key={c.key} d={curvePath(c)} style={c.area ? { stroke: AREAS[c.area].tint[1] } : undefined} />)}
    </svg>
  );
}
const COURT: [AreaId, number, number, number][] = [['work', -0.34, -0.1, 0.72], ['family', 0.24, -0.12, 0.74], ['home', -0.3, 0.22, 0.6], ['body', 0.34, 0.24, 0.54], ['money', 0.02, 0.32, 0.46]];

export function AtomsView({ tasks, now, F, look, friends, touched, focus, onOpen, onFocus }: ViewProps & { focus: AreaId | null; onFocus: (a: AreaId | null) => void }) {
  const at = useMemo(() => layAtoms(tasks, look, focus, F), [tasks, look, focus, F]);
  const court = focus ? [[focus, 0, 0.36, 1] as (typeof COURT)[number]] : COURT;
  return (
    <>
      <Threads F={F} curves={at.curves} rings={look === 'plain' ? at.rings : null} />
      <div className="marks" aria-hidden="true">
        {at.tags.map((t) => <span key={t.text} className={`tag ${t.edge ? 'edge' : 'ringtag'}`} style={{ left: t.x, top: t.y }}>{t.text}</span>)}
      </div>
      {friends
        ? court.map(([a, x, y, s]) => (
          <button key={a} type="button" className="friend" aria-label={focus === a ? 'Show everything' : `Only ${AREAS[a].name}`} style={{ left: at.c[0] + x * at.core, top: at.c[1] + y * at.core, height: at.core * s, zIndex: Math.round(y * 10) + 5 }} onClick={() => onFocus(focus === a ? null : a)}><img alt="" src={faceUrl(a)} /></button>
        ))
        : <div className="orb flat core" style={{ '--x': `${at.c[0]}px`, '--y': `${at.c[1]}px`, '--d': `${at.core * 0.8}px`, '--f': '17px', '--c': focus ? AREAS[focus].tint[0] : 'var(--act)', color: focus ? undefined : 'var(--acti)' } as React.CSSProperties}><i /><b>{focus ? AREAS[focus].name : 'You'}</b></div>}
      {at.spots.map((s) => {
        const others = areasOf(s.task).filter((a) => a !== (focus ?? areasOf(s.task)[0])).slice(0, 3);
        return (
          <Orb key={s.task.id} data-task={s.task.id} task={s.task} look={look} d={s.d} at={s} touched={touched.get(s.task.id)} aria-label={orbLabel(s.task, now)} onClick={() => onOpen(s.task.id)}
            extra={others.map((a, i) => { const turn = (friends ? -52 + i * 104 : [-52, 100, 208][i]) * Math.PI / 180, r = s.d * 0.47, x = s.d / 2 + Math.sin(turn) * r, y = s.d / 2 - Math.cos(turn) * r; return friends ? <img key={a} className="mini" alt="" src={faceUrl(a)} style={{ left: x - 18, top: y - 25 }} /> : <span key={a} className="miniball" style={{ left: x - 13, top: y - 13 }}><Face area={a} friends={false} /></span>; })} />
        );
      })}
    </>
  );
}

export function OneAtomView({ task, tasks, now, F, look, friends, touched, onOpen, onCenter }: ViewProps & { task: GardenTask; onCenter: (id: string) => void }) {
  const at = useMemo(() => layOneAtom(task, look, F), [task, look, F]);
  return (
    <>
      <Threads F={F} curves={at.curves} rings={look === 'plain' ? at.rings : null} />
      <Orb data-task={task.id} task={task} look={look} d={at.d} at={{ x: at.c[0], y: at.c[1] }} touched={touched.get(task.id)} aria-label={orbLabel(task, now)} onClick={() => onOpen(task.id)} />
      {at.touches.map((o) => {
        const touch = task.touches.find((t) => t.area === o.area);
        return touch && (
          <React.Fragment key={o.area}>
            {friends ? <div className={`friend ${touch.sure ? '' : 'maybe'}`} style={{ left: o.x, top: o.y + o.face * 0.1, height: o.face }}><img alt="" src={faceUrl(o.area)} /></div>
              : <div className={`ofarea ${touch.sure ? '' : 'maybe'}`} style={{ left: o.x, top: o.y - 24 }}><Face area={o.area} friends={false} /></div>}
            <div className="fx" style={{ left: o.x, top: o.y + 6, '--w': `${o.w}px` } as React.CSSProperties}><strong>{touch.sure ? `${touch.takes ? 'Takes from ' : ''}${AREAS[o.area].name}` : `Maybe ${AREAS[o.area].name}`}</strong>{touch.why}</div>
          </React.Fragment>
        );
      })}
      {at.ties.map((o) => {
        const t = tasks.find((x) => x.id === o.id), tie = task.ties.find((x) => x.id === o.id);
        return t && tie && (
          <React.Fragment key={o.id}>
            <Orb data-task={t.id} task={t} look={look} d={o.d} at={o} aria-label={`${orbLabel(t, now)}. ${tie.why}`} onClick={() => onCenter(t.id)} />
            <div className="fx" aria-hidden="true" style={{ left: o.x, top: o.y + o.d / 2 + 4, '--w': `${o.w}px` } as React.CSSProperties}>{tie.why}</div>
          </React.Fragment>
        );
      })}
      {!at.touches.length && !at.ties.length && <div className="fx" style={{ left: at.c[0], top: at.c[1] + at.d / 2 + 12, '--w': '240px' } as React.CSSProperties}>Not tied to anything yet. Open it to say what it’s for.</div>}
    </>
  );
}

/* ---------- Home: one thing ---------- */
const heroSize = (F: Frame) => ({ d: Math.max(130, Math.min(220, F.H * 0.26, F.W * 0.46)), y: F.small ? F.H * 0.24 : F.H * 0.25 });

export function HomeView({ tasks, now, F, look, pick, skip, onOpen, onStart, onElse, onLook, onAdd, onTalk, back, onLetGo }: ViewProps & { /** They have been away a few days. */ back: boolean; /** Clears the days that went by, or null when there are none. */ onLetGo: (() => void) | null; pick: string | null; skip: number; onStart: (id: string) => void; onElse: () => void; onLook: () => void; onAdd: () => void; onTalk: () => void }) {
  const soon = tasks.filter((t) => t.pinned || t.level < 2), t = tasks.find((x) => x.id === pick) ?? soon[skip % Math.max(1, soon.length)], { d, y } = heroSize(F);
  if (!t) return (
    <div className="next" style={{ top: F.H * 0.3 }}>
      {back && <p className="hello">Good to see you.</p>}
      <h1>{tasks.length ? 'Nothing needs you right now' : 'Nothing here yet'}</h1>
      <p>{tasks.length ? 'Everything left can wait.' : 'Say what’s on your mind, in any order. It’ll find its place.'}</p>
      <div className="row">{tasks.length ? <button type="button" onClick={onLook}>See what’s below</button> : <><button type="button" className="go" onClick={onTalk}>Talk</button><button type="button" onClick={onAdd}>Type one</button></>}</div>
    </div>
  );
  const near = soon.filter((x) => x !== t).slice(0, F.small ? 2 : 4), spots = F.small ? [[0.13, 0.2], [0.87, 0.27]] : [[0.27, 0.22], [0.73, 0.3], [0.2, 0.47], [0.81, 0.53]];
  const sure = t.touches.filter((x) => x.sure).map((x) => AREAS[x.area].name.toLowerCase()), step = nextStep(t);
  return (
    <>
      {near.map((x, i) => <Orb key={x.id} data-task={x.id} task={x} look={look} d={sizeOf(x, F) * (F.small ? 0.92 : 0.84)} at={{ x: spots[i][0] * F.W, y: spots[i][1] * F.H }} aria-label={orbLabel(x, now)} onClick={() => onOpen(x.id)} />)}
      <Orb key={t.id} data-task={t.id} task={t} look={look} d={d} at={{ x: F.W / 2, y }} aria-label={orbLabel(t, now)} onClick={() => onOpen(t.id)}><span className="mins">{sayLength(t.minutes)}</span><span className="ttl">{t.title}</span></Orb>
      <div className="next" style={{ top: y + d / 2 + (F.small ? 12 : 14) }}>
        {back && <p className="hello">Good to see you. Here’s one place to start.</p>}
        <h1>{t.title}</h1>
        <p>{whyHere(t, now)}{sure.length ? ` For ${listOf(sure)}.` : ''}{step && isStarted(t) ? ` Next: ${step.title}.` : ''}</p>
        <div className="row"><button type="button" className="go" onClick={() => onStart(t.id)}>Start</button>{soon.length > 1 && <button type="button" onClick={onElse}>Something else</button>}</div>
        {back && onLetGo && <p className="went">Some days went by while you were away. <button type="button" onClick={onLetGo}>Let them go</button></p>}
      </div>
    </>
  );
}

export function FocusView({ task, F, look, onStep, onDone, onStop }: { task: GardenTask; F: Frame; look: LookId; onStep: (id: string) => void; onDone: () => void; onStop: () => void }) {
  const { d, y } = heroSize(F), step = nextStep(task), all = task.steps.length;
  return (
    <>
      <Orb data-task={task.id} task={task} look={look} lit d={d} at={{ x: F.W / 2, y }} />
      <div className="next" style={{ top: y + d / 2 + 14 }}>
        <h1>{step ? step.title : all ? 'That was the last step' : 'Just this one thing'}</h1>
        <p>{step ? `Step ${task.steps.indexOf(step) + 1} of ${all}` : 'Is it done?'}</p>
        <div className="row">{step ? <button type="button" className="go" onClick={() => onStep(step.id)}>Did it</button> : <button type="button" className="go" onClick={onDone}>Yes, done</button>}<button type="button" onClick={onStop}>Stop here</button></div>
      </div>
    </>
  );
}
