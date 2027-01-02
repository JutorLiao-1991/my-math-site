/* 日式麻將的聲音與演出：用真的瀏覽器以 GM 身分點測試模式（?test=1），檢查配樂加速、和牌演出、立直後拇指秀牌、番名逐條播報、跳過、設定記憶、減少動態。
   前置：在專案根目錄執行 python3 -m http.server 8123
   執行：node tests/e2e_riichi_show.cjs [截圖資料夾]（CHROME=瀏覽器路徑、ONLY=只跑哪幾段，都可省略） */
const assert = require('node:assert/strict');
const { chromium } = require('./pw_app.cjs'), { fake, bar } = require('./riichi_page.cjs');
const OUT = process.argv[2] || '/tmp', URL = 'http://127.0.0.1:8123/games/riichi.html';
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const DEV = { iPhone: { width: 390, height: 664 }, 小手機: { width: 375, height: 553 }, 手機橫放: { width: 844, height: 340 }, iPad: { width: 820, height: 1106 } };
/* 記下真的播出去的錄音：代號，以及那一刻結算已經列出幾條 */
const HEAR = () => { window.said = []; window.when = []; window.rows = []; window.sync = []; const V = JutorRiichi.voice, play = V.play; V.play = (k, o) => { const done = play(k, o), nm = document.querySelectorAll('#show .nm i:first-child'), n = window.sync.length; if (/^yakuman-(?!intro|laugh)/.test(k) && nm[n]) { const a = nm[n].getAnimations()[0]; window.sync.push(Math.round(a.currentTime - a.effect.getTiming().delay)); } if (done) { window.said.push(k); window.when.push(Date.now()); window.rows.push(document.querySelectorAll('#modal .ln.on').length); } return done; }; };
const loaded = (p) => p.waitForFunction(() => { const s = JutorRiichi.voice.state; return s.ready === s.all; }, null, { timeout: 15000 });
async function open(browser, size, q = '', opt = {}, broken = null) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true, ...opt }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await fake(ctx, !!q); if (broken) await ctx.route((u) => broken(u.href), (r) => r.abort()); await p.goto(URL + q); await p.waitForSelector(q ? '[data-do^="demo:tab"]' : '[data-do=start]'); await p.evaluate(HEAR); if (q) { await p.locator('[data-do="demo:tab:fl"]').tap(); if (!broken) await loaded(p); else await p.waitForTimeout(1500); }   /* 要真的碰過畫面才會有聲音 */ return { ctx, p, errs };
}
const tap = (p, sel) => p.locator(sel).first().tap(), go = (p, id) => p.evaluate((x) => RiichiDemo.act('go:' + x), id), st = (p) => p.evaluate(() => ({ ...JutorRiichi.audio.state, playing: JutorRiichi.audio.playing }));
/** 實際量配樂速度：兩次之間排了幾個十六分音符、佔多少音訊時間 */
async function tempo(p, ms = 1800) { const f = () => ({ s: JutorRiichi.audio.state.count, t: JutorRiichi.audio.state.at }); await p.waitForTimeout(400); const a = await p.evaluate(f); await p.waitForTimeout(ms); const b = await p.evaluate(f); return (b.s - a.s) / (b.t - a.t) * 15; }
/** 某一刻的演出畫面：把動畫停在第 t 秒，檢查文字都在畫面內。hit＝蓋到幾顆手牌與按鈕（橫屏的「不鳴牌」開關疊在牌桌左下角，演出時不需要按，不算） */
async function freeze(p, t) {
  await p.evaluate(() => JutorRiichi.pause()); await p.evaluate((x) => document.getAnimations().forEach((a) => { a.pause(); a.currentTime = x * 1000; }), t);
  return p.evaluate(() => { const W = innerWidth, H = innerHeight, bad = []; for (const e of document.querySelectorAll('#show .big b,#show .nm b,#show .nm small,#show .seal,#show .who,#show .hg,#show .sk')) { if (getComputedStyle(e).opacity === '0') continue; const b = e.getBoundingClientRect(); if (b.left < -1 || b.right > W + 1 || b.top < -1 || b.bottom > H + 1) bad.push(e.className + e.textContent + [b.left, b.top, b.right, b.bottom].map(Math.round)); }
    const s = document.querySelector('#show').getBoundingClientRect(), hit = [...document.querySelectorAll(JutorRiichiLand.on() ? '#hand button,#acts > button' : '#hand button,#acts button')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < s.right && b.right > s.left && b.top < s.bottom && b.bottom > s.top; }).length; return { bad, hit, text: document.querySelector('#show').innerText.replace(/\s+/g, ' ') }; });
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const sound = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone); assert.equal((await st(p)).ctx, 'none'); assert.deepEqual(errs, []);
    await tap(p, '[data-do=start]'); await p.waitForFunction(() => window.said[0] === 'start', null, { timeout: 2000 }); assert.equal((await st(p)).playing, false, '開場音效先播，配樂等它'); await p.waitForFunction(() => JutorRiichi.audio.state.ctx === 'running' && JutorRiichi.audio.playing, null, { timeout: 3000 }); assert.equal(await p.evaluate(() => window.said.filter((k) => k === 'start').length), 1); const base = await tempo(p); assert.ok(Math.abs(base - 112) < 9, '平常 ' + base);
    await bar(p, '[data-act=menu]'); await tap(p, '[data-do="set:bgm:3"]'); await tap(p, '[data-do="set:sfx:1"]'); await tap(p, '[data-do="set:voice:1"]'); await p.screenshot({ path: `${OUT}/riichi_menu.png` }); await tap(p, '[data-do=close]'); await bar(p, '[data-act=snd]'); assert.equal((await st(p)).playing, false); assert.equal(await p.locator('#bSnd').innerText(), '🔇');
    await p.reload(); await p.waitForSelector('[data-do=start]'); assert.equal(await p.locator('.hsnd').innerText(), '🔇'); let s = await st(p); assert.deepEqual([s.bgm, s.sfx], [3, 1]); assert.equal(await p.evaluate(() => JutorRiichi.voice.state.vol), 1, '播報音量分開記'); await tap(p, '[data-do=start]'); await p.waitForTimeout(200); assert.equal((await st(p)).playing, false, '靜音記得住'); assert.equal(await p.evaluate(() => JutorRiichi.voice.playing), '', '靜音時沒有開場音效');
    await bar(p, '[data-act=snd]'); await p.waitForTimeout(150); assert.equal((await st(p)).playing, true); await bar(p, '[data-act=menu]'); await tap(p, '[data-do="set:bgm:0"]'); assert.equal((await st(p)).playing, false); await tap(p, '[data-do=home]'); assert.deepEqual(errs, []); await ctx.close();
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
      await go(p, k); await tap(p, `[data-act=${act}]`); await p.waitForSelector('#show :is(.big,.nm)'); const r = await freeze(p, await p.evaluate((x) => { const e = [...document.querySelectorAll('#show .seal')].at(-1); return e ? parseFloat(getComputedStyle(e).animationDelay) + 1.2 : x; }, t)); assert.deepEqual(r.bad, [], name + k); assert.match(r.text, re); if (/^x/.test(k)) assert.deepEqual(await p.evaluate(() => { const b = [...document.querySelectorAll('#show .nm b')].map((e) => [e.textContent, e.getBoundingClientRect()]); return b.flatMap(([m, x], i) => b.slice(i + 1).filter(([, y]) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 3 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3).map(([q]) => m + '壓到' + q)); }), [], name + k + ' 役名重疊'); assert.equal(r.hit === 0, !/^(kokushi|x)/.test(k), name + k + ' 一般和牌不可以蓋住手牌與按鈕');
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
    await bar(p, '[data-act=menu]'); await tap(p, '[data-do^="set:peek:"][aria-pressed=false]'); await tap(p, '[data-do=close]'); await go(p, 'mangan'); await p.waitForTimeout(150); assert.equal(await p.locator('#sqz').count(), 0); assert.equal(await p.locator('[data-act=tsumo]').count(), 1); assert.deepEqual(errs, []); await ctx.close();
    const c = await open(browser, DEV.iPhone, '?test=1', { reducedMotion: 'reduce' }); await go(c.p, 'mangan'); await c.p.waitForSelector('#sqz'); assert.equal(await c.p.locator('#sqz .th').isVisible(), false); await c.p.waitForSelector('[data-act=tsumo]'); assert.deepEqual(c.errs, []); await c.ctx.close();
    ok(`立直後拇指秀牌：秀完前不透露，點一下直接看、再點往下走，不點 ${(auto / 1000).toFixed(1)} 秒走完；選單可關，減少動態時不用拇指`);
  };
  /* 播報：吃碰槓立直和牌各喊一聲；結算逐條列番名，邊列邊播，點一下全部列完；役滿役名在演出時播，不重複 */
  const voice = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'), said = () => p.evaluate(() => window.said.slice()), clear = () => p.evaluate(() => { window.said.length = window.rows.length = 0; }), heard = (k, ms = 6000) => p.waitForFunction((x) => window.said.includes(x), k, { timeout: ms }), all = () => p.waitForFunction(() => document.querySelectorAll('#modal .ln').length && !document.querySelectorAll('#modal .ln:not(.on)').length, null, { timeout: 20000 });
    for (const [k, sel, w] of [['chi', '[data-act="call:chi"]', 'act-chi'], ['pon', '[data-act="call:pon"]', 'act-pon'], ['kan', '[data-act="call:kan"]', 'act-kan'], ['ron', '[data-act=ron]', 'act-ron'], ['tsumo', '[data-act=tsumo]', 'act-tsumo']]) { await go(p, k); await clear(); await tap(p, sel); if (await p.locator('[data-act="pick:0"]').count()) await tap(p, '[data-act="pick:0"]'); await heard(w); }
    await go(p, 'riichi'); await clear(); await tap(p, '[data-act=riichi]'); await tap(p, '#hand .drawn'); await tap(p, '#hand .drawn'); await heard('act-riichi');
    /* 不到滿貫：役名逐條播，番數、點數不念 */
    await go(p, 'ron'); await clear(); await tap(p, '[data-act=ron]'); await all(); await p.waitForTimeout(300); assert.deepEqual(await said(), ['act-ron', 'yaku-pinfu', 'yaku-tanyao']); assert.deepEqual(await p.evaluate(() => window.rows.slice(1)), [1, 2], '番名一條一條出現，出現一條播一條'); assert.match(await p.locator('#modal').innerText(), /平和\s*ピンフ\s*1 番/);
    assert.deepEqual(errs, []); await ctx.close(); ok('真人播報：吃、碰、槓、立直、榮和、自摸各喊一聲；結算出現一條播一條，不到滿貫不念番數');
  };
  /* 一發、寶牌類、級距的順序；赤寶牌紅字；流局念聽牌與不聽 */
  const order = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'), said = () => p.evaluate(() => window.said.slice()), clear = () => p.evaluate(() => { window.said.length = 0; }), all = () => p.waitForFunction(() => document.querySelectorAll('#modal .ln').length && !document.querySelectorAll('#modal .ln:not(.on)').length, null, { timeout: 30000 });
    await p.evaluate(() => { const J = 'm159p159s1z123456'; JutorRiichi.demo(RiichiStage.deal({ h: ['m234067p23488s67', J, J, J], d: ['z7', 's8'], dora: ['p7'], ura: ['s7'], aka: { m: 1, p: 1, s: 1 } })); });
    await tap(p, '[data-act=riichi]'); await tap(p, '#hand .drawn'); await tap(p, '#hand .drawn'); await p.evaluate(() => JutorRiichi.play({ seat: 1, t: 'discard', p: 's8_' })); await p.waitForSelector('[data-act=ron]', { timeout: 8000 }); await clear(); await tap(p, '[data-act=ron]'); await p.waitForSelector('#modal .hog', { timeout: 9000 }); await all(); await p.waitForTimeout(200);
    const s = await said(), y = await p.evaluate(() => JutorRiichi.G.result.winners[0]), clip = await p.evaluate(() => JutorRiichi.G.result.winners[0].yaku.map(RiichiVoice.clip)); assert.deepEqual(s, ['act-ron', 'act-ippatsu', ...clip, await p.evaluate(() => RiichiVoice.limitClip(JutorRiichi.G.result.winners[0]))]); assert.deepEqual(clip.slice(-3), ['dora', 'aka-dora', 'ura-dora'], '寶牌、赤寶牌、裏寶牌排在役名後 ' + clip); assert.ok(y.limit);
    const t = await p.locator('#modal').innerText(); assert.match(t, /赤寶牌\s*アカドラ\s*1 張\s*1 番/); assert.notEqual(await p.evaluate(() => getComputedStyle(document.querySelector('.yk .aka td')).color), await p.evaluate(() => getComputedStyle(document.querySelector('.yk tr:not(.aka) td')).color), '赤寶牌紅字'); await p.screenshot({ path: `${OUT}/riichi_result_voice.png` });
    await go(p, 'draw'); await clear(); await p.waitForSelector('#modal .hog', { timeout: 15000 }); await all(); await p.waitForTimeout(200); const d = await said(), n = await p.evaluate(() => JutorRiichi.G.result.tenpai.filter(Boolean).length); assert.deepEqual(d, ['ryuukyoku', ...(n ? ['tenpai'] : []), ...(n < 4 ? ['noten'] : [])]);
    /* 開局播開場音效；單句壞掉時安靜跳過，結算照樣列完 */
    await tap(p, '[data-do=demo]'); await tap(p, '[data-do=home]'); await clear(); await tap(p, '[data-do=start]'); await p.waitForFunction(() => window.said.length); assert.equal((await said())[0], 'start', '開局播開場音效'); await bar(p, '[data-act=menu]'); await tap(p, '[data-do=home]'); await p.evaluate(() => JutorRiichi.voice.volume(0)); await clear(); await tap(p, '[data-do=start]'); await p.waitForTimeout(700); assert.deepEqual(await said(), [], '播報關掉就沒有開場音效'); assert.equal((await st(p)).playing, true, '沒有開場音效時配樂直接開始'); assert.deepEqual(errs, []); await ctx.close();
    const c = await open(browser, DEV.iPhone, '?test=1', {}, (u) => /yaku-pinfu/.test(u)); await go(c.p, 'ron'); await tap(c.p, '[data-act=ron]'); await c.p.waitForFunction(() => document.querySelectorAll('#modal .ln').length && !document.querySelectorAll('#modal .ln:not(.on)').length, null, { timeout: 9000 }); assert.deepEqual(await c.p.evaluate(() => window.said), ['act-ron', 'yaku-tanyao'], '缺一句也不卡住'); await c.ctx.close();
    ok(`播報順序：榮和、一發 → 役名 → 寶牌、赤寶牌、裏寶牌 → ${y.limit}；番數與張數只顯示；流局念聽牌與不聽；少一句也不卡住`);
  };
  /* 役滿：役名與演出同步、只播一次；跳過演出就不重播役名；點一下全部列完；可關閉 */
  const big = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'), said = () => p.evaluate(() => window.said.slice()), clear = () => p.evaluate(() => { window.said.length = 0; }), all = () => p.waitForFunction(() => document.querySelectorAll('#modal .ln').length && !document.querySelectorAll('#modal .ln:not(.on)').length, null, { timeout: 9000 });
    await p.evaluate(() => { JutorRiichi.voice.intro = () => ''; });   /* 這一段先不讓開頭台詞出現，另外在 intro 測 */
    await go(p, 'x2'); await clear(); await tap(p, '[data-act=ron]'); await p.waitForFunction(() => window.said.includes('yakuman-daisangen')); const t0 = Date.now();
    await p.waitForFunction(() => window.said.includes('yakuman-tsuuiisou'), null, { timeout: 12000 }); assert.ok(Date.now() - t0 > 1500, '等大三元喊完才換下一個'); await p.waitForFunction(() => window.said.includes('double-yakuman'), null, { timeout: 12000 }); await p.waitForSelector('#modal .hog', { timeout: 9000 }); await all(); await p.waitForTimeout(300); assert.deepEqual(await said(), ['act-ron', 'yakuman-daisangen', 'yakuman-tsuuiisou', 'yakuman-laugh-1', 'double-yakuman'], '雙倍以上固定播較長的笑聲；結算不重播'); const off = await p.evaluate(() => window.sync); assert.equal(off.length, 2); off.forEach((x) => assert.ok(Math.abs(x) < 120, '役名砸下來和播報要同時，差了 ' + off + ' 毫秒'));
    /* 一倍：役名 → 隨機一段笑聲 → 役滿；三段都要能播到。笑到一半點一下，笑聲跟著停 */
    for (const n of [0, 1, 2]) { await p.evaluate((x) => { Math.random = () => (x + .5) / 3; }, n); await go(p, 'daisangen'); await clear(); await tap(p, '[data-act=ron]'); await p.waitForFunction(() => window.said.length === 3, null, { timeout: 12000 }); const L = `yakuman-laugh-${n + 1}`; assert.deepEqual(await said(), ['act-ron', 'yakuman-daisangen', L]);
      if (n) { await p.waitForFunction(() => window.said.length === 4, null, { timeout: 6000 }); assert.equal((await said())[3], 'yakuman'); continue; }
      assert.equal(await p.evaluate(() => JutorRiichi.voice.playing), L); await p.locator('#show').tap({ position: { x: 30, y: 30 } }); await p.waitForSelector('#modal .hog'); assert.notEqual(await p.evaluate(() => JutorRiichi.voice.playing), L, '跳過時笑聲跟著停'); await all(); await p.waitForTimeout(300); assert.deepEqual(await said(), ['act-ron', 'yakuman-daisangen', L, 'yakuman']); }
    await go(p, 'x6'); await clear(); await tap(p, '[data-act=tsumo]'); await p.waitForFunction(() => window.said.includes('yakuman-tenhou')); await p.waitForTimeout(300); await p.locator('#show').tap({ position: { x: 30, y: 30 } }); await p.waitForSelector('#modal .hog'); const six = await p.locator('#modal').innerText(); assert.match(six, /六倍役滿[\s\S]*288,000 點/); assert.equal((six.match(/雙倍役滿/g) || []).length, 2); await all(); await p.waitForTimeout(300); assert.deepEqual(await said(), ['act-tsumo', 'yakuman-tenhou', 'sextuple-yakuman'], '跳過演出：役名不重播，只播六倍役滿');
    await go(p, 'haneman'); await p.waitForSelector('#sqz'); await p.locator('#sqz').tap(); await tap(p, '[data-act=tsumo]'); await p.waitForSelector('#modal .hog'); await p.locator('#modal .hog').tap(); assert.equal(await p.locator('#modal .ln:not(.on)').count(), 0, '點一下全部列完'); await clear(); await p.waitForTimeout(500); assert.deepEqual(await said(), [], '列完就不再播'); assert.equal(await p.evaluate(() => JutorRiichi.voice.playing), '');
    await go(p, 'ron'); await bar(p, '[data-act=menu]'); await tap(p, '[data-do="set:voice:0"]'); await tap(p, '[data-do=close]'); await clear(); await tap(p, '[data-act=ron]'); await p.waitForSelector('#modal .hog'); await all(); assert.deepEqual(await said(), [], '關掉就不播，番名照樣列出'); assert.ok((await st(p)).sfx > 0, '音效不受影響'); assert.deepEqual(errs, []); await ctx.close();
    await quietYakuman(); ok('役滿播報和役名同步，等它喊完才換下一個，接一段笑聲再蓋章（一倍隨機、雙倍以上固定笑聲 1）；結算不重播，跳過時笑聲跟著停；播報關掉就沒有笑聲');
  };
  /* 役滿開頭台詞：一半機率、任何役滿；榮和 → 開頭 → 役名 → 笑聲 → 蓋章；一次跳過整段；抓不到就照平常演 */
  const intro = async () => {
    const IN = 'yakuman-intro-owatta', done = (p) => p.waitForFunction(() => document.querySelectorAll('#modal .ln').length && !document.querySelectorAll('#modal .ln:not(.on)').length, null, { timeout: 9000 }), reset = (p) => p.evaluate(() => { window.said.length = window.when.length = window.sync.length = 0; }), force = async (p, k) => { await tap(p, '[data-do="demo:tab:vo"]'); await reset(p); await tap(p, `[data-do="demo:in:${k}"]`); await tap(p, '[data-act=ron]'); };
    const one = async () => {
      const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'), said = () => p.evaluate(() => window.said.slice());
      for (const [k, list] of [['daisangen', ['yakuman-daisangen', 0, 'yakuman']], ['tanki', ['yakuman-suankou-tanki', 'yakuman-laugh-1', 'double-yakuman']]]) {
        await force(p, k); await p.waitForFunction((x) => window.said.includes(x), IN); assert.equal(await p.evaluate(() => JutorRiichi.voice.playing), IN); await p.screenshot({ path: `${OUT}/riichi_intro_${k}.png` });
        await p.waitForFunction(() => window.said.length === 5, null, { timeout: 15000 }); const s = await said(), [t, len, off] = await p.evaluate(() => [window.when, JutorRiichi.voice.len('yakuman-intro-owatta') * 1000, window.sync]); if (!list[1]) { assert.match(s[3], /^yakuman-laugh-\d$/); list[1] = s[3]; } assert.deepEqual(s, ['act-ron', IN, ...list], '開頭只說一次');
        assert.ok(t[1] - t[0] > 600, '等「榮和」喊完 ' + (t[1] - t[0])); assert.ok(t[2] - t[1] > len && t[2] - t[1] < len + 1000, '說完就接役名 ' + (t[2] - t[1])); assert.equal(off.length, 1); assert.ok(Math.abs(off[0]) < 120, '役名砸下來和播報要同時 ' + off); await p.waitForSelector('#modal .hog', { timeout: 9000 }); await tap(p, '[data-do=demo]');
      }
      assert.deepEqual(errs, []); await ctx.close();
    };
    const two = async () => {
      const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'), said = () => p.evaluate(() => window.said.slice());
      /* 說到一半點一下：整段一起跳過，直接進結算 */
      await force(p, 'daisangen'); await p.waitForFunction((x) => window.said.includes(x), IN); await p.waitForTimeout(300); await p.locator('#show').tap({ position: { x: 30, y: 30 } }); await p.waitForSelector('#modal .hog'); assert.notEqual(await p.evaluate(() => JutorRiichi.voice.playing), IN); await done(p); await p.waitForTimeout(1500); assert.deepEqual(await said(), ['act-ron', IN, 'yakuman'], '跳過後不會再冒出役名或笑聲');
      /* 一般情境照機率；雙倍以上同樣只抽一次 */
      for (const [k, x, want] of [['daisangen', .1, 1], ['daisangen', .9, 0], ['x2', .1, 1], ['x2', .9, 0]]) { await p.evaluate((v) => { Math.random = () => v; }, x); await go(p, k); await reset(p); await tap(p, '[data-act=ron]'); await p.waitForFunction(() => window.said.includes('yakuman-daisangen'), null, { timeout: 9000 }); assert.deepEqual(await said(), ['act-ron', ...(want ? [IN] : []), 'yakuman-daisangen'], k + x); }
      assert.deepEqual(errs, []); await ctx.close();
    };
    const lost = async () => { const c = await open(browser, DEV.iPhone, '?test=1', {}, (u) => /yakuman-intro/.test(u)); await c.p.waitForFunction(() => { const s = JutorRiichi.voice.state; return s.ready === s.all - 1; }, null, { timeout: 15000 }); await force(c.p, 'daisangen'); await c.p.waitForFunction(() => window.said.includes('yakuman'), null, { timeout: 15000 }); const s = await c.p.evaluate(() => [window.said, window.when[1] - window.when[0]]); assert.deepEqual([s[0][0], s[0][1], s[0].length], ['act-ron', 'yakuman-daisangen', 4]); assert.ok(s[1] < 2900, '不留空檔 ' + s[1]); await c.p.waitForSelector('#modal .hog', { timeout: 9000 }); await c.ctx.close(); };
    await Promise.all([one(), two(), lost()]); ok('役滿開頭台詞：榮和喊完才說、說完接役名，一倍與雙倍都只說一次；一半機率；說到一半點一下整段跳過；抓不到就照平常演，不留空檔');
  };
  const quietYakuman = async () => {
    const { p, ctx } = await open(browser, DEV.iPhone, '?test=1'); await p.evaluate(() => { JutorRiichi.voice.volume(0); }); await go(p, 'daisangen'); await p.evaluate(() => { window.said.length = 0; }); await tap(p, '[data-act=ron]'); await p.waitForSelector('#modal .hog', { timeout: 9000 }); assert.deepEqual(await p.evaluate(() => window.said), [], '播報關掉就沒有笑聲，演出也不留空檔'); await ctx.close();
  };
  /* 測試模式逐句試聽：66 句、役滿開頭和 3 段笑聲都播得出來，播的那一句亮起來；役滿連播照順序 */
  const listen = async () => {
    const { p, errs, ctx } = await open(browser, DEV.iPhone, '?test=1'); await tap(p, '[data-do="demo:tab:vo"]'); const keys = await p.evaluate(() => [...document.querySelectorAll('[data-vo]')].map((e) => e.dataset.vo)); assert.equal(keys.length, 71);
    const got = await p.evaluate((l) => l.map((k) => { document.querySelector(`[data-vo="${k}"]`).click(); return [window.said.at(-1), document.querySelector('.vo .now')?.dataset.vo]; }), keys); got.forEach((x, i) => assert.deepEqual(x, [keys[i], keys[i]])); await p.screenshot({ path: `${OUT}/riichi_demo_voice.png` });
    await p.evaluate(() => { window.said.length = 0; }); await tap(p, '[data-do="demo:vo:all"]'); await p.waitForFunction(() => window.said.length === 3, null, { timeout: 15000 }); await tap(p, '[data-do="demo:vo:stop"]'); await p.waitForTimeout(700); assert.deepEqual(await p.evaluate(() => window.said), keys.slice(0, 3)); assert.equal(await p.locator('.vo .now').count(), 0); assert.deepEqual(errs, []); await ctx.close();
    ok('測試模式：66 句、役滿開頭、3 段笑聲和開場音效都試聽得到，播的那句會亮；役滿 16 句可以連播、可以停');
  };
  const parts = { sound, riichi, timing, peek, voice, order, big, intro, listen, ...Object.fromEntries(Object.entries(DEV).map((d) => [d[0], () => shows(d)])) }, only = (process.env.ONLY || Object.keys(parts).join()).split(',');
  await Promise.all(only.map((k) => parts[k]()));
  await browser.close(); console.log(`e2e riichi show passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
