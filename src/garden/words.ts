/**
 * Everyday words that point to a part of life, so a task can find its own way there.
 * A part with a name from here starts with its words. They're only a start: they show in
 * the sheet, and the person can change every one.
 */
export interface Pack { key: string; /** Names people give this part. */ names: string; words: string }

export const PACKS: readonly Pack[] = [
  { key: 'home', names: 'home, house, household, chores, apartment', words: 'house, home, laundry, dishes, trash, clean, vacuum, kitchen, garage, yard, plumber, groceries, grocery, dog, vet, cat, fridge, repair, fix the, tidy, mail the, package, dinner, cook, tap' },
  { key: 'work', names: 'work, job, career, business, office, clients, company', words: 'client, meeting, invoice, deck, proposal, report, email, website, deploy, boss, project, contract, pitch, slides, spreadsheet, work, presentation, deadline' },
  { key: 'family', names: 'family, kids, parents, children, marriage, dad, mom', words: 'mom, dad, mum, sister, brother, daughter, son, kid, birthday, friend, family, school, teacher, dinner with, lunch with, coffee with, gift, present' },
  { key: 'body', names: 'body, health, fitness, exercise, wellness, self care, work out, working out, workout, gym, running', words: 'dentist, doctor, gym, walk, run, sleep, meds, medicine, pharmacy, stretch, swim, shower, appointment, haircut, refill, exercise' },
  { key: 'money', names: 'money, finance, financial, cash, bills, budget, savings', words: 'bank, pay, bill, rent, tax, budget, refund, insurance, receipt, mortgage, cancel subscription, cancel the subscription, invoice' },
  { key: 'friends', names: 'friends, friendship, friendships, social, socializing, community, people, neighbors', words: 'friend, party, dinner with, lunch with, coffee with, drinks with, hang out, neighbor, invite, birthday, volunteer' },
  { key: 'music', names: 'music, band, piano, guitar, singing, choir', words: 'song, piano, guitar, drums, choir, sing, band, practice, rehearsal, gig, concert, playlist, record, lyrics' },
  { key: 'art', names: 'art, creativity, creative, creating, making, painting, photography, crafts', words: 'paint, draw, sketch, photo, sculpt, gallery, design, craft, knit, sew, camera, film, edit the video' },
  { key: 'writing', names: 'writing, book, words, blog', words: 'write, draft, chapter, essay, poem, journal, story, script, edit the, editor, novel' },
  { key: 'learning', names: 'learning, school, study, studying, education, college', words: 'learn, study, class, course, homework, essay, exam, lesson, tutor, library, practice, school, read the' },
  { key: 'faith', names: 'faith, spirit, church, religion, temple, mosque, prayer, god', words: 'pray, church, temple, mosque, synagogue, service, bible, quran, torah, meditate, meditation, sermon' },
  { key: 'garden', names: 'garden, gardening, plants, nature, outside, outdoors', words: 'garden, plant, water the, seeds, weed, prune, compost, soil, tree, mow, hike, trail, beach' },
  { key: 'pets', names: 'pets, pet, dog, cat, animals, horses', words: 'dog, cat, vet, puppy, kitten, leash, litter, groomer, flea, pet, kennel, walk the' },
  { key: 'travel', names: 'travel, trips, adventure, vacation', words: 'trip, flight, hotel, pack, passport, airport, itinerary, road trip, suitcase, visa, travel' },
  { key: 'wellbeing', names: 'well-being, wellbeing, mental well-being, mind, peace, rest, calm', words: 'rest, sleep, nap, walk, breathe, meditate, stretch, journal, gym, swim, doctor, dentist, therapy, day off' },
  { key: 'retirement', names: 'retirement, retiring, pension', words: 'retirement, retire, pension, 401k, ira' },
  { key: 'place', names: 'a bigger place, bigger place, new place, new house, new home, moving, house hunt', words: 'open house, listing, realtor, landlord, lease, deposit, showing, movers, moving boxes, mortgage, down payment, bigger place, new place' },
  { key: 'play', names: 'play, fun, games, hobbies, hobby, joy', words: 'game, movie, puzzle, play, fun, concert, skate, surf, fish, hobby, show' },
];

const plain = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[’']/g, '').replace(/\s+/g, ' ').trim();
export const listed = (words: string) => [...new Set(words.split(/[,\n]/).map(plain).filter(Boolean))].slice(0, 60);
const said = (words: readonly string[]) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s/g, '\\s+')).join('|')})(?:e?s)?(?![\\p{L}\\p{N}])`, 'u');

/** The words that start a part with this name, or null for a name nobody here has met. */
export function packFor(name: string): Pack | null {
  const here = plain(name);
  // The longest name that fits wins, so "Working out" isn't taken for work.
  return PACKS.flatMap((p) => listed(p.names).filter((n) => said([n]).test(here)).map((n) => ({ p, n: n.length }))).sort((a, b) => b.n - a.n)[0]?.p ?? null;
}

/** What a task has to say to be a maybe for this part. Its own name always counts. */
export function matcher(name: string, words: string): RegExp {
  return said([...new Set([plain(name), ...listed(words)])].filter(Boolean));
}
export const readWords = (text: string) => plain(text);

/* ---------- learning from what they tie ---------- */
const COMMON = new Set('about after again also been before book bring call check come done down email finish from give have into just last look make mark meet more need next order over plan send some start sure take talk tell text than that them then there they this tomorrow today tonight until update week weekend when with work write your month morning evening year'.split(' '));
/** Words that only ever turn up in one part's tasks. Two of them have to agree before a word counts. */
export function learnWords(tied: readonly { title: string; areas: readonly string[] }[]): Map<string, string> {
  const seen = new Map<string, { all: number; by: Map<string, number> }>();
  for (const { title, areas } of tied) for (const w of new Set(plain(title).match(/\p{L}{4,}/gu) ?? [])) {
    if (COMMON.has(w)) continue;
    const s = seen.get(w) ?? { all: 0, by: new Map<string, number>() };
    s.all++; for (const a of areas) s.by.set(a, (s.by.get(a) ?? 0) + 1);
    seen.set(w, s);
  }
  const out = new Map<string, string>();
  for (const [w, { all, by }] of seen) { const [top, tie] = [...by].sort((a, b) => b[1] - a[1]); if (top && top[1] >= 2 && top[1] / all >= 0.8 && !(tie && tie[1] === top[1])) out.set(w, top[0]); }
  return out;
}
export const learned = (text: string, from: ReadonlyMap<string, string>): string[] => [...new Set((plain(text).match(/\p{L}{4,}/gu) ?? []).flatMap((w) => from.get(w) ?? []))];
