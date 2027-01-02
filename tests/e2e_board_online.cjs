/* 黑白棋、西瓜棋、十字戲線上對決：多個獨立瀏覽器＋本機 Firebase 模擬器（不在 CI 跑，不連正式資料庫）。
   前置：python3 -m http.server 8123；模擬器同 test_board_net_emulator.cjs；FIREBASE_SDK 指到 npm 的 node_modules/firebase
   執行：FIREBASE_SDK=… [GAME=reversi|watermelon|ludo] node tests/e2e_board_online.cjs [截圖資料夾] */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('./pw_app.cjs');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2], EMU = '127.0.0.1:9000', NS = 'element-uno-default-rtdb', BASE = process.env.BASE || 'http://127.0.0.1:8123';
const sleep = ms => new Promise(r => setTimeout(r, ms)), errors = [];
(async () => {
  const put = await fetch(`http://${EMU}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '../firebase/board_games.database.rules.json')) }); assert.equal(put.status, 200);
  const only = process.env.GAME, KEY = { reversi: 'rv', watermelon: 'wm', ludo: 'ld' }; for (const g of only ? [only] : Object.keys(KEY)) for (const t of ['bg_rooms', 'bg_pres']) await fetch(`http://${EMU}/${t}/${KEY[g]}.json?ns=${NS}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  const browser = await chromium.launch();
  async function player(game, name, size = [390, 844], storageState) {
    const ctx = await browser.newContext({ storageState, viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', deviceScaleFactor: OUT ? 2 : 1 });
    await ctx.route(/firebaseio\.com|firebasedatabase\.app|googleapis/, r => r.abort()); await ctx.route('https://fonts.gstatic.com/**', r => r.abort());
    await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK, path.basename(new URL(r.request().url()).pathname))) }));
    const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => errors.push(`${game} ${name}: ${e.message}`)); await p.goto(`${BASE}/games/${game}.html?bg_emu=${EMU}`); p.name_ = name; return p;
  }
  const act = (p, a, more = '') => p.tap(`#modal [data-act="${a}"]${more}`), tool = (p, a) => p.tap(`.extra [data-act="${a}"]`), shot = (p, n) => OUT ? p.screenshot({ path: `${OUT}/${n}.png` }) : null;
  const room = async (p, n) => { await act(p, 'netopen'); await p.fill('#netName', n); await act(p, 'netname'); await p.waitForSelector('.room'); assert.deepEqual(await p.locator('.room b').allTextContents(), ['一號房', '二號房', '三號房']); };
  const own = (p, method, body) => fetch(`http://${EMU}/${p}.json?ns=${NS}`, { method, headers: { Authorization: 'Bearer owner' }, body: body === undefined ? undefined : JSON.stringify(body) }); // 直接改模擬器的資料，不經過規則
  const inGame = p => p.waitForFunction(() => document.body.classList.contains('net') && document.querySelector('#modal').hidden), kifu = p => p.locator('#kifu li').count(), finish = p => p.waitForSelector('.finish', { timeout: 40000 });
  const board = p => p.evaluate(() => [...document.querySelectorAll('.point')].map(e => +e.dataset.v || 0).join('')), same = async (a, b) => { for (let i = 0; i < 60; i++) { const [x, y] = [await board(a), await board(b)]; if (x === y && await kifu(a) === await kifu(b)) return; await sleep(80); } assert.fail('兩邊棋盤不同'); };

  async function duel(game, one) {
    const A = await player(game, 'A'), key = KEY[game]; let B = await player(game, 'B', [375, 553]);
    /* 名字過濾、建房、加入、滿房、設定、準備 */
    await act(A, 'netopen'); await A.fill('#netName', '靠北'); await act(A, 'netname'); assert.match(await A.textContent('.warn'), /不適當/); await A.fill('#netName', '小甲'); await A.keyboard.press('Enter'); await A.waitForSelector('.room');
    assert.equal(await A.locator('.room.empty').count(), 3); await act(A, 'netjoin', '[data-rid=r2]'); await A.waitForSelector('.mates'); await room(B, '小乙'); await B.waitForSelector('.room.wait'); assert.match(await B.textContent('.room.wait'), /1／2 人：小甲/); await shot(B, game + '_lobby'); await act(B, 'netjoin', '[data-rid=r2]');
    await act(A, 'netset', '[data-k=first][data-v=h]'); await act(B, 'netready'); await A.waitForSelector('.mates .rd'); assert.equal(await A.locator('[data-act=netstart]:enabled').count(), 0); await shot(A, game + '_room'); await act(A, 'netready'); await A.waitForSelector('[data-act=netstart]:enabled'); await act(A, 'netstart'); await Promise.all([inGame(A), inGame(B)]);
    assert.match(await B.textContent('#opponent'), /小甲/); await A.waitForFunction(() => /\d+ 秒/.test(document.querySelector('#turnClock').textContent)); assert.ok(parseInt(await A.textContent('#turnClock')) <= 60, '不顯示超過設定的秒數'); for (const q of ['#hintBtn', '#undoBtn']) assert.equal(await A.isVisible(q), false, '線上不能提示或悔棋');
    const move = async p => { // 輪到的人走一步
      if (one) return p.locator('.point.target').first().tap();
      const m = await p.evaluate(() => { const E = WatermelonEngine, b = [...document.querySelectorAll('.point')].map(e => +e.dataset.v || 0); return E.think({ b, side: document.querySelector('#board').dataset.side === 'black' ? 1 : -1, quiet: 0 }, { level: 1 }); }); await p.tap(`[data-sq="${m >> 5}"]`); await p.tap(`[data-sq="${m & 31}"]`);
    }, ready = p => p.evaluate(() => !!document.querySelector('.point.target,.point.movable')), turn = async () => { for (let i = 0; i < 200; i++) { for (const p of [A, B]) if (await ready(p)) return p; if (await A.locator('.finish').count()) return null; await sleep(40); } assert.fail('沒有人可以走'); };
    for (let i = 0; i < 6; i++) await move(await turn()); await same(A, B); await turn();
    /* 不是自己的回合不能走 */
    const cur = await turn(), other = cur === A ? B : A, before = await board(other); await other.locator('.point').nth(one ? 0 : 10).tap({ force: true }); assert.equal(await board(other), before);
    /* 表情泡泡：對手那邊也看得到，而且掛在送的人身上 */
    await A.tap('.je-btn'); await A.waitForTimeout(100); await A.tap('.je-menu [data-emoji="🦔"]'); await B.waitForSelector('.je-bubble[data-player=black]'); assert.equal(await B.locator('.je-btn').count(), 1, '只有自己能送'); await B.waitForTimeout(200); await shot(B, game + '_net');
    const fits = await B.evaluate(() => document.querySelector('.extra').getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth); assert.ok(fits, '線上對局一屏放完');
    /* 重新整理會自動回到原局 */
    await same(A, B); await B.reload(); await inGame(B); await same(A, B);
    /* 斷線：對手關掉網頁，先顯示倒數；滿 30 秒（把離線時間往前調，不真的等）由留下來的人決定，電腦接手後棋局照走；對手回來就換回本人 */
    const state = await B.context().storageState(), who = await B.evaluate(() => localStorage.getItem('bg_uid')); await B.context().close(); await A.waitForFunction(() => /小乙 離線，再等 \d+ 秒/.test(document.querySelector('#note').textContent)); assert.equal(await A.locator('#opponent.gone').count(), 1); assert.equal(await A.isVisible('#modal'), false);
    await own(`bg_pres/${key}/r2/${who}/t`, 'PUT', Date.now() - 31000); await A.waitForSelector('#modal.drop'); assert.deepEqual((await A.locator('#modal [data-act=netdecide]').allTextContents()).map(t => t.slice(0, 2)), ['電腦', '暫停', '結束']); await shot(A, game + '_drop'); await act(A, 'netdecide', '[data-v=bot]'); await A.waitForFunction(() => /電腦代走/.test(document.querySelector('#opponent').textContent));
    const k0 = await kifu(A); for (let i = 0; i < 2; i++) { for (let j = 0; !await ready(A); j++) { assert.ok(j < 200, '電腦沒有接手走棋'); await sleep(50); } if (!i) await move(A); } assert.ok(await kifu(A) >= k0 + 2, '電腦有走'); await shot(A, game + '_bot');
    B = await player(game, 'B', [375, 553], state); await inGame(B); await A.waitForFunction(() => !/電腦代走/.test(document.querySelector('#opponent').textContent)); await same(A, B); let n = 0; for (;;) { const p = await turn(); if (!p) break; if (!one && n >= 24) { await tool(A, 'netresign'); await act(A, 'netresignyes'); break; } n++; await move(p); }
    await Promise.all([finish(A), finish(B)]); await A.waitForTimeout(300); await shot(A, game + '_netend'); const [ta, tb] = [await A.textContent('.finish'), await B.textContent('.finish')]; console.log(game, n + 6, '手：', ta.replace(/\s+/g, ' ').slice(0, 60)); assert.ok((/勝利/.test(ta) && /敗北/.test(tb)) || (/敗北/.test(ta) && /勝利/.test(tb)) || (/和棋/.test(ta) && /和棋/.test(tb)));
    /* 回房間再來一局；中途離開算對手獲勝，單機紀錄不受影響 */
    for (const p of [A, B]) { await act(p, 'netroom'); await act(p, 'netready'); } await A.waitForSelector('[data-act=netstart]:enabled'); await act(A, 'netstart'); await Promise.all([inGame(A), inGame(B)]); assert.equal(await kifu(A), 0);
    /* 有人繞過畫面寫進不合規則的一步：兩邊都不照走，這局作廢、回房間，可以再開 */
    await own(`bg_rooms/${key}/r2/g/log`, 'PUT', 'zz'); await Promise.all([A, B].map(async p => { await p.waitForSelector('#modal.net .mates'); assert.match(await p.textContent('#toast'), /不合規則，這局不算/); })); await A.waitForFunction(() => !document.querySelector('.mates .rd')); assert.equal((await (await own(`bg_rooms/${key}/r2/g/why`, 'GET')).json()), 'void');
    for (const p of [A, B]) await act(p, 'netready'); await A.waitForSelector('[data-act=netstart]:enabled'); await act(A, 'netstart'); await Promise.all([inGame(A), inGame(B)]); assert.equal(await kifu(A), 0);
    /* 離線的另外兩個選擇。先等：不再跳視窗，時間停住；對方回來就繼續 */
    const note = (p, re) => p.waitForFunction(x => new RegExp(x).test(document.querySelector('#note').textContent), re), gone = async () => { await B.context().close(); await note(A, '小乙 離線，再等'); await own(`bg_pres/${key}/r2/${who}/t`, 'PUT', Date.now() - 31000); await A.waitForSelector('#modal.drop'); };
    await gone(); await act(A, 'netdecide', '[data-v=hold]'); await note(A, '先等對方回來'); await A.waitForTimeout(600); assert.equal(await A.isVisible('#modal'), false, '等待時不再跳視窗'); await own(`bg_rooms/${key}/r2/g/hold/1`, 'PUT', Date.now() - 1000); await A.waitForSelector('#modal.drop'); /* 30 秒又到了：再問一次；還沒決定對方就回來，視窗自動收掉 */
    B = await player(game, 'B', [375, 553], state); await inGame(B); await A.waitForFunction(() => document.querySelector('#modal').hidden && /小乙 回來了/.test(document.querySelector('#toast').textContent)); await A.waitForFunction(() => !/離線/.test(document.querySelector('#note').textContent)); for (let i = 0; await (await own(`bg_rooms/${key}/r2/g/hold`, 'GET')).json(); i++) { assert.ok(i < 40, '回來後要解除暫停'); await sleep(100); } await move(await turn()); await same(A, B);
    await tool(B, 'netmenu'); await act(B, 'netleaveask'); await act(B, 'netleave'); await B.waitForSelector('.room'); await finish(A); assert.match(await A.textContent('.finish'), /對手離開房間/);
    /* 結束這局：算留下來的人獲勝，離線的人移出房間 */
    await act(A, 'netroom'); await act(B, 'netjoin', '[data-rid=r2]'); await B.waitForSelector('.mates'); for (const p of [A, B]) await act(p, 'netready'); await A.waitForSelector('[data-act=netstart]:enabled'); await act(A, 'netstart'); await Promise.all([inGame(A), inGame(B)]);
    await gone(); await act(A, 'netdecide', '[data-v=end]'); await finish(A); assert.match(await A.textContent('.finish'), /勝利[^]*對手離線/); assert.equal(Object.keys(await (await own(`bg_rooms/${key}/r2/mem`, 'GET')).json()).length, 1);
    await act(A, 'netleave'); await A.waitForFunction(() => document.querySelectorAll('.room.empty').length === 3); await act(A, 'netquit'); await A.waitForSelector('.menu-items'); assert.equal(await A.evaluate(k => localStorage.getItem(k + '_record'), one ? 'rv' : 'wm'), null); console.log(game, 'online ok'); await A.context().close();
  }
  async function ludo() {
    const [A, B, D] = await Promise.all([player('ludo', 'A'), player('ludo', 'B'), player('ludo', 'D', [360, 640])]); await room(A, '小甲'); await act(A, 'netjoin', '[data-rid=r1]'); await A.waitForSelector('.mates'); await room(B, '小乙'); await act(B, 'netjoin', '[data-rid=r1]'); await room(D, '小丁'); await act(D, 'netjoin', '[data-rid=r1]');
    await A.waitForFunction(() => document.querySelectorAll('.mates b').length === 3); await act(A, 'netset', '[data-k=tl][data-v="0"]'); for (const p of [A, B, D]) await act(p, 'netready'); await A.waitForSelector('[data-act=netstart]:enabled'); await shot(A, 'ludo_room'); await act(A, 'netstart'); await Promise.all([A, B, D].map(inGame));
    assert.equal(await A.locator('#seats li').count(), 4); assert.equal(await A.locator('#seats li', { hasText: '鳩特' }).count(), 1, '空位由電腦補');
    const state = p => p.evaluate(() => [...document.querySelectorAll('#seats small')].map(x => x.textContent).join() + '|' + [...document.querySelectorAll('.tok')].map(e => e.style.left + e.style.top).join(';')), logs = p => p.evaluate(() => [...document.querySelectorAll('#kifu li')].map(x => x.textContent).join('/'));
    /* 每一頁自動操作：能擲就擲、能走就走。己方棋子永遠不同格 */
    const auto = p => p.evaluate(() => { window.__t = setInterval(() => { if (window.__stop) return; const c = [...document.querySelectorAll('#dice.ready:enabled,.tok.can')]; if (c.length) c[Math.floor(Math.random() * c.length)].click(); for (let s = 0; s < 4; s++) { const at = [...document.querySelectorAll('.tok')].slice(s * 4, s * 4 + 4).filter(e => !e.hidden && !e.classList.contains('base') && /已|離終點/.test(e.getAttribute('aria-label')) && !/已到終點/.test(e.getAttribute('aria-label'))).map(e => e.getAttribute('aria-label').match(/離終點 (\d+)/)[1]); if (new Set(at).size !== at.length) window.__bad = at.join(); } }, 30); });
    for (const p of [A, B, D]) await auto(p); await A.waitForFunction(() => document.querySelectorAll('#kifu li').length > 24, null, { timeout: 40000 }); for (const p of [A, B, D]) await p.evaluate(() => { window.__stop = true; });
    let ok = false; for (let i = 0; i < 60 && !ok; i++) { await sleep(150); const s = await Promise.all([state(A), state(B), state(D)]); ok = s[0] === s[1] && s[1] === s[2]; } assert.ok(ok, '三台畫面相同'); assert.equal(await logs(A), await logs(B)); await A.waitForTimeout(300); await shot(D, 'ludo_net');
    await D.tap('.je-btn'); await D.waitForTimeout(100); await D.tap('.je-menu [data-emoji="🤷"]'); await A.waitForSelector('.je-bubble'); assert.equal(await A.locator('.je-bubble').textContent(), '🤷'); assert.notEqual(await A.locator('.je-bubble').getAttribute('data-player'), '0');
    /* 斷線：小丁直接關掉網頁；30 秒後房主決定由電腦代走；回來後自動接手 */
    const st = await D.context().storageState(), t0 = Date.now(); await D.close(); await A.waitForSelector('[data-act=netdecide][data-v=bot]', { timeout: 45000 }); assert.ok(Date.now() - t0 > 28000); await shot(A, 'ludo_drop'); await act(A, 'netdecide', '[data-v=bot]'); await A.waitForFunction(() => /電腦代走/.test(document.querySelector('#seats').textContent));
    const D2 = await A.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce', storageState: st }); await D2.route(/firebaseio\.com|googleapis/, r => r.abort()); await D2.route('https://www.gstatic.com/firebasejs/10.7.1/*', r => r.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK, path.basename(new URL(r.request().url()).pathname))) }));
    const d = await D2.newPage(); await d.goto(`${BASE}/games/ludo.html?bg_emu=${EMU}`); await inGame(d); await A.waitForFunction(() => !/電腦代走/.test(document.querySelector('#seats').textContent), null, { timeout: 15000 });
    /* 有人離開：棋子交給電腦，對局繼續。一整局要好幾分鐘，所以用同一套規則在模擬器裡快轉到最後幾步，再由畫面自己走到分出勝負 */
    await tool(B, 'netmenu'); await act(B, 'netleaveask'); await act(B, 'netleave'); await B.waitForSelector('.room.play');
    { const O = require('../games/board_online_core.js').create('ld', require('../games/ludo_engine.js')), url = p => `http://${EMU}/bg_rooms/ld/r1${p}.json?ns=${NS}`, own = { headers: { Authorization: 'Bearer owner' } }; let r = O.normRoom(await (await fetch(url(''), own)).json()), logs = [], now = r.g.ts; while (r.st === 'play') { const v = O.replay(r.g), t = r.g.seats[v.turn]; logs.push(r.g.log); r.g.dl = 1; now += 1e5; const x = O.act(r, r.host, { t: t.ctl === 'b' ? 'bot' : 'timeout', n: O.steps(r.g) }, now, {}); assert.ok(x.ok, x.msg); r = x.room; } await fetch(url('/g/log'), { method: 'PUT', body: JSON.stringify(logs.at(-14)), ...own }); }
    await auto(d); await A.evaluate(() => { window.__stop = false; }); assert.equal(await A.evaluate(() => window.__bad || ''), '', '己方棋子不能同格');
    await Promise.all([A, d].map(p => p.waitForSelector('.finish', { timeout: 40000 }))); assert.equal(await A.evaluate(() => window.__bad || ''), ''); const wins = await Promise.all([A, d].map(p => p.locator('.places li').first().textContent())); console.log('ludo online ok', wins.join('｜')); await A.waitForTimeout(300); await shot(A, 'ludo_netend');
  }
  await Promise.all([['reversi', () => duel('reversi', true)], ['watermelon', () => duel('watermelon', false)], ['ludo', ludo]].filter(g => !only || g[0] === only).map(g => g[1]()));
  await browser.close(); assert.deepEqual(errors, []); console.log('board online e2e passed');
})().catch(e => { console.error(e); process.exit(1); });
