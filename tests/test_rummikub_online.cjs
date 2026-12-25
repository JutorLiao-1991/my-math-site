/* 鳩特拉密連線版：房間／牌局狀態機（純函式）測試。不連網，模擬 Firebase 的資料往返。 */
const assert = require('node:assert/strict');
const C = require('../games/rummikub_core.js');
const O = require('../games/rummikub_online_core.js');
const T = C.makeTileId, R = 2, B = 1, K = 0, Or = 3;
let tests = 0;
function test(name, fn) { fn(); tests++; console.log('ok ' + name); }

/* 模擬 Firebase 存取：空陣列消失、陣列可能變成 {0:..} 物件、null 欄位消失 */
function fbify(x, flip = { n: 0 }) {
  if (Array.isArray(x)) {
    if (!x.length) return undefined;
    const items = x.map((v) => fbify(v, flip));
    if (flip.n++ % 3 === 0) { const o = {}; items.forEach((v, i) => { if (v !== undefined) o[i] = v; }); return Object.keys(o).length ? o : undefined; }
    return items.map((v) => (v === undefined ? null : v)).filter((v, i, a) => v !== null || i < a.length);
  }
  if (x && typeof x === 'object') { const o = {}; for (const k of Object.keys(x)) { const v = fbify(x[k], flip); if (v !== undefined && v !== null) o[k] = v; } return Object.keys(o).length ? o : undefined; }
  return x;
}
const trip = (room) => (room === null ? null : O.normRoom(fbify(O.toDb(room))));
const okr = (r) => { assert.equal(r.ok, true, JSON.stringify({ code: r.code, rule: r.rule })); return trip(r.room); };
const fail = (r, code) => { assert.equal(r.ok, false); assert.equal(r.code, code); assert.ok(r.msg); };
const on = (...uids) => Object.fromEntries(uids.map((u) => [u, { on: true, t: 0 }]));
const tilesOf = (g) => [...g.pool, ...g.table.flat(), ...g.hands.flat()];
function conserved(g) {
  const all = tilesOf(g);
  assert.equal(all.length, 106, 'tile count');
  assert.equal(new Set(all).size, 106, 'no duplicate tiles');
  g.table.forEach((m) => assert.ok(C.isValidMeld(m), 'table meld valid'));
}
/** 第一位加入空房（建房），其他人加入，回傳房間 */
function lobby(uids, cfg) {
  let room = okr(O.joinRoom(null, { rid: 'r1', uid: uids[0], name: '房主', now: 1000, cfg }));
  uids.slice(1).forEach((u, i) => { room = okr(O.joinRoom(room, { rid: 'r1', uid: u, name: '玩家' + (i + 2), now: 1000 + i })); });
  return room;
}
/** 全員按準備 */
function readyAll(room) { for (const u of O.members(room)) room = okr(O.setReady(room, u, true, 1)); return room; }
/** 全員準備後開局（開局前的檢查另有測試） */
const start = (room, uid, o) => O.startGame(room.st === 'lobby' ? readyAll(room) : room, uid, o);
/** 直接改牌局：把某座位的手牌換成指定的牌（從牌堆／他人手牌搬，保持 106 張守恆） */
function setHand(g, seat, ids) {
  const want = new Set(ids);
  g.pool = g.pool.filter((x) => !want.has(x));
  g.hands = g.hands.map((h) => h.filter((x) => !want.has(x)));
  g.pool.push(...g.hands[seat]);
  g.hands[seat] = ids.slice();
  // 其他人補回 14 張以內不重要；只要守恆
  conserved(g);
}

test('固定三間房（同五子棋／花牌）：空房由第一位加入者建立並當房主', () => {
  assert.deepEqual(O.ROOMS.map((r) => r.id), ['r1', 'r2', 'r3']);
  assert.equal(new Set(O.ROOMS.map((r) => r.name)).size, 3);
  assert.ok(O.isRoomId('r3')); assert.ok(!O.isRoomId('r4')); assert.ok(!O.isRoomId('ABC234'));
  fail(O.joinRoom(null, { rid: 'r9', uid: 'u1', name: 'x', now: 0 }), 'BAD_ROOM');
  const made = O.joinRoom(null, { rid: 'r2', uid: 'u1', name: '小明', now: 5, cfg: { ice: 0, tl: 120 } });
  assert.equal(made.created, true);
  const room = okr(made);
  assert.equal(room.id, 'r2'); assert.equal(room.host, 'u1'); assert.equal(room.st, 'lobby');
  assert.deepEqual(room.mem.u1, { n: '小明', j: 0, rd: false, at: 5 });
  assert.equal(room.cfg.ice, 0); assert.equal(room.cfg.tl, 120);              /* 房主上次用的設定 */
  assert.equal(O.humans(room), 1);
});

test('加入房間：已滿、已開始、重新加入', () => {
  let room = lobby(['u1', 'u2', 'u3', 'u4']);
  assert.deepEqual(O.members(room), ['u1', 'u2', 'u3', 'u4']);
  fail(O.joinRoom(room, { uid: 'u5', name: 'x', now: 0 }), 'FULL');
  const again = O.joinRoom(room, { uid: 'u2', name: '改名', now: 5 });
  assert.equal(again.ok, true); assert.equal(again.rejoin, true); assert.equal(trip(again.room).mem.u2.n, '改名');
  room = lobby(['u1', 'u2']);
  room = okr(start(room, 'u1', { seed: 7, now: 2000, pres: on('u1', 'u2') }));
  fail(O.joinRoom(room, { uid: 'u5', name: 'x', now: 0 }), 'STARTED');
  const back = O.joinRoom(room, { uid: 'u2', name: '玩家2', now: 3000 });
  assert.equal(back.ok, true);                                                /* 斷線重連：已在座位上的人可以回來 */
  assert.equal(O.cleanName('<b>名字超過八個字會被截斷</b>').length, 8);
});

test('準備：全員準備且在線房主才能開始；房主改設定會取消其他人的準備', () => {
  let room = lobby(['u1', 'u2'], { fill: false });
  const P = on('u1', 'u2');
  fail(O.startGame(room, 'u1', { seed: 1, now: 0, pres: P }), 'NOT_READY');
  room = okr(O.setReady(room, 'u2', true, 1));
  fail(O.startGame(room, 'u1', { seed: 1, now: 0, pres: P }), 'NOT_READY');   /* 房主自己也要準備 */
  room = okr(O.setReady(room, 'u1', true, 1));
  fail(O.setReady(room, 'u9', true, 1), 'NOT_IN_ROOM');
  const changed = okr(O.setCfg(room, 'u1', { tl: 120 }, 2));
  assert.equal(changed.mem.u1.rd, true); assert.equal(changed.mem.u2.rd, false);
  const same = okr(O.setCfg(room, 'u1', { tl: room.cfg.tl }, 2));             /* 沒有實際改變：不取消 */
  assert.equal(same.mem.u2.rd, true);
  fail(O.startGame(room, 'u1', { seed: 1, now: 0, pres: { ...P, u2: { on: false, t: 0 } } }), 'OFFLINE_MEMBER');
  const g = okr(O.startGame(room, 'u1', { seed: 1, now: 0, pres: P }));
  assert.equal(g.st, 'play');
  fail(O.setReady(g, 'u2', false, 1), 'NOT_LOBBY');
  /* 打完回房間：全員準備重設 */
  const done = okr(O.act(g, 'u1', { t: 'abort' }, 1, P));
  const back = okr(O.act(done, 'u1', { t: 'next' }, 1, P));
  assert.equal(back.mem.u1.rd, false); assert.equal(back.mem.u2.rd, false);
});

