/* 立直麻將排行榜：分榜、登榜條件、名字檢查、季度路徑、重送不重複、規則檔與程式一致（不連網路）。 */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const R = require('../games/riichi_rank.js'), S = require('../games/season.js'), L = require('../games/leaderboard.js'), AI = require('../games/riichi_ai.js'), C = require('../games/riichi_core.js');
const read = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

/* 分榜：場長 × 最弱的對手 */
const LV = AI.LEVELS.map((l) => l.id);
for (const len of ['one', 'east', 'south']) for (const a of LV) for (const b of LV) for (const c of LV) assert.equal(R.boardOf(len, [a, b, c]), `${len}_d${Math.min(LV.indexOf(a), LV.indexOf(b), LV.indexOf(c))}`);
assert.equal(R.boardName(R.boardOf('south', ['master', 'master', 'master'])), '半莊・全大師');
assert.equal(R.boardName(R.boardOf('east', ['master', 'easy', 'hard'])), '東風戰・幼年以上', '混搭難度以最弱的對手歸榜');
for (const bad of [['x', LV.slice(0, 3)], ['one', ['easy', 'easy']], ['one', ['easy', 'easy', 'god']], ['one', null]]) assert.equal(R.boardOf(...bad), null);
assert.equal(R.BOARDS.length, 12); assert.ok(R.BOARDS.every(R.isBoard)); assert.ok(!R.isBoard('online') && !R.isBoard('south_d4') && !R.isBoard(null));

