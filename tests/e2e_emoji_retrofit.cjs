/* 既有遊戲的 emoji 互動：真瀏覽器端對端測試（不在 CI 跑，需要 playwright）。
   五子棋、象棋、西洋棋、將棋的本地雙人與對電腦，加上拉密單人；不連任何資料庫。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_emoji_retrofit.cjs [截圖資料夾] */
'use strict';
const assert = require('node:assert/strict'), { chromium } = require('./pw_app.cjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8123', OUT = process.argv[2], run = (n) => !process.env.PART || process.env.PART === n; // PART=menu、play 可以分開跑
const act = (a) => `[data-act="${a}"]`, M = (a) => '#modal ' + act(a);
/* pvp／ai：開局要點的按鈕；move：走一步；moved：已走幾手；snd：音效開關；seats：[上方, 下方] 座位 */
const GAMES = {
  xiangqi: { pvp: [M('pvp'), M('start')], ai: [M('solo'), '#modal [data-k=side][data-v="1"]', M('start')], human: 'red', seats: ['black', 'red'], plate: { black: '#opponent', red: '#self' }, board: '#board', snd: '#sound',
    prefs: { xq_dim: '2d' }, move: ['[data-sq="70"]', '[data-sq="67"]'], moved: () => document.querySelectorAll('#kifu li').length },
  chess: { pvp: [M('pvp'), M('start')], ai: [M('solo'), '#modal [data-k=side][data-v="1"]', M('start')], human: 'white', seats: ['black', 'white'], plate: { black: '#opponent', white: '#self' }, board: '#board', snd: '#sound',
    prefs: { cs_prefs: { dim: '2d', autoFlip: true } }, move: ['[data-sq="100"]', '[data-sq="68"]'], moved: () => document.querySelectorAll('#kifu .mv').length, flips: true },
  shogi: { pvp: [M('pvp'), M('start')], ai: [M('solo'), M('start')], human: 'sente', seats: ['gote', 'sente'], plate: { gote: '#row1', sente: '#row0' }, board: '#board', snd: '#bSnd',
    raw: { sg_dim: '2d' }, move: ['[data-sq="54"]', '[data-sq="45"]'], moved: () => document.querySelectorAll('#kifu span').length },
  gomoku: { pvp: ['#modal [data-md=pvp]', M('start')], ai: ['#modal [data-md=ai]', '#modal [data-me="1"]', M('start')], human: 'black', seats: ['white', 'black'], plate: { white: '#opp', black: '#me' }, board: '#boardWrap', snd: '#sfxBtn',
    prefs: { 'jutor-gomoku-settings-v1': { confirm: false, music: false } }, move: ['#board'], moved: () => window.__gmTest.G.turns.length },
};
(async () => {
  const browser = await chromium.launch(), errors = [];
  async function open(name, g, size) {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true, deviceScaleFactor: OUT ? 2 : 1 });
    await ctx.route(/firebaseio|googleapis|gstatic/, (r) => r.abort());
    await ctx.addInitScript((kv) => {
      for (const [k, v] of Object.entries(kv)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
      /* 只數 emoji 的 pop：元件的起音頻率是 380 → 920 */
      window.__pop = 0; const r = AudioParam.prototype.exponentialRampToValueAtTime; AudioParam.prototype.exponentialRampToValueAtTime = function (v, t) { if (v === 920) window.__pop++; return r.call(this, v, t); };
    }, { ...Object.fromEntries(Object.entries(g.prefs || {}).map(([k, v]) => [k, JSON.stringify(v)])), ...(g.raw || {}) });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(name + ': ' + e));
    await p.goto(`${BASE}/games/${name}.html?ceremony=0`); return p;
  }
  const shot = (p, n) => OUT ? p.screenshot({ path: `${OUT}/${n}.png` }) : null;
  const btns = async (p) => (await p.locator('.je-btn').evaluateAll((b) => b.map((x) => x.dataset.player))).sort();
  const bub = (p, id) => p.locator(`.je-bubble[data-player="${id}"]`);
  const say = async (p, id, e) => { await p.tap(`.je-btn[data-player="${id}"]`); await p.tap(`.je-menu [data-emoji="${e}"]`); };
  const box = (p, s) => p.locator(s).boundingBox();

  async function pvp(name, size) {
    const g = GAMES[name], tag = `${name}_${size[0]}`, p = await open(name, g, size);
    assert.deepEqual(await btns(p), [], '還沒開局沒有按鈕');
    for (const s of g.pvp) await p.tap(s);
    await p.waitForSelector('.je-btn'); assert.deepEqual(await btns(p), [...g.seats].sort(), '雙人兩邊都有');
    for (const id of g.seats) {
      const b = await p.locator(`${g.plate[id]} .je-btn[data-player="${id}"]`).boundingBox();
      assert.ok(b.width >= 44 && b.height >= 44 && b.x >= 0 && b.x + b.width <= size[0], tag + JSON.stringify(b));
    }
    assert.equal(await p.locator('.je-menu button').count(), 14);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, tag + ' 沒有橫向溢出');
    /* 送出、冷卻中換圖不疊加、兩人同時存在、不攔截點擊、時間到消失 */
    const [top, bot] = g.seats, t0 = Date.now();
    await say(p, bot, '👍'); await say(p, bot, '🦔'); assert.ok(Date.now() - t0 < 1900, '要在冷卻內完成');
    assert.equal(await p.locator('.je-bubble').count(), 1); assert.equal(await bub(p, bot).textContent(), '🦔');
    assert.equal(await p.evaluate(() => window.__pop), 1, '冷卻中換圖不再響');
    await say(p, top, '🔥'); assert.equal(await p.locator('.je-bubble').count(), 2); await shot(p, tag);
    assert.equal(await p.evaluate(() => [...document.querySelectorAll('.je-bubble')].some((b) => { const r = b.getBoundingClientRect(), h = document.elementFromPoint(r.x + 30, r.y + 30); return h && h.closest('.je-layer'); })), false, '泡泡不攔截點擊');
    /* 泡泡還在時走一步：名牌重畫後泡泡與按鈕都還在 */
    for (const s of g.move) await p.tap(s);
    await p.waitForFunction(`(${g.moved})() === 1`); assert.equal(await bub(p, top).count(), 1, tag + ' 重畫後泡泡還在');
    if (g.flips) {                                                   /* 自動翻轉：座位搬家，按鈕與泡泡跟著走 */
      await p.waitForFunction(() => document.querySelector('#self .je-btn[data-player=black]')); assert.equal(await bub(p, top).count(), 1, '翻面後泡泡還在');
      const [b, m] = [await bub(p, top).boundingBox(), await box(p, '#self .player-mark')]; assert.ok(b.y < m.y && m.y - b.y < 100, '泡泡跟到新位置');
    }
    await p.waitForFunction(() => !document.querySelector('.je-bubble')); const life = Date.now() - t0; assert.ok(life > 2400 && life < 7000, 'life ' + life);
    assert.deepEqual(await btns(p), [...g.seats].sort());
    /* 選單開著點棋盤只關選單（落點離選單 20px 以上，觸控有容差） */
    const n = await p.evaluate(`(${g.moved})()`), me = g.flips ? top : bot; await p.tap(`.je-btn[data-player="${me}"]`); assert.equal(await p.locator('.je-menu').isVisible(), true); await p.waitForTimeout(200);   /* 等展開動畫結束再量位置 */
    const m = await box(p, '.je-menu'), r = await box(p, g.board), pt = [[.5, .5], [.5, .1], [.1, .5], [.5, .9]].map(([x, y]) => [r.x + r.width * x, r.y + r.height * y]).find(([x, y]) => x < m.x - 20 || x > m.x + m.width + 20 || y < m.y - 20 || y > m.y + m.height + 20);
    await p.touchscreen.tap(...pt); await p.waitForTimeout(100); assert.equal(await p.locator('.je-menu').isVisible(), false); assert.equal(await p.evaluate(`(${g.moved})()`), n);
    /* 音效關掉就不響 */
    const c = await p.evaluate(() => window.__pop); await p.tap(g.snd); await p.waitForTimeout(100); await say(p, me, '😂'); assert.equal(await bub(p, me).count(), 1); assert.equal(await p.evaluate(() => window.__pop), c, tag + ' 靜音');
    console.log('ok', tag, 'pvp'); await p.context().close();
  }
  async function ai(name) {
    const g = GAMES[name], p = await open(name, g, [390, 844]);
    for (const s of g.ai) await p.tap(s);
    await p.waitForSelector('.je-btn'); assert.deepEqual(await btns(p), [g.human], name + ' 電腦座位沒有按鈕');
    await say(p, g.human, '🤷'); assert.equal(await bub(p, g.human).textContent(), '🤷'); await shot(p, name + '_ai'); console.log('ok', name, 'ai'); await p.context().close();
  }
  async function rummikub(size) {
    const p = await open('rummikub', {}, size), tag = 'rummikub_' + size[0];
    assert.deepEqual(await btns(p), []); await p.tap('[data-do="solo"]'); await p.tap('[data-do="next"]');
    for (const k of [0, 1, 2]) await p.tap(`[data-lv="${k}:easy"]`); await p.tap('[data-do="go"]');
    await p.waitForSelector('.je-btn'); assert.deepEqual(await btns(p), ['p0'], '只有自己有按鈕');
    const b = await box(p, '.je-btn'); assert.ok(b.width >= 44 && b.height >= 44 && b.x + b.width <= size[0]);
    await say(p, 'p0', '🤔'); assert.equal(await bub(p, 'p0').textContent(), '🤔'); await shot(p, tag);
    await p.waitForSelector('#bDraw:not([disabled])'); await p.tap('#bDraw'); assert.equal(await bub(p, 'p0').count(), 1, '抽牌重畫後泡泡還在');
    await p.waitForFunction(() => !document.querySelector('.je-bubble'));
    const c = await p.evaluate(() => window.__pop); assert.equal(c, 1); await p.tap('#bSnd'); await say(p, 'p0', '🙏'); assert.equal(await bub(p, 'p0').count(), 1); assert.equal(await p.evaluate(() => window.__pop), c, '跟 rk_mute');
    await p.evaluate(() => window.JutorRummikub.startTutorial()); assert.deepEqual(await btns(p), [], '新手教學不顯示');
    console.log('ok', tag); await p.context().close();
  }
  /* 八款都開選單：14 個表情完整在畫面內、互不重疊、順序正確、按鈕不小於 44px；一排 7 個，320 寬一排 5 個 */
  const BOARDS = { reversi: [M('pvp')], watermelon: [M('pvp')], ludo: [M('party'), M('start')] };
  async function menuFits(name, size) {
    const g = GAMES[name] || (BOARDS[name] && { pvp: BOARDS[name] }), p = await open(name, g || {}, size), tag = `${name}_menu_${size.join('x')}`;
    if (g) for (const s of g.pvp) await p.tap(s);
    else { await p.tap('[data-do="solo"]'); await p.tap('[data-do="next"]'); for (const k of [0, 1, 2]) await p.tap(`[data-lv="${k}:easy"]`); await p.tap('[data-do="go"]'); }
    await p.waitForSelector('.je-btn'); await p.locator('.je-btn').last().tap(); await p.waitForTimeout(250);
    const r = await p.locator('.je-menu button').evaluateAll((b) => b.map((x) => { const q = x.getBoundingClientRect(); return { e: x.textContent, l: q.left, t: q.top, r: q.right, b: q.bottom }; }));
    assert.deepEqual(r.map((x) => x.e), ['👍', '😂', '😢', '🤔', '😴', '🔥', '❤️', '🙏', '🦔', '❓', '❗️', '😡', '😊', '🤷'], tag);
    const rows = {}; for (const x of r) { rows[Math.round(x.t)] = (rows[Math.round(x.t)] || 0) + 1; assert.ok(x.r - x.l >= 44 && x.b - x.t >= 44, tag + ' 按鈕太小'); }
    assert.deepEqual(Object.values(rows), size[0] < 352 ? [5, 5, 4] : [7, 7], tag);
    for (const [i, x] of r.entries()) {
      assert.ok(x.l >= 0 && x.t >= 0 && x.r <= size[0] && x.b <= size[1], tag + JSON.stringify(x));
      assert.ok(r.slice(i + 1).every((y) => y.l >= x.r || y.r <= x.l || y.t >= x.b || y.b <= x.t), tag + ' 重疊');
    }
    await shot(p, tag); console.log('ok', tag); await p.context().close();
  }
  for (const z of [[320, 568], [360, 640], [375, 667], [390, 844], [568, 320]]) if (run('menu')) for (const set of [Object.keys(GAMES), [...Object.keys(BOARDS), 'rummikub']]) await Promise.all(set.map((n) => menuFits(n, z)));
  if (run('play')) {
  await Promise.all([...Object.keys(GAMES).map((n) => pvp(n, [390, 844])), rummikub([390, 844])]);
  await Promise.all([...Object.keys(GAMES).map((n) => pvp(n, [844, 390])), rummikub([844, 390])]);
  await Promise.all(Object.keys(GAMES).map(ai)); }
  await browser.close(); assert.deepEqual(errors, []); console.log('emoji retrofit e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