test('清理（看大廳的裝置執行）：大廳離線 90 秒移出、空房刪除；對局中全員離線 2 分鐘才收房', () => {
  let room = lobby(['u1', 'u2', 'u3']);                                       /* 加入時間 1000～1001 */
  const P = { u1: { on: true, t: 0 }, u2: { on: false, t: 50000 }, u3: { on: true, t: 0 } };
  fail(O.cleanup(room, 50000 + O.LIMITS.staleMs - 1, P), 'NOT_YET');
  const r1 = O.cleanup(room, 50000 + O.LIMITS.staleMs, P);
  assert.deepEqual(r1.removed, ['u2']);
  assert.deepEqual(O.members(trip(r1.room)), ['u1', 'u3']);
  fail(O.cleanup(room, 1000 + O.LIMITS.staleMs - 1, { u1: { on: true, t: 0 } }), 'NOT_YET');   /* 剛加入、在線狀態還沒寫上去：從加入時間起算 */
  /* 房主離線太久：房主交給下一位 */
  const r2 = okr(O.cleanup(room, 200000, { u2: { on: true, t: 0 }, u3: { on: true, t: 0 }, u1: { on: false, t: 0 } }));
  assert.equal(r2.host, 'u2');
  /* 全部離線：刪房 */
  const r3 = O.cleanup(room, 1e6, {});
  assert.equal(r3.ok, true); assert.equal(r3.room, null);
  /* 對局中：30 秒保留座位、房主決定的流程不受影響；只有全員離線 2 分鐘才收房 */
  let g = okr(start(lobby(['u1', 'u2']), 'u1', { seed: 1, now: 0, pres: on('u1', 'u2') }));
  const half = { u1: { on: true, t: 0 }, u2: { on: false, t: 0 } };
  fail(O.cleanup(g, 1e6, half), 'NOT_YET');
  fail(O.cleanup(g, 100000, { u1: { on: false, t: 0 }, u2: { on: false, t: 0 } }), 'NOT_YET');
  const gone = O.cleanup(g, 1000 + O.LIMITS.playStaleMs + 1, { u1: { on: false, t: 0 }, u2: { on: false, t: 0 } });
  assert.equal(gone.ok, true); assert.equal(gone.room, null);
});

test('房主設定：只有房主、只在大廳、只接受合法值', () => {
  let room = lobby(['u1', 'u2']);
  assert.deepEqual(room.cfg, O.DEFAULT_CFG);
  fail(O.setCfg(room, 'u2', { ice: 0 }, 1), 'NOT_HOST');
  room = okr(O.setCfg(room, 'u1', { ice: 0, tl: 120 }, 1));
  assert.equal(room.cfg.ice, 0); assert.equal(room.cfg.tl, 120);
  room = okr(O.setCfg(room, 'u1', { tl: 0, fill: false }, 1));
  assert.equal(room.cfg.tl, 0); assert.equal(room.cfg.fill, false);
  fail(O.setCfg(room, 'u1', { tl: 45 }, 1), 'BAD_ARG');
  fail(O.setCfg(room, 'u1', { tl: 30 }, 1), 'BAD_ARG');                       /* 30 秒已取消 */
  fail(O.setCfg(room, 'u1', { ice: 20 }, 1), 'BAD_ARG');
  fail(O.setCfg(room, 'u1', { bots: 4 }, 1), 'BAD_ARG');
  fail(O.setCfg(room, 'u1', { bl: 'god' }, 1), 'BAD_ARG');
  room = okr(O.setCfg(room, 'u1', { fill: true, bots: 1, bl: 'master' }, 1));
  room = okr(start(room, 'u1', { seed: 1, now: 5, pres: on('u1', 'u2') }));
  fail(O.setCfg(room, 'u1', { ice: 30 }, 1), 'NOT_LOBBY');
  assert.equal(room.g.seats.length, 3);
  assert.equal(room.g.seats[2].k, 'b'); assert.equal(room.g.seats[2].lv, 'master');
  assert.equal(room.g.iceBreakPoints, 0); assert.equal(room.g.tl, 0); assert.equal(room.g.dl, 0);
});

test('開局：電腦補位人數、人數不足、有人離線、發牌與倒數', () => {
  let room = lobby(['u1'], { fill: false });
  fail(start(room, 'u1', { seed: 1, now: 0, pres: on('u1') }), 'NEED_PLAYERS');
  room = okr(O.setCfg(room, 'u1', { fill: true, bots: 2 }, 0));
  assert.equal(O.botCount(room), 2);
  room = okr(O.joinRoom(room, { rid: 'r1', uid: 'u2', name: 'b', now: 0 }));
  room = okr(O.joinRoom(room, { rid: 'r1', uid: 'u3', name: 'c', now: 0 }));
  assert.equal(O.botCount(room), 1);                                          /* 補到 4 人為止 */
  fail(start(room, 'u2', { seed: 1, now: 0, pres: on('u1', 'u2', 'u3') }), 'NOT_HOST');
  fail(start(room, 'u1', { seed: 1, now: 0, pres: on('u1', 'u2') }), 'OFFLINE_MEMBER');
  room = okr(start(room, 'u1', { seed: 42, now: 10000, pres: on('u1', 'u2', 'u3') }));
  const g = room.g;
  assert.equal(room.st, 'play'); assert.equal(g.seats.length, 4);
  assert.deepEqual(g.seats.map((s) => s.k), ['h', 'h', 'h', 'b']);
  assert.ok(g.seats[3].n.endsWith('小廖'));
  g.hands.forEach((h) => assert.equal(h.length, 14));
  assert.equal(g.pool.length, 106 - 56);
  assert.equal(g.dl, 10000 + 60000);                                          /* 預設每人 60 秒 */
  assert.deepEqual(g.ice, [false, false, false, false]);
  conserved(g);
});

/* 開一局 2 真人，指定輪到誰、手牌與桌面 */
function duel(cfg, { hand0, table = [], turn = 0 } = {}) {
  let room = lobby(['u1', 'u2'], { fill: false, ...cfg });
  room = okr(start(room, 'u1', { seed: 3, now: 0, pres: on('u1', 'u2') }));
  const g = room.g;
  if (table.length) { const want = new Set(table.flat()); g.pool = g.pool.filter((x) => !want.has(x)); g.hands = g.hands.map((h) => h.filter((x) => !want.has(x))); g.table = table; }
  if (hand0) setHand(g, 0, hand0);
  g.turn = turn; g.dl = g.tl ? g.tl * 1000 : 0; g.ts = 0;
  return trip(room);
}

test('出牌合法性：非本人回合、舊版本、規則錯誤都被拒絕', () => {
  const room = duel({ ice: 30 }, { hand0: [T(R, 10), T(R, 11), T(R, 12), T(K, 1)] });
  const g = room.g, mv = { t: 'play', v: g.v, table: [[T(R, 10), T(R, 11), T(R, 12)]], hand: [T(K, 1)] };
  fail(O.act(room, 'u2', mv, 1, on('u1', 'u2')), 'NOT_YOUR_TURN');
  fail(O.act(room, 'u9', mv, 1, on('u1', 'u2')), 'NOT_YOUR_TURN');
  fail(O.act(room, 'u1', { ...mv, v: g.v + 1 }, 1, on('u1', 'u2')), 'STALE');
  const cheat = O.act(room, 'u1', { ...mv, hand: [] }, 1, on('u1', 'u2'));   /* 偷藏一張牌 */
  fail(cheat, 'BAD_MOVE'); assert.equal(cheat.rule, 'MISSING_TILE');
  const r = okr(O.act(room, 'u1', mv, 1, on('u1', 'u2')));
  assert.equal(r.g.turn, 1); assert.equal(r.g.v, 1); assert.equal(r.g.ice[0], true);
  assert.deepEqual(r.g.last, { s: 0, a: 'play', n: 3, brk: 0, v: 1, an: 1900, sm: false });   /* an：其他人看過場動畫的毫秒數（core.netAnim） */
  assert.equal(r.g.ts, 1 + 1900, '下一位的回合從動畫結束才開始');
  fail(O.act(r, 'u1', mv, 1, on('u1', 'u2')), 'STALE');                    /* 同一手重送：版本已變 */
  conserved(r.g);
});

