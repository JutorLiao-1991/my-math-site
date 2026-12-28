/* 日式麻將電腦對手測試（CI 會跑）。RIICHI_DUEL 可調整難度對打的場數，預設 120。 */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const C = require('../games/riichi_core.js'), AI = require('../games/riichi_ai.js');
const { duel, play, rng } = require('./riichi_duel.cjs');
let tests = 0;
function test(name, fn) { fn(); tests++; console.log('ok ' + name); }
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

test('電腦只看自己的視角：不改動視角；把別家手牌與牌山全部換掉，決定不變', () => {
  let n = 0;
  for (let g = 0; g < 12; g++) play(['easy', 'mid', 'mid', 'easy'], 900 + g, {}, (s, seat, v) => {
    if (++n % 7) return;
    const t = { ...s, hands: s.hands.map((h, i) => (i === seat ? h : h.split(',')[0].replace('*', '').replace(/[mpsz]\d+/g, (x) => 'z' + '1'.repeat(x.length - 1)) + (s.riichi[i] ? '*' : '') + h.slice(h.split(',')[0].length))), wall: s.wall.map((p, i) => (i >= 126 && i < 126 + s.doraN ? p : 'z1')), seed: 0 };
    for (const lv of ['easy', 'mid']) assert.deepEqual(AI.decide(freeze(C.viewOf(s, seat)), lv, rng(n)), AI.decide(freeze(C.viewOf(t, seat)), lv, rng(n)));
  });
  assert.ok(n > 3000);
  const src = fs.readFileSync(path.join(__dirname, '../games/riichi_ai.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/\.(wall|seed|hands|pend|walls|riichiFuriten)\b/.test(src), '電腦程式不可以碰隱藏資料');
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
test('每一步都合法、速度足夠', () => {
  const t = process.hrtime.bigint(); let n = 0, worst = 0;
  for (let g = 0; g < 20; g++) play(['mid', 'mid', 'mid', 'mid'], 4000 + g, {}, (s, seat, v) => { const a = process.hrtime.bigint(); AI.decide(v, 'mid', rng(1)); worst = Math.max(worst, Number(process.hrtime.bigint() - a) / 1e6); n++; });
  console.log(`   ${n} 步，平均 ${(Number(process.hrtime.bigint() - t) / 1e6 / n / 2).toFixed(2)} ms，最慢 ${worst.toFixed(1)} ms`); assert.ok(worst < 400);
});
const GAMES = +process.env.RIICHI_DUEL || 120;
test(`難度分級：青年 1 位對幼年 3 位，${GAMES} 場東風戰平均名次 2.40 以內`, () => {
  const r = duel('mid', 'easy', GAMES, 5000); console.log(`   平均名次 ${r.avg.toFixed(2)}（誤差 ${r.se.toFixed(2)}），名次分布 ${r.places}`); assert.ok(r.avg <= 2.4);
});
console.log(`Riichi AI checks passed (${tests})`);
