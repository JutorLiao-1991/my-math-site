/* 排行榜共用元件（games/leaderboard.js）的純函式：積分、季別、名字、排序、牌匾文字。 */
'use strict';
const assert = require('node:assert/strict'), L = require('../games/leaderboard.js'), CONF = require('../games/leaderboard_config.js'), W = require('../games/rank_weight.js'), { GAMES } = CONF;
const { rv, wm, ld } = GAMES, tw = s => Date.parse(s + '+08:00'), K = '2026-12', T0 = tw('2026-12-10T12:00:00');
const s = (G, r, l, x, o, k = K) => { const p = L.score(G, { r, l, x, o }, k); return p && p.s; };

/* 2026-12 是舊制（不加權、全部加總），已封存；2027-01 起的加權賽季在檔案後半 */
/* ---------- 積分 ---------- */
assert.deepEqual([0, 1, 2, 3, 4].map(l => s(rv, 'w', l, 2)), [10, 20, 40, 80, 160]);
assert.deepEqual([9, 10, 34, 50, 64].map(x => s(rv, 'w', 0, x)), [10, 11, 13, 15, 15], '每多 10 子加 1 分，最多 5 分');
assert.equal(s(rv, 'l', 4, 64), 1, '輸的時候子差不加分');
assert.deepEqual([1, 4, 6].map(x => s(wm, 'w', 2, x)), [41, 44, 45]);
assert.deepEqual([0, 4].map(l => s(wm, 'd', l, 3)), [1, 5]);
assert.deepEqual([1, 2, 3].map(o => s(ld, 'w', 2, 1, o)), [40, 80, 120]);
assert.deepEqual([[1, 2], [2, 2], [2, 3], [3, 2], [3, 3], [3, 4]].map(([o, x]) => s(ld, 'l', 1, x, o)), [1, 3, 1, 4, 2, 1]);
/* 不合理的結果不給分 */
for (const bad of [['w', 5, 2], ['w', -1, 2], ['w', 1.5, 2], ['z', 0, 0], ['w', 0, 99], ['w', 0, 1, 2]]) assert.equal(s(rv, ...bad), null, bad.join());
for (const bad of [['w', 0, 2, 3], ['l', 0, 1, 3], ['l', 0, 3, 1], ['d', 0, 1, 1], ['w', 3, 1, 1], ['w', 0, 1, 4]]) assert.equal(s(ld, ...bad), null, bad.join());
/* 每款都要成立：高等級明顯比低等級值錢（滿附加分也追不上）、沒贏的分數與每季上限低到不能衝榜 */
for (const [id, G] of Object.entries(GAMES)) {
  const P = G.points, foes = P.places ? P.places.length : 1, n = G.levels.length, bonus = P.bonus ? P.bonus.cap : 0;
  for (let o = 1; o <= foes; o++) for (let l = 1; l < n; l++) assert.ok(s(G, 'w', l, P.places ? 1 : 0, o) >= (s(G, 'w', l - 1, P.places ? 1 : 0, o) + bonus) * 1.3, id);
  const lost = P.places ? P.places.flat() : P.loss, win = P.places ? P.win.flat() : P.win; assert.ok(Math.max(...lost) < Math.min(...win) / 2, id); assert.ok(P.seasonCap.l <= 20 && P.seasonCap.l < Math.max(...win) / 2, id);
  assert.ok(Math.max(...win) + bonus <= 500, id + ' 不能超過 Firebase 規則的上限'); assert.ok(Math.min(...lost, ...win, ...(P.draw || [1])) >= 1, id);
  for (const k of ['bg', 'ink', 'accent', 'nail', 'frame', 'sheet', 'text', 'soft', 'line', 'row', 'on', 'onInk']) assert.ok(G.theme[k], id + ' theme.' + k);
}

/* ---------- 季別：台灣時間的月份 ---------- */
assert.equal(L.seasonOf(tw('2026-12-31T23:59:59')), '2026-12'); assert.equal(L.seasonOf(tw('2027-01-01T00:00:00')), '2027-01');
assert.equal(L.seasonOf(Date.parse('2026-12-31T16:00:00Z')), '2027-01', '跨年以台灣時間為準');
assert.deepEqual(L.range('2026-12'), [tw('2026-12-01T00:00:00'), tw('2027-01-01T00:00:00')]); assert.deepEqual(L.range('2028-02')[1], tw('2028-03-01T00:00:00'));
assert.equal(L.prevSeason('2027-01'), '2026-12'); assert.deepEqual(L.pastSeasons('2027-03', '2026-12'), ['2027-02', '2027-01', '2026-12']); assert.deepEqual(L.pastSeasons('2026-12', '2026-12'), []);
assert.equal(L.label('2027-01'), '2027 年 1 月'); assert.equal(L.day(tw('2026-12-31T23:30:00')), '12/31');

