import { createHash } from 'node:crypto';
import { feedParser } from './xml.mjs';
import { placeOf, placesOf, regionsOf, homeOf, placeWords } from './places.mjs';
import { tokenize, similarity, joins, setPlaceWords, setCommonWords, newCore, addToCore, coreOf, coreMatch, coreJoins, coreKeeps, coreFit, sameAcrossDays, videoJoins } from './storycore.mjs';
export { tokenize, similarity, joins, setCommonWords, coreOf, coreMatch, coreJoins, coreKeeps, sameAcrossDays, sharedEventTerms, videoJoins } from './storycore.mjs';
setPlaceWords(placeWords());
import { topicsOf } from './topics.mjs';
import { attachVideos } from './videos.mjs';

const parser = feedParser();


export const asArray = x => (x === undefined || x === null ? [] : Array.isArray(x) ? x : [x]);
const txt = v => (v && typeof v === 'object' ? (v['#text'] ?? '') : v ?? '').toString();

const NAMED = { nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', laquo: '«', raquo: '»', hellip: '…', mdash: '—', ndash: '–', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', euro: '€', pound: '£', copy: '©', reg: '®', deg: '°', middot: '·', bull: '•', oelig: 'œ', OElig: 'Œ', szlig: 'ß', ccedil: 'ç', Ccedil: 'Ç', ntilde: 'ñ', Ntilde: 'Ñ', eacute: 'é', Eacute: 'É', egrave: 'è', Egrave: 'È', ecirc: 'ê', Ecirc: 'Ê', euml: 'ë', Euml: 'Ë', agrave: 'à', Agrave: 'À', aacute: 'á', Aacute: 'Á', acirc: 'â', Acirc: 'Â', auml: 'ä', Auml: 'Ä', atilde: 'ã', aring: 'å', aelig: 'æ', igrave: 'ì', iacute: 'í', icirc: 'î', Icirc: 'Î', iuml: 'ï', Iuml: 'Ï', ograve: 'ò', oacute: 'ó', ocirc: 'ô', Ocirc: 'Ô', ouml: 'ö', Ouml: 'Ö', otilde: 'õ', oslash: 'ø', ugrave: 'ù', Ugrave: 'Ù', uacute: 'ú', ucirc: 'û', Ucirc: 'Û', uuml: 'ü', Uuml: 'Ü', yacute: 'ý', yuml: 'ÿ', times: '×', frac12: '½', trade: '™', sect: '§', shy: '', thinsp: ' ', ensp: ' ', emsp: ' ', zwnj: '', zwj: '' };
// Decodes named, decimal and hex entities; repeats once more for double-encoded text (&amp;#xE9;).
export function decodeEntities(s) {
  let t = String(s ?? '');
  for (let i = 0; i < 2 && t.includes('&'); i++) {
    t = t.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, e) => {
      if (e[0] === '#') {
        const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        if (!Number.isFinite(n) || n <= 0 || n > 0x10ffff) return m;
        const c = String.fromCodePoint(n);
        return n === 160 ? ' ' : c;
      }
      return Object.prototype.hasOwnProperty.call(NAMED, e) ? NAMED[e] : m;
    });
  }
  return t;
}

export function stripHtml(s, max = 300) {
  // tags first (so an encoded "&lt;b&gt;" stays text), then entities
  const t = decodeEntities(String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  return cut.replace(/\s+\S*$/, '') + '…';
}

// round 8: the readable text of an article, when its feed carries it (content:encoded). Paragraphs only; links stay as [[url|text]].
export const BODIES = new Map();
export function bodyParas(html) {
  let h = String(html || '').replace(/<!\[CDATA\[|\]\]>/g, '');
  h = h.replace(/<(script|style|figure|iframe|aside|form|noscript)[\s\S]*?<\/\1>/gi, ' ');
  h = h.replace(/<a\s[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (m, u, tx) => (/^https?:/i.test(u) && !/[\[\]|]/.test(u) ? '[[' + u + '|' + tx.replace(/<[^>]*>/g, '') + ']]' : tx));
  h = h.replace(/<h[1-6][^>]*>/gi, '\n\n## ').replace(/<\/(p|div|h[1-6]|li|blockquote)>|<br\s*\/?>/gi, '\n\n').replace(/<li[^>]*>/gi, '\n\n- ');
  const paras = decodeEntities(h.replace(/<(?!\/?a\b)[^>]*>/g, ' ').replace(/<[^>]*>/g, ' ')).split(/\n\s*\n/).map(p => p.replace(/\s+/g, ' ').trim()).filter(p => p.length > 1);
  const out = []; let n = 0;
  for (const p of paras) { n += p.length; if (n > 20000) break; out.push(p); }
  return out;
}
const plainLen = paras => paras.join(' ').replace(/\[\[[^|]*\|([^\]]*)\]\]/g, '$1').length;

const TRACK =/^(utm_|fbclid|gclid|mc_|cmpid|xtor|ocid|ref$|referrer|at_|intcmp|sr_share|smid|rss|ns_|cid$)/i;
export function cleanUrl(u) {
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (TRACK.test(k)) x.searchParams.delete(k);
    x.hash = '';
    let s = x.toString();
    if (s.endsWith('/') && x.pathname.length > 1) s = s.slice(0, -1);
    return s;
  } catch { return null; }
}

