/* 鳩特立直麻將線上對戰：房間與計時的純函式（不碰網路、不碰畫面，瀏覽器與 Node 測試共用）。設計見 firebase/RIICHI_ONLINE.md。
   規則全部交給 riichi_core.js；這裡只決定「誰坐哪裡、輪到誰的裝置送什麼、時間到了怎麼辦、斷線換誰打」。
   每個動作都是 (room, …) → {ok:true, room}（room 是 null＝清空房間）或 {ok:false, code}，不會改動傳入的 room。
   連線層（riichi_net.js）把它放進 Firebase 交易裡執行；以後要換成伺服器版，這個檔案可以原封不動搬過去。

   房間 mj_rooms/{r1～r3}：
     id、ver 牌局格式版本、host 房主、st：'wait' 等待｜'play' 對局｜'over' 整場結束、upd 最後變動的時間、rnd 目前第幾局（給大廳看）
     cfg {len 場長, fill 電腦補位, lv 電腦難度, tm 思考時間, aka 赤寶牌, kuitan 食斷, bust 飛, multi 一炮多響}
     mem {代號: {n 名字, j 加入順序, rd 準備, out 對局中離開}}
     seats 四個座位：{k 'h'真人｜'b'電腦, uid, n, ctl 現在由誰操作 'h'｜'b', why 為什麼換電腦 off 斷線｜slow 逾時｜left 離開, rv 這一局剩下的備用毫秒, miss 連續逾時, nx 按過下一局, ico 哪一隻刺蝟}
     g 牌局（資料庫裡存成一段文字，見 pack）、last {from, v, a} 剛剛的動作、cut 上一次打牌的時間、ts 這一步開始、dl 截止（都是伺服器時間）、gid 這一場的代號
   手牌與牌山都在 g 裡，沒有加密。畫面一律經過 frame()，只拿得到自己該看到的部分。 */
