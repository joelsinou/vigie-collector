// Round 10: which phone gets which alert. One alert per story ever, quiet hours in the phone's own time zone
// (held stories are summed up in one alert afterwards), a daily limit. State: private KV push/state.json.
import { createHash } from 'node:crypto';

export const subKey = endpoint => createHash('sha1').update(endpoint).digest('hex').slice(0, 16);
const KEEP = 14 * 864e5;
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const wordRe = w => { const n = norm(w); return n ? new RegExp(`(^| )${n}s?( |$)`) : null; };
const has = (words, text) => (words || []).some(w => { const re = wordRe(w); return re && re.test(text); });

export function localTime(now, tz) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now);
  const g = k => p.find(x => x.type === k).value;
  return { day: `${g('year')}-${g('month')}-${g('day')}`, hm: `${g('hour')}:${g('minute')}` };
}
export const isQuiet = (hm, { from, to }) => (from === to ? false : from < to ? hm >= from && hm < to : hm >= from || hm < to);

function muted(s, mutes = []) {
  const title = ' ' + norm(s.title) + ' ';
  if (mutes.some(m => m.type === 'keyword' && has([m.value], title))) return true;
  const off = new Set(mutes.filter(m => m.type === 'publisher').map(m => m.value));
  return off.size > 0 && s.articles.every(a => off.has(a.publisherId));
}

function bellFor(s, sub, folders) {
  const text = ' ' + norm([s.title, ...s.articles.map(a => a.title + ' ' + (a.summary || ''))].join(' . ')) + ' ';
  return (sub.bells || []).find(b => {
    if (!(s.lastUpdate > b.since)) return false; // only news since the bell was switched on
    if (b.type === 'story') return b.storyId === s.id;
    return (b.cc && (s.places || []).includes(b.cc)) || (b.region && (s.regions || []).includes(b.region)) || (b.topic && (s.topics || []).includes(b.topic))
      || (b.folder && s.articles.some(a => folders.get(a.publisherId) === b.folder)) || has(b.words, text);
  });
}

// the same story, even when the collector regrouped it under another id, or its twin in the other language
const alreadySent = (s, sent, twins) => !!sent[s.id] || (twins.get(s.id) || []).some(id => sent[id]) || Object.values(sent).some(e => (e.arts || []).some(a => s.articles.some(x => x.id === a)));
const entry = (s, now) => ({ at: now.toISOString(), arts: s.articles.slice(0, 6).map(a => a.id) });

const TXT = {
  en: { breaking: 'Breaking', night: n => (n === 1 ? 'While alerts were quiet: 1 story' : `While alerts were quiet: ${n} stories`) },
  fr: { breaking: 'Alerte', night: n => (n === 1 ? 'Pendant le silence : 1 sujet' : `Pendant le silence : ${n} sujets`) },
};

// -> {sends:[{key, sub, message, marks, summary}], state} where state already holds what needs no sending
export function planAlerts({ stories, subs = [], state = {}, publishers = [], aiMerges = [], now = new Date() }) {
  const folders = new Map(publishers.map(p => [p.id, p.folder]));
  const twins = new Map();
  for (const { a, b } of aiMerges) { twins.set(a, [...(twins.get(a) || []), b]); twins.set(b, [...(twins.get(b) || []), a]); }
  const next = {}, sends = [];
  for (const sub of subs) {
    const key = subKey(sub.endpoint), old = state[key] || {};
    if (old.dead) { next[key] = old; continue; }
    const { day, hm } = localTime(now, sub.tz);
    const sent = Object.fromEntries(Object.entries(old.sent || {}).filter(([, e]) => now - new Date(e.at) < KEEP));
    const st = next[key] = { sent, day, n: old.day === day ? old.n || 0 : 0, held: old.held || [] };
    const found = [];
    for (const s of stories) {
      if (muted(s, sub.mutes)) continue;
      const breaking = s.tier === 'breaking' && (s.breakingAt || s.firstSeen) > sub.since;
      const bell = sub.level === 'follows' ? bellFor(s, sub, folders) : null;
      if (!breaking && !bell) continue;
      if (alreadySent(s, sent, twins) || found.some(f => (twins.get(s.id) || []).includes(f.s.id))) continue;
      found.push({ s, breaking, label: breaking ? TXT[sub.lang].breaking : bell.label });
    }
    found.sort((a, b) => (b.breaking - a.breaking) || (b.s.score - a.s.score));
    if (isQuiet(hm, sub.quiet)) {
      for (const f of found) { sent[f.s.id] = entry(f.s, now); st.held.push({ id: f.s.id, title: f.s.title, score: f.s.score }); }
      st.held = st.held.sort((a, b) => b.score - a.score).slice(0, 12);
      continue;
    }
    let room = sub.cap - st.n;
    if (st.held.length) {
      if (room > 0) {
        const top = st.held.slice(0, 3);
        sends.push({ key, sub, summary: true, marks: {}, message: { type: 'summary', id: top.length === 1 ? top[0].id : null, title: TXT[sub.lang].night(st.held.length), body: top.map(x => x.title).join('\n') } });
        room--;
      } else st.held = [];
    }
    for (const f of found) {
      if (room > 0) { sends.push({ key, sub, marks: { [f.s.id]: entry(f.s, now) }, message: { type: 'story', id: f.s.id, title: f.label, body: f.s.title } }); room--; }
      else sent[f.s.id] = entry(f.s, now); // over today's limit: never sent late
    }
  }
  return { sends, state: next };
}

// Sends what was planned and records it. A send that fails for a passing reason is tried again at the next run.
export async function sendAlerts(plan, send, deadline = Infinity) {
  let ok = 0, failed = 0;
  await Promise.all(plan.sends.map(async x => {
    if (Date.now() > deadline) { failed++; return; }
    const r = await send(x.sub, x.message), st = plan.state[x.key];
    if (r.gone) { st.dead = true; return; }
    if (!r.ok) { failed++; return; }
    ok++; st.n++; Object.assign(st.sent, x.marks);
    if (x.summary) st.held = [];
  }));
  return { ok, failed };
}

// when a story first became breaking (kept for as long as the story lives): alerts and Today's red line use it
export function markBreaking(stories, previous, now) {
  const prev = new Map((previous?.stories || []).map(s => [s.id, s]));
  for (const s of stories) {
    const p = prev.get(s.id), at = p && (p.breakingAt || (p.tier === 'breaking' ? p.firstSeen : null));
    if (at) s.breakingAt = at; else if (s.tier === 'breaking') s.breakingAt = now.toISOString();
  }
  return stories;
}
