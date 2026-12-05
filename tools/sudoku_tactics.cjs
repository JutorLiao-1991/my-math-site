/* 產生鳩特數獨「戰術教學」關卡：node tools/sudoku_tactics.cjs
 * 從題庫的解題過程中，找出「下一步剛好要用某個技巧」的局面，每種技巧挑 3 題（來自不同題目）。
 * 每題附上當時的完整筆記（候選數）、要刪的候選數，以及刪完之後馬上能確定的那一格。
 * 輸出 games/sudoku_tactics.js。
 */
'use strict';
const fs = require('fs'), path = require('path');
const S = require('../games/sudoku_engine.js');
const { SUDOKU_BANK: BANK } = require('../games/sudoku_bank.js');
const PER = 3;
const TECHS = ['pointing', 'claiming', 'nakedPair', 'hiddenPair', 'nakedTriple', 'hiddenTriple', 'xWing', 'swordfish', 'xyWing',
  'skyscraper', 'kite', 'xyzWing', 'uniqueRect', 'wWing', 'xChain', 'xyChain', 'aic'];
const found = Object.fromEntries(TECHS.map(t => [t, []]));
const enc = g => S.format(g).replace(/\./g, '0');

/* 越適合教學分數越高：刪完馬上能填一格、刪的數量不多、推理鏈不要太長 */
function score(step, follow) {
  let s = 0;
  if (follow) s += 100;
  s -= Math.abs(step.elims.length - 2) * 3;
  if (step.chain) s -= step.chain.length * 6;
  if (step.refs.length > 9) s -= 20;
  return s;
}
let n = 0;
for (const lv of [3, 4, 5]) for (const p of BANK[lv]) {
  n++;
  const g = S.parse(p), cand = S.candidates(g);
  const usedHere = new Set();
  while (g.includes(0)) {
    const s = S.nextStep(g, cand); if (!s) break;
    if (!s.place && found[s.tech] && !usedHere.has(s.tech) && !(s.chain && s.chain.length > 8)) {
      const g2 = g.slice(), c2 = cand.slice(); S.applyStep(g2, c2, s);
      const f = S.nextStep(g2, c2);
      const elimCells = new Set(s.elims.map(x => x.i));
      const related = f && f.place && (elimCells.has(f.place.i) || S.UNITS[f.unit].some(i => elimCells.has(i)));
      const follow = related ? { target: f.place, unit: f.unit, refs: f.refs, tech: f.tech, name: f.name, text: f.text } : null;
      usedHere.add(s.tech);
      found[s.tech].push({ score: score(s, follow), lv, grid: enc(g), notes: g.map((v, i) => (v ? 0 : cand[i])),
        step: { tech: s.tech, name: s.name, refs: s.refs, cells: s.cells, elims: s.elims, text: s.text, chain: s.chain || null }, follow });
    }
    S.applyStep(g, cand, s);
  }
}
const TACTICS = {};
for (const t of TECHS) {
  const list = found[t].sort((a, b) => b.score - a.score).slice(0, PER);
  if (list.length < PER) throw new Error(`技巧 ${t} 只找到 ${list.length} 題`);
  TACTICS[t] = list.map(({ score, ...x }) => x);
  console.error(`${t}：候選 ${found[t].length} 題，挑出分數 ${list.map(x => x.score).join('、')}`);
}
const out = `/* 鳩特數獨・戰術教學關卡（由 tools/sudoku_tactics.cjs 從題庫產生，請勿手動修改）
 * 每種技巧 3 題：grid 盤面、notes 當下的完整筆記（位元 1～9）、step 要教的那一步、follow 刪完之後能確定的格子。
 */
(function (root) {
  const SUDOKU_TACTICS = ${JSON.stringify(TACTICS)};
  if (typeof module !== 'undefined' && module.exports) module.exports = { SUDOKU_TACTICS };
  else root.SUDOKU_TACTICS = SUDOKU_TACTICS;
})(typeof window !== 'undefined' ? window : globalThis);
`;
fs.writeFileSync(path.join(__dirname, '..', 'games', 'sudoku_tactics.js'), out);
console.error(`掃過 ${n} 題，輸出 ${Object.keys(TACTICS).length} 種技巧`);
