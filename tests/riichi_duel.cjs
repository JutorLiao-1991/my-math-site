/* 難度對打：1 位 A 對 3 位 B，A 輪流坐四個起家位置、用同一批牌山，統計 A 的平均名次（同實力是 2.50）。
   用法：node tests/riichi_duel.cjs mid easy 1000 [種子]（場數；東風戰）
   分級標準：高一級對低一級 1,000 場，平均名次 2.40 以內。成年、大師較慢，CI 只跑小樣本；正式分級把 1,000 場拆成四份同時跑（種子不同），再依場數平均：
     for i in 0 1 2 3; do node tests/riichi_duel.cjs master hard 250 $((7000001 + i * 100000)) & done; wait */
const C = require('../games/riichi_core.js'), AI = require('../games/riichi_ai.js');
function rng(seed) { let x = seed >>> 0; return () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function play(levels, seed, rules = {}, peek) {
  let s = C.newGame({ seed, rules }); const rnd = rng(seed ^ 0x55aa), st = { hands: 0, win: [0, 0, 0, 0], deal: [0, 0, 0, 0], riichi: [0, 0, 0, 0], call: [0, 0, 0, 0], pts: [0, 0, 0, 0], draw: 0, ms: 0 };
  while (s.phase !== 'over') {
    if (s.phase === 'end') { s = C.apply(s, { t: 'next' }).s; continue; }
    const seat = C.waiting(s)[0], v = C.viewOf(s, seat); if (peek) peek(s, seat, v);
    const a = AI.decide(v, levels[seat], rnd), r = C.apply(s, a);
    if (!r.ok) throw new Error(r.code + ' ' + JSON.stringify(a) + ' ' + v.hand);
    s = r.s;
    if (s.phase === 'end' || s.phase === 'over') {
      st.hands++; const w = s.result; if (w.type === 'draw') st.draw++;
      for (const x of w.winners) { st.win[x.seat]++; st.pts[x.seat] += x.points; } if (w.type === 'ron') st.deal[w.loser]++;
      s.riichi.forEach((x, i) => { if (x) st.riichi[i]++; if (C.meldsOf(s.hands[i]).some((m) => /[+=-]/.test(m))) st.call[i]++; });
    }
  }
  return { final: s.final, st };
}
function duel(a, b, games, seed = 1, rules = {}) {
  let sum = 0, sq = 0; const t = { hands: 0, draw: 0, A: { win: 0, deal: 0, riichi: 0, call: 0, pts: 0 }, B: { win: 0, deal: 0, riichi: 0, call: 0, pts: 0 } }, places = [0, 0, 0, 0];
  for (let g = 0; g < games; g++) {
    const me = g % 4, lv = [0, 1, 2, 3].map((i) => (i === me ? a : b)), { final, st } = play(lv, seed + (g >> 2), rules), k = final.order.indexOf(me) + 1;
    sum += k; sq += k * k; places[k - 1]++; t.hands += st.hands; t.draw += st.draw;
    for (const key of ['win', 'deal', 'riichi', 'call', 'pts']) for (let i = 0; i < 4; i++) t[i === me ? 'A' : 'B'][key] += st[key][i];
  }
  const avg = sum / games, se = Math.sqrt((sq / games - avg * avg) / games), pc = (x, n) => (100 * x / n).toFixed(1) + '%';
  const line = (x, n) => ({ 和牌率: pc(x.win, n), 放銃率: pc(x.deal, n), 立直率: pc(x.riichi, n), 鳴牌率: pc(x.call, n), 平均和牌點: Math.round(x.pts / Math.max(1, x.win)) });
  return { games, avg, se, places, 流局率: pc(t.draw, t.hands), A: line(t.A, t.hands), B: line(t.B, t.hands * 3) };
}
module.exports = { duel, play, rng };
if (require.main === module) { const [a, b, n, s] = process.argv.slice(2), t = Date.now(); console.log(duel(a, b, +n || 200, +s || 1)); console.log(((Date.now() - t) / 1000).toFixed(1) + ' 秒'); }
