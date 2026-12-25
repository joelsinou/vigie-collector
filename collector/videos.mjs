// Round 11 part B: videos in stories. The YouTube feed of each outlet's own channel is read; a video joins a story
// only when its title says the same thing as that story's articles (a video alone never makes a story).
import { feedParser } from './xml.mjs';
import { articleId, cleanUrl, stripHtml, asArray, tokenize, similarity, joins, coreOf, videoTokens, videoJoins } from './lib.mjs';
import { newCore, addToCore } from './storycore.mjs';

const parser = feedParser();
const txt = v => (v && typeof v === 'object' ? (v['#text'] ?? '') : v ?? '').toString();

// outlet id → the YouTube channel id of its own channel (the same channels as the Live tab; found from the PC 2026-12-03)
export const YT_CHANNELS = {
  f24en: 'UCQfwfsi5VrQ8yKZ-UWmAEFg', f24fr: 'UCCCPCZNChQdGa9EkATeye4g', aje: 'UCNye-wNBqNL5ZzHSJj3l8Bg',
  bfmtv: 'UCXwDLMDV86ldKoFVc_g8P0g', dw: 'UCknLrEdhRCp1aegoMqRaCZg', euronews: 'UCSrZ3UV4jOidv8ppoVuvW9Q',
  franceinfo: 'UCO6K_kkdP-lnSCiO3tPx7WA', africanews: 'UC1_E8NeF5QHY2dtdLRBCCLA', trt: 'UC7fWeaHhqgM4Ry-RMpM2YYw',
  nhk: 'UCSPEjw8F2nQDtmUKPFNF7_A', cna: 'UC83jt4dlz1Gjl58fzQrrKZg', abcau: 'UCVgO39Bk5sMo66-6o6Spn6Q',
};
export const ytFeedUrl = cid => 'https://www.youtube.com/feeds/videos.xml?channel_id=' + cid;

export function parseYtFeed(xml, pub, now = new Date()) {
  let doc;
  try { doc = parser.parse(xml); } catch { return []; }
  const out = [];
  for (const e of asArray(doc.feed && doc.feed.entry)) {
    const vid = txt(e['yt:videoId']).trim();
    if (!/^[\w-]{11}$/.test(vid)) continue;
    const title = stripHtml(txt(e.title), 400);
    const d = new Date(txt(e.published));
    if (!title || isNaN(d)) continue;
    const url = cleanUrl('https://www.youtube.com/watch?v=' + vid);
    const th = asArray(e['media:group'] && e['media:group']['media:thumbnail'])[0];
    out.push({
      id: articleId(url), publisherId: pub.id, sectionId: 'yt', title, url, lang: pub.lang, publishedAt: d.toISOString(),
      summary: '', kind: 'video', paywall: false, fullText: false, durationSec: null, // the YouTube feed does not say how long a video is
      image: th && th['@_url'] ? { url: th['@_url'], credit: pub.name } : null, vid,
    });
  }
  return out;
}

// Reads each outlet's channel. YouTube's feed server often answers 503 for some channels and not others (25 Dec 2026: 1 of 11 answered),
// so a channel is tried again after a pause, and one that still fails keeps the videos read at an earlier collection.
// before = state/videos.json {channels:{<outlet id>:{at, videos}}}. fresh = keeps only recent videos (lib.mjs filterArticles). Never throws.
export async function readVideos(pubs, { get, before, now, fresh, waits = [6000, 14000], wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  const list = pubs.filter(p => YT_CHANNELS[p.id]), channels = {};
  const health = { checked: list.length, ok: 0, kept: 0, videos: 0, attached: 0 };
  await Promise.all(list.map(async p => {
    let got = null;
    for (let i = 0; !got && i <= waits.length; i++) {
      if (i) await wait(waits[i - 1]);
      try { const v = parseYtFeed(await get(ytFeedUrl(YT_CHANNELS[p.id])), p, now); if (v.length) got = v; } catch { /* tried again, then the kept ones */ }
    }
    if (got) { health.ok++; channels[p.id] = { at: now.toISOString(), videos: fresh(got) }; return; }
    const old = before?.channels?.[p.id];
    if (!old) return;
    channels[p.id] = { at: old.at, videos: fresh(old.videos || []) };
    if (channels[p.id].videos.length) health.kept++;
  }));
  const videos = list.flatMap(p => channels[p.id]?.videos || []);
  health.videos = videos.length;
  return { videos, health, state: { channels } };
}

// groups = array of article arrays (as groupArticles gives). Returns the videos that joined, groups are changed in place.
export function attachVideos(groups, videos) {
  const toks = groups.map(g => g.map(a => tokenize(a.title)));
  const last = groups.map(g => Math.max(...g.map(a => new Date(a.publishedAt).getTime())));
  let n = 0;
  for (const v of [...videos].sort((a, b) => new Date(a.publishedAt) - new Date(b.publishedAt))) {
    const vt = videoTokens(v.title), t = new Date(v.publishedAt).getTime(), vc = addToCore(newCore(), vt);
    let best = -1, bestScore = 0;
    groups.forEach((g, i) => {
      if (Math.abs(t - last[i]) > 36 * 3600e3 || g.filter(a => a.kind === 'video').length >= 3) return;
      // fix 2026-12-12: also two event or actor words shared with the story's core, not one headline's single word
      let top = 0; for (const tk of toks[i]) { const sim = similarity(vt, tk); if (joins(sim) && sim.shared > top) top = sim.shared; }
      if (top > bestScore && videoJoins(vc, coreOf(toks[i]))) { best = i; bestScore = top; }
    });
    if (best >= 0) { groups[best].push(v); toks[best].push(vt); n++; }
  }
  return n;
}
