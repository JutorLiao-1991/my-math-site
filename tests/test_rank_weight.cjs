/* 加權排行榜（games/rank_weight.js）：校準與權重、混難度平均、加權分、標籤、舊賽季與無難度紀錄不計入、讀寫、規則檔與程式一致（不連網路）。 */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const R = require('../games/rank_weight.js'), S = require('../games/season.js'), L = require('../games/leaderboard.js'), CONF = require('../games/leaderboard_config.js');
const AI = require('../games/riichi_ai.js'), C = require('../games/riichi_core.js'), RC = require('../games/rummikub_core.js');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8'), K = S.WEIGHTED, tw = (s) => Date.parse(s + '+08:00');

/* ───────── 權重：公式、上下限、校準局數 ───────── */
assert.equal(R.weightFrom(0.5, 0.5), 1.2, '青年固定 1.2'); assert.equal(R.weightFrom(0.5, 0.25), 2.7); assert.equal(R.weightFrom(0.5, 0.95), 0.6);
assert.equal(R.weightFrom(0.5, 0), 3); assert.equal(R.weightFrom(0.5, 0.01), 3, '上限 3.0'); assert.equal(R.weightFrom(0.1, 1), 0.5, '下限 0.5');
for (const [g, { levels, wins }] of Object.entries(R.SIM)) {
  assert.equal(levels.length, wins.length); const young = levels.indexOf('青年'), rate = ([w, n]) => w / n;
  for (const [i, x] of wins.entries()) {
    assert.ok(x[1] >= 1000 && x[0] >= 0 && x[0] <= x[1], `${g} 每個難度至少模擬 1,000 局`);
    assert.equal(R.WEIGHTS[g][i], Math.round(Math.min(3, Math.max(0.5, 1.2 * (rate(wins[young]) / rate(x)) ** 1.15)) * 10) / 10, `${g} ${levels[i]} 照公式`);
    if (i) assert.ok(R.WEIGHTS[g][i] >= R.WEIGHTS[g][i - 1], `${g} 難度越高權重不會更低`);
  }
  assert.equal(R.WEIGHTS[g][young], 1.2);
}
/* 難度名稱與編號跟遊戲裡的一致 */
assert.deepEqual(AI.LEVELS.map((l) => l.stage), R.SIM.mj.levels); assert.deepEqual(RC.BOT_STAGES.map((l) => l.stage), R.SIM.rk.levels);
for (const g of ['rv', 'wm', 'ld']) assert.deepEqual(CONF.GAMES[g].levels.map((n) => n.slice(0, 2)), R.SIM[g].levels);

/* ───────── 混難度：三家權重平均，不看最弱的對手 ───────── */
const W = R.WEIGHTS.mj, avg = (...l) => Math.round(l.reduce((a, x) => a + W[x] * 10, 0) * 10 / l.length) / 100;
assert.equal(R.weight('mj', [3, 3, 3]), W[3]); assert.equal(R.weight('mj', [0, 1, 3]), avg(0, 1, 3)); assert.equal(R.weight('mj', [3, 0, 1]), R.weight('mj', [0, 1, 3]), '座位順序不影響');
assert.ok(R.weight('rk', [0, 3, 3]) > R.weight('rk', [0, 0, 0]), '一家幼年、兩家大師不再等於三家幼年');
for (const bad of [[], [4], [-1], [1.5], ['1'], null, undefined, 2]) assert.equal(R.weight('hf', bad), null, JSON.stringify(bad));
assert.equal(R.weight('xx', [1]), null);

