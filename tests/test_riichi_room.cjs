/* 立直麻將線上對戰的房間邏輯（純函式，CI 會跑）：等待與開始、鳴牌競態、計時與代打、斷線與接管、結算、畫面不外洩，最後用假時鐘模擬多台裝置打完整場。
   用法：node tests/test_riichi_room.cjs [場數] [種子]（CI 跑 40 場；驗收時跑 1000 場） */
'use strict';
const assert = require('node:assert/strict'), C = require('../games/riichi_core.js'), AI = require('../games/riichi_ai.js'), S = require('../games/riichi_stage.js'), R = require('../games/riichi_room.js');
const U = ['uaaaaaaaa', 'ubbbbbbbb', 'ucccccccc', 'udddddddd'], NAMES = ['小明', '小華', '小安', '小美'], ON = Object.fromEntries(U.map((u) => [u, { on: true, t: 0 }]));
let n = 0; const ok = (m) => { n++; console.log('ok ' + m); }, good = (x) => { assert.equal(x.ok, true, x.code); return x.room; }, bad = (x, code) => assert.equal(x.code, code);
/** 模擬存進 Firebase 再讀回來：空值、空陣列會消失 */
const strip = (x) => { if (Array.isArray(x)) x = x.map(strip); else if (x && typeof x === 'object') x = Object.fromEntries(Object.entries(x).map(([k, v]) => { assert.notEqual(v, undefined, 'Firebase 不收 undefined：' + k); return [k, strip(v)]; }).filter(([, v]) => v !== null)); return x && typeof x === 'object' && !Object.keys(x).length ? null : x; };
const db = (r) => { const t = strip(R.toDb(r)); return t && R.fromDb(JSON.parse(JSON.stringify(t))); };
const room = (k, cfg = {}, now = 1000) => { let r = null; for (let i = 0; i < k; i++) r = good(R.join(r, { rid: 'r1', uid: U[i], name: NAMES[i], now })); if (Object.keys(cfg).length) r = good(R.setCfg(r, U[0], cfg, now)); for (let i = 0; i < k; i++) r = good(R.ready(r, U[i], true, now)); return r; };
const begin = (k, cfg, seed = [7, 8, 9, 10], now = 1000) => good(R.start(room(k, cfg, now), U[0], { seed, now, pres: ON }));
/** 座位固定成 甲乙丙丁＝0123（k 位真人，其餘電腦），擺出指定牌局 */
function table(g, k = 4, now = 1000, cfg = {}) {
  const r = begin(k, cfg, undefined, now); r.seats = [0, 1, 2, 3].map((i) => (i < k ? { k: 'h', uid: U[i], n: NAMES[i], ctl: 'h', miss: 0, rv: 20000, nx: 0 } : { k: 'b', n: '', ico: i - k, ctl: 'b', rv: 20000, nx: 0 }));
  g.rules = R.rulesOf(r.cfg); r.g = g; r.last = { from: 0, v: g.v, a: { t: 'start' } }; r.ts = now; r.dl = now + (g.phase === 'act' ? 28000 : 8000); return r;
}
const act = (r, i, a, now = 2000) => R.act(r, U[i], { v: r.g.v, ...a }, now, [1, 2, 3, 4]);

