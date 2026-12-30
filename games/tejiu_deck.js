/* 節慶企劃「特鳩模式」共用的抽卡核心（純函式，拉密與十字戲共用；瀏覽器與 Node 測試共用同一份）。
   各款自己的卡片效果在 rummikub_tejiu.js、ludo_tejiu.js；卡牌畫面在 tejiu_cards.js。
   牌局的特鳩狀態 tj 至少有：rs 亂數狀態（同一份資料重算結果相同）、fo 測試用的指定抽卡清單。 */
(function (root) {
  'use strict';
  const EVERY = 3, HAND = 3, NEVER = -99;                  /* 每 3 個自己的回合抽一次、手上最多 3 張、「還沒被指定過」 */
  function rnd(tj) {                                       /* mulberry32 的一步，狀態存在 tj.rs */
    let a = tj.rs | 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    tj.rs = a >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const rint = (tj, n) => Math.min(n - 1, Math.floor(rnd(tj) * n));
  /** 第 turns 個自己的回合該不該抽卡；手上已滿就不抽，也不補抽 */
  const due = (turns, cards) => turns % EVERY === 0 && cards.length < HAND;
  /** 抽兩張不同的卡；weight(卡) 是抽到的權重，不給就是機率相同 */
  function two(tj, ids, weight = () => 1) {
    const bag = ids.slice(), out = [];
    while (out.length < 2) {
      let f = -1;
      if (tj.fo.length) f = bag.indexOf(tj.fo.shift());
      else { let x = rnd(tj) * bag.reduce((n, c) => n + weight(c), 0); f = bag.findIndex((c) => (x -= weight(c)) < 0); if (f < 0) f = bag.length - 1; }
      if (f >= 0) out.push(bag.splice(f, 1)[0]);
    }
    return out;
  }
  const api = { EVERY, HAND, NEVER, rnd, rint, due, two };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.TejiuDeck = api;
})(typeof window !== 'undefined' ? window : globalThis);
