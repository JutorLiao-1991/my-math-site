/* 鳩特拉密：困難 AI（成年小廖）——桌面重組搜尋。純函式；瀏覽器放 Web Worker（games/rummikub_worker.js），測試在 Node 直接跑。
   做法：把「要溶解的桌面牌組＋手牌」視為一個多重集合，做精確覆蓋：桌牌必須全部被覆蓋、手牌可選用，目標是打出最多手牌點數。
   迭代加深：先溶解 1 個牌組、2 個、3～4 個（取關聯度高者）、最後整桌；每一步都受時間盒與節點上限約束，逾時回傳目前最佳或退回普通 AI。
   所有結果都再用 validateTurn 驗過才回傳。 */
(function (root) {
  'use strict';
  const C = root.RummikubCore || (typeof require === 'function' ? require('./rummikub_core.js') : null);
  const { isJoker, colorOf, numOf, validateTurn, brokenOriginals } = C;

  const NT = 52;                 /* 牌型：type = (num-1)*4 + color */
  const NEG = -Infinity;
  const JV = 12;                 /* 打出手牌 Joker 的獎勵（鼓勵用 Joker 組牌） */
  const CLEAR = 100000;          /* 清空手牌加分 */
  const MEMO_CAP = 200000;
  const ABORT = Symbol('abort');
  const defaultNow = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const typeOfId = (id) => (numOf(id) - 1) * 4 + colorOf(id);
  const cloneTable = (t) => t.map((m) => m.slice());
  const nextOf = (mv) => (mv && mv.action === 'play' ? { table: mv.table, hand: mv.hand } : null);

  /** 打分（與搜尋目標一致）：清空 +CLEAR；打出牌面和×10；每張打出的手牌 Joker +JV */
  function scoreMove(view, next) {
    const handSet = new Set(view.hand);
    let pts = 0, jokers = 0, n = 0;
    for (const m of next.table) for (const id of m) {
      if (!handSet.has(id)) continue;
      n++;
      if (isJoker(id)) jokers++; else pts += 10 * numOf(id);
    }
    if (n === 0) return -Infinity;
    return (next.hand.length === 0 ? CLEAR : 0) + pts + JV * jokers;
  }
  const passes = (view, next) => validateTurn(view, next).ok;

  /**
   * 精確覆蓋求解（以牌型計數，不看實際 id）。
   * req[t]：必須覆蓋的桌牌數；opt[t]：可選用的手牌數；reqJ/optJ 同理 Joker。
   * 階段一：錨定「最小的未覆蓋必選牌」，枚舉含它的合法牌組；階段二：必選牌全覆蓋後，只用手牌再開新牌組，可跳過。
   * 回傳 {value, shapes} | null（無解）| {aborted:true}
   */
  function solveExact(req, opt, reqJ, optJ, ctl) {
    const cnt = new Int8Array(NT), rq = new Int8Array(NT);
    for (let t = 0; t < NT; t++) { cnt[t] = req[t] + opt[t]; rq[t] = req[t]; }
    let J = reqJ + optJ, rJ = reqJ, skipped = false;
    const memo = new Map(), buf = new Array(NT + 3).fill(48);
    let nodes = 0, sAnchor = -1, sOpt = -1, sUb = 0;

    const scan = () => {
      sAnchor = -1; sOpt = -1; sUb = 0;
      for (let t = 0; t < NT; t++) {
        const c = cnt[t], r = rq[t];
        buf[t] = 48 + c * 16 + r;                     /* 變色後同一種牌最多 8 張，c、r 都要分得開 */
        if (r > 0 && sAnchor < 0) sAnchor = t;
        if (c > 0 && sOpt < 0) sOpt = t;
        sUb += (c - r) * 10 * ((t >> 2) + 1);
      }
      sUb += (J - rJ) * JV;
      buf[NT] = 48 + J; buf[NT + 1] = 48 + rJ; buf[NT + 2] = skipped ? 49 : 48;
      return String.fromCharCode.apply(null, buf);
    };
    const canCover = (t) => {
      const n = (t >> 2) + 1, c = t & 3;
      let distinct = 0;
      for (let k = 0; k < 4; k++) if (cnt[((n - 1) << 2) | k] > 0) distinct++;
      if (distinct + J >= 3) return true;
      for (let s = Math.max(1, n - 2); s <= Math.min(n, 11); s++) {
        let miss = 0;
        for (let x = s; x < s + 3; x++) if (cnt[((x - 1) << 2) | c] === 0) miss++;
        if (miss <= J) return true;
      }
      return false;
    };
    const genShapes = (t) => {                       /* 以 t 為錨點的所有合法牌組形狀；cells 內 -1 代表 Joker */
      const n = (t >> 2) + 1, c = t & 3, base = (n - 1) << 2, out = [], others = [];
      for (let k = 0; k < 4; k++) if (k !== c && cnt[base | k] > 0) others.push(base | k);
      for (let mask = 1; mask < (1 << others.length); mask++) {
        const sel = [t];
        for (let i = 0; i < others.length; i++) if (mask & (1 << i)) sel.push(others[i]);
        for (let j = 0; j <= Math.min(2, J); j++) {
          const len = sel.length + j;
          if (len < 3 || len > 4) continue;
          const cells = sel.slice();
          for (let q = 0; q < j; q++) cells.push(-1);
          out.push(cells);
        }
      }
      const cells = [];
      const putCell = (x, s, jk) => {
        if (x > 13) return;
        if (x === n) { cells.push(t); advance(x, s, jk); cells.pop(); return; }
        const ty = ((x - 1) << 2) | c;
        if (cnt[ty] > 0) { cells.push(ty); advance(x, s, jk); cells.pop(); }
        if (jk < J) { cells.push(-1); advance(x, s, jk + 1); cells.pop(); }
      };
      const advance = (x, s, jk) => {
        if (x >= n && x - s + 1 >= 3) out.push(cells.slice());
        putCell(x + 1, s, jk);
      };
      for (let s = n; s >= 1; s--) putCell(s, s, 0);
      return out;
    };
    const gainOf = (shape) => {
      let g = 0, jk = 0;
      for (const ty of shape) { if (ty < 0) jk++; else if (rq[ty] === 0) g += 10 * ((ty >> 2) + 1); }
      return g + JV * Math.max(0, jk - rJ);
    };
    const place = (shape) => {
      let mask = 0, jk = 0;
      for (let i = 0; i < shape.length; i++) {
        const ty = shape[i];
        if (ty < 0) { jk++; continue; }
        cnt[ty]--;
        if (rq[ty] > 0) { rq[ty]--; mask |= 1 << i; }
      }
      const jr = Math.min(jk, rJ);
      J -= jk; rJ -= jr;
      return mask | (jr << 16);
    };
    const unplace = (shape, tok) => {
      const mask = tok & 0xffff, jr = tok >> 16;
      let jk = 0;
      for (let i = 0; i < shape.length; i++) {
        const ty = shape[i];
        if (ty < 0) { jk++; continue; }
        cnt[ty]++;
        if (mask & (1 << i)) rq[ty]++;
      }
      J += jk; rJ += jr;
    };

    function f() {
      if ((nodes++ & 127) === 0 && (nodes > ctl.nodeLimit || ctl.now() > ctl.deadline)) throw ABORT;
      const key = scan(), anchor = sAnchor, optAnchor = sOpt;
      const bound = sUb + (skipped ? 0 : CLEAR);
      if (anchor < 0 && optAnchor < 0) {
        if (rJ > 0) return NEG;
        return !skipped && J === 0 ? CLEAR : 0;
      }
      const hit = memo.get(key);
      if (hit !== undefined) return hit.v;
      if (memo.size >= MEMO_CAP) throw ABORT;
      if (anchor >= 0) {
        for (let t = anchor; t < NT; t++) if (rq[t] > 0 && !canCover(t)) { memo.set(key, { v: NEG, ch: null }); return NEG; }
      }
      const t0 = anchor >= 0 ? anchor : optAnchor;
      const scored = genShapes(t0).map((s) => ({ s, g: gainOf(s) })).sort((a, b) => b.g - a.g);
      let best = NEG, bestCh = null;
      for (const { s, g } of scored) {
        const tok = place(s);
        const v = f();
        unplace(s, tok);
        if (g + v > best) { best = g + v; bestCh = s; if (best >= bound) break; }
      }
      if (anchor < 0 && best < bound) {              /* 階段二：可跳過這張手牌 */
        const was = skipped;
        cnt[t0]--; skipped = true;
        const v = f();
        cnt[t0]++; skipped = was;
        if (v > best) { best = v; bestCh = { skip: t0 }; }
      }
      memo.set(key, { v: best, ch: bestCh });
      return best;
    }

    let root0;
    try { root0 = f(); } catch (e) { if (e === ABORT) return { aborted: true }; throw e; }
    if (root0 === NEG) return null;
    const shapes = [];                                /* 沿 memo 重建選擇 */
    for (;;) {
      const key = scan();
      if (sAnchor < 0 && sOpt < 0) break;
      const ent = memo.get(key);
      if (!ent || !ent.ch) return null;
      if (Array.isArray(ent.ch)) { place(ent.ch); shapes.push(ent.ch.slice()); }
      else { cnt[ent.ch.skip]--; skipped = true; }
    }
    return { value: root0, shapes };
  }

  /** 溶解桌面牌組 D（索引陣列）後，與手牌一起求解；回傳 {value,next} | null | {aborted:true} */
  function trySubset(table, hand, D, ctl) {
    const req = new Int8Array(NT), opt = new Int8Array(NT), pools = new Map(), tJ = [], hJ = [];
    const push = (t, id) => { if (!pools.has(t)) pools.set(t, []); pools.get(t).push(id); };
    for (const i of D) for (const id of table[i]) {
      if (isJoker(id)) tJ.push(id); else { const t = typeOfId(id); req[t]++; push(t, id); }   /* 桌牌先入池，先被取用 */
    }
    for (const id of hand) { if (isJoker(id)) hJ.push(id); else { const t = typeOfId(id); opt[t]++; push(t, id); } }
    const sol = solveExact(req, opt, tJ.length, hJ.length, ctl);
    if (!sol || sol.aborted) return sol;
    const jokPool = [...tJ, ...hJ], newMelds = [];
    for (const shape of sol.shapes) {
      const ids = [];
      for (const ty of shape) {
        const id = ty < 0 ? jokPool.shift() : (pools.get(ty) || []).shift();
        if (id === undefined) return null;
        ids.push(id);
      }
      newMelds.push(ids);
    }
    const Dset = new Set(D), placed = new Set(newMelds.flat());
    return { value: sol.value, next: { table: [...table.filter((_, i) => !Dset.has(i)).map((m) => m.slice()), ...newMelds], hand: hand.filter((id) => !placed.has(id)) } };
  }

  function* combinations(items, k, start = 0, acc = []) {
    if (acc.length === k) { yield acc.slice(); return; }
    for (let i = start; i <= items.length - (k - acc.length); i++) { acc.push(items[i]); yield* combinations(items, k, i + 1, acc); acc.pop(); }
  }
  function meldRelevance(meld, handReal) {            /* 牌組與手牌的潛在關聯度：同號異色、同色相近、含 Joker */
    let r = 0;
    for (const id of meld) {
      if (isJoker(id)) { r += 2; continue; }
      const n = numOf(id), c = colorOf(id);
      for (const h of handReal) {
        const hn = numOf(h), hc = colorOf(h);
        if (hn === n && hc !== c) r++; else if (hc === c && Math.abs(hn - n) <= 2) r++;
      }
    }
    return r;
  }

  /** 迭代加深：k=1..maxK 個牌組的小重組，最後整桌求解 */
  function searchPass(cur, env, cfg, stats, view0) {
    const { table, hand } = cur;
    const cap = cfg.maxDissolve;
    const handReal = hand.filter((id) => !isJoker(id));
    const rel = table.map((m) => meldRelevance(m, handReal));
    const allIdx = table.map((_, i) => i), relIdx = allIdx.filter((i) => rel[i] > 0);
    const ranked = relIdx.slice().sort((a, b) => rel[b] - rel[a]);
    const levelsDeadline = env.start + (env.deadline - env.start) * 0.75;
    const localView = { table, hand, iceBroken: true };
    let best = null;
    const attempt = (D, deadline, nodeLimit) => {
      if (env.now() >= deadline) { if (env.now() >= env.deadline) stats.timedOut = true; return 'timeout'; }
      stats.solves++;
      const out = trySubset(table, hand, D, { now: env.now, deadline: env.deadline, nodeLimit });
      if (out === null) return 'ok';
      if (out.aborted) { if (env.now() >= env.deadline) { stats.timedOut = true; return 'timeout'; } return 'ok'; }
      if (out.value > 0 && (!best || out.value > best.value)) {
        if (brokenOriginals(view0.table, out.next.table).length > cap) { stats.overCap++; return 'ok'; }
        if (!validateTurn(localView, out.next).ok) { stats.invalidCandidate++; return 'ok'; }
        best = out;
        if (out.value >= CLEAR) return 'cleared';
      }
      return 'ok';
    };
    let status = 'ok';
    levels: for (let k = 1; k <= Math.min(cfg.maxK, cap, table.length); k++) {
      const source = k === 1 ? combinations(relIdx, 1) : k === 2 ? combinations(allIdx, 2) : combinations(ranked.slice(0, cfg.candCap), k);
      for (const D of source) {
        if (k === 2 && !D.some((i) => rel[i] > 0)) continue;
        status = attempt(D, levelsDeadline, cfg.nodeLimit);
        if (status !== 'ok') break levels;
      }
    }
    if (status !== 'cleared' && table.length <= cap && env.now() < env.deadline) attempt(allIdx, env.deadline, Infinity);
    return best;
  }

  /**
   * 困難 AI：桌面重組搜尋。view = {table, hand, iceBroken, iceBreakPoints?}
   * opts: {timeLimitMs=1500, maxK=4, candCap=9, nodeLimit=40000, maxRounds=4, now, onStats}
   * 回傳 {action:'play', table, hand} 或 {action:'draw'}；保證通過 validateTurn，否則退回普通 AI 的結果。
   */
  function aiChooseMoveHard(view, opts = {}) {
    if (view.asleep) return C.planAwake(view, (v) => aiChooseMoveHard(v, opts));      /* 沉睡中的鳩牌不列入規劃 */
    const { timeLimitMs = 1500, maxK = 4, candCap = 9, nodeLimit = 40000, maxRounds = 4, maxDissolve = Infinity, now = defaultNow, onStats } = opts;
    const start = now(), deadline = start + timeLimitMs;
    const stats = { timedOut: false, solves: 0, rounds: 0, usedHard: false, fallback: null, invalidCandidate: 0, overCap: 0, elapsedMs: 0, error: null };
    const finish = (mv) => { stats.elapsedMs = now() - start; if (onStats) onStats(stats); return mv; };
    const normal = () => C.aiChooseMove(view, 'normal');

    if (!view.iceBroken) { stats.fallback = 'ice-not-broken'; return finish(normal()); }
    const base = normal();
    if (view.table.length === 0 || view.hand.length === 0) { stats.fallback = 'nothing-to-rearrange'; return finish(base); }

    const baseNext = nextOf(base);
    let bestScore = baseNext && passes(view, baseNext) ? scoreMove(view, baseNext) : -Infinity;
    let bestNext = null;
    const env = { now, start, deadline }, cfg = { maxK, candCap, nodeLimit, maxDissolve };
    try {
      let cur = { table: cloneTable(view.table), hand: view.hand.slice() };
      for (let r = 0; r < maxRounds && now() < deadline; r++) {
        stats.rounds++;
        const res = searchPass(cur, env, cfg, stats, view);
        if (!res) break;
        if (!passes(view, res.next)) { stats.invalidCandidate++; break; }
        const sc = scoreMove(view, res.next);
        if (sc > bestScore) { bestScore = sc; bestNext = res.next; }
        cur = res.next;
        if (cur.hand.length === 0) break;
      }
    } catch (e) { stats.error = String(e); }
    stats.timedOut = stats.timedOut || now() >= deadline;
    if (bestNext) { stats.usedHard = true; return finish({ action: 'play', table: bestNext.table, hand: bestNext.hand }); }
    stats.fallback = 'normal';
    return finish(base);
  }

  const HARD = { aiChooseMoveHard, scoreMove, nextOf };
  if (typeof module === 'object' && module.exports) module.exports = HARD; else root.RummikubHard = HARD;
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
