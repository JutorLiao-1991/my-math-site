/* 鳩特拉密「特鳩模式」規則引擎測試：八張卡、限制、防集火、鳩牌計分、電腦用卡與不偷看手牌、整局模擬。執行：node tests/test_rummikub_tejiu.cjs */
const assert = require('node:assert/strict');
const C = require('../games/rummikub_core.js'), T = require('../games/rummikub_tejiu.js');
const stats = { games: 0, cards: {}, picks: 0, turns: 0, stale: 0, plays: 0 };
let count = 0;
const test = (name, fn) => { fn(); count++; console.log('ok ' + name); };
const G0 = (o = {}) => {
  const s = C.newGame({ players: o.players || 4, seed: o.seed || 7, iceBreakPoints: o.ice === undefined ? 30 : o.ice });
  if (o.hands) {                                             /* 指定手牌，其餘進牌池 */
    const used = new Set(o.hands.flat().concat((o.table || []).flat()));
    s.hands = o.hands.map((h) => h.slice()); s.table = (o.table || []).map((m) => m.slice()); s.pool = C.createDeck().filter((x) => !used.has(x)); s.players = o.hands.length; s.iceBroken = s.hands.map(() => true);
  }
  return T.init(s, o.seed || 7, { give: o.give || {}, draw: o.draw });
};
const all = (s) => [...s.pool, ...s.table.flat(), ...s.hands.flat()];
const conserve = (s) => { const a = all(s); assert.equal(new Set(a).size, a.length); assert.equal(a.length, 106 + s.tj.jn); };
const use = (s, a) => { const r = T.card(s, a); assert.ok(r.ok, r.code); conserve(r.state); return r.state; };
const tl = C.makeTileId;

