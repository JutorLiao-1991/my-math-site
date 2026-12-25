/* 黑白棋、西瓜棋、英國十字戲連線層：對「本機 Firebase 即時資料庫模擬器」實測（不在 CI 跑，也不會連到正式資料庫）。
   需要：java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000，以及 npm 的 firebase@10.7.1
   執行：BG_EMULATOR=127.0.0.1:9000 NODE_PATH=…/node_modules node tests/test_board_net_emulator.cjs */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), { initializeApp } = require('firebase/app'), fb = require('firebase/database');
const load = n => require(path.join(__dirname, '../games', n + '.js')), C = load('board_online_core'), { factory } = load('board_net');
const EMU = process.env.BG_EMULATOR || '127.0.0.1:9000', NS = 'demo-bg-default-rtdb', [HOST, PORT] = EMU.split(':'), sleep = ms => new Promise(r => setTimeout(r, ms)); let skew = 0;
const rest = (p, method, body, owner) => fetch(`http://${EMU}/${p}.json?ns=${NS}`, { method, headers: owner ? { Authorization: 'Bearer owner' } : {}, body: body === undefined ? undefined : JSON.stringify(body) });
async function until(fn, what, ms = 5000) { const t = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('等不到：' + what); await sleep(25); } }
function client(O, tag) {
  const db = fb.getDatabase(initializeApp({ apiKey: 'demo', projectId: 'demo-bg', databaseURL: `https://${NS}.firebaseio.com` }, tag + Math.random())); fb.connectDatabaseEmulator(db, HOST, +PORT);
  const net = factory(fb, db, O, { clock: () => Date.now() + skew }), c = { db, net, uid: 'u' + tag + Math.random().toString(36).slice(2, 12).padEnd(10, '0'), rooms: {}, pres: {} }; net.use(); net.watchRooms(r => { if (r) c.rooms = r; }); net.watchPres(p => { c.pres = p; }); return c;
}
(async () => {
  assert.equal((await fetch(`http://${EMU}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: fs.readFileSync(path.join(__dirname, '../firebase/board_games.database.rules.json')) })).status, 200); await rest('', 'DELETE', undefined, true);
  /* 規則：只開放三款、三間房與格式正確的內容 */
  const uid = 'uabcdefgh1', okRoom = { id: 'r1', host: uid, st: 'lobby', cfg: { tl: 60 }, mem: { [uid]: { n: '甲', j: 0, rd: false, at: 1 } } };
  for (const [p, body, want] of [['bg_rooms/rv/r1', okRoom, 200], ['bg_rooms/rv/r4', { ...okRoom, id: 'r4' }, 401], ['bg_rooms/xx/r1', okRoom, 401], ['bg_rooms/rv/r2', okRoom, 401], ['bg_rooms/rv/r1', { ...okRoom, st: 'hack' }, 401], ['bg_rooms/rv/r1', { ...okRoom, host: '<b>' }, 401], ['bg_rooms/rv/r1', { ...okRoom, mem: { '"><b>': okRoom.mem[uid] } }, 401], ['bg_rooms/rv/r1', { ...okRoom, mem: { [uid]: { n: '名'.repeat(17) } } }, 401], ['bg_pres/rv/r1/' + uid, { on: true, t: 1 }, 200], ['bg_pres/rv/r1/bad', { on: true, t: 1 }, 401], ['bg_pres/rv/r1/' + uid, { on: 'yes', t: 1 }, 401], ['bg_pres/rv/r1/' + uid + '/em', { e: '👍', t: { '.sv': 'timestamp' } }, 200], ['bg_pres/rv/r1/' + uid + '/em', { e: '👍', t: 5 }, 401], ['other', 1, 401]]) assert.equal((await rest(p, 'PUT', body)).status, want, p + JSON.stringify(body).slice(0, 80));
  assert.equal((await rest('bg_rooms/rv', 'GET')).status, 200); assert.equal((await rest('bg_rooms', 'GET')).status, 401); assert.equal((await rest('', 'GET')).status, 401); await rest('', 'DELETE', undefined, true);
  /* 棋譜只能往後加、一次一步；種子不能中途換，終局後不能再加，新的一局要從空的開始 */
  for (const [k, one] of [['rv', '11'], ['ld', 'r']]) {
    const put = g => rest(`bg_rooms/${k}/r1`, 'PUT', { ...okRoom, st: 'play', g: { gid: 1, seed: 5, status: 'playing', ...g } }).then(r => r.status), log = one + one;
    for (const [g, want] of [[{ log: one }, 401], [{ log: '' }, 200], [{ log: one }, 200], [{ log: log + one }, 401], [{ log }, 200], [{ log }, 200], [{ log: one }, 401], [{ log: '' }, 401], [{ log: '0' + log.slice(1) }, 401], [{ log: log + one, seed: 6 }, 401], [{ log: log + '<' }, 401], [{ log: 7 }, 401], [{}, 401], [{ gid: 2, log: one }, 401], [{ log: log + one, status: 'finished' }, 200], [{ log: log + one + one, status: 'finished' }, 401], [{ log: log + one, status: 'finished' }, 200], [{ gid: 2, seed: 8, log: '' }, 200], [{ gid: 3, log: 'x'.repeat(8001) }, 401]]) assert.equal(await put(g), want, k + JSON.stringify(g).slice(0, 80));
  }
  await rest('', 'DELETE', undefined, true); console.log('ok 規則');

  for (const [key, file] of [['rv', 'reversi'], ['wm', 'watermelon'], ['ld', 'ludo']]) {
    const E = load(file + '_engine'), O = C.create(key, E), duel = key !== 'ld', A = client(O, 'aaaa'), B = client(O, 'bbbb'), X = client(O, 'cccc'); skew = 0; await until(() => 'r1' in A.rooms && 'r1' in B.rooms, '大廳');
    /* 兩人同時搶空房：只有一位房主，兩人都在 */
    const both = await Promise.all([A.net.join('r1', A.uid, '甲'), B.net.join('r1', B.uid, '乙')]); assert.ok(both.every(x => x.ok)); const r = await until(() => O.members(A.rooms.r1 || { mem: {} }).length === 2 && A.rooms.r1, '兩人入房'); assert.ok([A.uid, B.uid].includes(r.host)); const H = r.host === A.uid ? A : B, G = H === A ? B : A;
    for (const c of [A, B]) c.net.presence('r1', c.uid); await until(() => H.pres.r1 && [A, B].every(c => (H.pres.r1[c.uid] || {}).on), '在線'); if (duel) assert.equal((await X.net.join('r1', X.uid, '丙')).code, 'FULL'); assert.equal((await A.net.join('r9', A.uid, '甲')).code, 'BAD_ROOM');
    if (!duel) await H.net.setCfg('r1', H.uid, { total: 2 }); await Promise.all([A, B].map(c => c.net.ready('r1', c.uid, true))); await until(() => Object.values(H.rooms.r1.mem).every(m => m.rd), '兩人都準備'); const s = await H.net.start('r1', H.uid); assert.equal(s.ok, true, JSON.stringify(s)); await until(() => G.rooms.r1.st === 'play', '開始');
    /* 同一步同時送兩次：只有一次算數；兩邊的紀錄永遠相同 */
    const mover = () => { const g = H.rooms.r1.g, v = O.replay(g); return [g, v, g.seats[v.turn].uid === A.uid ? A : B, O.steps(g)]; };
    for (let i = 0; i < 14; i++) { const [g, v, c, n] = mover(), p = duel ? v.hist.at(-1) : v.s, m = duel ? O.enc(E.legal(p)[i % E.legal(p).length]) : p.die == null ? 'r' : String(E.legal(p)[0]), out = await Promise.all([c.net.act('r1', c.uid, { t: 'move', m, n }), c.net.act('r1', c.uid, { t: 'move', m, n }), (c === A ? B : A).net.act('r1', (c === A ? B : A).uid, { t: 'move', m, n })]); assert.equal(out.filter(x => x.ok).length, 1, JSON.stringify(out.map(x => x.code))); await until(() => [A, B].every(k => O.steps(k.rooms.r1.g) === n + 1), '同步'); assert.equal(A.rooms.r1.g.log, B.rooms.r1.g.log); }
    /* 表情 */ assert.equal(await G.net.react('r1', G.uid, '🦔'), true); await until(() => ((H.pres.r1[G.uid] || {}).em || {}).e === '🦔', '表情');
    /* 斷線：伺服器自動標離線；沒滿 30 秒不能處理，滿了由電腦接手；本人回來就接回 */
    fb.goOffline(G.db); await until(() => H.pres.r1[G.uid].on === false, '離線標記'); const gi = O.seatOf(H.rooms.r1.g, G.uid), pick = choice => H.net.act('r1', H.uid, { t: 'decide', seat: O.seatOf(H.rooms.r1.g, G.uid), choice }); assert.equal((await pick('bot')).code, 'NOT_OFFLINE');
    fb.goOnline(G.db); await until(() => H.pres.r1[G.uid].on === true, '恢復在線'); fb.goOffline(G.db); await until(() => H.pres.r1[G.uid].on === false, '再次離線'); skew = O.LIMITS.dropMs + 3000; let d = await pick('bot'); assert.equal(d.ok, true, JSON.stringify(d)); assert.equal(d.room.g.seats[gi].ctl, 'b');
    skew = 0; fb.goOnline(G.db); await until(() => H.pres.r1[G.uid].on === true, '又回來'); d = await G.net.act('r1', G.uid, { t: 'reclaim' }); assert.equal(d.ok, true, JSON.stringify(d)); assert.equal(d.room.g.seats[gi].ctl, 'h');
    /* 有人繞過畫面把不合規則的一步寫進資料庫：格式對，規則檔擋不住，但兩邊重播都驗不過，這局作廢，可以再開新局 */
    const evil = duel ? 'zz' : '9', bad = H.rooms.r1.g.log + evil; assert.equal((await rest(`bg_rooms/${key}/r1/g/log`, 'PUT', bad)).status, 200); await until(() => [H, G].every(c => c.rooms.r1.g.log === bad), '收到壞棋譜'); assert.ok([H, G].every(c => O.verify(c.rooms.r1.g) === null)); assert.equal((await G.net.act('r1', G.uid, { t: 'timeout', n: O.steps(G.rooms.r1.g) })).code, 'BAD_LOG'); d = await G.net.act('r1', G.uid, { t: 'void' }); assert.deepEqual([d.room.st, d.room.g.why], ['lobby', 'void']);
    await until(() => [A, B].every(c => c.rooms.r1.st === 'lobby'), '兩邊都回到房間'); await Promise.all([A, B].map(c => c.net.ready('r1', c.uid, true))); await until(() => Object.values(H.rooms.r1.mem).every(m => m.rd), '兩人都準備'); d = await H.net.start('r1', H.uid); assert.equal(d.ok, true, JSON.stringify(d)); assert.equal(d.room.g.log, ''); fb.goOffline(G.db); await until(() => H.pres.r1[G.uid].on === false, '第三次離線'); skew = O.LIMITS.dropMs + 3000; d = await pick('end'); assert.equal(d.ok, true, JSON.stringify(d)); assert.deepEqual([d.room.st, d.room.g.why, d.room.g.win < 0 ? '' : d.room.g.seats[d.room.g.win].uid], ['lobby', ...(duel ? ['drop', H.uid] : ['abort', ''])]);
    /* 大家都離開：房間整個刪掉 */ skew = 0; fb.goOnline(G.db); await H.net.leave('r1', H.uid); await G.net.leave('r1', G.uid); await until(() => X.rooms.r1 === null, '房間關閉'); await Promise.all([A, B].map(c => c.net.unpresence('r1', c.uid, true))); await until(() => !X.pres.r1, '在線紀錄清空'); console.log('ok ' + file);
  }
  console.log('board net emulator checks passed'); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
