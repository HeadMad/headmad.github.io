// RFC 8291 (Web Push encryption) + RFC 8292 (VAPID) on WebCrypto.
// No Node APIs: runs unchanged in Cloudflare Workers.

const te = new TextEncoder();

export function b64uToBytes(s) {
  s = s.replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64u(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function concat(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

// PKCS#8 wrapper around a raw 32-byte P-256 scalar. WebCrypto takes PKCS#8 for
// ECDH private keys; the raw form from VAPID/subscriptions doesn't.
const PKCS8_P256_PREFIX = new Uint8Array([
  0x30, 0x41, 0x02, 0x01, 0x00, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48,
  0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03,
  0x01, 0x07, 0x04, 0x27, 0x30, 0x25, 0x02, 0x01, 0x01, 0x04, 0x20,
]);

function importPrivateRaw(raw32) {
  return crypto.subtle.importKey(
    "pkcs8", concat(PKCS8_P256_PREFIX, raw32),
    { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]
  );
}

function importPublicRaw(raw65) {
  return crypto.subtle.importKey(
    "raw", raw65,
    { name: "ECDH", namedCurve: "P-256" }, false, []
  );
}

async function hmac(key, data) {
  const k = await crypto.subtle.importKey(
    "raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

// HKDF-Expand with L <= 32: one HMAC block, so no loop needed.
async function hkdfExpand(prk, info) {
  return hmac(prk, concat(info, new Uint8Array([0x01])));
}

/** Encrypt a push payload (RFC 8291 §3.4). Returns the aes128gcm content-coding body. */
export async function encryptPushMessage({ body, salt, asPrivate, asPublic, uaPublic, authSecret, recordSize = 4096 }) {
  const asPrivateKey = await importPrivateRaw(asPrivate);
  const uaPublicKey = await importPublicRaw(uaPublic);

  const ecdhBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: uaPublicKey }, asPrivateKey, 256
  );
  const ecdhSecret = new Uint8Array(ecdhBits);

  const prkKey = await hmac(authSecret, ecdhSecret);

  const keyInfo = concat(te.encode("WebPush: info"), new Uint8Array([0x00]), uaPublic, asPublic);
  const ikm = await hkdfExpand(prkKey, keyInfo);

  const prk = await hmac(salt, ikm);

  const cek = (await hkdfExpand(prk, concat(te.encode("Content-Encoding: aes128gcm"), new Uint8Array([0x00])))).slice(0, 16);
  const nonce = (await hkdfExpand(prk, concat(te.encode("Content-Encoding: nonce"), new Uint8Array([0x00])))).slice(0, 12);

  // padding delimiter: 0x02 for the last (and here only) record
  const padded = concat(body, new Uint8Array([0x02]));

  const aesKey = await crypto.subtle.importKey("raw", cek, { name: "AES-GCM" }, false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, tagLength: 128 }, aesKey, padded
  ));

  // header: salt(16) || rs(4) || idlen(1) || keyid(as_public)
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, recordSize, false);

  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ciphertext);
}

/* ---------- VAPID (RFC 8292) ---------- */

/**
 * Build the `Authorization` header for a push request.
 * @param {string} privateKeyB64u VAPID private key (raw 32-byte scalar)
 * @param {string} publicKeyB64u  VAPID public key (uncompressed point, 65 bytes)
 * @param {string} endpoint       subscription endpoint; its origin becomes the JWT audience
 * @param {string} subject        `mailto:` or `https:` contact, per RFC 8292
 */
export async function vapidHeader(privateKeyB64u, publicKeyB64u, endpoint, subject) {
  const key = await crypto.subtle.importKey(
    "pkcs8",
    concat(PKCS8_P256_PREFIX, b64uToBytes(privateKeyB64u)),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  const header = bytesToB64u(te.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const claims = bytesToB64u(te.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: subject,
  })));

  const sig = new Uint8Array(await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" }, key, te.encode(`${header}.${claims}`)
  ));

  return `vapid t=${header}.${claims}.${bytesToB64u(sig)}, k=${publicKeyB64u}`;
}
