// Vigie collector: fetch feeds, group into stories, write JSON to Cloudflare R2 (see store.mjs; or ./collector/out when no token).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gnQuery, gnUrl, parseGn, dropOwn, cleanFollows, normTitle } from '../worker/gnews.js';
import { parseGoogleTrends, parseWikiTop, buildTrending, DEFAULT_GEOS, cleanGeos } from './trends.mjs';
import { aiRun, attach, AI, aiLog } from './ai.mjs';
import { packToday, packLow, unpackToday, packBytes, unpackLatest } from './pack.mjs';
import { readKeep } from '../worker/keep.js';
import { TOP, keepBelow, quietPosts, keepStories } from './keep.mjs';
import { planWrites } from './writes.mjs';
import { cloudStore, localStore, putMany } from './store.mjs';
import { planAlerts, sendAlerts, markBreaking } from './alerts.mjs';
import { sendPush } from '../worker/push.js';
import { buildOpenTv } from './tvopen.mjs';
import { checkSiteChannels } from './sitech.mjs';
import { readVideos } from './videos.mjs';
import { parseFeed, parseGdacs, parseUsgs, filterArticles, makeStories, keepFirstSeen, newestDated, noOutletTail, updateArchive, adoptOlder, confirmHistory, withHistory, recheckStoryFile, splitOff, BODIES, pickLatest, needsGoogle, askTwice, hourCounts, dayCounts } from './lib.mjs';

import { RUN_ON, quietLog, tooSoon, ranBy, clock } from './where.mjs';

const say = quietLog(RUN_ON); // on GitHub the log is public: only plain counts and starter outlets are printed
const here = path.dirname(fileURLToPath(import.meta.url));
const T0 = Date.now();
const now = new Date();
const time = clock(T0); // when each step must stop; the AI step has time of its own and moves the later ones
const laps = []; let lapAt = T0;
const lap = name => { const t = Date.now(); laps.push(`${name} ${((t - lapAt) / 1000).toFixed(1)}`); lapAt = t; }; // seconds per step, printed at the end
const UA = 'Mozilla/5.0 (compatible; VigieBot/1.0)';

const { CLOUDFLARE_API_TOKEN: TOKEN, CLOUDFLARE_ACCOUNT_ID: ACCT, KV_NAMESPACE_ID: NS, R2_BUCKET: BUCKET } = process.env;
const store = TOKEN && ACCT && NS && BUCKET ? cloudStore({ token: TOKEN, account: ACCT, kvId: NS, bucket: BUCKET }) : localStore(path.join(here, 'out'));
const load = (key, opts) => store.get(key, opts);
// a backup start (GitHub's own schedule, the PC timer) does nothing when another collection ran a moment ago
if (Number(process.env.MIN_AGE_MIN) && tooSoon((await load('health.json'))?.checkedAt, now, Number(process.env.MIN_AGE_MIN))) { console.log('skipped: the last collection is recent enough'); process.exit(0); }

