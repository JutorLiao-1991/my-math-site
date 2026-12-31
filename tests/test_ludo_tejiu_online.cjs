/* 十字戲「特鳩模式」線上對決：房間、開放限制、紀錄重播、舊版頁面隔離（純函式，不連網路）。node tests/test_ludo_tejiu_online.cjs */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), load = n => require(path.join(__dirname, '../games', n + '.js'));
const C = load('board_online_core'), E = load('ludo_engine'), T = load('ludo_tejiu'), OLD = require('./data/board_online/core_before_tejiu.js').create('ld', E); // OLD：這次改版前的房間程式原檔
const make = () => C.create('ld', E, T), O = make(), on = (...us) => Object.fromEntries(us.map(u => [u, { on: true, t: 1 }])), T0 = 1e9, GM = { open: false, gm: true }, OPEN = { open: true, gm: false }, SHUT = { open: false, gm: false };
const db = r => { const x = JSON.parse(JSON.stringify(O.toDb(r))); if (x.g && x.g.seats) x.g.seats = { ...x.g.seats }; if (x.g && x.g.hold && !Object.keys(x.g.hold).length) delete x.g.hold; return x; }; // 寫進資料庫的樣子
const good = x => { assert.equal(x.ok, true, JSON.stringify(x).slice(0, 300)); return x.room && O.normRoom(db(x.room)); }, bad = (x, code) => assert.equal(x.code, code, JSON.stringify(x).slice(0, 200));
const V = O.TJV; let done = 0; assert.equal(V, 7); const ok = t => { done++; console.log('ok ' + t); };
const join = (r, uid, gate, cfg) => good(O.joinRoom(r, { rid: 'r1', uid, name: '玩家' + uid, now: T0, cfg, gate }));
const lobby = (us, cfg = {}, gate = GM) => us.reduce((r, u, i) => join(r, u, i ? SHUT : gate, { tj: V, ...cfg }), null);
const play = (us, cfg, seed = 7, gate = GM) => { let r = lobby(us, cfg, gate); for (const u of us) r = good(O.setReady(r, u, true, T0)); return good(O.startGame(r, r.host, { seed, now: T0, pres: on(...us), gate })); };
const view = r => O.replay(r.g), turn = r => r.g.seats[view(r).turn], move = (r, m, now = T0 + 1000) => O.act(r, turn(r).uid, { t: 'move', m, n: O.steps(r.g) }, now, on('ua', 'ub', 'uc', 'ud'));

/* 用卡 ↔ 一個字 */
{ const all = T.IDS.flatMap(c => T.CARDS[c].target ? [0, 1, 2, 3].map(p => ({ c, p })) : T.CARDS[c].tok ? [0, 1, 2, 3].map(t => ({ c, t })).concat(T.CARDS[c].any ? [1, 2, 3].flatMap(p => [0, 1, 2, 3].map(t => ({ c, p, t }))) : []) : c === 'luoxue' ? Array.from({ length: 52 }, (_, cell) => ({ c, cell })) : [{ c }]), codes = all.map(a => T.enc(a, 0));
  assert.equal(new Set(codes).size, all.length); all.forEach((a, i) => { assert.match(codes[i], a.c === 'luoxue' || a.c === 'yinshen' || (a.c === 'chuguo' && a.p) ? /^x[0-9a-z]{2}$/ : /^[4-9a-z]$/); assert.ok(!'rp'.includes(codes[i])); assert.deepEqual(T.dec(codes[i][0], codes[i].slice(1)), a); }); assert.equal(T.dec('r'), null); assert.equal(T.dec('x', ''), null); assert.deepEqual(T.dec('x', '1w'), { c: 'yinshen' }); assert.equal(T.dec('x', '1x'), null); assert.equal(T.enc({ c: 'chuguo', p: 2, t: 3 }, 2), '7', '自己的棋維持一個字'); ok('每種用卡都有自己的一個字'); }

