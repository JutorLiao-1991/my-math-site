/* 鳩特拉密：核心規則引擎（純函式，無 UI／網路依賴；單人、多人與 Cloud Functions 權威端共用同一份）
   牌 id：0..103 = color*26 + copy*13 + (num-1)；104、105 = Joker；106 起＝特鳩模式召喚出來的鳩牌（用法同 Joker，一般模式的牌堆不會有）；
   170 起＝特鳩模式「變色」過的數字牌：170 + 原本的牌 id*4 + 新顏色，所以新顏色跟著牌走，出牌、重組、同步都不用另外記。顏色索引 0..3 對應哪種顏色由 UI 決定。
   牌組 Meld = id[]（順序無意義）；桌面 Table = Meld[]。
   規格依據：拉密牌正式版派工包（破冰 30 點、破冰前不可動桌牌、桌牌不可回手牌、零和計分且 Joker 計 30）。 */
(function (root) {
  'use strict';

  const RULES = Object.freeze({ tilesPerHand: 14, iceBreakPoints: 30, jokerValue: 30, maxPlayers: 4, tileCount: 106 });

  /* ───────── 牌基礎 ───────── */
  const JOKER_IDS = [104, 105];
  const JIU_BASE = 106, JIU_MAX = 64, JIU_VALUE = 50;      /* 鳩牌：萬用牌，留在手上扣 50 */
  const DYE_BASE = JIU_BASE + JIU_MAX, DYE_END = DYE_BASE + 104 * 4;      /* 變色過的牌 */
  const isDyed = (id) => id >= DYE_BASE;
  const isJoker = (id) => id >= 104 && id < DYE_BASE;
  const isJiu = (id) => id >= JIU_BASE && id < DYE_BASE;
  /** 變色前原本的牌 id（沒變過色就是自己）：同一張實體牌不管變幾次色都一樣 */
  const baseOf = (id) => (isDyed(id) ? Math.floor((id - DYE_BASE) / 4) : id);
  const colorOf = (id) => (isDyed(id) ? (id - DYE_BASE) % 4 : isJoker(id) ? -1 : Math.floor(id / 26));
  const numOf = (id) => (isJoker(id) ? 0 : (baseOf(id) % 13) + 1);
  /** 數字牌換成 color 色後的牌 id；變回原本的顏色就是原本的 id。鬼牌、鳩牌不能變色，回傳 -1 */
  const dye = (id, color) => { const b = baseOf(id); return isJoker(id) ? -1 : color === Math.floor(b / 26) ? b : DYE_BASE + b * 4 + color; };
  const tileValue = (id) => (isJiu(id) ? JIU_VALUE : isJoker(id) ? RULES.jokerValue : numOf(id));
  const makeTileId = (color, num, copy = 0) => color * 26 + copy * 13 + (num - 1);
  const createDeck = () => Array.from({ length: RULES.tileCount }, (_, i) => i);
  const isTileId = (x) => Number.isInteger(x) && x >= 0 && x < DYE_END && (!isDyed(x) || dye(x, colorOf(x)) === x);

  function mulberry32(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng = Math.random) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ───────── 牌組判定（Joker 用封閉式計算，不需回溯） ───────── */
  function analyzeGroup(ids) {
    const L = ids.length;
    if (L < 3 || L > 4) return null;
    let num = 0, mask = 0;
    for (const id of ids) {
      if (isJoker(id)) continue;
      const n = numOf(id), c = colorOf(id);
      if (num && n !== num) return null;
      num = n;
      if (mask & (1 << c)) return null;
      mask |= 1 << c;
    }
    if (!num) return null;
    return { kind: 'group', points: num * L, num };
  }

  function analyzeRun(ids) {
    const L = ids.length;
    if (L < 3 || L > 13) return null;
    let color = -1, jokers = 0;
    const nums = [];
    for (const id of ids) {
      if (isJoker(id)) { jokers++; continue; }
      const c = colorOf(id);
      if (color >= 0 && c !== color) return null;
      color = c;
      nums.push(numOf(id));
    }
    if (nums.length === 0) return null;
    nums.sort((a, b) => a - b);
    let gaps = 0;
    for (let i = 1; i < nums.length; i++) {
      const d = nums[i] - nums[i - 1];
      if (d === 0) return null;
      gaps += d - 1;
    }
    if (gaps > jokers) return null;
    const start = Math.min(nums[0], 14 - L);          /* Joker 在端點時取對玩家最有利（點數最大） */
    return { kind: 'run', points: L * start + (L * (L - 1)) / 2, start };
  }

  /** 回傳 {kind, points, ...} 或 null。同時合法（如 5,J,J）時取點數較高者。 */
  function analyzeMeld(ids) {
    if (!Array.isArray(ids) || !ids.every(isTileId)) return null;
    const g = analyzeGroup(ids), r = analyzeRun(ids);
    if (g && r) return g.points >= r.points ? g : r;
    return g || r;
  }
  const isValidMeld = (ids) => analyzeMeld(ids) !== null;

  /** 給 UI：標準排列 [{id, num}]，Joker 會標出它代表的數字 */
  function layoutMeld(ids) {
    const info = analyzeMeld(ids);
    if (!info) return null;
    if (info.kind === 'run') {
      const byNum = new Map(), jokers = [];
      for (const id of ids) (isJoker(id) ? jokers.push(id) : byNum.set(numOf(id), id));
      return Array.from({ length: ids.length }, (_, k) => {
        const n = info.start + k;
        return { id: byNum.get(n) ?? jokers.pop(), num: n };
      });
    }
    const real = ids.filter((i) => !isJoker(i)).sort((a, b) => colorOf(a) - colorOf(b));
    return [...real, ...ids.filter(isJoker)].map((id) => ({ id, num: info.num }));
  }

  /* ───────── 計分（零和） ───────── */
  const handPoints = (hand) => hand.reduce((s, id) => s + tileValue(id), 0);
  function scoreRound(hands, winner) {
    const pen = hands.map(handPoints);
    const deltas = pen.map((p) => -p);
    deltas[winner] = pen.reduce((s, p, i) => (i === winner ? s : s + p), 0);
    return deltas;
  }

  /* ───────── 回合驗證（含桌面重組與破冰；已把重組文件的嚴格版併進來） ───────── */
  const sigOf = (m) => m.slice().sort((a, b) => a - b).join(',');
  const countMap = (arr) => { const m = new Map(); for (const k of arr) m.set(k, (m.get(k) || 0) + 1); return m; };

  /** 破冰門檻：view.iceBreakPoints（開局規則）優先；0 = 「免破冰點數」：首次出牌只要全用自己的牌、不動桌牌，不論點數 */
  const iceNeed = (view) => (view && Number.isFinite(view.iceBreakPoints) ? view.iceBreakPoints : RULES.iceBreakPoints);

  /**
   * view = { table, hand, iceBroken, iceBreakPoints? } 回合開始狀態；next = { table, hand } 玩家提交的結果
   * 成功 {ok:true, played, points, iceBreakNow}；失敗 {ok:false, code, detail?, meldIndex?}
   * view.asleep（特鳩模式才有）＝手上還在沉睡、不能打出的鳩牌
   * 錯誤碼：BAD_SHAPE EMPTY_MELD UNKNOWN_TILE DUPLICATE_TILE MISSING_TILE TABLE_TO_HAND TJ_ASLEEP
   *         INVALID_MELD NO_TILE_PLAYED ICE_TOUCHED_TABLE ICE_BORROW ICE_POINTS
   */
  function validateTurn(view, next) {
    const fail = (code, detail, extra = {}) => ({ ok: false, code, detail, ...extra });
    const need = iceNeed(view);
    if (!view || !next || ![view.table, view.hand, next.table, next.hand].every(Array.isArray)) return fail('BAD_SHAPE');
    for (let i = 0; i < next.table.length; i++) {
      const m = next.table[i];
      if (!Array.isArray(m)) return fail('BAD_SHAPE', i, { meldIndex: i });
      if (m.length === 0) return fail('EMPTY_MELD', i, { meldIndex: i });
    }
    const seen = new Set();
    for (const id of [...next.table.flat(), ...next.hand]) {
      if (!isTileId(id)) return fail('UNKNOWN_TILE', id);
      if (seen.has(id)) return fail('DUPLICATE_TILE', id, { id });
      seen.add(id);
    }
    const handSet = new Set(view.hand), tableSet = new Set(view.table.flat());
    for (const id of seen) if (!handSet.has(id) && !tableSet.has(id)) return fail('UNKNOWN_TILE', id, { id });
    for (const id of handSet) if (!seen.has(id)) return fail('MISSING_TILE', id, { id });
    for (const id of tableSet) if (!seen.has(id)) return fail('MISSING_TILE', id, { id });

    for (const id of next.hand) if (tableSet.has(id)) return fail('TABLE_TO_HAND', id, { id });   /* 含桌上的 Joker */
    if (view.asleep) for (const id of view.asleep) if (!next.hand.includes(id)) return fail('TJ_ASLEEP', id, { id });

    const infos = [];
    for (let i = 0; i < next.table.length; i++) {
      const a = analyzeMeld(next.table[i]);
      if (!a) return fail('INVALID_MELD', i, { meldIndex: i });
      infos.push(a);
    }
    const played = next.table.flat().filter((id) => handSet.has(id));
    if (played.length === 0) return fail('NO_TILE_PLAYED');

    if (!view.iceBroken) {
      const left = countMap(view.table.map(sigOf));
      const fresh = [];
      for (let i = 0; i < next.table.length; i++) {
        const s = sigOf(next.table[i]), c = left.get(s) || 0;
        if (c > 0) left.set(s, c - 1); else fresh.push(i);
      }
      for (const c of left.values()) if (c > 0) return fail('ICE_TOUCHED_TABLE');
      let points = 0;
      for (const i of fresh) {
        if (!next.table[i].every((id) => handSet.has(id))) return fail('ICE_BORROW', i, { meldIndex: i });
        points += infos[i].points;
      }
      if (points < need) return fail('ICE_POINTS', points, { points });
      return { ok: true, played, points, iceBreakNow: true };
    }
    return { ok: true, played, points: played.reduce((s, id) => s + (isJoker(id) ? 0 : numOf(id)), 0), iceBreakNow: false };
  }

  /** 草稿是否等於回合開始狀態（「抽牌」只在草稿未動過時可直接按） */
  function isDraftPristine(view, draft) {
    const t = draft.table.filter((m) => m.length > 0).map(sigOf).sort();
    const o = view.table.map(sigOf).sort();
    if (t.length !== o.length || t.some((s, i) => s !== o[i])) return false;
    const h = draft.hand.slice().sort((a, b) => a - b), vh = view.hand.slice().sort((a, b) => a - b);
    return h.length === vh.length && h.every((x, i) => x === vh[i]);
  }

  /**
   * 草稿即時狀態，只回「旗標」，不產生說明文字（規格：不合法／未完成只顯示橘底「!」）。
   * melds[i] = {status:'valid'|'bad'|'empty', points, untouched}；ice = {required, points, touched, borrowed}（破冰進度條用）
   */
  function checkDraft(view, draft) {
    const handSet = new Set(view.hand), origSigs = new Set(view.table.map(sigOf));
    const melds = draft.table.map((m) => {
      if (!Array.isArray(m) || m.length === 0) return { status: 'empty', points: 0, untouched: false };
      const a = analyzeMeld(m);
      return { status: a ? 'valid' : 'bad', points: a ? a.points : 0, untouched: origSigs.has(sigOf(m)) };
    });
    let ice = null;
    if (!view.iceBroken) {
      const left = countMap(view.table.map(sigOf));
      let points = 0, borrowed = false;
      draft.table.forEach((m, i) => {
        if (!m.length) return;
        const s = sigOf(m), c = left.get(s) || 0;
        if (c > 0) { left.set(s, c - 1); return; }
        if (m.every((id) => handSet.has(id))) { if (melds[i].status === 'valid') points += melds[i].points; } else borrowed = true;
      });
      let touched = 0;
      for (const c of left.values()) touched += c;
      ice = { required: iceNeed(view), points, touched, borrowed };
    }
    const strict = validateTurn(view, { table: draft.table.filter((m) => m.length), hand: draft.hand });
    return {
      canSubmit: strict.ok, code: strict.ok ? null : strict.code, melds, ice,
      played: strict.ok ? strict.played : draft.table.flat().filter((id) => handSet.has(id)),
      canDraw: isDraftPristine(view, draft),
    };
  }

  /* ───────── 遊戲狀態 ───────── */
  const cloneState = (s) => ({
    ...s,
    hands: s.hands.map((h) => h.slice()), pool: s.pool.slice(),
    table: s.table.map((m) => m.slice()), iceBroken: s.iceBroken.slice(),
  });

  function newGame({ players = 4, seed = Date.now(), iceBreakPoints = RULES.iceBreakPoints } = {}) {
    const deck = shuffle(createDeck(), mulberry32(seed));
    const hands = Array.from({ length: players }, () => deck.splice(0, RULES.tilesPerHand).sort((a, b) => a - b));
    return { players, hands, pool: deck, table: [], iceBroken: Array(players).fill(false), turn: 0, passes: 0, status: 'playing', winner: null, stalemate: false, iceBreakPoints };
  }
  const viewOf = (s, p) => ({ table: s.table, hand: s.hands[p], iceBroken: s.iceBroken[p], iceBreakPoints: s.iceBreakPoints });

  function applyPlay(state, next) {
    if (state.status !== 'playing') return { ok: false, code: 'GAME_OVER' };
    const p = state.turn, v = validateTurn(viewOf(state, p), next);
    if (!v.ok) return v;
    const s = cloneState(state);
    s.table = next.table.map((m) => m.slice());
    s.hands[p] = next.hand.slice();
    s.iceBroken[p] = true;
    s.passes = 0;
    if (s.hands[p].length === 0) { s.status = 'finished'; s.winner = p; } else s.turn = (p + 1) % s.players;
    return { ok: true, state: s };
  }

  /** 僵局勝者：手牌點數最低；平手取張數較少；再平手取座位在前者 */
  function stalemateWinner(hands) {
    let best = 0;
    for (let i = 1; i < hands.length; i++) {
      const a = handPoints(hands[i]), b = handPoints(hands[best]);
      if (a < b || (a === b && hands[i].length < hands[best].length)) best = i;
    }
    return best;
  }

  /** 抽牌（也用於逾時）。牌堆已空視為 pass；全員連續 pass 即僵局。 */
  function applyDraw(state) {
    const s = cloneState(state), p = s.turn;
    if (s.pool.length > 0) { s.hands[p].push(s.pool.pop()); s.passes = 0; } else s.passes++;
    if (s.passes >= s.players) { s.status = 'finished'; s.stalemate = true; s.winner = stalemateWinner(s.hands); }
    else s.turn = (p + 1) % s.players;
    return s;
  }

  /* ───────── AI（簡單／普通；困難版桌面重組由下一階段補） ───────── */
  const AI_PRESETS = {
    /* 幼年：找手牌可成的牌組＋把單張一般牌接到桌面既有牌組；會用「手牌中的」Joker 直接組新牌組（符合成組與破冰計分即可），
       但不取場上 Joker、也不把 Joker 接到既有牌組（attachToTable 不接 Joker）、不動桌面 */
    easy: { allowJoker: true, extend: true, maxMelds: Infinity, timeMs: 80, nodeLimit: 8000, jokerBonus: 0 },
    /* 青年以上基底：會用 Joker（手牌 Joker 自己組牌，積極打出） */
    normal: { allowJoker: true, extend: true, maxMelds: Infinity, timeMs: 300, nodeLimit: 60000, jokerBonus: 12 },
  };

  function handToCounts(hand) {
    const cnt = new Int8Array(52);
    let jokers = 0;
    for (const id of hand) { if (isJoker(id)) jokers++; else cnt[colorOf(id) * 13 + numOf(id) - 1]++; }
    return { cnt, jokers };
  }

  function genShapes(cnt, jokers) {
    const shapes = [];
    for (let c = 0; c < 4; c++) for (let s = 1; s <= 11; s++) for (let L = 3; L <= 5 && s + L - 1 <= 13; L++) {
      const cells = []; let missing = 0;
      for (let k = 0; k < L; k++) { const idx = c * 13 + s - 1 + k; if (cnt[idx] > 0) cells.push(idx); else missing++; }
      if (missing > 2 || missing > jokers || cells.length < 2) continue;
      shapes.push({ kind: 'run', cells, jokers: missing, points: L * s + (L * (L - 1)) / 2, value: cells.reduce((a, i) => a + (i % 13) + 1, 0) });
    }
    for (let n = 1; n <= 13; n++) for (let mask = 1; mask < 16; mask++) {
      const cells = []; let ok = true;
      for (let c = 0; c < 4; c++) {
        if (!(mask & (1 << c))) continue;
        const idx = c * 13 + n - 1;
        if (cnt[idx] > 0) cells.push(idx); else { ok = false; break; }
      }
      if (!ok) continue;
      const p = cells.length;
      if (p >= 3) shapes.push({ kind: 'group', cells, jokers: 0, points: n * p, value: n * p });
      else if (p === 2 && jokers >= 1) shapes.push({ kind: 'group', cells, jokers: 1, points: n * 3, value: n * 2 });
      else if (p === 1 && jokers >= 2) shapes.push({ kind: 'group', cells, jokers: 2, points: n * 3, value: n });
    }
    return shapes;
  }

  function searchMelds(shapes, cnt, jokers, minPts, handSize, o) {
    const deadline = Date.now() + o.timeMs;
    let nodes = 0, aborted = false, best = null;
    const picks = [];
    const rec = (start, pts, val, jUsed, tiles) => {
      if (++nodes > o.nodeLimit || ((nodes & 255) === 0 && Date.now() > deadline)) { aborted = true; return; }
      if (picks.length > 0 && pts >= minPts) {
        const score = val + ((o.jokerBonus || 0) - 0.01) * jUsed + (tiles === handSize ? 1e6 : 0);
        if (!best || score > best.score) best = { score, picks: picks.slice() };
      }
      if (picks.length >= o.maxMelds) return;
      for (let i = start; i < shapes.length && !aborted; i++) {
        const sh = shapes[i];
        if (sh.jokers > jokers - jUsed) continue;
        let fit = true;
        for (const idx of sh.cells) if (cnt[idx] <= 0) { fit = false; break; }
        if (!fit) continue;
        for (const idx of sh.cells) cnt[idx]--;
        picks.push(i);
        rec(i, pts + sh.points, val + sh.value, jUsed + sh.jokers, tiles + sh.cells.length + sh.jokers);
        picks.pop();
        for (const idx of sh.cells) cnt[idx]++;
      }
    };
    rec(0, 0, 0, 0, 0);
    return best;
  }

  function materialize(hand, shapes, picks) {
    const stacks = new Map(), jokerStack = [];
    for (const id of hand) {
      if (isJoker(id)) { jokerStack.push(id); continue; }
      const k = colorOf(id) * 13 + numOf(id) - 1;
      if (!stacks.has(k)) stacks.set(k, []);
      stacks.get(k).push(id);
    }
    const melds = [];
    for (const i of picks) {
      const sh = shapes[i], m = [];
      for (const idx of sh.cells) m.push(stacks.get(idx).pop());
      for (let k = 0; k < sh.jokers; k++) m.push(jokerStack.pop());
      melds.push(m);
    }
    const used = new Set(melds.flat());
    return { melds, rest: hand.filter((id) => !used.has(id)) };
  }

  function attachToTable(table, hand) {
    table = table.map((m) => m.slice()); hand = hand.slice();
    let changed = true;
    while (changed) {
      changed = false;
      for (let h = 0; h < hand.length; h++) {
        const id = hand[h];
        if (isJoker(id)) continue;
        for (const m of table) {
          if (analyzeMeld([...m, id])) { m.push(id); hand.splice(h, 1); h--; changed = true; break; }
        }
      }
    }
    return { table, hand };
  }

  /** 手上有沉睡的鳩牌（view.asleep）時，電腦當作沒有那張牌來想，想完再放回手牌。plan(view) → {action, …} */
  function planAwake(view, plan) {
    const zz = view.asleep, mv = plan({ ...view, asleep: undefined, hand: view.hand.filter((id) => !zz.includes(id)) });
    return mv.action === 'play' ? { ...mv, hand: mv.hand.concat(zz) } : mv;
  }

  /** 回傳 {action:'draw'} 或 {action:'play', table, hand}（保證通過 validateTurn） */
  function aiChooseMove(view, level = 'normal', rng = Math.random) {
    if (view.asleep) return planAwake(view, (v) => aiChooseMove(v, level, rng));
    const o = AI_PRESETS[level] || AI_PRESETS.normal;
    const { table, hand, iceBroken } = view;
    const minPts = iceBroken ? 0 : iceNeed(view);
    const { cnt, jokers } = handToCounts(hand);
    const J = o.allowJoker ? jokers : 0;
    const shapes = genShapes(cnt, J).sort((a, b) => b.value - a.value);
    const best = searchMelds(shapes, cnt, J, minPts, hand.length, o);
    let melds = [], rest = hand;
    if (best) ({ melds, rest } = materialize(hand, shapes, best.picks));
    else if (!iceBroken) return { action: 'draw' };
    let newTable = [...table.map((m) => m.slice()), ...melds];
    if (o.extend && iceBroken) { const r = attachToTable(newTable, rest); newTable = r.table; rest = r.hand; }
    const next = { table: newTable, hand: rest };
    return validateTurn(view, next).ok ? { action: 'play', ...next } : { action: 'draw' };
  }

  /* ───────── 桌面變動分析（給電腦動畫用） ───────── */
  /** 舊桌面中「被拆開」的牌組索引：沒有任何新牌組完整包含它的牌（單純接牌／合併不算拆） */
  function brokenOriginals(oldT, newT) {
    const sets = newT.map((m) => new Set(m));
    const out = [];
    oldT.forEach((m, i) => { if (!sets.some((st) => m.every((id) => st.has(id)))) out.push(i); });
    return out;
  }
  /**
   * 把桌面變動拆成逐步動作。回傳 {broken:[舊索引], steps:[{meld, bases:[舊索引], moving:[id…]}]}
   * meld = 新牌組（依 layoutMeld 排序）；bases = 完整保留在此牌組內的舊牌組；moving = 其餘要「飛進來」的牌。
   * 與舊牌組完全相同者略過；接牌／合併步驟排在前面，全新牌組在後。
   */
  function planTable(oldT, newT) {
    const broken = brokenOriginals(oldT, newT), steps = [];
    for (const m of newT) {
      const st = new Set(m), bases = [];
      oldT.forEach((o, i) => { if (o.every((id) => st.has(id))) bases.push(i); });
      const inBase = new Set(bases.flatMap((i) => oldT[i]));
      const moving = m.filter((id) => !inBase.has(id));
      if (bases.length === 1 && moving.length === 0) continue;
      const lay = layoutMeld(m);
      const order = lay ? lay.map((x) => x.id) : m.slice();
      steps.push({ meld: order, bases, moving: order.filter((id) => !inBase.has(id)) });
    }
    steps.sort((a, b) => (b.bases.length > 0) - (a.bases.length > 0));
    return { broken, steps };
  }

  /* ───────── 出牌過場動畫的時間表（單人電腦動畫與連線版共用同一組數字） ─────────
     ui 的 animatePlay 照這裡的節奏播放；連線版的權威端用 netAnimMs 算出動畫多長，下一位的回合時間從動畫結束才開始倒數。 */
  const ANIM = Object.freeze({ broken: 750, target: 420, fly: 420, settle: 250, final: 320, stagMin: 60, stagMax: 170, stagTotal: 2200, netMax: 10000, netSimple: 1500, netLag: 400 });
  /** 每個步驟實際要飛的牌（同 animatePlay：要接的新牌＋被併進來的其他原牌組） */
  function stepMoving(oldT, st) {
    const extra = new Set(st.bases.slice(1).flatMap((i) => oldT[i]));
    return st.meld.filter((id) => st.moving.includes(id) || extra.has(id));
  }
  /** 動畫時間表：{plan, stag 每張牌的間隔, ms 全長}；pre＝已算好的 planTable 結果（可省略） */
  function animPlan(oldT, newT, pre) {
    const plan = pre || planTable(oldT, newT);
    const total = plan.steps.reduce((a, st) => a + st.moving.length, 0) || 1;
    const stag = Math.max(ANIM.stagMin, Math.min(ANIM.stagMax, ANIM.stagTotal / total));
    let ms = (plan.broken.length ? ANIM.broken : 0) + ANIM.final;
    for (const st of plan.steps) ms += (st.bases.length ? ANIM.target : 0) + stepMoving(oldT, st).length * stag + ANIM.fly + ANIM.settle;
    return { plan, stag, ms: Math.round(ms) };
  }
  /** 連線版：這手出牌的過場動畫要多久（含傳輸緩衝）。太複雜（逐步動畫超過 10 秒）就改成「只高亮變動牌組」的短版，simple:true */
  function netAnim(oldT, newT) {
    let a; try { a = animPlan(oldT, newT); } catch (_) { a = null; }
    if (!a || a.ms > ANIM.netMax) return { simple: true, ms: ANIM.netSimple + ANIM.netLag };
    return { simple: false, ms: a.ms + ANIM.netLag };
  }

  /* ───────── 對手難度與命名：座位固定（小廖／小鳩／小特），顯示名＝難度前綴＋座位名；同難度也不編號 ───────── */
  const BOT_STAGES = [
    { id: 'easy', stage: '幼年' },
    { id: 'mid', stage: '青年' },
    { id: 'hard', stage: '成年' },
    { id: 'master', stage: '大師' },
  ];
  const BOT_SEATS = ['小廖', '小鳩', '小特'];
  const isBotLevel = (x) => BOT_STAGES.some((b) => b.id === x);
  const botsComplete = (levels) => Array.isArray(levels) && levels.length === 3 && levels.every(isBotLevel);
  /** levels：三個難度 id（可含 null＝尚未選）。回傳每個座位的顯示名；未選者回傳 null */
  const botNames = (levels) => BOT_SEATS.map((seat, i) => { const b = BOT_STAGES.find((x) => x.id === levels[i]); return b ? b.stage + seat : null; });

  /* ───────── 單人模式：局數與排行榜分榜（比照鳩特花牌：只有單人模式有排行榜，連線對局不記錄） ─────────
     一場可選一／三／五局，成績＝整場累計點數（每局零和計分加總）。
     排行榜只收「標準破冰」的一局與三局（免破冰點數、五局都不列入），依三位對手中「最弱」的難度分成幼年／青年／成年／大師四類，共 8 個榜。 */
  const MATCH_ROUNDS = [1, 3, 5];
  const RANK_ROUNDS = [1, 3];
  const isMatchRounds = (r) => MATCH_ROUNDS.includes(r);
  /** 分榜 id：一局＝i30_d{最低難度 0～3}（沿用原本的榜，舊成績保留），三局＝i30_d{…}_r3；不列入排行榜的設定回傳 null */
  function soloBoard(ice, levels, rounds = 1) {
    if (!botsComplete(levels) || ice !== RULES.iceBreakPoints || !RANK_ROUNDS.includes(rounds)) return null;
    const d = Math.min(...levels.map((id) => BOT_STAGES.findIndex((b) => b.id === id)));
    return `i30_d${d}` + (rounds === 1 ? '' : '_r' + rounds);
  }
  const isSoloBoard = (b) => typeof b === 'string' && /^i30_d[0-3](_r3)?$/.test(b);
  const boardRounds = (b) => (isSoloBoard(b) ? (/_r3$/.test(b) ? 3 : 1) : 0);
  const boardLevel = (b) => (isSoloBoard(b) ? +b[5] : -1);
  const SOLO_BOARDS = RANK_ROUNDS.flatMap((r) => [3, 2, 1, 0].map((d) => `i30_d${d}` + (r === 1 ? '' : '_r' + r)));
  const ROUND_NAMES = { 1: '一局', 3: '三局', 5: '五局' };
  /** 分榜顯示名，例如「一局・全大師」「三局・成年以上」（難度沿用 BOT_STAGES 的幼年／青年／成年／大師） */
  function soloBoardName(b) {
    if (!isSoloBoard(b)) return '';
    const d = boardLevel(b);
    return ROUND_NAMES[boardRounds(b)] + '・' + (d === 3 ? '全大師' : BOT_STAGES[d].stage + '以上');
  }

  const RK = {
    RULES, JOKER_IDS, JIU_BASE, JIU_MAX, isJoker, isJiu, isDyed, baseOf, dye, colorOf, numOf, tileValue, makeTileId, createDeck, isTileId, mulberry32, shuffle,
    analyzeMeld, isValidMeld, layoutMeld, handPoints, scoreRound, validateTurn, isDraftPristine, checkDraft,
    newGame, viewOf, applyPlay, applyDraw, stalemateWinner, AI_PRESETS, aiChooseMove, planAwake, attachToTable, brokenOriginals, planTable, ANIM, stepMoving, animPlan, netAnim, BOT_STAGES, BOT_SEATS, isBotLevel, botsComplete, botNames,
    soloBoard, isSoloBoard, SOLO_BOARDS, soloBoardName, boardRounds, boardLevel, MATCH_ROUNDS, RANK_ROUNDS, ROUND_NAMES, isMatchRounds,
  };
  if (typeof module === 'object' && module.exports) module.exports = RK;
  else root.RummikubCore = RK;
})(typeof window !== 'undefined' ? window : globalThis);
