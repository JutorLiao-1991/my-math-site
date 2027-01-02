/* 鳩特拉密連線版：瀏覽器端到端測試（三個獨立瀏覽器身分＋本機 Firebase 模擬器，不連正式資料庫）。
   前置：
     python3 -m http.server 8123 --bind 127.0.0.1         （在 repo 根目錄）
     java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
     FIREBASE_SDK=…/node_modules/firebase                 （npm 的 firebase@10.7.1，用來取代 gstatic 的 CDN 檔）
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_online.cjs [截圖資料夾] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const O = require('../games/rummikub_online_core.js'), R1 = O.roomName('r1');
const S = require('../games/season.js'), W = require('../games/rank_weight.js'), rules = require('./emu_rules.cjs');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

/* 開季 14 天內進遊戲會先播頒獎典禮，蓋住畫面：和賽季無關的部分一律關掉，哪一天跑都一樣 */
async function player(browser, tag, query = '&ceremony=0') {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2 });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (route) => {
    const f = path.join(SDK, path.basename(new URL(route.request().url()).pathname));
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(f) });
  });
  /* 絕不碰正式資料庫（含既有的瀏覽次數統計）：季度榜／名人堂用的 REST 讀取（GET）改導到本機模擬器，其他一律擋掉 */
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() !== 'GET' || u.hostname !== 'element-uno-default-rtdb.firebaseio.com' || !u.pathname.endsWith('.json')) return route.abort();
    u.searchParams.set('ns', 'element-uno-default-rtdb');
    const r = await fetch(`http://127.0.0.1:9000${u.pathname}?${u.searchParams}`);
    route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
  });
  const errors = [];
  const open = async () => {
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(tag + ': ' + e.message));
    await page.goto(PAGE + query);
    await page.waitForFunction(() => window.RKNet && window.JutorRummikubOnline);
    return page;
  };
  return { ctx, open, errors, tag };
}
const text = (p, sel) => p.locator(sel).first().innerText();