export function articleId(url) { return 'a_' + createHash('sha1').update(url).digest('hex').slice(0, 10); }

function parseDate(s) {
  if (!s) return null;
  const d = new Date(String(s).trim());
  return isNaN(d) ? null : d;
}

const OPINION = /\/(opinion|opinions|idees|idee|editorials?|commentisfree|tribune|tribunes|debats?|chroniques?)\//i;

// strict: an answer that cannot be read as a feed is an error (so Source health says so), not a feed with no articles
export function parseFeed(xml, pub, now = new Date(), { strict = false } = {}) {
  let doc;
  try { doc = parser.parse(xml); } catch (e) { if (strict) throw new Error('unreadable feed: ' + e.message); return []; }
  if (strict && !doc.rss && !doc['rdf:RDF'] && !doc.feed) throw new Error('unreadable feed: not a news feed');
  let rawItems = [];
  if (doc.rss) rawItems = asArray(doc.rss.channel?.item);
  else if (doc['rdf:RDF']) rawItems = asArray(doc['rdf:RDF'].item);
  else if (doc.feed) rawItems = asArray(doc.feed.entry);
  const out = [];
  for (const it of rawItems) {
    let link = it.link;
    if (Array.isArray(link)) link = link.find(l => l['@_rel'] === 'alternate' || !l['@_rel']) || link[0];
    if (link && typeof link === 'object') link = link['@_href'] || link['#text'];
    link = link || txt(it.guid);
    const url = cleanUrl(String(link || '').trim());
    const title = stripHtml(txt(it.title), 400);
    if (!url || !title) continue;
    const dateRaw = it.pubDate || it['dc:date'] || it.published || it.updated || it['a10:updated'];
    let d = parseDate(txt(dateRaw));
    let dateGuessed = false;
    if (!d) { d = now; dateGuessed = true; }
    let image = null;
    const mc = asArray(it['media:content'])[0] || asArray(it['media:thumbnail'])[0];
    if (mc && mc['@_url']) image = mc['@_url'];
    const enc = asArray(it.enclosure)[0];
    if (!image && enc && /image/.test(enc['@_type'] || '') && enc['@_url']) image = enc['@_url'];
    const summary = stripHtml(txt(it.description) || txt(it.summary) || txt(it['content:encoded']) || txt(it.content), 300);
    const cats = asArray(it.category).map(txt).join(' ');
    const kind = pub.opinion || OPINION.test(url) || /opinion|editorial/i.test(cats) ? 'opinion' : LIVE_RE.test(title) ? 'live' : 'article';
    let fullText = false;
    if (pub.paywall !== 'hard') { const raw = txt(it['content:encoded']) || txt(it.content); if (raw) { const paras = bodyParas(raw); if (plainLen(paras) >= 800) { fullText = true; BODIES.set(articleId(url), paras); } } }
    out.push({
      id: articleId(url), publisherId: pub.id, sectionId: pub.sectionId || pub.id, title, url, lang: pub.lang,
      publishedAt: d.toISOString(), summary: summary === title ? '' : summary, kind,
      paywall: pub.paywall === 'hard' || pub.paywall === 'metered', fullText, durationSec: null,
      image: image ? { url: image, credit: pub.name } : null, dateGuessed,
    });
  }
  // an undated article is never newer than the newest dated one beside it (CNN's feed stopped in 2023 and still lists undated ones)
  const top = newestDated(out);
  if (top && top < now.getTime()) for (const a of out) if (a.dateGuessed) a.publishedAt = new Date(top).toISOString();
  return out;
}
// time (ms) of a feed's newest dated article, 0 when none has a date
export const newestDated = items => items.reduce((m, a) => (a.dateGuessed ? m : Math.max(m, new Date(a.publishedAt).getTime())), 0);

// Feeds without dates (Nikkei Asia, The Kathmandu Post): an article keeps the time it was first seen, instead of looking
// new at every run; a day in its address (/2026/12/24/) caps it. Changes the articles, returns the memory to save
// ({ id: [time, last day in the feed] }, forgotten 7 days after it left the feed).
export function keepFirstSeen(articles, memory, now) {
  const day = now.toISOString().slice(0, 10), limit = new Date(now.getTime() - 7 * 864e5).toISOString().slice(0, 10);
  const out = Object.fromEntries(Object.entries(memory || {}).filter(([, v]) => v[1] >= limit));
  for (const a of articles) {
    if (!a.dateGuessed) continue;
    const m = /\/(20\d\d)\/(\d\d?)\/(\d\d?)(?:\/|$)/.exec(a.url), end = m ? Date.UTC(+m[1], m[2] - 1, +m[3], 23, 59) : NaN;
    const times = [a.publishedAt, out[a.id]?.[0], isNaN(end) ? null : new Date(end).toISOString()].filter(Boolean).sort();
    a.publishedAt = times[0];
    out[a.id] = [times[0], day];
  }
  return out;
}

