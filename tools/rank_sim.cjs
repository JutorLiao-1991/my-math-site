/* 排行榜難度權重的模擬：基準玩家對每個電腦難度各打 N 局，印出勝率（算權重的公式在 games/rank_weight.js）。
   用法：node tools/rank_sim.cjs <rv|wm|ld|hf|rk|mj> <難度代號> <局數> [種子] [限時毫秒] [同時跑幾個程序，預設 4]
     node tools/rank_sim.cjs rv 4 1000 1 30       # 黑白棋，基準對大師 1,000 局，限時難度每步最多想 30 毫秒
     node tools/rank_sim.cjs ld 2 10000 1 0 4     # 十字戲，對一到三位大師各 10,000 局
   基準玩家＝該遊戲的青年鳩特；十字戲的青年鳩特擲的是加權骰子，真人不是，所以基準改成「青年的選步＋公平骰子、不失誤」（與 tests/test_ludo_bots.cjs 相同）。
   黑白棋的青年以上沒有亂數，同樣的開局會下出同一盤，所以每盤先隨機下 6 手再開始。
   勝＝一局贏（和棋、流局不算勝）；日麻＝東風戰第一名；花牌＝6 局賽總文數較高；拉密＝標準破冰一局獲勝。 */
'use strict';
const path = require('node:path'), fs = require('node:fs'), { fork } = require('node:child_process');
const load = (n) => require(path.join(__dirname, '../games', n)), read = (n) => fs.readFileSync(path.join(__dirname, '../games', n), 'utf8');
function rng(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/* 兩人棋：回傳 1 勝、0.5 和、0 敗 */
function board(name, openPlies) {
  const E = load(name);
  return (lv, i, r, ms) => {
    const me = i % 2 ? 1 : -1; let p = E.start(), hist = [p], n = 0;
    for (;;) {
      const st = E.status(p, hist); if (st.over) return st.winner === me ? 1 : st.winner === 0 ? 0.5 : 0;
      const level = p.side === me ? 2 : lv, l = E.legal(p); if (!l.length) return p.side === me ? 0 : 1;
      const m = n++ < openPlies ? l[Math.floor(r() * l.length)] : E.think(p, { level, rnd: r, history: hist.slice(0, -1), ...(ms && level === 4 ? { time: ms } : {}) });
      p = E.play(p, m); hist.push(p);
    }
  };
}
const GAMES = {
  rv: () => board('reversi_engine.js', 6),
  wm: () => board('watermelon_engine.js', 0),
  ld: () => {
    const E = load('ludo_engine.js');
    return (lv, i, r, ms, foes) => {
      const n = foes + 1; let s = E.start(n, true); s = { ...s, turn: s.seats[Math.floor(r() * n)] }; const me = s.seats[i % n];
      while (s.winner == null) {
        const mine = s.turn === me; s = E.roll(s, E.cast(s, mine ? 1 + Math.floor(r() * 6) : E.botDie(lv, r())));
        const t = mine ? E.think(s, 1, r) : E.botThink(s, lv, r); s = t === null ? E.pass(s).s : E.move(s, t).s;
      }
      return s.winner === me ? 1 : 0;
    };
  },
  hf: () => {
    const m = { exports: {} }; new Function('module', read('hanafuda_koikoi.html').split('<script>')[1].split('</script>')[0])(m); const E = m.exports;
    return (lv, i, r) => { Math.random = r; E.newGame(lv, 6, 1 + Math.floor(r() * 999999), [true, true], [1, lv]); const [a, b] = E.G.totals; return a > b ? 1 : a === b ? 0.5 : 0; };
  },
  rk: () => {
    const C = load('rummikub_core.js'), H = load('rummikub_hard.js'), cfg = new Function('return ' + /const LEVEL_CFG = (\{[\s\S]*?\n  \});/.exec(read('rummikub_ui.js'))[1])(), ids = C.BOT_STAGES.map((b) => b.id);
    return (lv, i, r, ms) => {
      let s = C.newGame({ players: 4, seed: Math.floor(r() * 2 ** 31) }); const me = i % 4; s.turn = Math.floor(r() * 4);
      while (s.status === 'playing') {
        const v = C.viewOf(s, s.turn), b = cfg[ids[s.turn === me ? 1 : lv]];
        let mv = b.level === 'hard' ? H.aiChooseMoveHard(v, { ...b.opts, ...(ms ? { timeLimitMs: Math.min(ms, b.opts.timeLimitMs) } : {}) }) : C.aiChooseMove(v, b.level);
        if (!mv || (mv.action === 'play' && !C.validateTurn(v, mv).ok)) mv = { action: 'draw' };
        if (mv.action === 'play') { const x = C.applyPlay(s, mv); if (!x.ok) throw new Error(x.code); s = x.state; } else s = C.applyDraw(s);
      }
      return s.winner === me ? 1 : 0;
    };
  },
  mj: () => {
    const { play } = require('../tests/riichi_duel.cjs'), ids = load('riichi_ai.js').LEVELS.map((l) => l.id);
    return (lv, i, r) => { const me = i % 4, { final } = play([0, 1, 2, 3].map((k) => ids[k === me ? 1 : lv]), Math.floor(r() * 2 ** 31), { length: 'east' }); return final.order[0] === me ? 1 : 0; };
  },
};
function part(g, lv, n, seed, ms, from) {
  const one = GAMES[g](), foes = g === 'ld' ? [1, 2, 3] : [1];
  return foes.map((o) => { let w = 0, d = 0; for (let i = from; i < from + n; i++) { const x = one(lv, i, rng(seed * 1000003 + i * 7919 + o), ms, o); if (x === 1) w++; else if (x) d++; } return { o, n, w, d }; });
}
if (process.send && process.argv[2] === '--part') { const [g, lv, n, seed, ms, from] = process.argv.slice(3).map((x, i) => (i ? +x : x)); process.send(part(g, lv, n, seed, ms, from)); process.disconnect(); }
else if (require.main === module) {
  const [g, lv, n = '1000', seed = '1', ms = '0', jobs = '4'] = process.argv.slice(2); if (!GAMES[g] || !(+lv >= 0)) { console.error('用法見檔案開頭'); process.exit(1); }
  const t0 = Date.now(), J = +jobs, size = Math.ceil(+n / J);
  Promise.all(Array.from({ length: J }, (_, k) => new Promise((ok, no) => {
    const c = fork(__filename, ['--part', g, lv, String(Math.max(0, Math.min(size, +n - k * size))), seed, ms, String(k * size)]); let got = null; c.on('message', (m) => { got = m; }); c.on('exit', (code) => (got ? ok(got) : no(new Error('子程序結束 ' + code))));
  }))).then((all) => {
    for (const o of all[0].map((x) => x.o)) {
      const s = all.map((x) => x.find((y) => y.o === o)).reduce((a, b) => ({ n: a.n + b.n, w: a.w + b.w, d: a.d + b.d }), { n: 0, w: 0, d: 0 }), p = s.w / s.n;
      console.log(JSON.stringify({ game: g, level: +lv, ...(g === 'ld' ? { foes: o } : {}), n: s.n, win: s.w, draw: s.d, rate: +p.toFixed(4), ci95: +(1.96 * Math.sqrt(p * (1 - p) / s.n)).toFixed(4), sec: +((Date.now() - t0) / 1000).toFixed(1), ms: +ms }));
    }
  }).catch((e) => { console.error(e); process.exit(1); });
}
module.exports = { part };
