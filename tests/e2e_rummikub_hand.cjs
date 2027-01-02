/* 鳩特拉密三功能（單人與多人各驗一次）：
   ① 手牌區內拖曳＝理牌（自己回合、別人回合都可以；滑鼠與觸控），拖到桌面＝出牌，點選照舊；同步重繪不打亂本機排列
   ② 別人回合點桌上的牌＝金框標記、再點取消；不動牌、不同步、不影響出牌；牌組改變時自動清除
   ③ 777／789 理牌＝自動歸位（抽到的牌插進正確位置）；手動排過＝新抽的牌放最後並標「新」；再按理牌恢復自動歸位
   前置同 e2e_rummikub_online.cjs：python3 -m http.server 8123、Firebase 模擬器 127.0.0.1:9000、FIREBASE_SDK。
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_hand.cjs [截圖資料夾] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const RC = require('../games/rummikub_core.js');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp';
const NS = 'element-uno-default-rtdb', EMU = 'http://127.0.0.1:9000';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000&ceremony=0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

/* 牌號：顏色 c（0～3）、數字 v（1～13）、第 k 副（0／1） */
const T = (c, v, k = 0) => c * 26 + k * 13 + (v - 1);
const sortHand = (ids, mode) => ids.slice().sort((a, b) => {
  const key = (id) => RC.isJoker(id) ? 1e6 + id : mode === '789' ? RC.colorOf(id) * 100 + RC.numOf(id) : RC.numOf(id) * 10 + RC.colorOf(id);
  return key(a) - key(b) || a - b;
});

async function context(browser, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 2, ...opts });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (route) => {
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK, path.basename(new URL(route.request().url()).pathname))) });
  });
  /* 絕不碰正式資料庫：REST 讀取改導到本機模擬器，其他一律擋掉 */
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, async (route) => {
    const req = route.request(), u = new URL(req.url());
    if (req.method() !== 'GET' || u.hostname !== NS + '.firebaseio.com' || !u.pathname.endsWith('.json')) return route.abort();
    u.searchParams.set('ns', NS);
    const r = await fetch(`${EMU}${u.pathname}?${u.searchParams}`);
    route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
  });
  return ctx;
}
const H = (p) => p.evaluate(() => window.JutorRummikub.hand);
const shown = (p) => p.evaluate(() => [...document.querySelectorAll('#hand .tile[data-id]')].map((e) => +e.dataset.id));
const center = async (p, sel) => { const b = await p.locator(sel).first().boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, b }; };
/* 滑鼠拖曳：從 id 這張牌拖到 to（座標），放開前可先截圖 */
async function mouseDrag(p, id, to, beforeUp) {
  const a = await center(p, `#hand .tile[data-id="${id}"]`);
  await p.mouse.move(a.x, a.y); await p.mouse.down();
  const steps = 8;
  for (let k = 1; k <= steps; k++) { await p.mouse.move(a.x + (to.x - a.x) * k / steps, a.y + (to.y - a.y) * k / steps); await sleep(16); }
  await sleep(60);
  if (beforeUp) await beforeUp();
  await p.mouse.up();
  await sleep(350);
}
/* 放到 target 這張牌的左半邊＝插在它前面 */
const leftOf = async (p, id) => { const c = await center(p, `#hand .tile[data-id="${id}"]`); return { x: c.b.x + c.b.width * 0.2, y: c.y }; };
/* 觸控拖曳（CDP 真的觸控事件 → pointerType=touch） */
async function touchDrag(p, cdp, id, to) {
  const a = await center(p, `#hand .tile[data-id="${id}"]`);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
  for (let k = 1; k <= 8; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (to.x - a.x) * k / 8, y: a.y + (to.y - a.y) * k / 8 }] }); await sleep(16); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(350);
}
const outline = (p, sel) => p.evaluate((s) => { const st = getComputedStyle(document.querySelector(s)); return st.outlineStyle + ' ' + st.outlineColor; }, sel);
const GOLD = 'rgb(230, 191, 92)';
/* 手動排列後新進的牌：排在最後、有「新」標示，其餘照原本的手動順序 */
function assertExtra(after, before, added) {
  assert.deepEqual(after.order.slice(0, after.order.length - added.length).filter((id) => before.includes(id)), before.filter((id) => after.order.includes(id)));
  assert.deepEqual(after.order.slice(-added.length), added);
  assert.deepEqual(after.xtra, added);
  assert.equal(after.mode, 'manual');
}