(function (root) {
  'use strict';
  const C = root.RiichiCore || (typeof require === 'function' ? require('./riichi_core.js') : null);
  const VER = 1, N = 4;
  const ROOMS = Object.freeze([['r1', '一號房'], ['r2', '二號房'], ['r3', '三號房']].map(([id, name]) => Object.freeze({ id, name })));
  const NOTICE = '好友同樂，手牌資料未加密';
  const T = Object.freeze({
    hold: 650,          /* 每次打牌後固定停這麼久才輪到下一家，看不出剛才有沒有人在考慮 */
    late: 1500, bot: 3000,   /* 備援：時間到了，每一順位多等 1.5 秒；電腦座位沒人送，每一順位多等 3 秒 */
    drop: 30000, stale: 90000, empty: 120000, idle: 600000,   /* 斷線 30 秒換電腦；等待中離線 90 秒移出；真人全離線 2 分鐘收房；10 分鐘沒動靜清空 */
    end: 15000, miss: 2, nameMax: 8, minHumans: 2,
  });
  const TIMES = Object.freeze({ slow: [15000, 30000], std: [8000, 20000], fast: [5000, 10000] });   /* [每一步, 每一局的備用] */
  const OPTS = Object.freeze({ len: ['one', 'east', 'south'], fill: [true, false], lv: ['easy', 'mid', 'hard'], tm: ['slow', 'std', 'fast'], aka: [true, false], kuitan: [true, false], bust: [true, false], multi: [true, false] });
  const DEFAULT = Object.freeze({ len: 'east', fill: true, lv: 'mid', tm: 'std', aka: true, kuitan: true, bust: true, multi: true });
  const ERR = {
    BAD_ROOM: '沒有這個房間。', BAD_NAME: '請先輸入名字。', VERSION: '網頁版本和這間房不同，請重新整理。', FULL: '房間已滿。', PLAYING: '這間房正在對局，請等這一場結束。', GONE: '房間已經清空了。',
    NOT_IN: '你不在這間房裡。', NOT_HOST: '只有房主可以這麼做。', NOT_WAIT: '對局已經開始了。', NEED: '至少要 2 位真人才能開始。', NEED_FULL: '沒有開電腦補位，要 4 位真人才能開始。', NOT_READY: '還有人沒按準備。', AWAY: '有人離線，請等對方回來，或先移出房間。',
    NO_GAME: '目前沒有對局。', STALE: '慢了一步，已經更新成最新的牌局。', TAKEN: '現在由電腦代打，按「我回來了」拿回座位。', EARLY: '時間還沒到。', NOTHING: '', OLD: '',
  };
  const no = (code) => ({ ok: false, code, msg: ERR[code] === undefined ? '這個動作現在不能做。' : ERR[code] }), yes = (room) => ({ ok: true, room });
  const isRoom = (id) => ROOMS.some((r) => r.id === id), isUid = (u) => typeof u === 'string' && /^u[a-z0-9]{8,24}$/.test(u);
  const roomName = (id) => (ROOMS.find((r) => r.id === id) || { name: '' }).name;
  /** 名字：去掉控制字元與 HTML，最多 8 個字（一個字算一個，表情符號不會被切一半） */
  const cleanName = (s) => [...String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"'`]/g, '').trim()].slice(0, T.nameMax).join('').trim();
  function cleanCfg(c) { const out = {}; for (const k of Object.keys(OPTS)) out[k] = c && OPTS[k].includes(c[k]) ? c[k] : DEFAULT[k]; return out; }
  const rulesOf = (cfg) => C.makeRules({ length: cfg.len, aka: cfg.aka ? { m: 1, p: 1, s: 1 } : { m: 0, p: 0, s: 0 }, kuitan: cfg.kuitan, bust: cfg.bust, multiRon: cfg.multi });

  /* ───────── 存進資料庫的樣子 ───────── */
  /* 牌局存成一段文字：Firebase 會刪掉空陣列與空值，存成物件讀回來就壞了。規則由 cfg 推得出來、牌山兩個字一張，都不用重複存 */
  const pack = (g) => { const { rules, ...x } = g; return JSON.stringify({ ...x, wall: g.wall.join('') }).replace(/"/g, "'"); };
  function unpack(text, cfg) { const g = JSON.parse(text.replace(/'/g, '"')); return { ...g, wall: g.wall.match(/../g), rules: rulesOf(cfg) }; }
  const toDb = (r) => r && { ...r, ...(r.g ? { g: pack(r.g) } : {}) };
  /** 從資料庫讀回來；不是完整的房間（被改壞、舊資料）就當作空房 */
  function fromDb(x) {
    if (!x || typeof x !== 'object' || !isRoom(x.id) || !x.mem || typeof x.mem !== 'object') return null;
    try {
      const mem = {}; for (const [u, m] of Object.entries(x.mem)) if (isUid(u) && m && cleanName(m.n)) mem[u] = { n: cleanName(m.n), j: +m.j || 0, rd: m.rd === true, ...(m.out ? { out: 1 } : {}) };
      if (!Object.keys(mem).length) return null;
      const r = { ...x, ver: +x.ver || 0, mem, cfg: cleanCfg(x.cfg), upd: +x.upd || 0, host: mem[x.host] ? x.host : members({ mem })[0] };
      if (r.ver !== VER) { delete r.g; return r; }                       /* 別的版本：只看得到名單，不解讀牌局 */
      if (r.st === 'wait') { delete r.g; delete r.seats; return r; }
      if (typeof x.g !== 'string' || !Array.isArray(x.seats) || x.seats.length !== N) return null;
      r.g = unpack(x.g, r.cfg); if (r.g.wall.length !== 136 || r.g.hands.length !== N) return null;
      for (let i = 0; i < N; i++) C.viewOf(r.g, i);
      return r;
    } catch (_) { return null; }
  }
  /** 改之前先複製會動到的部分 */
  const copy = (r) => ({ ...r, mem: Object.fromEntries(Object.entries(r.mem).map(([k, v]) => [k, { ...v }])), ...(r.seats ? { seats: r.seats.map((s) => ({ ...s })) } : {}) });

  /* ───────── 查詢 ───────── */
  const members = (r) => Object.keys(r.mem).sort((a, b) => r.mem[a].j - r.mem[b].j || (a < b ? -1 : 1));
  const seatOf = (r, uid) => (r && r.seats ? r.seats.findIndex((s) => s.k === 'h' && s.uid === uid) : -1);
  const inRoom = (r, uid) => !!r && !!r.mem[uid] && (r.st === 'play' ? seatOf(r, uid) >= 0 : !r.mem[uid].out);
  /** 斷線多久（毫秒）；在線或還沒有紀錄是 -1。pres＝{代號: {on, t}} */
  const offMs = (pres, uid, now) => { const p = pres && pres[uid]; return p && p.on === false ? Math.max(0, now - p.t) : -1; };
  /** 能幫忙送出動作的裝置：房主最先，其他依座位順序；知道已經斷線的不算 */
  function helpers(r, now, pres, me) {
    const on = (u) => u === me || offMs(pres, u, now) < 0, all = r.seats ? r.seats.filter((s) => s.k === 'h').map((s) => s.uid) : members(r);
    return [r.host, ...all.filter((u) => u !== r.host)].filter((u) => r.mem[u] && !r.mem[u].out && on(u));
  }
  /** 立直後沒有別的選擇：直接打出剛摸的牌 */
  const forced = (g) => g.phase === 'act' && !!g.riichi[g.turn] && !g.opt.tsumo && !g.opt.kan.length;
  const deciders = (r) => (r.g.phase === 'act' || r.g.phase === 'call' ? C.waiting(r.g) : []);

  /* ───────── 等待中：進房、準備、設定、開始 ───────── */
  function join(room, { rid, uid, name, now }) {
    const n = cleanName(name); if (!isRoom(rid) || !isUid(uid)) return no('BAD_ROOM'); if (!n) return no('BAD_NAME');
    if (!room) return yes({ id: rid, ver: VER, host: uid, st: 'wait', upd: now, cfg: { ...DEFAULT }, mem: { [uid]: { n, j: 0, rd: false } } });
    if (room.ver !== VER) return no('VERSION');
    if (inRoom(room, uid)) return room.st === 'play' ? back(room, uid, now) : yes(room);
    if (room.st !== 'wait') return no('PLAYING');
    if (members(room).length >= N) return no('FULL');
    const r = copy(room); r.mem[uid] = { n, j: Math.max(...Object.values(r.mem).map((m) => m.j)) + 1, rd: false }; r.upd = now; return yes(r);
  }
  /** 房主離開或斷線太久：由最早加入、還在的真人接手 */
  function passHost(r, ok = () => true) { const list = members(r).filter((u) => !r.mem[u].out); if (list.includes(r.host) && ok(r.host)) return; r.host = list.filter((u) => u !== r.host).find(ok) || list[0] || r.host; }
  function leave(room, uid, now) {
    if (!room || !room.mem[uid]) return no('NOT_IN');
    const r = copy(room); r.upd = now;
    if (r.st !== 'play') { delete r.mem[uid]; if (!members(r).some((u) => !r.mem[u].out)) return yes(null); passHost(r); return yes(r); }
    const s = r.seats[seatOf(r, uid)]; r.mem[uid].out = 1; if (s) { s.ctl = 'b'; s.why = 'left'; }
    if (!members(r).some((u) => !r.mem[u].out)) return yes(null);       /* 真人都走了：收房，這一場不算 */
    passHost(r); return yes(r);
  }
  function waiting(room, uid, host) { return !room ? no('GONE') : !room.mem[uid] ? no('NOT_IN') : room.st !== 'wait' ? no('NOT_WAIT') : host && room.host !== uid ? no('NOT_HOST') : null; }
  function ready(room, uid, on, now) { const e = waiting(room, uid); if (e) return e; const r = copy(room); r.mem[uid].rd = !!on; r.upd = now; return yes(r); }
  function setCfg(room, uid, patch, now) {
    const e = waiting(room, uid, true); if (e) return e;
    const r = copy(room); r.cfg = cleanCfg({ ...r.cfg, ...patch }); r.upd = now; for (const u of Object.keys(r.mem)) if (u !== uid) r.mem[u].rd = false; return yes(r);
  }
  function kick(room, uid, target, now) { const e = waiting(room, uid, true); if (e) return e; if (uid === target || !room.mem[target]) return no('NOT_IN'); const r = copy(room); delete r.mem[target]; r.upd = now; return yes(r); }
  /** 現在能不能開始；可以就回傳 '' */
  function cannotStart(room, now, pres) {
    const list = members(room); if (list.length < T.minHumans) return 'NEED'; if (!room.cfg.fill && list.length < N) return 'NEED_FULL';
    if (list.some((u) => !room.mem[u].rd)) return 'NOT_READY'; if (list.some((u) => u !== room.host && offMs(pres, u, now) >= 0)) return 'AWAY'; return '';
  }
  /** seed：四個 32 位元亂數（按開始的那台裝置產生） */
  function start(room, uid, { seed, now, pres }) {
    const e = waiting(room, uid, true); if (e) return e; const w = cannotStart(room, now, pres); if (w) return no(w);
    const r = copy(room), list = members(r).map((u) => ({ k: 'h', uid: u, n: r.mem[u].n, ctl: 'h', miss: 0 })); for (let i = 0; list.length < N; i++) list.push({ k: 'b', n: '', ico: i, ctl: 'b' });
    let x = seed[1] >>> 0; for (let i = N - 1; i > 0; i--) { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; const j = Math.floor(x / 4294967296 * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    r.seats = list; r.st = 'play'; r.gid = now; r.cut = 0; r.g = C.newGame({ seed, dealer: seed[0] % N, rules: rulesOf(r.cfg) }); r.last = { from: 0, v: r.g.v, a: { t: 'start' } };
    fresh(r); stamp(r, now); r.upd = now; return yes(r);
  }

  /* ───────── 對局 ───────── */
  function fresh(r) { for (const s of r.seats) { s.rv = TIMES[r.cfg.tm][1]; s.nx = 0; } r.rnd = C.roundName(r.g) + (r.g.honba ? ` ${r.g.honba} 本場` : ''); }
  /** 進到新的一步：訂下從什麼時候開始、什麼時候截止 */
  function stamp(r, now) {
    const g = r.g, think = TIMES[r.cfg.tm][0];
    if (g.phase === 'over') { r.st = 'over'; r.ts = now; r.dl = 0; for (const u of Object.keys(r.mem)) r.mem[u].rd = false; return; }
    if (g.phase === 'end') { const y = Math.max(0, ...g.result.winners.map((w) => (w.yakuman || w.limit === '累計役滿' ? w.yaku.length : 0))); r.ts = now + (y ? 10000 + 4000 * Math.min(y, 3) : 3000); r.dl = r.ts + T.end; return; }   /* 先留時間給演出 */
    if (g.phase === 'call') { r.ts = now; r.dl = now + think; return; }
    r.ts = Math.max(now, (r.cut || 0) + T.hold); r.dl = r.ts + (forced(g) ? 1500 : think + r.seats[g.turn].rv);
  }
  const slim = (a) => { const o = { t: a.t }; for (const k of ['seat', 'p', 'm', 'riichi']) if (a[k] !== undefined) o[k] = a[k]; return o; };
  function commit(r, g, a, now) {
    const from = r.g.v; r.last = { from, v: g.v, a: slim(a) }; r.upd = now; if (a.t === 'discard' || (a.t === 'kan' && g.last && g.last.kind === 'kakan')) r.cut = now;
    r.g = g; if (g.v !== from) stamp(r, now); return yes(r);
  }
  /** v 是送出動作那台裝置看到的版本。比資料庫新＝本機還沒更新（OLD，連線層會原樣寫回再重試）；比資料庫舊＝真的過期 */
  const check = (room, v) => (!room ? no('GONE') : room.st !== 'play' ? no('NO_GAME') : v > room.g.v ? no('OLD') : v < room.g.v ? no('STALE') : null);
  /** 真人自己的動作。a＝{v, t, …}；{t:'next'} 是按下一局 */
  function act(room, uid, a, now, seed) {
    const e = check(room, a.v); if (e) return e; const i = seatOf(room, uid); if (i < 0) return no('NOT_IN');
    const r = copy(room), s = r.seats[i];
    if (a.t === 'next') { if (r.g.phase !== 'end') return no('STALE'); if (s.nx) return no('NOTHING'); s.nx = 1; s.miss = 0; r.upd = now; return r.seats.every((x) => x.k === 'b' || x.ctl === 'b' || x.nx) ? deal(r, now, seed) : yes(r); }
    if (s.ctl !== 'h') return no('TAKEN');
    const { v, ...b } = a, x = C.apply(r.g, { ...b, seat: i }); if (!x.ok) return no(x.code);
    s.miss = 0; if (r.g.phase === 'act') s.rv = Math.max(0, s.rv - Math.max(0, now - (r.ts + TIMES[r.cfg.tm][0])));
    return commit(r, x.s, { ...b, seat: i }, now);
  }
  /** 開下一局：換一組新的亂數，牌山不會被上一局的種子推出來 */
  function deal(r, now, seed) { const x = C.apply({ ...r.g, seed }, { t: 'next' }); if (!x.ok) return no('STALE'); const out = commit(r, x.s, { t: 'next' }, now); fresh(r); r.cut = 0; stamp(r, now); return out; }
  /** 電腦操作的座位（電腦補位、代打）：由別台裝置算好動作送來，一次可以送好幾家 */
  function bots(room, uid, v, list, now) {
    const e = check(room, v); if (e) return e; if (!room.mem[uid]) return no('NOT_IN');
    let g = room.g, did = null;
    for (const a of list) { if (g.v !== v || !room.seats[a.seat] || room.seats[a.seat].ctl !== 'b') continue; let x = C.apply(g, a); if (!x.ok) { const b = C.autoAction(g, a.seat); if (!b) continue; x = C.apply(g, b); did = b; } else did = a; g = x.s; }
    return did ? commit(copy(room), g, did, now) : no('NOTHING');
  }
  /** 時間到了的代打：能和就和，否則打出剛摸的牌、或當作「過」 */
  function autoOf(g, seat) { const o = C.optionsOf(g, seat); return o && o.tsumo ? { seat, t: 'tsumo' } : o && o.ron ? { seat, t: 'ron' } : C.autoAction(g, seat); }
  function late(room, uid, v, now, seed) {
    const e = check(room, v); if (e) return e; if (!room.mem[uid]) return no('NOT_IN'); if (now < room.dl - 50) return no('EARLY');
    const r = copy(room); if (r.g.phase === 'end') return deal(r, now, seed);
    let g = r.g, did = null; const skip = forced(g);
    for (const seat of deciders(r)) {
      const s = r.seats[seat]; if (s.ctl !== 'h' || g.v !== v) continue;
      did = autoOf(g, seat); g = C.apply(g, did).s; if (skip) continue; if (r.g.phase === 'act') s.rv = 0;
      if (++s.miss >= T.miss) { s.ctl = 'b'; s.why = 'slow'; }           /* 連續逾時兩次：換電腦代打，本人按「我回來了」就拿回去 */
    }
    return did ? commit(r, g, did, now) : no('NOTHING');
  }
  /** 斷線滿 30 秒的座位換電腦；房主也斷線這麼久就換人 */
  function drop(room, uid, now, pres) {
    if (!room || !room.mem[uid]) return no('GONE');
    const r = copy(room), gone = (u) => u !== uid && offMs(pres, u, now) >= T.drop; let n = 0;
    if (r.st === 'play') for (const s of r.seats) if (s.k === 'h' && s.ctl === 'h' && gone(s.uid)) { s.ctl = 'b'; s.why = 'off'; n++; }
    if (gone(r.host)) { const h = r.host; passHost(r, (u) => !gone(u)); if (r.host !== h) n++; }
    if (!n) return no('NOTHING'); return yes(r);
  }
  /** 本人回來：拿回座位。正好輪到他而電腦還沒出手，就從現在重新計時 */
  function back(room, uid, now) {
    if (!room || room.st === 'wait') return no('NO_GAME'); const i = seatOf(room, uid); if (i < 0) return no('NOT_IN'); if (room.seats[i].ctl === 'h' && !room.mem[uid].out) return yes(room);
    const r = copy(room), s = r.seats[i]; delete r.mem[uid].out; s.ctl = 'h'; s.miss = 0; delete s.why; r.upd = now; if (r.st === 'play' && deciders(r).includes(i)) stamp(r, now); return yes(r);
  }
  /** 整場結束後回到等待中，再按準備就能再打一場；離開的人不留 */
  function again(room, uid, now) {
    if (!room || !room.mem[uid]) return no('GONE'); if (room.st === 'wait') return yes(room); if (room.st !== 'over') return no('PLAYING');
    const mem = {}; for (const u of members(room)) if (!room.mem[u].out || u === uid) mem[u] = { n: room.mem[u].n, j: room.mem[u].j, rd: false };
    const r = { id: room.id, ver: VER, host: room.host, st: 'wait', upd: now, cfg: { ...room.cfg }, mem }; passHost(r); return yes(r);
  }
  /** 清理沒人的房間（看大廳與在房裡的裝置都會做，沒有伺服器會主動做這件事） */
  function clean(room, now, pres) {
    if (!room) return no('NOTHING'); const list = members(room), quiet = now - room.upd;
    if (quiet >= T.idle) return yes(null);
    if (room.st === 'play') { const off = list.filter((u) => !room.mem[u].out).map((u) => (pres[u] ? offMs(pres, u, now) : quiet)); return off.every((x) => x >= T.empty) ? yes(null) : no('NOTHING'); }
    const gone = list.filter((u) => offMs(pres, u, now) >= T.stale || (!pres[u] && quiet >= T.stale)); if (!gone.length) return no('NOTHING'); if (gone.length === list.length) return yes(null);
    const r = copy(room); gone.forEach((u) => delete r.mem[u]); passHost(r); return yes(r);
  }

  /**
   * 這台裝置接下來該做的事：{at 什麼時候（伺服器時間）, do:'bots'|'cut'|'late'|'drop'|'clean', seats?}，沒有就是 null。
   * 本人先送，房主備援，其他真人再備援；同一個版本只有第一個成功。
   */
  function duty(r, uid, now, pres) {
    if (!r || r.ver !== VER || !r.mem[uid] || r.mem[uid].out) return null;
    const k = Math.max(0, helpers(r, now, pres, uid).indexOf(uid)), jobs = [], add = (at, what, seats) => jobs.push({ at, do: what, seats });
    const watch = r.st === 'play' ? r.seats.filter((s) => s.k === 'h' && s.ctl === 'h').map((s) => s.uid) : []; if (!watch.includes(r.host)) watch.push(r.host);
    for (const u of watch) if (u !== uid && offMs(pres, u, now) >= 0) add(pres[u].t + T.drop + k * T.late, 'drop');
    if (r.st !== 'play') { for (const u of members(r)) if (u !== uid && offMs(pres, u, now) >= 0) add(pres[u].t + T.stale + k * T.late, 'clean'); }
    else if (r.g.phase === 'end') add(r.dl + k * T.late, 'late');
    else {
      const w = deciders(r), b = w.filter((s) => r.seats[s].ctl === 'b'), h = w.filter((s) => r.seats[s].ctl === 'h');
      if (b.length) add(r.ts + k * T.bot, 'bots', b);
      for (const s of h) if (r.seats[s].uid === uid) add(forced(r.g) ? r.ts : r.dl, forced(r.g) ? 'cut' : 'late'); else add(r.dl + (k + 1) * T.late, 'late');
    }
    return jobs.sort((a, b) => a.at - b.at)[0] || null;
  }

  /* ───────── 給畫面的牌局 ───────── */
  /** 轉座位：讓原本的座位 k 變成座位 0，其他人依序。單機的畫面固定把座位 0 當成自己 */
  function rotate(g, k) {
    if (!k) return g; const s = (x) => (x - k + N) % N, arr = (a) => a.map((_, i) => a[(i + k) % N]), keys = (o) => Object.fromEntries(Object.entries(o).map(([i, v]) => [s(+i), v])), out = { ...g, dealer: s(g.dealer), dealer0: s(g.dealer0), turn: s(g.turn) };
    for (const f of ['scores', 'hands', 'waits', 'rivers', 'riichi', 'ippatsu', 'tempFuriten', 'riichiFuriten']) out[f] = arr(g[f]);
    out.rivers = out.rivers.map((r) => r.map((x) => (x.c === undefined ? x : { ...x, c: s(x.c) })));
    if (g.last) out.last = { ...g.last, seat: s(g.last.seat) }; if (g.decl) out.decl = { ...g.decl, seat: s(g.decl.seat) }; if (g.pend) out.pend = { opt: keys(g.pend.opt), ans: keys(g.pend.ans) };
    if (g.result) { const q = g.result; out.result = { ...q, delta: arr(q.delta), loser: q.loser === null ? null : s(q.loser), winners: q.winners.map((w) => ({ ...w, seat: s(w.seat), delta: arr(w.delta) })), ...(q.tenpai ? { tenpai: arr(q.tenpai), hands: arr(q.hands) } : {}) }; }
    if (g.final) out.final = { order: g.final.order.map(s), scores: arr(g.final.scores), points: arr(g.final.points) };
    return out;
  }
  /** 打出去的牌沒人能鳴時，引擎會直接替下一家摸牌。退回「剛打出、大家還在決定」的樣子，畫面先停在這裡，才看不出有沒有人在考慮。
      prev＝這台裝置上一個畫面的振聽狀態 */
  function unsettle(g, prev) {
    const L = g.last, s = { ...g, phase: 'call', turn: L.seat, opt: null, pend: { opt: {}, ans: {} }, v: g.v - 1, result: null, final: null, scores: g.scores.slice(), riichi: g.riichi.slice(), hands: g.hands.slice() };
    if (g.result) {
      if (g.final) { s.sticks = g.result.left; s.scores[g.final.order[0]] -= s.sticks * 1000; }
      s.scores = s.scores.map((x, i) => x - g.result.delta[i]);
    } else {
      const [h, ...m] = g.hands[g.turn].split(','), star = h.endsWith('*') ? '*' : ''; s.hands[g.turn] = [h.replace('*', '').slice(0, -2) + star, ...m].join(',');
      if (L.kind === 'kakan') s.end++; else s.pos--;
    }
    const r = g.rivers[L.seat], x = r[r.length - 1]; if (L.kind === 'discard' && x && x.r && s.riichi[L.seat]) { s.riichi[L.seat] = 0; s.scores[L.seat] += 1000; s.sticks--; }
    if (prev) { s.tempFuriten = s.tempFuriten.map((q, i) => (i === prev.seat && L.seat !== i ? prev.temp : q)); s.riichiFuriten = s.riichiFuriten.map((q, i) => (i === prev.seat ? prev.rii : q)); }
    return s;
  }
  /** 剛剛的動作是不是「沒人能回應，直接過去了」 */
  const passed = (g, a) => (a.t === 'discard' && (g.phase === 'act' || (!!g.result && g.result.type === 'draw'))) || (a.t === 'kan' && !!g.last && g.last.kind === 'kakan' && /[+=-]\d$/.test(a.m) && g.phase === 'act');
  /** 這個座位的畫面：轉成座位 0，蓋掉別人的手牌、牌山、種子、裏寶牌，也不透露誰在考慮。auto＝電腦代打中，不給選項 */
  function frame(g0, seat, auto) {
    const g = rotate(g0, seat), ended = g.phase === 'end' || g.phase === 'over', mine = (a, z) => a.map((x, i) => (i ? z : x));
    const blank = (h) => { const [a, ...m] = h.split(','), n = (a.match(/\d/g) || []).length; return [n ? 'z' + '1'.repeat(n) : '', ...m].join(','); };
    const o = { ...g, seed: 0, walls: undefined, decl: null, wall: g.wall.map((p, i) => (i >= 126 && i < 126 + g.doraN ? p : 'z1')), hands: g.hands.map((h, i) => (i ? blank(h) : h)), waits: g.waits.map((w, i) => (i && !(ended && g.result.tenpai && g.result.tenpai[i]) ? [] : w)), tempFuriten: mine(g.tempFuriten, 0), riichiFuriten: mine(g.riichiFuriten, 0), ippatsu: mine(g.ippatsu, 0) };
    if (g.phase === 'act') o.opt = g.turn ? null : auto ? { discard: [], riichi: [], tsumo: false, kan: [] } : g.opt;
    if (g.phase === 'call') { const x = !auto && g.pend.opt[0] && !g.pend.ans[0]; o.pend = { opt: x ? { 0: g.pend.opt[0] } : {}, ans: {} }; }
    delete o.walls; return o;
  }

  /** 電腦算牌用的視角：只有那個座位看得到的東西 */
  const viewFor = (g, seat) => C.viewOf(g, seat);

  const api = { VER, ROOMS, NOTICE, T, TIMES, OPTS, DEFAULT, ERR, isRoom, isUid, roomName, cleanName, cleanCfg, rulesOf, toDb, fromDb, pack, unpack, members, seatOf, inRoom, offMs, helpers, forced, deciders, autoOf, cannotStart, join, leave, ready, setCfg, kick, start, act, bots, late, drop, back, again, clean, duty, rotate, unsettle, passed, frame, viewFor };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RiichiRoom = api;
})(typeof self !== 'undefined' ? self : globalThis);
