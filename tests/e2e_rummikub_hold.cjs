/* 鳩特拉密連線版：「擱置等玩家回來」與提示音的瀏覽器端到端測試（兩個真人＋一位電腦、本機 Firebase 模擬器，不連正式資料庫）。
   前置同 e2e_rummikub_online.cjs：
     python3 -m http.server 8123 --bind 127.0.0.1         （在 repo 根目錄）
     java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
     FIREBASE_SDK=…/node_modules/firebase                 （npm 的 firebase@10.7.1）
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_hold.cjs [截圖資料夾] */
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
  const pa = await A.open(); let pb = await B.open();
  for (const [p, nm] of [[pa, '阿房'], [pb, '小B']]) { await p.click('[data-do="online"]'); await p.fill('#rkName', nm); await p.click('[data-net="name"]'); await p.waitForFunction(() => document.querySelectorAll('.rcard').length === 3); }
  await pa.click('[data-net="join"][data-r="r1"]'); await pa.waitForSelector('.nseats');
  await pa.click('[data-net="cfg"][data-k="tl"][data-v="60"]');
  await pa.click('[data-net="fill"][data-v="1"]'); await pa.waitForSelector('[data-net="fill"][data-v="1"].on');
  await pb.waitForFunction(() => /真人 1\/4/.test(document.querySelector('.rcard[data-room="r1"]').innerText));
  await pb.click('[data-net="join"][data-r="r1"]'); await pb.waitForSelector('.nseats');
  await pb.click('[data-net="ready"]'); await pa.click('[data-net="ready"]');
  await pa.waitForSelector('[data-net="start"]:not([disabled])'); await pa.click('[data-net="start"]');
  for (const p of [pa, pb]) await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length >= 14 && document.querySelector('#modal').hidden);
  ok('開局：兩位真人＋一位電腦，每人 60 秒');

  /* 叮咚只在輪到自己時響：等到輪到某位真人，看那台響了 turn、另一台沒有 */
  const who = async () => { const s = await st(pa); return s.turn === s.me ? pa : (await st(pb)).turn === (await st(pb)).me ? pb : null; };
  let cur = null; for (let i = 0; i < 40 && !(cur = await who()); i++) await pa.waitForTimeout(250);
  assert.ok(cur);
  const oth = cur === pa ? pb : pa;
  await cur.waitForFunction(() => window.__snd.includes('turn'), null, { timeout: 5000 });
  assert.equal(await oth.evaluate(() => window.__snd.includes('turn')), false, '別人的回合不響');
  ok('輪到自己才叮咚，別人的回合不響');
  /* 倒數到 10 秒：自己那台響 warn，另一台不響 */
  await cur.waitForFunction(() => window.__snd.includes('warn'), null, { timeout: 55000 });
  const left = (await st(cur)).dl;
  assert.ok(left <= 10000 && left > 8500, String(left));
  assert.equal(await oth.evaluate(() => window.__snd.includes('warn')), false);
  ok('自己回合剩 10 秒時響一次警告（剩 ' + Math.round(left / 100) / 10 + ' 秒），別人不響');
  await cur.click('#bDraw');

  /* B 離線 → 30 秒後房主選「擱置等玩家回來」 */
  await pb.close();
  await pa.waitForSelector('[data-net="decide"][data-c="hold"]', { timeout: 50000 });
  assert.ok((await text(pa, '#modal')).includes('擱置等玩家回來'));
  assert.equal(await pa.locator('[data-net="decide"][data-c="bot"]').count(), 1);
  await pa.screenshot({ path: path.join(OUT, 'rk_hold_decide.png') });
  await pa.click('[data-net="decide"][data-c="hold"]');
  await pa.waitForFunction(() => /擱置中・\d+ 秒/.test(document.querySelector('#opps').innerText));
  ok('房主選擱置：名字旁顯示「' + (await text(pa, '#opps .tag:not(:empty)')) + '」');
  await pa.screenshot({ path: path.join(OUT, 'rk_hold_tag.png') });

  /* 不凍結全桌：A 和電腦照常打，輪到 B 時停住、不倒數 */
  for (let i = 0; i < 40; i++) {
    const s = await st(pa);
    if (s.held[s.turn]) break;
    if (s.turn === s.me) { await pa.waitForSelector('#bDraw:not([disabled])'); await pa.click('#bDraw'); await pa.waitForFunction((v) => window.JutorRummikubOnline.state.room.g.v > v, s.v); } else await pa.waitForTimeout(500);
  }
  let s = await st(pa);
  assert.equal(s.held[s.turn], true); assert.equal(s.dl, 0);
  await pa.waitForTimeout(2000);
  assert.equal((await st(pa)).v, s.v, '停在擱置中的玩家，不會逾時抽牌');
  assert.ok((await text(pa, '#netbar')).includes('擱置中（回來才開始計時）'));
  ok('其他人照常進行；輪到擱置中的玩家時停在他身上、不倒數');

  /* 30 秒到：再提醒房主（有提示音）；可再擱置 */
  const before = await pa.evaluate(() => window.__snd.filter((x) => x === 'warn').length);
  await pa.waitForSelector('[data-net="decide"][data-c="hold"]', { timeout: 40000 });
  assert.ok((await text(pa, '#modal')).includes('仍未回來'));
  assert.ok(await pa.evaluate((b) => window.__snd.filter((x) => x === 'warn').length > b, before));
  await pa.click('[data-net="decide"][data-c="hold"]');
  ok('30 秒到再次提醒房主（有提示音），可再擱置 30 秒');

  /* 擱置期間房主點他的名字：立刻叫出同一個對話框 */
  await pa.waitForFunction(() => document.querySelector('#modal').hidden);
  const seatB = (await st(pa)).held.indexOf(true), loc = await pa.evaluate((sb) => { const g = window.JutorRummikubOnline.state.room.g, me = window.RummikubOnline.seatOf(g, window.JutorRummikubOnline.uid); return (sb - me + g.seats.length) % g.seats.length; }, seatB);
  await pa.click(`#opps .opp[data-p="${loc}"]`);
  await pa.waitForSelector('[data-net="decide"][data-c="hold"]', { timeout: 2000 });
  ok('房主點擱置中玩家的名字，立刻叫出決策對話框');
  await pa.click('[data-net="decide"][data-c="hold"]');

  /* B 回來：自動取消擱置，從完整 60 秒開始倒數，房主端提示已回來 */
  pb = await B.open();
  await pb.waitForFunction(() => { const g = window.JutorRummikubOnline.state.room && window.JutorRummikubOnline.state.room.g; return g && !g.seats.some((_, i) => window.RummikubOnline.held(g, i)) && g.dl > 0; }, null, { timeout: 20000 });
  s = await st(pb);
  assert.equal(s.turn, s.me); assert.ok(s.dl > 55000 && s.dl <= 60000, String(s.dl));
  await pa.waitForFunction(() => /回來了/.test((document.querySelector('#rkToast') || {}).textContent || ''), null, { timeout: 5000 });
  await pb.waitForFunction(() => window.__snd.includes('turn'), null, { timeout: 5000 });
  ok('B 回來：擱置自動取消、從完整回合時間倒數（剩 ' + Math.round(s.dl / 1000) + ' 秒）、房主看到「回來了」、B 聽到叮咚');
  await pb.screenshot({ path: path.join(OUT, 'rk_hold_back.png') });

  assert.deepEqual([...A.errors, ...B.errors], []);
  ok('沒有頁面錯誤');
  await browser.close();
  console.log('Rummikub hold e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
