/* 鳩特拉密「特鳩模式」規則引擎測試：九張卡、限制、防集火、鳩牌計分、電腦用卡與不偷看手牌、整局模擬。執行：node tests/test_rummikub_tejiu.cjs */
const assert = require('node:assert/strict');
const C = require('../games/rummikub_core.js'), T = require('../games/rummikub_tejiu.js'), Gate = require('../games/rummikub_tejiu_gate.js');
const stats = { games: 0, cards: {}, picks: 0, turns: 0, stale: 0, plays: 0 };
let count = 0;
const jobs = [], test = (name, fn) => jobs.push(async () => { await fn(); count++; console.log('ok ' + name); });
const G0 = (o = {}) => {
  const s = C.newGame({ players: o.players || 4, seed: o.seed || 7, iceBreakPoints: o.ice === undefined ? 30 : o.ice });
  if (o.hands) {                                             /* 指定手牌，其餘進牌池 */
    const used = new Set(o.hands.flat().concat((o.table || []).flat()));
    s.hands = o.hands.map((h) => h.slice()); s.table = (o.table || []).map((m) => m.slice()); s.pool = C.createDeck().filter((x) => !used.has(x)); s.players = o.hands.length; s.iceBroken = s.hands.map(() => true);
  }
  return T.init(s, o.seed || 7, { give: o.give || {}, draw: o.draw });
};
const all = (s) => [...s.pool, ...s.table.flat(), ...s.hands.flat()];
const conserve = (s) => { const a = all(s).map(C.baseOf); assert.equal(new Set(a).size, a.length); assert.equal(a.length, 106 + s.tj.jn); };
const use = (s, a) => { const r = T.card(s, a); assert.ok(r.ok, r.code); conserve(r.state); return r.state; };
const tl = C.makeTileId;

