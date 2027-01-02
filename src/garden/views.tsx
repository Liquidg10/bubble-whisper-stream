import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AREAS, spoken, faceUrl, type AreaId, type LookId } from './areas';
import { curvePath, dayOfRow, dropAt, layBubbles, layDays, layOneAtom, sizeOf, WHENS, type Curve, type Frame, type Point, type Spot } from './layout';
import { alike, areasOf, inOrder, isPersonal, isStarted, listOf, movedLately, nextStep, sayAlong, sayLength, sayTrail, sayWhen, whyFloats, whyHere, type Finished, type GardenTask } from './model';
import { Face, Orb, orbLabel, Track } from './pieces';
import { leftOf, restFor, sayLeft, type Spans, type Timing } from './timer';
import { addDays, lifeDay } from './thinking';

export interface ViewProps {
  tasks: GardenTask[]; now: Date; F: Frame; look: LookId; friends: boolean;
  /** Tasks that just changed, with a number that is new each time so the ripple plays again. */
  touched: Map<string, number>;
  onOpen: (id: string) => void;
}

/* ---------- moving a task by hand ---------- */
interface Drop { spot: Spot; x: number; y: number; /** How far it was carried. */ by: { x: number; y: number } }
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
    const by = { x: e.clientX - g.sx, y: e.clientY - g.sy };
    if (keep) onDrop({ spot: g.spot, x: g.spot.x + by.x, y: g.spot.y + by.y, by });
  };
  return {
    held,
    /** A press that ended a drag is not a press on the task. */
    justMoved: () => moved.current,
    grip: (spot: Spot) => ({
      // Held from the press, so a quick flick is never lost.
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => { if (e.button !== 0) return; from.current = { spot, sx: e.clientX, sy: e.clientY, on: false }; e.currentTarget.setPointerCapture(e.pointerId); },
      onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
        const g = from.current;
        if (!g) return;
        const dx = e.clientX - g.sx, dy = e.clientY - g.sy;
        if (!g.on && Math.hypot(dx, dy) < 7) return;
        g.on = true;
        setHeld({ id: g.spot.task.id, x: g.spot.x + dx, y: g.spot.y + dy });
      },
      onPointerUp: (e: React.PointerEvent) => end(e, true),
      onPointerCancel: (e: React.PointerEvent) => end(e, false),
    }),
  };
}
export type Moved = { lift?: number; day?: number | null };

/* ---------- Bubbles ---------- */
/** Up is how much it matters, across is when. Nothing here is red: being higher says it. */
export function BubblesView({ tasks, now, F, look, touched, onOpen, onMove }: ViewProps & { onMove: (t: GardenTask, to: Moved) => void }) {
  const at = useMemo(() => layBubbles(tasks, F), [tasks, F]), [near, setNear] = useState<string | null>(null);
  const drag = useDrag(({ spot, x, y, by }) => { const to = dropAt(x, y, by, at, spot); if (to.day !== undefined || to.lift !== undefined) onMove(spot.task, to); });
  const about = drag.held ? null : at.spots.find((s) => s.task.id === near) ?? null, kin = about && at.spots.filter((s) => s !== about && alike(about.task, s.task));
  const ties = about ? about.task.ties.flatMap((t) => at.spots.find((s) => s.task.id === t.id) ?? []) : [];
  return (
    <>
      <div className="whens" aria-hidden="true">
        {at.cols.map((c, i) => <div key={c.when} className={i ? '' : 'first'} style={{ left: c.x0, width: c.x1 - c.x0, top: F.top, bottom: F.H - F.floor }}><span className="tag">{F.small && c.when === 2 ? 'Later' : WHENS[c.when]}</span></div>)}
      </div>
      {ties.length > 0 && <svg className="threads" aria-hidden="true" viewBox={`0 0 ${F.W} ${F.H}`}>{ties.map((s) => <path key={s.task.id} d={`M${about.x} ${about.y}Q${(about.x + s.x) / 2} ${(about.y + s.y) / 2 + 40} ${s.x} ${s.y}`} />)}</svg>}
      {at.spots.map((s) => {
        const held = drag.held?.id === s.task.id ? drag.held : null, far = about && kin.length > 0 && s !== about && !kin.includes(s);
        return <Orb key={s.task.id} data-task={s.task.id} task={{ ...s.task, matters: false }} look={look} d={s.d} at={held ?? s} touched={touched.get(s.task.id)} className={held ? 'drag' : far ? 'far' : ''} aria-label={orbLabel(s.task, now)} title={whyFloats(s.task, now)} {...drag.grip(s)}
          onPointerEnter={(e) => { if (e.pointerType === 'mouse') setNear(s.task.id); }} onPointerLeave={() => setNear(null)} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setNear(s.task.id); }} onBlur={() => setNear(null)} onClick={() => { if (!drag.justMoved()) onOpen(s.task.id); }} />;
      })}
    </>
  );
}

