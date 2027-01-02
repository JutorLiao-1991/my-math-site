/* 鳩特花牌的加權總榜（不在 CI 跑）：打完一場填名字登榜（帶難度與局數）、榜單每列的加權分／原始分／難度標籤、不該登榜的對局、規則沒發布。
   前置：python3 -m http.server 8123 與本機 Firebase 模擬器 127.0.0.1:9000（全程不連正式資料庫）。
   執行：node tests/e2e_hanafuda_rank.cjs [截圖資料夾] */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('./pw_app.cjs');
const S = require('../games/season.js'), W = require('../games/rank_weight.js'), rules = require('./emu_rules.cjs');
const OUT = process.argv[2], DB = 'http://127.0.0.1:9000', NS = 'ns=element-uno-default-rtdb', owner = { Authorization: 'Bearer owner' }, CUR = S.cur().key, AT = 'wt_rank/hf/' + CUR;
const seed = async (p, v) => assert.ok((await fetch(`${DB}/${p}.json?${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify(v) })).ok), dump = async (p) => (await fetch(`${DB}/${p}.json?${NS}`, { headers: owner })).json();
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

(async () => {
  await rules(['rank_weight']); await seed('', null);
  const browser = await chromium.launch(), errs = [];
  const open = async ({ size = [390, 844], deny } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: 'reduce' }), puts = [], h = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' };
    await ctx.route(/googleapis|gstatic|firebaseio|firebasedatabase/, async (r) => {
      const u = new URL(r.request().url()), m = r.request().method(); if (!/^\/(wt_rank|hanafuda_rank|ss)\//.test(u.pathname)) return r.abort(); if (m === 'PUT') puts.push(u.pathname);
      if (deny) return r.fulfill({ status: 401, headers: h, body: '{"error":"Permission denied"}' });
      const a = await fetch(DB + u.pathname + (u.search ? u.search + '&' : '?') + NS, { method: m, body: r.request().postData() || undefined }); return r.fulfill({ status: a.status, headers: { ...h, 'content-type': 'application/json' }, body: await a.text() });
    });
    /* 牌局狀態包在頁面自己的範圍裡，測試時開一個讀取口 */
    await ctx.route('**/hanafuda_koikoi.html*', async (r) => { const x = await r.fetch(), b = await x.text(); assert.ok(b.includes('let G=null,')); return r.fulfill({ response: x, body: b.replace('let G=null,', 'window.__G=()=>G;let G=null,') }); });
    const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(e.message)); await p.goto('http://127.0.0.1:8123/games/hanafuda_koikoi.html?ceremony=0'); await p.waitForFunction(() => window.JutorRankWeight && typeof showFinal === 'function'); return { ctx, p, puts };
  };
  const shot = async (p, name) => { if (OUT) { await p.waitForTimeout(250); await p.screenshot({ path: path.join(OUT, name + '.png') }); } };
  /** 直接把一場的總文數設好、開結算畫面（打牌本身有別的測試） */
  const final = (p, diff, rounds, mine, foe, manual) => p.evaluate(([d, r, a, b, m]) => { newGame(d, r, 77); const g = window.__G(); g.totals = [a, b]; g.seedManual = !!m; showFinal(); }, [diff, rounds, mine, foe, manual]);
  const see = (p, sel, text) => p.waitForFunction(([s, t]) => { const e = document.querySelector(s); return e && e.textContent.includes(t); }, [sel, text], { timeout: 8000 }).catch(async () => assert.ok(false, text + '｜' + await p.locator(sel).first().textContent()));

  { const now = Date.now(), row = (nm, s, d, r, t = now) => ({ n: nm, s, lv: String(d), r, o: 5, sd: 9, w: W.weigh('hf', s, [d]), t });
    await seed(AT, { a: row('小明', 60, 3, 6), b: row('小安', 60, 0, 12), c: row('小美', 60, 1, 3), x: { n: '沒有難度', s: 999, t: now }, y: row('上一季的', 999, 3, 6, S.cur().start - 1) }); await seed(`ss/${CUR}/hanafuda_rank/d3_r6`, { z: { n: '舊頁面', s: 999, o: 1, sd: 1, t: now } });
    const { ctx, p } = await open(); await p.evaluate(() => showRank()); await see(p, '#rkView', '小明');
    assert.deepEqual(await p.locator('#rkView .rk-row').evaluateAll((l) => l.map((e) => [e.querySelector('.rk-nm').firstChild.textContent, e.querySelector('.rk-nm small').textContent, e.querySelector('.rk-pt').textContent])),
      [['小明', 60, 3, 6], ['小美', 60, 1, 3], ['小安', 60, 0, 12]].map(([nm, s, d, r]) => [nm, `${W.tag('hf', [d])}・${r} 局`, `${W.num(W.weigh('hf', s, [d]))} 分原始 ${s} 文`]), '原始分相同，依對手難度排；上一季、沒有難度、舊頁面的不計入');
    assert.equal(await p.locator('#modal .opts').count(), 0, '只有一張榜，沒有分榜可切換'); assert.ok((await p.locator('#modal').textContent()).includes(W.table('hf'))); await shot(p, 'hf_rank'); await ctx.close(); ok('排行榜：一張加權總榜，每列有加權分、原始分、難度標籤'); }

  { const { ctx, p, puts } = await open(), w = W.weigh('hf', 47, [2]); await final(p, 2, 6, 47, 20); await p.waitForSelector('#rkName'); await see(p, '#rkBox', `加權 ${w} 分（47 文・${W.tag('hf', [2])}）`);
    await p.fill('#rkName', '靠 北'); await p.click('[data-act=rksubmit]'); await p.waitForTimeout(200); assert.equal(puts.length, 0); await p.fill('#rkName', '阿鳩'); await shot(p, 'hf_claim'); await p.click('[data-act=rksubmit]'); await see(p, '#rkBox', '已登上排行榜！'); await p.waitForSelector('.rk-row.me'); await shot(p, 'hf_claimed');
    const mine = Object.values(await dump(AT)).filter((x) => x.n === '阿鳩'); assert.equal(mine.length, 1); const { t, ...v } = mine[0]; assert.ok(Math.abs(t - Date.now()) < 60e3); assert.deepEqual(v, { n: '阿鳩', s: 47, w, lv: '2', r: 6, o: 20, sd: 77 }); await ctx.close(); ok('登榜：帶原始分、加權分、難度、局數，只多一筆'); }

  { const { ctx, p, puts } = await open({ size: [1180, 820] }); await final(p, 3, 6, 90, 0, true); await see(p, '#rkBox', '手動輸入牌局編號的對局不列入排行榜'); await final(p, 3, 6, 0, 9); await see(p, '#rkBox', '這場沒有得分'); assert.equal(await p.locator('#rkName').count(), 0); assert.equal(puts.length, 0); await p.evaluate(() => showRank()); await see(p, '#rkView', '阿鳩'); await shot(p, 'hf_rank_wide'); await ctx.close(); ok('手動輸入牌局編號、沒有得分：不能登榜'); }

  { const { ctx, p } = await open({ deny: true }); await p.evaluate(() => showRank()); await see(p, '#rkView', '還沒開通'); await final(p, 1, 3, 20, 3); await see(p, '#rkBox', '還沒開通'); assert.equal(await p.locator('#rkName').count(), 0); await ctx.close(); ok('規則還沒發布：寫明還沒開通，遊戲照常'); }
  assert.deepEqual(errs, []); await browser.close(); console.log('Hanafuda leaderboard e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
