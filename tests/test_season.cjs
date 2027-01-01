/* 季度排行榜：換季時間（台灣時間）、路徑、成績時間過濾、各遊戲榜單設定。 */
const assert = require('node:assert/strict');
const S = require('../games/season.js');
const tw = s => Date.parse(s + '+08:00');
assert.equal(S.keyOf(tw('2026-12-31T23:59:59')), '2026Q4');
assert.equal(S.keyOf(tw('2027-01-01T00:00:00')), '2027Q1');
assert.equal(S.keyOf(tw('2027-03-31T23:59:59')), '2027Q1');
assert.equal(S.keyOf(tw('2027-04-01T00:00:00')), '2027Q2');
assert.equal(S.keyOf(tw('2027-10-01T00:00:00')), '2027Q4');
assert.equal(S.info('2027Q4').end, tw('2028-01-01T00:00:00'));
assert.equal(S.prevKey('2027Q1'), '2026Q4');
assert.equal(S.nextKey('2026Q4'), '2027Q1');
assert.equal(S.path('sg_rank', 'xq_2', '2026Q4'), 'sg_rank/xq_2', '2026 年第 4 季沿用舊榜');
assert.equal(S.path('gm_battle', '2_1', '2027Q2'), 'ss/2027Q2/gm_battle/2_1');
assert.ok(S.inSeason({ t: tw('2025-06-01T00:00:00') }, '2026Q4'), '之前的成績都算 2026 年第 4 季');
assert.ok(!S.inSeason({ t: tw('2027-01-01T00:00:01') }, '2026Q4'), '換季後才送到舊榜的成績不算');
assert.ok(S.inSeason({ t: tw('2027-01-01T00:00:01') }, '2027Q1'));
assert.ok(!S.inSeason({ t: tw('2026-12-31T23:00:00') }, '2027Q1'));
for (const [g, G] of Object.entries(S.GAMES)) {
  for (const k of ['2026Q4', '2027Q1', '2027Q2']) assert.ok(S.ladder(g, k).every(Boolean) && S.ladder(g, k).length >= Math.min(3, S.boardsOf(g, k).length), `${g} ${k} 難度階梯都存在`);
  assert.equal(new Set(G.boards.map(b => b.r + '/' + b.b)).size, G.boards.length, g + ' 榜單不重複');
  for (const b of G.boards) assert.match(b.b, /^[A-Za-z0-9_]{1,12}$/, '分榜名稱符合 Firebase 規則');
}
assert.equal(S.topOf('xiangqi').b, 'xq_4', '最高難度是大師鳩特');
assert.equal(S.topOf('gomoku').b, '3_1', '五子棋最高難度是作弊鳩特・連一條');
{ /* 主榜＝有人上榜的最高難度 */
  const data = S.GAMES.xiangqi.boards.map(B => ({ B, list: B.b === 'xq_3' || B.b === 'xq_1' ? [{ n: 'A', s: 1 }] : [] }));
  assert.equal(S.pickMain('xiangqi', data).B.b, 'xq_3', '大師從缺時改用成年鳩特');
  assert.equal(S.pickMain('xiangqi', data.map(x => ({ B: x.B, list: [] }))), null, '全部從缺時沒有主榜');
  assert.match(S.vacText('xiangqi'), /打贏大師鳩特/);
}
{ /* 加權總榜（2027Q1 起）：本季以外也依季別自動切換；主榜就是那一張，舊季照舊分榜 */
  for (const g of ['rummikub', 'hanafuda', 'riichi']) {
    assert.ok(!S.weighted(g, '2026Q4') && S.weighted(g, '2027Q1') && S.weighted(g, '2029Q3')); const [B] = S.boardsOf(g, '2027Q3'), list = [{ n: 'A', s: 9 }];
    assert.equal(S.pickMain(g, [{ B, list }], '2027Q3').B, B); assert.equal(B.f(1234, { d: '原始 1 點' }), '1,234 分（原始 1 點）');
  }
  assert.ok(!S.weighted('xiangqi', '2027Q1')); assert.deepEqual(S.boardsOf('xiangqi', '2027Q1'), S.GAMES.xiangqi.boards);
}
{ /* 鳩特拉密 2026Q4 的舊分榜：標準破冰的一局／三局，依三位對手中最弱的難度分 8 個榜，名人堂仍然讀得到 */
  const G = S.GAMES.rummikub, RC = require('../games/rummikub_core.js');
  assert.ok(S.ORDER.includes('rummikub'));
  assert.equal(G.sk, undefined); assert.equal(G.desc, true);
  assert.deepEqual(G.boards.map(B => B.b), RC.SOLO_BOARDS);
  assert.ok(!G.boards.some(B => B.b === 'online'), '連線對局不列入排行榜');
  assert.deepEqual(G.boards.map(B => B.n), RC.SOLO_BOARDS.map(RC.soloBoardName));
  assert.equal(S.path('rk_rank', 'i30_d3', '2026Q4'), 'rk_rank/i30_d3');
  assert.equal(S.path('rk_rank', 'i30_d3', '2027Q1'), 'ss/2027Q1/rk_rank/i30_d3');
  assert.equal(S.topOf('rummikub', '2026Q4').b, 'i30_d3_r3', '主榜優先三局・全大師');
  assert.ok(!G.boards.some(B => /^i0_/.test(B.b) || /_r5$/.test(B.b)), '免破冰、五局不列入');
  assert.equal(new Set(G.ladder).size, 8);
  assert.match(S.vacText('rummikub'), S.weighted('rummikub') ? /加權總榜/ : /三局賽打贏三位大師鳩特/);
  assert.equal(G.boards[0].f(42), '42 點');
}
{ /* 名人堂視窗要用的變數有宣告（嚴格模式下未宣告會讓「🏆 歷屆前三」按了出錯） */
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '../games/season.js'), 'utf8');
  assert.match(src, /let hosts = \[\];/);
}
console.log('Season leaderboard rules passed');