/* 開放限制：沒開放時只有 GM 開得了；一般玩家可以加入；開放期間大家都能開 */
{ assert.equal(join(null, 'ua', SHUT, { tj: V }).cfg.tj, undefined, '一般玩家記住的設定不生效'); assert.equal(join(null, 'ua', undefined, { tj: V }).cfg.tj, undefined); bad(O.setCfg(join(null, 'ua', SHUT), 'ua', { tj: V }, T0, SHUT), 'TJ_SHUT');
  let r = join(null, 'ua', GM); assert.equal('tj' in r.cfg, false); assert.equal('gm' in r.mem.ua, false, '一般房不寫 GM 標記'); r = good(O.setCfg(r, 'ua', { tj: V }, T0, GM)); assert.deepEqual([r.cfg.tj, r.mem.ua.gm], [V, true]);
  r = join(r, 'ub', SHUT); assert.deepEqual(O.members(r), ['ua', 'ub'], '一般玩家加入 GM 的特鳩房'); bad(O.setCfg(r, 'ub', { tj: 0 }, T0, GM), 'NOT_HOST'); for (const u of ['ua', 'ub']) r = good(O.setReady(r, u, true, T0));
  assert.equal(good(O.startGame(r, 'ua', { seed: 1, now: T0, gate: GM })).g.tj, V); const left = good(O.leaveRoom(r, 'ua', T0)); assert.equal(left.host, 'ub'); bad(O.startGame(left, 'ub', { seed: 1, now: T0, gate: SHUT }), 'TJ_SHUT'); assert.equal(O.tjCan(left, false), false); assert.equal(good(O.startGame(left, 'ub', { seed: 1, now: T0, gate: OPEN })).g.tj, V);
  const off = good(O.setCfg(left, 'ub', { tj: 0 }, T0, SHUT)); assert.equal(off.cfg.tj, undefined); assert.deepEqual(Object.keys(db(off)).sort(), ['cfg', 'gid', 'host', 'id', 'mem', 'seq', 'st', 'upd'], '改回一般房後，資料和原本一樣'); { const x = O.normRoom(db(off)); for (const m of Object.values(x.mem)) { assert.equal(m.v, 1); delete m.v; } assert.deepEqual(OLD.normRoom(db(off)), x); }
  assert.equal(join(null, 'ua', OPEN, { tj: V }).cfg.tj, V, '開放期間一般玩家開得了'); assert.equal(good(O.joinRoom(lobby(['ua', 'ub']), { rid: 'r1', uid: 'ub', name: 'x', now: T0, gate: GM })).mem.ub.gm, true, '進房後才認出是 GM'); ok('開放限制：GM 開房、一般玩家加入'); }

/* 一般房：成員有人停在舊版頁面（沒有 v）時，整局資料與改版前逐字相同；成員的 v 是唯一多出來的一欄 */
{ const noV = x => { if (x) for (const m of Object.values(x.mem)) delete m.v; return x; }, run = Q => { let r = null; const out = [], put = x => { r = noV(Q.normRoom(JSON.parse(JSON.stringify(Q.toDb(x.room))))); out.push(JSON.stringify(Q.toDb(r))); }; for (const u of ['ua', 'ub']) put(Q.joinRoom(r, { rid: 'r1', uid: u, name: u, now: T0, cfg: { total: 3 }, gate: OPEN })); for (const u of ['ua', 'ub']) put(Q.setReady(r, u, true, T0)); put(Q.startGame(r, 'ua', { seed: 5, now: T0, gate: OPEN }));
    let now = T0; while (r.st === 'play') { now += 1e5; put(Q.act(r, 'ua', { t: r.g.seats[Q.replay(r.g).turn].ctl === 'b' ? 'bot' : 'timeout', n: Q.steps(r.g) }, now, on('ua', 'ub'))); } return out; }; assert.deepEqual(run(O), run(OLD)); ok('一般模式的整局資料與改版前逐字相同'); }

