/* 鳩特立直麻將：高階電腦（成年、大師）。
   改寫自 majiang-ai v1.3.0（MIT，見 riichi_LICENSE.txt）：期望得分、退向聽、危險度與推守。
   原版靠逐步接收牌局訊息來記牌；這裡改成每次只看 RiichiCore.viewOf() 給的單一座位視角，從公開的河與副露重新算出來，
   所以拿不到牌山、別家手牌與裏寶牌，也沒有需要保存的狀態。
   成年：比有役的有效牌張數與寶牌，聽牌時比期望得分；會看筋與壁；離聽牌還遠就棄和；大牌已有役時默聽。
   大師：二向聽以內全部比期望得分，可退向聽換大牌；依放銃風險與手牌價值推或守；最後一局會考慮名次。 */
(function (root) {
  'use strict';
  const C = root.RiichiCore || (typeof require === 'function' ? require('./riichi_core.js') : null);
  const M = root.RiichiMajiang || (typeof require === 'function' ? require('./riichi_majiang.js') : null);
  const { Util, Shoupai, Shan } = M, N = 4, EPS = 1e-7, SUITS = ['m', 'p', 's', 'z'];
  const WIDTH = [8, 8 * 4, 8 * 4 * 2];                                   /* 各向聽數的期望值換算係數（沿用原版） */
  const LEVEL = {
    /* ev：幾向聽以內計算期望得分｜back：可退向聽｜rank：最後一局考慮名次｜push：依手牌價值推或守｜dama：大牌默聽 */
    hard: { ev: 0, back: false, rank: false, push: false, dama: true },
    master: { ev: 2, back: true, rank: true, push: true, dama: false },
  };
  const LIMIT = 6000;                                                    /* 一次決定最多展開幾種手牌；超過就改用有效牌張數，手機也不會等太久 */
  const norm = C.norm, tilesIn = (m) => (m.match(/\d/g) || []).map((n) => m[0] + n);
  const withRed = (list) => list.flatMap((p) => (p[0] !== 'z' && p[1] === '5' ? [p[0] + '0' + p.slice(2), p] : [p]));

  /* ───────── 向聽數（快速版） ─────────
     期望得分要算上萬次向聽數。同一花色的拆法只算一次就記住；答案與引擎的 Util.xiangting 相同（測試用 40,000 題核對）。 */
  const memo = new Map();
  function sets(b, i) {                                                  /* 面子、搭子、孤張的兩種最佳拆法：a 少留孤張、b 面子最多 */
    if (i > 9) {
      let t = 0, d = 0, g = 0;
      for (let n = 1; n <= 9; n++) { t += b[n]; if (n > 7 || b[n + 1] || b[n + 2]) continue; d += t >> 1; g += t & 1; t = 0; }
      d += t >> 1; g += t & 1; return [[0, d, g], [0, d, g]];
    }
    let [a, c] = sets(b, i + 1);
    const take = (r) => {
      r[0][0]++; r[1][0]++;
      if (r[0][2] < a[2] || (r[0][2] === a[2] && r[0][1] < a[1])) a = r[0];
      if (r[1][0] > c[0] || (r[1][0] === c[0] && r[1][1] > c[1])) c = r[1];
    };
    if (i <= 7 && b[i] && b[i + 1] && b[i + 2]) { b[i]--; b[i + 1]--; b[i + 2]--; const r = sets(b, i); b[i]++; b[i + 1]++; b[i + 2]++; take(r); }
    if (b[i] >= 3) { b[i] -= 3; const r = sets(b, i + 1); b[i] += 3; take(r); }
    return [a.slice(), c.slice()];
  }
  const honors = (b) => { const r = [0, 0, 0]; for (let n = 1; n < b.length; n++) if (b[n] >= 3) r[0]++; else if (b[n]) r[3 - b[n]]++; return [r]; };
  /** 去掉重複，以及每一項都不如別人的拆法 */
  const best = (list) => list.filter((a, i) => !list.some((b, j) => j !== i && b[0] >= a[0] && b[1] >= a[1] && b[2] >= a[2] && (j < i || b[0] > a[0] || b[1] > a[1] || b[2] > a[2])));
  /** 一種花色：l＝[不取雀頭的拆法, 取一對當雀頭的拆法]；two、one＝對子與單張種數；yao、yp＝么九字牌種數與有沒有成對 */
  let ids = 0;
  function split(b, z) {
    let k = 0; for (let n = 1; n < b.length; n++) k = k * 5 + b[n];
    k = k * 2 + (z ? 1 : 0); let r = memo.get(k); if (r) return r;
    const f = z ? honors : (q) => sets(q, 1), pair = []; r = { id: ++ids, l: [best(f(b)), []], two: 0, one: 0, yao: 0, yp: 0 };
    for (let n = 1; n < b.length; n++) {
      if (b[n] >= 2) { b[n] -= 2; pair.push(...f(b)); b[n] += 2; r.two++; } else if (b[n]) r.one++;
      if (b[n] && (z || n === 1 || n === 9)) { r.yao++; if (b[n] > 1) r.yp = 1; }
    }
    r.l[1] = best(pair); memo.set(k, r); return r;
  }
  const cross = (A, B) => A.flatMap((a) => B.map((b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]));
  const memo2 = new Map();
  function join(a, b) {                                                  /* 兩種花色合起來 */
    const k = a.id * 4194304 + b.id; let r = memo2.get(k);
    if (!r) { if (memo2.size > 200000) memo2.clear(); r = [best(cross(a.l[0], b.l[0])), best(cross(a.l[1], b.l[0]).concat(cross(a.l[0], b.l[1])))]; memo2.set(k, r); }
    return r;
  }
  const need = (m, d, g, j) => { const n = j ? 4 : 5; if (m > 4) { d += m - 4; m = 4; } if (m + d > 4) { g += m + d - 4; d = 4 - m; } if (m + d + g > n) g = n - m - d; return 13 - m * 3 - (j ? d + 1 : d) * 2 - g; };
  function total(m, p, s, z, f) {
    const A = join(m, p), B = join(s, z); let min = 13;
    for (let i = 0; i < 3; i++) for (const a of A[i & 1]) for (const b of B[i >> 1]) { const x = need(f + a[0] + b[0], a[1] + b[1], a[2] + b[2], i > 0); if (x < min) min = x; }
    if (f) return min;
    const two = Math.min(7, m.two + p.two + s.two + z.two), one = m.one + p.one + s.one + z.one, yao = m.yao + p.yao + s.yao + z.yao;
    return Math.min(min, 13 - yao - (m.yp | p.yp | s.yp | z.yp), 13 - two * 2 - Math.min(one, 7 - two));   /* 國士無雙、七對子 */
  }
  function shanten(sp) {
    const q = sp._bingpai, x = total(split(q.m), split(q.p), split(q.s), split(q.z, 1), sp._fulou.length);
    return x === -1 && sp._zimo && sp._zimo.length > 2 ? 0 : x;
  }
  /** 有效牌：摸到會讓向聽數前進的牌（13 張時） */
  function accepts(sp) {
    const q = sp._bingpai, f = sp._fulou.length, t = SUITS.map((s) => split(q[s], s === 'z')), x = total(...t, f), out = [];
    SUITS.forEach((s, i) => {
      const b = q[s], u = t.slice();
      for (let n = 1; n < b.length; n++) { if (b[n] >= 4) continue; b[n]++; u[i] = split(b, i === 3); b[n]--; if (total(...u, f) < x) out.push(s + n); }
    });
    return out;
  }

  /* ───────── 從視角記牌 ───────── */
  /** 每種牌還有幾張沒現身。索引 0 是赤五，索引 5 含赤五（與原版相同） */
  function countLeft(v) {
    const n = {}, a = v.rules.aka;
    for (const s of SUITS) n[s] = [s === 'z' ? 0 : a[s] || 0, 4, 4, 4, 4, 4, 4, 4].concat(s === 'z' ? [] : [4, 4]);
    const see = (p) => { n[p[0]][p[1]]--; if (p[1] === '0') n[p[0]][5]--; };
    (v.hand.split(',')[0].match(/[mpsz]\d+/g) || []).flatMap(tilesIn).forEach(see); v.dora.forEach(see);
    v.melds.forEach((ms) => ms.forEach((m) => tilesIn(m).forEach(see)));
    v.rivers.forEach((r) => r.forEach((x) => { if (x.c === undefined) see(x.p); }));
    return n;
  }
  /** 全場打牌的先後：從莊家開始，被鳴走的下一張由鳴牌的人打，其餘輪到下家 */
  function discardOrder(v) {
    const at = [0, 0, 0, 0], out = []; let seat = v.dealer;
    for (;;) { const x = v.rivers[seat][at[seat]++]; if (!x) return out; out.push({ seat, ...x }); seat = x.c === undefined ? (seat + 1) % N : x.c; }
  }
  /** 對每一家都安全的牌：自己打過的，加上立直後別人打出而沒被榮和的 */
  function safeTiles(v) {
    const safe = [{}, {}, {}, {}], on = [0, 0, 0, 0];
    for (const x of discardOrder(v)) {
      const p = norm(x.p); safe[x.seat][p] = 1; if (x.r) on[x.seat] = 1;
      for (let i = 0; i < N; i++) if (on[i]) safe[i][p] = 1;
    }
    return safe;
  }

  /** 剩餘張數換算成「之後自己摸得到的期望張數」；搜尋時可以暫時拿走一張 */
  class Wall {
    constructor(n, draws) {
      this.n = {}; this.sum = 0; this.draws = draws;
      for (const s of SUITS) n[s].forEach((c, i) => { if (s === 'z' && !i) return; const k = i === 5 && s !== 'z' ? c - n[s][0] : c; this.n[s + i] = k; this.sum += k; });
    }
    real(p) { return this.n[p.slice(0, 2)]; }
    val(p) { return this.draws > 0 && this.sum > 0 ? this.n[p.slice(0, 2)] * this.draws / this.sum : 0; }
    pop(p) { this.n[p.slice(0, 2)]--; this.sum--; this.draws -= N; }
    push(p) { this.n[p.slice(0, 2)]++; this.sum++; this.draws += N; }
  }

  class Brain {
    constructor(v, level) {
      this.v = v; this.o = LEVEL[level]; this.n = countLeft(v); this.wall = new Wall(this.n, v.left); this.nodes = 0;
      this.me = (v.seat - v.dealer + N) % N; this.check = !v.rules.kuikae; this.cacheEv = new Map(); this.cachePt = new Map();
      this.lib = C.libRules(v.rules); this.threats = v.riichi.map((r, i) => (r && i !== v.seat ? i : -1)).filter((i) => i >= 0);
      this.last = this.o.rank && v.rules.length !== 'one' && v.wind === (v.rules.length === 'south' ? 1 : 0) && v.kyoku === N - 1;
      this.place = C.ranking(v).indexOf(v.seat);
      /* 最後一局：領先時更不願放銃，墊底時更願意拚 */
      this.nerve = this.last ? [1.6, 1, 1, 0.6][this.place] : 1;
    }
    x(sp) { return shanten(sp); }
    count(p) { return this.n[p[0]][+p[1] || 5]; }
    ukeire(sp) { return accepts(sp).reduce((t, p) => t + this.count(p), 0); }

    /* ── 有役的向聽數：只算「門前清、役牌、斷么九、對對和、染手」走得到的路 ── */
    xYaku(sp) {
      const v = this.v, b = sp._bingpai, f = sp._fulou; let r = sp.menqian ? this.x(sp) : Infinity, have = 0, pair = null;
      for (const n of [v.wind + 1, this.me + 1, 5, 6, 7]) {
        if (b.z[n] >= 3 || f.some((m) => m[0] === 'z' && +m[1] === n)) have = 1; else if (b.z[n] === 2 && this.n.z[n]) pair = `z${n}${n}${n}+`;
      }
      if (have) return this.x(sp);
      if (pair) { const t = sp.clone(); t.fulou(pair, false); t._zimo = null; r = Math.min(r, shanten(t) + 1); }
      if ((v.rules.kuitan || sp.menqian) && !f.some((m) => /^z|[19]/.test(m))) {
        const t = sp.clone(); for (const s of 'mps') { t._bingpai[s][1] = 0; t._bingpai[s][9] = 0; } t._bingpai.z = [0, 0, 0, 0, 0, 0, 0, 0]; r = Math.min(r, shanten(t));
      }
      if (f.every((m) => /^[mpsz](\d)\1\1/.test(m.replace(/0/g, '5')))) {
        let k = f.length, d = 0; for (const s of SUITS) for (let i = 1; i < b[s].length; i++) if (b[s][i] >= 3) k++; else if (b[s][i] === 2) d++;
        if (k + d > 5) d = 5 - k; r = Math.min(r, 8 - k * 2 - d);
      }
      for (const s of 'mps') {
        if (f.some((m) => m[0] !== s && m[0] !== 'z')) continue;
        const t = sp.clone(); for (const q of 'mps') if (q !== s) t._bingpai[q] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0]; r = Math.min(r, shanten(t));
      }
      return r;
    }
    /** 有役的有效牌：能碰的標 '+'、只能吃的標 '-'（別家打出也拿得到，所以比較值錢） */
    usefulYaku(sp) {
      const x = this.xYaku(sp);
      return (Util.tingpai(sp, (t) => this.xYaku(t)) || []).map((p) => {
        if (x <= 0) return p;
        const ok = (list) => (list || []).some((m) => this.xYaku(sp.clone().fulou(m)) < x);
        return ok(sp.get_peng_mianzi(p + '+')) ? p + '+' : this.v.rules.chi && ok(sp.get_chi_mianzi(p + '-', this.check)) ? p + '-' : p;
      });
    }
    reach(sp) { return withRed(this.usefulYaku(sp)).reduce((t, p) => t + this.wall.real(p) * (p[2] === '+' ? 4 : p[2] === '-' ? 2 : 1), 0); }

    /* ── 期望得分 ── */
    points(sp) {
      const k = sp.toString(); let r = this.cachePt.get(k);
      if (r === undefined) {
        const h = Util.hule(sp, null, { rule: this.lib, zhuangfeng: this.v.wind, menfeng: this.me, hupai: { lizhi: sp.menqian ? 1 : 0 }, baopai: this.v.dora, jicun: { changbang: 0, lizhibang: 0 } });
        r = this.worth((h && h.defen) || 0); this.cachePt.set(k, r);
      }
      return r;
    }
    /** 最後一局：和牌點數加上名次改變的價值；不會改變名次的小牌打折 */
    worth(pt) {
      if (!this.last || !pt) return pt;
      const { scores, seat, sticks, honba, rules } = this.v, gain = pt + sticks * 1000 + honba * 300, s = scores.map((x, i) => (i === seat ? x + gain : x - gain / 3));
      const now = s.filter((x, i) => i !== seat && x >= s[seat]).length, up = rules.uma[now] - rules.uma[this.place];
      return up > 0 ? pt + up * 400 : this.place === 0 ? pt + 2000 : pt * 0.7;
    }
    ev(sp, back) {
      const x = this.x(sp); if (x === -1) return this.points(sp);
      const q = sp._bingpai, k = q.m.join('') + q.p.join('') + q.s.join('') + q.z.join('') + (sp._zimo && sp._zimo.length > 2 ? '!' : '') + sp._fulou.join() + (back || '');   /* 還沒和牌時，最後摸到的是哪一張不影響價值 */
      let r = this.cacheEv.get(k);
      if (r === undefined) { r = this.evRaw(sp, back, x); this.cacheEv.set(k, r); }
      return r;
    }
    evRaw(sp, back, x) {
      let r = 0;
      if (sp._zimo) {
        for (const p of sp.get_dapai(this.check)) { const t = sp.clone().dapai(p); if (this.x(t) <= x) r = Math.max(r, this.ev(t, back)); }
        return r;
      }
      if (x > 2) return this.reach(sp);
      this.nodes++;
      for (const p of withRed(accepts(sp))) {
        if (back && norm(p) === back) return 0;                          /* 退向聽後又聽自己剛打掉的牌：振聽，不算 */
        if (!(this.wall.val(p) > 0)) continue;
        const t = sp.clone().zimo(p); this.wall.pop(p);
        const e = this.ev(t, back) + (!back && x > 0 ? this.evCall(sp, p, x) : 0);
        this.wall.push(p); r += e * this.wall.val(p);
      }
      return r / WIDTH[x];
    }
    evCall(sp, p, x) {
      const best = (list) => { let r = 0; for (const m of list || []) { const t = sp.clone().fulou(m); if (this.x(t) < x) r = Math.max(r, this.ev(t)); } return r; };
      const pon = best(sp.get_peng_mianzi(p + '+')), chi = this.v.rules.chi ? best(sp.get_chi_mianzi(p + '-', this.check)) : 0;
      return pon > chi ? pon * 3 : pon * 2 + chi;
    }
    evBack(sp, back, min) {
      const x = this.x(sp); let r = 0; if (x > 2) return 0;
      for (const p of withRed(accepts(sp))) {
        if (norm(p) === back || !(this.wall.val(p) > 0)) continue;
        const t = sp.clone().zimo(p); this.wall.pop(p); const e = this.ev(t, back); this.wall.push(p);
        if (e - min > EPS) r += e * this.wall.val(p);
      }
      return r / WIDTH[x];
    }

    /* ── 牌的留用價值：越容易組成搭子、越靠近寶牌越高（同分時先打價值低的） ── */
    keep(sp) {
      const w = (s, n) => (n < 1 || n > 9 ? 0 : this.v.dora.reduce((r, d) => (Shan.zhenbaopai(d) === s + n ? r * 2 : r), 1)), min = Math.min, max = Math.max;
      const b = sp._bingpai, cnt = {}; for (const s of SUITS) cnt[s] = b[s].slice(1).reduce((a, c) => a + c, 0);
      let wind = b.z.slice(1, 5).reduce((a, c) => a + c, 0), drg = b.z.slice(5).reduce((a, c) => a + c, 0);
      for (const m of sp._fulou) { cnt[m[0]] += 3; if (/^z[1-4]/.test(m)) wind += 3; if (/^z[567]/.test(m)) drg += 3; }
      const long = max(cnt.m, cnt.p, cnt.s) + cnt.z >= 10;
      return (p) => {
        const s = p[0], n = +p[1] || 5, c = this.n[s]; let r;
        if (s === 'z') {
          r = c[n] * w(s, n) * (n === this.v.wind + 1 ? 2 : 1) * (n === this.me + 1 ? 2 : 1) * (n >= 5 ? 2 : 1);
          r *= n < 5 && wind >= 9 ? 8 : n >= 5 && drg >= 6 ? 8 : long ? 4 : 1;
        } else {
          const L = n > 2 ? min(c[n - 2], c[n - 1]) : 0, R = n < 8 ? min(c[n + 1], c[n + 2]) : 0, mid = n > 1 && n < 9 ? min(c[n - 1], c[n + 1]) : 0;
          const a = [L, max(L, mid), c[n], max(mid, R), R]; r = a.reduce((t, q, i) => t + q * w(s, n - 2 + i), 0);
          if (c[0] && n >= 3 && n <= 7) r += min(c[0], a[7 - n]) * w(s, 5);
          if (p[1] === '0') r *= 2; if (cnt[s] + cnt.z >= 10) r *= 2;
        }
        return r * w(s, n);
      };
    }

    /* ── 危險度：現物 0；筋、壁、已看見的張數越多越安全。數字約等於放銃機率（%） ── */
    danger(sp) {
      if (!this.threats.length) return null;
      const safe = safeTiles(this.v), all = {};
      for (const l of this.threats) {
        const one = {}; let sum = 0;
        for (const s of SUITS) for (let n = 1; n < this.n[s].length; n++) { const d = this.risk(s, n, safe[l], sp._bingpai[s][n]); one[s + n] = d; sum += d; }
        for (const p in one) all[p] = Math.max(all[p] || 0, one[p] / (sum || 1) * 100 * (l === this.v.dealer ? 1.5 : 1));
      }
      return (p) => all[norm(p)];
    }
    risk(s, n, safe, mine) {
      if (safe[s + n]) return 0;
      const c = this.n[s], k = c[n] - (mine ? 0 : 1); let r = k === 3 ? (s === 'z' ? 8 : 3) : k === 2 ? 3 : k === 1 ? 1 : 0;
      if (s === 'z') return r;
      if (n > 2 && Math.min(c[n - 2], c[n - 1])) r += n === 3 ? 3 : safe[s + (n - 3)] ? 0 : 10;
      if (n > 1 && n < 9 && Math.min(c[n - 1], c[n + 1])) r += 3;
      if (n < 8 && Math.min(c[n + 1], c[n + 2])) r += n === 7 ? 3 : safe[s + (n + 3)] ? 0 : 10;
      return r;
    }

    /* ── 決定 ── */
    /** 自己打過聽的牌：只能自摸 */
    furiten(sp) { const w = accepts(sp), mine = this.v.rivers[this.v.seat]; return w.some((p) => mine.some((r) => norm(r.p) === p)); }
    value(sp, x) {
      if (x > this.o.ev) return !this.o.push && x <= 2 ? this.reach(sp) * (1 + 0.12 * this.bonus(sp)) : this.reach(sp);
      if (this.nodes > LIMIT) return this.ukeire(sp);
      const e = this.ev(sp); return x === 0 && this.furiten(sp) ? e * 0.6 : e;
    }
    bonus(sp) { return tilesOf(sp).reduce((t, p) => t + (p[1] === '0' ? 1 : 0) + this.v.dora.filter((d) => Shan.zhenbaopai(d) === norm(p)).length, 0); }

    discard() {
      const v = this.v, list = v.options.discard; if (list.length === 1) return { p: list[0], ev: 0 };
      const sp = Shoupai.fromString(v.hand), risk = this.danger(sp), x = this.x(sp), keep = this.keep(sp), far = x > 2, xy = far ? this.xYaku(sp) : 0;
      let safest = null, low = Infinity;
      if (risk) for (const p of list) if (risk(p) < low) { low = risk(p); safest = p; }
      let pick = safest, max = -1, wide = 0; const back = [];
      for (const p of list.slice().reverse().sort((a, b) => keep(a) - keep(b))) {
        if (!pick) pick = p;
        const t = sp.clone().dapai(p.slice(0, 2)), xt = this.x(t);
        if (xt > x || (far && this.xYaku(t) > xy)) { if (!risk && x < 2 && this.o.back) back.push(p); continue; }
        const e = this.value(t, xt);
        if (risk && risk(p) > low && !this.dare(risk(p), low, x, e)) continue;
        if (e - max > EPS) { max = e; pick = p; wide = this.ukeire(t) * 6; }
      }
      const base = max;
      for (const p of back) {
        const t = sp.clone().dapai(p.slice(0, 2)); if (this.nodes > LIMIT || this.ukeire(t) < wide) continue;
        const e = this.evBack(t, norm(p), base * 2); if (e - max > EPS) { max = e; pick = p; }
      }
      return { p: pick, ev: max };
    }
    /** 這張有風險的牌打不打：d 這張的危險度、low 最安全那張的危險度、x 向聽數、e 手牌價值 */
    dare(d, low, x, e) {
      if (!this.o.push) return x === 0 ? d < 13 : x === 1 ? d < (low < 3.2 ? 3.2 : 8) : false;       /* 成年：聽牌才拚，一向聽只打較安全的牌 */
      const k = this.nerve;
      if (d >= 13 / k) return false;
      if (x > 2 || (x > 0 && e < 80 * k)) return d < 8 / k && low >= 3.2;
      if ((x > 0 && e < 750 * k) || (x === 0 && e < 50 * k)) return d < 8 / k && !(low < 3.2 && d >= 3.2);
      return true;
    }
    wantRiichi(p, ev) {
      const v = this.v, sp = Shoupai.fromString(v.hand).dapai(p.slice(0, 2)), w = accepts(sp).filter((q) => this.count(q) > 0);
      if (!w.length) return false;
      if (this.o.dama || (this.last && this.place === 0)) {               /* 默聽：每一種聽的牌都有役，而且已經夠大（或最後一局領先） */
        const pt = w.map((q) => { const r = C.score({ hand: sp.toString(), ron: q + '=', roundWind: v.wind, seatWind: this.me, dora: v.dora, rules: v.rules }); return r ? r.points : 0; });
        if (Math.min(...pt) >= (this.o.dama ? (this.me ? 7700 : 11600) : 1000)) return false;
      }
      return this.o.dama || ev >= 350 || this.nerve < 1;
    }
    kan() {
      const v = this.v, sp = Shoupai.fromString(v.hand), x = this.x(sp); if (this.threats.length && x > 0) return null;
      if (v.riichi[v.seat]) return v.options.kan[0];
      if (x > this.o.ev) { const now = this.xYaku(sp); return v.options.kan.find((m) => this.xYaku(sp.clone().gang(m)) === now && this.x(sp.clone().gang(m)) <= x) || null; }
      let best = null, max = this.value(sp, x);
      for (const m of v.options.kan) { const t = sp.clone().gang(m); if (this.x(t) > x) continue; const e = this.value(t, x); if (e - max > -EPS) { best = m; max = e; } }
      return best;
    }
    call() {
      const o = this.v.options, sp = Shoupai.fromString(this.v.hand), x = this.x(sp), none = { t: 'pass' }; if (this.threats.length && x >= (this.o.ev > 1 ? 3 : 2)) return none;
      const list = [['kan', o.kan], ['pon', o.pon], ['chi', o.chi]].flatMap(([t, ms]) => ms.map((m) => ({ t, m })));
      if (x <= this.o.ev) {
        let best = none, max = this.value(sp, x);
        for (const a of list) {
          const t = sp.clone().fulou(a.m), y = this.x(t); if (y > this.o.ev) continue;
          const e = this.value(t, y); if (this.threats.length && e < (y ? 750 : 250) * this.nerve) continue;
          if (e - max > EPS) { max = e; best = a; }
        }
        return best;
      }
      const now = this.xYaku(sp);
      return list.find((a) => { if (a.t === 'kan') return false; const t = sp.clone().fulou(a.m); return this.xYaku(t) < now && (this.o.ev > 1 || this.cheapOk(t)); }) || none;
    }
    /** 成年還在二向聽以前：便宜又遠的牌不鳴，留著門前清 */
    cheapOk(t) { return this.xYaku(t) <= 1 || this.bonus(t) > 0 || this.me === 0 || t._fulou.some((m) => m[0] === 'z'); }

    decide() {
      const v = this.v, o = v.options, seat = v.seat;
      if (o.kind === 'call') return o.ron ? { seat, t: 'ron' } : { seat, ...this.call() };
      if (o.tsumo) return { seat, t: 'tsumo' };
      if (o.kan.length) { const m = this.kan(); if (m) return { seat, t: 'kan', m }; }
      const { p, ev } = this.discard();
      return { seat, t: 'discard', p, ...(o.riichi.includes(p) && this.wantRiichi(p, ev) ? { riichi: true } : {}) };
    }
  }
  function tilesOf(sp) { const [a, ...m] = sp.toString().split(','); return (a.match(/[mpsz]\d+/g) || []).flatMap(tilesIn).concat(m.flatMap(tilesIn)); }

  /** v：viewOf(s, seat)；level：'hard'｜'master'；回傳可直接交給 RiichiCore.apply 的動作 */
  function decide(v, level) { return v.options ? new Brain(v, level).decide() : null; }
  const api = { LEVELS: Object.keys(LEVEL), decide, shanten, countLeft, discardOrder, safeTiles, Brain };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RiichiPro = api;
})(typeof self !== 'undefined' ? self : globalThis);
