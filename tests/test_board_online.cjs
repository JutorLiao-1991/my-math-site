/* 黑白棋、西瓜棋、英國十字戲連線版：房間與牌局狀態機測試（純函式，不連網路）。node tests/test_board_online.cjs */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), load = n => require(path.join(__dirname, '../games', n + '.js'));
const C = load('board_online_core'), ENGINE = { rv: load('reversi_engine'), wm: load('watermelon_engine'), ld: load('ludo_engine') };
const on = (...us) => Object.fromEntries(us.map(u => [u, { on: true, t: 1 }])), T0 = 1e9;
/* 每次都經過「寫進資料庫再讀回來」：去掉空值、陣列可能變成物件 */
const trip = (O, r) => { const x = JSON.parse(JSON.stringify(O.toDb(r))); if (x.g && x.g.seats) x.g.seats = { ...x.g.seats }; if (x.g && x.g.hold && !Object.keys(x.g.hold).length) delete x.g.hold; return O.normRoom(x); };
const good = (O, x) => { assert.equal(x.ok, true, JSON.stringify(x)); return x.room && trip(O, x.room); }, bad = (x, code) => assert.equal(x.code, code, JSON.stringify(x).slice(0, 200));
const lobby = (O, us, cfg = {}) => { let r = null; us.forEach((u, i) => { r = good(O, O.joinRoom(r, { rid: 'r1', uid: u, name: '玩家' + i, now: T0, cfg })); }); return r; };
const play = (O, us, cfg, seed = 7) => { let r = lobby(O, us, cfg); for (const u of us) r = good(O, O.setReady(r, u, true, T0)); return good(O, O.startGame(r, r.host, { seed, now: T0, pres: on(...us) })); };

