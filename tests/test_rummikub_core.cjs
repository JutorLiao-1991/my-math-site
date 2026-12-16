const assert = require('node:assert/strict');
const C = require('../games/rummikub_core.js');
const { makeTileId: T, analyzeMeld, isValidMeld, validateTurn, scoreRound, newGame, applyPlay, applyDraw, viewOf, aiChooseMove, mulberry32, checkDraft, layoutMeld, stalemateWinner } = C;
const J1 = 104, J2 = 105, R = 2, B = 1, K = 0, O = 3;
let tests = 0;
function test(name, fn) { fn(); tests++; console.log('ok ' + name); }
const mk = (table, hand, iceBroken = true) => ({ table, hand, iceBroken });
const fails = (v, next, code) => { const r = validateTurn(v, next); assert.equal(r.ok, false); assert.equal(r.code, code); };

test('順子與同號組判定', () => {
  assert.ok(isValidMeld([T(R, 3), T(R, 4), T(R, 5)]));
  assert.ok(isValidMeld([T(R, 5), T(B, 5), T(K, 5), T(O, 5)]));
  assert.equal(isValidMeld([T(R, 5), T(R, 5, 1), T(R, 6)]), false);
  assert.equal(isValidMeld([T(R, 13), T(R, 1), T(R, 2)]), false);
  assert.equal(isValidMeld([T(R, 3), T(B, 4), T(R, 5)]), false);
  assert.equal(isValidMeld([]), false);
  assert.equal(isValidMeld(['5', 1, 2]), false);
});

test('Joker 替代與點數；analyzeMeld 不改動入參', () => {
  assert.equal(analyzeMeld([T(R, 3), J1, T(R, 5)]).points, 12);
  assert.equal(analyzeMeld([T(R, 10), J1, T(R, 12)]).points, 33);
  assert.equal(analyzeMeld([J1, T(R, 12), T(R, 13)]).points, 36);
  assert.equal(analyzeMeld([T(R, 5), T(B, 5), J1]).points, 15);
  assert.equal(isValidMeld([J1, J2, T(R, 7)]), true);
  assert.equal(isValidMeld([J1, J2, J1]), false);
  const m = [T(R, 5), T(R, 3), T(R, 4)], c = m.slice(); analyzeMeld(m); assert.deepEqual(m, c);
});

test('layoutMeld：順子由小到大，Joker 標出代表數字', () => {
  const l = layoutMeld([T(R, 7), J1, T(R, 5)]);
  assert.deepEqual(l.map((x) => x.num), [5, 6, 7]);
  assert.equal(l[1].id, J1);
});

test('破冰：不足被拒、達 30 通過、Joker 依替代值計', () => {
  const low = mk([], [T(R, 5), T(R, 6), T(R, 7), T(K, 1)], false);
  fails(low, { table: [[T(R, 5), T(R, 6), T(R, 7)]], hand: [T(K, 1)] }, 'ICE_POINTS');
  const v2 = mk([], [T(R, 10), J1, T(R, 12), T(K, 1)], false);
  assert.ok(validateTurn(v2, { table: [[T(R, 10), J1, T(R, 12)]], hand: [T(K, 1)] }).ok);
});

test('破冰：不可動桌牌、不可借桌牌湊點', () => {
  const table = [[T(R, 10), T(R, 11), T(R, 12), T(R, 13)]];
  fails(mk(table, [T(B, 10), T(O, 10)], false), { table: [[T(R, 11), T(R, 12), T(R, 13)], [T(R, 10), T(B, 10), T(O, 10)]], hand: [] }, 'ICE_TOUCHED_TABLE');
  const v = mk(table, [T(B, 10), T(O, 10), T(K, 10)], false);
  const ok = validateTurn(v, { table: [...table, [T(B, 10), T(O, 10), T(K, 10)]], hand: [] });
  assert.ok(ok.ok); assert.equal(ok.points, 30); assert.equal(ok.iceBreakNow, true);
  fails(mk(table, [T(B, 9), T(O, 9), T(K, 9)], false), { table: [...table, [T(B, 9), T(O, 9), T(K, 9)]], hand: [] }, 'ICE_POINTS');
});