export function parseGdacs(xml, now = new Date()) {
  let doc;
  try { doc = parser.parse(xml); } catch { return []; }
  const items = asArray(doc.rss?.channel?.item);
  const out = [];
  for (const it of items) {
    const level = txt(it['gdacs:alertlevel']).toLowerCase();
    if (level !== 'red') continue;
    const url = cleanUrl(txt(it.link));
    const d = parseDate(txt(it.pubDate)) || now;
    if (!url) continue;
    out.push({ id: articleId(url), publisherId: 'gdacs', sectionId: 'gdacs', title: stripHtml(txt(it.title), 300), url, lang: 'en', publishedAt: d.toISOString(), summary: stripHtml(txt(it.description), 300), kind: 'article', paywall: false, fullText: false, durationSec: null, image: null, signal: true, country: txt(it['gdacs:country']) });
  }
  return out;
}

export function parseUsgs(json, now = new Date()) {
  let doc;
  try { doc = typeof json === 'string' ? JSON.parse(json) : json; } catch { return []; }
  return (doc.features || []).map(f => {
    const p = f.properties || {};
    const url = cleanUrl(p.url || '');
    if (!url) return null;
    return { id: articleId(url), publisherId: 'usgs', sectionId: 'usgs', title: stripHtml(p.title || p.place || 'Earthquake', 300), url, lang: 'en', publishedAt: new Date(p.time || now).toISOString(), summary: '', kind: 'article', paywall: false, fullText: false, durationSec: null, image: null, signal: true };
  }).filter(Boolean);
}

// ---------- grouping ----------
// An article joins the story whose core it fits best (see storycore.mjs); the core grows with each article, so a
// story is never pulled along by one odd member. Within 36 hours of the story's last article.
export function groupArticles(articles) {
  const sorted = [...articles].sort((x, y) => new Date(x.publishedAt) - new Date(y.publishedAt));
  const stories = []; // {articles, core, last}
  for (const art of sorted) {
    const toks = tokenize(art.title);
    const t = new Date(art.publishedAt).getTime();
    let best = null, bestScore = 0;
    for (const s of stories) {
      if (Math.abs(t - s.last) > 36 * 3600e3) continue;
      const m = coreMatch(s.core, toks);
      if (coreJoins(m) && m.shared > bestScore) { best = s; bestScore = m.shared; }
    }
    if (best) { best.articles.push(art); addToCore(best.core, toks); best.last = Math.max(best.last, t); }
    else stories.push({ articles: [art], core: addToCore(newCore(), toks), last: t });
  }
  return stories.map(s => s.articles);
}

// ---------- scoring ----------
const TRUST_W = { 1: 1, 2: 0.6, 3: 0 };

