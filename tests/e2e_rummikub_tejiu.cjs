/* 鳩特拉密「特鳩模式」單人端到端：開關、抽卡、九張卡逐一使用、凍結、存檔續玩、整局打完、一般模式不受影響、手機版面。
   前置：python3 -m http.server 8123（不需要模擬器；外部連線一律擋掉）。執行：node tests/e2e_rummikub_tejiu.cjs [截圖資料夾]
   GM 強制給卡：?tj_cards=（自己開局的卡）、?tj_bot=（第一位電腦開局的卡）、?tj_draw=（接下來抽到的卡），以逗號分隔卡片代號。 */
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const C = require('../games/rummikub_core.js');
const OUT = process.argv[2] || '/tmp', URL0 = 'http://127.0.0.1:8123/games/rummikub.html?ceremony=0';
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

(async () => {
  const browser = await chromium.launch(), errors = [];
  const CODE = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG', TPE = (n = 0) => new Date(Date.now() + 8 * 36e5 + n * 864e5).toISOString().slice(0, 10);
  /** 假的資料庫：只有 CODE 是 GM；db.win 是開放期間。gm＝這台裝置輸入過 GM 的同步碼 */
  async function open(q = '', { viewport = { width: 390, height: 844 }, fast = 1, gm = true, win = null, ctx: old, db = { win, puts: [] }, at } = {}) {
    const ctx = old || await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, timezoneId: 'America/Los_Angeles' });      /* 裝置時區不是台北也要照台北時間 */
    await ctx.unrouteAll();
    await ctx.route(/gstatic|firebaseio|firebasedatabase/, (r) => {
      const u = new URL(r.request().url()), body = () => JSON.parse(r.request().postData()); if (!u.host.includes('firebaseio')) return r.abort();
      if (u.pathname === '/rk_tejiu.json') return r.fulfill({ json: db.win }); if (u.pathname.startsWith('/gm_keys/')) return r.fulfill({ body: u.pathname === `/gm_keys/${CODE}.json` ? 'true' : 'null', contentType: 'application/json' });
      if (u.pathname === '/.json' && r.request().method() === 'PATCH') { const b = body(); db.puts.push(b); if (db.deny || b.gm_proof.k !== CODE) return r.fulfill({ status: 401, json: { error: 'Permission denied' } }); db.win = b.rk_tejiu; return r.fulfill({ json: b }); }
      if (u.pathname.startsWith('/sync/')) return r.fulfill({ json: {} }); return r.abort();
    });
    if (gm && !old) await ctx.addInitScript((c) => localStorage.setItem('jutor-sync-v1', JSON.stringify({ code: c })), CODE);
    if (fast > 1) await ctx.addInitScript((k) => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / k, ...a); }, fast);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    if (at) await p.clock.install({ time: at });
    const got = p.waitForResponse(/rk_tejiu\.json/); await p.goto(URL0 + q); await got; await p.waitForFunction(() => window.JutorRummikub);
    if (gm) await p.waitForFunction(() => window.RummikubTejiuGate.gm); else await p.waitForTimeout(150); p.setDefaultTimeout(15000);
    if (fast === 1) await p.evaluate(() => { window.RummikubTejiu.aiCard = () => null; });      /* 逐卡測試時電腦不用卡，免得剛好凍結我；整局測試才讓電腦自由用卡 */
    return p;
  }
  const start = (p, o = {}) => p.evaluate((o) => window.JutorRummikub.start({ ice: 30, rounds: 1, tj: true, ...o }, ['easy', 'easy', 'easy']), o);
  const G = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.JutorRummikub.state.G)));
  const myTurn = (p) => p.waitForFunction(() => { const s = window.JutorRummikub.state; return s.phase === 'human' && s.G.turn === 0; }, null, { timeout: 30000 });
  /** 用一張卡（從卡牌列點開 → 選牌、選人 → 使用），回傳 [用卡前, 用卡後] 的牌局 */
  async function use(p, c, who = 1) {
    await myTurn(p);
    if ((await G(p)).tj.offer) { await p.waitForSelector('.tjflip.open >> nth=1'); await p.click('.tjflip >> nth=0'); await p.click('[data-tj="take"]'); await p.waitForSelector('#tjPick', { state: 'hidden' }); }
    const a = await G(p);
    await p.click(`#tjTray .tjcard[data-c="${c}"]`); await p.waitForSelector('#modal .tjsheet');
    if (await p.locator('.tjtiles').count()) await p.click('.tjtiles button >> nth=0');
    if (await p.locator('.tjwho').count()) await p.click(`.tjwho button[data-p="${who}"]`);
    await p.click('[data-tj="use"]');
    await p.waitForSelector('#tjFx:not([hidden]) .tjbig img');
    assert.ok(await p.evaluate(() => { const i = document.querySelector('#tjFx .tjbig img'); return i.complete && i.naturalWidth === 540; }), c + ' 卡圖載入');
    return [a, await G(p)];
  }
  const boxes = (p, ...s) => p.evaluate((s) => s.map((x) => { const r = document.querySelector(x).getBoundingClientRect(); return { x: r.left, y: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; }), s);

  await Promise.all([
    /* ① 入口與開關、存檔、規則 */
    (async () => {
      const p = await open();
      assert.equal(await p.locator('#rkTitle .tjtag').isVisible(), false); assert.equal(await p.evaluate(() => document.body.classList.contains('tj')), false);
      await p.click('.hbtn[data-do="solo"]');
      assert.equal(await p.locator('.tjsw').getAttribute('aria-checked'), 'false');
      assert.ok((await p.locator('#rkHint').innerText()).includes('可以登上排行榜'));
      await p.click('.tjsw');
      assert.equal(await p.locator('.tjsw').getAttribute('aria-checked'), 'true'); assert.ok(await p.locator('#modal h2 .tjtag').isVisible());
      assert.ok((await p.locator('#rkHint').innerText()).includes('不列入排行榜'));
      await p.screenshot({ path: path.join(OUT, 'tj_setup.png') });
      await p.click('[data-tj="cards"]'); assert.equal(await p.locator('.tjgal img').count(), 9); assert.match(await p.locator('#modal').innerText(), /9 張功能卡[\s\S]*共 9 種[\s\S]*變色/); await p.click('[data-tj="back"]');
      await p.click('[data-do="next"]'); for (let k = 0; k < 3; k++) await p.click(`.chip[data-lv="${k}:easy"]`); await p.click('[data-do="go"]');
      await myTurn(p); assert.ok((await G(p)).tj); assert.ok(await p.locator('#rkTitle .tjtag').isVisible()); assert.equal(await p.locator('#tjTray .tjslot').count(), 3);
      ok('開局設定可開特鳩模式：標題蓋上「特鳩」印章、九張卡說明、節慶配色');
    })(),
    /* 開放期間外：一般玩家完全沒有入口，記住的開關、特鳩存檔、測試參數都不生效；開放後自動恢復 */
    (async () => {
      const db = { win: { from: TPE(-1), to: TPE(1) }, puts: [] };
      const p = await open('', { gm: false, db }); await p.waitForSelector('.hm .tjsw'); assert.match(await p.locator('.hm .tjsw').innerText(), /開放到 \d+\/\d+/); assert.equal(await p.locator('[data-tj="gm"]').count(), 0);
      await p.screenshot({ path: path.join(OUT, 'tj_open_home.png') }); await start(p); await myTurn(p); assert.ok((await G(p)).tj);
      assert.equal(JSON.parse(await p.evaluate(() => localStorage.getItem('rk_rules'))).tj, true); const ctx = p.context(); await p.close();
      const none = async (q, w) => { assert.equal(await q.locator('.tjsw,[data-tj],.tjtag').count(), 0, w); assert.ok(!/特鳩|功能卡|鳩牌|GM/.test(await q.locator('#modal').innerText()), w); assert.equal(await q.locator('body.tj').count(), 0, w); };
      for (const [win, w] of [[{ from: TPE(-3), to: TPE(-1) }, '已結束'], [{ from: TPE(1), to: TPE(3) }, '還沒開始'], [null, '沒有設定']]) {
        db.win = win; const q = await open('&tj_cards=dongjie&tejiu=1', { gm: false, ctx, db }); await none(q, w + '・主目錄'); assert.ok(!(await q.locator('[data-do="solo"]').innerText()).includes('上一局'), w);
        await q.click('.hbtn[data-do="solo"]'); await none(q, w + '・設定'); assert.equal(await q.locator('[data-do="resume"]').count(), 0); if (!win) await q.screenshot({ path: path.join(OUT, 'tj_closed.png') }); await q.close();
      }
      db.win = { from: TPE(), to: TPE() };                                            /* 重新開放：存檔可續玩 */
      const r = await open('', { gm: false, ctx, db }); await r.click('.hbtn[data-do="solo"]'); await r.click('[data-do="resume"]'); await r.waitForFunction(() => window.JutorRummikub.state.G && window.JutorRummikub.state.G.tj); await r.close();
      db.win = null; const f = await open('', { gm: false, ctx, db }); await start(f); await myTurn(f);          /* 就算直接呼叫開局也開不了；記住的選擇留著、只是不生效 */
      assert.equal((await G(f)).tj, undefined); assert.equal(await f.locator('body.tj').count(), 0); assert.equal(JSON.parse(await f.evaluate(() => localStorage.getItem('rk_rules'))).tj, true); await f.close();
      db.win = { from: TPE(), to: TPE() }; const h = await open('&tj_cards=dongjie', { gm: false, ctx, db }); await h.click('.hbtn[data-do="solo"]'); await h.waitForSelector('.tjsw.on'); await start(h); await myTurn(h); assert.equal((await G(h)).tj.cards[0].length, 0);
      ok('開放期間外（未設定、還沒開始、已結束）沒有任何入口，記住的開關、存檔、參數都不生效；開放期間一般玩家可玩、但不能指定抽卡');
    })(),
    /* 台北時間零點：畫面開著不動也會自己開、自己關；開打中的那一場不受影響 */
    (async () => {
      const win = { from: '2027-01-01', to: '2027-01-02' };
      const p = await open('', { gm: false, win, at: new Date('2026-12-31T23:59:55+08:00') }); assert.equal(await p.locator('.tjsw').count(), 0); await p.waitForSelector('.hm .tjsw', { timeout: 12000 });
      const q = await open('', { gm: false, win, at: new Date('2027-01-02T23:59:50+08:00') }); await q.click('.hbtn[data-do="solo"]'); await q.waitForSelector('.tjsw'); await q.waitForSelector('.tjsw', { state: 'detached', timeout: 16000 });
      const g = await open('', { gm: false, win, at: new Date('2027-01-02T23:59:50+08:00') }); await start(g); await g.waitForFunction(() => window.RummikubTejiuGate.phase() === 'after', null, { timeout: 16000 }); await g.waitForTimeout(300);
      assert.ok((await G(g)).tj); assert.equal(await g.locator('body.tj').count(), 1); await g.evaluate(() => window.JutorRummikub.newRound()); assert.ok((await G(g)).tj, '多局賽的下一局也照打');
      ok('台北時間 00:00 準時開放、結束日隔天 00:00 準時關閉（裝置在別的時區也一樣）；已經開打的照打完');
    })(),
    /* GM：連點標題六下輸入同步碼就認出來；設定、關閉、寫入被拒 */
    (async () => {
      const db = { win: null, puts: [] }, p = await open('', { gm: false, db });
      const six = async () => { for (let k = 0; k < 6; k++) await p.locator('.hm h2').dispatchEvent('pointerdown'); await p.waitForSelector('#jutor-sync-host input'); };
      p.on('dialog', (d) => d.accept()); await six(); await p.click('#jutor-sync-host [data-a="new"]'); await p.waitForSelector('#jutor-sync-host .code'); await p.waitForTimeout(2500);
      assert.equal(await p.locator('[data-tj="gm"]').count(), 0, '自己產生同步碼的人不是 GM'); await p.click('#jutor-sync-host [data-a="off"]'); await p.fill('#jutor-sync-host input', CODE.replace(/(.{4})(?=.)/g, '$1-')); await p.click('#jutor-sync-host [data-a="join"]'); await p.waitForSelector('#jutor-sync-host .code');
      await p.click('#jutor-sync-host [data-a="x"]'); await p.waitForSelector('[data-tj="gm"]'); assert.ok(await p.locator('.hm .tjsw').isVisible(), 'GM 不受期間限制'); await p.screenshot({ path: path.join(OUT, 'tj_gm_home.png') });
      await p.click('[data-tj="gm"]'); assert.equal(await p.inputValue('#gmFrom'), TPE()); await p.fill('#gmFrom', TPE(5)); await p.fill('#gmTo', TPE(1)); await p.click('[data-tj="gmsave"]'); await p.waitForSelector('.gmsg.err:has-text("結束日不能早於起始日")'); assert.equal(await p.inputValue('#gmTo'), TPE(1)); assert.equal(db.puts.length, 0);
      await p.fill('#gmFrom', TPE()); await p.click('[data-tj="gmsave"]'); await p.waitForSelector('.gmsg:has-text("已儲存")'); assert.deepEqual([db.win.from, db.win.to], [TPE(), TPE(1)]); assert.match(await p.locator('.gmst').innerText(), /開放中/); await p.screenshot({ path: path.join(OUT, 'tj_gm_panel.png') });
      const [box] = await boxes(p, '.gmp'); for (const x of await boxes(p, '#gmFrom', '#gmTo')) assert.ok(x.x >= box.x && x.r <= box.r + 1);
      const v = await open('', { gm: false, db }); await v.waitForSelector('.hm .tjsw'); assert.equal(await v.locator('[data-tj="gm"]').count(), 0);          /* 另一台一般玩家的裝置 */
      db.deny = true; await p.click('[data-tj="gmclear"]'); await p.waitForSelector('.gmsg.err:has-text("資料庫拒絕寫入")'); assert.ok(db.win); db.deny = false;
      await p.click('[data-tj="gmclear"]'); await p.waitForSelector('.gmsg:has-text("已關閉")'); assert.equal(db.win, null); await v.evaluate(() => window.RummikubTejiuGate.refresh(true)); await v.waitForSelector('.tjsw', { state: 'detached' });
      await p.click('.gmp [data-do="home"]'); assert.ok(await p.locator('.hm .tjsw').isVisible());
      ok('GM：在標題連點六下輸入同步碼就出現 GM 設定；可設起訖日、立即關閉，其他裝置跟著變；自己產生同步碼的人看不到');
    })(),
    /* ② 一般模式：沒有 tj 狀態、沒有卡牌列與配色 */
    (async () => {
      const p = await open('&tj_cards=dongjie'); await start(p, { tj: false }); await myTurn(p);
      assert.equal((await G(p)).tj, undefined); assert.equal(await p.locator('#tjTray').isVisible(), false); assert.equal(await p.evaluate(() => document.body.classList.contains('tj')), false);
      assert.equal(await p.locator('.tjb').count(), 0);
      ok('一般模式：牌局沒有功能卡狀態、沒有卡牌列、配色不變（測試參數也無效）');
    })(),
    /* ③ 換牌、偵測、迴轉 */
    (async () => {
      const p = await open('&tj_cards=huanpai,zhence,huizhuan'); await start(p);
      let [a, b] = await use(p, 'huanpai');
      assert.equal(b.hands[0].length, 14); assert.equal(b.hands[0].filter((x) => !a.hands[0].includes(x)).length, 1); assert.equal(b.pool.length, a.pool.length); assert.equal(b.turn, 1); assert.deepEqual(b.table, a.table);
      await p.waitForSelector('.tjrub.go'); await p.waitForTimeout(700); await p.screenshot({ path: path.join(OUT, 'tj_huanpai.png') }); await p.waitForSelector('.tjrub.done');
      ok('換牌：搓牌揭曉動畫；手牌張數不變、換掉一張、回合結束');
      [a, b] = await use(p, 'zhence'); await p.waitForSelector('#tjDet:not([hidden])');
      assert.equal(await p.locator('#tjDet p').count(), 2); assert.deepEqual(b.hands, a.hands); await p.screenshot({ path: path.join(OUT, 'tj_zhence.png') }); await p.click('#tjDet button');
      ok('偵測：只顯示兩張鬼牌的位置');
    })(),
    (async () => {
      const p = await open('&tj_cards=huizhuan,zhaohuan,tiaoguo'); await start(p);
      let [a, b] = await use(p, 'huizhuan'); assert.equal(b.turn, 3); assert.equal(b.tj.dir, -1);
      ok('迴轉：出牌順序反轉，換上家');
      [a, b] = await use(p, 'zhaohuan'); assert.equal(b.hands[0].length, a.hands[0].length + 1); assert.ok(b.hands[0].includes(106));
      await p.waitForSelector('#hand .tile.ju', { timeout: 9000 }); await p.screenshot({ path: path.join(OUT, 'tj_zhaohuan.png') });
      ok('召喚鳩牌：手牌多一張金色鳩牌');
      assert.equal(await p.locator('#hand .tile.ju.zz .zzt').innerText(), '🔒3');
      [a, b] = await use(p, 'tiaoguo', 3); assert.deepEqual(b.tj.sk, [3]); assert.equal(b.turn, 2); await p.waitForFunction(() => /被跳過/.test(document.querySelector('#opps').innerText));
      ok('跳過：下家直接略過');
    })(),
    /* 召喚的鳩牌沉睡三回合：鎖頭倒數、拖曳／點選都擋下並說明、重新整理後倒數還在、第四回合可以出 */
    (async () => {
      const p = await open('&tj_cards=zhaohuan,huanpai'); await start(p); await myTurn(p);
      await p.evaluate(() => {                                   /* 我：藍 4、藍 6（配鳩牌剛好一組）＋幾張散牌；電腦手上只剩出不了的牌 */
        const s = window.JutorRummikub.state.G, all = [...s.pool, ...s.hands.flat()], mine = [29, 31, 0, 21, 60, 90], junk = [[2, 40], [4, 42], [6, 44]], used = new Set([...mine, ...junk.flat()]);
        s.hands = [mine, ...junk]; s.pool = all.filter((x) => !used.has(x)); s.iceBroken = [true, true, true, true]; window.JutorRummikub.save();
      });
      const back = async () => { await p.reload(); await p.waitForFunction(() => window.JutorRummikub && window.RummikubTejiuGate.gm); await p.evaluate(() => { window.RummikubTejiu.aiCard = () => null; window.RummikubCore.aiChooseMove = () => ({ action: 'draw' }); const R = window.JutorRummikub; R.resume(R.loadSave()); }); await myTurn(p); };
      await back(); await use(p, 'zhaohuan');
      const pick = async () => { if ((await G(p)).tj.offer) { await p.waitForSelector('.tjflip.open >> nth=1'); await p.click('.tjflip >> nth=0'); await p.click('[data-tj="take"]'); await p.waitForSelector('#tjPick', { state: 'hidden' }); } };
      const drag = async (id, sel) => { const [r] = await boxes(p, `#hand .tile[data-id="${id}"]`), [t] = await boxes(p, sel); await p.mouse.move(r.x + r.w / 2, r.y + r.h / 2); await p.mouse.down(); await p.mouse.move(t.x + t.w / 2, t.y + t.h / 2, { steps: 6 }); await p.mouse.up(); };
      const table = () => p.evaluate(() => window.JutorRummikub.state.draft.table.flat());
      for (let k = 3; k >= 1; k--) {
        await myTurn(p); if (k === 2) await back(); await pick(); await p.waitForTimeout(400);
        assert.equal(await p.locator('#hand .tile.ju .zzt').innerText(), '🔒' + k); assert.equal(await p.locator('.zzt').count(), 1);
        await drag(106, '#table'); assert.equal(await p.locator('#tjNote').innerText(), `鳩牌沉睡中，還剩 ${k} 回合`); assert.deepEqual(await table(), []); assert.equal(await p.locator('#bSubmit').isDisabled(), true);
        if (k === 3) { await p.waitForTimeout(500); await p.screenshot({ path: path.join(OUT, 'tj_asleep.png') }); }
        if (k === 2) {                                             /* 點選一批牌（含沉睡的）放到桌面、按「+」加入牌組，都擋下；其他牌照常能放 */
          for (const id of [29, 31, 106]) await p.click(`#hand .tile[data-id="${id}"]`); await p.evaluate(() => { document.querySelector('#tjNote').hidden = true; }); const [t] = await boxes(p, '#table'); await p.mouse.click(t.x + t.w - 20, t.b - 20);
          await p.waitForSelector('#tjNote:not([hidden])'); assert.deepEqual(await table(), []); await p.click('#hand .tile[data-id="106"]'); await p.mouse.click(t.x + t.w - 20, t.b - 20); assert.deepEqual((await table()).sort(), [29, 31]);
          await p.click('#hand .tile[data-id="106"]'); await p.click('.meld .plus'); assert.deepEqual((await table()).sort(), [29, 31]); await p.click('#bReset');
        }
        if (k === 1) { await p.click('#tjTray .tjcard[data-c="huanpai"]'); assert.equal(await p.locator('.tjtiles .zz .zzt').innerText(), '🔒1'); await p.screenshot({ path: path.join(OUT, 'tj_asleep_sheet.png') }); await p.click('[data-tj="close"]'); }
        await p.click('#bDraw');
      }
      await myTurn(p); await pick(); await p.waitForTimeout(400); assert.equal(await p.locator('#hand .zzt').count(), 0);
      for (const id of [29, 31, 106]) await p.click(`#hand .tile[data-id="${id}"]`); const [t] = await boxes(p, '#table'); await p.mouse.click(t.x + t.w - 20, t.b - 20); await p.screenshot({ path: path.join(OUT, 'tj_awake.png') });
      await p.click('#bSubmit:not([disabled])'); assert.ok((await G(p)).table.flat().includes(106));
      ok('召喚的鳩牌沉睡三回合：鎖頭倒數 3、2、1，拖曳、點選、按「+」都擋下並說明，重新整理後倒數還在；第四回合打得出去');
    })(),
    /* 變色：選手牌（鬼牌、鳩牌擋下並說明）→ 選顏色 → 取消／確認；手牌立即換色、排列位置與標註不變、存檔續玩後還在，下一回合組得出新牌組 */
    (async () => {
      const p = await open('&tj_cards=bianse,zhence'); await start(p); await myTurn(p);
      await p.evaluate(() => {                                   /* 我：紅 4、紅 5、黑 6、鬼牌、鳩牌＋散牌；電腦只有出不了的牌 */
        const s = window.JutorRummikub.state.G, all = [...s.pool, ...s.hands.flat()], mine = [55, 56, 5, 104, 21, 90], junk = [[2, 40], [4, 42], [7, 44]], used = new Set([...mine, ...junk.flat()]);
        s.hands = [[...mine, 106], ...junk]; s.pool = all.filter((x) => !used.has(x)); s.iceBroken = [true, true, true, true]; s.tj.jn = 1; s.tj.sl = [0]; window.JutorRummikub.save();
      });
      const back = async () => { await p.reload(); await p.waitForFunction(() => window.JutorRummikub && window.RummikubTejiuGate.gm); await p.evaluate(() => { window.RummikubTejiu.aiCard = () => null; window.RummikubCore.aiChooseMove = () => ({ action: 'draw' }); const R = window.JutorRummikub; R.resume(R.loadSave()); }); await myTurn(p); };
      await back(); const a = await G(p), dyed = 170 + 5 * 4 + 2;
      const [f] = await boxes(p, '#hand .tile[data-id="5"]'), [t] = await boxes(p, '#hand .tile[data-id="90"]'); await p.mouse.move(f.x + f.w / 2, f.y + f.h / 2); await p.mouse.down(); await p.mouse.move(t.x + 3, t.y + t.h / 2, { steps: 6 }); await p.mouse.up();      /* 手動排過：變色後留在原位 */
      await p.click('#bMark'); await p.click('#hand .tile[data-id="5"]'); await p.click('#bMark'); const h0 = await p.evaluate(() => window.JutorRummikub.hand); assert.equal(h0.mode, 'manual');
      await p.click('#tjTray .tjcard[data-c="bianse"]'); const use = p.locator('[data-tj="use"]'); assert.equal(await use.innerText(), '確認變色'); assert.equal(await use.isDisabled(), true); assert.equal(await p.locator('.tjdye').count(), 0);
      for (const j of [104, 106]) { await p.click(`.tjtiles [data-id2="${j}"]`, { force: true }); assert.equal(await p.locator('.tjsheet .tjwhy').innerText(), '鬼牌和鳩牌不能變色，請選一張數字牌。'); assert.equal(await p.locator('.tjtiles .on, .tjdye').count(), 0); assert.equal(await use.isDisabled(), true); }
      await p.screenshot({ path: path.join(OUT, 'tj_bianse_joker.png') });
      await p.click('.tjtiles [data-id2="5"]'); assert.equal(await p.locator('.tjsheet .tjwhy').isVisible(), false); assert.deepEqual(await p.locator('.tjdye button > b').allInnerTexts(), ['紅', '藍', '橘', '黑']); assert.equal(await p.locator('.tjdye [data-k="0"]').isDisabled(), true); assert.equal(await use.isDisabled(), true);
      await p.click('.tjdye [data-k="2"]'); assert.equal(await use.isDisabled(), false); await use.scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(OUT, 'tj_bianse_sheet.png') });
      await p.click('[data-tj="close"]'); assert.deepEqual((await G(p)).hands, a.hands); assert.deepEqual((await G(p)).tj.cards[0], ['bianse', 'zhence']); assert.equal(await p.evaluate(() => window.JutorRummikub.state.phase), 'human');
      ok('變色・選牌：鬼牌、鳩牌當場擋下並說明；現在的顏色不能選；取消後牌和卡都不變、還是我的回合');
      await p.click('#tjTray .tjcard[data-c="bianse"]'); assert.equal(await p.locator('.tjtiles .on').count(), 0, '重開面板不留上次的選擇'); await p.click('.tjtiles [data-id2="5"]'); await p.click('.tjdye [data-k="2"]'); await use.click();
      await p.waitForSelector('#tjFx:not([hidden]) .tjbig img'); assert.ok(await p.evaluate(() => { const i = document.querySelector('#tjFx .tjbig img'); return i.complete && i.naturalWidth === 540 && /card-bianse\.webp$/.test(i.src); }), '變色卡圖載入'); const b = await G(p);
      assert.equal(b.turn, 1); assert.deepEqual(b.hands[0], a.hands[0].map((x) => (x === 5 ? dyed : x))); assert.deepEqual([b.pool, b.table, b.tj.hit], [a.pool, a.table, a.tj.hit]); await p.waitForSelector('.tjdyefx'); await p.waitForTimeout(950); await p.screenshot({ path: path.join(OUT, 'tj_bianse_fx.png') });
      await p.waitForSelector(`#hand .tile.c2.mark[data-id="${dyed}"]`); assert.equal(await p.locator('#hand .tile[data-id="5"]').count(), 0); const h1 = await p.evaluate(() => window.JutorRummikub.hand); assert.deepEqual([h1.mode, h1.order.slice(0, h0.order.length), h1.xtra.includes(dyed)], ['manual', h0.order.map((x) => (x === 5 ? dyed : x)), false]);
      ok('變色・使用：手牌立即換成新顏色、留在原位、標註還在；這回合不出牌也不抽牌');
      await myTurn(p); await back(); assert.ok((await G(p)).hands[0].includes(dyed)); await p.waitForTimeout(400);
      for (const id of [55, 56, dyed]) await p.click(`#hand .tile[data-id="${id}"]`); const [tb] = await boxes(p, '#table'); await p.mouse.click(tb.x + tb.w - 20, tb.b - 20); await p.waitForSelector('.meld.valid'); await p.screenshot({ path: path.join(OUT, 'tj_bianse_meld.png') }); await p.click('#bSubmit:not([disabled])');
      assert.ok((await G(p)).table.flat().includes(dyed)); await p.waitForSelector(`#melds .tile.c2[data-id="${dyed}"]`); ok('變色・組牌：重新整理續玩後顏色還在，下一回合照新顏色組成順子，打到桌上仍是新顏色');
    })(),
    /* ④ 連抽、交換、凍結；防集火在畫面上鎖住 */
    (async () => {
      const p = await open('&tj_cards=lianchou,jiaohuan,dongjie'); await start(p);
      let [a, b] = await use(p, 'lianchou', 2); assert.equal(b.hands[2].length, a.hands[2].length + 2); assert.equal(b.hands[0].length, a.hands[0].length); assert.equal(b.tj.hit[2], a.tj.n);
      ok('連抽：指定的對手多兩張，自己不出牌也不抽牌');
      [a, b] = await use(p, 'jiaohuan', 3); assert.equal(b.hands[0].length, a.hands[0].length); assert.equal(b.hands[0].filter((x) => a.hands[3].includes(x)).length, 1); assert.equal(b.hands[3].filter((x) => a.hands[0].includes(x)).length, 1);
      ok('交換：各換一張，張數不變');
      [a, b] = await use(p, 'dongjie', 1); assert.equal(b.tj.frz[1], true); await p.waitForSelector('.opp.frz[data-p="1"]');
      ok('凍結對手：名牌結冰');
    })(),
    (async () => {
      const p = await open('&tj_cards=tiaoguo'); await start(p); await myTurn(p);
      await p.evaluate(() => { const s = window.JutorRummikub.state.G; s.tj.hit[2] = s.tj.n; window.JutorRummikub.render({ noAnim: true }); });
      await p.click('#tjTray .tjcard'); assert.equal(await p.locator('.tjwho button[data-p="2"]').isDisabled(), true); assert.ok((await p.locator('.tjwho button[data-p="2"]').innerText()).includes('已被指定'));
      await p.click('[data-tj="close"]'); assert.equal((await G(p)).tj.cards[0].length, 1);
      ok('防集火：這一輪已被指定的對手不能再選');
    })(),
    /* ⑤ 我被凍結：整個畫面冰框、桌上的牌鎖住、不能用卡；抽 2 選 1；存檔續玩 */
    (async () => {
      const p = await open('&tj_cards=zhence&tj_draw=zhaohuan,tiaoguo');
      await start(p); await myTurn(p);
      await p.evaluate(() => { const s = window.JutorRummikub.state.G; s.tj.frz[0] = true; s.iceBroken[0] = true; const used = [13, 14, 15]; s.hands = s.hands.map((h) => h.filter((x) => !used.includes(x))); s.pool = s.pool.filter((x) => !used.includes(x)); s.table = [used]; window.JutorRummikub.save(); });
      await p.reload(); await p.waitForFunction(() => window.JutorRummikub); await p.evaluate(() => { window.RummikubTejiu.aiCard = () => null; const R = window.JutorRummikub, s = R.loadSave(); R.resume(s); });
      await myTurn(p); await p.waitForSelector('#tjIce:not([hidden])'); assert.equal(await p.locator('.meld.locked').count(), 1);
      const [ice, hand, bar] = await boxes(p, '#tjIce', '#hand', '#bar'); assert.ok(ice.w === 390 && ice.h === 844 && hand.x >= 11 && bar.b <= 844 - 11, '冰框不蓋住手牌與按鈕');
      await p.waitForTimeout(500); await p.screenshot({ path: path.join(OUT, 'tj_frozen.png') });
      await p.click('#tjTray .tjcard'); assert.ok((await p.locator('.tjwhy').innerText()).includes('被凍結')); assert.equal(await p.locator('[data-tj="use"]').isDisabled(), true); await p.click('[data-tj="close"]');
      ok('被凍結：冰框、桌牌鎖住、不能用卡；存檔續玩後狀態還在');
      await p.click('#bDraw'); assert.equal((await G(p)).tj.frz[0], false); await myTurn(p); await p.click('#bDraw'); await p.waitForFunction(() => !document.querySelector('#tjPick').hidden, null, { timeout: 30000 });
      assert.equal(await p.locator('#bDraw').isDisabled(), true); assert.equal(await p.locator('#bSubmit').isDisabled(), true);
      await p.waitForSelector('.tjflip.open >> nth=1'); await p.click('.tjflip >> nth=1'); await p.waitForTimeout(600); await p.screenshot({ path: path.join(OUT, 'tj_pick.png') });
      await p.click('[data-tj="take"]'); await p.waitForSelector('#tjPick', { state: 'hidden' }); assert.deepEqual((await G(p)).tj.cards[0], ['zhence', 'tiaoguo']); assert.equal(await p.locator('#bDraw').isDisabled(), false);
      ok('第 3 回合抽 2 選 1：翻牌、選完才能行動，選的卡進手牌');
    })(),
    /* ⑥ 版面：四種手機尺寸，卡牌列、手牌、按鈕都在畫面內且互不重疊 */
    (async () => {
      for (const [w, h] of [[390, 844], [360, 640], [320, 568], [844, 390]]) {
        const p = await open('&tj_cards=dongjie,huanpai,zhence', { viewport: { width: w, height: h } }); await start(p); await myTurn(p); await p.waitForTimeout(900);
        const [tray, hand, bar, tbl] = await boxes(p, '#tjTray', '#hand', '#bar', '#table'), tag = `${w}x${h}`;
        assert.ok(tray.b <= hand.y + 1 && hand.b <= bar.y + 1 && bar.b <= h + 1 && bar.r <= w + 1, tag + ' 不重疊、不超出'); assert.ok(tbl.h >= 90, tag + ' 桌面高度 ' + tbl.h);
        assert.equal(await p.evaluate(() => { const H = document.querySelector('#hand').getBoundingClientRect(); return [...document.querySelectorAll('#hand .tile')].every((e) => { const r = e.getBoundingClientRect(); return r.bottom <= H.bottom + 1 && r.right <= H.right + 1; }); }), true, tag + ' 手牌都看得到');
        await p.screenshot({ path: path.join(OUT, `tj_${tag}.png`) }); await p.context().close();
      }
      ok('手機直放、小螢幕、橫放：卡牌列不擋手牌與按鈕');
    })(),
    /* 標題蓋印章：「特鳩」蓋住「鳩特」，「拉密」的位置和一般模式一樣，不壓到返回箭頭、不換行 */
    (async () => {
      const at = (p, sel) => p.evaluate((sel) => {
        const e = document.querySelector(sel), w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), box = (n, t) => { const r = document.createRange(), i = n.data.indexOf(t); r.setStart(n, i); r.setEnd(n, i + 2); const b = r.getBoundingClientRect(); return { x: b.left, r: b.right, y: b.top, b: b.bottom }; };
        let n, lami, old; while ((n = w.nextNode())) { if (n.data.includes('拉密')) lami = box(n, '拉密'); if (n.data.includes('鳩特')) old = box(n, '鳩特'); }
        const t = e.querySelector('.tjtag'), b = t && t.getBoundingClientRect(), m = t && new DOMMatrix(getComputedStyle(t).transform), x = e.querySelector('[role="img"]');
        return { lami, old, h: e.getBoundingClientRect().height, text: e.textContent, stamp: b && { x: b.left, r: b.right, y: b.top, b: b.bottom }, deg: m && Math.atan2(m.b, m.a) * 180 / Math.PI, name: x && x.getAttribute('aria-label'), home: document.querySelector('header .home').getBoundingClientRect().right };
      }, sel);
      for (const w of [320, 360, 390, 430]) {
        const p = await open('', { viewport: { width: w, height: 780 } }), got = {};
        for (const tj of [false, true]) { await start(p, { tj, rounds: 3 }); await p.waitForTimeout(100); await p.evaluate(() => document.fonts.ready); got[tj] = [await at(p, '#rkTitle')]; await p.evaluate(() => window.JutorRummikub.showSetup(false)); got[tj].push(await at(p, '#modal h2')); await p.evaluate(() => window.JutorRummikub.showHome()); got[tj].push(await at(p, '#modal h2')); }
        assert.deepEqual(got.true.pop(), got.false.pop(), w + ' 主目錄：標題不受特鳩開關影響');
        got.true.forEach((t, i) => {
          const o = got.false[i], tag = `${w} 第 ${i + 1} 種標題`; assert.equal(o.text, '鳩特拉密', tag); assert.equal(o.stamp, null); assert.equal(t.name, '鳩特拉密特鳩模式', tag);
          assert.ok(Math.abs(t.lami.x - o.lami.x) < 0.5 && Math.abs(t.lami.r - o.lami.r) < 0.5 && t.h === o.h, tag + '「拉密」不位移、不換行');
          assert.ok(t.stamp.x <= t.old.x && t.stamp.y <= t.old.y && t.stamp.b >= t.old.b && t.stamp.r >= t.old.r - 2 && t.stamp.r <= t.lami.x + 4, tag + ' 印章蓋住「鳩特」、不蓋到「拉密」' + JSON.stringify(t)); assert.ok(t.deg <= -6 && t.deg >= -10, tag + ' 角度 ' + t.deg);
          if (!i) { assert.ok(t.stamp.x >= t.home - 1, tag + ' 不壓到返回箭頭'); assert.ok(Math.abs(t.lami.y - o.lami.y) < 0.5); }
        });
        await p.context().close();
      }
      ok('標題蓋印章：開局設定、對局標題列讀作「特鳩拉密」；「拉密」不位移，320～430 寬都不溢出；主目錄與一般模式標題不變');
    })(),
    /* ⑦ 整局打完（我這邊也用電腦的公開資訊決策代打，實際走畫面按鈕） */
    ...[1, 2].map(async (k) => {
      const p = await open('', { fast: 25 }); await start(p, k === 2 ? { rounds: 3 } : {});
      const r = await p.evaluate(async () => {
        const R = window.JutorRummikub, C = window.RummikubCore, T = window.RummikubTejiu, S = (ms) => new Promise((f) => setTimeout(f, ms)), log = { cards: 0, picks: 0, turns: 0, bot: {} };
        const seen = new Set(), t0 = Date.now(); let last = '';
        while (R.state.G.status === 'playing' && Date.now() - t0 < 60000) {
          const { G, phase, draft } = R.state;
          document.querySelectorAll('.opp').forEach((e, i) => { const m = /用(\S+)/.exec(e.innerText); if (m && !seen.has(G.tj.n + ':' + i)) { seen.add(G.tj.n + ':' + i); log.bot[m[1]] = 1; } });
          if (phase !== 'human' || !draft || G.turn !== 0) { await S(100); continue; }
          if (G.tj.offer) { const b = document.querySelectorAll('.tjflip')[1]; if (!b || !b.classList.contains('open')) { await S(100); continue; } b.click(); document.querySelector('[data-tj="take"]').click(); log.picks++; continue; }
          const key = G.tj.n + ''; if (key === last) { await S(50); continue; } last = key; log.turns++;
          const mv = C.aiChooseMove(T.viewOf(G, 0), 'normal'), a = T.aiCard(T.pub(G, 0), mv);
          if (a) {
            document.querySelector(`#tjTray .tjcard[data-c="${a.c}"]`).click();
            if (a.tile !== undefined) document.querySelector(`.tjtiles [data-id2="${a.tile}"]`).click();
            if (a.color !== undefined) document.querySelector(`.tjdye [data-k="${a.color}"]`).click();
            if (a.t !== undefined) document.querySelector(`.tjwho [data-p="${a.t}"]`).click();
            document.querySelector('[data-tj="use"]').click(); log.cards++;
          } else if (mv.action === 'play') { draft.table = mv.table; draft.hand = mv.hand; R.render({ noAnim: true }); document.querySelector('#bSubmit').click(); } else document.querySelector('#bDraw').click();
          await S(20);
        }
        await S(16000);
        const g = R.state.G, hist = R.match.hist[0];
        return { log, status: g.status, winner: g.winner, hands: g.hands, hist, text: document.querySelector('#modal').innerText, over: !document.querySelector('#modal').hidden };
      });
      assert.equal(r.status, 'finished', JSON.stringify(r.log)); assert.ok(r.over); assert.ok(r.log.picks > 0 && Object.keys(r.log.bot).length > 0, JSON.stringify(r.log));
      const pts = r.hands.map((h) => h.reduce((s, id) => s + C.tileValue(id), 0));
      r.hist.forEach((d, i) => { if (i !== r.winner) assert.equal(d, pts[i] ? -pts[i] : 0); }); assert.equal(r.hist.reduce((x, y) => x + y, 0), 0);
      if (k === 1) assert.ok(!r.text.includes('登上排行榜'));
      ok(`整局打完並結算（${k === 1 ? '一局' : '三局賽第一局'}）：我 ${r.log.turns} 回合、用卡 ${r.log.cards} 次、抽卡 ${r.log.picks} 次；電腦用過 ${Object.keys(r.log.bot).join('、')}`);
    }),
  ]);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log(`Rummikub tejiu e2e passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
