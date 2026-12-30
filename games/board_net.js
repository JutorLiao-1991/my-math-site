/* 黑白棋、西瓜棋、十字戲連線版：Firebase 即時資料庫連線層。
   沿用元素 JUNO／花牌／五子棋／拉密同一個資料庫 element-uno，不需要 Cloud Functions，也不需要付費方案。
   - 房間：bg_rooms/{rv|wm|ld}/{r1～r3}，所有變動都在 transaction 裡跑 board_online_core.js 的純函式
   - 在線：bg_pres/{款}/{房間}/{uid} = {on, t, em}，斷線由伺服器自動寫入離線時間；em 是最後一個表情，每次覆寫
   factory(fb, db, core, opt) 給瀏覽器與 Node 測試共用；load(core) 只在玩家打開線上對決時才下載 Firebase 元件。
   網址加 ?bg_emu=localhost:9000 會改連本機模擬器（只接受 localhost，開發測試用）。 */
(function (root) {
  'use strict';
  const SDK = 'https://www.gstatic.com/firebasejs/10.7.1/';
  const CONFIG = { apiKey: 'AIzaSyA7TJh1sfGLUVGQgFhdvFLd9Xm5_l447Ug', authDomain: 'element-uno.firebaseapp.com', databaseURL: 'https://element-uno-default-rtdb.firebaseio.com', projectId: 'element-uno', storageBucket: 'element-uno.firebasestorage.app', messagingSenderId: '665324599764', appId: '1:665324599764:web:d151cd9014e600fcd53e41' };

  function factory(fb, db, O, opt = {}) {
    const { ref, set, onValue, onDisconnect, runTransaction, serverTimestamp, goOnline, goOffline } = fb, base = 'bg_rooms/' + O.key, pbase = 'bg_pres/' + O.key;
    const R = rid => ref(db, `${base}/${rid}`), P = (rid, uid) => ref(db, `${pbase}/${rid}/${uid}`), clock = opt.clock || (() => Date.now());
    let offset = 0, rooms = {}, pres = {}, offT = 0; const subs = {}, now = () => clock() + offset;
    const off = k => { if (subs[k]) { try { subs[k](); } catch (e) { /* 已經停了 */ } delete subs[k]; } };
    const fail = e => /permission/i.test(String(e && e.message || e)) ? { ok: false, code: 'PERMISSION', msg: '線上對決還沒開通（資料庫規則尚未發布）。' } : { ok: false, code: 'NETWORK', msg: '連線失敗，請稍後再試。' };
    /* 在房間上跑一個純函式。本機快取是 null 時寫回 null：伺服器若其實有資料，Firebase 會拿伺服器的資料重跑 */
    async function tx(rid, fn) {
      if (!O.isRoomId(rid)) return { ok: false, code: 'BAD_ROOM', msg: O.ERR.BAD_ROOM }; let out = null;
      try { await runTransaction(R(rid), cur => { const r = out = fn(O.normRoom(cur)); if (!r.ok) return cur === null ? null : undefined; return r.room ? O.toDb(r.room) : null; }, { applyLocally: false }); } catch (e) { return fail(e); }
      return out || fail('');
    }
    return {
      now,
      use() { clearTimeout(offT); if (goOnline) goOnline(db); off('clock'); subs.clock = onValue(ref(db, '.info/serverTimeOffset'), s => { offset = s.val() || 0; }); },
      release() { for (const k of Object.keys(subs)) off(k); rooms = {}; pres = {}; if (goOffline) offT = setTimeout(() => goOffline(db), 1500); },
      watchConn(cb) { off('conn'); subs.conn = onValue(ref(db, '.info/connected'), s => cb(s.val() === true)); },
      watchRooms(cb) { off('rooms'); subs.rooms = onValue(ref(db, base), s => { const v = s.val() || {}; rooms = {}; for (const x of O.ROOMS) rooms[x.id] = O.normRoom(v[x.id]); cb(rooms); }, e => cb(null, fail(e))); },
      watchPres(cb) { off('pres'); subs.pres = onValue(ref(db, pbase), s => { pres = s.val() || {}; cb(pres); }, () => { }); },
      /* gate：特鳩模式的 {open 開放期間中, gm 這台是 GM}，其他遊戲不用給 */
      join: (rid, uid, name, cfg, gate) => tx(rid, r => O.joinRoom(r, { rid, uid, name, cfg, gate, now: now() })),
      leave: (rid, uid) => tx(rid, r => O.leaveRoom(r, uid, now())),
      ready: (rid, uid, on) => tx(rid, r => O.setReady(r, uid, on, now())),
      setCfg: (rid, uid, patch, gate) => tx(rid, r => O.setCfg(r, uid, patch, now(), gate)),
      beat: (rid, uid) => tx(rid, r => O.beat(r, uid, now())),
      kick: (rid, uid, u) => tx(rid, r => O.kick(r, uid, u, now())),
      start: (rid, uid, gate) => { const seed = (Math.random() * 4294967296) >>> 0; return tx(rid, r => O.startGame(r, uid, { seed, gate, now: now(), pres: pres[rid] || {} })); },
      act: (rid, uid, a) => tx(rid, r => O.act(r, uid, a, now(), pres[rid] || {})),
      async cleanup(rid) {
        const p = pres[rid] || {}, r = await tx(rid, x => x ? O.cleanup(x, now(), p) : { ok: false, code: 'NOT_YET' }), after = r.ok ? r.room : rooms[rid], keep = new Set(after ? [...O.members(after), ...O.playersIn(after)] : []);
        for (const u of Object.keys(p)) if (!keep.has(u) && p[u] && p[u].on !== true) await set(P(rid, u), null).catch(() => { });
        return r;
      },
      /* 連上時標記在線；關分頁、斷網由伺服器自動標成離線並記下時間 */
      presence(rid, uid) { off('me'); subs.me = onValue(ref(db, '.info/connected'), s => { if (s.val() !== true) return; onDisconnect(P(rid, uid)).set({ on: false, t: serverTimestamp() }).catch(() => { }); set(P(rid, uid), { on: true, t: serverTimestamp() }).catch(() => { }); }); },
      async unpresence(rid, uid, gone) { off('me'); try { await onDisconnect(P(rid, uid)).cancel(); await set(P(rid, uid), gone ? null : { on: false, t: serverTimestamp() }); } catch (e) { /* 已經斷線就算了 */ } },
      react: (rid, uid, e) => set(ref(db, `${pbase}/${rid}/${uid}/em`), { e, t: serverTimestamp() }).then(() => true, () => false)
    };
  }

  let loading = null;
  function load(O) {
    return loading || (loading = Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-database.js')]).then(([app, fb]) => {
      const db = fb.getDatabase(app.initializeApp(CONFIG, 'board-games')), emu = new URLSearchParams(location.search).get('bg_emu');
      if (emu && /^(localhost|127\.0\.0\.1):\d{2,5}$/.test(emu)) { const [h, port] = emu.split(':'); fb.connectDatabaseEmulator(db, h, +port); }
      return factory(fb, db, O);
    }).catch(e => { loading = null; throw e; }));
  }
  const api = { factory, load };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BoardNet = api;
})(typeof self !== 'undefined' ? self : this);
