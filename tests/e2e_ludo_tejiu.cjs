/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：十字戲「特鳩模式」——入口與開關、一般模式不受影響、開放期間與 GM 設定、十張卡各用一次、抽 2 選 1、防集火、落穴、版面、整局打完。
   用法：在專案根目錄開 python3 -m http.server 8123，再執行 node tests/e2e_ludo_tejiu.cjs [截圖資料夾]
   大部分情境用規則引擎造好局面、放進存檔後按「繼續」；整局那一段把計時器加速。外部連線一律擋掉；開放期間與 GM 名單用假的資料庫回應，不碰正式資料庫。 */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), { chromium } = require('playwright'), load = n => require(path.join(__dirname, '../games', n + '.js'));
const E = load('ludo_engine'), T = load('ludo_tejiu'), BASE = process.env.BASE || 'http://127.0.0.1:8123', OUT = process.argv[2], errors = [], B = -1, HOME = 56;
const make = ({ total = 4, pos = {}, give = {}, draw = [], rush = false, tj = {} } = {}) => { const s = E.start(total, rush); for (const p of s.seats) if (pos[p]) s.pos[p] = pos[p].slice(); const r = T.init(s, 7, { give, draw }); for (const [k, v] of Object.entries(tj)) r.tj[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...r.tj[k], ...v } : v; return r; };
(async () => {
  const browser = await chromium.launch(), shot = (p, n) => OUT ? p.screenshot({ path: `${OUT}/${n}.png` }) : null, act = (p, a, more = '') => p.tap(`#modal [data-act="${a}"]${more}`);
  /* 假的資料庫：只有 CODE 是 GM；db.win 是開放期間。gm＝這台裝置輸入過的同步碼（預設是 GM） */
  const CODE = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG', OTHER = 'JTZZZZYYYYXXXXWWWWVVVVUUUUTTTT', TPE = (n = 0) => new Date(Date.now() + 8 * 36e5 + n * 864e5).toISOString().slice(0, 10);
  const open = async ({ size = [390, 844], q = '', save, humans = [0], die, fast, level = 1, still, gm = CODE, db = { win: null, puts: [] }, at, prefs } = {}) => {
    const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: true, isMobile: true, deviceScaleFactor: OUT ? 2 : 1, reducedMotion: fast || still ? 'reduce' : 'no-preference', timezoneId: 'America/Los_Angeles' }); // 裝置時區不是台北也要照台北時間
    await ctx.route(/firebaseio\.com|googleapis|gstatic/, r => {
      const u = new URL(r.request().url()), json = v => r.fulfill({ contentType: 'application/json', body: JSON.stringify(v) }); if (!u.host.includes('firebaseio')) return r.abort(); if (db.off) return r.abort();
      if (u.pathname === '/rk_tejiu.json') return json(db.win); if (u.pathname.startsWith('/gm_keys/')) return json(u.pathname === `/gm_keys/${CODE}.json` ? true : null); if (u.pathname.startsWith('/sync/')) return json({});
      if (u.pathname === '/.json' && r.request().method() === 'PATCH') { const b = JSON.parse(r.request().postData()); db.puts.push(b); if (db.deny || b.gm_proof.k !== CODE) return r.fulfill({ status: 401, body: '{}' }); db.win = b.rk_tejiu; return json(b); }
      return r.abort();
    });
    await ctx.addInitScript(([c, o]) => { if (sessionStorage.getItem('first')) return; sessionStorage.setItem('first', 1); if (c) localStorage.setItem('jutor-sync-v1', JSON.stringify({ code: c })); if (o) localStorage.setItem('ld_prefs', JSON.stringify(o)); }, [gm, prefs]);
    if (die) await ctx.addInitScript(n => { window.__die = n; Math.random = () => (window.__die - .5) / 6; }, die);
    if (fast) await ctx.addInitScript(() => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / 40, ...a); });
    if (save) await ctx.addInitScript(v => { if (!localStorage.getItem('ld_save') && !sessionStorage.getItem('put')) { sessionStorage.setItem('put', 1); localStorage.setItem('ld_save', JSON.stringify(v)); } }, { v: 1, humans, level, elapsed: 0, log: [], lastDie: 3, s: save });
    const p = await ctx.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.stack)); if (at) await p.clock.install({ time: at }); const got = db.off ? null : p.waitForResponse(/rk_tejiu\.json/); await p.goto(`${BASE}/games/ludo.html${q}`); await got; if (gm === CODE) await p.waitForFunction(() => window.RummikubTejiuGate.gm); else await p.waitForTimeout(150); if (save) { await act(p, 'resume'); await p.waitForSelector('#modal', { state: 'hidden' }).catch(() => {}); } return p;
  };
  const saved = p => p.evaluate(() => JSON.parse(localStorage.getItem('ld_save'))), state = async p => (await saved(p)).s, logs = p => p.locator('#kifu li').allTextContents(), done = p => p.context().close(), ready = p => p.waitForSelector('#dice.ready');
  const cards = p => p.locator('#tjTray .tjcard[data-c]').evaluateAll(l => l.map(e => e.dataset.c)), themed = p => p.evaluate(() => document.body.classList.contains('tj'));
  const useCard = async (p, c, who) => { await p.tap(`.tjcard[data-c="${c}"]`); if (who !== undefined) await p.tap(`.tjwho [data-p="${who}"]`); await p.tap('[data-tj=use]'); };
  /** 點棋盤上某一格（列、行） */
  const cell = async (p, [r, c]) => { const b = await p.locator('#board').boundingBox(); await p.touchscreen.tap(b.x + b.width * (c + .5) / 15, b.y + b.height * (r + .5) / 15); };
  const bigCard = async (p, c) => { await p.waitForSelector('#tjFx:not([hidden]) .tjbig img'); const w = await p.$eval('#tjFx .tjbig img', async i => { await i.decode(); return [i.naturalWidth, i.getAttribute('src')]; }); assert.ok(w[0] > 300, c + ' 卡圖載入'); assert.match(w[1], new RegExp(`card-${c}\\.webp$`)); };
  const slow = [B, B, B, B];
  /** 標題的字：最後三個字「十字戲」的位置、整個標題的寬度、有沒有被切掉 */
  const spot = (p, q) => p.$eval(q, e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let n; while (w.nextNode()) n = w.currentNode; const r = document.createRange(), i = n.data.indexOf('十字戲'); r.setStart(n, i); r.setEnd(n, i + 3); const b = r.getBoundingClientRect(), t = e.getBoundingClientRect(); return [b.x, b.y, b.width, t.width, t.height].map(x => Math.round(x * 10) / 10).concat(e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline'); });
  /** 印章：傾斜 6～10 度、蓋住底下「鳩特」兩個字的四個角、寫著「特鳩」、不超出畫面；文字與輔助名稱都還是完整名稱 */
  const sealed = async (p, q) => {
    const x = await p.$eval(q, e => { const s = e.querySelector('.tjseal'), c = getComputedStyle(s, '::after'), b = s.getBoundingClientRect(), f = parseFloat(c.fontSize), m = new DOMMatrix(c.transform), W = parseFloat(c.width), H = parseFloat(c.height), cx = b.x + parseFloat(c.left) + W / 2 + m.e, cy = b.y + parseFloat(c.top) + H / 2 + m.f, inv = new DOMMatrix([m.a, m.b, m.c, m.d, 0, 0]).inverse(), mid = b.y + b.height / 2;
      const inside = [[b.x, mid - f * .47], [b.x + f * 2, mid - f * .47], [b.x, mid + f * .47], [b.x + f * 2, mid + f * .47]].every(([x, y]) => { const q = inv.transformPoint(new DOMPoint(x - cx, y - cy)); return Math.abs(q.x) <= W / 2 && Math.abs(q.y) <= H / 2; }); // 字身是 0.94em 高、每字 1em 寬
      return { text: c.content, deg: Math.atan2(m.b, m.a) * 180 / Math.PI, inside, left: cx - (W * Math.abs(m.a) + H * Math.abs(m.b)) / 2, name: e.getAttribute('aria-label'), raw: e.textContent, bg: c.backgroundColor, op: c.opacity }; });
    assert.equal(x.text, '"特鳩"'); assert.ok(x.deg <= -6 && x.deg >= -10, '傾斜 ' + x.deg); assert.ok(x.inside, '蓋住「鳩特」'); assert.ok(x.left >= 0, '沒有超出畫面'); assert.match(x.name, /鳩特十字戲/); assert.match(x.raw, /^鳩特十字戲/); assert.equal(x.bg, 'rgb(201, 38, 31)'); assert.equal(x.op, '1');
  };

  async function normal() {
    /* 沒開特鳩：網址參數也沒有作用，畫面與存檔都沒有特鳩的東西 */
    const p = await open({ q: '?tj_cards=baodian,luoxue&tj_draw=wugui', die: 3 }); assert.equal(await p.locator('.tjtag:visible,.tjseal').count(), 0, '預設沒有小牌與印章'); assert.equal(await p.getAttribute('.tjentry', 'aria-checked'), 'false');
    await act(p, 'solo'); assert.equal(await p.locator('#modal h2 .tjtag').count(), 0); await act(p, 'start'); await ready(p); assert.equal(await themed(p), false);
    const look = await p.evaluate(() => ({ tray: document.querySelector('#tjTray').getClientRects().length, tag: document.querySelectorAll('.tjseal').length, seat: document.querySelectorAll('.tjseat,.tokm').length, plate: document.querySelectorAll('.tjtag').length && !document.querySelector('#modal').hidden, img: performance.getEntriesByType('resource').filter(r => /ludo_tejiu\/card-(?!back)/.test(r.name)).length })); assert.deepEqual([look.tray, look.tag, look.seat, look.img], [0, 0, 0, 0]);
    assert.deepEqual(Object.keys(await state(p)).sort(), Object.keys(E.start(4, true)).sort(), '存檔格式與一般模式相同'); await p.tap('#dice'); await p.waitForSelector('.tok.can'); assert.equal((await state(p)).die, 6, '即刻出發照舊'); await shot(p, 'normal'); await done(p); console.log('ok 一般模式');
  }
  async function entry() {
    const p = await open({ q: '?tj_cards=baodian,luoxue,tuisan' }); await act(p, 'tjmenu'); assert.equal(await p.locator('#modal .tjtag:visible').count(), 3, '兩種單機模式與線上對決掛小牌'); await sealed(p, '#modalTitle'); await sealed(p, 'header .title b'); assert.equal(await p.locator('header .tjtag,#modalTitle .tjtag').count(), 0, '標題旁不掛小牌'); assert.equal(await themed(p), true); await shot(p, 'menu');
    await act(p, 'solo'); assert.equal(await p.locator('#modal h2 .tjtag').count(), 1); await shot(p, 'setup'); await act(p, 'tjcards'); assert.equal(await p.locator('.tjgal img').count(), 10); assert.ok((await p.$$eval('.tjgal img', async l => { await Promise.all(l.map(i => i.decode())); return l.map(i => i.naturalWidth); })).every(w => w > 300)); await shot(p, 'cards');
    await act(p, 'tjback'); await act(p, 'tjmode'); assert.equal(await themed(p), false, '關掉就恢復原本配色'); assert.equal(await p.$eval('header .title', e => e.innerHTML.includes('<b>鳩特十字戲</b>')), true, '標題還原成純文字'); await act(p, 'tjmode'); await act(p, 'start'); await ready(p); assert.deepEqual(await cards(p), ['baodian', 'luoxue', 'tuisan']); await sealed(p, 'header .title b'); assert.match(await p.textContent('#modeTag'), /特鳩模式/); await p.waitForTimeout(300); await shot(p, 'game');
    await p.reload(); await p.waitForSelector('.tjgm'); assert.equal(await p.getAttribute('.tjentry', 'aria-checked'), 'true', '記得開關'); await act(p, 'resume'); await ready(p); assert.deepEqual(await cards(p), ['baodian', 'luoxue', 'tuisan']);
    /* 換回一般模式開新局：乾乾淨淨 */
    await p.tap('#menuBtn'); await act(p, 'tjmenu'); await act(p, 'solo'); await act(p, 'start'); await ready(p); assert.equal((await state(p)).tj, undefined); assert.equal(await themed(p), false); assert.equal(await p.locator('#tjTray:visible,.tjseat,.tokm').count(), 0); await done(p);
    /* 各種寬度：蓋上印章前後，標題的寬度與「十字戲」的位置完全相同，沒有橫向捲動 */
    for (const size of [[320, 568], [360, 640], [375, 667], [390, 844], [430, 932], [844, 390], [1280, 800]]) {
      const q = await open({ size }), at = () => Promise.all(['#modalTitle', 'header .title b'].map(x => spot(q, x))), was = await at(); await act(q, 'tjmenu'); const now = await at(); for (const [k, w] of [[0, '主選單'], [1, '上方']]) for (const i of k ? [0, 1, 2, 3, 4] : [0, 2, 3, 4]) assert.ok(Math.abs(now[k][i] - was[k][i]) < .5, `${w}標題不位移 ${size}：${was[k]} → ${now[k]}`); assert.equal(now[1][5], true, '標題沒有被切掉 ' + size);
      await sealed(q, '#modalTitle'); await sealed(q, 'header .title b'); assert.equal(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true); await shot(q, 'seal_menu_' + size[0]); await act(q, 'solo'); await act(q, 'start'); await ready(q); await sealed(q, 'header .title b'); await shot(q, 'seal_game_' + size[0]); await done(q);
    }
    /* 兩人局沒有迴轉：指定給卡也拿不到 */
    const q = await open({ q: '?tj_cards=huizhuan,hudun' }); await act(q, 'tjmenu'); await act(q, 'solo'); await q.tap('#modal [data-k=total][data-v="2"]'); await act(q, 'start'); await ready(q); assert.deepEqual(await cards(q), ['hudun']); assert.equal(await q.locator('.tjdir').count(), 0); await done(q); console.log('ok 入口與開關');
  }
  /* 開放期間外：一般玩家完全沒有入口，記住的開關、特鳩存檔、測試參數都不生效；到了時間自己開關 */
  async function closed() {
    const hidden = async (p, w) => { assert.equal(await p.locator('.tjentry,.tjsw,.tjtag:visible,[data-tj]:visible').count(), 0, w); assert.doesNotMatch(await p.textContent('#modal'), /特鳩模式|功能卡|節慶|GM/, w); assert.equal(await themed(p), false, w); };
    const sv = () => make({ pos: P, give: { 0: ['baodian'] } });
    for (const [win, gm, w] of [[null, null, '沒有設定'], [{ from: TPE(-3), to: TPE(-1) }, null, '已結束'], [{ from: TPE(1), to: TPE(3) }, null, '還沒開始'], [null, OTHER, '自己產生同步碼的人不是 GM']]) {
      const p = await open({ gm, db: { win, puts: [] }, prefs: { tj: 1 }, q: '?tj_cards=baodian&tejiu=1' }); await hidden(p, w + '・主選單'); await act(p, 'solo'); await hidden(p, w + '・開局設定'); if (!win && !gm) await shot(p, 'closed_setup'); await act(p, 'start'); await ready(p); assert.equal((await state(p)).tj, undefined, w + '：開出來是一般局'); assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('ld_prefs')).tj), 1, '記住的選擇保留'); await done(p);
    }
    { const ctxSave = { v: 1, humans: [0], level: 1, elapsed: 0, log: [], lastDie: 3, s: sv() }, p = await open({ gm: null }); await p.evaluate(v => localStorage.setItem('ld_save', JSON.stringify(v)), ctxSave); await p.reload(); await p.waitForTimeout(300); await hidden(p, '有特鳩存檔'); assert.equal(await p.locator('.menu-resume').count(), 0, '特鳩存檔不能續玩'); assert.ok((await state(p)).tj, '存檔留著'); await done(p); }
    /* 離線：讀不到就當沒開放 */
    { const p = await open({ gm: null, db: { off: true } }); await hidden(p, '離線'); await done(p); }
    /* 開放期間：一般玩家看得到入口、玩得了，沒有 GM 按鈕，測試參數無效 */
    { const p = await open({ gm: null, db: { win: { from: TPE(), to: TPE() }, puts: [] }, q: '?tj_cards=baodian' }); await p.waitForSelector('.tjentry'); assert.match(await p.textContent('.tjentry span'), /^開放到 \d+\/\d+$/); assert.equal(await p.locator('.tjgm').count(), 0); await shot(p, 'open_menu'); await act(p, 'tjmenu'); await act(p, 'solo'); await act(p, 'start'); await ready(p); assert.ok((await state(p)).tj); assert.deepEqual(await cards(p), [], '測試參數只有 GM 能用'); await done(p); }
    /* 台北 0 點整開關：畫面開著不動也會自己變；已經開打的那一局可以打完 */
    const at = Date.parse('2027-01-01T00:00:00+08:00'), p = await open({ gm: null, at: at - 20000, db: { win: { from: '2027-01-01', to: '2027-01-02' }, puts: [] } }); await hidden(p, '開放前 20 秒'); await p.clock.runFor(16000); await hidden(p, '開放前 4 秒'); await p.clock.runFor(6000); await p.waitForSelector('.tjentry'); await act(p, 'tjmenu');
    await p.clock.setSystemTime(at + 2 * 864e5 - 5000); await p.clock.runFor(2500); assert.equal(await p.locator('.tjentry').count(), 1, '結束日整天都開'); await act(p, 'solo'); await act(p, 'start'); await p.clock.runFor(9000); assert.ok((await state(p)).tj); assert.equal(await themed(p), true, '開打後期間結束，照樣打完'); assert.equal(await p.locator('#tjTray:visible').count(), 1);
    await p.tap('#menuBtn'); assert.equal(await p.locator('.tjentry').count(), 0); assert.doesNotMatch(await p.textContent('#modal'), /特鳩/); await act(p, 'close'); assert.equal(await themed(p), true, '繼續打'); await p.tap('#restartBtn'); await act(p, 'again'); await p.clock.runFor(1000); assert.equal((await state(p)).tj, undefined, '重開就是一般局'); await done(p); console.log('ok 開放期間');
  }
  /* GM：主選單一鍵設定起訖日，存到共用的 rk_tejiu；拉密那頁讀到同一份 */
  async function gmset() {
    const db = { win: null, puts: [] }, p = await open({ db }); assert.match(await p.textContent('.tjgm'), /GM 設定未開放/); await shot(p, 'gm_menu'); await act(p, 'tjgm'); assert.match(await p.textContent('.gmst'), /沒有開放，只有 GM 看得到/); assert.match(await p.textContent('.gmp'), /拉密與鳩特十字戲共用/); assert.equal(await p.inputValue('#gmFrom'), TPE()); assert.equal(await p.inputValue('#gmTo'), TPE(6));
    const click = a => p.tap(`.gmp [data-tj=${a}]`), said = t => p.waitForFunction(x => document.querySelector('.gmsg').textContent.includes(x), t);
    await p.fill('#gmFrom', TPE(5)); await p.fill('#gmTo', TPE(2)); await click('gmsave'); await said('結束日不能早於起始日'); assert.equal(await p.inputValue('#gmFrom'), TPE(5), '保留剛才選的日期'); assert.equal(db.puts.length, 0);
    db.deny = true; await p.fill('#gmFrom', TPE()); await p.fill('#gmTo', TPE(2)); await click('gmsave'); await said('資料庫拒絕寫入'); assert.equal(db.win, null); db.deny = false;
    await click('gmsave'); await said('已儲存'); assert.deepEqual([db.win.from, db.win.to, db.puts.at(-1).gm_proof.k], [TPE(), TPE(2), CODE]); assert.match(await p.textContent('.gmst'), /開放中/); await shot(p, 'gm_panel');
    /* 同一份設定：拉密頁與十字戲的一般玩家都讀得到 */
    { const q = await p.context().newPage(); await q.goto(`${BASE}/games/rummikub.html?ceremony=0`); await q.waitForFunction(() => window.RummikubTejiuGate.gm && window.RummikubTejiuGate.isOpen()); await q.waitForSelector('.hm [data-tj="gm"]'); assert.match(await q.textContent('.hm [data-tj="gm"]'), /開放中/); await q.close(); }
    { const q = await open({ gm: null, db }); await q.waitForSelector('.tjentry'); await done(q); }
    await p.tap('.gmp [data-act=menu]'); assert.match(await p.textContent('.tjgm'), /開放中/); await act(p, 'tjgm'); await click('gmclear'); await said('已關閉'); assert.equal(db.win, null); await p.tap('.gmp [data-act=menu]'); assert.equal(await p.locator('.tjentry').count(), 2, 'GM 永遠看得到入口與設定');
    /* 連點標題六下是同步面板；停止同步後就不是 GM，入口跟著消失 */
    await p.waitForTimeout(500); { await p.bringToFront(); const b = await p.locator('#modalTitle').boundingBox(); for (let i = 0; i < 6; i++) await p.touchscreen.tap(b.x + 40, b.y + b.height / 2); } await p.waitForSelector('#jutor-sync-host .b'); await p.locator('#jutor-sync-host [data-a=x]').tap(); await p.evaluate(() => localStorage.removeItem('jutor-sync-v1')); await p.waitForFunction(() => !document.querySelector('.tjentry')); await done(p);
    /* 各種螢幕：GM 的主選單與設定面板都不用橫向捲動，選單不用直向捲動 */
    for (const size of [[320, 480], [320, 568], [375, 553], [390, 664], [390, 844], [568, 320], [844, 390], [1280, 800]]) { const q = await open({ size, prefs: { tj: 1 } }); await q.waitForTimeout(120); const m = () => q.evaluate(() => { const m = document.querySelector('#modal'); return [m.scrollHeight - m.clientHeight, Math.max(0, m.scrollWidth - innerWidth), [...m.querySelectorAll('button,a')].filter(e => { const r = e.getBoundingClientRect(); return r.width < 43.5 || r.height < 43.5 || r.right > innerWidth + .5; }).map(e => e.textContent.trim())]; }); assert.deepEqual(await m(), [0, 0, []], '主選單 ' + size); await shot(q, 'gm_menu_' + size[0] + 'x' + size[1]); await act(q, 'tjgm'); assert.deepEqual((await m()).slice(1), [0, []], '設定面板 ' + size); await shot(q, 'gm_panel_' + size[0] + 'x' + size[1]); await done(q); }
    console.log('ok GM 設定');
  }
  /* 一般卡：用完換人、棋子沒有移動 */
  async function weak(c, { pos, sel, who, check, after }) {
    const s0 = make({ pos, give: { 0: [c, 'hudun'] } }), p = await open({ save: s0, die: 3 }); await ready(p); await p.tap(`.tjcard[data-c="${c}"]`); assert.match(await p.textContent('.tjwarn'), /不能擲骰、不能移動/); if (who !== undefined) await p.tap(`.tjwho [data-p="${who}"]`); await shot(p, 'sheet_' + c); await p.tap('[data-tj=use]');
    if (sel) { assert.equal(await p.locator('#tjAim i').count() > 0, true); { const g = await p.evaluate(() => { const b = q => document.querySelector(q).getBoundingClientRect(), i = b('#tjAim i'); return [b('#tjAim').width / b('#board').width, i.width / b('#board').width]; }); assert.ok(g[0] > .95 && g[1] > .05, '可以選的地方有發亮 ' + g); } assert.equal(await p.locator('#dice.ready').count(), 0, '選的時候不能擲骰'); await cell(p, sel); await p.waitForSelector('#tjAim i.on'); await shot(p, 'aim_' + c); await p.tap('[data-tj=go]'); }
    const s = await state(p); assert.notEqual(s.turn, 0, c + ' 用完換人'); assert.deepEqual(s.pos[0], s0.pos[0], c + ' 這回合沒有移動'); assert.equal(s.die, null); assert.deepEqual(s.tj.cards[0], ['hudun'].slice(c === 'hudun' ? 1 : 0).concat(c === 'hudun' ? ['hudun'] : [])); check(s);
    await bigCard(p, c); await p.waitForTimeout(OUT ? 900 : 100); await shot(p, 'fx_' + c + '_1'); await p.waitForTimeout(OUT ? 900 : 100); await shot(p, 'fx_' + c + '_2'); if (after) await after(p, s); await done(p); console.log('ok 用卡 ' + c);
  }
  const P = { 0: [10, 20, B, B], 1: [15, B, B, B], 2: [2, 30, B, B], 3: [53, 8, B, B] };
  async function cards1() {
    await weak('hudun', { pos: P, sel: E.cell(0, 10), check: s => assert.equal(s.tj.mark[0][0], 'hudun'), after: async p => { await p.waitForSelector('.tok[data-sq="0"] .tokm.hudun'); assert.equal(await p.textContent('.tok[data-sq="0"] .tokm.hudun i'), '3', '護盾顯示剩下的回合'); await p.waitForSelector('#tjFx', { state: 'hidden' }); await shot(p, 'mark_hudun'); } });
    await weak('tonggui', { pos: P, sel: E.cell(0, 20), check: s => assert.equal(s.tj.mark[0][1], 'tonggui'), after: async p => { await p.waitForSelector('.tok[data-sq="1"] .tokm.tonggui'); assert.equal(await p.textContent('.tok[data-sq="1"] .tokm.tonggui i'), '5', '同歸顯示剩下的回合'); await p.waitForSelector('#tjFx', { state: 'hidden' }); await shot(p, 'mark_tonggui'); } });
    await weak('chuguo', { pos: P, sel: E.cell(0, 20), check: s => assert.equal(s.tj.air[0][1], 3), after: async p => { await p.waitForTimeout(OUT ? 400 : 0); await shot(p, 'fx_chuguo_3'); await p.waitForSelector('.tok.away[data-sq="1"] .tokm.air'); assert.equal(await p.textContent('.tok[data-sq="1"] .tokm.air i'), '3'); await p.waitForSelector('#tjFx', { state: 'hidden' }); await shot(p, 'mark_air');
      await p.reload(); await act(p, 'resume'); await p.waitForSelector('.tok.away[data-sq="1"] .tokm.air'); } }); // 重新整理後標記還在
    await foe([320, 568]); await foe();
  }
  /* 出國送走別人的棋：自己和別人的都發亮；兩枚停在同一格時再點一次換另一枚；用完輪到對方，那枚不能動 */
  async function foe(size = [390, 844]) {
    const pos = { 0: [20, B, B, B], 1: [B, 49, B, B], 2: [2, 30, 53, B], 3: [12, B, B, B] }, p = await open({ save: make({ pos: { ...pos, 3: [23, B, B, B] }, give: { 0: ['chuguo'] } }), die: 3, size }); assert.equal(E.abs(1, 49), E.abs(3, 23), '綠和藍停在同一格'); await ready(p); await p.tap('.tjcard[data-c=chuguo]'); assert.match(await p.textContent('.tjtop'), /自己或別人的都可以/); await p.tap('[data-tj=use]');
    assert.equal(await p.locator('#tjAim i').count(), 5, '外圈上每一枚都能選，終點通道的不行'); assert.match(await p.textContent('#tjTray'), /別人的也行/); assert.equal(await p.locator('[data-tj=go]').isDisabled(), true); await shot(p, 'aim_foe_0');
    const said = () => p.textContent('#tjTray .tjinfo'); await cell(p, E.cell(0, 20)); assert.match(await said(), /自己的棋選好了，按「確定」/); await cell(p, E.cell(1, 49)); assert.match(await said(), /綠方的棋再點一次換同格另一枚/); await cell(p, E.cell(1, 49)); assert.match(await said(), /藍方的棋/); await cell(p, E.cell(1, 49)); assert.match(await said(), /綠方的棋/); await shot(p, 'aim_foe_1'); assert.equal(await p.evaluate(() => { const r = document.querySelector('#tjTray'), b = r.getBoundingClientRect(), i = r.querySelector('.tjinfo').getBoundingClientRect(); return r.scrollWidth <= r.clientWidth + 1 && i.top >= b.top && i.bottom <= b.bottom; }), true, '說明不超出卡牌列'); await p.tap('[data-tj=go]');
    const s = await state(p); assert.deepEqual([s.turn, s.tj.air[1], s.tj.air[0], s.pos], [1, [0, 3, 0, 0], [0, 0, 0, 0], { ...pos, 3: [23, B, B, B] }]); await bigCard(p, 'chuguo'); assert.match(await p.textContent('#tjFx .tjsay'), /你 使用「出國」 → 綠.*的棋/); await p.waitForTimeout(OUT ? 1500 : 50); await shot(p, 'fx_foe');
    await p.waitForSelector('.tok.away[data-sq="5"] .tokm.air'); await p.waitForSelector('#tjFx', { state: 'hidden' }); assert.match(await p.textContent('#kifu'), /使用「出國」：綠.*的棋/); await shot(p, 'mark_foe'); await done(p);
    /* 被送走的是真人：輪到他時那枚不能走，說明原因 */
    let v = make({ pos: { 0: [10, 20, B, B], 2: [5, B, B, B] }, total: 2, give: { 2: ['chuguo'] } }); v.turn = 2; v = T.card(v, { c: 'chuguo', p: 0, t: 1 }).s; const q = await open({ save: v, die: 3 }); await ready(q); await q.tap('#dice'); await q.waitForSelector('.tok.can'); assert.equal(await q.locator('.tok.can').count(), 1); assert.match(await q.getAttribute('.tok[data-sq="1"]', 'aria-label'), /出國中，再 3 回合回來/); await done(q); console.log('ok 出國送走別人的棋');
  }
  /* 出國中的棋留在原格，踩上去照樣擊飛 */
  async function hitAway() {
    const s = make({ pos: { 0: [14, B, B, B], 1: [4, B, B, B] } }); s.tj.air[1][0] = 3; const p = await open({ save: s, die: 3 }); await ready(p); await p.waitForSelector('.tok.away[data-sq="4"]'); await p.tap('#dice'); await p.waitForSelector('.tok.can'); assert.equal(await p.locator('.tok-goal.hit:not([hidden])').count(), 1, '落點標成會擊飛'); await shot(p, 'away_goal'); await p.tap('.tok.can', { force: true });
    await p.waitForFunction(() => /擊飛 1 枚/.test(document.querySelector('#kifu').textContent)); const x = await state(p); assert.deepEqual([x.pos[1][0], x.tj.air[1][0], x.pos[0][0]], [B, 0, 17]); await p.waitForFunction(() => /擊飛！/.test(document.body.textContent)); await shot(p, 'away_hit'); assert.equal(await p.locator('.tok.away,.tokm.air').count(), 0); await done(p); console.log('ok 出國中的棋被踩回家');
  }
  /* 出國擲骰後才用：走得動時可以改用卡，取消就照常走棋；走不動時等他決定，不會直接換人 */
  async function rolled() {
    for (const size of [[320, 568], [390, 844]]) {
      const p = await open({ size, save: make({ pos: { 0: [10, B, B, B], 1: [5, B, B, B] }, give: { 0: ['chuguo', 'hudun'] } }), die: 3 }); await ready(p); await p.tap('#dice'); await p.waitForSelector('.tok.can'); assert.match(await p.textContent('#note'), /擲出 3，點發亮的棋子，或用「出國」/); assert.deepEqual(await p.locator('#tjTray .tjcard.ok').evaluateAll(l => l.map(e => e.dataset.c)), ['chuguo']); await shot(p, 'late_roll_' + size[0]);
      await p.tap('.tjcard[data-c=hudun]'); assert.match(await p.textContent('.tjwhy'), /還沒擲骰/); await p.tap('[data-tj=close]'); await p.tap('.tjcard[data-c=chuguo]'); assert.match(await p.textContent('.tjwarn'), /放棄這次擲出的 3，不能移動/); assert.equal(await p.evaluate(() => { const r = document.querySelector('[data-tj=use]').getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth; }), true, '使用按鈕看得到'); await shot(p, 'late_sheet_' + size[0]);
      await p.tap('[data-tj=use]'); assert.equal(await p.locator('.tok.can').count(), 0, '選棋時不能走棋'); await p.tap('[data-tj=cancel]'); await p.waitForSelector('.tok.can'); await p.tap('.tjcard[data-c=chuguo]'); await p.tap('[data-tj=use]'); await cell(p, E.cell(1, 5)); await p.tap('[data-tj=go]'); const s = await state(p); assert.deepEqual([s.turn, s.die, s.pos[0][0], s.tj.air[1][0]], [1, null, 10, 3]); await p.waitForSelector('.tok.away[data-sq="4"]'); await done(p);
    }
    const S0 = () => make({ pos: { 0: [52, 53, B, B], 1: [5, B, B, B] }, give: { 0: ['chuguo'] } }), p = await open({ save: S0(), die: 5 }); await ready(p); await p.tap('#dice'); await p.waitForSelector('[data-tj=pass]'); assert.match(await p.textContent('#note'), /擲出 5，沒有棋可以走。用「出國」，或換下一位/); await p.waitForTimeout(1200); assert.equal((await state(p)).turn, 0, '等他決定'); await shot(p, 'late_stuck'); await p.reload(); await act(p, 'resume'); await p.waitForSelector('[data-tj=pass]'); await p.tap('[data-tj=pass]'); await p.waitForFunction(() => /擲 5，不能走/.test(document.querySelector('#kifu').textContent)); assert.deepEqual((await state(p)).tj.cards[0], ['chuguo']); await done(p);
    const q = await open({ save: S0(), die: 5 }); await ready(q); await q.tap('#dice'); await q.waitForSelector('[data-tj=pass]'); await q.tap('.tjcard[data-c=chuguo]'); await q.tap('[data-tj=use]'); await cell(q, E.cell(1, 5)); await q.tap('[data-tj=go]'); assert.equal((await state(q)).tj.air[1][0], 3); await done(q); console.log('ok 出國：擲骰後才用');
  }
  /* 被別人爆點：骰子旁有說明，落點標在外圈，棋子一格一格衝過入口再繞一圈 */
  async function overrun() {
    for (const [from, to, n] of [[45, 1, 8], [43, E.RIM, 8]]) {
      const s = make({ pos: { 0: [from, B, B, B], 1: [20, B, B, B] } }); s.tj.mod[0] = 'baodian'; s.tj.ram[0] = true; const p = await open({ save: s, die: 1 }); await ready(p); assert.match(await p.textContent('#note'), /被爆點了：擲 8～10，不會轉進終點/); await shot(p, 'over_dice'); await p.tap('#dice'); await p.waitForSelector('.tok.can');
      const at = await p.$eval('.tok-goal:not([hidden])', e => [e.style.top, e.style.left].map(x => Math.round(parseFloat(x) * 15 / 100 - .5))); assert.deepEqual(at, E.cell(0, to), '落點在外圈'); await shot(p, 'over_goal'); await p.evaluate(() => { window.__way = []; const t = document.querySelector('.tok[data-sq="0"]'); new MutationObserver(() => { const v = [t.style.top, t.style.left].map(x => Math.round(parseFloat(x) * 15 / 100 - .5)).join(); if (window.__way.at(-1) !== v) window.__way.push(v); }).observe(t, { attributes: true, attributeFilter: ['style'] }); }); await p.tap('.tok.can');
      await p.waitForFunction(() => /衝過終點入口/.test(document.querySelector('#kifu').textContent)); const x = await state(p); assert.equal(x.pos[0][0], to); assert.equal(x.tj.ram[0], false); await p.waitForFunction(() => /衝過頭/.test(document.body.textContent)); await shot(p, 'over_done'); const way = (await p.evaluate(() => window.__way)).filter(w => w !== E.cell(0, from).join()); assert.deepEqual(way.slice(0, n), E.trail(from, to).map(q => E.cell(0, q).join())); await done(p);
    } console.log('ok 被別人爆點衝過終點入口');
  }
  async function cards2() {
    await weak('huizhuan', { pos: P, check: s => { assert.equal(s.tj.dir, -1); assert.equal(s.turn, 3, '反過來輪到上一家'); } });
    await weak('tuisan', { pos: P, check: s => assert.deepEqual([s.pos[1], s.pos[2], s.pos[3]], [[12, B, B, B], [0, 27, B, B], [53, 5, B, B]], '外圈退 3 格、不退過起點、終點通道不動') });
    await weak('tiaoguo', { pos: P, who: 1, check: s => { assert.equal(s.turn, 2, '第一位對手被跳過'); assert.deepEqual(s.tj.sk, [1]); }, after: p => p.waitForFunction(() => /被跳過/.test(document.querySelector('#tjNote').textContent)) });
    await weak('luoxue', { pos: P, sel: E.TRACK[5], check: s => assert.equal(s.tj.trap[0], 5), after: async p => { await p.waitForSelector('#tjFx', { state: 'hidden' }); assert.doesNotMatch(await p.evaluate(() => document.querySelector('#board').innerHTML + document.querySelector('#kifu').innerHTML), /trap|tjspot|第 ?\d+ 格/, '埋好後畫面上沒有任何提示'); assert.equal(await p.locator('#tjAim:visible').count(), 0); await shot(p, 'after_luoxue'); } });
  }
  /* 骰子卡：免費，用完照常擲骰走棋 */
  async function dice() {
    let p = await open({ save: make({ pos: { 0: [10, B, B, B], 2: [44, B, B, B] }, give: { 0: ['baodian', 'wugui'] } }), die: 2 }); await ready(p); await useCard(p, 'baodian', 0); await bigCard(p, 'baodian'); await p.waitForTimeout(OUT ? 700 : 50); await shot(p, 'fx_baodian_1'); await p.waitForTimeout(OUT ? 900 : 50); await shot(p, 'fx_baodian_2');
    await p.waitForSelector('#dice.boom.ready'); assert.deepEqual(await p.locator('#dice .face').allTextContents(), ['8', '8', '8', '9', '9', '10']); await shot(p, 'dice_boom'); assert.match(await p.textContent('#note'), /8、9 或 10/); assert.equal((await state(p)).turn, 0, '不佔回合'); await p.tap('.tjcard[data-c=wugui]'); assert.match(await p.textContent('.tjwhy'), /只能用一張/); await p.tap('[data-tj=close]');
    await p.tap('#dice'); await p.waitForSelector('.tok.can'); assert.equal((await state(p)).die, 8); await p.locator('.tok.can').first().tap({ force: true }); { const s = await state(p); assert.equal(s.pos[0][0], 18, '走 8 格'); assert.equal(E.abs(0, 18), E.abs(2, 44)); assert.equal(s.pos[2][0], 44, '爆點不踩人，兩枚共存'); assert.equal(s.turn, 1); } await p.waitForTimeout(1500); await shot(p, 'boom_share'); await done(p);
    p = await open({ save: make({ pos: { 0: [10, B, B, B], 1: [5, B, B, B] }, give: { 0: ['wugui', 'chongzhi'] } }), die: 5 }); await ready(p); await p.tap('.tjcard[data-c=wugui]'); assert.deepEqual(await p.$$eval('.tjwho button', l => l.map(b => b.disabled)), [false, false, true, true], '場上沒棋的不能指定'); await shot(p, 'sheet_wugui'); await p.tap('.tjwho [data-p="1"]'); await p.tap('[data-tj=use]'); await bigCard(p, 'wugui'); await p.waitForTimeout(OUT ? 1300 : 50); await shot(p, 'fx_wugui');
    await ready(p); assert.equal((await state(p)).tj.mod[1], 'wugui'); await shot(p, 'badge_wugui'); await p.tap('#dice'); await p.waitForSelector('.tok.can'); await p.locator('.tok.can').first().tap({ force: true }); await p.waitForSelector('#dice.slow'); await p.waitForFunction(() => [...document.querySelectorAll('#kifu li')].some(x => /擲 1，走 1 格/.test(x.textContent))); await shot(p, 'dice_slow'); await done(p);
    /* 重擲：擲完可以用；沒棋可走時可以改按「換下一位」 */
    p = await open({ save: make({ pos: { 0: [10, B, B, B] }, give: { 0: ['chongzhi'] } }), die: 2 }); await ready(p); await p.tap('#dice'); await p.waitForSelector('.tok.can'); await p.evaluate(() => { __die = 5; }); await useCard(p, 'chongzhi'); await bigCard(p, 'chongzhi'); await p.waitForTimeout(OUT ? 800 : 0); await shot(p, 'fx_chongzhi'); await p.waitForSelector('.tok.can'); { const s = await state(p); assert.equal(s.die, 5); assert.equal(s.turn, 0); } await p.locator('.tok.can').first().tap({ force: true }); assert.equal((await state(p)).pos[0][0], 15); await done(p);
    p = await open({ save: make({ pos: { 0: [55, B, B, B] }, give: { 0: ['chongzhi'] } }), die: 2 }); await ready(p); await p.tap('#dice'); await p.waitForSelector('.tjpass'); await p.waitForTimeout(1200); assert.equal((await state(p)).turn, 0, '等真人決定'); await shot(p, 'reroll_or_pass'); await p.tap('.tjpass'); await p.waitForFunction(() => JSON.parse(localStorage.getItem('ld_save')).s.turn !== 0); assert.deepEqual((await state(p)).tj.cards[0], ['chongzhi']); await done(p); console.log('ok 骰子卡：爆點、烏龜、重擲');
  }
  async function rules() {
    /* 抽 2 選 1：選完才能擲骰 */
    let s = make({ total: 2, pos: { 0: [10, B, B, B], 2: [10, B, B, B] }, draw: ['chuguo', 'wugui'], tj: { tc: { 0: 2, 2: 2 }, n: 4 } }); s.turn = 2; s = T.pass({ ...s, pos: { ...s.pos, 2: [HOME, B, B, B] }, die: 3 }).s; assert.deepEqual(s.tj.offer, ['chuguo', 'wugui']);
    let p = await open({ save: s, die: 3 }); await p.waitForSelector('.tjflip.open[data-k="1"]'); assert.equal(await p.locator('#dice.ready').count(), 0); await p.waitForTimeout(700); await shot(p, 'draw'); await p.tap('.tjflip[data-k="1"]'); assert.match(await p.textContent('.tjdesc'), /烏龜/); await p.tap('[data-tj=take]'); await ready(p); assert.deepEqual(await cards(p), ['wugui']); await done(p);
    /* 防集火：這一輪被指定過的對手選不到 */
    p = await open({ save: make({ pos: P, give: { 0: ['baodian', 'tiaoguo'] }, tj: { n: 9, hit: { 1: 8 } } }) }); await ready(p); await p.tap('.tjcard[data-c=tiaoguo]'); assert.equal(await p.locator('.tjwho [data-p="1"]').isDisabled(), true); assert.match(await p.textContent('.tjwho [data-p="1"]'), /這輪已被指定/); assert.equal(await p.locator('.tjwho [data-p="2"]').isDisabled(), false); await shot(p, 'immune'); await done(p);
    /* 自己踩到自己埋的落穴：照樣回家，之前沒有提示 */
    p = await open({ save: make({ pos: { 0: [10, B, B, B] }, tj: { trap: { 0: 13 } } }), die: 3 }); await ready(p); await p.tap('#dice'); await p.waitForSelector('.tok.can'); assert.equal(await p.locator('.tjspot').count(), 0); await p.locator('.tok.can').first().tap({ force: true }); { const x = await state(p); assert.equal(x.pos[0][0], B); assert.equal(x.tj.trap[0], null); } await p.waitForSelector('.tjspot.trap'); assert.equal(await p.textContent('#banner'), '掉進落穴！'); await p.waitForTimeout(200); await shot(p, 'trap'); await done(p);
    /* 同歸：踩人的也回家 */
    p = await open({ save: make({ pos: { 0: [10, B, B, B], 2: [39, B, B, B] }, tj: { mark: { 2: ['tonggui', '', '', ''] } } }), die: 3 }); await ready(p); await p.tap('#dice'); await p.waitForSelector('.tok.can'); await p.locator('.tok.can').first().tap({ force: true }); { const x = await state(p); assert.deepEqual([x.pos[0][0], x.pos[2][0]], [B, B]); } await p.waitForSelector('.tjspot.tong'); await p.waitForTimeout(200); await shot(p, 'tong'); await done(p);
    /* 即刻出發的金骰優先，烏龜留著 */
    p = await open({ save: make({ rush: true, pos: { 1: [5, B, B, B] }, tj: { mod: { 0: 'wugui' } } }), die: 3 }); await p.waitForSelector('#dice.gold.ready'); await p.tap('#dice'); await p.waitForSelector('.tok.can'); { const x = await state(p); assert.equal(x.die, 6); assert.equal(x.tj.mod[0], 'wugui'); } await done(p); console.log('ok 規則：抽卡、防集火、落穴、同歸、金骰');
  }
  /* 同一台裝置輪流玩：卡先蓋著，按了才翻開 */
  async function party() {
    const p = await open({ save: make({ total: 2, pos: { 0: [10, B, B, B], 2: [10, B, B, B] }, give: { 0: ['baodian'], 2: ['luoxue'] } }), humans: [0, 2], die: 3 }); await ready(p); assert.deepEqual(await cards(p), []); assert.equal(await p.locator('.tjcard[data-tj=peek]').count(), 1); await shot(p, 'party_down'); await p.tap('.tjcard[data-tj=peek]'); assert.deepEqual(await cards(p), ['baodian']);
    await p.tap('#dice'); await p.waitForSelector('.tok.can'); await p.locator('.tok.can').first().tap({ force: true }); await ready(p); assert.equal((await state(p)).turn, 2); assert.deepEqual(await cards(p), [], '換人就蓋回去'); await done(p);
    let s = make({ total: 2, draw: ['hudun', 'tuisan'], tj: { tc: { 0: 2, 2: 2 } } }); s.turn = 2; s = T.pass({ ...s, die: 3 }).s; const q = await open({ save: s, humans: [0, 2] }); await q.waitForSelector('[data-tj=flip]'); assert.doesNotMatch(await q.innerHTML('#tjPick'), /hudun|tuisan|護盾|退散/, '翻牌前看不出是什麼卡'); await shot(q, 'party_pick'); await q.tap('[data-tj=flip]'); await q.waitForSelector('.tjflip.open[data-k="1"]'); await q.tap('.tjflip[data-k="0"]'); await q.tap('[data-tj=take]'); await ready(q); assert.deepEqual((await state(q)).tj.cards[0], ['hudun']); await done(q); console.log('ok 本地多人');
  }
  /* 整局：我也會用卡，電腦也會；打到有人四枚到家 */
  async function whole(total) {
    const p = await open({ fast: true }); await act(p, 'tjmenu'); await act(p, 'solo'); await p.tap(`#modal [data-k=total][data-v="${total}"]`); await act(p, 'start');
    const r = await p.evaluate(async () => {
      const seen = { me: {}, bot: {} }, $ = q => document.querySelector(q), t0 = Date.now(); let turns = 0, last = '';
      const look = () => { const l = [...document.querySelectorAll('#kifu li')].slice(-1)[0]; const n = document.querySelectorAll('#kifu li').length + l?.textContent; if (!l || n === last) return; last = n; const m = l.textContent.match(/使用「(.+?)」/); if (m) { const red = /214, 60, 48/.test(l.querySelector('.dot').style.background), b = seen[red ? 'me' : 'bot']; b[m[1]] = (b[m[1]] || 0) + 1; } }; new MutationObserver(look).observe($('#kifu'), { childList: true });
      while (!$('#modal:not([hidden]) .finish') && Date.now() - t0 < 80000) {
        const click = e => { e.click(); return true; }; let e;
        if (!$('#tjPick').hidden) { e = $('.tjflip.open'); if (e) { e.click(); const g = $('[data-tj=take]'); if (g && !g.disabled) g.click(); } }
        else if ($('#tjTray [data-tj=go]')) { const i = $('#tjAim i.on') || $('#tjAim i'), b = i.getBoundingClientRect(); $('#board').dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, detail: 1 })); $('#tjTray [data-tj=go]').click(); }
        else if ($('#modal:not([hidden]) .tjsheet')) { const w = [...document.querySelectorAll('.tjwho button:not(:disabled)')].pop(); if (w && !$('.tjwho .on')) w.click(); const u = $('[data-tj=use]'); (u.disabled ? $('[data-tj=close]') : u).click(); }
        else if ((e = $('.tjcard.ok')) && Math.random() < .5) e.click();
        else if ((e = $('.tjpass'))) e.click(); else if ((e = $('.tok.can'))) e.click(); else if ((e = $('#dice.ready'))) { turns++; e.click(); }
        await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); await new Promise(r => setTimeout(r, 40));
      } return { seen, turns, sec: (Date.now() - t0) / 1000, over: !!$('#modal:not([hidden]) .finish') };
    });
    assert.ok(r.over, `${total} 人局打完`); assert.match(await p.textContent('#modal .eyebrow'), /特鳩模式/); assert.equal(await p.evaluate(() => localStorage.getItem('ld_save')), null); assert.equal(await p.evaluate(() => /[1-9]/.test(localStorage.getItem('ld_record') || '')), false, '不列入戰績'); assert.equal((await p.innerHTML('#lbClaim')).trim(), '', '不能登榜'); assert.ok(Object.keys(r.seen.bot).length >= 3 && Object.keys(r.seen.me).length >= 3, JSON.stringify(r.seen)); await shot(p, 'finish_' + total);
    await act(p, 'again'); await p.waitForFunction(() => { const v = JSON.parse(localStorage.getItem('ld_save')); return v && v.s.tj; }); await done(p); console.log(`ok 整局 ${total} 人`, JSON.stringify(r));
  }
  async function layout() {
    for (const size of [[320, 568], [375, 667], [390, 844], [430, 932], [844, 390], [768, 1024], [1280, 800]]) {
      const p = await open({ size, save: make({ pos: P, give: { 0: ['baodian', 'luoxue', 'tuisan'] } }) }); await ready(p); await p.waitForTimeout(250);
      const v = await p.evaluate(() => { const b = q => { const r = document.querySelector(q).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, hit = (a, c) => a[0] < c[2] - 1 && c[0] < a[2] - 1 && a[1] < c[3] - 1 && c[1] < a[3] - 1; const t = b('#tjTray'), bd = b('#board'), d = b('#dice'); return { t, bd, d, over: hit(t, bd), dice: hit(t, d), diceBoard: hit(d, bd), wide: document.documentElement.scrollWidth > innerWidth, W: innerWidth, H: innerHeight, card: document.querySelector('.tjcard').getBoundingClientRect().width }; });
      const at = size.join('×') + JSON.stringify(v); assert.equal(v.over, false, '卡牌列不蓋棋盤 ' + at); assert.equal(v.dice, false, '不蓋骰子 ' + at); assert.equal(v.wide, false, '不橫向捲動 ' + at); for (const r of [v.t, v.bd]) assert.ok(r[0] >= 0 && r[1] >= 0 && r[2] <= v.W + 1 && r[3] <= v.H + 1, '在畫面內 ' + at); assert.ok(v.card >= 28, '卡片點得到 ' + at); await shot(p, 'size_' + size[0]);
      await p.tap('.tjcard[data-c=baodian]'); const m = await p.evaluate(() => { const r = document.querySelector('[data-tj=use]').getBoundingClientRect(); return r.bottom <= innerHeight && r.right <= innerWidth; }); assert.ok(m, '使用按鈕看得到 ' + at); await shot(p, 'size_sheet_' + size[0]); await done(p);
    } console.log('ok 版面');
  }
  const all = { normal, entry, closed, gmset, cards1, cards2, overrun, rolled, hitAway, dice, rules, party, layout, whole2: () => whole(2), whole4: () => whole(4) }, only = (process.env.ONLY || '').split(',').filter(Boolean); await Promise.all(Object.entries(all).filter(([k]) => !only.length || only.includes(k)).map(([k, f]) => f().catch(e => { process.exitCode = 1; console.log(`FAIL ${k}: ${String(e.stack).slice(0, 700)}`); })));
  await browser.close(); assert.deepEqual(errors, [], '沒有程式錯誤'); if (!process.exitCode) console.log('Ludo tejiu e2e checks passed');
})().catch(e => { console.error(e); process.exit(1); });