test('九張卡、每張都有名稱、說明與卡圖檔', () => {
  assert.equal(T.IDS.length, 9);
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
test('抽卡等機率：9 張卡出現次數接近', () => {
  const n = Object.fromEntries(T.IDS.map((c) => [c, 0])), N = 9000;
  for (let i = 0; i < N; i++) { const s = G0({ seed: i * 7919 + 1 }); s.tj.tc[0] = 2; T.begin(s, 0); s.tj.offer.c.forEach((c) => n[c]++); }
  for (const c of T.IDS) assert.ok(Math.abs(n[c] - N * 2 / 9) < N * 2 / 9 * 0.1, c + ' ' + n[c]);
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
test('電腦整局模擬：一定收尾、牌數守恆、手牌上限 3、九張卡都有人用', () => {
  for (let seed = 100; seed < 160; seed++) sim(seed, 2 + (seed % 3));
  for (const c of T.IDS) assert.ok(stats.cards[c] > 0, c);
  console.log('   ' + JSON.stringify(stats));
});
test('電腦不偷看：把別人的手牌和牌池整個洗過，抽卡與用卡決定都不變', () => {
  const rngOf = (k) => C.mulberry32(k);
  for (let seed = 1; seed <= 200; seed++) {
    const s = G0({ seed, give: { 0: [T.IDS[seed % 9], T.IDS[(seed * 2 + 1) % 9]] } });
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
  const s = G0({ give: { 1: ['zhence'], 2: ['dongjie', 'tiaoguo'] } }); s.tj.offer = { s: 1, c: ['huanpai', 'zhence'] }; s.tj.skip[3] = true; s.tj.intel[1] = [2, -1]; s.tj.jn = 3; s.tj.sl = [0, 2, 3]; s.tj.sz = [107];
  const fb = (x) => { if (Array.isArray(x)) { if (!x.length) return undefined; const o = {}; x.forEach((v, i) => { const y = fb(v); if (y !== undefined && y !== null) o[i] = y; }); return o; } if (x && typeof x === 'object') { const o = {}; for (const k in x) { const y = fb(x[k]); if (y !== undefined && y !== null) o[k] = y; } return o; } return x; };
  assert.deepEqual(T.norm(fb(s.tj), 4), s.tj); assert.equal(T.norm(null, 4), null);
  const r = T.rotate(s.tj, 1); assert.deepEqual(r.cards[0], ['zhence']); assert.equal(r.offer.s, 0); assert.equal(r.skip[2], true); assert.deepEqual(r.intel[0], [1, -1]);
});
/* ───────── 召喚的鳩牌沉睡三回合 ───────── */
const J = 106, RUN = [tl(1, 4), J, tl(1, 6)];
/** 0 號剛召喚完；手上有藍 4、藍 6，配鳩牌剛好成一組 */
const summoned = (o = {}) => use(G0({ hands: [[tl(1, 4), tl(1, 6), tl(3, 9)], [tl(0, 1), tl(0, 5)], [tl(0, 9), tl(2, 2)]], ...o, give: { 0: ['zhaohuan', ...((o.give || {})[0] || [])], 1: (o.give || {})[1] || [], 2: (o.give || {})[2] || [] } }), { c: 'zhaohuan' });
const tryJ = (s) => T.play(s, { table: [...s.table, RUN], hand: s.hands[s.turn].filter((x) => !RUN.includes(x)) });
const nextOwn = (s, p) => { do { if (s.tj.offer) s = T.pick(s, 0).state; s = T.draw(s); } while (s.turn !== p); if (s.tj.offer) s = T.pick(s, 0).state; return s; };
test('召喚鳩牌：召喚當回合不計，之後自己的三回合不能打出，第四回合可以；留在手上照算 50', () => {
  let s = summoned(); const left = []; assert.equal(T.asleep(s, J), 3, '召喚那回合不扣');
  s = T.draw(T.draw(s)); assert.equal(s.turn, 0);
  for (let k = 1; k <= 3; k++) {
    left.push(T.asleep(s, J)); const r = tryJ(s); assert.equal(r.ok, false); assert.equal(r.code, 'TJ_ASLEEP', `第 ${k} 回合`); assert.equal(C.checkDraft(T.viewOf(s, 0), { table: [RUN], hand: [tl(3, 9)] }).canSubmit, false);
    assert.equal(C.handPoints(s.hands[0]) >= 50, true); s = nextOwn(s, 0);
  }
  assert.deepEqual(left, [3, 2, 1]); assert.equal(T.asleep(s, J), 0); assert.ok(!('asleep' in T.viewOf(s, 0))); const r = tryJ(s); assert.ok(r.ok, r.code); conserve(r.state);
  assert.equal(C.scoreRound([[], [J]], 0)[1], -50); assert.equal(C.stalemateWinner([[J], [tl(0, 13)]]), 1);
});
test('沉睡中：其他牌照常能出；被跳過不算一回合；被凍結、用別的卡的回合照算', () => {
  let s = summoned({ give: { 0: ['zhence'], 1: ['tiaoguo'], 2: ['dongjie'] } }); s.hands[0].push(tl(2, 5), tl(2, 6), tl(2, 7)); s.pool = s.pool.filter((x) => !s.hands[0].includes(x));
  s = T.draw(use(s, { c: 'tiaoguo', t: 0 })); assert.equal(s.turn, 1, '0 號被跳過'); assert.equal(T.asleep(s, J), 3);
  s = T.draw(s); s = use(s, { c: 'dongjie', t: 0 }); assert.equal(s.turn, 0); assert.deepEqual(T.viewOf(s, 0).asleep, [J]);
  s = T.play(s, { table: [[tl(2, 5), tl(2, 6), tl(2, 7)]], hand: s.hands[0].filter((x) => ![tl(2, 5), tl(2, 6), tl(2, 7)].includes(x)) }); assert.ok(s.ok, s.code); s = s.state; assert.equal(T.asleep(s, J), 2, '凍結那回合也算');
  s = T.draw(T.draw(s)); if (s.tj.offer) s = T.pick(s, 0).state; s = use(s, { c: 'zhence' }); assert.equal(T.asleep(s, J), 1, '用別的卡也算過了一回合');
});
test('沉睡的鳩牌換手：剩餘回合跟著牌走，用新主人的回合接著數；換手那回合不算', () => {
  let s = nextOwn(summoned({ give: { 0: ['jiaohuan'] } }), 0); assert.equal(T.asleep(s, J), 3, '第一個自己的回合開始時還是 3');
  s = nextOwn(s, 0); assert.equal(T.asleep(s, J), 2); s = use(s, { c: 'jiaohuan', tile: J, t: 1 }); assert.ok(s.hands[1].includes(J)); assert.equal(T.asleep(s, J), 2);
  assert.equal(s.turn, 1); assert.deepEqual(T.viewOf(s, 1).asleep, [J]); s = T.draw(s); assert.equal(T.asleep(s, J), 1); s = T.draw(s); if (s.tj.offer) s = T.pick(s, 0).state; s = T.draw(s); assert.equal(T.asleep(s, J), 1, '原主人的回合不扣');
  if (s.tj.offer) s = T.pick(s, 0).state; s = T.draw(s); assert.equal(T.asleep(s, J), 0, '新主人過完兩回合就醒');
  /* 換到自己手上（交換、換牌、抽牌）的那回合不算 */
  let b = summoned({ give: { 1: ['jiaohuan'] } }); b.pool.push(...b.hands[0].filter((x) => x !== J)); b.hands[0] = [J]; b = use(b, { c: 'jiaohuan', tile: tl(0, 1), t: 0 }); assert.ok(b.hands[1].includes(J)); assert.equal(T.asleep(b, J), 3);
  let h = summoned({ give: { 1: ['huanpai'] } }); h.hands[0] = h.hands[0].filter((x) => x !== J); h.pool = [J]; h.table = []; const got = T.card(h, { c: 'huanpai', tile: tl(0, 1) }).state; assert.ok(got.hands[1].includes(J)); assert.equal(T.asleep(got, J), 3);
  const d = T.draw(h); assert.ok(d.hands[1].includes(J)); assert.equal(T.asleep(d, J), 3);
});
test('兩張鳩牌各自倒數；只有自己的 view 看得到沉睡的牌', () => {
  let s = nextOwn(nextOwn(summoned({ give: { 0: ['zhaohuan'] } }), 0), 0); s = use(s, { c: 'zhaohuan' }); assert.deepEqual(s.tj.sl, [1, 3]);
  assert.ok(!('asleep' in T.viewOf(s, 1))); assert.ok(!JSON.stringify(T.pub(s, 1)).includes('106'));
  s = nextOwn(nextOwn(s, 0), 0); assert.deepEqual(s.tj.sl, [0, 2]); assert.ok(tryJ(s).ok, '先召喚的那張已經醒了');
});
test('電腦：四種難度都不會打出沉睡的鳩牌，醒了就會用；其他牌照出', () => {
  const Hd = require('../games/rummikub_hard.js'), extra = [tl(2, 5), tl(2, 6), tl(2, 7)], hand = [tl(1, 4), J, tl(1, 6), tl(3, 9)], base = { table: [[tl(0, 8), tl(1, 8), tl(2, 8)]], iceBroken: true, iceBreakPoints: 30 };
  const ais = [(v) => C.aiChooseMove(v, 'easy'), (v) => C.aiChooseMove(v, 'normal'), ...[3, 5, 7].map((d) => (v) => Hd.aiChooseMoveHard(v, { timeLimitMs: 300, maxDissolve: d }))];
  for (const ai of ais) {
    assert.equal(ai({ ...base, hand, asleep: [J] }).action, 'draw');
    const v = { ...base, hand: [...hand, ...extra], asleep: [J] }, m = ai(v); assert.equal(m.action, 'play'); assert.ok(m.hand.includes(J)); assert.ok(C.validateTurn(v, m).ok);
    const w = ai({ ...base, hand }); assert.equal(w.action, 'play'); assert.ok(w.table.flat().includes(J));
    assert.deepEqual(ai({ ...base, hand: [...extra, J], asleep: [J] }).hand, [J], '只剩沉睡的鳩牌不算出完');
  }
});
test('舊存檔、舊局：單人存檔升級成新規則（已召喚的照舊能用）；沒有版本標記的局照舊規則', () => {
  const s = summoned(), old = JSON.parse(JSON.stringify(s)); for (const k of ['v', 'sl', 'sz']) delete old.tj[k];
  old.tj = T.norm(old.tj, 3); assert.ok(!('v' in old.tj) && !('sl' in old.tj)); assert.equal(T.asleep(old, J), 0); assert.ok(tryJ(T.draw(T.draw(old))).ok); assert.ok(!('sl' in T.draw(old).tj));
  const up = { ...old, tj: T.upgrade(old.tj) }; assert.deepEqual([up.tj.v, up.tj.sl], [T.VER, [0]]); up.tj.cards[1] = ['zhaohuan']; assert.deepEqual(use(up, { c: 'zhaohuan' }).tj.sl, [0, 3]); assert.equal(T.upgrade(s.tj), s.tj);
});

/* ───────── 變色 ───────── */
const SCATTER = [[tl(0, 1), tl(1, 13)], [tl(0, 9), tl(2, 2)]];      /* 對手的手牌，用不到 */
const dyeGame = (hand, o = {}) => G0({ hands: [hand, ...SCATTER], give: { 0: ['bianse'] }, ...o });
test('變色的牌 id：104 張 × 4 色都不重複，數字不變、顏色照指定；變回原色就是原本的牌；鬼牌、鳩牌變不了', () => {
  const seen = new Set();
  for (let id = 0; id < 104; id++) for (let c = 0; c < 4; c++) {
    const d = C.dye(id, c); assert.ok(C.isTileId(d) && !seen.has(d)); seen.add(d);
    assert.deepEqual([C.colorOf(d), C.numOf(d), C.tileValue(d), C.baseOf(d), C.isJoker(d), C.isJiu(d)], [c, C.numOf(id), C.numOf(id), id, false, false]);
    for (let k = 0; k < 4; k++) assert.equal(C.dye(d, k), C.dye(id, k)); assert.equal(C.dye(d, C.colorOf(id)), id);
  }
  for (const j of [104, 105, 106, 169]) { assert.equal(C.dye(j, 1), -1); assert.ok(C.isJoker(j)); }
  for (const bad of [170 + tl(2, 5) * 4 + 2, 170 + 416, -1, 200.5]) assert.equal(C.isTileId(bad), false, '不合法的牌 id ' + bad);
});
test('變色：只改選的那張的顏色；用卡代價是這回合不能出牌也不抽牌；不觸發防集火', () => {
  const s = dyeGame([tl(2, 4), tl(2, 5), tl(0, 6), 104], { hands: undefined }), x = s.hands[0].find((id) => !C.isJoker(id)), c = (C.colorOf(x) + 1) % 4, r = use(s, { c: 'bianse', tile: x, color: c });
  assert.deepEqual(r.hands[0], s.hands[0].map((id) => (id === x ? C.dye(x, c) : id))); assert.deepEqual(r.hands.slice(1), s.hands.slice(1));
  assert.deepEqual([r.pool, r.table], [s.pool, s.table], '不出牌、不抽牌'); assert.equal(r.turn, 1); assert.deepEqual(r.tj.cards[0], []); assert.deepEqual(r.tj.hit, s.tj.hit); assert.equal(C.handPoints(r.hands[0]), C.handPoints(s.hands[0]));
  assert.ok(!T.CARDS.bianse.target); assert.equal(s.hands[0].includes(x), true, '原本的牌局物件不變');
});
test('變色：剛好能出完也一樣，用卡那回合不能出牌，要等下一個自己的回合', () => {
  let s = dyeGame([tl(2, 4), tl(2, 5), tl(0, 6)]); s = use(s, { c: 'bianse', tile: tl(0, 6), color: 2 }); const run = [tl(2, 4), tl(2, 5), C.dye(tl(0, 6), 2)];
  assert.equal(s.status, 'playing'); assert.equal(s.turn, 1); assert.ok(!T.play(s, { table: [run], hand: [] }).ok, '已經不是他的回合');
  s = nextOwn(s, 0); const extra = s.hands[0].filter((x) => !run.includes(x)), r = T.play(s, { table: [...s.table, run], hand: extra }); assert.ok(r.ok, r.code); assert.equal(r.state.status, 'finished'); assert.equal(r.state.winner, 0);
});
test('變色：鬼牌、鳩牌、別人的牌、同一個顏色、亂填的顏色都擋下；手上只有萬用牌時不能用', () => {
  const hand = [tl(1, 7), 104, J], s = dyeGame(hand); s.tj.jn = 1; s.tj.sl = [0]; const code = (a) => T.card(s, { c: 'bianse', ...a }).code;
  assert.equal(code({ tile: 104, color: 1 }), 'TJ_WILD'); assert.equal(code({ tile: J, color: 1 }), 'TJ_WILD'); assert.equal(code({ tile: tl(0, 1), color: 1 }), 'TJ_BAD_TILE');
  for (const color of [1, 4, -1, 1.5, '2', null, undefined]) assert.equal(code({ tile: tl(1, 7), color }), 'TJ_BAD_COLOR', String(color));
  assert.ok(T.card(s, { c: 'bianse', tile: tl(1, 7), color: 0 }).ok); s.hands[0] = [104, J]; assert.equal(T.blocked(s, 0, 'bianse'), 'TJ_NO_NUM');
  for (const k of ['TJ_WILD', 'TJ_NO_NUM', 'TJ_BAD_COLOR']) assert.ok(T.WHY[k]);
});
test('變色後組牌照新顏色：順子、同號組都用新顏色判定，原本的顏色不再算數', () => {
  const x = C.dye(tl(0, 6), 2);                               /* 黑 6 → 紅 6 */
  assert.ok(C.isValidMeld([tl(2, 4), tl(2, 5), x])); assert.ok(!C.isValidMeld([tl(0, 4), tl(0, 5), x])); assert.ok(C.isValidMeld([tl(0, 6, 1), tl(1, 6), x])); assert.ok(!C.isValidMeld([tl(2, 6), tl(1, 6), x]), '同號組不能有兩張紅');
  assert.ok(C.isValidMeld([x, 104, tl(2, 8)])); assert.deepEqual(C.layoutMeld([x, tl(2, 5), tl(2, 4)]).map((t) => t.id), [tl(2, 4), tl(2, 5), x]); assert.ok(!C.isValidMeld([x, tl(2, 6), tl(2, 7)]), '紅 6 重複');
});
test('變色後破冰照新牌組的點數算：30 點過、27 點不過', () => {
  const go = (ns) => { let s = dyeGame([...ns.slice(0, 2).map((n) => tl(2, n)), tl(0, ns[2]), tl(3, 1)]); s.iceBroken[0] = false; s = nextOwn(use(s, { c: 'bianse', tile: tl(0, ns[2]), color: 2 }), 0); const m = [tl(2, ns[0]), tl(2, ns[1]), C.dye(tl(0, ns[2]), 2)]; return T.play(s, { table: [...s.table, m], hand: s.hands[0].filter((x) => !m.includes(x)) }); };
  assert.ok(go([9, 10, 11]).ok); const low = go([8, 9, 10]); assert.deepEqual([low.code, low.points], ['ICE_POINTS', 27]);
  const ok30 = C.validateTurn({ table: [], hand: [tl(0, 10), tl(1, 10), C.dye(tl(0, 10, 1), 3)], iceBroken: false }, { table: [[tl(0, 10), tl(1, 10), C.dye(tl(0, 10, 1), 3)]], hand: [] }); assert.deepEqual([ok30.ok, ok30.points], [true, 30]);
});
test('變色是永久的：打出後、別人拆桌重組後、換手後、回牌池再抽到都是新顏色；結算點數照數字', () => {
  const x = C.dye(tl(0, 6), 2); let s = dyeGame([tl(2, 4), tl(2, 5), tl(0, 6), tl(3, 1)], { hands: [[tl(2, 4), tl(2, 5), tl(0, 6), tl(3, 1)], [tl(0, 6, 1), tl(1, 6), tl(2, 7), tl(3, 13)], SCATTER[1]] });
  s = nextOwn(use(s, { c: 'bianse', tile: tl(0, 6), color: 2 }), 0); s = T.play(s, { table: [...s.table, [tl(2, 4), tl(2, 5), x]], hand: s.hands[0].filter((i) => ![tl(2, 4), tl(2, 5), x].includes(i)) }).state; conserve(s);
  s.iceBroken[1] = true; if (s.tj.offer) s = T.pick(s, 0).state;
  const ext = T.play(s, { table: [[tl(2, 4), tl(2, 5), x, tl(2, 7)]], hand: s.hands[1].filter((i) => i !== tl(2, 7)) }); assert.ok(ext.ok, ext.code);
  const back = T.play(s, { table: [[tl(2, 4), tl(2, 5), tl(0, 6)]], hand: s.hands[1] }); assert.ok(!back.ok, '不能當成原本的顏色交回去');
  /* 拆開重組：紅 6（變色）改去配黑 6、藍 6；紅 4、5 改配別的牌就不行，所以補一張 */
  const g = { table: [[tl(2, 3), tl(2, 4), tl(2, 5), x]], hand: [tl(0, 6, 1), tl(1, 6), tl(3, 13)], iceBroken: true }; assert.ok(C.validateTurn(g, { table: [[tl(2, 3), tl(2, 4), tl(2, 5)], [x, tl(0, 6, 1), tl(1, 6)]], hand: [tl(3, 13)] }).ok);
  const sw = G0({ hands: [[x], [tl(1, 2)]], give: { 0: ['jiaohuan'], 1: ['huanpai'] } }); sw.pool = sw.pool.filter((i) => i !== tl(0, 6)); const t = use(sw, { c: 'jiaohuan', tile: x, t: 1 }); assert.deepEqual(t.hands[1], [x]);
  const p = use(t, { c: 'huanpai', tile: x }); assert.ok(p.pool.includes(x)); p.pool = [x]; const d = T.draw({ ...p, pool: [x] }); assert.ok(d.hands[0].includes(x));
  assert.deepEqual(C.scoreRound([[], [x, 104]], 0), [36, -36]);
});
test('抽卡：新開的局抽得到變色；改版前開的局（v2、沒有版本）只抽原本 8 張，照舊打完', () => {
  const draws = (v) => { const got = new Set(); for (let i = 0; i < 400; i++) { const s = G0({ seed: i + 1 }); s.tj = T.init({ hands: s.hands, turn: 0 }, i, { v }).tj; s.tj.tc[0] = 2; T.begin(s, 0); s.tj.offer.c.forEach((c) => got.add(c)); } return got; };
  assert.equal(draws(undefined).size, 9); for (const v of [2, 0]) { const g = draws(v); assert.equal(g.size, 8); assert.ok(!g.has('bianse')); }
  const s = G0(); s.tj.v = 2; s.tj.jn = 1; s.tj.sl = [2]; assert.equal(T.norm(JSON.parse(JSON.stringify(s.tj)), 4).v, 2); const up = T.upgrade(s.tj); assert.deepEqual([up.v, up.sl], [T.VER, [2]], '單人存檔升級後，沉睡回合不變');
});
const draw = { action: 'draw' }, half = () => 0.5;
const think = (hand, o = {}) => { const s = dyeGame(hand, o); if (o.setup) o.setup(s); return { s, a: T.aiCard(T.pub(s, 0), o.mv || C.aiChooseMove(T.viewOf(s, 0), 'normal'), half) }; };
test('電腦用變色：能多組出一組才用，用完真的組得出來，而且一樣付出這回合不能出牌的代價', () => {
  for (const hand of [[tl(2, 4), tl(2, 5), tl(0, 6), tl(3, 11)], [tl(0, 8), tl(1, 8), tl(1, 8, 1), tl(3, 2)], [tl(0, 10), tl(0, 12), tl(3, 11), tl(1, 3)]]) {
    const { s, a } = think(hand); assert.equal(a.c, 'bianse'); const r = use(s, a); assert.equal(r.turn, 1); assert.equal(r.table.length, 0); assert.equal(r.hands[0].length, hand.length); assert.equal(C.aiChooseMove({ ...T.viewOf(r, 0) }, 'normal').action, 'play');
  }
});
test('電腦用變色：組不出新牌組、只少一張死牌、這回合本來就能出牌，都不用', () => {
  assert.equal(think([tl(0, 1), tl(1, 5), tl(2, 9), tl(3, 13)]).a, null, '完全湊不起來'); assert.equal(think([tl(0, 1), 104, tl(2, 9)]).a, null, '不為了配鬼牌去變色');
  const run4 = [tl(2, 4), tl(2, 5), tl(2, 6), tl(0, 7), tl(3, 13)]; assert.equal(think(run4, { mv: draw }).a, null, '只多接一張不值得'); assert.equal(think([tl(2, 4), tl(2, 5), tl(2, 6), tl(1, 9), tl(1, 10), tl(0, 11)]).a, null, '能出牌就出牌');
  assert.equal(think([tl(2, 4), tl(2, 5), tl(0, 6)], { table: [[tl(0, 3), tl(0, 4), tl(0, 5)]], mv: draw, setup: (s) => { s.table.push([tl(2, 1), tl(2, 2), tl(2, 3)]); } }).a, null, '原本就都接得上桌，變色沒有幫助');
  const z = think([tl(2, 4), tl(0, 6), J], { setup: (s) => { s.tj.jn = 1; s.tj.sl = [3]; } }); assert.equal(z.a, null, '沉睡中的鳩牌不列入考慮');
});
test('電腦用變色：隨機手牌逐一驗證——用了就一定多一組或少兩張死牌，沒用就代表找不到這種變法', () => {
  let used = 0, idle = 0; const t0 = Date.now(); let worst = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const s = G0({ seed, give: { 0: ['bianse'] } }); s.hands[0] = s.hands[0].filter((id) => !C.isJoker(id)).slice(0, 5 + (seed % 9)); if (seed % 2) s.iceBroken[0] = true;
    const v = T.pub(s, 0), t1 = Date.now(), d = T.aiDye(v); worst = Math.max(worst, Date.now() - t1); const was = T.deadwood(v, v.hand), gain = (id, c) => { const now = T.deadwood(v, v.hand.map((x) => (x === id ? C.dye(id, c) : x))); return was.n - now.n >= 2 || (was.n > now.n && now.melds > was.melds); };
    if (d) { used++; assert.ok(gain(d.tile, d.color)); assert.notEqual(d.color, C.colorOf(d.tile)); } else { idle++; for (const id of v.hand) for (let c = 0; c < 4; c++) if (c !== C.colorOf(id)) assert.ok(!gain(id, c), `seed ${seed} 漏掉 ${id}→${c}`); }
  }
  assert.ok(used > 20 && idle > 20, used + '/' + idle); console.log(`   值得變色 ${used} 手、不值得 ${idle} 手，最慢 ${worst} 毫秒，共 ${Date.now() - t0} 毫秒`);
});
test('成年以上的電腦：變色後同一種牌超過兩張，重組搜尋仍然正確', () => {
  const Hd = require('../games/rummikub_hard.js'), r5 = [tl(2, 5), tl(2, 5, 1), C.dye(tl(0, 5), 2), C.dye(tl(1, 5), 2)];      /* 四張紅 5 */
  const v = { table: [[tl(2, 3), tl(2, 4), r5[0]], [tl(2, 4, 1), r5[1], tl(2, 6)]], hand: [r5[2], r5[3], tl(0, 5, 1), tl(1, 5, 1), tl(3, 5), tl(3, 5, 1), tl(2, 7)], iceBroken: true, iceBreakPoints: 30 };
  const m = Hd.aiChooseMoveHard(v, { timeLimitMs: 800, maxDissolve: 5 }); assert.equal(m.action, 'play'); assert.ok(C.validateTurn(v, m).ok); assert.equal(m.table.flat().filter((i) => r5.includes(i)).length, r5.length - m.hand.filter((i) => r5.includes(i)).length); assert.ok(m.hand.length <= 1, '剩 ' + m.hand);
});

/* ───────── 連線房狀態機（rummikub_online_core.js） ───────── */
const O = require('../games/rummikub_online_core.js');
/* 每一步都經過 Firebase 會做的事：空陣列、null 消失，陣列變物件 */
const wire = (x) => { if (Array.isArray(x)) { const o = {}; x.forEach((v, i) => { const y = wire(v); if (y !== undefined) o[i] = y; }); return Object.keys(o).length ? o : undefined; } if (x && typeof x === 'object') { const o = {}; for (const k in x) { const y = wire(x[k]); if (y !== undefined) o[k] = y; } return Object.keys(o).length ? o : undefined; } return x === null ? undefined : x; };
const rt = (r) => O.normRoom(wire(O.toDb(r)));
const on = { on: true, t: 0 }, PRES = { ua: on, ub: on, uc: on };
function room(cfg = {}, who = ['ua', 'ub']) {
  let r = null; const go = (x) => { assert.ok(x.ok, x.code); r = rt(x.room); };
  who.forEach((u, i) => go(O.joinRoom(r, { rid: 'r1', uid: u, name: u, now: i, cfg: { fill: false, tl: 60, ...cfg }, gm: !!cfg.tj })));
  who.forEach((u) => go(O.setReady(r, u, true, 5))); go(O.startGame(r, who[0], { seed: 5, now: 10, pres: PRES }));
  return r;
}
const act = (r, u, a, now) => { const x = O.act(r, u, { v: r.g.v, ...a }, now === undefined ? r.g.ts + 10 : now, PRES); if (x.ok) x.room = rt(x.room); return x; };
const cur = (r) => r.g.seats[r.g.turn].uid;

test('連線：一般房間沒有任何特鳩欄位；房主開關特鳩模式會取消其他人的準備', () => {
  const n = room(); assert.ok(!('tj' in n.g) && !('tj' in n.cfg)); assert.equal(act(n, cur(n), { t: 'card', c: 'zhence' }).code, 'BAD_ARG'); assert.equal(act(n, cur(n), { t: 'pick', k: 0 }).code, 'BAD_ARG');
  let r = O.joinRoom(null, { rid: 'r1', uid: 'ua', name: 'a', now: 0, gm: true }).room; r = O.joinRoom(r, { rid: 'r1', uid: 'ub', name: 'b', now: 0, gm: true }).room; r = O.setReady(r, 'ub', true, 1).room;
  const x = O.setCfg(r, 'ua', { tj: true }, 2); assert.equal(x.room.cfg.tj, T.VER); assert.equal(x.room.mem.ub.rd, false);
  const y = O.setCfg(x.room, 'ua', { tj: false }, 3); assert.ok(y.ok && !('tj' in y.room.cfg)); assert.equal(O.setCfg(r, 'ub', { tj: true }, 2).code, 'NOT_HOST'); assert.equal(O.setCfg(r, 'ua', { tj: 1 }, 2).code, 'BAD_ARG');
});
test('開放期間：台北時間起始日 00:00 開、結束日整天開、隔天 00:00 關；日期不合理就當沒設定', () => {
  const w = Gate.normWin({ from: '2027-01-01', to: '2027-01-03', t: 1 }), at = (x) => Gate.phaseOf(w, Date.parse(x));
  assert.deepEqual(w, { from: '2027-01-01', to: '2027-01-03' });
  assert.equal(at('2026-12-31T23:59:59.999+08:00'), 'before'); assert.equal(at('2027-01-01T00:00:00+08:00'), 'open'); assert.equal(at('2026-12-31T16:00:00Z'), 'open');
  assert.equal(at('2027-01-03T23:59:59.999+08:00'), 'open'); assert.equal(at('2027-01-04T00:00:00+08:00'), 'after'); assert.equal(Gate.phaseOf(null, 0), 'none');
  assert.equal(Gate.phaseOf(Gate.normWin({ from: '2027-01-01', to: '2027-01-01' }), Date.parse('2027-01-01T12:00:00+08:00')), 'open', '同一天＝開一天');
  for (const b of [null, {}, { from: '2027-01-02', to: '2027-01-01' }, { from: '2027-02-30', to: '2027-03-01' }, { from: '2027-1-1', to: '2027-01-02' }, { from: 1, to: 2 }]) assert.equal(Gate.normWin(b), null, JSON.stringify(b));
  assert.equal(Gate.today(Date.parse('2026-12-31T16:00:00Z')), '2027-01-01'); assert.equal(Gate.addDays('2027-02-27', 2), '2027-03-01');
  assert.equal(Gate.codeOf('{"code":"JTAAAABBBBCCCCDDDDEEEEFFFFGGGG","last":1}'), 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG'); for (const b of [null, '', '{}', '{"code":"abc"}', '{"code":"JTAAAABBBBCCCCDDDDEEEE/FFFFGGGG"}', 'x']) assert.equal(Gate.codeOf(b), '');
});
test('開放期間：讀不到就維持原狀、換同步碼重新確認、GM 不受期間限制、非 GM 不送出寫入', async () => {
  const A = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG', B = 'JTBBBBBBBBCCCCDDDDEEEEFFFFGGGG', db = { rk_tejiu: { from: '2027-01-01', to: '2027-01-02' }, ['gm_keys/' + A]: true }, m = { 'jutor-sync-v1': null }, sent = [];
  let now = Date.parse('2027-01-01T12:00:00+08:00'), mode = 'ok', fired = 0;
  const res = (v, status = 200) => ({ ok: status < 400, status, json: async () => v });
  const g = Gate.make({ now: () => now, get: (k) => m[k] || null, set: (k, v) => { if (v === null) delete m[k]; else m[k] = v; }, url: (p) => p,
    fetch: async (p, o) => { if (mode === 'off') throw new Error('offline'); if (mode === 'deny') return res({}, 401); if (o.method === 'PATCH') { const b = JSON.parse(o.body); sent.push(b); db.rk_tejiu = b.rk_tejiu; return res({}); } return res(db[p] === undefined ? null : db[p]); } });
  g.on(() => fired++); assert.equal(g.allowed(), false);
  await g.refresh(true); assert.equal(g.isOpen(), true); assert.equal(g.gm, false); assert.equal(fired, 1);
  now = Date.parse('2027-01-03T00:00:00+08:00'); g.tick(); assert.equal(g.allowed(), false); assert.equal(fired, 2, '時間到自己通知畫面');
  assert.equal((await g.save('2027-01-01', '2027-02-01')).ok, false); assert.equal(sent.length, 0);
  m['jutor-sync-v1'] = JSON.stringify({ code: B }); await g.tick(); assert.equal(g.gm, false, '自己產生的同步碼不是 GM');
  m['jutor-sync-v1'] = JSON.stringify({ code: A }); await g.tick(); assert.equal(g.gm, true); assert.equal(g.allowed(), true); assert.equal(g.isOpen(), false);
  mode = 'off'; await g.refresh(true); assert.equal(g.gm, true); assert.ok(g.win); assert.match((await g.save('2027-01-01', '2027-02-01')).msg, /連線失敗/); assert.equal(g.win.to, '2027-01-02');
  mode = 'ok'; assert.equal((await g.save('2027-02-01', '2027-01-01')).ok, false); assert.equal((await g.save('', '')).ok, false); assert.equal(sent.length, 0);
  assert.deepEqual(await g.save('2027-01-03', '2027-02-01'), { ok: true }); assert.equal(g.isOpen(), true); assert.equal(sent[0].gm_proof.k, A); assert.deepEqual(Object.keys(sent[0].rk_tejiu), ['from', 'to', 't']);
  await g.clear(); assert.equal(sent[1].rk_tejiu, null); assert.equal(g.phase(), 'none');
  mode = 'deny'; await g.refresh(true); assert.equal(g.gm, false); assert.match((await g.save('2027-01-03', '2027-02-01')).msg, /不是 GM/);
  mode = 'ok'; m['jutor-sync-v1'] = null; await g.tick(); assert.equal(g.gm, false);
});
test('開放期間・全站共用：開著的頁面自己跟上別處的修改；舊畫面不會把時間改回去', async () => {
  const A = 'JTAAAABBBBCCCCDDDDEEEEFFFFGGGG', db = { rk_tejiu: { from: '2027-01-01', to: '2027-01-02' }, ['gm_keys/' + A]: true }, sent = []; let now = Date.parse('2027-01-01T12:00:00+08:00'), reads = 0, off = false;
  const page = () => { const m = { 'jutor-sync-v1': JSON.stringify({ code: A }) }; return Gate.make({ now: () => now, get: (k) => m[k] || null, set: (k, v) => { m[k] = v; }, url: (p) => p, fetch: async (p, o) => {
    if (off) throw new Error('offline'); let v = db[p]; if (o.method === 'PATCH') { const b = JSON.parse(o.body); sent.push(b); db.rk_tejiu = b.rk_tejiu; } else if (p === 'rk_tejiu') reads++; return { ok: true, status: 200, json: async () => (v === undefined ? null : v) }; } }); };
  const rk = page(), ld = page(); await rk.refresh(true); await ld.refresh(true); assert.deepEqual(rk.win, ld.win); const was = Gate.keyOf(rk.win); assert.equal(was, '2027-01-01,2027-01-02');
  assert.deepEqual(await ld.save('2027-01-01', '2027-01-03', was), { ok: true }); const n = reads;
  now += 30000; await rk.tick(); assert.equal(reads, n, '一分鐘內不重讀'); now += 31000; await rk.tick(); assert.equal(rk.win.to, '2027-01-03', '開著不動也會跟上');
  await ld.save('2027-01-01', '2027-01-04', Gate.keyOf(ld.win)); now += 5000; await rk.back(); assert.equal(rk.win.to, '2027-01-04', '切回頁面立刻重讀'); { const k = reads; now += 1000; await rk.back(); assert.equal(reads, k); }
  /* 面板上還是舊的那一份：不寫、帶回新的；再按一次（面板已經換成新的那一份）才寫 */
  const k = sent.length, r = await rk.save('2027-01-01', '2027-01-02', was); assert.equal(r.ok, false); assert.match(r.msg, /2027-01-01～2027-01-04/); assert.equal(sent.length, k); assert.equal(db.rk_tejiu.to, '2027-01-04');
  db.rk_tejiu = null; assert.match((await rk.save('2027-01-01', '2027-01-02', Gate.keyOf(rk.win))).msg, /關閉了/); assert.equal(rk.win, null); assert.deepEqual(await rk.save('2027-01-01', '2027-01-02', ''), { ok: true });
  /* 關閉也一樣：舊面板關不掉別處剛改的新設定 */
  await ld.refresh(true); const see = Gate.keyOf(ld.win); await rk.save('2027-01-01', '2027-01-03', Gate.keyOf(rk.win)); { const k = sent.length, r = await ld.clear(see); assert.equal(r.ok, false); assert.equal(r.stale, true); assert.match(r.msg, /還沒關閉.*2027-01-01～2027-01-03.*再按一次/); assert.equal(sent.length, k); assert.equal(db.rk_tejiu.to, '2027-01-03'); assert.equal(ld.win.to, '2027-01-03'); }
  await rk.save('2027-01-01', '2027-01-02'); assert.equal((await ld.clear()).stale, true, '沒說看到哪一份：用這一頁最後讀到的'); assert.deepEqual(await ld.clear(), { ok: true }); assert.equal(db.rk_tejiu, null); assert.match((await rk.clear()).msg, /關閉了/);
  await rk.save('2027-01-01', '2027-01-02'); assert.equal(sent.at(-1).gm_proof.was, 0, '沒有設定：版本是 0'); db.rk_tejiu.t = 777; await rk.save('2027-01-01', '2027-01-02'); assert.equal(sent.at(-1).gm_proof.was, 777, '附上改的是哪一版');
  off = true; assert.match((await rk.clear()).msg, /連線失敗/); assert.ok(rk.win); assert.match((await rk.save('2027-01-01', '2027-01-09', Gate.keyOf(rk.win))).msg, /連線失敗/); assert.equal(rk.win.to, '2027-01-02');
});
test('開放期間・連線：期間外一般玩家開不了、進不去；GM 可以；期間內大家都行；開打後照打完', () => {
  const j = (r, uid, who = {}, cfg) => O.joinRoom(r, { rid: 'r1', uid, name: uid, now: 0, cfg, ...who }), GM = { gm: true }, OPEN = { open: true };
  let r = rt(j(null, 'ua', {}, { tj: true }).room);                                       /* 記住的設定有 tj 也不生效 */
  assert.ok(!('tj' in r.cfg)); assert.deepEqual(r.mem.ua, { n: 'ua', j: 0, rd: false, at: 0 }); assert.equal(O.setCfg(r, 'ua', { tj: true }, 1).code, 'TJ_MEMBER');
  const o = O.setCfg(r, 'ua', { tj: true }, 1, true); assert.equal(o.room.cfg.tj, T.VER); assert.deepEqual(Object.keys(o.room.mem.ua), ['n', 'j', 'rd', 'at']);      /* 期間內：一般玩家可以開，成員資料不變 */
  r = rt(o.room); assert.ok(j(r, 'ub', OPEN).ok); assert.equal(j(r, 'ub').code, 'TJ_ONLY'); assert.ok(j(r, 'ub', GM).ok); assert.ok(j(r, 'ua').ok, '本來就在房裡的人回得來');
  /* 期間結束、還沒開打：照一般模式開局；房主也能改別的設定、關掉特鳩 */
  r = rt(j(r, 'ub', OPEN).room); assert.ok(O.setCfg(r, 'ua', { tl: 120 }, 2).ok); assert.ok(!('tj' in O.setCfg(r, 'ua', { tj: false }, 2).room.cfg));
  r = rt(O.setCfg(r, 'ua', { fill: false }, 2, true).room); for (const u of ['ua', 'ub']) r = rt(O.setReady(r, u, true, 3).room);
  const late = O.startGame(r, 'ua', { seed: 5, now: 10, pres: PRES }).room; assert.ok(!late.g.tj && !('tj' in late.cfg));
  const on2 = rt(O.startGame(r, 'ua', { seed: 5, now: 10, pres: PRES, open: true }).room); assert.ok(on2.g.tj); assert.equal(O.isTj(on2), true);
  assert.ok(j(on2, 'ub').ok, '開打後期間結束，斷線還能回來'); assert.equal(j(on2, 'uc').code, 'TJ_ONLY'); assert.ok(act(on2, cur(on2), { t: on2.g.tj.offer ? 'pick' : 'draw', k: 0 }).ok);
  /* GM 房：期間外也能開，但混進一般玩家就不能再開 */
  r = rt(j(null, 'ua', GM, { tj: true }).room); assert.equal(r.cfg.tj, T.VER); assert.equal(r.mem.ua.tj, true); assert.ok(rt(j(r, 'ua').room).mem.ua.tj, 'GM 重新整理時標記還在');
  r = rt(O.setCfg(r, 'ua', { tj: false }, 1).room); r = rt(j(r, 'ub').room); assert.equal(O.setCfg(r, 'ua', { tj: true }, 2).code, 'TJ_MEMBER');
  r = rt(j(r, 'ub', GM).room); assert.ok(O.setCfg(r, 'ua', { tj: true }, 3).ok); assert.equal(O.isTj(room()), false);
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
      const a = !human ? { t: 'bot', mv } : mv.action === 'pick' ? { t: 'pick', k: mv.k } : mv.action === 'card' ? { t: 'card', c: mv.c, tile: mv.tile, color: mv.color, target: mv.t } : mv.action === 'play' ? { t: 'play', table: mv.table, hand: mv.hand } : { t: 'draw' };
      const x = act(r, human ? g.seats[s].uid : 'ua', a); assert.ok(x.ok, x.code + JSON.stringify(a).slice(0, 200)); r = x.room;
      const ids = all(r.g).map(C.baseOf); assert.equal(ids.length, 106 + r.g.tj.jn); assert.equal(new Set(ids).size, ids.length);
    }
    assert.equal(r.m.hist[rd - 1].reduce((x, y) => x + y, 0), 0);
    if (rd < 3) { const x = O.act(r, 'ua', { t: 'round', gid: r.g.gid }, r.g.end + 1, PRES); assert.ok(x.ok); r = rt(x.room); assert.ok(r.g.tj); }
  }
  assert.ok(O.matchDone(r) && used > 10 && picks > 10); console.log(`   三局共 ${steps} 步、用卡 ${used} 次、抽卡 ${picks} 次`);
});
test('連線：沉睡回合寫進房間；重連、轉視角後倒數一致；硬送出牌被拒絕；第四回合可以出', () => {
  let r = room({ tj: true }); const s = r.g.turn, me = cur(r); r.g.tj.cards[s] = ['zhaohuan']; r.g.ice = [true, true]; r.g.pool = r.g.pool.concat(r.g.hands[s]).filter((x) => !RUN.includes(x)); r.g.hands[1 - s] = r.g.hands[1 - s].filter((x) => !RUN.includes(x)); r.g.hands[s] = [tl(1, 4), tl(1, 6), r.g.pool.shift()];
  r = act(r, me, { t: 'card', c: 'zhaohuan' }).room; assert.deepEqual(r.g.tj.sl, [3]);
  const ready = () => { if (r.g.tj.offer) r = act(r, cur(r), { t: 'pick', k: 0 }).room; }, send = () => act(r, me, { t: 'play', table: [...r.g.table, RUN], hand: r.g.hands[s].filter((x) => !RUN.includes(x)) });
  for (let k = 1; k <= 3; k++) {
    ready(); r = act(r, cur(r), { t: 'draw' }).room; ready(); assert.equal(cur(r), me);
    const x = send(); assert.equal(x.code, 'BAD_MOVE'); assert.equal(x.rule, 'TJ_ASLEEP'); assert.match(x.msg, /沉睡/);
    const back = rt(O.joinRoom(r, { rid: 'r1', uid: me, name: me, now: 99 }).room); assert.equal(T.asleep(back.g, J), 4 - k); for (const v of [0, 1]) assert.equal(T.asleep({ tj: T.rotate(back.g.tj, v) }, J), 4 - k);
    r = act(r, me, k === 2 ? { t: 'timeout' } : { t: 'draw' }, k === 2 ? r.g.dl + 1 : undefined).room;                /* 逾時自動抽牌也算過了一回合 */
  }
  ready(); r = act(r, cur(r), { t: 'draw' }).room; ready(); assert.equal(T.asleep(r.g, J), 0); const x = send(); assert.ok(x.ok, x.code);
});
test('連線・新舊頁面：舊頁面不認得新房間的標記（當一般模式）；新頁面也不接舊標記；改版前開打的局照舊規則打完整場', () => {
  let r = O.joinRoom(null, { rid: 'r1', uid: 'ua', name: 'a', now: 0, gm: true, cfg: { tj: true, fill: false, rds: 3 } }).room; assert.equal(r.cfg.tj, T.VER); assert.notEqual(r.cfg.tj, true, '舊頁面只認 true');
  assert.ok(!('tj' in O.normRoom({ ...r, cfg: { ...r.cfg, tj: true } }).cfg)); assert.equal(O.setCfg(r, 'ua', { tj: T.VER }, 1).code, 'BAD_ARG');
  r = room({ tj: true, rds: 3 }); for (const k of ['v', 'sl', 'sz']) delete r.g.tj[k]; r.cfg.tj = true; r = rt(r); assert.ok(r.g.tj && O.isTj(r)); const s = r.g.turn; r.g.tj.cards[s] = ['zhaohuan'];
  r = act(r, cur(r), { t: 'card', c: 'zhaohuan' }).room; assert.ok(r.g.hands[s].includes(J)); assert.ok(!('sl' in r.g.tj)); assert.equal(T.asleep(r.g, J), 0);
  r.g.hands[1 - s] = [13, 14, 15]; r.g.ice = [true, true]; r.g.table = []; r = act(r, cur(r), { t: 'play', table: [[13, 14, 15]], hand: [] }).room; assert.equal(r.g.status, 'finished');
  r = rt(O.act(r, 'ua', { t: 'round', gid: r.g.gid }, r.g.end + 1, PRES).room); assert.ok(r.g.tj && !('v' in r.g.tj), '下一局不會中途換規則');
  let f = room({ tj: true, rds: 3 }); f.g.hands[f.g.turn] = [13, 14, 15]; f.g.ice = [true, true]; f = act(f, cur(f), { t: 'play', table: [[13, 14, 15]], hand: [] }).room; f = rt(O.act(f, 'ua', { t: 'round', gid: f.g.gid }, f.g.end + 1, PRES).room); assert.equal(f.g.tj.v, T.VER);
});
test('連線：變色寫進房間、每台裝置一致、重連後不變；該回合不能再出牌', () => {
  let r = room({ tj: true }, ['ua', 'ub', 'uc']); const s = r.g.turn, me = cur(r), x = r.g.hands[s].find((id) => !C.isJoker(id)), color = (C.colorOf(x) + 2) % 4, y = C.dye(x, color); r.g.tj.cards[s] = ['bianse'];
  for (const [a, code] of [[{ tile: x, color: C.colorOf(x) }, 'TJ_BAD_COLOR'], [{ tile: x }, 'TJ_BAD_COLOR'], [{ tile: r.g.hands[(s + 1) % 3][0], color }, 'TJ_BAD_TILE']]) assert.equal(act(r, me, { t: 'card', c: 'bianse', ...a }).code, code);
  const w = JSON.parse(JSON.stringify(r)); w.g.hands[s][0] = 104; for (const h of w.g.hands) h.forEach((id, i) => { if (id === 104 && !(h === w.g.hands[s] && i === 0)) h[i] = 105; }); assert.equal(act(w, me, { t: 'card', c: 'bianse', tile: 104, color }).code, 'TJ_WILD');
  const before = r, got = act(r, me, { t: 'card', c: 'bianse', tile: x, color }); assert.ok(got.ok, got.code); r = got.room;
  assert.deepEqual(r.g.hands[s], before.g.hands[s].map((id) => (id === x ? y : id))); assert.deepEqual([r.g.pool, r.g.table], [before.g.pool, before.g.table]); assert.notEqual(r.g.turn, s); assert.equal(act(r, me, { t: 'draw' }).code, 'NOT_YOUR_TURN');
  for (const u of ['ua', 'ub', 'uc']) assert.deepEqual(rt(O.joinRoom(r, { rid: 'r1', uid: u, name: u, now: 99 }).room).g.hands, r.g.hands, '重連後一致');
});
test('連線：變色不洩漏——除了本人那份手牌，房間資料和「變別張、變別色」時完全相同；廣播只有卡名與座位', () => {
  const r = room({ tj: true }, ['ua', 'ub', 'uc']), s = r.g.turn, me = cur(r); r.g.tj.cards[s] = ['bianse']; const seen = new Set(), now = r.g.ts + 10;
  for (const x of r.g.hands[s].filter((id) => !C.isJoker(id))) for (let color = 0; color < 4; color++) {
    if (color === C.colorOf(x)) continue; const g = O.toDb(act(r, me, { t: 'card', c: 'bianse', tile: x, color }, now).room).g;
    assert.deepEqual(Object.keys(g.last).sort(), ['a', 'an', 'brk', 'c', 'n', 's', 'sm', 't', 'v']); assert.deepEqual([g.last.a, g.last.c, g.last.s, g.last.t, g.last.n], ['card', 'bianse', s, -1, 0]); assert.equal(g.hands[s].length, 14); delete g.hands[s]; seen.add(JSON.stringify(g));
  }
  assert.equal(seen.size, 1);
  for (const o of [0, 1, 2]) if (o !== s) { const a = act(r, me, { t: 'card', c: 'bianse', tile: r.g.hands[s].find((i) => !C.isJoker(i)), color: 0 }, now), b = act(r, me, { t: 'card', c: 'bianse', tile: r.g.hands[s].filter((i) => !C.isJoker(i)).at(-1), color: 1 }, now); if (a.ok && b.ok) assert.deepEqual(T.pub(a.room.g, o), T.pub(b.room.g, o), '電腦對手也分不出來'); }
});
test('連線：變色的牌打出後大家看到的都是新顏色，之後被拆開重組、重連都不會變回來', () => {
  let r = room({ tj: true }); const s = r.g.turn, o = 1 - s, x = tl(0, 6), y = C.dye(x, 2), mine = [tl(2, 4), tl(2, 5), x, tl(3, 1)], his = [tl(0, 6, 1), tl(1, 6), tl(2, 3), tl(3, 13)], bag = new Set([...mine, ...his]);
  r.g.pool = C.createDeck().filter((i) => !bag.has(i)); r.g.hands[s] = mine; r.g.hands[o] = his; r.g.ice = [true, true]; r.g.tj.cards[s] = ['bianse'];
  const ready = () => { if (r.g.tj.offer) r = act(r, cur(r), { t: 'pick', k: 0 }).room; }, go = (a) => { const z = act(r, cur(r), a); assert.ok(z.ok, z.code + z.rule); r = z.room; ready(); };
  go({ t: 'card', c: 'bianse', tile: x, color: 2 }); go({ t: 'draw' }); go({ t: 'play', table: [[tl(2, 4), tl(2, 5), y]], hand: r.g.hands[s].filter((i) => ![tl(2, 4), tl(2, 5), y].includes(i)) }); assert.ok(r.g.table[0].includes(y));
  const next = [[tl(2, 3), tl(2, 4), tl(2, 5)], [y, tl(0, 6, 1), tl(1, 6)]]; go({ t: 'play', table: next, hand: r.g.hands[o].filter((i) => !next.flat().includes(i)) }); assert.equal(C.colorOf(r.g.table.flat().find((i) => C.baseOf(i) === x)), 2);
  const ids = all(r.g).map(C.baseOf); assert.equal(new Set(ids).size, 106 + r.g.tj.jn);
});
test('連線・新舊頁面（變色）：改版前開打的 v2 局照舊規則打完整場，抽不到變色、沉睡照算；舊頁面的 v2 房間當一般模式', () => {
  let r = room({ tj: true, rds: 3 }); assert.ok(!('tj' in O.normRoom({ ...r, cfg: { ...r.cfg, tj: 2 } }).cfg));
  r.g.tj.v = 2; r = rt(r); assert.equal(r.g.tj.v, 2); const s = r.g.turn; r.g.tj.cards[s] = ['zhaohuan']; r = act(r, cur(r), { t: 'card', c: 'zhaohuan' }).room; assert.deepEqual(r.g.tj.sl, [3]);
  r.g.hands[1 - s] = [13, 14, 15]; r.g.ice = [true, true]; r.g.table = []; r = act(r, cur(r), { t: 'play', table: [[13, 14, 15]], hand: [] }).room; r = rt(O.act(r, 'ua', { t: 'round', gid: r.g.gid }, r.g.end + 1, PRES).room); assert.deepEqual([r.g.tj.v, r.g.tj.sl], [2, []]);
});
(async () => { for (const j of jobs) await j(); console.log(count + ' Rummikub tejiu checks passed'); })().catch((e) => { console.error(e); process.exit(1); });
