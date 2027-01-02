/* 鳩特拉密主目錄：四個入口（單人模式／多人對戰／新手教學／戰功彪炳）各自導向正確畫面、都能返回主目錄，
   單人原流程不變、有沒打完的連線對局時優先回房間、已不在房間就留在主目錄。
   前置同 e2e_rummikub_online.cjs：python3 -m http.server 8123、Firebase 模擬器 127.0.0.1:9000、FIREBASE_SDK。
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_home.cjs [截圖資料夾] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const S = require('../games/season.js'), W = require('../games/rank_weight.js'), rules = require('./emu_rules.cjs');
const CUR = S.cur().key, AT = 'wt_rank/rk/' + CUR;                  /* 賽季照今天的日期，不寫死 */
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
  /* 絕不碰正式資料庫：季度榜用的 REST 讀取與登榜改導到本機模擬器，其他一律擋掉 */
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, async (route) => {
    const req = route.request(), u = new URL(req.url());
    const put = req.method() === 'PUT' && /^\/wt_rank\/rk\//.test(u.pathname);   /* 單人登榜（rank_weight.js 走 REST） */
    if ((req.method() !== 'GET' && !put) || u.hostname !== NS + '.firebaseio.com' || !u.pathname.endsWith('.json')) return route.abort();
    u.searchParams.set('ns', NS);
    const r = await fetch(`http://127.0.0.1:9000${u.pathname}?${u.searchParams}`, put ? { method: 'PUT', body: req.postData() } : undefined);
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
  /* 單人加權總榜（一款一張）。本季舊分榜、上一季、沒有難度的紀錄就算還在也不顯示 */
  await rules(['rummikub', 'rank_weight']); await seed('', null);
  const now = Date.now(), row = (n, s, lv, r, t = now) => ({ n, s, lv, r, w: W.weigh('rk', s, [...lv].map(Number)), t });
  await seed(AT, { a1: row('阿明', 86, '333', 1), a2: row('小華', 12, '333', 1), b1: row('小美', 140, '000', 3), c1: { n: '沒有難度', s: 999, t: now }, d1: row('上一季', 999, '333', 1, S.cur().start - 1) });
  await seed(`ss/${CUR}/rk_rank/i30_d3`, { a1: { n: '舊頁面', s: 700, t: now } });
  await seed('rk_rank/online', { uh9aaaaaaaa: { n: '線上老王', w: 4, g: 6, p: 999, t: now } });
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
  assert.deepEqual(await p.locator('.seg.rnds button').allInnerTexts(), ['一局', '三局', '五局']);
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

  /* ③ 新手教學：寫死的 1 對 1 教學局（完整流程見 e2e_rummikub_tutorial.cjs）；規則說明改在主目錄下方 */
  await p.click('.hbtn[data-do="tutorial"]');
  await p.waitForFunction(() => window.JutorRummikub.tutorial.shown);
  assert.equal(await p.locator('#opps .opp').count(), 1);
  await p.screenshot({ path: path.join(OUT, 'rk_tutorial.png') });
  await p.click('#tutBox [data-do="tutquit"]');
  await atHome(p);
  await p.click('.hm [data-do="rules"]');
  await p.waitForSelector('.tut');
  const heads = await p.locator('.tut .tsec h3').allInnerTexts();
  for (const h of ['目標', '牌組', '兩種組合', '30 點破冰', '回合流程', '計分']) assert.ok(heads.some((x) => x.includes(h)), h);
  assert.ok((await p.locator('.tut .demo .tile').count()) >= 10);
  assert.ok((await p.locator('.tut').innerText()).includes('一局、三局或五局'));
  await p.click('.tut [data-do="home"]');
  await atHome(p);
  ok('新手教學 → 1 對 1 教學局（可跳過回主目錄）；規則說明（目標、牌組、組合、破冰、回合、計分、局數）可返回主目錄');

  /* ④ 戰功彪炳：單人模式本季加權總榜（一款一張，一局、三局與各種對手一起排）＋季別列＋歷屆前三 */
  await p.click('.hbtn[data-do="rank"]');
  await p.waitForSelector('#rkRank table');
  const rk = await p.locator('#modal').innerText();
  assert.ok(rk.includes('戰功彪炳') && /第 \d 季/.test(rk) && rk.includes('歷屆前三') && rk.includes('阿明') && rk.includes('多人對戰不列入'), rk);
  for (const no of ['線上老王', '勝率', '舊頁面', '沒有難度', '上一季 ']) assert.ok(!rk.includes(no), no + rk);
  assert.equal(await p.locator('#modal .seg').count(), 0, '只有一張榜，沒有分榜可切換');
  const want = [['阿明', 86, [3, 3, 3], 1], ['小美', 140, [0, 0, 0], 3], ['小華', 12, [3, 3, 3], 1]].sort((a, b) => W.weigh('rk', b[1], b[2]) - W.weigh('rk', a[1], a[2]));
  assert.deepEqual(await p.locator('#rkRank tr:has(td)').evaluateAll((els) => els.map((e) => [e.querySelector('.rk-nm').textContent, e.querySelector('small').textContent, e.lastElementChild.textContent])),
    want.map(([nm, s, lv, r]) => [nm, W.detail('rk', { s, lv, r }), W.num(W.weigh('rk', s, lv))]), '每列：名字、原始分・難度標籤・局數、加權分');
  await p.screenshot({ path: path.join(OUT, 'rk_rank_home.png') });
  await p.click('[data-js-hall]');
  await p.locator('.js-hall').waitFor();
  await p.click('.js-hall [data-js-close].x');
  await p.click('#modal [data-do="home"]');
  await atHome(p);
  ok('戰功彪炳 → 單人模式本季加權總榜（加權分、原始分、難度標籤、季別列、歷屆前三；舊分榜、上一季、無難度的不計入）；可返回主目錄');

  /* ⑤ 單人模式贏牌：結算畫面可以填名字登上排行榜（加權分＝點數 × 三位對手權重的平均） */
  await p.click('.hbtn[data-do="solo"]');
  await p.click('.opt[data-ice="30"]');
  await p.click('[data-do="next"]');
  for (let k = 0; k < 3; k++) await p.click(`.chip[data-lv="${k}:${k === 1 ? 'hard' : 'master'}"]`);
  await p.click('[data-do="go"]');
  await p.waitForFunction(() => window.JutorRummikub.state.phase === 'human');
  await p.evaluate(() => { const R = window.JutorRummikub, G = R.state.G; G.hands[0] = []; G.status = 'finished'; G.winner = 0; R.over(); });
  await p.waitForSelector('#rkBox [data-do="rksubmit"]');
  const box = await p.locator('#rkBox').innerText();
  const won = await p.evaluate(() => window.JutorRummikub.match.totals[0]), mixW = W.weigh('rk', won, [3, 2, 3]);
  assert.ok(box.includes(`加權 ${W.num(mixW)} 分（${won} 點・成年・大師・大師`), box);
  await p.fill('#rkSoloName', '單機小明');
  await p.click('[data-do="rksubmit"]');
  await p.waitForFunction(() => /已登上排行榜/.test(document.querySelector('#rkBox').innerText));
  assert.ok((await p.locator('#rkBox tr.me').innerText()).includes('單機小明'));
  await p.screenshot({ path: path.join(OUT, 'rk_solo_submit.png') });
  const dump = async (q) => (await fetch(`http://127.0.0.1:9000/${q}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json(), mine = async (nm) => Object.values(await dump(AT)).filter((x) => x.n === nm).map(({ t, ...x }) => { assert.ok(Math.abs(t - Date.now()) < 60e3); return x; });
  assert.deepEqual(await mine('單機小明'), [{ n: '單機小明', s: won, w: mixW, lv: '233', r: 1 }]);
  await p.click('#modal [data-do="home"]');
  await atHome(p);
  ok('單人模式贏牌 → 結算畫面登上排行榜（寫到 wt_rank/rk/本季，帶難度與局數）');

  /* ⑥ 三局賽：每局累計、先手輪流、局間可存檔續玩；最後一局結算整場，累計為正就能登榜 */
  const finishRound = (w) => p.evaluate((w) => { const R = window.JutorRummikub, G = R.state.G; G.hands[w] = []; G.status = 'finished'; G.winner = w; R.over(); }, w);
  const humanTurn = () => p.waitForFunction(() => window.JutorRummikub.state.phase === 'human' && document.querySelector('#modal').hidden, null, { timeout: 30000 });
  await p.click('.hbtn[data-do="solo"]');
  await p.click('.opt[data-ice="30"]');
  await p.click('.seg.rnds [data-rounds="3"]');
  assert.ok((await p.locator('#rkHint').innerText()).includes('可以登上排行榜'));
  await p.click('[data-do="next"]');
  assert.ok((await p.locator('#modal .sum').first().innerText()).includes('標準破冰・三局'));
  for (let k = 0; k < 3; k++) await p.click(`.chip[data-lv="${k}:easy"]`);
  await p.click('[data-do="go"]');
  await humanTurn();
  assert.equal(await p.locator('#rinfo').getAttribute('title'), '第 1/3 局・累計 0 點');
  { const [t, r] = await p.evaluate(() => [document.querySelector('header b').getBoundingClientRect(), document.querySelector('#rinfo').getBoundingClientRect()].map((x) => [x.left, x.right])); assert.ok(r[0] >= t[1], '局數不壓到標題'); }
  await finishRound(0);
  await p.waitForSelector('#modal [data-do="nextround"]');
  let m1 = await p.evaluate(() => window.JutorRummikub.match);
  assert.equal(m1.hist.length, 1); assert.ok(m1.totals[0] > 0);
  assert.equal(await p.locator('#rkBox').count(), 0, '還沒打完不能登榜');
  assert.ok((await p.locator('#modal').innerText()).includes('第 1 / 3 局'));
  await p.screenshot({ path: path.join(OUT, 'rk_round1.png') });
  /* 局間重新整理：繼續上一局 → 直接開第 2 局，累計保留 */
  await p.reload();
  await atHome(p);
  await p.click('.hbtn[data-do="solo"]');
  assert.ok((await p.locator('[data-do="resume"]').innerText()).includes('三局賽第 2 局'));
  await p.click('[data-do="resume"]');
  await p.waitForFunction(() => window.JutorRummikub.match && window.JutorRummikub.match.round === 2);
  assert.deepEqual((await p.evaluate(() => window.JutorRummikub.match)).hist, m1.hist);
  assert.notEqual(await p.evaluate(() => window.JutorRummikub.state.G.turn === 0 && window.JutorRummikub.state.phase === 'human'), true, '第 2 局由小廖先手');
  await humanTurn();
  await finishRound(1);
  await p.waitForSelector('#modal [data-do="nextround"]');
  await p.click('#modal [data-do="nextround"]');
  await humanTurn();
  await finishRound(0);
  await p.waitForSelector('#modal [data-do="again"]');
  const m3 = await p.evaluate(() => window.JutorRummikub.match);
  assert.equal(m3.hist.length, 3); assert.equal(m3.totals.reduce((a, x) => a + x, 0), 0, '零和');
  const fin = await p.locator('#modal').innerText();
  assert.ok(fin.includes('整場結束') && fin.includes('累計'), fin);
  assert.ok(m3.totals[0] > 0, '贏兩局輸一局，累計為正');   /* 第 1、3 局拿走三家剩牌，第 2 局只扣自己的剩牌 */
  {
    await p.waitForSelector('#rkBox [data-do="rksubmit"]');
    assert.ok((await p.locator('#rkBox').innerText()).includes(`加權 ${W.num(W.weigh('rk', m3.totals[0], [0, 0, 0]))} 分（${m3.totals[0]} 點・三家幼年`));
    await p.fill('#rkSoloName', '三局小明');
    await p.click('[data-do="rksubmit"]');
    await p.waitForFunction(() => /已登上排行榜/.test(document.querySelector('#rkBox').innerText));
    assert.deepEqual(await mine('三局小明'), [{ n: '三局小明', s: m3.totals[0], w: W.weigh('rk', m3.totals[0], [0, 0, 0]), lv: '000', r: 3 }]);
  }
  await p.screenshot({ path: path.join(OUT, 'rk_round3_final.png') });
  await p.click('#modal [data-do="home"]');
  await atHome(p);
  assert.equal(await p.evaluate(() => localStorage.getItem('rk_save')), null, '整場打完就清掉存檔');
  ok('三局賽：累計、先手輪流、局間存檔續玩、最後結算整場並登上同一張榜');

  /* ⑦ 五局賽、免破冰：可以完整打完，但不列入排行榜 */
  for (const [ice, rounds] of [[30, 5], [0, 3]]) {
    await p.click('.hbtn[data-do="solo"]');
    await p.click(`.opt[data-ice="${ice}"]`);
    await p.click(`.seg.rnds [data-rounds="${rounds}"]`);
    assert.ok((await p.locator('#rkHint').innerText()).includes('不列入排行榜'));
    await p.click('[data-do="next"]');
    for (let k = 0; k < 3; k++) await p.click(`.chip[data-lv="${k}:easy"]`);
    await p.click('[data-do="go"]');
    for (let r = 1; r <= rounds; r++) {
      await humanTurn();
      await finishRound(0);
      await p.waitForSelector(`#modal [data-do="${r < rounds ? 'nextround' : 'again'}"]`);
      if (r < rounds) await p.click('#modal [data-do="nextround"]');
    }
    const mm = await p.evaluate(() => window.JutorRummikub.match);
    assert.equal(mm.hist.length, rounds);
    await p.waitForTimeout(300);
    assert.equal(await p.locator('#rkBox [data-do="rksubmit"]').count(), 0);
    assert.ok((await p.locator('#modal').innerText()).includes('這場不列入排行榜'));
    await p.click('#modal [data-do="home"]');
    await atHome(p);
  }
  assert.equal(Object.keys(await dump(AT)).length, 7, '榜上只多了前面登的兩筆'); assert.deepEqual(Object.keys(await dump('rk_rank')), ['online'], '舊分榜不再寫入');
  ok('五局賽、免破冰三局：可以完整打完並結算，但不列入排行榜');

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