test('真人出牌過場動畫：下一位的回合從「提交時間＋動畫時長」開始；動畫期間不能出；抽牌不延後', () => {
  const room = duel({ ice: 0, tl: 120 }, { hand0: [T(R, 10), T(R, 11), T(R, 12), T(K, 1)] });
  const P = on('u1', 'u2');
  const r = trip(okr(O.act(room, 'u1', { t: 'play', v: room.g.v, table: [[T(R, 10), T(R, 11), T(R, 12)]], hand: [T(K, 1)] }, 5000, P)));
  const an = C.netAnim([], [[T(R, 10), T(R, 11), T(R, 12)]]).ms;
  assert.equal(r.g.last.an, an); assert.equal(r.g.ts, 5000 + an); assert.equal(r.g.dl, 5000 + an + 120000, '動畫期間不扣下一位的時間');
  fail(O.act(r, 'u2', { t: 'draw', v: r.g.v }, 5000 + an - O.LIMITS.animEarlyMs - 1, P), 'ANIM');
  fail(O.act(r, 'u2', { t: 'timeout', v: r.g.v }, 5000 + an + 119999, P), 'NOT_YET');
  const d = okr(O.act(r, 'u2', { t: 'draw', v: r.g.v }, 5000 + an, P));
  assert.equal(d.g.ts, 5000 + an, '抽牌沒有過場動畫：下一位立刻開始'); assert.equal(d.g.dl, 5000 + an + 120000);
  /* 無限時房間：動畫照算（ts 往後），沒有倒數 */
  const nl = duel({ ice: 0, tl: 0 }, { hand0: [T(R, 10), T(R, 11), T(R, 12), T(K, 1)] });
  const r2 = okr(O.act(nl, 'u1', { t: 'play', v: nl.g.v, table: [[T(R, 10), T(R, 11), T(R, 12)]], hand: [T(K, 1)] }, 5000, P));
  assert.equal(r2.g.ts, 5000 + an); assert.equal(r2.g.dl, 0);
});

test('過場動畫時間表：拆牌重組多組變動都算進去；太複雜改短版高亮，不會卡住', () => {
  const run = (c, a, b) => Array.from({ length: b - a + 1 }, (_, i) => T(c, a + i));
  const simple = C.netAnim([], [run(R, 1, 3)]);
  assert.equal(simple.simple, false); assert.equal(simple.ms, C.animPlan([], [run(R, 1, 3)]).ms + C.ANIM.netLag);
  /* 拆一組重組成兩組＋接牌：被拆標示＋兩個步驟，比單純新組長 */
  const oldT = [run(B, 1, 6)], newT = [run(B, 1, 3), [...run(B, 4, 6), T(B, 7)]];
  const re = C.animPlan(oldT, newT);
  assert.ok(re.plan.broken.length === 1 && re.plan.steps.length === 2);
  assert.ok(C.netAnim(oldT, newT).ms > simple.ms);
  /* 誇張的大重組：逐步動畫超過上限 → 短版 */
  const bigOld = [0, 1, 2, 3].map((c) => run(c, 1, 13)), bigNew = [];
  for (let k = 1; k <= 13; k++) bigNew.push([0, 1, 2, 3].map((c) => T(c, k)));
  const big = C.netAnim(bigOld, bigNew);
  assert.equal(big.simple, true); assert.equal(big.ms, C.ANIM.netSimple + C.ANIM.netLag);
  /* 壞資料也不丟例外 */
  assert.equal(C.netAnim(null, null).simple, true);
});

test('30 點破冰開啟：不足 30 點不行、破冰前不能接桌上牌組', () => {
  const existing = [T(B, 4), T(B, 5), T(B, 6)];
  const room = duel({ ice: 30 }, { hand0: [T(R, 1), T(R, 2), T(R, 3), T(B, 7), T(K, 9)], table: [existing] });
  const g = room.g, P = on('u1', 'u2');
  const low = O.act(room, 'u1', { t: 'play', v: g.v, table: [existing, [T(R, 1), T(R, 2), T(R, 3)]], hand: [T(B, 7), T(K, 9)] }, 1, P);
  fail(low, 'BAD_MOVE'); assert.equal(low.rule, 'ICE_POINTS');
  const attach = O.act(room, 'u1', { t: 'play', v: g.v, table: [[...existing, T(B, 7)]], hand: [T(R, 1), T(R, 2), T(R, 3), T(K, 9)] }, 1, P);
  fail(attach, 'BAD_MOVE'); assert.equal(attach.rule, 'ICE_TOUCHED_TABLE');
});

test('30 點破冰關閉：第一手不限點數，也可以直接接桌上牌組', () => {
  const existing = [T(B, 4), T(B, 5), T(B, 6)];
  const room = duel({ ice: 0 }, { hand0: [T(R, 1), T(R, 2), T(R, 3), T(B, 7), T(K, 9)], table: [existing] });
  assert.deepEqual(room.g.ice, [true, true]);
  const P = on('u1', 'u2');
  const r1 = okr(O.act(room, 'u1', { t: 'play', v: 0, table: [[...existing, T(B, 7)]], hand: [T(R, 1), T(R, 2), T(R, 3), T(K, 9)] }, 1, P));
  assert.equal(r1.g.table[0].length, 4);
  const r2 = okr(O.act(room, 'u1', { t: 'play', v: 0, table: [existing, [T(R, 1), T(R, 2), T(R, 3)]], hand: [T(B, 7), T(K, 9)] }, 1, P));
  assert.equal(r2.g.table.length, 2);
});

test('抽牌、每人時間：倒數到了才可代為逾時，逾時＝自動抽一張並換人，只會執行一次', () => {
  const room = duel({ tl: 60 });
  const g = room.g, P = on('u1', 'u2'), h0 = g.hands[0].length;
  assert.equal(g.dl, 60000);
  fail(O.act(room, 'u2', { t: 'timeout', v: 0 }, 59999, P), 'NOT_YET');
  const r = okr(O.act(room, 'u2', { t: 'timeout', v: 0 }, 60000, P));
  assert.equal(r.g.hands[0].length, h0 + 1); assert.equal(r.g.turn, 1); assert.equal(r.g.last.a, 'timeout');
  assert.equal(r.g.dl, 60000 + 60000);
  fail(O.act(r, 'u1', { t: 'timeout', v: 0 }, 70000, P), 'STALE');          /* 第二台裝置也想代為逾時：版本已變，被拒 */
  /* 時間過了（超過寬限）才按出牌：拒絕 */
  fail(O.act(room, 'u1', { t: 'draw', v: 0 }, 60000 + O.LIMITS.timeGraceMs + 1, P), 'TIME_UP');
  const d = okr(O.act(room, 'u1', { t: 'draw', v: 0 }, 60000 + O.LIMITS.timeGraceMs, P));
  assert.equal(d.g.last.a, 'draw');
  /* 無限制：永遠不會逾時 */
  const inf = duel({ tl: 0 });
  assert.equal(inf.g.dl, 0);
  fail(O.act(inf, 'u2', { t: 'timeout', v: 0 }, 1e12, P), 'NOT_YET');
});

