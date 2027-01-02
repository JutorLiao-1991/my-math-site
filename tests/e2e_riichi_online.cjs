/* 立直麻將線上對戰：多台瀏覽器對打（不在 CI 跑）。每台裝置是獨立的瀏覽器身分，經過各自的 TCP 轉接連到本機 Firebase 模擬器，可以隨時剪斷；正式資料庫一律擋掉。
   前置：python3 -m http.server 8123
        java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000   （EMU=連接埠；要同時跑兩組就各開一個模擬器）
   執行：FIREBASE_SDK=<npm 的 firebase@10.7.1 資料夾> node tests/e2e_riichi_online.cjs [lobby,play,cut,slow,drops,match,deny] [截圖資料夾]（BASE=預覽站網址 可改測預覽站，資料庫仍然是本機模擬器） */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), tcp = require('node:net');
const { chromium } = require('./pw_app.cjs'), { fake, CODE, bar } = require('./riichi_page.cjs'), R = require('../games/riichi_room.js');
const ONLY = (process.argv[2] || '').split(',').filter(Boolean), OUT = process.argv[3], EMU = +(process.env.EMU || 9000), SDK = process.env.FIREBASE_SDK, BASE = process.env.BASE || 'http://127.0.0.1:8123', NS = 'ns=element-uno-default-rtdb', owner = { Authorization: 'Bearer owner' };
let n = 0, browser; const ok = (m) => console.log('ok ' + (++n) + ' ' + m), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const req = (p, method = 'GET', v) => fetch(`http://127.0.0.1:${EMU}/${p}.json?${NS}`, { method, headers: owner, body: v === undefined ? undefined : JSON.stringify(v) }), dump = async (p) => (await req(p)).json(), rules = (f) => ((j) => j.rules || j)(JSON.parse(fs.readFileSync(path.join(__dirname, '../firebase/' + f + '.database.rules.json'), 'utf8')));
const reset = async (extra = ['riichi', 'riichi_online']) => { assert.ok((await req('.settings/rules', 'PUT', { rules: Object.assign({}, ...['rummikub_tejiu', ...extra].map(rules)) })).ok); await req('', 'PUT', { gm_keys: { [CODE]: true } }); };