for (const key of ['rv', 'wm', 'ld']) {
  const O = C.create(key, ENGINE[key]), duel = key !== 'ld';
  /* 三間固定房；空房的第一位是房主；滿房、錯誤房號、名字清理 */
  assert.deepEqual(O.ROOMS.map(r => r.id), ['r1', 'r2', 'r3']); assert.equal(new Set(O.ROOMS.map(r => r.name)).size, 3); bad(O.joinRoom(null, { rid: 'r4', uid: 'ua', name: 'x', now: T0 }), 'BAD_ROOM');
  assert.equal(O.cleanName(' <b>&"阿鳩鳩鳩鳩鳩鳩鳩鳩鳩'), 'b阿鳩鳩鳩鳩鳩鳩'); const full = ['ua', 'ub', 'uc', 'ud'].slice(0, O.max); let r = lobby(O, full); assert.equal(r.host, 'ua'); bad(O.joinRoom(r, { rid: 'r1', uid: 'uz', name: 'z', now: T0 }), 'FULL');
  assert.equal(O.joinRoom(r, { rid: 'r1', uid: 'ub', name: '改名', now: T0 }).rejoin, true);
  /* 準備、設定、開始：只有房主能改；改設定會取消其他人的準備；沒準備好不能開始 */
  bad(O.startGame(r, 'ub', { seed: 1, now: T0 }), 'NOT_HOST'); bad(O.startGame(r, 'ua', { seed: 1, now: T0 }), 'NOT_READY'); bad(O.setCfg(r, 'ub', { tl: 30 }, T0), 'NOT_HOST'); bad(O.setCfg(r, 'ua', { tl: 5 }, T0), 'BAD_ARG'); bad(O.setCfg(r, 'ua', { nope: 1 }, T0), 'BAD_ARG');
  for (const u of full) r = good(O, O.setReady(r, u, true, T0)); const c = good(O, O.setCfg(r, 'ua', { tl: 30 }, T0)); assert.deepEqual([c.mem.ua.rd, c.mem.ub.rd], [true, false]);
  bad(O.startGame(r, 'ua', { seed: 1, now: T0, pres: on('ua') }), 'OFFLINE_MEMBER'); assert.equal(good(O, O.kick(r, 'ua', 'ub', T0)).mem.ub, undefined); bad(O.kick(r, 'ub', 'ua', T0), 'NOT_HOST');
  /* 房主離開由下一位接任；最後一人離開就關房 */
  const h = good(O, O.leaveRoom(r, 'ua', T0)); assert.equal(h.host, 'ub'); let e = h; for (const u of full.slice(1)) e = O.leaveRoom(e, u, T0).room; assert.equal(e, null);
  /* 大廳清理：剛加入、還沒寫在線紀錄的人不能被清掉；離線超過 90 秒才移出 */
  bad(O.cleanup(r, T0 + 5000, {}), 'NOT_YET'); assert.equal(good(O, O.cleanup(r, T0 + 95000, { ...on(...full.slice(0, -1)) })).mem[full.at(-1)], undefined); assert.equal(O.cleanup(r, T0 + 95000, {}).room, null);

  /* 完整一局：每一步都用動作送進去，不合法、過期、不是自己的回合都擋下來 */
  r = play(O, ['ua', 'ub'], duel ? { first: 'h', tl: 60 } : { total: 3, tl: 60 }); const pres = on('ua', 'ub'); let now = T0, n = 0, bots = 0; bad(O.joinRoom(r, { rid: 'r1', uid: 'uz', name: 'z', now }), 'STARTED'); bad(O.setCfg(r, 'ua', { tl: 30 }, now), 'NOT_LOBBY');
  if (duel) assert.deepEqual(r.g.seats.map(s => [s.p, s.uid]), [[1, 'ua'], [-1, 'ub']]); else assert.deepEqual(r.g.seats.map(s => [s.p, s.k]), [[0, 'h'], [1, 'h'], [2, 'b']], '空位由電腦補');
  while (r.st === 'play') {
    const g = r.g, v = O.replay(g), s = g.seats[v.turn], other = s.uid === 'ua' ? 'ub' : 'ua', at = O.steps(g); assert.ok(n++ < 4000); now += 900;
    if (s.ctl === 'b') { bots++; bad(O.act(r, 'ub', { t: 'bot', n: at }, now, pres), 'NOT_HOST'); r = good(O, O.act(r, 'ua', { t: 'bot', n: at }, now, pres)); continue; }
    const p = duel ? v.hist.at(-1) : v.s, ms = duel ? ENGINE[key].legal(p) : null, m = duel ? O.enc(ms[(n * 7) % ms.length]) : p.die == null ? 'r' : String(ENGINE[key].legal(p)[n % ENGINE[key].legal(p).length]);
    if (n < 30) { bad(O.act(r, other, { t: 'move', m, n: at }, now, pres), 'NOT_YOUR_TURN'); bad(O.act(r, s.uid, { t: 'move', m, n: at + 1 }, now, pres), 'STALE'); bad(O.act(r, s.uid, { t: 'move', m: duel ? 'zz' : p.die == null ? '0' : 'r', n: at }, now, pres), 'BAD_MOVE'); bad(O.act(r, other, { t: 'timeout', n: at }, now, pres), 'NOT_YET'); }
    r = good(O, O.act(r, s.uid, { t: 'move', m, n: at }, now, pres)); assert.equal(r.g.log.length, g.log.length + m.length);
  }
  assert.equal(r.g.status, 'finished'); assert.deepEqual([r.mem.ua.rd, r.mem.ub.rd], [false, false], '再來一局要重新準備'); assert.ok(duel || bots > 0); if (r.g.win >= 0) assert.equal(r.g.why, 'win'); bad(O.act(r, 'ua', { t: 'move', m: 'r', n: 0 }, now, pres), 'NO_GAME');
  /* 再開一局：局號加一、紀錄清空 */
  for (const u of ['ua', 'ub']) r = good(O, O.setReady(r, u, true, now)); const again = good(O, O.startGame(r, 'ua', { seed: 9, now, pres })); assert.deepEqual([again.gid, again.g.log, again.g.status], [2, '', 'playing']);

  /* 逾時：時間到任何人都能代為執行，走的是合法步；自己太晚送會被擋 */
  r = play(O, ['ua', 'ub'], { tl: 30, ...(duel ? {} : { total: 2 }) }); const late = r.g.dl + 2000, who = r.g.seats[O.replay(r.g).turn].uid, first = duel ? O.enc(ENGINE[key].legal(ENGINE[key].start())[0]) : 'r';
  bad(O.act(r, who, { t: 'move', m: first, n: 0 }, late, pres), 'TIME_UP'); r = good(O, O.act(r, who === 'ua' ? 'ub' : 'ua', { t: 'timeout', n: 0 }, late, pres)); assert.equal(O.steps(r.g), 1); assert.ok(O.replay(r.g));
  bad(O.act(r, 'ua', { t: 'timeout', n: 0 }, late, pres), 'STALE');

  /* 斷線 */
  const off = ms => ({ ua: { on: true, t: 1 }, ub: { on: false, t: late - ms } });
  assert.deepEqual(O.dropInfo(r.g, off(1000), late).map(d => [d.uid, d.ask, d.left]), [['ub', false, O.dropMs / 1000 - 1]]);
  if (duel) {
    bad(O.act(r, 'ua', { t: 'drop' }, late, off(59000)), 'NOT_OFFLINE'); const w = good(O, O.act(r, 'ua', { t: 'drop' }, late, off(61000))); assert.deepEqual([w.g.why, w.g.seats[w.g.win].uid, w.mem.ub], ['drop', 'ua', undefined]);
    const q = good(O, O.act(r, 'ub', { t: 'resign' }, late, pres)); assert.deepEqual([q.g.why, q.g.seats[q.g.win].uid], ['resign', 'ua']); const l = good(O, O.leaveRoom(r, 'ua', late)); assert.deepEqual([l.g.why, l.g.seats[l.g.win].uid, l.host], ['leave', 'ub', 'ub']);
  } else {
    const seat = r.g.seats.findIndex(s => s.uid === 'ub'); bad(O.act(r, 'ua', { t: 'decide', seat, choice: 'bot' }, late, off(20000)), 'NOT_OFFLINE'); bad(O.act(r, 'ub', { t: 'decide', seat, choice: 'bot' }, late, off(31000)), 'NOT_HOST');
    let x = good(O, O.act(r, 'ua', { t: 'decide', seat, choice: 'bot' }, late, off(31000))); assert.equal(x.g.seats[seat].ctl, 'b'); x = good(O, O.act(x, 'ub', { t: 'reclaim' }, late, pres)); assert.equal(x.g.seats[seat].ctl, 'h');
    x = good(O, O.act(r, 'ua', { t: 'decide', seat, choice: 'hold' }, late, off(31000))); assert.equal(O.dropInfo(x.g, off(31000), late)[0].left, 30); x = good(O, O.act(x, 'ub', { t: 'unhold' }, late, pres)); assert.equal(O.held(x.g, seat), false);
    assert.deepEqual((g => [g.status, g.why, g.win])(good(O, O.act(r, 'ua', { t: 'decide', seat, choice: 'end' }, late, off(31000))).g), ['finished', 'abort', -1]);
    const l = good(O, O.leaveRoom(r, 'ub', late)); assert.deepEqual([l.st, l.g.seats[seat].k], ['play', 'b'], '離開後由電腦接手'); assert.equal(O.leaveRoom(l, 'ua', late).room, null);
  }
  bad(O.act(r, 'ub', { t: 'claimHost' }, late, pres), 'NOT_OFFLINE'); assert.equal(good(O, O.act(r, 'ub', { t: 'claimHost' }, late, { ub: { on: true, t: 1 }, ua: { on: false, t: late - 31000 } })).host, 'ub');
  bad(O.cleanup(r, late, pres), 'NOT_YET'); assert.equal(O.cleanup(r, late + 130000, { ua: { on: false, t: late }, ub: { on: false, t: late } }).room, null);

  /* 被改壞的紀錄：重播不出來就不接受任何動作；亂七八糟的資料讀成沒有房間 */
  assert.equal(O.replay({ ...r.g, log: duel ? 'zz' : '9' }), null); for (const x of [null, 1, [], {}, { host: 3 }, { host: '"><b>' }]) assert.equal(O.normRoom(x), null);
  /* 代號、名字會放進網頁：格式不符的代號整筆丟掉，名字去掉標籤符號 */
  { const evil = '"><img src=x onerror=x=1>', y = O.normRoom({ host: 'ua', st: evil, cfg: { tl: evil, first: evil, lv: evil }, mem: { [evil]: { n: '甲' }, ua: { n: evil } }, g: { seats: [{ p: 1, k: 'h', uid: evil, n: evil }, { p: evil, uid: 'ua', n: evil }], log: evil, status: evil, win: 99, hold: { [evil]: 5 } } }); assert.deepEqual(Object.keys(y.mem), ['ua']); assert.ok(!/[<>"]/.test(JSON.stringify([y.mem, y.g.seats, y.cfg, y.g.hold]).replace(/"/g, ''))); assert.deepEqual([y.g.win, y.g.seats[0].uid, y.st], [-1, '', 'lobby']); }

  /* 表情同步：第一次只記錄，自己的、過舊的、重複的不顯示 */
  const P = (e, t) => ({ ub: { on: true, t: 1, em: { e, t } }, ua: { on: true, t: 1, em: { e: '👍', t } } }); let y = O.newReactions(P('😊', 5000), null, 'ua', 5000); assert.deepEqual(y.show, []);
  y = O.newReactions(P('🦔', 6000), y.seen, 'ua', 6100); assert.deepEqual(y.show, [{ uid: 'ub', e: '🦔' }]); assert.deepEqual(O.newReactions(P('🦔', 6000), y.seen, 'ua', 6200).show, []); assert.deepEqual(O.newReactions(P('😂', 7000), y.seen, 'ua', 13000).show, []);
}
/* 十字戲：連線的骰子由種子決定、六面平均；連線局裡己方棋子永遠不會同格 */
const count = Array(7).fill(0); for (let i = 0; i < 12000; i++) count[C.dieAt(12345, i)]++; assert.ok(count.slice(1).every(n => n > 1800 && n < 2200), count.join());
{ const O = C.create('ld', ENGINE.ld); for (let seed = 1; seed <= 12; seed++) { let r = play(O, ['ua'], { total: 2 + seed % 3, lv: seed % 3 }, seed), now = T0; while (r.st === 'play') { const v = O.replay(r.g), s = r.g.seats[v.turn]; now += 100000; for (const k of v.s.seats) { const q = v.s.pos[k].filter(p => p >= 0 && p < 56); assert.equal(new Set(q).size, q.length); } r = O.act(r, 'ua', { t: s.ctl === 'b' ? 'bot' : 'timeout', n: O.steps(r.g) }, now, on('ua')).room; } assert.equal(r.g.why, 'win'); } }
console.log('board online checks passed');
