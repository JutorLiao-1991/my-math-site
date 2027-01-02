/* 鳩特拉密「主目錄是權威畫面」驗收矩陣：主目錄的主題、標題、GM 設定、節慶入口只由「是不是 GM」＋「是否在開放期間」決定，
   從任何畫面返回、重新整理之後，都要和第一次打開時逐項相同；整段流程也不能寫入開放期間、GM 名單等共用資料。
   前置：python3 -m http.server 8123（不需要模擬器；資料庫是假的，絕不連正式資料庫）。執行：node tests/e2e_rummikub_tejiu_home.cjs [截圖資料夾] */
const assert = require('node:assert/strict'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const OUT = process.argv[2] || '/tmp', URL0 = (process.env.RK_BASE || 'http://127.0.0.1:8123') + '/games/rummikub.html?ceremony=0';
const CODE = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG', TPE = (n = 0) => new Date(Date.now() + 8 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const OPEN = { from: TPE(-1), to: TPE(1) }, bad = [], errors = [];
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

(async () => {
  const browser = await chromium.launch();
  async function open({ gm, win, pref }) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true }), writes = [];
    await ctx.route(/gstatic|firebaseio|firebasedatabase/, (r) => {
      const q = r.request(), u = new URL(q.url()); if (!u.host.includes('firebaseio')) return r.abort();
      if (u.pathname.startsWith('/page_views/')) return r.fulfill({ json: null });              /* 全站瀏覽次數，與遊戲無關 */
      if (q.method() !== 'GET') { writes.push(q.method() + ' ' + u.pathname); return r.abort(); }
      if (u.pathname === '/rk_tejiu.json') return r.fulfill({ json: win });
      if (u.pathname.startsWith('/gm_keys/')) return r.fulfill({ body: u.pathname === `/gm_keys/${CODE}.json` ? 'true' : 'null', contentType: 'application/json' });
      if (u.pathname.startsWith('/sync/')) return r.fulfill({ json: {} });
      return r.abort();
    });
    /* 每次載入前：GM 同步碼（只在自己裝置）；pref＝這台裝置之前開過特鳩局 */
    await ctx.addInitScript(([c, pref]) => { if (c) localStorage.setItem('jutor-sync-v1', JSON.stringify({ code: c })); if (pref && !localStorage.getItem('rk_rules')) localStorage.setItem('rk_rules', JSON.stringify({ ice: 30, rounds: 1, tj: true })); }, [gm ? CODE : '', pref]);
    const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', (e) => errors.push(e.message)); p.writes = writes; p.gm = gm;
    const got = p.waitForResponse(/rk_tejiu\.json/); await p.goto(URL0); await got; await ready(p); return p;
  }
  const ready = async (p) => { await p.waitForFunction((gm) => window.JutorRummikub && window.RummikubTejiuGate.gm === gm, p.gm); await p.waitForTimeout(250); };
  /** 主目錄看得到的一切：主題、實際底色、標題、每個入口的文字、有沒有蓋在上面的特鳩畫面。「有上一局可以繼續」是存檔提示，不算版面 */
  const look = (p) => p.evaluate(() => {
    const vis = (e) => !!e && !e.hidden && e.getClientRects().length > 0, css = (s) => getComputedStyle(document.querySelector(s));
    const hm = document.querySelector('#modal:not([hidden]) .hm'); if (!hm) return { home: false, modal: document.querySelector('#modal').innerText.slice(0, 80) };
    return { home: true, red: document.body.classList.contains('tj'), body: css('body').backgroundColor, sheet: css('#modal .sheet').backgroundImage + css('#modal .sheet').backgroundColor, btn: css('.hbtn').backgroundColor,
      title: hm.querySelector('h2').innerText, bar: document.querySelector('header b').innerText, stamp: document.querySelectorAll('.tjtag:not([hidden])').length,
      items: [...hm.querySelectorAll('button')].map((b) => b.innerText.replace('有上一局可以繼續・', '').replace(/\s+/g, ' ').trim()), gm: vis(hm.querySelector('[data-tj="gm"]')), fest: vis(hm.querySelector('[data-tj="mode"]')),
      over: ['#tjTray', '#tjPick', '#tjFx', '#tjIce'].filter((s) => vis(document.querySelector(s))) };
  });
  const HOME = '#modal [data-do="home"],#modal [data-net="home"]';
  const back = async (p) => { await p.locator(HOME).last().click(); await p.waitForSelector('#modal .hm'); };
  const solo = (p) => p.click('.hbtn[data-do="solo"]');
  /** 把設定裡的特鳩開關切成 want（看不到開關就略過） */
  const sw = async (p, want) => { const s = p.locator('#modal .tjsw[role="switch"]'); if (await s.count() && (await s.getAttribute('aria-checked') === 'true') !== want) await s.click(); };
  const start = (p, tj) => p.evaluate((tj) => { window.JutorRummikub.start({ ice: 30, rounds: 1, tj }, ['easy', 'easy', 'easy']); }, tj);
  const mine = (p) => p.waitForFunction(() => window.JutorRummikub.state.phase === 'human', null, { timeout: 30000 });
  const quit = async (p) => { await p.click('#bRestart'); await back(p); };

  /** 每一種往返：做完都要回到主目錄 */
  const trips = (o) => [
    ['單人設定（特鳩關）', async (p) => { await solo(p); await sw(p, false); await back(p); }],
    ['單人設定（特鳩開）', async (p) => { await solo(p); await sw(p, true); if (o.allowed) assert.equal((await p.evaluate(() => document.body.classList.contains('tj'))), true, '設定畫面本身要有特鳩主題'); await back(p); }],
    ['單人設定第二步（特鳩開）', async (p) => { await solo(p); await sw(p, true); await p.click('[data-do="next"]'); await back(p); }],
    ...(o.allowed ? [
      ['節慶「試試看」', async (p) => { await p.click('.hm [data-tj="mode"]'); assert.equal(await p.locator('#modal .tjsw').getAttribute('aria-checked'), 'true', '試試看要進到特鳩開著的設定'); await back(p); }],
      ['再按一次「試試看」', async (p) => { await p.click('.hm [data-tj="mode"]'); assert.equal(await p.locator('#modal .tjsw').getAttribute('aria-checked'), 'true', '試試看不能變成關掉'); await p.click('[data-tj="cards"]'); await p.click('[data-tj="back"]'); await back(p); }],
    ] : []),
    ...(o.gm ? [['GM 設定', async (p) => { await p.click('[data-tj="gm"]'); assert.equal(await p.evaluate(() => document.body.classList.contains('tj')), false, 'GM 設定不能是特鳩主題'); await back(p); }]] : []),
    ['戰功彪炳', async (p) => { await p.click('.hbtn[data-do="rank"]'); await back(p); }],
    ['多人入口', async (p) => { await p.click('.hbtn[data-do="online"]'); await back(p); }],
    ['規則說明', async (p) => { await p.click('.hm [data-do="rules"]'); await back(p); }],
    ['新手教學', async (p) => { await p.click('.hbtn[data-do="tutorial"]'); await p.waitForFunction(() => window.JutorRummikub.tutorial.active); await p.evaluate(() => { const b = document.createElement('button'); b.dataset.do = 'tutquit'; document.body.appendChild(b); b.click(); b.remove(); }); await p.waitForSelector('#modal .hm'); }],
    ['對局中回主目錄（要求特鳩）', async (p) => { await start(p, true); await mine(p); if (o.allowed) assert.ok(await p.evaluate(() => !!window.JutorRummikub.state.G.tj)); await quit(p); }],
    ['對局中回主目錄後轉向、重畫', async (p) => { await start(p, true); await mine(p); await quit(p); await p.setViewportSize({ width: 400, height: 844 }); await p.waitForTimeout(150); await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(150); }],
    ['電腦出牌途中回主目錄', async (p) => { await start(p, true); await mine(p); await p.click('#bDraw'); await p.waitForFunction(() => window.JutorRummikub.state.phase === 'bots'); await quit(p); await p.waitForTimeout(6500); }],
    ['繼續上一局再返回', async (p) => { await solo(p); await p.click('[data-do="resume"]'); await mine(p); await quit(p); }],
    ['重新整理', async (p) => { await p.reload(); await ready(p); await p.waitForSelector('#modal .hm'); }],
  ];

  const CASES = [
    { id: 'A', name: 'GM＋未開放', gm: true, win: null, allowed: true, items: 6 },
    { id: 'A2', name: 'GM＋未開放＋這台開過特鳩局', gm: true, win: null, pref: true, allowed: true },
    { id: 'B', name: '一般玩家＋未開放', gm: false, win: null, allowed: false },
    { id: 'B2', name: '一般玩家＋已結束＋這台開過特鳩局', gm: false, win: { from: TPE(-3), to: TPE(-1) }, pref: true, allowed: false },
    { id: 'C', name: '一般玩家＋開放期間', gm: false, win: OPEN, allowed: true },
    { id: 'C2', name: 'GM＋開放期間', gm: true, win: OPEN, allowed: true },
  ];
  await Promise.all(CASES.map(async (o) => {
    const p = await open(o), first = await look(p), fail = (w, e) => bad.push(`${o.id} ${o.name}｜${w}：${e}`);
    await p.screenshot({ path: path.join(OUT, `home_${o.id}_first.png`) });
    const want = { home: true, red: false, title: '鳩特拉密', bar: '鳩特拉密', stamp: 0, gm: o.gm, fest: o.allowed, over: [] };
    for (const k of Object.keys(want)) if (JSON.stringify(first[k]) !== JSON.stringify(want[k])) fail('初始主目錄', `${k}＝${JSON.stringify(first[k])}，應為 ${JSON.stringify(want[k])}`);
    if (!o.allowed && /特鳩|鳩牌|GM/.test(first.items.join())) fail('初始主目錄', '不該提到特鳩或 GM');
    const base = { ...first, ...want };
    for (const [w, go] of trips(o)) {
      try {
        await go(p); const now = await look(p), diff = Object.keys({ ...base, ...now }).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(base[k]));
        if (diff.length) { fail(w, diff.map((k) => `${k} ${JSON.stringify(base[k])}→${JSON.stringify(now[k])}`).join('；').slice(0, 420)); if (process.env.RK_SHOT) await p.screenshot({ path: path.join(OUT, `home_${o.id}_bad.png`) }); }
      } catch (e) { fail(w, '走不完：' + e.message.split('\n')[0]); }
      if (!(await look(p)).home) { await p.reload(); await ready(p); }
      if (w === '單人設定（特鳩開）') await p.screenshot({ path: path.join(OUT, `home_${o.id}_back.png`) });
    }
    const shared = p.writes.filter((x) => !/^\w+ \/sync\//.test(x)); if (shared.length) fail('共用資料', '不該有寫入：' + shared.join());
    await p.context().close();
    if (!bad.some((x) => x.startsWith(o.id + ' '))) ok(`${o.id} ${o.name}：${trips(o).length} 種往返後，主目錄逐項與初始相同；沒有寫入共用資料`);
  }));
  errors.forEach((e) => bad.push('網頁錯誤：' + e));
  await browser.close();
  if (bad.length) { console.error(bad.sort().join('\n')); process.exit(1); }
  console.log(`Rummikub tejiu home e2e passed (${n})`);
})().catch((e) => { console.error(e); process.exit(1); });