test('時限三檔 60／120／無限制；改版前的 30 秒資料相容', () => {
  assert.deepEqual(O.TIME_OPTS, [60, 120, 0]); assert.equal(O.DEFAULT_CFG.tl, 60);
  const P = on('u1', 'u2'), two = duel({ tl: 120 });
  assert.equal(two.g.dl, 120000);
  fail(O.act(two, 'u2', { t: 'timeout', v: 0 }, 119999, P), 'NOT_YET');
  assert.equal(okr(O.act(two, 'u2', { t: 'timeout', v: 0 }, 120000, P)).g.dl, 240000);
  /* 等待中的舊房：30 秒讀成預設 60 秒，其他設定不變，房主改別的設定也不會被擋 */
  const wait = O.toDb(lobby(['u1', 'u2'], { ice: 0, bots: 1 })); wait.cfg.tl = 30;
  const old = trip(O.normRoom(fbify(wait)));
  assert.deepEqual(old.cfg, { ...O.DEFAULT_CFG, ice: 0, bots: 1 });
  assert.equal(okr(O.setCfg(old, 'u1', { ice: 30 }, 1)).cfg.tl, 60);
  /* 進行中的舊對局：照原本 30 秒打完（逾時照舊），不會變成無限制；回房間後是 60 秒 */
  const play = O.toDb(duel({ tl: 60 })); play.cfg.tl = 30; play.g.tl = 30; play.g.dl = 30000;
  const g30 = trip(O.normRoom(fbify(play)));
  assert.equal(g30.g.tl, 30);
  fail(O.act(g30, 'u2', { t: 'timeout', v: 0 }, 29999, P), 'NOT_YET');
  const t30 = okr(O.act(g30, 'u2', { t: 'timeout', v: 0 }, 30000, P));
  assert.equal(t30.g.last.a, 'timeout'); assert.equal(t30.g.dl, 60000);
  const next = okr(O.act(okr(O.act(t30, 'u1', { t: 'abort' }, 40000, P)), 'u1', { t: 'next' }, 40000, P));
  assert.equal(next.st, 'lobby'); assert.equal(next.cfg.tl, 60);
});

test('牌堆空了：抽牌改為跳過，全員連續跳過＝僵局，剩牌點數低者勝', () => {
  const room = duel({});
  const g = room.g; g.hands[0].push(...g.pool.splice(0)); g.turn = 0;
  let r = trip({ ...room, g });
  const P = on('u1', 'u2');
  r = okr(O.act(r, 'u1', { t: 'draw', v: r.g.v }, 1, P));
  assert.equal(r.g.last.a, 'pass'); assert.equal(r.g.status, 'playing');
  r = okr(O.act(r, 'u2', { t: 'draw', v: r.g.v }, 1, P));
  assert.equal(r.g.status, 'finished'); assert.equal(r.g.stalemate, true); assert.equal(r.g.winner, 1);
  assert.equal(r.g.res.why, 'stalemate');
  assert.equal(r.g.res.deltas.reduce((a, b) => a + b, 0), 0);
});

test('電腦補位：只有房主能替電腦出牌；整局電腦自動打完、每步守恆且經過 Firebase 往返', () => {
  for (const seed of [1, 2, 3]) {
    let room = lobby(['u1'], { fill: true, bots: 3, bl: 'easy', tl: 60 });
    room = okr(start(room, 'u1', { seed, now: 0, pres: on('u1') }));
    room.g.seats[0].ctl = 'b';                                                /* 讓真人座位也由電腦代打，跑完整局 */
    room = trip(room);
    const P = on('u1');
    let steps = 0, plays = 0;
    while (room.g.status === 'playing' && steps < 2000) {
      const g = room.g, s = g.turn;
      const mv = C.aiChooseMove({ table: g.table, hand: g.hands[s], iceBroken: g.ice[s], iceBreakPoints: g.iceBreakPoints }, 'normal');
      if (steps === 0) fail(O.act(room, 'u2', { t: 'bot', v: g.v, mv }, steps, P), 'NOT_HOST');
      if (g.ts > steps * 1000 + 600) fail(O.act(room, 'u1', { t: 'bot', v: g.v, mv }, steps * 1000, P), 'ANIM');   /* 上一手的過場動畫還沒播完 */
      room = okr(O.act(room, 'u1', { t: 'bot', v: g.v, mv }, Math.max(steps * 1000, g.ts), P));
      if (mv.action === 'play') plays++;
      conserved(room.g); steps++;
    }
    assert.equal(room.g.status, 'finished', 'game should finish');
    assert.ok(plays > 3);
    assert.equal(room.g.res.deltas.reduce((a, b) => a + b, 0), 0);
  }
  /* 電腦送出不合法的牌：被拒 */
  let room = lobby(['u1'], { fill: true, bots: 1 });
  room = okr(start(room, 'u1', { seed: 5, now: 0, pres: on('u1') }));
  room.g.turn = 1; room = trip(room);
  const bad = O.act(room, 'u1', { t: 'bot', v: 0, mv: { action: 'play', table: [[room.g.hands[1][0]]], hand: room.g.hands[1].slice(1) } }, 0, on('u1'));
  fail(bad, 'BAD_MOVE');
  /* 房主卡住：8 秒後房內真人可代送電腦的牌；房外的人不行 */
  let duo = lobby(['u1', 'u2'], { fill: true, bots: 1 });
  duo = okr(start(duo, 'u1', { seed: 5, now: 0, pres: on('u1', 'u2') }));
  duo.g.turn = 2; duo.g.ts = 1000; duo = trip(duo);
  fail(O.act(duo, 'u2', { t: 'bot', v: 0, mv: { action: 'draw' } }, 1000 + O.LIMITS.botBackupMs - 1, on('u1', 'u2')), 'NOT_HOST');
  fail(O.act(duo, 'u9', { t: 'bot', v: 0, mv: { action: 'draw' } }, 1e9, on('u1', 'u2')), 'NOT_HOST');
  assert.equal(okr(O.act(duo, 'u2', { t: 'bot', v: 0, mv: { action: 'draw' } }, 1000 + O.LIMITS.botBackupMs, on('u1', 'u2'))).g.last.s, 2);
  /* 輪到真人時，房主不能假冒電腦 */
  room.g.turn = 0; room = trip(room);
  fail(O.act(room, 'u1', { t: 'bot', v: 0, mv: { action: 'draw' } }, 0, on('u1')), 'NOT_YOUR_TURN');
});

