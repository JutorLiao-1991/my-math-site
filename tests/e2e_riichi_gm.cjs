/* 日式麻將的正式入口與測試模式的權限：從首頁點進遊戲；測試模式只有 GM 看得到，一般玩家加 ?demo=1 也打不開。
   前置：在專案根目錄執行 python3 -m http.server 8123（資料庫是假的，不會連到正式站）
   執行：node tests/e2e_riichi_gm.cjs [截圖資料夾]（BASE=預覽站網址，可省略） */
const assert = require('node:assert/strict');
const { chromium } = require('playwright'), { CODE, fake, bar } = require('./riichi_page.cjs');
const OUT = process.argv[2], BASE = process.env.BASE || 'http://127.0.0.1:8123', PAGE = BASE + '/games/riichi.html', HOST = new URL(BASE).hostname, OTHER = 'ZZZZAAAABBBBCCCCDDDDEEEEFFFF';
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const DEV = { iPhone: { width: 390, height: 664 }, 小手機: { width: 375, height: 553 }, 手機橫放: { width: 844, height: 340 }, iPad: { width: 820, height: 1106 } };
const LAB = '#modal .row.top .lab:not(.net)', PANEL = '#modal .lab2', tap = (p, s) => p.locator(s).first().tap({ timeout: 8000 }), shot = (p, f) => OUT && p.screenshot({ path: `${OUT}/${f}.png` });
(async () => {
  const browser = await chromium.launch();
  async function open(url = PAGE, { gm = false, code = '', size = DEV.iPhone, down = false } = {}) {
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), db = await fake(ctx, gm, HOST), lab = [], errs = []; db.down = down;
    if (code) await ctx.addInitScript((c) => localStorage.setItem('jutor-sync-v1', JSON.stringify({ code: c })), code);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('request', (r) => { if (/riichi_demo\.js/.test(r.url())) lab.push(r.url()); });
    await p.goto(url); return { p, ctx, db, lab, errs };
  }
  const asked = (db, k) => db.sent.some((x) => x.startsWith('GET /' + k));

  /* 首頁入口 */
  for (const [name, size] of Object.entries(DEV)) for (const icon of ['large', 'small']) {
    const { p, ctx, errs } = await open(BASE + '/index.html', { size }); await tap(p, '[data-category=games]'); await tap(p, `[data-icon-size=${icon}]`);
    const at = await p.evaluate(() => { const c = [...document.querySelectorAll('.card:not(.hidden)')], y = (e) => Math.round(e.getBoundingClientRect().top); return { names: c.slice(0, 5).map((e) => e.querySelector('.card-title').textContent), row: c.filter((e) => y(e) === y(c[0])).length, img: c[2].querySelector('img').complete && c[2].querySelector('img').naturalWidth > 0, none: c.filter((e) => e.classList.contains('no-thumb')).length, wide: document.documentElement.scrollWidth - innerWidth }; });
    assert.deepEqual(at.names.slice(0, 3), ['鳩特花牌', '鳩特拉密', '鳩特立直麻將'], name); assert.deepEqual([at.row, at.img, at.none, at.wide], [icon === 'large' ? 3 : 5, true, 0, 0], name + icon); if (name === 'iPhone') await shot(p, 'home_' + icon);
    await p.locator('.card:not(.hidden)').nth(2).locator(icon === 'large' ? '.card-thumb' : '.card-title').tap(); await p.waitForURL(/\/games\/riichi(\.html)?$/); await p.waitForSelector('[data-do=start]'); assert.deepEqual(errs, []); await ctx.close();
  }
  ok('首頁遊戲區：排第三，大圖示一列 3、小圖示一列 5，四種尺寸點圖示或名稱都進得了遊戲');

  /* 一般玩家：沒有同步碼、同步碼沒登記、資料庫連不上，三種都看不到，網址參數也沒用 */
  for (const [who, o] of Object.entries({ 沒有同步碼: {}, 同步碼沒登記: { code: OTHER }, 資料庫連不上: { gm: true, down: true } })) for (const q of ['', '?demo=1', '?test=1', '?test']) {
    const { p, ctx, db, lab, errs } = await open(PAGE + q, o); await p.waitForSelector('[data-do=start]'); await p.waitForTimeout(700);
    if (!o.down) assert.ok(asked(db, 'rk_tejiu')); if (o.code) assert.ok(asked(db, 'gm_keys/' + OTHER));
    assert.deepEqual([await p.locator(LAB).count(), await p.locator(PANEL).count(), await p.getByText('測試模式').count(), await p.locator('#modal .row.top button').count(), lab.length, await p.locator('[data-do=online]').count()], [0, 0, 0, 1, 0, 0], who + q);
    if (who === '沒有同步碼' && q === '?demo=1') { await shot(p, 'player_home'); await p.evaluate(() => { const b = document.createElement('button'); b.dataset.do = 'demo'; b.id = 'x'; document.querySelector('#modal .sheet').prepend(b); b.click(); }); await p.waitForTimeout(300); assert.equal(lab.length, 0, '自己加按鈕也打不開'); await p.evaluate(() => document.querySelector('#x').remove()); }
    await tap(p, '[data-do=start]'); await p.waitForFunction(() => document.querySelectorAll('#hand button').length >= 13); await bar(p, '[data-act=menu]'); assert.equal(await p.locator('[data-do^=demo]').count(), 0, who + ' 選單'); assert.deepEqual(errs, []); await ctx.close();
  }
  ok('一般玩家：開始畫面、選單都沒有測試模式，加 ?demo=1、?test=1 也打不開，而且照常能玩');

  /* GM：按鈕出現，?demo=1 直接打開，播報試聽可用 */
  for (const [name, size] of Object.entries(DEV)) {
    const { p, ctx, errs } = await open(PAGE, { gm: true, size }); await p.waitForSelector(LAB); assert.equal(await p.locator('#modal .row.top button').count(), 3);
    const box = await p.evaluate(() => { const s = document.querySelector('#modal .sheet'); return [s.scrollWidth - s.clientWidth, ...[...document.querySelectorAll('#modal .row.top button')].map((b) => b.scrollWidth - b.clientWidth)]; }); assert.ok(box.every((x) => x <= 0), name + box); if (name === 'iPhone') await shot(p, 'gm_home');
    await tap(p, LAB); await p.waitForSelector(PANEL); await tap(p, '[data-do="demo:tab:vo"]'); assert.equal(await p.locator('[data-vo]').count(), 71); if (name === 'iPhone') await shot(p, 'gm_voice');
    await tap(p, '[data-do="demo:tab:ym"]'); await tap(p, '[data-do="demo:go:daisangen"]'); await p.waitForSelector('[data-act=ron]'); await bar(p, '[data-act=menu]'); assert.ok(await p.locator('[data-do^="demo:t:"]').count() >= 3, '對局中的測試工具'); await tap(p, '[data-do=home]'); assert.equal(await p.locator(LAB).count(), 1); assert.deepEqual(errs, []); await ctx.close();
  }
  for (const q of ['?demo=1', '?test=1']) { const { p, ctx } = await open(PAGE + q, { gm: true }); await p.waitForSelector(PANEL); await tap(p, '[data-do=home]'); await p.waitForTimeout(2300); assert.deepEqual([await p.locator(PANEL).count(), await p.locator(LAB).count()], [0, 1], '關掉後不會又跳出來'); await ctx.close(); }
  ok('GM：按鈕出現、?demo=1 與 ?test=1 直接打開、播報分頁 71 項、對局工具都在');

  /* 在遊戲裡輸入同步碼就變成 GM；取消登記或停用同步就收掉 */
  {
    const { p, ctx, db } = await open(PAGE + '?demo=1'); await p.waitForSelector('[data-do=start]'); for (let i = 0; i < 6; i++) await p.locator('#modal h2').first().tap();
    const input = p.locator('#jutor-sync-host input'); await input.fill(CODE.replace(/(.{4})(?=.)/g, '$1-')); await shot(p, 'gm_code'); await p.locator('#jutor-sync-host [data-a=join]').tap(); await p.waitForFunction(() => localStorage.getItem('jutor-sync-v1')); await p.waitForSelector(PANEL, { timeout: 8000 });
    ok('連點標題六下輸入同步碼，幾秒內就認出 GM');
    await tap(p, '[data-do="demo:go:daisangen"]').catch(() => {}); await p.evaluate(() => RiichiDemo.act('go:daisangen')); await p.waitForSelector('[data-act=ron]'); await p.evaluate(() => localStorage.removeItem('jutor-sync-v1')); await p.waitForSelector('#modal .hero', { timeout: 6000 }); assert.deepEqual([await p.locator(LAB).count(), await p.locator(PANEL).count(), await p.evaluate(() => localStorage.getItem('riichi_save'))], [0, 0, null]);
    await ctx.close(); assert.ok(db.sent.length);
  }
  { /* 一般玩家正在打牌時，讀到開放期間不會影響牌局，也不會打開測試模式 */
    const { p, ctx } = await open(); await tap(p, '[data-do=start]'); await p.waitForFunction(() => document.querySelectorAll('#hand button').length >= 13); await p.evaluate(() => RummikubTejiuGate.setClock(() => Date.now() + 864e5 * 400)); await p.waitForTimeout(200); assert.equal(await p.locator('#modal').isVisible(), false); await ctx.close();
    const c = await open(PAGE, { gm: true }); await c.p.waitForSelector(LAB); await c.p.reload(); await tap(c.p, '[data-do=start]'); await c.p.waitForFunction(() => RummikubTejiuGate.gm); await c.p.waitForTimeout(300); assert.equal(await c.p.locator('#modal').isVisible(), false, 'GM 先開打再認出來，不打斷牌局'); await bar(c.p, '[data-act=menu]'); assert.equal(await c.p.locator('[data-do^=demo]').count(), 0); await c.ctx.close();
  }
  ok('停用同步後測試牌局收掉、回開始畫面；認出 GM 或期間變動都不打斷正在打的牌局');
  await browser.close(); console.log('通過');
})().catch((e) => { console.error(e); process.exit(1); });
