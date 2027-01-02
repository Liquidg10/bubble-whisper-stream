import { useSyncExternalStore } from 'react';
import { normalizeDomainId, STARTER_LIFE_DOMAINS } from '@/domain/lifeDomains';
import { COLOR_IDS, putInUse, START_PARTS, STARTS, type AreaId, type ColorId, type Part } from './areas';
import { packFor, readWords } from './words';

/**
 * The parts of life this person named, kept on this device.
 *
 * A part keeps its id for good, so renaming it or taking it out never unties a task.
 * One that was taken out is remembered, and naming it again brings its tasks back.
 */
export interface Parts { parts: readonly Part[]; gone: readonly Part[] }
export const FEWEST = 2, /** How many stand on their own round the middle. */ MOST = 12, /** How many fit inside one of them. */ INSIDE = 8, LONGEST = 20;
const EVERY = MOST * (INSIDE + 1);
export const START: Parts = { parts: START_PARTS, gone: [] };
const KEY = 'mind-manual.parts';

const tidy = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, LONGEST).trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase());
const same = (a: string, b: string) => readWords(a) === readWords(b);
export const tops = (parts: readonly Part[]) => parts.filter((p) => !p.in);
export const inside = (parts: readonly Part[], id: AreaId) => parts.filter((p) => p.in === id);
const freeColor = (parts: readonly Part[], like?: ColorId): ColorId => [like, ...COLOR_IDS].find((c) => c && !tops(parts).some((p) => p.color === c)) ?? COLOR_IDS[0];
const FULL = `${MOST} fit around the middle. Put this one inside another, or take one out first.`;
/** Why a part can't go there, or null when it can. */
const noRoom = ({ parts }: Parts, into: AreaId | null, n = 1): string | null => {
  if (!into) return tops(parts).length + n > MOST ? FULL : null;
  const to = parts.find((p) => p.id === into);
  return !to ? 'That one isn’t here anymore.' : to.in ? `${to.name} is already inside another one.` : inside(parts, into).length + n > INSIDE ? `${to.name} holds ${INSIDE}, and it’s full.` : null;
};

/* ---------- changing them ---------- */
export type Change = { ok: true; next: Parts; id: AreaId; say: string } | { ok: false; say: string };
const no = (say: string): Change => ({ ok: false, say });

/** Older views already save some parts under a name of their own, so a new one joins those. */
const AS: Record<string, string> = { friends: 'friends-community', friendship: 'friends-community', community: 'friends-community', learning: 'education', school: 'education', study: 'education' };
function idFor(name: string, { parts, gone }: Parts): AreaId {
  const key = normalizeDomainId(name), base = STARTER_LIFE_DOMAINS.find((d) => d.id === (AS[key] ?? key) || normalizeDomainId(d.label) === key)?.id ?? key;
  const taken = (id: string) => [...parts, ...gone, ...START_PARTS].some((p) => p.id === id) || Object.values(STARTS).some((s) => s.domainId === id || (s.also.includes(id) && id !== base));
  for (let n = 1; ; n++) { const id = n === 1 ? base : `${base}-${n}`; if (!taken(id) || n > 50) return id; }
}