(async () => {
  await fetch('http://127.0.0.1:9000/.json?ns=element-uno-default-rtdb', { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });   /* 乾淨的模擬器 */
  await rules(['rummikub', 'rank_weight']);
  const browser = await chromium.launch();
  const A = await player(browser, 'A'), B = await player(browser, 'B'), C = await player(browser, 'C');
  const pa = await A.open(); let pb = await B.open();

  /* 進大廳：先填名字（同五子棋／花牌），再看到三間固定房 */
  await pa.click('[data-do="online"]');
  await pa.fill('#rkName', '阿房');
  await pa.click('[data-net="name"]');
  await pa.waitForFunction(() => document.querySelectorAll('.rcard').length === 3);
  const cards = await pa.locator('.rcard .rh b').allInnerTexts();
  assert.deepEqual(cards, O.ROOMS.map((r) => r.name));
  assert.equal(await pa.locator('.rcard.empty').count(), 3);
  assert.ok((await text(pa, '#modal')).includes('你的名字：阿房'));
  ok('進大廳：先填名字，看到三間房（都是空房）');
  await pa.screenshot({ path: path.join(OUT, 'rk_lobby_empty.png') });

  /* 加入空房＝建房並成為房主 */
  await pa.click('[data-net="join"][data-r="r1"]');
  await pa.waitForSelector('.nseats');
  assert.ok((await text(pa, '.nseat.me')).includes('房主'));
  ok('加入空房「' + R1 + '」，成為房主');

  /* 房主設定：時限三檔、預設 60 秒；先改 120 秒、30 點破冰開、補 1 位電腦 */
  const tl = pa.locator('[data-net="cfg"][data-k="tl"]');
  assert.deepEqual(await tl.allInnerTexts(), ['60 秒', '120 秒', '無限制']);
  assert.equal(await pa.locator('[data-net="cfg"][data-k="tl"].on').innerText(), '60 秒');
  await pa.click('[data-net="cfg"][data-k="tl"][data-v="120"]');
  await pa.click('[data-net="fill"][data-v="1"]');
  await pa.waitForSelector('[data-net="fill"][data-v="1"].on');
  assert.equal(await pa.locator('.nseat.bot').count(), 1);
  assert.equal(await pa.locator('.nseat.empty').count(), 2);

  /* 第二位玩家：大廳看到房間狀態後加入 */
  await pb.click('[data-do="online"]');
  await pb.fill('#rkName', '小B');
  await pb.click('[data-net="name"]');
  await pb.waitForFunction(() => /等待玩家・真人 1\/4/.test(document.querySelector('.rcard[data-room="r1"]').innerText));
  const card = await text(pb, '.rcard[data-room="r1"]');
  assert.ok(card.includes('阿房') && card.includes('房主') && card.includes('每人 120 秒') && card.includes('電腦補位最多 1 位'), card);
  ok('大廳房間卡片：狀態、真人人數、房主、設定都即時顯示');
  await pb.screenshot({ path: path.join(OUT, 'rk_lobby_list.png') });
  await pb.click('[data-net="join"][data-r="r1"]');
  await pb.waitForSelector('.nseats');
  assert.equal(await pb.locator('[data-net="cfg"]').count(), 0);                /* 非房主看到的是唯讀設定 */
  assert.ok((await text(pb, '.cfgs.ro')).includes('由房主決定'));
  assert.equal(await pb.locator('[data-net="start"]').count(), 0);
  await pa.waitForFunction(() => document.querySelectorAll('.nseat:not(.bot):not(.empty)').length === 2 && document.querySelectorAll('.nseat.bot').length === 1);
  ok('玩家加入；非房主只能看設定、沒有開始鍵');

  /* 準備：全員準備前不能開始；房主改設定會取消其他人的準備 */
  assert.equal(await pa.locator('[data-net="start"]').isDisabled(), true);
  await pb.click('[data-net="ready"]');
  await pa.waitForFunction(() => /已準備/.test(document.querySelector('.nseats').innerText));
  await pa.click('[data-net="cfg"][data-k="ice"][data-v="0"]');
  await pb.waitForFunction(() => /30 點破冰：關/.test(document.querySelector('.cfgs.ro').innerText) && /準備$/.test(document.querySelector('[data-net="ready"]').innerText) && !/取消/.test(document.querySelector('[data-net="ready"]').innerText));
  ok('房主設定同步給玩家，且改設定會取消玩家的準備');
  await pa.click('[data-net="cfg"][data-k="ice"][data-v="30"]');
  await pa.click('[data-net="cfg"][data-k="tl"][data-v="60"]');
  await pb.waitForFunction(() => /每人 60 秒/.test(document.querySelector('.cfgs.ro').innerText));
  await pb.waitForFunction(() => /30 點破冰：開/.test(document.querySelector('.cfgs.ro').innerText));
  await pb.click('[data-net="ready"]');
  await pa.click('[data-net="ready"]');
  await pa.waitForSelector('[data-net="start"]:not([disabled])');
  ok('全員準備後房主才能開始');
  await pa.screenshot({ path: path.join(OUT, 'rk_room_host.png') });
  await pb.screenshot({ path: path.join(OUT, 'rk_room_guest.png') });

  /* 開局 */
  await pa.click('[data-net="start"]');
  for (const p of [pa, pb]) await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length >= 14 && document.querySelector('#modal').hidden);
  const bar = await text(pa, '#netbar');
  assert.ok(bar.includes(R1) && bar.includes('30 點破冰：開') && bar.includes('每人 60 秒'), bar);
  assert.equal(await pa.locator('#opps .opp').count(), 2);
  ok('開局：雙方 14 張、房間資訊顯示規則與倒數');
  await pa.screenshot({ path: path.join(OUT, 'rk_game_host.png') });

  /* 第三位玩家在大廳：一號房顯示「對戰中」不能加入 */
  const pc = await C.open();
  await pc.click('[data-do="online"]');
  await pc.fill('#rkName', '小C');
  await pc.click('[data-net="name"]');
  await pc.waitForFunction(() => /對戰中/.test(document.querySelector('.rcard[data-room="r1"]').innerText));
  assert.equal(await pc.locator('[data-net="join"][data-r="r1"]').isDisabled(), true);
  assert.equal(await pc.locator('[data-net="join"][data-r="r2"]').isDisabled(), false);
  ok('其他人在大廳看到「對戰中」，不能加入');
  await pc.screenshot({ path: path.join(OUT, 'rk_lobby_playing.png') });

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

  /* B 重新打開頁面：自動進大廳並回到原房間（同五子棋／花牌），收回座位 */
  pb = await B.open();
  await pb.waitForSelector('#netbar [data-net="reclaim"]', { timeout: 15000 });
  await pb.screenshot({ path: path.join(OUT, 'rk_reclaim.png') });
  if (process.env.RK_DEBUG) for (let i = 0; i < 6; i++) { console.log('dbg', JSON.stringify(await pa.evaluate(() => { const S = window.JutorRummikubOnline.state, g = S.room.g; return { v: g.v, turn: g.turn, ctl: g.seats.map((x) => x.ctl).join(''), dl: Math.round((g.dl - window.RKNet.now()) / 1000), botV: S.botV, toV: S.toV, vis: document.visibilityState }; }))); await sleep(1000); }
  await pb.click('#netbar [data-net="reclaim"]');
  await pa.waitForFunction(() => !/電腦代打/.test(document.querySelector('#opps').innerText), null, { timeout: 10000 });
  ok('B 重新開啟頁面自動回到原房間的對局，並收回座位');

  /* 逾時：等到輪到 B 且 B 不動，60 秒後自動抽牌並換人 */
  await pb.waitForFunction(() => { const s = window.JutorRummikubOnline.state, g = s.room.g; return g.seats[g.turn].uid === window.JutorRummikubOnline.uid; }, null, { timeout: 90000 });
  const before = await st(pb);
  await pb.waitForFunction((v) => { const g = window.JutorRummikubOnline.state.room.g; return g.v > v && g.last.a === 'timeout'; }, before.v, { timeout: 70000 });
  ok('B 逾時：自動抽一張並換下一位');

  /* 房主結束對局 → 回房間 */
  await pa.click('#bRestart');
  await pa.click('[data-net="abort"]');
  await pa.click('[data-net="abortyes"]');
  await pb.waitForFunction(() => /房主結束了這一局/.test(document.querySelector('#modal').innerText));
  await pa.click('[data-net="next"]');
  await pb.waitForSelector('.nseats [data-net], [data-net="ready"]');
  assert.equal(await pb.locator('[data-net="ready"]').innerText(), '準備');
  ok('房主結束對局並帶大家回房間');
  /* 比照花牌：連線模式不顯示排行榜、也不把成績記入排行榜 */
  for (const pg of [pa, pb]) assert.equal(await pg.locator('[data-net="rank"]').count(), 0);
  assert.ok(!(await text(pb, '#modal')).includes('排行榜'));
  const owner = { Authorization: 'Bearer owner' };
  for (const at of ['rk_rank', 'ss', 'wt_rank']) assert.equal(await (await fetch(`http://127.0.0.1:9000/${at}.json?ns=element-uno-default-rtdb`, { headers: owner })).json(), null, at);
  ok('連線模式：房間／結算畫面沒有排行榜按鈕，排行榜也沒有任何紀錄');

  /* ───────── 賽季（比照站上其他遊戲的季度榜） ─────────
     排行榜只有單人模式，從主目錄「戰功彪炳」進入，一款一張加權總榜。用 ?season_now 模擬「新一季的第 5 天」（只影響顯示），跑兩次：
       2027Q1：上一季 2026Q4 是封存的舊分榜（rk_rank/i30_d3，不換算）
       今天的下一季：上一季也是加權總榜，確認日期一到就自動換季，路徑沒有寫死 */
  const seed = (p, v) => fetch(`http://127.0.0.1:9000/${p}.json?ns=element-uno-default-rtdb`, { method: 'PUT', headers: owner, body: JSON.stringify(v) });
  const errs = [], rec = (n, s, t) => ({ n, s, w: W.weigh('rk', s, [1, 1, 1]), lv: '111', r: 1, t });
  for (const k of ['2027Q1', S.nextKey(S.cur().key)]) {
    const start = S.info(k).start, last = S.prevKey(k), old = !S.weighted('rummikub', last), now = 'season_now=' + new Date(start + 4 * 864e5 + 9 * 3600e3).toISOString().slice(0, 10), pts = (s) => old ? s + ' 點' : `${W.weigh('rk', s, [1, 1, 1])} 分（原始 ${s} 點`;
    for (const at of ['rk_rank', 'ss', 'wt_rank']) await seed(at, null);
    await seed(old ? 'rk_rank/i30_d3' : 'wt_rank/rk/' + last, Object.fromEntries([['冠軍阿明', 120], ['亞軍小華', 60], ['季軍小美', 10]].map(([n, s], i) => ['s' + i, old ? { n, s, t: start - 9 * 864e5 + i } : rec(n, s, start - 9 * 864e5 + i)])));
    await seed('wt_rank/rk/' + k, { s1: rec('冠軍阿明', 25, start + 2 * 864e5), s4: rec('新人小強', 5, start + 2 * 864e5) });
    const D = await player(browser, 'D', `&${now}&ceremony=0`), pd = await D.open();
    await pd.click('.hbtn[data-do="rank"]');
    await pd.waitForSelector('#rkRank table');
    const rk = await text(pd, '#rkRank');
    assert.ok(rk.includes(S.info(k).label) && /本季倒數 \d+ 天/.test(rk) && rk.includes('歷屆前三'), rk);
    assert.deepEqual(await pd.locator('#rkRank .rk-nm').allInnerTexts().then((a) => a.map((x) => x.replace(/[🥇🥈🥉]/gu, '').trim())), ['冠軍阿明', '新人小強']);
    await pd.waitForSelector('#rkRank .js-badge');                                /* 上一季冠軍掛 🥇 */
    assert.equal(await pd.locator('#rkRank tr.medal.m1 .js-badge').innerText(), '🥇');
    assert.ok(!rk.includes('亞軍小華'), '新的一季從零開始，舊季成績不帶進來');
    ok(`${k} 排行榜：只列本季、顯示季別與倒數、上季前三掛獎牌`);
    await pd.screenshot({ path: path.join(OUT, `rk_season_rank_${k}.png`) });
    await pd.click('[data-js-hall]');
    await pd.locator('.js-hall').waitFor();
    await pd.locator('.js-hall .pod').filter({ hasText: '冠軍阿明' }).waitFor();
    const hall = await pd.locator('.js-hall').innerText();
    for (const x of ['鳩特拉密', S.info(last).label, '亞軍小華', '季軍小美', pts(120)]) assert.ok(hall.includes(x), x + hall);
    ok(`「🏆 歷屆前三」名人堂：讀到上一季（${last}）的前三名`);
    await pd.screenshot({ path: path.join(OUT, `rk_season_hall_${k}.png`) });
    /* 名人堂頁（全站）也列出鳩特拉密 */
    const ph = await D.ctx.newPage();
    await ph.goto(`http://127.0.0.1:8123/games/hall.html?${now}&ceremony=0`);
    await ph.locator('#past .jsg').filter({ hasText: '鳩特拉密' }).filter({ hasText: '冠軍阿明' }).first().waitFor({ timeout: 15000 });
    await ph.screenshot({ path: path.join(OUT, `rk_season_hallpage_${k}.png`) });
    ok(`全站名人堂列出鳩特拉密 ${last} 的前三`);
    /* 新一季開季 14 天內第一次進遊戲：播放頒獎典禮（比照其他遊戲） */
    const E = await player(browser, 'E', '&' + now), pe = await E.open();
    await pe.locator('.jc .gate').waitFor({ timeout: 15000 });
    assert.ok((await pe.locator('.jc .gate').innerText()).includes('鳩特拉密'));
    ok(`${k} 開季頒獎典禮：鳩特拉密`);
    await pe.screenshot({ path: path.join(OUT, `rk_season_ceremony_${k}.png`) });
    errs.push(...D.errors, ...E.errors); await D.ctx.close(); await E.ctx.close();
  }

  assert.deepEqual([...A.errors, ...B.errors, ...C.errors, ...errs], []);
  ok('沒有頁面錯誤');
  await browser.close();
  console.log('Rummikub online e2e passed');
})().catch(async (e) => { console.error(e); process.exit(1); });
