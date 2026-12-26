// today.json without what can be worked out again. Used by the collector (pack, and unpack of its previous run)
// and by the app (unpack; tools/build.mjs joins this file into the page without the `export` words).
// Nothing is lost by the field rules. Only when the file is still over the limit do the older articles of a
// story that has its own file give up their teaser and photo here (the story file keeps them).
export const PACK_LIMIT = 300 * 1024;
const PACK_DEFAULTS = { durationSec: null, image: null, fullText: false, paywall: false, kind: 'article', summary: '' };

export function packBytes(o) { return new TextEncoder().encode(JSON.stringify(o)).length; }

function packStory(s, names, keep, len) {
  const articles = s.articles.map((a, i) => {
    const o = { ...a };
    if (o.summary && o.summary.length > len + 1) o.summary = o.summary.slice(0, len).replace(/\s+\S*$/, '') + '…';
    if (i >= keep) { delete o.summary; delete o.image; }
    if (o.image && s.image && o.image.url === s.image.url && o.image.credit === s.image.credit) o.image = 1;
    else if (o.image) {
      if (names[o.publisherId] === undefined) names[o.publisherId] = o.image.credit;
      if (names[o.publisherId] === o.image.credit) o.image = o.image.url;
    }
    for (const [k, v] of Object.entries(PACK_DEFAULTS)) if (o[k] === v) delete o[k];
    if (o.sectionId === o.publisherId) delete o.sectionId;
    if (o.lang === s.lang) delete o.lang;
    if (s.below) { if (o.title === s.title) delete o.title; if (o.publishedAt === s.lastUpdate) delete o.publishedAt; if (o.dateGuessed === false) delete o.dateGuessed; }
    return o;
  });
  const by = new Map(s.articles.map(a => [a.id, a]));
  const developments = (s.developments || []).map(d => {
    const a = by.get(d.articleId), o = { ...d };
    if (!a) return o;
    if (o.publisherId === a.publisherId) delete o.publisherId;
    if (o.text === a.title) delete o.text;
    if (o.at === a.publishedAt) delete o.at;
    return o;
  });
  return { ...s, articles, developments };
}

// stories below the cut that match a follow (keep.mjs): what is empty is left out; those found by their place alone go without teasers and photos
const BELOW_DEFAULTS = { kicker: '', tier: 'more', score: 0, publisherCount: 1, countries: [], places: [], regions: [], topics: [], image: null, developments: [], ai: null };
function packBelow(s, names) {
  const slim = s.below === 2 ? { ...s, image: null, articles: s.articles.map(({ summary, image, ...a }) => a) } : s;
  const o = packStory(slim, names, Infinity, 160);
  for (const [k, v] of Object.entries(BELOW_DEFAULTS)) if (o[k] === undefined || JSON.stringify(o[k]) === JSON.stringify(v)) delete o[k];
  delete o.score;
  if (o.firstSeen === o.lastUpdate) delete o.firstSeen;
  return o;
}

// hasFile(id): the story has its own file, so its older teasers and photos may be left out of today.json
export function packToday(today, hasFile = () => false, limit = PACK_LIMIT) {
  // it stops there even if still a little over: more would take away what Today and offline reading need
  const steps = [[Infinity, 160], [4, 160], [3, 160], [2, 140], [2, 120]];
  let out;
  for (const [keep, len] of steps) {
    const names = {};
    const stories = today.stories.map(s => packStory(s, names, hasFile(s.id) ? keep : Infinity, len));
    out = { ...today, packed: 1, credits: names, stories };
    if (packBytes(out) <= limit) break;
  }
  return out;
}
// state/below.json: the stories kept for his follows. Private (they tell what he follows): served only by /api/below behind the passphrase
export function packLow(stories, generatedAt) { const credits = {}; return { generatedAt, packed: 1, credits, stories: stories.map(s => packBelow(s, credits)) }; }

export function unpackToday(t) {
  if (!t || !t.packed) return t;
  const { packed, credits = {}, ...rest } = t;
  const stories = t.stories.map(s0 => {
    const s = s0.below ? { ...BELOW_DEFAULTS, firstSeen: s0.lastUpdate, ...s0 } : s0;
    const articles = s.articles.map(a => {
      const o = { ...PACK_DEFAULTS, sectionId: a.publisherId, lang: s.lang, ...(s.below ? { title: s.title, publishedAt: s.lastUpdate } : {}), ...a };
      if (o.image === 1) o.image = { ...s.image };
      else if (typeof o.image === 'string') o.image = { url: o.image, credit: credits[o.publisherId] || '' };
      return o;
    });
    const by = new Map(articles.map(a => [a.id, a]));
    const developments = (s.developments || []).map(d => { const a = by.get(d.articleId); return a ? { at: a.publishedAt, text: a.title, publisherId: a.publisherId, ...d } : d; });
    return { ...s, articles, developments };
  });
  return { ...rest, stories };
}

// latest.json: the last posts of outlets that publish little (`quiet`, keep.mjs quietPosts) put back beside the others, marked `old`
export function unpackLatest(l, langOf = () => 'en') {
  if (!l || !l.quiet) return l;
  const { quiet, ...rest } = l;
  return { ...rest, items: [...(l.items || []), ...Object.entries(quiet).flatMap(([publisherId, rows]) => rows.map(([id, title, url, publishedAt, kind, sectionId, guessed]) => ({ id, publisherId, sectionId: sectionId || publisherId, title, url, lang: langOf(publisherId), publishedAt, kind: kind || 'article', dateGuessed: guessed ? true : undefined, old: true })))] };
}
