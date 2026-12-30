/* 黑白棋、西瓜棋、十字戲連線版：房間與牌局的純函式狀態機（不碰畫面與網路，瀏覽器與 Node 測試共用）。
   作法比照鳩特拉密／鳩特花牌：每款固定三間房 r1～r3；第一位進房的人是房主；每位真人按「準備」後房主才能開始。
   兩邊慣例不同的地方一律照拉密：房名用一號房～三號房（花牌是松、梅、櫻之間）；離線滿 30 秒由在場的人決定等待、電腦接手或結束（花牌是滿 60 秒直接判落敗）。
   每個動作都是 (room, 參數…) → {ok:true, room} 或 {ok:false, code, msg}，放在 Firebase transaction 裡執行，
   同一時間只有一個動作寫得進去；動作要附上「我看到第幾手」(n)，對不上就回 STALE，所以兩邊不會分岔。
   房間 bg_rooms/{款}/{r1～r3}：
     { id, host, st:'lobby'|'play', seq, upd, cfg, mem:{uid:{n 名字, j 加入順序, rd 已準備, at 加入時間}}, gid, g? }
   一局 g：
     { gid, seed, seats:[{p, k:'h'|'b', uid, n, ctl:'h'|'b'}], log, tl, ts, dl, status:'playing'|'finished', win, why, end, hold? }
     p：兩人棋是 1 黑／-1 白；十字戲是座位 0～3。win：贏家在 seats 的位置，-1 和棋或中止。
     log：整局的紀錄字串，局面一律從頭重播出來，不另外存棋盤。
       兩人棋一手兩個字（36 進位）；十字戲一個動作一個字：r 擲骰、0～3 走第幾枚。骰子點數由 seed 決定，誰都不能挑、重新整理也不能重擲。
     rush：十字戲的「即刻出發」，開局時由房主的設定 cfg.rush（1 開、0 關）決定，整局不變。0 關；2 開，出發後換下一位；
       1 是改版前開的局，出發後會再擲一次，照當時的規則重播才不會作廢。沒有這一欄的更舊對局算關。
     lv：十字戲的電腦程度（0～2），開局時照 cfg.lv 定下來。有這一欄，電腦的骰子才照程度加權（ludo_engine.js 的 BOT_DICE）；真人永遠是均勻的骰子。
       電腦擲骰在 log 記成 8、電腦用「重擲」記成 9，所以每台裝置重播出來的點數都一樣，途中換人接手也分得清楚是誰擲的。
       舊版頁面不認得這兩個字，因此成員要全部有 v（頁面版本）才寫 lv；有人還停在舊版頁面，那一局的電腦就照舊用均勻的骰子。
   十字戲「特鳩模式」（cfg.tj＝協定版本；規則在 ludo_tejiu.js，create 的第三個參數有給才支援）：
     g.tj＝協定版本（目前 7；更早的版本照開房當時的規則打完，差異見 BOARD_GAMES.md）、g.tp＝落穴的格子、被送出國的別人的棋、隱身（每個兩碼）；log 一樣一個動作一個字，抽到的卡由 seed 決定。沒有 g.tj 就是一般模式，欄位與流程完全不變。
     房間能不能開由各裝置帶進來的 gate {open 開放期間中, gm 這台是 GM} 決定；特鳩房裡的 GM 成員多一個 gm:true。沒開放時只有 GM 開得了，加入不受限。
     存進資料庫時換一種寫法（cloak）：真正的房主、成員、各座位是誰放在 tj 欄，原本的 host、mem 與座位代號換成四個佔位玩家，名字就是給舊版頁面看的說明。
     舊版頁面看到的是「已滿／對戰中」的房間，進不去、也不是局內的人，所以不會把整局作廢或把設定洗掉。版本不同的頁面讀不懂 tj 欄，看到的也一樣。
     佔位玩家的加入時間跟著 upd 走，在房裡的裝置定時更新（beat）；大家都不見了，舊版頁面也能照原本的流程把房間收掉。
   步法不靠送出的人自律：送出前在 transaction 裡用規則引擎檢查；收到的每台裝置再從頭重播一次（verify），有一步不合規則或勝負對不上，這局就作廢；
   資料庫規則另外限制 log 只能往後加、一次一步，開局的 seed 不能換。
   在線 bg_pres/{款}/{房間}/{uid}：{on, t, em?:{e, t}}；em 是最後一個表情。 */
