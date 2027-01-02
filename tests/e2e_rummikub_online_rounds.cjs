/* 鳩特拉密連線版：多局賽（一／三／五局）瀏覽器端到端測試（兩個獨立瀏覽器身分＋本機 Firebase 模擬器，不連正式資料庫）。
   前置同 e2e_rummikub_online.cjs：
     python3 -m http.server 8123 --bind 127.0.0.1         （在 repo 根目錄）
     java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
     FIREBASE_SDK=…/node_modules/firebase                 （npm 的 firebase@10.7.1，用來取代 gstatic 的 CDN 檔）
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_online_rounds.cjs [截圖資料夾]
   每一局用模擬器把「輪到的人」手牌換成一組順子，再由他自己的頁面送出出完牌，測局間流程、先手輪替、累計與整場結算畫面。 */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const C = require('../games/rummikub_core.js'), O = require('../games/rummikub_online_core.js');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000&ceremony=0';   /* 開季 14 天內會播頒獎典禮蓋住畫面，這裡關掉，哪一天跑都一樣 */
const DB = 'http://127.0.0.1:9000', NS = 'ns=element-uno-default-rtdb', owner = { Authorization: 'Bearer owner' };
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

async function player(browser, tag) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2 });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (route) => {
    const f = path.join(SDK, path.basename(new URL(route.request().url()).pathname));
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
  });
  /* 絕不碰正式資料庫：REST 讀取導到本機模擬器，其他一律擋掉 */
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() !== 'GET' || u.hostname !== 'element-uno-default-rtdb.firebaseio.com' || !u.pathname.endsWith('.json')) return route.abort();
    u.searchParams.set('ns', 'element-uno-default-rtdb');
    const r = await fetch(`${DB}${u.pathname}?${u.searchParams}`);
    route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
  });
  const errors = [];
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(tag + ': ' + e.message));
  await page.goto(PAGE);
  await page.waitForFunction(() => window.RKNet && window.JutorRummikubOnline);
  return { ctx, page, errors };
}
const text = (p, sel) => p.locator(sel).first().innerText();
const room = async () => O.normRoom(await (await fetch(`${DB}/rk_rooms/r1.json?${NS}`, { headers: owner })).json());
const uidOf = (p) => p.evaluate(() => window.JutorRummikubOnline.uid);