/* 舊版頁面：看到滿房與說明，進不去、清不掉、不能作廢；大家都離線後才照原本流程收掉 */
{ const wait = lobby(['ua', 'ub']), game = play(['ua', 'ub'], { total: 2 });
  for (const [r, stale] of [[wait, 90000], [game, 120000]]) {
    const raw = db(r), seen = OLD.normRoom(raw), names = OLD.playersIn(seen).map(u => seen.mem[u].n); assert.ok(Object.values(raw.mem).every(m => m.n.length <= 16) && Object.keys(raw.mem).concat(raw.host).every(u => /^u[a-z0-9]{8,24}$/.test(u)), '符合現有資料庫規則'); assert.equal(seen.st, r.st); assert.equal(names.slice(0, 2).join('、'), '特鳩房、請重新整理網頁');
    if (r === wait) assert.deepEqual(names, ['特鳩房', '請重新整理網頁', '舊版頁面不支援', '或改用別間房'], '滿房，名字就是說明');
    for (const u of ['ua', 'ub', 'uz']) { bad(OLD.joinRoom(seen, { rid: 'r1', uid: u, name: 'x', now: T0 }), r === wait ? 'FULL' : 'STARTED'); bad(OLD.setReady(seen, u, true, T0), r === wait ? 'NOT_IN_ROOM' : 'NOT_LOBBY'); for (const t of ['void', 'move', 'timeout', 'claimHost', 'decide', 'reclaim']) assert.equal(OLD.act(seen, u, { t, n: 0, m: 'r', seat: 0, choice: 'end' }, T0 + 1e4, on('uz')).ok, false, t); assert.equal(OLD.seatOf(seen.g, u), -1); }
    bad(OLD.cleanup(seen, T0 + stale - 1000, {}), 'NOT_YET'); const alive = good(O.beat(r, 'ub', T0 + 60000)); bad(OLD.cleanup(OLD.normRoom(db(alive)), T0 + stale + 1000, {}), 'NOT_YET'); assert.equal(OLD.cleanup(seen, T0 + stale + 1000, {}).room, null); bad(O.cleanup(r, T0 + stale + 1000, on('ua', 'ub')), 'NOT_YET'); assert.equal(O.cleanup(r, T0 + stale + 1000, {}).room, null);
  }
  bad(O.beat(wait, 'uz', T0), 'BAD_ARG'); bad(O.beat(join(null, 'ua', SHUT), 'ua', T0), 'BAD_ARG'); { const other = db(game); other.tj.v = V + 1; const x = O.normRoom(other); assert.equal(O.seatOf(x.g, 'ua'), -1); bad(O.joinRoom(x, { rid: 'r1', uid: 'ua', name: 'x', now: T0 }), 'STARTED'); } ok('舊版頁面隔離'); }