export function DaysView({ tasks, now, F, look, touched, onOpen, onMove }: ViewProps & { onMove: (t: GardenTask, to: Moved) => void }) {
  const at = useMemo(() => layDays(tasks, F), [tasks, F]);
  const drag = useDrag(({ spot: { task }, y }) => { const day = dayOfRow(y, at.rows); if (day !== Math.max(0, task.day ?? -1)) onMove(task, { day }); });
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
  const box = useGlide(still, touched), sections = inOrder(tasks), moved = useMemo(() => movedLately(tasks, now), [tasks, now]);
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
                  <span>{[t.who, t.pinned || t.day != null || t.level === 2 ? sayWhen(t, now) : '', sayLength(t.minutes), sayAlong(t).toLowerCase()].filter(Boolean).join(', ')}</span>
                  {t.along > 0 && <i className="far-along" aria-hidden="true" style={{ '--a': t.along } as React.CSSProperties} />}
                  <span className="sr-only">{[t.matters && 'needs more attention', isPersonal(t) && 'your own life', listOf(areasOf(t).map((a) => AREAS[a].name))].filter(Boolean).join(', ')}</span>
                </button>
                <span className="faces" aria-hidden="true">{areasOf(t).map((a) => <Face key={a} area={a} friends={friends} />)}</span>
              </div>
            );
          })}
        </section>
      ))}
      {moved.length > 0 && (
        <section aria-label="Moved along this week">
          <h2>Moved along this week</h2>
          {moved.map(({ task: t, from }) => <div key={t.id} className="line came"><button type="button" className="what" onClick={() => onOpen(t.id)}><b>{t.title}</b><Track along={t.along} from={from} /><span>{sayTrail(t, now)}</span></button></div>)}
        </section>
      )}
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
  const sure = t.touches.filter((x) => x.sure).map((x) => spoken(x.area)), step = nextStep(t);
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

interface FocusProps { task: GardenTask; F: Frame; look: LookId; timing: Timing; spans: Spans; onStep: (id: string) => void; onDone: () => void; onStop: () => void; onAlong: (along: number) => void }
export function FocusView({ task, F, look, timing, spans, onStep, onDone, onStop, onAlong }: FocusProps) {
  const { d, y } = heroSize(F), step = nextStep(task), all = task.steps.length, { timer: t, now } = timing, mine = t && (t.kind === 'rest' || t.task === task.id) ? t : null;
  const rest = restFor(mine, spans.rest), resting = mine?.kind === 'rest', ring = mine && <svg className="clock" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" /><circle className="on" cx="50" cy="50" r="48" pathLength={100} strokeDasharray={`${(leftOf(mine, now) / mine.minutes / 600).toFixed(2)} 100`} /></svg>;
  const breakNow = <button type="button" className={mine?.over ? 'go' : ''} onClick={() => timing.rest(rest)}>Take {rest} minutes off</button>;
  return (
    <>
      <Orb data-task={task.id} task={resting ? { ...task, title: '', along: 0 } : { ...task, along: mine ? 0 : task.along }} look={look} lit={!resting} d={d} at={{ x: F.W / 2, y }} className={resting ? 'resting' : ''} extra={ring} />
      {resting ? (
        <div className="next" style={{ top: y + d / 2 + 18 }}>
          <h1>{mine.over ? 'Ready when you are' : 'Take a break'}</h1>
          <p>{mine.over ? 'The break is over, and there’s no rush.' : `${sayLeft(mine, now)}. Stand up, get some water, look at something far away.`}</p>
          <div className="row"><button type="button" className={mine.over ? 'go' : ''} onClick={() => timing.work(task.id, spans.work)}>Back to it</button><button type="button" onClick={onStop}>Stop here</button></div>
        </div>
      ) : (
        <div className="next" style={{ top: y + d / 2 + (mine ? 18 : 14) }}>
          <h1>{mine?.over ? `That’s ${mine.minutes} minutes` : step ? step.title : all ? 'That was the last step' : 'Just this one thing'}</h1>
          <p>{mine?.over ? 'Time for a break, if you want one.' : step ? `Step ${task.steps.indexOf(step) + 1} of ${all}` : 'Is it done?'}</p>
          <div className="row">{mine?.over ? <>{breakNow}<button type="button" onClick={() => timing.work(task.id, spans.work)}>Keep going</button></> : <>{step ? <button type="button" className="go" onClick={() => onStep(step.id)}>Did it</button> : <button type="button" className="go" onClick={onDone}>Yes, done</button>}<button type="button" onClick={onStop}>Stop here</button></>}</div>
          {!mine?.over && <div className="timing">{mine ? <><b role="timer">{mine.ends == null ? `Paused, ${sayLeft(mine, now).replace(/^U/, 'u')}` : sayLeft(mine, now)}</b><button type="button" onClick={() => (mine.ends == null ? timing.carryOn() : timing.hold())}>{mine.ends == null ? 'Keep going' : 'Pause'}</button>{breakNow}</> : <button type="button" onClick={() => timing.work(task.id, spans.work)}>Work {spans.work} minutes, then a break</button>}</div>}
          {!all && !mine?.over && <div className="far-set" role="group" aria-label="How far along"><Track along={task.along} />{([[0.5, 'Halfway'], [0.85, 'Nearly there']] as const).map(([to, name]) => <button key={to} type="button" aria-pressed={Math.abs(task.along - to) < 0.01} onClick={() => onAlong(to)}>{name}</button>)}</div>}
        </div>
      )}
    </>
  );
}
