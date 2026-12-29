/* 鳩特立直麻將：排牌工具。測試模式（riichi_demo.js）與新手教學（riichi_tutorial.js）用它擺出指定的牌局；
   擺好之後全部走 riichi_core.js 的正式規則，沒有任何特例。純函式，不碰畫面。 */
(function (root) {
  'use strict';
  const C = typeof module === 'object' && module.exports ? require('./riichi_core.js') : root.RiichiCore;
  const PLAIN = { m: 0, p: 0, s: 0 };
  /** 'm123z11' → ['m1','m2','m3','z1','z1'] */
  const tilesOf = (str) => (str.match(/[mpsz]\d+/g) || []).flatMap((x) => [...x.slice(1)].map((k) => x[0] + k));
  /** 排好配牌與牌山，開一局。參數比 wall() 多：length 一場多長、at 從第幾局開始 */
  const deal = ({ length = 'east', at, ...o }) => C.newGame({ rules: { aka: o.aka || PLAIN, length }, walls: [wall(o)], dealer: o.dealer || 0, at });
  /** 排出一局的 136 張。
      h：四家的 13 張（座位 0 是玩家；不足的隨便補）、d：接下來依序摸的牌（null＝隨便）、rin：嶺上牌、dora／ura：寶牌與裏寶牌指示牌、
      tail：排在最後面、盡量不會摸到的牌、avoid：不要出現在前 60 張摸牌裡的牌、rnd：補牌的亂數（省略＝固定順序） */
  function wall({ h = [], d = [], rin = [], dora = ['s1'], ura = [], dealer = 0, aka = PLAIN, avoid = [], rnd }) {
    const left = C.fullTiles(aka), w = Array(136).fill(null);
    const put = (i, q) => { const k = left.indexOf(q); if (k < 0) throw new Error('牌不夠 ' + q); left.splice(k, 1); w[i] = q; };
    const hs = [0, 1, 2, 3].map((i) => tilesOf(h[i] || '')); let pos = 0;
    for (const k of [4, 4, 4, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < k; j++, pos++) { const q = hs[(dealer + i) % 4].shift(); if (q) put(pos, q); }
    d.forEach((q, i) => { if (q) put(52 + i, q); }); rin.forEach((q, i) => put(122 + i, q)); dora.forEach((q, i) => put(126 + i, q)); ura.forEach((q, i) => put(131 + i, q));
    if (rnd) for (let i = left.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [left[i], left[j]] = [left[j], left[i]]; }
    if (avoid.length) left.sort((a, b) => avoid.includes(C.norm(b)) - avoid.includes(C.norm(a)));          /* 補牌從尾端拿，所以要避開的放最前面 */
    for (let i = 0; i < 136; i++) if (!w[i]) w[i] = left.pop();
    return w;
  }
  const step = (s, a) => { const r = C.apply(s, a); if (!r.ok) throw new Error(r.code + ' ' + JSON.stringify(a)); return r.s; };
  /** 剛摸的那張（沒有就最後一張可以打的） */
  const last = (s) => { const o = C.optionsOf(s, s.turn); return o.discard[o.discard.length - 1]; };
  /** 有人可以回應時，全部都過 */
  const passAll = (s) => { while (s.phase === 'call') s = step(s, { seat: C.waiting(s)[0], t: 'pass' }); return s; };
  /** 輪到的人打一張（預設打剛摸的），其他人都不鳴牌也不和 */
  const cut = (s, p, riichi) => passAll(step(s, { seat: s.turn, t: 'discard', p: p || last(s), ...(riichi ? { riichi: true } : {}) }));
  /** 大家只打剛摸的牌，打到這一局剩 n 張為止 */
  const until = (s, n) => { while (s.phase === 'act' && C.live(s) > n) s = cut(s); return s; };
  const api = { PLAIN, tilesOf, wall, deal, step, last, cut, passAll, until };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RiichiStage = api;
})(typeof self !== 'undefined' ? self : globalThis);
