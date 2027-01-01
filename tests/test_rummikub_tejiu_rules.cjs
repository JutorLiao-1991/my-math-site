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
  const ver = async () => ((await (await req('rk_tejiu')).json()) || { t: 0 }).t, t0 = await ver();
  for (const bad of [{ from: '2027-02-01', to: '2027-01-01', t }, { from: '2027/01/01', to: '2027-01-31', t }, { from: '2027-01-01', t }, { ...W, x: 1 }, { ...W, t: 5 }]) await denied({ gm_proof: { k: GM, t, was: t0 }, rk_tejiu: bad }, JSON.stringify(bad));
  assert.deepEqual(await g.clear(), { ok: true }); await q.refresh(true); assert.equal(q.win, null);
  console.log('ok 4 憑證不能重複使用、格式不對或日期顛倒會被擋；GM 可以立即關閉');

  assert.equal((await req('sync/' + GM + '/d', 'PATCH', { a: '1' })).status, 200); assert.deepEqual(await (await req('sync/' + GM + '/d')).json(), { a: '1' });
  assert.equal((await req('rk_rooms')).status, 200); assert.equal((await req('rk_rooms/r9', 'PUT', { id: 'r9' })).status, 401);
  console.log('ok 5 並排加入後，同步與連線房的規則照舊');

  /* 版本核對：寫入要附上「改的是哪一版」（現值的 t，沒有設定是 0）。改版前就開著的舊頁面不會附，存不進去也關不掉 */
  const now = async () => { const x = await (await req('rk_tejiu')).json(); return x && [x.from, x.to].join(); }, old = (w) => ({ gm_proof: { k: GM, t }, rk_tejiu: w && { ...w, t } }), LATE = { from: '2026-12-30', to: '2027-01-03' }, EARLY = { from: '2026-12-30', to: '2027-01-01' };
  await denied(old(EARLY), '沒有設定時，舊頁面也不能重新打開'); assert.equal(await now(), null);
  const a = gate(GM), b = gate(GM); await a.refresh(true); assert.deepEqual(await a.save(EARLY.from, EARLY.to), { ok: true }); await b.refresh(true); const t1 = await ver();
  assert.deepEqual(await a.save(LATE.from, LATE.to), { ok: true }); const t2 = await ver(); assert.notEqual(t1, t2);
  await denied(old(EARLY), '舊頁面儲存'); await denied(old(null), '舊頁面關閉'); await denied({ gm_proof: { k: GM, t, was: t1 }, rk_tejiu: { ...EARLY, t } }, '附了舊版本・儲存'); await denied({ gm_proof: { k: GM, t, was: t1 }, rk_tejiu: null }, '附了舊版本・關閉');
  for (const was of [0, 't', true]) await denied({ gm_proof: { k: GM, t, was }, rk_tejiu: { ...EARLY, t } }, '版本亂填 ' + was); await denied({ gm_proof: { k: NOBODY, t, was: t2 }, rk_tejiu: null }, '版本對了但不是 GM'); assert.equal(await now(), '2026-12-30,2027-01-03');
  for (const r of [await b.clear(), (await b.refresh(true), await a.save(LATE.from, '2027-01-04'), await b.save(EARLY.from, EARLY.to))]) { assert.equal(r.ok, false); assert.equal(r.stale, true); } assert.equal(await now(), '2026-12-30,2027-01-04');
  /* 兩台同時按：只有一台寫得進去，另一台收到最新值 */
  await Promise.all([a.refresh(true), b.refresh(true)]); const both = await Promise.all([a.save('2026-12-30', '2027-01-05'), b.save('2026-12-30', '2027-01-06')]), win = both.findIndex((r) => r.ok); assert.deepEqual(both.map((r) => r.ok).sort(), [false, true]); assert.ok(both[1 - win].stale); assert.equal(await now(), '2026-12-30,2027-01-0' + (5 + win));
  await b.refresh(true); assert.deepEqual(await b.clear(), { ok: true }); await a.refresh(true); assert.equal(a.win, null);
  console.log('ok 6 版本核對：舊頁面與舊版本都存不進、關不掉；兩台同時改只有一台成功');

  /* 規則還沒更新（線上目前這一版）：新頁面照樣存得進、關得掉，也會擋自己的舊畫面 */
  const before = JSON.parse(JSON.stringify(mine)), cut = before.rk_tejiu['.write'].indexOf(" && newData.parent().child('gm_proof/was')"); assert.ok(cut > 0); before.rk_tejiu['.write'] = before.rk_tejiu['.write'].slice(0, cut); delete before.gm_proof.was;
  assert.equal((await req('.settings/rules', 'PUT', { rules: { ...rooms, sync, ...before } }, own)).status, 200);
  assert.deepEqual(await a.save(EARLY.from, EARLY.to), { ok: true }); await b.refresh(true); assert.deepEqual(await a.save(LATE.from, LATE.to), { ok: true }); assert.ok((await b.clear()).stale); assert.equal(await now(), '2026-12-30,2027-01-03');
  assert.equal((await req('', 'PATCH', old(EARLY))).status, 200, '舊規則擋不住舊頁面：所以一定要更新規則'); await a.refresh(true); assert.deepEqual(await a.clear(), { ok: true });
  console.log('ok 7 規則更新前後，新頁面都能用；只有更新規則才擋得住舊頁面');
  await req('', 'PUT', null, own); console.log('Rummikub tejiu rules checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
