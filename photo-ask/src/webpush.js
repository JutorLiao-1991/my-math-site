// Web Push：RFC 8291（aes128gcm 加密）＋ RFC 8292（VAPID）。只用 WebCrypto，沒有外部套件。
import { b64url, unb64url } from "./util.js";

const enc = new TextEncoder();
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, key, length * 8));
}

const jwk = (pub, d) => ({
  kty: "EC", crv: "P-256", x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)), ...(d ? { d } : {}),
});

// test 只給單元測試注入 RFC 8291 附錄 A 的固定鹽與金鑰
export async function encryptPayload(text, p256dh, auth, test) {
  const uaPub = unb64url(p256dh), authSecret = unb64url(auth);
  const curve = { name: "ECDH", namedCurve: "P-256" };
  let asPub, asPriv;
  if (test) {
    asPub = unb64url(test.publicKey);
    asPriv = await crypto.subtle.importKey("jwk", jwk(asPub, test.privateKey), curve, false, ["deriveBits"]);
  } else {
    const pair = await crypto.subtle.generateKey(curve, true, ["deriveBits"]);
    asPub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
    asPriv = pair.privateKey;
  }
  const uaKey = await crypto.subtle.importKey("raw", uaPub, curve, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, asPriv, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = test ? unb64url(test.salt) : crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const sealed = new Uint8Array(await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce }, key, concat(enc.encode(text), new Uint8Array([2])),
  ));
  return concat(salt, new Uint8Array([0, 0, 16, 0, asPub.length]), asPub, sealed); // rs = 4096
}

export async function vapidHeader(endpoint, { publicKey, privateKey, subject }, now = Date.now()) {
  const part = (o) => b64url(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({
    aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject,
  })}`;
  const key = await crypto.subtle.importKey(
    "jwk", jwk(unb64url(publicKey), privateKey), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"],
  );
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${b64url(new Uint8Array(sig))}, k=${publicKey}`;
}

// 只對瀏覽器廠商的推播主機送請求，避免有人登記假 endpoint 讓伺服器去打別的網址
const HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.services\.mozilla\.com$/, /\.push\.apple\.com$/, /\.notify\.windows\.com$/];
export function allowedEndpoint(env, endpoint) {
  try {
    const u = new URL(endpoint);
    if (env.PUSH_TEST_ORIGIN && u.origin === env.PUSH_TEST_ORIGIN) return true; // 只有本機測試會設
    return u.protocol === "https:" && !u.port && HOSTS.some((h) => h.test(u.hostname));
  } catch { return false; }
}

export const pushReady = (env) => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

export async function pushToStudent(env, studentId, payload) {
  if (!pushReady(env)) return { sent: 0, failed: 0, reason: "尚未設定 VAPID" };
  const { results } = await env.DB.prepare("SELECT * FROM push_subscriptions WHERE student_id = ?").bind(studentId).all();
  let sent = 0, failed = 0;
  await Promise.all(results.map(async (sub) => {
    try {
      const res = await fetch(sub.endpoint, {
        method: "POST",
        headers: {
          Authorization: await vapidHeader(sub.endpoint, {
            publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT,
          }),
          "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "259200", Urgency: "normal",
        },
        body: await encryptPayload(JSON.stringify(payload), sub.p256dh, sub.auth),
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) { sent++; return; }
      failed++;
      console.error("推播失敗", res.status, (await res.text()).slice(0, 200));
      if (res.status === 404 || res.status === 410) {
        await env.DB.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").bind(sub.endpoint).run();
      }
    } catch (e) { failed++; console.error("推播失敗", e.message); }
  }));
  return { sent, failed, ...(results.length ? {} : { reason: "學生還沒開啟通知" }) };
}
