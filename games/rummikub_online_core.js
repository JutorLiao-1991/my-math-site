/* 鳩特拉密連線版：房間與牌局的「純函式」狀態機（無 UI／網路依賴，Node 測試與瀏覽器共用）。
   每個動作都是 (room, 參數, now, pres) → {ok:true, room} 或 {ok:false, code}。
   瀏覽器端把它放進 Firebase 即時資料庫的 transaction 裡執行：同一時間只有一個動作能成功寫入，
   加上 g.v（牌局版本號）比對，舊畫面送出的動作一律被拒，所以各裝置不會分岔。
   之後若改成 Cloud Functions 權威端，也只要在伺服器上跑同一份 reduce。
   開房方式比照鳩特五子棋／鳩特花牌：固定三間房（r1～r3），大廳直接列出房間狀態，按「加入」就進房；
   空房由第一個加入的人建立並成為房主，房內每位真人按「準備」後房主才能開始。
   房間資料（rk_rooms/r1～r3）：
     { id, host, st:'lobby'|'play', seq, upd, cfg:{ice,tl,fill,bots,bl}, mem:{uid:{n,j 加入順序,rd 已準備,at 加入時間}}, gid, g? }
   牌局 g：
     { gid, v, seed, seats:[{k:'h'|'b', uid?, n, lv?, ctl:'h'|'b', out}], hands, pool, table, ice,
       iceBreakPoints, tl, turn, ts, dl, passes, status:'playing'|'finished', winner, stalemate, res?, last?, wait? }
   pres（rk_pres/房間）：{uid:{on:bool, t:最後狀態改變的伺服器時間}}，用來判斷斷線多久。 */
