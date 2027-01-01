/* 鳩特拉密連線版：房間與牌局的「純函式」狀態機（無 UI／網路依賴，Node 測試與瀏覽器共用）。
   每個動作都是 (room, 參數, now, pres) → {ok:true, room} 或 {ok:false, code}。
   瀏覽器端把它放進 Firebase 即時資料庫的 transaction 裡執行：同一時間只有一個動作能成功寫入，
   加上 g.v（牌局版本號）比對，舊畫面送出的動作一律被拒，所以各裝置不會分岔。
   之後若改成 Cloud Functions 權威端，也只要在伺服器上跑同一份 reduce。
   開房方式比照鳩特五子棋／鳩特花牌：固定三間房（r1～r3），大廳直接列出房間狀態，按「加入」就進房；
   空房由第一個加入的人建立並成為房主，房內每位真人按「準備」後房主才能開始。
   房間資料（rk_rooms/r1～r3）：
     { id, host, st:'lobby'|'play', seq, upd, cfg:{ice,tl,fill,bots,bl,rds,tj?}, mem:{uid:{n,j 加入順序,rd 已準備,at 加入時間,tj?}}, gid, g?, m? }
   特鳩模式（cfg.tj＝規則版本 T.VER）：g.tj 是功能卡狀態（內容見 rummikub_tejiu.js），沒有 g.tj 的對局就是一般模式、流程完全不變。
     開放期間（rummikub_tejiu_gate.js）由各裝置帶進來：open＝現在開放中、gm＝這台是 GM。GM 進房時成員資料多一個 tj:true，一般玩家不變。
     開放期間外，房內真人全是 GM 才能開特鳩模式，其他人也進不了特鳩房；已經開打的那一場不受影響，可以打完、可以重連。
     開房後房主改設定會取消其他人的「準備」；舊版頁面按「準備」時會把不認得的 cfg.tj 去掉，房間自動回到一般模式，所以新舊頁面混在一起也不會開出壞掉的特鳩局。
     規則改版時 T.VER 加一，兩邊互不認得對方的 cfg.tj（第一版存的是 true），一律當一般模式。改版前就開打的局（g.tj.v 較小或沒有 v）照舊規則打完整場。
   一場（一／三／五局，cfg.rds）m：{ rds 總局數, rd 目前第幾局, f0 第 1 局先手座位, hist:[[每局各座位得失分]], end 整場已結束 }
     座位（g.seats）整場固定；每局結束零和計分（core.scoreRound）記進 hist，累計＝hist 加總。
     局間由房主按「下一局」（act t:'round'）開下一局；房主超過 20 秒沒按，座位上線上的真人也能代按（避免整場卡住）。
     先手：第 1 局隨機，之後每局往下一個座位輪替（被移出的座位跳過）。
   牌局 g：
     { gid, v, seed, seats:[{k:'h'|'b', uid?, n, lv?, ctl:'h'|'b', out}], hands, pool, table, ice,
       iceBreakPoints, tl, turn, ts, dl, passes, status:'playing'|'finished', winner, stalemate, res?, last?, wait?, hold? }
     hold：「擱置等玩家回來」的座位 → 下次提醒房主的伺服器時間（{座位: until}）。被擱置的座位輪到他時 dl＝0（回合不倒數），
       他回來（t:'unhold'）或自己出牌／抽牌時才取消擱置，若正輪到他就從完整回合時間重新起算。wait 是舊版「繼續等待」留下的欄位，只讀不寫。
     出牌的過場動畫：doPlay 用 core.netAnim 算出其他人看動畫要多久，記在 last.an（毫秒；last.sm＝太複雜改短版高亮），
       下一位的 ts＝提交時間＋an、dl＝ts＋回合時限（動畫期間不扣他的時間）；ts 之前不能出牌／抽牌／替電腦出（ANIM）。抽牌沒有過場動畫，不延後。
   pres（rk_pres/房間）：{uid:{on:bool, t:最後狀態改變的伺服器時間}}，用來判斷斷線多久。 */
