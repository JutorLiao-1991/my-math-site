/* 加權排行榜（不在 CI 跑）：拉密、花牌、日麻三款的安全規則；日麻的牌匾入口、打完一場填名字登榜、不該登榜的對局、規則沒發布或斷線、換季與名人堂。
   全程只連本機 Firebase 模擬器，正式資料庫的連線一律改道，連不到的外部主機擋掉。
   前置：python3 -m http.server 8123
        java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
   執行：node tests/e2e_riichi_rank.cjs [截圖資料夾]（BASE=預覽站網址 可改測預覽站，資料庫仍然是本機模擬器） */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs'), { fake } = require('./riichi_page.cjs'), R = require('../games/rank_weight.js'), S = require('../games/season.js');
const OUT = process.argv[2], BASE = process.env.BASE || 'http://127.0.0.1:8123', URL0 = BASE + '/games/riichi.html', DB = 'http://127.0.0.1:9000', NS = 'ns=element-uno-default-rtdb', owner = { Authorization: 'Bearer owner' };
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m), TS = { '.sv': 'timestamp' };
const req = (p, method, v, headers) => fetch(`${DB}/${p}.json?${NS}`, { method, headers, body: v === undefined ? undefined : JSON.stringify(v) });
const seed = async (p, v) => assert.ok((await req(p, 'PUT', v, owner)).ok), dump = async (p) => (await req(p, 'GET', undefined, owner)).json();
const CUR = S.cur().key, AT = 'wt_rank/mj/' + CUR;                  /* 賽季照今天的日期，不寫死 */
const many = (list, t = Date.now()) => Object.fromEntries(list.map(([name, s, lv = '111'], i) => ['seed' + i, { n: name, s, w: R.weigh('mj', s, [...lv].map(Number)), lv, t: t - 1000 + i }]));
const W = (s, ...lv) => R.num(R.weigh('mj', s, lv)), esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** mode：ok 照規則走、deny 規則還沒發布、down 連不上；db.drop 讓下一次寫入「有寫進去但回應掉了」，db.lose 讓下一次寫入整個失敗 */
async function open(browser, { size = [390, 844], q = '', gm = false, name, ...st } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true, isMobile: size[0] < 900 }), db = { mode: 'ok', puts: 0, ...st }, errs = [];
  await fake(ctx, gm, new URL(BASE).hostname);
  await ctx.route(/firebaseio\.com\/(wt_rank|(ss\/\w+\/)?mj_rank)\//, async (r) => {
    const u = new URL(r.request().url()), h = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' }, m = r.request().method();
    if (db.mode === 'down') return r.abort(); if (db.mode === 'deny') return r.fulfill({ status: 401, headers: h, body: '{"error":"Permission denied"}' });
    if (m === 'PUT') { db.puts++; if (db.lose) { db.lose = 0; return r.abort(); } }
    const a = await fetch(DB + u.pathname + (u.search ? u.search + '&' : '?') + NS, { method: m, body: r.request().postData() || undefined }), body = await a.text();
    if (m === 'PUT' && db.drop) { db.drop = 0; return r.abort(); }
    return r.fulfill({ status: a.status, headers: { ...h, 'content-type': 'application/json' }, body });
  });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript(([k, nm]) => { const f = window.setTimeout; window.setTimeout = (g, ms, ...a) => f(g, (ms || 0) > 3000 ? ms : (ms || 0) / k, ...a); if (nm) localStorage.setItem('jutor_lb_name', nm); }, [25, name]);
  await p.goto(URL0 + q); await p.waitForSelector('.plaque', { state: 'attached' }); return { ctx, p, db, errs };
}
const shot = async (p, name) => { if (OUT) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(OUT, name + '.png') }); } };
const text = (p, sel, re) => p.waitForFunction(([s, r]) => { const e = document.querySelector(s); return e && new RegExp(r).test(e.textContent); }, [sel, re.source], { timeout: 8000 }).catch(async () => assert.match(await p.locator(sel).first().textContent(), re));
/** 從開始畫面選場長與對手，開打並由電腦邏輯替玩家打完整場，停在總成績；give＝把最終點數改成指定的值（只為了讓測試結果固定） */
async function match(p, len, lv, give) {
  await p.click(`[data-do="set:len:${len}"]`); for (const i of [0, 1, 2]) await p.click(`[data-do="set:lv${i}:${lv[i]}"]`);
  await p.click('[data-do=start]');
  for (let k = 0; k < 6000; k++) {
    const s = await p.evaluate(() => { const J = JutorRiichi, G = J.G, v = RiichiCore.viewOf(G, 0); if (G.phase === 'over' || G.phase === 'end') return G.phase; if (v.options && !J.thinking && !RiichiShow.peeking) J.play(RiichiAI.decide(v, 'mid')); return ''; });
    if (s && await p.locator('#modal [data-do=next], #modal [data-do=final]').count()) { if (s === 'over') break; await p.click('#modal [data-do=next]'); } else await p.waitForTimeout(5);
  }
  if (give !== undefined) await p.evaluate((x) => { JutorRiichi.G.final.scores[0] = x; }, give);
  await p.click('#modal [data-do=final]'); return p.evaluate(() => JutorRiichi.G.final.scores[0]);
}

