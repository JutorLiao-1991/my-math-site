/* 鳩特拉密連線版：瀏覽器端到端測試（兩個獨立瀏覽器身分＋本機 Firebase 模擬器，不連正式資料庫）。
   前置：
     python3 -m http.server 8123 --bind 127.0.0.1         （在 repo 根目錄）
     java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
     FIREBASE_SDK=…/node_modules/firebase                 （npm 的 firebase@10.7.1，用來取代 gstatic 的 CDN 檔）
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_online.cjs [截圖資料夾] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

async function player(browser, tag) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 1 });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://127.0.0.1:8123' });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (route) => {
    const f = path.join(SDK, path.basename(new URL(route.request().url()).pathname));
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
  });
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, (route) => route.abort());   /* 絕不碰正式資料庫（含既有的瀏覽次數統計） */
  const errors = [];
  const open = async () => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(tag + ': ' + e.message));
    await page.goto(PAGE);
    await page.waitForFunction(() => window.RKNet && window.JutorRummikubOnline);
    return page;
  };
  return { ctx, open, errors, tag };
}
const text = (p, sel) => p.locator(sel).first().innerText();

(async () => {
  const browser = await chromium.launch();
  const A = await player(browser, 'A'), B = await player(browser, 'B');
  const pa = await A.open(); let pb = await B.open();

  /* 建房 */
  await pa.click('[data-do="online"]');
  await pa.fill('#rkName', '阿房');
  await pa.click('[data-net="create"]');
  await pa.waitForSelector('#rkCodeShow');
  const code = (await text(pa, '#rkCodeShow')).trim();
  assert.match(code, /^[2-9A-HJ-NP-Z]{6}$/);
  ok('房主建立房間，代碼 ' + code);
  await pa.click('[data-net="copy"]');
  assert.equal(await pa.evaluate(() => navigator.clipboard.readText()), code);
  ok('複製房間代碼');

  /* 房主設定：30 秒、30 點破冰開、補 1 位電腦 */
  await pa.click('[data-net="cfg"][data-k="tl"][data-v="30"]');
  await pa.click('[data-net="fill"][data-v="1"]');
  await pa.waitForSelector('[data-net="fill"][data-v="1"].on');

  /* 加入：錯誤代碼、正確代碼 */
  await pb.click('[data-do="online"]');
  await pb.fill('#rkName', '小B');
  await pb.fill('#rkCode', 'ZZZZ');
  await pb.click('[data-net="join"]');
  await pb.waitForFunction(() => /6 碼/.test(document.querySelector('#rkErr').textContent));
  await pb.fill('#rkCode', 'ZZZZZZ' === code ? 'YYYYYY' : 'ZZZZZZ');
  await pb.click('[data-net="join"]');
  await pb.waitForFunction(() => /找不到/.test(document.querySelector('#rkErr').textContent));
  ok('代碼格式錯誤／找不到房間都有提示');
  await pb.fill('#rkCode', code.toLowerCase());
  await pb.click('[data-net="join"]');
  await pb.waitForSelector('#rkCodeShow');
  await pb.waitForSelector('[data-net="cfg"][data-k="tl"][data-v="30"].on[disabled]');
  await pa.waitForFunction(() => document.querySelectorAll('.mems li').length === 3);
  ok('玩家用代碼加入；房主設定同步且非房主不能改');
  await pa.screenshot({ path: path.join(OUT, 'rk_lobby_host.png') });
  await pb.screenshot({ path: path.join(OUT, 'rk_lobby_guest.png') });

  /* 開局 */
  await pa.click('[data-net="start"]');
  for (const p of [pa, pb]) await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length >= 14 && document.querySelector('#modal').hidden);
  const bar = await text(pa, '#netbar');
  assert.ok(bar.includes(code) && bar.includes('30 點破冰：開') && bar.includes('每人 30 秒'), bar);
  assert.equal(await pa.locator('#opps .opp').count(), 2);
  ok('開局：雙方 14 張、房間資訊顯示規則與倒數');
  await pa.screenshot({ path: path.join(OUT, 'rk_game_host.png') });

  /* 走幾手：輪到誰就抽牌（電腦由房主那台自動出） */
  const st = (p) => p.evaluate(() => { const s = window.JutorRummikubOnline.state, g = s.room && s.room.g; return g ? { v: g.v, turn: g.turn, seat: g.seats.findIndex((x) => x.uid === window.JutorRummikubOnline.uid), pool: g.pool.length, ctl: g.seats.map((x) => x.ctl), status: g.status } : null; });
  for (let k = 0; k < 6; k++) {
    const s = await st(pa), sa = s, sb = await st(pb);
    assert.equal(sa.v, sb.v);
    const mine = sa.turn === sa.seat ? pa : sb.turn === sb.seat && sb.ctl[sb.seat] === 'h' ? pb : null;
    if (mine) { await mine.waitForSelector('#bDraw:not([disabled])'); await mine.click('#bDraw'); }
    await pa.waitForFunction((v) => window.JutorRummikubOnline.state.room.g.v > v, s.v, { timeout: 15000 });
    await pb.waitForFunction((v) => window.JutorRummikubOnline.state.room.g.v > v, s.v, { timeout: 15000 });
  }
  const sa = await st(pa), sb = await st(pb);
  assert.equal(sa.v, sb.v); assert.equal(sa.pool, sb.pool);
  ok('6 手後兩台版本與牌堆一致（v=' + sa.v + '）');
  /* 非自己回合按鈕不可用 */
  const other = sa.turn === sa.seat ? pb : pa;
  assert.equal(await other.locator('#bDraw').isDisabled(), true);
  ok('不是自己的回合不能抽牌／出牌');

  /* 斷線：B 關掉分頁 → A 看到保留倒數 → 30 秒後房主選「由電腦接管」 */
  await pb.close();
  await pa.waitForFunction(() => /斷線/.test(document.querySelector('#netbar').innerText), null, { timeout: 15000 });
  ok('B 斷線，A 看到保留座位倒數：' + (await text(pa, '#netbar')).replace(/\s+/g, ' '));
  await pa.screenshot({ path: path.join(OUT, 'rk_drop_countdown.png') });
  await pa.waitForSelector('[data-net="decide"][data-c="bot"]', { timeout: 45000 });
  await pa.screenshot({ path: path.join(OUT, 'rk_drop_decide.png') });
  ok('滿 30 秒跳出房主決定（等待／電腦接管／移除／結束）');
  await pa.click('[data-net="decide"][data-c="bot"]');
  await pa.waitForFunction(() => /電腦代打/.test(document.querySelector('#opps').innerText));
  ok('電腦接管 B 的座位');

  /* B 重新打開頁面：自動帶到線上選單，回到房間，收回座位 */
  pb = await B.open();
  await pb.waitForSelector('[data-net="rejoin"]', { timeout: 10000 });
  await pb.click('[data-net="rejoin"]');
  await pb.waitForSelector('#netbar [data-net="reclaim"]', { timeout: 15000 });
  await pb.screenshot({ path: path.join(OUT, 'rk_reclaim.png') });
  if (process.env.RK_DEBUG) for (let i = 0; i < 6; i++) { console.log('dbg', JSON.stringify(await pa.evaluate(() => { const S = window.JutorRummikubOnline.state, g = S.room.g; return { v: g.v, turn: g.turn, ctl: g.seats.map((x) => x.ctl).join(''), dl: Math.round((g.dl - window.RKNet.now()) / 1000), botV: S.botV, toV: S.toV, vis: document.visibilityState }; }))); await sleep(1000); }
  await pb.click('#netbar [data-net="reclaim"]');
  await pa.waitForFunction(() => !/電腦代打/.test(document.querySelector('#opps').innerText), null, { timeout: 10000 });
  ok('B 重連回原對局並收回座位');

  /* 逾時：等到輪到 B 且 B 不動，30 秒後自動抽牌並換人 */
  await pb.waitForFunction(() => { const s = window.JutorRummikubOnline.state, g = s.room.g; return g.seats[g.turn].uid === window.JutorRummikubOnline.uid; }, null, { timeout: 60000 });
  const before = await st(pb);
  await pb.waitForFunction((v) => { const g = window.JutorRummikubOnline.state.room.g; return g.v > v && g.last.a === 'timeout'; }, before.v, { timeout: 40000 });
  ok('B 逾時：自動抽一張並換下一位');

  /* 房主結束對局 → 回房間 */
  await pa.click('#bRestart');
  await pa.click('[data-net="abort"]');
  await pa.click('[data-net="abortyes"]');
  await pb.waitForFunction(() => /房主結束了這一局/.test(document.querySelector('#modal').innerText));
  await pa.click('[data-net="next"]');
  await pb.waitForSelector('#rkCodeShow');
  ok('房主結束對局（不計排行榜）並帶大家回房間');
  await pb.click('[data-net="rank"]');
  await pb.waitForFunction(() => !/讀取中/.test(document.querySelector('#rkRank').innerText));
  await pb.screenshot({ path: path.join(OUT, 'rk_rank.png') });
  ok('排行榜可開啟：' + (await text(pb, '#rkRank')).slice(0, 40));

  assert.deepEqual([...A.errors, ...B.errors], []);
  ok('沒有頁面錯誤');
  await browser.close();
  console.log('Rummikub online e2e passed');
})().catch(async (e) => { console.error(e); process.exit(1); });