export function addPart(now: Parts, raw: string, into: AreaId | null = null): Change {
  const name = tidy(raw);
  if (!/[\p{L}\p{N}]/u.test(name)) return no('What should it be called?');
  const had = now.parts.find((p) => same(p.name, name));
  if (had) return no(`You already have ${had.name}.`);
  const full = noRoom(now, into);
  if (full) return no(full);
  const back = now.gone.find((p) => same(p.name, name)) ?? START_PARTS.find((p) => same(p.name, name) && !now.parts.some((q) => q.id === p.id));
  // One that comes back goes where it was, if that's still there, and brings back what was put away with it.
  const home = into ?? (back?.in && !noRoom(now, back.in) ? back.in : null), along = back ? now.gone.filter((p) => p.in === back.id).slice(0, INSIDE) : [];
  const part: Part = { ...(back ?? { id: idFor(name, now), name, words: packFor(name)?.words ?? '' }), color: freeColor(now.parts, back?.color ?? 'plum'), in: home ?? undefined };
  return { ok: true, id: part.id, say: back ? `${part.name} is back, with everything tied to it.` : home ? `${part.name} is inside ${now.parts.find((p) => p.id === home).name}.` : `${part.name} is one of your parts of life.`, next: { parts: [...now.parts, part, ...along], gone: now.gone.filter((p) => p.id !== part.id && !along.includes(p)) } };
}
export function namePart(now: Parts, id: AreaId, raw: string): Change {
  const name = tidy(raw), was = now.parts.find((p) => p.id === id);
  if (!was) return no('That one isn’t here anymore.');
  if (!/[\p{L}\p{N}]/u.test(name)) return no('What should it be called?');
  if (now.parts.some((p) => p.id !== id && same(p.name, name))) return no(`You already have ${name}.`);
  // The words follow the name when it means something else, unless they chose the words themselves.
  const old = packFor(was.name), pack = packFor(name), words = was.words === (old?.words ?? '') && pack !== old ? pack?.words ?? '' : was.words;
  return { ok: true, id, say: `${was.name} is called ${name} now.`, next: { ...now, parts: now.parts.map((p) => (p.id === id ? { ...p, name, words } : p)) } };
}
export function takeOut(now: Parts, id: AreaId): Change {
  const was = now.parts.find((p) => p.id === id);
  if (!was) return no('That one isn’t here anymore.');
  if (!was.in && tops(now.parts).length <= FEWEST) return no('The atoms need two or more. Name another first.');
  const held = inside(now.parts, id), off = [was, ...held];
  return { ok: true, id, say: `${was.name}${held.length ? ` and ${held.length === 1 ? held[0].name : `the ${held.length} inside it`} are` : ' is'} put away. Anything tied to ${held.length ? 'them' : 'it'} stays tied.`, next: { parts: now.parts.filter((p) => !off.includes(p)), gone: [...off, ...now.gone.filter((p) => !off.some((o) => o.id === p.id || same(p.name, o.name)))].slice(0, EVERY) } };
}
/** Puts a part inside a bigger one, or on its own when `into` is null. What it holds comes along. */
export function movePart(now: Parts, id: AreaId, into: AreaId | null): Change {
  const was = now.parts.find((p) => p.id === id), to = now.parts.find((p) => p.id === into), held = inside(now.parts, id);
  if (!was) return no('That one isn’t here anymore.');
  if (id === into) return no('It can’t go inside itself.');
  if ((was.in ?? null) === into) return no(to ? `${was.name} is already inside ${to.name}.` : `${was.name} is already on its own.`);
  const full = noRoom(now, into, into ? 1 + held.length : 1);
  if (full) return no(full);
  if (into && !was.in && tops(now.parts).length <= FEWEST) return no('The atoms need two or more. Name another first.');
  const color = into ? was.color : freeColor(now.parts, was.color);
  return { ok: true, id, say: to ? `${was.name} is inside ${to.name} now.` : `${was.name} is on its own now.`, next: { ...now, parts: now.parts.map((p) => (p.id === id ? { ...p, in: into ?? undefined, color } : into && p.in === id ? { ...p, in: into } : p)) } };
}
export const colorPart = (now: Parts, id: AreaId, color: ColorId): Parts => {
  const was = now.parts.find((p) => p.id === id)?.color;
  return { ...now, parts: now.parts.map((p) => (p.id === id ? { ...p, color } : !p.in && p.color === color && was ? { ...p, color: was } : p)) };
};
export const wordPart = (now: Parts, id: AreaId, words: string): Parts => ({ ...now, parts: now.parts.map((p) => (p.id === id ? { ...p, words: words.slice(0, 600) } : p)) });
export const isStarting = (now: Parts) => now.parts.length === START_PARTS.length && START_PARTS.every((s, i) => { const p = now.parts[i]; return p.id === s.id && p.name === s.name && p.color === s.color && p.words === s.words && !p.in; });
/** Back to the five everyone begins with. Their own are remembered, so naming one again brings it back. */
export const startOver = (now: Parts): Parts => ({ parts: START_PARTS, gone: [...now.parts.filter((p) => !START_PARTS.some((s) => s.id === p.id)), ...now.gone.filter((p) => !START_PARTS.some((s) => s.id === p.id))].slice(0, EVERY) });