const all = [];
async function device(name, { size = [390, 844], gm = false, hold } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), d = { ctx, name, errs: [], socks: new Set(), down: 0, live: true };
  d.srv = await new Promise((done) => { const s = tcp.createServer((a) => { if (!d.live) return a.destroy(); const b = tcp.connect(EMU, '127.0.0.1'); d.socks.add(a); a.on('data', (x) => { b.write(x); if (d.trap && x.length > 1200) { d.trap = false; a.destroy(); } }); b.on('data', (x) => { d.down += x.length; }); b.pipe(a); for (const [x, y] of [[a, b], [b, a]]) { x.on('close', () => { d.socks.delete(a); y.destroy(); }); x.on('error', () => y.destroy()); } }); s.listen(0, '127.0.0.1', () => done(s)); });
  d.db = await fake(ctx, gm, new URL(BASE).hostname);
  if (!BASE.includes('127.0.0.1')) await ctx.route((u) => u.hostname === '127.0.0.1', async (r) => {     /* 測預覽站時放行本機模擬器：GM 查詢，以及 Firebase 斷線後改用的長輪詢（.lp） */
    const u = r.request().url(); if (!/\.json/.test(u)) { d.lp = (d.lp || 0) + 1; return r.continue(); } const x = await fetch(u); return r.fulfill({ status: x.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: await x.text() });
  });
  await ctx.route('https://www.gstatic.com/firebasejs/10.7.1/*', (r) => r.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: fs.readFileSync(path.join(SDK, path.basename(new URL(r.request().url()).pathname))) }));
  if (hold) await ctx.route('**/riichi_room.js', async (r) => { const x = await r.fetch(), s = await x.text(); assert.ok(s.includes('hold: 650')); r.fulfill({ response: x, body: s.replace('hold: 650', 'hold: ' + hold) }); });   /* 縮短每步的停頓，整場才跑得完 */
  d.open = async () => { d.p = await ctx.newPage(); d.p.on('pageerror', (e) => d.errs.push(name + ': ' + e.message)); d.p.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load|Permissions policy/.test(m.text())) d.errs.push(name + ': ' + m.text()); }); await d.p.goto(`${BASE}/games/riichi.html?rk_emu=127.0.0.1:${d.srv.address().port}`); await d.p.waitForSelector('#modal .sheet'); };
  d.cut = () => { d.live = false; d.socks.forEach((s) => s.destroy()); }; d.mend = () => { d.live = true; };
  d.tap = (s) => d.p.locator(s).first().tap({ timeout: 8000 }); d.see = (s, re, ms = 9000) => d.p.waitForFunction(([q, r]) => [...document.querySelectorAll(q)].some((e) => new RegExp(r).test(e.textContent)), [s, re.source], { timeout: ms }).catch(async () => assert.match((await d.p.locator(s).allTextContents()).join('｜') || (await d.p.locator('body').innerText()).slice(0, 300), re, name));
  d.lobby = async () => { await d.tap('[data-do=online]'); await d.p.waitForSelector('#mjName, .mj-cards'); if (await d.p.locator('#mjName').count()) { await d.p.fill('#mjName', name); await d.tap('[data-mj=named]'); } await d.see('.mj-cards', /空房|等待中|對局中/); };
  d.sit = async (rid) => { await d.lobby(); await d.tap(`[data-mj="join:${rid}"]`); await d.p.waitForSelector('.mj-seats'); };
  d.g = () => d.p.evaluate(() => ({ v: JutorRiichi.G.v, phase: JutorRiichi.G.phase, sc: JutorRiichi.G.scores, scr: RiichiOnline.state.screen, me: RiichiOnline.state.me, ctl: RiichiOnline.state.seats.map((s) => s.ctl) }));
  /** 自動打牌：輪到自己就用電腦邏輯決定，從線上的入口送出；結算就按下一局 */
  d.auto = (on = true, hand = false) => d.p.evaluate(([o, hand]) => { clearInterval(window.__a); if (!o) return; let last = ''; window.__a = setInterval(() => { const J = JutorRiichi, G = J.G, S = RiichiOnline.state; if (S.screen !== 'table' || S.queue.length || S.ahead || !G) return; if (G.phase === 'end') { const b = document.querySelector('#modal [data-do=next]'); if (b && !b.disabled && !hand) b.click(); return; } const v = RiichiCore.viewOf(G, 0); if (!v.options || (last === G.v)) return; last = G.v; const a = RiichiAI.decide(v, 'mid'); if (G.riichi[0] && a.t === 'discard') return; RiichiOnline.send(a); }, 40); }, [on, hand]);
  all.push(d); await d.open(); return d;
}
const shot = async (d, name) => { if (OUT) { await d.p.waitForTimeout(300); await d.p.screenshot({ path: path.join(OUT, name + '.png') }); } };
const cfg = async (d, k, v) => { await d.tap(`[data-mj="cfg:${k}:${v}"]`); await d.p.waitForSelector(`[data-mj="cfg:${k}:${v}"][aria-pressed=true]`); };
async function begin(ds) { for (const d of ds) await d.tap('[data-mj=ready]'); await ds[0].p.waitForSelector('[data-mj=start]:not([disabled])'); await ds[0].tap('[data-mj=start]'); for (const d of ds) await d.p.waitForFunction(() => RiichiOnline.state.screen === 'table', null, { timeout: 9000 }); }
const until = async (f, what, ms = 20000) => { for (const t = Date.now(); ;) { if (await f()) return; if (Date.now() - t > ms) throw new Error('等不到：' + what); await sleep(60); } };
/** 打完整場：每台的總成績和資料庫一致，沒有寫排行榜 */
async function finish(ds, rid, ms) {
  for (const d of ds) await d.p.waitForSelector('#modal [data-do=final]', { timeout: ms }).catch(async () => { throw new Error(d.name + ' 卡住 ' + JSON.stringify(await d.g())); });
  const g = R.fromDb(await dump('mj_rooms/' + rid)).g; assert.equal(g.final.scores.reduce((a, b) => a + b), 100000);
  for (const d of ds) { await d.tap('#modal [data-do=final]'); await d.see('#modal', /線上對戰不列入排行榜/); const r = await d.p.evaluate(() => ({ me: RiichiOnline.state.me, rows: [...document.querySelectorAll('#modal .res tbody tr')].map((x) => [x.className === 'me', x.children[2].textContent.replace(/,/g, '')]) })); assert.deepEqual(r.rows.map((x) => +x[1].replace('−', '-')), g.final.order.map((s) => g.final.scores[s]), d.name + ' 的名次與點數'); assert.equal(r.rows.findIndex((x) => x[0]), g.final.order.indexOf(r.me)); assert.equal(await d.p.locator('#rkBox').count(), 0); }
  assert.equal(await dump('mj_rank'), null, '沒有寫排行榜'); assert.equal(await dump('ss'), null); assert.equal(await dump('wt_rank'), null); return g;
}
const closeAll = async () => { for (const d of all) assert.deepEqual(d.errs, []); for (const d of all.splice(0)) { await d.ctx.close(); d.srv.close(); } };