(async () => {
  await fetch(`${DB}/.json?${NS}`, { method: 'DELETE', headers: owner });          /* 乾淨的模擬器 */
  await require('./emu_rules.cjs')(['rummikub', 'rank_weight']);                     /* 自己載入規則，不受前一支測試影響 */
  const browser = await chromium.launch();
  const A = await player(browser, 'A'), B = await player(browser, 'B');
  const pa = A.page, pb = B.page;
  for (const [p, nm] of [[pa, '阿房'], [pb, '小B']]) {
    await p.click('[data-do="online"]'); await p.fill('#rkName', nm); await p.click('[data-net="name"]');
    await p.waitForFunction(() => document.querySelectorAll('.rcard').length === 3);
  }
  await pa.click('[data-net="join"][data-r="r1"]'); await pa.waitForSelector('.nseats');

  /* 房主設定：局數放在房間設定第一列（沿用同一種分段按鈕），預設一局 */
  assert.deepEqual(await pa.locator('[data-net="cfg"][data-k="rds"]').allInnerTexts(), ['一局', '三局', '五局']);
  assert.equal(await pa.locator('[data-net="cfg"][data-k="rds"].on').innerText(), '一局');
  await pa.click('[data-net="fill"][data-v="0"]');
  await pa.click('[data-net="cfg"][data-k="tl"][data-v="0"]');
  await pa.click('[data-net="cfg"][data-k="ice"][data-v="0"]');
  await pa.click('[data-net="cfg"][data-k="rds"][data-v="3"]');
  await pa.waitForSelector('[data-net="cfg"][data-k="rds"][data-v="3"].on');
  assert.ok((await text(pa, '#modal')).includes('本場：三局'));
  /* 大廳卡片也看得到局數 */
  await pb.waitForFunction(() => /三局/.test(document.querySelector('.rcard[data-room="r1"]').innerText));
  await pb.click('[data-net="join"][data-r="r1"]'); await pb.waitForSelector('.cfgs.ro');
  const ro = await text(pb, '#modal');
  assert.ok(ro.includes('本場：三局') && (await text(pb, '.cfgs.ro')).includes('三局'), ro);
  ok('房主在房間設定選三局；進房玩家與大廳都看得到本場局數');
  await pa.screenshot({ path: path.join(OUT, 'rk_rounds_room_host.png') });
  await pb.screenshot({ path: path.join(OUT, 'rk_rounds_room_guest.png') });

  await pb.click('[data-net="ready"]'); await pa.click('[data-net="ready"]');
  await pa.waitForSelector('[data-net="start"]:not([disabled])');
  assert.ok((await pa.locator('[data-net="start"]').innerText()).includes('三局賽'));
  await pa.click('[data-net="start"]');
  for (const p of [pa, pb]) await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length >= 14 && document.querySelector('#modal').hidden);
  for (const p of [pa, pb]) {
    assert.equal(await text(p, '#rkRound'), '第 1/3 局');
    assert.equal(await p.locator('#rinfo').isVisible(), true);
    assert.ok((await text(p, '#rinfo')).includes('1/3局'));
  }
  ok('開局：上方資訊列顯示「第 1/3 局」，牌桌角落顯示局數與累計');

  const ua = await uidOf(pa), ub = await uidOf(pb), pageOf = (u) => (u === ua ? pa : pb);
  /** 把輪到的人手牌換成一組順子（改模擬器），等兩台都同步後由他自己的頁面送出出完牌 */
  async function winRound() {
    const r = await room(), g = r.g, s = g.turn, win = [C.makeTileId(2, 10), C.makeTileId(2, 11), C.makeTileId(2, 12)], want = new Set(win);
    g.pool = g.pool.filter((x) => !want.has(x)); g.hands = g.hands.map((h) => h.filter((x) => !want.has(x)));
    g.pool.push(...g.hands[s]); g.hands[s] = win;
    assert.equal((await fetch(`${DB}/rk_rooms/r1.json?${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(O.toDb(r)) })).status, 200);
    const p = pageOf(g.seats[s].uid);
    await p.waitForFunction((w) => { const G = window.JutorRummikubOnline.state.room.g; return JSON.stringify(G.hands[G.turn]) === w; }, JSON.stringify(win));
    const x = await p.evaluate(([w]) => { const S = window.JutorRummikubOnline.state; return window.RKNet.act('r1', window.JutorRummikubOnline.uid, { t: 'play', v: S.room.g.v, table: [w], hand: [] }); }, [win]);
    assert.equal(x.ok, true, JSON.stringify(x));
    for (const q of [pa, pb]) await q.waitForFunction(() => /本局/.test((document.querySelector('#modal:not([hidden])') || {}).innerText || ''), null, { timeout: 10000 });
    return s;
  }
  const firsts = [(await room()).g.turn], f0 = (await room()).m.f0;

  /* 第 1 局結束：本局＋累計；房主有「下一局」，玩家等待 */
  await winRound();
  for (const p of [pa, pb]) {
    const t = await text(p, '#modal');
    assert.ok(t.includes('三局賽・第 1 / 3 局') && t.includes('累計') && t.includes('本局'), t);
  }
  assert.ok((await text(pa, '[data-net="round"]')).includes('下一局（第 2 / 3 局）'));
  assert.equal(await pa.locator('[data-net="endmatch"]').count(), 1);
  assert.ok((await text(pb, '#modal .row')).includes('等待房主開第 2 局'));
  assert.equal(await pb.locator('[data-net="round"]').count(), 0);
  const r1 = await room();
  assert.equal(r1.m.hist.length, 1); assert.equal(r1.m.hist[0][0] + r1.m.hist[0][1], 0);
  ok('第 1 局結束：顯示「第 1 / 3 局」、本局與累計；房主按下一局，其他人等待');
  await pa.screenshot({ path: path.join(OUT, 'rk_rounds_between_host.png') });
  await pb.screenshot({ path: path.join(OUT, 'rk_rounds_between_guest.png') });

  await pa.click('[data-net="round"]');
  for (const p of [pa, pb]) await p.waitForFunction(() => document.querySelector('#rkRound') && document.querySelector('#rkRound').innerText === '第 2/3 局' && document.querySelector('#modal').hidden);
  firsts.push((await room()).g.turn);
  assert.equal(firsts[1], (f0 + 1) % 2, '先手輪替');
  const tot1 = (await room()).m.hist[0];
  const ri = await text(pb, '#rinfo');
  assert.ok(ri.includes('2/3局') && ri.includes(String(tot1[(await room()).g.seats.findIndex((x) => x.uid === ub)]).replace(/^(\d)/, '+$1')), ri);
  ok('房主按下一局：兩台都進第 2 局，先手換人，角落累計分數正確');

  /* 第 2 局結束：房主不按，20 秒後玩家也能按「下一局」（避免整場卡住） */
  await winRound();
  await pb.waitForSelector('[data-net="round"]', { timeout: 30000 });
  ok('房主 20 秒沒按下一局：其他玩家也出現「下一局」按鈕');
  await pb.click('[data-net="round"]');
  for (const p of [pa, pb]) await p.waitForFunction(() => document.querySelector('#rkRound') && document.querySelector('#rkRound').innerText === '第 3/3 局' && document.querySelector('#modal').hidden);
  firsts.push((await room()).g.turn);
  assert.deepEqual(firsts, [f0, (f0 + 1) % 2, f0]);
  ok('玩家代按進第 3 局；三局先手依序輪替');

  /* 最後一局：整場排名、累計與勝者；房主可回房間再開新場，大家都能離開 */
  await winRound();
  const fin = await room(), tot = O.matchTotals(fin.m, 2);
  assert.equal(tot[0] + tot[1], 0);
  for (const p of [pa, pb]) {
    await p.waitForSelector('.res.stand');
    const t = await text(p, '#modal');
    assert.ok(t.includes('整場結束') && t.includes('打了 3 / 3 局') && /拿下整場第一|並列第一/.test(t), t);
    assert.equal(await p.locator('.res.stand tr').count(), 3);
    assert.equal(await p.locator('[data-net="leave"]').count(), 1);
  }
  assert.ok((await text(pa, '[data-net="next"]')).includes('再開新的一場'));
  assert.ok((await text(pb, '#modal .row')).includes('等待房主開新的一場'));
  const top = await pa.locator('.res.stand tr').nth(1).innerText();
  assert.ok(top.startsWith('1'), top);
  ok('第 3 局結束：整場排名（依累計）、勝者；房主可回房間再開新場，大家可離開');
  await pa.screenshot({ path: path.join(OUT, 'rk_rounds_final_host.png') });
  await pb.screenshot({ path: path.join(OUT, 'rk_rounds_final_guest.png') });

  await pa.click('[data-net="next"]');
  await pb.waitForSelector('[data-net="ready"]');
  await pa.waitForSelector('[data-net="cfg"][data-k="rds"][data-v="3"].on');
  assert.equal((await room()).m, null);
  ok('回房間：局數設定保留，可再開新的一場');

  for (const at of ['rk_rank', 'ss', 'wt_rank']) assert.equal(await (await fetch(`${DB}/${at}.json?${NS}`, { headers: owner })).json(), null, at);
  ok('多人成績不進排行榜');
  assert.deepEqual([...A.errors, ...B.errors], []);
  ok('沒有頁面錯誤');
  await browser.close();
  console.log('Rummikub online rounds e2e passed');
})().catch(async (e) => { console.error(e); process.exit(1); });
