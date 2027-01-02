/* 日式麻將橫屏滿版版面：在手機、平板、桌機的橫屏尺寸擺出最擠的局面，檢查沒有重疊、沒有捲動、四家牌河完整、按鈕點得到；
   並確認直屏完全沒有套用橫屏的樣式，轉來轉去會換回原本的版面。
   前置：在專案根目錄執行 python3 -m http.server 8123
   執行：node tests/e2e_riichi_land.cjs [截圖資料夾]（CHROME=瀏覽器路徑、SHOTS=1 每個尺寸每個局面都截圖、ONLY=尺寸代號，都可省略） */
const assert = require('node:assert/strict');
const { chromium } = require('./pw_app.cjs'), { fake } = require('./riichi_page.cjs');
const OUT = process.argv[2] || '/tmp', URL = 'http://127.0.0.1:8123/games/riichi.html';
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
/* safe＝左、右、下的安全邊界（瀏海與底部橫條） */
const SIZE = { '844x390': {}, '932x430': {}, '915x412': {}, '844x340': { safe: [47, 47, 21] }, '932x380': { safe: [59, 59, 21] }, '667x331': {}, '1180x820': {}, '1024x768': {}, '1440x900': {}, '900x800': {}, '2560x1080': {} };
async function open(browser, size, { q = '', safe, init, ...opt } = {}) {
  const [width, height] = size.split('x').map(Number), ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, hasTouch: true, isMobile: true, reducedMotion: 'reduce', ...opt }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await fake(ctx, !!q); if (init) await p.addInitScript(init);
  if (safe) await (await ctx.newCDPSession(p)).send('Emulation.setSafeAreaInsetsOverride', { insets: { left: safe[0], right: safe[1], bottom: safe[2], top: 0 } });
  await p.goto(URL + q); await p.waitForSelector(q ? '[data-do^="demo:tab"]' : '[data-do=start]'); return { ctx, p, errs };
}
const tap = (p, sel) => p.locator(sel).first().tap({ timeout: 5000 });

/** 擺出局面：直接改寫牌局的資料（只為了把畫面塞滿，不走規則），停住不讓電腦往下打 */
const put = (p, kind) => p.evaluate((kind) => {
  const s = JSON.parse(JSON.stringify(RiichiCore.newGame({ seed: 7, rules: { length: 'east' } }))), T = 'm1m2m3m4m0m6m7m8m9p1p2p3p4p0p6p7p8p9s1s2s3s4s0s6s7s8s9z1z2z3z4z5z6z7'.match(/../g);
  const river = (len, i) => Array.from({ length: len }, (_, k) => ({ p: T[(k * 5 + i * 9) % T.length], ...(k === 4 + i * 3 ? { r: 1 } : {}), ...(k % 7 === 6 ? { c: (i + 1) % 4 } : {}), ...(k % 3 ? {} : { g: 1 }) }));
  const none = { discard: [], riichi: [], tsumo: false, kan: [] }, call = (o) => { Object.assign(s, { phase: 'call', turn: 3, opt: null, pend: { seat: 3, p: 's6', opt: [{ ron: false, pon: [], kan: [], chi: [], ...o }, null, null, null], ans: [null, null, null, null] } }); };
  Object.assign(s, { phase: 'act', turn: 0, honba: 2, sticks: 3, scores: [118300, 25000, -1200, 32900], opt: { ...none, discard: ['m1', 'm2'] } });
  const long = kind === 'full' ? 24 : kind === 'row3' ? 18 : 11; s.rivers = [0, 1, 2, 3].map((i) => river(long - (i % 2), i));
  s.hands = ['m123789p123s4567s6', 'm1234567p12s1234', 'm1234567p12s1234', 'm1234567p12s1234'];
  if (kind === 'full') { s.hands = ['s56,m1111,z222+2,p444-4,s789-', 'm1,z1111,z333=3,p999+,s0555-', 'm1,p1111,p222=2,p333+3,s4444', 'm1,z5555,z666=6,z777+7,m9999']; s.riichi = [0, 1, 1, 1]; s.kans = 4; s.doraN = 5; s.opt = { ...none, discard: ['s5', 's6_'], kan: ['m1111'], tsumo: true }; }
  if (kind === 'melds') { s.hands = ['m1234567,z222+,s789-', 'm1234567,m456-,s123-', 'm1234567,p456-,z333=', 'm1234567,z666=,m789-']; s.opt.discard = ['m1', 'm7_']; }
  if (kind === 'row3') { s.riichi = [1, 0, 1, 0]; s.opt = { ...none, discard: ['s6_'], kan: ['s6666', 'm1111'], tsumo: true }; }
  if (kind === 'turn') s.opt = { ...none, discard: ['m1', 's6_'], riichi: ['s6_', 'm1'], tsumo: true, kan: ['m1111', 'p1111'] };
  if (kind === 'call') { s.hands[0] = 'm1237p1s45667789'; call({ ron: true, pon: ['s666-'], kan: ['s6666-'], chi: ['s456-', 's56-7', 's6-78'] }); s.waits[0] = ['s6', 's9', 's3']; }
  if (kind === 'wait13') { s.hands[0] = 'm19p19s19z1234567'; s.waits[0] = 'm1m9p1p9s1s9z1z2z3z4z5z6z7'.match(/../g); s.turn = 3; }
  if (kind === 'furiten') { s.hands[0] = 'm1237p1s45667789'; call({ pon: ['s666-'], kan: ['s6666-'], chi: ['s456-', 's56-7', 's6-78'] }); s.waits[0] = ['s6', 's9', 's3', 'm1', 'm4']; s.riichiFuriten[0] = 1; }
  JutorRiichi.pause(); JutorRiichi.pref.speed = 'slow'; JutorRiichi.pref.peek = false; JutorRiichi.G = s; JutorRiichi.pause(); document.querySelector('#toast').hidden = true;
}, kind);