export function buildStory(arts, pubs, now, prevIds) {
  const real = arts.filter(a => !a.signal && a.kind !== 'video'); // videos ride along: they never count as outlets, set the lead, photo, places or dates
  const vids = arts.filter(a => a.kind === 'video');
  const signals = arts.filter(a => a.signal);
  const pubOf = id => pubs.get(id);
  const counted = real.filter(a => a.kind !== 'opinion' && pubOf(a.publisherId) && pubOf(a.publisherId).trust < 3);
  const recentCut = now.getTime() - 6 * 3600e3;
  const byPub = new Map();
  for (const a of counted) {
    const p = pubOf(a.publisherId);
    const recent = new Date(a.publishedAt).getTime() >= recentCut;
    const prev = byPub.get(p.id);
    if (!prev || (recent && !prev.recent)) byPub.set(p.id, { p, recent });
  }
  let score = 0;
  for (const { p, recent } of byPub.values()) if (recent) score += TRUST_W[p.trust];
  const countries = [...new Set(counted.map(a => pubOf(a.publisherId).country))];
  const langs = new Set(counted.map(a => a.lang));
  if (score > 0 && (countries.length >= 3 || langs.size >= 2)) score += 1;
  const latest = [...real, ...signals].reduce((m, a) => Math.max(m, new Date(a.publishedAt).getTime()), 0);
  const first = [...real, ...signals].reduce((m, a) => Math.min(m, new Date(a.publishedAt).getTime()), Infinity);
  const ageH = Math.max(0, (now.getTime() - latest) / 3600e3);
  score = score - ageH / 12 + byPub.size * 0.01;

  // breaking: >=5 level 1/2 publishers from >=2 countries inside 90 minutes
  const lvl12 = counted.filter(a => pubOf(a.publisherId).trust <= 2).sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt));
  let breaking = false;
  for (let i = 0; i < lvl12.length && !breaking; i++) {
    const t0 = new Date(lvl12[i].publishedAt).getTime();
    const win = lvl12.filter(a => { const t = new Date(a.publishedAt).getTime(); return t >= t0 && t <= t0 + 90 * 60e3; });
    const ps = new Set(win.map(a => a.publisherId));
    const cs = new Set(win.map(a => pubOf(a.publisherId).country));
    if (ps.size >= 5 && cs.size >= 2 && t0 + 90 * 60e3 >= now.getTime() - 3 * 3600e3) breaking = true;
  }
  const disaster = signals.length > 0;
  if (disaster && byPub.size >= 2) breaking = true;
  let tier = breaking ? 'breaking' : (byPub.size >= 3 || disaster) ? 'top' : 'more';

  // lead article (title, language, photo): the headline that best stands for the story's core (fix 2026-12-05: was the
  // newest from the most trusted outlet, so a stray last line became the title); among near-equals the most trusted, then newest
  const leadPool = real.length ? real : arts;
  const lead = pickLead(leadPool, pubOf);
  const leadToks = tokenize(lead.title);
  const cand = real.filter(a => a.image).map(a => ({ a, r: similarity(leadToks, tokenize(a.title)).ratio }));
  // photo: from the article whose headline is closest to the story's; among near-equals, the most trusted outlet
  cand.sort((x, y) => (Math.abs(y.r - x.r) > 0.15 ? y.r - x.r : 0) || ((pubOf(x.a.publisherId)?.trust ?? 3) - (pubOf(y.a.publisherId)?.trust ?? 3)) || y.r - x.r);
  const img = cand[0] && (cand[0].a === lead || cand[0].r >= 0.3) ? cand[0].a.image : null;
  const lang = lead.lang;

  // stable id: the earlier story most of these articles were in (not just the first one found)
  let id = null;
  const votes = new Map();
  for (const a of arts) { const pid = prevIds.get(a.id); if (pid && !prevIds.used.has(pid)) votes.set(pid, (votes.get(pid) || 0) + 1); }
  for (const [pid, n] of votes) if (!id || n > votes.get(id)) id = pid;
  if (!id) id = 's_' + createHash('sha1').update(arts.map(a => a.id).sort()[0]).digest('hex').slice(0, 8);
  prevIds.used.add(id);

  let kicker = '';
  if (disaster) kicker = 'DISASTER';
  else if (breaking) kicker = 'BREAKING';
  else kicker = placeOf(real.map(a => a.title)) || '';

  // round 6: what and where the story is about (countries stays the outlets' countries)
  const topics = topicsOf([...real, ...signals]), home = homeOf(real, pubs), titles = (real.length ? real : arts).map(a => a.title);
  const solo = byPub.size < 2 && topics.some(x => x === 'tech' || x === 'science'); // one outlet on a world subject: its country says nothing
  const places = placesOf(titles, solo ? null : home), regions = regionsOf(places, titles);

  const articles = [...real, ...signals, ...vids].map(({ dateGuessed, signal, country, ...a }) => ({ ...a, ...(signal ? { official: true } : {}), ...(dateGuessed ? { dateGuessed: true } : {}) }));
  return {
    id, title: lead.title, lang, kicker, tier, score: Math.round(score * 100) / 100,
    firstSeen: new Date(first).toISOString(), lastUpdate: new Date(latest).toISOString(),
    publisherCount: byPub.size, countries, places, regions, topics,
    image: img, articles, developments: [], ai: null,
    ...(real.length === 0 ? { officialOnly: true } : {}),
  };
}

// group once, learn which plain words many different stories use, group again with those words weakened
export function groupTwice(articles) {
  setCommonWords([]);
  setCommonWords(groupArticles(articles).map(g => g.map(a => a.title)));
  return groupArticles(articles);
}

const AS_IT_HAPPENED = /as it happened|live|en direct|^direct/i;
export function pickLead(pool, pubOf = () => null) {
  const core = coreOf(pool.filter(a => a.kind !== 'opinion').map(a => a.title).concat(pool.every(a => a.kind === 'opinion') ? pool.map(a => a.title) : []));
  const fit = new Map(pool.map(a => [a, coreFit(core, tokenize(a.title))]));
  const top = Math.max(...fit.values());
  const trust = a => pubOf(a.publisherId)?.trust ?? 3;
  const blog = a => a.kind === 'live' || AS_IT_HAPPENED.test(a.title);
  return [...pool].sort((a, b) => ((fit.get(b) >= top - 0.03) - (fit.get(a) >= top - 0.03)) || (a.kind === 'opinion') - (b.kind === 'opinion') || blog(a) - blog(b) || trust(a) - trust(b) || fit.get(b) - fit.get(a) || (new Date(b.publishedAt) - new Date(a.publishedAt)))[0];
}

