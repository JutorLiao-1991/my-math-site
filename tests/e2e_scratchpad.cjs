/* 計算紙的瀏覽器測試（需要 Playwright）：
 *   python3 -m http.server 8400 &   然後   node tests/e2e_scratchpad.cjs [http://localhost:8400]
 */
const assert = require('node:assert');
const { chromium } = require('./pw_app.cjs');
const base = process.argv[2] || 'http://localhost:8400';
const PAGE = '/junior/math/factorization_grade8.html';

async function open(browser, width) {
  const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true });
  page.on('pageerror', e => { throw e; });
  await page.goto(base + PAGE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.JutorScratch && document.querySelector('.jsp'));
  await page.evaluate(() => JutorScratch.open());
  await page.waitForTimeout(400);
  return page;
}
const isOpen = page => page.evaluate(() => document.querySelector('.jsp').classList.contains('open'));
const moreShown = page => page.locator('.jsp-more').isVisible();
const inBar = act => `.jsp-bar [data-act=${act}]`;
const inMore = sel => `.jsp-more ${sel}`;

(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [320, 390, 768, 900]) {
      const page = await open(browser, width);
      const bar = await page.evaluate(() => {
        const el = document.querySelector('.jsp-bar'), box = el.getBoundingClientRect();
        const buttons = [...el.querySelectorAll('.jsp-b')].filter(b => b.offsetWidth).map(b => b.getBoundingClientRect());
        return { height: box.height, over: el.scrollWidth - el.clientWidth, count: buttons.length,
          rows: new Set(buttons.map(b => b.top)).size, min: Math.min(...buttons.flatMap(b => [b.width, b.height])),
          inside: buttons.every(b => b.left >= box.left && b.right <= innerWidth) };
      });
      assert.deepEqual([bar.count, bar.rows, bar.over, bar.inside], [6, 1, 0, true], `${width}px 一行六顆`);
      assert.ok(bar.height <= 60 && bar.min >= 44, `${width}px 尺寸 ${JSON.stringify(bar)}`);
      await page.click(inBar('more'));
      const small = await page.$$eval('.jsp-more .jsp-b', els => els.map(e => e.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44 || r.left < 0 || r.right > innerWidth).length);
      assert.equal(small, 0, `${width}px 面板按鈕`);
      await page.close();
    }

    const page = await open(browser, 390);
    const count = () => page.evaluate(() => JutorScratch.count);
    const expanded = () => page.getAttribute(inBar('more'), 'aria-expanded');
    await page.click(inBar('eraser'));
    await page.click(inBar('more'));
    assert.equal(await expanded(), 'true');
    await page.click(inMore('[data-c="2"]'));
    assert.ok(await moreShown(page), '選顏色後面板保持打開');
    assert.match(await page.getAttribute(inBar('pen'), 'aria-label'), /紅/);
    assert.ok(await page.locator(`${inBar('pen')}.on`).count(), '從橡皮擦切回畫筆');
    for (const sel of ['[data-w]', '[data-act=alpha]', '[data-act=grid]']) await page.click(inMore(sel));
    assert.ok(await moreShown(page), '粗細、底色、方格不收面板');

    // 面板上往右滑不會把計算紙推回去。
    const box = await page.locator('.jsp-more').boundingBox();
    await page.mouse.move(box.x + 3, box.y + 3); await page.mouse.down();
    await page.mouse.move(box.x + 160, box.y + 3); await page.mouse.up();
    assert.ok(await isOpen(page));

    // 點在紙上：面板收起，同一筆照樣留下。
    await page.mouse.move(150, 600); await page.mouse.down(); await page.mouse.move(230, 660, { steps: 5 }); await page.mouse.up();
    assert.equal(await moreShown(page), false);
    assert.equal(await count(), 1);

    await page.click(inBar('more')); await page.click(inMore('[data-act=line]'));
    assert.equal(await moreShown(page), false, '選直線後收起');
    await page.mouse.move(120, 400); await page.mouse.down(); await page.mouse.move(260, 402, { steps: 4 }); await page.mouse.up();
    assert.equal(await count(), 2);
    await page.click(inBar('undo')); assert.equal(await count(), 1);

    await page.click(inBar('more')); await page.keyboard.press('Escape');
    assert.ok(await isOpen(page) && !(await moreShown(page)), 'Esc 先關面板');
    await page.keyboard.press('Escape'); assert.equal(await isOpen(page), false, '再按一次推回');

    await page.evaluate(() => JutorScratch.open()); await page.waitForTimeout(400);
    await page.click(inBar('more')); await page.click(inBar('close'));
    assert.equal(await expanded(), 'false', '推回時一起關面板');
    await page.reload({ waitUntil: 'domcontentloaded' }); await page.waitForFunction(() => window.JutorScratch);
    assert.equal(await count(), 1, '重新整理後筆跡還在');

    const desktop = await open(browser, 1366);
    const labels = await desktop.$$eval('.jsp-bar .jsp-b', els => els.filter(e => e.offsetWidth).map(e => e.innerText.replace(/\s+/g, ' ').trim()));
    assert.deepEqual(labels, ['', '', '', '粗', '╱ 直線', '◯ 圓', '⌫ 橡皮擦', '↶ 復原', '清除', '底色：中', '方格', '推回 ›']);
    console.log('scratchpad e2e: OK');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exit(1); });