(async () => {
  const part = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, '../firebase/' + f + '.database.rules.json'), 'utf8')).rules, rules = JSON.stringify({ rules: { ...part('riichi'), ...part('rank_weight') } });
  assert.ok((await fetch(`${DB}/.settings/rules.json?${NS}`, { method: 'PUT', headers: owner, body: rules })).ok, '載入規則'); await seed('', null);

  { const row = { rk: { n: '小明', s: 86, w: 100, lv: '013', r: 3, t: TS }, hf: { n: '小明', s: 43, w: 52, lv: '1', r: 6, o: 20, sd: 77, t: TS }, mj: { n: '小明', s: 43200, w: 51840, lv: '111', t: TS } }; let i = 0; const id = () => 'rule-' + i++, st = async (p, m, v) => (await req(p, m, v)).status;
    for (const g of Object.keys(R.BOARDS)) for (const base of [`wt_rank/${g}/2027Q1`, `wt_rank/${g}/2031Q4`]) {
      const good = row[g], at = `${base}/${id()}`; assert.equal(await st(at, 'PUT', good), 200, base);
      assert.equal(await st(at, 'PUT', { ...good, s: 200 }), 401, '不能改寫'); assert.equal(await st(at, 'DELETE'), 401, '不能刪除'); assert.equal(await st(at + '/w', 'PUT', 99900), 401, '不能改單一欄位'); assert.equal(await st(at, 'PATCH', { s: 200 }), 401);
      assert.equal(await st(base, 'DELETE'), 401, '不能清空整張榜'); assert.equal(await st(base, 'PUT', { x: good }), 401, '不能整榜覆蓋');
      const bads = [{ n: '' }, { n: '一二三四五六七八九十甲乙丙' }, { n: '<b>' }, { n: 5 }, { s: 0 }, { s: -100 }, { s: '100' }, { s: R.BOARDS[g].max + 100 }, { w: good.s * 3 + 2 }, { w: Math.floor(good.s / 2) - 2 }, { w: good.w + 0.5 }, { w: '100' }, { lv: '4' }, { lv: '4'.repeat(good.lv.length) }, { lv: '11' }, { lv: 1 }, { t: 1 }, { t: Date.now() + 9e6 }, { more: 1 }, { n: null }, { s: null }, { w: null }, { lv: null }, { t: null }];
      if (g === 'mj') bads.push({ s: 150, w: 180 }, { r: 3 }, { o: 1 }); else bads.push({ r: null }, { r: 5 }, { r: '3' }); if (g === 'rk') bads.push({ r: 6 }, { o: 1 }, { sd: 1 }); if (g === 'hf') bads.push({ r: 1 }, { o: -1 }, { sd: 1.5 }, { lv: '111' });
      for (const bad of bads) assert.equal(await st(`${base}/${id()}`, 'PUT', { ...good, ...bad }), 401, base + JSON.stringify(bad));
      for (const r of R.BOARDS[g].rounds || []) assert.equal(await st(`${base}/${id()}`, 'PUT', { ...good, r }), 200, g + r);
      for (const k of [0.5, 3]) assert.equal(await st(`${base}/${id()}`, 'PUT', { ...good, s: R.BOARDS[g].max, w: R.BOARDS[g].max * k }), 200, '上限'); assert.equal(await st(`${base}/${'x'.repeat(41)}`, 'PUT', good), 401, '紀錄代號太長');
      assert.equal((await fetch(`${DB}/${base}.json?${NS}&orderBy="w"&limitToLast=5`)).status, 200, '可以依加權分查詢');
    }
    for (const bad of ['wt_rank/rv/2027Q1', 'wt_rank/mj/2027Q5', 'wt_rank/mj/2027-01', 'wt_rank/mjx/2027Q1', 'ss/2027Q1/wt_rank/mj']) assert.equal(await st(`${bad}/${id()}`, 'PUT', row.mj), 401, bad);
    for (const p of ['wt_rank', 'wt_rank/mj']) for (const m of ['GET', 'DELETE']) assert.equal(await st(p, m), 401, m + p);
    assert.equal(await st('mj_rank/d1/' + id(), 'PUT', { n: '小明', s: 43200, t: TS }), 200, '原有的規則不受影響'); await seed('', null);
    ok('安全規則：三款都只能新增合格的紀錄，不能改寫、刪除、清空；沒有難度或加權分不合理的寫不進去'); }

  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    { const { ctx, p, errs } = await open(browser), row = await p.evaluate(() => [...document.querySelectorAll('#modal .row.stick button:not(.plaque)')].map((b) => b.dataset.do));
      assert.deepEqual(row, ['rules', 'snd', 'start'], '開始畫面沒有多一顆同層按鈕'); await text(p, '.plaque', /^🏆 加權總榜還沒有人上榜，搶第一吧/); await shot(p, 'rank_home_empty');
      const b = await p.locator('.plaque').boundingBox(), s = await p.locator('[data-do=start]').boundingBox(); assert.ok(b.y >= s.y + s.height && b.height >= 44 && b.y + b.height <= 844, '牌匾在按鈕列正下方');
      await seed(AT, { ...many([['小明', 61200, '333'], ['<img src=x onerror=alert(1)>', 58000], ['小安', 78100, '000'], ['靠北', 90000]]), nolv: { n: '沒有難度', s: 99900, t: Date.now() }, old: { n: '上一季', s: 99900, w: 199800, lv: '333', t: S.cur().start - 1 } });
      await p.reload(); for (const [i, l] of [['0', 'master'], ['1', 'mid'], ['2', 'hard']]) { await p.click(`[data-do="set:lv${i}:${l}"]`); await text(p, '.plaque', /^🏆 加權總榜本季榜首 小明/); } await shot(p, 'rank_home');
      await p.click('.plaque'); await text(p, '#rkRank', new RegExp(`小明${esc(`原始 61,200 點・${R.tag('mj', [3, 3, 3])}${W(61200, 3, 3, 3)}`)}`)); assert.deepEqual(await p.locator('#rkRank .rk-nm').allInnerTexts(), ['小明', 'img src=x on', '小安'], '依加權分排：原始分最高的小安打的是幼年，排最後；沒有難度、上一季的不計入'); assert.equal(await p.locator('#rkRank img').count(), 0, '名字不會變成 HTML'); assert.doesNotMatch(await p.textContent('#rkRank'), /靠北/); assert.match(await p.textContent('#rkRank'), /第 \d 季/); await shot(p, 'rank_panel');
      assert.equal(await p.locator('.lb .seg button').count(), 0, '只有一張榜，沒有分榜可切換'); assert.ok((await p.textContent('.lb')).includes(R.table('mj')), '寫出各難度權重');
      await p.click('[data-js-hall]'); await p.waitForSelector('.js-hall'); await p.click('.js-hall .x');
      await p.click('[data-do=home]'); await p.waitForSelector('.hero'); assert.deepEqual(errs, []); await ctx.close(); ok('牌匾：不多按鈕、換對手還是同一張榜；點開是加權總榜，每列有加權分、原始分、難度標籤'); }

    { await seed(AT, null); const { ctx, p, db, errs } = await open(browser), s = await match(p, 'one', ['master', 'mid', 'hard'], 43200); assert.equal(s, 43200);
      const mix = W(43200, 1, 2, 3); await text(p, '#rkBox', new RegExp(esc(`排行榜・加權 ${mix} 分43,200 點・${R.tag('mj', [1, 2, 3])}可以排第 1 名`))); await p.locator('#rkBox').scrollIntoViewIfNeeded(); await shot(p, 'rank_claim');
      await p.click('[data-do=rksend]'); await text(p, '.rke', /請輸入名字/); await p.fill('#rkName', '靠 北'); await p.click('[data-do=rksend]'); await text(p, '.rke', /不適當/); assert.equal(db.puts, 0, '擋下來的名字沒有送出');
      db.lose = 1; await p.fill('#rkName', ' <b>阿鳩 '); await p.click('[data-do=rksend]'); await text(p, '.rke', /還沒登榜/); assert.equal(await dump(AT), null);
      db.drop = 1; await p.press('#rkName', 'Enter'); await text(p, '#rkBox', new RegExp(`已登上排行榜！.*b阿鳩.*${mix}`)); await shot(p, 'rank_done');
      const got = Object.values(await dump(AT)); assert.equal(got.length, 1, '回應掉了、重送，都只有一筆'); assert.deepEqual([got[0].n, got[0].s, got[0].w, got[0].lv, Object.keys(got[0]).sort().join()], ['b阿鳩', 43200, R.weigh('mj', 43200, [1, 2, 3]), '123', 'lv,n,s,t,w']);
      assert.equal(await p.locator('#rkBox tr.me').count(), 1); assert.equal(await p.locator('#rkName').count(), 0, '同一場不能再登一次');
      await p.click('[data-do=home]'); await text(p, '.plaque', /加權總榜本季榜首 b阿鳩/); await p.reload(); await p.waitForSelector('.plaque'); assert.equal(await p.locator('[data-do=resume]').count(), 0, '打完的場不能續玩再登一次'); assert.deepEqual(errs, []); await ctx.close();
      ok('登榜：打完一局、混搭難度取三家權重平均、名字檢查、失敗重送只有一筆、名字高亮、不能重複登'); }

    { await seed(AT, many(Array.from({ length: 10 }, (_, i) => ['高手' + i, 60000 - i * 1000, '333']))); const { ctx, p, errs } = await open(browser, { name: '小安' });
      await match(p, 'one', ['master', 'master', 'master'], 51000); await text(p, '#rkBox', /加權分再多 1 分就能進前十/); assert.equal(await p.locator('#rkName').count(), 0, '同分時先到的在前，擠不進去'); await shot(p, 'rank_miss');
      await p.click('[data-do=home]'); await match(p, 'one', ['master', 'master', 'master'], 51100); await text(p, '#rkBox', /可以排第 10 名/); assert.equal(await p.inputValue('#rkName'), '小安', '帶入上次的名字'); await p.click('[data-do=rksend]'); await text(p, '#rkBox', /已登上排行榜！/); await p.waitForFunction(() => document.querySelectorAll('#rkBox tbody tr').length === 10); assert.doesNotMatch(await p.textContent('#rkBox'), /高手9/);
      await p.click('[data-do=start]'); await p.waitForSelector('#modal', { state: 'hidden' }); await p.evaluate(() => JutorRiichi.home()); await match(p, 'one', ['master', 'master', 'master'], -1200); await text(p, '#rkBox', /大於 0 才能登榜/); assert.deepEqual(errs, []); await ctx.close(); ok('只取前十名：差一點會寫差幾點、負分不能登'); }

    { await seed(AT, null); const { ctx, p, db, errs } = await open(browser, { size: [820, 1106] }), s = await match(p, 'east', ['easy', 'easy', 'easy']); if (s > 0) { await p.fill('#rkName', '真打完'); await p.click('[data-do=rksend]'); await text(p, '#rkBox', /已登上排行榜！/); assert.equal(Object.values(await dump(AT)).find((x) => x.n === '真打完').s, s); } else assert.equal(db.puts, 0);
      assert.deepEqual(errs, []); await ctx.close(); ok(`東風戰從頭打到尾，登榜的就是總成績的最終點數（${s}）`); }

    { const { ctx, p, db, errs } = await open(browser, { gm: true, name: '小安' }); await p.waitForSelector('.lab');
      const over = await p.evaluate(() => { let g = RiichiCore.newGame({ seed: 7, rules: { length: 'one' } }), k = 0; while (g.phase !== 'over' && k++ < 900) { const s = g.phase === 'call' ? RiichiCore.waiting(g)[0] : g.turn, r = RiichiCore.apply(g, RiichiAI.decide(RiichiCore.viewOf(g, s), 'easy')); if (!r.ok) throw new Error(r.code); g = r.s; } g.final.scores[0] = 77700; return g; });
      await p.evaluate((g) => JutorRiichi.demo(g), over); await p.click('#modal [data-do=final]'); await p.waitForSelector('.res'); assert.equal(await p.locator('#rkBox, #rkName').count(), 0);
      assert.equal(db.puts, 0); assert.deepEqual(errs, []); await ctx.close(); ok('測試模式與教學：總成績沒有登榜欄位，也不寫資料庫'); }

    for (const [mode, re] of [['deny', /還沒開通，不影響遊戲/], ['down', /連不上排行榜，不影響遊戲/]]) {
      const { ctx, p, errs } = await open(browser, { mode }); await p.waitForTimeout(200); await text(p, '.plaque', /^🏆 加權總榜排行榜›/); await p.click('.plaque'); await text(p, '#rkRank', re); await shot(p, 'rank_' + mode); await p.click('[data-do=home]');
      await match(p, 'one', ['easy', 'easy', 'easy'], 30000); await text(p, '#rkBox', re); assert.equal(await p.locator('#rkName').count(), 0); await p.click('[data-do=start]'); await p.waitForSelector('#hand button'); assert.deepEqual(errs, []); await ctx.close(); }
    ok('規則還沒發布、連不上：牌匾與結算照常顯示，遊戲可以繼續');

    /* 換季：模擬日期走到新一季的第 3 天。一次是 2027Q1（上一季是封存的舊分榜），一次是今天的下一季（上一季也是加權榜） */
    for (const [k, last, re] of [['2027Q1', 'mj_rank/d2', /阿鳩52,000 點/], [S.nextKey(CUR), `wt_rank/mj/${S.prevKey(S.nextKey(CUR))}`, new RegExp(esc(`阿鳩${W(52000, 1, 1, 1)} 分（原始 52,000 點`))]]) {
      const start = S.info(k).start, q = '?season_now=' + new Date(start + 2 * 864e5 + 9 * 3600e3).toISOString().slice(0, 10), before = start - 864e5; await seed('mj_rank', null); await seed('wt_rank', null); await seed('wt_rank/mj/' + k, many([['新年好', 35000]], start + 9e7));
      let o = await open(browser, { q }); await text(o.p, '.plaque', /本季榜首 新年好/); await o.p.waitForTimeout(500); if (k === '2027Q1') assert.equal(await o.p.evaluate(() => [...document.body.children].filter((e) => e.shadowRoot && e.shadowRoot.querySelector('.jc')).length), 0, '2026Q4 還沒有完整一季的榜，沒人上榜就不播典禮'); assert.deepEqual(o.errs, []); await o.ctx.close();
      await seed(last, many([['阿鳩', 52000], ['小安', 41000]], before)); o = await open(browser, { q }); await o.p.waitForFunction(() => [...document.body.children].some((e) => e.shadowRoot && e.shadowRoot.querySelector('.jc')), null, { timeout: 8000 }); await shot(o.p, 'rank_ceremony_' + k);
      await o.p.locator('.jc .skip').click(); await o.p.waitForFunction(() => ![...document.body.children].some((e) => e.shadowRoot && e.shadowRoot.querySelector('.jc'))); await o.p.click('.plaque'); await o.p.waitForSelector('[data-js-hall]'); await o.p.click('[data-js-hall]'); await o.p.waitForSelector('.js-hall .pod'); assert.match(await o.p.locator('.js-hall').textContent(), re); await shot(o.p, 'rank_hall_' + k); assert.deepEqual(o.errs, []); await o.ctx.close();
    }
    ok('換季：日期一到就自動換到新一季的榜，名人堂看得到上一季前三（含封存的舊分榜）');

    for (const size of [[390, 664], [320, 568], [844, 340], [1280, 800]]) { const { ctx, p } = await open(browser, { size }); await text(p, '.plaque', /加權總榜/);
      const bad = await p.evaluate(() => { const s = document.querySelector('.sheet'), r = s.getBoundingClientRect(), b = document.querySelector('.plaque').getBoundingClientRect(); return [s.scrollWidth > s.clientWidth, b.right > r.right, b.bottom > innerHeight, b.height < 44, b.width < 90]; }); assert.deepEqual(bad, [false, false, false, false, false], size.join()); await shot(p, 'rank_home_' + size[0]); await p.click('.plaque'); await p.waitForSelector('#rkRank'); assert.ok(await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollWidth <= s.clientWidth; }), size.join()); await ctx.close(); }
    ok('各種尺寸：牌匾不用捲動就看得到，不超出畫面');
  } finally { await browser.close(); }
  console.log('Riichi leaderboard e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
