/* 鳩特遊戲排行榜「戰功牌匾」設定：每款遊戲一段，所有計分數字都集中在這一支，改這裡就好（元件在 leaderboard.js）。
   新增遊戲：在 GAMES 加一段，頁面引入 leaderboard_config.js、leaderboard.js，Firebase 規則 bg_rank 的 $game 清單加上代號。

   2027 年 1 月起（WEIGHTED_FROM）：
     積分＝每一局的「原始分 × 對手難度權重」，每人只取這一季最高的 20 局（BEST）加總。權重在 rank_weight.js。
     原始分用 raw：每個難度都一樣，強弱只由權重決定，不會重複加成；數字沿用原本「青年鳩特」那一列。
   2026 年 12 月是舊制：用 points，每一局直接加總，已封存，不換算。

   points、raw 的寫法相同（一局）：
     win[等級]            贏的分數；要看對手人數時寫成陣列 win[等級][對手數 - 1]
     draw[等級]           和棋的分數
     loss[等級]           輸的分數
     places[對手數 - 1]    多人遊戲沒拿第一時的分數，依序是第 2 名、第 3 名…（有 places 就不看 loss）
     bonus {per, cap}     贏的時候的附加分：每 per 個加 1 分，最多加 cap 分（個數是紀錄裡的 x，各款意義見下）
     seasonCap {l, d}     同一個名字每季靠「敗場 l」「和棋 d」最多能累計幾分，超過的不再加；沒寫就不限
     noAssist             true：用過悔棋或提示的對局不計分（與象棋、西洋棋、將棋、五子棋的電腦榜一致）
   調整分數時，單局最高分不要超過 Firebase 規則裡的上限 500。
   raw 的 seasonCap 算的是加權後的分數。 */
(function (root) {
  'use strict';
  const L5 = ['嬰兒鳩特', '幼年鳩特', '青年鳩特', '成年鳩特', '大師鳩特'], WDL = { w: '勝', d: '和', l: '敗' }, same = v => L5.map(() => v);

  const GAMES = {
    /* 黑白棋：x＝雙方子數差 */
    rv: {
      name: '鳩特黑白棋', levels: L5,
      points: { win: [10, 20, 40, 80, 160], draw: [5, 10, 20, 40, 80], loss: [1, 1, 1, 1, 1], bonus: { per: 10, cap: 5, label: '子差' }, seasonCap: { l: 20 }, noAssist: true },
      raw: { win: same(40), draw: same(20), loss: same(1), bonus: { per: 10, cap: 5, label: '子差' }, seasonCap: { l: 20 }, noAssist: true },
      result: r => r.r === 'd' ? '和' : `${WDL[r.r]} ${r.x} 子`,
      theme: { // 綠絨、金邊
        bg: 'radial-gradient(circle at 1.5px 1.5px,#ffffff12 0 .8px,#0000 1.2px) 0 0/5px 5px,linear-gradient(180deg,#2c8a66,#17573f)', ink: '#fbf4df', accent: '#ffdf94', nail: 'radial-gradient(circle at 35% 30%,#fff6d6,#d8b566 45%,#7d5a1c)',
        frame: 'inset 0 0 0 2px #e2bf6c,inset 0 0 0 4px #0b3325,inset 0 0 0 5px #d8b56688,0 3px 0 #7d5a1c,0 7px 14px #0008',
        sheet: 'linear-gradient(180deg,#1f5a4b,#0f372d)', text: '#eaf7ef', soft: '#a9d1c0', line: '#d8b566', row: '#061f1899', on: 'linear-gradient(180deg,#f3d791,#d2a147)', onInk: '#2a1c06'
      }
    },
    /* 西瓜棋：x＝終局時自己剩幾子。和棋可以靠來回走湊出來，所以和棋分數很低、也有每季上限 */
    wm: {
      name: '鳩特西瓜棋', levels: L5,
      points: { win: [10, 20, 40, 80, 160], draw: [1, 2, 3, 4, 5], loss: [1, 1, 1, 1, 1], bonus: { per: 1, cap: 5, label: '剩子' }, seasonCap: { l: 20, d: 20 }, noAssist: true },
      raw: { win: same(40), draw: same(3), loss: same(1), bonus: { per: 1, cap: 5, label: '剩子' }, seasonCap: { l: 20, d: 20 }, noAssist: true },
      result: r => r.r === 'w' ? `勝・剩 ${r.x} 子` : WDL[r.r],
      theme: { // 野餐布、瓜皮綠邊
        bg: 'linear-gradient(#fffdf4e0,#fffdf4e0) center/calc(100% - 44px) 100% no-repeat,repeating-linear-gradient(90deg,#d63a4866 0 11px,#0000 11px 22px),repeating-linear-gradient(0deg,#d63a4866 0 11px,#0000 11px 22px) #fffaf0', ink: '#22482b', accent: '#b3263a', nail: 'radial-gradient(circle at 35% 30%,#bfe08f,#3f9147 50%,#1b5127)',
        frame: 'inset 0 0 0 3px #2c6a35,inset 0 0 0 5px #dcecb0,0 3px 0 #1b5127,0 6px 12px #2a4a1f55',
        sheet: 'linear-gradient(180deg,#fffef6,#fdf3df)', text: '#22482b', soft: '#4d6a49', line: '#2c6a35', row: '#e6f0cc', on: 'linear-gradient(180deg,#3f9147,#2c6a35)', onInk: '#fffef0'
      }
    },
    /* 十字戲：對一到三位電腦，x＝名次 */
    ld: {
      name: '鳩特十字戲', levels: ['嬰兒鳩特', '青年鳩特', '大師鳩特'],
      points: { win: [[10, 20, 30], [20, 40, 60], [40, 80, 120]], places: [[1], [3, 1], [4, 2, 1]], seasonCap: { l: 20 } },
      raw: { win: [[20, 40, 60], [20, 40, 60], [20, 40, 60]], places: [[1], [3, 1], [4, 2, 1]], seasonCap: { l: 20 } },
      foe: r => `${r.o} 位${GAMES.ld.levels[r.l]}`, result: r => `${r.o + 1} 人第 ${r.x} 名`,
      theme: { // 藍格紋、金邊
        bg: 'repeating-linear-gradient(45deg,#ffffff14 0 1.5px,#0000 1.5px 12px),repeating-linear-gradient(-45deg,#ffffff14 0 1.5px,#0000 1.5px 12px),linear-gradient(180deg,#3a55bd,#22348a)', ink: '#fff8e6', accent: '#ffe39c', nail: 'radial-gradient(circle at 35% 30%,#fff6d6,#ffd76b 45%,#8a5f12)',
        frame: 'inset 0 0 0 2.5px #e8bb4f,inset 0 0 0 4.5px #16235f,0 3px 0 #96691a,0 7px 14px #0007',
        sheet: 'linear-gradient(180deg,#fffaf0,#f6e8c8)', text: '#26315f', soft: '#58618c', line: '#c08f2c', row: '#eadfc3', on: 'linear-gradient(180deg,#4a66cf,#26388a)', onInk: '#fff8e6'
      }
    }
  };
  for (const id in GAMES) GAMES[id].id = id;
  const api = { FIRST: '2026-12', WEIGHTED_FROM: '2027-01', BEST: 20, GAMES }; // FIRST：第一季，名人堂從這一季開始列
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JutorLeaderboardConfig = api;
})(typeof self !== 'undefined' ? self : this);
