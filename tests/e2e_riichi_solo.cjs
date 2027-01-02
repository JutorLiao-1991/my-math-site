/* 日式麻將單人模式：在手機與平板尺寸用真的點擊打完整場，並檢查鳴牌、立直、振聽說明、結算、存檔續玩與版面。
   前置：在專案根目錄執行 python3 -m http.server 8123
   執行：node tests/e2e_riichi_solo.cjs [截圖資料夾]（CHROME=瀏覽器路徑，可省略） */
const assert = require('node:assert/strict');
const { chromium } = require('./pw_app.cjs'), { fake } = require('./riichi_page.cjs');
const OUT = process.argv[2] || '/tmp', URL = 'http://127.0.0.1:8123/games/riichi.html';
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const LV = { iPhone: ['mid', 'easy', 'easy'], 小手機: ['easy', 'mid', 'hard'], 手機橫放: ['hard', 'hard', 'hard'], iPad: ['master', 'master', 'master'], iPad橫放: ['easy', 'hard', 'master'] };
const DEV = { iPhone: { width: 390, height: 664 }, 小手機: { width: 375, height: 553 }, 手機橫放: { width: 844, height: 340 }, iPad: { width: 820, height: 1106 }, iPad橫放: { width: 1180, height: 746 } };

async function open(browser, size, fast = 25) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), p = await ctx.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errs.push(m.text()); });
  await fake(ctx);
  await p.addInitScript((k) => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) > 3000 ? ms : (ms || 0) / k, ...a); }, fast);
  await p.goto(URL); await p.waitForSelector('[data-do=start]'); return { ctx, p, errs };
}
/** 版面：不捲動、手牌與按鈕都在畫面內、牌桌與手牌不重疊、可點的東西夠大 */
async function layout(p, name) {
  const r = await p.evaluate(() => {
    document.querySelectorAll('#acts .fu').forEach((e) => e.getAnimations().forEach((x) => x.finish()));      /* 徽章跳出來的動畫從 0.4 倍開始，量定位後的大小 */
    const q = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()), W = innerWidth, H = innerHeight, bad = [];
    const inside = (b, w) => { if (b.left < -0.5 || b.right > W + 0.5 || b.top < -0.5 || b.bottom > H + 0.5) bad.push(w + ' 超出畫面 ' + [b.left, b.top, b.right, b.bottom].map(Math.round)); };
    q('#hand button').forEach((b) => inside(b, '手牌')); q('#acts button').forEach((b) => inside(b, '按鈕')); q('#sq').forEach((b) => inside(b, '牌桌'));
    const sq = q('#sq')[0], hand = q('#hand')[0]; if (sq.bottom > hand.top + 1 && sq.right > hand.left + 1) bad.push('牌桌壓到手牌');
    const hw = Math.min(...q('#hand button').map((b) => b.width)), ah = Math.min(...q('#acts button').map((b) => b.height));
    if (document.documentElement.scrollHeight > H + 1) bad.push('頁面可以捲動');
    return { bad, hw, ah, t: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--t')) };
  });
  assert.deepEqual(r.bad, [], name); assert.ok(r.hw >= 40, `${name} 手牌寬 ${r.hw}`); assert.ok(r.ah >= 41, `${name} 按鈕高 ${r.ah}`); return r;
}
const tap = (p, sel) => p.locator(sel).first().tap();

