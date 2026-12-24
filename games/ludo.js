/* 鳩特英國十字戲：棋盤、擲骰、真人與電腦輪流；規則在 ludo_engine.js。 */
(function () {
  'use strict';
  const E = window.LudoEngine, NAMES = ['紅', '綠', '黃', '藍'], COLORS = ['#c8372b', '#2f8f52', '#e0a92e', '#2f6fc4'], LEVELS = ['嬰兒鳩特', '青年鳩特', '大師鳩特'];
  const INFO = ['隨意挑一枚棋走。', '會搶著吃子、進終點和出發。', '還會衡量被追上的風險，保護走得遠的棋。'];
  let G = null, epoch = 0;
  const S = window.BoardShell({
    key: 'ld', title: '鳩特英國十字戲', defaults: { level: 1, total: 4, humans: 1 }, game: () => G && !G.preview ? G : null, render, pick, action, plates: ['plateTop', 'plateBottom'],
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
  (function art() {
    const sq = ([r, c], fill) => `<rect x="${c * 100}" y="${r * 100}" width="100" height="100" fill="${fill}" stroke="#7a5630" stroke-width="3"/>`;
    let h = '<rect width="1500" height="1500" fill="#ecd3a0"/>';
    E.YARD.forEach(([r, c], s) => { h += `<rect x="${c * 100 + 8}" y="${r * 100 + 8}" width="584" height="584" rx="36" fill="${COLORS[s]}"/><rect x="${c * 100 + 95}" y="${r * 100 + 95}" width="410" height="410" rx="30" fill="#f6e7c4"/>`; for (let t = 0; t < 4; t++) { const [y, x] = E.cell(s, -1, t); h += `<circle cx="${x * 100 + 50}" cy="${y * 100 + 50}" r="62" fill="${COLORS[s]}" fill-opacity=".28" stroke="${COLORS[s]}" stroke-width="6"/>`; } });
    E.TRACK.forEach((p, i) => { const s = E.START.indexOf(i); h += sq(p, s >= 0 ? COLORS[s] : '#fbf0d6'); });
    for (let s = 0; s < 4; s++) for (let i = 0; i < 5; i++) h += sq(E.HOMEWAY[s](i), COLORS[s]);
    ['600 900 900 900', '600 600 600 900', '600 600 900 600', '900 600 900 900'].forEach((p, s) => { h += `<path d="M750 750L${p}Z" fill="${COLORS[s]}" stroke="#7a5630" stroke-width="3"/>`; });
    /* 起點箭頭：指向順時針前進方向 */
    for (let s = 0; s < 4; s++) { const [r, c] = E.TRACK[E.START[s]]; h += `<path d="M-20 14L0 -18L20 14" transform="translate(${c * 100 + 50} ${r * 100 + 50}) rotate(${s * 90})" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>`; }
    $('boardArt').innerHTML = h;
    $('points').innerHTML = [0, 1, 2, 3].flatMap(s => [0, 1, 2, 3].map(t => `<button class="tok" data-sq="${s * 4 + t}" style="--c:${COLORS[s]}" hidden><i></i></button>`)).join('') + '<span class="tok-goal" hidden></span>'.repeat(4);
  })();
  const TOKS = [...$('points').querySelectorAll('.tok')], GOALS = [...$('points').querySelectorAll('.tok-goal')];
  function place() {
    const at = {}; for (const s of G.s.seats) G.view[s].forEach((p, t) => { const [r, c] = E.cell(s, p, t), key = r + ',' + c; (at[key] = at[key] || []).push([s * 4 + t, r, c]); });
    TOKS.forEach((el, i) => { el.hidden = !G.s.seats.includes(i >> 2); });
    for (const list of Object.values(at)) list.forEach(([i, r, c], n) => { const k = list.length, dx = k > 1 ? (n % 2 - .5) * .42 : 0, dy = k > 2 ? ((n >> 1) - .5) * .42 : 0; TOKS[i].style.left = (c + .5 + dx) / 15 * 100 + '%'; TOKS[i].style.top = (r + .5 + dy) / 15 * 100 + '%'; TOKS[i].classList.toggle('small', k > 1); });
  }
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
  const face = n => { let h = ''; for (let i = 1; i <= 9; i++) h += PIPS[n].includes(i) ? '<i></i>' : '<b></b>'; $('dice').innerHTML = h; };
  const canRoll = () => G && !G.preview && !G.over && !G.busy && human(G.s.turn) && G.s.die == null, canMove = () => G && !G.preview && !G.over && !G.busy && human(G.s.turn) && G.s.die != null;

  function render() {
    if (!G) return; const s = G.s, t = s.turn, ms = canMove() ? E.legal(s) : []; place();
    TOKS.forEach((el, i) => {
      const seat = i >> 2, ok = seat === t && ms.includes(i & 3), p = s.pos[seat] ? s.pos[seat][i & 3] : -1; el.classList.toggle('can', ok); el.classList.toggle('ring', ok && OPT.guides); el.tabIndex = ok ? 0 : -1;
      el.setAttribute('aria-label', `${NAMES[seat]}方第 ${(i & 3) + 1} 枚，${p < 0 ? '在基地' : p === E.GOAL ? '已到終點' : '離終點 ' + (E.GOAL - p) + ' 格'}${ok ? '，可以走' : ''}`);
    });
    GOALS.forEach((el, i) => { const on = OPT.guides && ms.includes(i); el.hidden = !on; if (on) { const [r, c] = E.cell(t, E.target(s.pos[t][i], s.die), i); el.style.left = (c + .5) / 15 * 100 + '%'; el.style.top = (r + .5) / 15 * 100 + '%'; } });
    const st = G.preview ? '選擇模式開始' : G.over ? label(s.winner) + (label(s.winner) === '你' ? '贏了！' : ' 獲勝') : label(t) === '你' ? '輪到你了' : '輪到 ' + label(t);
    const tip = G.preview ? '' : G.over ? '四枚棋子全部到達終點。' : canRoll() ? '點骰子擲出點數。' : canMove() ? (ms.length ? `擲出 ${s.die}，點發亮的棋子。` : `擲出 ${s.die}，沒有棋可以走。`) : human(t) ? '…' : '電腦行動中…';
    $('status').textContent = st; $('note').textContent = tip || '擲 6 出發，順時針繞一圈，剛好的點數才能進終點。';
    $('turnName').textContent = st; $('turnTip').textContent = tip; $('turnDot').style.background = COLORS[G.over ? s.winner : t];
    $('dice').disabled = !canRoll(); $('dice').classList.toggle('ready', canRoll()); $('dice').style.setProperty('--c', COLORS[t]); if (!G.rolling) face(s.die || G.lastDie || 6);
    $('modeTag').textContent = G.humans.length > 1 ? '本地多人' : '對戰鳩特'; $('modeLabel').textContent = G.preview ? '擲六出發・步步為營' : `${s.seats.length} 人局・真人 ${G.humans.length}`;
    for (let k = 0; k < 4; k++) {
      const el = $('seat' + k), on = !G.preview && s.seats.includes(k); el.classList.toggle('empty', !on); el.classList.toggle('active', on && k === t && !G.over); if (!on) continue;
      el.querySelector('b').textContent = human(k) ? label(k) : LEVELS[G.level]; el.querySelector('small').textContent = `${NAMES[k]}・到家 ${E.done(s, k)}`;
    }
    S.emoji.setPlayers(G.preview ? [] : s.seats.map(k => ({ id: String(k), name: label(k), anchor: $('seat' + k), tip: $('seat' + k).querySelector('.seat-dot'), canSend: human(k) })));
    $('seats').innerHTML = s.seats.map(k => `<li class="${k === t && !G.over ? 'on' : ''}"><span class="seat-dot" style="background:${COLORS[k]}"></span><b>${label(k)}</b><span class="bar"><i style="width:${E.progress(s, k) / (4 * (E.GOAL + 1)) * 100}%;background:${COLORS[k]}"></i></span><small>${E.done(s, k)}／4</small></li>`).join('');
    $('kifu').innerHTML = G.log.map(x => `<li class="b"><span class="log-dot" style="background:${COLORS[x[0]]}"></span>${x[1]}</li>`).join(''); $('kifu').scrollTop = 1e6;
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
      G.busy = true; const seat = G.s.turn, die = G.s.die; if (!await hold(850, e)) return;
      const r = E.pass(G.s); G.s = r.s; log(seat, `擲 ${die}，不能走${r.again ? '，再擲' : ''}`); save(); return next();
    }
    if (human(G.s.turn)) return; if (!await hold(550, e)) return;
    if (G.s.die == null) return roll(); return play(E.think(G.s, G.level));
  }
  async function roll() {
    const e = ++epoch, die = 1 + Math.floor(Math.random() * 6); G.busy = true; G.rolling = true; G.s = E.roll(G.s, die); G.lastDie = die; save();
    render(); $('dice').classList.add('spin'); S.sfx('knock');
    for (let i = 0; i < (S.RM ? 1 : 6); i++) { face(1 + Math.floor(Math.random() * 6)); await wait(70); if (e !== epoch) break; }
    $('dice').classList.remove('spin'); if (e !== epoch) return; G.rolling = false; S.sfx(die === 6 ? 'check' : 'move'); next();
  }
  async function play(tok) {
    const e = ++epoch, seat = G.s.turn, die = G.s.die, r = E.move(G.s, tok); G.busy = true; G.s = r.s; const g = G;
    log(seat, `擲 ${die}，${r.from < 0 ? '出發' : '走 ' + die + ' 格'}${r.cap.length ? '，吃 ' + r.cap.length + ' 子' : ''}${r.home ? '，到終點' : ''}${r.again ? '，再一回合' : ''}`);
    if (r.s.winner != null) LS.del('save'); else save(); render();
    for (let p = r.from < 0 ? 0 : r.from + 1; p <= r.to; p++) { g.view[seat][tok] = p; place(); S.sfx('tap'); await wait(S.RM ? 0 : 130); if (e !== epoch) return; }
    g.view = copy(r.s.pos); place();
    if (r.cap.length) { S.sfx('capture'); S.banner('吃子'); } else if (r.home) { S.sfx('lesson'); S.banner('到家'); } else S.sfx('move');
    if (r.s.winner != null) return finish();
    if (!await hold(r.cap.length || r.home ? 700 : 160, e)) return; next();
  }
  function pick(i) { if (!canMove() || i >> 2 !== G.s.turn) return; if (E.legal(G.s).includes(i & 3)) play(i & 3); else { S.sfx('wrong'); S.toast(G.s.pos[G.s.turn][i & 3] < 0 ? '要擲出 6 才能出發' : '點數超過終點，這枚不能走'); } }
  function finish() {
    G.over = true; G.busy = false; const w = G.s.winner; if (G.humans.length === 1) S.record(G.level, human(w) ? 'w' : 'l'); render(); const g = G;
    setTimeout(() => { if (G !== g) return; S.sfx(human(w) ? 'win' : 'lose'); if (!S.modalOpen()) showFinish(); }, S.RM ? 100 : 900);
  }
  function showFinish() {
    const w = G.s.winner, solo = G.humans.length === 1, big = solo ? (human(w) ? '勝利' : '敗北') : NAMES[w] + '勝';
    S.modal(`<div class="finish ${human(w) ? 'win' : 'lose'}"><small class="eyebrow">鳩特英國十字戲・對局結束</small><h2 id="modalTitle" class="finish-title">${big}</h2><p>${label(w)}最先讓四枚棋子全部到達終點，用時 ${S.fmt(G.elapsed)}。</p>
      <ol class="places">${E.ranking(G.s).map((k, i) => `<li><b>${i + 1}</b><span class="seat-dot" style="background:${COLORS[k]}"></span><span>${label(k)}</span><small>到終點 ${E.done(G.s, k)} 枚</small></li>`).join('')}</ol>
      <div class="actions"><button data-act="close">查看棋局</button><button class="pri" data-act="again">再玩一局</button><button data-act="menu">選單</button></div></div>`);
  }
  /* 真人座位平均分散：兩人局坐對面 */
  function newGame(total, humans, level) { epoch++; S.emoji.clear(); const s = E.start(total), order = total === 4 ? [0, 2, 1, 3] : s.seats; G = { s, view: copy(s.pos), humans: order.slice(0, humans), level, elapsed: 0, log: [], over: false, busy: false }; S.hideModal(); save(); S.fit(); next(); }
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
    if (a === 'resume') { const v = load(); if (!v) return showMenu(); G = v; S.hideModal(); S.fit(); return next(); }
    if (a === 'again') return newGame(G.s.seats.length, G.humans.length, G.level);
    if (a === 'restart') { if (!G || G.preview) return showMenu(); if (G.over) return action('again'); return S.modal('<h2 id="modalTitle">重新開始</h2><p>目前這局不會保留，確定要重開嗎？</p><div class="actions"><button data-act="close">繼續玩</button><button class="danger" data-act="again">重開一局</button></div>'); }
  }
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  { const s = E.start(4); G = { s, view: copy(s.pos), humans: [0], level: 1, elapsed: 0, log: [], preview: true, over: false }; render(); S.fit(); showMenu(); }
})();
