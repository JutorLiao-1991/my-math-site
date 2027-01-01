/* 鳩特拉密「特鳩模式」：功能卡規則引擎（純函式，無 UI／網路依賴；單人、連線房與 Node 測試共用同一份）。
   沒有 s.tj 的牌局就是一般模式，這支檔案完全不介入。

   牌局 s：單人的 G 或連線的 g（同樣有 hands／pool／table／turn／passes／status；破冰欄位單人叫 iceBroken、連線叫 ice）。
   s.tj = {
     dir   出牌方向 1｜-1
     n     回合序號（被跳過的回合也算一回合），防集火用
     tc    每個座位開始過幾個自己的回合（被跳過的不算）；每滿 3 回合抽卡
     cards 每個座位的功能卡（上限 3）
     frz   被凍結（到他下一個自己的回合結束為止）
     skip  下回合要被跳過
     hit   上次被指定型卡片命中時的回合序號（-99＝還沒有）
     offer 抽卡中：{s 座位, c:[兩張卡]}，選完才能行動
     rs    亂數狀態（同一份資料重算結果相同，連線 transaction 重跑也一致）
     jn    已召喚的鳩牌張數（牌 id 106 起）
     sk    上一次換人時被跳過的座位
     intel 每個座位最近一次偵測的結果 [紅鬼牌, 黑鬼牌]：座位、-1 牌池、-2 桌面、-9 不知道（只給該座位自己用）
     fo    測試用：指定接下來會抽到的卡
     v     規則版本（VER）。2＝還沒有「變色」的局，照舊只從 8 張卡抽到打完；沒有這個欄位＝更早的局：召喚的鳩牌馬上能用，也沒有 sl、sz
     sl    每張鳩牌（106 起依序）還要沉睡幾回合，0＝可以打出。跟著牌走：換到誰手上就用誰的回合繼續數
     sz    這回合開始時就在手上的沉睡鳩牌；只有這些在回合結束時扣 1，所以召喚或換到手的那一回合不算
   } */