/* 整局：全電腦代走與逾時。每一步寫入都符合規則（一次一個字），另一台裝置從頭重播結果相同，手上的卡與防集火照單機規則 */
{ const used = {}; let longest = 0, traps = 0; const sent = [0, 0];
  for (let seed = 1; seed <= 24; seed++) {
    let r = play(['ua', 'ub'], { total: 2 + seed % 3, lv: seed % 3, rush: seed % 2 }, seed * 977), now = T0; const far = make(); r.g.seats.forEach(s => { if (seed % 4) s.ctl = 'b'; }); assert.equal(r.g.tj, V);
    while (r.st === 'play') {
      const v = view(r), s = r.g.seats[v.turn], was = r.g; now += 1e5; r = good(O.act(r, 'ua', { t: s.ctl === 'b' ? 'bot' : 'timeout', n: O.steps(was) }, now, on('ua', 'ub'))); const ch = r.g.log.slice(was.log.length); assert.match(ch, /^[0-9a-z]$/); assert.ok(r.g.log.startsWith(was.log) && r.g.tp.startsWith(was.tp)); assert.equal(r.g.tp.length - was.tp.length, ch === 'x' ? 2 : 0); assert.ok(r.g.log.length < 7000);
      const a = v.s.tj.offer ? null : T.dec(ch === '9' ? 'c' : ch, r.g.tp.slice(was.tp.length)); if (a && a.c === 'chuguo') sent[a.p === undefined ? 0 : 1]++; assert.ok(!'rc'.includes(ch) || s.ctl === 'h', '電腦擲骰記成 8、9'); assert.ok(!'89'.includes(ch) || s.ctl === 'b'); if (a) { assert.equal(s.ctl, 'b', '逾時不會替真人用卡'); used[a.c] = (used[a.c] || 0) + 1; if (T.CARDS[a.c].target) assert.ok(T.targets(v.s, a.c).includes(a.p)); } else if (r.g.dl) assert.equal(r.g.dl - now, 60000);
      if (a && r.st === 'play') assert.equal(r.g.dl - now, 64000, '用卡後多給動畫的時間');
      const w = view(r); for (const p of w.s.seats) assert.ok(w.s.tj.cards[p].length <= 3); if (r.g.log.length % 60 === 0) assert.deepEqual(make().replay(r.g), w);
    }
    assert.equal(r.g.why, 'win'); assert.deepEqual(far.replay(r.g), view(r)); assert.ok(O.verify(r.g)); longest = Math.max(longest, r.g.log.length); traps += r.g.tp.length / 2;
    for (const lie of [{ log: r.g.log.slice(0, -1) }, { log: r.g.log + 'r' }, { win: r.g.win ? 0 : 1 }, { tp: r.g.tp + '05' }, { seed: r.g.seed + 1 }]) assert.equal(make().verify({ ...r.g, ...lie }), null, JSON.stringify(lie).slice(0, 40));
  }
  assert.equal(Object.keys(used).length, 11, JSON.stringify(used)); assert.ok(traps > 5); assert.ok(sent[0] && sent[1], '電腦在線上也會送自己和別人的棋：' + sent); console.log('   最長紀錄', longest, JSON.stringify(used)); ok('24 局線上特鳩整局，電腦用過全部 11 張'); }