test('八張卡、每張都有名稱、說明與卡圖檔', () => {
  assert.equal(T.IDS.length, 8);
  const fs = require('node:fs'), path = require('node:path');
  for (const c of [...T.IDS, 'back']) assert.ok(fs.existsSync(path.join(__dirname, '../games', T.imgOf(c))), c);
  for (const c of T.IDS) assert.ok(T.CARDS[c].name && T.CARDS[c].desc && T.FX_MS[c] > 0);
});
test('每 3 個自己的回合抽兩張選一張；選完才能行動；滿 3 張就不抽', () => {
  let s = G0(), offers = 0;
  for (let k = 0; k < 24; k++) {
    const p = s.turn;
    if (s.tj.offer) {
      offers++; assert.equal(s.tj.tc[p] % 3, 0); assert.equal(s.tj.offer.s, p); assert.notEqual(s.tj.offer.c[0], s.tj.offer.c[1]);
      assert.equal(T.play(s, { table: [], hand: [] }).code, 'TJ_PICK');
      const c = s.tj.offer.c[1]; s = T.pick(s, 1).state; assert.equal(s.tj.cards[p].at(-1), c); assert.equal(s.tj.cards[p].length, s.tj.tc[p] / 3);
    }
    s = T.draw(s); conserve(s);
  }
  assert.equal(offers, 8);                                   /* 6 輪：每人第 3、第 6 回合各抽一次 */
});
test('功能卡已滿 3 張：第 3 回合不抽', () => {
  let s = G0({ give: { 0: ['zhence', 'zhence', 'zhence'] } });
  for (let k = 0; k < 8; k++) s = T.draw(s);
  assert.equal(s.turn, 0); assert.equal(s.tj.tc[0], 3); assert.equal(s.tj.offer, null);
});
test('抽卡等機率：8 張卡出現次數接近', () => {
  const n = Object.fromEntries(T.IDS.map((c) => [c, 0])), N = 8000;
  for (let i = 0; i < N; i++) { const s = G0({ seed: i * 7919 + 1 }); s.tj.tc[0] = 2; T.begin(s, 0); s.tj.offer.c.forEach((c) => n[c]++); }
  for (const c of T.IDS) assert.ok(Math.abs(n[c] - N / 4) < N / 4 * 0.1, c + ' ' + n[c]);
});
test('用卡就結束回合：不出牌、不抽牌、卡片用掉、換下一位；沒有的卡不能用', () => {
  const s = G0({ give: { 0: ['zhence'] } }), r = use(s, { c: 'zhence' });
  assert.equal(r.turn, 1); assert.deepEqual(r.hands, s.hands); assert.deepEqual(r.table, s.table); assert.equal(r.pool.length, s.pool.length); assert.deepEqual(r.tj.cards[0], []);
  assert.equal(T.card(s, { c: 'tiaoguo', t: 1 }).code, 'TJ_NO_CARD');
});
test('換牌：選的牌回牌池、換來牌池隨機一張；牌池空了不能用', () => {
  const s = G0({ give: { 0: ['huanpai'] } }), x = s.hands[0][3], r = use(s, { c: 'huanpai', tile: x });
  assert.equal(r.hands[0].length, 14); assert.ok(!r.hands[0].includes(x)); assert.ok(r.pool.includes(x));
  assert.equal(r.hands[0].filter((id) => !s.hands[0].includes(id)).length, 1);
  assert.equal(T.card(s, { c: 'huanpai', tile: s.hands[1][0] }).code, 'TJ_BAD_TILE');
  const e = G0({ give: { 0: ['huanpai'] } }); e.pool = []; assert.equal(T.card(e, { c: 'huanpai', tile: x }).code, 'TJ_NO_POOL');
});
test('偵測：只回報兩張鬼牌的位置（玩家／牌池／桌面）', () => {
  const s = G0({ hands: [[1, 2], [104, 5], [6, 7]], give: { 0: ['zhence'] } });
  assert.deepEqual(use(s, { c: 'zhence' }).tj.intel[0], [1, -1]);
  const u = G0({ hands: [[1], [5], [6]], table: [[tl(0, 1), 104, tl(0, 3)].map((x, i) => (i === 1 ? 104 : x + 13))], give: { 0: ['zhence'] } });
  assert.equal(T.locate(u)[0], -2);
});
test('凍結：下回合不能拆桌重組也不能接桌上的牌，可以出自己手牌的組合或抽牌；過了就解除', () => {
  const run = [tl(1, 4), tl(1, 5), tl(1, 6)], mine = [tl(2, 1), tl(2, 2), tl(2, 3), tl(1, 7), tl(3, 9)];
  let s = G0({ hands: [[tl(0, 1), tl(0, 5)], mine, [tl(0, 9)], [tl(0, 11)]], table: [run], give: { 0: ['dongjie'], 1: ['zhence'] } });
  s = use(s, { c: 'dongjie', t: 1 }); assert.equal(s.turn, 1); assert.ok(s.tj.frz[1]);
  assert.equal(T.play(s, { table: [[...run, tl(1, 7)]], hand: mine.filter((x) => x !== tl(1, 7)) }).ok, false, '不能接桌上的牌');
  assert.equal(T.card(s, { c: 'zhence' }).code, 'TJ_FROZEN');
  const r = T.play(s, { table: [run, mine.slice(0, 3)], hand: mine.slice(3) });
  assert.ok(r.ok, '6 點的手牌組合也能出（已破冰不限點數）'); assert.equal(r.state.tj.frz[1], false);
  const d = T.draw(s); assert.equal(d.hands[1].length, 6); assert.equal(d.tj.frz[1], false);
  const n = G0({ give: { 0: ['dongjie'] } }), f = use(n, { c: 'dongjie', t: 1 });      /* 還沒破冰的人被凍結：30 點門檻照舊 */
  assert.equal(T.viewOf(f, 1).iceBreakPoints, 30);
});
test('跳過：對手的下一回合直接略過，而且不算他的抽卡回合', () => {
  const s = use(G0({ give: { 0: ['tiaoguo'] } }), { c: 'tiaoguo', t: 1 });
  assert.equal(s.turn, 2); assert.deepEqual(s.tj.sk, [1]); assert.equal(s.tj.skip[1], false); assert.equal(s.tj.tc[1], 0);
});
test('跳過非下家：輪到他時才略過', () => {
  let s = use(G0({ give: { 0: ['tiaoguo'] } }), { c: 'tiaoguo', t: 2 });
  assert.equal(s.turn, 1); s = T.draw(s); assert.equal(s.turn, 3); assert.deepEqual(s.tj.sk, [2]);
});
test('迴轉：順序反轉；兩人局等於再行動一次', () => {
  let s = use(G0({ give: { 0: ['huizhuan'] } }), { c: 'huizhuan' });
  assert.equal(s.turn, 3); s = T.draw(s); assert.equal(s.turn, 2);
  const two = use(G0({ players: 2, give: { 0: ['huizhuan'] } }), { c: 'huizhuan' });
  assert.equal(two.turn, 0); assert.equal(two.tj.tc[0], 2); assert.equal(T.draw(two).turn, 1);
});
test('交換：自己選的一張換對方隨機一張，兩邊張數不變', () => {
  const s = G0({ give: { 0: ['jiaohuan'] } }), x = s.hands[0][0], r = use(s, { c: 'jiaohuan', tile: x, t: 2 });
  assert.ok(r.hands[2].includes(x)); assert.equal(r.hands[2].length, 14); assert.equal(r.hands[0].length, 14);
  assert.equal(r.hands[0].filter((id) => s.hands[2].includes(id)).length, 1);
});
test('連抽：對手抽兩張；牌池剩一張就抽一張，空了不能用', () => {
  const s = G0({ give: { 0: ['lianchou'] } }); assert.equal(use(s, { c: 'lianchou', t: 3 }).hands[3].length, 16);
  const one = JSON.parse(JSON.stringify(s)); one.table = [one.pool.splice(1)]; assert.equal(T.card(one, { c: 'lianchou', t: 3 }).state.hands[3].length, 15);
  one.pool = []; assert.equal(T.card(one, { c: 'lianchou', t: 3 }).code, 'TJ_NO_POOL');
});
test('召喚鳩牌：多一張萬用牌，用法同鬼牌，留在手上扣 50（鬼牌 30）', () => {
  const s = use(G0({ give: { 0: ['zhaohuan'] } }), { c: 'zhaohuan' }), j = s.hands[0].find(C.isJiu);
  assert.equal(j, 106); assert.equal(s.hands[0].length, 15);
  assert.equal(C.handPoints([j]), 50); assert.equal(C.handPoints([104]), 30); assert.deepEqual(C.scoreRound([[], [j, 104, tl(0, 5)]], 0), [85, -85]);
  assert.ok(C.isValidMeld([tl(1, 4), j, tl(1, 6)])); assert.ok(C.isValidMeld([tl(1, 9), tl(2, 9), j]));
  const v = { table: [], hand: [tl(1, 10), j, tl(1, 12)], iceBroken: false };
  assert.ok(C.validateTurn(v, { table: [v.hand], hand: [] }).ok, '破冰時算它代替的點數');
  assert.equal(C.aiChooseMove(v, 'easy').action, 'play');
});
test('防集火：同一人一輪最多被指定一次（不同人、不同卡都算），一輪後才能再指定', () => {
  const give = { 0: ['lianchou', 'tiaoguo'], 1: ['jiaohuan', 'zhence'], 2: ['dongjie'] };
  let s = use(G0({ give }), { c: 'lianchou', t: 3 });
  for (const c of ['jiaohuan']) assert.equal(T.card(s, { c, tile: s.hands[1][0], t: 3 }).code, 'TJ_BAD_TARGET');
  s = use(s, { c: 'jiaohuan', tile: s.hands[1][0], t: 0 });
  assert.deepEqual(T.targets(s, 2, 'dongjie'), [1]);          /* 0、3 都被指定過，自己不能選 */
  s = T.draw(T.draw(s)); assert.equal(s.turn, 0);
  assert.ok(T.targets(s, 0, 'tiaoguo').includes(3), '一輪過後可以再指定');
  s = use(s, { c: 'tiaoguo', t: 3 }); assert.ok(T.immune(s, 3));
});
test('防集火：任何連續一輪的回合裡，同一人不會被命中兩次（隨機對局）；凍結、跳過沒生效完也不能再指定', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const hits = []; sim(seed, 2 + (seed % 3), (before, a) => { if (T.CARDS[a.c].target) hits.push([a.t, before.tj.n]); assert.ok(!before.tj.frz[a.t] && !before.tj.skip[a.t]); });
    for (let i = 0; i < hits.length; i++) for (let j = i + 1; j < hits.length; j++) if (hits[i][0] === hits[j][0]) assert.ok(hits[j][1] - hits[i][1] >= 2 + (seed % 3));
  }
});
/** 四家電腦打一整局；onCard(用卡前的牌局, 動作) */
function sim(seed, players = 4, onCard = () => {}) {
  let s = T.init(C.newGame({ players, seed }), seed), k = 0; const rng = C.mulberry32(seed ^ 99);
  while (s.status === 'playing') {
    assert.ok(++k < 3000, '收不了尾 seed=' + seed);
    if (s.tj.offer) { s = T.pick(s, T.aiPick(T.pub(s, s.turn), rng)).state; stats.picks++; }
    const v = T.viewOf(s, s.turn), mv = C.aiChooseMove(v, 'normal'), a = T.aiCard(T.pub(s, s.turn), mv, rng);
    if (a) { const r = T.card(s, a); assert.ok(r.ok, JSON.stringify(a) + r.code); onCard(s, a); stats.cards[a.c] = (stats.cards[a.c] || 0) + 1; s = r.state; }
    else if (mv.action === 'play') { const r = T.play(s, mv); assert.ok(r.ok, r.code); s = r.state; stats.plays++; } else s = T.draw(s);
    conserve(s); assert.ok(s.tj.cards.every((c) => c.length <= 3));
  }
  stats.games++; stats.turns += k; if (s.stalemate) stats.stale++;
  assert.equal(C.scoreRound(s.hands, s.winner).reduce((x, y) => x + y, 0), 0);
  return s;
}
test('電腦整局模擬：一定收尾、牌數守恆、手牌上限 3、八張卡都有人用', () => {
  for (let seed = 100; seed < 160; seed++) sim(seed, 2 + (seed % 3));
  for (const c of T.IDS) assert.ok(stats.cards[c] > 0, c);
  console.log('   ' + JSON.stringify(stats));
});
test('電腦不偷看：把別人的手牌和牌池整個洗過，抽卡與用卡決定都不變', () => {
  const rngOf = (k) => C.mulberry32(k);
  for (let seed = 1; seed <= 200; seed++) {
    const s = G0({ seed, give: { 0: [T.IDS[seed % 8], T.IDS[(seed * 3 + 1) % 8]] } });
    s.hands[1 + (seed % 3)].splice(0, 5 + (seed % 8));        /* 有人快出完 */
    const h = JSON.parse(JSON.stringify(s)), bag = C.shuffle([...h.pool, ...h.hands[1], ...h.hands[2], ...h.hands[3]], rngOf(seed));
    for (const i of [1, 2, 3]) h.hands[i] = bag.splice(0, h.hands[i].length); h.pool = bag;
    const mv = C.aiChooseMove(T.viewOf(s, 0), 'normal');
    assert.deepEqual(T.pub(h, 0), T.pub(s, 0)); assert.deepEqual(T.aiCard(T.pub(h, 0), mv, rngOf(5)), T.aiCard(T.pub(s, 0), mv, rngOf(5)));
  }
  const v = T.pub(G0(), 0); assert.ok(!('hands' in v) && typeof v.pool === 'number' && v.counts.every(Number.isInteger));
});
test('電腦用偵測查到鬼牌後，交換會指定拿著鬼牌的人', () => {
  let s = G0({ hands: [[1, 20, 40, 60, 80, 90, 11, 31], [2, 22, 42, 62, 82], [104, 23, 43, 63, 83, 93], [3, 33]], give: { 0: ['jiaohuan', 'zhence'] } });
  assert.equal(T.aiCard(T.pub(s, 0), { action: 'draw' }, () => 0.5).t, 3);              /* 不知道鬼牌在哪：找手牌最少的 */
  s.tj.intel[0] = T.locate(s); assert.equal(T.aiCard(T.pub(s, 0), { action: 'draw' }, () => 0.5).t, 2);
});
test('電腦能出完就出完，不會為了用卡錯過勝利', () => {
  const s = G0({ hands: [[tl(0, 1), tl(0, 2), tl(0, 3)], [5], [6], [7]], give: { 0: ['tiaoguo'] } });
  assert.equal(T.aiCard(T.pub(s, 0), C.aiChooseMove(T.viewOf(s, 0), 'normal'), () => 0.9), null);
});
test('資料整理：Firebase 往返（空陣列消失、陣列變物件）後不變；轉視角正確', () => {
  const s = G0({ give: { 1: ['zhence'], 2: ['dongjie', 'tiaoguo'] } }); s.tj.offer = { s: 1, c: ['huanpai', 'zhence'] }; s.tj.skip[3] = true; s.tj.intel[1] = [2, -1];
  const fb = (x) => { if (Array.isArray(x)) { if (!x.length) return undefined; const o = {}; x.forEach((v, i) => { const y = fb(v); if (y !== undefined && y !== null) o[i] = y; }); return o; } if (x && typeof x === 'object') { const o = {}; for (const k in x) { const y = fb(x[k]); if (y !== undefined && y !== null) o[k] = y; } return o; } return x; };
  assert.deepEqual(T.norm(fb(s.tj), 4), s.tj); assert.equal(T.norm(null, 4), null);
  const r = T.rotate(s.tj, 1); assert.deepEqual(r.cards[0], ['zhence']); assert.equal(r.offer.s, 0); assert.equal(r.skip[2], true); assert.deepEqual(r.intel[0], [1, -1]);
});
/* ───────── 連線房狀態機（rummikub_online_core.js） ───────── */
const O = require('../games/rummikub_online_core.js');
/* 每一步都經過 Firebase 會做的事：空陣列、null 消失，陣列變物件 */
const wire = (x) => { if (Array.isArray(x)) { const o = {}; x.forEach((v, i) => { const y = wire(v); if (y !== undefined) o[i] = y; }); return Object.keys(o).length ? o : undefined; } if (x && typeof x === 'object') { const o = {}; for (const k in x) { const y = wire(x[k]); if (y !== undefined) o[k] = y; } return Object.keys(o).length ? o : undefined; } return x === null ? undefined : x; };
const rt = (r) => O.normRoom(wire(O.toDb(r)));
const on = { on: true, t: 0 }, PRES = { ua: on, ub: on, uc: on };
function room(cfg = {}, who = ['ua', 'ub']) {
  let r = null; const go = (x) => { assert.ok(x.ok, x.code); r = rt(x.room); };
  who.forEach((u, i) => go(O.joinRoom(r, { rid: 'r1', uid: u, name: u, now: i, cfg: { fill: false, tl: 60, ...cfg }, tj: !!cfg.tj })));
  who.forEach((u) => go(O.setReady(r, u, true, 5))); go(O.startGame(r, who[0], { seed: 5, now: 10, pres: PRES }));
  return r;
}
const act = (r, u, a, now) => { const x = O.act(r, u, { v: r.g.v, ...a }, now === undefined ? r.g.ts + 10 : now, PRES); if (x.ok) x.room = rt(x.room); return x; };
const cur = (r) => r.g.seats[r.g.turn].uid;

