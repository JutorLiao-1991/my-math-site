/* 鳩特拉密連線版：真人出牌過場動畫的瀏覽器端到端測試（兩個真人＋一位電腦、本機 Firebase 模擬器，不連正式資料庫）。
   前置同 e2e_rummikub_online.cjs：
     python3 -m http.server 8123 --bind 127.0.0.1         （在 repo 根目錄）
     java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
     FIREBASE_SDK=…/node_modules/firebase                 （npm 的 firebase@10.7.1）
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_anim.cjs [截圖資料夾] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000';
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

async function player(browser, tag) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2 });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (route) => {
    const f = path.join(SDK, path.basename(new URL(route.request().url()).pathname));
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
  });
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, (route) => route.abort());
  /* 記錄播放了哪些音效（rummikub_audio.js 的 play） */
  await ctx.addInitScript(() => {
    window.__snd = [];
    const hook = () => { const A = window.RummikubAudio; if (!A || A.__hooked) return; const p = A.play; A.play = (nm) => { window.__snd.push(nm); return p(nm); }; A.__hooked = true; };
    document.addEventListener('DOMContentLoaded', hook);
  });
  const errors = [];
  const open = async () => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(tag + ': ' + e.message));
    await page.goto(PAGE);
    await page.waitForFunction(() => window.RKNet && window.JutorRummikubOnline);
    return page;
  };
  return { ctx, open, errors };
}
const text = (p, sel) => p.locator(sel).first().innerText();
const st = (p) => p.evaluate(() => { const O = window.RummikubOnline, s = window.JutorRummikubOnline.state, g = s.room && s.room.g; return g ? { v: g.v, turn: g.turn, me: g.seats.findIndex((x) => x.uid === window.JutorRummikubOnline.uid), dl: g.dl ? g.dl - window.RKNet.now() : 0, held: g.seats.map((_, i) => O.held(g, i)), ctl: g.seats.map((x) => x.ctl) } : null; });