/* 真人自己用卡：每張卡都用送出動作的方式各用一次；別人不能代用、不合條件的擋下來 */
{ const got = new Set();
  for (let seed = 1; seed < 400 && got.size < 11; seed++) {
    let r = play(['ua', 'ub', 'uc'], { total: 3, tl: 0 }, seed), now = T0;
    for (let i = 0; i < 260 && r.st === 'play'; i++) {
      const v = view(r), s = v.s, p = s.turn, c = s.tj.cards[p].find(c => !got.has(c) && !T.blocked(s, c)); now += 1000;
      if (s.tj.offer) { for (const m of ['r', '2', 'c', 'p', '']) bad(move(r, m), 'BAD_MOVE'); const k = got.has(s.tj.offer[0]) ? 1 : 0, want = s.tj.offer[k]; r = good(move(r, String(k), now)); assert.ok(view(r).s.tj.cards[p].includes(want)); continue; }
      if (c) {
        const a = { c }; if (T.CARDS[c].target) a.p = T.targets(s, c)[0]; if (T.CARDS[c].tok) Object.assign(a, c === 'chuguo' ? T.picks(s, c).at(-1) : { t: T.tokens(s, c)[0] }); if (T.CARDS[c].cell) a.cell = T.cells(s)[9]; const m = T.enc(a, p), other = r.g.seats.find(x => x.p !== p).uid; bad(O.act(r, other, { t: 'move', m, n: O.steps(r.g) }, now, {}), 'NOT_YOUR_TURN'); if (c === 'luoxue') for (const x of ['x', 'x0', 'x00', 'xzz', 'x050']) bad(move(r, x), 'BAD_MOVE'); if (c === 'chuguo') { if (a.p === p) continue; for (const x of ['x1g', 'x1h', 'x1x', T.enc({ c, p: 3, t: 0 }, p)]) if (!T.picks(s, c).some(q => T.enc({ c, ...q }, p) === x)) bad(move(r, x), 'BAD_MOVE'); }
        r = good(move(r, m, now)); const w = view(r).s; assert.equal(w.tj.cards[p].length + (w.turn === p && w.tj.offer ? 0 : 0), s.tj.cards[p].length - 1, c); if (!T.CARDS[c].dice && c !== 'huizhuan') assert.notEqual(w.turn, p, '用一般卡就換人'); if (T.CARDS[c].target) assert.ok(T.immune(w, a.p), '這一輪不能再被指定'); if (c === 'luoxue') assert.equal(w.tj.trap[p], a.cell); if (c === 'hudun') assert.equal(T.rounds(w, p, a.t), 3); if (c === 'yinshen') { assert.equal(w.tj.hide[p], 3); for (const x of s.seats.filter(k => k !== p)) for (let t = 0; t < 4; t++) assert.equal(T.card({ ...w, tj: { ...w.tj, offer: null, cards: { ...w.tj.cards, [w.turn]: ['chuguo'] } } }, { c: 'chuguo', p, t }).code, 'BAD_TOK'); } if (c === 'chuguo') assert.equal(T.abroad(w, a.p, a.t), 3); got.add(c); continue;
      }
      r = good(move(r, s.die == null ? 'r' : T.legal(s).length ? String(T.legal(s)[i % T.legal(s).length]) : 'p', now));
    }
  }
  assert.equal(got.size, 11, [...got].join()); ok('真人在線上各用過 11 張卡'); }

/* 逾時：抽卡自動收下一張；手上有重擲、沒有棋可走時自動換人 */
{ let pick = 0, pass = 0; for (let seed = 1; seed < 60 && (!pick || !pass); seed++) { let r = play(['ua', 'ub'], { total: 2, rush: 0 }, seed), now = T0; for (let i = 0; i < 200 && r.st === 'play'; i++) { const s = view(r).s; now = r.g.dl + 1; const p = s.turn; bad(O.act(r, 'ub', { t: 'timeout', n: O.steps(r.g) }, now - 2000, {}), 'NOT_YET'); r = good(O.act(r, 'ub', { t: 'timeout', n: O.steps(r.g) }, now, on('ua', 'ub'))); if (s.tj.offer) { pick++; assert.equal(view(r).s.tj.cards[p].length, s.tj.cards[p].length + 1); } if (T.stuck(s)) { pass++; assert.equal(r.g.log.at(-1), 'p'); assert.deepEqual(view(r).s.tj.cards[p], s.tj.cards[p]); } } } assert.ok(pick && pass); ok('逾時處理'); }

/* 離線由電腦接手（會用他的卡），回來接回同一手牌；離開就換成電腦；特鳩局結束後改回一般房不留特鳩資料 */
{ let r = play(['ua', 'ub'], { total: 2, tl: 0 }, 11); const late = T0 + 1e5, seat = r.g.seats.findIndex(s => s.uid === 'ub'), pres = { ua: { on: true, t: 1 }, ub: { on: false, t: T0 } }; r = good(O.act(r, 'ua', { t: 'decide', seat, choice: 'bot' }, late, pres)); assert.equal(r.g.seats[seat].ctl, 'b'); const cards = JSON.stringify(view(r).s.tj.cards); r = good(O.act(r, 'ub', { t: 'reclaim' }, late, on('ua', 'ub'))); assert.deepEqual([r.g.seats[seat].ctl, r.g.seats[seat].uid, JSON.stringify(view(r).s.tj.cards)], ['h', 'ub', cards]);
  const gone = good(O.leaveRoom(r, 'ub', late)); assert.deepEqual([gone.g.seats[seat].k, gone.g.tj], ['b', V]); assert.equal(OLD.playersIn(OLD.normRoom(db(gone))).length, 1);
  const back = good(O.joinRoom({ ...r, mem: { ua: r.mem.ua } }, { rid: 'r1', uid: 'ub', name: '乙', now: late, gate: SHUT })); assert.ok(back.mem.ub && back.st === 'play', '重新整理後回得來'); const end = good(O.act(r, 'ua', { t: 'decide', seat, choice: 'end' }, late, pres)); assert.equal(end.g.why, 'abort'); const off = good(O.setCfg(end, 'ua', { tj: 0 }, late, SHUT)); assert.deepEqual([off.g, off.gid], [null, 1]); ok('斷線接手與回房'); }

