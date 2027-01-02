/* 特鳩模式開放時間全站共用：拉密與十字戲兩款一起開，截止日一致、在任一款改另一款跟著變、一般玩家只在開放期間看得到入口（不在 CI 跑）。
   前置：python3 -m http.server 8123；執行：node tests/e2e_tejiu_shared.cjs [截圖資料夾]（BASE=預覽站網址 可改測預覽站，資料庫仍然是假的） */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('./pw_app.cjs');
const BASE = (process.env.BASE || 'http://127.0.0.1:8123').replace(/\/$/, ''), OUT = process.argv[2];
const CODE = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG', T0 = Date.parse('2027-01-01T12:00:00+08:00'), DAY = 864e5;
const day = (n) => new Date(T0 + 8 * 36e5 + n * DAY).toISOString().slice(0, 10), md = (n) => day(n).slice(5).split('-').map(Number).join('/');
const GAMES = {
  拉密: { url: 'rummikub.html', home: '#modal .hm', entry: '.hm .tjsw', gm: '.hm [data-tj="gm"]', back: '.gmp [data-do="home"]' },
  十字戲: { url: 'ludo.html', home: '#modal .menu-items', entry: '#modal [data-act="tjmenu"]', gm: '#modal .tjgm', back: '.gmp [data-act="menu"]' },
};
(async () => {
  const browser = await chromium.launch(), errors = [], db = { win: { from: day(-2), to: day(0) }, puts: 0 }, ok = (m) => console.log('ok', m);
  const open = async (game, gm) => {
    const g = GAMES[game], ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: OUT ? 2 : 1, hasTouch: true, isMobile: true, timezoneId: 'America/Los_Angeles' });
    await ctx.route(/firebaseio\.com|googleapis|gstatic/, (r) => {
      const u = new URL(r.request().url()), json = (v, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(v) });
      if (!u.host.includes('firebaseio')) return r.abort(); if (u.pathname === '/rk_tejiu.json') return json(db.win);
      if (u.pathname.startsWith('/gm_keys/')) return json(u.pathname === `/gm_keys/${CODE}.json` ? true : null); if (u.pathname.startsWith('/sync/')) return json({});
      if (u.pathname === '/.json' && r.request().method() === 'PATCH') { const b = JSON.parse(r.request().postData()); if (b.gm_proof.k !== CODE) return json({}, 401); db.puts++; db.win = b.rk_tejiu; return json(b); }
      return r.abort();
    });
    if (gm) await ctx.addInitScript((c) => localStorage.setItem('jutor-sync-v1', JSON.stringify({ code: c })), CODE);
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errors.push(game + ': ' + e.message)); await p.clock.install({ time: T0 });
    await p.goto(`${BASE}/games/${g.url}?ceremony=0`); await p.waitForSelector(g.home); await p.waitForFunction((x) => window.RummikubTejiuGate.win && window.RummikubTejiuGate.gm === x, !!gm);
    return Object.assign(p, { g, game });
  };
  const until = async (p) => { const m = /開放到 (\d+\/\d+)/.exec(await p.textContent(p.g.entry)); return m && m[1]; };
  const minute = (...l) => Promise.all(l.map(async (p) => { await p.clock.runFor(62000); await p.waitForTimeout(150); await p.clock.runFor(2500); }));      /* 畫面開著不動，過一分鐘 */
  const same = async (n, why, ...l) => { for (const p of l) { await p.waitForSelector(p.g.entry); assert.equal(await until(p), md(n), `${why}・${p.game}`); } };
  const shot = (p, n) => OUT && p.screenshot({ path: path.join(OUT, n + '.png') });
  const panel = async (p) => { await p.tap(p.g.gm); await p.waitForSelector('.gmp'); }, press = async (p, text) => { await p.tap('.gmp [data-tj="gmsave"]'); await p.waitForFunction((t) => document.querySelector('.gmsg').textContent.includes(t), text); };

  const [rk, ld, gr, gl] = await Promise.all([open('拉密'), open('十字戲'), open('拉密', true), open('十字戲', true)]);
  await same(0, '一開始', rk, ld, gr, gl); for (const p of [rk, ld]) assert.equal(await p.locator(p.g.gm).count(), 0, '一般玩家沒有 GM 設定・' + p.game);
  ok('兩款入口的截止日一致；一般玩家看得到入口、看不到 GM 設定');

  await panel(gl); assert.match(await gl.textContent('.gmp'), /全站共用/); await gl.fill('#gmTo', day(2)); await press(gl, '已儲存'); await shot(gl, 'gm_ludo'); await gl.tap(gl.g.back);
  await minute(rk, ld, gr); await same(2, '十字戲改成延長兩天', rk, ld, gr, gl); await shot(rk, 'rk_entry'); await shot(ld, 'ld_entry');
  ok('在十字戲改截止日：兩款開著的畫面一分鐘內都換成新日期，不用重新整理');

  await panel(gr); assert.equal(await gr.inputValue('#gmTo'), day(2)); await gr.fill('#gmTo', day(4)); await press(gr, '已儲存'); await gr.tap(gr.g.back);
  await minute(rk, ld, gl); await same(4, '拉密再改', rk, ld, gr, gl); ok('在拉密改截止日：十字戲同樣跟著變');

  /* 面板開著舊日期、別處剛改過：第一次不寫、顯示新日期，再按一次才寫 */
  for (const [p, n, to] of [[gr, 6, 1], [gl, 7, 2]]) {
    await panel(p); await p.waitForTimeout(150); await p.fill('#gmTo', day(to)); db.win = { from: day(-2), to: day(n) }; const puts = db.puts;
    await press(p, '剛剛在別的地方改成'); assert.equal(db.puts, puts); assert.equal(db.win.to, day(n), '沒有把時間改回去・' + p.game); assert.equal(await p.inputValue('#gmTo'), day(to), '保留剛才選的日期'); if (p === gr) await shot(p, 'gm_conflict');
    await press(p, '已儲存'); assert.equal(db.win.to, day(to)); await p.tap(p.g.back);
  }
  /* 面板開著、沒動過日期：自己換成新的 */
  await panel(gl); await gl.waitForTimeout(150); db.win = { from: day(-2), to: day(3) }; await minute(gl); assert.equal(await gl.inputValue('#gmTo'), day(3)); await gl.tap(gl.g.back);
  /* 立即關閉也要核對：舊面板第一次關不掉，留在面板上的是最新日期；再按一次才關 */
  for (const [p, n] of [[gr, 5], [gl, 6]]) {
    db.win = { from: day(-2), to: day(3) }; await p.evaluate(() => window.RummikubTejiuGate.refresh(true)); await panel(p); await p.waitForTimeout(150); db.win = { from: day(-2), to: day(n) }; const puts = db.puts;
    await p.tap('.gmp [data-tj="gmclear"]'); await p.waitForFunction(() => document.querySelector('.gmsg').textContent.includes('還沒關閉')); assert.equal(db.puts, puts); assert.equal(db.win.to, day(n), '沒有關掉新設定・' + p.game); assert.equal(await p.inputValue('#gmTo'), day(n), '面板換成最新值'); if (p === gl) await shot(p, 'gm_clear_conflict'); await p.tap(p.g.back);
    /* 沒動過日期就按儲存：同樣先擋下，面板換成最新值 */
    await panel(p); await p.waitForTimeout(150); db.win = { from: day(-2), to: day(n + 1) }; await press(p, '還沒儲存'); assert.equal(db.win.to, day(n + 1)); assert.equal(await p.inputValue('#gmTo'), day(n + 1)); await p.tap(p.g.back);
  }
  await minute(rk, ld, gr, gl); await same(7, '衝突之後', rk, ld, gr, gl);
  ok('舊面板的儲存與立即關閉都不會蓋掉別處剛改的時間；兩款截止日仍一致');

  /* 關閉：兩款的一般玩家都看不到，GM 都還看得到 */
  await panel(gr); await gr.tap('.gmp [data-tj="gmclear"]'); await gr.waitForFunction(() => document.querySelector('.gmsg').textContent.includes('已關閉')); await gr.tap(gr.g.back); await minute(rk, ld, gl);
  for (const p of [rk, ld]) { assert.equal(await p.locator(p.g.entry).count(), 0, p.game); assert.doesNotMatch(await p.textContent('#modal'), /特鳩模式|GM/); } for (const p of [gr, gl]) assert.equal(await p.locator(p.g.entry).count(), 1);
  /* 截止：結束日整天都開，台北隔天 0 點一到兩款一起關 */
  db.win = { from: day(0), to: day(0) }; await minute(rk, ld); await same(0, '只開今天', rk, ld);
  const end = Date.parse(day(1) + 'T00:00:00+08:00'); for (const p of [rk, ld]) { await p.clock.setSystemTime(end - 8000); await p.clock.runFor(4000); assert.equal(await p.locator(p.g.entry).count(), 1, '截止前・' + p.game); await p.clock.runFor(7000); await p.waitForSelector(p.g.entry, { state: 'detached' }); }
  ok('立即關閉與到期：兩款的一般玩家入口一起消失，GM 仍看得到');
  assert.deepEqual(errors, []); await browser.close(); console.log('Tejiu shared window e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