/* ───────── 單人：用固定牌局續玩（存檔格式同 rk_save） ───────── */
function soloSave() {
  const hand0 = [T(0, 3), T(0, 5), T(0, 9), T(1, 5), T(1, 7), T(2, 5), T(2, 11), T(3, 2), T(3, 8), T(3, 12), T(1, 1), T(2, 13), T(0, 12), T(1, 10)];
  const table = [[T(2, 1, 1), T(2, 2, 1), T(2, 3, 1)], [T(0, 10, 1), T(1, 10, 1), T(3, 10, 1)]];
  const top = T(0, 7);                                         /* 第一次抽到：黑 7 */
  const used = new Set([...hand0, ...table.flat(), top]);
  const rest = []; for (let id = 0; id < 106; id++) if (!used.has(id)) rest.push(id);
  const hands = [hand0, rest.splice(0, 14), rest.splice(0, 14), rest.splice(0, 14)];
  const G = RC.newGame({ players: 4, seed: 7, iceBreakPoints: 0 });
  Object.assign(G, { hands, table, pool: [...rest, top], turn: 0, status: 'playing', iceBroken: [true, true, true, true] });
  return { v: 1, t: Date.now(), G, order: sortHand(hand0, '789'), marks: [], sortMode: '789', lastAct: ['', '', '', ''], bots: ['easy', 'easy', 'easy'] };
}

