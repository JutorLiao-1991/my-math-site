/* 鳩特十字戲（Ludo）：規則與電腦（頁面與 Node 測試共用）。
   座位 0 紅（左下）1 綠（左上）2 黃（右上）3 藍（右下），順時針輪流。
   每枚棋的進度 pos：-1 在基地；0 起點；0–50 外圈；51–55 自己的中心路；56 終點。
   57（RIM）只有特鳩模式會出現：衝過入口、停在自己起點前一格，外圈上唯一不屬於自己路線的那格。
   局面 s={seats:[參加的座位], pos:{座位:[四枚進度]}, turn:座位, die:null 或 1–6, winner:null 或座位, rush:是否開啟「即刻出發」, rushAgain:即刻出發後是否照舊規則再擲一次（只有改版前開的連線局才是 true）} */
(function (root) {
  'use strict';
  const LOOP = 52, HOME_IN = 51, GOAL = 56, RIM = 57, START = [0, 13, 26, 39];
  /* 15×15 棋盤的外圈 52 格，由紅色起點開始順時針 [列, 行] */
  const TRACK = [];
  const run = (r1, c1, r2, c2) => { const dr = Math.sign(r2 - r1), dc = Math.sign(c2 - c1); let r = r1, c = c1; for (;;) { TRACK.push([r, c]); if (r === r2 && c === c2) return; r += dr; c += dc; } };
  run(13, 6, 9, 6); run(8, 5, 8, 0); run(7, 0, 7, 0); run(6, 0, 6, 5); run(5, 6, 0, 6); run(0, 7, 0, 7); run(0, 8, 5, 8);
  run(6, 9, 6, 14); run(7, 14, 7, 14); run(8, 14, 8, 9); run(9, 8, 14, 8); run(14, 7, 14, 7); run(14, 6, 14, 6);
  const HOMEWAY = [i => [13 - i, 7], i => [7, 1 + i], i => [1 + i, 7], i => [7, 13 - i]];
  const YARD = [[9, 0], [0, 0], [0, 9], [9, 9]]; // 6×6 基地左上角
  const abs = (seat, p) => p >= 0 && p < HOME_IN ? (START[seat] + p) % LOOP : p === RIM ? (START[seat] + HOME_IN) % LOOP : -1;
  const lap = p => p === RIM ? -1 : p; // 換算成這一圈走了幾格：RIM 再走 1 格就是起點
  /* 某座位某進度的格子中心（單位：格；可為小數） */
  function cell(seat, p, tok = 0) {
    if (p < 0) { const [r, c] = YARD[seat]; return [r + 1.5 + (tok >> 1) * 2, c + 1.5 + (tok & 1) * 2]; }
    if (p < HOME_IN || p === RIM) return TRACK[abs(seat, p)];
    if (p < GOAL) return HOMEWAY[seat](p - HOME_IN);
    return [[7.95, 7], [7, 6.05], [6.05, 7], [7, 7.95]][seat];
  }
  const seatsFor = n => n === 2 ? [0, 2] : n === 3 ? [0, 1, 2] : [0, 1, 2, 3];
  function start(n, rush = false, rushAgain = false) { const seats = seatsFor(n), pos = {}; for (const s of seats) pos[s] = [-1, -1, -1, -1]; return { seats, pos, turn: seats[0], die: null, winner: null, rush: !!rush, ...(rush && rushAgain ? { rushAgain: true } : {}) }; }
  const nextSeat = s => s.seats[(s.seats.indexOf(s.turn) + 1) % s.seats.length];
  const target = (p, die) => p < 0 ? (die === 6 ? 0 : null) : p === RIM ? die - 1 : p + die <= GOAL && p < GOAL ? p + die : null;
  /** 從 from 走到 to 經過的每一格（含落點）；落點在後面就是衝過入口再繞一圈 */
  function trail(from, to) { const out = []; let p = from; do { p = p < 0 || p === RIM ? 0 : p + 1; if (to < from && from !== RIM && p === HOME_IN || to === RIM && p === HOME_IN) p = RIM; out.push(p); } while (p !== to); return out; }
  /* 落點有自己的棋就不能走：外圈與中心路每格最多一枚，只有終點可以都站上去 */
  const blocked = (s, tok, to) => to !== GOAL && s.pos[s.turn].some((p, i) => i !== tok && p === to);
  function legal(s) { if (s.die == null || s.winner != null) return []; return [0, 1, 2, 3].filter(t => { const to = target(s.pos[s.turn][t], s.die); return to !== null && !blocked(s, t, to); }); }
  /* 即刻出發：逐點試走，擲 1–5 都沒有棋可動、擲 6 才有，這一回合就必擲出 6。
     只看棋子位置，擲出 6 之後、走棋之前仍然成立，所以重新整理或連線重播都算得出骰子該不該是金色 */
  const rush = s => !!s.rush && [1, 2, 3, 4, 5, 6].every(die => legal({ ...s, die }).length > 0 === (die === 6));
  /* 這次擲出的點數：平常就是亂數給的 die */
  const cast = (s, die) => rush(s) ? 6 : die;
  function roll(s, die) { if (s.die != null || s.winner != null) throw new Error('already rolled'); return { ...s, die }; }
  /* 無棋可動：擲 6 仍可再擲，否則換人 */
  function pass(s) { if (s.die == null || legal(s).length) throw new Error('cannot pass'); const again = s.die === 6; return { s: { ...s, die: null, turn: again ? s.turn : nextSeat(s) }, again }; }
  /* 走一枚：回傳新局面與發生的事（擊飛、進終點、是否再得一回合）。
     即刻出發保證的 6 只管出發：棋子停在起點就換人，出發時擊飛對方也不再擲；自然擲出的 6 照舊再得一回合。
     要在動棋之前用 rush(s) 分辨，走完棋子就不在基地了 */
  function move(s, tok) {
    if (!legal(s).includes(tok)) throw new Error('illegal move');
    const seat = s.turn, from = s.pos[seat][tok], to = target(from, s.die), pos = {}, cap = [], ends = rush(s) && !s.rushAgain;
    for (const k of s.seats) pos[k] = s.pos[k].slice();
    pos[seat][tok] = to;
    const a = abs(seat, to);
    if (a >= 0) for (const k of s.seats) if (k !== seat) pos[k].forEach((p, i) => { if (abs(k, p) === a) { pos[k][i] = -1; cap.push([k, i]); } });
    const home = to === GOAL, winner = pos[seat].every(p => p === GOAL) ? seat : null, again = winner == null && !ends && (s.die === 6 || cap.length > 0 || home);
    return { s: { ...s, pos, die: null, winner, turn: again || winner != null ? seat : nextSeat(s) }, from, to, cap, home, again };
  }
  const done = (s, seat) => s.pos[seat].filter(p => p === GOAL).length;
  const progress = (s, seat) => s.pos[seat].reduce((n, p) => n + lap(p) + 1, 0);
  const ranking = s => s.seats.slice().sort((a, b) => (b === s.winner) - (a === s.winner) || done(s, b) - done(s, a) || progress(s, b) - progress(s, a));

  /* ---------- 電腦 ---------- */
  /* 這枚棋下一輪可能被幾枚敵棋一次擲中 */
  function threats(s, seat, p) {
    const a = abs(seat, p); if (a < 0) return 0; let n = 0;
    for (const k of s.seats) if (k !== seat) for (const q of s.pos[k]) { if (q < 0) { if (a === START[k]) n++; } else for (let d = 1; d <= 6; d++) if (lap(q) + d < HOME_IN && abs(k, lap(q) + d) === a) n++; }
    return n;
  }
  /* level：0 嬰兒（隨機）1 青年（會擊飛、進終點）2 大師（還會比較被擊飛的風險與擊飛的價值） */
  function think(s, level = 1, rnd = Math.random) {
    const ms = legal(s); if (!ms.length) return null;
    if (level === 0) return ms[Math.floor(rnd() * ms.length)];
    let best = ms[0], bv = -Infinity;
    for (const t of ms) {
      const r = move(s, t); let v = rnd() * .5;
      if (level === 1) v += (r.home ? 60 : 0) + r.cap.length * 50 + (r.from < 0 ? 40 : 0) + r.to / 10;
      else {
        const after = { ...r.s, die: null };
        v += (r.home ? 30 : 0) + (r.again && s.die !== 6 ? 10 : 0) + (r.from < 0 ? 18 : 0) + (r.from < HOME_IN && r.to >= HOME_IN ? 14 : 0) + (r.to - Math.max(r.from, 0)) * .5;
        for (const [k, i] of r.cap) v += 14 + s.pos[k][i] * .8;
        for (const p of after.pos[s.turn]) v -= threats(after, s.turn, p) * (p + 8) / 6;
      }
      if (v > bv) { bv = v; best = t; }
    }
    return best;
  }
  /* 電腦的難度（0 嬰兒 1 青年 2 大師），一般模式與特鳩模式共用；真人一律是每面 1/6 的骰子，不看這裡。
     BOT_DICE：電腦擲出 1～6 的權重，期望值約 2.5、3.0、3.43。BOT_SLIP：選步失誤率，失誤時從能走的棋隨便挑一枚。要調強弱改這兩行就好；
     改 BOT_DICE 時，board_online_core.js 的 BOTV 與 TJV 要一起加一，否則新舊頁面在連線時會算出不同的點數 */
  const BOT_DICE = [[7, 5, 3, 2, 2, 1], [3, 3, 2, 2, 2, 1], [6, 6, 6, 6, 6, 5]], BOT_SLIP = [1, .25, .05];
  /** 電腦擲一次：u 是 0～1（不含 1）的亂數，回傳 1～6 */
  function botDie(level, u) { const w = BOT_DICE[level] || BOT_DICE[1]; let x = u * w.reduce((a, b) => a + b, 0); for (let i = 0; i < 6; i++) if ((x -= w[i]) < 0) return i + 1; return 6; }
  /** 電腦選步：先看這次有沒有失誤，沒有才照評分挑。特鳩模式把自己的 legal、think 傳進來 */
  function botThink(s, level = 1, rnd = Math.random, rules = { legal, think }) {
    const ms = rules.legal(s); if (!ms.length) return null;
    return rnd() < BOT_SLIP[level] ? ms[Math.floor(rnd() * ms.length)] : rules.think(s, level, rnd);
  }
  const api = { BOT_DICE, BOT_SLIP, botDie, botThink, LOOP, HOME_IN, GOAL, RIM, START, TRACK, HOMEWAY, YARD, abs, lap, trail, cell, start, legal, blocked, target, rush, cast, roll, pass, move, done, progress, ranking, threats, think };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LudoEngine = api;
})(typeof self !== 'undefined' ? self : this);