/** 用點擊執行一個動作（由電腦邏輯替玩家選） */
async function act(p) {
  const a = await p.evaluate(() => { const v = RiichiCore.viewOf(JutorRiichi.G, 0); return v.options ? { ...RiichiAI.decide(v, 'mid'), kind: v.options.kind, o: v.options, v: v.v, hand: RiichiAI.concealed(v.hand) } : null; });
  if (!a) return null;
  if (a.t === 'discard') {
    if (a.riichi) await tap(p, '[data-act=riichi]');
    const drawn = a.p.endsWith('_'), i = drawn ? a.hand.length - 1 : a.hand.indexOf(a.p);
    await tap(p, `#hand [data-i="${i}"]`); assert.equal(await p.evaluate(() => JutorRiichi.G.v), a.v, '點一下只選牌，不會打出'); await tap(p, `#hand [data-i="${i}"]`);
  } else if (a.t === 'ron' || a.t === 'tsumo' || a.t === 'pass') await tap(p, `[data-act=${a.t}]`);
  else {
    const t = a.kind === 'turn' ? 'turnkan' : a.t, list = a.kind === 'turn' ? a.o.kan : a.o[a.t]; await tap(p, `[data-act="call:${t}"]`);
    if (list.length > 1) await tap(p, `[data-act="pick:${list.indexOf(a.m)}"]`);
  }
  return a.t + (a.riichi ? '（立直）' : '');
}
async function playGame(p, name, seen) {
  let hands = 0;
  for (let k = 0; k < 4000; k++) {
    const st = await p.evaluate(() => ({ m: !document.querySelector('#modal').hidden, g: JutorRiichi.G.phase, me: !!RiichiCore.optionsOf(JutorRiichi.G, 0) && !JutorRiichi.thinking && !RiichiShow.peeking, auto: JutorRiichi.G.riichi[0] && JutorRiichi.G.phase === 'act' && !JutorRiichi.G.opt.tsumo && !JutorRiichi.G.opt.kan.length }));
    if (st.m) {
      const nx = p.locator('#modal [data-do=next]'); hands++;
      const type = await p.evaluate(() => JutorRiichi.G.result.type + (JutorRiichi.G.result.winners.length > 1 ? '2' : ''));
      if (!seen['結果' + type]) { seen['結果' + type] = 1; await p.screenshot({ path: `${OUT}/riichi_result_${type}.png` }); }
      const txt = await p.locator('#modal').innerText(); assert.ok(!/undefined|NaN|null/.test(txt), txt);
      assert.ok(await p.evaluate(() => { const s = document.querySelector('.sheet'), r = s.getBoundingClientRect().right; return s.scrollWidth <= s.clientWidth && [...s.querySelectorAll('strong,td,button')].every((e) => e.getBoundingClientRect().right <= r); }), '結算視窗有東西超出右邊');
      if (await nx.count()) { await nx.tap(); continue; }
      await tap(p, '[data-do=final]'); return hands;
    }
    if (st.me && !st.auto) { const t = await act(p); seen[t] = (seen[t] || 0) + 1; if (hands < 2 && k % 6 === 0) await layout(p, name); } else await p.waitForTimeout(8);
  }
  throw new Error('打不完');
}
/** 直接擺出一個局面 */
const put = (p, fn, arg) => p.evaluate(fn, arg);

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const seen = {};
  await Promise.all(Object.entries(DEV).map(async ([name, size]) => {
    const { ctx, p, errs } = await open(browser, size);
    for (const i of [0, 1, 2]) await tap(p, `[data-do="set:lv${i}:${LV[name][i]}"]`);
    const go = await p.locator('[data-do=start]').boundingBox(); assert.ok(go.y >= 0 && go.y + go.height <= size.height, name + ' 不用捲動就看得到開始按鈕'); await tap(p, '[data-do=start]'); await p.waitForSelector('#hand button');
    const L = await layout(p, name), h = await playGame(p, name, seen);
    const f = await p.evaluate(() => ({ t: document.querySelector('#modal').innerText, sum: JutorRiichi.G.final.points.reduce((a, b) => a + b, 0), sc: JutorRiichi.G.final.scores.reduce((a, b) => a + b, 0), sv: localStorage.getItem('riichi_save') }));
    assert.ok(/第 \d 名/.test(f.t)); assert.ok(Math.abs(f.sum) < 1e-9); assert.equal(f.sc, 100000); assert.equal(f.sv, null);
    if (name === 'iPhone') await p.screenshot({ path: `${OUT}/riichi_final.png` });
    const pro = LV[name].map((l) => ({ easy: '幼年', mid: '青年', hard: '成年', master: '大師' })[l]).join('、'); assert.equal(await p.evaluate(() => JutorRiichi.worker), /成年|大師/.test(pro), '成年、大師要在背景執行緒計算');
    assert.deepEqual(errs, []); ok(`${name}（${size.width}×${size.height}）用點擊打完一場東風戰，共 ${h} 局；手牌寬 ${L.hw.toFixed(0)}、河的牌寬 ${L.t.toFixed(0)}；對手 ${pro}`); await ctx.close();
  }));
  for (const k of ['discard', 'discard（立直）', 'pass']) assert.ok(seen[k], '整場沒有出現 ' + k);
  ok('過程中出現的操作：' + Object.entries(seen).filter(([k]) => !k.startsWith('結果')).map(([k, v]) => k + ' ' + v).join('、'));

  /* ── 指定局面 ── */
  const { p, errs } = await open(browser, DEV.iPhone, 1);
  await put(p, () => {
    const C = RiichiCore;
    const tilesOf = (str) => (str.match(/[mpsz]\d+/g) || []).flatMap((x) => [...x.slice(1)].map((k) => x[0] + k));
    window.deal = ({ h, d, dora = ['s2'], rules = {}, dealer = 0, at }) => {
      const r = { aka: { m: 0, p: 0, s: 0 }, ...rules }, left = C.fullTiles(r.aka), w = Array(136).fill(null);
      const put = (i, q) => { const k = left.indexOf(q); if (k < 0) throw new Error('牌不夠 ' + q); left.splice(k, 1); w[i] = q; };
      const hs = h.map(tilesOf); let pos = 0; for (const k of [4, 4, 4, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < k; j++) put(pos++, hs[(dealer + i) % 4].shift());
      d.forEach((q, i) => put(52 + i, q)); dora.forEach((q, i) => put(126 + i, q)); for (let i = 0; i < 136; i++) if (!w[i]) w[i] = left.pop();
      return C.newGame({ rules: r, walls: [w], dealer, at });
    };
    window.cut = (s, q) => { const o = C.optionsOf(s, s.turn); const r = C.apply(s, { seat: s.turn, t: 'discard', p: q || o.discard[o.discard.length - 1] }); if (!r.ok) throw new Error(r.code); return r.s; };
    window.J = 'm159p159s1z123456';
  });
  const toast = async () => { await p.waitForFunction(() => !document.querySelector('#toast').hidden, null, { timeout: 5000 }); return p.locator('#toast').innerText(); };
  const hideToast = () => p.evaluate(() => { document.querySelector('#toast').hidden = true; });

  await put(p, () => { JutorRiichi.pref.speed = 'fast'; JutorRiichi.G = cut(deal({ h: ['m4056p159s19z1234', 'm199p159s1z123456', J, J], d: ['m3'], dealer: 3, rules: { aka: { m: 1, p: 0, s: 0 } } })); });
  await tap(p, '[data-act="call:chi"]'); await p.waitForSelector('[data-act="pick:1"]'); await layout(p, '吃的選項'); await p.screenshot({ path: `${OUT}/riichi_chi.png` });
  await tap(p, '[data-act=back]'); await tap(p, '[data-act="call:chi"]'); const picks = await p.locator('[data-act^="pick:"]').count(); assert.ok(picks >= 2);
  await tap(p, '[data-act="pick:0"]'); assert.equal(await p.evaluate(() => RiichiCore.meldsOf(JutorRiichi.G.hands[0]).length), 1);
  const no = p.locator('#hand button.no'); assert.ok(await no.count() > 0); await no.first().tap(); assert.match(await toast(), /食替/); await hideToast();
  ok(`吃牌有多種選法時先列出選項（${picks} 種），可返回；食替的牌變暗並說明原因`);

  await put(p, () => { JutorRiichi.G = deal({ h: ['m234567p23488s67', J, J, J], d: ['z7', 'z7'] }); });
  await tap(p, '[data-act=riichi]'); assert.ok(await p.locator('#hand button.ok').count() >= 1); await layout(p, '立直');
  await tap(p, '#hand .drawn'); assert.match(await p.locator('#hint').innerText(), /聽牌/); await p.screenshot({ path: `${OUT}/riichi_riichi.png` });
  await tap(p, '#hand .drawn'); assert.equal(await p.evaluate(() => JutorRiichi.G.riichi[0]), 2); assert.equal(await p.evaluate(() => JutorRiichi.G.scores[0]), 24000);
  ok('立直：先按立直、選亮框的牌、再點一次才宣告；提示會列出聽哪些牌');

  await put(p, () => { JutorRiichi.pref.speed = 'slow'; let s = deal({ h: ['m234567p23488s67', J, J, J], d: ['s8', 'z7', 's5'] }); s = cut(s, 's8_'); s = cut(s); JutorRiichi.G = s; JutorRiichi.play({ seat: 2, t: 'discard', p: 's5_' }); });
  /* 振聽：不跳文字窗，改成紅色徽章；四種尺寸都不蓋到牌桌、手牌和其他按鈕 */
  const badge = () => p.locator('#acts .fu').count(), clear4 = async (tag) => { for (const [name, size] of Object.entries(DEV)) { await p.setViewportSize(size); await p.waitForTimeout(80); const r = await p.evaluate(() => { document.querySelectorAll('.fu').forEach((e) => e.getAnimations().forEach((a) => a.finish())); const f = document.querySelector('.fu').getBoundingClientRect(), hit = [...document.querySelectorAll((JutorRiichiLand.on() ? '#ctr,.river .mt,.cor .np,.cor .md' : '#sq') + ',#hint > *,#strip,#hand button,#acts button:not(.fu)')].filter((e) => { const b = e.getBoundingClientRect(); return b.left < f.right - 1 && b.right > f.left + 1 && b.top < f.bottom - 1 && b.bottom > f.top + 1; }).map((e) => e.id || e.textContent); if (f.left < 0 || f.right > innerWidth || f.height < 40) hit.push('徽章大小 ' + [f.left, f.right, f.height]); for (const e of document.querySelectorAll('#acts button')) { const b = e.getBoundingClientRect(); if (b.left < -1 || b.right > innerWidth + 1) hit.push('超出 ' + e.textContent); } return hit; }); assert.deepEqual(r, [], tag + name); } await p.setViewportSize(DEV.iPhone); };
  await p.waitForSelector('#acts .fu'); assert.equal(await p.locator('#toast').isVisible(), false, '振聽不再跳出文字窗'); assert.match(await p.locator('#hint').innerText(), /只能自摸/); await clear4('自己打過 '); await p.screenshot({ path: `${OUT}/riichi_furiten.png` });
  await tap(p, '[data-act=furiten]'); const why = await p.locator('#modal').innerText(); assert.match(why, /你聽五索、八索，但其中的八索自己打過/); for (const w of ['振聽是什麼', '怎麼破解', '同巡振聽', '立直振聽', '過水']) assert.ok(why.includes(w), w); await p.screenshot({ path: `${OUT}/riichi_furiten_why.png` });
  const v0 = await p.evaluate(() => { JutorRiichi.pref.speed = 'fast'; return JutorRiichi.G.v; }); await p.waitForTimeout(900); assert.equal(await p.evaluate(() => JutorRiichi.G.v), v0, '看說明時牌局暫停'); await tap(p, '#modal [data-do=close]'); assert.equal(await p.locator('#modal').isVisible(), false); assert.equal(await badge(), 1, '關掉說明，徽章還在'); await p.waitForFunction((v) => JutorRiichi.G.v > v, v0, { timeout: 6000 }); await p.evaluate(() => { JutorRiichi.pref.speed = 'slow'; });
  await put(p, () => { let s = deal({ h: ['m12368p456s789z77', J, J, J], dora: ['p1'], d: ['z6', 'm7'] }); s = cut(s); JutorRiichi.G = s; JutorRiichi.play({ seat: 1, t: 'discard', p: 'm7_' }); });
  assert.match(await toast(), /沒有役.*先立直/); assert.ok(await p.evaluate(() => { const t = document.querySelector('#toast').getBoundingClientRect(), b = document.querySelector('#sq').getBoundingClientRect(); return t.top > b.top + b.height * .7 && t.bottom <= document.querySelector('#acts').getBoundingClientRect().top + 1; }), '文字提示不擋對手的牌和按鈕'); await hideToast(); await p.waitForSelector('#acts .fu');
  await put(p, () => { let s = deal({ h: ['m234567p23488s67', J, J, J], d: ['z7', 's8', 's5'] }); s = cut(s); s = cut(s); JutorRiichi.G = s; });
  assert.ok(await p.locator('[data-act=ron]').count()); assert.equal(await badge(), 0, '還沒放過，不是振聽'); await tap(p, '[data-act=pass]'); await p.waitForSelector('#acts .fu'); await tap(p, '[data-act=furiten]'); assert.match(await p.locator('#modal .hog').innerText(), /剛才有人打出你等的牌.*自己再打一張牌/); assert.match(await p.locator('.fz .on').innerText(), /剛放過/); await tap(p, '#modal [data-do=close]');
  /* 同巡振聽：輪到自己、還沒打之前都在；打出一張就消失 */
  await p.evaluate(() => { let s = JutorRiichi.G; const C = RiichiCore; for (let i = 0; i < 40 && !(s.phase === 'act' && s.turn === 0); i++) s = C.apply(s, s.phase === 'call' ? { seat: C.waiting(s)[0], t: 'pass' } : { seat: s.turn, t: 'discard', p: C.optionsOf(s, s.turn).discard.at(-1) }).s; JutorRiichi.G = s; }); assert.equal(await badge(), 1, '輪到自己還在'); await tap(p, '#hand .drawn'); await tap(p, '#hand .drawn'); assert.equal(await badge(), 0, '自己打牌後解除，徽章消失');
  /* 立直後放過：之後怎麼打都還在 */
  await put(p, () => { let s = deal({ h: ['m234567p23488s67', J, J, J], d: ['z7', 's8', 'z6', 'z5', 'p1'] }); s = RiichiCore.apply(s, { seat: 0, t: 'discard', p: 'z7_', riichi: true }).s; while (s.phase === 'call') s = RiichiCore.apply(s, { seat: RiichiCore.waiting(s)[0], t: 'pass' }).s; JutorRiichi.G = cut(s); });
  await tap(p, '[data-act=pass]'); await p.waitForSelector('#acts .fu'); await tap(p, '[data-act=furiten]'); assert.match(await p.locator('#modal .hog').innerText(), /立直後放過了.*這一局都不能再榮和/); await tap(p, '#modal [data-do=close]'); await p.evaluate(() => { JutorRiichi.pref.speed = 'fast'; }); await p.waitForFunction(() => JutorRiichi.G.rivers[0].length >= 2, null, { timeout: 15000 }); assert.equal(await badge(), 1, '立直後打過牌仍然振聽'); await p.evaluate(() => { JutorRiichi.pref.speed = 'slow'; });
  /* 鳴牌後沒有役：不可以再建議立直 */
  await put(p, () => { const K = 'm147p147s1z123456'; let s = deal({ h: ['m12399p456s7899z2', K, K, K], dora: ['p9'], d: ['m9', 's6'], dealer: 3 }); s = cut(s); s = RiichiCore.apply(s, { seat: 0, t: 'pon', m: RiichiCore.optionsOf(s, 0).pon[0] }).s; s = cut(s, 'z2'); JutorRiichi.G = s; JutorRiichi.play({ seat: 1, t: 'discard', p: 's6_' }); });
  assert.match(await toast(), /沒有役.*鳴牌後不能立直/); await hideToast();
  ok('振聽亮紅色徽章，五種尺寸都不擋牌桌與按鈕；點了說明原因與解法並暫停，關掉還在；同巡打一張就消失、立直後一直在；沒有役才用文字提示');

  await put(p, () => { JutorRiichi.pref.speed = 'fast'; let s = deal({ h: ['m234067p23488s67', J, J, J], d: ['z7', 's8'], dora: ['p7'], rules: { aka: { m: 1, p: 0, s: 0 } }, at: { honba: 2, sticks: 1, scores: [24000, 25000, 25000, 25000] } }); s = cut(s); s = cut(s); JutorRiichi.G = s; });
  await tap(p, '[data-act=ron]'); await p.waitForSelector('[data-do=next]'); const win = await p.locator('#modal').innerText(); await p.screenshot({ path: `${OUT}/riichi_win.png` });
  const exp = await p.evaluate(() => { const w = JutorRiichi.G.result.winners[0]; return { pts: w.points, d: w.delta[0], names: w.yaku.map((y) => y.name), fu: w.fuDetail.items.map((x) => x.name) }; });
  for (const y of [...exp.names, ...exp.fu]) assert.ok(win.includes(y), y); assert.ok(win.includes(exp.pts.toLocaleString('en-US') + ' 點')); assert.equal(exp.d, exp.pts + 600 + 1000); assert.ok(win.includes('1,600'));
  ok(`結算列出每個役（${exp.names.join('、')}）與每項符（${exp.fu.join('、')}），本場與立直棒另列`);

  await tap(p, '[data-do=next]'); await p.waitForSelector('#hand button'); const before = await p.evaluate(() => ({ no: JutorRiichi.G.no, sc: JutorRiichi.G.scores.join() }));
  await p.waitForFunction(() => { const G = JutorRiichi.G; return !!RiichiCore.optionsOf(G, 0); }); const hand = await p.evaluate(() => JutorRiichi.G.hands[0]);
  await p.reload(); await p.waitForSelector('[data-do=resume]'); await p.screenshot({ path: `${OUT}/riichi_home.png` }); await tap(p, '[data-do=resume]');
  assert.deepEqual(await p.evaluate(() => ({ no: JutorRiichi.G.no, sc: JutorRiichi.G.scores.join() })), before); assert.equal(await p.evaluate(() => JutorRiichi.G.hands[0]), hand);
  await p.evaluate(() => localStorage.setItem('riichi_save', '{"v":1,"G":{"phase":"act"},"levels":["easy","easy","easy"]}')); await p.evaluate(() => { JutorRiichi.G = null; }).catch(() => {});
  await p.reload(); await p.waitForSelector('[data-do=start]'); assert.equal(await p.locator('[data-do=resume]').count(), 0);
  ok('重新整理後可以繼續同一局；壞掉的存檔會被忽略');

  await tap(p, '[data-do=rules]'); const rules = await p.locator('#modal').innerText(); for (const y of await p.evaluate(() => [...new Set(Object.values(RiichiCore.YAKU).map((y) => y[1].split(' ')[0]))].filter((y) => !/寶牌|風|十三面|單騎|純正/.test(y)))) assert.ok(rules.includes(y), '役種表缺 ' + y);
  await p.screenshot({ path: `${OUT}/riichi_rules.png` }); assert.deepEqual(errs, []); ok('役種表涵蓋所有役；全程沒有錯誤訊息');
  /* ── 背景執行緒壞掉：載入失敗就直接算；算太久就改用青年，牌局都不會卡住 ── */
  for (const [kind, body] of [['載入失敗', null], ['沒有回應', '/* 不回答 */']]) {
    const { ctx, p: q } = await open(browser, DEV.iPhone, 25);
    await ctx.route('**/riichi_worker.js', (r) => (body === null ? r.abort() : r.fulfill({ contentType: 'text/javascript', body })));
    await q.evaluate(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms > 3000 ? ms / 40 : ms, ...a); });
    for (const i of [0, 1, 2]) await tap(q, `[data-do="set:lv${i}:master"]`); await tap(q, '[data-do=start]');
    for (let k = 0; k < 12; k++) {   /* 打到桌上有 8 張為止；有些決定是「要不要鳴牌」，不會多一張 */
      if (await q.evaluate(() => JutorRiichi.G.rivers.reduce((t, r) => t + r.length, 0) >= 8)) break;
      await q.waitForFunction(() => !document.querySelector('#modal').hidden || (RiichiCore.optionsOf(JutorRiichi.G, 0) && !JutorRiichi.thinking), null, { timeout: 15000 });
      if (await q.locator('#modal').isVisible()) break;
      await q.evaluate(() => JutorRiichi.play(RiichiCore.autoAction(JutorRiichi.G, 0)));
    }
    assert.ok(await q.evaluate(() => JutorRiichi.G.rivers.reduce((t, r) => t + r.length, 0) >= 8 || JutorRiichi.G.result), kind); await ctx.close();
  }
  ok('背景執行緒載入失敗或沒有回應時，大師照樣出牌，牌局不會卡住');
  await browser.close(); console.log(`e2e riichi solo passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