export function makeStories(articles, publishers, now, previousToday, videos = []) {
  const pubs = new Map(publishers.map(p => [p.id, p]));
  pubs.set('gdacs', { id: 'gdacs', trust: 3, country: 'XX' });
  pubs.set('usgs', { id: 'usgs', trust: 3, country: 'XX' });
  const prevIds = new Map();
  prevIds.used = new Set();
  for (const s of previousToday?.stories || []) for (const a of s.articles) if (!prevIds.has(a.id)) prevIds.set(a.id, s.id);
  const groups = groupTwice(articles);
  if (videos.length) attachVideos(groups, videos);
  const stories = groups.map(g => buildStory(g, pubs, now, prevIds));
  stories.sort((a, b) => b.score - a.score);
  return stories;
}

export function filterArticles(arts, now) {
  const seen = new Set();
  const out = [];
  for (const a of arts) {
    const t = new Date(a.publishedAt).getTime();
    if (now.getTime() - t > 48 * 3600e3) continue;
    if (t - now.getTime() > 3600e3) continue;
    if (seen.has(a.url)) continue;
    seen.add(a.url);
    out.push(a);
  }
  return out;
}

// ---------- archive ----------
// archived articles keep what a list needs (no teaser, no photo), so a month stays small on a phone
const slim = l => l.map(({ summary, image, fullText, durationSec, dateGuessed, ...a }) => a);
export function updateArchive(prev, stories, month, now) {
  const map = new Map((prev?.stories || []).map(s => [s.id, s]));
  const day = now.toISOString().slice(0, 10);
  for (const s of stories) {
    if (s.publisherCount < 3) continue;
    const ex = map.get(s.id);
    const days = new Set(ex?.days || []);
    days.add(day);
    const peak = Math.max(ex?.peakPublishers || 0, s.publisherCount);
    const top = slim([...s.articles].filter(a => !a.official).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, 8));
    const byDay = { ...(ex?.byDay || {}) }; // outlets per day (UTC), for the search chart
    const per = {}; for (const a of s.articles) if (!a.official) (per[String(a.publishedAt).slice(0, 10)] ||= new Set()).add(a.publisherId);
    for (const [d, set] of Object.entries(per)) byDay[d] = Math.max(byDay[d] || 0, set.size);
    map.set(s.id, {
      id: s.id, title: s.title, kicker: s.kicker, lang: s.lang, weight: peak * days.size,
      firstSeen: ex?.firstSeen || s.firstSeen, lastUpdate: s.lastUpdate, peakPublishers: peak,
      activeDays: days.size, days: [...days], byDay, countries: s.countries, places: s.places || [], regions: s.regions, topics: s.topics,
      developments: (s.developments || []).slice(-40), topArticles: top,
    });
  }
  const list = [...map.values()].sort((a, b) => b.weight - a.weight).slice(0, 150).map(s => ({ ...s, topArticles: slim(s.topArticles || []) }));
  return { month, stories: list };
}

// ---------- round 4: developments, older stories, story files ----------
export const LIVE_RE = /\blive\s*(:|-|–|\||blog|updates?|coverage)|\blive$|^live\b|\ben direct\b|\bdirect\s*:|\ben continu\b/i;
const dayOf = iso => String(iso).slice(0, 10);
const devTrust = (a, pubs) => (pubs.get(a.publisherId)?.trust ?? 3);

// A development is a new article whose headline differs enough from those already there.
// Within one hour the most trusted publisher's headline is chosen; at most 6 a day.
export function mergeDevelopments(prevDevs, arts, pubs) {
  const devs = [...(prevDevs || [])].sort((a, b) => a.at.localeCompare(b.at));
  const known = new Set(devs.map(d => d.articleId));
  const cands = arts.filter(a => !a.signal && !a.official && a.kind !== 'opinion' && a.kind !== 'video' && !known.has(a.id)).sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt));
  const buckets = [];
  for (const a of cands) {
    const b = buckets[buckets.length - 1];
    if (b && new Date(a.publishedAt) - new Date(b[0].publishedAt) <= 3600e3) b.push(a); else buckets.push([a]);
  }
  const perDay = {}; for (const d of devs) perDay[dayOf(d.at)] = (perDay[dayOf(d.at)] || 0) + 1;
  for (const b of buckets) {
    const a = [...b].sort((x, y) => devTrust(x, pubs) - devTrust(y, pubs) || new Date(x.publishedAt) - new Date(y.publishedAt))[0];
    const k = dayOf(a.publishedAt);
    if (devs.length) {
      if ((perDay[k] || 0) >= 6) continue;
      const tk = tokenize(a.title);
      if (devs.some(d => similarity(tk, tokenize(d.text)).ratio >= 0.8)) continue;
    }
    devs.push({ at: a.publishedAt, text: a.title, articleId: a.id, publisherId: a.publisherId, url: a.url });
    perDay[k] = (perDay[k] || 0) + 1;
    devs.sort((x, y) => x.at.localeCompare(y.at));
  }
  return devs;
}

