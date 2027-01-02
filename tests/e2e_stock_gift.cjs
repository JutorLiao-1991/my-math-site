/* 虛擬股市登入贈禮：Firebase 模擬器（真的規則引擎）＋真瀏覽器。不會連到正式資料庫。
   java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
   node tests/e2e_stock_gift.cjs
   環境變數：EMU（預設 127.0.0.1:9000）、STK_RULES（完整 stk 規則 JSON {"stk":{...}}，沒給就用下面的簡化版）、SHOTS（截圖資料夾） */
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), cp = require('child_process'), crypto = require('crypto');
const { chromium } = require('./pw_app.cjs');
const SC = require('../games/stock_core.js');
const ROOT = path.join(__dirname, '..'), EMU = process.env.EMU || '127.0.0.1:9000', NS = 'stockgift', G = SC.GIFT;
const KEY = 'gifts/' + G.id, CODE = 'JT-ABCD-2345';
let n = 0;
const ok = (c, m) => { n++; console.log((c ? '✔ ' : '✘ ') + m); if (!c) process.exit(1); };
const db = async (method, p, body, admin) => {
  const r = await fetch(`http://${EMU}/${p}.json?ns=${NS}`, { method, headers: admin ? { Authorization: 'Bearer owner' } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
  return { s: r.status, j: await r.json() };
};
const own = (m, p, b) => db(m, p, b, true);
const claim = uid => db('PATCH', 'stk/u/' + uid, { cash: { '.sv': { increment: G.amount } }, [KEY]: { claimedAt: { '.sv': 'timestamp' }, amount: G.amount } });

function rules(until) {
  const base = process.env.STK_RULES ? JSON.parse(fs.readFileSync(process.env.STK_RULES, 'utf8')).stk : {
    names: { '.read': true, $nick: { '.write': '!data.exists()' } }, board: { '.read': true }, meta: { '.read': true }, old: { $nick: { '.read': true } },
    key: { $uid: { '.write': '!data.exists()' } },
    u: { $uid: { '.read': true, '.write': '!data.exists() && newData.exists()', '.validate': "newData.hasChildren(['n', 'pw', 'cash', 't0'])", ord: { $oid: { '.write': '!data.exists() || newData.child(\'st\').val() == \'x\'' } } } }
  };
  let gift = fs.readFileSync(path.join(ROOT, 'firebase/stock_gift.database.rules.json'), 'utf8');
  if (until) gift = gift.split(String(G.until)).join(String(until));
  Object.assign(base.u.$uid, JSON.parse(gift));
  return { rules: { stk: base } };
}
const setRules = async until => { const r = await fetch(`http://${EMU}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: JSON.stringify(rules(until)) }); if (!r.ok) throw new Error(await r.text()); };
const pwOf = uid => crypto.pbkdf2Sync(CODE, 'jutor-stock|' + uid, 100000, 32, 'sha256').toString('hex');
async function user(uid, nick, more) {
  await own('PUT', 'stk/u/' + uid, Object.assign({ n: nick, pw: pwOf(uid), cash: 1000000, t0: Date.now() - 864e5 }, more));
  await own('PUT', 'stk/names/' + encodeURIComponent(nick), uid);
}
const get = async uid => (await own('GET', 'stk/u/' + uid)).j;

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stockgift-')), DATA = path.join(tmp, 'data'), shots = process.env.SHOTS;
  await own('PUT', 'stk', null); await setRules();

  /* ---------- 規則 ---------- */
  await user('a', '甲');
  const at = { '.sv': 'timestamp' }, inc = x => ({ '.sv': { increment: x } });
  const bad = {
    '只加錢、不寫標記': { cash: inc(50000) }, '只寫標記、不加錢': { [KEY]: { claimedAt: at, amount: 50000 } },
    '加 50,001': { cash: inc(50001), [KEY]: { claimedAt: at, amount: 50000 } }, '加 500,000': { cash: inc(500000), [KEY]: { claimedAt: at, amount: 500000 } },
    '假的領取時間': { cash: inc(50000), [KEY]: { claimedAt: 1, amount: 50000 } }, '夾帶別的欄位': { cash: inc(50000), [KEY]: { claimedAt: at, amount: 50000, x: 1 } },
    '別的贈禮代號': { cash: inc(50000), 'gifts/other': { claimedAt: at, amount: 50000 } }
  };
  for (const [k, b] of Object.entries(bad)) ok((await db('PATCH', 'stk/u/a', b)).s === 401, '規則拒絕：' + k);
  ok((await get('a')).cash === 1000000, '被拒絕的寫入都沒有動到現金');
  const race = await Promise.all(Array.from({ length: 20 }, () => claim('a')));
  ok(race.filter(r => r.s === 200).length === 1 && (await get('a')).cash === 1050000, '20 個請求同時領：只有 1 個成功，現金 1,050,000');
  ok((await db('DELETE', 'stk/u/a/' + KEY)).s === 401 && (await claim('a')).s === 401, '標記不能刪掉重領');
  ok((await claim('ghost')).s === 401, '不存在的帳號不能領');
  const reg = x => Object.assign({ n: '新', pw: 'x'.repeat(64), cash: 1000000, t0: at }, x);
  ok((await db('PUT', 'stk/u/cheat', reg({ cash: 1050000, gifts: { [G.id]: { claimedAt: at, amount: 50000 } } }))).s === 401, '開戶時不能自己夾帶贈禮');
  ok((await db('PUT', 'stk/u/fresh', reg())).s === 200 && (await claim('fresh')).s === 200, '一般開戶照常，開戶後可以領');
  await setRules(Date.now() - 1000); await user('late', '晚到');
  ok((await claim('late')).s === 401 && (await get('late')).cash === 1000000, '期限後：規則拒絕，不發');
  await setRules();

  /* ---------- 真的結算程式對模擬器：結算讀完帳戶後學生才領 ---------- */
  await own('PUT', 'stk', null);
  const T = s => Date.parse(s + '+08:00');
  await user('s', '結算生', { t0: T('2026-12-07T20:00:00'), ord: { o1: { c: '2330', s: 'b', q: 10, t: T('2026-12-10T08:00:00'), st: 'p' } } });
  await own('PUT', 'stk/meta', { settled: '2026-12-09' });
  const pre = path.join(tmp, 'pre.cjs');
  fs.writeFileSync(pre, `const real = fetch; require(${JSON.stringify(path.join(__dirname, 'stock_mock.cjs'))}); const mock = global.fetch;
    global.fetch = async (u, o) => { u = String(u); if (!u.includes('firebaseio.com')) return mock(u, o);
      const x = new URL(u), p = x.pathname, r = await real('http://${EMU}' + p + '?ns=${NS}', Object.assign({}, o, { headers: Object.assign({}, o.headers, { Authorization: 'Bearer owner' }) }));
      if (o.method === 'GET' && p === '/stk/u.json' && process.env.CLAIM) { const c = await real('http://${EMU}/stk/u/s.json?ns=${NS}', { method: 'PATCH', body: process.env.CLAIM }); if (!c.ok) throw new Error('claim ' + c.status); }
      return r; };`);
  const settle = claimBody => new Promise((res, rej) => cp.execFile('node', ['-r', pre, 'tools/stock_data.cjs', '--out', DATA], { cwd: ROOT, env: Object.assign({}, process.env, { FAKE_NOW: String(T('2026-12-10T15:00:00')), STOCK_THROTTLE_MS: '0', FIREBASE_DB_SECRET: 'x', FIREBASE_SA: '', CLAIM: claimBody || '' }) }, (e, so, se) => e ? rej(new Error(so + se)) : res(so)));
  await settle(JSON.stringify({ cash: inc(50000), [KEY]: { claimedAt: at, amount: 50000 } }));
  let u = await get('s');
  ok(u.ord.o1.st === 'f' && u.cash === 1000000 - 21430 + 50000, '結算讀取與寫回之間領取：成交扣款正確，贈禮沒被蓋掉');
  await settle();
  const row = (await own('GET', 'stk/board')).j.list[0];
  ok(Math.abs(row.r - 70 / 1050000) < 1e-12 && row.dv === 70 && (await get('s')).hist['2026-12-10'] === 1000070, `排行榜損益只計交易的 70 元，報酬率 = 70 ÷ 1,050,000（${(row.r * 100).toFixed(4)}%、今日損益 ${row.dv}）`);
  ok(row.v === u.cash + 21500 && (await get('s')).cash === u.cash, `下一次排程後排行榜總資產含贈禮（${row.v}）`);

  /* ---------- 瀏覽器 ---------- */
  const srv = http.createServer((q, r) => { const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': { '.html': 'text/html', '.js': 'text/javascript' }[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); }).listen(0);
  const URL0 = `http://127.0.0.1:${srv.address().port}/games/stock.html`, b = await chromium.launch(), errs = [];
  /* 每個 context 是一台裝置；mode.v = 'cut'：領取有寫進資料庫，但回應在路上斷掉 */
  async function device(opt) {
    opt = opt || {};
    const ctx = await b.newContext({ viewport: opt.vp || { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }), log = [];
    await ctx.route(x => !x.href.startsWith('http://127.0.0.1'), async r => {
      const q = r.request(), x = new URL(q.url());
      if (x.hostname === 'raw.githubusercontent.com') { const f = path.join(DATA, x.pathname.split('/stock-data/')[1]); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: 'application/json', headers: { 'access-control-allow-origin': '*' } }) : r.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' } }); }
      if (x.hostname !== 'element-uno-default-rtdb.firebaseio.com' || !x.pathname.startsWith('/stk')) return r.abort();
      const m = q.method(), h = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*', 'access-control-allow-headers': '*' };
      if (m === 'OPTIONS') return r.fulfill({ status: 200, headers: h });
      const w = await fetch(`http://${EMU}${x.pathname}?ns=${NS}`, { method: m, body: q.postData() || undefined }), t = await w.text();
      if (m === 'PATCH' && (q.postData() || '').includes(G.id)) { log.push(w.status); if (opt.cut) return r.abort(); }
      return r.fulfill({ status: w.status, body: t, headers: h, contentType: 'application/json' });
    });
    if (!opt.rules) await ctx.addInitScript(() => localStorage.setItem('stk_rules_seen', 'true'));
    if (opt.sess) await ctx.addInitScript(s => { if (!localStorage.getItem('stk_sess')) localStorage.setItem('stk_sess', s); }, JSON.stringify({ mode: 'cloud', uid: opt.sess[0], n: opt.sess[1], code: CODE }));
    const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(String(e)));
    if (opt.now) await pg.clock.setFixedTime(new Date(opt.now));
    return { pg, log };
  }
  const pop = pg => pg.locator('#pop.show'), settled = pg => pg.waitForTimeout(900);
  const loginAs = async (pg, nick) => { await pg.goto(URL0); await pg.fill('#lgN', nick); await pg.fill('#lgC', CODE); await pg.click('#fLogin button'); await pg.waitForSelector('.hero .big:has-text("元")'); };
  const shot = (pg, f) => shots && pg.screenshot({ path: path.join(shots, f) });

  await user('l', '登入生');
  let d = await device(); await loginAs(d.pg, '登入生'); await pop(d.pg).waitFor();
  ok(await d.pg.innerText('#popBox h4') === '遲來的聖誕禮物🎁', '首次登入：彈窗標題完全相同');
  ok((await d.pg.innerText('#popBox')).includes('虛擬幣 50,000 元'), '內文告知虛擬幣 50,000 元');
  ok((await d.pg.innerText('.hero .big')).startsWith('1,050,000') && (await d.pg.innerText('.hero .grid')).includes('1,050,000'), '總資產與可用現金都是 1,050,000');
  ok((await d.pg.innerText('.hero .ret')).trim() === '0 元（0.00%）', '總資產 1,050,000、沒有交易：損益 0 元、報酬率 0.00%');
  const box = await d.pg.locator('#popBox').boundingBox();
  ok(box.x >= 0 && box.x + box.width <= 375 && box.y >= 0 && box.y + box.height <= 667, '375×667 手機：彈窗完整在畫面內');
  await d.pg.waitForTimeout(400);
  await shot(d.pg, 'gift_popup_375.png');
  await d.pg.click('#popBox button'); ok(!await pop(d.pg).count(), '按「收下禮物」可關閉');
  ok((await d.pg.innerText('#view')).includes('遲來的聖誕禮物🎁') && (await d.pg.innerText('#view')).includes('+50,000'), '成交紀錄有一筆贈禮 +50,000');
  await d.pg.locator('text=成交紀錄').first().scrollIntoViewIfNeeded(); await shot(d.pg, 'gift_record_375.png');
  await d.pg.click('#nav a[data-tab="market"]'); await d.pg.click('#nav a[data-tab="home"]'); await d.pg.reload(); await settled(d.pg);
  await shot(d.pg, 'repeat_login_375.png');
  ok(!await pop(d.pg).count() && (await get('l')).cash === 1050000 && d.log.length === 1, '換頁、重新整理：不重複跳、不重複發');
  const d2 = await device(); await loginAs(d2.pg, '登入生'); await settled(d2.pg);
  ok(!await pop(d2.pg).count() && (await get('l')).cash === 1050000, '之後用另一台裝置登入：不發、不跳');

  /* 損益：同一個有持股的帳戶，領取前後對照 */
  for (const [id, nick, cost, want0, want1] of [['pw', '有賺', 100000, '▲ +7,500 元（+0.75%）', '▲ +7,500 元（+0.71%）'], ['pl', '有賠', 120000, '▼ -12,500 元（-1.25%）', '▼ -12,500 元（-1.19%）']]) {
    await user(id, nick, { cash: 1000000 - cost, hold: { 2330: { q: 50, cost } }, hist: { '2026-12-09': 1000000, '2026-12-10': 1000000 - cost + 107500 },
      ord: { f1: { c: '2330', s: 'b', q: 50, t: T('2026-12-09T08:00:00'), st: 'f', d: '2026-12-09', k: 'o', p: cost / 50, tot: cost } } });
    const seenAt = async opt => {
      const x = await device(Object.assign({ sess: [id, nick] }, opt));
      await x.pg.addInitScript(() => { window.__txt = []; const f = CanvasRenderingContext2D.prototype.fillText; CanvasRenderingContext2D.prototype.fillText = function (t) { window.__txt.push(String(t)); return f.apply(this, arguments); }; });
      await x.pg.goto(URL0); await settled(x.pg); await x.pg.waitForSelector('.hero');
      const o = { big: (await x.pg.innerText('.hero .big')).split(' ')[0], ret: (await x.pg.innerText('.hero .ret')).trim(), note: (await x.pg.innerText('.hero .ret + .vs')).trim(), chart: (await x.pg.evaluate(() => window.__txt)).filter(t => /%$/.test(t) && t !== '0%').pop() };
      if (await pop(x.pg).count()) await x.pg.click('#popBox button');
      await x.pg.waitForTimeout(250); await shot(x.pg, `pl_${id}_${opt ? 'before' : 'after'}.png`);
      return o;
    };
    const pre0 = await seenAt({ now: '2027-01-01T10:00:00+08:00' });          // 時鐘設在期限後：看得到領取前的畫面
    const post = await seenAt();
    ok(pre0.ret === want0 && want0.includes(pre0.chart), `${nick}・領取前：總資產 ${pre0.big}，${pre0.ret}，曲線終點 ${pre0.chart}（分母 100 萬）`);
    ok(post.ret === want1 && want1.includes(post.chart), `${nick}・領取後：總資產 ${post.big}，${post.ret}，曲線終點 ${post.chart}（分母 105 萬，損益金額不變）`);
    ok(post.note === '損益不含贈禮 50,000 元；報酬率以含贈禮的本金 1,050,000 元計算' && !pre0.note.includes('贈禮'), `${nick}：領取後才出現說明文字`);
    ok(+post.big.replace(/,/g, '') === +pre0.big.replace(/,/g, '') + 50000, `${nick}：總資產有加 50,000`);
  }

  await user('k', '保持登入');
  d = await device({ sess: ['k', '保持登入'] }); await d.pg.goto(URL0 + '#/market'); await pop(d.pg).waitFor();
  ok((await get('k')).cash === 1050000, '已保持登入的人直接開頁（找股票頁）：視同登入，領到並跳窗');

  await user('m', '多裝置');
  const ds = await Promise.all([1, 2, 3, 4].map(() => device({ sess: ['m', '多裝置'] })));
  await Promise.all(ds.map(x => x.pg.goto(URL0))); await Promise.all(ds.map(x => settled(x.pg)));
  const seen = (await Promise.all(ds.map(x => pop(x.pg).count()))).reduce((a, c) => a + c, 0), big = await Promise.all(ds.map(x => x.pg.innerText('.hero .big')));
  ok(seen === 1 && (await get('m')).cash === 1050000, `4 台裝置同時進入（送出 ${ds.flatMap(x => x.log).join('/')}）：只發一次、只有一台跳窗`);
  ok(big.every(t => t.startsWith('1,050,000')), '沒領到的裝置也顯示正確餘額');

  await user('c', '斷線生');
  d = await device({ sess: ['c', '斷線生'], cut: true }); await d.pg.goto(URL0); await pop(d.pg).waitFor();
  ok((await get('c')).cash === 1050000, '領取成功但回應斷線：重讀後照樣跳窗，只發一次');

  await user('e', '期限後');
  d = await device({ now: '2027-01-01T00:00:00+08:00' }); await loginAs(d.pg, '期限後'); await settled(d.pg);
  await shot(d.pg, 'expired_375.png');
  ok(!await pop(d.pg).count() && !d.log.length && (await get('e')).cash === 1000000, '2027-01-01 00:00:00 登入：不送領取、不發、不跳窗');
  await setRules(Date.now() - 1000);
  d = await device(); await loginAs(d.pg, '期限後'); await settled(d.pg);
  ok(!await pop(d.pg).count() && d.log.join() === '401' && (await get('e')).cash === 1000000, '手機時鐘調慢騙過網頁：資料庫仍拒絕，不發、不跳窗');
  await setRules();
  d = await device({ now: '2026-12-31T23:59:59+08:00' }); await loginAs(d.pg, '期限後'); await pop(d.pg).waitFor();
  ok(true, '2026-12-31 23:59:59 登入：還能領');

  /* 新註冊 */
  d = await device({ rules: true, vp: { width: 320, height: 568 } }); await d.pg.goto(URL0 + '#/learn/open');
  for (let i = 0; i < 15 && !await d.pg.locator('#fReg').count(); i++) { const q = d.pg.locator('[data-act="qa"]').first(); if (await q.count()) await q.click(); await d.pg.click('[data-act="lnext"]'); }
  await d.pg.fill('#rgN', '新同學'); await d.pg.click('#fReg button'); await pop(d.pg).waitFor(); await d.pg.waitForTimeout(400); await shot(d.pg, 'gift_register_320.png');
  const nb = await d.pg.locator('#popBox').boundingBox(); ok(nb.y >= 0 && nb.y + nb.height <= 568 && nb.x + nb.width <= 320, '新註冊用戶也領到；320×568 小手機完整顯示');
  await d.pg.click('#popBox button'); ok(/^JT-/.test(await d.pg.innerText('#codeBox')), '關掉彈窗後，流水碼視窗還在');
  ok((await get((await own('GET', 'stk/names/' + encodeURIComponent('新同學'))).j)).cash === 1050000, '新帳戶現金 1,050,000');

  /* 回歸：下單、取消、排行榜 */
  d = await device({ sess: ['l', '登入生'] }); await d.pg.goto(URL0 + '#/s/2330'); await d.pg.click('[data-act="order"][data-side="b"]'); await d.pg.click('[data-act="osubmit"]'); await d.pg.waitForTimeout(700);
  u = await get('l'); ok(Object.values(u.ord || {}).length === 1 && u.cash === 1050000, '領過贈禮的帳戶照常下單');
  await d.pg.click('#nav a[data-tab="home"]'); await d.pg.waitForTimeout(3000); await d.pg.locator('text=委託中').first().scrollIntoViewIfNeeded(); await shot(d.pg, 'order_375.png');
  await d.pg.click('[data-act="cancel"]'); await d.pg.waitForTimeout(700);
  ok(Object.values((await get('l')).ord)[0].st === 'x', '照常取消委託');
  await d.pg.click('#nav a[data-tab="rank"]'); await d.pg.waitForSelector('.rk'); await shot(d.pg, 'rank_375.png');
  ok((await d.pg.innerText('.rk')).includes(row.v.toLocaleString('en-US')), '排行榜正常顯示，總資產含贈禮');
  ok(!errs.length, '沒有 JS 錯誤 ' + errs.join());
  await b.close(); srv.close(); await own('PUT', 'stk', null); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`全部通過（${n} 項）`);
})().catch(e => { console.error(e); process.exit(1); });
