/* 立直麻將線上對戰：對本機 Firebase 模擬器跑真正的連線層（每位玩家一條獨立連線，經過各自的 TCP 轉接，可以隨時剪斷、量流量）。不連正式資料庫，不在 CI 跑。
   前置：java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
   執行：NODE_PATH=<firebase@10.7.1 的 node_modules> node tests/test_riichi_net_emulator.cjs [rules|room|match|cut|three|flow] （省略＝全部） */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), tcp = require('node:net');
const { initializeApp } = require('firebase/app'), fb = require('firebase/database');
const C = require('../games/riichi_core.js'), AI = require('../games/riichi_ai.js'), R = require('../games/riichi_room.js'), { RiichiNet, RiichiDuty, seed4 } = require('../games/riichi_net.js');
const PORT = 9000, ONLY = process.argv[2], DIR = path.join(__dirname, '../firebase/'), owner = { Authorization: 'Bearer owner' }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0; const ok = (m) => { n++; console.log('ok ' + m); }, good = (r) => { assert.equal(r.ok, true, r.code); return r.room; };
const until = async (f, what, ms = 6000) => { for (const t = Date.now(); ;) { const v = f(); if (v) return v; if (Date.now() - t > ms) throw new Error('等不到：' + what); await sleep(15); } };
const file = (f) => { const j = JSON.parse(fs.readFileSync(DIR + f + '.database.rules.json', 'utf8')), r = j.rules || j; assert.ok(Object.keys(r).length, f); return r; };   /* 有的檔案沒有最外層的 rules */
const url = (ns, p) => `http://127.0.0.1:${PORT}/${p}.json?ns=${ns}`;
async function space(ns, rules = file('riichi_online')) { const r = await fetch(url(ns, '.settings/rules'), { method: 'PUT', headers: owner, body: JSON.stringify({ rules }) }); assert.ok(r.ok, await r.text()); await fetch(url(ns, ''), { method: 'DELETE', headers: owner }); }
const raw = async (ns, p) => (await fetch(url(ns, p), { headers: owner })).json();