(function (root) {
  'use strict';
  const LIMITS = Object.freeze({ nameMax: 8, graceMs: 1500, botBackupMs: 8000, staleMs: 90000, playStaleMs: 120000, dropMs: 30000, emojiFreshMs: 5000, cardMs: 4000, beatMs: 30000 });
  const TIME_OPTS = [30, 60, 0];
  const ROOM_NAMES = ['一號房', '二號房', '三號房']; // 與鳩特拉密相同
  const ERR = {
    NOT_FOUND: '這個房間已經關閉了。', BAD_ROOM: '沒有這個房間。', FULL: '房間已滿。', STARTED: '這個房間的對局已經開始了。',
    NOT_HOST: '只有房主可以這麼做。', NOT_IN_ROOM: '你不在這個房間裡。', NEED_PLAYERS: '還要再一位玩家才能開始。', NOT_READY: '還有玩家沒按「準備」。',
    OFFLINE_MEMBER: '有玩家目前離線，請等對方回來或先移出房間。', NOT_LOBBY: '對局進行中，不能修改。', NO_GAME: '目前沒有進行中的對局。',
    STALE: '棋局已經更新，請看最新的盤面。', NOT_YOUR_TURN: '還沒輪到你。', TIME_UP: '時間到了，已經自動幫你走。', NOT_YET: '還沒到時間。',
    NOT_OFFLINE: '這位玩家已經回來了。', BAD_ARG: '資料格式不正確。', BAD_MOVE: '這一步不合規則。', BAD_LOG: '這局的棋譜不合規則，不能繼續。', TJ_SHUT: '特鳩模式目前沒有開放。'
  };
  const BOTV = 1, BOT_ROLL = '8', BOT_REROLL = '9'; // 見檔頭 lv
  const TJV = 7, TJ_OK = [1, 2, 3, 4, 5, 6, TJV], FAKE = ['utejiuroom1', 'utejiuroom2', 'utejiuroom3', 'utejiuroom4'], FAKE_NAMES = ['特鳩房', '請重新整理網頁', '舊版頁面不支援', '或改用別間房']; // 每個名字最多 8 個字；手機上只看得到前十來個字，重點放前面
  const isObj = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  const num = (x, d = 0) => typeof x === 'number' && isFinite(x) ? x : d;
  const arr = x => Array.isArray(x) ? x.slice() : isObj(x) ? Object.keys(x).filter(k => /^\d$/.test(k)).sort().map(k => x[k]) : []; // Firebase 可能把陣列讀回成物件
  const clone = x => x ? JSON.parse(JSON.stringify(x)) : x;
  const isUid = u => typeof u === 'string' && /^u[a-z0-9]{1,24}$/.test(u); // 代號會放進網頁，格式不符一律不收
  const cleanName = s => [...String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"'`]/g, '').trim()].slice(0, LIMITS.nameMax).join('');
  const no = code => ({ ok: false, code, msg: ERR[code] || code }), ok = (room, extra) => ({ ok: true, room, ...extra });
  /* 種子亂數：第 i 次擲骰的點數，各裝置算出來都一樣 */
  function hash(seed, i) { let t = (seed + Math.imul(i + 1, 0x6D2B79F5)) | 0; t = Math.imul(t ^ (t >>> 15), 1 | t); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  const dieAt = (seed, i) => 1 + Math.floor(hash(seed, i) * 6);

  /* ---------- 兩類規則：都從 log 重播，並檢查每一步合法 ---------- */
  function duelRules(E) {
    const enc = m => m.toString(36).padStart(2, '0');
    let memo = { log: '', hist: [E.start()], moves: [] }; // 上次驗過的棋譜：同一局只要接著往後驗，不必每次從第一手算
    return {
      max: 2, min: 2, step: 2,
      normCfg: c => ({ tl: TIME_OPTS.includes(c.tl) ? c.tl : 60, first: ['h', 'g', 'r'].includes(c.first) ? c.first : 'r' }),
      seats(room, uids, seed) { const f = room.cfg.first, hostBlack = f === 'h' || (f === 'r' && hash(seed, 99) < .5), other = uids.find(u => u !== room.host); return (hostBlack ? [room.host, other] : [other, room.host]).map((u, i) => ({ p: i ? -1 : 1, k: 'h', uid: u, n: room.mem[u].n, ctl: 'h' })); },
      replay(g) {
        if (!/^([0-9a-z]{2})*$/.test(g.log) || g.seats[0].p !== 1 || g.seats[1].p !== -1) return null;
        if (!g.log.startsWith(memo.log)) memo = { log: '', hist: [E.start()], moves: [] };
        const hist = memo.hist.slice(), moves = memo.moves.slice(); let p = hist[hist.length - 1], s = E.status(p, hist);
        for (let i = memo.log.length; i < g.log.length; i += 2) { const m = parseInt(g.log.slice(i, i + 2), 36); if (s.over || !E.legal(p).includes(m)) return null; moves.push(m); hist.push(p = E.play(p, m)); s = E.status(p, hist); }
        memo = { log: g.log, hist: hist.slice(), moves: moves.slice() };
        return { hist, moves, turn: g.seats.findIndex(x => x.p === p.side), over: s.over ? { win: s.winner === 0 ? -1 : g.seats.findIndex(x => x.p === s.winner), why: s.winner === 0 ? 'draw' : 'win', text: s.reason } : null };
      },
      parse: (g, v, a) => /^[0-9a-z]{2}$/.test(String(a)) && E.legal(v.hist[v.hist.length - 1]).includes(parseInt(a, 36)) ? a : null,
      auto: (g, v) => enc(E.think(v.hist[v.hist.length - 1], { level: 1, history: v.hist.slice(0, -1), rnd: () => .5 })),
      enc
    };
  }
  function ludoRules(E, T) {
    const weighted = g => g.lv !== undefined, isBotRoll = ch => ch === BOT_ROLL || ch === BOT_REROLL;
    /* 第 i 次擲骰擲到哪一面：電腦的一般骰子照程度加權，其餘均勻 */
    const rawAt = (g, ch, i, fair = true) => isBotRoll(ch) && fair ? E.botDie(g.lv, hash(g.seed, i)) : dieAt(g.seed, i);
    /* 紀錄裡的字換回規則看的字：8 → r、9 → c。沒有 lv 的局不該出現這兩個字，留著就會被判不合規則 */
    const plainCh = (g, ch) => !weighted(g) ? ch : ch === BOT_ROLL ? 'r' : ch === BOT_REROLL ? 'c' : ch, botCh = (g, a) => !weighted(g) ? a : a === 'r' ? BOT_ROLL : a === 'c' ? BOT_REROLL : a;
    let memo = null; // 特鳩模式上次驗過的紀錄：同一局接著往後驗，不必每次從頭
    function tjReplay(g) {
      if (!T) return null; const key = [g.tj, g.seed, g.rush, g.lv, g.seats.map(x => x.p)].join();
      if (!memo || memo.key !== key || !g.log.startsWith(memo.log) || !g.tp.startsWith(memo.tp)) { let s = E.start(g.seats.length, g.rush > 0); if (s.seats.some((p, i) => p !== g.seats[i].p)) return null; s = { ...s, turn: s.seats[Math.floor(hash(g.seed, 9999) * s.seats.length)] }; s = T.init(s, g.seed ^ 0x7e11); if (g.tj === 1) s.tj.v1 = true; if (g.tj < 3) delete s.tj.ram; if (g.tj < 4) s.tj.keep = true; if (g.tj < 5) s.tj.early = true; if (g.tj === 6) s.tj.low = true; if (g.tj < 7) { s.tj.soft = true; delete s.tj.hide; } memo = { key, log: '', tp: '', s, rolls: 0, last: 6 }; }
      let { s, rolls, last } = memo, tp = memo.tp.length / 2;
      for (const c of g.log.slice(memo.log.length)) { const ch = plainCh(g, c), a = T.dec(ch, g.tp, tp), k = ch === 'r' ? T.kind(s) : s.tj.roll; if (ch === 'x') tp++; s = T.step(s, ch, () => { const raw = rawAt(g, c, rolls++, T.fair(k)); last = Math.min(6, T.faces(k)[raw - 1]); return raw; }, a); if (!s) return null; }
      if (g.tp.length !== tp * 2) return null; memo = { key, log: g.log, tp: g.tp, s, rolls, last };
      return { s, rolls, last, turn: g.seats.findIndex(x => x.p === s.turn), over: s.winner != null ? { win: g.seats.findIndex(x => x.p === s.winner), why: 'win', text: '' } : null };
    }
    const seeded = (g, seed) => { let i = 0; return () => hash(seed, g.log.length * 97 + i++); };
    const R = {
      max: 4, min: 1, step: 1,
      normCfg: c => ({ tl: TIME_OPTS.includes(c.tl) ? c.tl : 60, total: [2, 3, 4].includes(c.total) ? c.total : 4, lv: [0, 1, 2].includes(c.lv) ? c.lv : 1, rush: c.rush === 0 ? 0 : 1, ...(T && TJ_OK.includes(c.tj) ? { tj: c.tj } : {}) }),
      /* 真人分散坐：兩人時坐對面；空位由電腦補。只有一位真人、設定兩人局時就是一對一打電腦 */
      seats(room, uids) { const s = E.start(Math.max(room.cfg.total, uids.length)).seats, order = s.length === 4 ? [0, 2, 1, 3] : s; return s.map(p => { const u = uids[order.indexOf(p)]; return u ? { p, k: 'h', uid: u, n: room.mem[u].n, ctl: 'h' } : { p, k: 'b', uid: '', n: '', ctl: 'b' }; }); },
      replay(g) {
        if (g.tj) return tjReplay(g); let s = E.start(g.seats.length, g.rush > 0, g.rush === 1), rolls = 0, last = 6; if (s.seats.some((p, i) => p !== g.seats[i].p)) return null; s = { ...s, turn: s.seats[Math.floor(hash(g.seed, 9999) * s.seats.length)] };
        for (const c of g.log) {
          const ch = plainCh(g, c); if (ch === 'c') return null;
          if (ch === 'r') { if (s.die != null || s.winner != null) return null; last = E.cast(s, rawAt(g, c, rolls++)); s = E.roll(s, last); if (!E.legal(s).length) s = E.pass(s).s; }
          else { if (!/[0-3]/.test(ch) || !E.legal(s).includes(+ch)) return null; s = E.move(s, +ch).s; }
        }
        return { s, rolls, last, turn: g.seats.findIndex(x => x.p === s.turn), over: s.winner != null ? { win: g.seats.findIndex(x => x.p === s.winner), why: 'win', text: '' } : null };
      },
      /* 特鳩模式：先試走一次，合規則才收 */
      tjParse(g, v, a) { const m = String(a); if (!(/^x[0-9a-z]{2}$/.test(m) || /^[0-7a-wyz]$/.test(m))) return null; return T.step(v.s, m[0], () => 1, T.dec(m[0], m.slice(1))) ? m : null; },
      parse: (g, v, a) => g.tj ? R.tjParse(g, v, a) : a === 'r' ? (v.s.die == null ? 'r' : null) : /^[0-3]$/.test(String(a)) && E.legal(v.s).includes(+a) ? String(a) : null,
      /* 替真人走（逾時）：均勻的骰子、不失誤。電腦：照這局的程度擲骰與選步 */
      auto(g, v, lv, seed, bot) {
        if (bot && weighted(g)) return botCh(g, g.tj ? T.autoStep(v.s, g.lv, seeded(g, seed), true) : v.s.die == null ? 'r' : String(E.botThink(v.s, g.lv, seeded(g, seed))));
        return g.tj ? T.autoStep(v.s, lv, seeded(g, seed), bot) : v.s.die == null ? 'r' : String(E.think(v.s, lv, () => hash(seed, g.log.length)));
      },
      enc: String, plainCh, rawAt
    };
    return R;
  }

  function create(key, engine, tejiu = null) {
    const R = key === 'ld' ? ludoRules(engine, tejiu) : duelRules(engine), duel = key !== 'ld';
    const ROOMS = ['r1', 'r2', 'r3'].map((id, i) => ({ id, name: ROOM_NAMES[i] })), isRoomId = s => /^r[1-3]$/.test(String(s));
    const roomName = id => (ROOMS.find(r => r.id === id) || { name: '房間' }).name;
    const steps = g => g.log.length / R.step;

    /* ---------- 讀寫資料庫前後的整理 ---------- */
    function normGame(g) {
      if (!isObj(g)) return null;
      const seats = arr(g.seats).filter(isObj).map(s => ({ p: num(s.p), k: s.k === 'b' ? 'b' : 'h', uid: isUid(s.uid) ? s.uid : '', n: cleanName(s.n), ctl: s.ctl === 'b' ? 'b' : 'h' }));
      if (seats.length < 2 || seats.length > R.max) return null;
      const hold = {}; if (g.hold) for (const k of Object.keys(g.hold)) if (seats[k] && num(g.hold[k])) hold[k] = g.hold[k];
      return { gid: num(g.gid), seed: num(g.seed), seats, log: typeof g.log === 'string' ? g.log : '', tl: TIME_OPTS.includes(g.tl) ? g.tl : 0, ts: num(g.ts), dl: num(g.dl), status: g.status === 'finished' ? 'finished' : 'playing', win: seats[num(g.win, -1)] ? num(g.win) : -1, why: String(g.why || ''), end: num(g.end), hold, ...(duel ? {} : { rush: [1, 2].includes(g.rush) ? g.rush : 0, ...([0, 1, 2].includes(g.lv) ? { lv: g.lv } : {}) }), ...(tejiu && TJ_OK.includes(g.tj) ? { tj: g.tj, tp: typeof g.tp === 'string' && /^([0-9a-z]{2})*$/.test(g.tp) ? g.tp : '' } : {}) };
    }
    const ver = v => !duel && v === BOTV ? { v: BOTV } : {}; // 成員的頁面版本，只有十字戲要記
    function normRoom(raw) {
      const r = uncloak(raw);
      if (!isObj(r) || !isUid(r.host)) return null;
      const mem = {}; if (isObj(r.mem)) for (const u of Object.keys(r.mem)) { const m = r.mem[u]; if (isUid(u) && isObj(m)) mem[u] = { n: cleanName(m.n) || '玩家', j: num(m.j), rd: m.rd === true, at: num(m.at), ...ver(m.v), ...(tejiu && m.gm === true ? { gm: true } : {}) }; }
      const g = normGame(r.g);
      return { id: String(r.id || ''), host: r.host, st: r.st === 'play' && g && g.status === 'playing' ? 'play' : 'lobby', seq: num(r.seq), upd: num(r.upd), cfg: R.normCfg(isObj(r.cfg) ? r.cfg : {}), mem, gid: num(r.gid), g };
    }
    /* Firebase 不收 undefined；null 代表刪除 */
    const toDb = x => tejiu && isObj(x) && isObj(x.mem) && x.cfg && x.cfg.tj ? plain(cloak(x)) : plain(x);
    /* 特鳩房在資料庫裡的寫法：見檔頭 */
    function cloak(r) {
      const uids = {}, g = r.g && { ...r.g, seats: r.g.seats.map((s, i) => { if (s.k !== 'h') return s; uids['s' + i] = s.uid; return { ...s, uid: FAKE[Object.keys(uids).length - 1] }; }) };
      return { ...r, host: FAKE[0], mem: Object.fromEntries(FAKE.map((u, i) => [u, { n: FAKE_NAMES[i], j: i, rd: false, at: r.upd }])), g, tj: { v: r.cfg.tj, host: r.host, mem: r.mem, uids } };
    }
    function uncloak(r) {
      if (!tejiu || !isObj(r) || !isObj(r.tj) || !TJ_OK.includes(r.tj.v) || r.host !== FAKE[0]) return r; const { tj, ...x } = r, uids = isObj(tj.uids) ? tj.uids : {};
      return { ...x, host: tj.host, mem: tj.mem, g: isObj(x.g) ? { ...x.g, seats: arr(x.g.seats).map((s, i) => isObj(s) && s.k === 'h' ? { ...s, uid: uids['s' + i] } : s) } : x.g };
    }
    function plain(x) { if (Array.isArray(x)) return x.map(plain); if (isObj(x)) { const o = {}; for (const k of Object.keys(x)) if (x[k] !== undefined && x[k] !== null) o[k] = plain(x[k]); return o; } return x; }

    /* ---------- 在線判斷 ---------- */
    const isOff = (pres, uid, now) => { const p = pres && pres[uid]; return !p || p.on !== true ? { ms: now - (p ? num(p.t) : 0) } : null; };
    const offLong = (pres, uid, now) => { const o = isOff(pres, uid, now); return !!o && o.ms >= LIMITS.dropMs; };
    const offMs = (pres, uid, now, since = 0) => { const p = pres && pres[uid]; return p && p.on === true ? 0 : Math.max(0, now - Math.max(p ? num(p.t) : 0, since)); }; // 剛加入、在線紀錄還沒寫上去的不算離線
    const members = room => Object.keys(room.mem).sort((a, b) => room.mem[a].j - room.mem[b].j);
    const seatOf = (g, uid) => g ? g.seats.findIndex(s => s.k === 'h' && s.uid === uid) : -1;
    const playersIn = room => room.st === 'play' ? room.g.seats.filter(s => s.k === 'h').map(s => s.uid) : members(room);
    const unready = (r, keep) => { for (const u of Object.keys(r.mem)) if (u !== keep) r.mem[u].rd = false; };

    /* ---------- 房間 ---------- */
    const isTj = room => !!room && !!room.cfg.tj, gated = gate => !!gate && (gate.open === true || gate.gm === true);
    /* 特鳩房現在能不能開局：開放期間中，或房裡有 GM */
    const tjCan = (room, open) => open === true || members(room).some(u => room.mem[u].gm === true);
    function joinRoom(room, { rid, uid, name, now, cfg, gate }) {
      const n = cleanName(name) || '玩家', tag = c => c.tj && gate && gate.gm === true ? { gm: true } : {}; if (cfg && cfg.tj && !gated(gate)) cfg = { ...cfg, tj: 0 };
      if (!room) { if (!isRoomId(rid)) return no('BAD_ROOM'); const c = R.normCfg(isObj(cfg) ? cfg : {}); return ok({ id: rid, host: uid, st: 'lobby', seq: 1, upd: now, cfg: c, mem: { [uid]: { n, j: 0, rd: false, at: now, ...ver(BOTV), ...tag(c) } }, gid: 0, g: null }, { created: true }); }
      const r = clone(room); r.upd = now;
      if (r.mem[uid]) { Object.assign(r.mem[uid], { n, at: now }, ver(BOTV), tag(r.cfg)); return ok(r, { rejoin: true }); }
      if (r.st === 'play') { if (seatOf(r.g, uid) < 0) return no('STARTED'); r.mem[uid] = { n, j: r.seq++, rd: false, at: now, ...ver(BOTV), ...tag(r.cfg) }; return ok(r, { rejoin: true }); }
      if (members(r).length >= R.max) return no('FULL');
      r.mem[uid] = { n, j: r.seq++, rd: false, at: now, ...ver(BOTV), ...tag(r.cfg) }; return ok(r);
    }
    const heir = r => { const left = members(r); if (left.length && !r.mem[r.host]) r.host = left[0]; return left; };
    /** 離開房間。對局中離開：兩人棋由對方獲勝；十字戲由電腦接手他的棋子。最後一個人離開就刪掉房間 */
    function leaveRoom(room, uid, now) {
      if (!room) return ok(null);
      const r = clone(room), me = r.st === 'play' ? seatOf(r.g, uid) : -1; delete r.mem[uid]; r.upd = now;
      if (!heir(r).length) return ok(null);
      if (me >= 0) { if (duel) finish(r, 1 - me, 'leave', now); else { const s = r.g.seats[me]; Object.assign(s, { k: 'b', uid: '', ctl: 'b' }); unhold(r.g, me, now); if (!r.g.seats.some(x => x.k === 'h')) return ok(null); } }
      return ok(r);
    }
    function setReady(room, uid, on, now) { if (!room) return no('NOT_FOUND'); if (room.st !== 'lobby') return no('NOT_LOBBY'); if (!room.mem[uid]) return no('NOT_IN_ROOM'); const r = clone(room); r.mem[uid].rd = on === true; r.upd = now; return ok(r); }
    function hostOnly(room, uid) { return !room ? no('NOT_FOUND') : room.host !== uid ? no('NOT_HOST') : room.st !== 'lobby' ? no('NOT_LOBBY') : null; }
    function setCfg(room, uid, patch, now, gate) {
      const e = hostOnly(room, uid); if (e) return e; if (!isObj(patch)) return no('BAD_ARG');
      const c = R.normCfg({ ...room.cfg, ...patch }); for (const k of Object.keys(patch)) if ((k === 'tj' && tejiu ? c.tj || 0 : c[k]) !== patch[k]) return no('BAD_ARG');
      if (c.tj && !room.cfg.tj && !gated(gate)) return no('TJ_SHUT');
      const r = clone(room); if (JSON.stringify(c) !== JSON.stringify(room.cfg)) unready(r, uid); r.cfg = c; r.upd = now;
      if (c.tj && gate && gate.gm === true) r.mem[uid].gm = true; if (!c.tj) { for (const u of Object.keys(r.mem)) delete r.mem[u].gm; if (r.g && r.g.tj) r.g = null; } // 改回一般模式：房間不留特鳩的資料，舊版頁面也能進來
      return ok(r);
    }
    function kick(room, uid, target, now) { const e = hostOnly(room, uid); if (e) return e; if (target === uid || !room.mem[target]) return no('BAD_ARG'); const r = clone(room); delete r.mem[target]; r.upd = now; return ok(r); }
    /** 這台裝置還沒在房間裡標上頁面版本（舊版頁面寫過房間後會不見），要重新加入一次補上 */
    const untagged = (room, uid) => !duel && !!room && room.st === 'lobby' && !!room.mem[uid] && room.mem[uid].v !== BOTV;
    /** 特鳩房：在房裡的裝置定時報平安，佔位玩家才不會被舊版頁面當成離線而收掉房間 */
    function beat(room, uid, now) { if (!isTj(room) || !(room.mem[uid] || (room.st === 'play' && seatOf(room.g, uid) >= 0))) return no('BAD_ARG'); const r = clone(room); r.upd = now; return ok(r); }
    /** 看大廳的裝置負責清理：大廳離線超過 90 秒的人移出、沒人就刪房；對局中所有真人都離線超過 2 分鐘才收房 */
    function cleanup(room, now, pres) {
      if (!room) return no('NOT_FOUND'); const r = clone(room), at = u => r.mem[u] ? r.mem[u].at : 0;
      if (r.st === 'play') return playersIn(r).every(u => offMs(pres, u, now, at(u)) >= LIMITS.playStaleMs) ? ok(null) : no('NOT_YET');
      const drop = members(r).filter(u => offMs(pres, u, now, at(u)) >= LIMITS.staleMs); if (!drop.length) return no('NOT_YET');
      for (const u of drop) delete r.mem[u]; if (!heir(r).length) return ok(null); r.upd = now; return ok(r);
    }
    function startGame(room, uid, { seed, now, pres, gate }) {
      const e = hostOnly(room, uid); if (e) return e; if (room.cfg.tj && !tjCan(room, gate && gate.open)) return no('TJ_SHUT'); const us = members(room);
      if (us.length < R.min) return no('NEED_PLAYERS'); if (pres && us.some(u => isOff(pres, u, now))) return no('OFFLINE_MEMBER'); if (us.some(u => !room.mem[u].rd)) return no('NOT_READY');
      const r = clone(room); r.gid++; r.st = 'play'; r.upd = now;
      r.g = { gid: r.gid, seed: seed >>> 0, seats: R.seats(r, us, seed >>> 0), log: '', tl: r.cfg.tl, ts: now, dl: r.cfg.tl ? now + 2500 + r.cfg.tl * 1000 : 0, status: 'playing', win: -1, why: '', end: 0, hold: {}, ...(duel ? {} : { rush: r.cfg.rush ? 2 : 0, ...(r.cfg.tj || us.every(u => r.mem[u].v === BOTV) ? { lv: r.cfg.lv } : {}) }), ...(r.cfg.tj ? { tj: r.cfg.tj, tp: '' } : {}) };
      return ok(r);
    }

    /* ---------- 對局 ---------- */
    /** 重播並核對：每一步都合法、宣布的勝負也和棋譜一致，才回傳局面；不對就回 null */
    function verify(g) { const v = R.replay(g), told = g.why === 'win' || g.why === 'draw'; if (!v) return null; return (v.over ? g.status === 'finished' && v.over.why === g.why && v.over.win === g.win : !told) ? v : null; }
    const held = (g, i) => !!g.hold && g.hold[i] !== undefined;
    function clock(g, turn, now) { g.ts = now; g.dl = g.tl && !held(g, turn) ? now + g.tl * 1000 : 0; }
    function unhold(g, i, now) { if (!held(g, i)) return; delete g.hold[i]; const v = R.replay(g); if (v && v.turn === i) clock(g, i, now); }
    function finish(r, win, why, now) { Object.assign(r.g, { status: 'finished', win, why, end: now, dl: 0, hold: {} }); r.st = 'lobby'; unready(r); }
    function push(r, v, a, now) { const g = r.g, card = g.tj && !/^[r0-38p]$/.test(a); if (g.tj) { g.log += a[0]; g.tp += a.slice(1); } else g.log += a; const w = R.replay(g); if (w.over) finish(r, w.over.win, w.over.why, now); else { clock(g, w.turn, now); if (card && g.dl) g.dl += LIMITS.cardMs; } } // 用卡的動畫比較長，下一步多給一點時間
    /**
     * 對局動作 a.t：
     *   move {n, m}：輪到的真人走一步（m 是紀錄字串的一步）
     *   bot {n}：替電腦（十字戲的補位、離線由電腦接手的人）走；平常由房主送，房主卡住超過 8 秒其他人可以代送。走哪一步在這裡算，送的人不能挑
     *   timeout {n}：超過時限，任何人都能代為執行「自動走一步」
     *   resign：認輸（兩人棋）
     *   decide {seat, choice:'hold' 暫停等待|'bot' 電腦接手|'end' 結束}：處理離線滿 30 秒的人。十字戲由房主決定；兩人棋由留下來的人決定，結束算對方離席
     *   unhold／reclaim：離線的人回來，取消暫停／從電腦手上接回
     *   claimHost：房主離線滿 30 秒，由線上的人接任；void：棋譜驗證不過，這局作廢
     */
    function act(room, uid, a, now, pres) {
      if (!room) return no('NOT_FOUND'); if (!isObj(a)) return no('BAD_ARG'); const r = clone(room), g = r.g; r.upd = now;
      if (a.t === 'claimHost') { if (r.host === uid) return no('BAD_ARG'); if (!r.mem[uid] || isOff(pres, uid, now)) return no('NOT_IN_ROOM'); if (!offLong(pres, r.host, now)) return no('NOT_OFFLINE'); r.host = uid; return ok(r); }
      if (r.st !== 'play' || !g) return no('NO_GAME');
      const v = verify(g), me = seatOf(g, uid); if (a.t === 'void') { if (v || me < 0) return no('BAD_ARG'); finish(r, -1, 'void', now); return ok(r); } if (!v) return no('BAD_LOG'); const turn = g.seats[v.turn];
      if (['move', 'bot', 'timeout'].includes(a.t) && a.n !== steps(g)) return no('STALE');
      if (a.t === 'move') {
        if (me < 0 || me !== v.turn || turn.ctl !== 'h') return no('NOT_YOUR_TURN'); if (g.dl && now > g.dl + LIMITS.graceMs) return no('TIME_UP');
        const m = R.parse(g, v, a.m); if (m === null) return no('BAD_MOVE'); if (held(g, me)) delete g.hold[me]; push(r, v, m, now); return ok(r);
      }
      if (a.t === 'bot') { if (turn.ctl !== 'b') return no('NOT_YOUR_TURN'); if (r.host !== uid && !(me >= 0 && now - g.ts >= LIMITS.botBackupMs)) return no('NOT_HOST'); push(r, v, R.auto(g, v, r.cfg.lv, g.seed ^ 0x51ab, true), now); return ok(r); }
      if (a.t === 'timeout') { if (!g.dl || now < g.dl) return no('NOT_YET'); push(r, v, R.auto(g, v, 1, g.seed), now); return ok(r); }
      if (a.t === 'resign') { if (!duel || me < 0) return no('BAD_ARG'); finish(r, 1 - me, 'resign', now); return ok(r); }
      if (a.t === 'decide') {
        const s = g.seats[a.seat]; if (!s || s.k !== 'h' || s.ctl !== 'h' || a.seat === me) return no('BAD_ARG'); if (duel ? me < 0 : r.host !== uid) return no('NOT_HOST'); if (!offLong(pres, s.uid, now)) return no('NOT_OFFLINE');
        if (a.choice === 'hold') { g.hold[a.seat] = now + LIMITS.dropMs; if (v.turn === a.seat) g.dl = 0; }
        else if (a.choice === 'bot') { s.ctl = 'b'; if (held(g, a.seat)) delete g.hold[a.seat]; if (v.turn === a.seat) clock(g, a.seat, now); }
        else if (a.choice === 'end') { if (duel) { finish(r, me, 'drop', now); delete r.mem[s.uid]; heir(r); } else finish(r, -1, 'abort', now); }
        else return no('BAD_ARG');
        return ok(r);
      }
      if (a.t === 'unhold') { if (me < 0 || !held(g, me)) return no('BAD_ARG'); unhold(g, me, now); return ok(r); }
      if (a.t === 'reclaim') { if (me < 0 || g.seats[me].ctl !== 'b') return no('BAD_ARG'); g.seats[me].ctl = 'h'; if (v.turn === me) clock(g, me, now); return ok(r); }
      return no('BAD_ARG');
    }
    /** 對局中離線的真人：left 保留秒數、ask 該處理了、hold 擱置中 */
    function dropInfo(g, pres, now) {
      if (!g || g.status !== 'playing') return [];
      return g.seats.map((s, seat) => ({ s, seat, o: s.k === 'h' && s.ctl === 'h' ? isOff(pres, s.uid, now) : null })).filter(x => x.o).map(({ s, seat, o }) => { const until = held(g, seat) ? g.hold[seat] : now + LIMITS.dropMs - o.ms; return { seat, uid: s.uid, n: s.n, hold: held(g, seat), left: Math.max(0, Math.ceil((until - now) / 1000)), ask: until <= now }; });
    }
    /** 這次在線名單裡該播哪些表情。seen 傳 null＝剛進房，已經在的只記時間不播；自己的、過舊的略過 */
    function newReactions(pres, seen, me, now) {
      const next = { ...(seen || {}) }, show = [];
      for (const u of Object.keys(pres || {})) { const em = pres[u] && pres[u].em; if (u === me || !isObj(em) || typeof em.t !== 'number' || em.t > now + LIMITS.emojiFreshMs || em.t <= (next[u] || 0)) continue; next[u] = em.t; if (seen && now - em.t <= LIMITS.emojiFreshMs) show.push({ uid: u, e: String(em.e) }); }
      return { seen: next, show };
    }
    return { key, duel, LIMITS, ROOMS, TIME_OPTS, ERR, max: R.max, isRoomId, roomName, normCfg: R.normCfg, normRoom, toDb, cleanName, members, playersIn, seatOf, steps, replay: R.replay, verify, enc: R.enc, plainCh: R.plainCh, rawAt: R.rawAt, untagged, dieAt, isOff, offLong, held, dropInfo, newReactions, isTj, tjCan, beat, TJV, joinRoom, leaveRoom, setReady, setCfg, kick, cleanup, startGame, act };
  }
  const api = { LIMITS, ERR, ROOM_NAMES, create, dieAt, cleanName };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BoardOnlineCore = api;
})(typeof self !== 'undefined' ? self : this);
