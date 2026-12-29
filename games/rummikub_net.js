/* 鳩特拉密連線版：Firebase 即時資料庫連線層（沿用元素 JUNO／花牌／五子棋同一個 element-uno 資料庫，不需 Cloud Functions）。
   - 房間：rk_rooms/r1～r3（固定三間房，比照五子棋／花牌；整個房間一個節點，所有變動都走 transaction ＋ rummikub_online_core.js 的純函式驗證）
   - 在線狀態：rk_pres/房間/uid = {on, t}（onDisconnect 自動標成離線並記下伺服器時間，用來算「保留座位 30 秒」）
   - 表情：rk_pres/房間/uid/em = {e, t}（只留最後一個、每次覆寫；離線或離開時跟著在線紀錄一起清掉，不留聊天紀錄）
   - 排行榜（只有單人模式，比照鳩特花牌；連線對局不記錄）：JutorSeason 季度路徑下的 rk_rank/{分榜}/{推送 id} = {n, s, t}
   這支檔案只定義工廠 RummikubNetFactory(fb, db)；fb 是 firebase-database 的函式集合，瀏覽器由 rummikub.html 的 module 注入，
   Node 測試則傳入 npm 版 firebase，直接對 Firebase 模擬器跑同一份程式。 */
(function (root) {
  'use strict';
  const O = root.RummikubOnline || (typeof require === 'function' ? require('./rummikub_online_core.js') : null);
  const RC = root.RummikubCore || (typeof require === 'function' ? require('./rummikub_core.js') : null);

  function RummikubNetFactory(fb, db, opt = {}) {
    const { ref, get, set, push, query, orderByChild, limitToLast, onValue, onDisconnect, runTransaction, serverTimestamp, goOnline, goOffline } = fb;
    const S = root.JutorSeason || null;
    /* 季度路徑（比照站上其他遊戲，用 season.js）：2026Q4 是 rk_rank/{分榜}，之後是 ss/{季別}/rk_rank/{分榜}。k 省略＝本季 */
    const season = opt.season || (S ? (b, k) => S.path('rk_rank', b, k) : (b) => 'rk_rank/' + b);
    const R = (rid) => ref(db, 'rk_rooms/' + rid), P = (rid, uid) => ref(db, `rk_pres/${rid}/${uid}`);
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

      /** 加入固定房間（空房就建立，自己當房主）。who＝{open 特鳩模式開放中, gm 這台是 GM} */
      join: (rid, uid, name, cfg, who = {}) => txRoom(rid, (room) => O.joinRoom(room, { rid, uid, name, now: now(), cfg, open: who.open, gm: who.gm })),
      leave: (rid, uid) => txRoom(rid, (room) => O.leaveRoom(room, uid, now())),
      ready: (rid, uid, on) => txRoom(rid, (room) => O.setReady(room, uid, on, now())),
      setCfg: (rid, uid, patch, open) => txRoom(rid, (room) => O.setCfg(room, uid, patch, now(), open)),
      kick: (rid, uid, target) => txRoom(rid, (room) => O.kick(room, uid, target, now())),
      start: (rid, uid, open) => txRoom(rid, (room) => O.startGame(room, uid, { seed: (Math.random() * 2 ** 31) >>> 0, now: now(), pres: presAll[rid] || {}, open })),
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
      /** 送表情：覆寫自己在線紀錄裡的同一欄位（t＝伺服器時間，收的人用來分辨新舊）。失敗就算了，不影響牌局 */
      react: (rid, uid, e) => set(ref(db, `rk_pres/${rid}/${uid}/em`), { e, t: serverTimestamp() }).then(() => true, () => false),
      /** 停止在線狀態；gone=true（離開房間）連紀錄一起刪，否則（對局中暫離）標成離線，讓房主看得到斷線時間 */
      async unpresence(rid, uid, gone) {
        if (subs.me) { subs.me(); delete subs.me; }
        try { await onDisconnect(P(rid, uid)).cancel(); await set(P(rid, uid), gone ? null : { on: false, t: serverTimestamp() }); } catch (_) { /* 已斷線就算了 */ }
      },
      /** 只停止房間相關的監聽（大廳的 rooms／pres 保留） */
      unwatchMine() { if (subs.me) { try { subs.me(); } catch (_) { /* */ } delete subs.me; } },
      unwatch() { for (const k of Object.keys(subs)) { if (k === 'clock') continue; try { subs[k](); } catch (_) { /* */ } delete subs[k]; } presAll = {}; rooms = {}; },

      /* ───────── 排行榜（只有單人模式，比照鳩特花牌的 HFRank：讀寫完就斷線） ───────── */
      /** 讀某個單人分榜（k 省略＝本季）的前 limit 名：分數 s 高者在前、同分先上榜者在前；只承認落在該季內的成績 */
      soloTop: (board, limit = 10, k) => once(async () => {
        if (!RC.isSoloBoard(board)) throw new Error('bad board');
        let snap;
        try { snap = await get(query(ref(db, season(board, k)), orderByChild('s'), limitToLast(limit))); } catch (e) {
          if (!/index/i.test(String(e && e.message))) throw e;
          snap = await get(ref(db, season(board, k)));                  /* 尚未設索引時整包讀 */
        }
        const list = [];
        snap.forEach((c) => { const v = c.val(); if (v && typeof v.s === 'number' && (!S || S.inSeason(v, k))) list.push({ id: c.key, ...v, n: O.cleanName(v.n) }); });
        return list.sort((a, b) => b.s - a.s || (a.t || 0) - (b.t || 0)).slice(0, limit);
      }),
      /** 單人模式贏牌後登上排行榜：rec = {n, s}；t 用伺服器時間（決定算哪一季）。回傳新紀錄的 id */
      soloSubmit: (board, rec) => once(async () => {
        if (!RC.isSoloBoard(board)) throw new Error('bad board');
        const r = await push(ref(db, season(board)), { n: O.cleanName(rec.n), s: rec.s, t: serverTimestamp() });
        return r.key;
      }),
    };
    return api;
  }

  if (typeof module === 'object' && module.exports) module.exports = { RummikubNetFactory };
  else root.RummikubNetFactory = RummikubNetFactory;
})(typeof window !== 'undefined' ? window : globalThis);
