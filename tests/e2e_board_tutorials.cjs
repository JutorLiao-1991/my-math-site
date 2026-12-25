/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：三款遊戲的新手教學、主選單版面、英國十字戲己方不能同格。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_board_tutorials.cjs [截圖資料夾] */
'use strict';
const assert = require('node:assert/strict'), { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8123', OUT = process.argv[2], GAMES = ['reversi', 'watermelon', 'ludo'], errors = [];
(async () => {
  const browser = await chromium.launch(), shot = (p, n) => OUT ? p.screenshot({ path: `${OUT}/${n}.png` }) : null;
  const open = async (name, [w, h], init) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: w < 900, deviceScaleFactor: OUT ? 2 : 1 }); await ctx.route(/firebaseio|googleapis|gstatic/, r => r.abort());
    if (init) await ctx.addInitScript(init); else await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / 6, ...a); }); // 教學加速六倍；測提示訊息時用正常速度
    const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(name + ': ' + e.message)); await p.goto(`${BASE}/games/${name}.html`); return p;
  };
  /* 從開局跟著走到結局：每一步都點畫面上發亮的位置；棋盤大小不能忽大忽小，按鈕不能掉出畫面 */
  async function tutorial(name, size) {
    const p = await open(name, size); await p.tap('#modal [data-act=tutmenu]'); assert.equal(await p.locator('.lessons button').count(), 2, '只教開局與結局'); await p.tap('#modal [data-act=tutgo][data-v="0"]'); let last = '', plays = 0; const widths = new Set(), parts = new Set();
    for (;;) {
      await p.waitForFunction(() => document.querySelector('.finish') || !document.querySelector('[data-act=tutnext]').disabled); if (await p.locator('.finish').count()) break;
      const st = (await p.textContent('#status')).trim(), label = (await p.textContent('[data-act=tutnext]')).trim(); assert.notEqual(st, last, name + ' 教學卡住：' + st); last = st; parts.add(st.slice(0, 2));
      const fit = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return { w: Math.round(r('#board').width), bottom: r('.extra').bottom, over: document.documentElement.scrollWidth - innerWidth }; }); widths.add(fit.w); assert.ok(fit.bottom <= size[1] && fit.over <= 0, `${name} ${size} ${st} ${JSON.stringify(fit)}`);
      if (label !== '示範這步') { await p.tap('[data-act=tutnext]'); continue; } plays++; if (plays === 2) await shot(p, `${name}_tutorial_${size[0]}`);
      if (name === 'ludo') { if (await p.locator('#dice.ready').count()) await p.tap('#dice'); else { assert.equal(await p.locator('.tok.can').count(), 1, '只有示範的棋能走'); await p.locator('.tok.can').tap({ force: true }); } }
      else { await p.locator('.point.goal').first().tap(); if (name === 'watermelon') await p.locator('.point.target').first().tap(); }
    }
    assert.deepEqual([...parts], ['開局', '結局']); assert.equal(widths.size, 1, name + ' 棋盤大小要固定 ' + [...widths]); assert.match(await p.textContent('.finish'), /獲勝/); assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter(k => /_(record|save)$/.test(k))), [], '教學不影響戰績與續局');
    /* 「示範這步」也能自己走到底；中途可以離開 */
    await p.tap('.finish ~ .actions [data-act=menu],#modal [data-act=menu]'); await p.tap('#modal [data-act=tutmenu]'); await p.tap('#modal [data-act=tutgo][data-v="1"]');
    for (;;) { await p.waitForFunction(() => document.querySelector('.finish') || !document.querySelector('[data-act=tutnext]').disabled); if (await p.locator('.finish').count()) break; await p.tap('[data-act=tutnext]'); await p.waitForTimeout(30); }
    console.log(name, size.join('x'), 'tutorial ok，自己動手', plays, '次'); await p.context().close();
  }
  async function menu(name, size) {
    const p = await open(name, size); await p.waitForTimeout(150);
    const r = await p.evaluate(() => { const m = document.querySelector('#modal'), out = []; if (m.scrollHeight > m.clientHeight || m.scrollWidth > innerWidth) out.push('捲動 ' + [m.scrollHeight - m.clientHeight, m.scrollWidth - innerWidth]); for (const e of m.querySelectorAll('button,a')) { const q = e.getBoundingClientRect(); if (q.width < 44 || q.height < 43.5 || q.left < 0 || q.right > innerWidth + .5 || q.bottom > innerHeight + .5) out.push(e.textContent.trim() + ' ' + [q.width, q.height].map(Math.round)); } return [m.querySelectorAll('.menu-item').length, out.join('；')]; });
    assert.deepEqual(r, [4, ''], name + size); await shot(p, `${name}_menu_${size[0]}x${size[1]}`); await p.context().close();
  }
  /* 己方兩枚相距 3 格、擲出 3：後面那枚不能走（畫面不亮、點了說明原因），另一枚可以 */
  async function overlap() {
    const p = await open('ludo', [390, 844], () => { if (!localStorage.getItem('ld_save')) localStorage.setItem('ld_save', JSON.stringify({ v: 1, s: { seats: [0, 2], turn: 0, die: 3, sixes: 0, winner: null, pos: [[10, 13, -1, -1], [], [5, -1, -1, -1], []] }, humans: [0, 2], level: 1, elapsed: 0, log: [], lastDie: 3 })); });
    await p.tap('#modal [data-act=resume]'); await p.waitForSelector('.tok.can'); const can = () => p.evaluate(() => [...document.querySelectorAll('.tok')].map((e, i) => e.classList.contains('can') ? i : -1).filter(i => i >= 0));
    assert.deepEqual(await can(), [1]); await p.locator('.tok').nth(0).tap({ force: true }); await p.waitForSelector('#toast.show'); const why = await p.textContent('#toast'); assert.match(why, /自己的棋/); assert.deepEqual(await can(), [1], '沒有走動'); await shot(p, 'ludo_overlap'); await p.locator('.tok').nth(1).tap({ force: true }); await p.waitForFunction(() => !document.querySelector('.tok.can')); console.log('ludo overlap ok：', why); await p.context().close();
  }
  const only = process.env.PART, run = n => !only || only === n; // PART=menu 或 tutorial 可以分開跑
  if (run('tutorial')) { await Promise.all([overlap(), ...GAMES.map(g => tutorial(g, [390, 844]))]); for (const z of [[375, 553], [320, 568]]) await Promise.all(GAMES.map(g => tutorial(g, z))); }
  if (run('menu')) { for (const z of [[390, 844], [390, 664], [360, 640], [375, 553], [320, 568], [320, 480], [844, 390], [667, 375], [1280, 800]]) await Promise.all(GAMES.map(g => menu(g, z))); console.log('menu layout ok'); }
  await browser.close(); assert.deepEqual(errors, []); console.log('board tutorials e2e passed');
})().catch(e => { console.error(e); process.exit(1); });
