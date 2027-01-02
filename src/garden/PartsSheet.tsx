import React, { useEffect, useRef, useState } from 'react';
import { AREAS, COLOR_IDS, COLORS, type AreaId, type Part } from './areas';
import { lookLike, type GardenTask } from './model';
import { addPart, changeParts, colorPart, FEWEST, ideasFor, isStarting, LONGEST, MOST, namePart, startOver, takeOut, undoParts, useParts, wordPart, type Change } from './parts';
import { Ball } from './pieces';
import { Notes, Sheet } from './sheets';

function NameField({ part, onName }: { part: Part; /** False when the name can't be used, so the old one comes back. */ onName: (name: string) => boolean }) {
  const [text, setText] = useState(part.name), latest = useRef({ text, part, onName });
  latest.current = { text, part, onName };
  useEffect(() => setText(part.name), [part.name]);
  const save = () => { const { text: t, part: p, onName: f } = latest.current; if (t.trim() !== p.name && !(t.trim() && f(t))) setText(p.name); };
  useEffect(() => () => { const { text: t, part: p, onName: f } = latest.current; if (t.trim() && t.trim() !== p.name) f(t); }, []);
  return <input type="text" className="words" aria-label={`Name of ${part.name}`} value={text} maxLength={LONGEST} autoComplete="off" onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />;
}

interface PartsSheetProps {
  tasks: GardenTask[]; inside: HTMLElement | null;
  /** The part to open first. */
  at: AreaId | null;
  onTie: (ids: string[], area: AreaId) => Promise<unknown> | void;
  /** Takes back whatever changed last. */
  onUndo: () => unknown; onClose: () => void;
}
/** Where the person names what their life is made of. */
export function PartsSheet({ tasks, inside, at, onTie, onUndo, onClose }: PartsSheetProps) {
  const now = useParts(), { parts } = now, [openId, setOpenId] = useState<AreaId | null>(at), [text, setText] = useState('');
  const [told, setTold] = useState<{ text: string; undo: (() => unknown) | null } | null>(null), [look, setLook] = useState<{ id: AreaId; off: string[] } | null>(null);
  const used = [...new Set(tasks.flatMap((t) => t.others))], full = parts.length >= MOST;
  const tied = (id: AreaId) => tasks.filter((t) => t.touches.some((x) => x.area === id && x.sure)).length;
  const found = look && parts.some((p) => p.id === look.id) ? lookLike(tasks, look.id).slice(0, 8) : [], picked = found.filter((t) => !look.off.includes(t.id));

  const settle = (change: Change, then?: (id: AreaId) => void): boolean => {
    if ('next' in change) { changeParts(change.next, change.say); setTold({ text: change.say, undo: undoParts }); then?.(change.id); return true; }
    setTold({ text: change.say, undo: null });
    return false;
  };
  const add = (name: string) => settle(addPart(now, name), (id) => { setText(''); setOpenId(null); setLook({ id, off: [] }); });
  const rename = (p: Part, name: string) => {
    const n = tied(p.id), change = namePart(now, p.id, name);
    return settle('next' in change && n ? { ...change, say: `${change.say} ${n === 1 ? 'The one thing' : `The ${n} things`} tied to it came along.` } : change, (id) => setLook({ id, off: [] }));
  };
  const quietly = (next: typeof now, words: string) => { changeParts(next, words); setTold(null); };

  return (
    <Sheet title="Your parts of life" inside={inside} onClose={onClose}>
      <p>Call them what you call them. What you finish goes round each part it feeds.</p>
      <div role="status" className="told">{told && <div className="idea"><span>{told.text}</span>{told.undo && <button type="button" onClick={async () => { await told.undo(); setTold({ text: 'Put back.', undo: null }); setLook(null); }}>Undo</button>}</div>}</div>
      {found.length > 0 && (
        <div className="finds" role="group" aria-label={`These look like ${AREAS[look.id].name}`}>
          <h3>{found.length === 1 ? 'This looks' : 'These look'} like {AREAS[look.id].name}</h3>
          {found.map((t) => <label key={t.id}><input type="checkbox" checked={!look.off.includes(t.id)} onChange={(e) => setLook({ ...look, off: e.target.checked ? look.off.filter((x) => x !== t.id) : [...look.off, t.id] })} /><span>{t.title}</span></label>)}
          <div className="ends"><button type="button" className="go" disabled={!picked.length} onClick={async () => { const { id } = look, n = picked.length; setLook(null); await onTie(picked.map((t) => t.id), id); setTold({ text: `${n === 1 ? 'That one feeds' : `Those ${n} feed`} ${AREAS[id].name} now.`, undo: onUndo }); }}>{picked.length === 1 ? 'Put it there' : 'Put them there'}</button><button type="button" onClick={() => setLook(null)}>Not now</button></div>
        </div>
      )}
      <ul className="parts">
        {parts.map((p) => {
          const open = openId === p.id;
          return (
            <li key={p.id} className={open ? 'on' : ''}>
              <div className="row">
                <Ball color={p.color} />
                <NameField part={p} onName={(name) => rename(p, name)} />
                <button type="button" className="less" aria-expanded={open} aria-label={open ? `Less about ${p.name}` : `Color and words for ${p.name}`} onClick={() => setOpenId(open ? null : p.id)}>{open ? 'Less' : 'More'}</button>
              </div>
              {open && <div className="more">
                <h3>Color</h3>
                <div className="swatches" role="group" aria-label={`Color of ${p.name}`}>{COLOR_IDS.map((c) => <button key={c} type="button" aria-pressed={p.color === c} aria-label={COLORS[c].name} title={COLORS[c].name} onClick={() => quietly(colorPart(now, p.id, c), `${p.name} changed color.`)}><Ball color={c} /></button>)}</div>
                <h3>Words that point here</h3>
                <p className="small">A task that says one of these is marked as a maybe until you say yes. It also learns from the ones you put here.</p>
                <Notes value={p.words} label={`Words that point to ${p.name}`} placeholder="Words, with commas between" most={600} onSave={(words) => { quietly(wordPart(now, p.id, words), `The words for ${p.name} changed.`); setLook({ id: p.id, off: [] }); }} />
                {parts.length > FEWEST && <div className="ends"><button type="button" onClick={() => settle(takeOut(now, p.id), () => { setOpenId(null); setLook(null); })}>Take {p.name} out</button></div>}
              </div>}
            </li>
          );
        })}
      </ul>
      {full ? <p>That’s {MOST}, which is as many as fit around the middle.</p> : <>
        <h2>Add your own</h2>
        <form className="addpart" onSubmit={(e) => { e.preventDefault(); add(text); }}>
          <input type="text" className="words" aria-label="Name of a new part of life" placeholder="Name it" value={text} maxLength={LONGEST} autoComplete="off" onChange={(e) => setText(e.target.value)} />
          <button type="submit" className="go" disabled={!text.trim()}>Add it</button>
        </form>
        <div className="adds" role="group" aria-label="Ideas">{ideasFor(now, used).map((n) => <button key={n} type="button" onClick={() => add(n)}>{n}</button>)}</div>
      </>}
      {!isStarting(now) && <button type="button" className="plain" onClick={() => { quietly(startOver(now), 'Back to the five it started with.'); setTold({ text: 'Back to the five it started with.', undo: undoParts }); setOpenId(null); setLook(null); }}>Go back to the first five</button>}
    </Sheet>
  );
}
