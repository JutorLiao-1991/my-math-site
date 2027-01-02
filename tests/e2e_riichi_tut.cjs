/* 日式麻將：用真的點擊走完台麻玩家的 8 堂課，並檢查測試模式的操作、寶牌黃底、指示牌、幾向聽、莊閒點數表與各尺寸版面。
   前置：在專案根目錄執行 python3 -m http.server 8123
   執行：node tests/e2e_riichi_tut.cjs [截圖資料夾]（CHROME=瀏覽器路徑，可省略） */
const assert = require('node:assert/strict');
const { chromium } = require('./pw_app.cjs'), { fake, bar } = require('./riichi_page.cjs');
const OUT = process.argv[2] || '/tmp', URL = 'http://127.0.0.1:8123/games/riichi.html';
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const DEV = { iPhone: { width: 390, height: 664 }, 小手機: { width: 375, height: 553 }, 手機橫放: { width: 844, height: 340 }, iPad: { width: 820, height: 1106 } };
async function open(browser, size, q = '') {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await fake(ctx, !!q); await p.goto(URL + q); await p.waitForSelector(q ? '[data-do^="demo:tab"]' : '[data-do=start]'); return { ctx, p, errs };
}
const tap = (p, sel) => p.locator(sel).first().tap({ timeout: 8000 });
/** 視窗：內容不超出右邊，最下面一排按鈕看得到 */
const sheet = async (p, tag) => { const bad = await p.evaluate(() => { const s = document.querySelector('.sheet'), r = s.getBoundingClientRect(), bad = []; if (s.scrollWidth > s.clientWidth + 1) bad.push('左右可以捲'); for (const e of s.querySelectorAll('td,button,h2,p,.mt')) { const b = e.getBoundingClientRect(); if (b.width && (b.right > r.right + 1 || b.left < r.left - 1)) bad.push(e.className + e.textContent.slice(0, 12)); } for (const e of s.querySelectorAll('button')) if (e.scrollWidth > e.clientWidth + 1) bad.push('字超出按鈕 ' + e.textContent.slice(0, 12)); const k = [...s.querySelectorAll('.stick button')].at(-1); if (k && k.getBoundingClientRect().bottom > innerHeight + 1) bad.push('按鈕在畫面外'); return bad; }); assert.deepEqual(bad, [], tag); };
/** 牌桌：說明文字沒被切掉、手牌與按鈕在畫面內 */
const table = async (p, tag) => { const r = await p.evaluate(() => { const bad = [], q = (s) => [...document.querySelectorAll(s)], h = document.querySelector('#hint'), t = h.querySelector('p'); if (t && (t.getBoundingClientRect().bottom > h.getBoundingClientRect().bottom + 1 || t.getBoundingClientRect().top < h.getBoundingClientRect().top - 1)) bad.push('說明被切掉'); for (const e of q('#hand button,#acts button,#hint button,#sq')) { const b = e.getBoundingClientRect(); if (b.left < -1 || b.right > innerWidth + 1 || b.bottom > innerHeight + 1 || b.top < -1) bad.push('超出 ' + e.textContent.slice(0, 8)); } const a = document.querySelector('#hint').getBoundingClientRect(); if (t) for (const e of q(JutorRiichiLand.on() ? '#ctr,.river .mt,.cor .np,.cor .md,#strip' : '#sq')) { const s = e.getBoundingClientRect(); if (s.bottom > a.top + 1 && s.top < a.bottom - 1 && s.right > a.left + 1 && s.left < a.right - 1) { bad.push('牌桌壓到說明'); break; } } return { bad, w: Math.min(...q('#hand button').map((b) => b.getBoundingClientRect().width)) }; }); assert.deepEqual(r.bad, [], tag); assert.ok(r.w >= 30, tag + ' 手牌寬 ' + r.w); };

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const lessons = async ([name, size]) => {
    const { p, errs, ctx } = await open(browser, size); await tap(p, '[data-do=start]'); await p.evaluate(() => { JutorRiichi.pref.speed = 'fast'; }); await bar(p, '[data-act=menu]'); await tap(p, '[data-do=home]'); const saved = await p.evaluate(() => localStorage.getItem('riichi_save'));
    await tap(p, '[data-do=tut]'); await p.waitForSelector('.les'); await sheet(p, name + ' 課程表'); await tap(p, '[data-do="tut:card:0"]'); let toast = 0;
    for (let i = 0; i < 8; i++) {
      const L = await p.evaluate((k) => { const x = RiichiTutorial.LESSONS[k]; return { quiz: (x.quiz || []).map((q) => q.a), after: (x.quizAfter || []).map((q) => q.a), scene: !!x.scene, steps: (x.steps || []).map((s) => ({ want: s.want, tap: s.tap, ok: s.ok })) }; }, i), tag = `${name} 第 ${i + 1} 課`;
      assert.match(await p.locator('#modal h2').innerText(), new RegExp('第 ' + (i + 1) + ' 課')); await sheet(p, tag); if (name === 'iPhone' && [0, 6].includes(i)) await p.screenshot({ path: `${OUT}/riichi_tut_card${i + 1}.png` }); await tap(p, '.stick .pri');
      const quiz = async (list) => { for (const a of list) { await sheet(p, tag + ' 測驗'); await tap(p, `[data-do="tut:pick:${a}"]`); assert.match(await p.locator('#modal .hog').innerText(), /答對了/); await sheet(p, tag + ' 測驗答案'); const b = await p.locator('#modal .hog').boundingBox(); assert.ok(b.y + b.height <= size.height, tag + ' 看得到解說'); await tap(p, '.stick .pri'); } };
      await quiz(L.quiz);
      if (L.scene) {
        for (const [k, s] of L.steps.entries()) {
          if (s.ok) { await tap(p, '#hint [data-act=ok]'); continue; }
          const pick = async (t) => { await p.waitForFunction((x) => { const v = RiichiCore.viewOf(JutorRiichi.G, 0); return v.options && v.options.kind === 'turn' && RiichiAI.concealed(v.hand).some((q) => q.startsWith(x)); }, t); return p.evaluate((x) => { const l = RiichiAI.concealed(RiichiCore.viewOf(JutorRiichi.G, 0).hand); const d = l.length - 1; return l[d].startsWith(x) ? d : l.findIndex((q) => q.startsWith(x)); }, t); };
          if (s.tap) { await table(p, tag); await tap(p, `#hand [data-i="${await pick(s.tap)}"]`); continue; }
          if (s.want.t === 'discard') { const at = await pick(s.want.p); await table(p, tag + ' 步驟 ' + k); if (name === 'iPhone' && !k && i === 2) await p.screenshot({ path: `${OUT}/riichi_tut_play.png` }); if (!i) { const w = at ? 0 : 1; await tap(p, `#hand [data-i="${w}"]`); await tap(p, `#hand [data-i="${w}"]`); assert.ok(await p.locator('#toast').isVisible(), '打錯會說明'); toast++; } if (s.want.riichi) await tap(p, '[data-act=riichi]'); await tap(p, `#hand [data-i="${at}"]`); await tap(p, `#hand [data-i="${at}"]`); }
          else { const sel = { ron: '[data-act=ron]', tsumo: '[data-act=tsumo]', pass: '[data-act=pass]', pon: '[data-act="call:pon"]' }[s.want.t]; await p.waitForSelector(sel, { timeout: 12000 }); await table(p, tag + ' 步驟 ' + k); await tap(p, sel); }
        }
        if (L.steps.at(-1).ok) { /* 直接下課 */ } else { await p.waitForSelector('[data-do="tut:done"]', { timeout: 9000 }); await sheet(p, tag + ' 結算'); await tap(p, '[data-do="tut:done"]'); }
        await quiz(L.after);
      }
      await p.waitForFunction(() => /記住|學完/.test(document.querySelector('#modal h2')?.textContent || '')); await sheet(p, tag + ' 小結'); if (i < 7) await tap(p, '.stick .pri');
    }
    assert.match(await p.locator('#modal h2').innerText(), /八課全部學完/); assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.riichi_tut).sort()), [0, 1, 2, 3, 4, 5, 6, 7]); if (name === 'iPhone') await p.screenshot({ path: `${OUT}/riichi_tut_end.png` });
    await tap(p, '[data-do="tut:"]'); assert.equal(await p.locator('.les i').filter({ hasText: '✓' }).count(), 8); assert.equal(await p.evaluate(() => localStorage.getItem('riichi_save')), saved, '教學不會動到自己的存檔'); assert.ok(toast); assert.deepEqual(errs, []); await ctx.close();
    ok(`${name}：8 堂課用點擊全部走完，打錯會說明，進度記得住，不動到存檔，版面沒有超出或切字`);
  };
  const screen = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'), go = (k) => p.evaluate((x) => RiichiDemo.act('go:' + x), k), tag = () => p.locator('#hint .sh').innerText();
    for (const [name, size] of Object.entries(DEV)) { await p.setViewportSize(size); for (const t of ['ym', 'yk', 'fl', 'mk', 'vo', 'snd']) { await tap(p, `[data-do="demo:tab:${t}"]`); await sheet(p, name + ' 測試模式 ' + t); } } await p.setViewportSize(DEV.iPhone);
    /* 6 寶牌黃底與指示牌 */
    await go('haneman'); await p.waitForSelector('#sqz'); await p.locator('#sqz').tap(); const d = await p.evaluate(() => { const v = RiichiCore.viewOf(JutorRiichi.G, 0), l = RiichiAI.concealed(v.hand), t = v.dora.map(RiichiCore.doraOf); return { want: l.map((q) => t.includes(RiichiCore.norm(q)) || q[1] === '0'), got: [...document.querySelectorAll('#hand .mt')].map((e) => e.classList.contains('dora')), bg: [...document.querySelectorAll('#hand .mt.dora')].map((e) => getComputedStyle(e).backgroundColor), ind: document.querySelector('#ctr').innerText, n: document.querySelectorAll('#ctr .ind .mt').length, top: document.querySelectorAll('#strip .dora .mt.dora').length }; });
    assert.deepEqual(d.got, d.want); assert.ok(d.bg.length && d.bg.every((c) => c === 'rgb(255, 216, 74)'), d.bg.join()); assert.match(d.ind, /寶牌指示牌/); assert.deepEqual([d.n, d.top], [1, 1]);
    await go('ankan'); await tap(p, '[data-act="call:turnkan"]'); await p.waitForFunction(() => document.querySelectorAll('#ctr .ind .mt').length === 2); await go('suukantsu'); for (let i = 0; i < 4; i++) { const s = p.locator('[data-act^="call:"]').filter({ hasText: '槓' }).first(); await s.tap(); if (await p.locator('[data-act="pick:0"]').count()) await tap(p, '[data-act="pick:0"]'); } await p.waitForSelector('[data-act=tsumo]'); assert.ok(await p.evaluate(() => { const b = document.querySelector('#ctr').getBoundingClientRect(); return document.querySelectorAll('#ctr .ind .mt').length >= 4 && [...document.querySelectorAll('#ctr .ind .mt')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= b.left && r.right <= b.right; }); }), '多張指示牌也放得下'); await p.screenshot({ path: `${OUT}/riichi_kans.png` });
    ok('寶牌與赤牌黃底（和規則算的寶牌一致），桌中央有「寶牌指示牌」，開槓後增加也放得下；測試模式六個分頁四種尺寸都不超出');
    /* 10 幾向聽 */
    await bar(p, '[data-act=menu]'); await tap(p, '[data-do="demo:"]'); await tap(p, '[data-do="demo:tab:mk"]'); await tap(p, '[data-do="demo:mk:clear"]'); for (const t of ['m1', 'm2', 'm3', 'm5', 'm5', 'p2', 'p3', 'p4', 's1', 's4', 's7', 'z1', 'z3']) await tap(p, `[data-do="demo:mk:add:${t}"]`); assert.match(await p.locator('#modal .say').innerText(), /二向聽|三向聽/); await tap(p, '[data-do="demo:mk:set:dealer:1"]'); await tap(p, '[data-do="demo:mk:free"]');
    const k = await p.evaluate(() => { const v = RiichiCore.viewOf(JutorRiichi.G, 0), l = RiichiAI.concealed(v.hand), s = l.map((q) => RiichiCore.shantenAfter(v.hand, q)); return { now: RiichiCore.shanten(v.hand), best: s.indexOf(Math.min(...s)), worst: s.indexOf(Math.max(...s)), max: Math.max(...s) }; }), nm = (x) => (x === 0 ? '聽牌' : '零一二三四五六'[x] + '向聽'); assert.equal(await tag(), nm(k.now)); await tap(p, `#hand [data-i="${k.best}"]`); assert.equal(await tag(), nm(k.now)); await p.locator(`#hand [data-i="${k.worst}"]`).tap(); assert.ok(k.max > k.now); assert.equal(await tag(), '退成' + nm(k.max)); await p.screenshot({ path: `${OUT}/riichi_shanten.png` });
    await go('ron'); assert.equal(await tag(), '聽牌'); await go('tenho'); assert.equal(await tag(), '湊齊了');
    ok(`幾向聽：手牌上方一直顯示（${nm(k.now)}），選牌時顯示打掉之後，退步會標「退成」`);
    /* 4 點數表 */
    await go('y_sanshoku'); await tap(p, '[data-act=ron]'); await p.waitForSelector('#modal .hog'); await p.locator('#modal .hog').tap(); assert.match(await p.locator('#modal').innerText(), /符 3 番/); await tap(p, '[data-do^="pts:"]'); const on = p.locator('.ptb button.on'); assert.equal(await on.count(), 1); assert.match(await on.innerText(), /3,900/); assert.equal(await p.locator('[data-do="ptd:0"]').getAttribute('aria-pressed'), 'true'); await sheet(p, '點數表'); await tap(p, '[data-do="ptd:1"]'); await tap(p, '[data-do="pt:1:3:30"]'); assert.match(await p.locator('.say').innerText(), /莊家・3 番 30 符[\s\S]*榮和 5,800/); await p.screenshot({ path: `${OUT}/riichi_points.png` });
    await tap(p, '.stick .pri'); await p.waitForSelector('#modal [data-do=demo]'); assert.equal(await p.locator('#modal .ln:not(.on)').count(), 0, '回到結算不重唸'); for (const size of Object.values(DEV)) { await p.setViewportSize(size); await p.evaluate(() => JutorRiichi.info('pts', 'close')); await sheet(p, '點數表 ' + size.width); await p.evaluate(() => JutorRiichi.info('yaku', 'close')); await sheet(p, '役種 ' + size.width); }
    ok('莊閒點數表：結算可直接查，標出這一手的格子；莊閒切換、點格子看說明');
    /* 1 指定下一張 */
    await p.setViewportSize(DEV.iPhone); await go('riichi'); await tap(p, '[data-act=riichi]'); await tap(p, '#hand .drawn'); await tap(p, '#hand .drawn'); await bar(p, '[data-act=menu]'); await tap(p, '[data-do="demo:t:next"]'); await sheet(p, '指定下一張'); await tap(p, '[data-do="demo:t:s5"]'); await p.waitForSelector('#sqz', { timeout: 12000 }); await p.locator('#sqz').tap(); await p.waitForSelector('[data-act=tsumo]');
    await bar(p, '[data-act=menu]'); await tap(p, '[data-do="demo:t:see"]'); await sheet(p, '看三家手牌'); await tap(p, '[data-do=close]'); assert.equal(await p.evaluate(() => localStorage.getItem('riichi_save')), null, '測試不留存檔'); assert.deepEqual(errs, []); await ctx.close();
    const q = await open(browser, DEV.iPhone); await tap(q.p, '[data-do=start]'); await bar(q.p, '[data-act=menu]'); assert.equal(await q.p.locator('[data-do^="demo:t:"]').count(), 0, '一般對局沒有測試工具'); await q.ctx.close();
    ok('測試工具：指定下一張真的摸到、看三家手牌；一般對局沒有這些按鈕，也不留存檔');
  };
  await Promise.all([screen(), ...Object.entries(DEV).map(lessons)]);
  await browser.close(); console.log(`e2e riichi tutorial passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
