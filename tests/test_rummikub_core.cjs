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

test('幼年：可出多組、把單張一般牌接到桌面牌組（接牌行為不變）', () => {
  const view = mk([[T(B, 4), T(B, 5), T(B, 6)]], [T(B, 7), T(R, 9), T(B, 9), T(O, 9), T(R, 1), T(R, 2), T(R, 3), J1]);
  const mv = aiChooseMove(view, 'easy'); assert.equal(mv.action, 'play'); assert.ok(validateTurn(view, mv).ok);
  assert.ok(mv.table.some((m) => m.includes(T(B, 7)) && m.includes(T(B, 4))), '接到既有順子');
  assert.ok(mv.table.some((m) => [T(R, 9), T(B, 9), T(O, 9)].every((x) => m.includes(x))), '手牌自成同號組');
});
test('幼年：會用手牌 Joker 直接組新牌組', () => {
  const view = mk([], [T(R, 4), T(R, 6), J1, T(B, 9), T(K, 2)]);
  const mv = aiChooseMove(view, 'easy'); assert.equal(mv.action, 'play'); assert.ok(validateTurn(view, mv).ok);
  assert.ok(mv.table.some((m) => m.includes(J1) && m.includes(T(R, 4)) && m.includes(T(R, 6))), 'R4-Joker-R6');
  const v2 = mk([], [T(R, 7), T(B, 7), J2, T(K, 1)]);
  const m2 = aiChooseMove(v2, 'easy'); assert.equal(m2.action, 'play'); assert.ok(m2.table.flat().includes(J2));
  assert.ok(validateTurn(v2, m2).ok);
  /* 破冰計分照舊：Joker 計其代替的點數，不夠 30 就抽牌 */
  const v3 = mk([], [T(R, 1), T(R, 2), J1, T(B, 9)], false);
  assert.equal(aiChooseMove(v3, 'easy').action, 'draw');
  const v4 = mk([], [T(R, 10), T(R, 12), J1, T(B, 9)], false);       /* 10+11+12=33 */
  const m4 = aiChooseMove(v4, 'easy'); assert.equal(m4.action, 'play'); assert.ok(validateTurn(v4, m4).ok);
});
test('幼年：不取場上 Joker、不把 Joker 接到既有牌組', () => {
  const t1 = [[T(R, 5), J1, T(R, 7)]];
  const v1 = mk(t1, [T(R, 6), T(B, 9), T(O, 9)]);
  const m1 = aiChooseMove(v1, 'easy');
  const tbl = m1.action === 'play' ? m1.table : t1;
  assert.ok(t1[0].every((x) => tbl.find((m) => m.includes(J1)).includes(x)), '場上 Joker 仍留在原組（只可能被接牌，不會被取走）');
  assert.equal(tbl.filter((m) => m.includes(J1)).length, 1);
  const orig = [T(R, 4), T(R, 5), T(R, 6)];
  const v2 = mk([orig], [J2, T(K, 1)]);                              /* 手上 Joker 只能接到既有順子才打得出去 */
  const m2 = aiChooseMove(v2, 'easy');
  if (m2.action === 'play') assert.ok(!m2.table.some((m) => m.includes(J2) && m.some((x) => orig.includes(x))));
  assert.ok(m2.action === 'draw');
  /* 其他難度的 Joker 能力不變：青年基底會把手牌 Joker 打出 */
  const m3 = aiChooseMove(mk([], [T(R, 4), T(R, 6), J1, T(B, 9)]), 'normal');
  assert.ok(m3.action === 'play' && m3.table.flat().includes(J1));
});
test('牌組：106 張＝104 張數字牌＋恰好 2 張 Joker，編號不衝突', () => {
  const d = C.createDeck();
  assert.equal(d.length, 106); assert.equal(new Set(d).size, 106);
  assert.deepEqual(d.filter(C.isJoker), [104, 105]); assert.deepEqual(C.JOKER_IDS, [104, 105]);
  const nums = d.filter((x) => !C.isJoker(x));
  assert.equal(nums.length, 104);
  for (let c = 0; c < 4; c++) for (let n = 1; n <= 13; n++) assert.equal(nums.filter((x) => C.colorOf(x) === c && C.numOf(x) === n).length, 2, `${c}/${n} 各兩張`);
  assert.ok(d.every(C.isTileId)); assert.equal(C.layoutMeld([T(R, 4), J1, T(R, 6)]).length, 3);
});
test('Joker 全流程：洗牌發牌／抽牌／存檔還原／AI 整局都不遺失、不複製', () => {
  const total = (s) => [...s.pool, ...s.table.flat(), ...s.hands.flat()];
  const ok = (s) => { const a = total(s); assert.equal(a.length, 106); assert.equal(new Set(a).size, 106); assert.ok(a.includes(104) && a.includes(105)); };
  let withJoker = 0;
  for (let seed = 1; seed <= 400; seed++) { const g = newGame({ players: 4, seed }); ok(g); if (g.hands[0].some(C.isJoker)) withJoker++; }
  assert.ok(withJoker > 60 && withJoker < 140, '約 25% 的開局手牌有 Joker：' + withJoker);   /* 理論 24.8%，整局沒看到是機率 */
  /* 固定種子：Joker 一定進手牌，可打出 */
  let seed = 1; while (!newGame({ players: 4, seed }).hands[0].some(C.isJoker)) seed++;
  let g = newGame({ players: 4, seed });
  assert.ok(g.hands[0].includes(104) || g.hands[0].includes(105));
  /* 抽牌：牌堆頂是 Joker 時，抽到手牌 */
  const g2 = newGame({ players: 4, seed: 5 }); g2.pool = g2.pool.filter((x) => x !== 104); g2.hands = g2.hands.map((h) => h.filter((x) => x !== 104)); g2.pool.push(104);
  const dr = applyDraw(g2); assert.ok(dr.hands[0].includes(104)); ok(dr);
  /* 存檔還原：JSON 往返相同 */
  const back = JSON.parse(JSON.stringify(dr)); assert.deepEqual(back, dr); ok(back);
  /* 強制發牌：手牌含 Joker，能組牌打出，場上保留 */
  const f = newGame({ players: 4, seed: 9 }); const view = { table: [], hand: [T(R, 4), T(R, 6), 104, T(B, 9)], iceBroken: true };
  const mv = aiChooseMove(view, 'easy'); assert.ok(mv.action === 'play' && mv.table.flat().includes(104));
  /* AI 整局（四種難度組合）：每回合張數與 2 張 Joker 守恆 */
  for (const seedX of [3, 8, 21, 77]) {
    let st = newGame({ players: 4, seed: seedX }); const lv = ['easy', 'normal', 'easy', 'normal'];
    for (let i = 0; i < 800 && st.status === 'playing'; i++) {
      const mvx = aiChooseMove(viewOf(st, st.turn), lv[st.turn]);
      if (mvx.action === 'play') { const r = applyPlay(st, mvx); assert.ok(r.ok, r.code); st = r.state; } else st = applyDraw(st);
      ok(st);
    }
  }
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
test('單人排行榜分榜：只收標準破冰的一局／三局 × 三位對手中最弱的難度（幼年／青年／成年／大師）', () => {
  const M3 = ['master', 'master', 'master'];
  assert.equal(C.soloBoard(30, M3), 'i30_d3', '局數省略＝一局，沿用原本的分榜 id');
  assert.equal(C.soloBoard(30, M3, 1), 'i30_d3');
  assert.equal(C.soloBoard(30, M3, 3), 'i30_d3_r3');
  assert.equal(C.soloBoard(30, ['master', 'easy', 'hard'], 3), 'i30_d0_r3');
  assert.equal(C.soloBoard(30, M3, 5), null, '五局不列入排行榜');
  assert.equal(C.soloBoard(0, ['hard', 'master', 'hard']), null, '免破冰點數不列入排行榜');
  assert.equal(C.soloBoard(0, M3, 3), null);
  assert.equal(C.soloBoard(30, ['easy', 'mid']), null);
  assert.equal(C.soloBoard(15, ['easy', 'mid', 'hard']), null);
  assert.equal(C.SOLO_BOARDS.length, 8);
  assert.ok(C.SOLO_BOARDS.every(C.isSoloBoard));
  assert.deepEqual(C.SOLO_BOARDS, ['i30_d3', 'i30_d2', 'i30_d1', 'i30_d0', 'i30_d3_r3', 'i30_d2_r3', 'i30_d1_r3', 'i30_d0_r3']);
  for (const bad of ['online', 'i0_d1', 'i0_d3', 'i30_d4', 'i30_d3_r5', 'i30_d3_r1', 'i30_d3_r3x']) assert.equal(C.isSoloBoard(bad), false, bad);
  assert.equal(C.boardRounds('i30_d2'), 1); assert.equal(C.boardRounds('i30_d2_r3'), 3); assert.equal(C.boardLevel('i30_d2_r3'), 2);
  assert.equal(C.soloBoardName('i30_d3'), '一局・全大師');
  assert.equal(C.soloBoardName('i30_d1_r3'), '三局・青年以上');
  assert.equal(C.soloBoardName('i30_d0'), '一局・幼年以上');
  assert.equal(C.soloBoardName('i0_d1'), '');
  assert.deepEqual(C.MATCH_ROUNDS, [1, 3, 5]);
  assert.deepEqual(C.RANK_ROUNDS, [1, 3]);
  assert.ok(C.isMatchRounds(5) && !C.isMatchRounds(2) && !C.isMatchRounds('3'));
});
console.log(`${tests} Rummikub core checks passed`);
