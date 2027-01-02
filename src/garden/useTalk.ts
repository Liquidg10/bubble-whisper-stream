import { useCallback, useEffect, useRef, useState } from 'react';
import type { Helper } from './helper';
import { hush, speak, type Ear, type EarTrouble, type MakeEar } from './speech';
import { addedHere, afterActing, checkAnswer, helperPrompt, peek, pickDay, severalHere, soonFor, understandHere, type Plan, type Scene } from './talk';

/** People pause to think. This long without a word means they are done. Everyday commands don't wait for it. */
const PAUSE = 1000;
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
  /** Takes the last change back, when the sentence turned out to mean something else. */
  takeBack: () => Promise<unknown>;
}

export function useTalk(options: Options) {
  const [state, setState] = useState<TalkState>({ ...QUIET, canListen: false });
  const latest = useRef(options), ear = useRef<Ear | null>(null), heard = useRef(''), wait = useRef<ReturnType<typeof setTimeout>>();
  const busy = useRef(false), open = useRef(false), next = useRef(''), stop = useRef<AbortController | null>(null), history = useRef<{ said: string; say: string }[]>([]), waiting = useRef<{ said: string; which: Plan['which'] } | null>(null);
  /** What was done before the sentence was over, so the rest of it isn't done twice. */
  const acted = useRef<{ text: string; scene: Scene; change: boolean } | null>(null), wants = useRef(false), spoke = useRef(false);
  latest.current = options;
  const show = useCallback((part: Partial<TalkState>) => setState((s) => ({ ...s, ...part })), []);

  const close = useCallback(() => {
    open.current = false; busy.current = false; wants.current = false; acted.current = null; heard.current = ''; next.current = ''; waiting.current = null;
    clearTimeout(wait.current); stop.current?.abort(); ear.current?.stop(); hush();
    setState((s) => ({ ...QUIET, canListen: s.canListen }));
  }, []);

  const understand = useCallback(async (said: string, how: { helper?: boolean; anyway?: boolean; plan?: Plan } = {}) => {
    if (busy.current) { next.current = `${next.current} ${said}`.trim(); return; }
    const { helper, allowed, scene, carry, loud } = latest.current, c = scene();
    const aloud = (words: string) => { if (!loud) return; ear.current?.stop(); speak(words, () => { if (open.current && wants.current) ear.current?.start(); }); };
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
    if (plan?.which) { waiting.current = { said, which: plan.which }; busy.current = false; show({ busy: false, answer: plan.which.ask, days: plan.which.days }); aloud(plan.which.ask); return; }
    if (!plan) show({ busy: false, offer: said, answer: failed ? 'The helper didn’t answer. Say it in smaller pieces, or keep it as a task.' : NO_IDEA });
    else {
      const result = await carry(plan);
      if (result) {
        history.current = [...history.current.slice(-5), { said, say: result.say }];
        show({ busy: false, answer: result.say, undo: result.undo });
        if (acted.current) acted.current.change = result.undo;
        aloud(result.say);
      } else show({ busy: false });
    }
    busy.current = false;
    if (next.current && open.current) { const more = next.current; next.current = ''; void understand(more); }
  }, [show]);

  const flush = useCallback(() => {
    clearTimeout(wait.current);
    const words = heard.current.trim();
    heard.current = ''; acted.current = null;
    if (words) void understand(words); else show({ live: '' });
  }, [show, understand]);
  /** Does what has been said so far, without waiting for the sentence to be over. */
  const actNow = useCallback((text: string, instead: boolean) => {
    const was = acted.current;
    acted.current = { text, scene: latest.current.scene(), change: false };
    void (async () => { if (instead && was?.change) await latest.current.takeBack(); await understand(text); })();
  }, [understand]);

  const { makeEar } = options;
  useEffect(() => {
    const made = makeEar({
      onWords(words, final) {
        if (!open.current) return;
        clearTimeout(wait.current); spoke.current = true;
        let full = `${heard.current} ${words}`.trim(), instead = false;
        const done = acted.current;
        if (done) {
          const then = afterActing(done.text, full, done.scene, latest.current.scene());
          if (then.how === 'same') { if (final) { heard.current = ''; acted.current = null; } return; }
          instead = then.how === 'instead';
          if (then.how === 'more' && final) { acted.current = null; full = then.said; }
          else if (then.how === 'more') {
            // What came first is done. The next part can be acted on too, once its words have settled.
            const more = then.said, soon = soonFor(more, latest.current.scene(), false);
            show({ live: more });
            if (soon != null) wait.current = setTimeout(() => { actNow(more, false); acted.current.text = full; }, soon);
            return;
          }
        }
        if (final) heard.current = full;
        show({ live: full });
        const soon = busy.current && !instead ? null : soonFor(full, done?.scene ?? latest.current.scene(), final);
        if (final && !instead) wait.current = setTimeout(flush, soon ?? PAUSE);
        else if (soon != null) wait.current = setTimeout(() => { actNow(full, instead); if (final) { heard.current = ''; acted.current = null; } }, soon);
      },
      onListening(listening, trouble) {
        // Browsers stop listening by themselves after a while. Someone who is still talking shouldn't have to press again.
        if (!listening && !trouble && open.current && wants.current && spoke.current && !latest.current.loud) { spoke.current = false; setTimeout(() => { if (open.current && wants.current) ear.current?.start(); }, 60); return; }
        show({ listening, ...(trouble && { answer: TROUBLE[trouble], said: '' }), ...(trouble === 'blocked' && { canListen: false }) });
        if (!listening && open.current) flush();
      },
    });
    ear.current = made;
    show({ canListen: !!made });
    return () => { clearTimeout(wait.current); made?.close(); stop.current?.abort(); hush(); };
  }, [makeEar, flush, show, actNow]);

  const listen = useCallback(() => { hush(); wants.current = true; spoke.current = false; show({ said: '', answer: '', undo: false, offer: null, asks: null, days: null }); ear.current?.start(); }, [show]);
  const start = useCallback((listening = true) => { open.current = true; wants.current = listening; spoke.current = false; setState((s) => ({ ...QUIET, canListen: s.canListen, open: true })); if (listening) ear.current?.start(); }, []);
  const pause = useCallback(() => { wants.current = false; ear.current?.stop(); }, []);
  const wouldDo = useCallback((typed: string) => peek(typed, latest.current.scene()), []);
  const choose = useCallback((day: number) => { const asked = waiting.current; waiting.current = null; if (asked) void understand(asked.said, { plan: asked.which.pick(day) }); }, [understand]);
  const answer = useCallback((say: string, undo = false) => show({ answer: say, undo, offer: null, asks: null, days: null }), [show]);
  const allow = useCallback((yes: boolean, said: string) => { latest.current.onAllow(yes); if (yes) void understand(said, { helper: true }); else { const c = latest.current.scene(); const plan = understandHere(said, c) ?? addedHere(said, c.now); if (plan) void understand(said, { helper: false }); else show({ asks: null, offer: said, answer: NO_IDEA }); } }, [show, understand]);

  return { state, start, listen, pause, close, understand, answer, allow, choose, wouldDo };
}
export type Talk = ReturnType<typeof useTalk>;
