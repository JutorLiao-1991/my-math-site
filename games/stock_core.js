/* 鳩特模擬股市：交易規則、撮合結算與技術指標
   - 網頁（games/stock.html）和每天收盤後的 GitHub 排程（tools/stock_data.cjs）共用同一份規則，兩邊算出來的錢一定一樣。
   - 成交規則：09:00 前下單 → 當天開盤價；09:00～13:30 下單 → 當天收盤價；13:30 以後或假日 → 下一個交易日開盤價。
   - 手續費：成交價金 × 0.1425%，元以下捨去；整股最低 20 元、零股最低 1 元。
   - 證交稅（只有賣出才收）：股票 0.3%、一般 ETF 0.1%、債券 ETF 停徵；元以下捨去。 */
(function (root) {
  'use strict';
  const START = 1000000;
  const FEE_PPM = 1425;            /* 0.1425% = 百萬分之 1425 */
  const OPEN = 9 * 60, CLOSE = 13 * 60 + 30;
  const H8 = 8 * 3600e3;
  const WD = ['日', '一', '二', '三', '四', '五', '六'];

  const pad = n => String(n).padStart(2, '0');
  /* 台灣時間的日期（YYYY-MM-DD）、從午夜算起的分鐘數、星期 */
  function tp(ms) {
    const d = new Date(ms + H8);
    return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, min: d.getUTCHours() * 60 + d.getUTCMinutes(), wd: d.getUTCDay() };
  }
  const wdOf = date => new Date(date + 'T12:00:00Z').getUTCDay();
  const md = date => `${+date.slice(5, 7)}/${+date.slice(8, 10)}`;
  const mdw = date => `${md(date)}（${WD[wdOf(date)]}）`;

  /* ---------- 商品種類與稅率 ---------- */
  const tradable = code => /^\d{4}$/.test(code) || /^00\d{2,4}[A-Z]?$/.test(code);
  function kind(code) {
    if (/^00\d+B$/.test(code)) return 'bond';
    if (/^00\d+D$/.test(code)) return 'abond';
    if (/^00/.test(code)) return 'etf';
    return 'stock';
  }
  /* 回傳千分之幾 */
  function taxPermille(code, date) {
    const k = kind(code);
    if (k === 'stock') return 3;
    if (k === 'bond') return 0;
    if (k === 'abond') return (date || '') >= '2027-01-01' ? 0 : 1;
    return 1;
  }
  const taxLabel = (code, date) => {
    const k = kind(code), p = taxPermille(code, date);
    if (k === 'stock') return '股票 0.3%';
    if (p === 0) return '債券 ETF 目前停徵';
    return 'ETF 0.1%';
  };

  /* ---------- 金額計算（全部用整數算，避免小數誤差） ---------- */
  const amountOf = (price, shares) => Math.round(Math.round(price * 100) * shares / 100);
  function fee(amount, shares) {
    const raw = amount * FEE_PPM / 1e6, floor = Math.floor(amount * FEE_PPM / 1e6), min = shares >= 1000 ? 20 : 1;
    return { raw, floor, min, fee: Math.max(floor, min), usedMin: floor < min };
  }
  function tax(amount, code, date) {
    const p = taxPermille(code, date);
    return { permille: p, raw: amount * p / 1000, tax: Math.floor(amount * p / 1000) };
  }
  function buy(price, shares) {
    const amount = amountOf(price, shares), f = fee(amount, shares);
    return { side: 'b', price, shares, amount, fee: f.fee, feeInfo: f, tax: 0, total: amount + f.fee };
  }
  function sell(price, shares, code, date) {
    const amount = amountOf(price, shares), f = fee(amount, shares), t = tax(amount, code, date);
    return { side: 's', price, shares, amount, fee: f.fee, feeInfo: f, tax: t.tax, taxInfo: t, total: amount - f.fee - t.tax };
  }
  /* 買進先預留：收盤價最多比前一天漲 10%，用漲停價算才保證夠付 */
  function reserve(prevClose, shares) {
    const top = Math.round(prevClose * 1.1 * 100) / 100;
    return buy(top, shares).total;
  }

  /* ---------- 成交時機 ---------- */
  /* 這張單會在 tradeDate 用開盤價（o）、收盤價（c）成交，還是還輪不到（null） */
  function whenFill(orderMs, tradeDate) {
    const p = tp(orderMs);
    if (p.date < tradeDate) return 'o';
    if (p.date > tradeDate) return null;
    if (p.min < OPEN) return 'o';
    if (p.min < CLOSE) return 'c';
    return null;
  }
  /* 給畫面用：現在下單大概會用什麼價格成交（假日以星期判斷，國定假日不知道） */
  function timing(nowMs) {
    const p = tp(nowMs), weekend = p.wd === 0 || p.wd === 6;
    if (!weekend && p.min < OPEN) return { k: 'o', phase: 'pre', text: '今天的開盤價', phaseText: '還沒開盤' };
    if (!weekend && p.min < CLOSE) return { k: 'c', phase: 'open', text: '今天的收盤價', phaseText: '盤中' };
    return { k: 'o', phase: weekend ? 'weekend' : 'after', text: '下一個交易日的開盤價', phaseText: weekend ? '假日休市' : '已經收盤' };
  }

  /* T+2 交割日：用已知交易日往後數兩天，資料不夠就跳過週末推算 */
  function settleDay(date, known) {
    const list = (known || []).filter(d => d > date).sort();
    if (list.length >= 2) return list[1];
    let d = new Date(date + 'T12:00:00Z'), n = 0;
    while (n < 2) { d = new Date(d.getTime() + 864e5); const w = d.getUTCDay(); if (w && w !== 6) n++; }
    return d.toISOString().slice(0, 10);
  }

  /* ---------- 結算 ---------- */
  const clone = o => JSON.parse(JSON.stringify(o || {}));
  /* acct: { cash, hold:{代號:{q,cost}}, ord:{id:{c,s,q,t,st}} }；px: {代號:[開盤,收盤]}
     opt.only = 'o'：只撮合「用開盤價成交」的單（開盤階段）；opt.wait = true：沒有價格的單先留著，不判失敗 */
  function settle(acct, date, px, opt) {
    opt = opt || {};
    const a = clone(acct);
    a.cash = +a.cash || 0; a.hold = a.hold || {}; a.ord = a.ord || {};
    const ids = Object.keys(a.ord).filter(id => a.ord[id] && a.ord[id].st === 'p').sort((x, y) => (a.ord[x].t - a.ord[y].t) || (x < y ? -1 : 1));
    const changed = [];
    for (const id of ids) {
      const o = a.ord[id], k = whenFill(+o.t, date);
      if (!k || (opt.only && k !== opt.only)) continue;
      const row = px[o.c], price = row ? +(k === 'o' ? row[0] : row[1]) : 0;
      if (opt.wait && !(price > 0)) continue;
      const q = Math.floor(+o.q);
      let r;
      if (!(price > 0)) r = { st: 'r', d: date, why: '這天沒有成交價（可能暫停交易）' };
      else if (!(q >= 1)) r = { st: 'r', d: date, why: '股數不對' };
      else if (o.s === 'b') {
        const b = buy(price, q);
        if (a.cash < b.total) r = { st: 'r', d: date, why: '交割帳戶的錢不夠' };
        else {
          a.cash -= b.total;
          const h = a.hold[o.c] || { q: 0, cost: 0 };
          h.q += q; h.cost += b.total; a.hold[o.c] = h;
          r = { st: 'f', d: date, k, p: price, amt: b.amount, fee: b.fee, tax: 0, tot: b.total };
        }
      } else {
        const h = a.hold[o.c];
        if (!h || h.q < q) r = { st: 'r', d: date, why: '庫存股數不夠' };
        else {
          const s = sell(price, q, o.c, date), part = Math.round(h.cost * q / h.q);
          h.q -= q; h.cost -= part;
          if (h.q <= 0) delete a.hold[o.c];
          a.cash += s.total;
          r = { st: 'f', d: date, k, p: price, amt: s.amount, fee: s.fee, tax: s.tax, tot: s.total, cost: part, pl: s.total - part };
        }
      }
      Object.assign(o, r);
      changed.push(id);
    }
    return { acct: a, changed };
  }

  function value(acct, close) {
    let v = +acct.cash || 0;
    for (const [c, h] of Object.entries(acct.hold || {})) v += Math.round((+close[c] || 0) * h.q);
    return v;
  }
  /* 還沒成交的買單先預留的錢 */
  function reserved(acct, prevClose) {
    let s = 0;
    for (const o of Object.values(acct.ord || {})) if (o && o.st === 'p' && o.s === 'b') s += +o.rs || reserve(+prevClose[o.c] || 0, +o.q);
    return s;
  }
  function pendingSell(acct, code) {
    let s = 0;
    for (const o of Object.values(acct.ord || {})) if (o && o.st === 'p' && o.s === 's' && o.c === code) s += +o.q;
    return s;
  }

  /* ---------- 技術指標 ---------- */
  function sma(arr, n) {
    const out = new Array(arr.length).fill(null);
    let s = 0;
    for (let i = 0; i < arr.length; i++) {
      s += arr[i];
      if (i >= n) s -= arr[i - n];
      if (i >= n - 1) out[i] = s / n;
    }
    return out;
  }
  function kd(h, l, c, n) {
    n = n || 9;
    const K = [], D = [];
    let k = 50, d = 50;
    for (let i = 0; i < c.length; i++) {
      const a = Math.max(0, i - n + 1);
      let hi = -Infinity, lo = Infinity;
      for (let j = a; j <= i; j++) { if (h[j] > hi) hi = h[j]; if (l[j] < lo) lo = l[j]; }
      const rsv = hi > lo ? (c[i] - lo) / (hi - lo) * 100 : 50;
      k = k * 2 / 3 + rsv / 3; d = d * 2 / 3 + k / 3;
      K.push(k); D.push(d);
    }
    return { K, D };
  }

  /* ---------- 登入贈禮 ---------- */
  /* 期限前登入的雲端帳戶各領一次。金額、期限、領取標記的位置要和 firebase/stock_gift.database.rules.json 一致（真正把關的是資料庫規則） */
  const GIFT = { id: 'christmas2026Late', title: '遲來的聖誕禮物🎁', amount: 50000, until: Date.parse('2027-01-01T00:00:00+08:00') };
  const giftOf = acct => (acct && acct.gifts && acct.gifts[GIFT.id]) || null;
  /* 贈禮是本金，不是投資賺的（Jutor 2026-12-29 定案，以實際進場的金額算報酬率）：
     損益 = 總資產 − 開戶資金 − 已領贈禮；報酬率 = 損益 ÷（開戶資金 ＋ 已領贈禮）。
     net（也就是每日歷史 hist 存的數字）= 總資產 − 已領贈禮。 */
  const giftAmt = acct => +(giftOf(acct) || {}).amount || 0;
  const netValue = (acct, close) => value(acct, close) - giftAmt(acct);
  const profit = net => net - START;
  const principal = acct => START + giftAmt(acct);
  const returnOf = (net, acct) => profit(net) / principal(acct);
  const giftDue = (acct, nowMs) => !!acct && !giftOf(acct) && nowMs < GIFT.until;

  /* ---------- 帳號 ---------- */
  const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  function makeCode(rand) {
    rand = rand || Math.random;
    let s = '';
    for (let i = 0; i < 8; i++) s += ABC[Math.floor(rand() * ABC.length)];
    return `JT-${s.slice(0, 4)}-${s.slice(4)}`;
  }
  function normCode(x) {
    const s = String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^JT/, '');
    if (s.length !== 8) return '';
    for (const ch of s) if (!ABC.includes(ch)) return '';
    return `JT-${s.slice(0, 4)}-${s.slice(4)}`;
  }
  /* 開戶時擋掉的字眼（不分大小寫）：嘲笑、髒話、性別或外表的取笑 */
  const BAD_WORDS = ['gay', 'fuck', 'shit', 'bitch', 'dick', 'porn', 'sex', '同性戀', '娘炮', '娘娘腔', '人妖', '智障', '白癡', '白痴', '低能', '腦殘', '弱智', '廢物', '垃圾', '去死', '幹你', '幹妳', '操你', '靠北', '靠杯', '雞掰', '機掰', '雞巴', '屌', '婊', '賤', '妓', '色狼', '變態', '肥豬', '醜八怪'];
  function badWord(n) {
    const t = String(n || '').toLowerCase().replace(/[\s_]/g, '');
    return BAD_WORDS.find(w => t.includes(w)) || '';
  }
  function nickOk(n) {
    n = String(n || '').trim();
    return n.length >= 1 && n.length <= 10 && /^[\p{L}\p{N}_]+$/u.test(n);
  }

  const SC = { START, FEE_PPM, OPEN, CLOSE, WD, tp, md, mdw, wdOf, tradable, kind, taxPermille, taxLabel, amountOf, fee, tax, buy, sell, reserve, whenFill, timing, settleDay, settle, value, reserved, pendingSell, sma, kd, makeCode, normCode, nickOk, badWord, BAD_WORDS, GIFT, giftOf, giftAmt, giftDue, netValue, profit, principal, returnOf };
  if (typeof module === 'object' && module.exports) module.exports = SC;
  else root.StockCore = SC;
})(typeof window !== 'undefined' ? window : globalThis);
