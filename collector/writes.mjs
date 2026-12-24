// Story files and full texts are written only when they changed (R2's free plan is about a million writes a month, shared
// by every app), and at most RUN_MAX a run as a safety: what does not fit waits for the next run.
import { createHash } from 'node:crypto';

export const RUN_MAX = 200; // 41 runs a day: at the very worst a quarter of the free plan
const hash = v => createHash('sha1').update(JSON.stringify(v)).digest('hex').slice(0, 12);
// what makes a story file worth writing again (not the score, which drifts with age at every run)
const storyHash = f => hash([f.title, f.articles.map(a => a.id), (f.developments || []).length, f.ai?.at || '', f.publisherCount, f.image?.url || '']);

export function planWrites(storyFiles, textFiles, state, now) {
  const t = now.getTime();
  // forget what the bucket has deleted since (texts after 14 days, stories after 30)
  const files = Object.fromEntries(Object.entries(state?.files || {}).filter(([k, [, at]]) => t - at < (k.startsWith('text/') ? 13 : 29) * 864e5));
  const stories = Object.entries(storyFiles).map(([k, v]) => ({ k, v, h: storyHash(v) })).filter(x => files[x.k]?.[0] !== x.h)
    .sort((a, b) => (files[a.k] ? 1 : 0) - (files[b.k] ? 1 : 0) || b.v.publisherCount - a.v.publisherCount);
  const texts = Object.entries(textFiles).filter(([k]) => !files[k]).map(([k, v]) => ({ k, v, h: '1' })); // a text never changes
  // two thirds for stories, the rest for texts; either may use what the other leaves
  const pick = stories.slice(0, Math.max(Math.ceil(RUN_MAX * 2 / 3), RUN_MAX - texts.length));
  pick.push(...texts.slice(0, Math.max(0, RUN_MAX - pick.length)));
  return {
    write: Object.fromEntries(pick.map(x => [x.k, x.v])),
    waiting: stories.length + texts.length - pick.length,
    // the memory to save once written: a file that failed keeps what was true before, so it is tried again
    state: (failed = []) => {
      const no = new Set(failed), out = { ...files };
      for (const x of pick) if (!no.has(x.k)) out[x.k] = [x.h, t];
      return { files: out };
    },
  };
}
