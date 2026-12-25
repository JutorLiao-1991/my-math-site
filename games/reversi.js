/* 鳩特黑白棋：頁面設定、棋盤與翻子演出；流程在 board_duel.js，規則在 reversi_engine.js。 */
(function () {
  'use strict';
  const E = window.ReversiEngine, all = f => Array.from({ length: 64 }, (_, i) => f((i & 7) * 100, (i >> 3) * 100)).join('');
  /* 棋盤：一格一個淺淺的凹槽，左緣數字、下緣字母就是棋譜座標 */
  const art = document.getElementById('boardArt'); art.setAttribute('viewBox', '0 0 800 800');
  art.innerHTML = `<defs><linearGradient id="felt" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="800" y2="800"><stop offset="0" stop-color="#36a57c"/><stop offset=".5" stop-color="#238863"/><stop offset="1" stop-color="#16694b"/></linearGradient>
      <linearGradient id="well" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#04261a" stop-opacity=".75"/><stop offset=".45" stop-color="#04261a" stop-opacity="0"/><stop offset="1" stop-color="#a9f0cf" stop-opacity=".34"/></linearGradient></defs>
    <rect width="800" height="800" fill="#0a3827"/><g fill="url(#felt)">${all((x, y) => `<rect x="${x + 3}" y="${y + 3}" width="94" height="94" rx="11"/>`)}</g>
    <g fill="none" stroke="url(#well)" stroke-width="4">${all((x, y) => `<rect x="${x + 5}" y="${y + 5}" width="90" height="90" rx="9"/>`)}</g>
    <g fill="#d8b566"><circle cx="200" cy="200" r="7"/><circle cx="600" cy="200" r="7"/><circle cx="200" cy="600" r="7"/><circle cx="600" cy="600" r="7"/></g>
    <g fill="#c9f0dc" fill-opacity=".72" font-size="23" font-weight="700">${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<text x="10" y="${i * 100 + 27}">${i + 1}</text><text x="${i * 100 + 91}" y="791" text-anchor="end">${'abcdefgh'[i]}</text>`).join('')}</g>`;
  /* 棋子：一面黑一面白，底緣看得到另一面的顏色 */
  const piece = v => `<span class="disc"><span class="stone ${v > 0 ? 'black' : 'white'}"><i></i><i></i></span></span>`;
  window.BoardDuel({
    key: 'rv', title: '鳩特黑白棋', engine: E, worker: 'reversi_engine.js', sound: 'reversi', oneTap: true, sub: '一子落定・黑白翻轉',
    /* 主選單：棋盤正中央的四枚開局棋子，每一枚就是一個入口 */
    cover: '<h2 id="modalTitle">鳩特黑白棋</h2><p>夾住就翻面，最後子多的一方獲勝</p>',
    rank: i => `<span class="mini-row">${[0, 1, 2, 3, 4].map(k => `<i class="${k <= i ? 'black' : 'white'}"></i>`).join('')}</span>`,
    levelInfo: ['隨意下，適合第一次玩。', '每次都挑能翻最多子的地方，不看後果。', '會往前看兩步，開始懂得搶角。', '往前推算四步，最後幾手會算到底。', '限時深入推算，殘局算到最後一子。每步約 2 秒。'],
    rules: `<ol class="rules"><li>8×8 棋盤，中央先交叉放好黑白各兩子，<b>黑方先下</b>。</li>
      <li>下子必須在橫、直、斜任一方向<b>夾住</b>對方至少一子；所有被夾住的棋子都翻成自己的顏色。</li>
      <li>有地方可下就不能放棄；<b>完全沒有合法步時停一手</b>，由對方繼續下。</li>
      <li>雙方都無法再下時終局，<b>棋子多的一方獲勝</b>，一樣多就是和棋。</li></ol>
      <p class="note">操作：點有圓點的格子就能下子，右上「走法」可以開關圓點。悔棋會收回到你上一次落子之前。</p>`,
    margin: c => Math.abs(c.black - c.white), points: Array.from({ length: 64 }, (_, i) => [(i % 8 + .5) * 12.5, ((i >> 3) + .5) * 12.5]),
    pointName: i => E.name(i), score: E.count, piece,
    cheer: ['翻得漂亮，這盤是你的！', '差一點點，記得先搶角落喔。'],
    /* 比分條：黑、白子數佔 64 格的比例，中間是還沒下的格子 */
    balance: (c, left) => { const [a, b] = left > 0 ? ['black', 'white'] : ['white', 'black']; return `<div class="race"><i class="${a}" style="width:${c[a] / .64}%"></i><i class="${b}" style="width:${c[b] / .64}%"></i></div>`; },
    /* 結算圖：把棋盤上的子重新排好，黑的從頭排、白的從尾排，一眼看出差多少 */
    tally: (p, c) => `<div class="count64" aria-hidden="true">${Array.from({ length: 64 }, (_, i) => `<i class="${i < c.black ? 'black' : i >= 64 - c.white ? 'white' : ''}" style="--i:${i < c.black ? i : i >= 64 - c.white ? 63 - i : 0}"></i>`).join('')}</div>`,
    note: p => p.passed ? `${p.side > 0 ? '白' : '黑'}方沒有地方可下，停一手，由${p.side > 0 ? '黑' : '白'}方繼續。` : `有 ${E.legal(p).length} 個地方可下。`,
    tag: p => p.passed ? '<span class="check-tag">對方停</span>' : '',
    after({ S, before, after, m, side, el }) {
      const x = m & 7, y = m >> 3, far = s => Math.max(Math.abs((s & 7) - x), Math.abs((s >> 3) - y)), list = E.flips(before.b, m, side).sort((a, b) => far(a) - far(b));
      const gap = window.BoardGameAudio.flipGap(list.length) * 1000, corner = [0, 7, 56, 63].includes(m);
      S.sfx('place', { side, corner }); setTimeout(() => S.sfx('flip', { n: list.length, side }), 110);
      if (!S.RM) {
        el[m].querySelector('.disc').classList.add('drop'); if (corner) el[m].querySelector('.disc').classList.add('corner');
        /* 由近到遠一子一子翻，翻轉軸垂直於夾住的方向；間隔與聲音相同 */
        list.forEach((s, i) => { const d = el[s].querySelector('.stone'); d.style.cssText = `--ax:${-Math.sign((s >> 3) - y)};--ay:${Math.sign((s & 7) - x)};--d:${Math.round(110 + i * gap)}ms`; d.classList.add('flip'); });
      }
      const ms = 110 + list.length * gap + 400;
      if (after.passed) setTimeout(() => { S.sfx('pass'); S.banner('停一手'); S.toast(`${side > 0 ? '白' : '黑'}方無處可下，停一手`); }, S.RM ? 0 : ms);
      return after.passed ? ms + 700 : ms;
    }
  });
})();
