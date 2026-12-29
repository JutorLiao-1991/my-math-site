/* 日式麻將電腦對手測試（CI 會跑）。RIICHI_DUEL 可調整幼年、青年對打的場數，預設 120；成年、大師的對打見 riichi_duel.cjs 的說明。 */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const C = require('../games/riichi_core.js'), AI = require('../games/riichi_ai.js'), P = require('../games/riichi_pro.js'), M = require('../games/riichi_majiang.js');
const { load } = require('./riichi_replay.cjs');
const { duel, play, rng } = require('./riichi_duel.cjs');
let tests = 0; const ALL = AI.LEVELS.map((l) => l.id);
function test(name, fn) { const t = Date.now(); fn(); tests++; console.log(`ok ${name}（${Date.now() - t} ms）`); }
const freeze = (x) => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x); } return x; };
const J = 'm159p159s1z123456', tilesOf = (str) => (str.match(/[mpsz]\d+/g) || []).flatMap((x) => [...x.slice(1)].map((n) => x[0] + n));
function deal({ h, d, dora = ['s2'], rules = {} }) {
  const r = { aka: { m: 0, p: 0, s: 0 }, ...rules }, left = C.fullTiles(r.aka), w = Array(136).fill(null);
  const put = (i, p) => { const k = left.indexOf(p); assert.ok(k >= 0, '牌不夠：' + p); left.splice(k, 1); w[i] = p; };
  const hs = h.map(tilesOf); hs.forEach((x) => assert.equal(x.length, 13)); let pos = 0; for (const k of [4, 4, 4, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < k; j++) put(pos++, hs[i].shift());
  d.forEach((p, i) => put(52 + i, p)); dora.forEach((p, i) => put(126 + i, p)); for (let i = 0; i < 136; i++) if (!w[i]) w[i] = left.pop();
  return C.newGame({ rules: r, walls: [w] });
}
const cut = (s, p, riichi) => { const r = C.apply(s, { seat: s.turn, t: 'discard', p: p || C.optionsOf(s, s.turn).discard.at(-1), ...(riichi ? { riichi } : {}) }); assert.ok(r.ok, r.code); return r.s; };
const say = (s, seat, lv, seed = 1) => AI.decide(C.viewOf(s, seat), lv, rng(seed));

/** 把這個座位看不到的東西全部換掉：別家手牌、牌山、裏寶牌、種子 */
const scramble = (s, seat) => ({ ...s, seed: 0,
  hands: s.hands.map((h, i) => (i === seat ? h : h.split(',')[0].replace('*', '').replace(/[mpsz]\d+/g, (x) => 'z' + '1'.repeat(x.length - 1)) + (s.riichi[i] ? '*' : '') + h.slice(h.split(',')[0].length))),
  wall: s.wall.map((p, i) => (i >= 126 && i < 126 + s.doraN ? p : 'z1')) });
test('四級電腦都只看自己的視角：不改動視角；把別家手牌與牌山全部換掉，決定不變', () => {
  assert.deepEqual(AI.LEVELS.map((l) => l.stage), ['幼年', '青年', '成年', '大師']);
  let n = 0; const done = {};
  for (let g = 0; g < 12; g++) play(['easy', 'mid', 'mid', 'easy'], 900 + g, {}, (s, seat, v) => {
    if (++n % 7) return;
    const t = scramble(s, seat); assert.notDeepEqual(t.wall, s.wall);
    for (const lv of ALL) {
      if (lv === 'master' && n % 21) continue;
      const a = AI.decide(freeze(C.viewOf(s, seat)), lv, rng(n)); assert.deepEqual(a, AI.decide(freeze(C.viewOf(t, seat)), lv, rng(n)), lv);
      assert.ok(C.apply(s, a).ok, lv); done[lv] = (done[lv] || 0) + 1;
    }
  });
  assert.ok(n > 3000); for (const lv of ALL) assert.ok(done[lv] > 100, lv);
  for (const f of ['riichi_ai.js', 'riichi_pro.js', 'riichi_worker.js']) {
    const src = fs.readFileSync(path.join(__dirname, '../games', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/\.(wall\[|seed|hands|pend|walls|riichiFuriten)\b/.test(src) && !/\bs\.wall\b/.test(src), f + ' 不可以碰隱藏資料');
  }
});
test('電腦收到的視角裡沒有任何隱藏欄位', () => {
  const allow = ['v', 'seat', 'rules', 'no', 'wind', 'kyoku', 'honba', 'sticks', 'dealer', 'dealer0', 'scores', 'phase', 'turn', 'left', 'dora', 'hand', 'melds', 'counts', 'rivers', 'riichi', 'last', 'waits', 'furiten', 'options', 'result', 'final'].sort();
  play(ALL.map(() => 'mid'), 77, {}, (s, seat, v) => { assert.deepEqual(Object.keys(v).sort(), allow); assert.equal(v.result, null); });
});
test('高階電腦的快速向聽數與題庫 40,000 題一致', () => {
  let n = 0;
  for (const k of [1, 2, 3, 4]) for (const { q, x } of load('majiang_xiangting_' + k)) { n++; assert.equal(P.shanten(new M.Shoupai(q)), Math.min(...x.map((y) => (y === null ? Infinity : y)))); }
  assert.equal(n, 40000);
});
test('從公開的河還原全場打牌順序與安全牌：與實際順序相同', () => {
  let log = [], no = -1, checked = 0, calls = 0;
  for (let g = 0; g < 6; g++) { no = -1; play(['mid', 'easy', 'mid', 'easy'], 60 + g, {}, (s, seat, v) => {
    if (s.no !== no) { no = s.no; log = []; }
    const all = P.discardOrder(v), total = s.rivers.reduce((t, r) => t + r.length, 0); assert.equal(all.length, total);
    if (total > log.length) { assert.equal(total, log.length + 1); log.push([s.last.seat, s.last.p]); }
    assert.deepEqual(all.map((x) => [x.seat, x.p]), log); checked++; if (all.some((x) => x.c !== undefined)) calls++;
  }); }
  assert.ok(checked > 1000 && calls > 500);
});
test('幼年：只碰役牌；能立直就立直；能和就和', () => {
  let s = deal({ h: [J, 'm159p159s19z77123', J, J], d: ['z7'] }); s = cut(s); let pon = 0;
  for (let i = 0; i < 60; i++) if (say(s, 1, 'easy', i).t === 'pon') pon++; assert.ok(pon > 35 && pon < 60, '役牌多半會碰：' + pon);
  s = cut(deal({ h: [J, 'm159p14488s19z123', J, J], d: ['p8'] })); for (let i = 0; i < 20; i++) assert.equal(say(s, 1, 'easy', i).t, 'pass');
  s = cut(deal({ h: [J, 'm234567p23488s67', J, J], d: ['z7', 'z7'] })); const a = say(s, 1, 'easy'); assert.ok(a.riichi);
  s = cut(deal({ h: [J, 'm234567p23488s67', J, J], d: ['s8'] })); assert.equal(say(s, 1, 'easy').t, 'ron');
});
test('青年：沒有役的牌不亂鳴；役牌與斷么九會鳴', () => {
  let s = cut(deal({ h: [J, 'm123p2278s45689z2', J, J], d: ['p9'] })); assert.ok(C.optionsOf(s, 1).chi.length); assert.equal(say(s, 1, 'mid').t, 'pass');
  s = cut(deal({ h: [J, 'm234p4478s345z77m9', J, J], d: ['z7'] })); assert.equal(say(s, 1, 'mid').t, 'pon');
  s = cut(deal({ h: [J, 'm234p4467s33567z2', J, J], d: ['p8'] })); assert.equal(say(s, 1, 'mid').t, 'chi');
  s = cut(deal({ h: [J, 'm234p4467s33567z2', J, J], d: ['p8'], rules: { kuitan: false } })); assert.equal(say(s, 1, 'mid').t, 'pass', '不可食斷時就不吃');
});
test('青年：有人立直、自己還差得遠，就跟打現物', () => {
  /* 座位 0 立直，河裡有九索；座位 1 手牌很散，手上有一張九索 */
  let s = deal({ h: ['m234567p23488s67', 'm147p147s1489z123', J, J], d: ['s9', 'z7'] });
  s = cut(s, 's9_', true); assert.equal(s.riichi[0], 2); assert.equal(s.turn, 1);
  for (let i = 0; i < 10; i++) assert.equal(say(s, 1, 'mid', i).p.slice(0, 2), 's9');
  const easy = new Set(); for (let i = 0; i < 40; i++) easy.add(say(s, 1, 'easy', i).p.slice(0, 2)); assert.ok(easy.size > 3, '幼年不防守');
});
test('青年：先打沒用的字牌；聽牌提示的剩餘張數正確', () => {
  let s = deal({ h: ['m23p2388s2345699', J, J, J], d: ['z7'] });
  assert.equal(say(s, 0, 'mid').p.slice(0, 2), 'z7');
  const v = C.viewOf(deal({ h: ['m234567p23488s67', J, J, J], d: ['s5'] }), 0), w = AI.waitsAfter(v, 's5');
  assert.deepEqual(w.map((x) => [x.p, x.n]), [['s5', 3], ['s8', 4]], '剩餘張數要扣掉自己手上看得到的');
});
const act = (s, seat, lv) => { const a = AI.decide(C.viewOf(s, seat), lv, rng(1)); assert.ok(C.apply(s, a).ok); return a; };
test('危險度：現物為 0；筋比無筋安全；壁後面的牌較安全', () => {
  let s = deal({ h: ['m123456789p1199', 'm147p258s258z1234', J, J], d: ['p5', 'z5'] }); s = cut(s, 'p5_', true); assert.equal(s.turn, 1);
  const v = C.viewOf(s, 1), b = new P.Brain(v, 'hard'), d = b.danger(M.Shoupai.fromString(v.hand));
  assert.equal(d('p5'), 0); assert.ok(d('p2') < d('m4')); assert.ok(d('p8') < d('s8')); assert.ok(d('z5') < d('s5'));
});
test('成年、大師：有人立直、自己還差得遠，就打安全牌', () => {
  let s = deal({ h: ['m234567p23488s67', 'm147p147s1489z123', J, J], d: ['s9', 'z7'] }); s = cut(s, 's9_', true);
  for (const lv of ['hard', 'master']) assert.equal(act(s, 1, lv).p.slice(0, 2), 's9', lv);
});
test('成年、大師：聽牌且牌大時會推進，不會為了安全拆掉', () => {
  let s = deal({ h: ['m234567p23488s67', 'm2340678p55s6789', J, J], d: ['z7', 's9'], dora: ['m4'], rules: { aka: { m: 1, p: 0, s: 0 } } }); s = cut(s, 'z7_', true);
  for (const lv of ['hard', 'master']) { const a = act(s, 1, lv), sp = M.Shoupai.fromString(C.viewOf(s, 1).hand).dapai(a.p.slice(0, 2)); assert.equal(P.shanten(sp), 0, lv + ' ' + a.p); }
});
test('成年、大師：沒有役就不鳴；斷么九加寶牌會鳴', () => {
  let s = cut(deal({ h: [J, 'm123p2278s45689z2', J, J], d: ['p9'] })); for (const lv of ['hard', 'master']) assert.equal(act(s, 1, lv).t, 'pass', lv);
  s = cut(deal({ h: [J, 'm234p4467s33567z2', J, J], d: ['p8'], dora: ['s2'] })); for (const lv of ['hard', 'master']) assert.equal(act(s, 1, lv).t, 'chi', lv);
});
test('成年：已有役而且夠大就默聽；牌小就立直', () => {
  const hand = (dora) => cut(deal({ h: [J, 'm22345678p234s67', J, J], d: ['z7', 'z6'], dora: [dora] })); let a = act(hand('z1'), 1, 'hard');
  assert.equal(a.p, 'z6_'); assert.ok(a.riichi, '斷么九加平和只有 2,000 點：立直');
  a = act(hand('m1'), 1, 'hard'); assert.equal(a.p, 'z6_'); assert.ok(!a.riichi, '再加兩張寶牌有 7,700 點：默聽');
});
test('四級混打完整的東風戰與半莊：每一步都合法、點數守恆、名次完整', () => {
  let hands = 0; const types = {};
  for (const [i, length] of ['east', 'east', 'south', 'one'].entries()) {
    const { final, st } = play([0, 1, 2, 3].map((k) => ALL[(k + i) % 4]), 300 + i, { length }, (s) => { assert.equal(s.scores.reduce((a, b) => a + b, 0) + s.sticks * 1000, 100000); });
    assert.deepEqual(final.order.slice().sort(), [0, 1, 2, 3]); assert.equal(final.scores.reduce((a, b) => a + b, 0), 100000); assert.ok(Math.abs(final.points.reduce((a, b) => a + b, 0)) < 1e-9);
    hands += st.hands; types.draw = (types.draw || 0) + st.draw; types.win = (types.win || 0) + st.win.reduce((a, b) => a + b, 0);
  }
  console.log(`   ${hands} 局，和牌 ${types.win}、流局 ${types.draw}`); assert.ok(hands >= 10 && types.win > 0);
});
test('大師的思考時間：最慢一步 1.5 秒以內', () => {
  let n = 0, sum = 0, worst = 0;
  play(['master', 'mid', 'mid', 'mid'], 704, {}, (s, seat, v) => { if (seat) return; const t = process.hrtime.bigint(); AI.decide(v, 'master'); const ms = Number(process.hrtime.bigint() - t) / 1e6; n++; sum += ms; worst = Math.max(worst, ms); });
  console.log(`   ${n} 步，平均 ${(sum / n).toFixed(0)} ms，最慢 ${worst.toFixed(0)} ms`); assert.ok(worst < 1500);
});
test('每一步都合法、速度足夠', () => {
  const t = process.hrtime.bigint(); let n = 0, worst = 0;
  for (let g = 0; g < 20; g++) play(['mid', 'mid', 'mid', 'mid'], 4000 + g, {}, (s, seat, v) => { const a = process.hrtime.bigint(); AI.decide(v, 'mid', rng(1)); worst = Math.max(worst, Number(process.hrtime.bigint() - a) / 1e6); n++; });
  console.log(`   ${n} 步，平均 ${(Number(process.hrtime.bigint() - t) / 1e6 / n / 2).toFixed(2)} ms，最慢 ${worst.toFixed(1)} ms`); assert.ok(worst < 400);
});
const GAMES = +process.env.RIICHI_DUEL || 120;
test(`難度分級：青年 1 位對幼年 3 位，${GAMES} 場東風戰平均名次 2.40 以內`, () => {
  const r = duel('mid', 'easy', GAMES, 5000); console.log(`   平均名次 ${r.avg.toFixed(2)}（誤差 ${r.se.toFixed(2)}），名次分布 ${r.places}`); assert.ok(r.avg <= 2.4);
});
test('難度分級（小樣本）：成年 1 位對青年 3 位，80 場東風戰平均名次優於同實力的 2.50', () => {
  const r = duel('hard', 'mid', 80, 5000); console.log(`   平均名次 ${r.avg.toFixed(2)}（誤差 ${r.se.toFixed(2)}），名次分布 ${r.places}`); assert.ok(r.avg < 2.5);
});
console.log(`Riichi AI checks passed (${tests})`);
