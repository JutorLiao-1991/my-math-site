/* 日式麻將「跟著打一場」：四種尺寸各用真的點擊從頭打到尾，並檢查跳過、選段重看、進度、版面。
   前置：在專案根目錄執行 python3 -m http.server 8123
   執行：node tests/e2e_riichi_guided.cjs [截圖資料夾]（CHROME=瀏覽器路徑、SHOTS=1 每一步都截圖，都可省略） */
const assert = require('node:assert/strict');
const { chromium } = require('./pw_app.cjs'), { fake, bar } = require('./riichi_page.cjs');
const OUT = process.argv[2] || '/tmp', URL = 'http://127.0.0.1:8123/games/riichi.html';
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const DEV = { iPhone: { width: 390, height: 664 }, 小手機: { width: 375, height: 553 }, 手機橫放: { width: 844, height: 340 }, iPad: { width: 820, height: 1106 } }, ID = { iPhone: 'p', 小手機: 's', 手機橫放: 'l', iPad: 't' };
async function open(browser, size) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: process.env.SHOTS ? 2 : 1, hasTouch: true, isMobile: true }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await fake(ctx); await p.goto(URL); await p.waitForSelector('[data-do=start]'); return { ctx, p, errs };
}
const tap = (p, sel) => p.locator(sel).first().tap({ timeout: 12000 });
/** 視窗：內容不超出右邊，字不超出按鈕，最下面一排按鈕看得到 */
const sheet = async (p, tag) => { const bad = await p.evaluate(() => { const s = document.querySelector('.sheet'), r = s.getBoundingClientRect(), bad = []; if (s.scrollWidth > s.clientWidth + 1) bad.push('左右可以捲'); for (const e of s.querySelectorAll('td,button,h2,p,.mt')) { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) bad.push(e.className + e.textContent.slice(0, 12)); } for (const e of s.querySelectorAll('button')) if (e.scrollWidth > e.clientWidth + 1) bad.push('字超出按鈕 ' + e.textContent.slice(0, 12)); const k = [...s.querySelectorAll('.stick button')].at(-1); if (k && k.getBoundingClientRect().bottom > innerHeight + 1) bad.push('按鈕在畫面外'); return bad; }); assert.deepEqual(bad, [], tag); };
/** 牌桌：說明沒被切掉、按鈕與手牌都在畫面內、牌桌沒壓到說明 */
const table = async (p, tag) => { const r = await p.evaluate(() => { const bad = [], q = (s) => [...document.querySelectorAll(s)], h = document.querySelector('#hint').getBoundingClientRect(), t = document.querySelector('#hint p').getBoundingClientRect(); if (t.bottom > h.bottom + 1 || t.top < h.top - 1) bad.push('說明被切掉'); for (const e of q('#hand button,#acts button,#hint button,#sq')) { const b = e.getBoundingClientRect(); if (b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.top < -1) bad.push('超出 ' + e.textContent.slice(0, 8)); } for (const e of q(JutorRiichiLand.on() ? '#ctr,.river .mt,.cor .np,.cor .md,#strip' : '#sq')) { const s = e.getBoundingClientRect(); if (s.bottom > h.top + 1 && s.top < h.bottom - 1 && s.right > h.left + 1 && s.left < h.right - 1) { bad.push('牌桌壓到說明'); break; } } return { bad, w: Math.min(...q('#hand button').map((b) => b.getBoundingClientRect().width)), sq: document.querySelector('#sq').getBoundingClientRect().width }; }); assert.deepEqual(r.bad, [], tag); assert.ok(r.w >= 30, tag + ' 手牌寬 ' + r.w); assert.ok(r.sq >= 180, tag + ' 牌桌寬 ' + r.sq); };
const step = (p) => p.evaluate(() => document.querySelector('#hint .lf small')?.textContent || '');

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const whole = async ([name, size]) => {
    const { p, errs, ctx } = await open(browser, size), shot = (k) => p.screenshot({ path: `${OUT}/riichi_gd_${ID[name]}_${k}.png` });
    await tap(p, '[data-do=start]'); await p.evaluate(() => { JutorRiichi.pref.speed = 'fast'; }); await bar(p, '[data-act=menu]'); await tap(p, '[data-do=home]'); const saved = await p.evaluate(() => localStorage.getItem('riichi_save'));
    await tap(p, '[data-do=tut]'); await p.waitForSelector('.les'); await sheet(p, name + ' 課程表'); if (process.env.SHOTS) await shot('menu'); await tap(p, '.stick .pri'); await p.waitForSelector('#hint [data-act=ok]');
    const steps = await p.evaluate(() => RiichiGuided.STEPS.map((x) => ({ want: x.want, ok: x.ok, sc: x.sc, hand: x.hand, fast: x.fast, say: (x.say || '').replace(/<[^>]+>/g, '') }))); let sc = 0, hand = 0;
    const result = async (k) => { await p.waitForSelector('#modal .stick .pri', { timeout: 25000 }); await p.waitForFunction(() => /流局|榮和|自摸/.test(document.querySelector('#modal h2')?.textContent || '')); if (await p.locator('#modal .ln').count()) await p.locator('#modal .hog').tap(); await sheet(p, `${name} 第 ${k + 1} 局結算`); if (process.env.SHOTS || name === 'iPhone') await shot('result' + (k + 1)); return p.locator('#modal').innerText(); };
    for (const [i, x] of steps.entries()) {
      if (x.sc !== undefined) sc = x.sc; const tag = `${name} 第 ${i} 步`;
      if (x.hand) { const t = await result(hand); hand = x.hand; assert.match(t, hand === 1 ? /只有你聽牌[\s\S]*\+3,000[\s\S]*下一局：東一局 1 本場/ : /一氣通貫[\s\S]*1 番[\s\S]*寶牌[\s\S]*2 番[\s\S]*赤寶牌[\s\S]*11,600 點[\s\S]*下一局：東一局 2 本場/); await tap(p, '#modal [data-do=next]'); }
      if (x.fast) { await p.waitForFunction(() => /快轉中/.test(document.querySelector('#hint')?.textContent || '')); continue; }
      /* 立直後摸牌會先秀牌：點一下直接看；秀完之前說明不能先透露 */
      const say = () => p.evaluate(() => document.querySelector('#hint p')?.textContent || ''); for (let t = 0; (await say()) !== x.say; t++) { assert.ok(t < 300, `${tag} 等不到說明：${x.say}／現在：${await say()}`); if (await p.locator('#sqz').count()) { assert.match(await say(), /看看摸到什麼/); await p.locator('#sqz').tap({ timeout: 1500 }).catch(() => { }); } await p.waitForTimeout(60); }
      assert.equal(await step(p), `${sc + 1}/11`, tag); assert.equal(await p.locator('[data-do="gd:skip"]').count(), 1, '隨時可以跳過'); await table(p, tag); assert.equal(await p.locator('[data-act=ron]').count(), x.want && (x.want.t === 'ron' || (x.want.t === 'pass' && i > 5)) ? 1 : 0, tag + ' 榮和按鈕'); if (process.env.SHOTS) await shot(String(i).padStart(2, '0'));
      if (x.ok) { await tap(p, '#hint [data-act=ok]'); continue; }
      if (x.want.t !== 'discard') {
        if (x.want.t === 'pass') { await tap(p, i > 5 ? '[data-act=ron]' : '[data-act="call:chi"]'); assert.ok(await p.locator('#toast').isVisible(), tag + ' 按錯會說明'); }
        await tap(p, x.want.t === 'chi' ? '[data-act="call:chi"]' : `[data-act=${x.want.t}]`); continue;
      }
      const at = await p.evaluate((t) => { const l = RiichiAI.concealed(RiichiCore.viewOf(JutorRiichi.G, 0).hand), d = l.length - 1; return l[d].startsWith(t) ? d : l.findIndex((q) => q.startsWith(t)); }, x.want.p);
      if (i === 7) { await tap(p, '#hand [data-i="0"]'); assert.match(await p.locator('#toast').innerText(), /立直後只能打剛摸的牌/); }                       /* 立直後想換牌：說明不行，而且不會自動打掉 */
      if (x.want.riichi) await tap(p, '[data-act=riichi]'); await tap(p, `#hand [data-i="${at}"]`); await tap(p, `#hand [data-i="${at}"]`);
    }
    const last = await result(2); for (const w of ['立直', '門前清自摸和', '平和', '斷么九', '寶牌', '赤寶牌', '裏寶牌', '倍滿', '24,000 點']) assert.ok(last.includes(w), w); assert.equal(await p.locator('#modal .ln').count(), 8, '七個役與寶牌加合計，一條一條列');
    await tap(p, '#modal [data-do="gd:end"]'); await p.waitForSelector('#modal .cmp'); await sheet(p, name + ' 總結'); assert.equal(await p.locator('#modal .cmp tbody tr').count(), 10); if (process.env.SHOTS || name === 'iPhone') await shot('end'); assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.riichi_guided).sort((a, b) => a - b)), [...Array(11).keys()]);
    /* 重看 */
    await tap(p, '[data-do="gd:"]'); await sheet(p, name + ' 選段'); if (process.env.SHOTS) await shot('scenes'); assert.equal(await p.locator('.les i').filter({ hasText: '✓' }).count(), 11); await tap(p, '[data-do="gd:go:9"]'); await p.waitForFunction(() => /整局/.test(document.querySelector('#hint')?.textContent || ''), null, { timeout: 15000 }); assert.equal(await step(p), '10/11');
    await bar(p, '[data-act=menu]'); await tap(p, '[data-do=home]'); assert.equal(await p.evaluate(() => localStorage.getItem('riichi_save')), saved, '教學不會動到自己的存檔'); await tap(p, '[data-do=tut]'); await sheet(p, name + ' 課程表（完成後）'); assert.match(await p.locator('.sheet .big').innerText(), /✓ 跟著打一場/); assert.match(await p.locator('.stick .pri').innerText(), /課/); assert.deepEqual(errs, []); await ctx.close();
    ok(`${name}：用點擊照說明打完三局 ${steps.length} 步，每一段都出現，按錯會說明，版面沒有切字；結算逐條列番，可選段重看，不動到存檔`);
  };
  const skip = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone); await tap(p, '[data-do=tut]'); await tap(p, '.sheet .big'); await p.waitForSelector('[data-do="gd:skip"]');
    for (let k = 0; k < 11; k++) { assert.equal(await step(p), `${k + 1}/11`); if (k === 6) { await bar(p, '[data-act=menu]'); await tap(p, '[data-do=home]'); await tap(p, '[data-do=tut]'); assert.match(await p.locator('.stick .pri').innerText(), /接著打/); assert.match(await p.locator('.sheet .big').innerText(), /已經看完 6 段/); await tap(p, '.stick .pri'); await p.waitForSelector('[data-do="gd:skip"]'); assert.equal(await step(p), '7/11'); } await tap(p, '[data-do="gd:skip"]'); }
    await p.waitForSelector('#modal .cmp'); assert.deepEqual(errs, []); await ctx.close(); ok('一路按「跳過這段」：11 段依序跳到總結；中途離開，下次從同一段接著打');
  };
  await Promise.all([skip(), ...Object.entries(DEV).map(whole)]);
  await browser.close(); console.log(`e2e riichi guided passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
