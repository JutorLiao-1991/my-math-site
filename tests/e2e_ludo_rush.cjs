/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：十字戲「即刻出發」——開局選項、金色六面骰、結果必為 6、出發後直接換人、自然 6 仍可再擲、線上由房主決定。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_ludo_rush.cjs [截圖資料夾]
   線上部分另需本機模擬器（同 test_board_net_emulator.cjs），設 FIREBASE_SDK=…/node_modules/firebase、EMU=127.0.0.1:9000 才會跑 */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('./pw_app.cjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8123', OUT = process.argv[2], SDK = process.env.FIREBASE_SDK, EMU = process.env.EMU || '127.0.0.1:9000', NS = 'element-uno-default-rtdb', errors = [];
const FAIR = [1, 2, 3, 4, 5, 6], SIX = [6, 6, 6, 6, 6, 6];
(async () => {
  const browser = await chromium.launch(), shot = (p, n) => OUT ? p.screenshot({ path: `${OUT}/${n}.png` }) : null, act = (p, a, more = '') => p.tap(`#modal [data-act="${a}"]${more}`);
  const open = async (size, { init, arg, net } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true, deviceScaleFactor: OUT ? 2 : 1 }); await ctx.route(/firebaseio\.com|googleapis|fonts\.gstatic/, r => r.abort());
    await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', r => net ? r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK, path.basename(new URL(r.request().url()).pathname))) }) : r.abort());
    if (init) await ctx.addInitScript(init, arg); const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.message)); await p.goto(`${BASE}/games/ludo.html${net ? '?bg_emu=' + EMU : ''}`); return p;
  };
  /* 骰子現在的樣子：是不是金色、六面各幾點、有沒有小牌 */
  const die = p => p.evaluate(() => ({ gold: document.querySelector('#dice').classList.contains('gold'), pips: [1, 2, 3, 4, 5, 6].map(n => document.querySelectorAll('#dice .f' + n + ' i').length), tag: document.querySelector('.rush-tag').getClientRects().length > 0 }));
  const GOLD = { gold: true, pips: SIX, tag: true }, PLAIN = { gold: false, pips: FAIR, tag: false }, save = p => p.evaluate(() => JSON.parse(localStorage.getItem('ld_save'))), ready = p => p.waitForSelector('#dice.ready');
  const logs = p => p.locator('#kifu li').allTextContents(), three = () => { Math.random = () => .4; }; // 亂數固定：真人擲 3 點、青年電腦擲 2 點，擲出 6 就一定是即刻出發給的
  const put = s => { if (!localStorage.getItem('ld_save')) localStorage.setItem('ld_save', JSON.stringify({ v: 1, humans: [0], level: 1, elapsed: 0, log: [], lastDie: 3, s: { seats: [0, 2], turn: 0, die: null, winner: null, ...s } })); };
  /* 每個影格記一次骰子的樣子 */
  const film = p => p.evaluate(() => { window.film = []; const f = () => { const d = document.querySelector('#dice'); film.push([d.classList.contains('spin'), d.classList.contains('gold'), [1, 2, 3, 4, 5, 6].map(n => d.querySelectorAll('.f' + n + ' i').length).join('')].join()); requestAnimationFrame(f); }; f(); });

  async function local() {
    const p = await open([390, 844], { init: three }), on = () => p.locator('#modal [data-k=rush][aria-pressed=true]').textContent(); await shot(p, 'menu');
    for (const m of ['solo', 'party']) { await act(p, m); assert.equal(await on(), '開', '預設開啟'); assert.match(await p.textContent('#modal'), /沒有棋子可動時，該回合必擲出 6；出發後換下一位，不再擲骰。/); if (m === 'solo') await shot(p, 'setup'); await act(p, 'menu'); }
    await act(p, 'solo'); await p.tap('#modal [data-k=total][data-v="4"]'); await act(p, 'start'); await ready(p); await p.waitForTimeout(400); assert.deepEqual(await die(p), GOLD); assert.match(await p.textContent('#note'), /必擲出 6/); await shot(p, 'gold_ready');
    /* 翻滾途中每一格都是金色、六面都是六點；亂數是 3，結果仍是 6 */
    await film(p); await p.tap('#dice'); await p.waitForSelector('#dice.spin'); await p.waitForTimeout(150); await shot(p, 'gold_spin'); await p.waitForSelector('#banner.go.show'); assert.equal(await p.textContent('#banner'), '即刻出發！'); await p.waitForTimeout(300); await shot(p, 'gold_banner');
    const frames = (await p.evaluate(() => film)).filter(x => x.startsWith('true')); assert.ok(frames.length > 5, '有拍到翻滾'); assert.deepEqual([...new Set(frames)], ['true,true,666666']); assert.equal((await save(p)).s.die, 6);
    /* 重新整理：骰子還是金色的 6，不能重擲 */
    await p.reload(); await act(p, 'resume'); await p.waitForSelector('.tok.can'); assert.deepEqual(await die(p), GOLD); assert.equal(await p.locator('#dice.ready').count(), 0); assert.match(await p.textContent('#note'), /然後換下一位/); await shot(p, 'gold_move');
    /* 出發後停在起點、直接換下一位：我不能再擲 */
    await p.locator('.tok.can').first().tap({ force: true }); { const s = (await save(p)).s; assert.equal(s.turn, 1); assert.equal(s.pos[0].filter(x => x === 0).length, 1); }
    /* 三位電腦也都適用，一樣是金色骰子 */
    await p.waitForFunction(() => document.querySelector('#seat1').classList.contains('active') && document.querySelector('#dice.gold:not(.spin)')); await p.waitForTimeout(150); assert.deepEqual(await die(p), GOLD); assert.equal(await p.locator('#dice.ready').count(), 0); await shot(p, 'gold_bot');
    await ready(p); const l = await logs(p); assert.deepEqual(l, Array(4).fill('即刻出發，擲 6，出發'), '四家各出發一次就換人'); { const s = (await save(p)).s; assert.equal(s.turn, 0); for (const k of [0, 1, 2, 3]) assert.deepEqual(s.pos[k].slice().sort(), [-1, -1, -1, 0], '停在自己的起點'); } assert.deepEqual(await die(p), PLAIN); await p.waitForTimeout(400); await shot(p, 'round_end');
    await p.tap('#dice'); await p.waitForSelector('.tok.can'); assert.equal((await save(p)).s.die, 3, '恢復照亂數擲骰'); await p.locator('.tok.can').first().tap({ force: true });
    /* 重開沿用同一個設定；關掉之後就照一般規則，重新整理也記得 */
    await p.tap('#restartBtn'); await act(p, 'again'); await ready(p); assert.equal((await die(p)).gold, true); await p.tap('#menuBtn'); await act(p, 'solo'); await p.tap('#modal [data-k=rush][data-v="0"]'); await p.reload(); for (const m of ['party', 'solo']) { await act(p, m); assert.equal(await on(), '關', '記得上次的選擇'); if (m === 'party') await act(p, 'menu'); }
    await act(p, 'start'); await ready(p); assert.deepEqual(await die(p), PLAIN); await p.tap('#dice'); await p.waitForFunction(() => document.querySelectorAll('#kifu li').length >= 4); assert.deepEqual((await logs(p)).slice(0, 4), ['擲 3，不能走', '擲 2，不能走', '擲 2，不能走', '擲 2，不能走'], '同一個亂數：真人的均勻骰子是 3，青年電腦的加權骰子是 2'); await p.context().close(); console.log('ok 對戰鳩特');
  }
  /* 指定局面：[棋子, rush, 該不該是金色] */
  async function positions() {
    for (const [pos, rush, want] of [[[-1, 56, 56, -1], true, true], [[55, 56, 56, -1], true, false], [[52, 56, 56, 56], true, false], [[20, -1, -1, -1], true, false], [[-1, -1, -1, -1], false, false], [[-1, -1, -1, -1], undefined, false]]) {
      const p = await open([390, 844], { init: put, arg: { rush, pos: { 0: pos, 2: [30, -1, -1, -1] } } }); await act(p, 'resume'); await ready(p); assert.deepEqual(await die(p), want ? GOLD : PLAIN, JSON.stringify([pos, rush])); await p.context().close();
    }
    const p = await open([390, 844]); await act(p, 'tutmenu'); await act(p, 'tutgo', '[data-v="0"]'); await p.tap('[data-act=tutnext]'); await ready(p); assert.deepEqual(await die(p), PLAIN, '教學照劇本'); await p.tap('#dice'); await p.waitForFunction(() => document.querySelectorAll('#kifu li').length >= 2); assert.match((await logs(p))[0], /^擲 3，不能走/); await p.context().close(); console.log('ok 指定局面與教學');
  }
  /* 自然擲出的 6：出發或走場上的棋都再一回合；關閉即刻出發時從基地出發也一樣。出發時擊飛對方仍然換人 */
  async function sixes() {
    const six = a => { Math.random = () => .99; if (!localStorage.getItem('ld_save')) localStorage.setItem('ld_save', JSON.stringify({ v: 1, humans: [0, 2], level: 1, elapsed: 0, log: [], lastDie: 3, s: { seats: [0, 2], turn: 0, die: null, winner: null, rush: a.rush, pos: { 0: a.me, 2: a.foe || [30, -1, -1, -1] } } })); };
    for (const [arg, tok, line, turn, to] of [[{ rush: true, me: [10, -1, -1, -1] }, 1, '擲 6，出發，再一回合', 0, 0], [{ rush: true, me: [10, -1, -1, -1] }, 0, '擲 6，走 6 格，再一回合', 0, 16], [{ rush: false, me: [-1, -1, -1, -1] }, 0, '擲 6，出發，再一回合', 0, 0], [{ rush: true, me: [-1, -1, -1, -1], foe: [26, -1, -1, -1] }, 0, '即刻出發，擲 6，出發，擊飛 1 枚', 2, 0]]) {
      const p = await open([390, 844], { init: six, arg }); await act(p, 'resume'); await ready(p); const gold = turn === 2; assert.deepEqual(await die(p), gold ? GOLD : PLAIN); await p.tap('#dice'); await p.waitForSelector('.tok.can'); await p.locator('.tok').nth(tok).tap({ force: true }); await p.waitForFunction(() => document.querySelectorAll('#kifu li').length === 1); await ready(p);
      const s = (await save(p)).s; assert.deepEqual([await logs(p), s.turn, s.die, s.pos[0][tok]], [[line], turn, null, to]); if (gold) assert.deepEqual(s.pos[2], [-1, -1, -1, -1]); await p.context().close();
    }
    const p = await open([390, 844]); await act(p, 'solo'); await act(p, 'start'); await p.tap('#rulesBtn'); const t = await p.textContent('#modal'); assert.match(t, /出發後停在起點，這回合就結束，換下一位，不再擲骰/); assert.match(t, /只有「即刻出發」的金色 6 例外/); await shot(p, 'rules'); await p.context().close(); console.log('ok 自然 6 與規則說明');
  }
  /* 本地多人；各種尺寸骰盤與小牌都放得下 */
  async function sizes() {
    for (const z of [[320, 568], [375, 553], [390, 664], [844, 390]]) {
      const p = await open(z, { init: three }); await act(p, 'party'); await act(p, 'start'); await ready(p); await p.waitForTimeout(350);
      const r = await p.evaluate(() => { const b = q => document.querySelector(q).getBoundingClientRect(), d = b('#dice'), t = b('.rush-tag'), n = document.querySelector('.rush-tag'), low = Math.max(...[...document.querySelectorAll('#dice .f6 i')].map(e => e.getBoundingClientRect().bottom)); return { clear: low <= t.top + 1, inside: t.left >= d.left && t.right <= d.right && t.bottom <= d.bottom && d.bottom <= innerHeight, fits: n.scrollWidth <= n.clientWidth, tools: b('.game-tools').bottom <= innerHeight, over: document.documentElement.scrollWidth > innerWidth }; });
      assert.deepEqual(r, { clear: true, inside: true, fits: true, tools: true, over: false }, z.join('x')); assert.deepEqual(await die(p), GOLD); await shot(p, 'gold_' + z.join('x')); await p.context().close();
    }
    console.log('ok 本地多人與各種尺寸');
  }
  /* 兩個獨立瀏覽器：房主改設定，客人立刻看到、不能改；開局後兩邊都是同一顆金色骰子 */
  async function online() {
    const own = (q, method, body) => fetch(`http://${EMU}/${q}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body }); assert.equal((await own('.settings/rules', 'PUT', fs.readFileSync(path.join(__dirname, '../firebase/board_games.database.rules.json')))).status, 200); for (const t of ['bg_rooms', 'bg_pres']) await own(t + '/ld', 'DELETE');
    const [A, B] = await Promise.all([open([390, 844], { net: true }), open([390, 844], { net: true })]); for (const [p, n] of [[A, '小甲'], [B, '小乙']]) { await act(p, 'netopen'); await p.fill('#netName', n); await act(p, 'netname'); await p.waitForSelector('.room'); await act(p, 'netjoin', '[data-rid=r1]'); await p.waitForSelector('.mates'); }
    const says = t => B.waitForFunction(x => document.querySelector('#modal').textContent.includes(x), t); await says('即刻出發：開'); assert.equal(await B.locator('[data-act=netset]').count(), 0, '客人沒有設定按鈕'); assert.equal(await A.locator('[data-k=rush][aria-pressed=true]').textContent(), '開');
    await act(A, 'netset', '[data-k=rush][data-v="0"]'); await says('即刻出發：關'); await act(A, 'netset', '[data-k=rush][data-v="1"]'); await says('即刻出發：開'); await shot(A, 'net_host'); await shot(B, 'net_guest');
    const begin = async () => { for (const p of [A, B]) await act(p, 'netready'); await A.waitForSelector('[data-act=netstart]:enabled'); await act(A, 'netstart'); await Promise.all([A, B].map(p => p.waitForFunction(() => document.body.classList.contains('net') && document.querySelector('#modal').hidden))); }; await begin(); assert.equal(await (await own('bg_rooms/ld/r1/g/rush', 'GET')).json(), 2);
    /* 輪到誰誰動手；每位（含兩位電腦）第一次都是即刻出發，兩台看到的骰子與紀錄相同 */
    let both = 0; const step = async () => { for (const p of [A, B]) { const c = p.locator('#dice.ready:enabled,.tok.can').first(); if (await c.count()) { if (await p.locator('#dice.ready.gold').count()) { const q = p === A ? B : A; await q.waitForSelector('#dice.gold'); assert.deepEqual([await die(p), await die(q)], [GOLD, GOLD]); both++; if (both === 1) { await shot(p, 'net_gold_me'); await shot(q, 'net_gold_other'); } } await c.tap({ force: true }).catch(() => { }); } } await A.waitForTimeout(80); };
    const rushes = async p => new Set((await p.evaluate(() => [...document.querySelectorAll('#kifu li')].filter(x => x.textContent.startsWith('即刻出發，擲 6，出發')).map(x => x.querySelector('i').style.background))));
    for (let i = 0; (await rushes(A)).size < 4 || (await rushes(B)).size < 4; i++) { assert.ok(i < 400, '四家都要即刻出發'); await step(); } assert.ok(both >= 2); const [a, b] = [await logs(A), await logs(B)], n = Math.min(a.length, b.length); assert.deepEqual(a.slice(0, n), b.slice(0, n)); assert.deepEqual(a.slice(0, 4), Array(4).fill('即刻出發，擲 6，出發'), '四家輪流各出發一次'); await shot(A, 'net_after'); console.log('ok 線上：', a.slice(0, 6).join('／'));
    await A.context().close(); await B.context().close();
  }
  await Promise.all([local(), positions(), sixes(), sizes(), SDK ? online() : console.log('略過線上（沒有設 FIREBASE_SDK）')]);
  await browser.close(); assert.deepEqual(errors, []); console.log('ludo rush e2e passed');
})().catch(e => { console.error(e); process.exit(1); });