test('斷線：30 秒內保留座位、可重連；滿 30 秒才請房主決定，不自動處理', () => {
  let room = lobby(['u1', 'u2', 'u3'], { fill: false, tl: 0 });
  room = okr(start(room, 'u1', { seed: 9, now: 0, pres: on('u1', 'u2', 'u3') }));
  room.g.turn = 1; room = trip(room);
  const off = (t) => ({ ...on('u1', 'u3'), u2: { on: false, t } });
  let info = O.dropInfo(room.g, off(100000), 110000);
  assert.equal(info.length, 1); assert.equal(info[0].seat, 1); assert.equal(info[0].left, 20); assert.equal(info[0].ask, false);
  fail(O.act(room, 'u1', { t: 'decide', seat: 1, choice: 'bot' }, 110000, off(100000)), 'NOT_OFFLINE');
  assert.equal(O.dropInfo(room.g, on('u1', 'u2', 'u3'), 200000).length, 0);  /* 30 秒內回來：沒事 */
  info = O.dropInfo(room.g, off(100000), 130000);
  assert.equal(info[0].ask, true); assert.equal(info[0].left, 0);
  assert.equal(room.g.status, 'playing'); assert.equal(room.g.seats[1].ctl, 'h');   /* 狀態機本身不會自動處理 */
  fail(O.act(room, 'u3', { t: 'decide', seat: 1, choice: 'bot' }, 130000, off(100000)), 'NOT_HOST');
  fail(O.act(room, 'u1', { t: 'decide', seat: 1, choice: 'nuke' }, 130000, off(100000)), 'BAD_ARG');
  fail(O.act(room, 'u1', { t: 'decide', seat: 0, choice: 'bot' }, 130000, off(100000)), 'NOT_OFFLINE');

  /* 擱置等玩家回來（舊版 'wait' 視同擱置）：再等 30 秒才會再問 */
  for (const choice of ['hold', 'wait']) {
    const w = okr(O.act(room, 'u1', { t: 'decide', seat: 1, choice }, 130000, off(100000)));
    assert.equal(O.held(w.g, 1), true);
    assert.equal(O.dropInfo(w.g, off(100000), 150000)[0].ask, false);
    assert.equal(O.dropInfo(w.g, off(100000), 150000)[0].hl, 10);
    assert.equal(O.dropInfo(w.g, off(100000), 160000)[0].ask, true);
  }

  /* 由電腦接管，之後本人回來可收回 */
  const b = okr(O.act(room, 'u1', { t: 'decide', seat: 1, choice: 'bot' }, 130000, off(100000)));
  assert.equal(b.g.seats[1].ctl, 'b'); assert.equal(b.g.seats[1].lv, 'mid');
  assert.equal(O.dropInfo(b.g, off(100000), 200000).length, 0);
  fail(O.act(b, 'u2', { t: 'draw', v: b.g.v }, 200000, on('u1', 'u2', 'u3')), 'NOT_YOUR_TURN');
  const back = okr(O.act(b, 'u2', { t: 'reclaim' }, 200000, on('u1', 'u2', 'u3')));
  assert.equal(back.g.seats[1].ctl, 'h');
  okr(O.act(back, 'u2', { t: 'draw', v: back.g.v }, 200000, on('u1', 'u2', 'u3')));

  /* 移除玩家：手牌洗回牌堆、輪到他就換下一位 */
  const rm = okr(O.act(room, 'u1', { t: 'decide', seat: 1, choice: 'remove' }, 130000, off(100000)));
  assert.equal(rm.g.seats[1].out, true); assert.equal(rm.g.hands[1].length, 0); assert.equal(rm.g.turn, 2);
  conserved(rm.g);
  fail(O.act(rm, 'u2', { t: 'reclaim' }, 1, on('u2')), 'BAD_ARG');
  /* 被移出的人不能再加入這局 */
  fail(O.joinRoom(rm, { uid: 'u2', name: 'x', now: 1 }), 'REMOVED');
  assert.equal(rm.mem.u2, undefined);

  /* 結束對局 */
  const end = okr(O.act(room, 'u1', { t: 'decide', seat: 1, choice: 'end' }, 130000, off(100000)));
  assert.equal(end.g.status, 'finished'); assert.equal(end.g.winner, null); assert.equal(end.g.res.why, 'abort');
});

test('擱置等玩家回來：不凍結全桌、輪到他才停且不倒數；回來從完整時間起算；可反覆擱置', () => {
  let room = lobby(['u1', 'u2', 'u3'], { fill: false, tl: 60 });
  room = okr(start(room, 'u1', { seed: 11, now: 0, pres: on('u1', 'u2', 'u3') }));
  room.g.turn = 0; room.g.ts = 100000; room.g.dl = 160000; room = trip(room);
  const off = (t) => ({ ...on('u1', 'u3'), u2: { on: false, t } }), P = off(100000);
  /* u2（座位 1）還沒輪到就被擱置：別人的回合照常倒數、照常進行 */
  let r = okr(O.act(room, 'u1', { t: 'decide', seat: 1, choice: 'hold' }, 130000, P));
  r = trip(r);
  assert.equal(O.held(r.g, 1), true); assert.equal(r.g.turn, 0); assert.equal(r.g.dl, 160000);
  r = trip(okr(O.act(r, 'u1', { t: 'draw', v: r.g.v }, 131000, P)));
  assert.equal(r.g.turn, 1); assert.equal(r.g.dl, 0, '輪到擱置中的人：不倒數');
  fail(O.act(r, 'u3', { t: 'timeout', v: r.g.v }, 1e7, P), 'NOT_YET');            /* 不會被逾時抽牌 */
  /* 30 秒到再提醒；房主可再擱置 30 秒（循環不限次） */
  assert.equal(O.dropInfo(r.g, P, 159999)[0].ask, false);
  assert.equal(O.dropInfo(r.g, P, 160000)[0].ask, true);
  r = trip(okr(O.act(r, 'u1', { t: 'decide', seat: 1, choice: 'hold' }, 170000, P)));
  assert.equal(O.dropInfo(r.g, P, 190000)[0].ask, false); assert.equal(O.dropInfo(r.g, P, 200000)[0].ask, true);
  assert.equal(r.g.dl, 0);
  /* 回來：別人不能在他離線時代為取消；本人取消擱置後從完整 60 秒起算 */
  fail(O.act(r, 'u3', { t: 'unhold', seat: 1 }, 205000, P), 'NOT_OFFLINE');
  const back = trip(okr(O.act(r, 'u2', { t: 'unhold' }, 205000, on('u1', 'u2', 'u3'))));
  assert.equal(O.held(back.g, 1), false); assert.equal(back.g.dl, 265000); assert.equal(back.g.v, r.g.v, '取消擱置不改版本號（不讓他的草稿過期）');
  fail(O.act(back, 'u2', { t: 'unhold' }, 205000, on('u1', 'u2', 'u3')), 'BAD_ARG');
  /* 他在線時，房內其他真人可以代送取消擱置 */
  const back2 = okr(O.act(r, 'u3', { t: 'unhold', seat: 1 }, 205000, on('u1', 'u2', 'u3')));
  assert.equal(back2.g.dl, 265000);
  /* 本人直接出牌／抽牌：擱置也自動取消 */
  const drew = okr(O.act(r, 'u2', { t: 'draw', v: r.g.v }, 205000, on('u1', 'u2', 'u3')));
  assert.equal(O.held(drew.g, 1), false); assert.equal(drew.g.turn, 2); assert.equal(drew.g.dl, 265000);
  /* 擱置中轉電腦：取消擱置、回合重新倒數讓電腦接手 */
  const bot = okr(O.act(r, 'u1', { t: 'decide', seat: 1, choice: 'bot' }, 205000, P));
  assert.equal(O.held(bot.g, 1), false); assert.equal(bot.g.seats[1].ctl, 'b'); assert.equal(bot.g.dl, 265000);
  /* 擱置中移除：換下一位、正常倒數 */
  const rm = okr(O.act(r, 'u1', { t: 'decide', seat: 1, choice: 'remove' }, 205000, P));
  assert.equal(O.held(rm.g, 1), false); assert.equal(rm.g.turn, 2); assert.equal(rm.g.dl, 265000);
  /* 擱置時正輪到他：計時立刻停住 */
  let t2 = trip(okr(O.act(room, 'u1', { t: 'draw', v: room.g.v }, 101000, P)));
  assert.equal(t2.g.turn, 1); assert.equal(t2.g.dl, 161000);
  t2 = okr(O.act(t2, 'u1', { t: 'decide', seat: 1, choice: 'hold' }, 135000, P));
  assert.equal(t2.g.dl, 0);
  /* 無限時房間：回來也不倒數 */
  let nl = lobby(['u1', 'u2'], { fill: false, tl: 0 });
  nl = okr(start(nl, 'u1', { seed: 3, now: 0, pres: on('u1', 'u2') }));
  nl.g.turn = 1; nl = trip(nl);
  const Q = { u1: { on: true, t: 0 }, u2: { on: false, t: 0 } };
  nl = trip(okr(O.act(nl, 'u1', { t: 'decide', seat: 1, choice: 'hold' }, 40000, Q)));
  assert.equal(okr(O.act(nl, 'u2', { t: 'unhold' }, 50000, on('u1', 'u2'))).g.dl, 0);
  /* 擱置中房主離開：線上的人接任房主後，擱置狀態（在牌局資料裡）照樣在，新房主會收到提醒 */
  const hp = { u1: { on: false, t: 140000 }, u2: { on: false, t: 100000 }, u3: { on: true, t: 0 } };
  const nh = okr(O.act(r, 'u3', { t: 'claimHost' }, 175000, hp));
  assert.equal(nh.host, 'u3'); assert.equal(O.held(nh.g, 1), true);
  okr(O.act(nh, 'u3', { t: 'decide', seat: 1, choice: 'hold' }, 205000, hp));
});

