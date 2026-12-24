// How headlines are compared to decide what is one story (fix 2026-12-05, milestone 2 check: an LA earthquake story had
// swallowed an Alaska earthquake and an Olympics-in-Los-Angeles rugby line).
// Rules:
// 1. An article joins a story only if it matches the story's CORE: each word counts by the share of the story's articles
//    that use it, so one odd member can never pull in its own neighbours (no chains).
// 2. A shared place alone never joins: at least one shared word must be an event or actor word (not a place, not a
//    headline verb like "hits", not a word used by many unrelated headlines today).
// 3. Numbers keep their decimals ("4.7" is not "7"; "5.0" is "5").
// Used by the collector (grouping, older stories, re-checking story files) and, wrapped, by the app (earlier coverage).
// No imports: the place words are given once with setPlaceWords().

const STOP = new Set(('the a an of to in on at for and or but is are was were be been with by from as that this it its after before over into out up down about says say said new news live video ' +
  'le la les un une des du de d l et ou mais est sont etait ete avec par pour sur sous dans au aux ce cette ces se sa son ses leur leurs qui que quoi dont apres avant selon plus pas ne il elle ils elles en y a ont fait direct').split(' '));
// headline verbs and fillers: they count a little, but never make two headlines one story
const WEAK = new Set(('hit hits hitting strike strikes struck shake shakes shaken shaking rattle rattles rattled rock rocks rocked jolt jolts jolted ' +
  'tell tells told report reports reported according amid could would will may might must should can more than most first last latest update updates ' +
  'watch photos pictures images footage moment moments year years day days week weeks month months time times people man woman men women ' +
  'what how why who when where here there now just still again back off get gets got make makes made take takes took set sets show shows ' +
  'touche frappe frappee secoue secouee images photos video videos annee annees jour jours semaine semaines mois fois personnes homme femme hommes femmes ' +
  'comment pourquoi quand encore deja tout tous toute toutes tres bien aussi entre contre chez vers sans doit peut faut veut va vont').split(' '));
// words that only say where: they count, but never alone
const GEO = new Set('area region regions city cities ville villes town state states province county district coast island islands near southern northern western eastern south north west east sud nord ouest est centre central capital capitale pays country countries world monde zone zones quartier'.split(' '));

// the outlet's name that Google News adds at the end ("… - Reuters", "… - AP News")
const TAIL = /\s+[-–—|]\s+(Reuters|AP News|AP|AFP|Bloomberg|BBC News|BBC|CNN|Al Jazeera|France 24|The Guardian|Euronews|Le Monde|franceinfo|RFI|DW|CNBC|NPR|The New York Times|Financial Times)\s*$/i;

let PLACE = new Set();
export function setPlaceWords(words) { PLACE = new Set([...words].map(w => fold1(w)).filter(w => w.length >= 3)); }
let COMMON = new Set();
// words and names used by many DIFFERENT stories in this run ("killed", "president", "Trump"): they count half and never
// make two headlines one story. Counted per story, so the words of one big story ("pilot", "jet") stay strong.
// groups: array of arrays of titles (a first grouping); [] clears.
export function setCommonWords(groups) {
  const df = new Map();
  for (const g of groups) { const seen = new Set(); for (const t of g) for (const [k] of tokenize(t)) seen.add(k); for (const k of seen) df.set(k, (df.get(k) || 0) + 1); }
  const cut = Math.max(5, groups.length * 0.04);
  COMMON = new Set([...df].filter(([, c]) => c >= cut).map(([k]) => k));
  return COMMON;
}

// lower case, no accents, plural folded ("earthquakes" = "earthquake", "attaques" = "attaque")
const fold1 = w => { const x = String(w).toLowerCase().normalize('NFD').replace(/\p{M}/gu, ''); return x.length > 4 && /[^s]s$/.test(x) && !/^\d/.test(x) ? x.slice(0, -1) : x; };
// map of word -> weight (names and real numbers 2, plain words 1, headline verbs 0.5)
export function tokenize(title) {
  let s = String(title || '').replace(/[’‘]/g, "'").replace(TAIL, '');
  s = s.replace(/(\d),(\d{3})(?!\d)/g, '$1$2').replace(/(\d)[.,](\d+)/g, (m, a, b) => (/^0+$/.test(b) ? a : a + 'p' + b)); // 1,000 → 1000; 4.7 / 4,7 → 4p7; 5.0 → 5
  const words = s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const map = new Map();
  words.forEach((w, i) => {
    const norm = fold1(w);
    const isNum = /^\d+(p\d+)?$/.test(norm);
    if (STOP.has(norm) || STOP.has(w.toLowerCase()) || (norm.length < 3 && !isNum)) return;
    const isName = i > 0 && /^\p{Lu}/u.test(w) && !/^\p{Lu}+$/u.test(w) || (i > 0 && /^\p{Lu}{2,}$/u.test(w));
    let weight = 1;
    if (isNum) weight = /^\d$/.test(norm) || /^(19|20)\d\d$/.test(norm) ? 1 : 2; // a lone digit or a year says little
    else if (WEAK.has(norm)) weight = 0.5;
    else if (isName) weight = 2;
    map.set(norm, Math.max(map.get(norm) || 0, weight));
  });
  return map;
}
// is this word about the event or its actors (not only where, not filler)?
const eventWord = (k, w) => w >= 1 && !PLACE.has(k) && !GEO.has(k) && !COMMON.has(k) && !WEAK.has(k);
const weightOf = (k, w) => (COMMON.has(k) ? w / 2 : w);