/* ───────── 等待、設定、開始 ───────── */
{
  bad(R.join(null, { rid: 'r4', uid: U[0], name: '甲', now: 1 }), 'BAD_ROOM'); bad(R.join(null, { rid: 'r1', uid: U[0], name: ' <> ', now: 1 }), 'BAD_NAME');
  let r = good(R.join(null, { rid: 'r1', uid: U[0], name: '一二三四五六七八九十', now: 1 })); assert.equal(r.mem[U[0]].n, '一二三四五六七八'); assert.equal(r.host, U[0]); assert.deepEqual(r.cfg, R.DEFAULT); assert.deepEqual(R.DEFAULT, { len: 'east', fill: true, lv: 'mid', tm: 'std', aka: true, kuitan: true, bust: true, multi: true });
  r = good(R.ready(r, U[0], true, 2)); bad(R.start(r, U[0], { seed: [1, 2, 3, 4], now: 3, pres: ON }), 'NEED');
  r = good(R.join(r, { rid: 'r1', uid: U[1], name: '乙', now: 3 })); bad(R.start(r, U[1], { seed: [1, 2, 3, 4], now: 3, pres: ON }), 'NOT_HOST'); bad(R.start(r, U[0], { seed: [1, 2, 3, 4], now: 3, pres: ON }), 'NOT_READY');
  r = good(R.ready(r, U[1], true, 4)); assert.equal(R.cannotStart(r, 4, ON), ''); assert.equal(R.cannotStart(r, 4, { ...ON, [U[1]]: { on: false, t: 3 } }), 'AWAY'); bad(R.setCfg(r, U[1], { len: 'one' }, 5), 'NOT_HOST');
  const c = good(R.setCfg(r, U[0], { len: 'south', lv: 'master', fill: false, x: 1 }, 5)); assert.equal(c.cfg.len, 'south'); assert.equal(c.cfg.lv, 'mid', '沒有開放大師'); assert.ok(!('x' in c.cfg)); assert.equal(c.mem[U[1]].rd, false, '改設定會取消其他人的準備'); assert.equal(R.cannotStart(c, 5, ON), 'NEED_FULL');
  for (const i of [2, 3]) r = good(R.join(r, { rid: 'r1', uid: U[i], name: '丙', now: 6 })); bad(R.join(r, { rid: 'r1', uid: 'ueeeeeeee', name: '戊', now: 6 }), 'FULL'); bad(R.kick(r, U[1], U[2], 7), 'NOT_HOST'); r = good(R.kick(r, U[0], U[3], 7)); assert.ok(!r.mem[U[3]]);
  r = good(R.leave(r, U[0], 8)); assert.equal(r.host, U[1], '房主離開，由最早加入的人接任'); r = good(R.leave(r, U[1], 9)); assert.equal(good(R.leave(r, U[2], 10)), null, '最後一個人離開就清空');
  const g = begin(2); assert.equal(g.st, 'play'); assert.equal(g.seats.filter((s) => s.k === 'b').length, 2); assert.equal(g.g.rules.length, 'east'); assert.equal(g.dl - g.ts, 28000); bad(R.kick(g, U[0], U[1], 9), 'NOT_WAIT'); bad(R.join(g, { rid: 'r1', uid: U[2], name: '丙', now: 9 }), 'PLAYING');
  const where = new Set(), first = new Set(); for (let i = 0; i < 60; i++) { const x = begin(3, {}, [i * 77, i * 991, 3, 4]); where.add(R.seatOf(x, U[0])); first.add(x.g.dealer); } assert.equal(where.size, 4); assert.equal(first.size, 4);
  const o = begin(4, { aka: false, kuitan: false, bust: false, multi: false, tm: 'fast' }); assert.deepEqual([o.g.rules.aka.m, o.g.rules.kuitan, o.g.rules.bust, o.g.rules.multiRon, o.dl - o.ts], [0, false, false, false, 15000]); assert.ok(!o.g.wall.some((p) => p[1] === '0'), '沒有赤牌');
  ok('等待中：名字、滿房、房主才能設定與移出、改設定取消準備、2 位真人才能開始、座位與起家隨機、四個規則開關');
}
{
  const r = begin(3), t = strip(R.toDb(r)); assert.equal(typeof t.g, 'string'); assert.ok(!t.g.includes('"')); assert.ok(t.g.length < 3000, '牌局文字 ' + t.g.length); assert.deepEqual(db(r).g, JSON.parse(JSON.stringify(r.g)), '存進去再讀回來，牌局一模一樣'); assert.deepEqual(db(r).seats, r.seats);
  for (const x of [{ ...t, g: '壞掉' }, { ...t, g: null }, { ...t, seats: [] }, { ...t, mem: {} }, { ...t, id: 'r9' }, 5, null]) assert.equal(R.fromDb(x), null); const w = R.fromDb({ ...t, ver: 99, g: '新版的格式' }); assert.ok(w && !w.g); bad(R.join(w, { rid: 'r1', uid: U[3], name: '丁', now: 1 }), 'VERSION'); assert.equal(R.duty(w, U[0], 1e9, ON), null);
  ok('存取：牌局存成文字、讀回來相同；改壞的資料當空房；版本不同的裝置不能坐進來');
}

