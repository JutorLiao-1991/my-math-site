/* 鳩特拉密連線版：對「本機 Firebase 即時資料庫模擬器」跑真正的連線層（多個獨立連線同時操作）。
   不會連到正式資料庫。需要：
     1. 模擬器：java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
        並把 firebase/rummikub.database.rules.json 載入（本檔會自動 PUT 到模擬器）
     2. npm 的 firebase@10（NODE_PATH 指到它的 node_modules）
   執行：RK_EMULATOR=127.0.0.1:9000 NODE_PATH=…/node_modules node tests/test_rummikub_net_emulator.cjs */
const assert = require('node:assert/strict');
const { initializeApp } = require('firebase/app');
const fb = require('firebase/database');
const O = require('../games/rummikub_online_core.js');
const SEASON = require('../games/season.js'), W = require('../games/rank_weight.js'), load = require('./emu_rules.cjs');   /* 用站上真正的季度與排行榜模組 */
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
  await load(['rummikub', 'rank_weight'], NS, EMU);
  const noRank = async () => { for (const at of ['rk_rank', 'ss', 'wt_rank']) assert.equal(await (await fetch(`http://${EMU}/${at}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })).json(), null, at); };   /* 排行榜一筆都沒有，哪一季都一樣 */
  await fetch(`http://${EMU}/.json?ns=${NS}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
  const rest = (p, method, body) => fetch(`http://${EMU}/${p}.json?ns=${NS}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  const A = client('a'), B = client('b'), C = client('c'), D = client('d'), E = client('e');

  await test('大廳：看得到三間房；空房由第一位加入者建立當房主；其他人加入；已滿', async () => {
    const list = await rest('rk_rooms', 'GET'); assert.equal(list.status, 200);      /* 大廳可以整包讀房間清單 */
    await until(() => A.rooms && 'r1' in A.rooms && A.rooms.r1 === null, 5000, 'empty lobby');
    const r = await A.net.join(RID, A.uid, '阿房', { ice: 30, tl: 60, fill: true, bots: 1, bl: 'easy' });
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
    const yes = await A.net.setCfg(code, A.uid, { ice: 0, tl: 120 }); assert.equal(yes.ok, true);
    await until(() => B.room.cfg.ice === 0 && C.room.cfg.ice === 0 && C.room.cfg.tl === 120 && E.room.cfg.ice === 0, 5000, 'cfg sync');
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
    await until(() => clock() >= g.ts, 8000, 'animation');       /* 上一手出牌的過場動畫還沒播完不能出（ANIM），等它播完；電腦有沒有出牌看發牌，每次不同 */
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
    skew += 121000;                                               /* 這間房設 120 秒 */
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

  await test('房主結束對局 → 回房間；連線對局不寫排行榜、規則擋掉亂寫', async () => {
    const ab = await A.net.act(code, A.uid, { t: 'abort' }); assert.equal(ab.ok, true);
    await until(() => B.room.g && B.room.g.status === 'finished', 5000, 'abort sync');
    const nx = await A.net.act(code, A.uid, { t: 'next' }); assert.equal(nx.ok, true);
    await until(() => B.room.st === 'lobby', 5000, 'back to lobby');
    assert.equal(A.net.record, undefined); assert.equal(A.net.top, undefined);   /* 連線層沒有線上排行榜 */
    await noRank();
    const hack = await fetch(`http://${EMU}/rk_rank/online/${B.uid}.json?ns=${NS}`, { method: 'PUT', body: JSON.stringify({ n: 'x', w: 1, g: 1, p: 30, t: 1 }) });
    assert.equal(hack.status, 401);                                /* 舊的線上榜路徑已關閉 */
    const junk = await fetch(`http://${EMU}/rk_rooms/${code}/st.json?ns=${NS}`, { method: 'PUT', body: '"hacked"' });
    assert.equal(junk.status, 401);
  });

  await test('多局賽（三局）：局數設定同步、每局記分與先手輪替寫得進資料庫（現有規則不用改）；整場結束回房間', async () => {
    const RC = require('../games/rummikub_core.js'), T = RC.makeTileId;
    assert.equal((await A.net.setCfg(code, A.uid, { rds: 3, ice: 0 })).ok, true);
    await until(() => B.room && B.room.cfg.rds === 3, 5000, 'rds sync');
    await A.net.ready(code, A.uid, true); await B.net.ready(code, B.uid, true);
    await until(() => A.room.mem[A.uid].rd && A.room.mem[B.uid].rd, 5000, 'ready');
    assert.equal((await A.net.start(code, A.uid)).ok, true);
    await until(() => B.room.st === 'play' && B.room.m && B.room.m.rds === 3 && B.room.m.rd === 1, 5000, 'match sync');
    const f0 = A.room.m.f0, n = A.room.g.seats.length;
    assert.equal(A.room.g.turn, f0);
    /* 讓輪到的人手上剩一組順子（直接改模擬器資料），再由他一手出完 */
    async function winNow() {
      await until(() => A.room.g && B.room.g && A.room.g.gid === B.room.g.gid && A.room.g.v === B.room.g.v && A.room.g.status === 'playing', 5000, 'same state');
      const room = JSON.parse(JSON.stringify(A.room)), g = room.g, s = g.turn, win = [T(2, 10), T(2, 11), T(2, 12)], want = new Set(win);
      g.pool = g.pool.filter((x) => !want.has(x)); g.hands = g.hands.map((h) => h.filter((x) => !want.has(x)));
      g.pool.push(...g.hands[s]); g.hands[s] = win.slice();
      assert.equal((await rest(`rk_rooms/${code}`, 'PUT', O.toDb(room))).status, 200);
      const rigged = (c) => JSON.stringify(c.room.g.hands[s]) === JSON.stringify(win);
      await until(() => rigged(A) && rigged(B), 5000, 'rigged');
      const st = A.room.g.seats[s], v = A.room.g.v;
      const r = st.k === 'b' ? await A.net.act(code, A.uid, { t: 'bot', v, mv: { action: 'play', table: [...g.table, win], hand: [] } }) : await cl(st.uid).net.act(code, st.uid, { t: 'play', v, table: [...g.table, win], hand: [] });
      assert.equal(r.ok, true, JSON.stringify(r));
      await until(() => A.room.g.status === 'finished' && B.room.g.status === 'finished', 5000, 'round over');
    }
    await winNow();
    assert.equal(B.room.m.hist.length, 1); assert.equal(B.room.m.hist[0].reduce((a, b) => a + b, 0), 0);
    const no = await B.net.act(code, B.uid, { t: 'round', gid: B.room.g.gid }); assert.equal(no.code, 'NOT_HOST');
    const gid = A.room.g.gid;
    const [x, y] = await Promise.all([A.net.act(code, A.uid, { t: 'round', gid }), A.net.act(code, A.uid, { t: 'round', gid })]);
    assert.equal([x, y].filter((r) => r.ok).length, 1, '同一局只開一次下一局');
    await until(() => A.room.m.rd === 2 && B.room.m.rd === 2 && B.room.g.status === 'playing', 5000, 'round 2');
    assert.equal(B.room.g.turn, (f0 + 1) % n);                       /* 先手輪替 */
    assert.equal(B.room.m.hist.length, 1);
    await winNow();
    assert.equal(B.room.m.hist.length, 2);
    const ab = await A.net.act(code, A.uid, { t: 'round', gid: A.room.g.gid, end: true }); assert.equal(ab.ok, true);   /* 房主提前結束整場 */
    await until(() => B.room.m.end === true && O.matchDone(B.room), 5000, 'match ended');
    const nx = await A.net.act(code, A.uid, { t: 'next' }); assert.equal(nx.ok, true);
    await until(() => B.room.st === 'lobby' && B.room.m === null && B.room.cfg.rds === 3, 5000, 'back to lobby');
    await noRank();                                                /* 多人成績不進排行榜 */
  });

  await test('封存的舊分榜規則（2026Q4 名人堂仍要讀）：只能新增合法分榜的紀錄，不能改寫、刪除', async () => {
    const TS = { '.sv': 'timestamp' };
    for (const base of ['rk_rank/i30_d3', 'rk_rank/i30_d0_r3', 'ss/2027Q1/rk_rank/i30_d1_r3']) {
      const r = await rest(base, 'POST', { n: '測試', s: 42, t: TS }); assert.equal(r.status, 200, base + ' create');
      const id = (await r.json()).name;
      assert.equal((await rest(`${base}/${id}`, 'PUT', { n: '測試', s: 99, t: TS })).status, 401, base + ' overwrite');
      assert.equal((await rest(`${base}/${id}`, 'DELETE')).status, 401, base + ' delete');
      assert.equal((await rest(`${base}/${id}/s`, 'PUT', 500)).status, 401, base + ' edit field');
      assert.equal((await rest(base, 'POST', { n: '測試', s: 2401, t: TS })).status, 401, base + ' too high');
      assert.equal((await rest(base, 'POST', { n: '三局高分', s: 2400, t: TS })).status, 200, base + ' 三局累計上限 2400');
      assert.equal((await rest(base, 'POST', { n: '測試', s: 0, t: TS })).status, 401, base + ' zero');
      assert.equal((await rest(base, 'POST', { n: '測試', s: 10, t: 1 })).status, 401, base + ' fake time');
      assert.equal((await rest(base, 'POST', { n: '一二三四五六七八九十一二三', s: 10, t: TS })).status, 401, base + ' long name');
      assert.equal((await (await rest(`${base}/${id}`, 'GET')).json()).s, 42);
    }
    for (const bad of ['rk_rank/online', 'rk_rank/i15_d3', 'rk_rank/i30_d4', 'rk_rank/i0_d1', 'rk_rank/i0_d3', 'rk_rank/i30_d3_r5', 'rk_rank/i30_d3_r1', 'ss/2027Q1/rk_rank/online', 'ss/2027Q1/rk_rank/i0_d2'])   /* 免破冰、五局不列入排行榜 */
      assert.equal((await rest(bad, 'POST', { n: '測試', s: 10, t: TS })).status, 401, bad);
    await assert.rejects(fb.set(fb.ref(A.db, 'rk_rank/i30_d3'), null), /permission/i);
  });

  await test('單人加權總榜：登榜與前十走 REST；名人堂依季別讀加權榜或封存的舊分榜', async () => {
    for (const gone of ['soloTop', 'soloSubmit']) assert.equal(C.net[gone], undefined, '連線層不碰排行榜');
    const real = globalThis.fetch, k = SEASON.cur().key, owner = { Authorization: 'Bearer owner' };                       /* 本季照今天的日期，不寫死 */
    globalThis.fetch = (url, o) => real(String(url).startsWith(SEASON.DB + '/') ? String(url).replace(SEASON.DB + '/', `http://${EMU}/`).replace(/\.json(\?|$)/, `.json?ns=${NS}&`) : url, o);
    try {
      await W.submit('rk', { n: '小D', s: 120, lv: [1, 1, 1], r: 1 }, 'd'); await W.submit('rk', { n: '小E', s: 100, lv: [3, 3, 3], r: 3 }, 'e'); await W.submit('rk', { n: '小F', s: 120, lv: [1, 1, 1], r: 1 }, 'f');
      const big = W.weigh('rk', 100, [3, 3, 3]), mid = W.weigh('rk', 120, [1, 1, 1]); assert.ok(big > mid);
      assert.deepEqual((await W.top('rk', true)).map((x) => [x.id, x.n, x.s, x.w]), [['e', '小E', 100, big], ['d', '小D', 120, mid], ['f', '小F', 120, mid]], '依加權分；同分先上榜者在前');
      assert.equal((await rest(`wt_rank/rk/${k}/e`, 'DELETE')).status, 401); assert.equal((await rest(`wt_rank/rk/${k}/e/s`, 'PUT', 500)).status, 401);
      /* 名人堂／頒獎典禮用的 season.js 前三名：本季讀加權總榜 */
      const pod = await SEASON.podium('rummikub', 'rk', k); assert.deepEqual(pod.map((x) => [x.n, x.s]), [['小E', big], ['小D', mid], ['小F', mid]]); assert.match(pod[0].d, /原始 100 點・三家大師/);
      const st = await SEASON.stage('rummikub', k); assert.equal(st.main.B.b, 'rk'); assert.deepEqual([st.others.length, st.empty, st.vacant], [0, 0, false]);
      /* 2026Q4 讀封存的舊分榜，主榜是有人上榜的最高難度 */
      const t = SEASON.info('2026Q4').end - 864e5; await real(`http://${EMU}/rk_rank.json?ns=${NS}`, { method: 'PUT', headers: owner, body: JSON.stringify({ i30_d3: { a: { n: '老手', s: 86, t } }, i30_d2: { b: { n: '小G', s: 300, t } } }) });
      const old = await SEASON.stage('rummikub', '2026Q4'); assert.equal(old.main.B.b, 'i30_d3'); assert.deepEqual(old.main.list.map((x) => [x.n, x.s]), [['老手', 86]]); assert.ok(old.others.some((x) => x.B.b === 'i30_d2'));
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

  await test('表情：現有規則不用改就能寫進在線紀錄；同一欄位覆寫、不動在線狀態；離線與離開時一起清掉；沒有在線紀錄時寫不進去', async () => {
    const em = (u) => E.presAll.r3 && E.presAll.r3[u] && E.presAll.r3[u].em;
    A.net.presence('r3', A.uid);
    await until(() => E.presAll.r3 && E.presAll.r3[A.uid] && E.presAll.r3[A.uid].on === true, 5000, 'A in r3');
    const t0 = E.presAll.r3[A.uid].t;
    assert.equal(await A.net.react('r3', A.uid, '👍'), true);
    await until(() => em(A.uid) && em(A.uid).e === '👍', 5000, 'first emoji');
    const t1 = em(A.uid).t; assert.ok(Math.abs(t1 - Date.now()) < 5000);
    assert.equal(await A.net.react('r3', A.uid, '🦔'), true);
    await until(() => em(A.uid).e === '🦔', 5000, 'overwritten');
    assert.ok(em(A.uid).t > t1);
    assert.deepEqual(Object.keys(E.presAll.r3[A.uid]).sort(), ['em', 'on', 't']);      /* 沒有越堆越多 */
    assert.equal(E.presAll.r3[A.uid].t, t0); assert.equal(E.presAll.r3[A.uid].on, true);
    assert.equal(await B.net.react('r3', B.uid, '👍'), false);                          /* 沒有在線紀錄（已離開） */
    fb.goOffline(A.db);
    await until(() => E.presAll.r3[A.uid].on === false, 8000, 'A offline'); assert.equal(em(A.uid), undefined);
    fb.goOnline(A.db);
    await until(() => E.presAll.r3[A.uid].on === true, 8000, 'A back'); assert.equal(em(A.uid), undefined);
    await A.net.unpresence('r3', A.uid, true);
    await until(() => !(E.presAll.r3 && E.presAll.r3[A.uid]), 5000, 'A gone');
  });

  for (const c of [A, B, C, D, E]) { c.net.unwatch(); fb.goOffline(c.db); }
  console.log(`Rummikub net emulator checks passed (${tests} tests)`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
