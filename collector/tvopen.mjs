// Round 15: "From an open list". Reads iptv-org's public channel data (open data, https://github.com/iptv-org/api),
// keeps news and general channels with an https .m3u8 stream, and play-checks each stream (the playlist must answer and start with #EXTM3U).
// Written once a day as tv/open.json: { generatedAt, countries: { NG: [{ id, name, url, site? }] } }. Nothing here needs a login or pays.
const MAX_PER_COUNTRY = 12, MAX_TOTAL = 1500;

// pure: pick the candidates (no network)
export function pickCandidates(channels, streams) {
  const byId = new Map();
  for (const c of Array.isArray(channels) ? channels : []) {
    if (!c || !c.id || c.is_nsfw || c.closed || !/^[A-Z]{2}$/.test(c.country || '')) continue;
    const cats = c.categories || [];
    if (!cats.includes('news') && !cats.includes('general')) continue;
    byId.set(c.id, c);
  }
  const seen = new Set(), out = {};
  for (const s of Array.isArray(streams) ? streams : []) {
    const c = s && byId.get(s.channel); if (!c) continue;
    const url = String(s.url || '');
    if (!/^https:\/\/[^\s]+\.m3u8(\?[^\s]*)?$/i.test(url) || s.user_agent || s.referrer || seen.has(c.id)) continue; // needs no special headers
    seen.add(c.id);
    const news = (c.categories || []).includes('news');
    (out[c.country] ||= []).push({ id: c.id, name: String(c.name || c.id).slice(0, 80), url, news, ...(/^https?:\/\//.test(c.website || '') ? { site: c.website } : {}) });
  }
  for (const cc of Object.keys(out)) out[cc] = out[cc].sort((a, b) => b.news - a.news || a.name.localeCompare(b.name)).slice(0, MAX_PER_COUNTRY);
  return out;
}

async function playlistOk(url, f) {
  try {
    const r = await f(url, { signal: AbortSignal.timeout(6000), headers: { 'user-agent': 'Mozilla/5.0' } });
    if (!r.ok) return false;
    const txt = (await r.text()).slice(0, 4000);
    return txt.startsWith('#EXTM3U');
  } catch { return false; }
}

// network: build the file. `deadline` is a timestamp after which no more checks start (kept: what was checked so far).
export async function buildOpenTv({ fetch: f = globalThis.fetch, now = new Date(), deadline = Date.now() + 70000, parallel = 48 } = {}) {
  const get = async u => { const r = await f(u, { signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
  const [channels, streams] = await Promise.all([get('https://iptv-org.github.io/api/channels.json'), get('https://iptv-org.github.io/api/streams.json')]);
  const cands = pickCandidates(channels, streams);
  // one channel per country in turn, so a run cut short by the deadline still covers many countries
  const rows = Object.entries(cands).map(([cc, a]) => a.map(x => ({ cc, ...x }))), list = [];
  for (let k = 0; list.length < MAX_TOTAL && rows.some(r => r[k]); k++) for (const r of rows) if (r[k]) list.push(r[k]);
  const ok = new Set(); let i = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (i < list.length && Date.now() < deadline) { const x = list[i++]; if (await playlistOk(x.url, f)) ok.add(x.id); }
  }));
  const countries = {};
  for (const x of list) if (ok.has(x.id)) (countries[x.cc] ||= []).push({ id: x.id, name: x.name, url: x.url, ...(x.site ? { site: x.site } : {}) });
  return { generatedAt: now.toISOString(), checked: Math.min(i, list.length), total: list.length, countries };
}