test('移除到剩一人：剩下的人獲勝；回房間時被移出的人不帶回', () => {
  let room = lobby(['u1', 'u2'], { fill: false });
  room = okr(start(room, 'u1', { seed: 2, now: 0, pres: on('u1', 'u2') }));
  const P = { u1: { on: true, t: 0 }, u2: { on: false, t: 0 } };
  const r = okr(O.act(room, 'u1', { t: 'decide', seat: 1, choice: 'remove' }, 40000, P));
  assert.equal(r.g.status, 'finished'); assert.equal(r.g.winner, 0); assert.equal(r.g.res.why, 'forfeit');
  conserved(r.g);
  assert.equal(r.g.res.deltas[1], 0);                                        /* 被移出的人不扣分 */
  fail(O.act(r, 'u2', { t: 'next' }, 1, P), 'NOT_HOST');
  const lb = okr(O.act(r, 'u1', { t: 'next' }, 1, P));
  assert.equal(lb.st, 'lobby'); assert.equal(lb.g, null); assert.deepEqual(O.members(lb), ['u1']);
});

test('房主斷線滿 30 秒：線上玩家可接任房主（只為了有人能做決定）', () => {
  let room = lobby(['u1', 'u2'], { fill: false });
  room = okr(start(room, 'u1', { seed: 2, now: 0, pres: on('u1', 'u2') }));
  const P = { u1: { on: false, t: 1000 }, u2: { on: true, t: 0 } };
  fail(O.act(room, 'u2', { t: 'claimHost' }, 20000, P), 'NOT_OFFLINE');
  const r = okr(O.act(room, 'u2', { t: 'claimHost' }, 31000, P));
  assert.equal(r.host, 'u2');
  fail(O.act(room, 'u9', { t: 'claimHost' }, 31000, { ...P, u9: { on: true } }), 'NOT_IN_ROOM');
  /* 大廳也適用 */
  const lb = lobby(['u1', 'u2']);
  assert.equal(okr(O.act(lb, 'u2', { t: 'claimHost' }, 31000, P)).host, 'u2');
});

test('房主可直接結束對局；離開大廳時房主轉移、最後一人離開刪房', () => {
  let room = lobby(['u1', 'u2', 'u3']);
  let r = okr(O.leaveRoom(room, 'u1', 5));
  assert.equal(r.host, 'u2');
  r = okr(O.leaveRoom(r, 'u2', 5)); r = O.leaveRoom(r, 'u3', 5);
  assert.equal(r.ok, true); assert.equal(r.room, null);
  fail(O.kick(room, 'u2', 'u3', 1), 'NOT_HOST');
  assert.deepEqual(O.members(okr(O.kick(room, 'u1', 'u3', 1))), ['u1', 'u2']);
  room = okr(start(room, 'u1', { seed: 1, now: 0, pres: on('u1', 'u2', 'u3') }));
  fail(O.leaveRoom(room, 'u2', 1), 'NOT_LOBBY');
  fail(O.act(room, 'u2', { t: 'abort' }, 1, {}), 'NOT_HOST');
  const a = okr(O.act(room, 'u1', { t: 'abort' }, 1, {}));
  assert.equal(a.g.res.why, 'abort');
  fail(O.act(a, 'u1', { t: 'draw', v: a.g.v }, 1, {}), 'GAME_OVER');
});

test('連線對局不記排行榜（排行榜只有單人模式，比照鳩特花牌）', () => {
  for (const k of ['rankRows', 'rankKey', 'applyRank', 'sortRank', 'winRate']) assert.equal(O[k], undefined, k);
});

test('Firebase 往返：亂資料不當成房間、空手牌與空桌面正常還原', () => {
  assert.equal(O.normRoom(null), null);
  assert.equal(O.normRoom({ foo: 1 }), null);
  assert.equal(O.normRoom('x'), null);
  let room = lobby(['u1'], { fill: true, bots: 1 });
  room = okr(start(room, 'u1', { seed: 1, now: 0, pres: on('u1') }));
  room.g.hands[1] = []; room.g.table = [];
  const back = trip(room);
  assert.deepEqual(back.g.hands[1], []); assert.deepEqual(back.g.table, []);
  assert.equal(back.g.winner, null);
  const bad = trip({ ...room, g: { ...room.g, seats: [] } });
  assert.equal(bad.st, 'lobby');                                              /* 壞掉的牌局不會讓畫面當掉 */
});

test('對局結束時間記在牌局裡（經過 Firebase 往返還在）', () => {
  let room = lobby(['u1', 'u2'], { fill: false });
  room = okr(start(room, 'u1', { seed: 4, now: 0, pres: on('u1', 'u2') }));
  const end = Date.parse('2026-12-31T23:59:59+08:00');
  const done = okr(O.act(room, 'u1', { t: 'abort' }, end, on('u1', 'u2')));
  assert.equal(done.g.end, end);
  assert.equal(trip(done).g.end, end);                                      /* 經過 Firebase 往返還在 */
  /* 有人出完牌獲勝：也記下結束時間 */
  const r2 = duel({ ice: 0 }, { hand0: [T(R, 10), T(R, 11), T(R, 12)] });
  const win = okr(O.act(r2, 'u1', { t: 'play', v: 0, table: [[T(R, 10), T(R, 11), T(R, 12)]], hand: [] }, 777, on('u1', 'u2')));
  assert.equal(win.g.status, 'finished'); assert.equal(win.g.end, 777);
});


/* ───────── 一場多局（一／三／五局） ───────── */
/** 讓目前輪到的座位一手出完獲勝（電腦座位由房主代送），回傳結束後的房間 */
function winRound(room, now = 5) {
  const g = room.g, s = g.turn, win = [T(R, 10), T(R, 11), T(R, 12)];
  setHand(g, s, win);
  const st = g.seats[s], P = on(...g.seats.filter((x) => x.k === 'h').map((x) => x.uid));
  const a = st.ctl === 'b' ? { t: 'bot', v: g.v, mv: { action: 'play', table: [...g.table, win], hand: [] } } : { t: 'play', v: g.v, table: [...g.table, win], hand: [] };
  return okr(O.act(room, st.ctl === 'b' ? room.host : st.uid, a, now, P));
}
const sum = (a) => a.reduce((x, y) => x + y, 0);

