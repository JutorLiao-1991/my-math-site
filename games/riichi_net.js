/* 鳩特立直麻將線上對戰：Firebase 即時資料庫連線層。沿用站上共用的 element-uno 資料庫，規則見 firebase/riichi_online.database.rules.json。
   - 房間 mj_rooms/{r1～r3}：一間一份資料，所有變動都走交易，內容由 riichi_room.js 的純函式決定。
   - 在線狀態 mj_pres/{房間}/{代號}＝{on, t}：斷線由 Firebase 自動標記。
   交易有三個要照顧的狀況（在模擬器上實際遇過）：
     1. 同一台裝置的交易要排隊，一次只送一個，不然後一個會先拿到本機的舊牌局。
     2. 本機的資料可能比別台舊（例如牌局比畫面還舊、還沒收到別人按準備）：不能直接判定失敗，要原樣寫回，讓伺服器核對後用最新的重跑。
     3. 送到一半斷線會丟出錯誤：重連後再送一次。動作都帶版本號，已經生效的會變成 STALE，不會打兩次。
   流量：看大廳時只讀名單與設定，不讀牌局；進房之後只讀自己的房間。
   只定義工廠 RiichiNet(fb, db, {clock})；fb 是 firebase-database 的函式集合，Node 測試傳入 npm 版，對模擬器跑同一份程式。 */
