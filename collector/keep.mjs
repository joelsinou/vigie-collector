// Round N1: what stays although the ranking or the calendar would drop it. Follows below the cut of 120 stories, the last posts of
// outlets that publish little, and the files of stories he follows, watches or wrote a note on.
import { folNorm, storyText, followMatch, watchHit } from './alerts.mjs';

export const TOP = 120;      // stories ranked for Today
export const BROAD = 60;     // a follow of a whole country or region keeps its best-ranked 60 below the cut (France alone matches about 200 a day)
export const BELOW_MAX = 400; // and nothing can make the file grow without end
// stories below the cut that match a follow or a watched line, marked `below` (they show under what he follows, never in the ranked lists):
// 1 = by its words, topic, outlet folder or story number, all of them; 2 = by its country or region alone, stored without teasers (pack.mjs)
export function keepBelow(rest, { follows = [], stories = new Set(), watches = [], folders = new Map() }, max = BELOW_MAX) {
  const wide = follows.filter(f => f.cc || f.region).map(f => ({ f, n: 0 })), narrow = follows.filter(f => !f.cc && !f.region), got = new Map();
  for (const s of rest) { // best ranked first
    const text = storyText(s);
    if (stories.has(s.id) || narrow.some(f => followMatch(f, s, text, folders)) || watches.some(w => watchHit(w, s))) { got.set(s, 1); continue; }
    const m = wide.filter(w => followMatch(w.f, s, text, folders));
    if (m.some(w => w.n < BROAD)) { for (const w of m) w.n++; got.set(s, 2); }
  }
  const ones = [...got].filter(x => x[1] === 1), kept = new Map([...ones, ...[...got].filter(x => x[1] === 2)].slice(0, max));
  return rest.filter(s => kept.has(s)).map(s => ({ ...s, below: kept.get(s) }));
}

// An outlet with fewer than LITTLE articles in the last 48 hours keeps its last LAST posts: latest.json `quiet`, by outlet, newest first,
// [id, title, url, publishedAt, kind or 0, sectionId or 0, 1 when the feed gives no date]. They come from its feed and from what the last run
// held; a post keeps the time it was first given. The app reads them with unpackLatest (pack.mjs).
export const LITTLE = 10, LAST = 30, OLDEST = 365;
export function quietPosts(latest, feedItems, prevItems, pubIds, now) {
  const n = {}, have = new Set(), titles = new Set(), key = a => a.publisherId + '|' + folNorm(a.title);
  for (const a of latest) { n[a.publisherId] = (n[a.publisherId] || 0) + 1; have.add(a.id); titles.add(key(a)); }
  const by = {};
  for (const a of [...(prevItems || []), ...feedItems]) {
    const age = now.getTime() - new Date(a.publishedAt).getTime();
    if (a.signal || !pubIds.has(a.publisherId) || (n[a.publisherId] || 0) >= LITTLE || have.has(a.id) || titles.has(key(a)) || !(age >= 0 && age <= OLDEST * 864e5)) continue;
    have.add(a.id); titles.add(key(a));
    (by[a.publisherId] ||= []).push(a);
  }
  return Object.fromEntries(Object.entries(by).map(([id, l]) => [id, l.sort((x, y) => y.publishedAt.localeCompare(x.publishedAt)).slice(0, LAST - (n[id] || 0)).map(a => {
    const r = [a.id, a.title, a.url, a.publishedAt, a.kind && a.kind !== 'article' ? a.kind : 0, a.sectionId && a.sectionId !== id ? a.sectionId : 0, a.dateGuessed ? 1 : 0];
    while (!r[r.length - 1]) r.pop();
    return r;
  })]));
}

// Kept stories: a copy at kept/<id>.json, where the 30-day rule does not reach. Made at once, and again when the story has moved and gone
// quiet, so an active story does not cost two writes a run. state: { <id>: lastUpdate of the copy, or 'gone:<ISO>' when nothing was found }.
// own: files of stories outside the public lists (below the cut, or too small for story/): their only copy is this one, so it follows every change
export async function keepStories({ ids, state = {}, files, own = {}, index, load, now, max = 60 }) {
  const next = { ...(state || {}) }, write = {}, at = new Map(index.map(e => [e.id, e.lastUpdate])), todo = [];
  for (const id of ids) {
    if (own[id]) { if (next[id] !== own[id].lastUpdate) todo.push([id, own[id]]); continue; }
    const was = next[id], f = files[`story/${id}.json`];
    if (was?.startsWith('gone:') && !f && now.getTime() - new Date(was.slice(5)).getTime() < 864e5) continue; // looked for once a day
    if (f ? !was || was.startsWith('gone:') : !was || was.startsWith('gone:') || (at.has(id) && at.get(id) > was)) todo.push([id, f]);
  }
  await Promise.all(todo.slice(0, max).map(async ([id, f]) => {
    try {
      const s = f || await load(`story/${id}.json`) || await load(`kept/${id}.json`);
      if (!s) { next[id] = 'gone:' + now.toISOString(); return; }
      write[`kept/${id}.json`] = s; next[id] = s.lastUpdate;
    } catch { /* could not be read: tried again at the next run */ }
  }));
  // what could not be written is not remembered as copied
  return { write, state: (failed = []) => { const o = { ...next }; for (const k of failed) { const id = k.slice(5, -5); if (write[k]) { if (state?.[id]) o[id] = state[id]; else delete o[id]; } } return o; } };
}
