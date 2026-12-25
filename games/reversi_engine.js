/* 鳩特黑白棋：規則與電腦（頁面、背景執行緒、Node 測試共用）。
   局面 p={b:長度 64 的陣列（1 黑、-1 白、0 空）, side:輪到誰, passed:對方剛才是否無步可走而停一手} */
(function (root) {
  'use strict';
  const DIRS = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  /* 每格往八個方向的射線先算好 */
  const RAYS = Array.from({ length: 64 }, (_, s) => DIRS.map(([dr, dc]) => {
    const ray = []; let r = (s >> 3) + dr, c = (s & 7) + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8) { ray.push(r * 8 + c); r += dr; c += dc; }
    return ray;
  }).filter(ray => ray.length > 1));
  const W = [120, -20, 20, 5, 5, 20, -20, 120, -20, -40, -5, -5, -5, -5, -40, -20, 20, -5, 15, 3, 3, 15, -5, 20, 5, -5, 3, 3, 3, 3, -5, 5,
    5, -5, 3, 3, 3, 3, -5, 5, 20, -5, 15, 3, 3, 15, -5, 20, -20, -40, -5, -5, -5, -5, -40, -20, 120, -20, 20, 5, 5, 20, -20, 120];
  const CORNERS = [[0, [1, 8, 9]], [7, [6, 15, 14]], [56, [57, 48, 49]], [63, [62, 55, 54]]];
  const ORDER = Array.from({ length: 64 }, (_, i) => i).sort((a, b) => W[b] - W[a]);

  function start() { const b = new Array(64).fill(0); b[27] = b[36] = -1; b[28] = b[35] = 1; return { b, side: 1, passed: false }; }
  function flips(b, s, side) {
    if (b[s]) return [];
    const out = [];
    for (const ray of RAYS[s]) {
      let i = 0; while (i < ray.length && b[ray[i]] === -side) i++;
      if (i && i < ray.length && b[ray[i]] === side) for (let j = 0; j < i; j++) out.push(ray[j]);
    }
    return out;
  }
  const can = (b, s, side) => {
    if (b[s]) return false;
    for (const ray of RAYS[s]) { let i = 0; while (i < ray.length && b[ray[i]] === -side) i++; if (i && i < ray.length && b[ray[i]] === side) return true; }
    return false;
  };
  const movesFor = (b, side) => ORDER.filter(s => can(b, s, side));
  const legal = p => movesFor(p.b, p.side);
  /* 落子並翻面；對方無步可走時自動停一手，仍由自己下（雙方都無步由 status 判定終局） */
  function play(p, m) {
    const f = flips(p.b, m, p.side); if (!f.length) throw new Error('illegal move');
    const b = p.b.slice(); b[m] = p.side; for (const s of f) b[s] = p.side;
    const passed = !movesFor(b, -p.side).length && movesFor(b, p.side).length > 0;
    return { b, side: passed ? p.side : -p.side, passed };
  }
  function count(p) { let black = 0, white = 0; for (const v of p.b) if (v > 0) black++; else if (v < 0) white++; return { black, white, empty: 64 - black - white }; }
  function status(p) {
    if (movesFor(p.b, p.side).length || movesFor(p.b, -p.side).length) return { over: false };
    const c = count(p);
    return { over: true, winner: Math.sign(c.black - c.white), reason: `雙方都沒有地方可下：黑 ${c.black} 子、白 ${c.white} 子` };
  }
  const name = m => 'abcdefgh'[m & 7] + ((m >> 3) + 1);

  /* ---------- 電腦 ---------- */
  const TIMEOUT = {};
  function evaluate(b, side) {
    let pos = 0, diff = 0, empty = 0;
    for (let i = 0; i < 64; i++) { const v = b[i]; if (v) { pos += v * W[i]; diff += v; } else empty++; }
    for (const [c, near] of CORNERS) if (b[c]) for (const n of near) if (b[n] === b[c]) pos += b[c] * (Math.abs(W[n]) + 12); // 角已被自己佔住，旁邊就不再危險
    let mine = 0, his = 0; for (let i = 0; i < 64; i++) if (!b[i]) { if (can(b, i, side)) mine++; if (can(b, i, -side)) his++; }
    return side * pos + (mine - his) * 9 + (empty < 14 ? side * diff * 4 : 0);
  }
  function search(b, side, depth, alpha, beta, ctx, passed) {
    if ((++ctx.nodes & 255) === 0 && Date.now() > ctx.until) throw TIMEOUT;
    if (depth <= 0) return evaluate(b, side);
    let best = -Infinity;
    for (const m of ORDER) {
      if (b[m]) continue;
      const f = flips(b, m, side); if (!f.length) continue;
      b[m] = side; for (const s of f) b[s] = side;
      let v; try { v = -search(b, -side, depth - 1, -beta, -alpha, ctx, false); } finally { b[m] = 0; for (const s of f) b[s] = -side; }
      if (v > best) best = v;
      if (v > alpha) alpha = v;
      if (alpha >= beta) break;
    }
    if (best > -Infinity) return best;
    if (passed) { let d = 0; for (const v of b) d += v; return side * d * 10000; } // 終局：直接比子數
    return -search(b, -side, depth, -beta, -alpha, ctx, true);
  }
  function rootSearch(p, depth, ctx, first) {
    let ms = legal(p); if (first !== undefined) ms = [first, ...ms.filter(m => m !== first)];
    let best = { m: ms[0], v: -Infinity };
    for (const m of ms) {
      const q = p.b.slice(); for (const s of flips(q, m, p.side)) q[s] = p.side; q[m] = p.side;
      const v = -search(q, -p.side, depth - 1, -Infinity, -best.v, ctx, false);
      if (v > best.v) best = { m, v };
    }
    return best;
  }
  /* level：0 嬰兒（隨機）1 幼年（只看眼前吃最多）2 青年 3 成年 4 大師（限時加深，殘局算到底） */
  function think(p, opt = {}) {
    const level = opt.level ?? 2, rnd = opt.rnd || Math.random, ms = legal(p);
    if (!ms.length) return null;
    if (level === 0) return ms[Math.floor(rnd() * ms.length)];
    if (level === 1) { const sc = ms.map(m => flips(p.b, m, p.side).length + rnd() * 1.5 + (W[m] > 100 ? 6 : 0)); return ms[sc.indexOf(Math.max(...sc))]; }
    const empty = count(p).empty, ctx = { nodes: 0, until: Date.now() + (opt.time || (level === 4 ? 1800 : 1000)) };
    const max = level === 2 ? 2 : level === 3 ? (empty <= 8 ? 8 : 4) : empty;
    let best = { m: ms[0] };
    try { for (let d = 1; d <= max; d++) best = rootSearch(p, d, ctx, best.m); } catch (e) { if (e !== TIMEOUT) throw e; }
    return best.m;
  }
  const api = { start, legal, flips, play, status, count, name, think };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.ReversiEngine = api;
  if (typeof importScripts === 'function') root.onmessage = e => root.postMessage({ m: think(e.data.p, e.data.opt) });
})(typeof self !== 'undefined' ? self : this);
