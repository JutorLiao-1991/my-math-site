/* 鳩特拉密「特鳩模式」連線端到端：兩個玩家＋一位電腦，開房開關、抽卡、用卡廣播、凍結冰框、私密內容、同步一致。
   前置同 e2e_rummikub_online.cjs：python3 -m http.server 8123、Firebase 模擬器 127.0.0.1:9000、FIREBASE_SDK。
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_tejiu_online.cjs [截圖資料夾] */
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp', NS = 'element-uno-default-rtdb';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000&ceremony=0';
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const db = (p, method = 'GET', v) => fetch(`http://127.0.0.1:9000/${p}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: v === undefined ? undefined : JSON.stringify(v) }).then((r) => r.json());

(async () => {
  await db('rk_rooms', 'DELETE'); await db('rk_pres', 'DELETE');
  /* 用正式規則的片段跑：GM 名單只有 CODE，開放期間由 GM 從網頁設定 */
  const CODE = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG', rules = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../firebase', f), 'utf8'));
  await db('.settings/rules', 'PUT', { rules: { ...rules('rummikub.database.rules.json').rules, ...rules('rummikub_tejiu.database.rules.json') } });
  await db('gm_keys', 'PUT', { [CODE]: true }); await db('rk_tejiu', 'DELETE');
  const browser = await chromium.launch(), errors = [];
  async function player(name, gm = true, room = 'r1') {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK, path.basename(new URL(r.request().url()).pathname))) }));
    await ctx.route(/firebaseio\.com|firebasedatabase\.app/, (r) => r.abort());               /* 絕不碰正式資料庫 */
    if (gm) await ctx.addInitScript((c) => localStorage.setItem('jutor-sync-v1', JSON.stringify({ code: c })), CODE);
    const p = await ctx.newPage(); p.setDefaultTimeout(20000); p.on('pageerror', (e) => errors.push(name + ': ' + e.message));
    await p.goto(PAGE); await p.waitForFunction((gm) => window.RKNet && window.JutorRummikubOnline && window.RummikubTejiuGate.gm === gm, gm);
    await p.click('.hbtn[data-do="online"]'); await p.fill('#rkName', name); await p.click('[data-net="name"]'); await p.waitForSelector('.rcard'); if (room) { await p.click(`[data-net="join"][data-r="${room}"]`); await p.waitForSelector('.nseats'); }
    return p;
  }
  /* 開放期間外：一般玩家開的房沒有特鳩開關；房裡有一般玩家時，GM 也開不了 */
  const x = await player('路人', false, 'r2'); assert.equal(await x.locator('[data-k="tj"]').count(), 0); assert.ok(!(await x.locator('#modal').innerText()).includes('特鳩'));
  assert.equal((await x.evaluate(() => window.RKNet.setCfg('r2', window.JutorRummikubOnline.uid, { tj: true }))).code, 'TJ_MEMBER'); assert.ok(!JSON.stringify(await db('rk_rooms/r2')).includes('"tj"'));
  const a = await player('阿明', true, 'r2'); assert.equal(await a.locator('[data-k="tj"]').count(), 0, '不是房主只看設定');
  await x.click('[data-net="leave"]'); await a.waitForSelector('[data-k="tj"][data-v="true"]:not([disabled])'); await x.click('[data-net="join"][data-r="r2"]'); await a.waitForSelector('[data-k="tj"][data-v="true"][disabled]');
  await x.click('[data-net="leave"]'); await a.click('[data-net="leave"]'); await a.click('[data-net="join"][data-r="r1"]'); await a.waitForSelector('.nseats');
  ok('開放期間外：一般玩家的房間沒有特鳩開關、硬送也被擋；房裡有一般玩家時開不了特鳩模式');
  const b = await player('小華');
  assert.equal(await a.locator('[data-k="tj"].on').innerText(), '關'); assert.ok(!('tj' in (await db('rk_rooms/r1/cfg'))));
  await a.click('[data-net="cfg"][data-k="tj"][data-v="true"]'); await b.waitForFunction(() => document.querySelector('#modal').innerText.includes('特鳩模式'));
  await a.click('[data-net="fill"][data-v="1"]'); await a.waitForFunction(() => /補 1 位/.test(document.querySelector('[data-net="fill"].on').innerText));
  await a.click('[data-net="cfg"][data-k="tl"][data-v="0"]'); await a.waitForFunction(() => document.querySelector('[data-k="tl"].on').innerText === '無限制');
  assert.ok(await b.locator('#modal h2 .tjtag').isVisible()); assert.equal(await b.locator('#modal h2 [role="img"]').getAttribute('aria-label'), '鳩特拉密特鳩模式'); await a.screenshot({ path: path.join(OUT, 'tjnet_lobby.png') });
  await x.waitForSelector('.rcard[data-room="r1"] button:has-text("暫不開放")'); assert.ok(!(await x.locator('#modal').innerText()).includes('特鳩')); assert.equal(await x.locator('.rcard[data-room="r1"] button').isDisabled(), true);
  assert.equal((await x.evaluate(() => window.RKNet.join('r1', window.JutorRummikubOnline.uid, 'x', {}))).code, 'TJ_ONLY'); await x.screenshot({ path: path.join(OUT, 'tjnet_gate.png') });
  ok('開放期間外：一般玩家的大廳看不到特鳩字樣，特鳩房顯示「暫不開放」、進不去');
  ok('房主開啟特鳩模式，另一位玩家同步看到（一般房間沒有這個欄位）');
  await a.click('[data-net="ready"]'); await b.click('[data-net="ready"]'); await a.click('[data-net="start"]:not([disabled])');
  await Promise.all([a, b].map((p) => p.waitForFunction(() => document.querySelectorAll('#hand .tile').length === 14 && !document.querySelector('#tjTray').hidden)));
  await x.waitForFunction(() => /暫不開放・真人 2/.test(document.querySelector('.rcard[data-room="r1"]').innerText)); assert.ok(!(await x.locator('#modal').innerText()).includes('特鳩'));

  /* 測試用：直接改模擬器裡的房間，讓指定的人輪到、手上有指定的卡（先把電腦座位的自動出牌停住：輪到真人就不會動） */
  const seatOf = async (p) => { const u = await p.evaluate(() => window.JutorRummikubOnline.uid), g = await db('rk_rooms/r1/g'); return Object.values(g.seats).findIndex((s) => s.uid === u); };
  const sa = await seatOf(a), sb = await seatOf(b), bot = 3 - sa - sb;
  async function setup(seat, cards, more = {}) {
    const g = await db('rk_rooms/r1/g'), tj = { ...g.tj, frz: [false, false, false], skip: [false, false, false], hit: [-99, -99, -99], dir: 1, ...more }; delete tj.offer; if (more.offer) tj.offer = more.offer;
    tj.cards = [0, 1, 2].map((i) => (i === seat ? cards : i === bot ? [] : (tj.cards && tj.cards[i]) || []));
    await db('rk_rooms/r1/g', 'PATCH', { tj, turn: seat, ts: 0, dl: 0, v: g.v + 1, last: { s: seat, a: 'draw', n: 1, brk: 0, v: g.v + 1 } });
    const p = seat === sa ? a : b; await p.waitForFunction((v) => window.JutorRummikub.state.phase === 'human' && window.JutorRummikubOnline.state.room.g.v === v, g.v + 1);
  }
  const state = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.JutorRummikub.state.G)));
  const loc = (me, s) => (s - me + 3) % 3;
  async function use(p, c, who) {
    await p.click(`#tjTray .tjcard[data-c="${c}"]`); if (await p.locator('.tjtiles').count()) await p.click('.tjtiles button >> nth=0');
    if (who !== undefined) await p.click(`.tjwho button[data-p="${who}"]`); await p.click('[data-tj="use"]');
  }

  /* 凍結：兩邊都看到用卡動畫，被凍結的人整個畫面結冰 */
  await setup(sa, ['dongjie', 'zhence']);
  assert.ok((await b.locator(`.opp[data-p="${loc(sb, sa)}"] .tjb`).innerText()).trim().endsWith('2'), '對手看得到張數');
  assert.ok(!(await b.evaluate(() => document.querySelector('#opps').innerHTML + document.querySelector('#tjTray').innerHTML)).match(/dongjie|凍結|zhence/), '看不到是哪幾張');
  await use(a, 'dongjie', loc(sa, sb));
  await Promise.all([a, b].map((p) => p.waitForFunction(() => /使用「凍結」/.test(document.querySelector('#tjFx') && document.querySelector('#tjFx').innerText))));
  await b.waitForSelector('#tjIce:not([hidden])'); await a.waitForSelector(`.opp.frz[data-p="${loc(sa, sb)}"]`);
  await b.waitForTimeout(2600); await b.screenshot({ path: path.join(OUT, 'tjnet_frozen.png') });
  ok('用凍結：兩邊同步播動畫，被凍結的人冰框、對手看到名牌結冰；卡片張數公開、內容不公開');
  await b.waitForFunction(() => window.JutorRummikub.state.phase === 'human', null, { timeout: 30000 }); await b.click('#bDraw'); await b.waitForSelector('#tjIce', { state: 'hidden' });
  ok('被凍結的人抽牌後解凍');

  /* 抽 2 選 1：只有輪到的人看到卡 */
  await setup(sb, [], { offer: { s: sb, c: ['jiaohuan', 'lianchou'] } });
  await b.waitForSelector('.tjflip.open >> nth=1'); assert.equal(await a.locator('#tjPick').isVisible(), false); assert.equal(await b.locator('#bDraw').isDisabled(), true);
  await b.click('.tjflip >> nth=0'); await b.click('[data-tj="take"]'); await b.waitForSelector('#tjTray .tjcard[data-c="jiaohuan"]');
  assert.equal((await db('rk_rooms/r1/g/last')).c, undefined); ok('抽 2 選 1：只有本人看得到，選了哪張不廣播');

  /* 交換：兩邊手牌都同步，旁人只看到牌背 */
  await b.waitForFunction(() => window.JutorRummikub.state.phase === 'human');
  const before = await state(b); await use(b, 'jiaohuan', loc(sb, sa)); await a.waitForFunction(() => /使用「交換」/.test(document.querySelector('#tjFx').innerText));
  const after = await state(b), g1 = await db('rk_rooms/r1/g'); assert.equal(after.hands[0].filter((x) => !before.hands[0].includes(x)).length, 1); assert.deepEqual((await state(a)).hands[0], Object.values(g1.hands[sa]));
  ok('交換：兩台裝置的手牌一致');

  /* 偵測：結果只有自己看到；召喚鳩牌：同步成同一張 106 */
  await setup(sa, ['zhence', 'zhaohuan']); const seen = b.waitForFunction(() => /使用「偵測」/.test(document.querySelector('#tjFx').innerText)); await use(a, 'zhence'); await a.waitForSelector('#tjDet:not([hidden])'); await seen;
  assert.equal(await b.evaluate(() => { const e = document.querySelector('#tjDet'); return !e || e.hidden; }), true); await a.click('#tjDet button'); ok('偵測：結果只出現在用卡的人畫面上');
  await setup(sa, ['zhaohuan']); await use(a, 'zhaohuan'); await a.waitForSelector('#hand .tile.ju'); assert.ok(Object.values((await db('rk_rooms/r1/g/hands'))[sa]).includes(106)); ok('召喚鳩牌：寫進房間並同步');
  /* 沉睡回合：自己看得到倒數、對手畫面完全沒有；重新整理後不變；打不出去 */
  assert.deepEqual(Object.values(await db('rk_rooms/r1/g/tj/sl')), [3]); assert.equal(await b.locator('.zzt').count(), 0); assert.ok(!(await b.evaluate(() => document.querySelector('#app').innerHTML)).includes('沉睡'));
  const lock = () => a.locator('#hand .tile.ju .zzt').innerText(); assert.equal(await lock(), '🔒3');
  await setup(sa, []); { const t0 = await db('rk_rooms/r1/g/tj'); await setup(sa, [], { sz: [106], sl: t0.sl }); }
  await a.reload(); await a.waitForSelector('#hand .tile.ju .zzt'); assert.equal(await lock(), '🔒3'); await a.waitForFunction(() => window.JutorRummikub.state.phase === 'human');
  assert.equal(await a.evaluate(() => { const R = window.JutorRummikub; return R.moveTo([106], { fresh: true }); }), false); assert.equal(await a.locator('#tjNote').innerText(), '鳩牌沉睡中，還剩 3 回合');
  await a.click('#bDraw'); await a.waitForFunction(() => { const e = document.querySelector('#hand .tile.ju .zzt'); return e && e.textContent === '🔒2'; }); assert.deepEqual(Object.values(await db('rk_rooms/r1/g/tj/sl')), [2]);
  ok('召喚的鳩牌沉睡中：倒數寫進房間、只有本人看得到、重新整理後一致、過完一回合少 1');

  /* 跳過、換牌、連抽、迴轉也走一遍 */
  await setup(sb, ['tiaoguo']); await use(b, 'tiaoguo', loc(sb, sa)); await a.waitForFunction(() => /使用「跳過」/.test((document.querySelector('#tjFx') || {}).innerText)); assert.ok((await db('rk_rooms/r1/g/tj')).skip[sa] || (await db('rk_rooms/r1/g/tj/sk')));
  await setup(sa, ['huanpai']); let h0 = await state(a); const hid = b.waitForSelector('.tjrub.hid'); await use(a, 'huanpai'); await a.waitForSelector('.tjrub'); await hid; assert.equal((await state(a)).hands[0].length, h0.hands[0].length);
  await setup(sb, ['lianchou']); h0 = await state(a); await use(b, 'lianchou', loc(sb, sa)); await a.waitForFunction((k) => window.JutorRummikub.state.G.hands[0].length === k, h0.hands[0].length + 2);
  await setup(sa, ['huizhuan']); await use(a, 'huizhuan'); await b.waitForFunction(() => window.JutorRummikub.state.G.tj.dir === -1);
  ok('跳過、換牌（對手只看到牌背）、連抽、迴轉都同步');

  /* 變色：本人立刻看到新顏色；另一台只知道「用了變色」，畫面與廣播都沒有是哪張、什麼顏色；打出後兩邊都是新顏色 */
  { await b.waitForFunction(() => window.JutorRummikub.state.phase !== 'sending'); const g = await db('rk_rooms/r1/g'), keep = [55, 56, 5], list = (o) => Object.values(o || {}); let free = list(g.pool); const hands = [0, 1, 2].map((i) => list(g.hands[i]).filter((x) => !keep.includes(x)));
    hands[sa] = [...keep, ...hands[sa].slice(0, 4)]; const held = new Set([...hands.flat(), ...list(g.table).flatMap(list)]); free = [...Array(106).keys()].filter((x) => !held.has(x)); await db('rk_rooms/r1/g', 'PATCH', { hands, pool: free, table: [], ice: [true, true, true] });
    await setup(sa, ['bianse'], { sl: [0, 0, 0, 0] }); const dyed = 170 + 5 * 4 + 2, sayB = b.waitForFunction(() => { const e = document.querySelector('#tjFx'); return e && e.querySelector('.tjdyefx') && { t: e.innerText, tiles: e.querySelectorAll('.tile').length }; });
    await a.click('#tjTray .tjcard[data-c="bianse"]'); await a.click('.tjtiles [data-id2="5"]'); await a.click('.tjdye [data-k="2"]'); await a.click('[data-tj="use"]');
    const seenB = await (await sayB).jsonValue(); assert.equal(seenB.t.trim(), '阿明把一張手牌變色了'); assert.equal(seenB.tiles, 0, '動畫裡沒有牌面'); await b.screenshot({ path: path.join(OUT, 'tjnet_bianse_other.png') });
    await a.waitForSelector(`#hand .tile.c2[data-id="${dyed}"]`); const last = await db('rk_rooms/r1/g/last'); assert.deepEqual([last.a, last.c, last.t], ['card', 'bianse', -1]); assert.deepEqual(Object.keys(last).filter((k) => /tile|color|id/.test(k)), []);
    await b.waitForFunction((p) => /用變色/.test(document.querySelector(`.opp[data-p="${p}"]`).innerText), loc(sb, sa)); assert.equal(await b.evaluate((id) => document.querySelectorAll(`[data-id="${id}"],[data-id2="${id}"]`).length, dyed), 0); assert.deepEqual(list((await db('rk_rooms/r1/g/hands'))[sa]), (await state(a)).hands[0]);
    await a.reload(); await a.waitForSelector(`#hand .tile.c2[data-id="${dyed}"]`); ok('變色：本人看到新顏色、重新整理後一致；對手只看到「用了變色」，畫面與廣播都不含是哪張、什麼顏色');
    await setup(sa, []); assert.equal(await a.evaluate((d) => window.JutorRummikub.moveTo([55, 56, d], { fresh: true }), dyed), true); await a.evaluate(() => window.JutorRummikub.render()); await a.click('#bSubmit:not([disabled])');
    await Promise.all([a, b].map((p) => p.waitForSelector(`#melds .tile.c2[data-id="${dyed}"]`))); const g9 = await db('rk_rooms/r1/g'); assert.ok(list(g9.table).flatMap(list).includes(dyed)); ok('變色的牌打出後，兩台裝置的桌面都是新顏色'); await a.waitForTimeout(2500); }

  /* 電腦座位由房主代出：可以抽卡、用卡 */
  const g2 = await db('rk_rooms/r1/g'); await db('rk_rooms/r1/g', 'PATCH', { tj: { ...g2.tj, dir: 1, offer: { s: bot, c: ['lianchou', 'tiaoguo'] }, cards: [0, 1, 2].map((i) => (i === bot ? [] : ['zhence'])) }, turn: bot, ts: 0, v: g2.v + 1, last: { s: bot, a: 'draw', n: 1, brk: 0, v: g2.v + 1 } });
  await a.waitForFunction((v) => window.JutorRummikubOnline.state.room.g.v >= v, g2.v + 3); assert.equal(Object.values((await db('rk_rooms/r1/g/tj')).cards[bot] || {}).length <= 1, true);
  const [ga, gb] = await Promise.all([state(a), state(b)]); assert.deepEqual(ga.table, gb.table); assert.equal(ga.pool.length, gb.pool.length); ok('電腦座位會抽卡並繼續行動，兩台裝置狀態一致');

  /* GM 設定開放期間：一般玩家的裝置讀到後就能開；還沒開打就關閉 → 房間自動改回一般模式；開打後關閉 → 照打完、可重連 */
  const today = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10), set = async (on) => { const r = await a.evaluate(([on, d]) => (on ? window.RummikubTejiuGate.save(d, d) : window.RummikubTejiuGate.clear()), [on, today]); assert.deepEqual(r, { ok: true }); await Promise.all([x, y].map((p) => p.evaluate(() => window.RummikubTejiuGate.refresh(true)))); };
  assert.equal((await x.evaluate((d) => window.RummikubTejiuGate.save(d, d), today)).ok, false);
  const y = await player('阿花', false, null); await set(true); await x.waitForSelector('.rcard[data-room="r1"] .ri:has-text("特鳩模式")');
  await x.click('[data-net="join"][data-r="r3"]'); await x.click('[data-k="tj"][data-v="true"]:not([disabled])'); await y.click('[data-net="join"][data-r="r3"]:not([disabled])'); await y.waitForSelector('#modal h2 .tjtag');
  const c3 = await db('rk_rooms/r3'); assert.equal(c3.cfg.tj, 3); assert.ok(Object.values(c3.mem).every((m) => !('tj' in m)));
  await set(false); await x.waitForSelector('[data-k="tj"]', { state: 'detached' }); await y.waitForFunction(() => !document.querySelector('#modal').innerText.includes('特鳩')); assert.ok(!('tj' in (await db('rk_rooms/r3/cfg'))));
  ok('開放期間：GM 設定後一般玩家就能開特鳩房；還沒開打就關閉，房間自動改回一般模式');
  await set(true); await x.click('[data-k="tj"][data-v="true"]:not([disabled])'); await y.waitForSelector('#modal h2 .tjtag'); await y.click('[data-net="ready"]'); await x.click('[data-net="ready"]'); await x.click('[data-net="start"]:not([disabled])');
  await Promise.all([x, y].map((p) => p.waitForFunction(() => document.querySelectorAll('#hand .tile').length === 14 && !document.querySelector('#tjTray').hidden))); await set(false);
  await y.reload(); await y.waitForFunction(() => document.querySelectorAll('#hand .tile').length >= 14 && !document.querySelector('#tjTray').hidden && !window.RummikubTejiuGate.allowed()); assert.ok((await db('rk_rooms/r3/g')).tj);
  ok('開打後關閉：照打完，重新整理也回得來');
  /* 從特鳩房回主目錄：一般玩家（已關閉）與 GM 都要是原本的主目錄；GM 名單、開放期間原封不動 */
  const home = (p) => p.evaluate(() => { const h = document.querySelector('#modal .hm'); return { red: document.body.classList.contains('tj'), stamp: document.querySelectorAll('.tjtag').length, title: h.querySelector('h2').innerText, gm: !!h.querySelector('[data-tj="gm"]'), fest: !!h.querySelector('[data-tj="mode"]'), tj: /特鳩|GM/.test(h.innerText), tray: !document.querySelector('#tjTray').hidden }; });
  const lists = () => Promise.all([db('gm_keys'), db('rk_tejiu')]), was = await lists();
  await y.click('#bRestart'); await y.locator('#modal [data-net="leave"], #modal [data-net="quit"], #modal [data-net="away"]').first().click(); await y.waitForSelector('.rcard');
  assert.equal(await y.evaluate(() => document.body.classList.contains('tj')), false, '離開特鳩房後，大廳是一般主題'); await y.click('#modal [data-net="home"]'); await y.waitForSelector('#modal .hm');
  assert.deepEqual(await home(y), { red: false, stamp: 0, title: '鳩特拉密', gm: false, fest: false, tj: false, tray: false }); await y.screenshot({ path: path.join(OUT, 'home_B_after_room.png') });
  const c = await player('GM二號', true, 'r2'); await c.click('[data-k="tj"][data-v="true"]:not([disabled])'); await c.waitForSelector('#modal h2 .tjtag'); assert.equal(await c.evaluate(() => document.body.classList.contains('tj')), true);
  await c.click('[data-net="leave"]'); await c.waitForSelector('.rcard'); assert.equal(await c.evaluate(() => document.body.classList.contains('tj')), false); await c.click('#modal [data-net="home"]'); await c.waitForSelector('#modal .hm');
  assert.deepEqual(await home(c), { red: false, stamp: 0, title: '鳩特拉密', gm: true, fest: true, tj: true, tray: false }); assert.deepEqual(await lists(), was);
  ok('從特鳩房返回：一般玩家與 GM 的主目錄都不變；GM 名單與開放期間沒有被改動');
  await db('.settings/rules', 'PUT', { rules: { '.read': true, '.write': true } });
  assert.deepEqual(errors, []); await browser.close(); console.log(`Rummikub tejiu online e2e passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