test('局數設定：一／三／五局（預設一局），房主才能改、改了取消準備；開局帶進這一場', () => {
  assert.deepEqual(O.ROUND_OPTS, [1, 3, 5]);
  let room = lobby(['u1', 'u2'], { fill: false });
  assert.equal(room.cfg.rds, 1);
  room = readyAll(room);
  fail(O.setCfg(room, 'u2', { rds: 3 }, 1), 'NOT_HOST');
  fail(O.setCfg(room, 'u1', { rds: 2 }, 1), 'BAD_ARG');
  fail(O.setCfg(room, 'u1', { rds: '3' }, 1), 'BAD_ARG');
  room = okr(O.setCfg(room, 'u1', { rds: 5 }, 1));
  assert.equal(room.cfg.rds, 5); assert.equal(room.mem.u2.rd, false);
  assert.equal(O.normCfg({ rds: 7 }).rds, 1);                                /* 亂資料回預設 */
  room = okr(start(room, 'u1', { seed: 9, now: 0, pres: on('u1', 'u2') }));
  assert.deepEqual({ rds: room.m.rds, rd: room.m.rd, hist: room.m.hist, end: room.m.end }, { rds: 5, rd: 1, hist: [], end: false });
  assert.equal(room.g.turn, room.m.f0);                                    /* 第 1 局先手＝隨機抽到的 f0 */
  fail(O.setCfg(room, 'u1', { rds: 1 }, 1), 'NOT_LOBBY');                  /* 對局中不能改局數 */
});

test('三局賽：每局零和計分累計、先手每局輪替、房主推進下一局、最後一局結算整場', () => {
  let room = lobby(['u1', 'u2', 'u3'], { fill: true, bots: 1, ice: 0, rds: 3 });
  room = okr(start(room, 'u1', { seed: 21, now: 0, pres: on('u1', 'u2', 'u3') }));
  const n = room.g.seats.length, P = on('u1', 'u2', 'u3');
  assert.equal(n, 4);
  const firsts = [room.g.turn], gids = [room.g.gid];
  for (let rd = 1; rd <= 3; rd++) {
    conserved(room.g);
    room = winRound(room, 100 * rd);
    assert.equal(room.g.status, 'finished');
    assert.equal(room.m.hist.length, rd);                                  /* 一局結束就記分 */
    assert.equal(sum(room.m.hist[rd - 1]), 0, '每局零和');
    assert.deepEqual(room.m.hist[rd - 1], room.g.res.deltas);
    if (rd < 3) {
      assert.equal(O.matchDone(room), false);
      fail(O.act(room, 'u2', { t: 'round', gid: room.g.gid }, 100 * rd + 1, P), 'NOT_HOST');   /* 房主還在、還沒過 20 秒 */
      fail(O.act(room, 'u1', { t: 'round', gid: room.g.gid - 1 }, 100 * rd + 1, P), 'STALE');
      fail(O.act(room, 'u1', { t: 'draw', v: room.g.v }, 1, P), 'GAME_OVER');
      const before = room.m.hist.map((d) => d.slice());
      room = okr(O.act(room, 'u1', { t: 'round', gid: room.g.gid }, 100 * rd + 2, P));
      assert.equal(room.m.rd, rd + 1); assert.equal(room.g.status, 'playing');
      assert.deepEqual(room.m.hist, before);                               /* 開下一局不會重複記分 */
      assert.equal(room.g.v, 0); assert.deepEqual(room.g.table, []);
      assert.ok(room.g.hands.every((h) => h.length === 14));
      firsts.push(room.g.turn); gids.push(room.g.gid);
      assert.equal(room.g.ts, 100 * rd + 2);
    }
  }
  assert.deepEqual(firsts, [0, 1, 2].map((k) => (room.m.f0 + k) % n), '先手依序輪替');
  assert.equal(new Set(gids).size, 3);
  assert.equal(O.matchDone(room), true);
  const tot = O.matchTotals(room.m, n);
  assert.equal(sum(tot), 0, '整場累計也是零和');
  assert.deepEqual(tot, [0, 1, 2, 3].map((i) => room.m.hist.reduce((a, d) => a + d[i], 0)));
  fail(O.act(room, 'u1', { t: 'round', gid: room.g.gid }, 999, P), 'MATCH_OVER');
  const back = okr(O.act(room, 'u1', { t: 'next' }, 1000, P));             /* 回房間再開新場 */
  assert.equal(back.st, 'lobby'); assert.equal(back.m, null); assert.equal(back.cfg.rds, 3);
  const again = okr(start(back, 'u1', { seed: 22, now: 2000, pres: P }));
  assert.equal(again.m.rd, 1); assert.deepEqual(again.m.hist, []);
});

test('一局賽：結束即整場結束（沿用原本回房間流程）；五局先手輪替繞回第一位', () => {
  let room = okr(start(lobby(['u1', 'u2'], { fill: false, ice: 0 }), 'u1', { seed: 5, now: 0, pres: on('u1', 'u2') }));
  room = winRound(room);
  assert.equal(room.m.rds, 1); assert.equal(O.matchDone(room), true);
  fail(O.act(room, 'u1', { t: 'round', gid: room.g.gid }, 9, on('u1', 'u2')), 'MATCH_OVER');
  /* 2 人五局：先手 f0, f0+1, f0, f0+1, f0 */
  assert.deepEqual([1, 2, 3, 4, 5].map((rd) => O.firstSeat([{}, {}], 1, rd)), [1, 0, 1, 0, 1]);
  assert.deepEqual([1, 2, 3].map((rd) => O.firstSeat([{}, { out: true }, {}], 0, rd)), [0, 2, 2]);   /* 輪到被移出的座位就往下找 */
  let r5 = okr(start(lobby(['u1', 'u2'], { fill: false, ice: 0, rds: 5 }), 'u1', { seed: 6, now: 0, pres: on('u1', 'u2') }));
  const firsts = [];
  for (let rd = 1; rd <= 5; rd++) {
    firsts.push(r5.g.turn); r5 = winRound(r5);
    if (rd < 5) r5 = okr(O.act(r5, 'u1', { t: 'round', gid: r5.g.gid }, 10 + rd, on('u1', 'u2')));
  }
  assert.deepEqual(firsts, [0, 1, 0, 1, 0].map((k) => (r5.m.f0 + k) % 2));
  assert.equal(r5.m.hist.length, 5); assert.equal(O.matchDone(r5), true);
});

test('局間不卡死：房主 20 秒沒按下一局，線上的座位玩家可代按（同一局只開一次）', () => {
  let room = okr(start(lobby(['u1', 'u2', 'u3'], { fill: false, ice: 0, rds: 3 }), 'u1', { seed: 8, now: 0, pres: on('u1', 'u2', 'u3') }));
  room = winRound(room, 1000);
  const end = room.g.end, P = on('u1', 'u2', 'u3');
  fail(O.act(room, 'u2', { t: 'round', gid: room.g.gid }, end + O.LIMITS.roundBackupMs - 1, P), 'NOT_HOST');
  fail(O.act(room, 'u2', { t: 'round', gid: room.g.gid }, end + O.LIMITS.roundBackupMs, { ...P, u2: { on: false, t: 0 } }), 'NOT_HOST');  /* 自己離線不能代按 */
  fail(O.act(room, 'u9', { t: 'round', gid: room.g.gid }, end + O.LIMITS.roundBackupMs, P), 'NOT_HOST');
  fail(O.act(room, 'u2', { t: 'round', gid: room.g.gid, end: true }, end + O.LIMITS.roundBackupMs, P), 'NOT_HOST');   /* 提前結束只有房主能按 */
  const next = okr(O.act(room, 'u2', { t: 'round', gid: room.g.gid }, end + O.LIMITS.roundBackupMs, P));
  assert.equal(next.m.rd, 2);
  fail(O.act(next, 'u3', { t: 'round', gid: room.g.gid }, end + 1e5, P), 'NOT_YET');   /* 另一人同時按：新局進行中 */
});

