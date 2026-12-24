// Trending now (round 6): Wikipedia's most-read pages and Google's daily trends, each linked to a Vigie story when one explains it.
// Both are free and need no key. Google's trends feed is public but undocumented, so it may stop one day: the strip then shows Wikipedia only.
import { XMLParser } from 'fast-xml-parser';
const parser = new XMLParser({ ignoreAttributes: false, processEntities: true });
export const DEFAULT_GEOS = ['FR', 'CM', 'NG', 'US'];
export const cleanGeos = l => (Array.isArray(l) ? [...new Set(l.filter(g => /^[A-Z]{2}$/.test(g)))].slice(0, 8) : null);
const norm = s => String(s).toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const cap = s => s.replace(/(^|[\s-])(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());

export function parseGoogleTrends(xml, geo) {
  const it = parser.parse(xml)?.rss?.channel?.item, out = [];
  for (const x of it === undefined ? [] : Array.isArray(it) ? it : [it]) {
    const raw = String(x.title ?? '').trim(); if (!raw || raw.length > 60) continue;
    out.push({ label: raw === raw.toLowerCase() ? cap(raw) : raw, from: 'google', geo, lang: ['FR', 'CM'].includes(geo) ? 'fr' : 'en', n: parseInt(String(x['ht:approx_traffic'] ?? '0').replace(/\D/g, ''), 10) || 0 });
  }
  return out.sort((a, b) => b.n - a.n);
}
const SKIP = /^(Main_Page|Accueil|Wikipedia|Wikipédia|Special|Spécial|Portal|Portail|File|Fichier|Help|Aide|Category|Catégorie|Template|Modèle|Talk|Discussion|User|Utilisateur|Cookie)(_|:|$)|^(Deaths_in|List_of|Liste_d|Décès_en|Cleopatra$|YouTube$|XXX|Pornhub)|^\d{4}$|^\.xxx/i;
export function parseWikiTop(json, lang) {
  const l = (typeof json === 'string' ? JSON.parse(json) : json).items[0].articles;
  return l.filter(a => !SKIP.test(a.article)).slice(0, 25).map(a => ({ label: a.article.replace(/_/g, ' ').replace(/ \([^)]*\)$/, ''), from: 'wikipedia', lang, n: a.views }));
}
// a story explains a trend when every word of the trend (3 letters or more) is in one of its headlines
function storyFor(label, texts) {
  const w = norm(label).split(' ').filter(x => x.length > 2); if (!w.length || (w.length === 1 && w[0].length < 5)) return null;
  let best = null;
  for (const { id, titles, n } of texts) { const c = titles.filter(t => w.every(x => t.includes(' ' + x + ' '))).length, k = c / titles.length * n; if (c && (!best || k > best.k)) best = { id, k }; }
  return best && best.id;
}
// one from each list in turn, no doubles; those a story explains come first (6 at most, so there is room for the rest); ten in all
export function buildTrending(lists, stories, max = 10) {
  const texts = stories.map(s => ({ id: s.id, n: Math.max(1, s.publisherCount), titles: s.articles.map(a => ' ' + norm(a.title) + ' ') }));
  const seen = new Set(), pool = [];
  for (let i = 0; i < 12; i++) for (const l of lists) {
    const x = l[i]; if (!x) continue; const k = norm(x.label); if (!k || seen.has(k)) continue; seen.add(k);
    pool.push({ label: x.label, from: x.from, ...(x.geo ? { geo: x.geo } : {}), lang: x.lang, storyId: storyFor(x.label, texts) });
  }
  const ex = [], used = new Set(); for (const p of pool) if (p.storyId && !used.has(p.storyId)) { used.add(p.storyId); ex.push(p); }
  return [...ex.slice(0, 6), ...pool.filter(p => !p.storyId)].slice(0, max);
}