const T = {
  async lobby() {
    await reset(); const x = await device('路人'), y = await device('管理', { gm: true }); await y.p.waitForSelector('#modal .lab'); assert.deepEqual([await x.p.evaluate(() => RummikubTejiuGate.gm), await x.p.locator('.net').count(), await x.p.locator('.lab').count(), await x.p.evaluate(() => !!window.RiichiOnline)], [false, 1, 0, false], '一般玩家看得到線上對戰、看不到測試模式，按之前不下載'); assert.deepEqual([await y.p.evaluate(() => RummikubTejiuGate.gm), await y.p.locator('.net').count()], [true, 1]); await shot(x, 'online_home'); await y.lobby(); await y.p.close();
    const a = await device('小明'), b = await device('阿華'), c = await device('旁觀'); await a.lobby(); assert.equal(await a.p.locator('.mj-card').count(), 3); await a.see('.mj-note', /好友同樂，手牌資料未加密/); await c.lobby(); await shot(c, 'online_lobby_empty');
    await a.tap('[data-mj="join:r1"]'); await a.p.waitForSelector('.mj-seats'); await a.see('.mj-note', /好友同樂，手牌資料未加密/); await c.see('[data-room=r1]', /等待中・真人 1／4.*小明房主/); await b.sit('r1'); await c.see('[data-room=r1]', /真人 2／4/);
    await cfg(a, 'len', 'one'); await cfg(a, 'tm', 'slow'); await b.see('.mj-cfg', /一局/); assert.equal(await b.p.locator('[data-mj^="cfg:"]').count(), 0, '只有房主能改設定'); await b.tap('[data-mj=ready]'); await a.see('.mj-seats', /阿華準備好了/); assert.ok(await a.p.locator('[data-mj=start]').isDisabled()); await shot(a, 'online_room');
    await b.p.close(); await a.see('.mj-seats', /阿華房?主?.*斷線/); await b.open(); await b.p.waitForSelector('.mj-seats', { timeout: 9000 }); await b.see('.mj-seats', /阿華（你）/); ok('一般玩家與 GM 都進得去，測試模式仍只有 GM；大廳三間房即時更新；開房、加入、設定、準備；關掉網頁再開會回到同一間');
    await a.tap('[data-mj="ready"]'); if (await b.p.locator('[data-mj=ready].pri').count()) await b.tap('[data-mj=ready]'); await a.p.waitForSelector('[data-mj=start]:not([disabled])'); await a.tap('[data-mj=start]'); await c.see('[data-room=r1]', /對局中・東一局/); assert.ok(await c.p.locator('[data-room=r1] button').isDisabled()); await a.see('#sq', /阿華/); await a.see('#sq', /電腦小/); const d = await device('丁'); await d.sit('r2'); await c.see('[data-room=r2]', /丁/); await shot(c, 'online_lobby'); ok('開打：兩位真人加兩位電腦；大廳看得到第幾局，不能中途加入');
    await bar(a.p, '[data-act=menu]'); await a.see('#modal', /離開牌桌/); assert.equal(await a.p.locator('[data-do^="set:speed"]').count(), 0); await a.tap('[data-mj=quit]'); await a.tap('[data-mj=lobby]'); await a.see('[data-room=r1]', /回到對局|對局中/); await b.see('#sq', /小明代打/); await a.tap('[data-mj="join:r1"]'); await a.p.waitForFunction(() => RiichiOnline.state.screen === 'table'); await until(async () => (await b.p.locator('.mj-tag').count()) === 0, '回來'); ok('離開牌桌由電腦代打，從大廳按「回到對局」拿回座位'); await closeAll();
  },
  async play() {
    await reset(); const a = await device('小明', { size: [844, 390] }), b = await device('阿華'); await a.sit('r1'); await b.sit('r1'); await cfg(a, 'len', 'one'); await cfg(a, 'lv', 'hard'); await begin([a, b]); b.auto(); let tapped = 0;
    /* 真的用手點牌打出去：先動畫面，再等資料庫確認 */
    for (let i = 0; i < 400 && tapped < 4; i++) { const s = await a.p.evaluate(() => { const G = JutorRiichi.G, v = RiichiCore.viewOf(G, 0), S = RiichiOnline.state; return S.screen !== 'table' || S.queue.length || S.ahead ? '' : G.phase === 'end' || G.phase === 'over' ? 'end' : v.options ? v.options.kind : ''; }); if (s === 'end') break; if (s === 'call') { await a.tap('[data-act=pass]').catch(() => {}); } else if (s === 'act' || (s && s !== 'call')) { const v = (await a.g()).v, q = a.p.locator('#hand [data-i]').last(); await q.tap({ timeout: 3000 }); await q.tap({ timeout: 3000 }).catch(() => {}); await until(async () => (await a.g()).v !== v, '打出去', 3000); if (!tapped++) { const t = R.fromDb(await dump('mj_rooms/r1')); assert.ok(t.g.v >= v); } } await sleep(80); }
    assert.ok(tapped >= 1); await a.see('#hint', /./); if (tapped > 1) { await shot(b, 'online_port'); await shot(a, 'online_land'); } a.auto(); const g = await finish([a, b], 'r1', 60000); await shot(a, 'online_final'); await b.tap('[data-mj=again]'); await b.p.waitForSelector('.mj-seats'); await a.see('#modal', /線上對戰不列入排行榜/); await a.tap('[data-mj=again]'); await a.p.waitForSelector('.mj-seats'); await b.see('.mj-seats', /小明/); assert.equal(await a.p.evaluate(() => localStorage.getItem('mj_solo_save') || ''), ''); ok(`橫屏＋直屏兩台，成年電腦補位，手點打牌 ${tapped} 次；打完兩台與資料庫一致（${g.final.scores.join('／')}），沒有登榜；回到房間能再開`); await closeAll();
  },
  async cut() {
    await reset(); const a = await device('小明'), b = await device('阿華'), c = await device('小美'); for (const d of [a, b, c]) await d.sit('r2'); await cfg(a, 'len', 'one'); await cfg(a, 'tm', 'slow'); await begin([a, b, c]); const me = (await b.g()).me; b.cut(); const t0 = Date.now(); await a.see('#sq', /阿華斷線/); await b.see('#hint', /重新連線中/, 15000); await shot(a, 'online_off');
    await a.see('#sq', /阿華代打/, 45000); const sec = (Date.now() - t0) / 1000; assert.ok(sec > 28 && sec < 40, '接管秒數 ' + sec); await shot(a, 'online_bot'); a.auto(); c.auto(); const v = (await a.g()).v; await until(async () => (await a.g()).v > v + 3, '少一台照樣打'); b.mend(); const t1 = Date.now(), st = () => a.p.evaluate(() => RiichiOnline.state.room.st);
    await until(async () => (await a.g()).ctl.every((x) => x === 'h' || x === 'b') && !(await a.p.locator('.mj-tag').count()), '自動拿回座位', 60000).catch(async (e) => { throw new Error(e.message + JSON.stringify([await st(), await a.g(), await b.g(), await b.p.evaluate(() => [RiichiOnline.net.conn, RiichiOnline.net.pres])])); }); const re = ((Date.now() - t1) / 1000).toFixed(0); assert.ok(+re <= 12, '重新連上太慢 ' + re); assert.equal((await b.g()).me, me); ok(`斷線 ${sec.toFixed(0)} 秒後電腦代打，其他人照打；網路恢復 ${re} 秒後自動拿回同一個座位`);
    await a.p.reload(); await a.p.waitForFunction(() => window.RiichiOnline && RiichiOnline.state.screen === 'table', null, { timeout: 12000 }); [a, b, c].forEach((d) => d.auto()); const g = await finish([a, b, c], 'r2', 90000); ok(`對局中重新整理也回到原位；最後三台與資料庫一致（${g.final.scores.join('／')}）`); await closeAll();
  },
  async slow() {
    await reset(); const a = await device('小明'), b = await device('阿華'); await a.sit('r3'); await b.sit('r3'); await cfg(a, 'len', 'one'); await cfg(a, 'tm', 'fast'); await begin([a, b]); a.auto(); await b.see('#hint [data-tm]', /^\d+$|備用/, 30000); await b.see('#hint [data-tm]', /備用/, 40000); await b.p.waitForSelector('[data-mj=back]', { timeout: 60000 }); await shot(b, 'online_back'); await b.tap('[data-mj=back]'); await until(async () => !(await b.p.locator('[data-mj=back]').count()), '拿回座位'); b.auto(); const g = await finish([a, b], 'r3', 60000); ok(`沒反應：倒數、備用時間、連續兩次換電腦代打，按「我回來了」拿回來（${g.final.scores.join('／')}）`); await closeAll();
  },
  async drops() {
    await reset(); const a = await device('小明'), b = await device('阿華'); await a.sit('r3'); await b.sit('r3'); await cfg(a, 'len', 'one'); await cfg(a, 'tm', 'slow'); await begin([a, b]); b.auto(); let hit = 0;
    /* 送出的瞬間剪斷：畫面先動了，重連後和資料庫一致，剛好打出一張 */
    for (let i = 0; i < 900 && hit < 3; i++) { const s = await a.p.evaluate(() => { const G = JutorRiichi.G, S = RiichiOnline.state, v = RiichiCore.viewOf(G, 0); return S.queue.length || S.ahead || !RiichiOnline.net.conn ? 0 : G.phase === 'end' || G.phase === 'over' ? 'end' : v.options ? [v.options.kind, G.rivers[0].length, S.me] : 0; }); if (s === 'end') break; if (!s) { await sleep(50); continue; }
      if (s[0] === 'call') { await a.p.evaluate(() => RiichiOnline.send({ t: 'pass' })); await sleep(80); continue; }
      a.trap = true; const seen = await a.p.evaluate(() => { const o = RiichiCore.viewOf(JutorRiichi.G, 0).options.discard; RiichiOnline.send({ t: 'discard', p: o[o.length - 1] }); return JutorRiichi.G.rivers[0].length; }); assert.equal(seen, s[1] + 1, '畫面先動'); await until(async () => !a.trap, '真的有剪斷', 4000); await until(() => a.p.evaluate(() => RiichiOnline.net.conn && !RiichiOnline.state.ahead && !RiichiOnline.state.queue.length), '確認', 15000); const g = R.fromDb(await dump('mj_rooms/r3')).g; assert.equal(g.rivers[s[2]].length, s[1] + 1, '剛好一張'); hit++; }
    assert.ok(hit >= 2, '次數 ' + hit); ok(`送出的瞬間斷線 ${hit} 次：畫面先動、重連後剛好生效一次`);
    await a.p.evaluate(() => { RiichiOnline.state.touch = Date.now() - 601000; }); await a.see('#modal', /太久沒有操作/); await b.see('#sq', /小明斷線/); await a.tap('[data-mj=wake]'); await a.p.waitForFunction(() => RiichiOnline.state.screen === 'table'); await until(async () => !(await b.p.locator('.mj-tag').count()), '重新在線'); a.auto(); const g = await finish([a, b], 'r3', 60000); ok(`閒置 10 分鐘自動斷線，按「重新連上」回到牌桌；打完一致（${g.final.scores.join('／')}）`); await closeAll();
  },
  async match() {
    await reset(); const ds = []; for (const [i, nm] of ['小明', '阿華', '小美', '阿土'].entries()) { ds.push(await device(nm, { hold: 60, size: i % 2 ? [844, 390] : [390, 844] })); await ds[i].sit('r1'); } await cfg(ds[0], 'len', 'east'); await begin(ds); const d0 = ds.map((d) => d.down); ds.forEach((d, i) => d.auto(true, i === 1)); await ds[1].p.waitForSelector('#modal [data-do=next]', { timeout: 60000 }); await ds[0].see('#modal', /等其他人（3／4）/); await shot(ds[1], 'online_result'); await ds[1].tap('#modal [data-do=next]'); ds[1].auto();
    const g = await finish(ds, 'r1', 200000), mb = ds.map((d, i) => (d.down - d0[i]) / 1048576); ok(`四台打完東風戰 ${g.no + 1} 局：名次與點數四台一致（${g.final.scores.join('／')}）；下載四台合計 ${mb.reduce((x, y) => x + y).toFixed(2)} MB`); await closeAll();
  },
  async deny() {
    await reset(['riichi']); const a = await device('小明'); await a.tap('[data-do=online]'); await a.p.fill('#mjName', '小明'); await a.tap('[data-mj=named]'); await a.see('.mj-err', /線上對戰還沒開通/); await a.tap('[data-mj=home]'); await a.p.waitForSelector('[data-do=start]'); ok('規則還沒發布：說明還沒開通，單機照常'); await closeAll();
  },
};
(async () => {
  browser = await chromium.launch(); for (const [k, f] of Object.entries(T)) if (!ONLY.length || ONLY.includes(k)) await f(); await browser.close(); console.log(`Riichi online browser checks passed (${n})`); process.exit(0);
})().catch(async (e) => { console.error(e); for (const d of all) { console.error(d.name, d.errs); if (OUT) await d.p.screenshot({ path: path.join(OUT, 'fail_' + d.name + '.png') }).catch(() => {}); } process.exit(1); });
