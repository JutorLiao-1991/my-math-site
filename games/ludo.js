/* 鳩特英國十字戲：棋盤、棋兵、立體骰子、真人與電腦輪流；規則在 ludo_engine.js。
   每位玩家的名牌直接放在棋盤上自己的基地裡，手機不用另外留位置。 */
(function () {
  'use strict';
  const E = window.LudoEngine, NAMES = ['紅', '綠', '黃', '藍'], COLORS = ['#d63c30', '#2c9a58', '#f0b429', '#2f74d6'], LEVELS = ['嬰兒鳩特', '青年鳩特', '大師鳩特'];
  const INFO = ['隨意挑一枚棋走。', '會搶著吃子、進終點和出發。', '還會衡量被追上的風險，保護走得遠的棋。'];
  let G = null, epoch = 0;
  const S = window.BoardShell({
    key: 'ld', title: '鳩特英國十字戲', sound: 'ludo', defaults: { level: 1, total: 4, humans: 1 }, game: () => G && !G.preview ? G : null, render, pick, action,
    rules: `<ol class="rules"><li>2～4 人，每人四枚棋子，由電腦補足空位；順時針輪流擲一顆骰子。</li>
      <li><b>擲出 6</b> 才能把一枚棋子從基地放到自己的起點，也可以改走場上的棋子。</li>
      <li>棋子<b>順時針</b>繞外圈，快滿一圈時轉進自己顏色的中心路；途中可以越過任何棋子。</li>
      <li>停在對方棋子所在的格子，就把對方<b>送回基地</b>；同色棋子可以疊在同一格。</li>
      <li><b>擲出 6、吃到子、有棋子到終點</b>，都可以再得一回合（同時發生也只多一回合）。</li>
      <li>必須擲出<b>剛好的點數</b>才能進終點；點數太多，那枚棋就不能走。沒有棋可走就換下一位。</li>
      <li><b>最先讓四枚棋子全部到終點的人獲勝</b>。</li></ol>
      <p class="note">本站照條目規則，不設安全格、不設疊子封路，連擲三次 6 也不受罰。骰子有運氣成分，所以沒有悔棋。</p>
      <p class="note">規則依據：<a href="https://zh.wikipedia.org/wiki/%E8%8B%B1%E5%9C%8B%E5%8D%81%E5%AD%97%E6%88%B2" target="_blank" rel="noopener">維基百科〈英國十字戲〉</a></p>`
  });
  const { $, LS, OPT } = S, wait = ms => new Promise(r => setTimeout(r, ms));
  const human = seat => G.humans.includes(seat), label = seat => human(seat) ? (G.humans.length === 1 ? '你' : NAMES[seat] + '方') : NAMES[seat] + '・' + LEVELS[G.level];

  /* ---------- 棋盤 ---------- */
  const TOP = s => s === 1 || s === 2, SLOT = (s, t) => { const [r, c] = E.YARD[s]; return [r + (TOP(s) ? 2.5 : .7) + (t >> 1) * 1.8, c + 1.4 + (t & 1) * 2.2]; }; // 基地四個位置（格）：上方兩家的名牌在上緣，下方兩家在下緣
  const spot = (s, p, t) => p < 0 ? SLOT(s, t) : E.cell(s, p, t);
  (function art() {
    const tile = ([r, c], fill, edge) => `<rect x="${c * 100 + 5}" y="${r * 100 + 9}" width="90" height="88" rx="17" fill="${edge}"/><rect x="${c * 100 + 5}" y="${r * 100 + 4}" width="90" height="87" rx="17" fill="${fill}"/><rect x="${c * 100 + 11}" y="${r * 100 + 9}" width="78" height="30" rx="13" fill="#fff" fill-opacity=".22"/>`;
    const DARK = ['#9c2219', '#1b6d3b', '#b87f0c', '#1c4f9c'], CREAM = ['#fffaf0', '#d8c49a'];
    let h = '<rect width="1500" height="1500" fill="#ecdcb4"/>';
    E.YARD.forEach(([r, c], s) => {
      const x = c * 100, y = r * 100, by = y + (TOP(s) ? 196 : 24);
      h += `<rect x="${x + 8}" y="${y + 14}" width="584" height="580" rx="52" fill="${DARK[s]}"/><rect x="${x + 8}" y="${y + 6}" width="584" height="580" rx="52" fill="${COLORS[s]}"/><rect x="${x + 30}" y="${by}" width="540" height="376" rx="38" fill="${DARK[s]}" fill-opacity=".55"/><rect x="${x + 30}" y="${by + 7}" width="540" height="369" rx="36" fill="#fff6e0"/>`;
      for (let t = 0; t < 4; t++) { const [a, b] = SLOT(s, t), X = b * 100 + 50, Y = a * 100 + 50; h += `<ellipse cx="${X}" cy="${Y + 8}" rx="74" ry="66" fill="${COLORS[s]}" fill-opacity=".2"/><ellipse cx="${X}" cy="${Y + 8}" rx="74" ry="66" fill="none" stroke="${COLORS[s]}" stroke-opacity=".75" stroke-width="6"/>`; }
    });
    E.TRACK.forEach((p, i) => { const s = E.START.indexOf(i); h += s >= 0 ? tile(p, COLORS[s], DARK[s]) : tile(p, ...CREAM); });
    for (let s = 0; s < 4; s++) for (let i = 0; i < 5; i++) h += tile(E.HOMEWAY[s](i), COLORS[s], DARK[s]);
    /* 起點箭頭：指向順時針前進方向 */
    for (let s = 0; s < 4; s++) { const [r, c] = E.TRACK[E.START[s]]; h += `<path d="M-19 13L0 -16L19 13" transform="translate(${c * 100 + 50} ${r * 100 + 47}) rotate(${s * 90})" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`; }
    h += '<rect x="596" y="596" width="308" height="308" rx="30" fill="#c8b07c"/>';
    ['604 896 896 896', '604 604 604 896', '604 604 896 604', '896 604 896 896'].forEach((p, s) => { h += `<path d="M750 750L${p}Z" fill="${COLORS[s]}" stroke="#fff6e0" stroke-width="10" stroke-linejoin="round"/>`; });
    h += '<circle cx="750" cy="750" r="56" fill="#fff6e0" stroke="#d9a93f" stroke-width="9"/><path d="M720 752l30-27 30 27M729 746v30h42v-30M744 776v-17h12v17" fill="none" stroke="#7a5318" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>';
    $('boardArt').setAttribute('viewBox', '0 0 1500 1500'); $('boardArt').innerHTML = h;
    /* 棋兵：同一個圖形，顏色由 --c 決定，光影用半透明黑白疊上去 */
    document.querySelector('body>svg defs').insertAdjacentHTML('beforeend', `<linearGradient id="pl" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".38" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></linearGradient><radialGradient id="ph" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".35" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".36"/></radialGradient>
      <symbol id="pawn" viewBox="0 0 40 54"><ellipse cx="20" cy="47.5" rx="16.5" ry="5.6" fill="#000" fill-opacity=".34"/><path d="M15.2 22C14.6 31 9.6 36.5 5.2 40.5C3 43 4.4 48.6 20 48.6S37 43 34.8 40.5C30.4 36.5 25.4 31 24.8 22Z" fill="var(--c)" stroke="#fffaf0" stroke-width="2.2"/><path d="M15.2 22C14.6 31 9.6 36.5 5.2 40.5C3 43 4.4 48.6 20 48.6S37 43 34.8 40.5C30.4 36.5 25.4 31 24.8 22Z" fill="url(#pl)"/><circle cx="20" cy="13.6" r="10.6" fill="var(--c)" stroke="#fffaf0" stroke-width="2.2"/><circle cx="20" cy="13.6" r="9.8" fill="url(#ph)"/></symbol>`);
    $('points').innerHTML = '<span class="tok-goal" hidden></span>'.repeat(4) + [0, 1, 2, 3].flatMap(s => [0, 1, 2, 3].map(t => `<button class="tok" data-sq="${s * 4 + t}" style="--c:${COLORS[s]}" hidden><svg aria-hidden="true"><use href="#pawn"/></svg></button>`)).join('');
    for (let s = 0; s < 4; s++) { $('seat' + s).style.setProperty('--c', COLORS[s]); $('seat' + s).firstElementChild.innerHTML = '<svg aria-hidden="true"><use href="#pawn"/></svg>'; }
  })();
  const TOKS = [...$('points').querySelectorAll('.tok')], GOALS = [...$('points').querySelectorAll('.tok-goal')], pct = n => (n + .5) / 15 * 100 + '%';
  function place() {
    const at = {}; for (const s of G.s.seats) G.view[s].forEach((p, t) => { const [r, c] = spot(s, p, t), key = r + ',' + c; (at[key] = at[key] || []).push([s * 4 + t, r, c, p]); });
    TOKS.forEach((el, i) => { el.hidden = !G.s.seats.includes(i >> 2); });
    for (const list of Object.values(at)) list.forEach(([i, r, c, p], n) => {
      const k = list.length, dx = k > 1 ? (n % 2 - .5) * .46 : 0, dy = k > 2 ? ((n >> 1) - .5) * .4 : 0, el = TOKS[i];
      el.style.left = pct(c + dx); el.style.top = pct(r + dy); el.style.zIndex = 10 + Math.round((r + dy) * 4); el.classList.toggle('small', k > 1); el.classList.toggle('base', p < 0); // 靠下的棋兵疊在前面
    });
  }
  /* 立體骰子：六面固定，轉到指定點數那一面 */
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }, TURN = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }, cube = $('dice').firstElementChild; let spins = 0;
  cube.innerHTML = [1, 2, 3, 4, 5, 6].map(n => `<span class="face f${n}">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => PIPS[n].includes(i) ? '<i></i>' : '<b></b>').join('')}</span>`).join('');
  const face = n => { const [x, y] = TURN[n]; cube.style.transform = `rotateX(-17deg) rotateY(21deg) rotateX(${x + spins * 360}deg) rotateY(${y + spins * 360}deg)`; };
  const canRoll = () => G && !G.preview && !G.over && !G.busy && human(G.s.turn) && G.s.die == null, canMove = () => G && !G.preview && !G.over && !G.busy && human(G.s.turn) && G.s.die != null;

  function render() {
    if (!G) return; const s = G.s, t = s.turn, ms = canMove() ? E.legal(s) : []; place();
    TOKS.forEach((el, i) => {
      const seat = i >> 2, ok = seat === t && ms.includes(i & 3), p = s.pos[seat] ? s.pos[seat][i & 3] : -1; el.classList.toggle('can', ok); el.classList.toggle('ring', ok && OPT.guides); el.tabIndex = ok ? 0 : -1;
      el.setAttribute('aria-label', `${NAMES[seat]}方第 ${(i & 3) + 1} 枚，${p < 0 ? '在基地' : p === E.GOAL ? '已到終點' : '離終點 ' + (E.GOAL - p) + ' 格'}${ok ? '，可以走' : ''}`);
    });
    GOALS.forEach((el, i) => { const on = OPT.guides && ms.includes(i); el.hidden = !on; if (on) { const [r, c] = E.cell(t, E.target(s.pos[t][i], s.die), i); el.style.left = pct(c); el.style.top = pct(r); el.style.setProperty('--c', COLORS[t]); el.classList.toggle('hit', E.move(s, i).cap.length > 0); } }); // 會吃到子的落點畫大一圈
    const st = G.preview ? '選擇模式開始' : G.over ? label(s.winner) + (label(s.winner) === '你' ? '贏了！' : ' 獲勝') : label(t) === '你' ? '輪到你了' : '輪到 ' + label(t);
    const tip = G.preview ? '' : G.over ? '四枚棋子全部到達終點。' : canRoll() ? '點骰子擲出點數。' : canMove() ? (ms.length ? `擲出 ${s.die}，點發亮的棋子。` : `擲出 ${s.die}，沒有棋可以走。`) : human(t) ? '移動中…' : '電腦行動中…';
    $('status').textContent = st; $('note').textContent = tip || '擲 6 出發，順時針繞一圈，剛好的點數才能進終點。'; $('say').style.setProperty('--c', COLORS[G.over ? s.winner : t]);
    $('dice').disabled = !canRoll(); $('dice').classList.toggle('ready', canRoll()); if (!G.rolling) face(s.die || G.lastDie || 6);
    $('modeTag').textContent = G.humans.length > 1 ? '本地多人' : '對戰鳩特'; $('modeLabel').textContent = G.preview ? '擲六出發・步步為營' : `${s.seats.length} 人局・真人 ${G.humans.length}`;
    for (let k = 0; k < 4; k++) { // 基地裡的名牌：名字、到家幾枚；輪到的那一家整塊亮起來
      const el = $('seat' + k), on = !G.preview && s.seats.includes(k), n = on ? E.done(s, k) : 0; el.classList.toggle('empty', !G.preview && !on); el.classList.toggle('plain', !!G.preview); el.classList.toggle('active', on && k === t && !G.over); el.classList.toggle('won', on && G.over && k === s.winner); if (!on) continue;
      el.querySelector('b').textContent = human(k) ? label(k) : LEVELS[G.level]; const m = el.querySelector('small'); m.innerHTML = [0, 1, 2, 3].map(i => `<i class="${i < n ? 'in' : ''}"></i>`).join(''); m.setAttribute('aria-label', `${NAMES[k]}方，到家 ${n} 枚`);
    }
    S.emoji.setPlayers(G.preview ? [] : s.seats.map(k => ({ id: String(k), name: label(k), anchor: $('seat' + k), tip: $('seat' + k).querySelector('.seat-dot'), canSend: human(k) })));
    $('seats').innerHTML = s.seats.map(k => `<li class="${k === t && !G.over ? 'on' : ''}"><span class="seat-dot" style="--c:${COLORS[k]}"></span><b>${label(k)}</b><span class="bar"><i style="width:${E.progress(s, k) / (4 * (E.GOAL + 1)) * 100}%;background:${COLORS[k]}"></i></span><small>${E.done(s, k)}／4</small></li>`).join('');
    $('kifu').innerHTML = G.log.map(x => `<li><i class="dot" style="background:${COLORS[x[0]]}"></i>${x[1]}</li>`).join(''); $('kifu').scrollTop = 1e6;
  }

  /* ---------- 流程：每次狀態改變先存檔再演出，重新整理也不能重擲 ---------- */
  function save() { if (G && !G.preview && !G.over && G.s.winner == null) LS.set('save', { v: 1, s: G.s, humans: G.humans, level: G.level, elapsed: G.elapsed, log: G.log, lastDie: G.lastDie }); }
  function log(seat, text) { G.log.push([seat, text]); if (G.log.length > 60) G.log.shift(); }
  const copy = pos => JSON.parse(JSON.stringify(pos));
  /* 等待；期間換局就回傳 false，開著選單時先停住 */
  async function hold(ms, e) { await wait(S.RM ? Math.min(ms, 120) : ms); while (e === epoch && S.paused()) await wait(150); return e === epoch; }
  async function next() {
    const e = ++epoch; if (!G || G.preview || G.over) return; G.busy = false; render();
    if (G.s.die != null && !E.legal(G.s).length) { /* 沒有棋可走 */
      G.busy = true; const seat = G.s.turn, die = G.s.die; if (human(seat)) S.sfx('pass'); if (!await hold(850, e)) return;
      const r = E.pass(G.s); G.s = r.s; log(seat, `擲 ${die}，不能走${r.again ? '，再擲' : ''}`); save(); return next();
    }
    if (human(G.s.turn)) { if (G.s.die == null && G.cue !== G.s.turn) S.sfx('turn'); G.cue = G.s.turn; return; } // 換到真人時叮咚一聲；再得一回合不重複
    G.cue = null; if (!await hold(550, e)) return;
    if (G.s.die == null) return roll(); return play(E.think(G.s, G.level));
  }
  async function roll() {
    const e = ++epoch, die = 1 + Math.floor(Math.random() * 6); G.busy = true; G.rolling = true; G.s = E.roll(G.s, die); G.lastDie = die; save();
    render(); S.sfx('roll'); const d = $('dice'); d.classList.add('spin'); if (!S.RM) spins += 2; face(die); // 骰子翻滾兩圈，停在擲出的那一面
    await wait(S.RM ? 80 : 620); d.classList.remove('spin'); if (e !== epoch) return; G.rolling = false; S.sfx('land', { n: die }); next();
  }
  async function play(tok) {
    const e = ++epoch, seat = G.s.turn, die = G.s.die, r = E.move(G.s, tok); G.busy = true; G.s = r.s; const g = G;
    log(seat, `擲 ${die}，${r.from < 0 ? '出發' : '走 ' + die + ' 格'}${r.cap.length ? '，吃 ' + r.cap.length + ' 子' : ''}${r.home ? '，到終點' : ''}${r.again ? '，再一回合' : ''}`);
    if (r.s.winner != null) LS.del('save'); else save(); render();
    for (let p = r.from < 0 ? 0 : r.from + 1; p <= r.to; p++) {
      g.view[seat][tok] = p; place(); if (r.from < 0) S.sfx('out'); else S.sfx('step', { n: p - r.from - 1 }); hop(seat * 4 + tok); await wait(S.RM ? 0 : r.from < 0 ? 260 : 130); if (e !== epoch) return;
    }
    const sent = r.cap.map(([k, i]) => TOKS[k * 4 + i]); if (!S.RM) sent.forEach(el => { el.classList.add('fly'); setTimeout(() => el.classList.remove('fly'), 620); });
    g.view = copy(r.s.pos); place();
    if (r.cap.length) { S.sfx('capture'); S.banner(r.cap.length > 1 ? `吃 ${r.cap.length} 子` : '吃子', 'eat'); } else if (r.home) { S.sfx('home'); S.banner('到家'); } else if (r.from >= 0) S.sfx('stop');
    if (r.s.winner != null) return finish();
    if (!await hold(r.cap.length || r.home ? 700 : 160, e)) return; next();
  }
  const hop = i => { const el = TOKS[i].firstElementChild; if (!S.RM && el.animate) el.animate([{ transform: 'none' }, { transform: 'translateY(-32%) scale(1.08)' }, { transform: 'none' }], { duration: 130, easing: 'ease-out' }); };
  /* 手機上棋兵比手指小又常擠在一起：點棋盤時挑離手指最近、可以走的棋（點亮起的落點也算） */
  $('board').addEventListener('click', e => {
    if (!canMove() || !e.detail || e.target.closest('.seat')) return; let hit = null, best = 34;
    [...TOKS.map((el, i) => [el, i]).filter(x => x[0].classList.contains('can')), ...GOALS.map((el, i) => [el, G.s.turn * 4 + i]).filter(x => !x[0].hidden)].forEach(([el, i]) => { const b = el.getBoundingClientRect(), d = Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY); if (d < best) { best = d; hit = i; } });
    if (hit !== null) { e.stopPropagation(); pick(hit); }
  });
  function pick(i) { if (!canMove() || i >> 2 !== G.s.turn) return; if (E.legal(G.s).includes(i & 3)) play(i & 3); else { S.sfx('error'); S.toast(G.s.pos[G.s.turn][i & 3] < 0 ? '要擲出 6 才能出發' : '點數超過終點，這枚不能走'); } }
  function finish() {
    G.over = true; G.busy = false; const w = G.s.winner; if (G.humans.length === 1) S.record(G.level, human(w) ? 'w' : 'l'); render(); const g = G;
    setTimeout(() => { if (G !== g) return; S.sfx(human(w) ? 'win' : 'lose'); if (!S.modalOpen()) showFinish(); }, S.RM ? 100 : 900);
  }
  function showFinish() {
    const w = G.s.winner, solo = G.humans.length === 1, big = solo ? (human(w) ? '勝利' : '敗北') : NAMES[w] + '勝', rank = E.ranking(G.s), pawn = k => `<svg class="pawn" style="--c:${COLORS[k]}" aria-hidden="true"><use href="#pawn"/></svg>`;
    const say = human(w) ? (solo ? '四枚都到家，恭喜你！' : `恭喜${label(w)}，全員到家！`) : '骰子下次會站在你這邊！';
    S.modal(`<div class="finish ${human(w) ? 'win' : 'lose'}"><small class="eyebrow">鳩特英國十字戲・對局結束</small><h2 id="modalTitle" class="finish-title">${big}</h2>
      <div class="hog"><span aria-hidden="true">🦔</span><p>${say}</p></div>
      <div class="podium" aria-hidden="true">${[1, 0, 2].map(i => rank[i] === undefined ? '' : `<span class="p${i + 1}">${pawn(rank[i])}<i>${i + 1}</i></span>`).join('')}</div>
      <p class="reason">${label(w)}最先讓四枚棋子全部到達終點，用時 ${S.fmt(G.elapsed)}。</p>
      <ol class="places">${rank.map((k, i) => `<li><b>${i + 1}</b><span class="seat-dot" style="--c:${COLORS[k]}"></span><span>${label(k)}</span><small>到終點 ${E.done(G.s, k)} 枚</small></li>`).join('')}</ol>
      <div class="actions"><button data-act="close">查看棋局</button><button class="pri" data-act="again">再玩一局</button><button data-act="menu">選單</button></div></div>`, 'result');
  }
  /* 真人座位平均分散：兩人局坐對面 */
  function newGame(total, humans, level) { epoch++; S.clearEmoji(); const s = E.start(total), order = total === 4 ? [0, 2, 1, 3] : s.seats; G = { s, view: copy(s.pos), humans: order.slice(0, humans), level, elapsed: 0, log: [], over: false, busy: false, cue: 0 }; S.hideModal(); S.sfx('start'); save(); S.fit(); next(); }
  function load() {
    const v = LS.get('save', null); if (!v || v.v !== 1) return null;
    try { E.legal(v.s); return { s: v.s, view: copy(v.s.pos), humans: v.humans, level: v.level, elapsed: +v.elapsed || 0, log: v.log || [], lastDie: v.lastDie, over: false, busy: false }; } catch (e) { LS.del('save'); return null; }
  }
  function showMenu() {
    save(); const cur = G && !G.preview && !G.over ? G : null, sv = cur || load();
    S.modal(`${S.hero('骰', '擲六出發・步步為營', '擲骰子、繞一圈、把四枚棋子都送回家。二到四人同樂，人不夠由鳩特補位。')}<div class="modes">
      ${sv ? `<button class="mode big" data-act="${cur ? 'close' : 'resume'}"><span class="mode-ic red" aria-hidden="true">續</span><b>繼續對局</b><small>${sv.s.seats.length} 人局・真人 ${sv.humans.length} 位</small></button>` : ''}
      <button class="mode" data-act="solo"><span class="mode-ic black" aria-hidden="true">戰</span><b>對戰鳩特</b><small>你對一到三位電腦</small></button>
      <button class="mode" data-act="party"><span class="mode-ic jade" aria-hidden="true">友</span><b>本地多人</b><small>同一台裝置，電腦補位</small></button></div>
      <div class="menu-links"><button data-act="menurules">規則說明</button></div>`);
  }
  let party = false;
  function showSetup() {
    if (!party) OPT.humans = 1; else OPT.humans = Math.max(2, OPT.humans); if (OPT.total < OPT.humans) OPT.total = OPT.humans; const bots = OPT.total - OPT.humans;
    S.modal(`<h2 id="modalTitle">${party ? '本地多人' : '對戰鳩特'}</h2>${party ? `<h3>真人幾位</h3>${S.choice('humans', [[2, '2 位'], [3, '3 位'], [4, '4 位']], OPT.humans)}` : ''}
      <h3>這局幾人</h3>${S.choice('total', [2, 3, 4].filter(n => n >= OPT.humans).map(n => [n, n + ' 人']), OPT.total)}<p class="note">${bots ? `其中 ${bots} 位由電腦補位。` : '全部都是真人，不需要電腦。'}</p>
      ${bots ? `<h3>電腦程度</h3>${S.levels(LEVELS, OPT.level, party ? {} : LS.get('record', {}))}<p class="note">${INFO[OPT.level]}</p>` : ''}<div class="actions"><button data-act="menu">返回</button><button class="pri" data-act="start">開始對局</button></div>`);
  }
  function action(a, el) {
    if (a === 'roll') { if (canRoll()) roll(); return; }
    if (a === 'menu') return showMenu();
    if (a === 'close') { if (!G || G.preview) return showMenu(); S.hideModal(); return render(); }
    if (a === 'solo' || a === 'party') { party = a === 'party'; return showSetup(); }
    if (a === 'set') { OPT[el.dataset.k] = Number(el.dataset.v); S.savePrefs(); return showSetup(); }
    if (a === 'start') { S.savePrefs(); return newGame(OPT.total, OPT.humans, OPT.level); }
    if (a === 'resume') { const v = load(); if (!v) return showMenu(); G = v; G.cue = v.s.turn; S.hideModal(); S.sfx('start'); S.fit(); return next(); }
    if (a === 'again') return newGame(G.s.seats.length, G.humans.length, G.level);
    if (a === 'restart') { if (!G || G.preview) return showMenu(); if (G.over) return action('again'); return S.modal('<h2 id="modalTitle">重新開始</h2><p>目前這局不會保留，確定要重開嗎？</p><div class="actions"><button data-act="close">繼續玩</button><button class="danger" data-act="again">重開一局</button></div>'); }
  }
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  { const s = E.start(4); G = { s, view: copy(s.pos), humans: [0], level: 1, elapsed: 0, log: [], preview: true, over: false }; render(); S.fit(); showMenu(); }
})();
