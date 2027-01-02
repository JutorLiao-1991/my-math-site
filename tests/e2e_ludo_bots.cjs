/* 真瀏覽器：單機對電腦時，電腦擲的骰子照難度加權、真人的骰子均勻（不在 CI 跑，需要 playwright）。規則與連線的部分在 test_ludo_bots.cjs。
   在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_ludo_bots.cjs */
'use strict';
const assert = require('node:assert/strict'), { chromium } = require('./pw_app.cjs'), E = require('../games/ludo_engine.js'), BASE = process.env.BASE || 'http://127.0.0.1:8123', LUCK = ['非常差', '比較差', '正常'], LV = ['嬰兒', '青年', '大師'];
const mean = c => c.reduce((n, x, i) => n + x * (i + 1), 0) / c.reduce((a, b) => a + b, 0), fits = (c, w, what) => { const n = c.reduce((a, b) => a + b, 0), sum = w.reduce((a, b) => a + b, 0); c.forEach((x, i) => { const p = w[i] / sum; assert.ok(Math.abs(x / n - p) < 4.5 * Math.sqrt(p * (1 - p) / n), `${what} 擲出 ${i + 1}：${x}/${n}`); }); };
(async () => {
  const browser = await chromium.launch(), errors = [];
  await Promise.all([0, 1, 2].map(async lv => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' }); await ctx.route(/firebaseio\.com|googleapis|gstatic/, r => r.abort());
    await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, ms > 20 ? 1 : ms, ...a); });
    const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.message)); await p.goto(BASE + '/games/ludo.html'); await p.click('#modal [data-act=solo]'); await p.click(`#modal [data-act][data-k=level][data-v="${lv}"]`); await p.click('#modal [data-k=total][data-v="2"]');
    /* 難度介紹只說骰運，不寫機率或參數 */
    const note = (await p.locator('#modal .note').allTextContents()).find(t => /骰骰子的運氣/.test(t)) || ''; assert.match(note, new RegExp('^骰骰子的運氣' + LUCK[lv])); assert.doesNotMatch(note, /\d|%|機率|權重|期望|失誤/); const rule = await p.evaluate(() => { const b = document.querySelector('#rulesBtn,[data-act=rules]'); return b ? (b.click(), document.querySelector('#modal').textContent) : ''; }); assert.match(rule, /嬰兒鳩特骰骰子的運氣非常差，青年鳩特比較差，大師鳩特正常/); assert.doesNotMatch(rule, /%|機率|權重|期望值|失誤/); await p.reload(); await p.click('#modal [data-act=solo]'); await p.waitForSelector(`#modal [data-k=level][data-v="${lv}"][aria-pressed=true]`);
    /* 每次紀錄變動就記下新的一筆「誰擲了幾點」；即刻出發的 6 不算 */
    await p.evaluate(() => { window.__c = { me: [0, 0, 0, 0, 0, 0], bot: [0, 0, 0, 0, 0, 0] }; window.__games = 0; let last = []; const K = document.querySelector('#kifu'), red = 'rgb(214, 60, 48)';
      new MutationObserver(() => { const now = [...K.children].map(li => li.firstChild.style.backgroundColor + '|' + li.textContent); let k = Math.min(last.length, now.length); while (k && last.slice(-k).join('\n') !== now.slice(0, k).join('\n')) k--; for (const x of now.slice(k)) { const m = /\|擲 (\d)/.exec(x); if (m) window.__c[x.startsWith(red) ? 'me' : 'bot'][m[1] - 1]++; } last = now; }).observe(K, { childList: true });
      setInterval(() => { const again = document.querySelector('#modal:not([hidden]) [data-act=again]'); if (again) { window.__games++; last = []; return again.click(); } const d = document.querySelector('#dice.ready'), t = [...document.querySelectorAll('.tok.can')]; if (d) d.click(); else if (t.length) t[Math.floor(Math.random() * t.length)].click(); }, 4); });
    await p.click('#modal [data-act=start]'); await p.waitForFunction(() => window.__c.bot.reduce((a, b) => a + b, 0) > 350 && window.__c.me.reduce((a, b) => a + b, 0) > 350, null, { timeout: 100000 }); const c = await p.evaluate(() => window.__c);
    fits(c.bot, E.BOT_DICE[lv], LV[lv]); fits(c.me, [1, 1, 1, 1, 1, 1], '真人'); console.log(`ok 單機 ${LV[lv]}：電腦期望 ${mean(c.bot).toFixed(2)}（${c.bot}），真人 ${mean(c.me).toFixed(2)}（${c.me}）`);
  }));
  await browser.close(); assert.deepEqual(errors, []); console.log('Ludo bots e2e passed');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
