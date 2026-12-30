import { useCallback, useEffect, useRef, useState } from 'react';
import type { Helper } from './helper';
import { hush, speak, type Ear, type EarTrouble, type MakeEar } from './speech';
import { addedHere, checkAnswer, helperPrompt, pickDay, severalHere, understandHere, type Plan, type Scene } from './talk';

/** People pause to think. This long without a word means they are done. */
const PAUSE = 1300;
const LONG = 14;
const NO_IDEA = 'I’m not sure what to do with that. Say it another way, or keep it as a task.';
const TROUBLE: Record<EarTrouble, string> = {
  blocked: 'The microphone is off for this page. Typing works the same way.',
  'no-microphone': 'I can’t find a microphone. Typing works the same way.',
  offline: 'Listening needs the internet here. Typing works without it.',
  other: 'I couldn’t hear just now. Try again, or type it.',
};

export interface TalkState {
  open: boolean; canListen: boolean; listening: boolean; busy: boolean;
  /** What is being heard right now. */
  live: string;
  said: string; answer: string; undo: boolean;
  /** Something nobody understood, kept so it can become a task. */
  offer: string | null;
  /** Waiting to hear whether the AI helper may read this. */
  asks: string | null;
  /** The days to choose between, when the words fit more than one. */
  days: { name: string; day: number }[] | null;
}
const QUIET: Omit<TalkState, 'canListen'> = { open: false, listening: false, busy: false, live: '', said: '', answer: '', undo: false, offer: null, asks: null, days: null };

interface Options {
  makeEar: MakeEar; helper: Helper | null; allowed: boolean | null; loud: boolean;
  scene: () => Scene;
  /** Carries a plan out and says what happened, or null when it closed the talk itself. */
  carry: (plan: Plan) => Promise<{ say: string; undo: boolean } | null>;
  onAllow: (yes: boolean) => void;
}

export function useTalk(options: Options) {
  const [state, setState] = useState<TalkState>({ ...QUIET, canListen: false });
  const latest = useRef(options), ear = useRef<Ear | null>(null), heard = useRef(''), wait = useRef<ReturnType<typeof setTimeout>>();
  const busy = useRef(false), open = useRef(false), next = useRef(''), stop = useRef<AbortController | null>(null), history = useRef<{ said: string; say: string }[]>([]), waiting = useRef<{ said: string; which: Plan['which'] } | null>(null);
  latest.current = options;
  const show = useCallback((part: Partial<TalkState>) => setState((s) => ({ ...s, ...part })), []);

  const close = useCallback(() => {
    open.current = false; busy.current = false; heard.current = ''; next.current = ''; waiting.current = null;
    clearTimeout(wait.current); stop.current?.abort(); ear.current?.stop(); hush();
    setState((s) => ({ ...QUIET, canListen: s.canListen }));
  }, []);

  const understand = useCallback(async (said: string, how: { helper?: boolean; anyway?: boolean; plan?: Plan } = {}) => {
    if (busy.current) { next.current = `${next.current} ${said}`.trim(); return; }
    const { helper, allowed, scene, carry, loud } = latest.current, c = scene();
    // Someone was just asked which day. This may be the answer, or something else entirely.
    const asked = waiting.current, day = asked && !how.anyway ? pickDay(said, asked.which, c.now) : null;
    waiting.current = null;
    if (day != null) how = { ...how, plan: asked.which.pick(day) };
    const long = said.split(/\s+/).length > LONG;
    const mayAsk = !!helper && (how.helper ?? allowed ?? true);
    busy.current = true;
    show({ said, answer: '', undo: false, offer: null, asks: null, days: null, live: '' });
    let plan = how.plan ?? (how.anyway ? addedHere(said, c.now, true) : mayAsk && long ? severalHere(said, c) : understandHere(said, c)), failed = false;
    if (!plan && !how.anyway && mayAsk) {
      const simple = long ? null : addedHere(said, c.now);
      if (simple) plan = simple;
      else if (allowed !== true && !how.helper) { busy.current = false; show({ asks: said, answer: helper.notice }); return; }
      else {
        const abort = stop.current = new AbortController(), late = setTimeout(() => abort.abort(), 30_000);
        show({ busy: true });
        try { plan = checkAnswer(await helper.ask(helperPrompt(said, c, history.current), abort.signal), scene()); } catch { failed = true; }
        clearTimeout(late);
        if (!open.current) { busy.current = false; return; }
      }
    }
    plan ??= understandHere(said, scene()) ?? addedHere(said, c.now);
    if (plan?.which) { waiting.current = { said, which: plan.which }; busy.current = false; show({ busy: false, answer: plan.which.ask, days: plan.which.days }); if (loud) { ear.current?.stop(); speak(plan.which.ask); } return; }
    if (!plan) show({ busy: false, offer: said, answer: failed ? 'The helper didn’t answer. Say it in smaller pieces, or keep it as a task.' : NO_IDEA });
    else {
      const result = await carry(plan);
      if (result) {
        history.current = [...history.current.slice(-5), { said, say: result.say }];
        show({ busy: false, answer: result.say, undo: result.undo });
        if (loud) { ear.current?.stop(); speak(result.say); }
      } else show({ busy: false });
    }
    busy.current = false;
    if (next.current && open.current) { const more = next.current; next.current = ''; void understand(more); }
  }, [show]);

  const flush = useCallback(() => {
    clearTimeout(wait.current);
    const words = heard.current.trim();
    heard.current = '';
    if (words) void understand(words); else show({ live: '' });
  }, [show, understand]);

  const { makeEar } = options;
  useEffect(() => {
    const made = makeEar({
      onWords(words, final) {
        if (!open.current) return;
        clearTimeout(wait.current);
        if (final) { heard.current = `${heard.current} ${words}`.trim(); show({ live: heard.current }); wait.current = setTimeout(flush, PAUSE); }
        else show({ live: `${heard.current} ${words}`.trim() });
      },
      onListening(listening, trouble) {
        show({ listening, ...(trouble && { answer: TROUBLE[trouble], said: '' }), ...(trouble === 'blocked' && { canListen: false }) });
        if (!listening && open.current) flush();
      },
    });
    ear.current = made;
    show({ canListen: !!made });
    return () => { clearTimeout(wait.current); made?.close(); stop.current?.abort(); hush(); };
  }, [makeEar, flush, show]);

  const listen = useCallback(() => { hush(); show({ said: '', answer: '', undo: false, offer: null, asks: null, days: null }); ear.current?.start(); }, [show]);
  const start = useCallback(() => { open.current = true; setState((s) => ({ ...QUIET, canListen: s.canListen, open: true })); ear.current?.start(); }, []);
  const pause = useCallback(() => ear.current?.stop(), []);
  const choose = useCallback((day: number) => { const asked = waiting.current; waiting.current = null; if (asked) void understand(asked.said, { plan: asked.which.pick(day) }); }, [understand]);
  const answer = useCallback((say: string, undo = false) => show({ answer: say, undo, offer: null, asks: null, days: null }), [show]);
  const allow = useCallback((yes: boolean, said: string) => { latest.current.onAllow(yes); if (yes) void understand(said, { helper: true }); else { const c = latest.current.scene(); const plan = understandHere(said, c) ?? addedHere(said, c.now); if (plan) void understand(said, { helper: false }); else show({ asks: null, offer: said, answer: NO_IDEA }); } }, [show, understand]);

  return { state, start, listen, pause, close, understand, answer, allow, choose };
}
export type Talk = ReturnType<typeof useTalk>;
