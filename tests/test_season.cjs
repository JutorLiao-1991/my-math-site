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
  assert.ok(S.ladder(g).every(Boolean) && S.ladder(g).length >= 3, g + ' 難度階梯都存在');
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
console.log('Season leaderboard rules passed');
