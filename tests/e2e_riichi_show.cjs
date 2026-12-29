/* 日式麻將的聲音與演出：用真的瀏覽器點測試模式（?test=1），檢查配樂加速、和牌演出、立直後拇指秀牌、番名逐條播報、跳過、設定記憶、減少動態。
   前置：在專案根目錄執行 python3 -m http.server 8123
   執行：node tests/e2e_riichi_show.cjs [截圖資料夾]（CHROME=瀏覽器路徑、ONLY=只跑哪幾段，都可省略） */
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp', URL = 'http://127.0.0.1:8123/games/riichi.html';
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const DEV = { iPhone: { width: 390, height: 664 }, 小手機: { width: 375, height: 553 }, 手機橫放: { width: 844, height: 340 }, iPad: { width: 820, height: 1106 } };
/* 假的日文語音：記下唸了什麼，每句 0.12 秒 */
const SPEECH = () => { window.rows = []; const log = window.said = [], sy = { speaking: false, pending: false, getVoices: () => [{ lang: 'ja-JP', name: 'test' }], speak(u) { if (u.volume === 0) return; log.push(u.text); window.rows.push(document.querySelectorAll('#modal .ln.on').length); sy.speaking = true; sy.t = setTimeout(() => { sy.speaking = false; u.onend && u.onend(); }, 120); }, cancel() { clearTimeout(sy.t); sy.speaking = false; log.push('✕'); }, addEventListener() { } }; Object.defineProperty(window, 'speechSynthesis', { value: sy }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; };
async function open(browser, size, q = '', opt = {}) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true, ...opt }), p = await ctx.newPage(), errs = [];
  await p.addInitScript(SPEECH);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort()); await p.goto(URL + q); await p.waitForSelector(q ? '[data-do^="demo:tab"]' : '[data-do=start]'); if (q) await p.locator('[data-do="demo:tab:fl"]').tap();   /* 要真的碰過畫面才會有聲音 */ return { ctx, p, errs };
}
const tap = (p, sel) => p.locator(sel).first().tap(), go = (p, id) => p.evaluate((x) => RiichiDemo.act('go:' + x), id), st = (p) => p.evaluate(() => ({ ...JutorRiichi.audio.state, playing: JutorRiichi.audio.playing }));
/** 實際量配樂速度：兩次之間排了幾個十六分音符、佔多少音訊時間 */
async function tempo(p, ms = 1800) { const f = () => ({ s: JutorRiichi.audio.state.count, t: JutorRiichi.audio.state.at }); await p.waitForTimeout(400); const a = await p.evaluate(f); await p.waitForTimeout(ms); const b = await p.evaluate(f); return (b.s - a.s) / (b.t - a.t) * 15; }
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
    await tap(p, '[data-do=start]'); await p.waitForFunction(() => JutorRiichi.audio.state.ctx === 'running'); assert.equal((await st(p)).playing, true); const base = await tempo(p); assert.ok(Math.abs(base - 112) < 9, '平常 ' + base);
    await tap(p, '[data-act=menu]'); await tap(p, '[data-do="set:bgm:3"]'); await tap(p, '[data-do="set:sfx:1"]'); await p.screenshot({ path: `${OUT}/riichi_menu.png` }); await tap(p, '[data-do=close]'); await tap(p, '[data-act=snd]'); assert.equal((await st(p)).playing, false); assert.equal(await p.locator('#bSnd').innerText(), '🔇');
    await p.reload(); await p.waitForSelector('[data-do=start]'); assert.equal(await p.locator('.hsnd').innerText(), '🔇'); let s = await st(p); assert.deepEqual([s.bgm, s.sfx], [3, 1]); await tap(p, '[data-do=start]'); await p.waitForTimeout(200); assert.equal((await st(p)).playing, false, '靜音記得住');
    await tap(p, '[data-act=snd]'); await p.waitForTimeout(150); assert.equal((await st(p)).playing, true); await tap(p, '[data-act=menu]'); await tap(p, '[data-do="set:bgm:0"]'); assert.equal((await st(p)).playing, false); await tap(p, '[data-do=home]'); assert.deepEqual(errs, []); await ctx.close();
    ok(`碰到畫面前沒有音訊環境也沒有警告；開始後配樂 ${base.toFixed(0)} 拍；音量與靜音重新整理後仍記得`);
  };
  const riichi = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'); await p.screenshot({ path: `${OUT}/riichi_demo.png` }); const got = {};
    await go(p, 'rival'); await p.waitForFunction(() => JutorRiichi.audio.state.mood === 1); await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}/riichi_mood.png` }); assert.equal(await p.locator('#board').getAttribute('data-mood'), '1'); got.別家 = await tempo(p);
    await p.evaluate(() => JutorRiichi.pause()); await go(p, 'riichi'); assert.equal((await st(p)).mood, 0); await tap(p, '[data-act=riichi]'); await tap(p, '#hand .drawn'); await tap(p, '#hand .drawn'); await p.evaluate(() => JutorRiichi.pause()); assert.equal((await st(p)).mood, 2); got.自己 = await tempo(p);
    await go(p, 'multi'); assert.equal((await st(p)).mood, 1); await p.waitForFunction(() => JutorRiichi.audio.state.mood === 3); got.多人 = await tempo(p);
    assert.ok(got.別家 > 130 && got.自己 > got.別家 && got.多人 > 160, JSON.stringify(got)); assert.equal(await p.evaluate(() => localStorage.getItem('riichi_save')), null, '試聽不會留下存檔'); assert.deepEqual(errs, []); await ctx.close();
    ok(`真的瀏覽器量到的速度：${Object.entries(got).map(([k, v]) => `${k}立直 ${v.toFixed(0)}`).join('、')} 拍`);
  };
  const shows = async ([name, size]) => {
    const { p, errs, ctx } = await open(browser, size, '?test=1'), seen = [];
    for (const [k, act, t, re] of [['ron', 'ron', 1.2, /榮和 .*你.*放銃/], ['tsumo', 'tsumo', 1.4, /自摸 .*你/], ['kokushi', 'ron', 5, /國 ?士 ?無 ?雙.*十三孤星.*役滿/], ['x2', 'ron', 7, /大 ?三 ?元.*字 ?一 ?色.*雙倍役滿/], ['x3', 'tsumo', 9, /四 ?暗 ?刻.*三倍役滿/], ['x6', 'tsumo', 12, /天 ?和.*四 ?暗 ?刻 ?單 ?騎.*大 ?四 ?喜.*字 ?一 ?色.*六倍役滿/]]) {
      await go(p, k); await tap(p, `[data-act=${act}]`); const r = await freeze(p, t); assert.deepEqual(r.bad, [], name + k); assert.match(r.text, re); if (/^x/.test(k)) assert.deepEqual(await p.evaluate(() => { const b = [...document.querySelectorAll('#show .nm b')].map((e) => [e.textContent, e.getBoundingClientRect()]); return b.flatMap(([m, x], i) => b.slice(i + 1).filter(([, y]) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 3 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3).map(([q]) => m + '壓到' + q)); }), [], name + k + ' 役名重疊'); assert.equal(r.hit === 0, !/^(kokushi|x)/.test(k), name + k + ' 一般和牌不可以蓋住手牌與按鈕');
      assert.equal((await st(p)).duck, 0, '演出時配樂讓開'); await p.screenshot({ path: `${OUT}/riichi_show_${k}_${name}.png` }); await p.waitForTimeout(460); await p.locator('#show').tap({ position: { x: 30, y: 30 } }); await p.waitForSelector('#modal .hog'); assert.equal(await p.locator('#show').isVisible(), false, '點一下跳過');
      const s = await st(p); assert.deepEqual([s.mood, s.duck], [0, .5]); await tap(p, '[data-do=demo]'); await p.waitForSelector('[data-do^="demo:tab"]'); seen.push(k);
    }
    assert.deepEqual(errs, []); await ctx.close(); ok(`${name}：${seen.length} 種和牌演出文字都在畫面內，榮和與自摸不蓋手牌，點一下可跳過`);
  };
  const timing = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'); await go(p, 'lose'); await p.waitForSelector('#show.ron'); const t0 = Date.now(); await p.waitForSelector('#modal .hog'); assert.ok(Date.now() - t0 > 1300 && Date.now() - t0 < 3500); assert.match(await p.locator('#modal .hog').innerText(), /放銃/);
    await tap(p, '[data-do=next]'); await p.waitForSelector('#hand button'); const s = await st(p); assert.deepEqual([s.mood, s.duck, s.playing], [0, 1, true], '下一局回到正常速度與音量');
    await go(p, 'draw'); await p.waitForSelector('#show.draw'); await p.screenshot({ path: `${OUT}/riichi_show_draw.png` }); await p.waitForSelector('#modal .hog'); assert.deepEqual(errs, []); await ctx.close();
    const c = await open(browser, DEV.iPhone, '?test=1', { reducedMotion: 'reduce' }); await go(c.p, 'x2'); await tap(c.p, '[data-act=ron]'); assert.ok(await c.p.evaluate(() => document.querySelector('#show').classList.contains('calm') && [...document.querySelectorAll('#show .fl,#show .bl')].every((e) => getComputedStyle(e).display === 'none') && !document.querySelector('#app').getAnimations().length)); assert.deepEqual(c.errs, []); await c.ctx.close();
    ok('演出結束自動進結算、下一局恢復；流局有演出；減少動態時不閃不震');
  };
  /* 立直後摸牌：秀完之前哪裡都看不到是什麼牌；點一下直接看；關掉就不秀 */
  const peek = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'), hidden = () => p.evaluate(() => ({ drawn: document.querySelector('#hand .drawn').outerHTML, tile: document.querySelector('#sqz .fc').innerHTML, tag: document.querySelector('#hint').innerText, act: document.querySelectorAll('#acts .win').length, clip: getComputedStyle(document.querySelector('#sqz .fc')).clipPath }));
    await go(p, 'mangan'); await p.waitForSelector('#sqz'); const a = await hidden(); assert.equal(a.act, 0, '秀完前不出現自摸按鈕'); assert.match(a.tag, /聽牌/); assert.doesNotMatch(a.tag, /湊齊/); assert.ok(a.tile.length > 50 && !a.drawn.includes(a.tile) && !/八索/.test(a.drawn), '剛摸的那張蓋著'); assert.match(a.clip, /inset/);
    await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}/riichi_squeeze.png` }); const t0 = Date.now(); await p.locator('#sqz').tap({ position: { x: 20, y: 400 } }); assert.ok(await p.evaluate(() => document.querySelector('#sqz').classList.contains('open')), '點一下直接看'); await p.locator('#sqz').tap({ position: { x: 20, y: 400 } }); assert.equal(await p.locator('#sqz').count(), 0); assert.ok(Date.now() - t0 < 700, '再點一下往下走'); assert.equal(await p.locator('[data-act=tsumo]').count(), 1);
    await go(p, 'mangan'); const t1 = Date.now(); await p.waitForSelector('[data-act=tsumo]'); const auto = Date.now() - t1; assert.ok(auto > 1500 && auto < 4500, '不點也會自己走完 ' + auto);
    await tap(p, '[data-act=menu]'); await tap(p, '[data-do^="set:peek:"][aria-pressed=false]'); await tap(p, '[data-do=close]'); await go(p, 'mangan'); await p.waitForTimeout(150); assert.equal(await p.locator('#sqz').count(), 0); assert.equal(await p.locator('[data-act=tsumo]').count(), 1); assert.deepEqual(errs, []); await ctx.close();
    const c = await open(browser, DEV.iPhone, '?test=1', { reducedMotion: 'reduce' }); await go(c.p, 'mangan'); await c.p.waitForSelector('#sqz'); assert.equal(await c.p.locator('#sqz .th').isVisible(), false); await c.p.waitForSelector('[data-act=tsumo]'); assert.deepEqual(c.errs, []); await c.ctx.close();
    ok(`立直後拇指秀牌：秀完前不透露，點一下直接看、再點往下走，不點 ${(auto / 1000).toFixed(1)} 秒走完；選單可關，減少動態時不用拇指`);
  };
  /* 播報：吃碰槓立直和牌各喊一聲；結算逐條列番名，邊列邊唸，點一下全部列完；役滿役名在演出時唸，不重複 */
  const voice = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'), said = () => p.evaluate(() => window.said.filter((x) => x !== '✕')), clear = () => p.evaluate(() => { window.said.length = 0; });
    for (const [k, sel, w] of [['chi', '[data-act="call:chi"]', 'チー'], ['pon', '[data-act="call:pon"]', 'ポン'], ['kan', '[data-act="call:kan"]', 'カン'], ['ron', '[data-act=ron]', 'ロン'], ['tsumo', '[data-act=tsumo]', 'ツモ']]) { await go(p, k); await clear(); await tap(p, sel); if (await p.locator('[data-act="pick:0"]').count()) await tap(p, '[data-act="pick:0"]'); await p.waitForFunction((x) => window.said.includes(x), w, { timeout: 3000 }); }
    await go(p, 'riichi'); await clear(); await tap(p, '[data-act=riichi]'); await tap(p, '#hand .drawn'); await tap(p, '#hand .drawn'); await p.waitForFunction(() => window.said.includes('リーチ'));
    await go(p, 'ron'); await clear(); await tap(p, '[data-act=ron]'); await p.waitForFunction(() => window.said.some((x) => /点/.test(x))); assert.deepEqual(await p.evaluate(() => window.rows.slice(-3)), [1, 2, 3], '番名一條一條出現，出現一條唸一條');
    const w = await said(); assert.deepEqual(w.slice(0, 3).map((x) => x.trim()), ['ロン', 'ピンフ', 'タンヤオ']); assert.match(w.at(-1), /サンジュップ リャンハン、2000点/); assert.match(await p.locator('#modal').innerText(), /平和\s*ピンフ\s*1 番/);
    await go(p, 'haneman'); await p.waitForSelector('#sqz'); await p.locator('#sqz').tap(); await tap(p, '[data-act=tsumo]'); await p.waitForSelector('#modal .hog'); await p.locator('#modal .hog').tap(); assert.equal(await p.locator('#modal .ln:not(.on)').count(), 0, '點一下全部列完'); await clear(); await p.waitForTimeout(500); assert.deepEqual(await said(), [], '列完就不再唸'); 
    await go(p, 'x2'); await clear(); await tap(p, '[data-act=ron]'); await p.waitForSelector('#modal .hog', { timeout: 20000 }); await p.waitForFunction(() => window.said.some((x) => /点/.test(x)), null, { timeout: 5000 }); const y = await said(); for (const x of ['ダイサンゲン', 'ツーイーソー']) assert.equal(y.filter((q) => q === x).length, 1, x + ' 唸一次 ' + y); assert.ok(y.indexOf('ロン') < y.indexOf('ダイサンゲン')); assert.match(y.at(-1), /ダブルヤクマン、64000点/);
    /* 六倍：倍數唸得出來，結算寫六倍役滿，單騎與大四喜各標雙倍 */
    await go(p, 'x6'); await clear(); await tap(p, '[data-act=tsumo]'); await p.waitForFunction(() => window.said.includes('ロクバイヤクマン'), null, { timeout: 20000 }); await p.waitForSelector('#modal .hog', { timeout: 9000 }); const six = await p.locator('#modal').innerText(); assert.match(six, /六倍役滿[\s\S]*288,000 點/); assert.equal((six.match(/雙倍役滿/g) || []).length, 2); await p.waitForFunction(() => window.said.some((x) => /288000点/.test(x)));
    await go(p, 'ron'); await tap(p, '[data-act=menu]'); await tap(p, '[data-do^="set:voice:"][aria-pressed=false]'); await tap(p, '[data-do=close]'); await clear(); await tap(p, '[data-act=ron]'); await p.waitForFunction(() => document.querySelectorAll('#modal .ln').length && !document.querySelectorAll('#modal .ln:not(.on)').length); assert.deepEqual(await said(), [], '關掉就不唸，番名照樣列出'); assert.deepEqual(errs, []); await ctx.close();
    ok('日文播報：吃、碰、槓、立直、榮和、自摸各喊一聲；結算邊列番名邊唸，可點一下列完；役滿役名在演出時唸一次；可關閉');
  };
  const parts = { sound, riichi, timing, peek, voice, ...Object.fromEntries(Object.entries(DEV).map((d) => [d[0], () => shows(d)])) }, only = (process.env.ONLY || Object.keys(parts).join()).split(',');
  await Promise.all(only.map((k) => parts[k]()));
  await browser.close(); console.log(`e2e riichi show passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
