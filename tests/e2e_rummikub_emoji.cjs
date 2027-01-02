/* 鳩特拉密連線版：emoji 同步的瀏覽器端到端測試（兩個真人＋一位電腦、本機 Firebase 模擬器，不連正式資料庫）。
   前置同 e2e_rummikub_online.cjs：
     python3 -m http.server 8123 --bind 127.0.0.1         （在 repo 根目錄）
     java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
     FIREBASE_SDK=…/node_modules/firebase                 （npm 的 firebase@10.7.1）
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_emoji.cjs [截圖資料夾] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000';
const DB = 'http://127.0.0.1:9000', NS = 'ns=element-uno-default-rtdb', owner = { Authorization: 'Bearer owner' };
const rules = fs.readFileSync(path.join(__dirname, '../firebase/rummikub.database.rules.json'), 'utf8');
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

async function player(browser, tag) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2 });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (route) => {
    const f = path.join(SDK, path.basename(new URL(route.request().url()).pathname));
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
  });
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, (route) => route.abort());
  /* 記錄每一次出現的泡泡（含已消失的）與 pop 聲（元件的起音頻率是 380 → 920） */
  await ctx.addInitScript(() => {
    window.__seen = []; window.__pop = 0;
    const r = AudioParam.prototype.exponentialRampToValueAtTime; AudioParam.prototype.exponentialRampToValueAtTime = function (v, t) { if (v === 920) window.__pop++; return r.call(this, v, t); };
    new MutationObserver((ms) => { for (const m of ms) for (const e of m.addedNodes) if (e.classList && e.classList.contains('je-bubble')) window.__seen.push(e.dataset.player + e.textContent); }).observe(document, { childList: true, subtree: true });
  });
  const errors = [];
  const open = async () => {
    const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(tag + ': ' + e.message));
    await page.goto(PAGE); await page.waitForFunction(() => window.RKNet && window.JutorRummikubOnline); return page;
  };
  return { open, errors };
}
const inGame = (p) => p.waitForFunction(() => document.querySelectorAll('#hand .tile').length >= 14 && document.querySelector('#modal').hidden);
const say = async (p, e) => { await p.click('.je-btn'); await p.click(`.je-menu [data-emoji="${e}"]`); };
const bub = (p, id) => p.locator(`.je-bubble[data-player="${id}"]`);
const gone = (p) => p.waitForFunction(() => !document.querySelector('.je-bubble'));
const seen = (p) => p.evaluate(() => window.__seen);
const uidOf = (p) => p.evaluate(() => window.JutorRummikubOnline.uid);
/* 對方在這台畫面上的座位（以自己為 0） */
const seatOn = (p, uid) => p.evaluate((u) => { const g = window.JutorRummikubOnline.state.room.g, s = (x) => g.seats.findIndex((y) => y.uid === x); return 'p' + ((s(u) - s(window.JutorRummikubOnline.uid) + g.seats.length) % g.seats.length); }, uid);

