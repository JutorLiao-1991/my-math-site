/* 鳩特西瓜棋：頁面設定、西瓜棋盤與走子演出；流程在 board_duel.js，規則在 watermelon_engine.js。 */
(function () {
  'use strict';
  const E = window.WatermelonEngine, { c, R, r, a } = E.GEO, P = i => E.POS[i], fix = n => n.toFixed(1), polar = (o, rad, t) => [o[0] + rad * Math.cos(t), o[1] + rad * Math.sin(t)];
  /* 兩點之間的瓜紋：同在大圓、小圓或同一段半圓弧上就是弧線，其餘是直線。回傳沿線取樣的點 */
  const RIM = [5, 9, 13, 17].map(i => i + 1), dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), near = (x, y) => Math.abs(x - y) < 1;
  function route(f, t, steps = 10) {
    const p = P(f), q = P(t), o = [c, c]; let mid = null, rad = 0;
    for (const s of RIM) if (f !== s && t !== s && near(dist(P(s), p), a) && near(dist(P(s), q), a)) { mid = P(s); rad = a; }
    if (!mid) for (const x of [R, r]) if (near(dist(o, p), x) && near(dist(o, q), x)) { mid = o; rad = x; }
    if (!mid) return Array.from({ length: steps + 1 }, (_, i) => [p[0] + (q[0] - p[0]) * i / steps, p[1] + (q[1] - p[1]) * i / steps]);
    const t0 = Math.atan2(p[1] - mid[1], p[0] - mid[0]); let d = Math.atan2(q[1] - mid[1], q[0] - mid[0]) - t0; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI;
    return Array.from({ length: steps + 1 }, (_, i) => polar(mid, rad, t0 + d * i / steps));
  }
  const line = pts => 'M' + pts.map(p => p.map(fix).join(' ')).join('L');

  /* ---------- 棋盤：一片西瓜 ---------- */
  let d = `M${c - R} ${c}H${c + R}M${c} ${c - R}V${c + R}`;
  for (let k = 0; k < 4; k++) { const [p, q] = [P(7 + k * 4), P(8 + k * 4)].map(v => v.map(fix).join(' ')); d += `M${p}A${a} ${a} 0 0 0 ${q}`; }
  const lines = `<circle cx="${c}" cy="${c}" r="${R}"/><circle cx="${c}" cy="${c}" r="${r}"/><path d="${d}"/>`;
  /* 瓜皮深色條紋、果肉裡同色系的淡淡籽痕（離棋點遠遠的，不會跟棋子混淆） */
  const stripes = Array.from({ length: 30 }, (_, i) => { const t = i / 30 * 2 * Math.PI, w = .05 + (i % 3) * .014, [p, q, m, n, e] = [[501, -w], [484, -w * .55], [479 + i % 2 * 5, 0], [484, w * .55], [501, w]].map(([d, k]) => polar([c, c], d, t + k).map(fix).join(' ')); return `M${p}Q${q} ${m}Q${n} ${e}Z`; }).join('');
  const pips = []; for (let i = 0; i < 90 && pips.length < 26; i++) { const p = polar([c, c], 60 + (i * 137 % 340), i * 2.4); if (E.POS.every(q => dist(p, q) > 66) && Math.abs(p[0] - c) > 26 && Math.abs(p[1] - c) > 26 && Math.abs(dist(p, [c, c]) - r) > 26 && RIM.every(s => Math.abs(dist(p, P(s)) - a) > 24) && pips.every(q => dist(p, q) > 50)) pips.push(p); }
  const art = document.getElementById('boardArt'); art.setAttribute('viewBox', '0 0 1000 1000');
  art.innerHTML = `<defs><radialGradient id="flesh"><stop offset="0" stop-color="#ff8078"/><stop offset=".5" stop-color="#f4585c"/><stop offset=".86" stop-color="#e8444e"/><stop offset=".94" stop-color="#f58a83"/><stop offset="1" stop-color="#fbd9c0"/></radialGradient>
      <radialGradient id="rind" gradientUnits="userSpaceOnUse" cx="500" cy="500" r="500"><stop offset=".92" stop-color="#e9f3c4"/><stop offset=".947" stop-color="#b9d985"/><stop offset=".956" stop-color="#3f9147"/><stop offset="1" stop-color="#256b33"/></radialGradient></defs>
    <circle cx="${c}" cy="${c}" r="500" fill="url(#rind)"/><path d="${stripes}" fill="#17502a"/><circle cx="${c}" cy="${c}" r="466" fill="url(#flesh)"/>
    <g fill="#c92f3e" fill-opacity=".36">${pips.map(([x, y]) => `<ellipse cx="${fix(x)}" cy="${fix(y)}" rx="6.5" ry="11" transform="rotate(${fix(Math.atan2(y - c, x - c) * 57.3 + 90)} ${fix(x)} ${fix(y)})"/>`).join('')}</g>
    <g fill="none" stroke="#a51f33" stroke-opacity=".55" stroke-width="13" transform="translate(0 3)">${lines}</g><g fill="none" stroke="#fff4dc" stroke-width="7">${lines}</g>
    <g id="paths" fill="none" stroke-linecap="round"></g>
    ${E.POS.map(([x, y]) => `<circle cx="${fix(x)}" cy="${fix(y)}" r="19" fill="#fff4dc"/><circle cx="${fix(x)}" cy="${fix(y)}" r="12" fill="#c8323f"/>`).join('')}
    <g fill="#fff8e8" stroke="#a51f33" stroke-width="5" paint-order="stroke" font-size="25" font-weight="700" text-anchor="middle">${E.POS.map(([x, y], i) => `<text x="${fix(x > 900 ? x - 32 : x + 32)}" y="${fix(y + 40)}">${E.LABEL[i]}</text>`).join('')}</g>`;
  const paths = document.getElementById('paths');
  const piece = v => `<span class="seed ${v > 0 ? 'black' : 'white'}"></span>`;

  window.BoardDuel({
    key: 'wm', title: '鳩特西瓜棋', engine: E, worker: 'watermelon_engine.js', sound: 'watermelon', oneTap: false, sub: '沿線一步・圍住擊飛',
    /* 主選單：一顆西瓜切成四片，每一片就是一個入口；標題掛在野餐的三角旗上 */
    cover: `<h2 id="modalTitle" aria-label="鳩特西瓜棋">${[...'鳩特西瓜棋'].map(x => `<span aria-hidden="true">${x}</span>`).join('')}</h2><p>沿著瓜紋走一步，把對方圍住就擊飛</p>`,
    icon: () => '<i></i><i></i><i></i>', rank: i => `<span class="mini-slice">${'<i></i>'.repeat(i + 1)}</span>`,
    levelInfo: ['隨意走，適合第一次玩。', '只看眼前這一步，能擊飛就擊飛。', '會往前看三步，開始設陷阱。', '往前推算五步，不輕易被圍。', '限時深入推算，很難占到便宜。每步約 2 秒。'],
    rules: `<ol class="rules"><li>棋盤共 21 個棋點，雙方各六子，放在離自己最近的六個點，<b>黑方先走</b>。</li>
      <li>每次把一枚棋子<b>沿線走到相鄰的空點</b>，不能跳、不能疊、不能不走。</li>
      <li>走完後，對方的棋如果被<b>圍死</b>就會被<b>擊飛</b>出場。相連的同色棋算一塊，整塊旁邊都沒有空點才算圍死。</li>
      <li>對方<b>剩兩子以下</b>，你就獲勝。</li>
      <li>同一個局面出現三次，或連續 ${E.QUIET_LIMIT} 步沒有擊飛，判為和棋（本站補充，避免下不完）。</li></ol>
      <p class="note">操作：先點自己的棋子，再點亮起的空點。點上的小數字是棋譜用的編號。</p>
      <p class="note">規則依據：<a href="https://zh.wikipedia.org/wiki/%E8%A5%BF%E7%93%9C%E6%A3%8B" target="_blank" rel="noopener">維基百科〈西瓜棋〉</a></p>`,
    points: E.POS.map(([x, y]) => [x / 10, y / 10]), pointName: i => '第 ' + E.LABEL[i] + ' 點', piece,
    cheer: ['圍得好，這片西瓜歸你！', '被圍住了，下次先留一條退路。'],
    margin: (c, me) => me > 0 ? c.black : c.white, score: p => ({ black: E.count(p, 1), white: E.count(p, -1) }),
    /* 比分條：每方六顆籽，被擊飛的變空殼；剩兩顆就輸，所以剩三顆時標紅提醒 */
    balance: (n, left) => [left, -left].map(v => { const k = v > 0 ? 'black' : 'white'; return `<div class="pips${n[k] <= 3 ? ' few' : ''}">${[0, 1, 2, 3, 4, 5].map(i => `<i class="${i < n[k] ? k : 'gone'}"></i>`).join('')}</div>`; }).join(''),
    tally: (p, n) => `<div class="plates2" aria-hidden="true">${['black', 'white'].map(k => `<span>${[0, 1, 2, 3, 4, 5].map(i => `<i class="seed ${i < n[k] ? k : 'gone'}" style="--i:${i}"></i>`).join('')}</span>`).join('')}</div>`,
    note: (p, sel) => sel >= 0 ? '再點亮起的空點，把棋子移過去。' : p.cap && p.cap.length ? `剛才圍死，擊飛 ${p.cap.length} 子！` : '點一枚棋子，再沿線走到相鄰的空點。',
    tag: p => p.cap.length ? `<span class="check-tag">飛${p.cap.length}</span>` : '',
    paint({ sel, goals }) { paths.innerHTML = sel < 0 ? '' : goals.map(t => { const g = line(route(sel, t)); return `<path d="${g}" stroke="#7a1220" stroke-width="20" stroke-opacity=".5"/><path d="${g}" stroke="#ffe27a" stroke-width="11"/>`; }).join(''); },
    after({ S, after, m, side, el }) {
      const f = E.from(m), t = E.to(m), n = after.cap.length, box = S.$('effects'), W = S.$('board').clientWidth / 1000; S.sfx('move');
      const fling = () => {
        S.sfx('capture', { n }); S.banner('擊飛 ' + n + ' 子', 'hit'); if (S.RM) return;
        after.cap.forEach((s, i) => {
          const g = document.createElement('span'); g.className = 'ghost-seed'; g.style.cssText = `left:${P(s)[0] / 10}%;top:${P(s)[1] / 10}%;--gx:${(P(s)[0] - c) * W * .5}px;--gy:${side > 0 ? -34 : 34}px;--d:${160 + i * 85}ms`; g.innerHTML = piece(-side); box.appendChild(g); setTimeout(() => g.remove(), 1100 + i * 85);
          for (let k = 0; k < 7; k++) { const j = document.createElement('i'), z = k / 7 * 6.28 + s; j.className = 'juice'; j.style.cssText = `left:${P(s)[0] / 10}%;top:${P(s)[1] / 10}%;--gx:${Math.cos(z) * 58 * W * 1.6}px;--gy:${Math.sin(z) * 58 * W * 1.6}px`; box.appendChild(j); setTimeout(() => j.remove(), 700); }
        });
      };
      if (S.RM) { if (n) fling(); return 0; }
      /* 沿著瓜紋滑過去；被圍死的棋先留在原地，走子到位後才擊飛 */
      const seed = el[t].firstElementChild, end = P(t); if (!seed || !seed.animate) { if (n) fling(); return 0; }
      seed.animate(route(f, t).map(([x, y]) => ({ translate: `${(x - end[0]) * W}px ${(y - end[1]) * W}px` })), { duration: 230, easing: 'cubic-bezier(.4,0,.3,1)' });
      if (!n) return 260;
      const wait = after.cap.map(s => { const g = document.createElement('span'); g.className = 'ghost-seed still'; g.style.cssText = `left:${P(s)[0] / 10}%;top:${P(s)[1] / 10}%`; g.innerHTML = piece(-side); box.appendChild(g); return g; });
      setTimeout(() => { wait.forEach(g => g.remove()); fling(); }, 270); return 1000 + n * 85;
    }
  });
})();
