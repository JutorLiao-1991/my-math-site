/* 鳩特拉密「特鳩模式」單人端到端：開關、抽卡、八張卡逐一使用、凍結、存檔續玩、整局打完、一般模式不受影響、手機版面。
   前置：python3 -m http.server 8123（不需要模擬器；外部連線一律擋掉）。執行：node tests/e2e_rummikub_tejiu.cjs [截圖資料夾]
   強制給卡：?tj_cards=（自己開局的卡）、?tj_bot=（第一位電腦開局的卡）、?tj_draw=（接下來抽到的卡），以逗號分隔卡片代號。 */
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require('playwright');
const OUT = process.argv[2] || '/tmp', URL0 = 'http://127.0.0.1:8123/games/rummikub.html?ceremony=0';
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

(async () => {
  const browser = await chromium.launch(), errors = [];
  async function open(q = '', { viewport = { width: 390, height: 844 }, fast = 1, gate = true, ctx: old } = {}) {
    const ctx = old || await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true });
    await ctx.route(/gstatic|firebaseio|firebasedatabase/, (r) => r.abort());
    if (fast > 1) await ctx.addInitScript((k) => { const st = window.setTimeout; window.setTimeout = (f, ms, ...a) => st(f, (ms || 0) / k, ...a); }, fast);
    const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(URL0 + (gate ? '&tejiu=1' : '') + q); await p.waitForFunction(() => window.JutorRummikub); p.setDefaultTimeout(15000);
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
      assert.equal(await p.locator('#tjTag').isVisible(), false); assert.equal(await p.evaluate(() => document.body.classList.contains('tj')), false);
      await p.click('.hbtn[data-do="solo"]');
      assert.equal(await p.locator('.tjsw').getAttribute('aria-checked'), 'false');
      assert.ok((await p.locator('#rkHint').innerText()).includes('可以登上排行榜'));
      await p.click('.tjsw');
      assert.equal(await p.locator('.tjsw').getAttribute('aria-checked'), 'true'); assert.ok(await p.locator('#modal h2 .tjtag').isVisible());
      assert.ok((await p.locator('#rkHint').innerText()).includes('不列入排行榜'));
      await p.screenshot({ path: path.join(OUT, 'tj_setup.png') });
      await p.click('[data-tj="cards"]'); assert.equal(await p.locator('.tjgal img').count(), 8); await p.click('[data-tj="back"]');
      await p.click('[data-do="next"]'); for (let k = 0; k < 3; k++) await p.click(`.chip[data-lv="${k}:easy"]`); await p.click('[data-do="go"]');
      await myTurn(p); assert.ok((await G(p)).tj); assert.ok(await p.locator('#tjTag').isVisible()); assert.equal(await p.locator('#tjTray .tjslot').count(), 3);
      ok('開局設定可開特鳩模式：標題出現「特鳩」小牌、八張卡說明、節慶配色');
    })(),
    /* 隱藏閘門：一般網址完全沒有入口，記住的開關、特鳩存檔、測試參數都不生效；同一台裝置換回測試網址就能續玩 */
    (async () => {
      const p = await open(); assert.ok(await p.locator('.hm .tjsw').isVisible()); await start(p); await myTurn(p); assert.ok((await G(p)).tj);
      assert.equal(JSON.parse(await p.evaluate(() => localStorage.getItem('rk_rules'))).tj, true); const ctx = p.context(); await p.close();
      const q = await open('&tj_cards=dongjie', { gate: false, ctx }), none = async (w) => {
        assert.equal(await q.locator('.tjsw,[data-tj],.tjtag:not([hidden])').count(), 0, w); assert.ok(!/特鳩|功能卡|鳩牌/.test(await q.locator('#modal').innerText()), w); assert.equal(await q.locator('body.tj').count(), 0, w); };
      await none('主目錄'); assert.ok(!(await q.locator('[data-do="solo"]').innerText()).includes('上一局')); await q.screenshot({ path: path.join(OUT, 'tj_gate_home.png') });
      await q.click('.hm [data-do="rules"]'); await none('規則'); await q.close();
      const s = await open('', { gate: false, ctx }); await s.click('.hbtn[data-do="solo"]');
      assert.equal(await s.locator('.tjsw,[data-tj]').count(), 0); assert.ok(!(await s.locator('#modal').innerText()).includes('特鳩')); assert.equal(await s.locator('[data-do="resume"]').count(), 0); await s.close();
      const r = await open('', { ctx }); await r.click('.hbtn[data-do="solo"]'); await r.click('[data-do="resume"]'); await r.waitForFunction(() => window.JutorRummikub.state.G && window.JutorRummikub.state.G.tj); await r.close();
      const f = await open('', { gate: false, ctx }); await start(f); await myTurn(f);                     /* 就算直接呼叫開局也開不了 */
      assert.equal((await G(f)).tj, undefined); assert.equal(await f.locator('body.tj').count(), 0); assert.equal(JSON.parse(await f.evaluate(() => localStorage.getItem('rk_rules'))).tj, false);
      ok('隱藏閘門：一般網址沒有任何入口，記住的開關、特鳩存檔、測試參數都不生效；換回 ?tejiu=1 可續玩');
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
      [a, b] = await use(p, 'tiaoguo', 3); assert.deepEqual(b.tj.sk, [3]); assert.equal(b.turn, 2); await p.waitForFunction(() => /被跳過/.test(document.querySelector('#opps').innerText));
      ok('跳過：下家直接略過');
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
      const pts = r.hands.map((h) => h.reduce((s, id) => s + (id >= 106 ? 50 : id >= 104 ? 30 : (id % 13) + 1), 0));
      r.hist.forEach((d, i) => { if (i !== r.winner) assert.equal(d, pts[i] ? -pts[i] : 0); }); assert.equal(r.hist.reduce((x, y) => x + y, 0), 0);
      if (k === 1) assert.ok(!r.text.includes('登上排行榜'));
      ok(`整局打完並結算（${k === 1 ? '一局' : '三局賽第一局'}）：我 ${r.log.turns} 回合、用卡 ${r.log.cards} 次、抽卡 ${r.log.picks} 次；電腦用過 ${Object.keys(r.log.bot).join('、')}`);
    }),
  ]);
  assert.deepEqual(errors, []);
  await browser.close();
  console.log(`Rummikub tejiu e2e passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