/* ───────── 加權分與標籤 ───────── */
assert.equal(R.weigh('hf', 43, [1]), 52, '43 × 1.2 = 51.6，四捨五入'); assert.equal(R.weigh('mj', 25000, [0, 1, 3]), Math.round(25000 * avg(0, 1, 3))); assert.equal(R.weigh('hf', 40), null, '沒有難度就不能加權'); assert.equal(R.weigh('hf', NaN, [1]), null);
assert.equal(R.times(3), '×3.0'); assert.equal(R.times(1.47), '×1.47'); assert.equal(R.tag('hf', [1]), '青年 ×1.2'); assert.equal(R.tag('rk', [1, 1, 1]), '三家青年 ×1.2'); assert.equal(R.tag('mj', [3, 0, 1]), `幼年・青年・大師 ${R.times(avg(0, 1, 3))}`);
assert.equal(R.detail('hf', { s: 43, lv: [1], r: 6 }), '原始 43 文・青年 ×1.2・6 局'); assert.equal(R.detail('mj', { s: 43200, lv: [1, 1, 1] }), '原始 43,200 點・三家青年 ×1.2');

/* ───────── 成績上限：最高可能的分數不會被擋 ───────── */
assert.ok(100000 + 48000 * C.RULES.maxYakuman + 300 * 20 <= R.BOARDS.mj.max); assert.deepEqual(R.BOARDS.rk.rounds, RC.RANK_ROUNDS);
for (const s of [100, 25000, R.BOARDS.mj.max]) assert.ok(R.isScore('mj', s)); for (const s of [0, -100, 150, 12345.6, '100', NaN, R.BOARDS.mj.max + 100, undefined]) assert.ok(!R.isScore('mj', s), String(s));

/* ───────── 排名：加權後由高到低；舊賽季、沒有難度的不計入 ───────── */
const t0 = S.info(K).start + 1000, row = (n, s, lv, x = {}) => ({ n, s, lv, w: R.weigh('hf', s, [...lv].map(Number)), r: 6, t: t0, ...x });
{
  const high = R.weigh('hf', 50, [3]), list = R.rank('hf', { a: row('甲', 60, '0'), b: row('乙', 50, '3'), c: row('丙', 50, '1', { t: t0 + 5 }), d: row('丁', 50, '1') }, K);
  assert.deepEqual(list.map((x) => x.id).slice(0, 1), ['b'], '原始分較低、對手較強的可以排在前面'); assert.equal(list[0].w, high); assert.equal(list[0].s, 50);
  assert.ok(list.findIndex((x) => x.id === 'd') < list.findIndex((x) => x.id === 'c'), '同分先登榜的在前');
  const bad = {
    old: row('上一季', 99, '3', { t: S.info(K).start - 1 }), next: row('下一季', 99, '3', { t: S.info(K).end }), nolv: { n: '沒有難度', s: 99, r: 6, t: t0 }, nolv2: row('空的', 99, ''),
    lv9: row('難度不對', 99, '9'), lv3: row('人數不對', 99, '333'), str: row('字串', '99', '3'), big: row('太高', 3001, '3'), r5: row('局數不對', 99, '3', { r: 5 }), name: row('靠北', 99, '3'), none: null, text: 'x',
  };
  assert.deepEqual(R.rank('hf', bad, K), [], '舊賽季、沒有難度、不合格的都不計入'); assert.deepEqual(R.rank('hf', null, K), []);
  assert.equal(R.rank('hf', { a: row('灌分', 50, '0', { w: 9999 }) }, K)[0].w, R.weigh('hf', 50, [0]), '加權分一律由原始分與難度重算');
  assert.equal(R.rank('hf', Object.fromEntries(Array.from({ length: 15 }, (_, i) => ['k' + i, row('n' + i, 20 + i, '1')])), K).length, 10);
}
const ten = Array.from({ length: 10 }, (_, i) => ({ w: 500 - i * 10 }));
assert.ok(R.fits([], 1)); assert.ok(R.fits(ten.slice(1), 1)); assert.ok(!R.fits(ten, 410), '同分時先登榜的在前'); assert.ok(R.fits(ten, 411)); assert.ok(!R.fits([], 0)); assert.ok(!R.fits([], -500));

