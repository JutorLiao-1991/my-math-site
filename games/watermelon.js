/* 鳩特西瓜棋：頁面設定與棋盤；流程在 board_duel.js，規則在 watermelon_engine.js。 */
(function () {
  'use strict';
  const E = window.WatermelonEngine, { c, R, r, a } = E.GEO;
  /* 棋盤線：大圓、小圓、兩條直徑、四段向內的圓弧 */
  let d = `M${c - R} ${c}H${c + R}M${c} ${c - R}V${c + R}`;
  for (let k = 0; k < 4; k++) { const [p, q] = [E.POS[7 + k * 4], E.POS[8 + k * 4]].map(v => v.map(n => n.toFixed(1)).join(' ')); d += `M${p}A${a} ${a} 0 0 0 ${q}`; }
  document.getElementById('boardArt').innerHTML = `<defs><radialGradient id="flesh"><stop offset="0" stop-color="#f3b08e"/><stop offset=".72" stop-color="#e58d72"/><stop offset=".9" stop-color="#e9a184"/><stop offset="1" stop-color="#f1e3b4"/></radialGradient></defs>
    <rect width="1000" height="1000" fill="#e3b872"/><circle cx="${c}" cy="${c}" r="492" fill="#2c6b3a"/><circle cx="${c}" cy="${c}" r="478" fill="none" stroke="#7fae55" stroke-width="10" stroke-dasharray="46 30"/>
    <circle cx="${c}" cy="${c}" r="462" fill="url(#flesh)"/><g fill="none" stroke="#5b2a18" stroke-width="6"><circle cx="${c}" cy="${c}" r="${R}"/><circle cx="${c}" cy="${c}" r="${r}"/><path d="${d}"/></g>
    ${E.POS.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="13" fill="#5b2a18"/>`).join('')}
    <g fill="#5b2a18" font-size="24" font-weight="700" text-anchor="middle">${E.POS.map(([x, y], i) => `<text x="${x > 900 ? x - 27 : x + 27}" y="${y + 36}">${E.LABEL[i]}</text>`).join('')}</g>`;
  window.BoardDuel({
    key: 'wm', title: '鳩特西瓜棋', engine: E, worker: 'watermelon_engine.js', oneTap: false, mark: '瓜', sub: '沿線一步・圍而吃之',
    desc: '沿著西瓜紋路一次走一格，把對方圍到動彈不得就能吃掉。',
    levelInfo: ['隨意走，適合第一次玩。', '只看眼前這一步，有得吃就吃。', '會往前看三步，開始設陷阱。', '往前推算五步，不輕易被圍。', '限時深入推算，很難占到便宜。每步約 2 秒。'],
    rules: `<ol class="rules"><li>棋盤共 21 個棋點，雙方各六子，放在離自己最近的六個點，<b>黑方先走</b>。</li>
      <li>每次把一枚棋子<b>沿線走到相鄰的空點</b>，不能跳、不能疊、不能不走。</li>
      <li>走完後，對方的棋如果被<b>圍死</b>就要拿掉。相連的同色棋算一塊，整塊旁邊都沒有空點才算圍死。</li>
      <li>對方<b>剩兩子以下</b>，你就獲勝。</li>
      <li>同一個局面出現三次，或連續 ${E.QUIET_LIMIT} 步沒有吃子，判為和棋（本站補充，避免下不完）。</li></ol>
      <p class="note">操作：先點自己的棋子，再點亮起的空點。點上的小數字是棋譜用的編號。</p>
      <p class="note">規則依據：<a href="https://zh.wikipedia.org/wiki/%E8%A5%BF%E7%93%9C%E6%A3%8B" target="_blank" rel="noopener">維基百科〈西瓜棋〉</a></p>`,
    points: E.POS.map(([x, y]) => [x / 10, y / 10]), pointName: i => '第 ' + E.LABEL[i] + ' 點',
    score: p => ({ black: E.count(p, 1), white: E.count(p, -1) }),
    note: (p, sel) => sel >= 0 ? '再點亮起的空點，把棋子移過去。' : p.cap && p.cap.length ? `剛才圍死吃掉 ${p.cap.length} 子！` : '點一枚棋子，再沿線走到相鄰的空點。',
    tag: p => p.cap.length ? `<span class="check-tag">吃${p.cap.length}</span>` : '',
    after({ S, after }) {
      S.sfx(after.cap.length ? 'capture' : 'move'); if (!after.cap.length) return;
      S.banner('吃' + after.cap.length + '子'); if (S.RM) return;
      for (const s of after.cap) { const e = document.createElement('i'); e.className = 'ripple'; e.style.left = E.POS[s][0] / 10 + '%'; e.style.top = E.POS[s][1] / 10 + '%'; S.$('effects').appendChild(e); setTimeout(() => e.remove(), 600); }
    }
  });
})();
