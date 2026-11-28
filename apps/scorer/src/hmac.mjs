// Request signing between the API and the scorer worker. Shared by server.mjs and the API's scorer-client.ts.
//   x-hue-timestamp: unix milliseconds
//   x-hue-signature: hex HMAC-SHA256(SCORER_SECRET, `${timestamp}.${METHOD} ${path}.${body}`)
// A request is rejected when the signature is wrong, the timestamp is more than 5 minutes off, or the exact
// signature was already seen within that window (replay).
import crypto from 'node:crypto';

export const MAX_SKEW_MS = 5 * 60 * 1000;
export const MIN_SECRET_LEN = 32;

export function sign(secret, timestamp, method, urlPath, body) {
  return crypto.createHmac('sha256', secret).update(`${timestamp}.${method.toUpperCase()} ${urlPath}.`).update(body).digest('hex');
}

export function signedHeaders(secret, method, urlPath, body, now = Date.now()) {
  return { 'x-hue-timestamp': String(now), 'x-hue-signature': sign(secret, now, method, urlPath, body) };
}

/** Returns a verifier with its own replay cache. */
export function createVerifier(secret) {
  if (!secret || secret.length < MIN_SECRET_LEN) throw new Error(`SCORER_SECRET must be at least ${MIN_SECRET_LEN} characters`);
  const seen = new Map(); // signature -> expiry
  return function verify({ method, path: urlPath, headers, body, now = Date.now() }) {
    const tsRaw = headers['x-hue-timestamp'];
    const sig = headers['x-hue-signature'];
    if (typeof tsRaw !== 'string' || typeof sig !== 'string' || !/^\d{1,16}$/.test(tsRaw) || !/^[0-9a-f]{64}$/.test(sig)) return { ok: false, reason: 'missing or malformed signature' };
    const ts = Number(tsRaw);
    if (Math.abs(now - ts) > MAX_SKEW_MS) return { ok: false, reason: 'timestamp outside the allowed window' };
    const expected = Buffer.from(sign(secret, ts, method, urlPath, body), 'hex');
    const given = Buffer.from(sig, 'hex');
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return { ok: false, reason: 'bad signature' };
    for (const [k, exp] of seen) if (exp < now) seen.delete(k);
    if (seen.has(sig)) return { ok: false, reason: 'replayed request' };
    seen.set(sig, now + MAX_SKEW_MS);
    return { ok: true };
  };
}