/* 名人堂與頒獎典禮讀的是同一組分榜 */
const G = S.GAMES.riichi; assert.ok(S.ORDER.includes('riichi')); assert.equal(G.desc, true);
assert.deepEqual(G.boards.map((b) => [b.r, b.b, b.n]), R.BOARDS.map((b) => [R.ROOT, b, R.boardName(b)])); assert.deepEqual([...G.ladder].sort(), [...R.BOARDS].sort());
assert.equal(S.topOf('riichi').b, 'south_d3'); assert.equal(G.boards[0].f(43200), '43,200 點'); assert.match(read('games/ceremony.js'), /\n    riichi: \{ music:/);

/* 規則檔：兩段一樣、只能新增、分榜與上限跟程式一致 */
const rules = JSON.parse(read('firebase/riichi.database.rules.json')).rules, board = rules.mj_rank.$board, row = board.$id;
assert.deepEqual(rules.ss.$season.mj_rank, rules.mj_rank); assert.deepEqual(Object.keys(rules).sort(), ['mj_rank', 'ss']); assert.deepEqual(Object.keys(rules.ss.$season), ['mj_rank']);
assert.ok(!('.write' in board) && !('.write' in rules.mj_rank)); assert.match(row['.write'], /!data\.exists\(\) && newData\.exists\(\)$/); assert.deepEqual(board['.indexOn'], ['s']);
for (const text of [board['.read'], row['.write']]) { const re = new RegExp(/matches\(\/(.+?)\/\)/.exec(text)[1]); assert.ok(R.BOARDS.every((b) => re.test(b))); assert.ok(!['online', 'south_d4', 'south_d3x', 'xone_d0'].some((b) => re.test(b))); }
assert.ok(row.s['.validate'].includes(`<= ${R.MAX} `)); assert.equal(row.t['.validate'], 'newData.val() === now'); assert.equal(row.$other['.validate'], false);
assert.ok(R.newId().length <= 40 && /^[a-z0-9-]+$/.test(R.newId()) && R.newId() !== R.newId());

/* 成績：最高可能的點數不會被擋（四家 100,000 點＋莊家六倍役滿＋本場與立直棒） */
assert.ok(100000 + 48000 * C.RULES.maxYakuman + 300 * 20 <= R.MAX);
for (const s of [100, 25000, R.MAX]) assert.ok(R.isScore(s)); for (const s of [0, -100, 150, 12345.6, '100', NaN, R.MAX + 100, undefined]) assert.ok(!R.isScore(s), String(s));
const ten = Array.from({ length: 10 }, (_, i) => ({ s: 50000 - i * 1000 }));
assert.ok(R.fits([], 100)); assert.ok(R.fits(ten.slice(1), 100)); assert.ok(!R.fits(ten, 41000), '同分時先登榜的在前'); assert.ok(R.fits(ten, 41100)); assert.ok(!R.fits([], -500));

/* 名字：和其他遊戲的登榜欄位同一套規則 */
for (const f of ['cleanName', 'badName']) assert.equal(R[f].toString(), L[f].toString(), f + ' 與 leaderboard.js 一致');
assert.equal(R.cleanName(' <b>一二三四五六七八九十甲乙丙 '), 'b一二三四五六七八九十甲'); assert.ok(R.badName('靠 北')); assert.ok(!R.badName('小明'));

/* 讀寫：假的資料庫 */
(async () => {
  const db = {}, log = []; let mode = 'ok'; const real = S.now();
  globalThis.fetch = async (u, o = {}) => {
    const x = new URL(u), key = decodeURIComponent(x.pathname.slice(1, -5)), m = o.method || 'GET'; log.push(m + ' ' + key + x.search); assert.equal(x.origin, S.DB);
    const res = (status, body) => ({ ok: status === 200, status, json: async () => body });
    if (mode === 'deny') return res(401, null); if (mode === 'down') throw new TypeError('offline');
    if (m === 'PUT') { if (key in db) return res(401, null); const v = JSON.parse(o.body); db[key] = { ...v, t: real }; assert.deepEqual(v.t, { '.sv': 'timestamp' }); if (mode === 'drop') { mode = 'ok'; throw new TypeError('lost'); } return res(200, v); }
    if (key in db) return res(200, db[key]); const kids = Object.entries(db).filter(([k]) => k.startsWith(key + '/')).map(([k, v]) => [k.slice(key.length + 1), v]); return res(200, kids.length ? Object.fromEntries(kids) : null);
  };
  const base = S.path(R.ROOT, 'east_d1'); assert.deepEqual(await R.top('east_d1'), []); assert.ok(log[0].startsWith(`GET ${base}?orderBy=%22s%22&limitToLast=`));
  await R.top('east_d1'); assert.equal(log.length, 1, '一分鐘內重看不再讀資料庫');
  mode = 'drop'; assert.equal(await R.submit('east_d1', { n: ' 小明 ', s: 43200 }, 'a1'), 'a1', '有寫進去但回應掉了，算成功'); await R.submit('east_d1', { n: '小明', s: 43200 }, 'a1'); assert.equal(Object.keys(db).length, 1, '重送不會變兩筆');
  db[base + '/b'] = { n: '小明', s: 43200, t: real - 5 }; db[base + '/c'] = { n: '小安', s: 90000, t: real }; db[base + '/bad1'] = { n: '靠北', s: 95000, t: real }; db[base + '/bad2'] = { n: 'x', s: 'abc', t: real }; db[base + '/bad3'] = { n: '未來', s: 99000, t: S.cur().end + 1 };
  assert.deepEqual((await R.top('east_d1', true)).map((x) => x.id), ['c', 'b', 'a1'], '高分在前、同分先到在前、同名不合併；不合格與不在本季的不顯示');
  for (let i = 0; i < 12; i++) db[base + '/n' + i] = { n: 'n' + i, s: 50000 + i * 100, t: real }; assert.equal((await R.top('east_d1', true)).length, 10);
  const before = Object.keys(db).length; for (const [b, r] of [['online', { n: 'x', s: 100 }], ['east_d1', { n: '', s: 100 }], ['east_d1', { n: '靠北', s: 100 }], ['east_d1', { n: 'x', s: 0 }], ['east_d1', { n: 'x', s: 50 }]]) await assert.rejects(R.submit(b, r, 'z'), /bad/); assert.equal(Object.keys(db).length, before);
  await assert.rejects(R.top('online'), /bad board/);
  mode = 'deny'; await assert.rejects(R.top('one_d0'), (e) => /還沒開通/.test(R.errText(e))); await assert.rejects(R.submit('one_d0', { n: 'x', s: 100 }, 'q'), (e) => /還沒開通/.test(R.errText(e)));
  mode = 'down'; await assert.rejects(R.top('one_d0'), (e) => /連不上/.test(R.errText(e))); await assert.rejects(R.submit('one_d0', { n: 'x', s: 100 }, 'q'));
  assert.ok(log.every((x) => /^(GET|PUT) (ss\/\w+\/)?mj_rank\//.test(x)), '只碰排行榜的路徑，不刪除、不改寫');
  console.log('Riichi leaderboard checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
