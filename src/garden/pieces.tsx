import React, { createContext, useContext } from 'react';
import { AREAS, ballUrl, COLORS, faceUrl, orbUrl, type AreaId, type ColorId, type LookId } from './areas';
import { isStarted, mainArea, sayAlong, sayLength, sayWhen, STAGES, type GardenTask } from './model';

const GRAY = ['#dcd9d0', '#6f6a60'] as const;

/** Long names get smaller letters, and very long ones end early. The whole name is one press away. */
const short = (title: string, d: number) => { const most = d < 90 ? 30 : d < 120 ? 38 : 48; return title.length > most ? `${title.slice(0, most - 2).replace(/\s+\S*$/, '')}…` : title; };
const letters = (title: string, d: number, wide: number) => {
  const longest = Math.min(13, Math.max(...title.split(/\s+/).map((w) => w.length))), fit = Math.max(13, Math.min(19, d * 0.135)) * (title.length > 34 ? 0.82 : title.length > 24 ? 0.9 : 1);
  return Math.max(11, Math.min(fit, d * wide / (longest * 0.62)));
};

export const Pin = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 3h8l-1.2 6.2L18 13v2h-5v6l-1 1.5L11 21v-6H6v-2l3.2-3.8z" /></svg>;

/** How far along something is, as a ring that fills. */
export const Arc = ({ along }: { along: number }) => (
  <svg className="arc" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" /><circle className="on" cx="50" cy="50" r="48" pathLength={100} strokeDasharray={`${Math.round(Math.min(1, along) * 100)} 100`} /></svg>
);
/** The way from not started to done, with the part already covered filled in. `from` marks where this week began. */
export const Track = ({ along, from }: { along: number; from?: number }) => (
  <span className="track" aria-hidden="true" style={{ '--a': Math.min(1, along), '--b': from ?? 0 } as React.CSSProperties}><i />{STAGES.map(([at], i) => <u key={at} className={`${along >= at - 0.001 && (at || along) ? 'on' : ''} ${i === 4 ? 'end' : ''}`} style={{ left: `${at * 100}%` }} />)}</span>
);

interface OrbProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  task: Pick<GardenTask, 'title' | 'touches' | 'steps'> & { pinned?: boolean; matters?: boolean; working?: boolean | null; along?: number };
  look: LookId;
  d: number;
  /** Where its middle goes. Leave out to let it sit in the page. */
  at?: { x: number; y: number };
  lit?: boolean;
  touched?: number;
  extra?: React.ReactNode;
}

/** One task, as a paper bag with a candle in it, sea glass, a felt ball or a plain circle. */
export const Orb = React.forwardRef<HTMLButtonElement, OrbProps>(({ task, look, d, at, lit, touched, extra, className = '', children, style, ...rest }, ref) => {
  const area = mainArea(task as GardenTask), started = lit ?? isStarted(task as GardenTask), src = orbUrl(look, area, started);
  const [pale, deep] = area ? AREAS[area].tint : GRAY, Tag = (rest.onClick ? 'button' : 'div') as 'button';
  return (
    <Tag
      ref={ref} {...(rest.onClick && { type: 'button' })} {...rest}
      className={`orb ${started ? 'lit' : ''} ${src ? '' : 'flat'} ${area ? '' : 'plainorb'} ${at ? '' : 'inpage'} ${touched ? 'touched' : ''} ${className}`}
      style={{
        '--d': `${d}px`, '--f': `${letters(short(task.title, d), d, look === 'garden' ? 0.62 : 0.8).toFixed(1)}px`, '--t': `${6 + (task.title.length % 5)}s`, '--c': pale, '--ci': deep,
        ...(at && { '--x': `${at.x.toFixed(1)}px`, '--y': `${at.y.toFixed(1)}px` }), ...style,
      } as React.CSSProperties}
    >
      <i key={touched ?? 0} style={src ? { backgroundImage: `url(${src})` } : undefined} />
      {task.pinned && <span className="pin" aria-hidden="true"><Pin /></span>}
      {task.matters && <span className="seal" aria-hidden="true" />}
      {task.along > 0 && <><Arc along={task.along} /><u className="arcbar" style={{ '--a': task.along } as React.CSSProperties} /></>}
      {extra}
      <b>{children ?? short(task.title, d)}</b>
    </Tag>
  );
});
Orb.displayName = 'Orb';

/** How a task is read out by a screen reader. */
export const orbLabel = (t: GardenTask, now: Date) => [t.title, sayWhen(t, now), sayLength(t.minutes), sayAlong(t).toLowerCase() || (isStarted(t) && 'started'), t.pinned && 'pinned', t.matters && 'needs more attention'].filter(Boolean).join(', ');

/** Which look is on, for small pictures that belong to it. */
export const LookContext = createContext<LookId>('plain');

/** The creature for a part of life. Without them, a small paper bag, sea glass or felt ball in its color, or a dot. */
export function Face({ area, friends, className }: { area: AreaId; friends: boolean; className?: string }) {
  const src = orbUrl(useContext(LookContext), area, false);
  if (friends || src) return <img alt="" className={`${friends ? '' : 'ball'} ${className ?? ''}`} src={friends ? faceUrl(area) : src} />;
  return <u className={className} style={{ background: AREAS[area].tint[0], border: `3px solid ${AREAS[area].tint[1]}` }} />;
}

/** A color the way the atoms wear it. */
export function Ball({ color }: { color: ColorId }) {
  const src = ballUrl(useContext(LookContext), color);
  return src ? <img alt="" src={src} /> : <u style={{ background: COLORS[color].tint[0], border: `3px solid ${COLORS[color].tint[1]}` }} />;
}

/** A row of choices where one is on. */
export function Choice<T extends string | number | boolean>({ label, value, options, onPick }: { label: string; value: T | null; options: readonly (readonly [T, string])[]; onPick: (v: T) => void }) {
  const at = options.findIndex(([v]) => v === value);
  const step = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const i = (Math.max(at, 0) + by + options.length) % options.length;
    onPick(options[i][0]);
    (e.currentTarget.children[i] as HTMLElement).focus();
  };
  return (
    <div className="seg" role="radiogroup" aria-label={label} onKeyDown={step}>
      {options.map(([v, name], i) => (
        <button key={String(v)} type="button" role="radio" aria-checked={i === at} tabIndex={i === Math.max(at, 0) ? 0 : -1} onClick={() => onPick(v)}>{name}</button>
      ))}
    </div>
  );
}

export const startedWordOf = (word: string) => `${word} means started.`;