/* ---------- 名字：比照鳩特拉密的登榜欄位，最多 12 字、去掉 HTML 與控制字元 ---------- */
for (const [raw, want] of [['小明', '小明'], ['  <b>x</b>  ', 'bx/b'], ['"><img src=x onerror=alert(1)>', 'img src=x on'], ["a'b`c&d\n", 'abcd'], ['一二三四五六七八九十甲乙丙丁', '一二三四五六七八九十甲乙'], ['', ''], [null, '']]) assert.equal(L.cleanName(raw), want);
assert.ok(L.cleanName('🦔'.repeat(20)).length <= 12); assert.equal(L.cleanName('一二三四五六七八九十甲🦔'), '一二三四五六七八九十甲', '不會切壞表情符號，也不超過資料庫上限');
assert.ok(L.badName('f u c k') && L.badName('智_障') && !L.badName('小明'));

/* ---------- 讀回來的紀錄 ---------- */
const rec = (n, r, l, x, t = T0, o = 1, S = 500) => ({ n, r, l, o, x, t, s: S }), one = (G, v) => L.record(G, K, 'id', v);
assert.equal(one(rv, rec('小明', 'w', 0, 0)).s, 10, '寫入的分數高過規則時以規則為準'); assert.equal(one(rv, { ...rec('小明', 'w', 4, 0), s: 7 }).s, 7);
for (const bad of [null, 'x', {}, rec('', 'w', 0, 0), rec('幹你', 'w', 0, 0), rec('小明', 'w', 9, 0), { ...rec('小明', 'w', 0, 0), s: '9' }, { ...rec('小明', 'w', 0, 0), s: -5 }, { ...rec('小明', 'w', 0, 0), t: undefined }, rec('小明', 'w', 0, 0, tw('2026-11-30T23:59:59')), rec('小明', 'w', 0, 0, tw('2027-01-01T00:00:00'))]) assert.equal(one(rv, bad), null, JSON.stringify(bad));

/* ---------- 加總與排序 ---------- */
const board = (G, ...v) => L.rank(G, v.map((x, i) => L.record(G, K, 'k' + i, x)), K), brief = b => b.map(p => [p.rank, p.n, p.s, p.w]);
let b = board(rv, rec('甲', 'w', 1, 0, T0), rec('乙', 'w', 2, 0, T0 + 1), rec('甲', 'w', 2, 20, T0 + 2), rec('甲', 'l', 4, 0, T0 + 3));
assert.deepEqual(brief(b), [[1, '甲', 63, 2], [2, '乙', 40, 1]]); assert.equal(b[0].games, 3); assert.deepEqual([b[0].best.l, b[0].best.x], [2, 20], '對手與結果取得分最高的一局');
b = board(rv, rec('丙', 'w', 1, 0, T0 + 5), rec('丁', 'w', 0, 0, T0), rec('丁', 'w', 0, 0, T0 + 9), rec('戊', 'w', 1, 0, T0 + 4)); assert.deepEqual(brief(b), [[1, '丁', 20, 2], [2, '戊', 20, 1], [3, '丙', 20, 1]], '同分比勝場，再比誰先達到');
const many = (n, k, r, l, x, o) => Array.from({ length: k }, (_, i) => rec(n, r, l, x, T0 + i, o));
b = board(rv, ...many('刷敗場', 300, 'l', 4, 64), rec('贏一局', 'w', 2, 0)); assert.deepEqual(brief(b), [[1, '贏一局', 40, 1], [2, '刷敗場', 20, 0]], '敗場每季最多 20 分');
b = board(wm, ...many('刷和棋', 200, 'd', 4, 3)); assert.equal(b[0].s, 20, '西瓜棋和棋每季最多 20 分'); b = board(ld, ...many('刷第二', 100, 'l', 2, 2, 3)); assert.equal(b[0].s, 20);
assert.deepEqual(board(rv), []);

