// Web push (RFC 8030 / 8291 / 8292) with Web Crypto only, shared by the Worker (test alert) and the collector (alerts).
// The VAPID key pair is made by the Worker on first use and kept in the private KV key push/vapid.json
// (never served at /data/, never in the repo).
const enc = new TextEncoder();
export const b64u = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const cat = (...l) => { const out = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { out.set(x, i); i += x.length; } return out; };
const SUBJECT = 'https://github.com/joelsinou/vigie-collector'; // contact address push services ask for; this file is public there, so not the app's address

export async function makeVapid() {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { publicKey: b64u(await crypto.subtle.exportKey('raw', k.publicKey)), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
}

export async function vapidHeader(endpoint, vapid, now = Date.now()) {
  const part = o => b64u(enc.encode(JSON.stringify(o)));
  const data = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SUBJECT });
  const key = await crypto.subtle.importKey('jwk', vapid.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(data));
  return `vapid t=${data}.${b64u(sig)}, k=${vapid.publicKey}`;
}

async function hkdf(salt, ikm, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

// aes128gcm body for one subscription ({p256dh, auth} as the browser gave them)
export async function encrypt(keys, text) {
  const uaPub = unb64u(keys.p256dh), auth = unb64u(keys.auth);
  const mine = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const theirs = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine.privateKey, 256));
  const ikm = await hkdf(auth, shared, cat(enc.encode('WebPush: info\0'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, asPub.length]), asPub, data);
}

// -> {ok, gone, status}. gone = the subscription no longer exists (stop using it).
export async function sendPush(sub, message, vapid, { fetcher = fetch, ttl = 6 * 3600 } = {}) {
  try {
    const body = await encrypt(sub.keys, JSON.stringify(message));
    const r = await fetcher(sub.endpoint, { method: 'POST', body, signal: AbortSignal.timeout(5000), headers: { authorization: await vapidHeader(sub.endpoint, vapid), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high' } });
    return { ok: r.status >= 200 && r.status < 300, gone: r.status === 404 || r.status === 410, status: r.status };
  } catch { return { ok: false, gone: false, status: 0 }; }
}
