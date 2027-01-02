/* 排行榜真瀏覽器端對端測試（不在 CI 跑）：全程只連本機 Firebase 模擬器，正式資料庫的連線一律擋掉。
   用法：python3 -m http.server 8123
        java -jar firebase-database-emulator.jar --host 127.0.0.1 --port 9000
        node tests/e2e_leaderboard.cjs [截圖資料夾]      PART=rules、ui、reversi、watermelon、ludo 只跑一部分 */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('./pw_app.cjs');
const BASE = process.env.BASE || 'http://localhost:8123', OUT = process.argv[2], DB = 'http://127.0.0.1:9000', NS = 'ns=element-uno-default-rtdb', owner = { Authorization: 'Bearer owner' };
const L = require('../games/leaderboard.js'), W = require('../games/rank_weight.js'), K = L.seasonOf(Date.now()), PAGE = { rv: 'reversi', wm: 'watermelon', ld: 'ludo' };
const seed = async (p, v) => { const r = await fetch(`${DB}/${p}.json?${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(v) }); assert.ok(r.ok, await r.text()); };
const dump = async p => (await fetch(`${DB}/${p}.json?${NS}`, { headers: owner })).json(), rec = (n, s, r, l, x, o = 1, t = Date.now()) => ({ n, s, r, l, o, x, t });
(async () => {
  const browser = await chromium.launch(), errors = [];
  const open = async (id, { size = [390, 844], name, fast, block, q = '' } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: size[0] < 700, deviceScaleFactor: 2, reducedMotion: 'reduce' });
    await ctx.route(/googleapis|gstatic|firebaseio/, r => r.abort()); if (block) await ctx.route(/:9000\/bg_rank/, r => block === 'deny' ? r.fulfill({ status: 401, headers: { 'access-control-allow-origin': '*' }, body: '{"error":"Permission denied"}' }) : r.abort());
    if (name) await ctx.addInitScript(n => { if (!localStorage.getItem('jutor_lb_name')) localStorage.setItem('jutor_lb_name', n); }, name);
    if (fast) await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms === 8000 ? ms : (ms || 0) / 20, ...a); });
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(id + ': ' + e)); await p.goto(`${BASE}/games/${PAGE[id]}.html?bg_emu=127.0.0.1:9000${q}`); await p.waitForSelector('.lb-plaque'); return p;
  };
  const shot = (p, n) => OUT ? p.screenshot({ path: path.join(OUT, n + '.png') }) : null, act = (p, a) => p.click(`#modal [data-act="${a}"]`), plaque = (p, re) => p.waitForFunction(s => new RegExp(s).test(document.querySelector('.lb-plaque').textContent), re.source, { timeout: 8000 }).catch(async () => assert.match(await p.textContent('.lb-plaque'), re));

  /* 規則：只能新增合格的紀錄 */
  async function rules() {
    const put = async (p, v, method = 'PUT') => (await fetch(`${DB}/${p}.json?${NS}`, { method, body: v === undefined ? undefined : JSON.stringify(v) })).status, good = { n: '小明', s: 45, r: 'w', l: 2, o: 1, x: 52, t: { '.sv': 'timestamp' } }, at = `bg_rank/rv/${K}/`; let i = 0; const id = () => 'rule-test-' + String(100 + i++);
    const first = id(); assert.equal(await put(at + first, good), 200); assert.notEqual(await put(at + first, { ...good, s: 160 }), 200, '不能改寫'); assert.notEqual(await put(at + first, undefined, 'DELETE'), 200, '不能刪除'); assert.notEqual(await put(at + first + '/s', 9), 200); assert.notEqual(await put(`bg_rank/rv/${K}`, undefined, 'DELETE'), 200); assert.notEqual(await put('bg_rank', { a: 1 }), 200);
    for (const bad of [{ n: '' }, { n: '一二三四五六七八九十甲乙丙' }, { n: '<b>' }, { n: 5 }, { s: 0 }, { s: 501 }, { s: 1.5 }, { s: '9' }, { r: 'z' }, { l: 5 }, { l: -1 }, { o: 4 }, { x: 65 }, { t: 1 }, { t: Date.now() + 9e6 }, { more: 1 }, { n: null }, { t: null }]) assert.notEqual(await put(at + id(), { ...good, ...bad }), 200, JSON.stringify(bad));
    for (const p of [`bg_rank/zz/${K}/`, 'bg_rank/rv/2026-13/', 'bg_rank/rv/2026Q4/']) assert.notEqual(await put(p + id(), good), 200, p);
    assert.equal((await fetch(`${DB}/bg_rank/rv/${K}.json?${NS}&orderBy="t"&limitToLast=5`)).status, 200, '索引有設'); assert.notEqual((await fetch(`${DB}/bg_rank.json?${NS}`)).status, 200); console.log('ok 規則：只能新增、欄位與路徑都有檢查');
  }

  /* 牌匾三種狀態、面板、名人堂、降級與鍵盤操作 */
  async function ui() {
    /* 用「下個月」這一季放假資料，不影響同時在跑的對局測試 */
    const next = L.seasonOf(L.range(K)[1] + 1), t = L.range(next)[0] + 5 * 864e5, q = `&season_now=${next}-20`, D = { rv: [rec('小明', 45, 'w', 4, 52, 1, t), rec('小明', 44, 'w', 3, 40, 1, t + 1), rec('鳩特高手', 163, 'w', 4, 30, 1, t), rec('小安', 41, 'w', 2, 18, 1, t), rec('十二個字的名字會不會太長', 22, 'w', 1, 20, 1, t), rec('<img src=x>', 160, 'w', 4, 0, 1, t)], wm: [rec('小美', 165, 'w', 4, 6, 1, t), rec('小安', 43, 'w', 2, 4, 1, t)], ld: [rec('小華', 120, 'w', 2, 1, 3, t), rec('小安', 60, 'w', 1, 1, 3, t), rec('阿德', 4, 'l', 2, 2, 3, t)] };
    await Promise.all(Object.keys(D).map(async id => {
      await seed(`bg_rank/${id}/${next}`, null); let p = await open(id, { q }); await plaque(p, /^🏆 贏鳩特一局，搶下本季第一名›$/); await shot(p, `${PAGE[id]}_3_empty`);
      await p.click('.lb-plaque'); await p.waitForSelector('text=本季還沒有人登榜'); await shot(p, `${PAGE[id]}_panel_empty`); await p.context().close();
      await seed(`bg_rank/${id}/${next}`, Object.fromEntries(D[id].map((x, i) => ['seed' + i, x]))); const top = D[id][0].n;
      p = await open(id, { q }); await plaque(p, new RegExp(`^🏆 本季榜首${top}· 贏鳩特一局登上排行榜›$`)); await shot(p, `${PAGE[id]}_2_unranked`); await p.context().close();
      p = await open(id, { q, name: '小安', size: [390, 667] }); await plaque(p, /你第 \d 名/); await shot(p, `${PAGE[id]}_1_ranked_667`); await p.context().close();
      p = await open(id, { q, name: '小安' }); await plaque(p, new RegExp(`^🏆 本季榜首${top}· 你第 ${id === 'rv' ? 4 : 2} 名›$`)); await shot(p, `${PAGE[id]}_1_ranked`);
      const b = await p.locator('.lb-plaque').boundingBox(); assert.ok(b.height >= 44); assert.match(await p.getAttribute('.lb-plaque', 'aria-label'), /榜首.*你第.*排行榜/); assert.equal(await p.evaluate(() => document.querySelector('.lb-plaque').tagName), 'BUTTON');
      /* 面板：焦點進到對話框、背景不能操作、Esc 只關面板並把焦點還給牌匾 */
      await p.focus('.lb-plaque'); await p.keyboard.press('Enter'); await p.waitForSelector('.lb-row.me'); assert.equal(await p.evaluate(() => document.querySelector('.lb-sheet').contains(document.activeElement) && document.getElementById('modal').inert), true); await shot(p, `${PAGE[id]}_panel`);
      assert.match(await p.textContent('.lb-me'), /小安・第 \d 名/); assert.equal(await p.locator('.lb-table img').count(), 0); assert.deepEqual(await p.locator('.lb-row.th [role=columnheader]').allTextContents(), ['名次', '名字', '積分', '勝場', '原始分', '對手', '結果', '日期']); assert.match(await p.textContent('.lb-row.me .lb-f'), /鳩特 ×\d\.\d$/, '難度標籤帶權重'); assert.match(await p.textContent('.lb-row.me .lb-o'), /^原始 \d+$/); assert.ok((await p.textContent('.lb-note')).includes(W.table(id)) && /最高的 20 局/.test(await p.textContent('.lb-note')));
      await p.keyboard.press('Escape'); assert.equal(await p.locator('.lb-panel').count(), 0); assert.ok(await p.locator('.menu-items').isVisible()); assert.equal(await p.evaluate(() => document.activeElement.className.includes('lb-plaque') && !document.getElementById('modal').inert), true);
      await p.click('.lb-plaque'); await p.mouse.click(195, 20); assert.equal(await p.locator('.lb-panel').count(), 0, '點背景關閉');
      await p.click('.lb-plaque'); await p.click('text=歷屆前三名人堂'); await p.waitForSelector('.lb-hall,.lb-msg b'); await p.context().close();
      /* 名人堂：再過一個月看上一季 */
      p = await open(id, { q: `&season_now=${L.seasonOf(L.range(next)[1] + 1)}-02` }); await p.click('.lb-plaque'); await p.click('text=歷屆前三名人堂'); await p.waitForSelector('.lb-hall'); assert.match(await p.textContent('.lb-hall >> nth=0'), new RegExp(`${L.label(next)}🥇${top}`)); await shot(p, `${PAGE[id]}_hall`); await p.context().close();
      /* 桌面 */
      p = await open(id, { q, name: '小安', size: [1280, 800] }); await p.click('.lb-plaque'); await p.waitForSelector('.lb-row.me'); await shot(p, `${PAGE[id]}_panel_desktop`); await p.context().close();
      /* 連不上、規則還沒發布：主選單照常，牌匾可點 */
      for (const block of ['deny', 'offline']) { p = await open(id, { block, q }); await p.waitForTimeout(300); assert.equal(await p.textContent('.lb-plaque'), '🏆 排行榜›'); await p.click('.lb-plaque'); await p.waitForSelector('text=暫時無法載入排行榜'); await shot(p, `${PAGE[id]}_${block}`); await p.click('.lb-close'); await p.click('.menu-item.i0'); await p.waitForSelector('.level-grid'); await p.context().close(); }
    })); console.log('ok 牌匾三種狀態、面板、名人堂、降級、鍵盤操作');
  }

  /* 登榜：先送失敗一次再成功，資料庫只多一筆；回主選單後牌匾有名次 */
  async function claim(id, p, name) {
    const before = Object.keys(await dump(`bg_rank/${id}/${K}`) || {}).length; await p.waitForSelector('.lb-form'); console.log(id, (await p.textContent('.lb-claim')).replace(/\s+/g, ' ')); await p.locator('.lb-claim').scrollIntoViewIfNeeded(); await shot(p, `${PAGE[id]}_claim`);
    await p.fill('.lb-form input', ' <> '); await p.click('.lb-form button'); await p.waitForSelector('text=請輸入名字'); await p.fill('.lb-form input', name);
    await p.context().route(/bg_rank/, r => r.abort()); await p.click('.lb-form button'); await p.waitForSelector('text=再送一次'); await p.context().unroute(/bg_rank/);
    await p.click('.lb-form button'); await p.waitForSelector('text=已登上排行榜！本季第'); await p.locator('.lb-claim').scrollIntoViewIfNeeded(); await shot(p, `${PAGE[id]}_claimed`);
    const rows = Object.values(await dump(`bg_rank/${id}/${K}`)); assert.equal(rows.length, before + 1); const mine = rows.find(x => x.n === name); assert.ok(mine && L.record(require('../games/leaderboard_config.js').GAMES[id], K, 'x', mine)); assert.ok(Math.abs(mine.t - Date.now()) < 60e3);
    await p.click('.lb-claim button'); await p.waitForSelector('.lb-row.me'); assert.match(await p.textContent('.lb-row.me'), new RegExp(name)); await shot(p, `${PAGE[id]}_board`); await p.click('.lb-close'); assert.ok(await p.locator('.finish').isVisible(), '關掉面板回到結算'); await act(p, 'menu'); await plaque(p, /你第 \d+ 名/);
  }
  async function duel(id, one) {
    const p = await open(id, { fast: true }), over = () => p.locator('.finish').isVisible();
    const auto = () => p.evaluate(one => { clearInterval(window.__auto); window.__auto = setInterval(() => { // 自動替真人下出好棋（用同一套引擎）
      if (document.querySelector('.finish') || document.getElementById('app').inert || document.querySelector('#hintBtn').disabled) return; const E = one ? ReversiEngine : WatermelonEngine, b = [...document.querySelectorAll('.point')].map(e => +e.dataset.v || 0), me = document.querySelector('#self'), side = (me.classList.contains('active') ? me : document.querySelector('#opponent')).dataset.side === 'black' ? 1 : -1;
      const m = E.think({ b, side, quiet: 0, cap: [], passed: false }, { level: 3, time: 60, history: [] }), tap = s => document.querySelector(`[data-sq="${s}"]`).click(); if (one) return tap(m); if (!document.querySelector(`[data-sq="${E.from(m)}"].selected`)) tap(E.from(m)); tap(E.to(m));
    }, 15); }, one);
    const play = async () => { await auto(); await p.waitForSelector('.finish', { timeout: 60000 }); };
    await act(p, 'setup'); await p.click('#modal [data-k=level][data-v="0"]'); await act(p, 'startai'); await play(); await claim(id, p, '測試員');
    /* 下一局：名字自動帶入 */
    await act(p, 'setup'); await act(p, 'startai'); await play(); assert.equal(await p.inputValue('.lb-form input'), '測試員');
    /* 認輸、用過提示：不能登榜（重新整理續局也一樣） */
    await act(p, 'again'); await p.evaluate(() => clearInterval(window.__auto)); await p.click('#resignBtn'); await act(p, 'resignyes'); await p.waitForSelector('text=認輸的對局不計入排行榜'); assert.equal(await p.locator('.lb-form').count(), 0);
    await act(p, 'again'); await p.waitForSelector('#hintBtn:enabled'); await p.click('#hintBtn'); await p.waitForSelector('.point.goal'); await p.reload(); await act(p, 'resume'); await play(); await p.waitForSelector('text=使用過悔棋或提示的對局不計入排行榜'); assert.equal(await p.locator('.lb-form').count(), 0);
    /* 雙人對戰：完全沒有登榜 */
    await act(p, 'menu'); await act(p, 'pvp'); await play(); await p.waitForTimeout(200); assert.ok(await over()); assert.equal(await p.locator('.lb-claim').count(), 0); await shot(p, `${PAGE[id]}_pvp_finish`);
    assert.equal(Object.values(await dump(`bg_rank/${id}/${K}`)).filter(x => x.n === '測試員').length, 1); console.log('ok', PAGE[id]);
  }
  async function ludo() {
    await Promise.all([0, 1].map(async party => {
      const p = await open('ld', { fast: true }); await act(p, party ? 'party' : 'solo'); await p.click('#modal [data-k=total][data-v="3"]'); await p.click('#modal [data-k=level][data-v="0"]'); await act(p, 'start');
      await p.evaluate(() => setInterval(() => { const c = [...document.querySelectorAll('#dice.ready:enabled,.tok.can')]; if (c.length && !document.querySelector('.finish')) c[Math.floor(Math.random() * c.length)].click(); }, 4)); await p.waitForSelector('.finish', { timeout: 100000 }); await p.waitForTimeout(200);
      if (party) { assert.equal(await p.locator('.lb-claim').count(), 0); await shot(p, 'ludo_party_finish'); } else await claim('ld', p, '測試員');
    })); console.log('ok ludo');
  }
  if (!process.env.NORULES) { const r = await fetch(`${DB}/.settings/rules.json?${NS}`, { method: 'PUT', headers: owner, body: fs.readFileSync(path.join(__dirname, '../firebase/board_games.database.rules.json')) }); assert.ok(r.ok, await r.text()); }
  await seed('bg_rank', null); const parts = { rules, ui, reversi: () => duel('rv', true), watermelon: () => duel('wm', false), ludo };
  if (process.env.PART) await parts[process.env.PART](); else { await rules(); await seed('bg_rank', null); await Promise.all(['ui', 'reversi', 'watermelon', 'ludo'].map(k => parts[k]())); }
  assert.deepEqual(errors, []); await browser.close(); console.log('leaderboard e2e passed');
})().catch(e => { console.error(e); process.exit(1); });