/* ───────── 鳴牌競態：設計文件第八節表格，每一列一項 ───────── */
const deal = (o) => S.deal({ dora: ['s8'], ...o });
/* 甲（座位 0，莊家）打 p5：乙 1 能吃、丙 2 能碰、丁 3 看情況 */
const HB = 'm147p46s258z12345', HC = 'm258p55s147z12356', HD = 'm369p1s369z123456';
const open1 = (o = {}) => { let g = deal({ h: ['m19p159s19z123456', HB, HC, HD], ...o.deal }); const r = table(g, 4, 1000, o.cfg); return good(act(r, 0, { t: 'discard', p: 'p5' })); };
{
  let r = open1(); assert.equal(r.g.phase, 'call'); const v = r.g.v; assert.ok(C.optionsOf(r.g, 1).chi.length && C.optionsOf(r.g, 2).pon.length);
  let a = good(act(r, 1, { t: 'chi', m: 'p45-6' })); assert.equal(a.g.phase, 'call'); assert.equal(a.g.v, v, '還在等別人時版本不變，慢一點的人不會被誤擋'); assert.equal(a.dl, r.dl);
  let b = good(act(a, 2, { t: 'pon', m: C.optionsOf(r.g, 2).pon[0] })); assert.equal(b.g.turn, 2, '碰搶走吃'); assert.equal(C.meldsOf(b.g.hands[1]).length, 0);
  b = good(act(a, 2, { t: 'pass' })); assert.equal(b.g.turn, 1, '乙過了，吃才成立'); assert.equal(C.meldsOf(b.g.hands[1]).length, 1);
  b = good(R.late(a, U[3], v, r.dl, [1, 2, 3, 4])); assert.equal(b.g.turn, 1, '逾時也算過'); ok('甲吃、乙還能碰：碰成立；乙過或逾時才輪到吃');
  b = good(act(r, 2, { t: 'pon', m: C.optionsOf(r.g, 2).pon[0] })); assert.equal(b.g.turn, 2, '碰立刻成立，不等吃的人'); bad(act({ ...b }, 1, { t: 'chi', m: 'p45-6', v }), 'STALE'); assert.match(R.ERR.STALE, /慢了一步/); ok('碰先到：立刻成立；慢一步的吃不生效，提示「慢了一步」');
}
{
  /* 丁聽 p5（斷么），丙能碰 */
  const h = ['m19p159s19z123456', HB, HC, 'm234567p46s22678'], r = open1({ deal: { h } }), v = r.g.v; assert.equal(C.optionsOf(r.g, 3).ron, true);
  const a = good(act(r, 2, { t: 'pon', m: C.optionsOf(r.g, 2).pon[0] })); assert.equal(a.g.phase, 'call', '還要等能榮和的人'); const w = good(act(a, 3, { t: 'ron' })); assert.equal(w.g.result.type, 'ron'); assert.deepEqual(w.g.result.winners.map((x) => x.seat), [3]);
  const p = good(act(a, 3, { t: 'pass' })); assert.equal(p.g.turn, 2); assert.equal(C.viewOf(p.g, 3).furiten, true, '能和卻按過：振聽'); ok('碰與榮和：等能和的人決定；和了碰就不算；能和卻過就振聽');
  const t = good(R.late(a, U[0], v, r.dl, [1, 2, 3, 4])); assert.equal(t.g.result.type, 'ron', '逾時剛好能和：自動幫忙和'); ok('榮和的人逾時：自動和牌');
}
for (const multi of [true, false]) {
  /* 乙、丁都聽 p5 */
  const h = ['m19p159s19z123456', 'm345678p46s33456', 'm258p1s147z123567', 'm234567p46s22678'], r = open1({ deal: { h }, cfg: { multi } });
  const a = good(act(r, 3, { t: 'ron' })); assert.equal(a.g.phase, 'call', '兩家能榮和，每一家都要等'); const w = good(act(a, 1, { t: 'ron' })); assert.deepEqual(w.g.result.winners.map((x) => x.seat), multi ? [1, 3] : [1]); assert.equal(w.g.scores.reduce((x, y) => x + y), 100000);
  ok('兩家榮和，一炮多響' + (multi ? '開：全部成立' : '關：只算放銃者下家起最近的一家'));
}
{
  /* 甲碰過 p5 再加槓，丁搶槓 */
  let g = deal({ h: ['m19p55s19z1234567', HB, 'm258p1s147z123456', 'm234567p46s22678'], d: ['m1', null, null, null] }); let r = table(g); g = r.g; g.hands[0] = 'm19s19z123456p5,p555='; g.waits[0] = []; g.opt = null; g.v = 50;
  g = { ...g, opt: { discard: ['p5_'], riichi: [], tsumo: false, kan: ['p555=5'] } }; r.g = g; const k = good(act(r, 0, { t: 'kan', m: 'p555=5' })); assert.equal(k.g.last.kind, 'kakan'); assert.equal(k.g.phase, 'call'); assert.equal(C.optionsOf(k.g, 3).ron, true);
  const w = good(act(k, 3, { t: 'ron' })); assert.equal(w.g.result.chankan, true); const p = good(act(k, 3, { t: 'pass' })); assert.equal(p.g.phase, 'act'); assert.equal(p.g.turn, 0, '沒人搶才補牌'); ok('加槓：先問有沒有人搶槓，再補牌');
}
{
  const h = ['m123456p123s99p46', 'm19p159s19z12345', 'm258p1s147z123567', 'm234567p46s22678'], r = table(deal({ h, d: ['p5'] })); r.g.hands[0] = 'm123456p123s99p45p6'; r.g.waits[0] = C.waits('m123456p123s99p45'); r.g.opt = { discard: ['p6_', 'p5'], riichi: ['p5'], tsumo: false, kan: [] };
  const d = good(act(r, 0, { t: 'discard', p: 'p5', riichi: true })); assert.equal(d.g.phase, 'call'); const w = good(act(d, 3, { t: 'ron' })); assert.equal(w.g.sticks, 0); assert.equal(w.g.riichi[0], 0); assert.equal(w.g.scores[0], 25000 + w.g.result.delta[0], '立直宣言牌被榮和，不扣 1,000'); ok('立直宣言牌被榮和：立直不成立');
}
{
  const r = open1(), v = r.g.v, x = good(act(r, 1, { t: 'pass' })); assert.equal(x.g.v, v); const y = good(act(x, 2, { t: 'pass', v })); assert.ok(y.g.v > v, '兩個回應都有效'); bad(act(y, 1, { t: 'pass', v }), 'STALE'); bad(act(x, 1, { t: 'pass' }), 'ANSWERED'); bad(act(x, 2, { t: 'pass', v: v + 1 }), 'OLD'); ok('兩人幾乎同時回應都有效；重送、過期、本機還沒更新分得清楚');
}

