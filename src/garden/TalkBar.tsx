import React, { useEffect, useRef, useState } from 'react';
import type { Talk } from './useTalk';

/** Things worth trying, made from the person's own tasks. */
interface Props { talk: Talk; tries: string[]; gap: number; /** Typed before the bar was open. */ first: string; /** Beside the picture, where the middle is taken. */ aside: boolean; onUndo: () => void }

/** The words sit just above the creatures, as if they were the ones listening. */
export function TalkBar({ talk, tries, gap, first, aside, onUndo }: Props) {
  const { state: s } = talk, [typed, setTyped] = useState(first.trim()), box = useRef<HTMLInputElement>(null);
  const byHand = useRef(!s.listening && !!first).current;
  useEffect(() => { if (!s.canListen || byHand) { box.current?.focus({ preventScroll: true }); box.current?.setSelectionRange(99, 99); } }, [s.canListen, byHand]);
  // Keeps the bar above a phone's keyboard.
  const [lift, setLift] = useState(0);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    const fit = () => setLift(Math.max(0, window.innerHeight - v.height - v.offsetTop));
    v.addEventListener('resize', fit);
    return () => v.removeEventListener('resize', fit);
  }, []);
  const send = (e: React.FormEvent) => { e.preventDefault(); const v = typed.trim(); if (!v) return; setTyped(''); void talk.understand(v); };
  const would = typed.trim() ? talk.wouldDo(typed) : null, quiet = !would && !s.live && !s.said && !s.busy && !s.answer;
  return (
    <form className={`hear ${aside ? 'aside' : ''}`} onSubmit={send} data-state={s.busy ? 'thinking' : s.listening ? 'listening' : 'idle'} style={{ transform: lift ? `translateY(${-lift}px)` : undefined }}>
      <div className="heard" aria-live="polite" style={{ marginBottom: gap + 12 }}>
        {would ? <p className="ans would"><kbd>Enter</kbd> {would}</p> : s.live ? <p className="live">{s.live}</p> : <>
          {s.said && <p className="said">{s.said}</p>}
          {s.busy ? <p className="ans dots">Working that out</p> : s.answer ? <p className="ans">{s.answer}</p>
            : quiet && <p className="ans">{s.listening ? 'I’m listening.' : s.canListen ? 'Type it and press Enter, or press Talk.' : 'This browser can’t listen, so type it, or use the microphone on your keyboard.'}</p>}
          <div className="chips">
            {quiet && tries.map((t) => <button key={t} type="button" onClick={() => void talk.understand(t)}>{t}</button>)}
            {s.undo && !s.busy && <button type="button" onClick={onUndo}>Undo</button>}
            {s.days?.map((d) => <button key={d.day} type="button" onClick={() => talk.choose(d.day)}>{d.name}</button>)}
            {s.asks && <><button type="button" onClick={() => talk.allow(true, s.asks)}>Use the helper</button><button type="button" onClick={() => talk.allow(false, s.asks)}>No, plain requests only</button></>}
            {s.offer && <button type="button" onClick={() => void talk.understand(s.offer, { anyway: true })}>Keep it as a task</button>}
          </div>
        </>}
      </div>
      <div className="bar">
        {s.canListen && <button type="button" className="mic" aria-pressed={s.listening} onClick={() => (s.listening ? talk.pause() : talk.listen())}><i aria-hidden="true"><u /><u /><u /><u /><u /></i><span>{s.listening ? 'Listening' : 'Talk'}</span></button>}
        <input ref={box} type="text" autoComplete="off" enterKeyHint="send" aria-label="Say or type what you want" placeholder={s.listening ? 'or type it' : 'Say it however it comes out'} value={typed} onChange={(e) => setTyped(e.target.value)} />
        {typed.trim() ? <button type="submit">Send</button> : <button type="button" onClick={talk.close}>Close</button>}
      </div>
    </form>
  );
}
