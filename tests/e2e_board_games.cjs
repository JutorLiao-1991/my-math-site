/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：從首頁點進三款遊戲，用觸控完整玩完並檢查結算。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_board_games.cjs [截圖資料夾] */
'use strict';
const assert = require('node:assert/strict'), { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8123', OUT = process.argv[2];
(async () => {
  const browser = await chromium.launch(), errors = [];
  /* 計時器加速二十倍，只為了縮短測試時間 */
  const open = async (name, title, fast = true, size = [390, 844]) => {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true });
    await ctx.route(/firebaseio|googleapis|gstatic/, r => r.abort());
    if (fast) await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / 20, ...a); });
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
  /* emoji 互動：不加速，實際量冷卻、換圖、淡出、位置與不擋棋盤 */
  async function emoji(name, title, menu, humans, bots, size) {
    const p = await open(name, title, false, size), tag = name + size[0], bub = id => p.locator(`.je-bubble[data-player="${id}"]`), n = q => p.locator(q).count();
    await act(p, menu[0]); for (const [k, v] of menu[1] || []) await p.tap(`#modal [data-k=${k}][data-v="${v}"]`); if (menu[2]) await act(p, menu[2]);
    await p.waitForSelector('.je-btn'); assert.deepEqual((await p.locator('.je-btn').evaluateAll(b => b.map(x => x.dataset.player))).sort(), [...humans].sort(), '只有真人有按鈕');
    const say = async (id, e) => { await p.tap(`.je-btn[data-player="${id}"]`); await p.waitForTimeout(170); const m = await p.locator('.je-menu').boundingBox(); assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.width <= size[0] && m.y + m.height <= size[1], '選單在畫面內'); await p.tap(`.je-menu [data-emoji="${e}"]`); assert.equal(await p.locator('.je-menu').isVisible(), false); };
    for (const b of await p.locator('.je-btn').all()) { const r = await b.boundingBox(); assert.ok(r.width >= 44 && r.height >= 44); assert.match(await b.getAttribute('aria-label'), /.+送表情$/); assert.ok(r.x >= 0 && r.x + r.width <= size[0]); }
    await p.tap('.je-btn >> nth=0'); await shot(p, tag + '_emoji_menu'); assert.equal(await n('.je-menu button'), 12); await p.tap('.je-btn >> nth=0');
    const t0 = Date.now(); await say(humans[0], '👍'); await say(humans[0], '🦔'); assert.ok(Date.now() - t0 < 2000, '操作要在冷卻內完成'); assert.equal(await n('.je-bubble'), 1, '冷卻中不疊加');
    for (const id of humans.slice(1)) await say(id, '👍'); assert.equal(await n('.je-bubble'), humans.length, '不同玩家同時存在'); assert.equal(await bub(humans[0]).textContent(), '🦔'); await p.waitForTimeout(250); await shot(p, tag + '_emoji'); // 等泡泡定位
    /* 泡泡緊鄰自己的座位、尾巴水平對準標記；整層不攔截點擊 */
    for (const id of humans) {
      const d = await p.evaluate(i => { const el = document.querySelector(`.je-bubble[data-player="${i}"]`), b = el.getBoundingClientRect(), t = document.querySelector(`.je-btn[data-player="${i}"]`).parentElement.querySelector('.player-mark,.seat-dot').getBoundingClientRect(), hit = document.elementFromPoint(b.x + 30, b.y + 30); return { tail: b.x + parseFloat(getComputedStyle(el).getPropertyValue('--tx')) - (t.x + t.width / 2), gap: b.y > t.y ? b.y - t.bottom : t.y - b.bottom, block: !!(hit && hit.closest('.je-layer')) }; }, id);
      assert.ok(Math.abs(d.tail) < 8 && d.gap >= 0 && d.gap < 20 && !d.block, JSON.stringify(d));
    }
    await p.waitForFunction(() => !document.querySelector('.je-bubble')); const life = Date.now() - t0; assert.ok(life > 2400 && life < 6000, 'life ' + life);
    /* 開著選單點棋盤只關選單、不走棋 */
    await p.tap('.je-btn >> nth=0'); await p.waitForTimeout(250); await p.touchscreen.tap(...await p.evaluate(() => {
      const b = document.querySelector('#board').getBoundingClientRect(), m = document.querySelector('.je-menu').getBoundingClientRect(); // 找一格不在選單底下的落點（黑白棋的開局合法步）
      return [[.44, .31], [.31, .44], [.69, .56], [.56, .69], [.06, .94], [.94, .94]].map(([x, y]) => [b.x + b.width * x, b.y + b.height * y]).find(([x, y]) => x < m.left - 4 || x > m.right + 4 || y < m.top - 4 || y > m.bottom + 4);
    })); await p.waitForTimeout(400); assert.equal(await p.locator('.je-menu').isVisible(), false); assert.equal(await n('#kifu li'), 0);
    /* 對外 API：onSend 只在本機送出時觸發，showReaction 可指定任何座位，未知內容忽略 */
    const api = await p.evaluate(async () => {
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:150px;top:300px'; box.innerHTML = '<div>A</div><div>B</div>'; document.body.appendChild(box); const log = [], e = JutorEmoji.create({ muted: () => true, cooldown: 100, duration: 500, onSend: (...a) => log.push(a) });
      e.setPlayers([{ id: 'me', name: '甲', anchor: box.children[0], canSend: true }, { id: 'far', name: '乙', anchor: box.children[1], canSend: false }]);
      const r = [e.send('me', '😊'), e.send('far', '😊'), e.showReaction('far', '⏰'), e.showReaction('me', '😡'), e.showReaction('far', '<b>x</b>'), e.showReaction('none', '😊')], shown = [...document.querySelectorAll('.je-bubble')].map(b => b.dataset.player + b.textContent); e.destroy(); box.remove(); return { r, log, shown, left: document.querySelectorAll('.je-layer').length };
    });
    assert.deepEqual(api, { r: [true, false, true, true, false, false], log: [['😊', 'me']], shown: ['me😡', 'far⏰'], left: 1 });
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); console.log(tag, 'emoji ok, bots without button:', bots);
  }
  /* 進行畫面：常見手機尺寸（含工具列佔掉高度、最小的 320 寬）核心區一屏放完、按鈕夠大、表情按鈕沒被蓋住 */
  async function layout(name, title, menu, size) {
    const p = await open(name, title, false, size), tag = name + size.join('x'); for (const a of menu) await act(p, a); await p.waitForTimeout(450);
    const r = await p.evaluate(() => {
      const box = q => { const b = document.querySelector(q).getBoundingClientRect(); return { x: b.x, y: b.y, r: b.right, b: b.bottom, w: b.width, h: b.height }; }, top = e => { const b = e.getBoundingClientRect(), t = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2); return e.contains(t) || t === e; };
      return { board: box('#board'), say: box('#say'), tools: box('.game-tools'), over: document.documentElement.scrollWidth > innerWidth, small: [...document.querySelectorAll('.game-tools button,.je-btn,#dice')].filter(e => { const b = e.getBoundingClientRect(); return b.width < 44 || b.height < 44; }).map(e => e.className + e.textContent), hidden: [...document.querySelectorAll('.game-tools button:enabled,.je-btn,#dice')].filter(e => !top(e)).map(e => e.className + e.textContent), active: document.querySelectorAll('.player.active,.seat.active').length };
    });
    assert.equal(r.over, false, tag + ' 水平捲動'); assert.ok(r.board.x >= 0 && r.board.r <= size[0] && r.board.w >= 236, tag + JSON.stringify(r.board)); for (const k of ['board', 'say', 'tools']) assert.ok(r[k].b <= size[1], `${tag} ${k} 超出畫面 ${r[k].b}`);
    assert.deepEqual([r.small, r.hidden, r.active], [[], [], 1], tag);
    /* 旋轉後重新排版 */
    await p.setViewportSize({ width: 844, height: 390 }); await p.waitForTimeout(200); assert.ok(await p.evaluate(() => document.querySelector('#board').getBoundingClientRect().bottom <= innerHeight && document.documentElement.scrollWidth <= innerWidth), tag + ' 橫向'); await p.context().close();
  }
  /* 音效：靜音會記住；實際離線算出波形，最忙的情況也不爆音 */
  async function sound(name, title, menu, key) {
    const p = await open(name, title, false); assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'true'); for (const a of menu) await act(p, a);
    await p.tap('#sound'); assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'false'); assert.equal(await p.evaluate(k => JSON.parse(localStorage.getItem(k + '_prefs')).muted, key), true);
    await p.reload(); assert.equal(await p.getAttribute('#sound', 'aria-pressed'), 'false', '重新整理後仍靜音'); await act(p, 'resume'); await p.tap('#sound'); assert.equal(await p.evaluate(k => JSON.parse(localStorage.getItem(k + '_prefs')).muted, key), false);
    const peaks = await p.evaluate(async n => {
      const A = BoardGameAudio, pack = A.PACKS[n], render = async list => { const c = new OfflineAudioContext(1, 48000 * 5, 48000), o = A.chain(c); for (const [t, k, q] of list) pack[k](c, o, t, q || {}); const d = (await c.startRendering()).getChannelData(0); let m = 0; for (const x of d) m = Math.max(m, Math.abs(x)); return m; };
      const out = {}; for (const k of Object.keys(pack)) out[k] = await render([[.01, k, { n: 6, side: 1 }]]);
      out.busy = await render([...Object.keys(pack), ...Object.keys(pack)].slice(0, 14).map((k, i) => [.01 + i * .03, k, { n: 18, side: 1, corner: true }])); return out;
    }, name);
    for (const [k, v] of Object.entries(peaks)) assert.ok(v > .02 && v < .95, `${name}.${k} 峰值 ${v}`); console.log(name, 'sound ok, busiest peak', peaks.busy.toFixed(2)); await p.context().close();
  }
  const party = ['party', [['humans', 4], ['total', 4]], 'start'], mixed = ['party', [['humans', 2], ['total', 4]], 'start'];
  for (const z of [[390, 844], [844, 390]]) await Promise.all([emoji('reversi', '鳩特黑白棋', ['pvp'], ['white', 'black'], 0, z), emoji('watermelon', '鳩特西瓜棋', ['pvp'], ['white', 'black'], 0, z), emoji('ludo', '鳩特英國十字戲', z[0] < 400 ? party : mixed, z[0] < 400 ? ['0', '1', '2', '3'] : ['0', '2'], z[0] < 400 ? 0 : 2, z)]);
  await emoji('reversi', '鳩特黑白棋', ['setup', [], 'startai'], ['black'], 1, [391, 844]);
  const three = [['reversi', '鳩特黑白棋', ['pvp'], 'rv'], ['watermelon', '鳩特西瓜棋', ['pvp'], 'wm'], ['ludo', '鳩特英國十字戲', ['party', 'start'], 'ld']];
  for (const z of [[390, 844], [390, 664], [375, 553], [360, 640], [320, 568]]) await Promise.all(three.map(([n, t, m]) => layout(n, t, m, z))); console.log('layout ok');
  await Promise.all(three.map(g => sound(...g)));
  await Promise.all([duel('reversi', '鳩特黑白棋', true), duel('watermelon', '鳩特西瓜棋', false), 
    ludo('ludo 1+3 AI:', ['solo', [['total', 4]]], 4, 3, true), ludo('ludo 2+1 AI:', ['party', [['humans', 2], ['total', 3]]], 3, 1, false)]);
  await browser.close(); assert.deepEqual(errors, []); console.log('board games e2e passed');
})().catch(e => { console.error(e); process.exit(1); });