/* ───────── 計時、代打、接管、收房 ───────── */
{
  let r = table(deal({ h: ['m19p159s19z123456', HB, HC, HD], d: ['z7'] }), 2); const v = r.g.v; assert.deepEqual(R.duty(r, U[0], 1000, ON), { at: r.dl, do: 'late', seats: undefined }); assert.equal(R.duty(r, U[1], 1000, ON).at, r.dl + 3000); bad(R.late(r, U[1], v, r.dl - 1000, []), 'EARLY');
  const u = good(act(r, 0, { t: 'discard', p: 'z7_' }, 1000 + 8000 + 5000)); assert.equal(u.seats[0].rv, 15000, '超過 8 秒才扣備用時間'); assert.equal(u.ts, 14000 + 650); assert.equal(good(act(r, 0, { t: 'discard', p: 'z7_' }, 5000)).seats[0].rv, 20000);
  let t = good(R.late(r, U[0], v, r.dl, [])); assert.deepEqual(t.g.rivers[0].map((x) => x.p), ['z7'], '逾時打出剛摸的牌'); assert.equal(t.seats[0].rv, 0); assert.equal(t.seats[0].miss, 1); assert.equal(t.seats[0].ctl, 'h');
  t.g = { ...r.g, v: t.g.v }; t.dl = 99999; const q = good(R.late(t, U[1], t.g.v, 99999, [])); assert.equal(q.seats[0].ctl, 'b'); assert.equal(q.seats[0].why, 'slow'); q.g = { ...r.g, v: q.g.v }; bad(act(q, 0, { t: 'discard', p: 'z7_' }), 'TAKEN');
  const k = good(R.back(q, U[0], 200000)); assert.equal(k.seats[0].ctl, 'h'); assert.ok(k.dl > 200000, '拿回來時重新計時'); assert.equal(good(act(k, 0, { t: 'discard', p: 'z7_' }, 200001)).seats[0].miss, 0); ok('逾時：先用每步時間再扣備用；打剛摸的牌；連續兩次換電腦，按「我回來了」拿回');
}
{
  let g = deal({ h: ['m234567p234s2256', 'm19p159s19z12345'], d: ['s7'] }), r = table(g, 2); assert.equal(r.g.opt.tsumo, true); assert.equal(good(R.late(r, U[0], g.v, r.dl, [])).g.result.type, 'tsumo', '逾時能自摸就自摸');
  const w = table(g, 2); w.g = { ...w.g, riichi: [1, 0, 0, 0], opt: { discard: ['s7_'], riichi: [], tsumo: false, kan: [] } }; const d = R.duty(w, U[0], 1000, ON); assert.deepEqual([d.do, d.at], ['cut', w.ts]); ok('逾時能自摸就自摸；立直後沒有選擇時自動打出');
}
{
  let r = begin(3); const off = (u, t) => ({ ...ON, [u]: { on: false, t } }); r.dl = 60000; const p = off(U[2], 5000);
  let d = R.duty(r, U[0], 20000, p); assert.deepEqual([d.do, d.at], ['drop', 35000]); assert.equal(R.duty(r, U[1], 1000, p).at <= 36500, true); bad(R.drop(r, U[0], 34000, p), 'NOTHING');
  const x = good(R.drop(r, U[0], 35000, p)), s = x.seats[R.seatOf(x, U[2])]; assert.deepEqual([s.ctl, s.why, s.uid], ['b', 'off', U[2]]); const y = good(R.join(x, { rid: 'r1', uid: U[2], name: '小安', now: 40000 })); assert.equal(y.seats[R.seatOf(y, U[2])].ctl, 'h', '重新整理後加入同一間，回到原座位');
  const h = good(R.drop(r, U[1], 35000, off(U[0], 5000))); assert.equal(h.host, U[1], '房主斷線 30 秒換人'); assert.equal(h.seats[R.seatOf(h, U[0])].ctl, 'b'); assert.deepEqual(R.helpers(r, 6000, off(U[0], 5000), U[1])[0], U[1], '房主一斷線，備援的人不用多等');
  const l = good(R.leave(r, U[0], 6000)); assert.equal(l.host, U[1]); assert.equal(l.seats[R.seatOf(r, U[0])].ctl, 'b'); assert.ok(R.inRoom(l, U[0]), '離開的人仍可回來'); assert.equal(good(R.leave(good(R.leave(l, U[1], 7000)), U[2], 8000)), null, '真人都離開就收房');
  const all = Object.fromEntries(U.map((u) => [u, { on: false, t: 5000 }])); r.upd = 5000; bad(R.clean(r, 120000, all), 'NOTHING'); assert.equal(good(R.clean(r, 125000, all)), null, '全部離線 2 分鐘收房'); bad(R.clean(r, 125000, { ...all, [U[1]]: { on: true, t: 1 } }), 'NOTHING');
  const w = room(3); bad(R.clean(w, 60000, off(U[0], 1000)), 'NOTHING'); const c = good(R.clean(w, 91000, off(U[0], 1000))); assert.ok(!c.mem[U[0]]); assert.equal(c.host, U[1]); assert.equal(good(R.clean(w, 601000, ON)), null, '等待中 10 分鐘沒動靜清空');
  ok('斷線 30 秒換電腦、換房主；回來拿回原座位；離開仍可回來；全離線 2 分鐘或 10 分鐘沒動靜收房');
}