/* ───────── 賽季：三款季制與棋類月制同一刻開始；路徑隨日期自動切換；名人堂讀同一組榜 ───────── */
assert.equal(S.info(K).start, tw('2027-01-01T00:00:00')); assert.equal(S.info(K).start, L.range(CONF.WEIGHTED_FROM)[0], '兩套賽季的加權起點是同一刻');
assert.equal(S.path('wt_rank', 'mj', '2027Q1'), 'wt_rank/mj/2027Q1'); assert.equal(S.path('wt_rank', 'mj', '2027Q2'), 'wt_rank/mj/2027Q2'); assert.equal(S.path('mj_rank', 'd3', '2026Q4'), 'mj_rank/d3', '舊分榜照原路徑封存');
for (const [g, b, n] of [['rummikub', 'rk', 8], ['hanafuda', 'hf', 12], ['riichi', 'mj', 4]]) {
  assert.equal(S.boardsOf(g, '2026Q4').length, n); for (const k of ['2027Q1', '2027Q2', '2028Q3']) assert.deepEqual(S.boardsOf(g, k).map((x) => [x.r, x.b]), [[R.ROOT, b]], g + ' 只剩一張榜');
  assert.ok(R.BOARDS[b]); assert.equal(S.topOf(g, '2027Q1').b, b); assert.notEqual(S.topOf(g, '2026Q4').b, b);
}
assert.match(read('games/ceremony.js'), /\n    riichi: \{ music:/);

/* ───────── 規則檔：一個全新節點、只能新增、範圍跟程式一致 ───────── */
const rules = JSON.parse(read('firebase/rank_weight.database.rules.json')).rules; assert.deepEqual(Object.keys(rules), [R.ROOT]); assert.deepEqual(Object.keys(rules.wt_rank), ['$game']); assert.deepEqual(Object.keys(rules.wt_rank.$game), ['$season']);
const node = rules.wt_rank.$game.$season, rec = node.$id; assert.ok(!('.write' in node)); assert.match(rec['.write'], /!data\.exists\(\) && newData\.exists\(\)$/); assert.deepEqual(node['.indexOn'], ['w']);
for (const text of [node['.read'], rec['.write']]) {
  const [g, k] = [...text.matchAll(/matches\(\/(.+?)\/\)/g)].map((m) => new RegExp(m[1])); assert.ok(Object.keys(R.BOARDS).every((x) => g.test(x)) && !['rv', 'rk2', 'xrk'].some((x) => g.test(x)));
  assert.ok(['2027Q1', '2031Q4'].every((x) => k.test(x)) && !['2027Q5', '2027-01', 'x2027Q1'].some((x) => k.test(x)));
}
for (const [g, B] of Object.entries(R.BOARDS)) { assert.ok(rec.s['.validate'].includes(`$game === '${g}' && newData.val() <= ${B.max}`), g); for (const r of B.rounds || []) assert.match(rec.r['.validate'], new RegExp(`=== ${r}\\b`)); }
assert.equal(rec.t['.validate'], 'newData.val() === now'); assert.equal(rec.$other['.validate'], false); assert.deepEqual(Object.keys(rec).filter((x) => /^[a-z]/.test(x)).sort(), ['lv', 'n', 'o', 'r', 's', 'sd', 't', 'w']);
assert.ok(Object.values(R.WEIGHTS).flat().every((w) => w >= 0.5 && w <= 3), '權重都在規則允許的範圍'); assert.ok(R.newId().length <= 40 && /^[a-z0-9-]+$/.test(R.newId()) && R.newId() !== R.newId());

/* 名字：和其他遊戲的登榜欄位同一套規則 */
for (const f of ['cleanName', 'badName']) assert.equal(R[f].toString(), L[f].toString(), f + ' 與 leaderboard.js 一致');
assert.equal(R.cleanName(' <b>一二三四五六七八九十甲乙丙 '), 'b一二三四五六七八九十甲'); assert.ok(R.badName('靠 北')); assert.ok(!R.badName('小明'));

/* ───────── 讀寫：假的資料庫。賽季照今天的日期 ───────── */
(async () => {
  const db = {}, log = []; let mode = 'ok'; const real = S.now();
  globalThis.fetch = async (u, o = {}) => {
    const x = new URL(u), key = decodeURIComponent(x.pathname.slice(1, -5)), m = o.method || 'GET'; log.push(m + ' ' + key + x.search); assert.equal(x.origin, S.DB);
    const res = (status, body) => ({ ok: status === 200, status, json: async () => body });
    if (mode === 'deny') return res(401, null); if (mode === 'down') throw new TypeError('offline');
    if (m === 'PUT') { if (key in db) return res(401, null); const v = JSON.parse(o.body); db[key] = { ...v, t: real }; assert.deepEqual(v.t, { '.sv': 'timestamp' }); if (mode === 'drop') { mode = 'ok'; throw new TypeError('lost'); } return res(200, v); }
    if (key in db) return res(200, db[key]); const kids = Object.entries(db).filter(([k]) => k.startsWith(key + '/')).map(([k, v]) => [k.slice(key.length + 1), v]); return res(200, kids.length ? Object.fromEntries(kids) : null);
  };
  const base = `wt_rank/mj/${S.cur().key}`, lv = [3, 1, 0]; assert.deepEqual(await R.top('mj'), []); assert.ok(log[0].startsWith(`GET ${base}?orderBy=%22w%22&limitToLast=`));
  await R.top('mj'); assert.equal(log.length, 1, '一分鐘內重看不再讀資料庫');
  mode = 'drop'; assert.equal(await R.submit('mj', { n: ' 小明 ', s: 43200, lv }, 'a1'), 'a1', '有寫進去但回應掉了，算成功'); await R.submit('mj', { n: '小明', s: 43200, lv }, 'a1'); assert.equal(Object.keys(db).length, 1, '重送不會變兩筆');
  assert.deepEqual(db[base + '/a1'], { n: '小明', s: 43200, w: R.weigh('mj', 43200, lv), lv: '013', t: real });
  await R.submit('hf', { n: '小花', s: 30, lv: [2], r: 6, o: 12, sd: 77 }, 'h1'); assert.deepEqual(db[`wt_rank/hf/${S.cur().key}/h1`], { n: '小花', s: 30, w: R.weigh('hf', 30, [2]), lv: '2', r: 6, o: 12, sd: 77, t: real });
  db[base + '/c'] = { n: '小安', s: 43200, lv: '333', w: 1, t: real }; db[base + '/bad'] = { n: '無難度', s: 95000, t: real }; db[base + '/late'] = { n: '未來', s: 99000, lv: '333', w: 1, t: S.cur().end + 1 };
  const l = await R.top('mj', true); assert.deepEqual(l.map((x) => x.id), ['c', 'a1']); assert.deepEqual(l[1].lv, [0, 1, 3]);
  const before = Object.keys(db).length, ok = { n: 'x', s: 100, lv };
  for (const [b, r] of [['mj', { ...ok, n: '' }], ['mj', { ...ok, n: '靠北' }], ['mj', { ...ok, s: 0 }], ['mj', { ...ok, s: 50 }], ['mj', { n: 'x', s: 100 }], ['mj', { ...ok, lv: [3] }], ['mj', { ...ok, lv: [3, 3, 7] }], ['hf', { n: 'x', s: 9, lv: [1], r: 5 }], ['rk', { n: 'x', s: 9, lv }]]) await assert.rejects(R.submit(b, r, 'z'), /bad record/, JSON.stringify(r));
  assert.equal(Object.keys(db).length, before); await assert.rejects(R.top('online'), /bad board/); await assert.rejects(R.submit('rv', ok, 'z'), /bad board/);
  mode = 'deny'; await assert.rejects(R.top('rk'), (e) => /還沒開通/.test(R.errText(e))); await assert.rejects(R.submit('mj', ok, 'q'), (e) => /還沒開通/.test(R.errText(e)));
  mode = 'down'; await assert.rejects(R.top('rk'), (e) => /連不上/.test(R.errText(e))); await assert.rejects(R.submit('mj', ok, 'q'));
  assert.ok(log.every((x) => /^(GET|PUT) wt_rank\//.test(x)), '只碰加權榜的路徑，不刪除、不改寫');
  console.log('Weighted leaderboard checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
