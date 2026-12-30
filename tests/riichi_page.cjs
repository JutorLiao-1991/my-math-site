/* 日式麻將瀏覽器測試共用：擋掉外部連線，資料庫改成假的。gm＝這台裝置帶著登記過的同步碼（測試模式只有 GM 打得開）。
   回傳 db：sent 是送往資料庫的要求；codes 是登記過的 GM 同步碼，down＝資料庫連不上，測試中可以改。 */
'use strict';
const CODE = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG';
async function fake(ctx, gm = false, host = '127.0.0.1') {
  const db = { sent: [], codes: [CODE], down: false };
  await ctx.route((u) => u.hostname !== host, (r) => {
    const u = new globalThis.URL(r.request().url()); if (!u.hostname.endsWith('firebaseio.com') || db.down) return r.abort();
    db.sent.push(r.request().method() + ' ' + u.pathname); const g = /^\/gm_keys\/(\w+)\.json$/.exec(u.pathname);
    return r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: g && db.codes.includes(g[1]) ? 'true' : 'null' });
  });
  if (gm) await ctx.addInitScript((c) => { if (!sessionStorage.gmSet) { sessionStorage.gmSet = 1; localStorage.setItem('jutor-sync-v1', JSON.stringify({ code: c })); } }, CODE);
  return db;
}
module.exports = { CODE, fake };