/* ───────── 模擬：多台裝置、假時鐘、斷線、逾時、離開、重送 ───────── */
const count = (h) => (h.split(',')[0].match(/\d/g) || []).length;
function leakCheck(r) {
  for (let k = 0; k < 4; k++) {
    const f = R.frame(r.g, k, false), v = C.viewOf(f, 0), real = C.viewOf(R.rotate(r.g, k), 0); assert.deepEqual(v, real, '遮住之後，本人看到的內容要和原本一樣'); assert.deepEqual(JSON.parse(JSON.stringify(C.viewOf(r.g, k).scores)), [0, 1, 2, 3].map((i) => v.scores[(i - k + 4) % 4]));
    const g = r.g, over = g.phase === 'end' || g.phase === 'over'; assert.equal(f.seed, 0); assert.ok(f.wall.every((p, i) => p === 'z1' || (i >= 126 && i < 126 + g.doraN))); assert.ok(!('walls' in f)); assert.equal(f.decl, null);
    for (let i = 1; i < 4; i++) { assert.match(f.hands[i].split(',')[0], /^(z1*)?$/); if (!over) assert.deepEqual(f.waits[i], []); assert.equal(f.tempFuriten[i], 0); }
    if (g.phase === 'call') { assert.deepEqual(f.pend.ans, {}); assert.ok(Object.keys(f.pend.opt).every((x) => x === '0')); }
    /* 把看不到的東西全部換掉，畫面資料必須一模一樣 */
    if (!over) { const me = k, x = { ...g, seed: [9, 9, 9, 9], wall: g.wall.map((p, i) => (i >= 126 && i < 126 + g.doraN ? p : 's9')), hands: g.hands.map((h, i) => (i === me ? h : h.replace(/^[^,]*/, (q) => 's' + '9'.repeat((q.match(/\d/g) || []).length)))), waits: g.waits.map((w, i) => (i === me ? w : ['s9'])), tempFuriten: g.tempFuriten.map((w, i) => (i === me ? w : 1 - w)) }; if (g.phase === 'act' && g.turn !== me) x.opt = null; if (g.phase === 'call') x.pend = { opt: g.pend.opt[me] ? { [me]: g.pend.opt[me] } : {}, ans: g.pend.ans[me] ? { [me]: g.pend.ans[me] } : {} }; assert.deepEqual(R.frame(x, k, false), f, '畫面資料漏出了看不到的東西'); }
  }
}
let veiled = 0;
/** 沒人能鳴的打牌：退回去的畫面要像「還有人在考慮」，和打牌前比只差那一張 */
function veilCheck(b, r) {
  const g = r.g, a = r.last.a; if (!R.passed(g, a)) return; veiled++;
  for (let k = 0; k < 4; k++) {
    const u = R.unsettle(g, { seat: k, temp: b.tempFuriten[k], rii: b.riichiFuriten[k] }), v = C.viewOf(R.frame(u, k, false), 0), p = C.viewOf(R.frame(b, k, false), 0), s = (a.seat - k + 4) % 4;
    assert.equal(v.phase, 'wait'); assert.equal(v.options, null); assert.equal(v.turn, s); assert.deepEqual(v.scores, p.scores); assert.equal(v.sticks, p.sticks); assert.equal(v.left, p.left, '剩幾張不能先少'); assert.deepEqual(v.riichi, p.riichi, '立直棒要等通過才放'); assert.equal(v.result, null);
    v.counts.forEach((x, i) => assert.equal(x, p.counts[i] - (i === s ? 1 : 0))); if (s) { assert.equal(v.hand, p.hand); assert.equal(v.furiten, p.furiten); }
  }
}
function match(no, seed) {
  let x = seed >>> 0; const rnd = () => { x = (x + 0x6d2b79f5) | 0; let t = Math.imul(x ^ (x >>> 15), 1 | x); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }, r32 = () => Math.floor(rnd() * 4294967296), four = () => [r32(), r32(), r32(), r32()];
  const k = 2 + (no % 3), len = ['one', 'east', 'south'][no % 7 === 6 ? 2 : no % 2], pres = {}, dev = U.slice(0, k).map((u) => ({ u, on: true, away: 0, lazy: rnd() < 0.15, plan: null })); let now = 10000, r = null, wild = no % 4 !== 0, st = { late: 0, drop: 0, back: 0, left: 0, stale: 0, steps: 0 };
  for (const d of dev) pres[d.u] = { on: true, t: now };
  r = room(k, { len, lv: 'easy', tm: ['slow', 'std', 'fast'][no % 3], aka: rnd() < .8, kuitan: rnd() < .8, bust: rnd() < .8, multi: rnd() < .8 }, now); r = good(R.start(r, U[0], { seed: four(), now, pres })); const seeds = new Set([JSON.stringify(r.g.seed)]);
  const put = (x, name) => { if (!x.ok) { assert.ok(['STALE', 'NOTHING', 'TAKEN', 'EARLY', 'ANSWERED', 'NO_OPTION', 'NOT_YOUR_TURN', 'HAND_OVER', 'OLD', 'CANNOT_RON', 'NO_GAME', 'GONE'].includes(x.code), name + ' ' + x.code); st.stale++; return false; } const b = r.g; if (x.room === null) { r = null; return true; } r = db(x.room); assert.ok(r, '寫回去的房間讀不回來'); if (r.g !== b && r.g && b && r.g.v !== b.v) { veilCheck(b, r); if (rnd() < 0.05) leakCheck(r); assert.equal(r.g.scores.reduce((p, q) => p + q, 0) + r.g.sticks * 1000, 100000); if (r.g.no !== b.no) { const s = JSON.stringify(r.g.seed); assert.ok(!seeds.has(s), '每一局都換種子'); seeds.add(s); } } return true; };
  while (r && r.st === 'play') {
    assert.ok(++st.steps < 60000, '卡住了 ' + JSON.stringify([r.g.v, r.g.phase, r.g.turn, r.ts, r.dl, now, pres, r.seats]));
    if (wild && rnd() < 0.004) { const d = dev[Math.floor(rnd() * k)]; if (d.on) { d.on = false; d.away = now + 1000 + rnd() * 70000; pres[d.u] = { on: false, t: now }; if (rnd() < 0.2) { put(R.leave(r, d.u, now), 'leave'); st.left++; } if (!r) break; } }
    for (const d of dev) if (!d.on && now >= d.away) { d.on = true; pres[d.u] = { on: true, t: now }; d.plan = null; const s = r.seats[R.seatOf(r, d.u)]; if (s && s.ctl === 'b') { put(R.back(r, d.u, now), 'back'); st.back++; } }
    /* 每台裝置：自己的決定（隨機想一下，懶人常常不理），以及 duty 指派的工作 */
    let next = now + 200;
    for (const d of dev) {
      if (!d.on || !r || r.st !== 'play') continue; const i = R.seatOf(r, d.u), s = r.seats[i], g = r.g;
      if (g.phase === 'end') { if (!s.nx && rnd() < 0.3) put(R.act(r, d.u, { v: g.v, t: 'next' }, now, four()), 'next'); if (!r || r.st !== 'play' || r.g !== g) continue; }
      else if (s.ctl === 'h' && C.optionsOf(g, i) && !R.forced(g)) {
        if (!d.plan || d.plan.v !== g.v) d.plan = { v: g.v, at: now + (d.lazy || (wild && rnd() < 0.02) ? 90000 : rnd() * 9000) };
        if (now >= d.plan.at) { const a = AI.decide(C.viewOf(R.frame(g, i, false), 0), rnd() < .5 ? 'easy' : 'mid'); d.plan = null; delete a.seat; put(R.act(r, d.u, { ...a, v: g.v }, now), 'act'); if (rnd() < 0.05 && r) put(R.act(r, d.u, { ...a, v: g.v }, now), 'again'); continue; }
      } else if (s.ctl === 'b' && s.why === 'slow' && rnd() < 0.05) { put(R.back(r, d.u, now), 'back'); st.back++; continue; }
      const j = R.duty(r, d.u, now, pres); if (!j) continue; if (j.at > now) { next = Math.min(next, Math.max(now + 1, j.at)); continue; }
      if (j.do === 'bots') put(R.bots(r, d.u, g.v, j.seats.map((q) => AI.decide(C.viewOf(g, q), 'easy')), now), 'bots');
      else if (j.do === 'late') { put(R.late(r, d.u, g.v, now, four()), 'late'); st.late++; } else if (j.do === 'cut') put(R.act(r, d.u, { v: g.v, ...C.autoAction(g, i) }, now), 'cut'); else if (j.do === 'drop') { put(R.drop(r, d.u, now, pres), 'drop'); st.drop++; }
    }
    if (r && dev.every((d) => !d.on)) { const z = R.clean(r, now, pres); if (z.ok) r = z.room; }
    now = next;
  }
  if (!r) return { ...st, closed: 1 };
  assert.equal(r.g.phase, 'over'); assert.equal(r.g.final.scores.reduce((a, b) => a + b, 0), 100000); assert.ok(Math.abs(r.g.final.points.reduce((a, b) => a + b, 0)) < 1e-6); leakCheck(r); const w = good(R.again(r, R.members(r).find((u) => !r.mem[u].out), now)); assert.equal(w.st, 'wait'); assert.ok(!w.g && !w.seats && R.members(w).every((u) => !w.mem[u].rd)); return st;
}
{
  const N = +process.argv[2] || 40, seed = +process.argv[3] || 1, sum = { closed: 0 }; for (let i = 0; i < N; i++) { const s = match(i + seed - 1, (i + seed) * 7919); for (const k of Object.keys(s)) sum[k] = (sum[k] || 0) + s[k]; }
  assert.ok(veiled > N * 20); if (N >= 40) assert.ok(sum.late && sum.drop && sum.back && sum.left && sum.closed < N / 2, JSON.stringify(sum)); ok(`模擬 ${N} 場都走得完（中途真人全走而收房 ${sum.closed} 場）：逾時 ${sum.late}、斷線接管 ${sum.drop}、拿回座位 ${sum.back}、離開 ${sum.left}、過期或重送被擋 ${sum.stale}；點數合計都正確、畫面沒有外洩`);
}
console.log(`Riichi room checks passed (${n})`);
