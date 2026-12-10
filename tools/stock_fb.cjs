'use strict';
/* 鳩特模擬股市：用管理員權限讀寫 Firebase element-uno/stk（不受資料庫規則限制）
   金鑰從環境變數 FIREBASE_SA（服務帳戶 JSON）或 FIREBASE_DB_SECRET 讀取，只在 GitHub 排程裡使用。 */
const crypto = require('crypto');
const DB = 'https://element-uno-default-rtdb.firebaseio.com/stk';

async function firebaseAuth() {
  const sa = process.env.FIREBASE_SA, secret = process.env.FIREBASE_DB_SECRET;
  if (sa && sa.trim().startsWith('{')) {
    const key = JSON.parse(sa), b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url'), now = Math.floor(Date.now() / 1000);
    const head = b64({ alg: 'RS256', typ: 'JWT' }), body = b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
    const sig = crypto.createSign('RSA-SHA256').update(head + '.' + body).sign(key.private_key).toString('base64url');
    const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }) });
    const j = await r.json();
    if (!j.access_token) throw new Error('拿不到 Firebase 存取權：' + JSON.stringify(j).slice(0, 200));
    return 'access_token=' + encodeURIComponent(j.access_token);
  }
  if (secret && secret.trim()) return 'auth=' + encodeURIComponent(secret.trim());
  return null;
}
async function fb(method, p, auth, body) {
  const r = await fetch(`${DB}/${p}.json?${auth}`, { method, headers: { 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw new Error(`Firebase ${method} ${p} 失敗：${r.status} ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

module.exports = { DB, firebaseAuth, fb };
