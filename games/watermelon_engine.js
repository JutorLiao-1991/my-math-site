/* 鳩特西瓜棋：規則與電腦（頁面、背景執行緒、Node 測試共用）。
   棋盤 21 點：圓心 1、中心小圓 4、四個半圓弧各 4（弧頂、直徑端點、弧與大圓的兩個交點）。
   局面 p={b:長度 21 的陣列（1 黑、-1 白、0 空）, side:輪到誰, quiet:連續幾步沒有吃子} */
(function (root) {
  'use strict';
  const N = 21, QUIET_LIMIT = 60, EDGES = [];
  /* 內部編號：0 圓心；1–4 小圓（上右下左）；之後每個方向四點：弧頂、端點、弧左交點、弧右交點（面向圓心外側，順時針為右） */
  const inner = k => 1 + (k & 3), arc = (k, j) => 5 + (k & 3) * 4 + j;
  for (let k = 0; k < 4; k++) {
    EDGES.push([0, inner(k)], [inner(k), inner(k + 1)], [inner(k), arc(k, 0)], [arc(k, 0), arc(k, 1)],
      [arc(k, 0), arc(k, 2)], [arc(k, 0), arc(k, 3)], [arc(k, 1), arc(k, 2)], [arc(k, 1), arc(k, 3)], [arc(k, 3), arc(k + 1, 2)]);
  }
  const ADJ = Array.from({ length: N }, () => []);
  for (const [a, b] of EDGES) { ADJ[a].push(b); ADJ[b].push(a); }
  /* 座標（1000×1000）：大圓半徑 430、小圓 135、半圓弧 172 */
  const GEO = { c: 500, R: 430, r: 135, a: 172 }, HALF = 2 * Math.asin(GEO.a / (2 * GEO.R));
  const polar = (rad, ang) => [GEO.c + rad * Math.sin(ang), GEO.c - rad * Math.cos(ang)];
  const POS = [[GEO.c, GEO.c]];
  for (let k = 0; k < 4; k++) POS[inner(k)] = polar(GEO.r, k * Math.PI / 2);
  for (let k = 0; k < 4; k++) { const t = k * Math.PI / 2; POS[arc(k, 0)] = polar(GEO.R - GEO.a, t); POS[arc(k, 1)] = polar(GEO.R, t); POS[arc(k, 2)] = polar(GEO.R, t - HALF); POS[arc(k, 3)] = polar(GEO.R, t + HALF); }
  /* 開局：各放離自己最近的六個點（該側四點，加左右兩側靠近自己的弧交點）；黑在下 */
  const HOME = { '1': [arc(2, 0), arc(2, 1), arc(2, 2), arc(2, 3), arc(1, 3), arc(3, 2)], '-1': [arc(0, 0), arc(0, 1), arc(0, 2), arc(0, 3), arc(1, 2), arc(3, 3)] };
  /* 棋譜用的 1–21 號：由上到下、由左到右 */
  const LABEL = []; Array.from({ length: N }, (_, i) => i).sort((a, b) => Math.round(POS[a][1] - POS[b][1]) || POS[a][0] - POS[b][0]).forEach((s, i) => { LABEL[s] = i + 1; });

  function start() { const b = new Array(N).fill(0); for (const s of HOME[1]) b[s] = 1; for (const s of HOME[-1]) b[s] = -1; return { b, side: 1, quiet: 0 }; }
  const enc = (f, t) => f * 32 + t, from = m => m >> 5, to = m => m & 31;
  function legal(p) { const out = []; for (let f = 0; f < N; f++) if (p.b[f] === p.side) for (const t of ADJ[f]) if (!p.b[t]) out.push(enc(f, t)); return out; }
  /* 找出某方被圍死的棋：沿線相連的同色棋視為一塊，整塊旁邊都沒有空點就是圍死 */
  function trapped(b, side) {
    const seen = new Array(N).fill(false), out = [];
    for (let s = 0; s < N; s++) {
      if (b[s] !== side || seen[s]) continue;
      const group = [s]; let free = false; seen[s] = true;
      for (let i = 0; i < group.length; i++) for (const n of ADJ[group[i]]) { if (!b[n]) free = true; else if (b[n] === side && !seen[n]) { seen[n] = true; group.push(n); } }
      if (!free) out.push(...group);
    }
    return out;
  }
  /* 走一步後提掉對方被圍死的棋。走子的一方剛空出原來的點，自己不可能被圍死。 */
  function play(p, m) {
    const f = from(m), t = to(m);
    if (p.b[f] !== p.side || p.b[t] || !ADJ[f].includes(t)) throw new Error('illegal move');
    const b = p.b.slice(); b[f] = 0; b[t] = p.side;
    const cap = trapped(b, -p.side); for (const s of cap) b[s] = 0;
    return { b, side: -p.side, quiet: cap.length ? 0 : p.quiet + 1, cap };
  }
  const count = (p, side) => p.b.reduce((n, v) => n + (v === side), 0);
  const key = p => p.b.join('') + p.side;
  /* history：含目前局面在內、從開局起的所有局面 */
  function status(p, history = []) {
    for (const s of [1, -1]) if (count(p, s) <= 2) return { over: true, winner: -s, reason: `${s > 0 ? '黑' : '白'}方只剩 ${count(p, s)} 子` };
    if (p.quiet >= QUIET_LIMIT) return { over: true, winner: 0, reason: `連續 ${QUIET_LIMIT} 步沒有吃子，判和` };
    const k = key(p); if (history.filter(h => key(h) === k).length >= 3) return { over: true, winner: 0, reason: '同一個局面出現三次，判和' };
    return { over: false };
  }
  const name = m => LABEL[from(m)] + '→' + LABEL[to(m)];

  /* ---------- 電腦 ---------- */
  const TIMEOUT = {}, WIN = 100000;
  function evaluate(p) {
    let v = 0; const b = p.b;
    for (let s = 0; s < N; s++) if (b[s]) { let free = 0; for (const n of ADJ[s]) if (!b[n]) free++; v += b[s] * (200 + Math.min(free, 3) * 6 + (s < 5 ? 5 : 0)); }
    return v * p.side;
  }
  function search(p, depth, alpha, beta, ctx, ply) {
    if ((++ctx.nodes & 255) === 0 && Date.now() > ctx.until) throw TIMEOUT;
    if (count(p, p.side) <= 2) return -WIN + ply;
    if (p.quiet >= QUIET_LIMIT || ctx.path.has(key(p))) return 0;
    if (depth <= 0) return evaluate(p);
    const next = legal(p).map(m => play(p, m)).sort((a, b) => b.cap.length - a.cap.length);
    let best = -Infinity; const k = key(p); ctx.path.add(k);
    try {
      for (const q of next) { const v = -search(q, depth - 1, -beta, -alpha, ctx, ply + 1); if (v > best) best = v; if (v > alpha) alpha = v; if (alpha >= beta) break; }
    } finally { ctx.path.delete(k); }
    return best;
  }
  /* level：0 嬰兒（隨機）1 幼年（只看一步）2 青年 3 成年 4 大師（限時加深）。history 用來避開重複局面。 */
  function think(p, opt = {}) {
    const level = opt.level ?? 2, rnd = opt.rnd || Math.random; let ms = legal(p);
    if (!ms.length) return null;
    if (level === 0) return ms[Math.floor(rnd() * ms.length)];
    ms = ms.map(m => [rnd(), m]).sort((a, b) => a[0] - b[0]).map(x => x[1]); // 同分時不要每盤都走一樣
    const ctx = { nodes: 0, until: Date.now() + (opt.time || (level === 4 ? 1800 : 1000)), path: new Set((opt.history || []).map(key)) };
    const max = [0, 1, 3, 5, 30][level]; let order = ms.map(m => ({ m, v: 0 }));
    try {
      for (let d = 1; d <= max; d++) {
        let alpha = -Infinity; const res = [];
        for (const { m } of order) { const v = -search(play(p, m), d - 1, -Infinity, -alpha, ctx, 1); res.push({ m, v: v > alpha ? v : -Infinity }); if (v > alpha) alpha = v; }
        order = res.sort((a, b) => b.v - a.v);
        if (Math.abs(alpha) > WIN - 100) break;
      }
    } catch (e) { if (e !== TIMEOUT) throw e; }
    return order[0].m;
  }
  const api = { N, ADJ, EDGES, POS, GEO, HALF, HOME, LABEL, QUIET_LIMIT, start, legal, trapped, play, status, count, key, name, from, to, enc, think };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.WatermelonEngine = api;
  if (typeof importScripts === 'function') root.onmessage = e => root.postMessage({ m: think(e.data.p, e.data.opt) });
})(typeof self !== 'undefined' ? self : this);
