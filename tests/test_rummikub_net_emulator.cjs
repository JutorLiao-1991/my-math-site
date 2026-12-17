/* 鳩特拉密連線版：對「本機 Firebase 即時資料庫模擬器」跑真正的連線層（多個獨立連線同時操作）。
   不會連到正式資料庫。需要：
     1. 模擬器：java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
        並把 firebase/rummikub.database.rules.json 載入（本檔會自動 PUT 到模擬器）
     2. npm 的 firebase@10（NODE_PATH 指到它的 node_modules）
   執行：RK_EMULATOR=127.0.0.1:9000 NODE_PATH=…/node_modules node tests/test_rummikub_net_emulator.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { initializeApp } = require('firebase/app');
const fb = require('firebase/database');
const O = require('../games/rummikub_online_core.js');
const SEASON = require('../games/season.js');                    /* 用站上真正的季度模組（會設定 globalThis.JutorSeason） */
const { RummikubNetFactory } = require('../games/rummikub_net.js');

const EMU = process.env.RK_EMULATOR || '127.0.0.1:9000', [HOST, PORT] = EMU.split(':');
const NS = 'demo-rk-default-rtdb';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let skew = 0;                                                     /* 假時鐘：用來快轉 30 秒 */
const clock = () => Date.now() + skew;
let tests = 0;
async function test(name, fn) { await fn(); tests++; console.log('ok ' + name); }
async function until(fn, ms = 5000, what = 'condition') { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await sleep(30); } }

function client(tag) {
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo-rk', databaseURL: `https://${NS}.firebaseio.com` }, 'rk-' + tag + '-' + Math.random());
  const db = fb.getDatabase(app);
  fb.connectDatabaseEmulator(db, HOST, +PORT);
  const net = RummikubNetFactory(fb, db, { clock });
  const c = { tag, db, net, uid: 'u' + tag + Math.random().toString(36).slice(2, 12), rooms: {}, presAll: {}, get room() { return this.rooms[RID]; }, get pres() { return this.presAll[RID] || {}; } };
  net.use(); net.watchClock();
  /* 大廳：整個 rk_rooms／rk_pres 一起看（同畫面上的大廳） */
  net.watchRooms((rs) => { if (rs) c.rooms = rs; });
  net.watchPres((p) => { c.presAll = p; });
  return c;
}
const RID = 'r1';
const code = RID;