const all = [];
/** 一位玩家＝一條獨立連線。fast＝時鐘跑幾倍快（只加快等待，不影響交易） */
async function player(ns, tag, { fast = 1, room, name = '玩家' + tag } = {}) {
  const c = { tag, uid: 'u' + tag + Math.random().toString(36).slice(2, 12).padEnd(10, '0'), up: 0, down: 0, skew: 0, updates: 0, room: undefined, socks: new Set(), hist: [] }, t0 = Date.now();
  c.srv = await new Promise((done) => { const s = tcp.createServer((a) => { const b = tcp.connect(PORT, '127.0.0.1'); c.socks.add(a); a.on('data', (d) => { c.up += d.length; b.write(d); if (c.trap && d.length > 1200) { c.trap = 0; a.destroy(); } }); b.on('data', (d) => { c.down += d.length; a.write(d); }); for (const [x, y] of [[a, b], [b, a]]) { x.on('close', () => { c.socks.delete(a); y.destroy(); }); x.on('error', () => y.destroy()); } }); s.listen(0, '127.0.0.1', () => done(s)); });
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo', databaseURL: `https://${ns}.firebaseio.com` }, ns + tag + Math.random()); c.db = fb.getDatabase(app); fb.connectDatabaseEmulator(c.db, '127.0.0.1', c.srv.address().port);
  c.net = RiichiNet(fb, c.db, { clock: () => t0 + (Date.now() - t0) * fast + c.skew }); c.net.open(() => {}); await until(() => c.net.conn, tag + ' 連線'); all.push(c);
  c.lobby = () => c.net.watchLobby((rooms, pres, err) => { c.rooms = rooms; c.lp = pres; c.err = err; });
  c.sit = async (rid) => { const r = await c.net.join(rid, c.uid, name); if (!r.ok) return r; c.rid = rid; c.net.enter(rid, c.uid); c.net.watchRoom(rid, (x) => { c.room = x; c.updates++; if (x && x.g) c.hist.push(x.g.v); }); await until(() => c.room && c.room.mem[c.uid] && c.net.pres[c.uid], tag + ' 進房'); return r; };
  c.seat = () => R.seatOf(c.room, c.uid);
  /** 自動打牌：輪到自己就請電腦邏輯決定；其他工作（電腦座位、時間到）交給 RiichiDuty，和網頁用同一份 */
  c.auto = () => {
    const duty = RiichiDuty(c.net, c.rid, c.uid, { decide: (v, lv) => AI.decide(v, lv === 'hard' ? 'mid' : lv), done: (r) => { c.sent = (c.sent || 0) + 1; if (!r.ok) c.lost = (c.lost || 0) + 1; } }); let key = '';
    c.timer = setInterval(() => { const r = c.room; if (!r || !r.g || r.st !== 'play') return; duty(r); if (c.idle || c.off) return; const g = r.g, i = c.seat(), s = r.seats[i]; if (!s) return;
      if (g.phase === 'end') { if (!s.nx && key !== 'n' + g.v) { key = 'n' + g.v; c.net.act(c.rid, c.uid, { v: g.v, t: 'next' }, seed4()); } return; }
      if (s.ctl !== 'h' || !C.optionsOf(g, i) || R.forced(g) || key === g.v || c.net.now() < r.ts) return; key = g.v; const a = AI.decide(C.viewOf(R.frame(g, i, false), 0), 'mid'); delete a.seat; c.net.act(c.rid, c.uid, { ...a, v: g.v }).then((x) => { if (!x.ok) { c.lost = (c.lost || 0) + 1; assert.ok(['STALE', 'ANSWERED', 'NO_OPTION', 'TAKEN', 'NO_GAME', 'HAND_OVER', 'NOT_YOUR_TURN'].includes(x.code), x.code); key = ''; } }); }, 15);
  };
  c.cut = () => { c.off = true; fb.goOffline(c.db); }; c.up2 = () => { c.off = false; fb.goOnline(c.db); }; c.stop = () => { clearInterval(c.timer); c.net.close(); c.srv.close(); };
  if (room) good(await c.sit(room)); return c;
}
async function seated(ns, k, cfg = {}, rid = 'r1', opt = {}) { const ps = []; for (let i = 0; i < k; i++) ps.push(await player(ns, rid + 'abcd'[i], { ...opt, room: rid })); if (Object.keys(cfg).length) good(await ps[0].net.setCfg(rid, ps[0].uid, cfg)); for (const p of ps) good(await p.net.ready(rid, p.uid, true)); return ps; }
const go = async (ps) => { good(await ps[0].net.start(ps[0].rid, ps[0].uid, seed4())); await until(() => ps.every((p) => p.room && p.room.st === 'play'), '全部看到開局'); };
/** 整場結束：每台裝置、資料庫的牌局與點數都要一樣 */
async function finish(ns, ps, ms = 50000) {
  await until(() => ps.every((p) => p.room && p.room.st === 'over'), () => '', ms).catch(() => { throw new Error('卡住 ' + JSON.stringify(ps.map((p) => p.room && [p.tag, p.room.st, p.room.g && [p.room.g.v, p.room.g.phase, p.room.g.turn], p.room.seats, p.net.conn, p.net.now() - p.room.dl]))); });
  const base = R.fromDb(await raw(ns, 'mj_rooms/' + ps[0].rid)), txt = JSON.stringify(base.g); for (const p of ps) assert.equal(JSON.stringify(p.room.g), txt, p.tag + ' 的牌局要和資料庫相同');
  assert.equal(base.g.final.scores.reduce((a, b) => a + b, 0), 100000); for (const p of ps) { const f = R.frame(p.room.g, p.seat(), false).final; assert.equal(f.scores[0], base.g.final.scores[p.seat()], '自己看到的點數'); assert.equal(f.order.indexOf(0), base.g.final.order.indexOf(p.seat()), '自己看到的名次'); } return base.g;
}