/* 第 1 版（出國只能選自己的棋、護盾一輪）開的房間：讀得懂、照當時的規則打完，存回去仍是第 1 版；新開的房間第 1 版頁面認不得，由佔位玩家擋住 */
for (let v = 1; v <= V; v++) { const s = O.replay(play(['ua', 'ub'], { total: 2, tj: v }, 5).g).s; assert.deepEqual([!!s.tj.soft, !!s.tj.low, !!s.tj.hide], [v < 7, v === 6, v >= 7], `第 ${v} 版：護盾擋不擋落穴、出國踩不踩得到、有沒有隱身`); }
{ let r = play(['ua', 'ub'], { total: 2, tj: 1 }, 5), now = T0, own = 0; assert.deepEqual([r.cfg.tj, r.g.tj, db(r).tj.v, db(play(['ua'], {})).tj.v], [1, 1, 1, V]); assert.equal(good(O.setCfg(lobby(['ua'], { tj: 1 }), 'ua', { tl: 30 }, T0, GM)).cfg.tj, 1, '改別的設定不會換版本'); r.g.seats.forEach(s => { s.ctl = 'b'; });
  while (r.st === 'play') { const s = view(r).s, foes = s.seats.filter(p => p !== s.turn).flatMap(p => [0, 1, 2, 3].map(t => ({ p, t }))); assert.equal(s.tj.v1, true); for (const p of s.seats) for (let t = 0; t < 4; t++) assert.ok(T.rounds(s, p, t) <= 1 && (s.tj.mark[p][t] !== 'tonggui' || !T.rounds(s, p, t))); if (!s.tj.offer && !T.blocked(s, 'chuguo')) { own++; assert.ok(T.picks(s, 'chuguo').every(x => x.p === s.turn)); for (const f of foes) bad(O.act({ ...r, g: { ...r.g, seats: r.g.seats.map(x => ({ ...x, ctl: 'h' })) } }, turn(r).uid, { t: 'move', m: T.enc({ c: 'chuguo', ...f }, s.turn), n: O.steps(r.g) }, now, {}), 'BAD_MOVE'); } now += 1e5; r = good(O.act(r, 'ua', { t: 'bot', n: O.steps(r.g) }, now, on('ua', 'ub'))); }
  assert.equal(r.g.why, 'win'); assert.ok(own > 0 && O.verify(r.g)); ok('第 1 版的房間照舊規則打完'); }

/* 有人寫進不合規則的紀錄：局內的人宣告作廢；沒有落穴資料的 x 也算 */
{ const r = play(['ua', 'ub'], { total: 2 }); for (const log of ['9', 'p', 'c', 'x', 'rr', '0']) { const evil = { ...r, g: { ...r.g, log } }; assert.equal(make().verify(evil.g), null, log); bad(O.act(evil, 'uz', { t: 'void' }, T0, {}), 'BAD_ARG'); assert.equal(good(O.act(evil, 'ub', { t: 'void' }, T0, {})).g.why, 'void'); } bad(O.act(r, 'ua', { t: 'void' }, T0, {}), 'BAD_ARG'); ok('不合規則的紀錄'); }
console.log(done + ' Ludo tejiu online checks passed');