/** 量畫面：誰壓到誰、誰超出畫面、誰點不到 */
const measure = (p) => p.evaluate(() => {
  const W = innerWidth, H = innerHeight, bad = [], css = getComputedStyle(document.querySelector('#app')), pad = ['Left', 'Right', 'Bottom'].map((k) => parseFloat(css['padding' + k]));
  const box = (e) => e.getBoundingClientRect(), all = (s) => [...document.querySelectorAll(s)].filter((e) => { const b = box(e); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
  const text = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const groups = { 中央: all('#ctr'), 名牌: all('.cor .np'), 副露: all('.cor .md'), 蓋著的手牌: all('#sq .bk'), 左上資訊: all('#strip'), 右上: all('#bMore'), 振聽: all('#acts .fu'), 不鳴牌: all('#acts .tog'), 操作: all('#acts > button'), 手牌: all('#hand button'), 自己的副露: all('#hand .mine .md'), 提示: all('#hint.coach').length ? all('#hint') : all('#hint > *') };
  for (const r of [0, 1, 2, 3]) groups['河' + r] = all(`.side.r${r} .river .mt`);
  const list = Object.entries(groups).flatMap(([k, l]) => l.map((e) => ({ k, e, b: box(e) })));
  for (const { k, b } of list) if (b.left < -0.6 || b.right > W + 0.6 || b.top < -0.6 || b.bottom > H + 0.6) bad.push(`${k} 超出畫面 ${[b.left, b.top, b.right, b.bottom].map(Math.round)}`);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const a = list[i], c = list[j]; if (a.k === c.k && (/^河|手牌|提示/.test(a.k))) continue; const x = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), y = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top); if (x > 1 && y > 1) bad.push(`${a.k} 和 ${c.k} 重疊 ${x.toFixed(1)}×${y.toFixed(1)}`); }
  /* 按鈕與手牌：中心點真的點得到；左右下避開安全邊界 */
  for (const e of all('#hand button,#acts button,#bMore')) { const b = box(e), t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); if (!t || !(e === t || e.contains(t))) bad.push('點不到 ' + e.textContent); if (b.left < pad[0] - 1 || b.right > W - pad[1] + 1 || b.bottom > H - pad[2] + 1) bad.push('進到安全邊界 ' + e.textContent); }
  for (const e of all('#acts button')) if (e.scrollWidth > e.clientWidth + 1) bad.push('字超出按鈕 ' + e.textContent);
  const hint = document.querySelector('#hint'); if (hint.scrollHeight > hint.clientHeight + 1) bad.push(`提示被切掉 ${hint.scrollHeight}>${hint.clientHeight}`);
  const st = document.querySelector('#strip'), sb = box(st); for (const e of st.querySelectorAll('span,.mt')) if (box(e).right > sb.right + 1 || box(e).bottom > sb.bottom + 1) bad.push('左上資訊被切掉');
  /* 牌河：同一家的牌也不能互相壓到 */
  for (const r of [0, 1, 2, 3]) { const l = groups['河' + r].map(box); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) if (Math.min(l[i].right, l[j].right) - Math.max(l[i].left, l[j].left) > 1.5 && Math.min(l[i].bottom, l[j].bottom) - Math.max(l[i].top, l[j].top) > 1.5) bad.push(`河${r} 第 ${i + 1}、${j + 1} 張互相壓到`); }
  const ctr = box(document.querySelector('#ctr')); for (const e of document.querySelectorAll('.sc,#ctr .c1,#ctr .ind')) { const b = box(e); if (b.left < ctr.left - 1 || b.right > ctr.right + 1 || b.top < ctr.top - 1 || b.bottom > ctr.bottom + 1) bad.push('超出中央面板 ' + e.className); }
  const inner = [...document.querySelectorAll('.sc')].map((e) => ({ k: '點數 ' + e.textContent, b: text(e) })).concat([...document.querySelectorAll('#ctr .c1 > *')].map((e) => ({ k: e.textContent, b: box(e) })), [...document.querySelectorAll('#ctr .ind .mt')].map((e) => ({ k: '指示牌', b: box(e) })));
  for (let i = 0; i < inner.length; i++) for (let j = i + 1; j < inner.length; j++) { const a = inner[i], c = inner[j]; if (a.k === '指示牌' && c.k === '指示牌') continue; const x = Math.min(a.b.right, c.b.right) - Math.max(a.b.left, c.b.left), y = Math.min(a.b.bottom, c.b.bottom) - Math.max(a.b.top, c.b.top); if (x > 1.5 && y > 1.5) bad.push(`中央：${a.k} 和 ${c.k} 重疊 ${x.toFixed(1)}×${y.toFixed(1)}`); }
  const de = document.documentElement; if (de.scrollHeight > H + 1 || de.scrollWidth > W + 1 || document.body.scrollHeight > H + 1) bad.push(`頁面可以捲動 ${de.scrollWidth}×${de.scrollHeight}`);
  const ratio = all('#hand button .mt').map((e) => box(e).height / box(e).width), hand = all('#hand button').map((e) => box(e)), rv = all('.side.r0 .river .mt').map((e) => Math.min(box(e).width, box(e).height)), app = box(document.querySelector('#app'));
  if (Math.max(...ratio) > 1.40 || Math.min(...ratio) < 1.32) bad.push('手牌變形 ' + [Math.min(...ratio), Math.max(...ratio)]);
  return { bad: [...new Set(bad)], hw: Math.min(...hand.map((b) => b.width)), hh: Math.min(...hand.map((b) => b.height)), t: Math.max(...rv), act: Math.min(...all('#acts > button').map((e) => Math.min(box(e).height, box(e).width))), bottom: H - pad[2] - Math.max(...hand.map((b) => b.bottom)), mid: (app.left + app.right) / 2 - W / 2, ctr: (ctr.left + ctr.right) / 2 - (app.left + pad[0] + app.right - pad[1]) / 2, app: [app.width, app.height] };
});

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const table = async ([size, o]) => {
    const { p, errs, ctx } = await open(browser, size, o), [, h] = size.split('x').map(Number), fails = []; let m;
    await tap(p, '[data-do=start]'); await p.waitForSelector('#hand button');
    for (const k of ['turn', 'melds', 'row3', 'full', 'call', 'pick', 'furiten', 'fpick', 'wait13']) {
      await put(p, { pick: 'call', fpick: 'furiten' }[k] || k); if (/pick/.test(k)) await tap(p, '[data-act="call:chi"]'); await p.waitForTimeout(60);
      const r = await measure(p); if (r.bad.length) fails.push(`${size} ${k}\n   ` + r.bad.join('\n   ')); if (k === 'turn') m = r; if (process.env.SHOTS) await p.screenshot({ path: `${OUT}/land_${size}_${k}.png` });
      if (r.act < 40) fails.push(`${size} ${k} 按鈕太小 ${r.act}`);
    }
    if (m.hw < 38) fails.push(size + ' 手牌太小 ' + m.hw); if (m.hw < m.t * 1.4) fails.push(size + ' 手牌沒有放大'); if (m.bottom > 12) fails.push(size + ' 手牌沒有貼底 ' + m.bottom); if (Math.abs(m.ctr) > 1.5 || Math.abs(m.mid) > 1) fails.push(size + ' 牌桌沒有置中 ' + m.ctr);
    if (Math.abs(m.app[1] - h) > 1) fails.push(size + ' 沒有填滿高度'); if (errs.length) fails.push(size + errs.join());
    await ctx.close(); return { fails, line: `${size}${o.safe ? '（瀏海）' : ''} 手牌 ${m.hw.toFixed(0)}×${m.hh.toFixed(0)}、河 ${m.t.toFixed(0)}` };
  };
  const list = Object.entries(SIZE).filter(([k]) => !process.env.ONLY || process.env.ONLY.split(',').includes(k)), res = []; for (let i = 0; i < list.length; i += 4) res.push(...await Promise.all(list.slice(i, i + 4).map(table)));
  assert.equal(res.flatMap((r) => r.fails).join('\n'), ''); ok(`${list.length} 種橫屏尺寸各 9 種局面（四家各 24 張牌河、各四組副露、五張寶牌、振聽、五顆按鈕、三種吃法、國士無雙十三面聽）：沒有重疊、沒有捲動、牌河都在畫面內、按鈕都點得到。${res.map((r) => r.line).join('；')}`);

  /* 直屏：不套用橫屏的任何一行樣式；轉成橫屏再轉回來，畫面和一開始逐字相同 */
  const turn = async () => {
    const { p, errs, ctx } = await open(browser, '390x844', { init: () => { window.full = 0; Element.prototype.requestFullscreen = function () { window.full++; return Promise.resolve(); }; } }); await tap(p, '[data-do=start]'); await p.waitForSelector('#hand button');
    const snap = () => p.evaluate(() => ({ html: ['strip', 'sq', 'hint', 'acts', 'hand'].map((k) => document.getElementById(k).innerHTML.replace(/animation-delay:-\d+ms/, '')), box: [...document.querySelectorAll('header,header>*,#strip,#sq,#ctr,.river .mt,.cor,#hint,#acts button,#hand button')].map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => Math.round(v * 10) / 10).join(); }), land: JutorRiichiLand.on(), css: matchMedia(document.querySelector('link[href="riichi_land.css"]').media).matches, more: getComputedStyle(document.querySelector('#bMore')).display, full: getComputedStyle(document.querySelector('#bFull')).display }));
    for (const k of ['melds', 'row3', 'call']) {
      await p.setViewportSize({ width: 390, height: 844 }); await put(p, k); await p.waitForTimeout(k === 'call' ? 1000 : 80); await p.evaluate(() => { window.dispatchEvent(new Event('resize')); JutorRiichi.G = JutorRiichi.G; JutorRiichi.pause(); }); await p.waitForTimeout(80); const a = await snap(); /* 等振聽徽章跳完再記 */ assert.deepEqual([a.land, a.css, a.more, a.full], [false, false, 'none', 'none']); assert.ok(!a.html.join().includes('class="bk') && !a.html.join().includes('class="mine'));
      await p.setViewportSize({ width: 844, height: 390 }); await p.waitForFunction(() => document.querySelectorAll('#sq .bk').length === 3); const m = await measure(p); assert.deepEqual(m.bad, []);
      if (k === 'melds') { await tap(p, '#bMore'); assert.ok(await p.locator('[data-act=menu]').isVisible()); }
      await p.setViewportSize({ width: 390, height: 844 }); await p.waitForFunction(() => !document.querySelector('#sq .bk')); await p.waitForTimeout(80); assert.deepEqual(await snap(), a, '轉回直屏後要和原本一樣 ' + k);
    }
    assert.deepEqual(errs, []); await ctx.close(); ok('直屏（390×844）不套用橫屏樣式，也沒有多出按鈕；轉成橫屏會換成新版面，轉回來每個元素的內容和位置都和原本一樣');
  };
  /* 右上角 ☰：展開、按了就收、點別處就收；全螢幕只在支援的裝置出現 */
  const tools = async () => {
    const on = await open(browser, '844x390', { init: () => { window.full = 0; Element.prototype.requestFullscreen = function () { window.full++; return Promise.resolve(); }; } }), p = on.p; await tap(p, '[data-do=start]'); await p.waitForSelector('#hand button'); const seen = (s) => p.locator(s).isVisible(), list = ['a.home', '#bSnd', '[data-act=rules]', '[data-act=menu]'];
    for (const s of [...list, '#bFull']) assert.equal(await seen(s), false, '平常收著 ' + s); assert.equal(await p.locator('header b').isVisible(), false, '橫屏不顯示站台標題列');
    await tap(p, '#bMore'); for (const s of [...list, '#bFull']) assert.ok(await seen(s), s); assert.equal(await p.locator('#bMore').getAttribute('aria-expanded'), 'true');
    const bad = await p.evaluate(() => [...document.querySelectorAll('header a,header button')].map((e) => ({ t: e.textContent, b: e.getBoundingClientRect() })).filter(({ b }) => b.height < 40 || b.width < 40 || b.left < 0 || b.right > innerWidth).map(({ t, b }) => `${t} ${b.width}×${b.height}`)); assert.deepEqual(bad, [], '工具按鈕夠大、在畫面內');
    await tap(p, '#bSnd'); assert.ok(await seen('#bMore') && await seen('[data-act=menu]'), '切換聲音不收起來'); await tap(p, '#bFull'); assert.equal(await p.evaluate(() => window.full), 1); assert.equal(await seen('[data-act=menu]'), false, '按了就收');
    await tap(p, '#bMore'); await p.touchscreen.tap(422, 180); assert.equal(await seen('[data-act=menu]'), false, '點別處就收'); await tap(p, '#bMore'); await tap(p, '[data-act=menu]'); assert.ok(!/手牌排成/.test(await p.locator('#modal').innerText()), '橫屏固定一排，不顯示這個設定'); assert.deepEqual(on.errs, []); await on.ctx.close();
    const off = await open(browser, '844x390', { init: () => { for (const k of ['fullscreenEnabled', 'webkitFullscreenEnabled']) Object.defineProperty(Document.prototype, k, { get: () => undefined }); } }); await tap(off.p, '[data-do=start]'); await tap(off.p, '#bMore'); assert.ok(await off.p.locator('[data-act=menu]').isVisible()); assert.equal(await off.p.locator('#bFull').isVisible(), false, '不支援全螢幕（iPhone）就不出現'); assert.deepEqual(off.errs, []); await off.ctx.close();
    ok('橫屏的首頁、聲音、說明、選單、全螢幕收在右上角 ☰，點開才出現；裝置不支援全螢幕時沒有那顆按鈕');
  };
  /* 方向：蓋著的手牌白面朝向拿牌的那一家（右家朝右、對家朝上、左家朝左），副露和牌河是同一個視角。白面直接看畫面上的顏色 */
  const facing = async (size) => {
    const { p, errs, ctx } = await open(browser, size, { deviceScaleFactor: 2 }); await tap(p, '[data-do=start]'); await p.waitForSelector('#hand button'); await put(p, 'melds'); await p.waitForTimeout(80);
    const png = (await p.screenshot()).toString('base64'), got = await p.evaluate(async (src) => {
      const im = new Image(); im.src = 'data:image/png;base64,' + src; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0); const k = im.width / innerWidth;
      const white = (e) => { const b = e.getBoundingClientRect(), at = { 上: [.5, .13], 下: [.5, .87], 左: [.13, .5], 右: [.87, .5] }; return Object.keys(at).filter((d) => Math.min(...x.getImageData(Math.round((b.left + b.width * at[d][0]) * k), Math.round((b.top + b.height * at[d][1]) * k), 1, 1).data.slice(0, 3)) > 190).join(''); };
      const turn = (s) => { const m = new DOMMatrix(getComputedStyle(document.querySelector(s)).transform); return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI); }, box = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect());
      return ['r1', 'r2', 'r3'].map((r) => { const m = box(`.cor.${r} .md:first-child .mt`); return { r, white: [...new Set([...document.querySelectorAll(`.bk.${r} i`)].map(white))].join('、'), n: document.querySelectorAll(`.bk.${r} i`).length, river: turn('.side.' + r), melds: turn(`.cor.${r} .mds`), run: m[2].top - m[0].bottom > 0 ? '往下' : m[0].top - m[2].bottom > 0 ? '往上' : m[0].left - m[2].right > 0 ? '往左' : '往右' }; });
    }, png);
    assert.deepEqual(got, [{ r: 'r1', white: '右', n: 7, river: -90, melds: -90, run: '往上' }, { r: 'r2', white: '上', n: 7, river: 180, melds: 180, run: '往左' }, { r: 'r3', white: '左', n: 7, river: 90, melds: 90, run: '往下' }], size); assert.deepEqual(errs, []); await ctx.close();
  };
  await Promise.all(['844x390', '667x331', '1180x820', '1440x900'].map(facing)); ok('方向：右家手牌白面朝右、對家朝上、左家朝左，每一張都一樣；三家的副露和自己的牌河同一個視角');
  /* 教學：說明在左欄，不壓到牌桌任何東西 */
  const coach = async (size, safe) => {
    const { p, errs, ctx } = await open(browser, size, { safe }); await tap(p, '[data-do=tut]'); await p.waitForSelector('.les'); await tap(p, '.stick .pri'); await p.waitForSelector('#hint.coach [data-act=ok]');
    await p.evaluate(() => { const g = JSON.parse(JSON.stringify(JutorRiichi.G)), all = 'm1m2m3p4p5p6s7s8s9z1z2z3m4m5m6p7p8p9'.match(/../g).map((q) => ({ p: q })); g.rivers = [0, 1, 2, 3].map(() => all); g.hands = g.hands.map((h, i) => (i ? 'm1234567,z222+,s789-' : h)); JutorRiichi.pause(); JutorRiichi.G = g; JutorRiichi.pause(); }); assert.ok(await p.locator('#hint.coach').count() && await p.locator('.side.r3 .river .mt').count() === 18, '塞滿之後說明還在'); if (process.env.SHOTS) await p.screenshot({ path: `${OUT}/land_${size}_coach.png` });
    const m = await measure(p); assert.deepEqual(m.bad, [], size); await ctx.close(); assert.deepEqual(errs, []);
  };
  await Promise.all([turn(), tools(), coach('844x390'), coach('844x340', [47, 47, 21]), coach('1180x820')]); ok('橫屏教學：說明在左欄，牌桌往右移，四家牌河、副露、按鈕都不被說明蓋住');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
