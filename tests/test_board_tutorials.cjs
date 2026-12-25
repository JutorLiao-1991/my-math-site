/* 新手教學的棋譜測試：node tests/test_board_tutorials.cjs
   用規則引擎把寫死的棋譜從頭重播，確認每一步合法、對手與玩家的步數對得上說明、結局真的分出勝負。 */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), load = n => require(path.join(__dirname, '../games', n + '.js'));
const T = load('board_tutorials'), ENGINE = { rv: 'reversi', wm: 'watermelon', ld: 'ludo' };
for (const [key, file] of Object.entries(ENGINE)) {
  const E = load(file + '_engine'), D = T.DATA[key], list = T.plies(key), mine = T.mine(key, E);
  assert.deepEqual(D.parts.map(p => p.name), ['開局', '結局']); assert.equal(D.parts[0].from, 0); assert.ok(D.parts[0].to < D.parts[1].from, '中盤要跳過'); assert.equal(D.parts[1].to, list.length, '結局要走到最後一步');
  /* 中盤用一句話帶過，省略多少要和棋譜對得上 */
  const skipped = (D.parts[1].from - D.parts[0].to) / (key === 'ld' ? 2 : 1); assert.match(D.parts[0].steps.at(-1).say, /中盤省略，直接看結局。$/); assert.ok(D.parts[1].steps[0].say.startsWith(`中間省略了 ${skipped} `), D.parts[1].steps[0].say);
  for (const p of D.parts) {
    assert.equal(p.steps.filter(s => s.play).length, mine.slice(p.from, p.to).filter(Boolean).length, key + p.name + ' 動手的步數要等於棋譜裡玩家的步數');
    assert.ok(mine[p.from], '每段都由玩家先動手'); assert.ok(!p.steps[0].play, '先說明再動手'); for (const s of p.steps) { assert.ok(s.say.length >= 5 && s.say.length <= 90, s.say); assert.ok(!s.say.includes('吃'), s.say); }
  }
  /* 逐步重播：每一步都在引擎算出的合法步裡，而且中途沒有提早結束 */
  if (key === 'ld') {
    let s = E.start(2), hits = 0, blocked = 0; assert.equal(s.rush, false, '教學照棋譜的點數走，不開即刻出發'); assert.ok(D.parts[0].steps.some(p => p.say.includes('即刻出發')), '教學要介紹這個選項');
    list.forEach((m, i) => {
      assert.equal(s.winner, null); const teach = D.parts.find(p => i >= p.from && i < p.to);
      if (i % 2 === 0) { assert.match(m, /^[1-6]$/); s = E.roll(s, +m); return; }
      const ms = E.legal(s); if (m === '-') { assert.deepEqual(ms, [], '有棋可走就不能跳過'); if (teach && s.pos[s.turn].some((p, t) => E.target(p, s.die) !== null)) blocked++; s = E.pass(s).s; return; }
      assert.ok(ms.includes(+m), `第 ${i} 個動作不合法`); if (teach && s.turn === 0 && ms.length === 1 && s.die === 6 && s.pos[0].filter(p => p < 0).length) blocked++;
      const r = E.move(s, +m); if (teach && s.turn === 0) hits += r.cap.length; s = r.s;
      for (const k of s.seats) { const on = s.pos[k].filter(p => p >= 0 && p < E.GOAL); assert.equal(new Set(on).size, on.length, '己方棋子不能同格'); }
    });
    assert.deepEqual([s.winner, s.pos[0]], [0, [56, 56, 56, 56]], '紅方四枚都到終點'); assert.ok(E.done(s, 2) < 4); assert.ok(hits >= 1, '開局要教到擊飛'); assert.ok(blocked >= 2, '開局與結局都要示範自己的棋不能同格');
  } else {
    const h = [E.start()]; let cap = 0;
    list.forEach((m, i) => { const p = h[h.length - 1]; assert.equal(E.status(p, h).over, false, `第 ${i} 手之前不該結束`); assert.ok(E.legal(p).includes(m), `第 ${i} 手不合法`); const q = E.play(p, m); if (q.cap && p.side > 0 && D.parts.some(x => i >= x.from && i < x.to)) cap += q.cap.length; h.push(q); });
    const st = E.status(h[h.length - 1], h); assert.deepEqual([st.over, st.winner], [true, 1]); const n = [1, -1].map(v => h[h.length - 1].b.filter(x => x === v).length); assert.deepEqual(n, key === 'rv' ? [42, 22] : [6, 2], '結局盤面'); if (key === 'wm') assert.equal(cap, 4);
    /* 說明裡寫到的座標，要和那一步棋譜一致 */
    for (const p of D.parts) { let n = p.from; for (const s of p.steps) if (s.play) { while (!mine[n]) n++; const names = key === 'rv' ? [E.name(list[n])] : E.name(list[n]).split('→'); for (const x of names) assert.ok(s.say.includes(x), `${s.say} 應提到 ${x}`); n++; } }
  }
}
console.log('board tutorial checks passed');
