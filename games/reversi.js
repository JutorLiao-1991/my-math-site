/* 鳩特黑白棋：頁面設定；流程在 board_duel.js，規則在 reversi_engine.js。 */
(function () {
  'use strict';
  const E = window.ReversiEngine;
  window.BoardDuel({
    key: 'rv', title: '鳩特黑白棋', engine: E, worker: 'reversi_engine.js', oneTap: true, mark: '翻', sub: '一子落定・黑白翻轉',
    desc: '夾住對方的棋子，就能翻成自己的顏色。佔住角落，最後子多的一方獲勝。',
    levelInfo: ['隨意下，適合第一次玩。', '每次都挑能翻最多子的地方，不看後果。', '會往前看兩步，開始懂得搶角。', '往前推算四步，最後幾手會算到底。', '限時深入推算，殘局算到最後一子。每步約 2 秒。'],
    rules: `<ol class="rules"><li>8×8 棋盤，中央先交叉放好黑白各兩子，<b>黑方先下</b>。</li>
      <li>下子必須在橫、直、斜任一方向<b>夾住</b>對方至少一子；所有被夾住的棋子都翻成自己的顏色。</li>
      <li>有地方可下就不能放棄；<b>完全沒有合法步時停一手</b>，由對方繼續下。</li>
      <li>雙方都無法再下時終局，<b>棋子多的一方獲勝</b>，一樣多就是和棋。</li></ol>
      <p class="note">操作：點有綠點的格子就能下子，右上「走法」可以開關綠點。悔棋會收回到你上一次落子之前。</p>`,
    points: Array.from({ length: 64 }, (_, i) => [(i % 8 + .5) * 12.5, ((i >> 3) + .5) * 12.5]),
    pointName: i => E.name(i), score: E.count,
    note: p => p.passed ? `${p.side > 0 ? '白' : '黑'}方沒有地方可下，停一手，由${p.side > 0 ? '黑' : '白'}方繼續。` : `輪到的一方有 ${E.legal(p).length} 個地方可下。`,
    tag: p => p.passed ? '<span class="check-tag">對方停</span>' : '',
    after({ S, before, after, m, side }) {
      const n = E.flips(before.b, m, side).length; S.sfx('move'); if (n) setTimeout(() => S.sfx(n > 5 ? 'capture' : 'slide'), 130);
      if (after.passed) { S.banner('停一手'); S.toast(`${side > 0 ? '白' : '黑'}方無處可下，停一手`); }
    }
  });
})();
