/* 國一上 3-1「以符號列式、運算」：化簡練習＋代入練習的出題、解析與判題（不依賴 DOM）。
 * 題目一律以隨機數字生成；答案由程式依題目算式求值，不寫死。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AlgebraExpr = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  // ───────── 分數與一次式（a·x + b，係數皆為最簡分數） ─────────
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { [a, b] = [b, a % b]; } return a; };
  const F = (n, d = 1) => { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d) || 1; return { n: n / g, d: d / g }; };
  const ZERO = F(0), ONE = F(1);
  const fadd = (a, b) => F(a.n * b.d + b.n * a.d, a.d * b.d), fsub = (a, b) => F(a.n * b.d - b.n * a.d, a.d * b.d);
  const fmul = (a, b) => F(a.n * b.n, a.d * b.d), fneg = a => F(-a.n, a.d), fabs = a => F(Math.abs(a.n), a.d);
  const fdiv = (a, b) => { if (!b.n) throw new Error('除以零'); return F(a.n * b.d, a.d * b.n); };
  const feq = (a, b) => a.n === b.n && a.d === b.d, fz = a => a.n === 0, fnum = a => a.n / a.d;
  const fcmp = (a, b) => a.n * b.d - b.n * a.d;
  const parseDec = s => { const m = /^(\d*)\.?(\d*)$/.exec(s); const frac = m[2] || ''; return F(Number((m[1] || '0') + frac), 10 ** frac.length); };
  const toF = c => typeof c === 'number' ? F(c) : typeof c === 'string' ? parseDec(c) : c;
  const MINUS = '−', sg = s => String(s).replace(/-/g, MINUS);
  function decStr(f) { // 能寫成有限小數就回傳（含負號），否則 null
    for (let k = 0; k <= 6; k++) {
      if ((Math.abs(f.n) * 10 ** k) % f.d === 0) {
        let s = String(Math.abs(f.n) * 10 ** k / f.d).padStart(k + 1, '0');
        if (k) s = s.slice(0, -k) + '.' + s.slice(-k);
        return (f.n < 0 ? '-' : '') + s;
      }
    }
    return null;
  }
  const fstr = f => f.d === 1 ? String(f.n) : `${f.n}/${f.d}`;

  const P = (a, b) => ({ a, b });
  const P0 = P(ZERO, ZERO);
  const padd = (p, q) => P(fadd(p.a, q.a), fadd(p.b, q.b)), pneg = p => P(fneg(p.a), fneg(p.b));
  const pmul = (p, q) => {
    if (!fz(p.a) && !fz(q.a)) throw new Error('nonlinear');
    return P(fadd(fmul(p.a, q.b), fmul(q.a, p.b)), fmul(p.b, q.b));
  };
  const pdiv = (p, q) => { if (!fz(q.a) || fz(q.b)) throw new Error('nonlinear'); return P(fdiv(p.a, q.b), fdiv(p.b, q.b)); };
  const peq = (p, q) => feq(p.a, q.a) && feq(p.b, q.b);
  const pAt = (p, x) => fadd(fmul(p.a, x), p.b);

  // ───────── 算式樹（題目與解答用）：term / sym / frac / paren / sum / mul / times / div ─────────
  const T = (c, v = false, dec = false) => ({ t: 'term', c: toF(c), v: !!v, dec: !!dec });
  const paren = (e, br = '(') => ({ t: 'paren', e, br });
  const sumOf = list => ({ t: 'sum', items: list.map(x => { const c = toF(x.c); return { s: c.n < 0 ? -1 : 1, n: T(fabs(c), x.v, x.dec) }; }) });
  const fracNode = (n, d) => ({ t: 'frac', n, d });
  const isConstFrac = n => n.t === 'frac' || (n.t === 'paren' && n.e.t === 'frac');

  function ev(n, o = {}) {
    switch (n.t) {
      case 'term': return n.v ? P(n.c, ZERO) : P(ZERO, n.c);
      case 'sym': return o.env[n.name];
      case 'frac': return pdiv(ev(n.n, o), P(ZERO, F(n.d)));
      case 'paren': return ev(n.e, o);
      case 'sum': return n.items.reduce((r, it, i) => {
        let s = it.s; if (o.mode === 'noFlip' && i > 0 && it.n.t === 'paren') s = 1;
        const v = ev(it.n, o); return padd(r, s < 0 ? pneg(v) : v);
      }, P0);
      case 'mul': case 'times': {
        if (o.mode === 'firstOnly') {
          const grp = x => x.t === 'paren' && x.e.t === 'sum' && x.e.items.length > 1;
          const g = grp(n.r) ? n.r : grp(n.l) ? n.l : null;
          if (g) {
            const k = ev(g === n.r ? n.l : n.r, o);
            return g.e.items.reduce((r, it, i) => { const v = ev(it.n, o), sv = it.s < 0 ? pneg(v) : v; return padd(r, i === 0 ? pmul(k, sv) : sv); }, P0);
          }
        }
        return pmul(ev(n.l, o), ev(n.r, o));
      }
      case 'div':
        if (o.mode === 'divFrac' && isConstFrac(n.r)) return pmul(ev(n.l, o), ev(n.r, o));
        return pdiv(ev(n.l, o), ev(n.r, o));
      default: throw new Error('未知節點 ' + n.t);
    }
  }

  // 輸出：h＝true 為 HTML（分數直式），否則純文字（可再被 parseInput 讀回，用來交叉驗證）
  function rd(n, h, o = {}) {
    const vn = o.vn || 'x';
    const numStr = (a, dec) => dec && decStr(a) !== null ? decStr(a) : String(a.n);
    switch (n.t) {
      case 'term': {
        const neg = n.c.n < 0, a = fabs(n.c), pre = neg ? MINUS : '';
        const frac = a.d !== 1 && !(n.dec && decStr(a) !== null);
        const cs = frac ? (h ? `<span class="fr"><span>${a.n}</span><span>${a.d}</span></span>` : (n.v ? `(${a.n}/${a.d})` : `${a.n}/${a.d}`)) : numStr(a, n.dec);
        if (o.vsub && n.v) {
          const sf = o.vsub, sneg = sf.n < 0 || sf.d !== 1 && !decStr(sf), sa = fabs(sf);
          const sbody = sa.d === 1 || decStr(sa) !== null && o.vdec ? (o.vdec && decStr(sa) !== null ? decStr(sa) : String(sa.n)) : (h ? `<span class="fr"><span>${sa.n}</span><span>${sa.d}</span></span>` : `${sa.n}/${sa.d}`);
          const sstr = sf.n < 0 ? `(${MINUS}${sbody})` : (sa.d === 1 || (o.vdec && decStr(sa) !== null) ? sbody : `(${sbody})`);
          void sneg;
          return pre + (feq(a, ONE) ? sstr : `${cs} × ${sstr}`);
        }
        if (n.v) return pre + (feq(a, ONE) ? '' : cs) + vn;
        return pre + cs;
      }
      case 'sym': return n.name;
      case 'frac': {
        const num = rd(n.n, h, o);
        return h ? `<span class="fr"><span>${num}</span><span>${n.d}</span></span>` : `${n.n.t === 'sum' ? `(${num})` : num}/${n.d}`;
      }
      case 'paren': { const cl = { '(': ')', '[': ']', '{': '}' }[n.br]; return n.br + rd(n.e, h, o) + cl; }
      case 'sum': return n.items.map((it, i) => {
        const body = rd(it.n, h, o);
        return i === 0 ? (it.s < 0 ? MINUS : '') + body : ` ${it.s < 0 ? MINUS : '+'} ${body}`;
      }).join('');
      case 'mul': {
        const w = x => (!h && x.t === 'frac') ? `(${rd(x, h, o)})` : rd(x, h, o);
        return w(n.l) + w(n.r);
      }
      case 'times': return `${rd(n.l, h, o)} × ${rd(n.r, h, o)}`;
      case 'div': return `${rd(n.l, h, o)} ÷ ${rd(n.r, h, o)}`;
      default: throw new Error('未知節點 ' + n.t);
    }
  }
  const html = (n, o) => rd(n, true, o), text = (n, o) => rd(n, false, o);

  // 一次式 → 顯示節點。style：'int'/'frac'（係數分數）/'dec'（小數）/'single'（(px+q)/r）
  function lcmDen(p) { const l = (a, b) => a / gcd(a, b) * b; return l(p.a.d, p.b.d); }
  function polyNode(p, style = 'frac') {
    if (style === 'single') {
      const L = lcmDen(p), pa = fmul(p.a, F(L)), pb = fmul(p.b, F(L));
      const g = gcd(gcd(pa.n, pb.n), L), Ld = L / g;
      if (Ld === 1 || fz(p.a) || fz(p.b)) return polyNode(p, 'frac');
      return fracNode(sumOf([{ c: F(pa.n / g), v: true }, { c: F(pb.n / g) }]), Ld);
    }
    const dec = style === 'dec';
    const list = [];
    if (!fz(p.a)) list.push({ c: p.a, v: true, dec });
    if (!fz(p.b) || !list.length) list.push({ c: p.b, v: false, dec });
    return sumOf(list);
  }
  const polyText = (p, style, vn) => text(polyNode(p, style), { vn }), polyHtml = (p, style, vn) => html(polyNode(p, style), { vn });
  const valNode = (f, dec) => { const a = fabs(f); const t = (a.d === 1 || (dec && decStr(a) !== null)) ? T(a, false, dec) : fracNode(T(F(a.n)), a.d); return f.n < 0 ? { t: 'sum', items: [{ s: -1, n: t }] } : t; };
  const valHtml = (f, dec) => html(valNode(f, dec)), valText = (f, dec) => text(valNode(f, dec));

  // ───────── 讀取學生輸入（鍵盤上的字元）→ 一次式，並檢查是否化到最簡 ─────────
  function normalize(s) {
    return String(s).normalize('NFKC').replace(/[−–—﹣]/g, '-').replace(/[×·]/g, '*').replace(/[÷∕]/g, '/').replace(/[\[{]/g, '(').replace(/[\]}]/g, ')').replace(/\s+/g, '').toLowerCase();
  }
  function tokenize(src, vn) {
    const toks = []; let i = 0;
    while (i < src.length) {
      const ch = src[i];
      if (/[0-9.]/.test(ch)) { const m = /^(\d+\.?\d*|\.\d+)/.exec(src.slice(i)); if (!m) throw new Error('bad'); toks.push({ k: 'num', s: m[0] }); i += m[0].length; }
      else if (ch === vn) { toks.push({ k: 'var' }); i++; }
      else if ('+-*/()'.includes(ch)) { toks.push({ k: ch }); i++; }
      else throw new Error('bad');
    }
    return toks;
  }
  // 語法：expr = [±] term (± term)*；term = factor ((* | / | 隱含乘) factor)*；factor = 數 | 字母 | (expr) | -factor
  function parseExpr(toks, vn) {
    let pos = 0; const peek = () => toks[pos] && toks[pos].k;
    function factor() {
      const t = toks[pos];
      if (!t) throw new Error('incomplete');
      if (t.k === 'num') { pos++; if (!/^(\d+\.?\d*|\.\d+)$/.test(t.s) || t.s === '.') throw new Error('bad'); return { k: 'num', v: parseDec(t.s), dec: t.s.includes('.') }; }
      if (t.k === 'var') { pos++; return { k: 'var' }; }
      if (t.k === '(') { pos++; const e = expr(); if (peek() !== ')') throw new Error('incomplete'); pos++; return { k: 'par', e }; }
      if (t.k === '-') { pos++; return { k: 'neg', f: factor() }; }
      if (t.k === '+') { pos++; return factor(); }
      throw new Error('bad');
    }
    function term() {
      const factors = [{ op: '', f: factor() }];
      for (;;) {
        const k = peek();
        if (k === '*' || k === '/') { pos++; factors.push({ op: k, f: factor() }); }
        else if (k === 'num' || k === 'var' || k === '(') factors.push({ op: '', f: factor() });
        else break;
      }
      return factors;
    }
    function expr() {
      const terms = []; let s = 1;
      if (peek() === '-') { s = -1; pos++; } else if (peek() === '+') pos++;
      terms.push({ s, fs: term() });
      while (peek() === '+' || peek() === '-') { const sign = peek() === '-' ? -1 : 1; pos++; terms.push({ s: sign, fs: term() }); }
      return { terms };
    }
    const e = expr();
    if (pos !== toks.length) throw new Error('bad');
    return e;
  }
  function evalFactor(f) {
    if (f.k === 'num') return P(ZERO, f.v);
    if (f.k === 'var') return P(ONE, ZERO);
    if (f.k === 'neg') return pneg(evalFactor(f.f));
    return evalExpr(f.e);
  }
  function evalExpr(e) {
    return e.terms.reduce((r, t) => {
      let v = evalFactor(t.fs[0].f);
      for (let i = 1; i < t.fs.length; i++) { const w = evalFactor(t.fs[i].f); v = t.fs[i].op === '/' ? pdiv(v, w) : pmul(v, w); }
      return padd(r, t.s < 0 ? pneg(v) : v);
    }, P0);
  }
  function parseInput(textIn, vn = 'x') {
    const src = normalize(textIn);
    if (!src) return { ok: false, error: 'empty' };
    let ast;
    try { ast = parseExpr(tokenize(src, vn), vn); } catch (e) { return { ok: false, error: e.message === 'incomplete' ? 'incomplete' : 'bad' }; }
    try { return { ok: true, ast, poly: evalExpr(ast), src }; } catch (e) { return { ok: false, error: e.message === 'nonlinear' ? 'nonlinear' : 'bad' }; }
  }

  // 一項（乘除鏈）是否為「簡記」的最簡項。回傳 {ok, kind:'x'|'c', coef:Frac, why}
  function atomicTerm(term) {
    let pat = '', nums = [], first = true;
    for (const { op, f } of term.fs) {
      if (op === '/') pat += '/';
      if (f.k === 'num') { pat += 'N'; nums.push({ v: f.v, dec: f.dec }); }
      else if (f.k === 'var') pat += 'X';
      else if (f.k === 'par' && f.e.terms.length === 1 && f.e.terms[0].s === 1 && f.e.terms[0].fs.length === 2 && f.e.terms[0].fs[0].f.k === 'num' && f.e.terms[0].fs[1].op === '/' && f.e.terms[0].fs[1].f.k === 'num') {
        pat += 'F'; const a = f.e.terms[0].fs[0].f, b = f.e.terms[0].fs[1].f; nums.push({ v: fdiv(a.v, b.v), frac: [a, b], dec: false });
      } else return { ok: false, why: 'shape' };
      first = false;
    }
    void first;
    const hasX = pat.includes('X');
    if (!['N', 'X', 'NX', 'F', 'FX', 'N/N', 'N/NX', 'NX/N', 'X/N'].includes(pat)) return { ok: false, why: 'shape' };
    let coef = ONE;
    if (pat === 'N') coef = nums[0].v;
    else if (pat === 'NX') coef = nums[0].v;
    else if (pat === 'F' || pat === 'FX') coef = nums[0].v;
    else if (pat === 'N/N' || pat === 'N/NX') coef = fdiv(nums[0].v, nums[1].v);
    else if (pat === 'NX/N') coef = fdiv(nums[0].v, nums[1].v);
    else if (pat === 'X/N') coef = fdiv(ONE, nums[0].v);
    if (/\//.test(pat) || pat[0] === 'F') {
      const pq = pat[0] === 'F' ? nums[0].frac.map(z => z.v) : nums.slice(0, 2).map(z => z.v);
      if (pat === 'X/N') pq.splice(0, 2, ONE, nums[0].v);
      if (pq.some(z => z.d !== 1) || pq[1].n < 2 || gcd(pq[0].n, pq[1].n) !== 1) return { ok: false, why: 'fraction' };
    }
    if (hasX && (feq(coef, ONE) && (pat === 'NX')) ) return { ok: false, why: 'one' };
    if (hasX && fz(coef)) return { ok: false, why: 'zero' };
    return { ok: true, kind: hasX ? 'x' : 'c', coef, pat };
  }
  function simplifiedCheck(parsed) {
    const ts = parsed.ast.terms;
    // (px+q)/r 形式
    if (ts.length === 1 && ts[0].fs.length === 2 && ts[0].fs[0].f.k === 'par' && ts[0].fs[1].op === '/' && ts[0].fs[1].f.k === 'num') {
      const den = ts[0].fs[1].f.v, inner = ts[0].fs[0].f.e;
      if (den.d !== 1 || den.n < 2 || inner.terms.length !== 2) return { ok: false, why: 'shape' };
      const at = inner.terms.map(atomicTerm);
      if (at.some(a => !a.ok || a.coef.d !== 1) || at.filter(a => a.kind === 'x').length !== 1 || at.filter(a => a.kind === 'c').length !== 1) return { ok: false, why: 'shape' };
      if (inner.terms.some(t => t.fs.some(x => x.f.k === 'num' && x.f.dec))) return { ok: false, why: 'shape' };
      if (gcd(gcd(at[0].coef.n, at[1].coef.n), den.n) !== 1) return { ok: false, why: 'fraction' };
      return { ok: true };
    }
    if (ts.length > 2) return { ok: false, why: 'terms' };
    const at = ts.map(t => atomicTerm(t));
    for (const a of at) if (!a.ok) return a;
    if (at.length === 2 && at.filter(a => a.kind === 'x').length !== 1) return { ok: false, why: 'terms' };
    if (at.length === 2 && at.some(a => fz(a.coef))) return { ok: false, why: 'zero' };
    return { ok: true };
  }

  const WHY = {
    shape: '答案請寫成最簡的「ax + b」，或「(ax + b)／c」這種單一分數。',
    terms: '值是對的，但還沒化到最簡：同類項要合併成一項。',
    one: '值是對的，但係數 1 要省略（1x 寫成 x）。',
    zero: '值是對的，但係數 0 的項不用寫出來。',
    fraction: '值是對的，但分數還沒約到最簡（或分子分母要是整數）。'
  };

  // ───────── 出題 ─────────
  const ri = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const pick = (r, a) => a[Math.floor(r() * a.length)];
  const nz = (r, lo, hi) => { let v; do { v = ri(r, lo, hi); } while (!v); return v; };
  const sgn = r => r() < .5 ? -1 : 1;
  const shuffle = (a, r) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const VARS = ['x', 'x', 'x', 'x', 'y', 'a', 'b'];
  const LEVELS = [
    { id: 1, label: '基礎1', hint: '直接操作' }, { id: 2, label: '基礎2', hint: '單一技巧' },
    { id: 3, label: '進階1', hint: '多技巧' }, { id: 4, label: '進階2', hint: '結構整合' }
  ];
  const niceF = f => Math.abs(f.n) <= 999 && f.d <= 60;
  const nicePoly = p => niceF(p.a) && niceF(p.b);

  // 卡片：每項帶著符號
  const cardLabel = (t, vn) => {
    const c = toF(t.c), a = fabs(c);
    const num = t.v && feq(a, ONE) ? '' : (t.dec && decStr(a) !== null ? decStr(a) : fstr(a));
    return (c.n < 0 ? MINUS : '+') + num + (t.v ? vn : '');
  };
  const isGrouped = (order, terms) => {
    const xs = order.map(i => !!terms[i].v); let changes = 0;
    for (let i = 1; i < xs.length; i++) if (xs[i] !== xs[i - 1]) changes++;
    return changes <= 1;
  };
  const arrangedText = (order, terms, vn) => order.map(i => cardLabel(terms[i], vn)).join(' ');

  // 由「部件」建立算式樹與展開後的項。part = {s, k:{c, kind:'int'|'frac'|'dec', pos}, terms:[{c,v,dec}], wrap}
  function partsAst(parts, br = '(') {
    const items = [];
    for (const p of parts) {
      const group = paren(sumOf(p.terms), br);
      if (!p.wrap) { p.terms.forEach(t => { const c = toF(t.c); items.push({ s: p.s * (c.n < 0 ? -1 : 1), n: T(fabs(c), t.v, t.dec) }); }); continue; }
      if (!p.k) { items.push({ s: p.s, n: group }); continue; }
      const kc = toF(p.k.c);
      if (p.k.pos === 'post') items.push({ s: p.s, n: kc.n < 0 ? { t: 'mul', l: group, r: paren(T(kc, false, p.k.kind === 'dec')) } : { t: 'times', l: group, r: T(kc, false, p.k.kind === 'dec') } });
      else {
        const mag = fabs(kc), m = p.k.kind === 'frac' ? fracNode(T(F(mag.n)), mag.d) : T(mag, false, p.k.kind === 'dec');
        items.push({ s: p.s * (kc.n < 0 ? -1 : 1), n: { t: 'mul', l: m, r: group } });
      }
    }
    return { t: 'sum', items };
  }
  function partsFlat(parts) {
    const list = [];
    for (const p of parts) for (const t of p.terms) list.push({ c: fmul(fmul(toF(t.c), F(p.s)), p.k ? toF(p.k.c) : ONE), v: t.v, dec: p.k ? p.k.kind === 'dec' || !!t.dec : !!t.dec });
    return list;
  }
  const flatNode = list => sumOf(list.map(t => ({ c: t.c, v: t.v, dec: t.dec })));
  const mergedPoly = list => list.reduce((p, t) => padd(p, t.v ? P(toF(t.c), ZERO) : P(ZERO, toF(t.c))), P0);
  const groupNode = (list) => { // 同類項分組顯示：(x 項) + (常數項)
    const xs = list.filter(t => t.v), cs = list.filter(t => !t.v), items = [];
    if (xs.length) items.push({ s: 1, n: paren(flatNode(xs)) });
    if (cs.length) items.push({ s: 1, n: paren(flatNode(cs)) });
    return { t: 'sum', items };
  };

  const CONCEPT = {
    coef: '係數乘係數、字母照寫：同號相乘得正、異號相乘得負；係數是 1 或 −1 時，1 不用寫（寫成 x 或 −x）。除以一個數，就是乘以它的倒數。',
    like: '只有「同類項」才能合併：x 項跟 x 項（係數相加減）、常數跟常數。每一項的符號跟著它走——帶著符號搬家，再合併。',
    paren: '括號前面是「＋」：直接拿掉括號。括號前面是「−」：拿掉括號後，括號裡每一項都要變號。',
    dist: '分配律：括號外的數要乘到括號裡的「每一項」，符號跟著走；括號外是負數時，每一項都變號。展開後再合併同類項。',
    fraccoef: '分數係數乘進括號：先約分再乘，括號裡每一項都要乘到；展開後再合併同類項。',
    common: '異分母相加減要先通分：找分母的最小公倍數，分子「整組」乘上倍數（要加括號）；分式前面是減號時，分子整組變號。',
    decimal: '小數係數照樣用分配律：先決定正負號，再算小數乘法（小數位數相加），最後合併同類項。',
    nested: '多層括號由內而外：先去小括號、再去中括號；每去一層就看它前面是＋（不變）、−（全變號）還是數字（分配）。',
    direct: '代入：把字母換成指定的數，再照先乘除、後加減計算；代入負數或分數時要加括號。',
    negfrac: '代入負分數時要加括號，乘法先處理正負號，再約分；加減要先通分。',
    formula: '公式代入：把題目給的數換進公式裡的字母，注意單位與運算順序。',
    simsub: '先化簡再代入：先把 A、B、C 換成它們的式子，去括號、合併成「ax + b」，最後才把 x 的值代進去。'
  };
  const WARN = {
    coef: '提醒：5x 是「5 乘 x」，不是 5 + x；除以分數要乘它的倒數。',
    like: '提醒：x 項和常數不是同類項，3x + 5 不能寫成 8x。',
    paren: '提醒：減去括號時，括號內每一項都要變號。',
    dist: '提醒：分配律要乘「每一項」，不是只乘第一項。',
    fraccoef: '提醒：括號裡每一項都要乘到分數；注意負號。',
    common: '提醒：通分時分子要整組乘，常數項也要乘；減號後的分子整組變號。',
    decimal: '提醒：先決定正負號；小數點位置別數錯。',
    nested: '提醒：每去掉一層括號，都要先看括號前面的符號。'
  };
  const solSteps = (concept, setup, work, answer) => [
    { label: '先說觀念', html: concept }, { label: '寫出列式', html: setup },
    { label: '展開整理', html: work }, { label: '回答所求', html: answer }
  ];

  // ---- 化簡：各題型 ----
  function genCoef(L, c) {
    const r = c.rng, kind = pick(r, L === 1 ? ['mul', 'mul', 'div', 'chain', 'chain'] : ['fracdiv', 'fracmul', 'fracdiv', 'chain2']);
    let ast, mistakes = [], frame, work;
    const tt = (v, x = false) => v < 0 ? paren(T(v, x)) : T(v, x);
    if (kind === 'mul') {
      const p = sgn(r) * ri(r, 2, 9), q = sgn(r) * ri(r, 2, 9);
      ast = (p > 0 && q > 0) ? { t: 'times', l: T(p), r: T(q, true) } : (p > 0 && r() < .5) ? { t: 'times', l: T(p), r: paren(T(q, true)) } : { t: 'mul', l: tt(p), r: paren(T(q, true)) };
      frame = `先決定正負號：${p * q > 0 ? '同號相乘得正' : '異號相乘得負'}；再算 ${Math.abs(p)} × ${Math.abs(q)}；最後寫上字母。`;
      work = `${sg(p)} × ${sg(q)} 的係數 = ${sg(p * q)}，字母 ${c.vn} 照寫`;
    } else if (kind === 'div') {
      const d = sgn(r) * ri(r, 2, 6), k = sgn(r) * ri(r, 2, 9);
      ast = { t: 'div', l: paren(T(k * d, true)), r: tt(d) };
      frame = `把係數相除：${sg(k * d)} ÷ ${sg(d)}，字母 ${c.vn} 留著。`;
      work = `${sg(k * d)} ÷ ${sg(d)} = ${sg(k)}，所以係數是 ${sg(k)}`;
    } else if (kind === 'chain') {
      const unit = r() < .25;
      const p = unit ? pick(r, [-1, 1]) : sgn(r) * ri(r, 2, 7), q = unit ? pick(r, [-1, 1, 3, -3]) : sgn(r) * ri(r, 2, 5);
      ast = unit ? { t: 'times', l: tt(p), r: T(1, true) } : { t: 'times', l: { t: 'times', l: tt(p), r: T(1, true) }, r: tt(q) };
      if (unit) { ast = { t: 'times', l: tt(p), r: T(1, true) }; }
      frame = '把所有的數字乘在一起，字母寫在後面；係數是 1 或 −1 時，1 不用寫。';
      work = unit ? `${sg(p)} × ${c.vn} = ${p < 0 ? MINUS : ''}${c.vn}（係數 1 省略）` : `${sg(p)} × ${sg(q)} = ${sg(p * q)}，所以是 ${sg(p * q)}${c.vn}`;
    } else if (kind === 'fracdiv') {
      const m = pick(r, [2, 3, 4, 5]), n = pick(r, [1, 2, 3, 5].filter(z => gcd(z, m) === 1 && z !== m)), k = sgn(r) * ri(r, 1, 4) * (n > 1 ? 1 : 2);
      const cf = k * n * (n === 1 ? 1 : 1);
      ast = { t: 'div', l: paren(T(cf, true)), r: paren(fracNode(T(n), m)) };
      mistakes = [{ mode: 'divFrac', msg: '除以分數，要「乘它的倒數」（分子分母顛倒），你可能直接乘了原來的分數。', key: 'divFrac' }];
      frame = `除以 ${n}/${m} ＝ 乘以 ${m}/${n}（倒數）。`;
      work = `${sg(cf)} × ${m}/${n} = ${sg(cf * m / n)}`;
    } else if (kind === 'fracmul') {
      const m = pick(r, [2, 3, 4, 5]), n = pick(r, [1, 2, 3, 5].filter(z => gcd(z, m) === 1 && z !== m)), k = sgn(r) * ri(r, 1, 5);
      ast = { t: 'mul', l: fracNode(T(n), m), r: paren(T(k * m, true)) };
      frame = `分母 ${m} 跟 ${sg(k * m)} 先約分，再乘分子 ${n}。`;
      work = `(${n}/${m}) × ${sg(k * m)} = ${sg(k * n)}`;
    } else { // chain2：數 × 字母 ÷ 數，答案可能是分數係數
      const k = sgn(r) * ri(r, 2, 6), d = pick(r, [2, 3, 4, 5].filter(z => gcd(z, Math.abs(k)) === 1));
      ast = { t: 'div', l: paren({ t: 'times', l: tt(k), r: T(1, true) }), r: T(d) };
      frame = `先把 ${sg(k)} 乘 ${c.vn}，再除以 ${d}，係數就是 ${sg(k)}/${d}。`;
      work = `${sg(k)}${c.vn} ÷ ${d} = ${sg(k)}/${d} ${c.vn}`;
    }
    return { ast, mistakes, concept: CONCEPT.coef, warn: WARN.coef, frame, work };
  }
  function likeWork(terms, mixed, xs, cs, vn) {
    if (!mixed) {
      const sum = terms.reduce((t, x) => t + x.c, 0), parts = terms.map((t, i) => (i ? ' + ' : '') + (t.c < 0 ? `(${sg(t.c)})` : t.c)).join('');
      return `${parts} = ${sg(sum)}${terms[0].v ? `，字母 ${vn} 照寫` : ''}`;
    }
    const xp = mergedPoly(xs), cp = mergedPoly(cs);
    return `${html(groupNode(terms), { vn })}　→　${xs.length ? polyHtml(xp, 'int', vn) : ''}${xs.length && cs.length ? ' ' : ''}${cs.length ? (cp.b.n < 0 ? MINUS + ' ' + Math.abs(cp.b.n) : '+ ' + cp.b.n) : ''}`;
  }
  function genLike(L, c, fixed) {
    const r = c.rng; let terms;
    if (fixed) terms = fixed;
    else if (L === 1) {
      const hasVar = r() < .8, n = ri(r, 2, 3);
      do { terms = Array.from({ length: n }, () => ({ c: nz(r, -9, 9), v: hasVar })); } while (mergedPoly(terms).b.n === 0 && !hasVar || mergedPoly(terms).a.n === 0 && hasVar);
    } else {
      for (let tries = 0; tries < 200; tries++) {
        const nx = ri(r, 2, 3), nc = ri(r, 1, 2);
        terms = shuffle([...Array.from({ length: nx }, () => ({ c: r() < .15 ? sgn(r) : nz(r, -9, 9), v: true })), ...Array.from({ length: nc }, () => ({ c: nz(r, -12, 12), v: false }))], r);
        if (!isGrouped(terms.map((_, i) => i), terms) && mergedPoly(terms).a.n !== 0) break;
      }
    }
    const ast = flatNode(terms), mixed = terms.some(t => t.v) && terms.some(t => !t.v);
    const xs = terms.filter(t => t.v), cs = terms.filter(t => !t.v);
    return {
      ast, cards: mixed ? terms : null, mistakes: [], concept: CONCEPT.like, warn: WARN.like,
      frame: mixed ? `把 ${c.vn} 項放在一起、常數放在一起（每項帶著自己的符號），再各自合併。` : '係數直接相加減，字母照寫。',
      work: likeWork(terms, mixed, xs, cs, c.vn)
    };
  }
  function rndTerms(r, opts = {}) { // 一個含字母項＋常數項，順序隨機
    const a = r() < .2 ? sgn(r) : nz(r, -8, 8), b = nz(r, -9, 9), list = [{ c: a, v: true }, { c: b, v: false }];
    return opts.fixed || r() < .5 ? list : list.reverse();
  }
  function genParen(L, c) {
    const r = c.rng; let parts;
    if (L === 1) {
      parts = r() < .5
        ? [{ s: 1, terms: rndTerms(r), wrap: true }, { s: sgn(r), terms: [{ c: nz(r, -9, 9), v: false }], wrap: false }]
        : [{ s: 1, terms: [{ c: nz(r, -8, 8), v: true }], wrap: false }, { s: r() < .4 ? 1 : -1, terms: rndTerms(r), wrap: true }];
    } else if (L === 2) parts = [{ s: 1, terms: rndTerms(r), wrap: true }, { s: r() < .25 ? 1 : -1, terms: rndTerms(r), wrap: true }];
    else parts = r() < .5
      ? [{ s: 1, terms: rndTerms(r), wrap: true }, { s: sgn(r), terms: rndTerms(r), wrap: true }, { s: sgn(r), terms: rndTerms(r), wrap: true }]
      : [{ s: 1, terms: [{ c: nz(r, -9, 9), v: false }], wrap: false }, { s: -1, terms: rndTerms(r), wrap: true }, { s: sgn(r), terms: rndTerms(r), wrap: true }];
    const ast = partsAst(parts), flat = partsFlat(parts), xs = flat.filter(t => t.v), cs = flat.filter(t => !t.v);
    return {
      ast, mistakes: [{ mode: 'noFlip', msg: '減去括號時，括號裡的每一項都要變號；你可能沒有把符號全部變過來。', key: 'noFlip' }], concept: CONCEPT.paren, warn: WARN.paren,
      frame: '先看每個括號前面的符號：＋ 直接去括號，− 要把括號內每一項變號，再把同類項合併。',
      expanded: flat, work: `${html(flatNode(flat), { vn: c.vn })}　→　${html(groupNode(flat), { vn: c.vn })}`, xs, cs
    };
  }
  function multiplierParts(r, L, kindName) {
    // 供 dist / fraccoef / decimal 使用的 helper 不在這裡；各自處理
    void r; void L; void kindName;
  }
  function genDist(L, c) {
    const r = c.rng, mk = (pos) => ({ c: sgn(r) * ri(r, 2, 9), kind: 'int', pos });
    const inner = () => [{ c: r() < .2 ? sgn(r) : nz(r, -6, 6), v: true }, { c: nz(r, -9, 9), v: false }];
    let parts;
    if (L === 2) parts = [{ s: 1, k: mk(r() < .25 ? 'post' : 'pre'), terms: r() < .5 ? inner() : inner().reverse(), wrap: true }];
    else if (L === 3) parts = [{ s: 1, k: { c: ri(r, 2, 9), kind: 'int', pos: 'pre' }, terms: inner(), wrap: true }, { s: sgn(r), k: { c: ri(r, 2, 9), kind: 'int', pos: 'pre' }, terms: inner(), wrap: true }];
    else {
      parts = [{ s: 1, k: { c: sgn(r) * ri(r, 2, 6), kind: 'int', pos: 'pre' }, terms: inner(), wrap: true }, { s: sgn(r), k: { c: ri(r, 2, 8), kind: 'int', pos: 'pre' }, terms: inner().reverse(), wrap: true }];
      parts.splice(r() < .5 ? 0 : 2, 0, { s: r() < .5 ? 1 : -1, terms: [{ c: ri(r, 1, 7), v: true }], wrap: false });
      if (parts[0].s === -1 && !parts[0].wrap) parts[0].s = 1;
    }
    const ast = partsAst(parts), flat = partsFlat(parts);
    return {
      ast, mistakes: [{ mode: 'firstOnly', msg: '分配律要乘到括號裡的「每一項」；你可能只乘了第一項。', key: 'firstOnly' }, { mode: 'noFlip', msg: '括號外是負數（或減號）時，括號內每一項都要變號。', key: 'noFlip' }],
      concept: CONCEPT.dist, warn: WARN.dist,
      frame: '第一步：括號外的數乘括號內「每一項」（寫出每一項的乘積，符號跟著走）。第二步：x 項與常數項分別合併。',
      work: `${html(flatNode(flat), { vn: c.vn })}　→　${html(groupNode(flat), { vn: c.vn })}`, expanded: flat
    };
  }
  const FRACS = [[1, 2], [1, 3], [2, 3], [1, 4], [3, 4], [3, 2], [5, 2], [5, 3], [1, 5], [2, 5], [1, 6], [5, 6]];
  function genFrac(L, c) {
    const r = c.rng, fk = () => { const [n, m] = pick(r, FRACS.filter(z => z[1] <= (L === 4 ? 4 : 6) || z[0] >= 3)); return { c: F(sgn(r) * n, m), kind: 'frac', pos: 'pre', m }; };
    const innerFor = (m, whole) => [{ c: (r() < .15 ? sgn(r) : nz(r, -4, 4)) * m, v: true }, { c: whole ? nz(r, -4, 4) * m : (() => { let b; do { b = nz(r, -7, 7); } while (b % m === 0); return b; })(), v: false }];
    const k1 = fk(); let parts;
    if (L === 2) parts = [{ s: 1, k: k1, terms: innerFor(k1.m, true), wrap: true }];
    else { const k2 = fk(); parts = [{ s: 1, k: k1, terms: innerFor(k1.m, true), wrap: true }, { s: sgn(r), k: k2, terms: innerFor(k2.m, L === 3), wrap: true }]; }
    if (r() < .4) parts.reverse();
    if (parts[0].s === -1) parts[0].s = 1;
    const ast = partsAst(parts), flat = partsFlat(parts);
    return {
      ast, mistakes: [{ mode: 'firstOnly', msg: '分數也要乘到括號裡的「每一項」；你可能只乘了第一項。', key: 'firstOnly' }, { mode: 'noFlip', msg: '分式或括號前面是負號時，括號內每一項都要變號。', key: 'noFlip' }],
      concept: CONCEPT.fraccoef, warn: WARN.fraccoef,
      frame: '先把分數乘進括號的每一項（能約分就先約分），寫出每一項的結果，再合併同類項。',
      work: `${html(flatNode(flat), { vn: c.vn })}　→　${html(groupNode(flat), { vn: c.vn })}`, expanded: flat, style: 'frac'
    };
  }
  const DECS = ['0.2', '0.3', '0.4', '0.5', '0.6', '0.8', '1.5', '2.5'];
  function genDecimal(L, c) {
    const r = c.rng; let parts = null, ast, flat = null, cards = null, frame, mistakes = [];
    if (L === 2 && r() < .5) { // 小數項加減（可拖曳卡片）
      let terms;
      for (let tries = 0; tries < 200; tries++) {
        terms = shuffle([...Array.from({ length: ri(r, 2, 3) }, () => ({ c: parseDec(`${ri(r, 0, 9)}.${ri(r, 1, 9)}`) , v: true, dec: true })), ...Array.from({ length: ri(r, 1, 2) }, () => ({ c: parseDec(`${ri(r, 0, 9)}.${ri(r, 1, 9)}`), v: false, dec: true }))].map(t => ({ ...t, c: fmul(t.c, F(sgn(r))) })), r)
          .map(t => fz(t.c) ? { ...t, c: F(1, 2) } : t);
        if (!isGrouped(terms.map((_, i) => i), terms) && mergedPoly(terms).a.n !== 0) break;
      }
      ast = flatNode(terms); cards = terms; flat = terms;
      frame = '小數也可以像整數一樣合併：同類項放一起，小數點對齊再加減。';
    } else {
      const inner = () => [{ c: nz(r, -9, 9), v: true }, { c: nz(r, -9, 9), v: false }];
      const dk = () => ({ c: F(sgn(r) * 1, 1).n * 1 === 0 ? ZERO : fmul(parseDec(pick(r, DECS)), F(sgn(r))), kind: 'dec', pos: 'pre' });
      if (L === 2) parts = [{ s: 1, k: dk(), terms: inner(), wrap: true }];
      else if (r() < .5) { const k = dk(); k.pos = 'post'; parts = [{ s: 1, k, terms: inner().reverse().reverse(), wrap: true }]; }
      else parts = [{ s: 1, k: dk(), terms: inner(), wrap: true }, { s: sgn(r), k: dk(), terms: inner(), wrap: true }];
      parts.forEach(p => { if (p.k.c.n < 0 && p.k.pos === 'pre' && p === parts[0]) { p.k.c = fneg(p.k.c); p.s = -1; } });
      parts[0].s = parts[0].s;
      ast = partsAst(parts); flat = partsFlat(parts);
      mistakes = [{ mode: 'firstOnly', msg: '小數也要乘到括號裡的「每一項」；你可能只乘了第一項。', key: 'firstOnly' }];
      frame = '先決定每一項乘積的正負號，再算小數乘法（小數位數相加），最後合併同類項。';
    }
    return { ast, cards, mistakes, concept: CONCEPT.decimal, warn: WARN.decimal, frame, expanded: flat, style: 'dec', work: `${html(flatNode(flat), { vn: c.vn })}　→　${html(groupNode(flat), { vn: c.vn })}` };
  }
  const PAIRS3 = [[2, 4], [3, 6], [2, 6], [4, 8], [3, 9], [4, 12]], PAIRS4 = [[2, 3], [3, 4], [2, 5], [4, 6], [3, 5], [4, 5], [6, 4], [3, 2]];
  function genCommon(L, c) {
    const r = c.rng, [d1, d2] = (() => { const p = pick(r, L === 3 ? PAIRS3 : PAIRS4); return r() < .5 ? p : [p[1], p[0]]; })();
    const a1 = nz(r, -6, 6), b1 = nz(r, -7, 7), a2 = nz(r, -6, 6), b2 = nz(r, -7, 7), s = r() < .5 ? -1 : 1;
    const num1 = sumOf([{ c: a1, v: true }, { c: b1 }]), num2 = sumOf([{ c: a2, v: true }, { c: b2 }]);
    const ast = { t: 'sum', items: [{ s: 1, n: fracNode(num1, d1) }, { s, n: fracNode(num2, d2) }] };
    const L0 = d1 / gcd(d1, d2) * d2, m1 = L0 / d1, m2 = L0 / d2;
    const mul = (m, g) => m === 1 ? paren(g) : { t: 'mul', l: T(m), r: paren(g) };
    const mf = (x, y) => P(F(x), F(y));
    const correctNum = P(F(a1 * m1 + s * a2 * m2), F(b1 * m1 + s * b2 * m2));
    const mk = (pa, pb, msg, key) => ({ poly: P(fdiv(F(pa), F(L0)), fdiv(F(pb), F(L0))), msg, key });
    const mistakes = [mk(a1 * m1 + s * a2 * m2, b1 + s * b2, '通分時，分子要「整組」乘上倍數，常數項也要乘；你可能只乘了第一項。', 'commonNum')];
    if (s < 0) mistakes.push(mk(a1 * m1 + a2 * m2, b1 * m1 + b2 * m2, '分式前面是減號時，後面分子的每一項都要變號。', 'commonSign'));
    void mf;
    const expandedNode = fracNode({ t: 'sum', items: [{ s: 1, n: mul(m1, num1) }, { s, n: mul(m2, num2) }] }, L0);
    return {
      ast, mistakes, concept: CONCEPT.common, warn: WARN.common, style: 'single',
      frame: `分母 ${d1}、${d2} 的最小公倍數是 ${L0}：第一個分式分子乘 ${m1}、第二個乘 ${m2}（整組乘，加括號），再把分子合併。`,
      work: `${html(expandedNode, { vn: c.vn })}　→　${html(fracNode(polyNode(correctNum, 'int'), L0), { vn: c.vn })}`, common: { L0, m1, m2, d1, d2 }
    };
  }
  function genNested(L, c) {
    const r = c.rng, vn = c.vn;
    if (r() < .6) { // p[a − (bx + c)] ± q x
      const p = sgn(r) * ri(r, 2, 5), a = nz(r, -9, 9), b = nz(r, -5, 5), cc = nz(r, -9, 9), q = nz(r, -6, 6);
      const inner = paren(sumOf([{ c: b, v: true }, { c: cc }]));
      const bracket = paren({ t: 'sum', items: [{ s: a < 0 ? -1 : 1, n: T(Math.abs(a)) }, { s: -1, n: inner }] }, '[');
      const items = [{ s: p < 0 ? -1 : 1, n: { t: 'mul', l: T(Math.abs(p)), r: bracket } }, { s: q < 0 ? -1 : 1, n: T(Math.abs(q), true) }];
      const ast = { t: 'sum', items };
      const s1 = flatNode([{ c: a, v: false }, { c: -b, v: true }, { c: -cc, v: false }]);
      const s2 = flatNode([{ c: -b, v: true }, { c: a - cc, v: false }]);
      const pb = P(F(-b), F(a - cc)); void pb;
      const wrap = br => ({ t: 'sum', items: [{ s: p < 0 ? -1 : 1, n: { t: 'mul', l: T(Math.abs(p)), r: paren(br, '[') } }, { s: q < 0 ? -1 : 1, n: T(Math.abs(q), true) }] });
      const dist = [{ c: p * (a - cc), v: false }, { c: p * -b, v: true }, { c: q, v: true }];
      return {
        ast, mistakes: [{ mode: 'noFlip', msg: '去括號時，前面是減號的括號，裡面每一項都要變號。', key: 'noFlip' }], concept: CONCEPT.nested, warn: WARN.nested,
        frame: '先去最裡面的小括號（前面是減號，裡面全變號），合併中括號內的同類項，再用分配律去中括號，最後合併。',
        steps3: [html(wrap(s1), { vn }), html(wrap(s2), { vn }), html(flatNode(dist), { vn })], work: [html(wrap(s1), { vn }), html(wrap(s2), { vn }), html(flatNode(dist), { vn })].join('　→　'), flat: dist
      };
    }
    // 三層：k{ m x − [ n x − (r x + s) ] }
    const k = sgn(r) * ri(r, 2, 4), m = nz(r, -5, 5), n = nz(r, -5, 5), rr = nz(r, -5, 5), ss = nz(r, -8, 8);
    const small = paren(sumOf([{ c: rr, v: true }, { c: ss }]));
    const mid = paren({ t: 'sum', items: [{ s: n < 0 ? -1 : 1, n: T(Math.abs(n), true) }, { s: -1, n: small }] }, '[');
    const big = paren({ t: 'sum', items: [{ s: m < 0 ? -1 : 1, n: T(Math.abs(m), true) }, { s: -1, n: mid }] }, '{');
    const ast = { t: 'sum', items: [{ s: k < 0 ? -1 : 1, n: { t: 'mul', l: T(Math.abs(k)), r: big } }] };
    const wrap = list => ({ t: 'sum', items: [{ s: k < 0 ? -1 : 1, n: { t: 'mul', l: T(Math.abs(k)), r: paren(list, '{') } }] });
    const st1 = wrap({ t: 'sum', items: [{ s: m < 0 ? -1 : 1, n: T(Math.abs(m), true) }, { s: -1, n: paren(flatNode([{ c: n, v: true }, { c: -rr, v: true }, { c: -ss }]), '[') }] });
    const nr = n - rr, st2 = wrap({ t: 'sum', items: [{ s: m < 0 ? -1 : 1, n: T(Math.abs(m), true) }, { s: -1, n: paren(flatNode([{ c: nr, v: true }, { c: -ss }]), '[') }] });
    const inside = [{ c: m - nr, v: true }, { c: ss }].filter(t => t.c !== 0 || t.v);
    const st3 = wrap(flatNode(inside.length ? inside : [{ c: 0 }]));
    const final = [{ c: k * (m - nr), v: true }, { c: k * ss }];
    return {
      ast, mistakes: [{ mode: 'noFlip', msg: '去括號時，前面是減號的括號，裡面每一項都要變號。', key: 'noFlip' }], concept: CONCEPT.nested, warn: WARN.nested,
      frame: '由內而外：先去小括號、合併；再去中括號、合併；最後用分配律去掉大括號。',
      work: [html(st1, { vn }), html(st2, { vn }), html(st3, { vn }), html(flatNode(final.filter(t => t.c !== 0 || final.every(u => u.c === 0))), { vn })].join('　→　')
    };
  }

  const SIMPLIFY_TYPES = [
    { id: 'coef', label: '係數乘除與簡記', example: '(−4)(−2x)', levels: [1, 2], gen: genCoef },
    { id: 'like', label: '同類項合併', example: '−3x − 6 − 5x − 10', levels: [1, 2], cards: [2], gen: genLike },
    { id: 'paren', label: '去括號與負號', example: '(3 − 6x) − (4x + 10)', levels: [1, 2, 3], gen: genParen },
    { id: 'dist', label: '分配律展開後合併', example: '7(x − 2) − 3(−3x + 5)', levels: [2, 3, 4], gen: genDist },
    { id: 'decimal', label: '小數係數', example: '(9x − 2)(−0.4)', levels: [2, 3], cards: [2], gen: genDecimal },
    { id: 'fraccoef', label: '分數係數', example: '(1/4)(−4x + 8) − (3/2)(4x − 2)', levels: [2, 3, 4], gen: genFrac },
    { id: 'common', label: '含代數式分子的通分', example: '(3x − 1)/3 + (−x + 3)/4', levels: [3, 4], gen: genCommon },
    { id: 'nested', label: '多層括號', example: '−3[2 − (2x − 1)] − 5x', levels: [4], gen: genNested }
  ];

  // ---- 代入：各題型 ----
  const substHtml = (ast, v, vn, dec) => html(ast, { vn, vsub: v, vdec: dec });
  function valueBase(c, ast, vn, x, extra = {}) {
    const poly = ev(ast), val = pAt(poly, x), dec = !!extra.dec;
    return Object.assign({ ast, vn, x, val, poly, dec }, extra);
  }
  function genDirect(L, c) {
    const r = c.rng, vn = c.vn; let a, b, x, dec = false;
    a = sgn(r) * ri(r, 2, 9); b = nz(r, -9, 9);
    if (L === 1) { do { x = sgn(r) * ri(r, 1, 6); } while (!x); x = F(x); }
    else { x = fmul(parseDec(pick(r, ['0.5', '1.5', '2.5', '3.5', '4.5', '0.2', '1.2', '0.4', '2.4'])), F(r() < .6 ? 1 : -1)); dec = true; a = sgn(r) * ri(r, 2, 8); }
    const ast = r() < .8 ? sumOf([{ c: a, v: true }, { c: b }]) : sumOf([{ c: b }, { c: a, v: true }]);
    const mistakes = [];
    if (L === 1 && x.n > 0 && Math.abs(a) <= 9) mistakes.push({ val: F(Math.sign(a) * Number(`${Math.abs(a)}${x.n}`) + b), msg: `${a < 0 ? MINUS : ''}${Math.abs(a)}${vn} 是「${sg(a)} 乘 ${vn}」，代入 ${x.n} 要算 ${sg(a)} × ${x.n}，不是 ${Math.abs(a)}${x.n}。` });
    if (x.n < 0) mistakes.push({ val: fadd(fmul(F(a), fabs(x)), F(b)), msg: '代入的是負數：要連負號一起代進去（加括號），不能把負號丟掉。' });
    return { ast, x, dec, mistakes, concept: CONCEPT.direct };
  }
  function genNegFrac(L, c) {
    const r = c.rng; const q = pick(r, L === 2 ? [2, 3, 4, 5] : [2, 3, 4, 5, 6]), p = pick(r, [1, 2, 3, 5, 7].filter(z => gcd(z, q) === 1 && z < q * 2));
    const x = F(-p, q); let ast;
    if (L === 2) ast = sumOf([{ c: sgn(r) * ri(r, 2, 9), v: true }, { c: nz(r, -9, 9) }]);
    else {
      const [n, m] = pick(r, FRACS.filter(z => (L === 4 ? z[1] > 1 : true)));
      const coef = F(sgn(r) * n, m), cst = L === 4 ? F(sgn(r) * pick(r, [1, 3, 5]), pick(r, [2, 3, 4])) : F(nz(r, -9, 9));
      ast = sumOf([{ c: coef, v: true }, { c: cst }]);
    }
    return { ast, x, dec: false, mistakes: [{ val: pAt(ev(ast), fabs(x)), msg: '代入的是負分數：要連負號一起代進去（加括號）；乘法先決定正負號。' }], concept: CONCEPT.negfrac };
  }
  const FORMULAS = [
    { id: 'spring', min: 2, max: 3, make: r => { const a = ri(r, 8, 20), b = pick(r, ['0.5', '1.5', '2', '2.5']), kg = ri(r, 2, 10); return { vn: 'x', title: `彈簧原長 ${a} 公分，每掛 1 公斤伸長 ${b} 公分。掛重 x 公斤時，彈簧全長（公分）為`, ast: sumOf([{ c: a }, { c: parseDec(b), v: true, dec: true }]), x: F(kg), dec: true, tail: `當 x = ${kg} 時，全長是幾公分？` }; } },
    { id: 'phone', min: 2, max: 4, make: r => { const a = pick(r, [99, 199, 299, 49]), b = pick(r, ['1.5', '2', '2.5', '0.8']), m = ri(r, 10, 60); return { vn: 'x', title: `某電信方案月租 ${a} 元，每通話 1 分鐘另收 ${b} 元。通話 x 分鐘時，當月費用（元）為`, ast: sumOf([{ c: a }, { c: parseDec(b), v: true, dec: true }]), x: F(m), dec: true, tail: `當 x = ${m} 時，費用是多少元？` }; } },
    { id: 'water', min: 2, max: 3, make: r => { const a = pick(r, [60, 80, 100, 120]), b = pick(r, ['2.5', '1.5', '3', '2']), t = ri(r, 2, 12); return { vn: 't', title: `水池原有水深 ${a} 公分，開始放水後每分鐘水位下降 ${b} 公分。放水 t 分鐘時，水深（公分）為`, ast: sumOf([{ c: a }, { c: fneg(parseDec(b)), v: true, dec: true }]), x: F(t), dec: true, tail: `當 t = ${t} 時，水深是幾公分？` }; } },
    { id: 'fahr', min: 3, max: 4, make: (r, L) => { const cc = L === 3 ? 5 * ri(r, 0, 8) : -5 * ri(r, 1, 10); return { vn: 'x', title: '攝氏溫度 x 度換成華氏溫度，公式為 華氏 =', ast: sumOf([{ c: F(9, 5), v: true }, { c: 32 }]), x: F(cc), dec: false, tail: `當攝氏 x = ${sg(cc)} 度時，華氏溫度是幾度？` }; } },
    { id: 'height', min: 4, max: 4, make: r => { const h = 5 * ri(r, 2, 14); return { vn: 'x', title: '山下氣溫 26°C，海拔每升高 100 公尺氣溫約下降 0.6°C。海拔升高 x 百公尺時，氣溫為', ast: sumOf([{ c: 26 }, { c: fneg(parseDec('0.6')), v: true, dec: true }]), x: F(h), dec: true, tail: `當 x = ${h} 時，氣溫是幾度？` }; } }
  ];
  function genFormula(L, c) {
    const f = pick(c.rng, FORMULAS.filter(z => z.min <= L && L <= z.max)), d = f.make(c.rng, L);
    return { ast: d.ast, x: d.x, dec: d.dec, vnOverride: d.vn, title: d.title, tail: d.tail, mistakes: [], concept: CONCEPT.formula, formulaId: f.id };
  }
  function genSimSub(L, c) {
    const r = c.rng, mkPoly = () => ({ a: nz(r, -9, 9), b: nz(r, -9, 9) });
    const A = mkPoly(), B = mkPoly(), C = mkPoly(), x = pick(r, [-3, -2, -1, 1, 2, 3]);
    const polyOf = p => P(F(p.a), F(p.b)), env = { A: polyOf(A), B: polyOf(B), C: polyOf(C) };
    const sym = n => ({ t: 'sym', name: n }), coefNode = (k, n) => Math.abs(k) === 1 ? sym(n) : ({ t: 'mul', l: T(Math.abs(k)), r: sym(n) });
    let ast;
    if (L === 3) {
      const p = nz(r, -4, 4), q = nz(r, -4, 4);
      ast = { t: 'sum', items: [{ s: p < 0 ? -1 : 1, n: coefNode(p, 'A') }, { s: q < 0 ? -1 : 1, n: coefNode(q, 'B') }] };
    } else {
      const p = nz(r, -4, 4), q = ri(r, 2, 4), t = ri(r, 2, 4), form = ri(r, 0, 2);
      const inner = { t: 'sum', items: [{ s: 1, n: coefNode(q, 'B') }, { s: r() < .5 ? -1 : 1, n: coefNode(t, 'C') }] };
      ast = form === 0 ? { t: 'sum', items: [{ s: p < 0 ? -1 : 1, n: coefNode(p, 'A') }, { s: -1, n: paren(inner) }] }
        : form === 1 ? { t: 'sum', items: [{ s: p < 0 ? -1 : 1, n: coefNode(p, 'A') }, ...inner.items] }
          : { t: 'sum', items: [{ s: 1, n: coefNode(q, 'B') }, { s: -1, n: paren({ t: 'sum', items: [{ s: p < 0 ? -1 : 1, n: coefNode(p, 'A') }, { s: -1, n: coefNode(t, 'C') }] }) }] };
    }
    const names = L === 3 ? ['A', 'B'] : ['A', 'B', 'C'], defs = { A, B, C };
    const defNode = n => sumOf([{ c: defs[n].a, v: true }, { c: defs[n].b }]);
    return { ast, env, x: F(x), dec: false, names, defNode, mistakes: [{ mode: 'noFlip', msg: '減去括號時，括號裡每一項都要變號；先化簡時別漏掉。', key: 'noFlip' }], concept: CONCEPT.simsub, simsub: true };
  }
  const SUB_TYPES = [
    { id: 'direct', label: '直接代入求值', example: 'x = 2，求 −3x + 2', levels: [1, 2], gen: genDirect },
    { id: 'negfrac', label: '負分數代入', example: 'x = −1/2，求 (5/2)x − 1', levels: [2, 3, 4], gen: genNegFrac },
    { id: 'formula', label: '情境公式代入', example: '華氏 = (9/5)x + 32，x = 25', levels: [2, 3, 4], gen: genFormula },
    { id: 'simsub', label: '先化簡再代入', example: 'A = 3x − 2、B = −4x + 5，求 −2A − 3B', levels: [3, 4], gen: genSimSub }
  ];
  const TYPES = { simplify: SIMPLIFY_TYPES, value: SUB_TYPES };
  const MODES = [{ id: 'simplify', label: '化簡練習' }, { id: 'value', label: '代入練習' }];
  const typesAt = (mode, level) => TYPES[mode].filter(t => !level || t.levels.includes(level));

  function buildSimplify(type, L, c) {
    const g = type.gen(L, c), ast = g.ast, answer = ev(ast), vn = c.vn;
    const style = g.style || (['common'].includes(type.id) ? 'single' : (answer.a.d === 1 && answer.b.d === 1) ? 'int' : (g.style || 'frac'));
    const ansStyle = g.style === 'dec' ? 'dec' : style === 'single' ? 'single' : (answer.a.d === 1 && answer.b.d === 1 ? 'int' : 'frac');
    const mistakes = (g.mistakes || []).map(m => ({ key: m.key, msg: m.msg, poly: m.poly || ev(ast, { mode: m.mode }) })).filter(m => !peq(m.poly, answer));
    const answerHtml = polyHtml(answer, ansStyle, vn), answerText = polyText(answer, ansStyle, vn);
    const altTexts = [polyText(answer, 'frac', vn)];
    if (ansStyle === 'dec' && decStr(answer.a) === null) altTexts.push(polyText(answer, 'frac', vn));
    const altHtml = ansStyle === 'single' ? polyHtml(answer, 'frac', vn) : '';
    const qHtml = html(ast, { vn });
    const steps = solSteps(g.concept, `${qHtml}`, g.work || '', `所以 ${qHtml} ＝ <strong>${answerHtml}</strong>${altHtml ? `（也可以寫成 ${altHtml}）` : ''}`);
    return {
      kind: 'simplify', type: type.id, typeLabel: type.label, level: L, vn, ast, text: text(ast, { vn }), html: qHtml, answer, answerHtml, answerText, altTexts, altHtml,
      cards: g.cards || null, mistakes, expanded: g.expanded || null,
      hints: { h1: `${g.concept}<br>${g.warn || ''}`, h2: g.frame, h3: steps }
    };
  }
  function buildValue(type, L, c) {
    const g = type.gen(L, c); const vn = g.vnOverride || c.vn;
    let ast = g.ast, x = g.x, val, stmtHtml, stmtText, steps, frame;
    if (g.simsub) {
      const answerPoly = ev(ast, { env: g.env }); val = pAt(answerPoly, x);
      const defs = g.names.map(n => `${n} = ${html(g.defNode(n), { vn })}`).join('，');
      const defsT = g.names.map(n => `${n} = ${text(g.defNode(n), { vn })}`).join('，');
      const target = html(ast), xs = valHtml(x, false);
      stmtHtml = `${defs}，當 ${vn} = ${xs} 時，求 ${target} 的值。`;
      stmtText = `${defsT}，當 ${vn} = ${valText(x, false)} 時，求 ${text(ast)} 的值。`;
      const subbed = rdSub(ast, g.env, g.names, g.defNode, vn);
      const mistakes = (g.mistakes || []).map(m => ({ key: m.key, msg: m.msg, val: pAt(ev(ast, { env: g.env, mode: m.mode }), x) })).filter(m => !feq(m.val, val));
      frame = '第一步：把 A、B、C 換成它們的式子，去括號、合併成「ax + b」。第二步：再把 x 的值代進去計算。';
      steps = solSteps(g.concept, `${target}，把 A、B、C 換成式子：<br>${subbed}`, `去括號合併得　${polyHtml(answerPoly, 'int', vn)}<br>再代入 ${vn} = ${xs}：${substHtml(polyNode(answerPoly, 'int'), x, vn, false)}`, `所以答案是 <strong>${valHtml(val, false)}</strong>`);
      return { kind: 'value', type: type.id, typeLabel: type.label, level: L, vn, text: stmtText, html: stmtHtml, val, answerHtml: valHtml(val, false), answerText: valText(val, false), mistakes, hints: { h1: `${g.concept}<br>提醒：代入負數要加括號。`, h2: frame, h3: steps }, poly: answerPoly };
    }
    const poly = ev(ast); val = pAt(poly, x);
    const dec = g.dec, target = html(ast, { vn }), xs = valHtml(x, dec);
    if (g.title) { stmtHtml = `${g.title}　${target}。${g.tail}`; stmtText = `${g.title} ${text(ast, { vn })}。${g.tail}`; }
    else { stmtHtml = `當 ${vn} = ${xs} 時，求 ${target} 的值。`; stmtText = `當 ${vn} = ${valText(x, dec)} 時，求 ${text(ast, { vn })} 的值。`; }
    const sub = substHtml(ast, x, vn, dec);
    const mistakes = (g.mistakes || []).filter(m => !feq(m.val, val));
    frame = `把 ${vn} 換成 ${x.n < 0 || x.d !== 1 ? '（加括號的）' : ''}${valText(x, dec)}，寫成：${sub}；再依「先乘除、後加減」計算。`;
    steps = solSteps(g.concept, `把 ${vn} 換成 ${xs}：<br>${sub}`, `依序計算：乘除先算，再做加減。`, `所以答案是 <strong>${valHtml(val, dec)}</strong>`);
    return { kind: 'value', type: type.id, typeLabel: type.label, level: L, vn, text: stmtText, html: stmtHtml, val, dec, answerHtml: valHtml(val, dec), answerText: valText(val, dec), mistakes, hints: { h1: `${g.concept}<br>提醒：代入負數或分數要加括號。`, h2: frame, h3: steps }, poly, ast, x };
  }
  function rdSub(ast, env, names, defNode, vn) { // 把 A、B、C 換成「(式子)」後的算式
    const rep = n => {
      if (n.t === 'sym') return paren(defNode(n.name));
      if (n.t === 'paren') return { ...n, e: rep(n.e) };
      if (n.t === 'sum') return { t: 'sum', items: n.items.map(it => ({ s: it.s, n: rep(it.n) })) };
      if (n.t === 'mul') return { ...n, l: rep(n.l), r: rep(n.r) };
      return n;
    };
    void env; void names;
    return html(rep(ast), { vn });
  }

  function makeQuestion(mode, level, typeId, rng) {
    const type = TYPES[mode].find(t => t.id === typeId); if (!type) throw new Error('未知題型');
    const L = type.levels.includes(level) ? level : type.levels[0];
    for (let tries = 0; tries < 300; tries++) {
      const c = { rng, vn: pick(rng, VARS) };
      let q;
      try { q = mode === 'simplify' ? buildSimplify(type, L, c) : buildValue(type, L, c); } catch (e) { if (/nonlinear|除以零/.test(e.message)) continue; throw e; }
      if (mode === 'simplify') { if (!nicePoly(q.answer) || (q.answer.a.n === 0 && typeId !== 'like') || (q.answer.a.n === 0 && q.answer.b.n === 0)) continue; }
      else if (!niceF(q.val)) continue;
      return q;
    }
    throw new Error('無法產生題目');
  }

  // ───────── 判題 ─────────
  function judgeSimplify(q, textIn) {
    const p = parseInput(textIn, q.vn);
    if (!p.ok) return { kind: 'invalid', msg: p.error === 'nonlinear' ? '答案請化成一次式（不要有 x 乘 x，或 x 在分母）。' : p.error === 'incomplete' ? '算式還沒寫完整，請檢查括號或運算符號。' : p.error === 'empty' ? '請先輸入答案。' : '看不懂這個算式，請檢查輸入（可用 + − ÷ ( ) 與小數點）。' };
    if (peq(p.poly, q.answer)) {
      const s = simplifiedCheck(p);
      return s.ok ? { kind: 'correct' } : { kind: 'unsimplified', msg: WHY[s.why] || WHY.shape };
    }
    return { kind: 'wrong', msg: diagnoseSimplify(q, p.poly) };
  }
  function diagnoseSimplify(q, sp) {
    for (const m of q.mistakes) if (peq(sp, m.poly)) return m.msg;
    const A = q.answer;
    if (!fz(A.a) && fz(A.b) && feq(sp.a, ONE) && feq(sp.b, A.a)) return `${q.vn} 前面的數是「乘」：${fstr(A.a)}${q.vn} 表示 ${fstr(A.a)} 乘 ${q.vn}，不是 ${fstr(A.a)} + ${q.vn}。`;
    if (!fz(A.a) && !fz(A.b)) {
      const s = fadd(A.a, A.b);
      if ((peq(sp, P(s, ZERO)) || peq(sp, P(ZERO, s))) ) return `${q.vn} 項和常數項不是同類項，不能合併成一項。`;
    }
    if (feq(sp.a, A.a) && !feq(sp.b, A.b)) return `${q.vn} 項的係數對了，再檢查常數項（符號與計算）。`;
    if (feq(sp.b, A.b) && !feq(sp.a, A.a)) return `常數項對了，再檢查 ${q.vn} 的係數（符號與計算）。`;
    if (feq(sp.a, fneg(A.a)) && feq(sp.b, fneg(A.b))) return '符號整個反過來了，再檢查正負號。';
    return '再檢查一次：先確定符號，再一步一步算；也可以看提示。';
  }
  function judgeValue(q, textIn) {
    const src = normalize(textIn);
    if (!src) return { kind: 'invalid', msg: '請先輸入答案。' };
    let parsed = parseInput(src, '\u0000');
    if (!parsed.ok) return { kind: 'invalid', msg: parsed.error === 'incomplete' ? '算式還沒寫完整，請檢查括號或運算符號。' : '看不懂這個答案，請輸入整數、小數或分數（例如 −9/4）。' };
    if (!fz(parsed.poly.a)) return { kind: 'invalid', msg: '答案是一個數，不要有字母。' };
    const v = parsed.poly.b, plain = /^-?(\d+\.?\d*|\.\d+)$/.test(src), fr = /^-?(\d+)\/(\d+)$/.exec(src);
    if (feq(v, q.val)) {
      if (plain) return { kind: 'correct' };
      if (fr && Number(fr[2]) >= 2 && gcd(Number(fr[1]), Number(fr[2])) === 1) return { kind: 'correct' };
      return { kind: 'unsimplified', msg: '值是對的，但請算成一個最簡的數（整數、小數或最簡分數）。' };
    }
    for (const m of q.mistakes) if (feq(v, m.val)) return { kind: 'wrong', msg: m.msg };
    if (feq(v, fneg(q.val))) return { kind: 'wrong', msg: '絕對值對了，再檢查正負號。' };
    return { kind: 'wrong', msg: '再檢查一次：代入後先處理正負號，再照先乘除、後加減計算；也可以看提示。' };
  }
  const judge = (q, t) => q.kind === 'value' ? judgeValue(q, t) : judgeSimplify(q, t);

  // ───────── 輸入緩衝與顯示 ─────────
  function editBuffer(buf, key, max = 40) {
    if (key === 'clear') return '';
    if (key === 'delete') return buf.slice(0, -1);
    return buf.length >= max ? buf : buf + key;
  }
  const displayInput = s => String(s).replace(/-/g, MINUS).replace(/\//g, '÷').replace(/\*/g, '×');
  // 預覽：把學生輸入用分數直式顯示（只在能解析時）
  function previewHtml(textIn, vn) {
    const p = parseInput(textIn, vn);
    if (!p.ok) return '';
    const fa = f => f.k === 'num' ? String(f.v.n) + (f.v.d !== 1 ? '' : '') : null; void fa;
    function expr(e, top) {
      return e.terms.map((t, i) => {
        const sign = i === 0 ? (t.s < 0 ? MINUS : '') : ` ${t.s < 0 ? MINUS : '+'} `;
        return sign + chain(t.fs);
      }).join('');
    }
    function factor(f) {
      if (f.k === 'num') return f.dec ? decStr(f.v) : String(f.v.n);
      if (f.k === 'var') return vn;
      if (f.k === 'neg') return MINUS + factor(f.f);
      return `(${expr(f.e)})`;
    }
    function chain(fs) {
      let out = factor(fs[0].f);
      for (let i = 1; i < fs.length; i++) {
        if (fs[i].op === '/') {
          const prev = fs[i - 1].f, num = out;
          out = `<span class="fr"><span>${stripP(num)}</span><span>${stripP(factor(fs[i].f))}</span></span>`; void prev;
        } else out += (fs[i].op === '*' ? '×' : '') + factor(fs[i].f);
      }
      return out;
    }
    const stripP = s => /^\(.*\)$/.test(s) && !/\)\(/.test(s) ? s.slice(1, -1) : s;
    try { return expr(p.ast); } catch (_) { return ''; }
  }

  // ───────── 出題器與作答階段 ─────────
  function validate(cfg) {
    if (!cfg || !MODES.some(m => m.id === cfg.mode)) throw new Error('請選擇練習內容。');
    const level = cfg.level === undefined ? 0 : cfg.level;
    if (![0, 1, 2, 3, 4].includes(level)) throw new Error('請選擇難度。');
    const avail = typesAt(cfg.mode, level).map(t => t.id);
    const types = (cfg.types && cfg.types.length ? cfg.types : avail).filter(id => avail.includes(id));
    if (!types.length) throw new Error('這個難度沒有所選的題型，請換一個難度或題型。');
    return { mode: cfg.mode, level, types: [...new Set(types)], opening: !!cfg.opening };
  }
  // 進入頁面的第一題：固定是一題可拖曳卡片的加減化簡（−5a − 3 + 9a − 7），讓使用者一眼看到卡片
  const OPENING_TERMS = [{ c: -5, v: true }, { c: -3, v: false }, { c: 9, v: true }, { c: -7, v: false }];
  function openingQuestion(rng) {
    const type = { ...SIMPLIFY_TYPES.find(t => t.id === 'like'), gen: (L, c) => genLike(L, c, OPENING_TERMS.map(t => ({ ...t }))) };
    return buildSimplify(type, 2, { rng, vn: 'a' });
  }
  class Generator {
    constructor(cfg, rng = Math.random) { this.cfg = validate(cfg); this.rng = rng; this.deck = []; this.prev = null; this.opening = this.cfg.opening && this.cfg.mode === 'simplify'; }
    next() {
      if (this.opening) { this.opening = false; const q = openingQuestion(this.rng); this.prev = q.text; return q; }
      for (let i = 0; i < 20; i++) {
        if (!this.deck.length) this.deck = shuffle(this.cfg.types, this.rng);
        const id = this.deck.pop(), type = TYPES[this.cfg.mode].find(t => t.id === id);
        const levels = this.cfg.level ? [this.cfg.level] : type.levels;
        const q = makeQuestion(this.cfg.mode, pick(this.rng, levels), id, this.rng);
        if (this.prev && q.text === this.prev) continue;
        this.prev = q.text; return q;
      }
      return makeQuestion(this.cfg.mode, this.cfg.level || 1, this.cfg.types[0], this.rng);
    }
  }
  class Session {
    constructor(cfg, rng = Math.random, now = Date.now) {
      this.config = validate(cfg); this.generator = new Generator(this.config, rng); this.now = now; this.startedAt = now();
      this.records = []; this.completed = 0; this.attempted = 0; this.firstCorrect = 0; this.streak = 0; this.bestStreak = 0; this.hintCount = 0; this.ended = false;
      this.next();
    }
    next() {
      if (this.ended || (this.current && !this.current.solved)) return;
      this.current = { q: this.generator.next(), startedAt: this.now(), errors: 0, attempts: 0, hintLevel: 0, firstAnswer: null, solved: false, correction: false };
    }
    hint() {
      const c = this.current; if (!c || c.solved || c.hintLevel >= 3) return { level: c ? c.hintLevel : 0 };
      c.hintLevel++; this.hintCount++;
      if (c.hintLevel === 3) { c.correction = true; this.streak = 0; }
      return { level: c.hintLevel };
    }
    submit(textIn, order) {
      const c = this.current; if (this.ended || c.solved) return { kind: 'ignored' };
      const q = c.q;
      if (q.cards && !isGrouped(order || q.cards.map((_, i) => i), q.cards)) return { kind: 'arrange', msg: `先把同類項排在一起（每張卡片的符號跟著它走），再輸入合併後的結果。` };
      const res = judge(q, textIn);
      if (res.kind === 'invalid' || res.kind === 'unsimplified') return res;
      if (!c.attempts) { this.attempted++; c.firstAnswer = String(textIn); }
      c.attempts++;
      if (res.kind === 'wrong') { c.errors++; this.streak = 0; c.correction = true; return { kind: 'wrong', msg: res.msg, errors: c.errors, autoHint: c.errors >= 2 && c.hintLevel < 3 }; }
      c.solved = true; this.completed++;
      const clean = !c.errors && c.hintLevel < 3;
      if (clean) { this.firstCorrect++; this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); }
      this.record(); return { kind: clean ? 'correct' : 'corrected' };
    }
    record() {
      const c = this.current; if (!c || c.recorded) return; c.recorded = true;
      this.records.push({ type: c.q.type, typeLabel: c.q.typeLabel, level: c.q.level, html: c.q.html, text: c.q.text, answerHtml: c.q.answerHtml, firstAnswer: c.firstAnswer, errors: c.errors, hintLevel: c.hintLevel, solved: c.solved, timeMs: Math.max(0, this.now() - c.startedAt) });
    }
    finish() { if (this.ended) return; if (this.current.attempts || this.current.hintLevel) this.record(); this.ended = true; this.endedAt = this.now(); }
    summary() {
      const elapsedMs = Math.max(0, (this.ended ? this.endedAt : this.now()) - this.startedAt), solved = this.records.filter(r => r.solved);
      return { completed: this.completed, attempted: this.attempted, firstCorrect: this.firstCorrect, accuracy: this.attempted ? this.firstCorrect / this.attempted * 100 : null, elapsedMs, averageMs: solved.length ? solved.reduce((t, r) => t + r.timeMs, 0) / solved.length : null, bestStreak: this.bestStreak, hintCount: this.hintCount, records: [...this.records] };
    }
  }

  return {
    LEVELS, MODES, TYPES, SIMPLIFY_TYPES, SUB_TYPES, typesAt, F, P, ev, text, html, parseInput, simplifiedCheck, normalize, judge, judgeSimplify, judgeValue, makeQuestion, validate,
    Generator, Session, openingQuestion, editBuffer, displayInput, previewHtml, cardLabel, isGrouped, arrangedText, polyText, polyHtml, valText, fstr, decStr, fmul, fadd, feq, pAt, peq, MINUS, parseDec, sg
  };
});