async function solo(browser) {
  const ctx = await context(browser, { hasTouch: true });
  const p = await ctx.newPage(), errors = [];
  p.on('pageerror', (e) => errors.push('solo: ' + e.message));
  await p.clock.install();                                    /* 用假時鐘把「電腦回合」停住，才能從容測別人回合的操作 */
  await p.goto(PAGE);
  await p.waitForSelector('#modal:not([hidden]) .hm');
  await p.evaluate((s) => { localStorage.setItem('rk_save', JSON.stringify(s)); window.JutorRummikub.resume(window.JutorRummikub.loadSave()); }, soloSave());
  await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length === 14 && document.querySelector('#modal').hidden);
  let h = await H(p);
  assert.equal(h.mode, 'auto');
  assert.deepEqual(h.order, sortHand(h.order, '789'));
  assert.ok((await p.evaluate(() => document.querySelector('#hand').dataset.mode)).includes('自動歸位・789'));

  /* 自己回合：點選照舊、拖到桌面＝出牌（草稿）、手牌區內拖＝理牌 */
  const t1 = h.order[3];
  await p.click(`#hand .tile[data-id="${t1}"]`);
  assert.ok(await p.locator(`#hand .tile[data-id="${t1}"]`).evaluate((e) => e.classList.contains('sel')));
  await p.click(`#hand .tile[data-id="${t1}"]`);
  const tb = await p.locator('#table').boundingBox();
  await mouseDrag(p, t1, { x: tb.x + tb.width / 2, y: tb.y + tb.height - 30 });
  let st = await p.evaluate(() => window.JutorRummikub.state);
  assert.equal(st.draft.table.length, 3); assert.ok(st.draft.table[2].includes(t1));
  assert.equal((await H(p)).mode, 'auto');
  await p.click('#bUndo'); await sleep(300);
  assert.deepEqual((await H(p)).order, h.order);
  ok('單人・自己回合：點選照舊；拖到桌面＝出牌（草稿多一組，可復原）');

  /* ③-1 自動歸位：789 理牌時抽到黑 7 → 插在黑 5 與黑 9 之間 */
  await p.clock.pauseAt(await p.evaluate(() => Date.now()) + 50);
  await p.click('#bDraw');
  await sleep(700);
  h = await H(p);
  assert.equal(h.order.length, 15); assert.equal(h.mode, 'auto');
  assert.deepEqual(h.order, sortHand(h.order, '789'));
  const i7 = h.order.indexOf(T(0, 7));
  assert.deepEqual(h.order.slice(i7 - 1, i7 + 2), [T(0, 5), T(0, 7), T(0, 9)]);
  assert.deepEqual(await shown(p), h.order);
  await p.screenshot({ path: path.join(OUT, 'rk_hand_auto_solo.png') });
  ok('單人・789 理牌時抽到黑 7，自動歸位到黑 5 與黑 9 之間（不是丟到最後）');

  /* 進到電腦回合後把時間停住 */
  await p.clock.runFor(700);
  assert.equal((await p.evaluate(() => window.JutorRummikub.state.phase)), 'bots');

  /* ① 別人回合手動拖曳理牌（滑鼠）：把最後一張拖到第 6 張前面；拖曳中有金色插入線 */
  const before = (await H(p)).order, last = before[before.length - 1], first = before[5];
  await mouseDrag(p, last, await leftOf(p, first), async () => {
    await p.clock.runFor(40);                                 /* 讓插入線（requestAnimationFrame）畫出來 */
    assert.equal(await p.locator(`#hand .tile.insb[data-id="${first}"]`).count(), 1);
    await p.screenshot({ path: path.join(OUT, 'rk_hand_drag_solo.png') });
  });
  h = await H(p);
  assert.equal(h.mode, 'manual');
  assert.deepEqual(h.order, [...before.slice(0, 5), last, ...before.slice(5, -1)]);
  assert.deepEqual(await shown(p), h.order);
  assert.ok((await p.evaluate(() => document.querySelector('#hand').dataset.mode)).includes('手動排列'));
  assert.equal(await p.locator('#bSort.manual').count(), 1);
  ok('單人・電腦回合也能拖曳理牌（滑鼠），手牌區內放下＝換位置，進入手動排列');

  /* 觸控拖曳：第 5 張拖到第 2 張前面 */
  const cdp = await ctx.newCDPSession(p);
  const b2 = (await H(p)).order, mv = b2[4];
  await touchDrag(p, cdp, mv, await leftOf(p, b2[1]));
  h = await H(p);
  assert.deepEqual(h.order, [b2[0], mv, ...b2.slice(1).filter((x) => x !== mv)]);
  ok('單人・觸控拖曳理牌也可以');
  const manual = h.order;

  /* ② 別人回合點桌上的牌：金框標記、再點取消；不動牌、不影響牌局 */
  const tableBefore = JSON.stringify(await p.evaluate(() => window.JutorRummikub.state.G.table));
  const mk = T(2, 2, 1), mkSel = `#melds .tile[data-id="${mk}"]`;
  await p.click(mkSel);
  assert.equal(await outline(p, mkSel), 'solid ' + GOLD);
  assert.deepEqual((await H(p)).tmarks, [mk]);
  await p.click(mkSel);
  assert.equal(await p.locator(mkSel + '.tmk').count(), 0);
  await p.click(mkSel);
  assert.equal(await p.locator(mkSel + '.tmk').count(), 1);
  assert.equal(JSON.stringify(await p.evaluate(() => window.JutorRummikub.state.G.table)), tableBefore);
  assert.equal((await p.evaluate(() => window.JutorRummikub.state.phase)), 'bots');
  await p.screenshot({ path: path.join(OUT, 'rk_table_mark_solo.png') });
  ok('單人・電腦回合點桌上的牌：整張外框變金色，再點取消；桌面與牌局都沒變');

  /* 電腦走完、輪回自己：手動排列不被打亂 */
  await p.clock.resume();
  await p.waitForFunction(() => window.JutorRummikub.state.phase === 'human' && window.JutorRummikub.state.draft, null, { timeout: 30000 });
  h = await H(p);
  assert.deepEqual(h.order, manual);
  assert.equal(h.mode, 'manual');
  const tbl = await p.evaluate(() => window.JutorRummikub.state.G.table.map((m) => m.slice().sort((a, b) => a - b).join(',')));
  const kept = tbl.includes([T(2, 1, 1), T(2, 2, 1), T(2, 3, 1)].sort((a, b) => a - b).join(','));
  assert.equal((await H(p)).tmarks.includes(mk), kept);                   /* 那組沒被動過 → 標記保留；被動過 → 自動清除 */
  ok('單人・電腦出牌、回合切換後，自己排好的順序不變；桌牌標記' + (kept ? '在牌組沒變時保留' : '因牌組被動過而自動清除'));

  /* 自己回合點桌牌＝選牌（不是標記），標記不影響出牌判定 */
  const anyTbl = await p.evaluate(() => window.JutorRummikub.state.G.table.flat()[0]);
  await p.click(`#melds .tile[data-id="${anyTbl}"]`);
  assert.ok(await p.locator(`#melds .tile[data-id="${anyTbl}"]`).evaluate((e) => e.classList.contains('sel')));
  await p.click(`#melds .tile[data-id="${anyTbl}"]`);

  /* ③-2 手動排過 → 抽到的牌放最後、標「新」 */
  await p.clock.pauseAt(await p.evaluate(() => Date.now()) + 50);
  const pre = (await H(p)).order;
  await p.click('#bDraw'); await sleep(700);
  h = await H(p);
  const got = h.order.filter((id) => !pre.includes(id));
  assert.equal(got.length, 1);
  assertExtra(h, pre, got);
  assert.equal(await p.locator(`#hand .tile.xtra.xtra1[data-id="${got[0]}"] .nw`).count(), 1);
  assert.deepEqual(await shown(p), h.order);
  await p.screenshot({ path: path.join(OUT, 'rk_hand_extra_solo.png') });
  ok('單人・手動排列後抽到的牌不打亂排列，放在最後並標「新」');

  /* 把新牌拖進排列裡 → 不再是「新」 */
  await p.clock.runFor(700);
  await mouseDrag(p, got[0], await leftOf(p, pre[2]));
  h = await H(p);
  assert.deepEqual(h.order, [pre[0], pre[1], got[0], ...pre.slice(2)]);
  assert.deepEqual(h.xtra, []);
  ok('單人・把新抽的牌拖進自己的排列後，「新」標示消失');

  /* 重新整理續玩：手動排列與模式都保留 */
  await p.reload();
  await p.waitForSelector('#modal:not([hidden]) .hm');
  await p.evaluate(() => window.JutorRummikub.resume(window.JutorRummikub.loadSave()));
  await p.waitForFunction(() => document.querySelector('#modal').hidden && document.querySelectorAll('#hand .tile').length >= 15);
  h = await H(p);
  assert.equal(h.mode, 'manual'); assert.deepEqual(h.order.filter((id) => !h.xtra.includes(id)).slice(0, 3), [pre[0], pre[1], got[0]]);
  ok('單人・存檔續玩後手動排列仍保留');

  /* ③-3 再按理牌（手動中）＝依目前的 789 重新理好並恢復自動歸位；之後抽牌又會歸位 */
  await p.clock.resume();                                     /* 讓電腦把回合走完，輪回自己 */
  await p.waitForFunction(() => window.JutorRummikub.state.phase === 'human' && window.JutorRummikub.state.draft, null, { timeout: 30000 });
  await p.clock.pauseAt(await p.evaluate(() => Date.now()) + 50);
  await p.click('#bSort'); await sleep(450);
  h = await H(p);
  assert.equal(h.mode, 'auto'); assert.equal(h.sortMode, '789'); assert.deepEqual(h.order, sortHand(h.order, '789'));
  await p.click('#bDraw'); await sleep(700);
  h = await H(p);
  assert.equal(h.mode, 'auto'); assert.deepEqual(h.order, sortHand(h.order, '789')); assert.deepEqual(h.xtra, []);
  await p.clock.runFor(700);
  await p.click('#bSort'); await sleep(450);                 /* 自動歸位中再按＝切到 777 */
  h = await H(p);
  assert.equal(h.sortMode, '777'); assert.equal(h.mode, 'auto'); assert.deepEqual(h.order, sortHand(h.order, '777'));
  ok('單人・再按理牌恢復自動歸位（789），抽牌又會歸位；自動歸位中再按切換到 777');
  assert.deepEqual(errors, []);
  await ctx.close();
}