(async () => {
  assert.equal((await fetch(`${DB}/.settings/rules.json?${NS}`, { method: 'PUT', headers: owner, body: rules })).status, 200);   /* 用 repo 裡的正式規則跑 */
  await fetch(`${DB}/.json?${NS}`, { method: 'DELETE', headers: owner });
  const browser = await chromium.launch(), A = await player(browser, 'A'), B = await player(browser, 'B');
  const pa = await A.open(), pb = await B.open();
  for (const [p, nm] of [[pa, '阿房'], [pb, '小B']]) { await p.click('[data-do="online"]'); await p.fill('#rkName', nm); await p.click('[data-net="name"]'); await p.waitForFunction(() => document.querySelectorAll('.rcard').length === 3); }
  await pa.click('[data-net="join"][data-r="r1"]'); await pa.waitForSelector('.nseats');
  await pa.click('[data-net="cfg"][data-k="tl"][data-v="60"]');
  await pa.click('[data-net="fill"][data-v="1"]'); await pa.waitForSelector('[data-net="fill"][data-v="1"].on');
  await pb.waitForFunction(() => /真人 1\/4/.test(document.querySelector('.rcard[data-room="r1"]').innerText));
  await pb.click('[data-net="join"][data-r="r1"]'); await pb.waitForSelector('.nseats');
  await pb.click('[data-net="ready"]'); await pa.click('[data-net="ready"]');
  await pa.waitForSelector('[data-net="start"]:not([disabled])'); await pa.click('[data-net="start"]');
  await inGame(pa); await inGame(pb);
  const ua = await uidOf(pa), ub = await uidOf(pb), aOnB = await seatOn(pb, ua), bOnA = await seatOn(pa, ub);
  for (const p of [pa, pb]) assert.deepEqual(await p.locator('.je-btn').evaluateAll((b) => b.map((x) => x.dataset.player)), ['p0']);
  ok('每台只有自己那一席有按鈕');

  await say(pa, '👍'); await bub(pb, aOnB).waitFor(); assert.equal(await bub(pb, aOnB).textContent(), '👍');
  await say(pa, '🦔'); await pb.waitForFunction((id) => document.querySelector(`.je-bubble[data-player="${id}"]`).textContent === '🦔', aOnB);
  await pb.screenshot({ path: path.join(OUT, 'rk_emoji_remote.png') }); await pa.screenshot({ path: path.join(OUT, 'rk_emoji_own.png') });
  await say(pb, '🔥'); await bub(pa, bOnA).waitFor();
  assert.equal(await pa.locator('.je-bubble').count(), 2);
  ok('送出即時出現在對方畫面的正確座位；冷卻中換圖同步；兩人同時顯示');
  await gone(pa); await gone(pb);
  assert.deepEqual(await seen(pa), ['p0👍', bOnA + '🔥']); assert.deepEqual(await seen(pb), [aOnB + '👍', 'p0🔥']);
  assert.equal(await pa.evaluate(() => window.__pop), 2); assert.equal(await pb.evaluate(() => window.__pop), 2);
  ok('自己送的不重播；時間到都消失');

  const pres = await (await fetch(`${DB}/rk_pres/r1.json?${NS}`, { headers: owner })).json(), room = await (await fetch(`${DB}/rk_rooms/r1.json?${NS}`, { headers: owner })).text();
  assert.deepEqual(Object.keys(pres[ua]).sort(), ['em', 'on', 't']); assert.deepEqual(Object.keys(pres[ua].em).sort(), ['e', 't']); assert.equal(pres[ua].em.e, '🦔');
  assert.ok(!room.includes('🦔') && !room.includes('🔥'));
  ok('資料庫只留最後一個（誰＋emoji＋時間），房間節點沒有表情紀錄');

  /* 泡泡還在時牌局推進：同步重畫不會清掉 */
  for (let i = 0; i < 60; i++) { if (await pa.locator('#bDraw').isEnabled() || await pb.locator('#bDraw').isEnabled()) break; await pa.waitForTimeout(250); }
  const cur = await pa.locator('#bDraw').isEnabled() ? pa : pb, oth = cur === pa ? pb : pa, curOnOth = cur === pa ? aOnB : bOnA;
  await say(cur, '😂'); await bub(oth, curOnOth).waitFor(); const v = await oth.evaluate(() => window.JutorRummikubOnline.state.room.g.v);
  await cur.click('#bDraw'); await oth.waitForFunction((x) => window.JutorRummikubOnline.state.room.g.v > x, v);
  assert.equal(await bub(oth, curOnOth).count(), 1); assert.equal(await bub(cur, 'p0').count(), 1);
  ok('牌局同步重畫時泡泡與按鈕保留');
  await gone(pa); await gone(pb);

  /* 重新整理：剛剛（5 秒內）送的也不重播，之後的新表情照常 */
  await say(pa, '😢'); await bub(pb, aOnB).waitFor(); await pb.reload(); await inGame(pb);
  await pb.waitForTimeout(1200); assert.deepEqual(await seen(pb), []);
  await pa.waitForTimeout(1000); await say(pa, '🙏'); await bub(pb, aOnB).waitFor(); assert.deepEqual(await seen(pb), [aOnB + '🙏']);
  ok('重新整理回到對局：舊的不重播，新的照常顯示'); await gone(pb);
  for (const e of ['😊', '🤷']) { await pb.waitForTimeout(300); await say(pb, e); await bub(pa, bOnA).waitFor(); assert.equal(await bub(pa, bOnA).textContent(), e); await gone(pa); await gone(pb); }
  ok('新加的 😊、🤷 也會同步');

  /* 直接寫房間資料：清單外內容、不認識的玩家、過期的都不顯示，也不會變成 HTML */
  const put = (u, e, t) => fetch(`${DB}/rk_pres/r1/${u}.json?${NS}`, { method: 'PATCH', headers: owner, body: JSON.stringify({ on: true, t: Date.now(), em: { e, t } }) });
  await put(ua, '<img src=x onerror="window.__xss=1">', Date.now()); await pb.waitForTimeout(300);
  await put(ua, '哈囉', Date.now()); await pb.waitForTimeout(300); await put('ustranger000', '👍', Date.now()); await pb.waitForTimeout(300);
  await put(ua, '👍', Date.now() - 60000); await pb.waitForTimeout(300);
  assert.deepEqual(await seen(pb), [aOnB + '🙏', 'p0😊', 'p0🤷']); assert.equal(await pb.evaluate(() => window.__xss), undefined); assert.equal(await pb.locator('#opps img').count(), 0);
  ok('清單外內容、不認識的玩家、過期的表情一律忽略');

  /* 靜音（rk_mute）：照樣顯示但不響 */
  await pb.click('#bSnd'); assert.equal(await pb.evaluate(() => localStorage.getItem('rk_mute')), '1');
  const c = await pb.evaluate(() => window.__pop); await say(pa, '😴'); await bub(pb, aOnB).waitFor(); assert.equal(await pb.evaluate(() => window.__pop), c);
  ok('音效跟隨 rk_mute');

  assert.deepEqual([...A.errors, ...B.errors], []); await browser.close(); console.log('Rummikub emoji e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