/* ---------- keeping them ---------- */
const isPart = (v: unknown): v is Part => {
  const p = v as Part;
  return !!p && typeof p === 'object' && typeof p.id === 'string' && !!p.id && typeof p.name === 'string' && !!p.name.trim() && typeof p.words === 'string' && COLOR_IDS.includes(p.color);
};
export function readParts(): Parts {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Parts> | null, seen = new Set<string>();
    const good = (list: unknown) => (Array.isArray(list) ? list.filter(isPart).filter((p) => !seen.has(p.id) && seen.add(p.id)) : []).map((p): Part => ({ id: p.id, name: p.name.trim().slice(0, LONGEST), color: p.color, words: p.words.slice(0, 600), ...(typeof p.in === 'string' && { in: p.in }) }));
    // Anything inside a part that isn't there, or that is itself inside one, stands on its own.
    const all = good(saved?.parts).slice(0, EVERY), own = new Set(tops(all).map((p) => p.id)), put = all.map((p) => (p.in && !own.has(p.in) ? { ...p, in: undefined } : p));
    const keep = new Set(tops(put).slice(0, MOST).map((p) => p.id)), parts = put.filter((p) => keep.has(p.in ?? p.id)), gone = good(saved?.gone).slice(0, EVERY);
    if (keep.size >= FEWEST) return { parts, gone };
  } catch { /* Unreadable parts are the same as none. */ }
  return START;
}

interface Kept { now: Parts; /** What undo would go back to, newest last. */ past: { was: Parts; at: number; words: string }[] }
let kept: Kept | null = null;
const ears = new Set<() => void>();
const here = (): Kept => { if (!kept) { kept = { now: readParts(), past: [] }; putInUse(kept.now.parts, kept.now.gone); } return kept; };
const settle = (next: Kept) => {
  kept = next; putInUse(next.now.parts, next.now.gone);
  ears.forEach((f) => f());
};
const save = (next: Kept) => { try { localStorage.setItem(KEY, JSON.stringify(next.now)); } catch { /* Private windows still get them for this visit. */ } settle(next); };

export const changeParts = (next: Parts, words: string) => { const { now, past } = here(); save({ now: next, past: [...past.slice(-19), { was: now, at: Date.now(), words }] }); };
/** Takes the last change back and says so, or null when there was none. */
export const undoParts = (): string | null => { const { past } = here(), last = past.at(-1); if (!last) return null; save({ now: last.was, past: past.slice(0, -1) }); return 'Put back.'; };
export const lastPartsChange = () => here().past.at(-1) ?? null;
/** Reads them again from this device, for tests and for another tab's changes. */
export const rereadParts = () => settle({ now: readParts(), past: [] });

const listen = (f: () => void) => {
  const other = (e: StorageEvent) => { if (e.key === KEY || e.key === null) rereadParts(); };
  ears.add(f); window.addEventListener('storage', other);
  return () => { ears.delete(f); window.removeEventListener('storage', other); };
};
export const useParts = (): Parts => useSyncExternalStore(listen, () => here().now);

/** Names worth offering: ones they had, ones their tasks already use, then a few everyday ones. */
export function ideasFor({ parts, gone }: Parts, used: readonly string[]): string[] {
  const all = [...gone.map((p) => p.name), ...START_PARTS.map((p) => p.name), ...used, 'Friends', 'Music', 'Learning', 'Faith', 'Garden', 'Art', 'Travel', 'Writing', 'Pets'];
  return all.filter((n, i) => n.length <= LONGEST && !parts.some((p) => same(p.name, n)) && all.findIndex((m) => same(m, n)) === i).slice(0, 8);
}
