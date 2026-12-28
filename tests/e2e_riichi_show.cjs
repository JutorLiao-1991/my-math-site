/* 日式麻將的聲音與演出：用真的瀏覽器點試聽清單（?demo=1），檢查配樂加速、演出畫面、跳過、設定記憶、減少動態。
   前置：在專案根目錄執行 python3 -m http.server 8123
   執行：node tests/e2e_riichi_show.cjs [截圖資料夾]（CHROME=瀏覽器路徑，可省略） */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp', URL = 'http://127.0.0.1:8123/games/riichi.html';
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const DEV = { iPhone: { width: 390, height: 664 }, 小手機: { width: 375, height: 553 }, 手機橫放: { width: 844, height: 340 }, iPad: { width: 820, height: 1106 } };
async function open(browser, size, q = '', opt = {}) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true, ...opt }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort()); await p.goto(URL + q); await p.waitForSelector(q ? '[data-do="demo:go:ron"]' : '[data-do=start]'); return { ctx, p, errs };
}
const tap = (p, sel) => p.locator(sel).first().tap(), st = (p) => p.evaluate(() => ({ ...JutorRiichi.audio.state, playing: JutorRiichi.audio.playing }));
/** 實際量配樂速度：兩次之間排了幾個十六分音符、佔多少音訊時間 */
async function tempo(p, ms = 1800) { const f = () => ({ s: JutorRiichi.audio.state.step, t: JutorRiichi.audio.state.at }); await p.waitForTimeout(400); const a = await p.evaluate(f); await p.waitForTimeout(ms); const b = await p.evaluate(f); return (b.s - a.s) / (b.t - a.t) * 15; }
/** 某一刻的演出畫面：把動畫停在第 t 秒，檢查文字都在畫面內 */
async function freeze(p, t) {
  await p.evaluate(() => JutorRiichi.pause()); await p.evaluate((x) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = x * 1000; }), t);
  return p.evaluate(() => { const W = innerWidth, H = innerHeight, bad = []; for (const e of document.querySelectorAll('#show .big b,#show .nm b,#show .nm small,#show .seal,#show .who,#show .hg')) { if (getComputedStyle(e).opacity === '0') continue; const b = e.getBoundingClientRect(); if (b.left < -1 || b.right > W + 1 || b.top < -1 || b.bottom > H + 1) bad.push(e.className + e.textContent + [b.left, b.top, b.right, b.bottom].map(Math.round)); }
    const s = document.querySelector('#show').getBoundingClientRect(), hit = [...document.querySelectorAll('#hand button,#acts button')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < s.right && b.right > s.left && b.top < s.bottom && b.bottom > s.top; }).length; return { bad, hit, text: document.querySelector('#show').innerText.replace(/\s+/g, ' ') }; });
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const sound = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone); assert.equal((await st(p)).ctx, 'none'); assert.deepEqual(errs, []);
    await tap(p, '[data-do=start]'); await p.waitForFunction(() => JutorRiichi.audio.state.ctx === 'running'); assert.equal((await st(p)).playing, true); const base = await tempo(p); assert.ok(Math.abs(base - 92) < 8, '平常 ' + base);
    await tap(p, '[data-act=menu]'); await tap(p, '[data-do="set:bgm:3"]'); await tap(p, '[data-do="set:sfx:1"]'); await p.screenshot({ path: `${OUT}/riichi_menu.png` }); await tap(p, '[data-do=close]'); await tap(p, '[data-act=snd]'); assert.equal((await st(p)).playing, false); assert.equal(await p.locator('#bSnd').innerText(), '🔇');
    await p.reload(); await p.waitForSelector('[data-do=start]'); assert.equal(await p.locator('.hsnd').innerText(), '🔇'); let s = await st(p); assert.deepEqual([s.bgm, s.sfx], [3, 1]); await tap(p, '[data-do=start]'); await p.waitForTimeout(200); assert.equal((await st(p)).playing, false, '靜音記得住');
    await tap(p, '[data-act=snd]'); await p.waitForTimeout(150); assert.equal((await st(p)).playing, true); await tap(p, '[data-act=menu]'); await tap(p, '[data-do="set:bgm:0"]'); assert.equal((await st(p)).playing, false); await tap(p, '[data-do=home]'); assert.deepEqual(errs, []); await ctx.close();
    ok(`碰到畫面前沒有音訊環境也沒有警告；開始後配樂 ${base.toFixed(0)} 拍；音量與靜音重新整理後仍記得`);
  };
  const riichi = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?demo=1'); await p.screenshot({ path: `${OUT}/riichi_demo.png` }); const got = {};
    await tap(p, '[data-do="demo:go:rival"]'); await p.waitForFunction(() => JutorRiichi.audio.state.mood === 1); await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}/riichi_mood.png` }); assert.equal(await p.locator('#board').getAttribute('data-mood'), '1'); got.別家 = await tempo(p);
    await p.evaluate(() => JutorRiichi.pause()); await p.evaluate(() => window.RiichiDemo.open()); await tap(p, '[data-do="demo:go:riichi"]'); assert.equal((await st(p)).mood, 0); await tap(p, '[data-act=riichi]'); await tap(p, '#hand .drawn'); await tap(p, '#hand .drawn'); await p.evaluate(() => JutorRiichi.pause()); assert.equal((await st(p)).mood, 2); got.自己 = await tempo(p);
    await p.evaluate(() => window.RiichiDemo.open()); await tap(p, '[data-do="demo:go:multi"]'); assert.equal((await st(p)).mood, 1); await p.waitForFunction(() => JutorRiichi.audio.state.mood === 3); got.多人 = await tempo(p);
    assert.ok(got.別家 > 108 && got.自己 > got.別家 && got.多人 > 135, JSON.stringify(got)); assert.equal(await p.evaluate(() => localStorage.getItem('riichi_save')), null, '試聽不會留下存檔'); assert.deepEqual(errs, []); await ctx.close();
    ok(`真的瀏覽器量到的速度：${Object.entries(got).map(([k, v]) => `${k}立直 ${v.toFixed(0)}`).join('、')} 拍`);
  };
  const shows = async ([name, size]) => {
    const { p, errs, ctx } = await open(browser, size, '?demo=1'), seen = [];
    for (const [k, act, t, re] of [['ron', 'ron', 1.2, /榮和 .*你.*放銃/], ['tsumo', 'tsumo', 1.4, /自摸 .*你/], ['kokushi', 'ron', 5, /國 ?士 ?無 ?雙.*十三孤星.*役滿/], ['x2', 'ron', 7, /大 ?三 ?元.*字 ?一 ?色.*二倍役滿/], ['x3', 'tsumo', 9, /四 ?暗 ?刻.*三倍役滿/]]) {
      await tap(p, `[data-do="demo:go:${k}"]`); await tap(p, `[data-act=${act}]`); const r = await freeze(p, t); assert.deepEqual(r.bad, [], name + k); assert.match(r.text, re); assert.equal(r.hit === 0, !/^(kokushi|x)/.test(k), name + k + ' 一般和牌不可以蓋住手牌與按鈕');
      assert.equal((await st(p)).duck, 0, '演出時配樂讓開'); await p.screenshot({ path: `${OUT}/riichi_show_${k}_${name}.png` }); await p.waitForTimeout(460); await p.locator('#show').tap({ position: { x: 30, y: 30 } }); await p.waitForSelector('#modal .hog'); assert.equal(await p.locator('#show').isVisible(), false, '點一下跳過');
      const s = await st(p); assert.deepEqual([s.mood, s.duck], [0, .5]); await tap(p, '[data-do=demo]'); await p.waitForSelector('[data-do="demo:go:ron"]'); seen.push(k);
    }
    assert.deepEqual(errs, []); await ctx.close(); ok(`${name}：${seen.length} 種和牌演出文字都在畫面內，榮和與自摸不蓋手牌，點一下可跳過`);
  };
  const timing = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?demo=1'); await tap(p, '[data-do="demo:go:lose"]'); await p.waitForSelector('#show.ron'); const t0 = Date.now(); await p.waitForSelector('#modal .hog'); assert.ok(Date.now() - t0 > 1300 && Date.now() - t0 < 3500); assert.match(await p.locator('#modal .hog').innerText(), /放銃/);
    await tap(p, '[data-do=next]'); await p.waitForSelector('#hand button'); const s = await st(p); assert.deepEqual([s.mood, s.duck, s.playing], [0, 1, true], '下一局回到正常速度與音量');
    await p.evaluate(() => window.RiichiDemo.open()); await tap(p, '[data-do="demo:go:draw"]'); await p.waitForSelector('#show.draw'); await p.screenshot({ path: `${OUT}/riichi_show_draw.png` }); await p.waitForSelector('#modal .hog'); assert.deepEqual(errs, []); await ctx.close();
    const c = await open(browser, DEV.iPhone, '?demo=1', { reducedMotion: 'reduce' }); await tap(c.p, '[data-do="demo:go:x2"]'); await tap(c.p, '[data-act=ron]'); assert.ok(await c.p.evaluate(() => document.querySelector('#show').classList.contains('calm') && [...document.querySelectorAll('#show .fl,#show .bl')].every((e) => getComputedStyle(e).display === 'none') && !document.querySelector('#app').getAnimations().length)); assert.deepEqual(c.errs, []); await c.ctx.close();
    ok('演出結束自動進結算、下一局恢復；流局有演出；減少動態時不閃不震');
  };
  await Promise.all([sound(), riichi(), timing(), ...Object.entries(DEV).map(shows)]);
  await browser.close(); console.log(`e2e riichi show passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