test('連線：一般房間沒有任何特鳩欄位；房主開關特鳩模式會取消其他人的準備', () => {
  const n = room(); assert.ok(!('tj' in n.g) && !('tj' in n.cfg)); assert.equal(act(n, cur(n), { t: 'card', c: 'zhence' }).code, 'BAD_ARG'); assert.equal(act(n, cur(n), { t: 'pick', k: 0 }).code, 'BAD_ARG');
  let r = O.joinRoom(null, { rid: 'r1', uid: 'ua', name: 'a', now: 0, tj: true }).room; r = O.joinRoom(r, { rid: 'r1', uid: 'ub', name: 'b', now: 0, tj: true }).room; r = O.setReady(r, 'ub', true, 1).room;
  const x = O.setCfg(r, 'ua', { tj: true }, 2); assert.equal(x.room.cfg.tj, true); assert.equal(x.room.mem.ub.rd, false);
  const y = O.setCfg(x.room, 'ua', { tj: false }, 3); assert.ok(y.ok && !('tj' in y.room.cfg)); assert.equal(O.setCfg(r, 'ub', { tj: true }, 2).code, 'NOT_HOST'); assert.equal(O.setCfg(r, 'ua', { tj: 1 }, 2).code, 'BAD_ARG');
});
test('隱藏閘門：只有 ?tejiu=1 才開；Node 與一般網址都是關的', () => {
  assert.equal(T.OPEN, false);
  for (const q of ['', '?', undefined, '?tejiu', '?tejiu=0', '?tejiu=true', '?tj_cards=dongjie', '?xtejiu=1']) assert.equal(T.gate(q), false, String(q));
  for (const q of ['?tejiu=1', '?a=2&tejiu=1&tj_cards=dongjie']) assert.equal(T.gate(q), true, q);
});
test('隱藏閘門・連線：一般玩家開不了、進不了特鳩房，成員資料也不變；測試網址的人全到齊才能開', () => {
  const j = (r, uid, tj, cfg) => O.joinRoom(r, { rid: 'r1', uid, name: uid, now: 0, cfg, tj });
  let r = rt(j(null, 'ua', undefined, { tj: true }).room);                              /* 記住的設定有 tj 也不生效 */
  assert.ok(!('tj' in r.cfg)); assert.deepEqual(r.mem.ua, { n: 'ua', j: 0, rd: false, at: 0 }); assert.equal(O.setCfg(r, 'ua', { tj: true }, 1).code, 'TJ_MEMBER');
  r = rt(j(null, 'ua', true, { tj: true }).room); assert.equal(r.cfg.tj, true); assert.equal(r.mem.ua.tj, true);
  assert.equal(j(r, 'ub').code, 'TJ_ONLY'); assert.equal(j(r, 'ua').code, 'TJ_ONLY'); assert.ok(j(r, 'ub', true).ok);
  r = rt(O.setCfg(r, 'ua', { tj: false }, 1).room); r = rt(j(r, 'ub').room);              /* 關掉後一般玩家可以進來，但就不能再開 */
  assert.equal(O.setCfg(r, 'ua', { tj: true }, 2).code, 'TJ_MEMBER'); assert.ok(O.setCfg(r, 'ua', { tl: 120 }, 2).ok);
  r = rt(j(r, 'ub', true).room); assert.ok(O.setCfg(r, 'ua', { tj: true }, 3).ok);        /* 改用測試網址重新進來就可以 */
  r = rt(j(r, 'ub').room); assert.ok(!('tj' in r.mem.ub));
  const g = room({ tj: true }); assert.equal(j(g, 'ub').code, 'TJ_ONLY'); assert.ok(j(g, 'ub', true).ok); assert.equal(O.isTj(g), true); assert.equal(O.isTj(room()), false);
});
test('連線：抽卡要先選、不公開選了哪張；用卡結束回合、下一位從動畫結束才計時', () => {
  let r = room({ tj: true }, ['ua', 'ub', 'uc']); const u = cur(r), s = r.g.turn;
  r.g.tj.offer = { s, c: ['lianchou', 'zhence'] };
  assert.equal(act(r, u, { t: 'draw' }).code, 'TJ_PICK'); assert.equal(act(r, u, { t: 'play', table: [], hand: [] }).rule, 'TJ_PICK'); assert.equal(act(r, u, { t: 'card', c: 'zhence' }).code, 'TJ_PICK');
  const dl = r.g.dl; r = act(r, u, { t: 'pick', k: 0 }).room; assert.deepEqual(r.g.tj.cards[s], ['lianchou']); assert.equal(r.g.dl, dl, '選卡不重算時間'); assert.deepEqual([r.g.last.a, r.g.last.c], ['pick', undefined]);
  const t = (s + 2) % 3, other = r.g.seats[(s + 1) % 3].uid; assert.equal(act(r, other, { t: 'card', c: 'lianchou', target: t }).code, 'NOT_YOUR_TURN');
  const now = r.g.ts + 1000, x = act(r, u, { t: 'card', c: 'lianchou', target: t }, now).room;
  assert.equal(x.g.hands[t].length, 16); assert.equal(x.g.turn, (s + 1) % 3); assert.deepEqual([x.g.last.c, x.g.last.t], ['lianchou', t]); assert.equal(x.g.ts, now + x.g.last.an); assert.equal(x.g.dl, x.g.ts + 60000);
  assert.equal(act(x, cur(x), { t: 'draw' }, now + 100).code, 'ANIM');
});
test('連線：逾時還沒選卡會自動收下第一張並抽牌；凍結的人接桌牌會被拒絕', () => {
  let r = room({ tj: true }); const s = r.g.turn; r.g.tj.offer = { s, c: ['dongjie', 'zhence'] };
  r = act(r, 'ub', { t: 'timeout' }, r.g.dl + 1).room; assert.deepEqual(r.g.tj.cards[s], ['dongjie']); assert.equal(r.g.hands[s].length, 15); assert.notEqual(r.g.turn, s);
  r = act(r, cur(r), { t: 'draw' }).room; r = act(r, cur(r), { t: 'card', c: 'dongjie', target: 1 - s }).room;
  const f = r.g.turn; assert.equal(f, 1 - s); r.g.ice[f] = true; r.g.table = [[13, 14, 15]]; r.g.hands[f] = [16, 50]; r.g.pool = r.g.pool.filter((x) => ![13, 14, 15, 16, 50].includes(x));
  assert.equal(act(r, cur(r), { t: 'play', table: [[13, 14, 15, 16]], hand: [50] }).code, 'BAD_MOVE');
  r.g.tj.frz[f] = false; assert.ok(act(r, cur(r), { t: 'play', table: [[13, 14, 15, 16]], hand: [50] }).ok);
});
test('連線：移出座位後功能卡清掉、輪轉略過他；兩人時迴轉等於再行動一次', () => {
  let r = room({ tj: true }, ['ua', 'ub', 'uc']); const s = r.g.turn, gone = [0, 1, 2].find((i) => i !== s && r.g.seats[i].uid !== r.host);
  r.g.tj.cards[gone] = ['zhence']; r.g.tj.cards[s] = ['huizhuan'];
  const pres = { ...PRES, [r.g.seats[gone].uid]: { on: false, t: 0 } };
  const x = O.act(r, r.host, { t: 'decide', seat: gone, choice: 'remove' }, 60000, pres); assert.ok(x.ok, x.code); r = rt(x.room);
  assert.deepEqual(r.g.tj.cards[gone], []); r = act(r, cur(r), { t: 'card', c: 'huizhuan' }).room; assert.equal(r.g.turn, s, '剩兩人：再行動一次');
});
test('連線：電腦補位整場三局打完（抽卡、用卡都走 bot 動作），每局功能卡重新開始、牌數守恆、零和', () => {
  let r = room({ tj: true, fill: true, bots: 2, bl: 'easy', rds: 3 }), used = 0, picks = 0, steps = 0; const rng = C.mulberry32(3);
  for (let rd = 1; rd <= 3; rd++) {
    assert.ok(r.g.tj.cards.every((c) => !c.length));
    while (r.g.status === 'playing') {
      assert.ok(++steps < 3000); const g = r.g, s = g.turn, out = (i) => g.seats[i].out, pub = T.pub(g, s, out), human = g.seats[s].k === 'h';
      let mv; if (pub.offer) { mv = { action: 'pick', k: T.aiPick(pub, rng) }; picks++; } else { mv = C.aiChooseMove(T.viewOf(g, s), 'easy'); const a = T.aiCard(pub, mv, rng); if (a) { mv = { action: 'card', ...a }; used++; } }
      const a = !human ? { t: 'bot', mv } : mv.action === 'pick' ? { t: 'pick', k: mv.k } : mv.action === 'card' ? { t: 'card', c: mv.c, tile: mv.tile, target: mv.t } : mv.action === 'play' ? { t: 'play', table: mv.table, hand: mv.hand } : { t: 'draw' };
      const x = act(r, human ? g.seats[s].uid : 'ua', a); assert.ok(x.ok, x.code + JSON.stringify(a).slice(0, 200)); r = x.room;
      const ids = all(r.g); assert.equal(ids.length, 106 + r.g.tj.jn); assert.equal(new Set(ids).size, ids.length);
    }
    assert.equal(r.m.hist[rd - 1].reduce((x, y) => x + y, 0), 0);
    if (rd < 3) { const x = O.act(r, 'ua', { t: 'round', gid: r.g.gid }, r.g.end + 1, PRES); assert.ok(x.ok); r = rt(x.room); assert.ok(r.g.tj); }
  }
  assert.ok(O.matchDone(r) && used > 10 && picks > 10); console.log(`   三局共 ${steps} 步、用卡 ${used} 次、抽卡 ${picks} 次`);
});
console.log(count + ' Rummikub tejiu checks passed');