// pairwise, kept for old callers (videos, developments, photos)
export function similarity(a, b) {
  let shared = 0, sa = 0, sb = 0, event = 0;
  for (const [k, w] of a) sa += weightOf(k, w);
  for (const [k, w] of b) sb += weightOf(k, w);
  for (const [k, w] of a) if (b.has(k)) { const x = weightOf(k, Math.max(w, b.get(k))); shared += x; if (eventWord(k, Math.max(w, b.get(k)))) event += x; }
  const small = Math.min(sa, sb);
  return { shared, ratio: small ? shared / small : 0, event };
}
export const joins = ({ shared, ratio, event = 1 }) => shared >= 5 && ratio >= 0.5 && event >= 1;

// ---------- the core of a story ----------
export function newCore() { return { n: 0, df: new Map(), w: new Map() }; }
export function addToCore(core, toks) {
  core.n++;
  for (const [k, w] of toks) { core.df.set(k, (core.df.get(k) || 0) + 1); core.w.set(k, Math.max(core.w.get(k) || 0, w)); }
  return core;
}
// share of the story that uses a word, counted in full from 60% of its articles: a big story's main names count fully,
// a word only one member of ten uses counts for little
const shareOf = (core, d) => Math.min(1, d / (0.6 * core.n));
export function coreOf(titles) { const c = newCore(); for (const t of titles) addToCore(c, typeof t === 'string' ? tokenize(t) : t); return c; }
// how well a headline fits a story's core. shared: weight of the words in common, each scaled by the share of the story's
// articles that use it; event: the same for event and actor words only; ratio: shared against the smaller of the two.
export function coreMatch(core, toks) {
  if (!core.n) return { shared: 0, ratio: 0, event: 0 };
  let shared = 0, event = 0, mass = 0, coreMass = 0;
  for (const [k, w] of toks) {
    mass += weightOf(k, w);
    const d = core.df.get(k); if (!d) continue;
    const ww = Math.max(w, core.w.get(k)), x = weightOf(k, ww) * shareOf(core, d);
    shared += x; if (eventWord(k, ww)) event += x;
  }
  for (const [k, d] of core.df) { const c = shareOf(core, d); if (c >= 0.5) coreMass += weightOf(k, core.w.get(k)) * c; }
  const small = Math.min(mass, coreMass || mass);
  return { shared, event, ratio: small ? shared / small : 0, mass };
}
// joining a story (grouping, an older story taking a new cluster). More than one shared name (event 2.5 or more) are enough
// evidence even when the headlines are otherwise different (another language, a profile, an analysis).
export const coreJoins = m => m.shared >= 4 && m.event >= 1 && (m.ratio >= 0.45 || (m.event >= 2.5 && m.ratio >= 0.3));
// keeping an article already in a story's history: looser, so a long story whose headlines drift keeps its past;
// a headline too short to judge is kept
export const coreKeeps = m => m.mass < 3 || (m.shared >= 2.5 && m.event >= 0.4);

// Fix 2026-12-12 (AfD story taken over by "Netflix wins World Cup rights": "Far-Right … World War II" and "rights … World
// Cup" met on "right" and "World"): across days, two stories are one only when they share at least TWO different event or
// actor words, each used by a good part of both (`min`, share of the story's articles, counted as in coreMatch).
// a and b are cores (coreOf); a single headline is a core of one.
export function sharedEventTerms(a, b, min = 0.2) {
  if (!a.n || !b.n) return [];
  const out = [];
  for (const [k, d] of a.df) {
    const e = b.df.get(k); if (!e) continue;
    const w = Math.max(a.w.get(k), b.w.get(k));
    if (eventWord(k, w) && shareOf(a, d) >= min && shareOf(b, e) >= min) out.push(k);
  }
  return out;
}
export const sameAcrossDays = (a, b, min) => sharedEventTerms(a, b, min).length >= 2;
// a video (one title) and a story: two shared event words, or one shared name (weight 2) that runs through at least half
// of the story ("Eisenkot", "Ebola"); a name used by many stories today ("Trump") never counts
export function videoJoins(v, story) {
  const t = sharedEventTerms(v, story);
  return t.length >= 2 || t.some(k => Math.max(v.w.get(k), story.w.get(k)) >= 2 && shareOf(story, story.df.get(k)) >= 0.5);
}

// the headline that best stands for the story: the most of its words are the story's own words
export function coreFit(core, toks) {
  let s = 0, mass = 0;
  for (const [k, w] of toks) { const x = weightOf(k, w); mass += x; const d = core.df.get(k); if (d) s += x * shareOf(core, d); }
  return mass ? s / (mass + 2) : 0;
}

// the strongest event or actor words of a story (for a search that would otherwise be a place alone)
export function coreEventWords(core, n = 1) {
  return [...core.df].filter(([k]) => eventWord(k, core.w.get(k))).map(([k, d]) => [k, d * core.w.get(k)]).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => k);
}
export const isPlaceWord = k => PLACE.has(fold1(k)) || GEO.has(fold1(k));
