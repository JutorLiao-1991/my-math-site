/* 鳩特拉密主目錄：四個入口（單人模式／多人對戰／新手教學／戰功彪炳）各自導向正確畫面、都能返回主目錄，
   單人原流程不變、有沒打完的連線對局時優先回房間、已不在房間就留在主目錄。
   前置同 e2e_rummikub_online.cjs：python3 -m http.server 8123、Firebase 模擬器 127.0.0.1:9000、FIREBASE_SDK。
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_home.cjs [截圖資料夾] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000&ceremony=0';
const NS = 'element-uno-default-rtdb';
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

async function context(browser, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2 });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (route) => {
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK, path.basename(new URL(route.request().url()).pathname))) });
  });
  /* 絕不碰正式資料庫：季度榜用的 REST 讀取改導到本機模擬器，其他一律擋掉 */
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() !== 'GET' || u.hostname !== NS + '.firebaseio.com' || !u.pathname.endsWith('.json')) return route.abort();
    u.searchParams.set('ns', NS);
    const r = await fetch(`http://127.0.0.1:9000${u.pathname}?${u.searchParams}`);
    route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
  });
  return ctx;
}
const ENTRIES = ['單人模式', '多人對戰', '新手教學', '戰功彪炳'];
async function atHome(p) {
  await p.waitForSelector('#modal:not([hidden]) .hm .hmenu');
  assert.deepEqual(await p.locator('.hm .hbtn b').allInnerTexts(), ENTRIES);
}

