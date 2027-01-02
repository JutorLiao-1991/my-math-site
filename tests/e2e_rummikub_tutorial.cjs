/* 鳩特拉密新手教學（比照鳩特花牌的寫死教學局）：瀏覽器端到端，從主目錄進入、照聚光燈一步一步點到出完牌。
   - 1 對 1：只有一位對手（幼年小廖），固定發牌、固定牌堆、對手照劇本走
   - 只接受框起來的目標：點錯牌、提早按出牌都沒反應；教學中不能拖曳
   - 不存檔（原本單人存檔不變）、不進排行榜；跳過教學回主目錄
   前置同 e2e_rummikub_online.cjs：python3 -m http.server 8123、Firebase 模擬器 127.0.0.1:9000、FIREBASE_SDK。
   執行：FIREBASE_SDK=… node tests/e2e_rummikub_tutorial.cjs [截圖資料夾] */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { chromium } = require('./pw_app.cjs');
const SDK = process.env.FIREBASE_SDK, OUT = process.argv[2] || '/tmp';
const PAGE = 'http://127.0.0.1:8123/games/rummikub.html?rk_emu=127.0.0.1:9000&ceremony=0';
let n = 0;
const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

(async () => {
  const browser = await chromium.launch(), errors = [];
  const ctx = await browser.newContext({ viewport: { width: 420, height: 860 }, deviceScaleFactor: 1 });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (route) => {
    route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(path.join(SDK, path.basename(new URL(route.request().url()).pathname))) });
  });
  const writes = [];
  await ctx.route(/firebaseio\.com|firebasedatabase\.app/, (route) => { writes.push(route.request().url()); route.abort(); });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(PAGE);
  await p.waitForSelector('#modal:not([hidden]) .hm .hmenu');

  /* 先開一場單人對局，留下存檔：教學前後存檔要一模一樣 */
  await p.click('.hbtn[data-do="solo"]');
  await p.click('[data-do="next"]');
  for (let k = 0; k < 3; k++) await p.click(`.chip[data-lv="${k}:easy"]`);
  await p.click('[data-do="go"]');
  await p.waitForFunction(() => window.JutorRummikub.state.phase === 'human' && document.querySelector('#modal').hidden);
  await p.click('#bRestart'); await p.click('[data-do="home"]');
  await p.waitForSelector('.hm .hmenu');
  const saveBefore = await p.evaluate(() => localStorage.getItem('rk_save'));
  assert.ok(saveBefore && JSON.parse(saveBefore).G.players === 4);

  await p.click('.hbtn[data-do="tutorial"]');
  await p.waitForFunction(() => window.JutorRummikub.tutorial.active && window.JutorRummikub.tutorial.shown);
  const st0 = await p.evaluate(() => { const s = window.JutorRummikub.state; return { players: s.G.players, hand: s.G.hands[0].length, bot: s.G.hands[1].length, opps: document.querySelectorAll('#opps .opp').length, name: document.querySelector('#opps .opp .nm').firstChild.textContent }; });
  assert.deepEqual(st0, { players: 2, hand: 14, bot: 14, opps: 1, name: '幼年小廖' });
  assert.equal(await p.locator('#bRestart').innerText(), '離開');
  await p.screenshot({ path: path.join(OUT, 'rk_tut_start.png') });
  ok('主目錄「新手教學」→ 寫死的 1 對 1 教學局：你 14 張、幼年小廖 14 張，聚光燈說明出現');

  const T = () => p.evaluate(() => window.JutorRummikub.tutorial);
  /* 牌的 FLIP 位移動畫（發牌、出牌、抽牌）播完才量位置；聚光燈本身的 CSS 動畫不算 */
  const settle = () => p.waitForFunction(() => document.getAnimations().every((a) => a instanceof CSSAnimation || a.playState !== 'running'));
  const spotCenter = async () => { const b = await p.locator('#tutSpot').boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  /* 桌面空白處：在 #table 裡找一個不在任何牌組上的點 */
  const emptyTablePoint = () => p.evaluate(() => {
    const r = document.querySelector('#table').getBoundingClientRect();
    for (let y = r.bottom - 12; y > r.top + 8; y -= 14) for (let x = r.left + 12; x < r.right - 8; x += 18) {
      const el = document.elementFromPoint(x, y);
      if (el && el.closest('#table') && !el.closest('.meld,.tile,.sig')) return [x, y];
    }
    return null;
  });
  const shots = new Set(['破冰', '點「+」', '借桌上的牌', '抽到鳩特 Joker！', '最後一手']);
  let guard = 0, triedWrong = false, triedEarly = false;
  const kinds = new Set();
  while ((await T()).active) {
    if (++guard > 80) throw new Error('教學卡住：' + JSON.stringify(await T()));
    await p.waitForFunction(() => { const t = window.JutorRummikub.tutorial; return !t.active || t.shown; }, null, { timeout: 15000 });
    await settle();
    const t = await T(); if (!t.active) break;
    kinds.add(t.k);
    const selN = await p.evaluate(() => document.querySelectorAll('.tile.sel').length);
    const title = await p.locator('#tutBox > b').innerText();
    if (shots.has(title)) await p.screenshot({ path: path.join(OUT, `rk_tut_${t.step}.png`) });
    if (t.k === 'next') { await p.click('#tutBox [data-do="tutnext"]'); }
    else if (t.k === 'tap') {
      if (!triedWrong) {                                       /* 點錯牌：不會選起來 */
        triedWrong = true;
        const wrong = await p.evaluate(() => { const r = document.querySelector('#hand .tile[data-id="52"]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });   /* 紅 1：第一步不需要的牌 */
        await p.mouse.click(...wrong);
        assert.equal(await p.evaluate(() => document.querySelectorAll('#hand .tile.sel').length), 0, '點錯的牌不會被選');
        /* 教學中不能拖曳：把框起來的牌拖到桌面，桌面不變（放開時只當成點選） */
        const before = await p.evaluate(() => JSON.stringify(window.JutorRummikub.state.draft.table));
        const [x, y] = await spotCenter();
        await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y - 200, { steps: 6 }); await p.mouse.up();
        assert.equal(await p.evaluate(() => JSON.stringify(window.JutorRummikub.state.draft.table)), before, '教學中不能拖曳');
        assert.equal((await T()).step, t.step);
        continue;
      }
      await p.mouse.click(...(await spotCenter()));
    } else if (t.k === 'table') {
      if (!triedEarly) {                                       /* 牌還沒放上桌就按出牌：沒反應 */
        triedEarly = true;
        await p.click('#bSubmit', { force: true }).catch(() => {});
        assert.equal((await T()).step, t.step);
      }
      const pt = await emptyTablePoint(); assert.ok(pt, '桌面要有空白處');
      await p.mouse.click(...pt);
    } else if (t.k === 'plus') {
      const id = await p.evaluate(() => { const s = document.querySelector('#tutSpot').getBoundingClientRect(); const m = [...document.querySelectorAll('#melds .meld')].find((e) => { const r = e.getBoundingClientRect(); return Math.abs(r.left - s.left - 5) < 2 && Math.abs(r.top - s.top - 5) < 2; }); return m.dataset.mi; });
      await p.click(`#melds .plus[data-plus="${id}"]`);
    } else if (t.k === 'act') { await p.mouse.click(...(await spotCenter())); }
    /* 每一下之後：步驟往下，或（同一步要點好幾張牌時）選到的牌多一張 */
    await p.waitForFunction(([i, k]) => { const t = window.JutorRummikub.tutorial; return !t.active || t.step !== i || document.querySelectorAll('.tile.sel').length !== k; }, [t.step, selN], { timeout: 15000 })
      .catch(async () => { await p.screenshot({ path: path.join(OUT, 'rk_tut_stuck.png') }); throw new Error('教學卡在 ' + JSON.stringify(await T()) + ' ' + title); });
  }
  assert.deepEqual([...kinds].sort(), ['act', 'next', 'plus', 'table', 'tap']);
  ok('照聚光燈完成每一步（說明／點牌／放上桌／「+」接牌／出牌／抽牌）；點錯牌、提早出牌、拖曳都沒反應');

  await p.waitForSelector('#modal:not([hidden]) h2');
  const end = await p.locator('#modal').innerText();
  assert.ok(end.includes('教學完成') && end.includes('計分') && end.includes('幼年小廖'), end);
  assert.equal(await p.locator('[data-do="rksubmit"]').count(), 0, '教學局沒有登上排行榜按鈕');
  const fin = await p.evaluate(() => { const s = window.JutorRummikub.state; return { w: s.G.winner, mine: s.G.hands[0].length, table: s.G.table.length, phase: s.phase }; });
  assert.deepEqual(fin, { w: 0, mine: 0, table: 5, phase: 'over' });
  assert.equal(await p.locator('#rkBox').count(), 0, '教學局不進排行榜');
  await p.screenshot({ path: path.join(OUT, 'rk_tut_done.png') });
  ok('出完手牌 → 教學完成畫面（計分說明，沒有排行榜）');

  const noT = (x) => { const o = JSON.parse(x); delete o.t; return o; };   /* 只比牌局內容（進教學前會把暫停的單人局再存一次，時間戳會變） */
  assert.deepEqual(noT(await p.evaluate(() => localStorage.getItem('rk_save'))), noT(saveBefore));
  assert.ok(!writes.some((u) => /rk_rank|wt_rank/.test(u)), writes.join('\n'));
  ok('教學不動原本的單人存檔，也沒有寫排行榜');

  /* 再玩一次 → 中途跳過 → 主目錄；單人模式還能繼續原本那局 */
  await p.click('#modal [data-do="tutorial"]');
  await p.waitForFunction(() => window.JutorRummikub.tutorial.shown);
  await p.click('#tutBox [data-do="tutquit"]');
  await p.waitForSelector('#modal:not([hidden]) .hm .hmenu');
  assert.equal(await p.evaluate(() => window.JutorRummikub.tutorial.active), false);
  assert.ok(await p.locator('#tut').isHidden());
  await p.click('.hbtn[data-do="solo"]');
  await p.click('[data-do="resume"]');
  await p.waitForFunction(() => window.JutorRummikub.state.G.players === 4 && document.querySelector('#modal').hidden);
  ok('跳過教學回主目錄；單人模式仍可繼續原本那局');

  assert.deepEqual(errors, []);
  ok('沒有頁面錯誤');
  await browser.close();
  console.log('Rummikub tutorial e2e passed');
})().catch((e) => { console.error(e); process.exit(1); });
