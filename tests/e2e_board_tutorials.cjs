/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：三款遊戲的新手教學、主選單版面、十字戲己方不能同格。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_board_tutorials.cjs [截圖資料夾] */
'use strict';
const assert = require('node:assert/strict'), { chromium } = require('./pw_app.cjs');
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
  /* 點錯只給提示、不往下走；可以直接跳到結局，也可以隨時離開 */
  async function mistakes(name) {
    const p = await open(name, [320, 568]), say = p.locator('#status'), start = async () => { await p.tap('#modal [data-act=tutmenu]'); await p.tap('#modal [data-act=tutgo][data-v="0"]'); }, hints = [];
    const wrong = async (sel, want) => { const was = [await say.textContent(), await p.evaluate(() => document.querySelector('#points').innerHTML.replace(/ selected/g, ''))]; await p.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await p.locator(sel).first().tap({ force: true }); const got = await p.textContent('#toast'); assert.match(got, want, `${name} 點 ${sel}`); await p.waitForTimeout(120); assert.deepEqual([await say.textContent(), await p.evaluate(() => document.querySelector('#points').innerHTML.replace(/ selected/g, ''))], was, '點錯不能往下走'); hints.push(got); };
    const go = () => p.waitForFunction(() => !document.querySelector('[data-act=tutnext]').disabled), any = name === 'ludo' ? '.tok >> nth=9' : '.point >> nth=0';
    await start(); await wrong(any, /看完說明，再按「下一步」/);
    const tight = await p.evaluate(() => [...document.querySelectorAll('.extra button')].map(b => { const r = document.createRange(); r.selectNodeContents(b); return [b.textContent, r.getClientRects().length, b.scrollWidth <= b.clientWidth, b.getBoundingClientRect().height >= 44]; })); assert.deepEqual(tight, ['上一步', '下一步', '跳到結局', '離開'].map(t => [t, 1, true, true]), '按鈕放得下、不折行'); await p.tap('[data-act=tutnext]'); await go();
    if (name === 'reversi') { await wrong('.point:not(.goal)', /請點發亮的 f5/); await wrong('.point.on', /請點發亮的 f5/); await p.locator('.point.goal').tap(); }
    if (name === 'watermelon') { await wrong('.point.on:not(.goal)', /請先點發亮的 18 號棋子/); await wrong('.point:not(.on)', /請先點發亮的 18 號棋子/); await p.locator('.point.goal').tap(); await wrong('.point.on:not(.selected)', /請點發亮的 15 號空點/); await p.locator('.point.goal').tap(); }
    if (name === 'ludo') { await wrong('.tok >> nth=0', /請先點骰子/); await wrong('#boardArt', /請先點骰子/); for (let i = 0; i < 2; i++) { await p.tap('#dice.ready'); await go(); } await wrong('#dice', /請點發亮的棋子/); await wrong('.tok:not(.can)', /請點發亮的棋子/); await p.locator('.tok.can').tap({ force: true }); }
    await go(); await shot(p, name + '_tutorial_step'); await p.tap('[data-act=tutskip]'); assert.match(await say.textContent(), /^結局 1／/); assert.match(await p.textContent('#note'), /^中間省略了 \d+ /); assert.equal(await p.locator('[data-act=tutskip]').count(), 0); await p.tap('[data-act=tutquit]'); await p.waitForSelector('.menu-items'); await start(); assert.match(await say.textContent(), /^開局 1／/);
    console.log(name, 'tutorial hints ok：', [...new Set(hints)].join('、')); await p.context().close();
  }
  async function menu(name, size) {
    const p = await open(name, size); await p.waitForTimeout(150);
    const r = await p.evaluate(() => { const m = document.querySelector('#modal'), out = []; if (m.scrollHeight > m.clientHeight || m.scrollWidth > innerWidth) out.push('捲動 ' + [m.scrollHeight - m.clientHeight, m.scrollWidth - innerWidth]); for (const e of m.querySelectorAll('button,a')) { const q = e.getBoundingClientRect(); if (q.width < 44 || q.height < 43.5 || q.left < 0 || q.right > innerWidth + .5 || q.bottom > innerHeight + .5) out.push(e.textContent.trim() + ' ' + [q.width, q.height].map(Math.round)); }
      for (const e of m.querySelectorAll('.menu-foot>*,.menu-item b,.menu-item small,.cover p,.cover h2')) { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), y = []; while (w.nextNode()) { const r = document.createRange(); r.selectNodeContents(w.currentNode); for (const q of r.getClientRects()) y.push(q.top); } if (y.length && Math.max(...y) - Math.min(...y) > 5) out.push('折行：' + e.textContent); } return [m.querySelectorAll('.menu-item').length, out.join('；')]; });
    assert.deepEqual(r, [4, ''], name + size); await shot(p, `${name}_menu_${size[0]}x${size[1]}`); await p.context().close();
  }
  /* 己方兩枚相距 3 格、擲出 3：後面那枚不能走（畫面不亮、點了說明原因），另一枚可以 */
  async function overlap() {
    const p = await open('ludo', [390, 844], () => { if (!localStorage.getItem('ld_save')) localStorage.setItem('ld_save', JSON.stringify({ v: 1, s: { seats: [0, 2], turn: 0, die: 3, sixes: 0, winner: null, pos: [[10, 13, -1, -1], [], [5, -1, -1, -1], []] }, humans: [0, 2], level: 1, elapsed: 0, log: [], lastDie: 3 })); });
    await p.tap('#modal [data-act=resume]'); await p.waitForSelector('.tok.can'); // 續玩時棋子會從基地滑到存檔的位置，停下來再點
    await p.waitForFunction(() => { const r = document.querySelector('.tok').getBoundingClientRect(), k = r.x + ',' + r.y, same = window.tokAt === k; window.tokAt = k; window.tokStill = same ? (window.tokStill || 0) + 1 : 0; return window.tokStill > 5; });
    const can = () => p.evaluate(() => [...document.querySelectorAll('.tok')].map((e, i) => e.classList.contains('can') ? i : -1).filter(i => i >= 0));
    assert.deepEqual(await can(), [1]); await p.locator('.tok').nth(0).tap({ force: true }); await p.waitForSelector('#toast.show'); const why = await p.textContent('#toast'); assert.match(why, /自己的棋/); assert.deepEqual(await can(), [1], '沒有走動'); await shot(p, 'ludo_overlap'); await p.locator('.tok').nth(1).tap({ force: true }); await p.waitForFunction(() => !document.querySelector('.tok.can')); console.log('ludo overlap ok：', why); await p.context().close();
  }
  /* 動畫走到一半就跳段、回上一步、離開或開新局：舊的一步不能落到新的棋盤上 */
  async function interrupt(name) {
    const p = await open(name, [390, 844], () => {}), next = () => p.locator('[data-act=tutnext]:enabled').tap(), says = re => p.waitForFunction(x => new RegExp(x).test(document.body.innerText), re), count = () => p.locator('#kifu li').count();
    const start = async () => { await p.tap('#modal [data-act=tutmenu]'); await p.tap('#modal [data-act=tutgo][data-v="0"]'); await next(); await next(); };
    for (const delay of [0, 60, 200, 450, 900]) {
      await start(); await p.waitForTimeout(delay); await p.tap('[data-act=tutskip]'); await says('中間省略了'); const n = await count(); await p.waitForTimeout(800); await says('中間省略了'); assert.equal(await count(), n, `${name} 等 ${delay} 毫秒後跳到結局，多了一步`);
      if (delay === 60) { await next(); await next(); await p.waitForTimeout(80); await p.tap('[data-act=tutprev]'); await p.waitForTimeout(700); assert.equal(await count(), n); }
      await p.tap('.extra [data-act=tutquit]'); await p.waitForSelector('.menu-items');
    }
    for (const delay of [0, 120, 300]) { // 離開教學後立刻開新局
      await start(); await p.waitForTimeout(delay); await p.evaluate(ludo => { const tap = s => document.querySelector(s).click(); tap('.extra [data-act=tutquit]'); if (ludo) { tap('#modal [data-act=party]'); tap('#modal [data-act=start]'); } else tap('#modal [data-act=pvp]'); }, name === 'ludo');
      await p.waitForTimeout(900); assert.equal(await count(), 0, `${name} 新局被教學的棋步動到`); await p.tap('[data-act=menu]'); await p.waitForSelector('.menu-items');
    }
    console.log(name, 'interrupt ok'); await p.context().close();
  }
  const only = process.env.PART, run = n => !only || only === n, sizes = [[390, 844], [375, 553], [320, 568]].filter(z => !process.env.SIZE || process.env.SIZE === z.join('x')); // PART=menu、hints、interrupt、tutorial 與 SIZE=390x844 可以分開同時跑
  if (run('hints')) await Promise.all([overlap(), ...GAMES.map(mistakes)]);
  if (run('interrupt')) await Promise.all(GAMES.map(interrupt));
  if (run('tutorial')) for (const z of sizes) await Promise.all(GAMES.map(g => tutorial(g, z)));
  if (run('menu')) { for (const z of [[390, 844], [390, 664], [360, 640], [375, 553], [320, 568], [320, 480], [844, 390], [667, 375], [568, 320], [1280, 800]]) await Promise.all(GAMES.map(g => menu(g, z))); console.log('menu layout ok'); }
  await browser.close(); assert.deepEqual(errors, []); console.log('board tutorials e2e passed');
})().catch(e => { console.error(e); process.exit(1); });