const T = {
  async rules() {
    const ns = 'mj-rules', merge = (a, b) => { for (const k in b) if (a[k] && typeof a[k] === 'object' && typeof b[k] === 'object') merge(a[k], b[k]); else { assert.ok(!(k in a) || a[k] === b[k], '和現有規則衝突：' + k); a[k] = b[k]; } return a; }, had = ['rummikub', 'rummikub_tejiu', 'board_games', 'stock_gift', 'riichi'].reduce((a, f) => merge(a, file(f)), {});
    for (const k of Object.keys(file('riichi_online'))) assert.ok(!(k in had), k + ' 是全新的節點'); await space(ns, merge(had, file('riichi_online')));
    const st = async (p, m, v) => (await fetch(url(ns, p), { method: m, body: v === undefined ? undefined : JSON.stringify(v) })).status, t = { '.sv': 'timestamp' }, u = 'uabcdefgh', room = { id: 'r1', ver: 1, host: u, st: 'wait', cfg: { len: 'east' }, mem: { [u]: { n: '甲', j: 0, rd: false } } }, W = (p, v, w) => [p, 'PUT', v, w];
    const list = [W('mj_rooms/r1', room, 200), W('mj_rooms/r1', { ...room, st: 'play', g: 'x'.repeat(20000) }, 200), W('mj_rooms/r1', { ...room, g: 'x'.repeat(20001) }, 401), W('mj_rooms/r1', { ...room, g: { a: 1 } }, 401), W('mj_rooms/r1', { ...room, st: 'x' }, 401), W('mj_rooms/r1', { ...room, st: 5 }, 401), W('mj_rooms/r1', { ...room, ver: null }, 401), W('mj_rooms/r1', { ...room, mem: null }, 401), W('mj_rooms/r1', { ...room, mem: { [u]: { n: '<b>' } } }, 401), W('mj_rooms/r1', { ...room, mem: { [u]: { n: 'x'.repeat(33) } } }, 401), W('mj_rooms/r1', { ...room, mem: { bad: { n: '甲' } } }, 401),
      W('mj_rooms/r2', room, 401), W('mj_rooms/r4', { ...room, id: 'r4' }, 401), W('mj_rooms', { r1: room }, 401), ['mj_rooms', 'DELETE', undefined, 401], ['mj_rooms', 'GET', undefined, 200], ['mj_rooms/r1', 'DELETE', undefined, 200], W('mj_pres/r1/' + u, { on: true, t }, 200), W('mj_pres/r1/' + u, { on: 1, t }, 401), W('mj_pres/r1/x', { on: true, t }, 401), W('mj_pres/r4/' + u, { on: true, t }, 401), ['mj_pres/r1/' + u, 'DELETE', undefined, 200], ['mj_pres', 'DELETE', undefined, 401],
      W('mj_rank/d3/a', { n: '甲', s: 43200, t }, 200), W('mj_rank/d3/a', { n: '甲', s: 43300, t }, 401), ['mj_rank/d3/a', 'DELETE', undefined, 401], W('rk_rank/i30_d3/a', { n: '甲', s: 100, t }, 200), ['rk_rank/i30_d3/a', 'DELETE', undefined, 401]];
    for (const [p, m, v, w] of list) assert.equal(await st(p, m, v), w, `${m} ${p} ${JSON.stringify(v || '').slice(0, 90)}`);
    await space('mj-none', file('riichi')); const c = await player('mj-none', 'x'); c.lobby(); await until(() => c.err, '規則沒發布的錯誤'); assert.equal(c.err.code, 'PERMISSION'); assert.equal((await c.net.join('r1', c.uid, '甲')).code, 'PERMISSION'); c.stop();
    ok(`規則：${list.length} 項讀寫檢查；只新增兩個節點，和拉密、棋類、排行榜合在一起沒有衝突；還沒發布時會說「還沒開通」`);
  },
  async room() {
    const ns = 'mj-room'; await space(ns); const see = await player(ns, 'z'); see.lobby(); await until(() => see.rooms, '大廳'); assert.deepEqual(see.rooms, { r1: null, r2: null, r3: null }); assert.equal((await see.net.join('r9', see.uid, '甲')).code, 'BAD_ROOM');
    const [a, b] = await seated(ns, 2, { len: 'one', tm: 'fast' }); await until(() => see.rooms.r1 && Object.keys(see.rooms.r1.mem).length === 2 && see.lp.r1 && see.lp.r1[b.uid], '大廳看到兩個人'); await until(() => see.rooms.r1.cfg.len === 'one', '大廳看到設定'); assert.ok(!('g' in see.rooms.r1));
    /* 四台同時搶兩個空位：只有兩台坐得進來 */
    const more = await Promise.all(['c', 'd', 'e', 'f'].map((t) => player(ns, t))), got = await Promise.all(more.map((p) => p.sit('r1'))); assert.deepEqual(got.map((r) => r.ok).sort(), [false, false, true, true]); assert.ok(got.filter((r) => !r.ok).every((r) => r.code === 'FULL')); await until(() => Object.keys(see.rooms.r1.mem).length === 4, '四位');
    assert.equal((await b.net.setCfg('r1', b.uid, { len: 'south' })).code, 'NOT_HOST'); good(await a.net.setCfg('r1', a.uid, { multi: false })); await until(() => b.room.cfg.multi === false && !b.room.mem[b.uid].rd, '設定同步'); assert.equal((await a.net.start('r1', a.uid, seed4())).code, 'NOT_READY');
    for (const i of [0, 1, 2, 3]) if (got[i].ok) { good(await more[i].net.leave('r1', more[i].uid)); await more[i].net.exit(true); } good(await b.net.ready('r1', b.uid, true)); good(await a.net.ready('r1', a.uid, true)); await go([a, b]); assert.equal(a.room.seats.filter((s) => s.k === 'b').length, 2); await until(() => see.rooms.r1.st === 'play' && see.rooms.r1.rnd === '東一局', '大廳看到對局中'); assert.equal((await see.net.join('r1', see.uid, '路人')).code, 'PLAYING');
    good(await a.net.leave('r1', a.uid)); await until(() => b.room.host === b.uid && b.room.seats[R.seatOf(b.room, a.uid)].ctl === 'b', '房主離開'); assert.equal(good(await b.net.leave('r1', b.uid)), null); await until(() => see.rooms.r1 === null, '收房'); [see, a, b, ...more].forEach((p) => p.stop());
    ok('開房與加入：大廳即時更新、四台搶兩位只進兩台、設定同步、電腦補位、房主離開換人、真人全走就收房');
  },
  async match() {
    const ns = 'mj-match'; await space(ns); const jobs = [['r1', 4, { len: 'east' }], ['r2', 3, { len: 'east', lv: 'easy' }], ['r3', 2, { len: 'east', multi: false }]];
    await Promise.all(jobs.map(async ([rid, k, cfg]) => { const ps = await seated(ns, k, { ...cfg, tm: 'slow' }, rid, { fast: 25 }); await go(ps); ps.forEach((p) => p.auto()); const g = await finish(ns, ps); ps.forEach((p) => clearInterval(p.timer)); assert.equal(new Set(ps.map((p) => p.hist[p.hist.length - 1])).size, 1); const w = good(await ps[1].net.again(rid, ps[1].uid)); assert.equal(w.st, 'wait'); await until(() => ps[0].room.st === 'wait', '回到等待'); console.log(`   ${R.roomName(rid)}：真人 ${k}、電腦 ${4 - k}，${g.no + 1} 局，最後點數 ${g.final.scores.join(' / ')}`); ps.forEach((p) => p.stop()); }));
    ok('三間房同時各打完一場東風戰（4／3／2 位真人）：互不影響，每台裝置與資料庫的牌局、點數、名次都相同，之後能再開一場');
  },
  async cut() {
    const ns = 'mj-cut'; await space(ns); const ps = await seated(ns, 3, { len: 'one', tm: 'std' }), [a, b, c] = ps; await go(ps); const sb = b.seat(); let v;
    /* 斷線：伺服器標記；29 秒還是本人，滿 30 秒由在線的裝置換成電腦 */
    b.cut(); await until(() => a.net.pres[b.uid] && a.net.pres[b.uid].on === false, '伺服器標記斷線'); const t = a.net.pres[b.uid].t; a.skew = 29000 - (a.net.now() - t); assert.equal((await a.net.drop('r1', a.uid)).code, 'NOTHING'); a.skew += 1500; good(await a.net.drop('r1', a.uid)); await until(() => c.room.seats[sb].ctl === 'b', '換電腦'); b.skew = c.skew = a.skew; assert.equal(c.room.seats[sb].why, 'off');
    a.auto(); c.auto(); v = a.room.g.v; await until(() => a.room.g.v > v + 6, '少一台照樣打', 20000); b.up2(); await until(() => b.net.conn && b.room.g.v > v, '重連後拿到最新牌局'); await until(() => a.net.pres[b.uid].on === true, '重新標記在線'); good(await b.net.back('r1', b.uid)); await until(() => a.room.seats[sb].ctl === 'h', '拿回座位'); assert.equal(b.seat(), sb, '同一個座位');
    /* 房主斷線：電腦座位由別人接著出，滿 30 秒換房主 */
    b.auto(); v = b.room.g.v; a.cut(); await until(() => b.net.pres[a.uid].on === false, '房主斷線'); b.skew = c.skew = a.skew + 31000; await until(() => b.room.host !== a.uid && b.room.seats[R.seatOf(b.room, a.uid)].ctl === 'b', '換房主', 20000); await until(() => b.room.g.v > v + 4 || b.room.st === 'over', '房主不在照樣打', 20000); a.skew = b.skew; a.up2(); await until(() => a.net.conn, '房主重連'); await sleep(200); if (a.room.st === 'play') { good(await a.net.back('r1', a.uid)); }
    const g = await finish(ns, ps, 60000); ps.forEach((p) => p.stop()); ok(`斷線重連：30 秒才接管、少人照打、拿回同一個座位、房主斷線換人；最後三台與資料庫一致（${g.final.scores.join(' / ')}）`);
  },
  async trap() {
    /* 送出的那一刻剪斷：動作最後要剛好生效一次。連做多次 */
    const ns = 'mj-trap'; await space(ns); const ps = await seated(ns, 2, { len: 'one', tm: 'slow' }), [a, b] = ps; await go(ps); let hit = 0, tries = 0; b.auto();
    while (hit < 5 && tries < 400 && a.room.st === 'play') { tries++; const r = a.room, g = r.g, i = a.seat(); if (g.phase !== 'act' || g.turn !== i || a.net.now() < r.ts) { const d = RiichiDuty(a.net, 'r1', a.uid, { decide: (v, lv) => AI.decide(v, lv) }); await d(r); if (g.phase === 'call' && C.optionsOf(g, i)) await a.net.act('r1', a.uid, { v: g.v, t: 'pass' }); await sleep(60); continue; }
      const len = g.rivers[i].length, p = g.opt.discard[g.opt.discard.length - 1]; a.trap = 1; const x = await a.net.act('r1', a.uid, { v: g.v, t: 'discard', p }); assert.ok(x.ok || x.code === 'STALE', x.code); assert.equal(a.trap, 0, '真的有剪斷'); const now = R.fromDb(await raw(ns, 'mj_rooms/r1')); assert.equal(now.g.rivers[i].length, len + 1, '剛好打出一張'); assert.equal(now.g.rivers[i][len].p, p.slice(0, 2)); await until(() => a.net.conn && a.room.g.v >= now.g.v, '重連後更新'); hit++; }
    assert.ok(hit >= 3, '剪斷次數 ' + hit); ps.forEach((p) => p.stop()); ok(`送出的瞬間斷線 ${hit} 次：重連後每次都剛好生效一次，沒有漏打也沒有打兩張`);
  },
  async flow() {
    const ns = 'mj-flow'; await space(ns); const see = await player(ns, 'z'); see.lobby(); await until(() => see.rooms, '大廳'); const base = see.down, ps = await seated(ns, 4, { len: 'east', tm: 'slow' }, 'r1', { fast: 25 }); await go(ps); const s0 = ps.map((p) => [p.down, p.up, p.updates]), l0 = see.down; ps.forEach((p) => p.auto()); const g = await finish(ns, ps), kb = (x) => (x / 1024).toFixed(1), each = ps.map((p, i) => [p.down - s0[i][0], p.up - s0[i][1], p.updates - s0[i][2]]), sum = each.reduce((a, x) => a + x[0], 0), up = each[0][2];
    console.log(`   東風戰 ${g.no + 1} 局，${up} 次更新；每台下載 ${each.map((x) => (x[0] / 1048576).toFixed(2)).join('／')} MB，四台合計 ${(sum / 1048576).toFixed(2)} MB；每次更新每台 ${kb(sum / 4 / up)} KB；四台合計上傳 ${(each.reduce((a, x) => a + x[1], 0) / 1048576).toFixed(2)} MB；大廳旁觀一整場 ${kb(see.down - l0)} KB（進大廳 ${kb(base)} KB）`); assert.ok(sum / 4 / up < 4600, '單次更新太大'); assert.ok(see.down - l0 < 160 * 1024, '看大廳不該收到牌局'); [see, ...ps].forEach((p) => p.stop()); ok('流量：看大廳的人收不到牌局內容，進房後每次更新的大小在預期內');
  },
};
(async () => { for (const [k, f] of Object.entries(T)) if (!ONLY || ONLY.split(',').includes(k)) await f(); console.log(`Riichi net emulator checks passed (${n})`); process.exit(0); })().catch((e) => { console.error(e); process.exit(1); });
