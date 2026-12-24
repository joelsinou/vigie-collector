// Google News search feeds (round 5): used by the Worker (earlier coverage) and the collector (outside your sources).
// Pure functions, no network here.
const dec = s => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, e) => {
  const l = e.toLowerCase();
  if (l[0] === '#') { try { return String.fromCodePoint(l[1] === 'x' ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10)); } catch { return ''; } }
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[l] || m;
}).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

// words: ["reinsurance", "réassurance"] -> ("reinsurance" OR "réassurance"); names: ["Nikkei", "Tokyo"] with all:true -> "Nikkei" "Tokyo"
export function gnQuery(words, { all = false, after, before } = {}) {
  const w = words.map(x => String(x).replace(/["<>]/g, '').trim()).filter(Boolean).map(x => `"${x}"`);
  let q = all ? w.join(' ') : w.length > 1 ? '(' + w.join(' OR ') + ')' : w[0] || '';
  if (after) q += ` after:${after}`;
  if (before) q += ` before:${before}`;
  return q;
}
export function gnUrl(q, lang) {
  const fr = lang === 'fr';
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=${fr ? 'fr' : 'en-US'}&gl=${fr ? 'FR' : 'US'}&ceid=${fr ? 'FR:fr' : 'US:en'}`;
}
// -> [{title, url, publisherName, domain, publishedAt, lang}]
export function parseGn(xml, lang) {
  const out = [];
  for (const m of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/gi)) {
    const b = m[1];
    const raw = dec((b.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1]);
    const url = dec((b.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1]);
    const src = b.match(/<source[^>]*url=["']([^"']+)["'][^>]*>([\s\S]*?)<\/source>/i);
    const publisherName = src ? dec(src[2]) : '';
    let domain = ''; try { domain = new URL(dec(src && src[1])).hostname.replace(/^(www|m)\./, ''); } catch {}
    const d = new Date(dec((b.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) || [])[1]));
    let title = raw; if (publisherName && title.endsWith(' - ' + publisherName)) title = title.slice(0, -(publisherName.length + 3));
    if (!title || !/^https?:/.test(url) || isNaN(d)) continue;
    out.push({ title, url, publisherName: publisherName || domain, domain, publishedAt: d.toISOString(), lang });
  }
  return out;
}
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
export const normTitle = norm;
// drop what his own sources already have (same domain, or the same headline); newest first; unique by link and headline
export function dropOwn(items, ownDomains, ownTitles) {
  const seen = new Set(), res = [];
  for (const it of [...items].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))) {
    const nt = norm(it.title), host = it.domain;
    if (!nt || seen.has(nt)) continue;
    if (host && [...ownDomains].some(d => host === d || host.endsWith('.' + d))) continue;
    if (ownTitles.has(nt)) continue;
    seen.add(nt); res.push(it);
  }
  return res;
}
// follows file written by the Worker -> clean list the collector can use
export function cleanFollows(list) {
  const out = [];
  for (const f of Array.isArray(list) ? list : []) {
    const id = String(f && f.id || '').replace(/[^\w.-]/g, '').slice(0, 60);
    const words = (Array.isArray(f && f.words) ? f.words : []).map(w => String(w).replace(/[\u0000-\u001f<>"]/g, '').trim()).filter(w => w.length >= 3 && w.length <= 60).slice(0, 6);
    if (!id || !words.length) continue;
    out.push({ id, words, langs: ['en', 'fr'].filter(l => (f.langs || ['en', 'fr']).includes(l)).length ? ['en', 'fr'].filter(l => (f.langs || ['en', 'fr']).includes(l)) : ['en', 'fr'] });
    if (out.length >= 100) break;
  }
  return out;
}