// A new cluster joins an older story (active in the last 14 days) when the older story's title fits the cluster's core
// (same rules as grouping: a shared place alone is not enough).
export function adoptOlder(stories, index, now) {
  const inIndex = new Set(index.map(e => e.id));
  const taken = new Set(stories.filter(s => inIndex.has(s.id)).map(s => s.id));
  const pool = index.filter(e => now.getTime() - new Date(e.lastUpdate).getTime() <= 14 * 864e5 && !taken.has(e.id)).map(e => ({ e, tk: tokenize(e.title) }));
  for (const s of stories) {
    if (inIndex.has(s.id) || !pool.length) continue;
    const core = coreOf((s.articles || []).filter(a => !a.official && a.kind !== 'video').map(a => a.title).concat(s.articles?.length ? [] : [s.title]));
    let best = null, bs = 0;
    for (const p of pool) { const m = coreMatch(core, p.tk); if (coreJoins(m) && m.shared > bs) { best = p; bs = m.shared; } }
    if (best) { s.ownId = s.id; s.id = best.e.id; pool.splice(pool.indexOf(best), 1); } // confirmed against the whole older story by confirmHistory
  }
  return stories;
}

// Fix 2026-12-12 (the AfD story was taken over by "Netflix wins World Cup rights"): a story's history from earlier runs
// must be the same story as this run's articles: at least two different event or actor words used by a good part of both
// (storycore sameAcrossDays). The title alone is not enough to judge (an older story's title may share one word only).
const realOf = l => (l || []).filter(a => !a.official && a.kind !== 'video');
export function fitsHistory(story, prev) {
  if (!prev) return true;
  const run = new Set((story.articles || []).map(a => a.id));
  const past = realOf(prev.articles).filter(a => !run.has(a.id));
  const mine = realOf(story.articles);
  if (past.length < 2 || !mine.length) return true;
  return sameAcrossDays(coreOf(mine.map(a => a.title)), coreOf(past.map(a => a.title)));
}
// The run's stories against their earlier files. A story adopted by title whose history does not fit goes back to its own
// id. A story that kept an id by vote (an earlier run glued it on) leaves that id: it gets its own, and the older story gets
// back its own lines and title (restored: files to write). prevOf(id) gives the earlier file or story.
export function confirmHistory(stories, prevOf, pubs, taken = new Set()) {
  const restored = [];
  for (const s of stories) {
    const prev = prevOf(s.id);
    if (fitsHistory(s, prev)) { delete s.ownId; continue; }
    const oldId = s.id;
    if (s.ownId) { s.id = s.ownId; delete s.ownId; continue; }
    let id = 's_' + createHash('sha1').update(s.articles.map(a => a.id).sort()[0]).digest('hex').slice(0, 8);
    while (taken.has(id)) id = 's_' + createHash('sha1').update(id).digest('hex').slice(0, 8);
    taken.add(id); s.id = id;
    const r = restoreFile(prev, new Set(s.articles.map(a => a.id)), pubs);
    if (r) restored.push({ oldId, file: { ...r, id: oldId } });
  }
  return restored;
}
// an earlier file without this run's articles: its own title, counts and dates again; null when nothing real is left
export function restoreFile(file, runIds, pubs) {
  if (!file?.articles) return null;
  const articles = file.articles.filter(a => !runIds.has(a.id));
  const real = realOf(articles);
  if (!real.length) return null;
  const core = coreOf(real.map(a => a.title)), present = new Set(articles.map(a => a.id));
  const developments = (file.developments || []).filter(d => !runIds.has(d.articleId) && (present.has(d.articleId) || coreKeeps(coreMatch(core, tokenize(d.text)))));
  const lead = pickLead(real, id => pubs.get(id));
  const times = real.map(a => a.publishedAt).sort();
  const counted = new Set(real.filter(a => a.kind !== 'opinion' && (pubs.get(a.publisherId)?.trust ?? 3) < 3).map(a => a.publisherId));
  const { ai, breakingAt, ...rest } = file;
  return { ...rest, title: lead.title, lang: lead.lang, articles: articles.filter(a => a.kind !== 'video' || videoFits(core, a)), developments, publisherCount: counted.size, firstSeen: times[0], lastUpdate: times[times.length - 1], tier: counted.size >= 3 ? 'top' : 'more', kicker: placeOf(real.map(a => a.title)) || '', image: real.some(a => a.image && file.image && a.image.url === file.image.url) ? file.image : null };
}
// a video belongs to a story only when its title shares two event or actor words with the story's core (fix 2026-12-12:
// France 24 "Still all to do two years after the fall of Assad" sat on the AfD story). The channel's tail is not a word of it.
const VTAIL = /\s+[•|]\s+[^•|]{2,40}$/;
export const videoTokens = t => tokenize(String(t || '').replace(VTAIL, ''));
export function videoFits(core, v) { const c = newCore(); addToCore(c, videoTokens(v.title)); return videoJoins(c, core); }