(function (root) {
  'use strict';
  const C = root.RummikubCore || (typeof require === 'function' ? require('./rummikub_core.js') : null);

  /* staleMs：大廳裡離線超過 90 秒的人由看大廳的裝置清掉（同五子棋／花牌）；playStaleMs：對局中全部真人都離線超過 2 分鐘就收掉房間 */
  const LIMITS = Object.freeze({ maxSeats: 4, minSeats: 2, dropMs: 30000, timeGraceMs: 1500, botBackupMs: 8000, nameMax: 8, staleMs: 90000, playStaleMs: 120000 });
  /* 房名集中在這裡：只改顯示名稱（id r1～r3 與資料庫規則都不用動），大廳、房內、上方資訊列都從這裡讀 */
  const ROOM_NAMES = { r1: '一號房', r2: '二號房', r3: '三號房' };
  const ROOMS = Object.freeze(['r1', 'r2', 'r3'].map((id) => Object.freeze({ id, name: ROOM_NAMES[id] })));
  const ROOM_RE = /^r[1-3]$/;
  const ICE_OPTS = [30, 0], TIME_OPTS = [30, 60, 0];
  const BOT_LV = C.BOT_STAGES.map((b) => b.id);
  const DEFAULT_CFG = Object.freeze({ ice: 30, tl: 60, fill: true, bots: 3, bl: 'mid' });

  const ERR = {
    NOT_FOUND: '這個房間已經關閉了。',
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
    NOT_OFFLINE: '這位玩家已經回來了。',
    BAD_ARG: '資料格式不正確。',
    BAD_MOVE: '這手牌不合規則。',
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
    const last = isObj(g.last) ? { s: num(g.last.s, -1), a: String(g.last.a || ''), n: num(g.last.n), brk: num(g.last.brk), v: num(g.last.v) } : null;
    const wait = {};
    if (isObj(g.wait)) for (const k of Object.keys(g.wait)) if (/^\d$/.test(k)) wait[k] = num(g.wait[k]);
    return {
      gid: num(g.gid), v: num(g.v), seed: num(g.seed), seats,
      hands: arrN(g.hands, n).map(tiles), pool: tiles(g.pool), table: arr(g.table).map(tiles).filter((m) => m.length),
      ice: arrN(g.ice, n).map((x) => x === true), iceBreakPoints: ICE_OPTS.includes(g.iceBreakPoints) ? g.iceBreakPoints : 30,
      tl: TIME_OPTS.includes(g.tl) ? g.tl : 0, turn: num(g.turn), ts: num(g.ts), dl: num(g.dl), passes: num(g.passes),
      status: g.status === 'finished' ? 'finished' : 'playing', winner: Number.isInteger(g.winner) ? g.winner : null,
      stalemate: g.stalemate === true, res, last, wait, end: num(g.end),
    };
  }

  /** 讀回的房間資料 → 正規化的深拷貝；不是房間（null、亂資料）回傳 null */
  function normRoom(r) {
    if (!isObj(r) || typeof r.host !== 'string') return null;
    const mem = {};
    if (isObj(r.mem)) for (const uid of Object.keys(r.mem)) { const m = r.mem[uid]; if (isObj(m)) mem[uid] = { n: cleanName(m.n) || '玩家', j: num(m.j), rd: m.rd === true, at: num(m.at) }; }
    const g = r.st === 'play' ? normGame(r.g) : null;
    return { id: String(r.id || ''), host: r.host, st: g ? 'play' : 'lobby', seq: num(r.seq), upd: num(r.upd), cfg: normCfg(r.cfg), mem, gid: num(r.gid), g };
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

  /** 加入固定房間；房間是空的就由這位玩家建立並當房主（cfg 是他上次用的設定） */
  function joinRoom(room, { rid, uid, name, now, cfg }) {
    const n = cleanName(name) || '玩家';
    if (!room) {
      if (!isRoomId(rid)) return no('BAD_ROOM');
      return ok({ id: rid, host: uid, st: 'lobby', seq: 1, upd: now, cfg: normCfg(cfg), mem: { [uid]: { n, j: 0, rd: false, at: now } }, gid: 0, g: null }, { created: true });
    }
    const r = clone(room);
    if (r.st === 'play' && r.g.seats.some((s) => s.k === 'h' && s.uid === uid && s.out)) return no('REMOVED');
    if (r.mem[uid]) { r.mem[uid].n = n; r.mem[uid].at = now; r.upd = now; return ok(r, { rejoin: true }); }
    if (r.st === 'play') {
      if (seatOf(r.g, uid) >= 0) { r.mem[uid] = { n, j: r.seq++, rd: false, at: now }; r.upd = now; return ok(r, { rejoin: true }); }
      return no('STARTED');
    }
    if (members(r).length >= LIMITS.maxSeats) return no('FULL');
    r.mem[uid] = { n, j: r.seq++, rd: false, at: now }; r.upd = now;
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

  /** 房主改設定：其他人的「準備」會被取消，確認過新設定再重新準備 */
  function setCfg(room, uid, patch, now) {
    if (!room) return no('NOT_FOUND');
    if (room.host !== uid) return no('NOT_HOST');
    if (room.st !== 'lobby') return no('NOT_LOBBY');
    if (!isObj(patch)) return no('BAD_ARG');
    const merged = { ...room.cfg, ...patch }, c = normCfg(merged);
    for (const k of Object.keys(patch)) if (c[k] !== patch[k]) return no('BAD_ARG');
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

  function startGame(room, uid, { seed, now, pres }) {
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
    const r = clone(room);
    r.gid = room.gid + 1;
    r.st = 'play';
    r.upd = now;
    r.g = {
      /* 30 點破冰關閉＝完全不受破冰限制（第一手就能接桌上的牌），所以一開局就視為全員已破冰 */
      gid: r.gid, v: 0, seed, seats, hands: base.hands, pool: base.pool, table: [], ice: base.iceBroken.map(() => !room.cfg.ice),
      iceBreakPoints: room.cfg.ice, tl: room.cfg.tl, turn: 0, ts: now, dl: 0, passes: 0,
      status: 'playing', winner: null, stalemate: false, res: null, last: null, wait: {},
    };
    setTurn(r.g, Math.floor(rng() * n), now);
    return ok(r);
  }

  /* ───────── 牌局 ───────── */
  function setTurn(g, seat, now) { g.turn = seat; g.ts = now; g.dl = g.tl ? now + g.tl * 1000 : 0; }
  function nextSeat(g, from) {
    const n = g.seats.length;
    for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (!g.seats[i].out) return i; }
    return from;
  }
  /** 結束對局；end 記下結束時間（伺服器時間），排行榜用它決定這局算哪一季，房內每台裝置都會寫進同一季 */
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
    const p = g.turn, drew = g.pool.length > 0;
    if (drew) { g.hands[p].push(g.pool.pop()); g.passes = 0; } else g.passes++;
    g.v++;
    g.last = { s: p, a: tag === 'timeout' ? 'timeout' : drew ? 'draw' : 'pass', n: drew ? 1 : 0, brk: 0, v: g.v };
    if (g.passes >= active(g).length) { g.stalemate = true; finish(g, stalemateWinner(g), 'stalemate', now); return; }
    setTurn(g, nextSeat(g, p), now);
  }
  function doPlay(g, next, now) {
    const p = g.turn, view = { table: g.table, hand: g.hands[p], iceBroken: g.ice[p], iceBreakPoints: g.iceBreakPoints };
    if (!isObj(next) || !Array.isArray(next.table) || !Array.isArray(next.hand)) return 'BAD_ARG';
    const nt = next.table.filter((m) => Array.isArray(m) && m.length), v = C.validateTurn(view, { table: nt, hand: next.hand });
    if (!v.ok) return v.code;
    const brk = C.brokenOriginals(g.table, nt).length;
    g.table = nt.map((m) => m.slice());
    g.hands[p] = next.hand.slice().sort((a, b) => a - b);
    g.ice[p] = true; g.passes = 0; g.v++;
    g.last = { s: p, a: 'play', n: v.played.length, brk, v: g.v };
    if (!g.hands[p].length) finish(g, p, 'win', now);
    else setTurn(g, nextSeat(g, p), now);
    return null;
  }

  /**
   * 牌局動作。a.t：
   *   play {v, table, hand}｜draw {v}：輪到的真人自己操作
   *   bot {v, mv}：房主替電腦座位（含「電腦接管」的座位）送出；房主超過 8 秒沒動作時其他真人可代送；mv = core.aiChooseMove 的結果
   *   timeout {v}：有限時且已過期限，任何人都能代為執行「自動抽一張並結束回合」（同版本只會成功一次）
   *   decide {seat, choice:'wait'|'bot'|'remove'|'end'}：房主處理斷線滿 30 秒的玩家
   *   reclaim：被電腦接管的玩家回來收回座位
   *   claimHost：房主斷線滿 30 秒時，由線上的真人接任房主（只為了讓有人能做決定）
   *   abort：房主直接結束對局（不計排行榜）
   *   next：對局結束後，房主帶大家回房間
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
      r.st = 'lobby'; r.g = null; r.upd = now; unready(r);
      return ok(r);
    }
    if (g.status !== 'playing') return no('GAME_OVER');
    const me = seatOf(g, uid);
    switch (a.t) {
      case 'play': case 'draw': {
        if (a.v !== g.v) return no('STALE');
        if (me < 0 || me !== g.turn || g.seats[me].ctl !== 'h') return no('NOT_YOUR_TURN');
        if (g.dl && now > g.dl + LIMITS.timeGraceMs) return no('TIME_UP');
        if (a.t === 'draw') doDraw(g, now, 'draw');
        else { const e = doPlay(g, a, now); if (e) return { ...no('BAD_MOVE'), rule: e }; }
        break;
      }
      case 'bot': {
        if (a.v !== g.v) return no('STALE');
        /* 平常由房主替電腦出牌；房主的分頁卡住（背景、網路慢）超過 8 秒，房內其他真人也可以代送（一樣要通過驗證） */
        if (r.host !== uid && !(me >= 0 && now - g.ts >= LIMITS.botBackupMs)) return no('NOT_HOST');
        if (g.seats[g.turn].ctl !== 'b') return no('NOT_YOUR_TURN');
        const mv = a.mv;
        if (isObj(mv) && mv.action === 'play') { const e = doPlay(g, mv, now); if (e) return { ...no('BAD_MOVE'), rule: e }; } else doDraw(g, now, 'draw');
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
        if (a.choice === 'wait') g.wait[a.seat] = now + LIMITS.dropMs;
        else if (a.choice === 'bot') { s.ctl = 'b'; s.lv = r.cfg.bl; delete g.wait[a.seat]; }
        else if (a.choice === 'remove') { removeSeat(g, a.seat, now); delete r.mem[s.uid]; }
        else if (a.choice === 'end') finish(g, null, 'abort', now);
        else return no('BAD_ARG');
        g.v++;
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
    r.upd = now;
    return ok(r);
  }

  /** 移出座位：手牌洗回牌堆（用牌局種子＋版本號洗，各裝置結果一致），輪到他就換下一位；剩一位就由他獲勝 */
  function removeSeat(g, seat, now) {
    const s = g.seats[seat];
    s.out = true; delete g.wait[seat];
    g.pool = C.shuffle(g.pool.concat(g.hands[seat]), C.mulberry32((g.seed + g.v * 7919) >>> 0));
    g.hands[seat] = []; g.passes = 0;
    const left = active(g);
    if (left.length < LIMITS.minSeats) { finish(g, left[0], 'forfeit', now); return; }
    if (g.turn === seat) setTurn(g, nextSeat(g, seat), now);
  }

  /* ───────── 斷線狀態（給畫面用） ───────── */
  /** 回傳每個真人座位的斷線資訊：{seat, uid, ms, left(剩幾秒保留), ask(是否該請房主決定)} */
  function dropInfo(g, pres, now) {
    if (!g || g.status !== 'playing') return [];
    const out = [];
    g.seats.forEach((s, i) => {
      if (s.k !== 'h' || s.out || s.ctl !== 'h') return;
      const o = isOff(pres, s.uid, now); if (!o) return;
      const left = Math.max(0, Math.ceil((LIMITS.dropMs - o.ms) / 1000)), until = g.wait[i] || 0;
      out.push({ seat: i, uid: s.uid, n: s.n, ms: o.ms, left, ask: o.ms >= LIMITS.dropMs && now >= until });
    });
    return out;
  }

  /* ───────── 排行榜 ───────── */
  /** 對局結束後要記錄的真人成績（中止的對局不計；被移出者記一場未勝） */
  function rankRows(g) {
    if (!g || g.status !== 'finished' || !g.res || g.res.why === 'abort') return [];
    return g.seats.map((s, i) => ({ s, i })).filter((x) => x.s.k === 'h' && x.s.uid)
      .map(({ s, i }) => ({ uid: s.uid, n: s.n, win: g.winner === i, delta: s.out ? 0 : num(g.res.deltas[i]) }));
  }
  const rankKey = (rid, gid, seed) => `${rid}_${gid}_${seed}`;
  /** rec = {n, w 勝場, g 對局數, p 積分（零和累計）, t 最近一局的結束時間, lk 最近記過的對局}；同一局重複送出不會重複計 */
  function applyRank(rec, { n, win, delta, key, now, at }) {
    const r = isObj(rec) ? rec : {};
    const lk = arr(r.lk).filter((x) => typeof x === 'string');
    if (lk.includes(key)) return null;
    return { n: cleanName(n) || cleanName(r.n) || '玩家', w: num(r.w) + (win ? 1 : 0), g: num(r.g) + 1, p: num(r.p) + num(delta), t: num(at) || now, lk: lk.concat(key).slice(-8) };
  }
  const winRate = (x) => (x.g ? Math.round((x.w / x.g) * 100) : 0);
  /** 排名：積分高者在前；同分比勝場、勝率、對局數少者 */
  function sortRank(list) {
    return list.filter((x) => isObj(x) && num(x.g) > 0).map((x) => ({ ...x, w: num(x.w), g: num(x.g), p: num(x.p) }))
      .sort((a, b) => b.p - a.p || b.w - a.w || winRate(b) - winRate(a) || a.g - b.g);
  }

  function clone(room) { return room ? JSON.parse(JSON.stringify(room)) : room; }

  const RKO = {
    LIMITS, ROOMS, ICE_OPTS, TIME_OPTS, DEFAULT_CFG, ERR, isRoomId, roomName, normCfg, normRoom, normGame, toDb, arr,
    members, humans, botCount, seatOf, active, isOff, offLong, offMs, joinRoom, leaveRoom, setReady, setCfg, kick, cleanup, startGame, act, dropInfo,
    rankRows, rankKey, applyRank, sortRank, winRate, cleanName,
  };
  if (typeof module === 'object' && module.exports) module.exports = RKO;
  else root.RummikubOnline = RKO;
})(typeof window !== 'undefined' ? window : globalThis);
