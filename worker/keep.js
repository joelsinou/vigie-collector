// What the collector must not let go of (round N1): the words he follows, and the numbers of the stories he follows, watches or
// wrote a note on (never the note itself). Each device sends its own list; the collector reads them all together.
// Private KV user/keep.json: { devs: { <device>: { at, follows: [{ id, words, cc?, region?, topic?, folder? }], stories: [id] } } }
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>"]/g, '').trim().slice(0, n);
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const STORY = /^s_[\w-]{1,40}$/;
export const MAX_DEVS = 10, MAX_STORIES = 1000, MAX_FOLLOWS = 100;

export function cleanKeep(b) {
  const follows = [], stories = [...new Set((Array.isArray(b?.stories) ? b.stories : []).filter(x => typeof x === 'string' && STORY.test(x)))].slice(0, MAX_STORIES);
  for (const f of Array.isArray(b?.follows) ? b.follows : []) {
    if (!isObj(f) || follows.length >= MAX_FOLLOWS) continue;
    const o = { id: clean(f.id, 60), words: (Array.isArray(f.words) ? f.words : []).slice(0, 12).map(w => clean(w, 60)).filter(w => w.length >= 2) };
    if (/^[A-Z]{2}$/.test(f.cc)) o.cc = f.cc;
    for (const [k, n] of [['region', 20], ['topic', 20], ['folder', 40]]) if (f[k]) o[k] = clean(f[k], n);
    if (o.id && (o.words.length || o.cc || o.region || o.topic || o.folder)) follows.push(o);
  }
  return { follows, stories };
}
// one device's list put into the file; null when nothing changes (then nothing is written)
export function putKeep(file, dev, body, now = new Date()) {
  if (typeof dev !== 'string' || !/^[a-z0-9]{6,20}$/.test(dev)) return undefined;
  const devs = isObj(file) && isObj(file.devs) ? { ...file.devs } : {}, next = cleanKeep(body), was = devs[dev];
  if (was && JSON.stringify([was.follows, was.stories]) === JSON.stringify([next.follows, next.stories])) return null;
  devs[dev] = { at: now.toISOString(), ...next };
  return { devs: Object.fromEntries(Object.entries(devs).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, MAX_DEVS)) };
}
// all devices together, for the collector
export function readKeep(file) {
  const l = Object.values(isObj(file) && isObj(file.devs) ? file.devs : {}).map(cleanKeep), seen = new Set();
  return {
    follows: l.flatMap(x => x.follows).filter(f => { const k = JSON.stringify({ ...f, id: 0 }); if (seen.has(k)) return false; seen.add(k); return true; }),
    stories: new Set(l.flatMap(x => x.stories)),
  };
}