// Re-check a story's history (fix 2026-12-05): its articles are grouped again with today's rules; the main thread (the
// part with this run's articles, else the largest) keeps the story, and an article outside it stays unless it clearly does not fit
// the main thread's core (a shared place alone, or little in common). keepIds: articles that matched in this run, never taken out. At most a minority is taken out.
export function pruneHistory(articles, developments, keepIds = new Set()) {
  const real = articles.filter(a => !a.official && a.kind !== 'video');
  if (real.length < 3) return { articles, developments, dropped: [] };
  const groups = groupArticles(real);
  const main = groups.map(g => ({ g, k: g.filter(a => keepIds.has(a.id)).length })).sort((x, y) => y.k - x.k || y.g.length - x.g.length)[0].g;
  const inMain = new Set(main.map(a => a.id)), core = coreOf(main.map(a => a.title));
  // fix 2026-12-12: a whole other group that shares fewer than two event words with the main thread leaves as a block,
  // even when single lines of it share a word or two ("Far-Right … World War II" / "rights … World Cup")
  const langOf = g => { const n = {}; for (const a of g) n[a.lang] = (n[a.lang] || 0) + 1; return Object.keys(n).sort((x, y) => n[y] - n[x])[0]; }, mainLang = langOf(main);
  // (another language shares few words by nature: such a group is judged line by line only)
  const block = new Set(groups.filter(g => g !== main && g.length >= 2 && langOf(g) === mainLang && !g.some(a => keepIds.has(a.id)) && !sameAcrossDays(coreOf(g.map(a => a.title)), core)).flat().map(a => a.id));
  const dropped = real.filter(a => !inMain.has(a.id) && !keepIds.has(a.id) && (block.has(a.id) || !coreKeeps(coreMatch(core, tokenize(a.title)))));
  const badVid = new Set(articles.filter(a => a.kind === 'video' && !keepIds.has(a.id) && !videoFits(core, a)).map(a => a.id));
  if (!dropped.length || dropped.length * 2 >= real.length) return { articles: badVid.size ? articles.filter(a => !badVid.has(a.id)) : articles, developments, dropped: [] };
  const out = new Set([...dropped.map(a => a.id), ...badVid]), present = new Set(articles.map(a => a.id));
  return {
    articles: articles.filter(a => !out.has(a.id)),
    // a line whose article is gone from the file is judged by its words
    developments: (developments || []).filter(d => !out.has(d.articleId) && (present.has(d.articleId) || coreKeeps(coreMatch(core, tokenize(d.text))))),
    dropped,
  };
}

// Fill developments (and, for story files, the long history). prev = earlier story with the same id, or null.
export function withHistory(story, prev, pubs) {
  const now = new Set(story.articles.map(a => a.id));
  const merged = new Map();
  for (const a of [...(prev?.articles || []), ...story.articles]) merged.set(a.id, a);
  // what an earlier run glued on by mistake goes (it never comes from this run's own articles)
  const pr = pruneHistory([...merged.values()], prev?.developments || [], now);
  const devs = mergeDevelopments(pr.developments, story.articles, pubs);
  const articles = pr.articles.sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)).slice(0, 80);
  const kept = articles.filter(a => !a.official && a.kind !== 'video');
  const firstOld = kept.reduce((m, a) => (a.publishedAt < m ? a.publishedAt : m), story.firstSeen);
  const firstSeen = prev?.firstSeen && prev.firstSeen < story.firstSeen ? (pr.dropped.length ? firstOld : prev.firstSeen) : story.firstSeen;
  return {
    story: { ...story, developments: devs, firstSeen },
    full: { ...story, developments: devs, firstSeen, articles },
    dropped: pr.dropped,
  };
}

// Re-check an older story file that is not in this run (fix 2026-12-05): take out what does not fit, choose the title again.
// Returns null when nothing changes.
export function recheckStoryFile(file, pubs) {
  const pr = pruneHistory(file.articles || [], file.developments || []);
  const real = pr.articles.filter(a => !a.official && a.kind !== 'video');
  if (!real.length) return null;
  const lead = pickLead(real, id => pubs.get(id));
  if (!pr.dropped.length && lead.title === file.title && pr.articles.length === (file.articles || []).length) return null;
  const counted = new Set(real.filter(a => a.kind !== 'opinion').map(a => a.publisherId));
  const times = real.map(a => a.publishedAt).sort();
  return {
    file: { ...file, title: lead.title, lang: lead.lang, articles: pr.articles, developments: pr.developments, publisherCount: pr.dropped.length ? Math.min(file.publisherCount || counted.size, counted.size) : file.publisherCount, firstSeen: pr.dropped.length ? times[0] : file.firstSeen, lastUpdate: pr.dropped.length ? times[times.length - 1] : file.lastUpdate, image: pr.dropped.some(a => a.image && file.image && a.image.url === file.image.url) ? null : file.image },
    dropped: pr.dropped,
  };
}

