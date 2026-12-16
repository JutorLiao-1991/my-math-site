const assert = require('node:assert/strict');
const C = require('../games/rummikub_core.js');
const H = require('../games/rummikub_hard.js');
const { makeTileId: T, validateTurn, newGame, applyPlay, applyDraw, viewOf, aiChooseMove, mulberry32 } = C;
const R = 0, B = 1, Y = 2, K = 3, JK = 104;
const mk = (table, hand, iceBroken = true) => ({ table, hand, iceBroken });
let tests = 0;
function test(name, fn) { fn(); tests++; console.log('ok ' + name); }
const nextOf = H.nextOf;
const hard = (v, o = {}) => H.aiChooseMoveHard(v, { timeLimitMs: 1500, ...o });
function expectOk(v, next) { const r = validateTurn(v, next); assert.equal(r.ok, true, JSON.stringify(r)); }

test('需拆順子才打得出的牌（拆 4567 借 7 組同號組）', () => {
  const v = mk([[T(R, 4), T(R, 5), T(R, 6), T(R, 7)], [T(B, 10), T(Y, 10), T(K, 10)]], [T(B, 7), T(Y, 7)]);
  let st; const mv = hard(v, { onStats: (s) => { st = s; } });
  const next = nextOf(mv); assert.ok(next, '應找到出牌方案');
  assert.equal(next.hand.length, 0); expectOk(v, next); assert.equal(st.usedHard, true);
  assert.equal(nextOf(aiChooseMove(v, 'normal')), null, '普通 AI 打不出這手');
});
test('拆同號組接順子（同時動兩組）', () => {
  const v = mk([[T(R, 5), T(B, 5), T(Y, 5), T(K, 5)], [T(R, 6), T(R, 7), T(R, 8)]], [T(R, 4)]);
  const next = nextOf(hard(v)); assert.ok(next); assert.equal(next.hand.length, 0); expectOk(v, next);
});
test('桌面 Joker 取出重用', () => {
  const v = mk([[T(R, 5), JK, T(R, 7)]], [T(R, 6), T(B, 9), T(Y, 9)]);
  const next = nextOf(hard(v)); assert.ok(next); assert.equal(next.hand.length, 0); expectOk(v, next);
});
test('破冰前退回普通 AI', () => {
  const v = mk([[T(R, 10), T(R, 11), T(R, 12)]], [T(B, 10), T(Y, 10), T(K, 10)], false);
  let st; const mv = hard(v, { onStats: (s) => { st = s; } });
  assert.equal(st.fallback, 'ice-not-broken'); const next = nextOf(mv); if (next) expectOk(v, next);
});
test('逾時（假時鐘）退回普通 AI 且結果合法', () => {
  let t = 0; const now = () => (t += 1000);
  const v = mk([[T(B, 10), T(Y, 10), T(K, 10)]], [T(R, 10)]);
  let st; const mv = hard(v, { timeLimitMs: 500, now, onStats: (s) => { st = s; } });
  assert.equal(st.timedOut, true); assert.equal(st.usedHard, false);
  const next = nextOf(mv); if (next) expectOk(v, next);
});
test('大桌面真實時間盒不卡死', () => {
  const table = [];
  for (const [c, copy] of [[R, 0], [B, 0], [Y, 0], [K, 0], [R, 1], [B, 1]]) table.push(Array.from({ length: 13 }, (_, i) => T(c, i + 1, copy)));
  const hand = [1, 3, 5, 7, 9, 11, 13].map((n) => T(Y, n, 1)).concat([2, 4, 6, 8, 10, 12].map((n) => T(K, n, 1)), [JK]);
  const v = mk(table, hand); let st; const t0 = performance.now();
  const mv = hard(v, { timeLimitMs: 200, onStats: (s) => { st = s; } });
  assert.ok(performance.now() - t0 < 3000); assert.ok(st.elapsedMs < 3000);
  const next = nextOf(mv); if (next) expectOk(v, next);
});
test('免破冰規則下仍遵守：iceBreakPoints 傳進去不影響已破冰的重組', () => {
  const v = { ...mk([[T(R, 4), T(R, 5), T(R, 6), T(R, 7)]], [T(B, 7), T(Y, 7)]), iceBreakPoints: 0 };
  const next = nextOf(hard(v)); assert.ok(next); expectOk(v, next);
});
test('四人對戰（一位困難、兩位普通、一位簡單）：守恆、全程合法、必定收尾', () => {
  for (const seed of [11, 99]) {
    let s = newGame({ players: 4, seed }); const rng = mulberry32(seed + 5), lv = ['hard', 'normal', 'easy', 'normal'];
    let hardUsed = 0;
    for (let i = 0; i < 1500 && s.status === 'playing'; i++) {
      const view = viewOf(s, s.turn);
      const mv = lv[s.turn] === 'hard' ? H.aiChooseMoveHard(view, { timeLimitMs: 150, onStats: (st) => { if (st.usedHard) hardUsed++; } }) : aiChooseMove(view, lv[s.turn], rng);
      if (mv.action === 'play') { const r = applyPlay(s, mv); assert.ok(r.ok, r.code); s = r.state; } else s = applyDraw(s);
      assert.equal(s.pool.length + s.table.flat().length + s.hands.reduce((a, h) => a + h.length, 0), 106);
    }
    assert.ok(s.table.every((m) => C.isValidMeld(m)));
  }
});
console.log(`${tests} Rummikub hard-AI checks passed`);
