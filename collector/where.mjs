// Where a collection runs (COLLECT_ON = github | pc) and what it may print. GitHub's logs of a public repo can be read by anyone,
// so there only plain counts and starter outlets are printed: never followed words, added outlets, story ids or error bodies.
export const RUN_ON = process.env.COLLECT_ON === 'github' ? 'github' : 'pc';

export function quietLog(on, out = console.log) {
  const say = on === 'github' ? () => {} : (...a) => out(...a);
  say.count = on === 'github' ? (...a) => out(...a) : () => {};
  return say;
}

// one plain line for a run that stopped: a refusal's number is useful, its text could hold private data
export function plainError(e) {
  const m = String(e?.message || e), s = /^storage (\d{3})/.exec(m);
  if (s) return `collection failed: storage answered ${s[1]}`;
  const n = /^not saved: (.*)$/.exec(m);
  if (n) return `collection failed: ${n[1].split(', ').length} file(s) not saved`;
  return `collection failed: ${e?.name || 'Error'}`;
}
if (RUN_ON === 'github') for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev, e => { console.log(plainError(e)); process.exit(1); });

export const tooSoon = (last, now, minutes) => !!last && now - new Date(last) >= 0 && now - new Date(last) < minutes * 60e3;
export const ranBy = (prev, on, now) => ({ ...(prev || {}), [on]: now.toISOString() });

// the run's deadlines, counted from its start; extend() moves the ones still to come by the time a slow step took
export function clock(start) { let extra = 0; return { extend: ms => { extra += Math.max(0, ms); }, due: ms => start + extra + ms }; }
