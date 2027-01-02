/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：首頁「遊戲」分類的圖示網格與大小切換。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_home_game_icons.cjs [截圖資料夾] */
'use strict';
const assert = require('node:assert/strict'), { chromium } = require('./pw_app.cjs');
const BASE = process.env.BASE || 'http://localhost:8123', OUT = process.argv[2], KEY = 'jutor-game-icon-size';
(async () => {
  const browser = await chromium.launch(), errors = [];
  const open = async (width, height, { init, data } = {}) => {
    const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: width < 700, isMobile: width < 700, deviceScaleFactor: 2 });
    await ctx.route(/firebaseio|googleapis|gstatic/, r => r.abort());
    if (init) await ctx.addInitScript(init);
    if (data) await ctx.route('**/data.js', async r => { const res = await r.fetch(); await r.fulfill({ response: res, body: await res.text() + data }); });
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(String(e)));
    await p.goto(BASE + '/index.html'); return p;
  };
  const games = p => p.click('[data-category=games]'), size = (p, s) => p.click(`[data-icon-size=${s}]`);
  const grid = p => p.evaluate(() => {
    const cards = [...document.querySelectorAll('.card:not(.hidden)')], rows = new Map(), h = new Set();
    const shown = e => !!e && e.getClientRects().length > 0;
    for (const c of cards) {
      const r = c.getBoundingClientRect(), icon = [...c.querySelectorAll('.card-thumb,.thumb-fallback')].filter(shown), t = c.querySelector('.card-title').getBoundingClientRect();
      const i = icon[0].getBoundingClientRect(), y = Math.round(r.top); h.add(Math.round(r.height)); if (!rows.has(y)) rows.set(y, []);
      rows.get(y).push({ icon: Math.round(i.top), ok: icon.length === 1 && Math.abs(i.width - i.height) < 1 && t.top >= i.bottom && t.bottom <= r.bottom + 1 && Math.abs(t.left + t.width / 2 - i.left - i.width / 2) < 1 });
    }
    return { n: cards.length, rows: [...rows.values()].map(x => x.length), aligned: [...rows.values()].every(x => new Set(x.map(c => c.icon)).size === 1), ok: [...rows.values()].flat().every(c => c.ok), heights: h.size,
      extra: [...document.querySelectorAll('.card:not(.hidden) :is(.tags,.card-desc,.card-footer,.views)')].filter(shown).length, labels: cards.every(c => c.getAttribute('aria-label') === c.querySelector('.card-title').textContent),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, width: document.querySelector('#card-container').offsetWidth,
      small: document.querySelector('[data-icon-size=small]').getAttribute('aria-pressed') === 'true', large: document.querySelector('[data-icon-size=large]').getAttribute('aria-pressed') === 'true' };
  });
  const check = async (p, cols, what) => {
    const g = await grid(p); assert.ok(g.n >= 6, what);
    g.rows.forEach((n, i) => assert.equal(n, i < g.rows.length - 1 ? cols : g.n - cols * (g.rows.length - 1), `${what} 第 ${i + 1} 列`));
    assert.deepEqual([g.aligned, g.ok, g.heights, g.extra, g.labels, g.overflow, g.small, g.large], [true, true, 1, 0, true, 0, cols === 5, cols === 3], what + JSON.stringify(g));
    assert.ok(g.width <= 520, what); return g;
  };
  /* 各種寬度：大圖示一列 3 個、小圖示一列 5 個 */
  for (const [w, h] of [[390, 844], [320, 568], [768, 1024], [1280, 900]]) {
    const p = await open(w, h); assert.equal(await p.isVisible('#icon-size'), false); await games(p);
    const a = await check(p, 3, `${w} 大`); if (OUT) await p.screenshot({ path: `${OUT}/${w}-large.png` });
    await size(p, 'small'); const b = await check(p, 5, `${w} 小`); if (OUT) await p.screenshot({ path: `${OUT}/${w}-small.png` });
    console.log(`${w}px：大 ${a.rows.join('+')}、小 ${b.rows.join('+')}，水平溢出 ${b.overflow}`); await p.context().close();
  }
  /* 記憶：重新整理、換分類、關掉分頁重開都還在；清掉就回大圖示 */
  let p = await open(390, 844); await games(p); await size(p, 'small'); assert.equal(await p.evaluate(k => localStorage.getItem(k), KEY), 'small');
  await p.reload(); await check(p, 5, '重新整理');
  for (const c of ['all', 'elementary', 'junior', 'senior', 'language']) { await p.click(`[data-category=${c}]`); assert.deepEqual([await p.isVisible('#icon-size'), await p.locator('.icon-grid').count(), await p.locator('.card[aria-label]').count()], [false, 0, 0], c); }
  await games(p); await check(p, 5, '換分類再回來');
  const ctx = p.context(); await p.close(); p = await ctx.newPage(); await p.goto(BASE + '/index.html'); await games(p); await check(p, 5, '重開分頁');
  await p.evaluate(k => localStorage.removeItem(k), KEY); await p.reload(); await check(p, 3, '清掉紀錄'); await ctx.close();
  /* localStorage 不能用 */
  p = await open(390, 844, { init: () => Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } }) });
  await games(p); await check(p, 3, '無法儲存'); await size(p, 'small'); await check(p, 5, '無法儲存仍可切換'); await p.context().close();
  /* 沒有圖示、圖示壞掉、名稱很長 */
  p = await open(390, 844, { data: `;lessonData.push({ title: '沒有圖示的遊戲', category: 'games', url: 'x.html', tagClass: 'game', tagName: 'x', desc: 'x' }, { title: '名稱非常非常長而且一定超過兩行所以要被截斷並加上省略號的測試遊戲', category: 'games', url: 'y.html', thumb: 'games/thumbs/missing.svg', tagClass: 'game', tagName: 'x', desc: 'x' });` });
  await games(p); await p.locator('.card').filter({ hasText: '名稱非常' }).scrollIntoViewIfNeeded(); await p.waitForFunction(() => document.querySelectorAll('.card.no-thumb').length === 2);
  for (const [s, cols] of [['large', 3], ['small', 5]]) {
    await size(p, s); await check(p, cols, '佔位 ' + s);
    const t = await p.locator('.card-title', { hasText: '名稱非常' }).evaluate(e => [e.clientHeight / parseFloat(getComputedStyle(e).lineHeight), e.scrollHeight > e.clientHeight]);
    assert.ok(t[0] < 2.1 && t[1], '最多兩行 ' + t); if (OUT) await p.screenshot({ path: `${OUT}/fallback-${s}.png`, fullPage: true });
  }
  await p.context().close();
  /* 每款遊戲點圖示或名稱都進得去，網址與 data.js 相同 */
  p = await open(390, 844); const urls = await p.evaluate(() => lessonData.filter(l => l.category === 'games').map(l => l.url));
  for (const [i, url] of urls.entries()) {
    await p.goto(BASE + '/index.html'); await games(p); await size(p, i % 2 ? 'small' : 'large');
    await p.locator('.card:not(.hidden)').nth(i).locator(i % 2 ? '.card-title' : '.card-thumb').tap(); await p.waitForURL('**/' + url, { waitUntil: 'commit' });
  }
  console.log(`${urls.length} 款遊戲都能進入`);
  await browser.close(); assert.deepEqual(errors, []); console.log('通過');
})().catch(e => { console.error(e); process.exit(1); });
