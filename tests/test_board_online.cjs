/* 黑白棋、西瓜棋、十字戲連線版：房間與牌局狀態機測試（純函式，不連網路）。node tests/test_board_online.cjs */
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
  assert.deepEqual(O.ROOMS.map(r => [r.id, r.name]), [['r1', '一號房'], ['r2', '二號房'], ['r3', '三號房']], '房名與鳩特拉密相同'); bad(O.joinRoom(null, { rid: 'r4', uid: 'ua', name: 'x', now: T0 }), 'BAD_ROOM');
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
  assert.equal(r.g.status, 'finished'); assert.deepEqual([r.mem.ua.rd, r.mem.ub.rd], [false, false], '再來一局要重新準備'); assert.ok(duel || bots > 0); if (r.g.win >= 0) assert.equal(r.g.why, 'win');
  /* 收到的裝置各自驗證整局：終局後不能再加手，也不能改勝負或假裝還沒結束 */
  assert.ok(O.verify(r.g)); for (const lie of [{ win: 1 - Math.max(0, r.g.win) }, { why: 'resign', win: 0 }, { status: 'playing', why: '', win: -1 }, { log: r.g.log + (duel ? O.enc(0) : 'r') }, { log: r.g.log.slice(0, -O.enc(0).length) }]) assert.equal(O.verify({ ...r.g, ...lie }), null, JSON.stringify(lie).slice(0, 60));
  bad(O.act(r, 'ua', { t: 'move', m: 'r', n: 0 }, now, pres), 'NO_GAME');
  /* 再開一局：局號加一、紀錄清空 */
  for (const u of ['ua', 'ub']) r = good(O, O.setReady(r, u, true, now)); const again = good(O, O.startGame(r, 'ua', { seed: 9, now, pres })); assert.deepEqual([again.gid, again.g.log, again.g.status], [2, '', 'playing']);

  /* 逾時：時間到任何人都能代為執行，走的是合法步；自己太晚送會被擋 */
  r = play(O, ['ua', 'ub'], { tl: 30, ...(duel ? {} : { total: 2 }) }); const late = r.g.dl + 2000, who = r.g.seats[O.replay(r.g).turn].uid, first = duel ? O.enc(ENGINE[key].legal(ENGINE[key].start())[0]) : 'r';
  bad(O.act(r, who, { t: 'move', m: first, n: 0 }, late, pres), 'TIME_UP'); r = good(O, O.act(r, who === 'ua' ? 'ub' : 'ua', { t: 'timeout', n: 0 }, late, pres)); assert.equal(O.steps(r.g), 1); assert.ok(O.replay(r.g));
  bad(O.act(r, 'ua', { t: 'timeout', n: 0 }, late, pres), 'STALE');

  /* 斷線：滿 30 秒才處理。十字戲由房主決定，兩人棋由留下來的人決定；不能替自己決定，旁人也不行 */
  const off = ms => ({ ua: { on: true, t: 1 }, ub: { on: false, t: late - ms } }), seat = r.g.seats.findIndex(s => s.uid === 'ub'), decide = (choice, by = 'ua', ms = 31000, room = r) => O.act(room, by, { t: 'decide', seat, choice }, late, off(ms));
  assert.deepEqual([1000, 31000].map(ms => (d => [d.uid, d.ask, d.left])(O.dropInfo(r.g, off(ms), late)[0])), [['ub', false, 29], ['ub', true, 0]]);
  bad(decide('bot', 'ua', 29000), 'NOT_OFFLINE'); bad(decide('bot', 'ub'), 'BAD_ARG'); bad(decide('bot', 'uz'), 'NOT_HOST'); bad(decide('nope'), 'BAD_ARG'); bad(O.act(r, 'ua', { t: 'decide', seat: 9, choice: 'bot' }, late, off(31000)), 'BAD_ARG');
  /* 電腦接手：輪到離線的人時由電腦走，本人回來才能自己走 */
  let x = good(O, decide('bot')); assert.equal(x.g.seats[seat].ctl, 'b'); assert.deepEqual(O.dropInfo(x.g, off(31000), late), []); bad(decide('bot', 'ua', 31000, x), 'BAD_ARG');
  for (let i = 0; i < 12; i++) { const s = O.replay(x.g).turn, q = { t: 'bot', n: O.steps(x.g) }; if (s === seat) { bad(O.act(x, 'ub', { t: 'move', m: first, n: q.n }, late, pres), 'NOT_YOUR_TURN'); x = good(O, O.act(x, 'ua', q, late, off(31000))); assert.ok(O.verify(x.g)); break; } bad(O.act(x, 'ua', q, late, pres), 'NOT_YOUR_TURN'); x = good(O, O.act(x, 'ua', { t: 'timeout', n: q.n }, x.g.dl + 1, pres)); assert.ok(i < 11, '一直輪不到電腦'); }
  x = good(O, O.act(x, 'ub', { t: 'reclaim' }, late, pres)); assert.equal(x.g.seats[seat].ctl, 'h'); bad(O.act(x, 'ub', { t: 'reclaim' }, late, pres), 'BAD_ARG');
  /* 等待：再給 30 秒，輪到他時不倒數；本人回來就取消 */
  x = good(O, decide('hold')); assert.equal(O.dropInfo(x.g, off(31000), late)[0].left, 30); if (O.replay(x.g).turn === seat) assert.equal(x.g.dl, 0); x = good(O, O.act(x, 'ub', { t: 'unhold' }, late, pres)); assert.equal(O.held(x.g, seat), false);
  /* 結束：兩人棋算對方離席，十字戲不分勝負 */
  x = good(O, decide('end')); assert.deepEqual([x.st, x.g.status, x.g.why, x.g.win < 0 ? null : x.g.seats[x.g.win].uid], duel ? ['lobby', 'finished', 'drop', 'ua'] : ['lobby', 'finished', 'abort', null]); if (duel) assert.equal(x.mem.ub, undefined);
  if (duel) {
    const q = good(O, O.act(r, 'ub', { t: 'resign' }, late, pres)); assert.deepEqual([q.g.why, q.g.seats[q.g.win].uid], ['resign', 'ua']); const l = good(O, O.leaveRoom(r, 'ua', late)); assert.deepEqual([l.g.why, l.g.seats[l.g.win].uid, l.host], ['leave', 'ub', 'ub']);
  } else {
    const l = good(O, O.leaveRoom(r, 'ub', late)); assert.deepEqual([l.st, l.g.seats[seat].k], ['play', 'b'], '離開後由電腦接手'); assert.equal(O.leaveRoom(l, 'ua', late).room, null);
  }
  bad(O.act(r, 'ub', { t: 'claimHost' }, late, pres), 'NOT_OFFLINE'); assert.equal(good(O, O.act(r, 'ub', { t: 'claimHost' }, late, { ub: { on: true, t: 1 }, ua: { on: false, t: late - 31000 } })).host, 'ub');
  bad(O.cleanup(r, late, pres), 'NOT_YET'); assert.equal(O.cleanup(r, late + 130000, { ua: { on: false, t: late }, ub: { on: false, t: late } }).room, null);

  /* 有人繞過畫面改紀錄：格式不對、不合規則、沒贏卻宣布獲勝，都驗不過；之後不接受任何動作，只能由局內的人宣告作廢。好好的棋局不能作廢 */
  let six = ''; if (!duel) while (O.replay({ ...r.g, log: six }).s.die == null) six += 'r'; // 擲出 6、有棋可走時不能再擲一次
  for (const log of duel ? ['zz', '1', ' 1', '1-', r.g.log + 'zz', r.g.log + r.g.log] : ['9', ' ', '0', six + 'r', r.g.log + '9']) assert.equal(O.verify({ ...r.g, log }), null, log); assert.equal(O.verify({ ...r.g, status: 'finished', why: 'win', win: 0 }), null);
  if (duel) assert.equal(O.verify({ ...r.g, seats: [r.g.seats[0], { ...r.g.seats[1], p: 1 }] }), null);
  { const evil = { ...r, g: { ...r.g, log: r.g.log + (duel ? 'zz' : '9') } }; for (const t of ['move', 'timeout', 'resign', 'reclaim']) bad(O.act(evil, 'ua', { t, m: first, n: O.steps(evil.g) }, late, pres), 'BAD_LOG'); bad(O.act(evil, 'uz', { t: 'void' }, late, pres), 'BAD_ARG'); bad(O.act(r, 'ua', { t: 'void' }, late, pres), 'BAD_ARG'); const v = good(O, O.act(evil, 'ub', { t: 'void' }, late, pres)); assert.deepEqual([v.st, v.g.status, v.g.why, v.g.win], ['lobby', 'finished', 'void', -1]); }
  /* 亂七八糟的資料讀成沒有房間 */
  for (const x of [null, 1, [], {}, { host: 3 }, { host: '"><b>' }]) assert.equal(O.normRoom(x), null);
  /* 代號、名字會放進網頁：格式不符的代號整筆丟掉，名字去掉標籤符號 */
  { const evil = '"><img src=x onerror=x=1>', y = O.normRoom({ host: 'ua', st: evil, cfg: { tl: evil, first: evil, lv: evil }, mem: { [evil]: { n: '甲' }, ua: { n: evil } }, g: { seats: [{ p: 1, k: 'h', uid: evil, n: evil }, { p: evil, uid: 'ua', n: evil }], log: evil, status: evil, win: 99, hold: { [evil]: 5 } } }); assert.deepEqual(Object.keys(y.mem), ['ua']); assert.ok(!/[<>"]/.test(JSON.stringify([y.mem, y.g.seats, y.cfg, y.g.hold]).replace(/"/g, ''))); assert.deepEqual([y.g.win, y.g.seats[0].uid, y.st], [-1, '', 'lobby']); }

  /* 表情同步：第一次只記錄，自己的、過舊的、重複的不顯示 */
  const P = (e, t) => ({ ub: { on: true, t: 1, em: { e, t } }, ua: { on: true, t: 1, em: { e: '👍', t } } }); let y = O.newReactions(P('😢', 5000), null, 'ua', 5000); assert.deepEqual(y.show, []);
  y = O.newReactions(P('🦔', 6000), y.seen, 'ua', 6100); assert.deepEqual(y.show, [{ uid: 'ub', e: '🦔' }]); assert.deepEqual(O.newReactions(P('🦔', 6000), y.seen, 'ua', 6200).show, []); assert.deepEqual(O.newReactions(P('😂', 7000), y.seen, 'ua', 13000).show, []);
}
/* 十字戲：連線的骰子由種子決定、六面平均；連線局裡己方棋子永遠不會同格 */
const count = Array(7).fill(0); for (let i = 0; i < 12000; i++) count[C.dieAt(12345, i)]++; assert.ok(count.slice(1).every(n => n > 1800 && n < 2200), count.join());
{ const O = C.create('ld', ENGINE.ld); for (let seed = 1; seed <= 12; seed++) { let r = play(O, ['ua'], { total: 2 + seed % 3, lv: seed % 3 }, seed), now = T0; while (r.st === 'play') { const v = O.replay(r.g), s = r.g.seats[v.turn]; now += 100000; for (const k of v.s.seats) { const q = v.s.pos[k].filter(p => p >= 0 && p < 56); assert.equal(new Set(q).size, q.length); } r = O.act(r, 'ua', { t: s.ctl === 'b' ? 'bot' : 'timeout', n: O.steps(r.g) }, now, on('ua')).room; } assert.equal(r.g.why, 'win'); } }
/* 即刻出發：房主在大廳決定，預設開；開局後存進 g.rush（2 開、0 關），不能再改，客人從頭到尾都不能改 */
{ const O = C.create('ld', ENGINE.ld), E = ENGINE.ld; let r = lobby(O, ['ua', 'ub'], { total: 3 }); assert.equal(r.cfg.rush, 1); assert.equal(lobby(O, ['ua'], { rush: 0 }).cfg.rush, 0, '記住上次的選擇');
  bad(O.setCfg(r, 'ub', { rush: 0 }, T0), 'NOT_HOST'); bad(O.setCfg(r, 'ua', { rush: 2 }, T0), 'BAD_ARG'); r = good(O, O.setReady(r, 'ub', true, T0)); r = good(O, O.setCfg(r, 'ua', { rush: 0 }, T0)); assert.deepEqual([r.cfg.rush, r.mem.ub.rd], [0, false], '改了要重新準備');
  for (const rush of [1, 0]) for (let seed = 1; seed <= 8; seed++) {
    let r = play(O, ['ua', 'ub'], { total: 4, lv: seed % 3, rush }, seed), now = T0, gold = 0, bot = 0, wait = 0, i = 0, golden = false, extra = 0; assert.equal(r.g.rush, rush ? 2 : 0); bad(O.setCfg(r, 'ua', { rush: 1 - rush }, T0), 'NOT_LOBBY'); bad(O.setCfg(r, 'ub', { rush: 1 - rush }, T0), 'NOT_HOST');
    while (r.st === 'play') { const v = O.replay(r.g), s = r.g.seats[v.turn], roll = v.s.die == null, f = roll && E.rush(v.s); now += 1e5; r = good(O, O.act(r, 'ua', { t: s.ctl === 'b' ? 'bot' : 'timeout', n: O.steps(r.g) }, now, on('ua', 'ub'))); 
      if (!roll) { const w = O.replay(r.g); if (r.st !== 'play') continue; if (golden) assert.deepEqual([w.turn, w.s.die], [(v.turn + 1) % 4, null], '即刻出發後，同步的當前玩家是下一位'); else if (v.s.die === 6) { extra++; assert.equal(w.turn, v.turn, '自然 6 再一回合'); } continue; } golden = f;
      const w = O.replay(r.g); assert.equal(r.g.log.at(-1), s.ctl === 'b' ? '8' : 'r', '電腦與真人的擲骰分開記'); assert.equal(w.last, f ? 6 : O.rawAt(r.g, r.g.log.at(-1), i), '點數'); i++; if (f) { gold++; bot += s.ctl === 'b'; assert.deepEqual([w.s.die, w.turn, E.rush(w.s)], [6, v.turn, true]); } else if (v.s.pos[v.s.turn].every(p => p < 0) && w.last !== 6) wait++; }
    assert.equal(r.g.why, 'win'); assert.ok(rush ? gold >= 4 && bot >= 2 && !wait : !gold && wait > 0, [rush, gold, bot, wait].join()); assert.ok(extra > 0);
  }
  /* 真人自己動手：出發後換人，同一位再送擲骰會被擋；兩台裝置各自重播，結果相同 */
  { let r = play(O, ['ua', 'ub'], { total: 2, rush: 1 }, 3); const who = () => r.g.seats[O.replay(r.g).turn].uid, act = (u, m) => O.act(r, u, { t: 'move', m, n: O.steps(r.g) }, T0 + 1000, on('ua', 'ub')), a = who(), b = a === 'ua' ? 'ub' : 'ua';
    r = good(O, act(a, 'r')); r = good(O, act(a, '2')); assert.equal(who(), b); bad(act(a, 'r'), 'NOT_YOUR_TURN'); assert.equal(r.g.log, 'r2'); assert.deepEqual(O.replay(trip(O, r).g), C.create('ld', E).replay(r.g)); r = good(O, act(b, 'r')); r = good(O, act(b, '0')); assert.equal(who(), a); }
  /* 出發後還會再擲一次的舊局（rush 1）：更新網頁後照當時的規則重播，不會作廢，也能玩到完 */
  { let r = play(O, ['ua', 'ub'], { total: 4 }, 6), now = T0; r = O.normRoom({ ...r, g: { ...r.g, rush: 1 } }); assert.equal(r.g.rush, 1); let k = 0; while (r.st === 'play') { const v = O.replay(r.g), f = v.s.die != null && E.rush(v.s); now += 1e5; r = good(O, O.act(r, 'ua', { t: r.g.seats[v.turn].ctl === 'b' ? 'bot' : 'timeout', n: O.steps(r.g) }, now, on('ua', 'ub'))); if (f) { k++; assert.equal(O.replay(r.g).turn, v.turn); } } assert.ok(k >= 4); assert.ok(O.verify(r.g)); assert.equal(O.verify({ ...r.g, rush: 2 }), null); }
  /* 改版前開的局沒有 rush：照舊規則重播，不會變成作廢 */
  { const old = play(O, ['ua'], { rush: 0 }, 5); let x = old; for (let k = 0; k < 40; k++) x = good(O, O.act(x, 'ua', { t: O.replay(x.g).turn === 0 ? 'timeout' : 'bot', n: O.steps(x.g) }, T0 + 1e5 * (k + 1), on('ua'))); const g = { ...x.g }; delete g.rush; const y = O.normRoom({ ...x, g }); assert.equal(y.g.rush, 0); assert.ok(O.verify(y.g)); }
  assert.equal('rush' in play(C.create('rv', ENGINE.rv), ['ua', 'ub'], {}).g, false, '兩人棋沒有這個欄位'); }
console.log('board online checks passed');
