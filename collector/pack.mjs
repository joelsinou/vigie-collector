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

export function unpackToday(t) {
  if (!t || !t.packed) return t;
  const { packed, credits = {}, ...rest } = t;
  const stories = t.stories.map(s => {
    const articles = s.articles.map(a => {
      const o = { ...PACK_DEFAULTS, sectionId: a.publisherId, lang: s.lang, ...a };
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
