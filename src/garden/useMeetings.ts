import { useCallback, useState } from 'react';
import type { Reading, Said } from './meeting';

/** What the person answered. The words of the meeting itself are never kept, only the lines found in them. */
export interface Item extends Said { answer?: 'yes' | 'no'; task?: string }
export interface Meeting { id: string; title: string; date: string; people: string[]; items: Item[] }

const KEY = 'mind-manual.garden.meetings', KEPT = 6;
const load = (): Meeting[] => { try { const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(saved) ? saved.filter((m) => m && Array.isArray(m.items) && Array.isArray(m.people)) : []; } catch { return []; } };
export const waitingIn = (m: Meeting | null | undefined) => m?.items.filter((i) => !i.answer) ?? [];

/** Meetings wait here, on this device, until every line has an answer. */
export function useMeetings() {
  const [meetings, setMeetings] = useState<Meeting[]>(load);
  const update = useCallback((edit: (all: Meeting[]) => Meeting[]) => setMeetings((all) => {
    const next = edit(all);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* They last until the page closes. */ }
    return next;
  }), []);
  const add = useCallback((r: Reading) => {
    const one: Meeting = { id: crypto.randomUUID(), title: r.title, date: r.date, people: r.people, items: r.items };
    // One with something still waiting is never pushed out by a newer one.
    update((all) => { const rest = [one, ...all]; return rest.filter((m, i) => i < KEPT || waitingIn(m).length); });
    return one.id;
  }, [update]);
  const change = useCallback((id: string, edit: (m: Meeting) => Meeting) => update((all) => all.map((m) => (m.id === id ? edit(m) : m))), [update]);
  const set = useCallback((id: string, item: string, part: Partial<Item>) => change(id, (m) => ({ ...m, items: m.items.map((i) => (i.id === item ? { ...i, ...part } : i)) })), [change]);
  /** Lines whose task was just undone go back to waiting. */
  const reopen = useCallback((tasks: string[]) => { if (tasks.length) update((all) => all.map((m) => ({ ...m, items: m.items.map((i) => (i.task && tasks.includes(i.task) ? { ...i, answer: undefined, task: undefined } : i)) }))); }, [update]);
  return { meetings, add, change, set, reopen, waiting: meetings.reduce((n, m) => n + waitingIn(m).length, 0) };
}