test('提前結束整場／中途結束：以目前累計排名；房主斷線可由他人接任', () => {
  const P = on('u1', 'u2');
  let room = okr(start(lobby(['u1', 'u2'], { fill: false, ice: 0, rds: 5 }), 'u1', { seed: 11, now: 0, pres: P }));
  room = winRound(room);
  const ended = okr(O.act(room, 'u1', { t: 'round', gid: room.g.gid, end: true }, 50, P));
  assert.equal(ended.m.end, true); assert.equal(ended.m.rd, 1); assert.equal(O.matchDone(ended), true);
  assert.equal(ended.m.hist.length, 1); assert.equal(ended.g.status, 'finished');
  fail(O.act(ended, 'u1', { t: 'round', gid: ended.g.gid }, 51, P), 'MATCH_OVER');
  /* 第 2 局中房主按「結束對局」：整場結束，第 2 局記 0 分 */
  room = okr(O.act(room, 'u1', { t: 'round', gid: room.g.gid }, 60, P));
  const ab = okr(O.act(room, 'u1', { t: 'abort' }, 70, P));
  assert.equal(ab.m.end, true); assert.equal(ab.m.hist.length, 2); assert.deepEqual(ab.m.hist[1], [0, 0]);
  assert.equal(O.matchDone(ab), true);
  /* 房主斷線 30 秒：線上的人接任房主再推進 */
  const fin = winRound(room, 80);
  const off = { u1: { on: false, t: 80 }, u2: { on: true, t: 0 } };
  const claimed = okr(O.act(fin, 'u2', { t: 'claimHost' }, 80 + O.LIMITS.dropMs, off));
  assert.equal(claimed.host, 'u2');
  const r3 = okr(O.act(claimed, 'u2', { t: 'round', gid: claimed.g.gid }, 80 + O.LIMITS.dropMs, off));
  assert.equal(r3.m.rd, 3);
});

test('中途有人離開／被移出：累計分保留、之後的局不發牌、剩一人整場結束', () => {
  const P = on('u1', 'u2', 'u3');
  let room = okr(start(lobby(['u1', 'u2', 'u3'], { fill: false, ice: 0, rds: 3 }), 'u1', { seed: 31, now: 0, pres: P }));
  room = winRound(room, 10);
  const r1 = room.m.hist[0].slice();
  /* 局間 u3 按「離開房間」 */
  fail(O.leaveRoom(okr(O.act(room, 'u1', { t: 'round', gid: room.g.gid }, 11, P)), 'u3', 12), 'NOT_LOBBY');   /* 對局進行中不能直接離開（沿用） */
  room = okr(O.leaveRoom(room, 'u3', 12));
  assert.ok(!room.mem.u3);
  room = okr(O.act(room, 'u1', { t: 'round', gid: room.g.gid }, 13, P));
  const s3 = room.g.seats.findIndex((s) => s.uid === 'u3');
  assert.equal(room.g.seats[s3].out, true); assert.deepEqual(room.g.hands[s3], []);
  conserved(room.g);
  assert.notEqual(room.g.turn, s3);
  room = winRound(room, 20);
  assert.equal(room.m.hist[1][s3], 0);                                     /* 已離開的座位之後的局 0 分，之前的分數保留 */
  assert.equal(O.matchTotals(room.m, 3)[s3], r1[s3]);
  /* 第 3 局中 u2 斷線 30 秒被房主移出：剩一人 → 這局由房主獲勝，整場結束 */
  room = okr(O.act(room, 'u1', { t: 'round', gid: room.g.gid }, 21, P));
  const s2 = room.g.seats.findIndex((s) => s.uid === 'u2');
  const off = { u1: { on: true, t: 0 }, u2: { on: false, t: 21 } };
  const rm = okr(O.act(room, 'u1', { t: 'decide', seat: s2, choice: 'remove' }, 21 + O.LIMITS.dropMs, off));
  assert.equal(rm.g.status, 'finished'); assert.equal(rm.g.res.why, 'forfeit');
  assert.equal(rm.m.hist.length, 3); assert.equal(O.matchDone(rm), true);
  /* 局間剩不到 2 人：按下一局直接結束整場（不會卡在等下一局） */
  let duo = okr(start(lobby(['u1', 'u2'], { fill: false, ice: 0, rds: 3 }), 'u1', { seed: 41, now: 0, pres: on('u1', 'u2') }));
  duo = winRound(duo);
  duo = okr(O.leaveRoom(duo, 'u2', 6));
  const solo = okr(O.act(duo, 'u1', { t: 'round', gid: duo.g.gid }, 7, on('u1')));
  assert.equal(solo.m.end, true); assert.equal(O.matchDone(solo), true); assert.equal(solo.m.rd, 1);
});

test('多局賽資料經過 Firebase 往返（陣列變物件、0 分欄位）仍正確；舊房間資料沒有 m 當一局賽', () => {
  let room = okr(start(lobby(['u1', 'u2'], { fill: true, bots: 2, ice: 0, rds: 3 }), 'u1', { seed: 51, now: 0, pres: on('u1', 'u2') }));
  room = winRound(room);
  const t1 = trip(trip(room));
  assert.deepEqual(t1.m, room.m);
  const legacy = trip({ ...room, m: undefined });
  assert.deepEqual(legacy.m, { rds: 1, rd: 1, f0: 0, hist: [], end: false });
  assert.equal(O.matchDone(legacy), true);
  const junk = O.normMatch({ rds: 3, rd: 9, f0: 7, hist: { 0: { 1: 5 } } }, 4);
  assert.equal(junk.rd, 3); assert.equal(junk.f0, 3); assert.deepEqual(junk.hist, [[0, 5, 0, 0]]);
});

test('表情同步：進房先記時間不重播、只播新的、自己不重播、過期與格式不對的忽略、各人分開算', () => {
  const T = 1e12, P = (o) => Object.fromEntries(Object.entries(o).map(([u, em]) => [u, { on: true, t: T, ...(em ? { em } : {}) }]));
  let r = O.newReactions(P({ me: { e: '👍', t: T }, a: { e: '👍', t: T }, b: null }), null, 'me', T + 100);
  assert.deepEqual(r, { seen: { a: T }, show: [] });                       /* 重新整理／中途加入：不重播 */
  r = O.newReactions(P({ me: { e: '😂', t: T + 200 }, a: { e: '👍', t: T }, b: { e: '🔥', t: T + 300 } }), r.seen, 'me', T + 400);
  assert.deepEqual(r.show, [{ uid: 'b', e: '🔥' }]);                       /* 自己的、看過的都不播 */
  r = O.newReactions(P({ a: { e: '🦔', t: T + 500 }, b: { e: '🔥', t: T + 300 } }), r.seen, 'me', T + 600);
  assert.deepEqual(r.show, [{ uid: 'a', e: '🦔' }]);
  r = O.newReactions(P({ a: { e: '😡', t: T + 1000 } }), r.seen, 'me', T + 1000 + O.LIMITS.emojiFreshMs + 1);
  assert.deepEqual(r.show, []); assert.equal(r.seen.a, T + 1000);           /* 斷線回來才看到的舊表情 */
  r = O.newReactions(P({ a: { e: '😡', t: T + 9e9 }, b: { e: '😡', t: 'x' }, c: 'bad' }), r.seen, 'me', T + 7000);
  assert.deepEqual(r.show, []); assert.equal(r.seen.a, T + 1000);           /* 未來時間不會卡住之後的表情 */
  assert.deepEqual(O.newReactions(null, null, 'me', T), { seen: {}, show: [] });
});

console.log(`Rummikub online checks passed (${tests} tests)`);