async function fetchText(url, ms = 10000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': UA, accept: 'application/rss+xml, application/xml, text/xml, */*' }, redirect: 'follow' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return await r.text();
}

const cfg = JSON.parse(fs.readFileSync(path.join(here, 'sources.json'), 'utf8'));
let userSources = (await load('user/sources.json')) || [];
const overrides = (await load('user/overrides.json')) || { hidden: [], trust: {} };
const hiddenIds = new Set(overrides.hidden || []);
const allPubs = [...cfg.publishers, ...userSources.map(u => ({ ...u, feed: u.feedUrl, paywall: 'free', addedByUser: true }))].map(p => ((overrides.trust || {})[p.id] ? { ...p, trust: overrides.trust[p.id] } : p));
const hiddenPubs = allPubs.filter(p => hiddenIds.has(p.id));
const pubs = allPubs.filter(p => !hiddenIds.has(p.id)); // hidden outlets are not read at all
// started first and waited for below: its pauses between tries then cost no time
const videosRun = load('state/videos.json', { old: false }).catch(() => null).then(before => readVideos(pubs, { get: u => fetchText(u, 6000), before, now, fresh: v => filterArticles(v, now) }));

lap('settings');
const health = {};
let articles = [];
// a publisher is one or more feeds ("sections"); health is kept per publisher, naming failing sections
const jobs = pubs.flatMap(p => (p.sections && p.sections.length ? p.sections : [{ id: p.id, name: p.name, feed: p.feed, opinion: p.opinion }]).map(sec => ({ p, sec })));
// about 24 feeds at a time (asking ~130 at once made many time out on GitHub's runners)
const queue = jobs.slice();
await Promise.all(Array.from({ length: 24 }, async () => { for (let job; (job = queue.shift()); ) await readJob(job); }));
lap('feeds');
async function readJob({ p, sec }) {
  const h = health[p.id] || (health[p.id] = { ok: false, lastOk: null, lastError: '', items: 0, sections: {} });
  try {
    let xml;
    try { xml = await fetchText(sec.feed); } catch (e) { if (/HTTP (4\d\d)/.test(String(e.message))) throw e; xml = await fetchText(sec.feed, 12000); } // one retry for timeouts / network errors
    const items = parseFeed(xml, { ...p, sectionId: sec.id, opinion: sec.opinion }, now, { strict: true });
    h.ok = true; h.lastOk = now.toISOString(); h.items += items.length; h.sections[sec.id] = { ok: true, items: items.length };
    const top = newestDated(items); if (top && (!h.newest || top > new Date(h.newest).getTime())) h.newest = new Date(top).toISOString();
    articles.push(...items);
  } catch (e) {
    const msg = String(e.message || e).slice(0, 120);
    h.sections[sec.id] = { ok: false, error: msg };
    if (!h.ok) h.lastError = msg;
  }
}
const prevHealth = await load('health.json');
const runs = [...(prevHealth?.runs || []), now.toISOString()].filter(t => now.getTime() - new Date(t).getTime() <= 48 * 3600e3);
for (const [id, h] of Object.entries(health)) {
  const pv = prevHealth?.feeds?.[id] || {};
  if (!h.ok) h.lastOk = pv.lastOk || null;
  h.lastItemsAt = h.items ? now.toISOString() : (pv.lastItemsAt || null);
  h.ownAt = h.items ? now.toISOString() : (pv.ownAt || null); // when its own feed last gave items
}
// card 5: an outlet whose feed has failed for 2 days (refused, gone) is read through a Google News feed limited to its site; the original is tried every run and wins again as soon as it answers
const viaGoogle = pubs.slice(), signals = cfg.signals.slice(); // a few at a time, so one slow answer does not hold the rest
async function readGoogle(p) {
  const h = health[p.id]; if (!h) return;
  const pv = prevHealth?.feeds?.[p.id] || {};
  if (!h.ok) h.failSince = pv.failSince || now.toISOString();
  if (!needsGoogle(p, h, now)) return;
  const l = p.lang === 'fr' ? 'fr' : 'en', g = l === 'fr' ? 'FR' : 'US';
  try {
    const xml = await askTwice(fetchText, `https://news.google.com/rss/search?q=site:${p.domain}&hl=${l}&gl=${g}&ceid=${g}:${l}`);
    const items = parseFeed(xml, { ...p, sectionId: p.id }, now);
    for (const a of items) a.title = noOutletTail(a.title);
    if (h.ok && h.items && newestDated(items) <= new Date(h.newest).getTime()) return; // the outlet itself is quiet, not only its feed
    if (!items.length) h.googleError = 'no articles';
    if (items.length) { h.ok = true; h.via = 'google'; h.lastOk = now.toISOString(); h.items = items.length; h.lastItemsAt = now.toISOString(); articles.push(...items); }
  } catch (e) { h.googleError = String(e.message || e).slice(0, 120); } // kept in health.json: why the other way failed too
}
async function readSignal(s) {
  try {
    const body = await fetchText(s.url);
    const items = s.id === 'gdacs' ? parseGdacs(body, now) : parseUsgs(body, now);
    articles.push(...items);
    health[s.id] = { ok: true, lastOk: now.toISOString(), lastError: '', items: items.length };
  } catch (e) { health[s.id] = { ok: false, lastOk: null, lastError: String(e.message || e).slice(0, 120), items: 0 }; }
}
await Promise.all([...Array.from({ length: 4 }, async () => { for (let p; (p = viaGoogle.shift()); ) await readGoogle(p); }), ...signals.map(readSignal)]);
lap('google and signals');

const firstSeen = keepFirstSeen(articles, await load('state/undated.json', { old: false }), now);
const fromFeeds = articles; // also what is older than 48 hours: the last posts of outlets that publish little
articles = filterArticles(articles, now);

// round N1: what he follows, watches or wrote a note on, sent by his devices. Not readable = nothing kept beyond the usual this time, nothing lost
const quietly = async (key, d) => { try { return (await load(key)) || d; } catch { return d; } };
const keep = readKeep(await quietly('user/keep.json', null)), pushSubs = await quietly('push/subs.json', []);

// round 5: for each follow he allowed to look beyond his sources, search Google News (EN and FR), drop what his own sources already have, keep the 15 latest
const MAX_FOLLOWS = 40;
async function outsideRun() {
  const all = cleanFollows(await load('user/follows.json'));
  const list = all.slice(0, MAX_FOLLOWS);
  const ownDomains = new Set(allPubs.map(p => String(p.domain || '').replace(/^www\./, '')).filter(Boolean));
  const ownTitles = new Set(articles.map(a => normTitle(a.title)));
  const byFollow = {}; let failed = 0, done = 0;
  const jobs = list.flatMap(f => f.langs.map(l => ({ f, l })));
  const got = {};
  let i = 0;
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (i < jobs.length) {
      const { f, l } = jobs[i++];
      if (Date.now() - T0 > 40000) { failed++; continue; } // never let this step push the run past its minute
      try { (got[f.id] ||= []).push(...parseGn(await fetchText(gnUrl(gnQuery(f.words), l), 6000), l)); done++; } catch { failed++; }
    }
  }));
  for (const f of list) byFollow[f.id] = dropOwn(got[f.id] || [], ownDomains, ownTitles).slice(0, 15).map(x => ({ id: 'o_' + Buffer.from(x.url).toString('base64').replace(/[^a-z0-9]/gi, '').slice(-14), ...x }));
  say(`outside: ${list.length} follows (${all.length - list.length} not searched), ${done} searches ok, ${failed} failed`);
  return { generatedAt: now.toISOString(), checked: list.map(f => f.id), notChecked: all.slice(MAX_FOLLOWS).map(f => f.id), byFollow };
}
let outside = null;
try { outside = await outsideRun(); } catch (e) { say('outside failed:', String(e.message || e).slice(0, 100)); }
lap('follows');
const previous = unpackToday(await load('today.json')), prevLow = unpackToday(await quietly('state/below.json', null));
if (previous && prevLow) { const have = new Set(previous.stories.map(s => s.id)); previous.stories.push(...prevLow.stories.filter(s => !have.has(s.id))); } // so a story keeps its number below the cut too
// round 11 part B: each outlet's own YouTube channel feed; a video only joins a story that already exists
const { videos, health: ytHealth, state: videoState } = await videosRun;
lap('videos');
let stories = makeStories(articles, pubs, now, previous, videos);
ytHealth.attached = stories.reduce((n, s) => n + s.articles.filter(a => a.kind === 'video').length, 0);
say(`videos: ${ytHealth.ok}/${ytHealth.checked} channels answered, ${ytHealth.kept} kept from before, ${ytHealth.videos} videos, ${ytHealth.attached} joined a story`);
const cut = stories.slice(TOP);
stories = stories.slice(0, TOP);

// round 4: older stories keep their id, developments are remembered, stories with 3+ outlets get a file of their own
const storyIndex = (await load('story/index.json')) || [];
adoptOlder(stories, storyIndex, now);
{ // below the cut: what matches a follow or a watched line stays, and a story he follows still gets its new articles
  const have = new Set(stories.map(s => s.id));
  adoptOlder(cut, storyIndex.filter(e => keep.stories.has(e.id) && !have.has(e.id)), now);
  const words = cleanFollows(await quietly('user/follows.json', [])).filter(f => !keep.follows.some(k => k.id === f.id));
  const below = keepBelow(cut.filter(s => !have.has(s.id)), { follows: [...keep.follows, ...words], stories: keep.stories, watches: pushSubs.flatMap(s => (s.level === 'follows' && s.watch) || []), folders: new Map(pubs.map(p => [p.id, p.folder])) });
  say(`below the cut: ${cut.length} stories, ${below.length} kept for his follows`);
  stories.push(...below);
}
markBreaking(stories, previous, now);
const pubMap = new Map(pubs.map(p => [p.id, p]));
const prevById = new Map((previous?.stories || []).map(s => [s.id, s]));
const listed = new Set(storyIndex.map(e => e.id)), known = new Set([...listed, ...keep.stories]);
lap('grouping');
const prevFull = new Map();
const unread = new Set(); // a story file that could not be read is not written this time, or its history would be lost
const toRead = stories.filter(s => known.has(s.id)).map(s => s.id);
await Promise.all(Array.from({ length: 24 }, async () => {
  for (let id; (id = toRead.shift()); ) try { const [f, k] = await Promise.all([load(`story/${id}.json`), keep.stories.has(id) ? load(`kept/${id}.json`) : null]), l = f && k ? (k.lastUpdate > f.lastUpdate ? k : f) : f || k; if (l) prevFull.set(id, l); } catch { unread.add(id); }
}));
lap('history');
// fix 2026-12-12: this run's articles must be the same story as the history they inherit (two event words in common),
// else they get their own id and the older story gets back its own lines and title
const restored = confirmHistory(stories, id => (unread.has(id) ? null : prevFull.get(id) || prevById.get(id) || null), pubMap, new Set([...known, ...stories.map(s => s.id)]));
for (const r of restored) prevFull.delete(r.oldId);
const storyFiles = {}, ownFiles = {}; // ownFiles: a story he follows that no public list may show (below the cut, or under 3 outlets); it goes to kept/ only
const droppedNow = [], dropBy = new Map(); // fix 2026-12-05: what earlier runs glued to a story by mistake (story id → article ids)
const noteDrop = (id, arts) => { if (!arts.length) return; droppedNow.push(...arts); const set = dropBy.get(id) || new Set(); for (const a of arts) set.add(a.id); dropBy.set(id, set); };
stories = stories.map(s => {
  const { story, full, dropped } = withHistory(s, prevFull.get(s.id) || prevById.get(s.id) || null, pubMap);
  if (!story.below && (story.publisherCount >= 3 || listed.has(story.id))) storyFiles[`story/${story.id}.json`] = full;
  else if (keep.stories.has(story.id) && !unread.has(story.id)) { const { below, ...file } = full; ownFiles[story.id] = file; }
  if (!story.below) noteDrop(story.id, dropped);
  return story;
});
const ranked = stories.filter(s => !s.below), low = stories.filter(s => s.below); // what is public, and what only he may read
const nowIds = new Set(stories.map(s => s.id));
const RESTORED = new Map();
for (const r of restored) if (!nowIds.has(r.oldId)) { storyFiles[`story/${r.oldId}.json`] = r.file; RESTORED.set(r.oldId, r); }
// fix 2026-12-05: older story files (not in this run) are re-checked with the new rules, RECHECK a run, until all are done
// (marked g: 3 in the index since the 2026-12-12 rules); a changed title also changes in the archive months
const RECHECK = 25, retitled = new Map();
for (const [id, r] of RESTORED) { retitled.set(id, r.file.title); const keep = new Set(r.file.articles.map(a => a.id)); const out = new Set(stories.flatMap(s => s.articles.map(a => a.id)).filter(x => !keep.has(x))); if (out.size) dropBy.set(id, out); }
if (restored.length) say(`grouping: ${restored.length} stories given back their own history (${restored.map(r => r.oldId).join(', ')})`);
const toCheck = storyIndex.filter(e => !nowIds.has(e.id) && e.g !== 3 && now.getTime() - new Date(e.lastUpdate).getTime() <= 14 * 864e5).slice(0, RECHECK);
await Promise.all(toCheck.map(async e => {
  try {
    const f = await load(`story/${e.id}.json`); e.g = 3;
    const r = f && recheckStoryFile(f, pubMap);
    if (!r) return;
    storyFiles[`story/${e.id}.json`] = r.file; noteDrop(e.id, r.dropped);
    if (r.file.title !== e.title) retitled.set(e.id, r.file.title);
    e.title = r.file.title; e.lastUpdate = r.file.lastUpdate;
  } catch { /* tried again at the next run */ }
}));
lap('re-check');
const inRun = new Set(stories.flatMap(s => s.articles.map(a => a.id)));
const taken = new Set([...nowIds, ...storyIndex.map(e => e.id)]);
const split = splitOff([...new Map(droppedNow.filter(a => !inRun.has(a.id)).map(a => [a.id, a])).values()], pubMap, now, taken, [...stories.map(s => s.title), ...storyIndex.map(e => e.title)]);
for (const f of split) storyFiles[`story/${f.id}.json`] = f;
if (droppedNow.length || toCheck.length) say(`grouping re-check: ${toCheck.length} older files checked, ${retitled.size} new titles, ${droppedNow.length} articles taken out, ${split.length} split into stories of their own`);
const checkedIds = new Set(toCheck.filter(e => e.g === 3).map(e => e.id));
const newIndex = [
  ...Object.values(storyFiles).map(f => ({ id: f.id, title: f.title, lastUpdate: f.lastUpdate, g: 3 })),
  ...storyIndex.filter(e => !storyFiles[`story/${e.id}.json`] && now.getTime() - new Date(e.lastUpdate).getTime() <= 14 * 864e5).map(e => (checkedIds.has(e.id) ? { ...e, g: 3 } : e)),
];