test('桌面重組：拆順子借牌、拆同號組接順子', () => {
  const v = mk([[T(R, 4), T(R, 5), T(R, 6), T(R, 7)]], [T(B, 7), T(K, 7), T(O, 1)]);
  assert.ok(validateTurn(v, { table: [[T(R, 4), T(R, 5), T(R, 6)], [T(R, 7), T(B, 7), T(K, 7)]], hand: [T(O, 1)] }).ok);
  const v2 = mk([[T(R, 5), T(B, 5), T(O, 5), T(K, 5)], [T(R, 6), T(R, 7), T(R, 8)]], [T(R, 4)]);
  assert.ok(validateTurn(v2, { table: [[T(B, 5), T(O, 5), T(K, 5)], [T(R, 4), T(R, 5), T(R, 6), T(R, 7), T(R, 8)]], hand: [] }).ok);
});

test('作弊與錯誤：牌消失、重複、桌牌回手、空組、未知牌、沒出牌', () => {
  const v = mk([[T(R, 4), T(R, 5), T(R, 6), T(R, 7)]], [T(B, 7), T(K, 7), T(O, 1)]);
  const base = [[T(R, 4), T(R, 5), T(R, 6)], [T(R, 7), T(B, 7), T(K, 7)]];
  fails(v, { table: base, hand: [] }, 'MISSING_TILE');
  fails(v, { table: base, hand: [T(O, 1), T(B, 7)] }, 'DUPLICATE_TILE');
  fails(v, { table: [[T(R, 4), T(R, 5), T(R, 6)]], hand: [T(R, 7), T(B, 7), T(K, 7), T(O, 1)] }, 'TABLE_TO_HAND');
  fails(v, { table: [[], ...base], hand: [T(O, 1)] }, 'EMPTY_MELD');
  fails(v, { table: [[T(R, 4), T(R, 5), T(R, 6), T(R, 7), T(R, 8)]], hand: [T(B, 7), T(K, 7), T(O, 1)] }, 'UNKNOWN_TILE');
  fails(v, { table: [[T(R, 4), T(R, 5), T(R, 6)], [T(R, 7), T(B, 7)]], hand: [T(K, 7), T(O, 1)] }, 'INVALID_MELD');
  const v2 = mk([[T(R, 4), T(R, 5), T(R, 6), T(R, 7), T(R, 8), T(R, 9)]], [T(K, 1)]);
  fails(v2, { table: [[T(R, 4), T(R, 5), T(R, 6)], [T(R, 7), T(R, 8), T(R, 9)]], hand: [T(K, 1)] }, 'NO_TILE_PLAYED');
  assert.equal(validateTurn(v, null).code, 'BAD_SHAPE');
  assert.equal(validateTurn(v, { table: [['x']], hand: [] }).code, 'UNKNOWN_TILE');
});

test('Joker 拆組：重用通過；留在不合法組、回手牌被拒', () => {
  const v = mk([[T(R, 5), J1, T(R, 7)]], [T(R, 6), T(B, 9), T(O, 9)]);
  assert.ok(validateTurn(v, { table: [[T(R, 5), T(R, 6), T(R, 7)], [T(B, 9), T(O, 9), J1]], hand: [] }).ok);
  const v2 = mk([[T(R, 5), J1, T(R, 7)]], [T(R, 6), T(B, 9)]);
  fails(v2, { table: [[T(R, 5), T(R, 6), T(R, 7)], [T(B, 9), J1]], hand: [] }, 'INVALID_MELD');
  fails(v2, { table: [[T(R, 5), T(R, 6), T(R, 7)]], hand: [T(B, 9), J1] }, 'TABLE_TO_HAND');
});

test('checkDraft：只回旗標；破冰進度；canDraw', () => {
  const table = [[T(R, 10), T(R, 11), T(R, 12), T(R, 13)]];
  const v = mk(table, [T(B, 10), T(O, 10), T(K, 10)], false);
  const r1 = checkDraft(v, { table: [...table, [T(B, 10), T(O, 10)]], hand: [T(K, 10)] });
  assert.equal(r1.canSubmit, false);
  assert.equal(r1.melds[1].status, 'bad');
  assert.equal(r1.ice.points, 0);
  assert.equal(r1.canDraw, false);
  const r0 = checkDraft(v, { table: table.map((m) => m.slice()), hand: v.hand.slice() });
  assert.equal(r0.canDraw, true);
  const r2 = checkDraft(v, { table: [...table, [T(B, 10), T(O, 10), T(K, 10)], []], hand: [] });
  assert.equal(r2.canSubmit, true); assert.equal(r2.melds[2].status, 'empty'); assert.equal(r2.ice.points, 30);
  assert.ok(!JSON.stringify(r1).includes('還差'));
});