// Articles taken out of a story's history (fix 2026-12-05) that are not in any story of this run: those that form a story
// of 3 outlets or more become a story file of their own ("the smaller part"), unless an existing story already is that
// story (its title fits); the rest simply leave. existing: titles of the stories already known.
export function splitOff(dropped, pubs, now, takenIds, existing = []) {
  const out = [], known = existing.map(t => tokenize(t));
  for (const g of groupArticles(dropped)) {
    if (new Set(g.filter(a => a.kind !== 'opinion').map(a => a.publisherId)).size < 3) continue;
    const core = coreOf(g.map(a => a.title));
    if (known.some(tk => coreJoins(coreMatch(core, tk)) && sameAcrossDays(core, coreOf([tk])))) continue; // fix 2026-12-12: two event words, not "World Cup" alone
    const prev = new Map(); prev.used = new Set();
    const s = buildStory(g, pubs, now, prev);
    if (takenIds.has(s.id)) continue;
    takenIds.add(s.id);
    out.push({ ...s, score: 0, developments: mergeDevelopments([], g, pubs), articles: [...g].sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)) });
  }
  return out;
}

// latest.json: the newest `cap` articles, plus each outlet's own newest `per`, so a quiet or newly added outlet never shows empty
export function pickLatest(articles, cap = 1200, per = 15) {
  const sorted = articles.filter(a => !a.signal).sort((a, b) => new Date(b.publishedAt) - new Date(a.publishedAt)), n = new Map();
  return sorted.filter((a, i) => { const k = n.get(a.publisherId) || 0; n.set(a.publisherId, k + 1); return i < cap || k < per; });
}
// Outlet page (2026-12-25): how many articles each outlet published in each of the last 48 hours, one base-36 digit an hour (35 at most), oldest first
export function hourCounts(articles, now) {
  const H = 36e5, end = Math.floor(now.getTime() / H), by = {};
  for (const a of articles) {
    if (a.signal) continue; const i = Math.floor(new Date(a.publishedAt).getTime() / H) - end + 47; if (!(i >= 0 && i < 48)) continue;
    (by[a.publisherId] ||= Array(48).fill(0))[i]++;
  }
  return { from: new Date((end - 47) * H).toISOString(), by: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.map(n => Math.min(35, n).toString(36)).join('')])) };
}
// articles a day (UTC) over the last 14 days, one base-36 digit a day, "-" = not known; kept from run to run in health.json
export function dayCounts(prev, times, now) {
  const D = 864e5, end = Math.floor(now.getTime() / D), n = Array(14).fill('-');
  if (prev && typeof prev.n === 'string' && prev.n.length === 14) { const back = end - Math.floor(new Date(prev.to).getTime() / D); if (back >= 0) for (let i = 0; i < 14 - back; i++) n[i] = prev.n[i + back]; }
  const c = {}; for (const t of times) { const i = Math.floor(new Date(t).getTime() / D) - end + 13; if (i >= 12 && i <= 13) c[i] = (c[i] || 0) + 1; } // the 48 h window covers yesterday and today
  for (const i of [12, 13]) n[i] = Math.min(35, Math.max(n[i] === '-' ? 0 : parseInt(n[i], 36), c[i] || 0)).toString(36);
  return { to: new Date(end * D).toISOString().slice(0, 10), n: n.join('') };
}
// an outlet he added whose feed gives nothing is read through Google News at once (others wait 2 days of failures)
// Google News ends every headline with the outlet's name ("… - CNN"); the app already shows the outlet beside it
export const noOutletTail = title => title.replace(/ - (?:(?! - ).){2,40}$/, '') || title;
// a feed that still answers but whose newest article is a month old has stopped (CNN, NHK, Le Soir): same help
const FROZEN_DAYS = 30;
// Google News sometimes refuses one request from the online collector and answers the next: ask a second time
export async function askTwice(get, url, wait = 3000) {
  try { return await get(url); } catch { await new Promise(r => setTimeout(r, wait)); return get(url, 15000); }
}
export function needsGoogle(p, h, now) {
  if (!p.domain || /news.google.com/.test(p.feed || '')) return false;
  if (p.addedByUser && (!h.ok || !h.items) && !h.ownAt) return true;
  if (h.ok && h.newest && now.getTime() - new Date(h.newest).getTime() > FROZEN_DAYS * 864e5) return true;
  return !h.ok && !!h.failSince && now.getTime() - new Date(h.failSince).getTime() >= 48 * 3600e3;
}
