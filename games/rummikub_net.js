/* 鳩特拉密連線版：Firebase 即時資料庫連線層（沿用元素 JUNO／花牌／五子棋同一個 element-uno 資料庫，不需 Cloud Functions）。
   - 房間：rk_rooms/r1～r3（固定三間房，比照五子棋／花牌；整個房間一個節點，所有變動都走 transaction ＋ rummikub_online_core.js 的純函式驗證）
   - 在線狀態：rk_pres/房間/uid = {on, t}（onDisconnect 自動標成離線並記下伺服器時間，用來算「保留座位 30 秒」）
   - 排行榜：JutorSeason 季度路徑下的 rk_rank/online/uid = {n, w, g, p, t, lk}
   這支檔案只定義工廠 RummikubNetFactory(fb, db)；fb 是 firebase-database 的函式集合，瀏覽器由 rummikub.html 的 module 注入，
   Node 測試則傳入 npm 版 firebase，直接對 Firebase 模擬器跑同一份程式。 */
(function (root) {
  'use strict';
  const O = root.RummikubOnline || (typeof require === 'function' ? require('./rummikub_online_core.js') : null);

  function RummikubNetFactory(fb, db, opt = {}) {
    const { ref, get, set, query, orderByChild, limitToLast, onValue, onDisconnect, runTransaction, serverTimestamp, goOnline, goOffline } = fb;
    const S = root.JutorSeason || null;
    /* 季度路徑（比照站上其他遊戲，用 season.js）：2026Q4 是 rk_rank/online，之後是 ss/{季別}/rk_rank/online。k 省略＝本季 */
    const season = opt.season || (S ? (b, k) => S.path('rk_rank', b, k) : (b) => 'rk_rank/' + b);
    /* 一局算哪一季：看「對局結束時間」（伺服器時間），不看各裝置寫入的時間，跨季那一刻也只會記進同一季 */
    const seasonOf = opt.seasonOf || (S ? (ms) => { const k = S.keyOf(ms); return k < S.FIRST ? S.FIRST : k; } : () => undefined);
    const R = (rid) => ref(db, 'rk_rooms/' + rid), P = (rid, uid) => ref(db, `rk_pres/${rid}/${uid}`);
    const RK = (uid, k) => ref(db, season('online', k) + '/' + uid);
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
    async function txRoom(rid, fn) {
      if (!O.isRoomId(rid)) return { ok: false, code: 'BAD_ROOM', msg: O.ERR.BAD_ROOM };
      let out = null;
      try {
        await runTransaction(R(rid), (cur) => {
          const room = O.normRoom(cur);
          /* 讀回來不是房間（例如殘缺資料）就當空房：加入時會重建，其他動作回「房間已關閉」 */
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

    let presAll = {}, rooms = {};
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

      /** 加入固定房間（空房就建立，自己當房主） */
      join: (rid, uid, name, cfg) => txRoom(rid, (room) => O.joinRoom(room, { rid, uid, name, now: now(), cfg })),
      leave: (rid, uid) => txRoom(rid, (room) => O.leaveRoom(room, uid, now())),
      ready: (rid, uid, on) => txRoom(rid, (room) => O.setReady(room, uid, on, now())),
      setCfg: (rid, uid, patch) => txRoom(rid, (room) => O.setCfg(room, uid, patch, now())),
      kick: (rid, uid, target) => txRoom(rid, (room) => O.kick(room, uid, target, now())),
      start: (rid, uid) => txRoom(rid, (room) => O.startGame(room, uid, { seed: (Math.random() * 2 ** 31) >>> 0, now: now(), pres: presAll[rid] || {} })),
      act: (rid, uid, a) => txRoom(rid, (room) => O.act(room, uid, a, now(), presAll[rid] || {})),
      /**
       * 清理房間（看大廳的裝置呼叫，比照五子棋／花牌）：離線太久的人移出、沒人的房間刪掉；
       * 順便把已不在房間、而且離線的在線紀錄刪掉，免得 rk_pres 越堆越多。
       */
      async cleanup(rid) {
        const pres = presAll[rid] || {};
        const r = await txRoom(rid, (room) => (room ? O.cleanup(room, now(), pres) : { ok: false, code: 'NOT_YET' }));
        const after = r.ok ? r.room : rooms[rid];
        const keep = after ? new Set([...Object.keys(after.mem), ...(after.g ? after.g.seats.map((x) => x.uid) : [])]) : new Set();
        for (const u of Object.keys(pres)) {
          if (!keep.has(u) && pres[u] && pres[u].on !== true) await set(P(rid, u), null).catch(() => {});
        }
        return r;
      },

      /** 大廳：整個 rk_rooms（三間房）一起看，cb({r1, r2, r3}) */
      watchRooms(cb) {
        subs.rooms && subs.rooms();
        subs.rooms = onValue(ref(db, 'rk_rooms'), (s) => {
          const v = s.val() || {}; rooms = {};
          for (const x of O.ROOMS) rooms[x.id] = O.normRoom(v[x.id]);
          cb(rooms);
        }, (e) => cb(null, e));
      },
      /** 大廳與房內：整個 rk_pres 一起看（三間房、最多 12 人，資料量很小） */
      watchPres(cb) {
        subs.pres && subs.pres();
        subs.pres = onValue(ref(db, 'rk_pres'), (s) => { presAll = s.val() || {}; cb(presAll); }, () => {});
      },
      /* 在線：連上時標 on；斷線（關分頁、網路斷）由伺服器自動寫 on:false 與斷線時間 */
      presence(rid, uid) {
        subs.me && subs.me();
        subs.me = onValue(ref(db, '.info/connected'), (s) => {
          if (s.val() !== true) return;
          onDisconnect(P(rid, uid)).set({ on: false, t: serverTimestamp() }).catch(() => {});
          set(P(rid, uid), { on: true, t: serverTimestamp() }).catch(() => {});
        });
      },
      /** 停止在線狀態；gone=true（離開房間）連紀錄一起刪，否則（對局中暫離）標成離線，讓房主看得到斷線時間 */
      async unpresence(rid, uid, gone) {
        if (subs.me) { subs.me(); delete subs.me; }
        try { await onDisconnect(P(rid, uid)).cancel(); await set(P(rid, uid), gone ? null : { on: false, t: serverTimestamp() }); } catch (_) { /* 已斷線就算了 */ }
      },
      /** 只停止房間相關的監聽（大廳的 rooms／pres 保留） */
      unwatchMine() { if (subs.me) { try { subs.me(); } catch (_) { /* */ } delete subs.me; } },
      unwatch() { for (const k of Object.keys(subs)) { if (k === 'clock') continue; try { subs[k](); } catch (_) { /* */ } delete subs[k]; } presAll = {}; rooms = {}; },

      /* ───────── 排行榜 ───────── */
      /** 讀某一季的排行榜（k 省略＝本季）；只承認最近一局落在該季內的紀錄（同 season.js 的 inSeason） */
      top: (limit = 50, k) => once(async () => {
        let snap;
        try { snap = await get(query(ref(db, season('online', k)), orderByChild('p'), limitToLast(limit))); } catch (e) {
          if (!/index/i.test(String(e && e.message))) throw e;
          snap = await get(ref(db, season('online', k)));                 /* 尚未設索引時整包讀 */
        }
        const list = [];
        snap.forEach((c) => { const v = c.val(); if (v && (!S || S.inSeason(v, k))) list.push({ id: c.key, ...v }); });
        return O.sortRank(list).slice(0, limit);
      }),
      /** 對局結束記錄成績；同一局重複呼叫不會重複計（applyRank 以對局 key 去重），房內每台裝置都可以放心呼叫 */
      /** 記到「這局結束時」的那一季（回傳 done 寫入的 uid） */
      seasonOf,
      async record(rid, g) {
        const rows = O.rankRows(g), key = O.rankKey(rid, g.gid, g.seed), done = [];
        const at = g.end || now(), k = seasonOf(at);
        for (const x of rows) {
          try {
            const r = await runTransaction(RK(x.uid, k), (cur) => { const v = O.applyRank(cur, { ...x, key, now: now(), at }); return v === null ? undefined : v; });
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
