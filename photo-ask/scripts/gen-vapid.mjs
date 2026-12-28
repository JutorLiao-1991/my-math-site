// 產生 Web Push 用的 VAPID 金鑰。公開金鑰放 wrangler.toml，私密金鑰用 wrangler secret put。
import { b64url } from "../src/util.js";
const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
const pub = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
console.log(`VAPID_PUBLIC_KEY（公開，填進 wrangler.toml）\n${b64url(pub)}\n\nVAPID_PRIVATE_KEY（私密，wrangler secret put 時貼上）\n${d}`);