(function (root) {
  'use strict';
  const C = root.RummikubCore || (typeof require === 'function' ? require('./rummikub_core.js') : null);
  const D = root.TejiuDeck || (typeof require === 'function' ? require('./tejiu_deck.js') : null);       /* 抽卡核心，與十字戲共用 */
  const { EVERY, HAND, NEVER, rint } = D;
  const LOCK = 3;                                          /* LOCK：召喚的鳩牌之後幾個自己的回合不能打出 */
  /* 規則版本。連線房的 cfg.tj 也存這個數字：舊版頁面只認得 true，會把房間當一般模式，不會和新頁面混打不同規則 */
  const VER = 3, VER_SLEEP = 2;                            /* VER_SLEEP：從這一版起召喚的鳩牌會沉睡 */

  /* tile＝要選自己一張手牌；color＝還要選顏色；target＝指定型（防集火只管這四張） */
  const CARDS = {
    huanpai: { name: '換牌', tile: true, desc: '選自己一張手牌，搓成牌池裡隨機的一張牌。' },
    zhence: { name: '偵測', desc: '看兩張鬼牌現在在誰手上，或還在牌池。只有你看得到結果，也不會看到其他手牌。' },
    dongjie: { name: '凍結', target: true, desc: '指定一位對手：他下回合不能拆桌重組，只能出自己手牌的組合或抽牌。' },
    tiaoguo: { name: '跳過', target: true, desc: '指定一位對手：跳過他的下一回合。' },
    huizhuan: { name: '迴轉', desc: '出牌順序反轉。只剩兩人時，等於你再行動一次。' },
    jiaohuan: { name: '交換', tile: true, target: true, desc: '指定一位玩家和自己一張手牌，和他隨機一張手牌交換。' },
    lianchou: { name: '連抽', target: true, desc: '指定一位對手，讓他立刻抽兩張牌。' },
    zhaohuan: { name: '召喚鳩牌', img: 'zhaohuan-jiupai', desc: '召喚一張萬用鳩牌到手上，用法和鬼牌一樣，但召喚後三回合不可打出。結算時還留在手上算 50 分（鬼牌是 30 分）。' },
    bianse: { name: '變色', tile: true, color: true, desc: '選自己一張數字牌，永久換成你指定的顏色，數字不變。鬼牌和鳩牌不能變色。' },
  };
  const IDS = Object.keys(CARDS);
  const poolOf = (tj) => (tj.v >= VER ? IDS : IDS.filter((c) => c !== 'bianse'));      /* 這一局會抽到的卡 */
  const isCard = (c) => Object.prototype.hasOwnProperty.call(CARDS, c);
  const imgOf = (c) => `images/rummikub_tejiu/card-${c === 'back' ? 'back' : CARDS[c].img || c}.webp`;
  /* 用卡動畫長度（毫秒）：連線房的下一位從動畫結束才開始計時 */
  const FX_MS = { huanpai: 4200, zhence: 2600, dongjie: 3000, tiaoguo: 2600, huizhuan: 2800, jiaohuan: 3200, lianchou: 2900, zhaohuan: 3100, bianse: 3400 };

  const none = () => false;
  const iceOf = (s) => s.iceBroken || s.ice;
  const seats = (s, out) => s.hands.map((_, i) => i).filter((i) => !out(i));

  /** 這張牌還要沉睡幾回合（0＝可以打出；一般牌、鬼牌一律 0） */
  const asleep = (s, id) => (s.tj && s.tj.sl && s.tj.sl[id - C.JIU_BASE]) || 0;
  const sleepers = (s, p) => s.hands[p].filter((id) => asleep(s, id) > 0);

  /* ───────── 開局與換人 ───────── */
  /** 開局：s.turn 要先設好。opt.give＝{座位:[卡]}、opt.draw＝[卡…] 是單人測試用的強制給卡；opt.v＝延續多局賽原本的規則版本（0＝沒有版本標記的舊局） */
  function init(s, seed, opt = {}) {
    const n = s.hands.length, give = opt.give || {}, v = opt.v === undefined ? VER : opt.v;
    s.tj = {
      dir: 1, n: 0, tc: Array(n).fill(0), cards: Array.from({ length: n }, (_, i) => (give[i] || []).filter(isCard).slice(0, HAND)),
      frz: Array(n).fill(false), skip: Array(n).fill(false), hit: Array(n).fill(NEVER), offer: null,
      rs: (seed ^ 0x7e11a55) >>> 0, jn: 0, sk: [], intel: Array.from({ length: n }, () => [-9, -9]), fo: (opt.draw || []).filter(isCard),
      ...(v ? { v, sl: [], sz: [] } : {}),
    };
    begin(s, s.turn);
    return s;
  }
  /** 某人的回合開始：每 3 個自己的回合抽 2 張（兩張不同、等機率）；功能卡已滿 3 張就不抽 */
  function begin(s, p) {
    const tj = s.tj;
    tj.tc[p]++;
    if (tj.sl) tj.sz = sleepers(s, p);
    if (D.due(tj.tc[p], tj.cards[p])) tj.offer = { s: p, c: D.two(tj, poolOf(tj)) };
  }
  /** p 的回合結束，找下一位（照目前方向、略過被移出與被跳過的座位）並開始他的回合。again＝p 再行動一次 */
  function next(s, p, out = none, again = false) {
    const tj = s.tj, n = s.hands.length;
    if (tj.sl) for (const id of tj.sz) if (s.hands[p].includes(id)) tj.sl[id - C.JIU_BASE]--;
    tj.frz[p] = false; tj.offer = null; tj.sk = []; tj.n++;
    let i = p;
    for (let k = 0; k < 2 * n && !again; k++) {
      i = (i + tj.dir + n) % n;
      if (out(i)) continue;
      if (!tj.skip[i]) break;
      tj.skip[i] = false; tj.sk.push(i); tj.n++;
    }
    begin(s, i);
    return i;
  }
  /** 座位被移出（連線房） */
  function drop(s, p) {
    const tj = s.tj;
    tj.cards[p] = []; tj.frz[p] = tj.skip[p] = false;
    if (tj.offer && tj.offer.s === p) tj.offer = null;
  }

  /* ───────── 限制 ───────── */
  /** 防集火：從被命中起算，全場都行動過一輪之前（或凍結／跳過還沒生效完）不能再被指定 */
  function immune(s, p, out = none) {
    const tj = s.tj;
    return tj.frz[p] || tj.skip[p] || tj.n - tj.hit[p] < seats(s, out).length;
  }
  function targets(s, p, c, out = none) {
    if (!CARDS[c].target) return [];
    return seats(s, out).filter((i) => i !== p && !immune(s, i, out) && (c !== 'jiaohuan' || s.hands[i].length > 0));
  }
  const WHY = {
    TJ_PICK: '先從兩張卡中選一張。', TJ_FROZEN: '你被凍結了，這回合只能出自己手牌的組合或抽牌。', TJ_NO_CARD: '你沒有這張功能卡。',
    TJ_NO_POOL: '牌池已經空了，這張卡現在用不了。', TJ_NO_TARGET: '對手這一輪都被指定過了，下一輪才能再指定。',
    TJ_BAD_TARGET: '不能指定這位玩家。', TJ_BAD_TILE: '請選自己的一張手牌。', TJ_MAX: '這局的鳩牌已經召喚完了。',
    TJ_ASLEEP: '鳩牌沉睡中，還不能打出。', TJ_WILD: '鬼牌和鳩牌不能變色，請選一張數字牌。', TJ_NO_NUM: '手上沒有數字牌可以變色。', TJ_BAD_COLOR: '請選一個和現在不同的顏色。',
  };
  /** 這張卡現在能不能用；可以回傳 ''，不行回傳原因代碼 */
  function blocked(s, p, c, out = none) {
    const tj = s.tj;
    if (tj.offer) return 'TJ_PICK';
    if (tj.frz[p]) return 'TJ_FROZEN';
    if (!isCard(c) || !tj.cards[p].includes(c)) return 'TJ_NO_CARD';
    if ((c === 'huanpai' || c === 'lianchou') && !s.pool.length) return 'TJ_NO_POOL';
    if (c === 'bianse' && s.hands[p].every(C.isJoker)) return 'TJ_NO_NUM';
    if (c === 'zhaohuan' && tj.jn >= C.JIU_MAX) return 'TJ_MAX';
    if (CARDS[c].target && !targets(s, p, c, out).length) return 'TJ_NO_TARGET';
    return '';
  }
  /** 出牌驗證用的 view。asleep＝手上沉睡中的鳩牌（沒有就不帶）。被凍結＝桌上牌組一張都不能動、新牌組全用自己的手牌（與「還沒破冰」同一種驗證，已破冰的人不限點數） */
  function viewOf(s, p) {
    const broken = iceOf(s)[p], v = { table: s.table, hand: s.hands[p], iceBroken: broken, iceBreakPoints: s.iceBreakPoints };
    if (s.tj && s.tj.frz[p]) { v.iceBroken = false; if (broken) v.iceBreakPoints = 0; }
    const zz = s.tj ? sleepers(s, p) : []; if (zz.length) v.asleep = zz;
    return v;
  }
  /** 兩張鬼牌在哪：座位、-1 牌池、-2 桌面 */
  function locate(s) {
    return C.JOKER_IDS.map((j) => { const i = s.hands.findIndex((h) => h.includes(j)); return i >= 0 ? i : s.pool.includes(j) ? -1 : -2; });
  }

  /* ───────── 動作（直接改 s；回傳錯誤代碼，成功是 ''） ───────── */
  function doPick(s, k) {
    const tj = s.tj, o = tj.offer;
    if (!o || (k !== 0 && k !== 1)) return 'TJ_NO_CARD';
    tj.cards[o.s].push(o.c[k]); tj.offer = null;
    return '';
  }
  /** 目前輪到的人用卡：a = {c, tile?, color?, t?}。成功後只改效果，換人由呼叫端呼叫 next(s, p, out, again)；回傳 {err} 或 {again} */
  function doCard(s, a, out = none) {
    const tj = s.tj, p = s.turn, c = a && a.c, err = blocked(s, p, c, out);
    if (err) return { err };
    const def = CARDS[c], me = s.hands[p], t = a.t;
    if (def.tile && !me.includes(a.tile)) return { err: 'TJ_BAD_TILE' };
    if (def.color && C.isJoker(a.tile)) return { err: 'TJ_WILD' };
    if (def.color && (!Number.isInteger(a.color) || a.color < 0 || a.color > 3 || a.color === C.colorOf(a.tile))) return { err: 'TJ_BAD_COLOR' };
    if (def.target && !targets(s, p, c, out).includes(t)) return { err: 'TJ_BAD_TARGET' };
    tj.cards[p].splice(tj.cards[p].indexOf(c), 1);
    if (def.target) tj.hit[t] = tj.n;
    if (def.tile || c === 'lianchou' || c === 'zhaohuan') s.passes = 0;      /* 有人的手牌變了：重新計算「大家都出不了」 */
    let again = false;
    if (c === 'huanpai') {
      const got = s.pool.splice(rint(tj, s.pool.length), 1)[0];              /* 先抽再放回，不會搓回同一張 */
      me[me.indexOf(a.tile)] = got;
      s.pool.splice(rint(tj, s.pool.length + 1), 0, a.tile);
    } else if (c === 'bianse') me[me.indexOf(a.tile)] = C.dye(a.tile, a.color);
    else if (c === 'zhence') tj.intel[p] = locate(s);
    else if (c === 'dongjie') tj.frz[t] = true;
    else if (c === 'tiaoguo') tj.skip[t] = true;
    else if (c === 'huizhuan') { tj.dir = -tj.dir; again = seats(s, out).length === 2; }
    else if (c === 'jiaohuan') {
      const h = s.hands[t], k = rint(tj, h.length), got = h[k];
      h[k] = a.tile; me[me.indexOf(a.tile)] = got;
    } else if (c === 'lianchou') for (let k = 0; k < 2 && s.pool.length; k++) s.hands[t].push(s.pool.pop());
    else if (c === 'zhaohuan') { if (tj.sl) tj.sl[tj.jn] = LOCK; me.push(C.JIU_BASE + tj.jn++); }
    return { again };
  }

  /* ───────── 單人牌局用的不可變版本（對應 core 的 applyPlay／applyDraw） ───────── */
  const clone = (s) => ({ ...s, hands: s.hands.map((h) => h.slice()), pool: s.pool.slice(), table: s.table.map((m) => m.slice()), iceBroken: s.iceBroken.slice(), tj: JSON.parse(JSON.stringify(s.tj)) });
  const fail = (code) => ({ ok: false, code });
  function play(state, nx) {
    if (state.status !== 'playing') return fail('GAME_OVER');
    if (state.tj.offer) return fail('TJ_PICK');
    const p = state.turn, v = C.validateTurn(viewOf(state, p), nx);
    if (!v.ok) return v;
    const s = clone(state);
    s.table = nx.table.map((m) => m.slice()); s.hands[p] = nx.hand.slice(); s.iceBroken[p] = true; s.passes = 0;
    if (!s.hands[p].length) { s.status = 'finished'; s.winner = p; s.tj.frz[p] = false; } else s.turn = next(s, p);
    return { ok: true, state: s };
  }
  function draw(state) {
    const s = clone(state), p = s.turn;
    if (s.tj.offer) doPick(s, 0);
    if (s.pool.length) { s.hands[p].push(s.pool.pop()); s.passes = 0; } else s.passes++;
    if (s.passes >= s.players) { s.status = 'finished'; s.stalemate = true; s.winner = C.stalemateWinner(s.hands); } else s.turn = next(s, p);
    return s;
  }
  function pick(state, k) { const s = clone(state), err = doPick(s, k); return err ? fail(err) : { ok: true, state: s }; }
  /** 用卡：成功回傳 {ok, state, ev:{s, c, t}}；用完這回合就結束，不能再出牌或抽牌 */
  function card(state, a) {
    if (state.status !== 'playing') return fail('GAME_OVER');
    const s = clone(state), p = s.turn, r = doCard(s, a);
    if (r.err) return fail(r.err);
    s.turn = next(s, p, none, r.again);
    return { ok: true, state: s, ev: { s: p, c: a.c, t: CARDS[a.c].target ? a.t : -1 } };
  }

  /* ───────── 電腦：只拿得到公開資訊＋自己的手牌與卡片 ───────── */
  /** 給電腦看的資料：別人只有張數，牌池只有張數；intel 是自己用「偵測」查到的；table 桌面大家都看得到，zz 是自己沉睡中的鳩牌 */
  function pub(s, p, out = none) {
    const tj = s.tj, n = s.hands.length, usable = {};
    for (const c of tj.cards[p]) if (!blocked(s, p, c, out)) usable[c] = targets(s, p, c, out);
    let nx = p; do nx = (nx + tj.dir + n) % n; while (out(nx) && nx !== p);
    const onTable = new Set(s.table.flat());
    return {
      me: p, hand: s.hands[p].slice(), cards: tj.cards[p].slice(), offer: tj.offer && tj.offer.s === p ? tj.offer.c.slice() : null,
      counts: s.hands.map((h) => h.length), opps: seats(s, out).filter((i) => i !== p), ice: iceOf(s).slice(), pool: s.pool.length, usable, next: nx, table: s.table.map((m) => m.slice()), zz: sleepers(s, p),
      intel: tj.intel[p].map((x, k) => (onTable.has(C.JOKER_IDS[k]) ? -2 : x)),
    };
  }
  const lead = (v, among = v.opps) => among.slice().sort((a, b) => v.counts[a] - v.counts[b])[0];      /* 手牌最少的對手 */
  /** 自己最沒用的一張：和其他手牌最不相關、點數大的優先；對手快出完時，先把鬼牌／鳩牌這種扣分重的丟出去 */
  function worstTile(v, danger) {
    const wild = v.hand.filter(C.isJoker);
    if (danger && wild.length) return wild.sort((a, b) => C.tileValue(b) - C.tileValue(a))[0];
    const real = v.hand.filter((id) => !C.isJoker(id));
    if (!real.length) return v.hand[0];
    const link = (id) => real.reduce((a, x) => {
      if (x === id) return a;
      const dn = Math.abs(C.numOf(x) - C.numOf(id)), same = C.colorOf(x) === C.colorOf(id);
      return a + (same ? (dn === 1 ? 3 : dn === 2 ? 2 : 0) : dn === 0 ? 3 : 0);
    }, 0);
    return real.map((id) => ({ id, w: link(id) - C.numOf(id) / 20 })).sort((a, b) => a.w - b.w)[0].id;
  }
  /** 手上打不出去的牌：先用手牌自己組牌組，破冰後剩下的再接到桌上。回傳 {n 張數, pts 點數, melds 手牌自己組得出幾組} */
  function deadwood(v, hand) {
    const mv = C.aiChooseMove({ table: [], hand, iceBroken: true, iceBreakPoints: 0 }, 'easy'), play = mv.action === 'play';
    let rest = play ? mv.hand : hand;
    if (v.ice[v.me]) rest = C.attachToTable(v.table, rest).hand;
    return { n: rest.length, pts: C.handPoints(rest), melds: play ? mv.table.length : 0 };
  }
  /** 變色要變哪一張、變什麼色：回傳 {tile, color, cut 少幾張死牌} 或 null。
      只有「多組出一組而且死牌變少」或「死牌至少少 2 張」才值得付出一個回合；鬼牌本來就能補缺口，不為了配鬼牌去變色 */
  function aiDye(v) {
    const hand = v.hand.filter((id) => !v.zz.includes(id)), real = hand.filter((id) => !C.isJoker(id));
    const cells = new Map(); for (const id of real) { const k = C.colorOf(id) * 14 + C.numOf(id); cells.set(k, (cells.get(k) || 0) + 1); }
    const fits = (id, color) => {                            /* 變過去之後，手上有沒有牌能和它湊成三張 */
      const n = C.numOf(id), own = C.colorOf(id), has = (c, x) => (cells.get(c * 14 + x) || 0) - (c === own && x === n ? 1 : 0) > 0;
      return [-2, -1, 0].some((d) => [0, 1, 2].every((k) => d + k === 0 || (n + d + k >= 1 && n + d + k <= 13 && has(color, n + d + k)))) || [0, 1, 2, 3].filter((c) => c !== color && has(c, n)).length >= 2;
    };
    const was = deadwood(v, hand), seen = new Set(); let best = null;
    for (const id of real) for (let color = 0; color < 4; color++) {
      const key = C.colorOf(id) * 56 + C.numOf(id) * 4 + color;
      if (color === C.colorOf(id) || seen.has(key) || !fits(id, color)) continue;
      seen.add(key);
      const now = deadwood(v, hand.map((x) => (x === id ? C.dye(id, color) : x))), cut = was.n - now.n, pts = was.pts - now.pts;
      if (!(cut >= 2 || (cut > 0 && now.melds > was.melds))) continue;
      if (!best || cut > best.cut || (cut === best.cut && pts > best.pts)) best = { tile: id, color, cut, pts };
    }
    return best && { tile: best.tile, color: best.color, cut: best.cut };
  }
  /** 抽卡二選一：回傳 0／1 */
  function aiPick(v, rng = Math.random) {
    const L = v.counts[lead(v)], base = { zhaohuan: 7, lianchou: 5.5, tiaoguo: 5, dongjie: 4.5, jiaohuan: 3, huanpai: 3, huizhuan: 2.5, zhence: 1.5, bianse: 3 };
    const val = (c) => base[c] + (CARDS[c].target && c !== 'jiaohuan' && L <= 5 ? 3 : 0) - (c === 'zhaohuan' && L <= 3 ? 5 : 0) - (v.cards.includes(c) ? 1.5 : 0) + rng() * 0.8;
    return val(v.offer[0]) >= val(v.offer[1]) ? 0 : 1;
  }
  /**
   * 要不要用卡：mv＝這回合原本想出的牌（draw＝出不了）。回傳 {c, tile?, color?, t?} 或 null（照 mv 走）。
   * 能出牌就以出牌為主，只有對手快出完時才改成攻擊；出不了牌時，用卡通常比抽一張好。
   */
  function aiCard(v, mv, rng = Math.random) {
    const ids = Object.keys(v.usable);
    if (!ids.length || v.offer) return null;
    const L = v.counts[lead(v)], canPlay = !!mv && mv.action === 'play';
    if (canPlay && (!mv.hand.length || L > 3 || v.hand.length - mv.hand.length > 3 || rng() < 0.35)) return null;
    const best = [];
    for (const c of ids) {
      const ts = v.usable[c], t = CARDS[c].target ? lead(v, ts) : undefined, n = t === undefined ? 99 : v.counts[t];
      let w = 0, a = { c };
      if (c === 'tiaoguo' || c === 'lianchou' || c === 'dongjie') {
        w = n <= 7 ? 12 - n : v.cards.length >= HAND ? 2.5 : 1;
        if (c === 'dongjie' && !v.ice[t]) w -= 3;                              /* 還沒破冰的人本來就不能動桌面 */
        a.t = t;
      } else if (canPlay) continue;
      else if (c === 'zhaohuan') w = L <= 3 ? -1 : 7;
      else if (c === 'bianse') { const d = aiDye(v); if (!d) continue; a.tile = d.tile; a.color = d.color; w = 4 + Math.min(4, d.cut) * 0.6; }
      else if (c === 'huanpai') { w = 3 + (v.hand.length >= 8 ? 1.5 : 0); a.tile = worstTile(v, L <= 3); }
      else if (c === 'jiaohuan') {
        const holder = v.intel.filter((x) => ts.includes(x)).sort((x, y) => v.counts[x] - v.counts[y])[0];   /* 偵測到鬼牌在他手上，而且還能指定 */
        a.tile = worstTile(v, L <= 3); a.t = holder === undefined ? t : holder;
        w = holder === undefined ? 3.5 : 5;
      } else if (c === 'huizhuan') w = v.next === lead(v) && L <= 6 && v.opps.length > 1 ? 6 : v.opps.length === 1 ? 4 : v.cards.length >= HAND ? 2.2 : 1;
      else if (c === 'zhence') w = v.intel.some((x) => x !== -2) ? 2.6 : -1;
      best.push({ a, w: w + rng() * 0.5 });
    }
    best.sort((x, y) => y.w - x.w);
    return best.length && best[0].w >= (v.pool ? 2 : 0.5) ? best[0].a : null;
  }

  /* ───────── 資料整理：Firebase 往返（空陣列會消失）、單人存檔檢查、轉成本機視角 ───────── */
  const isObj = (x) => x !== null && typeof x === 'object';
  function at(x, i) { return isObj(x) ? x[i] : undefined; }
  function list(x) { return isObj(x) ? Object.keys(x).filter((k) => /^\d+$/.test(k)).map((k) => x[k]) : []; }
  function norm(x, n) {
    if (!isObj(x)) return null;
    const each = (f) => Array.from({ length: n }, (_, i) => f(i));
    const int = (v, d) => (Number.isInteger(v) ? v : d), jn = Math.min(C.JIU_MAX, Math.max(0, int(x.jn, 0))), o = x.offer, oc = isObj(o) ? list(o.c).filter(isCard) : [];
    return {
      dir: x.dir === -1 ? -1 : 1, n: int(x.n, 0), tc: each((i) => int(at(x.tc, i), 0)), cards: each((i) => list(at(x.cards, i)).filter(isCard).slice(0, HAND)),
      frz: each((i) => at(x.frz, i) === true), skip: each((i) => at(x.skip, i) === true), hit: each((i) => int(at(x.hit, i), NEVER)),
      offer: oc.length === 2 && int(o.s, -1) >= 0 && o.s < n ? { s: o.s, c: oc } : null, rs: int(x.rs, 1) >>> 0, jn,
      sk: list(x.sk).filter((i) => Number.isInteger(i) && i >= 0 && i < n), intel: each((i) => [0, 1].map((k) => int(at(at(x.intel, i), k), -9))), fo: list(x.fo).filter(isCard),
      ...(x.v === VER || x.v === VER_SLEEP ? { v: x.v, sl: Array.from({ length: jn }, (_, k) => Math.min(LOCK, Math.max(0, int(at(x.sl, k), 0)))), sz: list(x.sz).filter((id) => Number.isInteger(id) && id >= C.JIU_BASE && id < C.JIU_BASE + jn) } : {}),
    };
  }
  /** 單人的舊存檔換成新規則：已經召喚的鳩牌照舊能用，之後召喚的才會沉睡（單人沒有新舊頁面混打的問題） */
  const upgrade = (tj) => (tj.v === VER ? tj : { ...tj, v: VER, sl: tj.sl || Array(tj.jn).fill(0), sz: tj.sz || [] });
  /** 連線房：座位轉成「我是 0 號」 */
  function rotate(tj, me) {
    const n = tj.tc.length, loc = (i) => (i - me + n) % n, turn = (a) => a.map((_, i) => a[(me + i) % n]);
    return { ...tj, tc: turn(tj.tc), cards: turn(tj.cards), frz: turn(tj.frz), skip: turn(tj.skip), hit: turn(tj.hit), intel: turn(tj.intel).map((r) => r.map((x) => (x >= 0 ? loc(x) : x))),
      offer: tj.offer ? { s: loc(tj.offer.s), c: tj.offer.c } : null, sk: tj.sk.map(loc) };
  }

  const TJ = { EVERY, HAND, LOCK, VER, asleep, upgrade, CARDS, IDS, isCard, imgOf, FX_MS, WHY, init, begin, next, drop, immune, targets, blocked, viewOf, locate, doPick, doCard, play, draw, pick, card, pub, aiPick, aiCard, aiDye, deadwood, worstTile, norm, rotate };
  if (typeof module === 'object' && module.exports) module.exports = TJ;
  else root.RummikubTejiu = TJ;
})(typeof window !== 'undefined' ? window : globalThis);