test('計分：Joker 計 30，零和', () => {
  assert.deepEqual(scoreRound([[], [T(R, 5), J1], [T(B, 10)]], 0), [45, -35, -10]);
});

test('僵局：點數最低勝，平手取張數少，再平手取座位在前', () => {
  assert.equal(stalemateWinner([[T(R, 5)], [T(R, 2)], [T(R, 9)]]), 1);
  assert.equal(stalemateWinner([[T(R, 5), T(R, 1)], [T(R, 6)]]), 1);
  assert.equal(stalemateWinner([[T(R, 6)], [T(B, 6)]]), 0);
  let s = newGame({ players: 2, seed: 1 }); s.pool = [];
  s = applyDraw(s); assert.equal(s.status, 'playing'); s = applyDraw(s);
  assert.equal(s.status, 'finished'); assert.equal(s.stalemate, true);
});

test('抽牌立刻進手牌；牌堆空視為 pass', () => {
  const s = newGame({ players: 4, seed: 3 }), n = s.hands[0].length;
  const s2 = applyDraw(s);
  assert.equal(s2.hands[0].length, n + 1); assert.equal(s2.turn, 1); assert.equal(s.hands[0].length, n);
});

test('AI：有解就出且通過驗證；破冰不足則抽牌', () => {
  const view = mk([], [T(R, 10), T(R, 11), T(R, 12), T(B, 3)], false);
  const mv = aiChooseMove(view, 'normal');
  assert.equal(mv.action, 'play'); assert.ok(validateTurn(view, mv).ok);
  assert.equal(aiChooseMove(mk([], [T(R, 1), T(R, 2), T(R, 3), T(B, 9)], false), 'normal').action, 'draw');
  assert.equal(aiChooseMove(view, 'easy').action, 'play');                 /* 幼年不再裝傻 */
});

test('四個 AI 自動對戰：牌數守恆 106、出牌皆合法、必定收尾', () => {
  for (const seed of [42, 7, 2026]) {
    let s = newGame({ players: 4, seed });
    const rng = mulberry32(seed + 1), lv = ['normal', 'easy', 'normal', 'easy'];
    for (let i = 0; i < 1500 && s.status === 'playing'; i++) {
      const mv = aiChooseMove(viewOf(s, s.turn), lv[s.turn], rng);
      if (mv.action === 'play') { const r = applyPlay(s, mv); assert.ok(r.ok, r.code); s = r.state; } else s = applyDraw(s);
      assert.equal(s.pool.length + s.table.flat().length + s.hands.reduce((a, h) => a + h.length, 0), 106);
    }
    assert.ok(s.table.every((m) => isValidMeld(m)));
  }
});

test('開局規則「免破冰點數」：首次出牌只要全用自己的牌，點數不拘；仍不可動／借桌牌', () => {
  const table = [[T(R, 10), T(R, 11), T(R, 12), T(R, 13)]];
  const v = { ...mk(table, [T(B, 2), T(O, 2), T(K, 2)], false), iceBreakPoints: 0 };
  const ok = validateTurn(v, { table: [...table, [T(B, 2), T(O, 2), T(K, 2)]], hand: [] });
  assert.ok(ok.ok); assert.equal(ok.iceBreakNow, true);
  assert.equal(validateTurn({ ...v, iceBreakPoints: 30 }, { table: [...table, [T(B, 2), T(O, 2), T(K, 2)]], hand: [] }).code, 'ICE_POINTS');
  const v2 = { ...mk(table, [T(B, 10), T(O, 10)], false), iceBreakPoints: 0 };
  fails(v2, { table: [[T(R, 11), T(R, 12), T(R, 13)], [T(R, 10), T(B, 10), T(O, 10)]], hand: [] }, 'ICE_TOUCHED_TABLE');
  assert.equal(checkDraft(v, { table: [...table, [T(B, 2), T(O, 2), T(K, 2)]], hand: [] }).ice.required, 0);
  const g = newGame({ seed: 5, iceBreakPoints: 0 });
  assert.equal(viewOf(g, 0).iceBreakPoints, 0);
  const weak = { table: [], iceBroken: false, iceBreakPoints: 0, hand: [T(R, 1), T(R, 2), T(R, 3), T(B, 9)] };
  assert.equal(aiChooseMove(weak, 'normal').action, 'play');            /* 標準規則下同一手牌只能抽牌 */
});

