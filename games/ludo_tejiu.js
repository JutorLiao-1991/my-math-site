/* 鳩特十字戲「特鳩模式」：功能卡規則引擎（純函式，無 UI／網路依賴；頁面與 Node 測試共用）。
   沒有 s.tj 的對局就是一般模式，這支檔案完全不介入，照走 ludo_engine.js。
   抽卡（每 3 回合、手牌上限、權重）與拉密共用 tejiu_deck.js；這裡只有十字戲的 11 張卡。

   局面 s 是 ludo_engine 的局面（seats／pos／turn／die／winner／rush）再加上 s.tj；die 在「爆點」時會是 8、9、10。
   s.tj = {
     dir    行動方向 1（順時針）｜-1
     n      回合序號（被跳過的也算一回合），防集火用
     fresh  這回合還沒擲過骰（一般卡只能在這時候用）
     used   這回合已經用過卡
     roll   目前這顆骰子的種類：''｜'gold' 即刻出發｜'baodian'｜'wugui'
     offer  抽卡中的兩張，選完才能行動；沒有就是 null
     tc／cards／skip／mod／hit／trap  以座位為鍵：過了幾個自己的回合、功能卡、下回合被跳過、下一次擲骰的修飾、上次被指定的回合序號、陷阱所在的外圈格（0–51 或 null）
     mark   {座位:[四枚的標記 ''｜'hudun'｜'tonggui']}
     sh     {座位:[四枚的標記還剩幾回合]}；有 mark 時才看。沒有這一欄（改版前的存檔）護盾就是輪回自己時到期；同歸是 0 就一直掛著（改版前掛上的）
     hide   {座位: 還要隱身幾回合}；大於 0 時別人看不到他的棋、也不能用卡片指定他，但照樣會被踩。沒有這一欄（改版前的存檔與連線局）就沒有「隱身」這張卡
     seen   上一次換人時結束隱身的座位
     low    只有第 6 版的連線局才有：出國的棋踩得到
     soft   只有第 1～6 版的連線局才有：護盾不擋落穴，踩到護盾是共存、不反彈，別人的爆點也能用在護盾棋上、出國也還能指定護盾棋
     early  只有改版前開的連線局才有：出國只能在擲骰前用
     keep   只有改版前開的連線局才有：同歸一直掛著，直到被踩
     air    {座位:[四枚還要飛幾回合]}；飛走時 pos 仍是原格，原格留著飛機標記，但不參與踩棋判定：踩不到、也不會觸發同歸；護盾、同歸的回合數照常倒數。送走自己的棋，用卡那回合算第一回合（3）；送走別人的棋，從他的下一回合開始算（4，畫面仍顯示 3）
     ram    {座位: 這顆爆點是不是別人給的}：是的話，他的棋不會轉進終點通道，走到入口會衝過去再繞一圈。沒有這一欄（改版前的存檔與連線局）就照舊
     v1     只有改版前開的連線局才有：出國只能選自己的棋、護盾只保護一輪，照當時的規則打完
     sk／back  上一次換人時被跳過的座位、飛回來的棋 [座位, 第幾枚]
     rs／fo 抽卡亂數狀態、測試用的指定抽卡
   } */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports;
  const E = root.LudoEngine || (node ? require('./ludo_engine.js') : null), D = root.TejiuDeck || (node ? require('./tejiu_deck.js') : null);
  const { GOAL, HOME_IN, RIM, START, LOOP, abs, lap } = E, BOOM = [8, 8, 8, 9, 9, 10], BACK = 3, AWAY = 3, SHIELD = 3, FUSE = 5, HIDE = 3, UNSEEN = LOOP + 16;

  /* rare＝稀有；target＝指定型（防集火只管這三張）；tok＝要選一枚棋，any＝別人的棋也可以選（沒寫就只能選自己的）；cell＝要選一格；late＝擲完骰、走棋前也能用（放棄這次的點數）；dice＝骰子卡：免費，不吃回合 */
  const CARDS = {
    chongzhi: { name: '重擲', dice: true, desc: '擲完不滿意，馬上重擲一次。只能用在自己這次擲骰，不佔回合。' },
    hudun: { name: '護盾', tok: true, desc: '選自己外圈上一枚棋，三回合內不怕被踩、不怕落穴，踩到它的人會彈回上一格。它自己照樣可以踩人。所有人都看得到標記。' },
    tonggui: { name: '同歸', tok: true, desc: '選自己外圈上一枚棋掛上標記，五回合內有效：誰踩了它，兩枚一起回家。不能和護盾掛在同一枚。' },
    chuguo: { name: '出國', tok: true, any: true, late: true, desc: '選外圈上一枚棋，自己或別人的都可以（別人有護盾的除外），讓它搭飛機離開三回合：期間不能移動、也不會被踩；三回合後回到原格，不踩人。擲骰前後都能用。' },
    yinshen: { name: '隱身', desc: '自己所有的棋隱身三回合：其他人看不見，也不能用卡片指定你；你自己看是半透明的。隱身的棋照樣會被踩回家。' },
    huizhuan: { name: '迴轉', desc: '行動順序反轉。' },
    baodian: { name: '爆點', rare: true, dice: true, target: true, desc: '指定一位玩家（可以是自己）：下一次擲出 8～10，那步不踩人。用在別人身上，棋子一律不會轉進終點，會再繞一圈；有護盾的棋不受影響。' },
    wugui: { name: '烏龜', rare: true, dice: true, target: true, desc: '指定一位場上有棋的玩家（可以是自己）：下一次擲骰只會擲出 1。不佔回合。' },
    tuisan: { name: '退散', rare: true, desc: '所有對手在外圈的棋後退 3 格，最多退到自己的起點。已進終點通道的不受影響。' },
    luoxue: { name: '落穴', rare: true, cell: true, desc: '在外圈偷偷埋一個陷阱：任何人（包括你）停在那格就回家，有護盾的棋除外。埋好後不會有提示，要自己記住。同時最多 1 個。' },
    tiaoguo: { name: '跳過', rare: true, target: true, desc: '指定一位對手，跳過他的下一回合。' }
  };
  const IDS = Object.keys(CARDS), COMMON = 2, RARE = 1, weight = c => CARDS[c].rare ? RARE : COMMON;
  const isCard = c => Object.prototype.hasOwnProperty.call(CARDS, c), imgOf = c => `images/ludo_tejiu/card-${c}.webp`; // c 可以是 'back'
  /** 這局會出現的卡：兩人局沒有迴轉；改版前開的局沒有隱身（抽卡順序才會和當時一樣） */
  const pool = s => IDS.filter(c => (c !== 'huizhuan' || s.seats.length > 2) && (c !== 'yinshen' || !s.tj || !!s.tj.hide));
  const clone = s => JSON.parse(JSON.stringify(s)), onLoop = p => (p >= 0 && p < HOME_IN) || p === RIM, each = (s, f) => Object.fromEntries(s.seats.map(p => [p, f(p)]));

  /* ---------- 開局與換人 ---------- */
  /** opt.give＝{座位:[卡]}、opt.draw＝[卡…]：測試用的強制給卡 */
  function init(state, seed, opt = {}) {
    const s = clone(state), can = pool(s), give = opt.give || {};
    s.tj = { dir: 1, n: 0, fresh: true, used: false, roll: '', offer: null, tc: each(s, () => 0), cards: each(s, p => (give[p] || []).filter(c => can.includes(c)).slice(0, D.HAND)), skip: each(s, () => false), mod: each(s, () => ''), ram: each(s, () => false), hit: each(s, () => D.NEVER), trap: each(s, () => null),
      mark: each(s, () => ['', '', '', '']), sh: each(s, () => [0, 0, 0, 0]), air: each(s, () => [0, 0, 0, 0]), hide: each(s, () => 0), sk: [], back: [], seen: [], rs: seed >>> 0, fo: (opt.draw || []).filter(c => can.includes(c)) };
    begin(s); return s;
  }
  function begin(s) {
    const tj = s.tj, p = s.turn; Object.assign(tj, { fresh: true, used: false, roll: '', offer: null }); tj.tc[p]++;
    if (D.due(tj.tc[p], tj.cards[p])) tj.offer = D.two(tj, pool(s), weight);
  }
  /** 輪到某個座位（被跳過也算）：護盾、同歸、出國與隱身各少一回合，歸零就到期、回來、現身。出國期間護盾與同歸照樣倒數 */
  function slot(s, p) {
    const tj = s.tj; tj.mark[p].forEach((m, t) => { const n = rounds(s, p, t) - 1; if (n < 0) return; if (tj.sh) tj.sh[p][t] = n; if (n < 1) tj.mark[p][t] = ''; });
    tj.air[p] = tj.air[p].map((n, t) => { if (n === 1) tj.back.push([p, t]); return Math.max(0, n - 1); });
    if (hid(s, p) && --tj.hide[p] === 0) tj.seen.push(p);
  }
  /** 護盾、同歸還剩幾回合（0＝沒有標記，或改版前掛上、沒有期限的同歸）：用卡那回合算第一回合，護盾到主人之後的第三個回合開始時結束，同歸是第五個 */
  const rounds = (s, p, t) => { const m = s.tj.mark[p][t]; return m ? (s.tj.sh && s.tj.sh[p][t]) || (m === 'hudun' ? 1 : 0) : 0; };
  /** 這位玩家正在隱身。回合算法和護盾相同：用卡那回合算第一回合，到自己之後的第三個回合開始時現身 */
  const hid = (s, p) => !!s.tj.hide && s.tj.hide[p] > 0;
  function advance(s) {
    const tj = s.tj, N = s.seats.length; let i = s.seats.indexOf(s.turn); tj.sk = []; tj.back = []; tj.seen = []; tj.n++;
    for (let k = 0; k < 2 * N; k++) { i = (i + tj.dir + N) % N; const p = s.seats[i]; slot(s, p); if (!tj.skip[p]) break; tj.skip[p] = false; tj.sk.push(p); tj.n++; }
    s.turn = s.seats[i]; s.die = null; begin(s); return s;
  }

  /* ---------- 擲骰與走棋：同名函式與 ludo_engine 用法相同 ---------- */
  /** 這顆是不是別人給的爆點骰子（點數大於 6 才是爆點） */
  const rams = s => s.die > 6 && !!s.tj.ram && s.tj.ram[s.turn];
  /** 目前輪到的人的第 t 枚會走到哪裡，不能走是 null。被別人爆點時不轉進通道：在外圈就一直往前，過了入口算新的一圈；有護盾的棋不受別人的爆點影響，這顆骰子不能拿來走它，留在原地 */
  function land(s, t) { const p = s.pos[s.turn][t]; if (rams(s) && safe(s, s.turn, t)) return null; if (!rams(s) || !onLoop(p)) return E.target(p, s.die); const n = lap(p) + s.die; return n < HOME_IN ? n : n === HOME_IN ? RIM : n - LOOP; }
  function legal(s) { if (s.die == null || s.winner != null) return []; return [0, 1, 2, 3].filter(t => { const to = land(s, t); return to !== null && !s.tj.air[s.turn][t] && !E.blocked(s, t, to); }); }
  const rush = s => !!s.rush && [1, 2, 3, 4, 5, 6].every(die => legal({ ...s, die }).length > 0 === (die === 6));
  /** 接下來（或剛擲出）的骰子種類。即刻出發優先：金色骰子不受爆點／烏龜影響，修飾留到下一次一般擲骰 */
  const kind = s => s.die != null ? s.tj.roll : rush(s) ? 'gold' : s.tj.mod[s.turn];
  const faces = k => k === 'gold' ? [6, 6, 6, 6, 6, 6] : k === 'baodian' ? BOOM : k === 'wugui' ? [1, 1, 1, 1, 1, 1] : [1, 2, 3, 4, 5, 6];
  /** 這種骰子是不是一般的 1～6：爆點、烏龜、金骰不套用電腦的權重 */
  const fair = k => faces(k).every((n, i) => n === i + 1);
  /** raw 是亂數擲出的面（1–6），回傳點數 */
  const cast = (s, raw) => faces(kind(s))[raw - 1];
  function roll(state, die) {
    if (state.die != null || state.winner != null || state.tj.offer) throw new Error('cannot roll'); const s = clone(state), k = kind(s);
    if (k && k !== 'gold') s.tj.mod[s.turn] = ''; s.tj.roll = k; s.tj.fresh = false; s.die = die; return s;
  }
  function pass(state) {
    if (state.die == null || legal(state).length) throw new Error('cannot pass'); const s = clone(state), again = s.die === 6; if (s.tj.ram && s.die > 6) s.tj.ram[s.turn] = false;
    if (again) { s.die = null; s.tj.roll = ''; return { s, again }; } return { s: advance(s), again };
  }
  /** 送回基地：身上的標記一起清掉，出國也提早結束 */
  function sendHome(s, p, t) { s.pos[p][t] = -1; s.tj.mark[p][t] = ''; s.tj.air[p][t] = 0; }
  /** 這枚棋現在不怕落穴：有護盾。護盾不會因此用掉，落穴也不觸發、留在原地；不回報「擋下了」，否則等於公開落穴的位置 */
  const safe = (s, p, t) => !s.tj.soft && s.tj.mark[p][t] === 'hudun';
  /** 停在外圈某一格：有陷阱就觸發，同一格的陷阱全部消失 */
  function spring(s, a) { let hit = false; for (const p of s.seats) if (a >= 0 && s.tj.trap[p] === a) { s.tj.trap[p] = null; hit = true; } return hit; }
  /** 場上（沒出國）有沒有別人的護盾棋擋在外圈第 a 格 */
  const wall = (s, seat, a) => a >= 0 && s.seats.some(k => k !== seat && s.pos[k].some((p, i) => s.tj.mark[k][i] === 'hudun' && !s.tj.air[k][i] && abs(k, p) === a));
  /** 踩到護盾就沿原路彈回上一格，回傳真正停下的進度；沒踩到就是 to。那一格又有護盾，或站著自己的棋（不能同格），就再往回一格，最多退回出發的地方，所以一定會停。
      剛出發的退回基地。爆點那一步不踩人，不算踩到。護盾只在外圈有效，所以不會彈進終點通道 */
  function bounce(s, tok, to) {
    const seat = s.turn, from = s.pos[seat][tok]; if (s.tj.soft || s.die > 6 || !wall(s, seat, abs(seat, to))) return to;
    if (from >= 0) for (let d = s.die - 1; d > 0; d--) { const p = E.target(from, d); if (!wall(s, seat, abs(seat, p)) && !E.blocked(s, tok, p)) return p; } return from;
  }
  /** 走一枚。判定順序：落點有護盾就先反彈（被擋的那一格什麼都不觸發）→ 進通道就卸下標記 → 停下那一格別人的棋（出國共存；同歸；擊飛）→ 落穴（有護盾就無效）。
      後面兩項只在最後停下的那一格算一次，不會再引發下一次反彈。自己有沒有護盾，不影響踩人。
      踩到同歸時護盾不擋，棋照樣回家；同一格的落穴仍因護盾不觸發。出國中的棋不在場上，踩不到；隱身的棋照樣踩得到。除了 ludo_engine.move 的欄位，多了 trap 掉進落穴、tong 踩到同歸、spared 沒踩掉而共存的枚數、over 衝過終點入口、bump 踩到護盾的那一格（沒有反彈是 null；to 是彈回後停下的進度） */
  function move(state, tok) {
    if (!legal(state).includes(tok)) throw new Error('illegal move');
    const s = clone(state), tj = s.tj, seat = s.turn, die = s.die, from = s.pos[seat][tok], aim = land(s, tok), to = bounce(s, tok, aim), bump = to === aim ? null : aim, over = rams(s) && from !== RIM && (to < from || to === RIM), a = abs(seat, to), cap = [], ends = rush(state); let tong = false, spared = 0;
    s.pos[seat][tok] = to; if (!onLoop(to)) tj.mark[seat][tok] = '';
    if (a >= 0) for (const k of s.seats) if (k !== seat) s.pos[k].forEach((p, i) => {
      if (abs(k, p) !== a) return; if (die > 6 || (tj.air[k][i] && !tj.low) || tj.mark[k][i] === 'hudun') { spared++; return; }
      if (tj.mark[k][i] === 'tonggui') tong = true; sendHome(s, k, i); cap.push([k, i]);
    });
    const trap = !safe(s, seat, tok) && spring(s, a); if (tong || trap) sendHome(s, seat, tok);
    const home = to === GOAL, winner = s.pos[seat].every(p => p === GOAL) ? seat : null, again = winner == null && !ends && (die === 6 || (cap.length > 0 && !tong) || home);
    s.winner = winner; s.die = null; tj.roll = ''; if (tj.ram && die > 6) tj.ram[seat] = false; if (winner == null && !again) advance(s); else { tj.sk = []; tj.back = []; tj.seen = []; }
    return { s, from, to, cap, home, again, trap, tong, spared, over, bump };
  }

  /* ---------- 用卡的限制 ---------- */
  const fielded = (s, p) => s.pos[p].some((x, t) => x >= 0 && x !== GOAL && !s.tj.air[p][t]);
  /** 防集火：指定型卡片還沒生效完、或從被命中起還沒過完一輪（全場人數個回合），都不能再被指定 */
  const immune = (s, p) => s.tj.skip[p] || !!s.tj.mod[p] || s.tj.n - s.tj.hit[p] < s.seats.length;
  /** 別人的護盾棋不能用爆點、出國指定，只有主人自己可以。爆點指定的是人，護盾只保護那一枚：對手還是可以指定，只是那顆骰子走不了護盾棋（見 land）。
      這裡擋的是「場上能動的只有護盾棋」的對手：對他用爆點等於衝著護盾棋 */
  const warded = (s, p) => { const l = [0, 1, 2, 3].filter(t => s.pos[p][t] >= 0 && s.pos[p][t] !== GOAL && !s.tj.air[p][t]); return p !== s.turn && l.length > 0 && l.every(t => safe(s, p, t)); };
  /** 隱身中的人只有自己能指定自己 */
  const targets = (s, c) => !CARDS[c].target ? [] : s.seats.filter(p => !immune(s, p) && (p === s.turn || !hid(s, p)) && (c !== 'baodian' || !warded(s, p)) && (c !== 'tiaoguo' || p !== s.turn) && (c !== 'wugui' || fielded(s, p)));
  /** 可以掛護盾、同歸或出國的棋：自己在外圈、沒有標記、不在國外（出國可以帶著同歸走） */
  const tokens = (s, c) => !CARDS[c].tok ? [] : [0, 1, 2, 3].filter(t => onLoop(s.pos[s.turn][t]) && !s.tj.air[s.turn][t] && (c === 'chuguo' || !s.tj.mark[s.turn][t]));
  /** 這張卡可以選的棋 [{p 座位, t 第幾枚}]，自己的排在前面。出國可以選任何人的：在外圈、還沒出國、沒有護盾、主人沒有隱身就行，身上有同歸也可以；自己的有護盾也可以 */
  const picks = (s, c) => tokens(s, c).map(t => ({ p: s.turn, t })).concat(CARDS[c].any && !s.tj.v1 ? s.seats.filter(p => p !== s.turn && !hid(s, p)).flatMap(p => [0, 1, 2, 3].filter(t => onLoop(s.pos[p][t]) && !s.tj.air[p][t] && !safe(s, p, t)).map(t => ({ p, t }))) : []);
  /** 這枚還要出國幾回合（給畫面用）：別人送走的那枚，在他下一回合開始前也顯示 3 */
  const abroad = (s, p, t) => Math.min(AWAY, s.tj.air[p][t]);
  /** 可以埋落穴的外圈格：不含四個起點（本站唯一當成安全格的格子）與現在有棋子或飛機標記的格子；終點通道不在外圈，本來就不能埋。別人隱身的棋不排除，不然選格子時就看得出他在哪裡 */
  function cells(s) { const busy = new Set(START); for (const p of s.seats) if (p === s.turn || !hid(s, p)) for (const x of s.pos[p]) if (onLoop(x)) busy.add(abs(p, x)); return Array.from({ length: LOOP }, (_, a) => a).filter(a => !busy.has(a)); }
  /** 退散的結果（不是指定型，隱身的棋也會後退）：每家由後往前算，落點有自己的棋就停在它前一格 */
  function retreat(s) {
    const out = []; for (const p of s.seats) if (p !== s.turn) {
      const pos = s.pos[p].slice(); for (const t of [0, 1, 2, 3].filter(t => onLoop(pos[t]) && pos[t] !== RIM && !s.tj.air[p][t]).sort((a, b) => pos[a] - pos[b])) {
        const from = pos[t]; let to = Math.max(0, from - BACK); while (to < from && pos.some((x, i) => i !== t && x === to)) to++; pos[t] = to; if (to < from) out.push({ p, t, from, to });
      }
    } return out;
  }
  const WHY = {
    PICK: '先從兩張卡中選一張。', NO_CARD: '你沒有這張功能卡。', USED: '一回合只能用一張功能卡。', ROLLED: '這張卡要在回合一開始、還沒擲骰時使用。', NOT_ROLLED: '擲完骰子、還沒走棋時才能重擲。',
    GOLD: '「即刻出發」的金色骰子一定是 6，不用重擲。', SLOW: '烏龜骰子每一面都是 1，重擲也一樣。', DIE_OUT: '要在擲骰之前使用。', NO_TARGET: '現在沒有可以指定的玩家：這一輪都被指定過了、正在隱身、場上只有護盾棋，或場上沒有棋。', BAD_TARGET: '不能指定這位玩家。',
    NO_TOK: '外圈上沒有可以選的棋子。別人有護盾或正在隱身的棋不能選。', BAD_TOK: '不能選這枚棋子。', TRAP: '你已經有一個還沒觸發的落穴。', BAD_CELL: '這一格不能埋落穴。', NO_BACK: '對手沒有棋子可以後退。', TWO: '兩人局不能用迴轉。', HID: '你還在隱身中。', OVER: '這局已經結束。'
  };
  /** 目前輪到的人能不能用這張卡；可以回傳 ''，不行回傳原因代碼 */
  function blocked(s, c) {
    const tj = s.tj, p = s.turn, def = CARDS[c]; if (s.winner != null) return 'OVER'; if (tj.offer) return 'PICK'; if (!isCard(c) || !tj.cards[p].includes(c)) return 'NO_CARD'; if (tj.used) return 'USED';
    if (c === 'chongzhi') return s.die == null ? 'NOT_ROLLED' : tj.roll === 'gold' ? 'GOLD' : tj.roll === 'wugui' ? 'SLOW' : '';
    const late = def.late && !tj.early; if (s.die != null && !late) return def.dice ? 'DIE_OUT' : 'ROLLED'; if (!def.dice && !late && !tj.fresh) return 'ROLLED';
    if (def.target && !targets(s, c).length) return 'NO_TARGET'; if (def.tok && !picks(s, c).length) return 'NO_TOK';
    if (c === 'luoxue' && tj.trap[p] !== null) return 'TRAP'; if (c === 'yinshen' && (!tj.hide || hid(s, p))) return 'HID'; if (c === 'tuisan' && !retreat(s).length && !s.seats.some(k => k !== p && hid(s, k))) return 'NO_BACK'; /* 有人隱身時一律能用，才不會透露他的棋在不在外圈 */ if (c === 'huizhuan' && s.seats.length < 3) return 'TWO'; return '';
  }

  /* ---------- 動作（不改原本的 s） ---------- */
  function pick(state, k) { const o = state.tj.offer; if (!o || !isCard(o[k])) return { ok: false, code: 'NO_CARD' }; const s = clone(state); s.tj.cards[s.turn].push(o[k]); s.tj.offer = null; return { ok: true, s }; }
  /**
   * 用卡 a = {c, p? 指定的座位（出國：棋子是誰的，不寫就是自己）, t? 第幾枚, cell? 外圈格}；重擲另外要給 raw（1–6）。
   * 成功回傳 {ok, s, ev, ends}：ev 是可以給所有人看的內容（落穴不含位置）；ends＝這回合結束、已經換人。
   * 退散的 ev.moves 是每枚棋的 {p, t, from, to, trap 退進落穴}，裡面也有隱身的棋，畫面要自己略過。
   */
  function card(state, a, raw) {
    const c = a && a.c, code = blocked(state, c), no = code => ({ ok: false, code }); if (code) return no(code);
    const def = CARDS[c], whose = def.any && a.p !== undefined ? a.p : state.turn; if (def.target && !targets(state, c).includes(a.p)) return no('BAD_TARGET'); if (def.tok && !picks(state, c).some(x => x.p === whose && x.t === a.t)) return no('BAD_TOK'); if (def.cell && !cells(state).includes(a.cell)) return no('BAD_CELL');
    const s = clone(state), tj = s.tj, p = s.turn, ev = { s: p, c }; tj.cards[p].splice(tj.cards[p].indexOf(c), 1); tj.used = true;
    if (def.target) { tj.hit[a.p] = tj.n; ev.p = a.p; } if (def.tok) ev.t = a.t; if (def.any) ev.p = whose;
    if (c === 'chongzhi') { s.die = faces(tj.roll)[raw - 1]; ev.die = s.die; }
    else if (c === 'baodian' || c === 'wugui') { tj.mod[a.p] = c; if (tj.ram) tj.ram[a.p] = c === 'baodian' && a.p !== p; }
    else if (c === 'hudun' || c === 'tonggui') { tj.mark[p][a.t] = c; if (tj.sh) tj.sh[p][a.t] = c === 'hudun' ? (tj.v1 ? 1 : SHIELD) : tj.keep ? 0 : FUSE; }
    else if (c === 'chuguo') tj.air[whose][a.t] = whose === p ? AWAY : AWAY + 1;
    else if (c === 'yinshen') tj.hide[p] = HIDE;
    else if (c === 'huizhuan') tj.dir = -tj.dir;
    else if (c === 'tiaoguo') tj.skip[a.p] = true;
    else if (c === 'luoxue') tj.trap[p] = a.cell;
    else if (c === 'tuisan') { ev.moves = retreat(s); for (const m of ev.moves) s.pos[m.p][m.t] = m.to; const weak = ev.moves.filter(m => !safe(s, m.p, m.t)), hit = new Set(weak.map(m => abs(m.p, m.to)).filter(x => spring(s, x))); for (const m of ev.moves) if ((m.trap = weak.includes(m) && hit.has(abs(m.p, m.to)))) sendHome(s, m.p, m.t); }
    if (!def.dice) { if (tj.ram && s.die > 6) tj.ram[p] = false; advance(s); } return { ok: true, s, ev, ends: !def.dice };
  }

  /* ---------- 電腦：先把看不到的資料拿掉，再做決定 ---------- */
  /** 拿掉 p 看不到的棋：別人隱身時，他的棋一律當成在基地，標記也不留 */
  function mask(state, p) { const ks = state.seats.filter(k => k !== p && hid(state, k)); if (!ks.length) return state; const s = clone(state); for (const k of ks) { s.pos[k] = [-1, -1, -1, -1]; s.tj.mark[k] = ['', '', '', '']; s.tj.air[k] = [0, 0, 0, 0]; if (s.tj.sh) s.tj.sh[k] = [0, 0, 0, 0]; } return s; }
  /** 給座位 p 看的局面：隱身的棋先拿掉（mask），別人的卡只剩張數 cnt，所有落穴的位置都拿掉（自己埋的也只知道「還有一個」；pit＝場上還有沒有落穴，用卡和觸發時大家都看得到），亂數狀態也不給 */
  function veil(state, p) {
    const s = clone(mask(state, p)), tj = s.tj; tj.cnt = each(s, k => tj.cards[k].length); tj.pit = s.seats.some(k => tj.trap[k] !== null);
    for (const k of s.seats) { if (k !== p) tj.cards[k] = []; tj.trap[k] = k === p && tj.trap[k] !== null ? -1 : null; }
    if (s.turn !== p) tj.offer = null; tj.rs = 0; tj.fo = []; return s;
  }
  const guarded = (v, p, t) => (!v.tj.low && v.tj.air[p][t] > 0) || v.tj.mark[p][t] === 'hudun';
  /** 下一次輪到主人時還在國外的棋追不到人，隱身的棋不知道在哪：算威脅時當作不在路上 */
  const grounded = v => ({ ...v, pos: each(v, k => v.pos[k].map((x, i) => v.tj.air[k][i] > 1 || hid(v, k) ? GOAL : x)) });
  /** 前一格有護盾棋時，別人踩到它會彈回來踩到我：回傳有幾枚可能這樣（護盾棋的主人自己不會） */
  function rebound(v, p, t) {
    if (v.tj.soft) return 0; const n = lap(v.pos[p][t]) + 1, at = n < HOME_IN ? n : RIM, k = v.seats.find(k => v.pos[k].some((x, i) => v.tj.mark[k][i] === 'hudun' && !v.tj.air[k][i] && abs(k, x) === abs(p, at)));
    return k === undefined ? 0 : E.threats({ ...grounded(v), seats: v.seats.filter(x => x === p || x !== k) }, p, at);
  }
  const risk = (v, p, t) => onLoop(v.pos[p][t]) && !guarded(v, p, t) ? (E.threats(grounded(v), p, v.pos[p][t]) + rebound(v, p, t)) * (lap(v.pos[p][t]) + 8) / 6 : 0;
  const PICK = { tuisan: 6, wugui: 5.5, tiaoguo: 5, baodian: 5, chongzhi: 4.5, luoxue: 4, hudun: 4, yinshen: 4, tonggui: 3.5, chuguo: 3.5, huizhuan: 2.5 };
  function aiPick(v, rnd = Math.random) { const val = c => PICK[c] - (v.tj.cards[v.turn].includes(c) ? 1.5 : 0) + rnd() * 2; return val(v.tj.offer[0]) >= val(v.tj.offer[1]) ? 0 : 1; }
  /** 走哪一枚：與 ludo_engine.think 同一套分數，另外知道護盾會反彈（彈回哪一格、那裡踩不踩得到人都算進去）、同歸、出國與爆點不踩人 */
  function think(v, level = 1, rnd = Math.random) {
    const ms = legal(v); if (!ms.length) return null; if (level === 0) return ms[Math.floor(rnd() * ms.length)]; let best = ms[0], bv = -Infinity;
    for (const t of ms) {
      const r = move(v, t), seat = v.turn; let x = rnd() * .5 - (r.tong ? lap(r.to) + 8 : 0) - (r.over ? (r.from - lap(r.to)) / 2 : 0);
      if (level === 1) x += (r.home ? 60 : 0) + r.cap.length * 50 + (r.from < 0 && r.to >= 0 ? 40 : 0) + lap(r.to) / 10;
      else { x += (r.home ? 30 : 0) + (r.again && v.die !== 6 ? 10 : 0) + (r.from < 0 && r.to >= 0 ? 18 : 0) + (onLoop(r.from) && !onLoop(r.to) ? 14 : 0) + (lap(r.to) - Math.max(lap(r.from), 0)) * .5; for (const [k, i] of r.cap) x += 14 + lap(v.pos[k][i]) * .8; for (let i = 0; i < 4; i++) x -= risk(r.s, seat, i); }
      if (x > bv) { bv = x; best = t; }
    } return best;
  }
  /** 後面 7～12 格的追兵：這次踩不到，下一兩回合就追上來了 */
  const soon = (v, p, t) => lap(v.pos[p][t]) >= 6 && onLoop(v.pos[p][t]) ? E.threats(grounded(v), p, v.pos[p][t] - 6) * (v.pos[p][t] + 8) / 6 : 0;
  /** 出國送誰走最划算，回傳 {w 分數, p, t}。送走追兵、拖住領先的人；他只剩這一枚能動時最有效；自己的：躲開追兵。
      快被踩回家的棋不送（等於幫他躲）；出國踩得到的第 6 版連線局則相反，不送自己的。送走後會讓他「即刻出發」必擲 6 的也不送 */
  function flight(v) {
    const me = v.turn, prog = k => E.progress(v, k), sum = x => [0, 1, 2, 3].reduce((n, i) => n + risk(x, me, i), 0), now = sum(v);
    return picks(v, 'chuguo').map(({ p, t }) => {
      if (p === me) return { w: v.tj.low ? -99 : risk(v, p, t) * 1.1 - 3, p, t }; const s = clone(v); s.tj.air[p][t] = AWAY + 1;
      const gap = Math.max(0, prog(p) - prog(me)), alone = !fielded(s, p), gift = !rush({ ...v, turn: p, die: null }) && rush({ ...s, turn: p, die: null });
      return { w: (now - sum(s)) * 1.1 - 2 + risk(v, p, t) * (v.tj.low ? .3 : -.6) + (gift ? -4 : alone ? 3 + gap / 20 + (E.done(v, p) >= 3 ? 5 : 0) : gap / 40), p, t };
    }).sort((a, b) => b.w - a.w)[0];
  }
  /** 要不要用卡：v 是 veil() 過的局面。被威脅、落後或手上滿了才用一般卡；用得太勤會一直少走一步，牌局也會拖很長。回傳 {c, …} 或 null。骰子卡免費，有好對象就用；其他卡要比「擲一次骰」划算才用 */
  function aiCard(v, level = 1, rnd = Math.random) {
    const p = v.turn, tj = v.tj, can = tj.cards[p].filter(c => !blocked(v, c)), full = tj.cards[p].length >= D.HAND; if (!can.length) return null;
    if (v.die != null) {
      const ms = legal(v); if (!can.includes('chongzhi')) { if (ms.length || v.die === 6 || !can.includes('chuguo')) return null; const { w, p: k, t } = flight(v); return w >= 2 ? { c: 'chuguo', p: k, t } : null; } // 反正走不動，出國不用多花回合
      const good = ms.some(t => { const r = move(v, t); return r.home || (r.cap.length && !r.tong); }); return !ms.length || (full && level && v.die <= 2 && !good) ? { c: 'chongzhi' } : null; }
    if (rush(v)) return null; // 這次必定出發，先出發再說
    const opps = v.seats.filter(k => k !== p), prog = k => E.progress(v, k), top = list => list.slice().sort((a, b) => prog(b) - prog(a))[0], lead = top(opps), one = list => list[Math.floor(rnd() * list.length)];
    const run = k => [8, 9, 10].every(die => legal({ ...v, turn: k, die }).length);
    /* 對 k 用爆點，平均讓他吃虧多少：整回合不能動算 4；能動的話他會挑最划算的一枚，衝過入口就白走一圈 */
    const sting = k => BOOM.reduce((n, die) => { const x = { ...v, turn: k, die, tj: { ...tj, ram: tj.ram && { ...tj.ram, [k]: true } } }, ms = legal(x); return n + (ms.length ? Math.min(...ms.map(t => lap(v.pos[k][t]) - lap(land(x, t)))) : 4); }, 0) / BOOM.length;
    const strike = rnd() < .4; // 攻擊用的骰子卡不必一有就打
    if (strike && can.includes('wugui')) { const t = top(targets(v, 'wugui').filter(k => k !== p)); if (t !== undefined) return { c: 'wugui', p: t }; }
    if (can.includes('baodian')) { const ts = targets(v, 'baodian'), [w, t] = ts.filter(k => k !== p && fielded(v, k)).map(k => [sting(k), k]).sort((a, b) => b[0] - a[0])[0] || [0]; if (strike && w >= 12) return { c: 'baodian', p: t }; if (ts.includes(p) && run(p)) return { c: 'baodian', p }; if (strike && w >= 3) return { c: 'baodian', p: t }; }
    const list = [], add = (w, a) => list.push({ w: w + rnd(), a }), idle = !fielded(v, p), danger = (c, worth = t => risk(v, p, t)) => tokens(v, c).map(t => [worth(t), t]).sort((a, b) => b[0] - a[0])[0];
    for (const c of can) {
      if (c === 'hudun') { const [w, t] = danger(c, t => risk(v, p, t) * 1.1 + soon(v, p, t) * .3 + (tj.pit && !tj.soft ? (lap(v.pos[p][t]) + 8) * .06 : 0)); add(w, { c, t }); } // 保護三回合，連還在後面一段距離的追兵也算進去；場上有落穴時，走得越遠的棋越值得保
      else if (c === 'tonggui') { const [w, t] = danger(c); add(w ? 2 + w * .7 : 0, { c, t }); }
      else if (c === 'chuguo') { const { w, p: k, t } = flight(v); add(w, { c, p: k, t }); }
      else if (c === 'yinshen') add([0, 1, 2, 3].reduce((n, t) => n + risk(v, p, t) * .7 + soon(v, p, t) * .2, 0), { c }); // 躲的是「被盯上」：被追的棋越多越划算，但還是可能碰巧被踩
      else if (c === 'tuisan') add(prog(lead) - prog(p) > 25 || E.done(v, lead) >= 3 ? 5.2 : 1.5, { c }); // 每個人都會倒退，留到落後時才用，牌局才不會拖太長
      else if (c === 'tiaoguo') { const t = top(targets(v, c)); add(2.5 + Math.max(0, prog(t) - prog(p)) / 20 + (E.done(v, t) >= 3 ? 5 : 0), { c, p: t }); }
      else if (c === 'huizhuan') { const N = v.seats.length, nx = v.seats[(v.seats.indexOf(p) + tj.dir + N) % N]; add(nx === lead ? 2.5 + Math.max(0, prog(lead) - prog(p)) / 20 : 1, { c }); }
      else if (c === 'luoxue') { // 埋在對手前方幾格、自己不太會踩到的地方；有護盾的對手踩了沒用，不算
        const ok = cells(v), near = (list, far) => new Set(list.flatMap(k => v.pos[k].filter((x, t) => onLoop(x) && (k === p || !safe(v, k, t))).flatMap(x => Array.from({ length: far }, (_, i) => lap(x) + i + 1).filter(n => n < HOME_IN).map(x => abs(k, x))))), hot = near(opps, 8), mine = near([p], 12), good = ok.filter(a => hot.has(a) && !mine.has(a)); if (good.length) add(4.2, { c, cell: one(good) }); }
    }
    if (!list.length) return null; if (level === 0) return rnd() < .3 ? one(list).a : null; list.sort((a, b) => b.w - a.w); return list[0].w >= (idle ? 1.2 : full ? 5 : 6) ? list[0].a : null;
  }

  /** 讀回存檔時檢查特鳩狀態：欄位齊全、數值在範圍內 */
  function valid(s) {
    const tj = s.tj, int = (n, a, b) => Number.isInteger(n) && n >= a && n <= b, has = (k, f) => s.seats.every(p => tj[k] && f(tj[k][p]));
    return (tj.dir === 1 || tj.dir === -1) && Number.isInteger(tj.n) && ['', 'gold', 'baodian', 'wugui'].includes(tj.roll) && (tj.offer === null || (Array.isArray(tj.offer) && tj.offer.length === 2 && tj.offer.every(isCard))) && Array.isArray(tj.fo) && Array.isArray(tj.sk) && Array.isArray(tj.back) && Number.isInteger(tj.rs)
      && has('tc', n => int(n, 0, 1e6)) && has('cards', l => Array.isArray(l) && l.length <= D.HAND && l.every(isCard)) && has('skip', x => typeof x === 'boolean') && has('mod', x => ['', 'baodian', 'wugui'].includes(x)) && has('hit', Number.isInteger) && has('trap', x => x === null || int(x, 0, LOOP - 1))
      && (tj.ram === undefined || has('ram', x => typeof x === 'boolean')) && has('mark', l => Array.isArray(l) && l.length === 4 && l.every(m => ['', 'hudun', 'tonggui'].includes(m))) && has('air', l => Array.isArray(l) && l.length === 4 && l.every(n => int(n, 0, AWAY + 1))) && (tj.hide === undefined || has('hide', n => int(n, 0, HIDE))) && (tj.sh === undefined || has('sh', l => Array.isArray(l) && l.length === 4 && l.every(n => int(n, 0, FUSE)))) && (s.die === null || int(s.die, 1, 10));
  }

  /* ---------- 線上對決：一個動作記成一個字（0-9a-z），資料庫規則一次只收一個字 ---------- */
  /** r 擲骰、0–3 走第幾枚（抽卡時是 0、1 收下第幾張）、p 不用卡換下一位；其餘是用卡，指定的座位或第幾枚棋也包含在字裡。
      裝不進一個字的記成 x，內容另外存在這局的 tp（每個 x 兩碼 36 進位，依序接在後面），和 x 在同一次寫入：
      0–51 是落穴的外圈格；52 起是送別人的棋出國，52 + 座位 × 4 + 第幾枚（送自己的棋仍是 4–7）；68 是隱身（36 個字都用完了） */
  const ONE = { chongzhi: 'c', huizhuan: 'h', tuisan: 't', luoxue: 'x' }, FOUR = { baodian: 'abde', wugui: 'fgij', tiaoguo: 'klmn', hudun: 'oqsu', tonggui: 'vwyz', chuguo: '4567' }, CODE = {};
  for (const c of Object.keys(ONE)) CODE[ONE[c]] = { c }; for (const c of Object.keys(FOUR)) [...FOUR[c]].forEach((ch, i) => { CODE[ch] = CARDS[c].tok ? { c, t: i } : { c, p: i }; });
  /** 用卡 → 送出的動作；turn 是用卡的人。落穴、隱身、送別人的棋出國是 x 加兩碼 */
  const two = n => n.toString(36).padStart(2, '0');
  const enc = (a, turn) => a.c === 'yinshen' ? 'x' + two(UNSEEN) : CARDS[a.c].any && a.p !== undefined && a.p !== turn ? 'x' + two(LOOP + a.p * 4 + a.t) : FOUR[a.c] ? FOUR[a.c][CARDS[a.c].tok ? a.t : a.p] : ONE[a.c] + (a.c === 'luoxue' ? two(a.cell) : '');
  /** 紀錄裡的一個字 → 用卡；tp 是這局的 x 內容、k 是第幾個 x。不是用卡就回傳 null */
  function dec(ch, tp = '', k = 0) { const a = CODE[ch]; if (!a) return null; if (a.c !== 'luoxue') return { ...a }; const x = tp.slice(k * 2, k * 2 + 2); if (!/^[0-9a-z]{2}$/.test(x)) return null; const n = parseInt(x, 36); return n < LOOP ? { c: 'luoxue', cell: n } : n < LOOP + 16 ? { c: 'chuguo', p: n - LOOP >> 2, t: n - LOOP & 3 } : n === UNSEEN ? { c: 'yinshen' } : null; }
  /** 擲完骰還能用的卡：重擲、出國 */
  const after = s => s.die == null ? [] : ['chongzhi', 'chuguo'].filter(c => !blocked(s, c));
  /** 擲完沒有棋可走，但還有卡可以用：等他決定（用卡或 p 換下一位）；沒有可用的就直接換人 */
  const stuck = s => s.die != null && s.winner == null && !legal(s).length && after(s).length > 0;
  /** 重播一個動作：s 局面、ch 一個字、raw() 下一個亂數骰面、a 是 dec() 的結果。不合規則回傳 null */
  function step(s, ch, raw, a) {
    const auto = x => x.die != null && x.winner == null && !legal(x).length && !stuck(x) ? pass(x).s : x;
    if (s.winner != null) return null; if (s.tj.offer) { const r = ch === '0' || ch === '1' ? pick(s, +ch) : null; return r && r.ok ? r.s : null; }
    if (ch === 'r') return s.die != null ? null : auto(roll(s, cast(s, raw()))); if (ch === 'p') return stuck(s) ? pass(s).s : null;
    if (/^[0-3]$/.test(ch)) return legal(s).includes(+ch) ? move(s, +ch).s : null;
    if (!a || blocked(s, a.c)) return null; const r = card(s, a, a.c === 'chongzhi' ? raw() : 0); return r.ok ? auto(r.s) : null;
  }
  /** 線上由程式代走的一個動作：bot 是電腦（會用卡），不是的話就是真人逾時（抽卡收下較好的一張、擲骰、走棋，不替他用卡） */
  /** 電腦選步：失誤率與一般模式相同 */
  const botThink = (v, level = 1, rnd = Math.random) => E.botThink(v, level, rnd, { legal, think });
  function autoStep(s, level, rnd, bot) {
    const v = veil(s, s.turn); if (s.tj.offer) return String(aiPick(v, rnd)); const a = bot ? aiCard(v, level, rnd) : null; if (a) return enc(a, s.turn);
    return s.die == null ? 'r' : legal(s).length ? String((bot ? botThink : think)(v, level, rnd)) : 'p';
  }

  const api = { ...E, EVERY: D.EVERY, HAND: D.HAND, AWAY, SHIELD, FUSE, HIDE, BOOM, COMMON, RARE, CARDS, IDS, WHY, weight, isCard, imgOf, pool, init, legal, land, rush, kind, faces, fair, cast, roll, pass, move, fielded, immune, targets, tokens, picks, abroad, rounds, hid, mask, cells, retreat, risk, warded, rams, safe, blocked, pick, card, veil, aiPick, aiCard, think, botThink, valid, enc, dec, after, stuck, step, autoStep };
  if (node) module.exports = api; else root.LudoTejiu = api;
})(typeof self !== 'undefined' ? self : this);