(function (root) {
  'use strict';
  const C = root.RummikubCore || (typeof require === 'function' ? require('./rummikub_core.js') : null);
  const T = root.RummikubTejiu || (typeof require === 'function' ? require('./rummikub_tejiu.js') : null);

  /* staleMs：大廳裡離線超過 90 秒的人由看大廳的裝置清掉（同五子棋／花牌）；playStaleMs：對局中全部真人都離線超過 2 分鐘就收掉房間 */
  const LIMITS = Object.freeze({ maxSeats: 4, minSeats: 2, dropMs: 30000, timeGraceMs: 1500, botBackupMs: 8000, nameMax: 8, staleMs: 90000, playStaleMs: 120000, roundBackupMs: 20000, animEarlyMs: 500, emojiFreshMs: 5000 });
  /* 房名集中在這裡：只改顯示名稱（id r1～r3 與資料庫規則都不用動），大廳、房內、上方資訊列都從這裡讀 */
  const ROOM_NAMES = { r1: '一號房', r2: '二號房', r3: '三號房' };
  const ROOMS = Object.freeze(['r1', 'r2', 'r3'].map((id) => Object.freeze({ id, name: ROOM_NAMES[id] })));
  const ROOM_RE = /^r[1-3]$/;
  const ICE_OPTS = [30, 0], TIME_OPTS = [60, 120, 0], ROUND_OPTS = C.MATCH_ROUNDS.slice();   /* 一／三／五局，與單人模式同一組 */
  const OLD_TIME = [30];   /* 已取消的檔位：新設定不能選，但改版前開的對局仍照原時限打完（不會變成無限制） */
  const BOT_LV = C.BOT_STAGES.map((b) => b.id);
  const DEFAULT_CFG = Object.freeze({ ice: 30, tl: 60, fill: true, bots: 3, bl: 'mid', rds: 1 });

  const ERR = {
    NOT_FOUND: '這個房間已經關閉了。',
    TJ_ONLY: '這間房目前不開放，請選其他房間。',
    TJ_MEMBER: '現在不是開放期間，房裡每個人都是 GM 才能開特鳩模式。',
    BAD_ROOM: '沒有這個房間。',
    FULL: '房間已滿（最多 4 位玩家）。',
    STARTED: '這個房間的對局已經開始了。',
    REMOVED: '你已被房主移出這一局，等下一局再加入吧。',
    NOT_HOST: '只有房主可以這麼做。',
    NOT_IN_ROOM: '你不在這個房間裡。',
    NEED_PLAYERS: '至少要 2 位玩家（可開電腦補位）。',
    NOT_READY: '還有玩家沒按「準備」。',
    OFFLINE_MEMBER: '有玩家目前離線，請等他回來或先移出房間。',
    NOT_LOBBY: '對局進行中，不能修改。',
    NO_GAME: '目前沒有進行中的對局。',
    GAME_OVER: '這局已經結束了。',
    STALE: '牌局已經更新，請看最新的桌面再出牌。',
    NOT_YOUR_TURN: '還沒輪到你。',
    TIME_UP: '時間到了，這回合已自動抽牌。',
    NOT_YET: '還沒到時間。',
    ANIM: '上一手的動畫還沒播完，請稍等一下。',
    MATCH_OVER: '整場已經結束了。',
    NOT_OFFLINE: '這位玩家已經回來了。',
    BAD_ARG: '資料格式不正確。',
    BAD_MOVE: '這手牌不合規則。',
    ...T.WHY,
  };

  /* ───────── 小工具 ───────── */
  const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
  /* Firebase 會把空陣列刪掉、把陣列存成 {0:..,1:..}，讀回來一律先轉回陣列 */
  function arr(x) {
    if (Array.isArray(x)) return x.slice();
    if (isObj(x)) {                                   /* 稀疏陣列（例如中間的空手牌被刪掉）要照原本的位置放回去 */
      const ks = Object.keys(x).filter((k) => /^\d+$/.test(k) && +k < 1000), out = [];
      for (const k of ks) out[+k] = x[k];
      return Array.from(out);
    }
    return [];
  }
  /** 座位 → 數字的對照（wait／hold）：Firebase 可能把 {0:..} 讀回成陣列，兩種都接受 */
  function seatMap(x, n) {
    const out = {};
    const put = (k, v) => { if (/^\d$/.test(String(k)) && +k < n && typeof v === 'number' && isFinite(v)) out[k] = v; };
    if (Array.isArray(x)) x.forEach((v, i) => put(i, v)); else if (isObj(x)) for (const k of Object.keys(x)) put(k, x[k]);
    return out;
  }
  const arrN = (x, n) => { const a = arr(x); return Array.from({ length: n }, (_, i) => a[i]); };
  const num = (x, d = 0) => (typeof x === 'number' && isFinite(x) ? x : d);
  const tiles = (x) => arr(x).filter((id) => C.isTileId(id));
  const cleanName = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"'`]/g, '').trim().slice(0, LIMITS.nameMax);

  const isRoomId = (s) => ROOM_RE.test(String(s));
  const roomName = (id) => (ROOMS.find((r) => r.id === id) || { name: '房間' }).name;

  function normCfg(c) {
    c = isObj(c) ? c : {};
    return {
      ice: ICE_OPTS.includes(c.ice) ? c.ice : DEFAULT_CFG.ice,
      tl: TIME_OPTS.includes(c.tl) ? c.tl : DEFAULT_CFG.tl,
      fill: typeof c.fill === 'boolean' ? c.fill : DEFAULT_CFG.fill,
      bots: Number.isInteger(c.bots) && c.bots >= 0 && c.bots <= 3 ? c.bots : DEFAULT_CFG.bots,
      bl: BOT_LV.includes(c.bl) ? c.bl : DEFAULT_CFG.bl,
      rds: ROUND_OPTS.includes(c.rds) ? c.rds : DEFAULT_CFG.rds,
      ...(c.tj === T.VER ? { tj: T.VER } : {}),             /* 一般模式不寫這個欄位；別的規則版本也當一般模式 */
    };
  }

  function normGame(g) {
    if (!isObj(g)) return null;
    const seats = arr(g.seats).filter(isObj).map((s) => ({
      k: s.k === 'b' ? 'b' : 'h', uid: typeof s.uid === 'string' ? s.uid : '', n: cleanName(s.n) || '玩家',
      lv: BOT_LV.includes(s.lv) ? s.lv : '', ctl: s.ctl === 'b' ? 'b' : 'h', out: s.out === true,
    }));
    const n = seats.length;
    if (n < LIMITS.minSeats || n > LIMITS.maxSeats) return null;
    const res = isObj(g.res) ? { why: String(g.res.why || ''), deltas: arrN(g.res.deltas, n).map((x) => num(x)) } : null;
    const last = isObj(g.last) ? { s: num(g.last.s, -1), a: String(g.last.a || ''), n: num(g.last.n), brk: num(g.last.brk), v: num(g.last.v), an: num(g.last.an), sm: g.last.sm === true, ...(T.isCard(g.last.c) ? { c: g.last.c, t: num(g.last.t, -1) } : {}) } : null;
    const wait = seatMap(g.wait, n), hold = seatMap(g.hold, n), tj = T.norm(g.tj, n);
    return {
      ...(tj ? { tj } : {}),
      gid: num(g.gid), v: num(g.v), seed: num(g.seed), seats,
      hands: arrN(g.hands, n).map(tiles), pool: tiles(g.pool), table: arr(g.table).map(tiles).filter((m) => m.length),
      ice: arrN(g.ice, n).map((x) => x === true), iceBreakPoints: ICE_OPTS.includes(g.iceBreakPoints) ? g.iceBreakPoints : 30,
      tl: TIME_OPTS.includes(g.tl) || OLD_TIME.includes(g.tl) ? g.tl : 0, turn: num(g.turn), ts: num(g.ts), dl: num(g.dl), passes: num(g.passes),
      status: g.status === 'finished' ? 'finished' : 'playing', winner: Number.isInteger(g.winner) ? g.winner : null,
      stalemate: g.stalemate === true, res, last, wait, hold, end: num(g.end),
    };
  }

  /** 一場的進度：n＝座位數。舊資料（沒有 m）當一局賽 */
  function normMatch(m, n) {
    if (!isObj(m)) return { rds: 1, rd: 1, f0: 0, hist: [], end: false };
    const rds = ROUND_OPTS.includes(m.rds) ? m.rds : 1, rd = Math.min(rds, Math.max(1, Math.floor(num(m.rd, 1))));
    const hist = arr(m.hist).slice(0, rd).map((d) => arrN(d, n).map((x) => num(x)));
    return { rds, rd, f0: Math.min(n - 1, Math.max(0, Math.floor(num(m.f0)))), hist, end: m.end === true };
  }

  /** 讀回的房間資料 → 正規化的深拷貝；不是房間（null、亂資料）回傳 null */
  function normRoom(r) {
    if (!isObj(r) || typeof r.host !== 'string') return null;
    const mem = {};
    if (isObj(r.mem)) for (const uid of Object.keys(r.mem)) { const m = r.mem[uid]; if (isObj(m)) mem[uid] = { n: cleanName(m.n) || '玩家', j: num(m.j), rd: m.rd === true, at: num(m.at), ...(m.tj === true ? { tj: true } : {}) }; }
    const g = r.st === 'play' ? normGame(r.g) : null;
    return { id: String(r.id || ''), host: r.host, st: g ? 'play' : 'lobby', seq: num(r.seq), upd: num(r.upd), cfg: normCfg(r.cfg), mem, gid: num(r.gid), g, m: g ? normMatch(r.m, g.seats.length) : null };
  }

  /** 寫進 Firebase 前：去掉 undefined／null（Firebase 不收 undefined，null 代表刪除） */
  function toDb(x) {
    if (Array.isArray(x)) return x.map(toDb);
    if (isObj(x)) { const o = {}; for (const k of Object.keys(x)) { const v = x[k]; if (v === undefined || v === null) continue; o[k] = toDb(v); } return o; }
    return x;
  }

  const members = (room) => Object.keys(room.mem).sort((a, b) => room.mem[a].j - room.mem[b].j);
  const isOff = (pres, uid, now) => { const p = pres && pres[uid]; return !p || p.on !== true ? { since: p ? num(p.t) : 0, ms: now - (p ? num(p.t) : 0) } : null; };
  const offLong = (pres, uid, now) => { const o = isOff(pres, uid, now); return !!o && o.ms >= LIMITS.dropMs; };
  const active = (g) => g.seats.map((s, i) => (s.out ? -1 : i)).filter((i) => i >= 0);
  const seatOf = (g, uid) => g ? g.seats.findIndex((s) => s.k === 'h' && s.uid === uid && !s.out) : -1;
  const ok = (room, extra) => ({ ok: true, room, ...extra });
  const no = (code) => ({ ok: false, code, msg: ERR[code] || code });

  /* ───────── 房間（大廳） ───────── */
  const unready = (r, keep) => { for (const u of Object.keys(r.mem)) if (u !== keep) r.mem[u].rd = false; };
  const humans = (room) => (room.st === 'play' && room.g ? room.g.seats.filter((s) => s.k === 'h' && !s.out).length : members(room).length);

  /** 這間房開著（或正在打）特鳩模式 */
  const isTj = (room) => !!room && (!!room.cfg.tj || (room.st === 'play' && !!room.g && !!room.g.tj));

  /** 加入固定房間；房間是空的就由這位玩家建立並當房主（cfg 是他上次用的設定）。open＝特鳩模式開放中，gm＝他是 GM */
  function joinRoom(room, { rid, uid, name, now, cfg, open, gm }) {
    const n = cleanName(name) || '玩家', tag = gm === true ? { tj: true } : {};
    if (open !== true && gm !== true) {                       /* 開放期間外的一般玩家：記住的設定不生效；特鳩房只有本來就在裡面的人能回去 */
      if (isTj(room) && !room.mem[uid] && seatOf(room.g, uid) < 0) return no('TJ_ONLY');
      cfg = { ...cfg, tj: false };
    }
    if (cfg && cfg.tj) cfg = { ...cfg, tj: T.VER };            /* 上次用的設定可能是舊版頁面記的 */
    if (!room) {
      if (!isRoomId(rid)) return no('BAD_ROOM');
      return ok({ id: rid, host: uid, st: 'lobby', seq: 1, upd: now, cfg: normCfg(cfg), mem: { [uid]: { n, j: 0, rd: false, at: now, ...tag } }, gid: 0, g: null, m: null }, { created: true });
    }
    const r = clone(room);
    if (r.st === 'play' && r.g.seats.some((s) => s.k === 'h' && s.uid === uid && s.out)) return no('REMOVED');
    if (r.mem[uid]) { r.mem[uid].n = n; r.mem[uid].at = now; if (tag.tj) r.mem[uid].tj = true; r.upd = now; return ok(r, { rejoin: true }); }
    if (r.st === 'play') {
      if (seatOf(r.g, uid) >= 0) { r.mem[uid] = { n, j: r.seq++, rd: false, at: now, ...tag }; r.upd = now; return ok(r, { rejoin: true }); }
      return no('STARTED');
    }
    if (members(r).length >= LIMITS.maxSeats) return no('FULL');
    r.mem[uid] = { n, j: r.seq++, rd: false, at: now, ...tag }; r.upd = now;
    return ok(r);
  }

  /** 離開大廳；最後一個人離開回傳 room:null（刪除房間）。對局中離開不在這裡處理（座位保留，交房主決定）。 */
  function leaveRoom(room, uid, now) {
    if (!room) return ok(null);
    const r = clone(room);
    if (r.st === 'play' && seatOf(r.g, uid) >= 0 && r.g.status === 'playing') return no('NOT_LOBBY');
    delete r.mem[uid];
    const left = members(r);
    if (!left.length) return ok(null);
    if (r.host === uid || !r.mem[r.host]) r.host = left[0];
    r.upd = now;
    return ok(r);
  }

  /** 準備／取消準備（同五子棋、花牌：房內每位真人都準備好，房主才能開始） */
  function setReady(room, uid, on, now) {
    if (!room) return no('NOT_FOUND');
    if (room.st !== 'lobby') return no('NOT_LOBBY');
    if (!room.mem[uid]) return no('NOT_IN_ROOM');
    const r = clone(room); r.mem[uid].rd = on === true; r.upd = now;
    return ok(r);
  }

  /** 房內真人全是 GM：開放期間外也能開特鳩模式 */
  const tjReady = (room) => members(room).every((u) => room.mem[u].tj === true);

  /** 房主改設定：其他人的「準備」會被取消，確認過新設定再重新準備 */
  function setCfg(room, uid, patch, now, open) {
    if (!room) return no('NOT_FOUND');
    if (room.host !== uid) return no('NOT_HOST');
    if (room.st !== 'lobby') return no('NOT_LOBBY');
    if (!isObj(patch)) return no('BAD_ARG');
    const merged = { ...room.cfg, ...patch, ...(patch.tj === true ? { tj: T.VER } : {}) }, c = normCfg(merged);
    for (const k of Object.keys(patch)) if (k === 'tj' ? !!c.tj !== patch.tj : c[k] !== patch[k]) return no('BAD_ARG');
    if (patch.tj === true && open !== true && !tjReady(room)) return no('TJ_MEMBER');
    const r = clone(room); r.cfg = c; r.upd = now;
    if (JSON.stringify(c) !== JSON.stringify(room.cfg)) unready(r, uid);
    return ok(r);
  }

  function kick(room, uid, target, now) {
    if (!room) return no('NOT_FOUND');
    if (room.host !== uid) return no('NOT_HOST');
    if (room.st !== 'lobby') return no('NOT_LOBBY');
    if (target === uid || !room.mem[target]) return no('BAD_ARG');
    const r = clone(room); delete r.mem[target]; r.upd = now;
    return ok(r);
  }

  /** 某人離線多久（從「最後在線」與「加入房間」較晚者起算；剛加入、在線狀態還沒寫上去的人不算離線） */
  function offMs(pres, uid, now, since = 0) {
    const p = pres && pres[uid];
    if (p && p.on === true) return 0;
    return Math.max(0, now - Math.max(p ? num(p.t) : 0, since));
  }

  /**
   * 清理（看大廳的裝置執行，比照五子棋／花牌）：
   *   大廳：離線超過 90 秒的人移出；沒人了就刪房；房主不在了交給下一位。
   *   對局中：所有還在場上的真人都離線超過 2 分鐘才刪房（30 秒保留座位、房主決定的流程不受影響）。
   * 沒有要改的就回傳 NOT_YET（transaction 不寫入）。
   */
  function cleanup(room, now, pres) {
    if (!room) return no('NOT_FOUND');
    const r = clone(room);
    if (r.st === 'play' && r.g) {
      const hs = r.g.seats.filter((s) => s.k === 'h' && !s.out);
      const gone = hs.every((s) => offMs(pres, s.uid, now, r.mem[s.uid] ? r.mem[s.uid].at : 0) >= LIMITS.playStaleMs);
      return gone ? ok(null, { removed: hs.map((s) => s.uid) }) : no('NOT_YET');
    }
    const drop = members(r).filter((u) => offMs(pres, u, now, r.mem[u].at) >= LIMITS.staleMs);
    if (!drop.length) return no('NOT_YET');
    for (const u of drop) delete r.mem[u];
    const left = members(r);
    if (!left.length) return ok(null, { removed: drop });
    if (!r.mem[r.host]) r.host = left[0];
    r.upd = now;
    return ok(r, { removed: drop });
  }

  /** 電腦補位人數：房主開啟補位時，補到 min(設定人數, 4 − 真人) */
  const botCount = (room) => (room.cfg.fill ? Math.max(0, Math.min(room.cfg.bots, LIMITS.maxSeats - members(room).length)) : 0);

  function startGame(room, uid, { seed, now, pres, open }) {
    if (!room) return no('NOT_FOUND');
    if (room.host !== uid) return no('NOT_HOST');
    if (room.st !== 'lobby') return no('NOT_LOBBY');
    const hum = members(room), nb = botCount(room), n = hum.length + nb;
    if (n < LIMITS.minSeats) return no('NEED_PLAYERS');
    if (pres && hum.some((u) => isOff(pres, u, now))) return no('OFFLINE_MEMBER');
    if (hum.some((u) => !room.mem[u].rd)) return no('NOT_READY');
    const rng = C.mulberry32((seed ^ 0x5bd1e995) >>> 0);
    const lv = Array(3).fill(room.cfg.bl), botName = C.botNames(lv);
    const seats = [
      ...hum.map((u) => ({ k: 'h', uid: u, n: room.mem[u].n, lv: '', ctl: 'h', out: false })),
      ...Array.from({ length: nb }, (_, i) => ({ k: 'b', uid: '', n: botName[i], lv: room.cfg.bl, ctl: 'b', out: false })),
    ];
    const base = C.newGame({ players: n, seed, iceBreakPoints: room.cfg.ice });
    const r = clone(room), tj = !!room.cfg.tj && (open === true || tjReady(room));
    if (!tj) delete r.cfg.tj;                               /* 開放期間剛好結束：照一般模式開局 */
    r.gid = room.gid + 1;
    r.st = 'play';
    r.upd = now;
    r.g = {
      /* 30 點破冰關閉＝完全不受破冰限制（第一手就能接桌上的牌），所以一開局就視為全員已破冰 */
      gid: r.gid, v: 0, seed, seats, hands: base.hands, pool: base.pool, table: [], ice: base.iceBroken.map(() => !room.cfg.ice),
      iceBreakPoints: room.cfg.ice, tl: room.cfg.tl, turn: 0, ts: now, dl: 0, passes: 0,
      status: 'playing', winner: null, stalemate: false, res: null, last: null, wait: {}, hold: {},
    };
    const f0 = Math.floor(rng() * n);
    r.m = { rds: room.cfg.rds, rd: 1, f0, hist: [], end: false };
    setTurn(r.g, f0, now);
    if (tj) T.init(r.g, seed);
    return ok(r);
  }

  /* ───────── 一場（多局） ───────── */
  /** 第 rd 局的先手：從第 1 局先手往後輪 rd−1 個座位；輪到被移出的座位就往下找 */
  function firstSeat(seats, f0, rd) {
    const n = seats.length, i = (f0 + rd - 1) % n;
    if (!seats[i].out) return i;
    for (let k = 1; k < n; k++) { const j = (i + k) % n; if (!seats[j].out) return j; }
    return i;
  }
  /** 整場累計（每個座位） */
  const matchTotals = (m, n) => Array.from({ length: n }, (_, i) => (m ? m.hist : []).reduce((a, d) => a + num(d[i]), 0));
  /** 這局結束了，而且整場也結束了（最後一局、房主中途結束、人數不足） */
  const matchDone = (room) => !!room && !!room.g && room.g.status === 'finished' && (!room.m || room.m.end || room.m.rd >= room.m.rds);
  /** 一局結束時記分（每局只記一次）；中途結束（abort）＝整場結束 */
  function recordRound(r) {
    const g = r.g, m = r.m;
    if (!m || g.status !== 'finished' || m.hist.length >= m.rd) return;
    m.hist.push(g.res ? g.res.deltas.slice() : g.seats.map(() => 0));
    if ((g.res && g.res.why === 'abort') || active(g).length < LIMITS.minSeats) m.end = true;
  }
  /** 開下一局：座位、電腦接管狀態沿用；局間已離開房間的真人視同移出（累計分保留）；剩不到 2 人就整場結束 */
  function nextRound(r, now) {
    const old = r.g, m = r.m;
    const seats = old.seats.map((s) => ({ ...s, out: s.out || (s.k === 'h' && !r.mem[s.uid]) }));
    const n = seats.length, live = seats.filter((s) => !s.out).length;
    if (live < LIMITS.minSeats) { m.end = true; return; }
    const seed = (Math.imul(old.seed ^ 0x9e3779b9, 2654435761) + m.rd * 40503) >>> 0;   /* 由上一局種子推出（transaction 重跑結果一致） */
    const base = C.newGame({ players: n, seed, iceBreakPoints: old.iceBreakPoints });
    let pool = base.pool.slice();
    const hands = base.hands.map((h, i) => { if (seats[i].out) { pool = pool.concat(h); return []; } return h; });
    if (pool.length !== base.pool.length) pool = C.shuffle(pool, C.mulberry32((seed ^ 0x27d4eb2f) >>> 0));
    m.rd++;
    r.gid++;
    r.g = {
      gid: r.gid, v: 0, seed, seats, hands, pool, table: [], ice: seats.map(() => !old.iceBreakPoints),
      iceBreakPoints: old.iceBreakPoints, tl: old.tl, turn: 0, ts: now, dl: 0, passes: 0,
      status: 'playing', winner: null, stalemate: false, res: null, last: null, wait: {}, hold: {},
    };
    setTurn(r.g, firstSeat(seats, m.f0, m.rd), now);
    if (old.tj) T.init(r.g, seed, { v: old.tj.v || 0 });                                  /* 特鳩模式：每局重新開始，功能卡不帶到下一局 */
  }

  /* ───────── 牌局 ───────── */
  const held = (g, seat) => !!g.hold && g.hold[seat] !== undefined;
  /** 換人：被擱置的座位不倒數（dl＝0），等他回來才起算 */
  function setTurn(g, seat, now) { g.turn = seat; g.ts = now; g.dl = g.tl && !held(g, seat) ? now + g.tl * 1000 : 0; }
  /** 取消擱置；正輪到他就從完整回合時間開始倒數（無限時房間不倒數；上一手的動畫還沒播完就從動畫結束起算） */
  function unhold(g, seat, now) {
    if (!held(g, seat)) return false;
    delete g.hold[seat];
    if (g.turn === seat && g.status === 'playing') g.dl = g.tl ? Math.max(now, g.ts) + g.tl * 1000 : 0;
    return true;
  }
  function nextSeat(g, from) {
    const n = g.seats.length;
    for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (!g.seats[i].out) return i; }
    return from;
  }
  const outOf = (g) => (i) => g.seats[i].out;
  /** 座位 p 的回合結束後換誰：特鳩模式要看方向與「跳過」，並讓下一位開始抽卡 */
  const after = (g, p) => (g.tj ? T.next(g, p, outOf(g)) : nextSeat(g, p));
  /** 結束對局；end 記下結束時間（伺服器時間）。連線對局不記排行榜（排行榜只有單人模式，比照鳩特花牌） */
  function finish(g, winner, why, now) {
    g.status = 'finished'; g.winner = winner; g.dl = 0; g.end = num(now);
    const deltas = winner === null ? g.seats.map(() => 0) : C.scoreRound(g.hands, winner);
    g.res = { why, deltas: deltas.map((d) => (Object.is(d, -0) ? 0 : d)) };
  }
  /** 僵局：只比還在場上的座位（被移出的座位手牌已收回，不能算 0 點贏） */
  function stalemateWinner(g) {
    let best = -1;
    for (const i of active(g)) {
      if (best < 0) { best = i; continue; }
      const a = C.handPoints(g.hands[i]), b = C.handPoints(g.hands[best]);
      if (a < b || (a === b && g.hands[i].length < g.hands[best].length)) best = i;
    }
    return best;
  }
  function doDraw(g, now, tag) {
    if (g.tj && g.tj.offer) T.doPick(g, 0);                 /* 逾時還沒選卡：自動收下第一張 */
    const p = g.turn, drew = g.pool.length > 0;
    if (drew) { g.hands[p].push(g.pool.pop()); g.passes = 0; } else g.passes++;
    g.v++;
    g.last = { s: p, a: tag === 'timeout' ? 'timeout' : drew ? 'draw' : 'pass', n: drew ? 1 : 0, brk: 0, v: g.v };
    if (g.passes >= active(g).length) { g.stalemate = true; finish(g, stalemateWinner(g), 'stalemate', now); return; }
    setTurn(g, after(g, p), now);
  }
  function doPlay(g, next, now) {
    const p = g.turn, view = g.tj ? T.viewOf(g, p) : { table: g.table, hand: g.hands[p], iceBroken: g.ice[p], iceBreakPoints: g.iceBreakPoints };
    if (g.tj && g.tj.offer) return 'TJ_PICK';
    if (!isObj(next) || !Array.isArray(next.table) || !Array.isArray(next.hand)) return 'BAD_ARG';
    const nt = next.table.filter((m) => Array.isArray(m) && m.length), v = C.validateTurn(view, { table: nt, hand: next.hand });
    if (!v.ok) return v.code;
    const brk = C.brokenOriginals(g.table, nt).length, an = C.netAnim(g.table, nt);
    g.table = nt.map((m) => m.slice());
    g.hands[p] = next.hand.slice().sort((a, b) => a - b);
    g.ice[p] = true; g.passes = 0; g.v++;
    g.last = { s: p, a: 'play', n: v.played.length, brk, v: g.v, an: an.ms, sm: an.simple };
    if (!g.hands[p].length) finish(g, p, 'win', now);
    else setTurn(g, after(g, p), now + an.ms);          /* 其他人看過場動畫的時間不算下一位的：回合從動畫結束才開始（ts、dl 都往後挪） */
    return null;
  }

  /** 特鳩模式：抽卡二選一（回合繼續，時間不重算） */
  function doPick(g, k) {
    if (!g.tj) return 'BAD_ARG';
    const p = g.turn, e = T.doPick(g, k); if (e) return e;
    g.v++; g.last = { s: p, a: 'pick', n: 0, brk: 0, v: g.v };           /* 只公開「抽了卡」，不寫是哪一張 */
    return null;
  }
  /** 特鳩模式：用卡，回合直接結束；下一位的時間從用卡動畫結束才開始 */
  function doCard(g, a, now) {
    if (!g.tj) return 'BAD_ARG';
    const p = g.turn, r = T.doCard(g, a, outOf(g)); if (r.err) return r.err;
    const an = T.FX_MS[a.c] + C.ANIM.netLag;
    /* 只公開用了哪張卡、指定了誰：換掉或變色的是哪張牌、變成什麼顏色都不寫進 last */
    g.v++; g.last = { s: p, a: 'card', c: a.c, t: T.CARDS[a.c].target ? a.t : -1, n: 0, brk: 0, v: g.v, an };
    setTurn(g, T.next(g, p, outOf(g), r.again), now + an);
    return null;
  }

  /**
   * 牌局動作。a.t：
   *   play {v, table, hand}｜draw {v}：輪到的真人自己操作；上一手出牌的過場動畫（g.ts 之前）還沒結束時不能出（ANIM，容許 0.5 秒時鐘誤差）
   *   pick {v, k}｜card {v, c, tile?, color?, target?}：特鳩模式的抽卡二選一、用卡（用卡＝結束回合）
   *   bot {v, mv}：房主替電腦座位（含「電腦接管」的座位）送出；房主超過 8 秒沒動作時其他真人可代送；mv = core.aiChooseMove 的結果
   *   timeout {v}：有限時且已過期限，任何人都能代為執行「自動抽一張並結束回合」（同版本只會成功一次）
   *   decide {seat, choice:'hold'|'bot'|'remove'|'end'}：房主處理斷線滿 30 秒的玩家；
   *     hold＝擱置等玩家回來：座位保留、輪到他時不倒數，30 秒後再提醒房主一次（可一直重選）。舊版的 'wait' 視同 hold
   *   unhold {seat}：擱置中的玩家回來了，取消擱置（本人送；他在線時房內其他真人也能代送）
   *   reclaim：被電腦接管的玩家回來收回座位
   *   claimHost：房主斷線滿 30 秒時，由線上的真人接任房主（只為了讓有人能做決定）
   *   abort：房主直接結束對局（不計排行榜）
   *   round {gid, end?}：一局結束、整場還沒結束時開下一局（房主；房主 20 秒沒按時，線上的座位真人可代按）；
   *     end:true＝房主提前結束整場（以目前累計排名，不開下一局）
   *   next：對局（整場）結束後，房主帶大家回房間；整場打到一半也可以提前結束回房間
   */
  function act(room, uid, a, now, pres) {
    if (!room) return no('NOT_FOUND');
    if (!isObj(a)) return no('BAD_ARG');
    const r = clone(room), g = r.g;
    if (a.t === 'claimHost') {
      if (r.host === uid) return no('BAD_ARG');
      const inRoom = r.mem[uid] || seatOf(g, uid) >= 0;
      if (!inRoom || isOff(pres, uid, now)) return no('NOT_IN_ROOM');
      if (!offLong(pres, r.host, now)) return no('NOT_OFFLINE');
      r.host = uid; r.upd = now;
      return ok(r);
    }
    if (r.st !== 'play' || !g) return no('NO_GAME');
    if (a.t === 'next') {
      if (r.host !== uid) return no('NOT_HOST');
      if (g.status !== 'finished') return no('NOT_YET');
      for (const s of g.seats) if (s.k === 'h' && s.out) delete r.mem[s.uid];   /* 被移出的人不帶回房間 */
      if (!r.mem[r.host]) { const left = members(r); if (!left.length) return ok(null); r.host = left[0]; }
      r.st = 'lobby'; r.g = null; r.m = null; r.upd = now; unready(r);
      return ok(r);
    }
    if (a.t === 'round') {
      if (g.status !== 'finished') return no('NOT_YET');
      if (matchDone(r)) return no('MATCH_OVER');
      if (a.gid !== g.gid) return no('STALE');                    /* 同一局只開一次下一局（重送、兩人同時按） */
      const me = seatOf(g, uid);
      if (r.host !== uid && !(me >= 0 && !isOff(pres, uid, now) && now - g.end >= LIMITS.roundBackupMs)) return no('NOT_HOST');
      if (a.end === true && r.host !== uid) return no('NOT_HOST');
      recordRound(r);
      if (a.end === true) r.m.end = true;                         /* 房主提前結束整場：以目前累計分數排名 */
      if (r.m.end) { r.upd = now; return ok(r); }
      nextRound(r, now);
      r.upd = now;
      return ok(r);
    }
    if (g.status !== 'playing') return no('GAME_OVER');
    const me = seatOf(g, uid);
    switch (a.t) {
      case 'play': case 'draw': case 'pick': case 'card': {
        if (a.v !== g.v) return no('STALE');
        if (me < 0 || me !== g.turn || g.seats[me].ctl !== 'h') return no('NOT_YOUR_TURN');
        if (now < g.ts - LIMITS.animEarlyMs) return no('ANIM');
        if (g.dl && now > g.dl + LIMITS.timeGraceMs) return no('TIME_UP');
        if (held(g, me)) delete g.hold[me];                         /* 本人已經回來操作：擱置自動取消 */
        if (a.t === 'pick' || a.t === 'card') { const e = a.t === 'pick' ? doPick(g, a.k) : doCard(g, { c: a.c, tile: a.tile, color: a.color, t: a.target }, now); if (e) return no(e); break; }
        if (a.t === 'draw' && g.tj && g.tj.offer) return no('TJ_PICK');
        if (a.t === 'draw') doDraw(g, now, 'draw');
        else { const e = doPlay(g, a, now); if (e) return { ...no('BAD_MOVE'), rule: e, msg: ERR[e] || ERR.BAD_MOVE }; }
        break;
      }
      case 'bot': {
        if (a.v !== g.v) return no('STALE');
        /* 平常由房主替電腦出牌；房主的分頁卡住（背景、網路慢）超過 8 秒，房內其他真人也可以代送（一樣要通過驗證） */
        if (r.host !== uid && !(me >= 0 && now - g.ts >= LIMITS.botBackupMs)) return no('NOT_HOST');
        if (g.seats[g.turn].ctl !== 'b') return no('NOT_YOUR_TURN');
        if (now < g.ts - LIMITS.animEarlyMs) return no('ANIM');
        const mv = a.mv;
        if (isObj(mv) && (mv.action === 'pick' || mv.action === 'card')) { const e = mv.action === 'pick' ? doPick(g, mv.k) : doCard(g, mv, now); if (e) return no(e); }
        else if (isObj(mv) && mv.action === 'play') { const e = doPlay(g, mv, now); if (e) return { ...no('BAD_MOVE'), rule: e }; } else doDraw(g, now, 'draw');
        break;
      }
      case 'timeout': {
        if (a.v !== g.v) return no('STALE');
        if (!g.dl || now < g.dl) return no('NOT_YET');
        doDraw(g, now, 'timeout');
        break;
      }
      case 'decide': {
        if (r.host !== uid) return no('NOT_HOST');
        const s = g.seats[a.seat];
        if (!Number.isInteger(a.seat) || !s || s.k !== 'h' || s.out || s.ctl !== 'h') return no('BAD_ARG');
        if (!offLong(pres, s.uid, now)) return no('NOT_OFFLINE');
        if (a.choice === 'hold' || a.choice === 'wait') {
          g.hold = g.hold || {};
          g.hold[a.seat] = now + LIMITS.dropMs; delete g.wait[a.seat];
          if (g.turn === a.seat) g.dl = 0;                        /* 正輪到他：回合時間停住，回來才重新起算 */
        } else if (a.choice === 'bot') { s.ctl = 'b'; s.lv = r.cfg.bl; delete g.wait[a.seat]; unhold(g, a.seat, now); }
        else if (a.choice === 'remove') { removeSeat(g, a.seat, now); delete r.mem[s.uid]; }
        else if (a.choice === 'end') finish(g, null, 'abort', now);
        else return no('BAD_ARG');
        g.v++;
        break;
      }
      case 'unhold': {
        const seat = Number.isInteger(a.seat) ? a.seat : me, s = g.seats[seat];
        if (!s || s.k !== 'h' || s.out || !held(g, seat)) return no('BAD_ARG');
        if (seat !== me && (me < 0 || isOff(pres, s.uid, now))) return no('NOT_OFFLINE');
        unhold(g, seat, now);
        break;
      }
      case 'reclaim': {
        if (me < 0 || g.seats[me].ctl !== 'b') return no('BAD_ARG');
        g.seats[me].ctl = 'h'; delete g.wait[me]; g.v++;
        break;
      }
      case 'abort': {
        if (r.host !== uid) return no('NOT_HOST');
        finish(g, null, 'abort', now); g.v++;
        break;
      }
      default: return no('BAD_ARG');
    }
    recordRound(r);
    r.upd = now;
    return ok(r);
  }

  /** 移出座位：手牌洗回牌堆（用牌局種子＋版本號洗，各裝置結果一致），輪到他就換下一位；剩一位就由他獲勝 */
  function removeSeat(g, seat, now) {
    const s = g.seats[seat];
    s.out = true; delete g.wait[seat]; if (g.hold) delete g.hold[seat];
    g.pool = C.shuffle(g.pool.concat(g.hands[seat]), C.mulberry32((g.seed + g.v * 7919) >>> 0));
    g.hands[seat] = []; g.passes = 0;
    if (g.tj) T.drop(g, seat);
    const left = active(g);
    if (left.length < LIMITS.minSeats) { finish(g, left[0], 'forfeit', now); return; }
    if (g.turn === seat) setTurn(g, after(g, seat), now);
  }

  /* ───────── 表情（只存在線紀錄 pres[uid].em = {e, t}，同一欄位覆寫） ───────── */
  /**
   * 這次在線名單更新裡該播哪些表情：{seen 每人最後看過的時間, show:[{uid, e}]}。
   * seen 傳 null＝剛進房／重新整理，已經在的只記時間不播；自己的略過（送出當下已顯示）；斷線回來才看到的舊表情（超過 5 秒）不播。
   */
  function newReactions(pres, seen, me, now) {
    const next = { ...(seen || {}) }, show = [];
    for (const u of Object.keys(pres || {})) {
      const em = pres[u] && pres[u].em;
      if (u === me || !isObj(em) || typeof em.t !== 'number' || em.t > now + LIMITS.emojiFreshMs || em.t <= (next[u] || 0)) continue;
      next[u] = em.t;
      if (seen && now - em.t <= LIMITS.emojiFreshMs) show.push({ uid: u, e: em.e });
    }
    return { seen: next, show };
  }

  /* ───────── 斷線狀態（給畫面用） ───────── */
  /** 回傳每個真人座位的斷線資訊：{seat, uid, ms, left(剩幾秒保留), ask(是否該請房主決定), hold(擱置中), hl(擱置提醒剩幾秒)} */
  function dropInfo(g, pres, now) {
    if (!g || g.status !== 'playing') return [];
    const out = [];
    g.seats.forEach((s, i) => {
      if (s.k !== 'h' || s.out || s.ctl !== 'h') return;
      const o = isOff(pres, s.uid, now); if (!o) return;
      const left = Math.max(0, Math.ceil((LIMITS.dropMs - o.ms) / 1000)), hold = held(g, i);
      const until = hold ? g.hold[i] : (g.wait && g.wait[i]) || 0;
      out.push({ seat: i, uid: s.uid, n: s.n, ms: o.ms, left, ask: o.ms >= LIMITS.dropMs && now >= until, hold, hl: hold ? Math.max(0, Math.ceil((until - now) / 1000)) : 0 });
    });
    return out;
  }

  function clone(room) { return room ? JSON.parse(JSON.stringify(room)) : room; }

  const RKO = {
    LIMITS, ROOMS, ICE_OPTS, TIME_OPTS, ROUND_OPTS, DEFAULT_CFG, firstSeat, matchTotals, matchDone, normMatch, ERR, isRoomId, roomName, normCfg, normRoom, normGame, toDb, arr,
    members, humans, botCount, seatOf, active, held, isOff, offLong, offMs, isTj, tjReady, joinRoom, leaveRoom, setReady, setCfg, kick, cleanup, startGame, act, dropInfo, newReactions,
    cleanName,
  };
  if (typeof module === 'object' && module.exports) module.exports = RKO;
  else root.RummikubOnline = RKO;
})(typeof window !== 'undefined' ? window : globalThis);