(async () => {
  await fetch('http://127.0.0.1:9000/.json?ns=element-uno-default-rtdb', { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  const browser = await chromium.launch();
  const A = await player(browser, 'A'), B = await player(browser, 'B');
  const pa = await A.open(), pb = await B.open();
  for (const [p, nm] of [[pa, '阿房'], [pb, '小B']]) { await p.click('[data-do="online"]'); await p.fill('#rkName', nm); await p.click('[data-net="name"]'); await p.waitForFunction(() => document.querySelectorAll('.rcard').length === 3); }
  await pa.click('[data-net="join"][data-r="r1"]'); await pa.waitForSelector('.nseats');
  await pa.click('[data-net="cfg"][data-k="tl"][data-v="60"]');
  await pa.click('[data-net="cfg"][data-k="ice"][data-v="0"]');
  await pa.click('[data-net="fill"][data-v="0"]'); await pa.waitForSelector('[data-net="fill"][data-v="0"].on');
  await pb.waitForFunction(() => /真人 1\/4/.test(document.querySelector('.rcard[data-room="r1"]').innerText));
  await pb.click('[data-net="join"][data-r="r1"]'); await pb.waitForSelector('.nseats');
  await pb.click('[data-net="ready"]'); await pa.click('[data-net="ready"]');
  await pa.waitForSelector('[data-net="start"]:not([disabled])'); await pa.click('[data-net="start"]');
  for (const p of [pa, pb]) await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length >= 14 && document.querySelector('#modal').hidden);
  ok('開局：兩位真人，每人 60 秒、不限破冰');
  /* 動畫偵測：牌組出現「被拆／目標／新組」標示就算有播 */
  for (const p of [pa, pb]) await p.evaluate(() => { window.__anim = 0; new MutationObserver(() => { if (document.querySelector('#melds .meld.brk, #melds .meld.tgt, #melds .meld.new')) window.__anim++; }).observe(document.querySelector('#melds'), { childList: true, subtree: true, attributes: true }); });

  /* 讓輪到的人出牌（找得到牌組就出，否則抽牌），直到 A 真的出了一手牌、且輪到 B */
  const actAs = (p) => p.evaluate(async () => {
    const O = window.JutorRummikubOnline, S = O.state, g = S.room.g, me = window.RummikubOnline.seatOf(g, O.uid);
    if (g.turn !== me || window.RKNet.now() < g.ts) return null;
    const mv = window.RummikubCore.aiChooseMove({ table: g.table, hand: g.hands[me], iceBroken: g.ice[me], iceBreakPoints: g.iceBreakPoints }, 'normal');
    const t0 = window.RKNet.now();
    const x = mv.action === 'play' ? await window.RKNet.act(S.rid, O.uid, { t: 'play', v: g.v, table: mv.table, hand: mv.hand }) : await window.RKNet.act(S.rid, O.uid, { t: 'draw', v: g.v });
    return { ok: x.ok, a: mv.action, t0 };
  });
  let played = null;
  for (let i = 0; i < 80 && !played; i++) {
    const turnA = await pa.evaluate(() => { const O = window.JutorRummikubOnline, g = O.state.room.g; return g.turn === window.RummikubOnline.seatOf(g, O.uid); });
    if (turnA) await pa.evaluate(() => { window.__anim = 0; });
    const r = await actAs(turnA ? pa : pb);
    if (r && r.ok && turnA && r.a === 'play') played = r;
    await pa.waitForTimeout(300);
  }
  assert.ok(played, 'A 出了一手牌');
  const g = await pb.evaluate(() => { const g = window.JutorRummikubOnline.state.room.g; return { ts: g.ts, dl: g.dl, an: g.last.an, now: window.RKNet.now() }; });
  assert.ok(g.an > 1000);
  assert.equal(g.dl - g.ts, 60000, '回合時間從動畫結束才開始');
  ok(`A 出牌：權威端記下動畫 ${g.an} ms，B 的回合從提交＋動畫後開始`);
  /* 動畫期間：B 看到過場動畫、時間停在 60 秒、還不能抽牌（理牌照常可以） */
  await pb.waitForFunction(() => window.__anim > 0, null, { timeout: 3000 });
  assert.ok((await text(pb, '#rkClock')).includes('60 秒'));
  assert.equal(await pb.locator('#bDraw').isDisabled(), true);
  await pb.click('#bSort');
  await pb.screenshot({ path: path.join(OUT, 'rk_anim_b.png') });
  ok('B 看到過場動畫；動畫期間倒數停在 60 秒、不能出牌，但可以理牌');
  /* 動畫結束：B 開始倒數、可以出牌；A 本人沒播動畫 */
  await pb.waitForSelector('#bDraw:not([disabled])', { timeout: g.an + 3000 });
  const after = await pb.evaluate(() => { const g = window.JutorRummikubOnline.state.room.g; return { now: window.RKNet.now(), ts: g.ts }; });
  assert.ok(after.now >= after.ts - 600, '動畫結束、倒數開始後才能出牌');
  await pb.waitForFunction(() => /5\d 秒/.test(document.querySelector('#rkClock').innerText), null, { timeout: 3000 });
  assert.equal(await pa.evaluate(() => window.__anim), 0, '出牌方本人不播');
  ok('動畫結束 B 才開始倒數並能出牌；A 本人沒有播動畫');

  /* 重新整理（重連）不重播舊動畫 */
  await pb.click('#bDraw');
  await pa.waitForFunction(() => { const O = window.JutorRummikubOnline, g = O.state.room.g; return g.turn === window.RummikubOnline.seatOf(g, O.uid); });
  /* B 前面可能出過牌，手牌不一定有 14 張：重連後要和房間裡的張數相同 */
  const left = await pa.evaluate(() => { const O = window.JutorRummikubOnline, g = O.state.room.g; return g.hands[g.seats.findIndex((x) => x.k === 'h' && x.uid !== O.uid)].length; });
  await pb.close();
  const pb2 = await B.open();
  await pb2.waitForFunction((k) => document.querySelectorAll('#hand .tile').length === k && document.querySelector('#modal').hidden, left, { timeout: 15000 });
  await pb2.evaluate(() => { window.__anim = 0; new MutationObserver(() => { if (document.querySelector('#melds .meld.brk, #melds .meld.tgt, #melds .meld.new')) window.__anim++; }).observe(document.querySelector('#melds'), { childList: true, subtree: true, attributes: true }); });
  await pb2.waitForTimeout(1500);
  assert.equal(await pb2.evaluate(() => window.__anim), 0);
  ok('重新開啟頁面不重播舊動畫');

  assert.deepEqual([...A.errors, ...B.errors], []);
  ok('沒有頁面錯誤');
  await browser.close();
  console.log('Rummikub anim e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