(async () => {
  const seed = (p, v) => fetch(`http://127.0.0.1:9000/${p}.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(v) });
  /* 單人排行榜（比照花牌：只有單人模式有榜）；舊的線上榜資料就算還在也不顯示 */
  await seed('rk_rank', {
    i30_d3: { a1: { n: '阿明', s: 86, t: Date.now() - 864e5 }, a2: { n: '小華', s: 12, t: Date.now() - 864e5 } },
    i0_d1: { b1: { n: '小美', s: 40, t: Date.now() - 864e5 } },
    online: { uh9aaaaaaaa: { n: '線上老王', w: 4, g: 6, p: 999, t: Date.now() - 864e5 } },
  });
  const browser = await chromium.launch(), errors = [];
  const ctx = await context(browser, { width: 420, height: 860 });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(PAGE);
  await p.waitForFunction(() => window.RKNet && window.JutorRummikubOnline);
  await atHome(p);
  ok('開頁先到主目錄，四個入口依序：' + ENTRIES.join('、'));
  await p.screenshot({ path: path.join(OUT, 'rk_home.png') });

  /* ① 單人模式：原本的設定流程 */
  await p.click('.hbtn[data-do="solo"]');
  await p.waitForSelector('.opt[data-ice="30"]');
  assert.ok((await p.locator('#modal').innerText()).includes('第 1 步 / 共 2 步'));
  await p.screenshot({ path: path.join(OUT, 'rk_solo_setup.png') });
  await p.click('#modal [data-do="home"]');
  await atHome(p);
  ok('單人模式 → 原本的開局設定（第 1 步選破冰）；可返回主目錄');
  await p.click('.hbtn[data-do="solo"]');
  await p.click('.opt[data-ice="0"]');
  await p.click('[data-do="next"]');
  for (let k = 0; k < 3; k++) await p.click(`.chip[data-lv="${k}:easy"]`);
  await p.click('[data-do="go"]');
  await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length === 14 && document.querySelector('#modal').hidden);
  assert.equal(await p.evaluate(() => window.JutorRummikub.state.rules.ice), 0);
  ok('單人原流程不變：選免破冰點數、三位對手 → 開局 14 張');
  await p.click('#bRestart');
  await p.waitForSelector('[data-do="cancel"]');
  await p.click('[data-do="cancel"]');
  await p.waitForFunction(() => document.querySelector('#modal').hidden);
  await p.reload();
  await atHome(p);
  assert.ok((await p.locator('.hbtn[data-do="solo"]').innerText()).includes('有上一局可以繼續'));
  await p.click('.hbtn[data-do="solo"]');
  await p.click('[data-do="resume"]');
  await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length >= 14 && document.querySelector('#modal').hidden);
  ok('重新整理後回主目錄；單人模式可「繼續上一局」');
  await p.reload();
  await atHome(p);

  /* ② 多人對戰：名字 → 大廳三間房 */
  await p.click('.hbtn[data-do="online"]');
  await p.waitForSelector('#rkName');
  await p.click('[data-net="home"]');
  await atHome(p);
  await p.click('.hbtn[data-do="online"]');
  await p.fill('#rkName', '小主');
  await p.click('[data-net="name"]');
  await p.waitForFunction(() => document.querySelectorAll('.rcard').length === 3);
  assert.deepEqual(await p.locator('.rcard .rh b').allInnerTexts(), ['一號房', '二號房', '三號房']);
  await p.screenshot({ path: path.join(OUT, 'rk_multi_lobby.png') });
  await p.click('[data-net="home"]');
  await atHome(p);
  ok('多人對戰 → 填名字 → 大廳三間房；名字畫面與大廳都能返回主目錄');

  /* ③ 新手教學 */
  await p.click('.hbtn[data-do="tutorial"]');
  await p.waitForSelector('.tut');
  const heads = await p.locator('.tut .tsec h3').allInnerTexts();
  for (const h of ['目標', '牌組', '兩種組合', '30 點破冰', '回合流程', '計分']) assert.ok(heads.some((x) => x.includes(h)), h);
  assert.ok((await p.locator('.tut .demo .tile').count()) >= 10);
  await p.screenshot({ path: path.join(OUT, 'rk_tutorial.png') });
  await p.locator('.tut .tsec').nth(3).scrollIntoViewIfNeeded();
  await p.screenshot({ path: path.join(OUT, 'rk_tutorial_ice.png') });
  await p.click('.tut [data-do="home"]');
  await atHome(p);
  ok('新手教學 → 目標、牌組、組合、30 點破冰、回合流程、計分（含牌面範例）；可返回主目錄');

  /* ④ 戰功彪炳：單人模式本季排行榜（依破冰規則×對手難度分榜）＋季別列＋歷屆前三；線上榜不顯示 */
  await p.click('.hbtn[data-do="rank"]');
  await p.waitForSelector('#rkRank table');
  const rk = await p.locator('#modal').innerText();
  assert.ok(rk.includes('戰功彪炳') && /第 \d 季/.test(rk) && rk.includes('歷屆前三') && rk.includes('阿明') && rk.includes('多人對戰不列入'), rk);
  assert.ok(!rk.includes('線上老王') && !rk.includes('勝率'), rk);
  await p.screenshot({ path: path.join(OUT, 'rk_rank_home.png') });
  await p.click('[data-do="rkopt"][data-k="i"][data-v="0"]');
  await p.click('[data-do="rkopt"][data-k="d"][data-v="1"]');
  await p.waitForFunction(() => /小美/.test(document.querySelector('#rkRank').innerText));
  assert.ok(!(await p.locator('#rkRank').innerText()).includes('阿明'));
  await p.click('[data-js-hall]');
  await p.locator('.js-hall').waitFor();
  await p.click('.js-hall [data-js-close].x');
  await p.click('#modal [data-do="home"]');
  await atHome(p);
  ok('戰功彪炳 → 單人模式本季排行榜（分榜切換、季別列、歷屆前三，不含線上成績）；可返回主目錄');

  /* ⑤ 單人模式贏牌：結算畫面可以填名字登上排行榜（分榜＝破冰規則×最弱對手） */
  await p.click('.hbtn[data-do="solo"]');
  await p.click('.opt[data-ice="30"]');
  await p.click('[data-do="next"]');
  for (let k = 0; k < 3; k++) await p.click(`.chip[data-lv="${k}:${k === 1 ? 'hard' : 'master'}"]`);
  await p.click('[data-do="go"]');
  await p.waitForFunction(() => window.JutorRummikub.state.phase === 'human');
  await p.evaluate(() => { const R = window.JutorRummikub, G = R.state.G; G.hands[0] = []; G.status = 'finished'; G.winner = 0; R.over(); });
  await p.waitForSelector('#rkBox [data-do="rksubmit"]');
  const box = await p.locator('#rkBox').innerText();
  assert.ok(box.includes('標準破冰・成年以上'), box);
  await p.fill('#rkSoloName', '單機小明');
  await p.click('[data-do="rksubmit"]');
  await p.waitForFunction(() => /已登上排行榜/.test(document.querySelector('#rkBox').innerText));
  assert.ok((await p.locator('#rkBox tr.me').innerText()).includes('單機小明'));
  await p.screenshot({ path: path.join(OUT, 'rk_solo_submit.png') });
  const saved = await (await fetch(`http://127.0.0.1:9000/rk_rank/i30_d2.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json();
  assert.deepEqual(Object.values(saved).map((x) => x.n), ['單機小明']);
  await p.click('#modal [data-do="home"]');
  await atHome(p);
  ok('單人模式贏牌 → 結算畫面登上排行榜（寫到 rk_rank/i30_d2）');

  /* 記著的房間已經不存在：留在主目錄，不卡在大廳 */
  await p.evaluate(() => localStorage.setItem('rk_net_room', 'r2'));
  await p.reload();
  await atHome(p);
  await p.waitForFunction(() => !localStorage.getItem('rk_net_room'), null, { timeout: 10000 });
  await atHome(p);
  ok('記著的房間已不在：留在主目錄');

  /* 桌機版面：四個入口 2×2 */
  const desk = await context(browser, { width: 1280, height: 800 });
  const pd = await desk.newPage();
  pd.on('pageerror', (e) => errors.push(e.message));
  await pd.goto(PAGE);
  await atHome(pd);
  const boxes = await pd.locator('.hm .hbtn').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.height)]; }));
  assert.equal(boxes[0][1], boxes[1][1]); assert.equal(boxes[2][1], boxes[3][1]); assert.ok(boxes[2][1] > boxes[0][1]);
  assert.ok(boxes.every((b) => b[2] >= 64), '入口夠大好按');
  await pd.screenshot({ path: path.join(OUT, 'rk_home_desktop.png') });
  ok('桌機：四個入口排成 2×2，按鈕高度足夠');

  assert.deepEqual(errors, []);
  ok('沒有頁面錯誤');
  await browser.close();
  console.log('Rummikub home e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
