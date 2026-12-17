/* 鳩特拉密連線版：Firebase 即時資料庫連線層（沿用元素 JUNO／花牌／五子棋同一個 element-uno 資料庫，不需 Cloud Functions）。
   - 房間：rk_rooms/房號（整個房間一個節點，所有變動都走 transaction ＋ rummikub_online_core.js 的純函式驗證）
   - 在線狀態：rk_pres/房號/uid = {on, t}（onDisconnect 自動標成離線並記下伺服器時間，用來算「保留座位 30 秒」）
   - 排行榜：JutorSeason 季度路徑下的 rk_rank/online/uid = {n, w, g, p, t, lk}
   這支檔案只定義工廠 RummikubNetFactory(fb, db)；fb 是 firebase-database 的函式集合，瀏覽器由 rummikub.html 的 module 注入，
   Node 測試則傳入 npm 版 firebase，直接對 Firebase 模擬器跑同一份程式。 */
(function (root) {
  'use strict';
  const O = root.RummikubOnline || (typeof require === 'function' ? require('./rummikub_online_core.js') : null);

  function RummikubNetFactory(fb, db, opt = {}) {
    const { ref, get, set, query, orderByChild, limitToLast, onValue, onDisconnect, runTransaction, serverTimestamp, goOnline, goOffline } = fb;
    const season = opt.season || (root.JutorSeason ? (b) => root.JutorSeason.path('rk_rank', b) : (b) => 'rk_rank/' + b);
    const R = (code) => ref(db, 'rk_rooms/' + code), P = (code, uid) => ref(db, `rk_pres/${code}/${uid}`);
    const RK = (uid) => ref(db, season('online') + '/' + uid);
    let offset = 0, users = 0, offT = 0;
    const subs = {};
    const clock = opt.clock || (() => Date.now());               /* 測試可注入時鐘 */
    const now = () => clock() + offset;

    /* 只在需要時連線（免費方案同時連線數有限）：進入連線模式 use()，離開 release() */
    const use = () => { users++; clearTimeout(offT); if (goOnline) goOnline(db); };
    const release = () => { users = Math.max(0, users - 1); clearTimeout(offT); if (!users && goOffline) offT = setTimeout(() => { if (!users) goOffline(db); }, 1500); };
    const once = async (f) => { use(); try { return await f(); } finally { release(); } };

    /**
     * 在房間節點上跑一個純函式動作。fn(room) → {ok, room} | {ok:false, code}
     * 本機快取是 null 時寫回 null：若伺服器其實有資料，Firebase 會用伺服器資料重跑，不會誤判「找不到房間」。
     */
    async function txRoom(code, fn) {
      let out = null;
      try {
        await runTransaction(R(code), (cur) => {
          const room = O.normRoom(cur);
          if (cur !== null && !room) { out = { ok: false, code: 'NOT_FOUND', msg: O.ERR.NOT_FOUND }; return; }
          const r = fn(room);
          out = r;
          if (!r.ok) return cur === null ? null : undefined;
          return r.room ? O.toDb(r.room) : null;
        }, { applyLocally: false });
      } catch (e) {
        return netErr(e);
      }
      return out || { ok: false, code: 'NETWORK', msg: '連線失敗，請稍後再試。' };
    }

    let presSnap = {};
    /* 資料庫規則尚未開放 rk_ 路徑時會是 permission_denied：明確告知，不要只說連線失敗 */
    function netErr(e) {
      const m = String(e && e.message || e);
      return /permission/i.test(m) ? { ok: false, code: 'PERMISSION', msg: '線上對決尚未開通（資料庫權限未設定）。', err: m } : { ok: false, code: 'NETWORK', msg: '連線失敗，請稍後再試。', err: m };
    }
    const api = {
      now, use, release,
      get offset() { return offset; },
      watchClock() {
        subs.clock && subs.clock();
        subs.clock = onValue(ref(db, '.info/serverTimeOffset'), (s) => { offset = s.val() || 0; });
      },
      watchConn(cb) { subs.conn && subs.conn(); subs.conn = onValue(ref(db, '.info/connected'), (s) => cb(s.val() === true)); },

      async create(uid, name, cfg, rng = Math.random) {
        for (let i = 0; i < 8; i++) {
          const code = O.makeCode(rng);
          let made = null;
          try {
            await runTransaction(R(code), (cur) => {
              if (cur !== null) { made = null; return; }                 /* 房號撞到了：放棄，換一組 */
              const r = O.createRoom({ code, uid, name, now: now(), cfg });
              made = r.ok ? r.room : null;
              return made ? O.toDb(made) : undefined;
            }, { applyLocally: false });
          } catch (e) { return netErr(e); }
          if (made) return { ok: true, code, room: made };
        }
        return { ok: false, code: 'NETWORK', msg: '暫時無法建立房間，請再試一次。' };
      },
      async join(code, uid, name) {
        code = O.normCode(code);
        if (!O.isCode(code)) return { ok: false, code: 'BAD_CODE', msg: O.ERR.BAD_CODE };
        const r = await txRoom(code, (room) => O.joinRoom(room, { uid, name, now: now() }));
        return r.ok ? { ...r, code } : r;
      },
      leave: (code, uid) => txRoom(code, (room) => O.leaveRoom(room, uid, now())),
      setCfg: (code, uid, patch) => txRoom(code, (room) => O.setCfg(room, uid, patch, now())),
      kick: (code, uid, target) => txRoom(code, (room) => O.kick(room, uid, target, now())),
      start: (code, uid) => txRoom(code, (room) => O.startGame(room, uid, { seed: (Math.random() * 2 ** 31) >>> 0, now: now(), pres: presSnap })),
      act: (code, uid, a) => txRoom(code, (room) => O.act(room, uid, a, now(), presSnap)),

      watchRoom(code, cb) {
        subs.room && subs.room();
        subs.room = onValue(R(code), (s) => cb(O.normRoom(s.val()), s.val() === null), (e) => cb(null, false, e));
      },
      watchPres(code, cb) {
        subs.pres && subs.pres();
        subs.pres = onValue(ref(db, 'rk_pres/' + code), (s) => { presSnap = s.val() || {}; cb(presSnap); }, () => {});
      },
      /* 在線：連上時標 on；斷線（關分頁、網路斷）由伺服器自動寫 on:false 與斷線時間 */
      presence(code, uid) {
        subs.me && subs.me();
        subs.me = onValue(ref(db, '.info/connected'), (s) => {
          if (s.val() !== true) return;
          onDisconnect(P(code, uid)).set({ on: false, t: serverTimestamp() }).catch(() => {});
          set(P(code, uid), { on: true, t: serverTimestamp() }).catch(() => {});
        });
      },
      async unpresence(code, uid) {
        if (subs.me) { subs.me(); delete subs.me; }
        try { await onDisconnect(P(code, uid)).cancel(); await set(P(code, uid), { on: false, t: serverTimestamp() }); } catch (_) { /* 已斷線就算了 */ }
      },
      unwatch() { for (const k of Object.keys(subs)) { if (k === 'clock') continue; try { subs[k](); } catch (_) { /* */ } delete subs[k]; } presSnap = {}; },

      /* ───────── 排行榜 ───────── */
      top: (limit = 50) => once(async () => {
        let snap;
        try { snap = await get(query(ref(db, season('online')), orderByChild('p'), limitToLast(limit))); } catch (e) {
          if (!/index/i.test(String(e && e.message))) throw e;
          snap = await get(ref(db, season('online')));                    /* 尚未設索引時整包讀 */
        }
        const list = [];
        snap.forEach((c) => { const v = c.val(); if (v && (!root.JutorSeason || root.JutorSeason.inSeason(v))) list.push({ id: c.key, ...v }); });
        return O.sortRank(list).slice(0, limit);
      }),
      /** 對局結束記錄成績；同一局重複呼叫不會重複計（applyRank 以對局 key 去重），房內每台裝置都可以放心呼叫 */
      async record(code, g) {
        const rows = O.rankRows(g), key = O.rankKey(code, g.gid, g.seed), done = [];
        for (const x of rows) {
          try {
            const r = await runTransaction(RK(x.uid), (cur) => { const v = O.applyRank(cur, { ...x, key, now: now() }); return v === null ? undefined : v; });
            if (r.committed) done.push(x.uid);
          } catch (_) { /* 權限或網路問題：下次有人進來時再補 */ }
        }
        return done;
      },
    };
    return api;
  }

  if (typeof module === 'object' && module.exports) module.exports = { RummikubNetFactory };
  else root.RummikubNetFactory = RummikubNetFactory;
})(typeof window !== 'undefined' ? window : globalThis);