(function (root) {
  'use strict';
  const R = root.RiichiRoom || (typeof require === 'function' ? require('./riichi_room.js') : null);
  const REST = ['id', 'ver', 'host', 'cfg', 'mem', 'seats'];   /* 大廳要看的其他欄位；沒有牌局 */
  const wait = (ms) => new Promise((ok) => setTimeout(ok, ms)), RETRY = 4, SURE = ['STALE', 'NOTHING', 'EARLY'];   /* SURE：看本機資料就確定不用送 */

  function RiichiNet(fb, db, opt = {}) {
    const { ref, set, onValue, onDisconnect, runTransaction, serverTimestamp, goOnline, goOffline } = fb, clock = opt.clock || (() => Date.now());
    const P = (rid, uid) => ref(db, `mj_pres/${rid}/${uid}`);
    let offset = 0, conn = false, queue = Promise.resolve(), pres = {}, mine = null, subs = [], conns = [];
    const now = () => clock() + offset, on = (path, f, err) => { const off = onValue(ref(db, path), (s) => f(s.val()), err || (() => {})); subs.push(off); return off; };
    const errOf = (e) => (/permission/i.test(String((e && e.message) || e)) ? { ok: false, code: 'PERMISSION', msg: '線上對戰還沒開通（資料庫規則還沒發布）。' } : { ok: false, code: 'NETWORK', msg: '連線不穩，請稍後再試。' });
    async function online(ms) { for (let t = 0; !conn && t < ms; t += 100) await wait(100); return conn; }

    /** 排進這台裝置的隊伍，對房間跑一個純函式 fn(room) → {ok, room} | {ok:false, code} */
    const tx = (rid, fn) => (queue = queue.then(() => run(rid, fn), () => run(rid, fn)));
    async function run(rid, fn) {
      let out = null;
      for (let k = 0; k < RETRY; k++) {
        out = null;
        try {
          await runTransaction(ref(db, 'mj_rooms/' + rid), (cur) => {
            out = fn(R.fromDb(cur));
            if (out.ok) return out.room ? R.toDb(out.room) : null;
            return SURE.includes(out.code) ? undefined : cur;             /* 不能做，也許只是本機還沒更新：原樣寫回，伺服器有更新的資料就會重跑 */
          }, { applyLocally: false });
        } catch (e) { out = errOf(e); if (out.code === 'PERMISSION') return out; if (!await online(20000)) return out; continue; }
        if (!out || out.code !== 'OLD') break; await wait(120);
      }
      return out || errOf('');
    }
    const act = (f) => (rid, ...a) => (R.isRoom(rid) ? tx(rid, (room) => f(room, ...a)) : Promise.resolve({ ok: false, code: 'BAD_ROOM', msg: R.ERR.BAD_ROOM }));

    const api = {
      now, get conn() { return conn; }, get offset() { return offset; }, get pres() { return pres; },
      /** 開始連線（免費方案同時只有 100 條，不用時就斷開） */
      open(cb) {
        goOnline(db); conns.push(onValue(ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; }), onValue(ref(db, '.info/connected'), (s) => { conn = s.val() === true; if (conn && mine) mark(mine.rid, mine.uid); cb(conn); }));
      },
      close() { api.unwatch(); conns.forEach((f) => f()); conns = []; mine = null; conn = false; goOffline(db); },
      /** 斷線越久，Firebase 自己重試的間隔越長（可以到幾分鐘）；叫一次就立刻重試 */
      nudge() { if (!conn) { goOffline(db); goOnline(db); } },
      unwatch() { subs.forEach((f) => f()); subs = []; pres = {}; },

      join: (rid, uid, name) => (R.isRoom(rid) ? tx(rid, (room) => R.join(room, { rid, uid, name, now: now() })) : act()(rid)), leave: act((room, uid) => R.leave(room, uid, now())),
      ready: act((room, uid, v) => R.ready(room, uid, v, now())), setCfg: act((room, uid, patch) => R.setCfg(room, uid, patch, now())), kick: act((room, uid, who) => R.kick(room, uid, who, now())),
      start: act((room, uid, seed) => R.start(room, uid, { seed, now: now(), pres })), again: act((room, uid) => R.again(room, uid, now())), back: act((room, uid) => R.back(room, uid, now())),
      act: act((room, uid, a, seed) => R.act(room, uid, a, now(), seed)), bots: act((room, uid, v, list) => R.bots(room, uid, v, list, now())), late: act((room, uid, v, seed) => R.late(room, uid, v, now(), seed)),
      drop: act((room, uid, all = pres) => R.drop(room, uid, now(), all)),
      /** 清理一間房，順便刪掉已經不在房裡的離線紀錄 */
      async clean(rid, all = pres) {
        const r = await tx(rid, (room) => R.clean(room, now(), all)), keep = r.ok && r.room ? r.room.mem : r.ok ? {} : null; if (keep) for (const u of Object.keys(all)) if (!keep[u] && all[u].on === false) await set(P(rid, u), null).catch(() => {}); return r;
      },

      /** 大廳：三間房的名單、設定、第幾局（不含牌局），以及誰在線。
          房間每打一張牌都會整份更新，聽著的欄位就算沒變也會重送；所以對局中的房間只聽狀態與第幾局，其他欄位變了才讀一次 */
      watchLobby(cb) {
        api.unwatch(); const all = {}, my = subs; let t = 0, bad = null, p = null;
        const push = () => { if (p === null || R.ROOMS.some(({ id }) => !all[id].done) || my !== subs) return; clearTimeout(t); t = setTimeout(() => cb(Object.fromEntries(R.ROOMS.map(({ id }) => { const x = all[id].v; return [id, x.st && x.id && x.mem ? { ...x, cfg: R.cleanCfg(x.cfg), host: x.mem[x.host] ? x.host : R.members(x)[0] } : null]; })), p), 40); };
        const fail = (e) => { if (!bad) { bad = errOf(e); cb(null, {}, bad); } };
        for (const { id } of R.ROOMS) {
          const o = all[id] = { v: {}, live: [], sig: null }, sub = (k, f, once) => onValue(ref(db, `mj_rooms/${id}/${k}`), (s) => f(s.val()), fail, ...(once ? [{ onlyOnce: true }] : [])), put = (k, v) => { if (v === null) delete o.v[k]; else o.v[k] = v; };
          const more = () => {                                           /* 狀態或局數變了：等待中持續聽，對局中讀一次就好 */
            const sig = o.v.st + '/' + o.v.rnd, play = o.v.st === 'play'; if (sig === o.sig || o.first < 2) return; o.sig = sig; o.live.forEach((f) => f()); o.live = []; let left = REST.length;
            const got = {}; for (const k of REST) { const off = sub(k, (v) => { put(k, v); if (!got[k]) { got[k] = 1; left--; } if (!left) { o.done = true; push(); } }, play); if (!play) o.live.push(off); }
          };
          o.first = 0; for (const k of ['st', 'rnd']) { let seen = false; my.push(sub(k, (v) => { put(k, v); if (!seen) { seen = true; o.first++; } more(); })); } my.push(() => o.live.forEach((f) => f()));
        }
        on('mj_pres', (v) => { p = v || {}; push(); }, fail); my.push(() => clearTimeout(t));
      },
      /** 進房：只看自己的房間。cb(room)；null＝房間清空了 */
      watchRoom(rid, cb, onPres) { api.unwatch(); on('mj_rooms/' + rid, (v) => cb(R.fromDb(v)), (e) => cb(null, errOf(e))); on('mj_pres/' + rid, (v) => { pres = v || {}; if (mine && conn && pres[mine.uid] && pres[mine.uid].on === false) mark(mine.rid, mine.uid); if (onPres) onPres(pres); }); },
      /** 在線狀態：連上就標記，斷線由伺服器標記 */
      enter(rid, uid) { mine = { rid, uid }; if (conn) mark(rid, uid); },
      /** 不再標記在線。gone＝離開房間，連紀錄一起刪；否則標成離線 */
      async exit(gone) { const m = mine; mine = null; if (!m || !conn) return; try { await onDisconnect(P(m.rid, m.uid)).cancel(); await set(P(m.rid, m.uid), gone ? null : { on: false, t: serverTimestamp() }); } catch (_) { /* 已經斷線 */ } },
    };
    function mark(rid, uid) { onDisconnect(P(rid, uid)).set({ on: false, t: serverTimestamp() }).catch(() => {}); set(P(rid, uid), { on: true, t: serverTimestamp() }).catch(() => {}); }
    return api;
  }
  const seed4 = () => { const s = new Uint32Array(4); root.crypto.getRandomValues(s); return [...s]; };
  /** 這台裝置該送的工作：電腦座位、立直後自動打牌、時間到、斷線接管、清理。每隔一下子叫一次 tick(房間)。
      decide(牌局視角, 難度) → 動作（可以是 Promise）；done(結果) 在每次送完後呼叫 */
  function RiichiDuty(net, rid, uid, { decide, done = () => {} }) {
    let last = '', at = -1e9, busy = false;
    return async function tick(room) {
      if (busy || !net.conn || !room) return; const now = net.now(), j = R.duty(room, uid, now, net.pres); if (!j || j.at > now) return;
      const g = room.g, key = [j.do, g && g.v, j.seats].join(); if (key === last && now - at < 2500) return; last = key; at = now; busy = true;
      try {
        let r;
        if (j.do === 'bots') { const list = await Promise.all(j.seats.map((s) => decide(R.viewFor(g, s), room.cfg.lv))); r = await net.bots(rid, uid, g.v, list.map((a, i) => ({ ...(a || { t: 'none' }), seat: j.seats[i] }))); }
        else if (j.do === 'cut') r = await net.act(rid, uid, { v: g.v, ...R.autoOf(g, R.seatOf(room, uid)) });
        else if (j.do === 'late') r = await net.late(rid, uid, g.v, seed4()); else if (j.do === 'drop') r = await net.drop(rid, uid); else r = await net.clean(rid);
        done(r, j.do);
      } finally { busy = false; }
    };
  }
  if (typeof module === 'object' && module.exports) module.exports = { RiichiNet, RiichiDuty, seed4 }; else Object.assign(root, { RiichiNet, RiichiDuty, riichiSeed: seed4 });
})(typeof window !== 'undefined' ? window : globalThis);