(async () => {
  const rules = fs.readFileSync(path.join(__dirname, '../firebase/rummikub.database.rules.json'), 'utf8');
  const put = await fetch(`http://${EMU}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: rules });
  assert.equal(put.status, 200, 'load rules into emulator');
  await fetch(`http://${EMU}/.json?ns=${NS}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  const rest = (p, method, body) => fetch(`http://${EMU}/${p}.json?ns=${NS}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  const A = client('a'), B = client('b'), C = client('c'), D = client('d'), E = client('e');

  await test('大廳：看得到三間房；空房由第一位加入者建立當房主；其他人加入；已滿', async () => {
    const list = await rest('rk_rooms', 'GET'); assert.equal(list.status, 200);      /* 大廳可以整包讀房間清單 */
    await until(() => A.rooms && 'r1' in A.rooms && A.rooms.r1 === null, 5000, 'empty lobby');
    const r = await A.net.join(RID, A.uid, '阿房', { ice: 30, tl: 30, fill: true, bots: 1, bl: 'easy' });
    assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.created, true);
    A.net.presence(RID, A.uid);
    const bad = await B.net.join('r9', B.uid, '小B'); assert.equal(bad.code, 'BAD_ROOM');
    const j = await B.net.join(RID, B.uid, '小B'); assert.equal(j.ok, true, JSON.stringify(j)); assert.ok(!j.created);
    B.net.presence(RID, B.uid);
    const j2 = await C.net.join(RID, C.uid, '小C'); assert.equal(j2.ok, true);
    C.net.presence(RID, C.uid);
    const j3 = await D.net.join(RID, D.uid, '小D'); assert.equal(j3.ok, true);
    const full = await E.net.join(RID, E.uid, '小E'); assert.equal(full.code, 'FULL');
    await D.net.leave(RID, D.uid);
    await until(() => E.room && E.room.host === A.uid && O.members(E.room).length === 3 && Object.keys(E.pres).length === 3, 5000, 'lobby viewer sees room');
    assert.equal(O.humans(E.room), 3);
  });

  await test('房主設定同步給所有人；非房主改不了；改設定會取消其他人的準備', async () => {
    const no = await B.net.setCfg(code, B.uid, { ice: 0 }); assert.equal(no.code, 'NOT_HOST');
    assert.equal((await B.net.ready(code, B.uid, true)).ok, true);
    await until(() => A.room.mem[B.uid].rd === true, 5000, 'ready sync');
    const yes = await A.net.setCfg(code, A.uid, { ice: 0, tl: 30 }); assert.equal(yes.ok, true);
    await until(() => B.room.cfg.ice === 0 && C.room.cfg.ice === 0 && C.room.cfg.tl === 30 && E.room.cfg.ice === 0, 5000, 'cfg sync');
    assert.equal(B.room.mem[B.uid].rd, false);
  });

  await test('有人離開後開局：全員準備才能開始；真人 2 ＋ 電腦 1，三台看到同一份牌局', async () => {
    const lv = await C.net.leave(code, C.uid); assert.equal(lv.ok, true);
    await C.net.unpresence(code, C.uid, true);
    await until(() => A.room && O.members(A.room).length === 2 && !A.pres[C.uid], 5000, 'C left');
    const notReady = await A.net.start(code, A.uid); assert.equal(notReady.code, 'NOT_READY');
    await A.net.ready(code, A.uid, true); await B.net.ready(code, B.uid, true);
    await until(() => A.room.mem[A.uid].rd && A.room.mem[B.uid].rd, 5000, 'host sees everyone ready');   /* 畫面上房主也是看到全員準備才能按開始 */
    const no = await B.net.start(code, B.uid); assert.equal(no.code, 'NOT_HOST');
    const st = await A.net.start(code, A.uid); assert.equal(st.ok, true, JSON.stringify(st));
    await until(() => A.room.g && B.room.g && A.room.g.v === B.room.g.v && E.room.st === 'play', 5000, 'game sync');
    assert.equal(A.room.g.seats.length, 3); assert.equal(A.room.g.seats[2].k, 'b');
    assert.deepEqual(A.room.g.hands, B.room.g.hands);
    const late = await C.net.join(code, C.uid, '小C'); assert.equal(late.code, 'STARTED');
  });

  const turnUid = () => { const g = A.room.g, s = g.seats[g.turn]; return s.k === 'b' || s.ctl === 'b' ? 'bot' : s.uid; };
  const cl = (uid) => (uid === A.uid ? A : B);
  async function step() {                                          /* 推進一手：真人抽牌、電腦由房主出 */
    const g = A.room.g, v = g.v, who = turnUid();
    let r;
    if (who === 'bot') { const s = g.turn; const mv = require('../games/rummikub_core.js').aiChooseMove({ table: g.table, hand: g.hands[s], iceBroken: g.ice[s], iceBreakPoints: g.iceBreakPoints }, 'easy'); r = await A.net.act(code, A.uid, { t: 'bot', v, mv }); }
    else r = await cl(who).net.act(code, who, { t: 'draw', v });
    assert.equal(r.ok, true, JSON.stringify(r));
    await until(() => A.room.g.v > v && B.room.g.v > v, 5000, 'step sync');
  }

  await test('回合驗證：不是你的回合被拒；同一版本兩台同時送「逾時」只會成功一次', async () => {
    while (turnUid() !== B.uid) await step();
    const g = A.room.g;
    const wrong = await A.net.act(code, A.uid, { t: 'draw', v: g.v }); assert.equal(wrong.code, 'NOT_YOUR_TURN');
    const early = await A.net.act(code, A.uid, { t: 'timeout', v: g.v }); assert.equal(early.code, 'NOT_YET');
    skew += 31000;
    const [x, y] = await Promise.all([A.net.act(code, A.uid, { t: 'timeout', v: g.v }), B.net.act(code, B.uid, { t: 'timeout', v: g.v })]);
    assert.equal([x, y].filter((r) => r.ok).length, 1, JSON.stringify([x.code, y.code]));
    assert.equal([x, y].find((r) => !r.ok).code, 'STALE');
    await until(() => A.room.g.v === g.v + 1 && B.room.g.v === g.v + 1, 5000, 'timeout sync');
    assert.equal(A.room.g.last.a, 'timeout');
    assert.equal(A.room.g.hands[g.turn].length, g.hands[g.turn].length + 1);
  });

  await test('斷線：伺服器自動標離線；30 秒內可重連；滿 30 秒房主選「電腦接管」，回來可收回', async () => {
    skew = 0;                                                     /* 斷線時間是伺服器時間，假時鐘先歸零 */
    fb.goOffline(B.db);
    await until(() => A.pres[B.uid] && A.pres[B.uid].on === false, 8000, 'B offline seen by A');
    const seat = O.seatOf(A.room.g, B.uid);
    let info = O.dropInfo(A.room.g, A.pres, A.net.now());
    assert.equal(info[0].seat, seat); assert.equal(info[0].ask, false);
    const tooEarly = await A.net.act(code, A.uid, { t: 'decide', seat, choice: 'bot' }); assert.equal(tooEarly.code, 'NOT_OFFLINE');
    fb.goOnline(B.db);                                            /* 30 秒內回來 */
    await until(() => A.pres[B.uid] && A.pres[B.uid].on === true, 8000, 'B back');
    assert.equal(O.dropInfo(A.room.g, A.pres, A.net.now()).length, 0);
    fb.goOffline(B.db);
    await until(() => A.pres[B.uid] && A.pres[B.uid].on === false, 8000, 'B offline again');
    skew += 31000;
    info = O.dropInfo(A.room.g, A.pres, A.net.now());
    assert.equal(info[0].ask, true);
    assert.equal(A.room.g.seats[seat].ctl, 'h');                   /* 沒有人自動處理 */
    const d = await A.net.act(code, A.uid, { t: 'decide', seat, choice: 'bot' }); assert.equal(d.ok, true, JSON.stringify(d));
    await until(() => A.room.g.seats[seat].ctl === 'b', 5000, 'takeover');
    fb.goOnline(B.db);
    await until(() => B.room && B.room.g.seats[seat].ctl === 'b' && A.pres[B.uid].on === true, 8000, 'B sees takeover');
    const rc = await B.net.act(code, B.uid, { t: 'reclaim' }); assert.equal(rc.ok, true);
    await until(() => A.room.g.seats[seat].ctl === 'h', 5000, 'reclaimed');
  });

  await test('房主結束對局 → 回房間；排行榜寫入、同局不重複、規則擋掉亂寫', async () => {
    const ab = await A.net.act(code, A.uid, { t: 'abort' }); assert.equal(ab.ok, true);
    await until(() => B.room.g && B.room.g.status === 'finished', 5000, 'abort sync');
    assert.deepEqual(O.rankRows(B.room.g), []);
    const nx = await A.net.act(code, A.uid, { t: 'next' }); assert.equal(nx.ok, true);
    await until(() => B.room.st === 'lobby', 5000, 'back to lobby');
    /* 以一局已結束的牌局測排行榜寫入 */
    const g = { gid: 1, seed: 99, status: 'finished', winner: 0, res: { why: 'win', deltas: [30, -30] }, seats: [{ k: 'h', uid: A.uid, n: '阿房' }, { k: 'h', uid: B.uid, n: '小B' }] };
    const d1 = await A.net.record(code, g), d2 = await B.net.record(code, g);
    assert.equal(d1.length, 2); assert.equal(d2.length, 0);
    const top = await C.net.top();
    assert.deepEqual(top.map((x) => [x.id, x.w, x.g, x.p]), [[A.uid, 1, 1, 30], [B.uid, 0, 1, -30]]);
    const hack = await fetch(`http://${EMU}/rk_rank/online/${B.uid}.json?ns=${NS}`, { method: 'PUT', body: JSON.stringify({ n: 'x', w: 99, g: 99, p: 99999, t: 1 }) });
    assert.equal(hack.status, 401);                                /* 一次加 99 勝：規則拒絕 */
    const junk = await fetch(`http://${EMU}/rk_rooms/${code}/st.json?ns=${NS}`, { method: 'PUT', body: '"hacked"' });
    assert.equal(junk.status, 401);
  });

  await test('排行榜規則：可以新增、可以累加，但不能刪除（2026Q4 與之後季度的路徑都一樣）', async () => {
    for (const base of ['rk_rank/online', 'ss/2027Q1/rk_rank/online']) {
      const id = 'utest' + Math.random().toString(36).slice(2, 10);
      assert.equal((await rest(`${base}/${id}`, 'PUT', { n: '測試', w: 1, g: 1, p: 30, t: 1 })).status, 200, base + ' create');
      assert.equal((await rest(`${base}/${id}`, 'PUT', { n: '測試', w: 1, g: 2, p: 10, t: 2 })).status, 200, base + ' update');
      assert.equal((await rest(`${base}/${id}`, 'DELETE')).status, 401, base + ' delete');
      assert.equal((await rest(`${base}/${id}`, 'PUT', null)).status, 401, base + ' put null');
      assert.equal((await rest(`${base}/${id}`, 'PATCH', { g: null })).status, 401, base + ' drop field');
      const still = await (await rest(`${base}/${id}`, 'GET')).json();
      assert.equal(still.g, 2);
    }
    /* SDK 端：把整個紀錄 set(null) 也被拒 */
    await assert.rejects(fb.set(fb.ref(A.db, 'rk_rank/online/' + A.uid), null), /permission/i);
  });

  await test('賽季：結算寫入對局結束那一季（跨季邊界）、兩台都寫不重複、讀本季／指定季、名人堂讀取', async () => {
    const tw = (x) => Date.parse(x + '+08:00');
    const game = (end, gid) => ({ gid, seed: 7, status: 'finished', winner: 0, end, res: { why: 'win', deltas: [20, -20] }, seats: [{ k: 'h', uid: D.uid, n: '小D' }, { k: 'h', uid: E.uid, n: '小E' }] });
    const q4 = game(tw('2026-12-31T23:59:59'), 11), q1 = game(tw('2027-01-01T00:00:00'), 12);
    assert.equal(D.net.seasonOf(q4.end), '2026Q4'); assert.equal(D.net.seasonOf(q1.end), '2027Q1');
    assert.equal(D.net.seasonOf(tw('2025-05-01T00:00:00')), '2026Q4');          /* 第一季之前的時間都算第一季 */
    /* 兩局都在「現在」才寫入，房內兩台都送：各記一次，分別進各自的季 */
    for (const g of [q4, q1]) { await D.net.record('r3', g); await E.net.record('r3', g); }
    const get = async (p) => (await rest(p, 'GET')).json();
    const d4 = await get(`rk_rank/online/${D.uid}`), d1 = await get(`ss/2027Q1/rk_rank/online/${D.uid}`), e1 = await get(`ss/2027Q1/rk_rank/online/${E.uid}`);
    assert.deepEqual([d4.g, d4.w, d4.p, d4.t], [1, 1, 20, q4.end]);
    assert.deepEqual([d1.g, d1.w, d1.p, d1.t], [1, 1, 20, q1.end]);
    assert.deepEqual([e1.g, e1.w, e1.p], [1, 0, -20]);
    /* 讀取：指定季（切換）與本季 */
    const s1 = await C.net.top(50, '2027Q1');
    assert.deepEqual(s1.map((x) => [x.id, x.p]), [[D.uid, 20], [E.uid, -20]]);
    const s4 = await C.net.top(50, '2026Q4');
    assert.ok(s4.some((x) => x.id === D.uid && x.p === 20) && !s4.some((x) => x.id === E.uid && x.p === -20 && x.g === 1 && x.t === q1.end));
    const cur = await C.net.top(50);
    assert.deepEqual(cur.map((x) => x.id), (await C.net.top(50, SEASON.cur().key)).map((x) => x.id));
    /* 名人堂／頒獎典禮用的 season.js 前三名（REST），導到模擬器讀；欄位是積分 p、高分在前 */
    const real = globalThis.fetch;
    globalThis.fetch = (url, o) => real(String(url).startsWith(SEASON.DB + '/') ? String(url).replace(SEASON.DB + '/', `http://${EMU}/`).replace(/\.json(\?|$)/, `.json?ns=${NS}&`) : url, o);
    try {
      const pod1 = await SEASON.podium('rummikub', 'online', '2027Q1');
      assert.deepEqual(pod1, [{ n: '小D', s: 20 }, { n: '小E', s: -20 }]);
      const pod4 = await SEASON.podium('rummikub', 'online', '2026Q4');
      assert.equal(pod4[0].n, '阿房'); assert.equal(pod4[0].s, 30);
      const st = await SEASON.stage('rummikub', '2027Q1');
      assert.equal(st.main.B.b, 'online'); assert.equal(st.main.list[0].n, '小D');
    } finally { globalThis.fetch = real; }
  });

  await test('房間規則：只能寫 r1～r3、格式要對', async () => {
    assert.equal((await rest('rk_rooms/ABC234', 'PUT', { id: 'ABC234', host: 'u1', st: 'lobby', cfg: {}, mem: { u1: { n: 'x' } } })).status, 401);
    assert.equal((await rest('rk_rooms/r4', 'PUT', { id: 'r4', host: 'u1', st: 'lobby', cfg: {}, mem: { u1: { n: 'x' } } })).status, 401);
    assert.equal((await rest('rk_rooms/r2', 'PUT', { id: 'r3', host: 'u1', st: 'lobby', cfg: {}, mem: { u1: { n: 'x' } } })).status, 401);
    assert.equal((await rest('rk_pres/ABC234/' + A.uid, 'PUT', { on: true, t: 1 })).status, 401);
    assert.equal((await rest('rk_pres', 'GET')).status, 200);
  });

  await test('清理：大廳裡離線超過 90 秒的人由看大廳的裝置移出，空房與殘留在線紀錄一併刪除', async () => {
    const j = await D.net.join('r2', D.uid, '小D'); assert.equal(j.ok, true);
    D.net.presence('r2', D.uid);
    await until(() => E.rooms.r2 && E.presAll.r2 && E.presAll.r2[D.uid] && E.presAll.r2[D.uid].on === true, 5000, 'D in r2');
    fb.goOffline(D.db);
    await until(() => E.presAll.r2[D.uid].on === false, 8000, 'D offline');
    const early = await E.net.cleanup('r2'); assert.equal(early.code, 'NOT_YET');
    skew += O.LIMITS.staleMs + 1000;
    const c = await E.net.cleanup('r2'); assert.equal(c.ok, true, JSON.stringify(c)); assert.deepEqual(c.removed, [D.uid]);
    await until(() => E.rooms.r2 === null && !(E.presAll.r2 && E.presAll.r2[D.uid]), 5000, 'r2 cleaned');
    skew = 0;
  });

  for (const c of [A, B, C, D, E]) { c.net.unwatch(); fb.goOffline(c.db); }
  console.log(`Rummikub net emulator checks passed (${tests} tests)`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
