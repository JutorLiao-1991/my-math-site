/* 黑白棋、西瓜棋、十字戲：規則引擎測試。用法：node tests/test_board_games.cjs [emoji|reversi|watermelon|ludo] */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path');
const load = n => require(path.join(__dirname, '../games', n + '_engine.js'));
/* 固定種子的亂數，測試結果可重現 */
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const suites = {
  emoji() {
    const J = require(path.join(__dirname, '../games/emoji_reactions.js'));
    assert.deepEqual(J.EMOJIS, ['👍', '😂', '😢', '🤔', '😴', '🔥', '❤️', '🙏', '🦔', '❓', '❗️', '😡', '😊', '🤷']);
    assert.equal(J.normalize('\u2757'), '❗️'); assert.equal(J.normalize('\u2764'), '❤️'); assert.deepEqual(['😊', '🤷'].map(J.normalize), ['😊', '🤷']); for (const bad of ['', 'hi', '<b>', '💩', '👍👍', '😱', '👏', '🎉', null, undefined, {}]) assert.equal(J.normalize(bad), null);
    const g = J.limiter(2000); assert.deepEqual([g.hit('a', 0), g.hit('a', 1999), g.hit('b', 1999), g.hit('a', 2000), g.hit('a', 3999)], ['new', 'swap', 'new', 'new', 'swap']); g.clear(); assert.equal(g.hit('a', 4000), 'new');
  },
  reversi() {
    const E = load('reversi'), p = E.start();
    assert.deepEqual(E.legal(p).map(E.name).sort(), ['c4', 'd3', 'e6', 'f5']);
    /* 公認的 perft 節點數，一次驗證夾子、八方向與翻面 */
    const perft = (q, d) => d === 0 ? 1 : E.legal(q).reduce((n, m) => n + perft(E.play(q, m), d - 1), 0);
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(d => perft(p, d)), [4, 12, 56, 244, 1396, 8200]);
    assert.throws(() => E.play(p, 0));
    /* 停一手：黑走 c1 後白無步可走、黑還能走，仍輪到黑 */
    const b = new Array(64).fill(0); b[0] = 1; b[1] = -1; b[56] = 1; b[57] = -1;
    const q = E.play({ b, side: 1, passed: false }, 2);
    assert.equal(q.passed, true); assert.equal(q.side, 1); assert.equal(E.status(q).over, false);
    const r = E.play(q, 58); assert.equal(r.passed, false); assert.deepEqual([E.status(r).over, E.status(r).winner], [true, 1]); // 沒下滿也能終局
    const even = new Array(64).fill(1).fill(-1, 32); assert.equal(E.status({ b: even, side: 1 }).winner, 0);
    const rnd = rng(7);
    for (let g = 0; g < 60; g++) {
      let s = E.start(), n = 0;
      while (!E.status(s).over) { const before = E.count(s), ms = E.legal(s); assert.ok(ms.length); s = E.play(s, ms[Math.floor(rnd() * ms.length)]); assert.equal(E.count(s).empty, before.empty - 1); assert.ok(++n <= 60); }
      const c = E.count(s); assert.equal(E.status(s).winner, Math.sign(c.black - c.white));
    }
    ai(E, rnd);
    /* 有角就搶 */
    const cb = new Array(64).fill(0); cb[1] = -1; cb[2] = 1; cb[27] = -1; cb[28] = 1;
    for (const level of [2, 3, 4]) assert.equal(E.think({ b: cb, side: 1 }, { level, time: 200 }), 0);
  },
  watermelon() {
    const E = load('watermelon'), p = E.start();
    assert.equal(E.N, 21); assert.equal(E.EDGES.length, 36); assert.equal(new Set(E.LABEL).size, 21);
    E.ADJ.forEach((a, i) => { assert.equal(new Set(a).size, a.length); a.forEach(j => assert.ok(E.ADJ[j].includes(i))); });
    assert.equal(E.count(p, 1), 6); assert.equal(E.count(p, -1), 6);
    /* 六子確實是離自己最近的六點（最靠下／最靠上） */
    const byY = E.POS.map((q, i) => [q[1], i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
    assert.deepEqual(byY.slice(0, 6).sort((a, b) => a - b), [...E.HOME[1]].sort((a, b) => a - b));
    assert.deepEqual(byY.slice(-6).sort((a, b) => a - b), [...E.HOME[-1]].sort((a, b) => a - b));
    for (const m of E.legal(p)) assert.ok(E.ADJ[E.from(m)].includes(E.to(m)) && !p.b[E.to(m)]);
    /* 圍死單子：白在 6（上方端點），鄰點 5、7、8；黑走到最後一口氣 */
    const mk = (black, white, side = 1) => { const b = new Array(21).fill(0); black.forEach(s => b[s] = 1); white.forEach(s => b[s] = -1); return { b, side, quiet: 9 }; };
    let q = E.play(mk([7, 8, 1], [6, 14, 15, 16]), E.enc(1, 5)); assert.deepEqual(q.cap, [6]); assert.equal(q.quiet, 0); assert.equal(E.status(q).over, false);
    /* 相連兩子一起被圍才算圍死；其中一子還有空點就不算 */
    q = E.play(mk([5, 20, 9], [6, 7, 8, 14, 15]), E.enc(9, 12)); assert.deepEqual(q.cap, []);
    q = E.play(mk([5, 20, 10], [6, 7, 8, 14, 15]), E.enc(10, 11)); assert.deepEqual([...q.cap].sort(), [6, 7, 8]); assert.deepEqual([E.status(q).over, E.status(q).winner], [true, 1]);
    assert.equal(E.status(mk([1, 2, 3], [5, 6, 7])).over, false); assert.equal(E.status(mk([1, 2], [5, 6, 7])).winner, -1);
    assert.equal(E.status(p, [p, p]).over, false); assert.equal(E.status(p, [p, p, p]).winner, 0); assert.equal(E.status({ ...p, quiet: E.QUIET_LIMIT }).winner, 0);
    const rnd = rng(11);
    for (let g = 0; g < 150; g++) {
      let s = E.start(); const h = [s];
      for (;;) {
        const st = E.status(s, h); if (st.over) break;
        const ms = E.legal(s); assert.ok(ms.length, '沒結束就一定有棋可走'); const side = s.side, mine = E.count(s, side);
        s = E.play(s, ms[Math.floor(rnd() * ms.length)]); h.push(s);
        assert.equal(E.count(s, side), mine, '走子不會害死自己'); assert.equal(E.trapped(s.b, 1).length + E.trapped(s.b, -1).length, 0);
      }
    }
    ai(E, rnd);
    for (const level of [1, 2, 3, 4]) assert.equal(E.think(mk([7, 8, 1], [6, 14, 15]), { level, time: 200, rnd }), E.enc(1, 5));
  },
  ludo() {
    const E = load('ludo');
    assert.equal(new Set(E.TRACK.map(String)).size, 52);
    E.TRACK.forEach(([r, c], i) => { const [r2, c2] = E.TRACK[(i + 1) % 52]; assert.ok(Math.max(Math.abs(r - r2), Math.abs(c - c2)) === 1); });
    /* 順時針：從紅色起點往上、經左上往右 */
    assert.deepEqual(E.START.map(i => E.TRACK[i]), [[13, 6], [6, 1], [1, 8], [8, 13]]);
    for (let s = 0; s < 4; s++) { let prev = E.cell(s, 0); for (let p = 1; p <= 55; p++) { const q = E.cell(s, p); assert.ok(Math.max(Math.abs(q[0] - prev[0]), Math.abs(q[1] - prev[1])) === 1); prev = q; } }
    assert.deepEqual([2, 3, 4].map(n => E.start(n).seats), [[0, 2], [0, 1, 2], [0, 1, 2, 3]]);
    const at = (pos, die, turn = 0, n = 2) => { const s = E.start(n); for (const k in pos) s.pos[k] = pos[k]; return { ...s, turn, die }; };
    /* 出發要 6；非 6 換人；擲 6 再一回合 */
    for (let d = 1; d < 6; d++) { assert.deepEqual(E.legal(at({}, d)), []); assert.equal(E.pass(at({}, d)).s.turn, 2); }
    let r = E.move(at({}, 6), 1); assert.deepEqual([r.to, r.again, r.s.turn, r.s.die], [0, true, 0, null]);
    assert.deepEqual(E.legal(at({ 0: [10, -1, -1, -1] }, 6)), [0, 1, 2, 3]); assert.deepEqual(E.legal(at({ 0: [10, -1, -1, -1] }, 3)), [0]);
    r = E.move(at({ 0: [10, -1, -1, -1] }, 3), 0); assert.deepEqual([r.to, r.again, r.s.turn], [13, false, 2]);
    /* 擊飛：黃方進度 4 = 外圈第 30 格；同格多子全部送回；出發時也能擊飛 */
    r = E.move(at({ 0: [27, -1, -1, -1], 2: [4, 4, 9, -1] }, 3), 0); assert.deepEqual(r.s.pos[2], [-1, -1, 9, -1]); assert.deepEqual([r.cap.length, r.again, r.s.turn], [2, true, 0]);
    r = E.move(at({ 2: [26, -1, -1, -1] }, 6), 0); assert.equal(r.s.pos[2][0], -1);
    /* 中心路不會被擊飛 */
    r = E.move(at({ 0: [50, 54, -1, -1], 2: [27, 53, -1, -1] }, 3), 0); assert.deepEqual([r.to, r.cap.length, r.s.pos[2][1]], [53, 0, 53]);
    /* 自己的棋不能站在同一格：外圈、中心路、起點都一樣；只擋落點，可以越過；終點可以都站上去 */
    assert.deepEqual(E.legal(at({ 0: [10, 13, -1, -1] }, 3)), [1]); assert.throws(() => E.move(at({ 0: [10, 13, -1, -1] }, 3), 0), /illegal/);
    assert.deepEqual(E.legal(at({ 0: [50, 53, -1, -1] }, 3)), [1]); assert.deepEqual(E.legal(at({ 0: [10, 13, -1, -1] }, 4)), [0, 1]);
    assert.deepEqual(E.legal(at({ 0: [0, 20, -1, -1] }, 6)), [0, 1]); assert.throws(() => E.move(at({ 0: [0, 20, -1, -1] }, 6), 2), /illegal/); assert.deepEqual(E.legal(at({ 0: [55, 56, 50, 54] }, 1)), [0, 2]);
    r = E.pass(at({ 0: [49, 53, 56, 56] }, 4)); assert.deepEqual([r.again, r.s.turn], [false, 2], '兩枚都被擋住就換人');
    /* 舊版存檔可能已經疊在一起：照樣能讀、能把其中一枚走開 */
    assert.deepEqual(E.legal(at({ 0: [10, 10, -1, -1] }, 3)), [0, 1]); r = E.move(at({ 0: [10, 10, -1, -1] }, 3), 0); assert.deepEqual(r.s.pos[0].slice(0, 2), [13, 10]);
    /* 剛好的點數才能進終點；進終點再一回合；到終點的棋不能再走 */
    assert.deepEqual(E.legal(at({ 0: [54, 56, -1, -1] }, 3)), []); r = E.move(at({ 0: [54, 56, -1, -1] }, 2), 0); assert.deepEqual([r.home, r.again, r.s.winner], [true, true, null]);
    r = E.move(at({ 0: [55, 56, 56, 56] }, 1), 0); assert.equal(r.s.winner, 0); assert.deepEqual(E.legal({ ...r.s, die: 6 }), []);
    r = E.pass(at({ 0: [56, 56, 56, 52] }, 6)); assert.deepEqual([r.again, r.s.turn], [true, 0]); // 擲 6 沒棋可走仍再擲
    assert.throws(() => E.roll(at({}, 3), 4)); assert.throws(() => E.pass(at({}, 6)));
    /* 即刻出發：擲 1–5 都沒有棋可動、擲 6 才有，就必擲出 6；其他時候照亂數 */
    const go = (pos, turn = 0, n = 2, rush = true) => ({ ...at(pos, null, turn, n), rush }), casts = s => [1, 2, 3, 4, 5, 6].map(d => E.cast(s, d)), SIX = [6, 6, 6, 6, 6, 6], FAIR = [1, 2, 3, 4, 5, 6];
    assert.deepEqual([E.start(4).rush, E.start(4, 1).rush, E.start(4, 0).rush], [false, true, false]);
    for (let seat = 0; seat < 4; seat++) assert.deepEqual(casts(go({}, seat, 4)), SIX, '四枚都在基地必觸發，每個座位都一樣（電腦也是）');
    assert.deepEqual(casts(go({ 0: [56, -1, 56, -1] })), SIX, '沒到家的都在基地也觸發'); assert.deepEqual(casts(go({}, 0, 2, false)), FAIR, '關閉不觸發');
    for (const p of [0, 10, 50]) assert.deepEqual(casts(go({ 0: [p, -1, -1, -1] })), FAIR, '軌道上有棋可動');
    for (const p of [51, 52, 53, 54, 55]) { assert.deepEqual(casts(go({ 0: [p, 56, 56, 56] })), FAIR, '終點前要恰好點數，擲 6 不能動'); assert.deepEqual(casts(go({ 0: [p, -1, 56, 56] })), FAIR, '基地還有棋，但中心路那枚擲小點能動'); }
    assert.equal(E.rush({ ...go({ 0: [56, 56, 56, 56] }), winner: 0 }), false, '已分出勝負');
    /* 擲出 6 之後、走棋之前仍看得出是即刻出發；出發後停在起點、換下一位，不再擲骰。每個座位、每枚棋都一樣 */
    for (const n of [2, 3, 4]) for (const seat of E.start(n).seats) for (let t = 0; t < 4; t++) {
      const s = E.roll(go({}, seat, n), 6), seats = s.seats, after = seats[(seats.indexOf(seat) + 1) % n]; assert.equal(E.rush(s), true); const m = E.move(s, t);
      assert.deepEqual([m.from, m.to, m.again, m.s.turn, m.s.die, m.s.rush], [-1, 0, false, after, null, true], [n, seat, t].join()); assert.deepEqual(casts({ ...m.s, turn: seat }), FAIR, '下次輪到就恢復隨機');
    }
    r = E.move(E.roll(go({ 0: [56, -1, 56, -1] }), 6), 1); assert.deepEqual([r.to, r.again, r.s.turn], [0, false, 2], '有棋子到家、其餘都在基地也一樣');
    /* 出發時擊飛對方：照樣送回基地，但不再擲 */
    r = E.move(E.roll(go({ 2: [26, 30, -1, -1] }), 6), 0); assert.deepEqual([r.cap, r.s.pos[2], r.again, r.s.turn], [[[2, 0]], [-1, 30, -1, -1], false, 2]);
    /* 開著即刻出發，自然擲出的 6 照舊再一回合：出發、走場上的棋、沒棋可走都是 */
    for (const [pos, t, to] of [[[10, -1, -1, -1], 1, 0], [[10, -1, -1, -1], 0, 16], [[52, -1, 56, 56], 1, 0]]) { const s = go({ 0: pos }); assert.equal(E.rush(s), false); r = E.move(E.roll(s, 6), t); assert.deepEqual([r.to, r.again, r.s.turn, r.s.die], [to, true, 0, null], pos.join()); }
    r = E.pass(E.roll(go({ 0: [56, 56, 56, 52] }), 6)); assert.deepEqual([r.again, r.s.turn], [true, 0]);
    /* 關閉時與改版前一致：基地擲出 6 出發仍再一回合 */
    r = E.move(E.roll(go({}, 0, 2, false), 6), 0); assert.deepEqual([r.to, r.again, r.s.turn], [0, true, 0]);
    /* 改版前開的連線局照當時的規則：出發後再擲一次 */
    { const s = E.start(2, true, true); assert.deepEqual([s.rush, s.rushAgain, E.start(2, false, true).rushAgain], [true, true, undefined]); r = E.move(E.roll(s, 6), 0); assert.deepEqual([r.again, r.s.turn, r.s.rushAgain], [true, 0, true]); }
    /* 窮舉一方所有站法（不同格）：觸發與否都等於逐點試走的結果，也剛好等於「沒到家的都在基地」 */
    for (let a = -1; a <= 56; a++) for (let b = a; b <= 56; b++) for (let c = b; c <= 56; c++) for (let d = c; d <= 56; d++) { const p = [a, b, c, d], on = p.filter(x => x >= 0 && x < 56); if (new Set(on).size !== on.length) continue; assert.equal(E.rush(go({ 0: p })), !on.length && a < 0, p.join()); }
    /* 開著玩完整局：電腦也適用，再也不會有「沒棋可動又不是金骰」的基地空等 */
    { const r2 = rng(9); let n = 0, s = E.start(4, true), gold = 0; while (s.winner == null) { const f = E.rush(s), base = s.pos[s.turn].every(p => p < 0 || p === 56); assert.equal(f, base); gold += f; s = E.roll(s, E.cast(s, 1 + Math.floor(r2() * 6))); if (f) assert.equal(s.die, 6); const t = E.think(s, s.turn % 3, r2); assert.ok(!f || t !== null); const was = s, m = t === null ? E.pass(s) : E.move(s, t); s = m.s; if (f) assert.notEqual(s.turn, was.turn, '即刻出發後一定換人'); else if (was.die === 6 && s.winner == null) assert.equal(s.turn, was.turn, '自然 6 一定再一回合'); assert.ok(++n < 5000); } assert.ok(gold >= 4); }
    const rnd = rng(3), wins = {};
    for (let g = 0; g < 90; g++) {
      let s = E.start(2 + g % 3), n = 0;
      while (s.winner == null) {
        s = E.roll(s, 1 + Math.floor(rnd() * 6)); const t = E.think(s, g % 3 === 0 ? 2 : s.turn % 3, rnd); s = t === null ? E.pass(s).s : E.move(s, t).s; assert.ok(++n < 5000);
        const seen = {}; for (const k of s.seats) { const on = s.pos[k].filter(p => p >= 0 && p < 56); assert.equal(new Set(on).size, on.length, '自己的棋不會同格'); } for (const k of s.seats) for (const p of s.pos[k]) { assert.ok(p >= -1 && p <= 56); const a = E.abs(k, p); if (a >= 0) { assert.ok(seen[a] === undefined || seen[a] === k, '不同顏色不會同格'); seen[a] = k; } }
      }
      wins[s.winner] = (wins[s.winner] || 0) + 1; assert.equal(E.ranking(s)[0], s.winner); assert.equal(E.done(s, s.winner), 4);
    }
    assert.ok(Object.keys(wins).length >= 3);
  }
};
/* 各級電腦都走合法步，且高一級對隨機明顯較強 */
function ai(E, rnd) {
  for (let level = 0; level < 5; level++) { let s = E.start(); const h = [s]; for (let i = 0; i < 6; i++) { const m = E.think(s, { level, rnd, time: 40, history: h.slice(0, -1) }); assert.ok(E.legal(s).includes(m)); s = E.play(s, m); h.push(s); } }
  let score = 0; for (let g = 0; g < 10; g++) { let s = E.start(); const h = [s], me = g % 2 ? 1 : -1; let st; while (!(st = E.status(s, h)).over) { s = E.play(s, E.think(s, { level: s.side === me ? 2 : 0, rnd, history: h.slice(0, -1) })); h.push(s); } score += st.winner * me; }
  assert.ok(score >= 6, 'score ' + score);
}
const only = process.argv[2]; for (const n of only ? [only] : Object.keys(suites)) { suites[n](); console.log(n + ' engine checks passed'); }
