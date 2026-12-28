/* 日式麻將自動對局：四位隨機但會往聽牌走的玩家，每一步都檢查不變量。
   用法：node tests/riichi_sim.cjs 10000 [種子]（局數；CI 只跑較少局，見 test_riichi_core.cjs） */
const assert = require('node:assert/strict');
const C = require('../games/riichi_core.js');
const HIDDEN = ['wall', 'seed', 'pend', 'opt', 'walls', 'waitsAll', 'tempFuriten', 'riichiFuriten', 'pos', 'end', 'hands', 'decl', 'lateDora'];
const count = (list) => { const m = {}; for (const p of list) m[p] = (m[p] || 0) + 1; return Object.keys(m).sort().map((k) => k + m[k]).join(); };
const handTiles = (h) => (h.match(/[mpsz][\d+=\-_]+/g) || []).flatMap((x) => (x.match(/\d/g) || []).map((n) => x[0] + n));

function check(s) {
  const n = s.scores.reduce((a, b) => a + b, 0) + s.sticks * 1000;
  assert.equal(n, 4 * s.rules.start, '總點數不守恆');
  if (s.phase === 'act' || s.phase === 'call') {
    const all = [...s.wall.slice(s.pos, s.end), ...s.wall.slice(122 + (122 - s.end)), ...s.wall.slice(s.end, 122), ...s.hands.flatMap(handTiles), ...s.rivers.flat().filter((r) => r.c === undefined).map((r) => r.p)];
    assert.equal(all.length, 136, '牌數不是 136'); assert.equal(count(all), count(s.wall), '牌的內容改變了');
    s.hands.forEach((h, i) => { const k = handTiles(h.split(',')[0]).length + 3 * C.meldsOf(h).length; assert.equal(k, s.phase === 'act' && i === s.turn ? 14 : 13, '手牌張數'); });
    assert.ok(C.waiting(s).length > 0, '沒有人可以動作（卡住）');
    assert.ok(s.kans <= 4 && s.doraN <= 5);
  }
}
function checkView(s, seat) {
  const v = C.viewOf(s, seat);
  for (const k of HIDDEN) assert.ok(!(k in v), '視角不可以有 ' + k);
  if (s.phase === 'act' || s.phase === 'call') {
    assert.equal(v.result, null);
    const o = v.options; if (v.phase === 'wait') assert.equal(o, null);
    /* 把別家手牌、牌山全部換掉，這個座位看到的東西必須一模一樣 */
    const t = { ...s, hands: s.hands.map((h, i) => (i === seat ? h : h.split(',')[0].replace('*', '').replace(/[mpsz]\d+/g, (x) => 'z' + '1'.repeat(x.length - 1)) + (s.riichi[i] ? '*' : '') + h.slice(h.split(',')[0].length))), wall: s.wall.map((p, i) => (i >= 126 && i < 126 + s.doraN ? p : 'z1')), waits: s.waits.map((w, i) => (i === seat ? w : ['z1'])), seed: 0, tempFuriten: s.tempFuriten.map((x, i) => (i === seat ? x : 1)) };
    assert.deepEqual(C.viewOf(t, seat), v, '視角洩漏了隱藏資訊');
  }
}
function run(hands, seed = 1, opt = {}) {
  let x = seed >>> 0;
  const rnd = () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const st = { hands: 0, games: 0, actions: 0, tsumo: 0, ron: 0, multi: 0, draw: 0, riichi: 0, chankan: 0, kans: 0, calls: 0, bust: 0, yaku: {}, maxPoints: 0 };
  const choose = (s, seat, style) => {
    const o = C.optionsOf(s, seat);
    if (o.kind === 'call') {
      if (o.ron && rnd() < 0.95) return { seat, t: 'ron' };
      const c = [...o.kan.map((m) => ({ t: 'kan', m })), ...o.pon.map((m) => ({ t: 'pon', m })), ...o.chi.map((m) => ({ t: 'chi', m }))];
      if (c.length && rnd() < style.call) return { seat, ...pick(c) };
      return { seat, t: 'pass' };
    }
    if (o.tsumo && rnd() < 0.97) return { seat, t: 'tsumo' };
    if (o.kan.length && rnd() < 0.7) return { seat, t: 'kan', m: pick(o.kan) };
    if (o.riichi.length && rnd() < 0.8) return { seat, t: 'discard', p: pick(o.riichi), riichi: true };
    if (rnd() < 0.05) return { seat, t: 'discard', p: pick(o.discard) };
    let best = 99, list = [];
    for (const p of o.discard) { const k = C.shantenAfter(s.hands[seat], p); if (k < best) { best = k; list = [p]; } else if (k === best) list.push(p); }
    return { seat, t: 'discard', p: pick(list) };
  };
  while (st.hands < hands) {
    let s = C.newGame({ seed: Math.floor(rnd() * 4294967296), dealer: Math.floor(rnd() * 4), rules: { length: pick(['east', 'south', 'one']), multiRon: rnd() < 0.8, ...(opt.rules || {}) } });
    st.games++;
    const style = [0, 1, 2, 3].map(() => ({ call: pick([0, 0.1, 0.4, 0.8]) }));
    check(s);
    while (s.phase !== 'over') {
      if (s.phase === 'end') { const r = C.apply(s, { t: 'next' }); assert.ok(r.ok); s = r.s; check(s); continue; }
      const seat = pick(C.waiting(s)), a = choose(s, seat, style[seat]), before = opt.freeze ? JSON.stringify(s) : null, v0 = s.v;
      if (rnd() < (opt.view === undefined ? 0.05 : opt.view)) for (let i = 0; i < 4; i++) checkView(s, i);
      const r = C.apply(s, { ...a, v: s.v });
      assert.ok(r.ok, r.code + ' ' + JSON.stringify(a));
      if (before) assert.equal(JSON.stringify(s), before, 'apply 改動了傳入的狀態');
      s = r.s; st.actions++;
      assert.ok(s.v >= v0); check(s);
      if (a.riichi) st.riichi++;
      if (s.phase === 'end' || s.phase === 'over') {
        st.hands++; const w = s.result; st[w.type]++; st.kans += s.kans; st.calls += s.calls ? 1 : 0;
        assert.equal(w.delta.reduce((p, q) => p + q, 0) % 1000, 0);
        if (w.winners.length > 1) st.multi++; if (w.chankan) st.chankan++;
        for (const x2 of w.winners) { assert.ok(x2.points > 0 && (x2.yakuman || x2.fuDetail)); st.maxPoints = Math.max(st.maxPoints, x2.points); for (const y of x2.yaku) st.yaku[y.id] = (st.yaku[y.id] || 0) + 1; }
        for (let i = 0; i < 4; i++) assert.equal(C.viewOf(s, i).options, null);
        if (s.phase === 'over') { assert.ok(Math.abs(s.final.points.reduce((p, q) => p + q, 0)) < 1e-9, '結算分合計不是 0'); assert.equal(s.sticks, 0); if (s.scores.some((q) => q < 0)) st.bust++; }
        assert.deepEqual(JSON.parse(JSON.stringify(s)), s, '狀態不能轉成 JSON');
        if (st.hands >= hands) break;
      }
    }
  }
  return st;
}
module.exports = { run, check, checkView, handTiles };
if (require.main === module) { const t = Date.now(), r = run(+process.argv[2] || 10000, +process.argv[3] || 1); console.log(r); console.log(((Date.now() - t) / 1000).toFixed(1) + ' 秒'); }
