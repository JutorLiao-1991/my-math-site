/* 特鳩模式開放期間：對 Firebase 模擬器驗證安全規則（firebase/rummikub_tejiu.database.rules.json）與真正的讀寫程式。
   前置：模擬器開在 127.0.0.1:9000。執行：node tests/test_rummikub_tejiu_rules.cjs（用自己的命名空間，不碰正式資料庫） */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const Gate = require('../games/rummikub_tejiu_gate.js');
const NS = 'tejiu-rules-test', H = 'http://' + (process.env.RK_EMULATOR || '127.0.0.1:9000');
const url = (p) => `${H}/${p}.json?ns=${NS}`, own = { Authorization: 'Bearer owner' };
const req = (p, method = 'GET', v, headers = {}) => fetch(url(p), { method, headers, body: v === undefined ? undefined : JSON.stringify(v) });
const GM = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG', NOBODY = 'JTZZZZYYYYXXXXWWWWVVVVUUUUTTTT', t = { '.sv': 'timestamp' };
const W = { from: '2027-01-01', to: '2027-01-31', t };
function gate(code) { const m = { 'jutor-sync-v1': code && JSON.stringify({ code }) }; return Gate.make({ fetch, now: () => Date.now(), get: (k) => m[k] || null, set: (k, v) => { m[k] = v; }, url }); }

(async () => {
  const mine = JSON.parse(fs.readFileSync(path.join(__dirname, '../firebase/rummikub_tejiu.database.rules.json'), 'utf8'));
  const rooms = JSON.parse(fs.readFileSync(path.join(__dirname, '../firebase/rummikub.database.rules.json'), 'utf8')).rules;
  const sync = { $code: { '.read': '$code.length >= 24', '.write': '$code.length >= 24' } };           /* 代表既有的同步規則：和新規則並排 */
  const r = await req('.settings/rules', 'PUT', { rules: { ...rooms, sync, ...mine } }, own); assert.equal(r.status, 200, await r.text());
  await req('', 'PUT', { gm_keys: { [GM]: true, JTOFFOFFOFFOFFOFFOFFOFFOFFOFF: false } }, own);
  const denied = async (body, why) => { const x = await req('', 'PATCH', body); assert.equal(x.status, 401, why); };

  assert.equal(await (await req('gm_keys/' + GM)).json(), true); assert.equal(await (await req('gm_keys/' + NOBODY)).json(), null);
  assert.equal((await req('gm_keys')).status, 401); assert.equal((await req('gm_proof')).status, 401); assert.equal((await req('')).status, 401);
  assert.equal((await req('gm_keys/' + NOBODY, 'PUT', true)).status, 401); assert.equal((await req('gm_keys/' + GM, 'DELETE')).status, 401);
  console.log('ok 1 GM 名單不能列出、不能從網頁登記或刪除；只能查自己手上那一組');

  await denied({ rk_tejiu: W }, '沒附同步碼'); await denied({ gm_proof: { k: NOBODY, t }, rk_tejiu: W }, '沒登記的同步碼'); await denied({ gm_proof: { k: 'JTOFFOFFOFFOFFOFFOFFOFFOFFOFF', t }, rk_tejiu: W }, '登記成 false');
  await denied({ gm_proof: { t }, rk_tejiu: W }); await denied({ gm_proof: { k: GM + '/x', t }, rk_tejiu: W });
  console.log('ok 2 一般玩家、自己產生同步碼的人都寫不進開放期間');

  const g = gate(GM); await g.refresh(true); assert.equal(g.gm, true); assert.equal(g.win, null); assert.equal(g.allowed(), true);
  assert.deepEqual(await g.save('2027-01-01', '2027-01-31'), { ok: true });
  const v = await (await req('rk_tejiu')).json(); assert.equal(v.from, '2027-01-01'); assert.equal(v.to, '2027-01-31'); assert.ok(Math.abs(v.t - Date.now()) < 5000); assert.ok(!JSON.stringify(v).includes('JT'));
  const p = gate(NOBODY); await p.refresh(true); assert.equal(p.gm, false); assert.deepEqual(p.win, { from: '2027-01-01', to: '2027-01-31' }); assert.equal((await p.save('2027-01-01', '2027-12-31')).ok, false);
  const q = gate(''); await q.refresh(true); assert.deepEqual(q.win, p.win); assert.equal(q.gm, false);
  console.log('ok 3 GM 寫得進去，所有裝置都讀得到，公開資料裡沒有同步碼');

  await denied({ rk_tejiu: { ...W, to: '2027-12-31' } }, 'GM 寫過之後，別人不能沿用留下的憑證'); assert.equal((await req('rk_tejiu', 'PUT', W)).status, 401); assert.equal((await req('rk_tejiu', 'DELETE')).status, 401);
  for (const bad of [{ from: '2027-02-01', to: '2027-01-01', t }, { from: '2027/01/01', to: '2027-01-31', t }, { from: '2027-01-01', t }, { ...W, x: 1 }, { ...W, t: 5 }]) await denied({ gm_proof: { k: GM, t }, rk_tejiu: bad }, JSON.stringify(bad));
  assert.deepEqual(await g.clear(), { ok: true }); await q.refresh(true); assert.equal(q.win, null);
  console.log('ok 4 憑證不能重複使用、格式不對或日期顛倒會被擋；GM 可以立即關閉');

  assert.equal((await req('sync/' + GM + '/d', 'PATCH', { a: '1' })).status, 200); assert.deepEqual(await (await req('sync/' + GM + '/d')).json(), { a: '1' });
  assert.equal((await req('rk_rooms')).status, 200); assert.equal((await req('rk_rooms/r9', 'PUT', { id: 'r9' })).status, 401);
  console.log('ok 5 並排加入後，同步與連線房的規則照舊');
  await req('', 'PUT', null, own); console.log('Rummikub tejiu rules checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