// round 6: Trending now (Wikipedia's most-read pages, Google's daily trends); a source that does not answer is skipped
async function trendingRun() {
  const geos = cleanGeos((await load('user/trends.json'))?.geos) || DEFAULT_GEOS, failed = [];
  const ask = async (label, fn) => { try { return await fn(); } catch { failed.push(label); return []; } };
  const wiki = l => ask('wikipedia-' + l, async () => { // yesterday's list, or the day before when it is not out yet
    for (const back of [1, 2]) {
      const d = new Date(now.getTime() - back * 864e5).toISOString().slice(0, 10).replace(/-/g, '/');
      try { return parseWikiTop(await fetchText(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${l}.wikipedia/all-access/${d}`, 6000), l); } catch (e) { if (back === 2) throw e; }
    }
  });
  const lists = await Promise.all([wiki('en'), wiki('fr'), ...geos.map(g => ask(g, async () => parseGoogleTrends(await fetchText(`https://trends.google.com/trending/rss?geo=${g}`, 6000), g)))]);
  return { generatedAt: now.toISOString(), geos, failed, items: buildTrending(lists, ranked) };
}
let trending = null;
try { trending = await trendingRun(); say(`trending: ${trending.items.length} items, failed: ${trending.failed.join(', ') || 'none'}`); } catch (e) { say('trending failed:', String(e.message || e).slice(0, 100)); }
lap('trending');

const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Europe/Paris' }).format(now));
const edition = hour === 6 ? 'am' : hour === 19 ? 'pm' : 'rolling';
const today = { schema: 1, generatedAt: now.toISOString(), edition, stories: ranked.map(s => ({ ...s, developments: s.developments.length < 2 ? [] : s.developments.map(d => (s.articles.some(a => a.id === d.articleId) ? { at: d.at, text: d.text, articleId: d.articleId, publisherId: d.publisherId } : d)) })) };

const month = now.toISOString().slice(0, 7);
const prevArchive = await load(`archive/${month}.json`);
const archive = updateArchive(prevArchive, ranked, month, now);
// fix 2026-12-05: titles chosen again and articles taken out by the re-check, also in last month's archive
const fixArchive = a => { let n = 0; for (const s of a?.stories || []) { const t = retitled.get(s.id); if (t && s.title !== t) { s.title = t; n++; } const out = dropBy.get(s.id); if (!out) continue; const k = (s.topArticles || []).filter(x => !out.has(x.id)); if (k.length !== (s.topArticles || []).length) { s.topArticles = k; n++; } } return n; };
fixArchive(archive);
const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
let lastArchive = null;
if (retitled.size || dropBy.size) { try { const a = await load(`archive/${lastMonth}.json`); if (a && fixArchive(a)) lastArchive = a; } catch { /* next time */ } }
const prevIndex = await load('archive/index.json');
const months = [...new Set([...(prevIndex?.months || []), month])].sort();
const index = { months, startedAt: prevIndex?.startedAt || now.toISOString(), updatedAt: now.toISOString() };

const publishers = pubs.map(p => ({ id: p.id, name: p.name, domain: p.domain, country: p.country, lang: p.lang, folder: p.folder, folderName: p.folderName, trust: p.trust, paywall: p.paywall, site: 'https://' + p.domain, youtube: p.youtube || null, addedByUser: !!p.addedByUser, sections: p.sections && p.sections.length ? p.sections.map(x => ({ id: x.id, name: x.name })) : [{ id: p.id, name: p.name }] }));
for (const p of hiddenPubs) publishers.push({ id: p.id, name: p.name, domain: p.domain, country: p.country, lang: p.lang, folder: p.folder, folderName: p.folderName, trust: p.trust, paywall: p.paywall || 'free', site: 'https://' + p.domain, youtube: null, addedByUser: !!p.addedByUser, hidden: true, sections: [] });
publishers.push({ id: 'gdacs', name: 'GDACS', domain: 'gdacs.org', country: 'XX', lang: 'en', folder: 'world', trust: 3, paywall: 'free', site: 'https://www.gdacs.org', youtube: null, addedByUser: false, sections: [] });
publishers.push({ id: 'usgs', name: 'USGS', domain: 'usgs.gov', country: 'US', lang: 'en', folder: 'world', trust: 3, paywall: 'free', site: 'https://earthquake.usgs.gov', youtube: null, addedByUser: false, sections: [] });

// every article of the last 48 h, titles only, for the Sources tab (publisher pages, folder wire)
const latest = { schema: 1, generatedAt: now.toISOString(), items: pickLatest(articles).map(a => ({ id: a.id, publisherId: a.publisherId, sectionId: a.sectionId, title: a.title, url: a.url, lang: a.lang, publishedAt: a.publishedAt, kind: a.kind, dateGuessed: a.dateGuessed || undefined })), hours: hourCounts(articles, now) };
{ const prev = unpackLatest(await load('latest.json')); latest.quiet = quietPosts(latest.items, fromFeeds, prev?.items, new Set(pubs.map(p => p.id)), now); }
{ // articles a day over two weeks, for the outlet page
  const times = {}; for (const a of articles) (times[a.publisherId] ||= []).push(a.publishedAt);
  for (const p of pubs) if (health[p.id]) health[p.id].days = dayCounts(prevHealth?.feeds?.[p.id]?.days, times[p.id] || [], now);
}

// round 8: full texts the feeds carried (max 150 a run, newest first), kept 14 days
const textFiles = {};
for (const a of articles.filter(a => a.fullText && BODIES.has(a.id)).sort((x, y) => new Date(y.publishedAt) - new Date(x.publishedAt)).slice(0, 150)) textFiles['text/' + a.id + '.json'] = { id: a.id, paras: BODIES.get(a.id) };

lap('lists');
// round 9: the optional AI layer. Without the key nothing is asked and nothing changes. A failure never stops the run.
// It used to get what was left of 52 seconds; on GitHub the news alone takes about 45, so it was never asked (2026-12-27).
// Two minutes: a model that hangs, then the other one, then the pairs and the recaps (see share() in ai.mjs)
const AI_MS = 120000;
let ai = null;
const aiFrom = Date.now();
try {
  const [recaps, merges] = await Promise.all([load('ai/recaps.json'), load('ai/merges.json')]);
  ai = await aiRun({ key: process.env.GEMINI_API_KEY, models: process.env.AI_MODEL ? [process.env.AI_MODEL] : AI.models, stories: ranked, publishers, follows: cleanFollows(await load('user/follows.json')), recaps: recaps || {}, merges: merges || [], status: process.env.AI_AGAIN === 'true' && prevHealth?.ai ? { ...prevHealth.ai, done: null, slot: null } : prevHealth?.ai || null, now, deadline: aiFrom + AI_MS });
  today.stories = attach(today.stories, ai.recaps);
  for (const k of Object.keys(storyFiles)) storyFiles[k] = attach([storyFiles[k]], ai.recaps)[0];
  const inToday = new Set(today.stories.map(s => s.id));
  const pairs = ai.merges.filter(m => inToday.has(m.a) && inToday.has(m.b));
  if (pairs.length) today.aiMerges = pairs.map(({ a, b }) => ({ a, b }));
  say(`ai: ${ai.status?.state || 'not due'}, recaps ${Object.keys(ai.recaps).length}, same-event pairs ${ai.merges.length}${ai.brief ? ', briefing written' : ''}`);
} catch (e) { say('ai failed:', String(e.message || e).slice(0, 100)); }

time.extend(Date.now() - aiFrom);
lap('ai');
// today.json is packed (see pack.mjs); story and text files are written only when they changed, see writes.mjs
const packedToday = packToday(today, id => !!storyFiles[`story/${id}.json`]);
const plan = planWrites(Object.fromEntries(Object.entries(storyFiles).filter(([k]) => !unread.has(k.slice(6, -5)))), textFiles, await load('state/written.json', { old: false }), now);
const changed = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
const prevSources = await load('sources.json');

// story and text files first, then the lists that point to them. One that fails is tried again at the next run.
const left = await putMany(store, plan.write, time.due(70000));
lap('story files');
// round N1: stories he follows or noted get a copy the 30-day rule does not reach (kept/), see keep.mjs
const keptBefore = await quietly('state/kept.json', null);
const kept = await keepStories({ ids: keep.stories, state: keptBefore || {}, files: storyFiles, own: ownFiles, index: storyIndex, load, now });
const keptState = kept.state(await putMany(store, kept.write, time.due(75000)));
const leftMain = await putMany(store, {
  'today.json': packedToday,
  'state/below.json': packLow(low, now.toISOString()), // private: served only by /api/below behind the passphrase
  'state/written.json': plan.state(left),
  ...(ai?.status?.state && ai.status.state !== 'off' ? { 'ai/recaps.json': ai.recaps, 'ai/merges.json': ai.merges } : {}),
  ...(ai?.brief ? { 'brief/latest.json': ai.brief, [`brief/${ai.brief.date}-${ai.brief.edition}.json`]: ai.brief } : {}),
  'state/undated.json': firstSeen,
  ...(changed(keptBefore || {}, keptState) ? { 'state/kept.json': keptState } : {}),
  'state/videos.json': videoState,
  'latest.json': latest,
  ...(changed(prevSources, { publishers }) || store.fromKV.has('sources.json') ? { 'sources.json': { publishers } } : {}),
  'health.json': { checkedAt: now.toISOString(), feeds: health, runs, ranBy: ranBy(prevHealth?.ranBy, RUN_ON, now), ai: ai?.status || prevHealth?.ai || null, videos: ytHealth },
  [`archive/${month}.json`]: archive,
  ...(lastArchive ? { [`archive/${lastMonth}.json`]: lastArchive } : {}),
  ...(changed(prevIndex?.months, months) || store.fromKV.has('archive/index.json') ? { 'archive/index.json': index } : {}),
  'story/index.json': newIndex,
  ...(outside ? { 'state/outside.json': outside } : {}), // private: served only by /api/outside behind the passphrase
  ...(trending && trending.items.length ? { 'trending.json': trending } : {}),
});
if (leftMain.length) throw new Error('not saved: ' + leftMain.join(', '));

lap('save');
// round 15: the open TV list is re-checked once a day (one R2 write a day). A failure never stops the run.
try {
  const prevTv = await load('tv/open.json');
  const nPrev = prevTv ? Object.values(prevTv.countries || {}).flat().length : 0; // a thin result (a bad moment on the runner) is tried again after 3 hours
  if (!prevTv || Date.now() - Date.parse(prevTv.generatedAt || 0) > (nPrev >= 100 ? 20 : 3) * 3600e3) {
    const tv = await buildOpenTv({ now, deadline: Date.now() + 75000 });
    if (Object.keys(tv.countries).length) { await store.put('tv/open.json', tv); say("open tv: " + Object.values(tv.countries).flat().length + " streams play, " + tv.checked + "/" + tv.total + " checked"); }
  }
} catch (e) { say('open tv failed:', String(e.message || e).slice(0, 100)); }

// "Watch on their site" (2026-12-11): the official live pages are checked about once a month into tv/sites.json (1 R2 write a month). A failure never stops the run.
try {
  const prevSites = await load('tv/sites.json');
  if (!prevSites || Date.now() - Date.parse(prevSites.checkedAt || 0) > 28 * 86400e3) { const r = await checkSiteChannels(undefined, now); await store.put('tv/sites.json', r); say('site channels: ' + r.bad.length + ' address(es) not answering'); }
} catch (e) { say('site channels failed:', String(e.message || e).slice(0, 100)); }

// round 10: phone alerts, sent after the news they point to is saved. A failure never stops the run.
try {
  const subs = pushSubs, vapid = subs.length ? await load('push/vapid.json') : null;
  if (vapid) {
    const before = (await load('push/state.json')) || {};
    const alerts = planAlerts({ stories: [...today.stories, ...low], subs, state: before, publishers, aiMerges: today.aiMerges || [], now });
    const r = await sendAlerts(alerts, (sub, message) => sendPush(sub, message, vapid), time.due(90000));
    if (changed(before, alerts.state)) await store.put('push/state.json', alerts.state);
    say(`alerts: ${subs.length} devices, ${r.ok} sent, ${r.failed} failed`);
  }
} catch (e) { say('alerts failed:', String(e.message || e).slice(0, 100)); }

lap('tv and alerts');
const ok = Object.values(health).filter(h => h.ok).length;
const failed = Object.entries(health).filter(([, h]) => !h.ok).map(([id, h]) => `${id} (${h.lastError})`);
say(`stories ${stories.length}, kept stories copied ${Object.keys(kept.write).length} of ${keep.stories.size}, story files ${Object.keys(storyFiles).length}, text files ${Object.keys(textFiles).length}, articles ${articles.length}, feeds ok ${ok}/${Object.keys(health).length}, ${((Date.now() - T0) / 1000).toFixed(1)}s, today.json ${(packBytes(packedToday) / 1024).toFixed(0)} KB, files written ${Object.keys(plan.write).length} (waiting ${plan.waiting}, failed ${left.length}, not readable ${unread.size}), ${store.writes} writes to ${store.name}, none to KV`);
if (failed.length) say('failed:', failed.join('; '));
const starter = new Set([...cfg.publishers, ...cfg.signals].map(p => p.id)), own = Object.entries(health).filter(([id]) => starter.has(id));
say.count(`collected: ${ranked.length} stories, starter feeds ok ${own.filter(([, h]) => h.ok).length}/${own.length}, ${store.writes} files written, ${((Date.now() - T0) / 1000).toFixed(0)}s, ai ${ai?.status?.state || 'off'}`);
say.count(`story files: ${Object.keys(plan.write).length} due, ${left.length} left for the next run`);
if (aiLog.length) say.count('ai answers: ' + aiLog.join(', '));
say.count('seconds: ' + laps.join(', '));
say('seconds: ' + laps.join(', '));
say.count('starter feeds not read: ' + (own.filter(([, h]) => !h.ok).map(([id]) => id).join(', ') || 'none'));
say.count('Google News gave nothing: ' + (own.filter(([, h]) => h.googleError).map(([id, h]) => `${id} (${h.googleError})`).join(', ') || 'none'));
