// Where the collector keeps its files: R2 bucket vigie-data (private, read by the Worker). Cloudflare KV only holds what
// the app's own settings write through the Worker (user/*, push/subs.json, push/vapid.json); the collector never writes KV.
// Files written before 2026-11-25 are still in KV: a file missing from R2 is read from there.
// "Missing" (null) and "could not be read" (throws) are kept apart, so a bad moment never replaces a file by an empty or old one.
import fs from 'node:fs';
import path from 'node:path';

export const inKV = key => /^user\//.test(key) || key === 'push/subs.json' || key === 'push/vapid.json';
const wait = ms => new Promise(r => setTimeout(r, ms));

export function cloudStore({ token, account, kvId, bucket, fetch: f = globalThis.fetch, pause = 1000 }) {
  const api = `https://api.cloudflare.com/client/v4/accounts/${account}`;
  const fromKV = new Set(); // files found only in KV: to be copied once
  let writes = 0;
  // tries 3 times; a refusal other than "slow down" or a server error is not tried again. "Slow down" (429) is the account's
  // shared limit over 5 minutes (other apps use it too), so it gets 4 tries over about 70 seconds (with pause 1000)
  async function ask(url, opts, done) {
    let last, slow = false;
    for (let i = 0; i < (slow ? 4 : 3); i++) {
      if (i) await wait(pause * (slow ? [5, 20, 45][i - 1] : i));
      try {
        const r = await f(url, { ...opts, headers: { authorization: `Bearer ${token}`, ...(opts.headers || {}) }, signal: AbortSignal.timeout(10000) });
        if (r.ok) return await done(r);
        const text = await r.text();
        // the file is missing; a missing bucket (code 10006) is an error
        if (r.status === 404 && (url.includes('/storage/kv/') || /10007|specified key does not exist/i.test(text))) return null;
        slow ||= r.status === 429;
        last = new Error(`storage ${r.status} ${text.slice(0, 160)}`);
        if (r.status !== 429 && r.status < 500) break;
      } catch (e) { last = e; }
    }
    throw last;
  }
  const read = url => ask(url, {}, r => r.json());
  const readKV = key => read(`${api}/storage/kv/namespaces/${kvId}/values/${encodeURIComponent(key)}`);
  const r2Url = key => `${api}/r2/buckets/${bucket}/objects/${key}`;
  return {
    fromKV, name: 'R2', get writes() { return writes; },
    async get(key, { old = true } = {}) {
      if (inKV(key)) return readKV(key);
      const v = await read(r2Url(key));
      if (v !== null || !old) return v;
      const k = await readKV(key);
      if (k !== null) fromKV.add(key);
      return k;
    },
    async put(key, value) {
      if (inKV(key)) throw new Error('not a collector file: ' + key);
      writes++;
      const ok = await ask(r2Url(key), { method: 'PUT', headers: { 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify(value) }, () => true);
      if (!ok) throw new Error('not written: ' + key);
    },
  };
}

export function localStore(dir) {
  let writes = 0;
  return {
    fromKV: new Set(), name: 'collector/out', get writes() { return writes; },
    async get(key) { const f = path.join(dir, key); return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null; },
    async put(key, value) { const f = path.join(dir, key); writes++; fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(value)); },
  };
}

// Writes many files, 16 at a time. Returns the keys that were not written (failed, or the deadline passed).
export async function putMany(store, entries, deadline = Infinity) {
  const queue = Object.entries(entries), left = [];
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let x; (x = queue.shift()); ) {
      if (Date.now() > deadline) { left.push(x[0]); continue; }
      try { await store.put(x[0], x[1]); } catch (e) { left.push(x[0]); if (process.env.COLLECT_ON !== 'github') console.log('not written:', x[0], String(e.message || e).slice(0, 120)); }
    }
  }));
  return left;
}