/* ---------- 加權賽季（2027-01 起）：原始分 × 難度權重、每人最佳 20 局 ---------- */
const N = CONF.WEIGHTED_FROM, T1 = tw('2027-01-10T12:00:00'); assert.equal(N, '2027-01'); assert.equal(CONF.BEST, 20);
for (const [id, G] of Object.entries(GAMES)) {
  const multi = !!G.raw.places, w = W.WEIGHTS[id];
  G.levels.forEach((_, l) => {
    const p = L.score(G, { r: 'w', l, o: 1, x: multi ? 1 : 0 }, N), y = L.score(G, { r: 'w', l: G.levels.indexOf('青年鳩特'), o: 1, x: multi ? 1 : 0 }, N);
    assert.equal(p.raw, y.raw, id + ' 原始分不分難度，強弱只由權重決定'); assert.equal(p.wt, w[l]); assert.equal(p.s, Math.round(p.raw * w[l])); assert.ok(p.raw <= 500);
  });
  const P = G.raw, old = G.points, yl = G.levels.indexOf('青年鳩特'); for (const f of ['win', 'draw', 'loss']) if (P[f]) { assert.equal(P[f].length, G.levels.length); for (const v of P[f]) assert.deepEqual(v, old[f][yl], `${id} ${f} 沿用青年那一列`); }
  assert.deepEqual([P.places, P.bonus, P.seasonCap, P.noAssist], [old.places, old.bonus, old.seasonCap, old.noAssist], id + ' 附加分、每季上限、無輔助規則不變');
}
const win = (G, l, x, k = N) => L.score(G, { r: 'w', l, x }, k).s;
assert.equal(win(rv, 2, 24), Math.round(42 * 1.2)); assert.equal(win(rv, 4, 0), Math.round(40 * W.WEIGHTS.rv[4])); assert.equal(win(rv, 4, 0, '2026-12'), 160, '舊賽季的分數不換算'); assert.equal(win(rv, 4, 0, '2027-05'), win(rv, 4, 0), '之後每一季都加權');
const at = (i) => T1 + i, one1 = (G, v) => L.record(G, N, 'id', v), board1 = (G, ...v) => L.rank(G, v.map((x, i) => L.record(G, N, 'k' + i, x)).filter(Boolean), N);
{ const v = one1(rv, rec('小明', 'w', 4, 0, T1, 1, 160)); assert.equal(v.s, win(rv, 4, 0), '不看寫入的分數，一律重算'); assert.equal(v.raw, 40); assert.equal(v.wt, W.WEIGHTS.rv[4]); }
assert.equal(one1(rv, rec('上一季', 'w', 4, 0, tw('2026-12-31T23:59:59'))), null, '舊賽季的紀錄不計入'); assert.equal(one1(rv, rec('下一季', 'w', 4, 0, tw('2027-02-01T00:00:00'))), null);
{ const { l, ...no } = rec('沒有難度', 'w', 2, 0, T1); assert.equal(one1(rv, no), null, '沒有難度欄位的紀錄不計入'); assert.equal(one1(rv, { ...no, l: '2' }), null); }
const many1 = (n, k, r, l, x, o, from = 0) => Array.from({ length: k }, (_, i) => rec(n, r, l, x, at(from + i), o)), Y = win(rv, 2, 0);
b = board1(rv, ...many1('練很多', 50, 'w', 2, 0), ...many1('剛好', 20, 'w', 2, 0, 1, 100)); assert.deepEqual(brief(b), [[1, '練很多', Y * 20, 20], [2, '剛好', Y * 20, 20]], '只取最佳 20 局，打再多也不會更高；同分看誰先達到'); assert.equal(b[0].games, 20); assert.equal(b[0].raw, 800);
b = board1(rv, ...many1('甲', 20, 'w', 1, 0), ...many1('甲', 5, 'w', 2, 30, 1, 50)); assert.equal(b[0].s, win(rv, 2, 30) * 5 + win(rv, 1, 0) * 15, '後來打出更高分的，換掉最低的'); assert.deepEqual([b[0].best.l, b[0].best.x], [2, 30]);
b = board1(rv, ...many1('甲', 30, 'l', 4, 0), ...many1('甲', 3, 'w', 0, 0, 1, 50)); assert.equal(b[0].s, 20 + win(rv, 0, 0) * 3, '敗場每季最多 20 分，用完不佔最佳 20 局的名額'); assert.equal(b[0].w, 3);
b = board1(wm, ...many1('刷和棋', 200, 'd', 4, 3)); assert.ok(b[0].s <= 20, '西瓜棋和棋每季最多 20 分');
b = board1(ld, rec('對三家', 'w', 2, 1, T1, 3), rec('對一家', 'w', 2, 1, T1, 1)); assert.deepEqual(b.map((p) => [p.n, p.s]), [['對三家', Math.round(60 * W.WEIGHTS.ld[2])], ['對一家', Math.round(20 * W.WEIGHTS.ld[2])]]);
/* 一局大師贏過兩局嬰兒，混著打照各局的權重 */
b = board1(rv, rec('甲', 'w', 4, 0, T1), rec('乙', 'w', 0, 0, T1), rec('乙', 'w', 0, 0, T1 + 1)); assert.equal(b[0].n, '甲');

/* ---------- 牌匾 ---------- */
b = board(rv, rec('甲', 'w', 4, 0), rec('乙', 'w', 1, 0)); const text = (l, me) => L.plaqueText(l, me).filter(Boolean).join(' ');
assert.equal(text(b, '乙'), '🏆 本季榜首 甲 · 你第 2 名'); assert.equal(text(b, ''), '🏆 本季榜首 甲 · 贏鳩特一局登上排行榜'); assert.equal(text(b, '沒上榜'), '🏆 本季榜首 甲 · 贏鳩特一局登上排行榜');
assert.equal(text([], '乙'), '🏆 贏鳩特一局，搶下本季第一名'); assert.equal(text(null, '乙'), '🏆 排行榜');
console.log('leaderboard checks passed');
