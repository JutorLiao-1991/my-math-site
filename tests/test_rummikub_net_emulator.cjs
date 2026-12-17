/* 鳩特拉密連線版：對「本機 Firebase 即時資料庫模擬器」跑真正的連線層（多個獨立連線同時操作）。
   不會連到正式資料庫。需要：
     1. 模擬器：java -jar firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
        並把 firebase/rummikub.database.rules.json 載入（本檔會自動 PUT 到模擬器）
     2. npm 的 firebase@10（NODE_PATH 指到它的 node_modules）
   執行：RK_EMULATOR=127.0.0.1:9000 NODE_PATH=…/node_modules node tests/test_rummikub_net_emulator.cjs */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { initializeApp } = require('firebase/app');
const fb = require('firebase/database');
const O = require('../games/rummikub_online_core.js');
const { RummikubNetFactory } = require('../games/rummikub_net.js');

const EMU = process.env.RK_EMULATOR || '127.0.0.1:9000', [HOST, PORT] = EMU.split(':');
const NS = 'demo-rk-default-rtdb';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let skew = 0;                                                     /* 假時鐘：用來快轉 30 秒 */
const clock = () => Date.now() + skew;
let tests = 0;
async function test(name, fn) { await fn(); tests++; console.log('ok ' + name); }
async function until(fn, ms = 5000, what = 'condition') { const t0 = Date.now(); for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout waiting for ' + what); await sleep(30); } }

function client(tag) {
  const app = initializeApp({ apiKey: 'demo', projectId: 'demo-rk', databaseURL: `https://${NS}.firebaseio.com` }, 'rk-' + tag + '-' + Math.random());
  const db = fb.getDatabase(app);
  fb.connectDatabaseEmulator(db, HOST, +PORT);
  const net = RummikubNetFactory(fb, db, { clock, season: (b) => 'rk_rank/' + b });
  const c = { tag, db, net, uid: 'u' + tag + Math.random().toString(36).slice(2, 12), room: null, pres: {} };
  net.use(); net.watchClock();
  return c;
}
const watch = (c, code) => { c.net.watchRoom(code, (r) => { c.room = r; }); c.net.watchPres(code, (p) => { c.pres = p; }); c.net.presence(code, c.uid); };

(async () => {
  const rules = fs.readFileSync(path.join(__dirname, '../firebase/rummikub.database.rules.json'), 'utf8');
  const put = await fetch(`http://${EMU}/.settings/rules.json?ns=${NS}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: rules });
  assert.equal(put.status, 200, 'load rules into emulator');
  await fetch(`http://${EMU}/.json?ns=${NS}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });

  const A = client('a'), B = client('b'), C = client('c');
  let code;

  await test('建房、代碼加入、錯誤代碼／格式錯誤', async () => {
    const r = await A.net.create(A.uid, '阿房', { ice: 30, tl: 30, fill: true, bots: 1, bl: 'easy' });
    assert.equal(r.ok, true, JSON.stringify(r)); code = r.code; assert.ok(O.isCode(code));
    watch(A, code);
    const bad = await B.net.join('XYZ', B.uid, '小B'); assert.equal(bad.code, 'BAD_CODE');
    let other = O.makeCode(); while (other === code) other = O.makeCode();
    const nf = await B.net.join(other, B.uid, '小B'); assert.equal(nf.code, 'NOT_FOUND', JSON.stringify(nf));
    const j = await B.net.join(code.toLowerCase().split('').join(' '), B.uid, '小B'); assert.equal(j.ok, true, JSON.stringify(j));
    watch(B, code);
    const j2 = await C.net.join(code, C.uid, '小C'); assert.equal(j2.ok, true);
    watch(C, code);
    await until(() => A.room && O.members(A.room).length === 3 && B.room && C.room && Object.keys(A.pres).length === 3, 5000, 'all members');
  });

  await test('房主設定同步給所有人；非房主改不了', async () => {
    const no = await B.net.setCfg(code, B.uid, { ice: 0 }); assert.equal(no.code, 'NOT_HOST');
    const yes = await A.net.setCfg(code, A.uid, { ice: 0, tl: 30 }); assert.equal(yes.ok, true);
    await until(() => B.room.cfg.ice === 0 && C.room.cfg.ice === 0 && C.room.cfg.tl === 30, 5000, 'cfg sync');
  });

  await test('有人離開大廳後開局：真人 2 ＋ 電腦 1，三台看到同一份牌局', async () => {
    const lv = await C.net.leave(code, C.uid); assert.equal(lv.ok, true);
    await C.net.unpresence(code, C.uid); C.net.unwatch();
    await until(() => A.room && O.members(A.room).length === 2, 5000, 'C left');
    const no = await B.net.start(code, B.uid); assert.equal(no.code, 'NOT_HOST');
    const st = await A.net.start(code, A.uid); assert.equal(st.ok, true, JSON.stringify(st));
    await until(() => A.room.g && B.room.g && A.room.g.v === B.room.g.v, 5000, 'game sync');
    assert.equal(A.room.g.seats.length, 3); assert.equal(A.room.g.seats[2].k, 'b');
    assert.deepEqual(A.room.g.hands, B.room.g.hands);
    const late = await C.net.join(code, C.uid, '小C'); assert.equal(late.code, 'STARTED');
  });

  const turnUid = () => { const g = A.room.g, s = g.seats[g.turn]; return s.k === 'b' || s.ctl === 'b' ? 'bot' : s.uid; };
  const cl = (uid) => (uid === A.uid ? A : B);
  async function step() {                                          /* 推進一手：真人抽牌、電腦由房主出 */
    const g = A.room.g, v = g.v, who = turnUid();
    let r;
    if (who === 'bot') { const s = g.turn; const mv = require('../games/rummikub_core.js').aiChooseMove({ table: g.table, hand: g.hands[s], iceBroken: g.ice[s], iceBreakPoints: g.iceBreakPoints }, 'easy'); r = await A.net.act(code, A.uid, { t: 'bot', v, mv }); }
    else r = await cl(who).net.act(code, who, { t: 'draw', v });
    assert.equal(r.ok, true, JSON.stringify(r));
    await until(() => A.room.g.v > v && B.room.g.v > v, 5000, 'step sync');
  }

  await test('回合驗證：不是你的回合被拒；同一版本兩台同時送「逾時」只會成功一次', async () => {
    while (turnUid() !== B.uid) await step();
    const g = A.room.g;
    const wrong = await A.net.act(code, A.uid, { t: 'draw', v: g.v }); assert.equal(wrong.code, 'NOT_YOUR_TURN');
    const early = await A.net.act(code, A.uid, { t: 'timeout', v: g.v }); assert.equal(early.code, 'NOT_YET');
    skew += 31000;
    const [x, y] = await Promise.all([A.net.act(code, A.uid, { t: 'timeout', v: g.v }), B.net.act(code, B.uid, { t: 'timeout', v: g.v })]);
    assert.equal([x, y].filter((r) => r.ok).length, 1, JSON.stringify([x.code, y.code]));
    assert.equal([x, y].find((r) => !r.ok).code, 'STALE');
    await until(() => A.room.g.v === g.v + 1 && B.room.g.v === g.v + 1, 5000, 'timeout sync');
    assert.equal(A.room.g.last.a, 'timeout');
    assert.equal(A.room.g.hands[g.turn].length, g.hands[g.turn].length + 1);
  });

  await test('斷線：伺服器自動標離線；30 秒內可重連；滿 30 秒房主選「電腦接管」，回來可收回', async () => {
    skew = 0;                                                     /* 斷線時間是伺服器時間，假時鐘先歸零 */
    fb.goOffline(B.db);
    await until(() => A.pres[B.uid] && A.pres[B.uid].on === false, 8000, 'B offline seen by A');
    const seat = O.seatOf(A.room.g, B.uid);
    let info = O.dropInfo(A.room.g, A.pres, A.net.now());
    assert.equal(info[0].seat, seat); assert.equal(info[0].ask, false);
    const tooEarly = await A.net.act(code, A.uid, { t: 'decide', seat, choice: 'bot' }); assert.equal(tooEarly.code, 'NOT_OFFLINE');
    fb.goOnline(B.db);                                            /* 30 秒內回來 */
    await until(() => A.pres[B.uid] && A.pres[B.uid].on === true, 8000, 'B back');
    assert.equal(O.dropInfo(A.room.g, A.pres, A.net.now()).length, 0);
    fb.goOffline(B.db);
    await until(() => A.pres[B.uid] && A.pres[B.uid].on === false, 8000, 'B offline again');
    skew += 31000;
    info = O.dropInfo(A.room.g, A.pres, A.net.now());
    assert.equal(info[0].ask, true);
    assert.equal(A.room.g.seats[seat].ctl, 'h');                   /* 沒有人自動處理 */
    const d = await A.net.act(code, A.uid, { t: 'decide', seat, choice: 'bot' }); assert.equal(d.ok, true, JSON.stringify(d));
    await until(() => A.room.g.seats[seat].ctl === 'b', 5000, 'takeover');
    fb.goOnline(B.db);
    await until(() => B.room && B.room.g.seats[seat].ctl === 'b' && A.pres[B.uid].on === true, 8000, 'B sees takeover');
    const rc = await B.net.act(code, B.uid, { t: 'reclaim' }); assert.equal(rc.ok, true);
    await until(() => A.room.g.seats[seat].ctl === 'h', 5000, 'reclaimed');
  });

  await test('房主結束對局 → 回房間；排行榜寫入、同局不重複、規則擋掉亂寫', async () => {
    const ab = await A.net.act(code, A.uid, { t: 'abort' }); assert.equal(ab.ok, true);
    await until(() => B.room.g && B.room.g.status === 'finished', 5000, 'abort sync');
    assert.deepEqual(O.rankRows(B.room.g), []);
    const nx = await A.net.act(code, A.uid, { t: 'next' }); assert.equal(nx.ok, true);
    await until(() => B.room.st === 'lobby', 5000, 'back to lobby');
    /* 以一局已結束的牌局測排行榜寫入 */
    const g = { gid: 1, seed: 99, status: 'finished', winner: 0, res: { why: 'win', deltas: [30, -30] }, seats: [{ k: 'h', uid: A.uid, n: '阿房' }, { k: 'h', uid: B.uid, n: '小B' }] };
    const d1 = await A.net.record(code, g), d2 = await B.net.record(code, g);
    assert.equal(d1.length, 2); assert.equal(d2.length, 0);
    const top = await C.net.top();
    assert.deepEqual(top.map((x) => [x.id, x.w, x.g, x.p]), [[A.uid, 1, 1, 30], [B.uid, 0, 1, -30]]);
    const hack = await fetch(`http://${EMU}/rk_rank/online/${B.uid}.json?ns=${NS}`, { method: 'PUT', body: JSON.stringify({ n: 'x', w: 99, g: 99, p: 99999, t: 1 }) });
    assert.equal(hack.status, 401);                                /* 一次加 99 勝：規則拒絕 */
    const junk = await fetch(`http://${EMU}/rk_rooms/${code}/st.json?ns=${NS}`, { method: 'PUT', body: '"hacked"' });
    assert.equal(junk.status, 401);
  });

  for (const c of [A, B, C]) { c.net.unwatch(); fb.goOffline(c.db); }
  console.log(`Rummikub net emulator checks passed (${tests} tests)`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