test('幼年：不用 Joker、可出多組並把單張接到桌面牌組', () => {
  const view = mk([[T(B, 4), T(B, 5), T(B, 6)]], [T(B, 7), T(R, 9), T(B, 9), T(O, 9), T(R, 1), T(R, 2), T(R, 3), J1]);
  const mv = aiChooseMove(view, 'easy'); assert.equal(mv.action, 'play'); assert.ok(validateTurn(view, mv).ok);
  assert.ok(!mv.table.flat().includes(J1), '幼年不碰 Joker');
  assert.ok(mv.table.some((m) => m.includes(T(B, 7)) && m.includes(T(B, 4))), '接到既有順子');
  assert.equal(mv.hand.length, 1);
});
test('青年基底：手牌 Joker 自己組牌（兩張 Joker 配一張真牌也行）', () => {
  const view = mk([], [T(R, 4), T(R, 6), J1, T(B, 9), T(O, 9), T(K, 2)]);
  const mv = aiChooseMove(view, 'normal'); assert.equal(mv.action, 'play'); assert.ok(validateTurn(view, mv).ok);
  assert.ok(mv.table.flat().includes(J1), '應打出 Joker');
  const v2 = mk([], [T(R, 5), J1, J2, T(K, 1)]);
  const m2 = aiChooseMove(v2, 'normal'); assert.equal(m2.action, 'play'); assert.ok(validateTurn(v2, m2).ok); assert.equal(m2.hand.length, 1);
});
test('brokenOriginals / planTable：接牌不算拆；拆開與新牌組分步', () => {
  const a = [T(R, 4), T(R, 5), T(R, 6)], b = [T(B, 9), T(O, 9), T(K, 9)];
  const t1 = [[...a, T(R, 7)], b];
  assert.deepEqual(C.brokenOriginals([a, b], t1), []);
  let pl = C.planTable([a, b], t1); assert.deepEqual(pl.broken, []); assert.equal(pl.steps.length, 1);
  assert.deepEqual(pl.steps[0].bases, [0]); assert.deepEqual(pl.steps[0].moving, [T(R, 7)]);
  const c = [T(R, 5), T(B, 5), T(O, 5)], d = [T(R, 6), T(B, 6), T(O, 6)];
  const t3 = [[T(R, 4), T(R, 5), T(R, 6), T(R, 7)], [T(B, 5), T(O, 5), T(K, 5)], [T(B, 6), T(O, 6), T(K, 6)]];
  pl = C.planTable([c, d], t3); assert.deepEqual(pl.broken, [0, 1]); assert.equal(pl.steps.length, 3);
  assert.ok(pl.steps.every((st) => st.bases.length === 0));
  assert.equal(pl.steps.flatMap((st) => st.moving).length, 10);
});
test('對手命名：座位固定（小廖／小鳩／小特）× 四種難度前綴；同難度不編號', () => {
  assert.deepEqual(C.BOT_SEATS, ['小廖', '小鳩', '小特']);
  assert.deepEqual(C.BOT_STAGES.map((b) => b.stage), ['幼年', '青年', '成年', '大師']);
  const pre = { easy: '幼年', mid: '青年', hard: '成年', master: '大師' };
  C.BOT_SEATS.forEach((seat, i) => {
    for (const lv of Object.keys(pre)) {
      const lvs = [null, null, null]; lvs[i] = lv;
      assert.equal(C.botNames(lvs)[i], pre[lv] + seat);
    }
  });
  assert.deepEqual(C.botNames(['easy', 'hard', 'master']), ['幼年小廖', '成年小鳩', '大師小特']);
  for (const lv of ['easy', 'mid', 'hard', 'master']) {
    const n = C.botNames([lv, lv, lv]);
    assert.equal(new Set(n).size, 3); assert.ok(n.every((x) => !/\d/.test(x)), '同難度不加編號');
  }
  assert.deepEqual(C.botNames(['easy', null, null]), ['幼年小廖', null, null]);
});
test('botsComplete：三位都選且合法才算完成', () => {
  assert.equal(C.botsComplete(['easy', 'mid', 'hard']), true);
  assert.equal(C.botsComplete(['master', 'master', 'master']), true);
  assert.equal(C.botsComplete(['easy', null, 'hard']), false);
  assert.equal(C.botsComplete(['easy', 'mid']), false);
  assert.equal(C.botsComplete(['easy', 'mid', 'god']), false);
  assert.equal(C.botsComplete(null), false);
});
console.log(`${tests} Rummikub core checks passed`);
