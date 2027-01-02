import React, { useEffect, useRef } from 'react';
import { AREAS } from './areas';
import { isStarted, listOf, stepsDone, whyHere, type GardenTask } from './model';
import { NAME } from './name';
import { Face } from './pieces';

/** Something held up to read, over the garden. The talking goes on underneath, and it leaves when asked. */
export type Reading = { kind: 'task'; id: string } | { kind: 'mail' };

interface Props { task: GardenTask | null; now: Date; friends: boolean; talking: boolean; onOpen: () => void; onClose: () => void }
export function Reader({ task: t, now, friends, talking, onOpen, onClose }: Props) {
  const box = useRef<HTMLElement>(null), quiet = useRef(talking);
  useEffect(() => { if (!quiet.current) box.current?.focus({ preventScroll: true }); }, []);
  const title = t ? t.title : 'Your email isn’t connected here yet';
  return (
    <section ref={box} className="reader" role="dialog" aria-label={title} tabIndex={-1} onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } }}>
      <h1>{title}</h1>
      {t ? <>
        <p className="lead">{t.matters && <i className="seal" aria-hidden="true" />}{whyHere(t, now)}</p>
        {t.notes ? <div className="notes">{t.notes.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}</div> : !t.steps.length && <p className="lead">There are no notes on this one yet.</p>}
        {t.steps.length > 0 && <><h2>{isStarted(t) && stepsDone(t) ? `Steps, ${stepsDone(t)} of ${t.steps.length} done` : 'Steps'}</h2><ol>{t.steps.map((s) => <li key={s.id} className={s.done ? 'did' : ''}>{s.title}{s.done && <span className="sr-only">, done</span>}</li>)}</ol></>}
        {t.touches.some((x) => x.sure) && <ul className="fors">{t.touches.filter((x) => x.sure).map((x) => <li key={x.area}><Face area={x.area} friends={friends} /><span><b>{x.takes ? `Takes from ${AREAS[x.area].name.toLowerCase()}` : AREAS[x.area].name}</b>{x.why}</span></li>)}</ul>}
        {t.others.length > 0 && <p className="lead">Also tied to {listOf(t.others)}.</p>}
      </> : <>
        <p className="lead">There’s nothing real to show, so I won’t make one up.</p>
        <div className="notes">
          <p>A real email opens here once you’ve connected your mail and said yes to {NAME} reading it.</p>
          <p>For now, paste the words into a task’s notes and I’ll hold those up.</p>
        </div>
      </>}
      <div className="ends">{t && <button type="button" onClick={onOpen}>{t.notes ? 'Change it' : 'Add notes'}</button>}<button type="button" className="go" onClick={onClose}>Got it</button></div>
    </section>
  );
}