/* ───────── 多人：兩位真人（模擬器），不補電腦、時間無限制、30 點破冰關 ───────── */
const roomGet = async () => (await fetch(`${EMU}/rk_rooms/r1.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json();
const roomPut = (k, v) => fetch(`${EMU}/rk_rooms/r1/${k}.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(v) });

async function multi(browser) {
  const ca = await context(browser), cb = await context(browser), errors = [];
  const open = async (ctx, tag) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(tag + ': ' + e.message)); await p.goto(PAGE); await p.waitForFunction(() => window.RKNet && window.JutorRummikubOnline); return p; };
  const pa = await open(ca, 'A'), pb = await open(cb, 'B');
  for (const [p, nm] of [[pa, '阿房'], [pb, '小B']]) {
    await p.click('[data-do="online"]'); await p.fill('#rkName', nm); await p.click('[data-net="name"]');
    await p.waitForFunction(() => document.querySelectorAll('.rcard').length === 3);
  }
  await pa.click('[data-net="join"][data-r="r1"]'); await pa.waitForSelector('.nseats');
  await pa.click('[data-net="cfg"][data-k="tl"][data-v="0"]');
  await pa.click('[data-net="fill"][data-v="0"]');
  await pa.waitForSelector('[data-net="fill"][data-v="0"].on');
  await pa.click('[data-net="cfg"][data-k="ice"][data-v="0"]');
  await pa.waitForSelector('[data-net="cfg"][data-k="ice"][data-v="0"].on');
  await pb.click('[data-net="join"][data-r="r1"]'); await pb.waitForSelector('.nseats');
  await pa.waitForFunction(() => document.querySelectorAll('.nseat:not(.bot):not(.empty)').length === 2);
  await pb.click('[data-net="ready"]');
  await pa.waitForFunction(() => /已準備/.test(document.querySelector('.nseats').innerText));
  await pa.click('[data-net="ready"]');
  await pa.waitForSelector('[data-net="start"]:not([disabled])');
  await pa.click('[data-net="start"]');
  for (const p of [pa, pb]) await p.waitForFunction(() => document.querySelectorAll('#hand .tile').length === 14 && document.querySelector('#modal').hidden);

  /* 換成固定牌局（只改牌，版本 +1）：輪到座位 0；桌上一組紅 1-2-3、一組 10；座位 0 手上有紅 4 可接 */
  const room = await roomGet(), g = room.g;
  const uidA = await pa.evaluate(() => window.JutorRummikubOnline.uid);
  const sA = g.seats.findIndex((s) => s.uid === uidA), sT = 0, sO = 1;
  assert.equal(g.seats.length, 2);
  const handT = [T(2, 4), T(0, 3), T(0, 5), T(0, 9), T(1, 5), T(1, 7), T(2, 5), T(2, 11), T(3, 2), T(3, 8), T(3, 12), T(1, 1), T(2, 13), T(0, 12)];
  const handO = [T(0, 3, 1), T(0, 5, 1), T(0, 9, 1), T(1, 5, 1), T(1, 7, 1), T(2, 5, 1), T(2, 11, 1), T(3, 2, 1), T(3, 8, 1), T(3, 12, 1), T(1, 1, 1), T(2, 13, 1), T(0, 12, 1), T(1, 2)];
  const table = [[T(2, 1, 1), T(2, 2, 1), T(2, 3, 1)], [T(0, 10, 1), T(1, 10, 1), T(3, 10, 1)]];
  const tops = [T(0, 8), T(3, 4)];                              /* 抽牌順序（牌堆從尾端抽）：T 先出牌，O 抽到黑 8，接著 T 抽到 4 */
  const used = new Set([...handT, ...handO, ...table.flat(), ...tops]);
  const rest = []; for (let id = 0; id < 106; id++) if (!used.has(id)) rest.push(id);
  const hands = []; hands[sT] = handT; hands[sO] = handO;
  await roomPut('g', { ...g, hands, table, pool: [...rest, ...tops.slice().reverse()], turn: sT, v: g.v + 1, ice: [true, true], last: null });
  const pT = sA === sT ? pa : pb, pO = pT === pa ? pb : pa;
  for (const p of [pT, pO]) await p.waitForFunction((v) => window.JutorRummikubOnline.state.room.g.v === v && document.querySelectorAll('#melds .meld').length === 2, g.v + 1);
  await pT.waitForFunction(() => window.JutorRummikub.state.phase === 'human');
  const v0 = g.v + 1;
  ok('多人・兩位真人開局（不補電腦、時間無限制），換成固定牌局');

  /* ② 別人回合（O）點桌牌：金框、再點取消；房間資料不變、對手畫面看不到 */
  const mk = T(2, 2, 1), mkSel = `#melds .tile[data-id="${mk}"]`;
  await pO.click(mkSel);
  assert.equal(await outline(pO, mkSel), 'solid ' + GOLD);
  await pO.click(mkSel); assert.equal(await pO.locator(mkSel + '.tmk').count(), 0);
  await pO.click(mkSel); assert.equal(await pO.locator(mkSel + '.tmk').count(), 1);
  await sleep(400);
  const r1 = await roomGet();
  assert.equal(r1.g.v, v0); assert.deepEqual(r1.g.table, table);
  assert.equal(await pT.locator('#melds .tile.tmk').count(), 0);
  assert.ok(!JSON.stringify(r1).includes('tmk') && !JSON.stringify(r1).includes('mark'));
  await pO.screenshot({ path: path.join(OUT, 'rk_table_mark_multi.png') });
  ok('多人・別人回合點桌牌：金框標記／再點取消；房間資料（版本、桌面）不變，對手看不到');

  /* ① 別人回合（O）拖曳理牌：最後一張拖到最前 */
  let bo = (await H(pO)).order;
  await mouseDrag(pO, bo[13], await leftOf(pO, bo[0]), () => pO.screenshot({ path: path.join(OUT, 'rk_hand_drag_multi.png') }));
  let h = await H(pO);
  assert.equal(h.mode, 'manual'); assert.deepEqual(h.order, [bo[13], ...bo.slice(0, 13)]);
  const manualO = h.order;
  ok('多人・別人回合拖曳理牌（只改本機排列）');

  /* 自己回合（T）：手牌區內拖＝理牌、點選照舊、拖到桌面＝出牌草稿 */
  let bt = (await H(pT)).order;
  await mouseDrag(pT, bt[2], await leftOf(pT, bt[0]));
  h = await H(pT);
  assert.equal(h.mode, 'manual'); assert.deepEqual(h.order, [bt[2], bt[0], bt[1], ...bt.slice(3)]);
  const tb = await pT.locator('#table').boundingBox();
  await mouseDrag(pT, bt[5], { x: tb.x + tb.width / 2, y: tb.y + tb.height - 30 });
  assert.equal((await pT.evaluate(() => window.JutorRummikub.state.draft.table.length)), 3);
  await pT.click('#bUndo'); await sleep(300);
  assert.deepEqual((await H(pT)).order, h.order);
  assert.equal((await roomGet()).g.v, v0);
  ok('多人・自己回合：手牌區內拖＝理牌、拖到桌面＝出牌（草稿，可復原）');

  /* T 出牌：紅 4 接到紅 1-2-3（點選 + 「＋」）→ O 的標記因牌組改變自動清除，O 的手動排列不受同步影響 */
  await pT.click(`#hand .tile[data-id="${T(2, 4)}"]`);
  const mi = await pT.evaluate((id) => [...document.querySelectorAll('#melds .meld')].findIndex((m) => m.querySelector(`.tile[data-id="${id}"]`)), T(2, 1, 1));
  await pT.click(`#melds .meld[data-mi="${mi}"] .plus`);
  await pT.waitForSelector('#bSubmit:not([disabled])');
  await pT.click('#bSubmit');
  await pO.waitForFunction((v) => window.JutorRummikubOnline.state.room.g.v === v + 1, v0);
  await sleep(500);
  assert.equal(await pO.locator('#melds .tile.tmk').count(), 0);
  assert.deepEqual((await H(pO)).tmarks, []);
  h = await H(pO); assert.deepEqual(h.order, manualO); assert.equal(h.mode, 'manual');
  ok('多人・對手出牌改變了標記的牌組 → 標記自動清除；同步重繪不打亂本機手動排列');

  /* ③ 現在輪到 O（手動排列中）：抽到的牌放最後、標「新」 */
  await pO.waitForSelector('#bDraw:not([disabled])');
  await pO.click('#bDraw');
  await pO.waitForFunction((v) => window.JutorRummikubOnline.state.room.g.v === v + 2 && document.querySelectorAll('#hand .tile').length === 15, v0);
  await sleep(600);
  h = await H(pO);
  assertExtra(h, manualO, [T(0, 8)]);
  assert.equal(await pO.locator(`#hand .tile.xtra[data-id="${T(0, 8)}"] .nw`).count(), 1);
  assert.deepEqual(await shown(pO), h.order);
  await pO.screenshot({ path: path.join(OUT, 'rk_hand_extra_multi.png') });
  ok('多人・手動排列後抽到的牌放在最後並標「新」，原排列不變');

  /* 輪到 T（手動中）：再按理牌恢復 789 自動歸位 */
  await pT.waitForSelector('#bDraw:not([disabled])');
  await pT.click('#bSort'); await sleep(400);
  h = await H(pT);
  assert.equal(h.mode, 'auto'); assert.equal(h.sortMode, '789'); assert.deepEqual(h.order, sortHand(h.order, '789'));
  await pT.click('#bDraw');
  await pT.waitForFunction((v) => window.JutorRummikubOnline.state.room.g.v === v + 3, v0);
  await sleep(600);
  h = await H(pT);
  assert.equal(h.order.length, 14); assert.deepEqual(h.order, sortHand(h.order, '789')); assert.deepEqual(h.xtra, []);
  const i = h.order.indexOf(T(3, 4));
  assert.deepEqual(h.order.slice(i - 1, i + 1), [T(3, 2), T(3, 4)]);
  await pT.screenshot({ path: path.join(OUT, 'rk_hand_auto_multi.png') });
  ok('多人・再按理牌恢復自動歸位，抽到的 4 自動放進同色 2 之後（789）');

  /* O 切成 777 自動歸位（手動中先按＝恢復 789，再按＝777），排列存在這台裝置：重新整理、自動回房後仍保留 */
  await pO.click('#bSort'); await sleep(400);
  await pO.click('#bSort'); await sleep(400);
  h = await H(pO);
  assert.equal(h.sortMode, '777'); assert.equal(h.mode, 'auto'); assert.deepEqual(h.order, sortHand(h.order, '777'));
  bo = h.order;
  await mouseDrag(pO, bo[0], await leftOf(pO, bo[5]));
  const keep = (await H(pO)).order;
  await pO.reload();
  await pO.waitForFunction(() => window.JutorRummikub && window.JutorRummikub.state.G && document.querySelectorAll('#hand .tile').length === 15, null, { timeout: 20000 });
  h = await H(pO);
  assert.equal(h.mode, 'manual'); assert.deepEqual(h.order, keep);
  ok('多人・777 理牌可用；重新整理自動回房後，本機手動排列仍保留');

  assert.deepEqual(errors, []);
  await ca.close(); await cb.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await solo(browser);
    await multi(browser);
    ok('沒有頁面錯誤');
    console.log('Rummikub hand e2e passed');
  } finally { await browser.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
