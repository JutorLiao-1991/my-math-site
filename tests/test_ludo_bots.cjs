/* 十字戲電腦的強弱：骰子加權、選步失誤率、連線時各端點數一致。node tests/test_ludo_bots.cjs（加 SIM=1000 另外印出新舊電腦對打的勝率） */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), load = n => require(path.join(__dirname, '../games', n + '.js'));
const E = load('ludo_engine'), T = load('ludo_tejiu'), C = load('board_online_core'), OLD = require('./data/board_online/core_before_tejiu.js').create('ld', E), LV = ['嬰兒', '青年', '大師'];
const rng = a => () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const WEIGHT = [[7, 5, 3, 2, 2, 1], [3, 3, 2, 2, 2, 1], [6, 6, 6, 6, 6, 5]], MEAN = [2.5, 3, 120 / 35], T0 = 1e9, on = (...us) => Object.fromEntries(us.map(u => [u, { on: true, t: 1 }]));
const near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}：${got} 應接近 ${want}`), pct = x => (x * 100).toFixed(1) + '%', mean = c => c.reduce((n, x, i) => n + x * (i + 1), 0) / c.reduce((a, b) => a + b, 0);
/* 點數分布 c（1～6 各幾次）是否符合權重 w：每一面都在 4.5 個標準差內 */
const fits = (c, w, what) => { const n = c.reduce((a, b) => a + b, 0), sum = w.reduce((a, b) => a + b, 0); c.forEach((x, i) => { const p = w[i] / sum; near(x / n, p, 4.5 * Math.sqrt(p * (1 - p) / n), `${what} 擲出 ${i + 1}`); }); };

/* 骰子：權重就是指定的數字；照權重切成等份，每份剛好一次 */
assert.deepEqual(E.BOT_DICE, WEIGHT); assert.deepEqual(E.BOT_SLIP, [1, .25, .05]);
WEIGHT.forEach((w, lv) => {
  const sum = w.reduce((a, b) => a + b, 0), exact = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < sum; i++) exact[E.botDie(lv, (i + .5) / sum) - 1]++; assert.deepEqual(exact, w); near(mean(exact), MEAN[lv], .001, '期望'); assert.deepEqual([E.botDie(lv, 0), E.botDie(lv, 1 - 2 ** -32)], [1, 6]);
  const r = rng(lv + 1), c = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 200000; i++) c[E.botDie(lv, r()) - 1]++; fits(c, w, LV[lv]); console.log(`ok ${LV[lv]}骰子 20 萬次：期望 ${mean(c).toFixed(3)}，擲 6 ${pct(c[5] / 200000)}`);
});

/* 失誤率：擺一個評分最佳唯一、有四枚可走的局面，看多常沒走最佳的那枚（隨便挑也有 1/4 機會挑中最佳） */
for (const [name, X, s] of [['一般', E, { ...E.start(2), pos: { 0: [3, 10, 20, 30], 2: [-1, -1, 9, -1] }, die: 5 }], ['特鳩', T, { ...T.init({ ...E.start(2), pos: { 0: [3, 10, 20, 30], 2: [-1, -1, 9, -1] } }, 5), die: 5 }]]) {
  assert.equal(X.legal(s).length, 4); const cap = X.legal(s).filter(t => X.move(s, t).cap.length); assert.equal(cap.length, 1, '有一枚能擊飛'); const r = rng(77);
  for (let i = 0; i < 300; i++) for (const lv of [1, 2]) assert.equal(X.think(s, lv, r), cap[0], '評分最佳是擊飛');
  for (const [lv, slip] of [[0, 1], [1, .25], [2, .05]]) { const n = 60000, c = [0, 0, 0, 0]; for (let i = 0; i < n; i++) c[X.botThink(s, lv, r)]++; const off = 1 - c[cap[0]] / n, want = slip * .75; near(off, want, 4.5 * Math.sqrt(want * (1 - want) / n), `${name}${LV[lv]}沒走最佳`); c.forEach((x, t) => { if (t !== cap[0]) near(x / n, slip / 4, .01, '失誤時平均挑'); }); console.log(`ok ${name}模式 ${LV[lv]}失誤率約 ${pct(off / .75)}`); }
}
assert.equal(E.botThink({ ...E.start(2), die: 3 }, 1), null);

/* 特鳩：爆點、烏龜、金骰不加權 */
assert.deepEqual(['gold', 'baodian', 'wugui', null].map(T.fair), [false, false, false, true]);

/* 連線：真人（含逾時代走）均勻、電腦照這局的程度；兩台裝置重播相同；爆點與烏龜照卡片；接手前後分得清楚 */
for (const tj of [0, 1]) for (const lv of [0, 1, 2]) {
  const O = C.create('ld', E, T), far = C.create('ld', E, T), good = x => { assert.ok(x.ok, x.code); return x.room && O.normRoom(JSON.parse(JSON.stringify(O.toDb(x.room)))); }, human = [0, 0, 0, 0, 0, 0], bot = [0, 0, 0, 0, 0, 0], cardDie = {}; let taken = 0;
  for (let seed = 1; seed <= (tj ? 6 : 10); seed++) {
    let r = null, now = T0; for (const u of ['ua', 'ub']) r = good(O.joinRoom(r, { rid: 'r1', uid: u, name: u, now, cfg: { total: 4, lv, tj }, gate: { open: true } })); for (const u of ['ua', 'ub']) r = good(O.setReady(r, u, true, now)); r = good(O.startGame(r, 'ua', { seed: seed * 7919 + lv, now, gate: { open: true } })); assert.equal(r.g.lv, lv);
    for (let i = 0; r.st === 'play'; i++) {
      if (i === 60) { r = good(O.act(r, 'ua', { t: 'decide', seat: r.g.seats.findIndex(s => s.uid === 'ub'), choice: 'bot' }, now, { ua: { on: true, t: 1 }, ub: { on: false, t: 0 } })); taken++; } if (i === 160) r = good(O.act(r, 'ub', { t: 'reclaim' }, now, on('ua', 'ub')));
      const v = O.replay(r.g), s = v.s, seat = r.g.seats[v.turn], k = tj ? s.die != null ? s.tj.roll : T.kind(s) : E.rush(s) ? 'gold' : null; now += 1e5; const len = r.g.log.length; if (seat.ctl === 'h' && !(tj && s.tj.offer)) for (const m of ['8', '9']) assert.equal(O.act(r, seat.uid, { t: 'move', m, n: len }, r.g.dl, {}).code, 'BAD_MOVE', '真人不能用電腦的骰子'); r = good(O.act(r, 'ua', { t: seat.ctl === 'b' ? 'bot' : 'timeout', n: len }, now, on('ua', 'ub')));
      const ch = r.g.log[len]; if (tj && s.tj.offer) continue; if (!'rc89'.includes(ch)) continue; assert.equal('89'.includes(ch), seat.ctl === 'b'); const w = O.replay(r.g), nth = r.g.log.slice(0, len).replace(/[^rc89]/g, '').length, raw = O.rawAt(r.g, ch, nth, !tj ? true : T.fair(k)); if (r.g.log.length % 150 === 0) assert.deepEqual(far.replay(r.g), w); if (w.s.die != null) assert.equal(w.s.die, tj ? T.faces(k)[raw - 1] : k === 'gold' ? 6 : raw);
      if (k === 'gold') assert.equal(w.s.die, 6); else if (k === 'baodian' || k === 'wugui') (cardDie[k] ||= [0, 0, 0, 0, 0, 0])[raw - 1]++; else (seat.ctl === 'b' ? bot : human)[raw - 1]++;
    }
    assert.ok(O.verify(r.g)); assert.deepEqual(far.replay(r.g), O.replay(r.g)); if (r.g.log.includes('8')) { const { lv: _, ...g } = r.g; assert.equal(O.replay(g), null, '沒有 lv 的局不該出現電腦的字'); }
  }
  fits(bot, WEIGHT[lv], `連線${LV[lv]}`); fits(human, [1, 1, 1, 1, 1, 1], '連線真人'); if (tj) for (const k of ['baodian', 'wugui']) fits(cardDie[k], [1, 1, 1, 1, 1, 1], k); assert.ok(taken); console.log(`ok 連線${tj ? '特鳩' : '一般'}・${LV[lv]}：電腦期望 ${mean(bot).toFixed(2)}（${bot.reduce((a, b) => a + b)} 次），真人 ${mean(human).toFixed(2)}（${human.reduce((a, b) => a + b)} 次）`);
}

/* 舊版頁面也在房裡：這局不寫 lv，電腦沿用均勻的骰子，兩邊重播相同，不會作廢；舊版離開後，新頁面補上標記就恢復 */
{ const O = C.create('ld', E, T), db = x => JSON.parse(JSON.stringify(O.toDb(x))); let r = O.joinRoom(null, { rid: 'r1', uid: 'ua', name: 'a', now: T0, cfg: { total: 3 } }).room; assert.equal(O.untagged(r, 'ua'), false);
  r = OLD.joinRoom(OLD.normRoom(db(r)), { rid: 'r1', uid: 'ub', name: 'b', now: T0 }).room; r = O.normRoom(OLD.toDb(r)); assert.equal(O.untagged(r, 'ua'), true); r = O.joinRoom(r, { rid: 'r1', uid: 'ua', name: 'a', now: T0 }).room; assert.deepEqual([r.mem.ua.v, r.mem.ub.v], [1, undefined]);
  for (const u of ['ua', 'ub']) r = O.setReady(r, u, true, T0).room; r = O.startGame(r, 'ua', { seed: 9, now: T0 }).room; assert.equal('lv' in r.g, false); let now = T0; for (let i = 0; i < 200 && r.st === 'play'; i++) { const Q = i % 2 ? O : OLD, x = Q.normRoom(db(r)), v = Q.replay(x.g); now += 1e5; const y = Q.act(x, 'ua', { t: x.g.seats[v.turn].ctl === 'b' ? 'bot' : 'timeout', n: Q.steps(x.g) }, now, on('ua', 'ub')); assert.ok(y.ok, y.code); r = y.room; assert.doesNotMatch(r.g.log, /[89]/); assert.deepEqual(OLD.replay(OLD.normRoom(db(r)).g).s, O.replay(O.normRoom(db(r)).g).s); }
  console.log('ok 新舊頁面混在同一局'); }

/* 對打：old＝改版前的電腦（均勻骰子、不失誤） */
const SIM = +process.env.SIM || 0, NEW = lv => ({ die: r => E.botDie(lv, r()), go: (s, r) => E.botThink(s, lv, r) }), BEFORE = lv => ({ die: r => 1 + Math.floor(r() * 6), go: (s, r) => E.think(s, lv, r) });
/* players[0] 的勝率；座位輪流換，抵銷先手 */
function versus(players, n, r) { let win = 0; for (let g = 0; g < n; g++) { let s = E.start(players.length, true); const at = Object.fromEntries(s.seats.map((k, i) => [k, (i + g) % players.length])); s = { ...s, turn: s.seats[Math.floor(r() * s.seats.length)] }; while (s.winner == null) { const p = players[at[s.turn]]; s = E.roll(s, E.cast(s, p.die(r))); const t = p.go(s, r); s = t === null ? E.pass(s).s : E.move(s, t).s; } win += at[s.winner] === 0; } return win / n; }
{ const r = rng(2024), n = 200, young = versus([NEW(1), BEFORE(1)], n, r), up = versus([NEW(2), NEW(1)], n, r), low = versus([NEW(1), NEW(0)], n, r); assert.ok(young < .45, '青年比改版前弱：' + young); assert.ok(up > .55 && low > .6, `大師 > 青年 > 嬰兒：${up}、${low}`); console.log(`ok 強弱順序：新青年對舊青年 ${pct(young)}、大師對青年 ${pct(up)}、青年對嬰兒 ${pct(low)}（各 ${n} 局）`); }
if (SIM) { const r = rng(7), P = BEFORE(1), show = (t, ps) => console.log(`${t}\t${pct(versus(ps, SIM, r))}`); console.log(`— 模擬 ${SIM} 局 —`); [0, 1, 2].forEach(lv => show(`兩人局 新${LV[lv]} 對 舊${LV[lv]}`, [NEW(lv), BEFORE(lv)])); show('兩人局 新大師 對 新青年', [NEW(2), NEW(1)]); show('兩人局 舊大師 對 舊青年', [BEFORE(2), BEFORE(1)]);
  [0, 1, 2].forEach(lv => { show(`四人局 玩家（以舊青年代替）對三位 舊${LV[lv]}`, [P, BEFORE(lv), BEFORE(lv), BEFORE(lv)]); show(`四人局 玩家（以舊青年代替）對三位 新${LV[lv]}`, [P, NEW(lv), NEW(lv), NEW(lv)]); }); }
console.log('Ludo bots checks passed');
