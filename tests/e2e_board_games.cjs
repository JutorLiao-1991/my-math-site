/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：從首頁點進三款遊戲，用觸控完整玩完並檢查結算。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_board_games.cjs [截圖資料夾] */
'use strict';
const assert = require('node:assert/strict'), { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8123', OUT = process.argv[2];
(async () => {
  const browser = await chromium.launch(), errors = [];
  /* 計時器加速二十倍，只為了縮短測試時間 */
  const open = async (name, title) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
    await ctx.route(/firebaseio|googleapis|gstatic/, r => r.abort());
    await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / 20, ...a); });
    const p = await ctx.newPage(); p.on('pageerror', e => errors.push(name + ': ' + e));
    await p.goto(BASE + '/index.html'); await p.tap('[data-category=games]'); await p.locator('.card', { hasText: title }).first().tap(); await p.waitForURL('**/games/' + name + '*');
    return p;
  };
  const act = (p, a) => p.tap(`#modal [data-act="${a}"]`), over = p => p.locator('.finish').isVisible(), shot = (p, n) => OUT ? p.screenshot({ path: `${OUT}/${n}.png` }) : null;
  async function duel(name, title, one) {
    const p = await open(name, title), turns = () => p.locator('#kifu li').count();
    const mine = () => p.waitForFunction(() => document.querySelector('.finish') || !document.querySelector('#hintBtn').disabled);
    /* 規則、提示、悔棋 */
    await act(p, 'menurules'); assert.ok(await p.locator('ol.rules li').count() >= 4); await act(p, 'menu');
    await act(p, 'setup'); await p.tap('#modal [data-k=level][data-v="0"]'); await act(p, 'startai');
    await p.tap('#hintBtn'); await p.waitForSelector('.point.goal');
    const step = async () => {
      await mine(); if (await over(p)) return false;
      if (one) { await p.locator('.point.target').first().tap(); return true; }
      const s = await p.evaluate(() => { const E = WatermelonEngine, b = [...document.querySelectorAll('.point')].map(e => +e.dataset.v || 0), side = document.querySelector('#self').classList.contains('active') ? 1 : -1; return E.think({ b, side, quiet: 0 }, { level: 2, history: [] }); });
      const f = s >> 5, t = s & 31; if (!await p.locator(`[data-sq="${f}"].selected`).count()) await p.tap(`[data-sq="${f}"]`); assert.ok(await p.locator(`[data-sq="${t}"].target`).count()); await p.tap(`[data-sq="${t}"]`); return true;
    };
    await step(); await mine(); assert.ok(await turns() >= 2); await p.tap('#undoBtn'); await mine(); assert.equal(await turns(), 0);
    /* 重新整理後續局 */
    await step(); await mine(); const n = await turns(); await p.reload(); await act(p, 'resume'); await mine(); assert.equal(await turns(), n); await shot(p, name);
    while (await step()); console.log(name, 'vs AI:', (await p.textContent('.finish')).replace(/\s+/g, ' ')); await p.waitForTimeout(300); await shot(p, name + '_finish');
    const rec = await p.evaluate(k => JSON.parse(localStorage.getItem(k + '_record')), one ? 'rv' : 'wm'); assert.equal(rec[0].w + rec[0].l + rec[0].d, 1);
    /* 同機雙人完整一局，再測重開與認輸 */
    await act(p, 'menu'); await act(p, 'pvp'); while (await step()); console.log(name, 'pvp:', (await p.textContent('.finish')).replace(/\s+/g, ' '));
    await act(p, 'again'); await step(); await p.tap('#restartBtn'); await act(p, 'again'); assert.equal(await turns(), 0); await p.tap('#resignBtn'); await act(p, 'resignyes'); await p.waitForSelector('.finish');
  }
  /* 十字戲一局很長：前段用真實觸控，之後改在頁面內連點到結束 */
  async function ludo(name, menu, seats, bots, resume) {
    const p = await open('ludo', '鳩特英國十字戲'); await p.emulateMedia({ reducedMotion: 'reduce' });
    const taps = async n => {
      for (let i = 0; i < n; i++) {
        await p.waitForFunction(() => document.querySelector('#dice.ready') || document.querySelector('.tok.can'));
        if (await p.locator('#dice.ready').count()) await p.tap('#dice'); else await p.locator('.tok.can').first().tap({ force: true });
      }
    };
    await act(p, menu[0]); for (const [k, v] of menu[1]) await p.tap(`#modal [data-k=${k}][data-v="${v}"]`); await act(p, 'start');
    assert.equal(await p.locator('#seats li').count(), seats); assert.equal(await p.locator('#seats li', { hasText: '鳩特' }).count(), bots); await taps(12);
    if (resume) { const s = await p.evaluate(() => localStorage.getItem('ld_save')); assert.ok(JSON.parse(s).log.length > 5); await p.reload(); await act(p, 'resume'); await taps(12); await shot(p, 'ludo'); }
    await p.evaluate(() => setInterval(() => { const c = [...document.querySelectorAll('#dice.ready:enabled,.tok.can')]; if (c.length && !document.querySelector('.finish')) c[Math.floor(Math.random() * c.length)].click(); }, 4));
    await p.waitForSelector('.finish', { timeout: 80000 }); console.log(name, (await p.textContent('.finish')).replace(/\s+/g, ' ')); assert.equal(await p.locator('.places li').count(), seats); await p.waitForTimeout(300); if (resume) await shot(p, 'ludo_finish');
  }
  await Promise.all([duel('reversi', '鳩特黑白棋', true), duel('watermelon', '鳩特西瓜棋', false), 
    ludo('ludo 1+3 AI:', ['solo', [['total', 4]]], 4, 3, true), ludo('ludo 2+1 AI:', ['party', [['humans', 2], ['total', 3]]], 3, 1, false)]);
  await browser.close(); assert.deepEqual(errors, []); console.log('board games e2e passed');
})().catch(e => { console.error(e); process.exit(1); });
