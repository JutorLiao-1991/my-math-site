/* 兩人棋共用流程（黑白棋、西瓜棋）：對戰鳩特／同機雙人、悔棋、提示、認輸、重開、續局與結算。
   cfg：engine 規則引擎、worker 引擎檔名、points 棋點座標、piece 一枚棋子的 HTML、balance 比分條、
        after 走完一步後的演出與音效（回傳演出毫秒數）、paint 每次重畫後的補充、tally 結算圖，其餘是文字。 */
window.BoardDuel = function (cfg) {
  'use strict';
  const E = cfg.engine, LEVELS = ['嬰兒鳩特', '幼年鳩特', '青年鳩特', '成年鳩特', '大師鳩特'];
  const INFO = cfg.levelInfo, SIDE = { '1': '黑方', '-1': '白方' };
  let G = null, sel = -1, epoch = 0, worker = null, tip = null, busyUntil = 0;
  const S = window.BoardShell({ key: cfg.key, sound: cfg.sound, title: cfg.title, rules: cfg.rules, defaults: { level: 1, side: 1 }, game: () => G && !G.preview ? G : null, render, pick, action });
  const { $, LS, OPT } = S, pos = () => G.hist[G.hist.length - 1];

  /* ---------- 電腦：背景執行緒計算，開不起來就在主執行緒算 ---------- */
  function drop() { if (worker) { worker.terminate(); worker = null; } }
  function ask(p, opt) {
    return new Promise(resolve => {
      const local = () => setTimeout(() => resolve(E.think(p, { ...opt, time: Math.min(opt.time || 800, 800) })), 20);
      drop();
      try {
        const w = worker = new Worker(cfg.worker), t = setTimeout(() => { if (worker !== w) return; drop(); local(); }, 6000);
        w.onmessage = e => { clearTimeout(t); if (worker === w) drop(); resolve(e.data.m); };
        w.onerror = e => { e.preventDefault(); clearTimeout(t); if (worker === w) drop(); local(); };
        w.postMessage({ p, opt });
      } catch (e) { local(); }
    });
  }
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const aiSide = () => !G.pvp && pos().side !== G.me, can = () => G && !G.preview && !G.over && !G.thinking && !aiSide();
  async function settle() {
    if (!G || G.preview || G.over) return;
    const r = E.status(pos(), G.hist); if (r.over) return finish(r.winner, r.reason);
    render(); if (!aiSide() || G.thinking) return;
    const g = G, e = ++epoch, t0 = performance.now(); g.thinking = true; render();
    const m = await ask(pos(), { level: g.level, history: g.hist.slice(0, -1) });
    await wait(Math.max(0, 650 - (performance.now() - t0), busyUntil + 160 - performance.now())); // 上一手的翻子、移動演完再下
    while (e === epoch && S.paused()) await wait(150); // 開著選單時先不落子
    if (e !== epoch || G !== g) return;
    g.thinking = false; commit(m);
  }
  function cancel() { epoch++; drop(); if (G) G.thinking = false; tip = null; sel = -1; }
  function commit(m) {
    const before = pos(), after = E.play(before, m); epoch++; drop(); tip = null; sel = -1;
    G.hist.push(after); G.moves.push(m); save(); render();
    const ms = cfg.after({ S, before, after, m, side: before.side, el: PTS }), g = G; busyUntil = performance.now() + (S.RM ? 0 : ms);
    $('points').style.setProperty('--wait', (S.RM ? 0 : ms) + 'ms'); settle();
    /* 電腦下完、輪到你：演出結束後輕輕叮咚一聲 */
    if (!G.pvp && before.side !== G.me && after.side === G.me && !G.over) setTimeout(() => { if (G === g && !g.over && pos() === after && !S.paused()) S.sfx('turn'); }, ms + 120);
  }
  function pick(s) {
    if (!G || G.preview || G.over) return; if (!can()) return S.toast('等對方走完再換你');
    const p = pos(), ms = E.legal(p);
    if (cfg.oneTap) { if (ms.includes(s)) return commit(s); if (!p.b[s]) { S.sfx('error'); S.toast('這裡夾不到對方的棋子，不能下'); } return; }
    if (p.b[s] === p.side) { sel = sel === s ? -1 : s; S.sfx('select'); if (sel >= 0 && !ms.some(m => E.from(m) === s)) { sel = -1; S.toast('這枚棋旁邊沒有空位'); } return render(); }
    if (sel >= 0) { const m = ms.find(x => E.from(x) === sel && E.to(x) === s); if (m !== undefined) return commit(m); if (!p.b[s]) { S.sfx('error'); S.toast('只能沿著線走到相鄰的空點'); } }
  }
  function newGame(o) { cancel(); S.clearEmoji(); busyUntil = 0; $('points').style.setProperty('--wait', '0ms'); const p = E.start(); G = { hist: [p], moves: [], elapsed: 0, over: false, thinking: false, pvp: false, me: 1, level: OPT.level, ...o }; S.hideModal(); S.sfx('start'); save(); render(); S.fit(); settle(); }
  const startAI = () => newGame({ level: OPT.level, me: OPT.side || (Math.random() < .5 ? 1 : -1) }), startPvp = () => newGame({ pvp: true });
  function save() { if (G && !G.preview && !G.over) LS.set('save', { v: 1, moves: G.moves, pvp: G.pvp, me: G.me, level: G.level, elapsed: G.elapsed }); }
  function load() {
    const s = LS.get('save', null); if (!s || s.v !== 1) return null;
    try { const hist = [E.start()]; for (const m of s.moves) hist.push(E.play(hist[hist.length - 1], m)); return { hist, moves: s.moves, pvp: !!s.pvp, me: s.me === -1 ? -1 : 1, level: Math.min(4, Math.max(0, s.level | 0)), elapsed: +s.elapsed || 0, over: false, thinking: false }; } catch (e) { LS.del('save'); return null; }
  }
  /* 悔棋：雙人收回一步；對電腦收回到你上一次落子之前 */
  function undo() {
    if (!G || G.preview || G.over || G.thinking) return;
    let n = G.moves.length - 1; if (!G.pvp) while (n >= 0 && G.hist[n].side !== G.me) n--;
    if (n < 0) return S.toast('還沒有可以悔的棋'); cancel(); G.moves.length = n; G.hist.length = n + 1; busyUntil = 0; $('points').style.setProperty('--wait', '0ms'); save(); S.sfx('undo'); settle();
  }
  async function hint() {
    if (!can()) return; const g = G, e = ++epoch; S.toast('想一想…');
    const m = await ask(pos(), { level: 3, history: G.hist.slice(0, -1), time: 900 }); if (e !== epoch || G !== g || !can()) return;
    tip = m; sel = cfg.oneTap ? -1 : E.from(m); render(); S.sfx('hint'); S.toast('建議：' + E.name(m));
  }
  function finish(winner, reason) {
    if (G.over) return; cancel(); G.over = true; G.result = { winner, reason }; LS.del('save');
    if (!G.pvp) S.record(G.level, winner === 0 ? 'd' : winner === G.me ? 'w' : 'l');
    render(); const g = G, hold = Math.max(1000, busyUntil + 450 - performance.now()), good = winner === 0 ? 'draw' : G.pvp || winner === G.me ? 'win' : 'lose';
    setTimeout(() => { if (G !== g) return; S.sfx(good); if (!S.modalOpen()) showFinish(); }, S.RM ? 100 : hold);
  }
  function showFinish() {
    const w = G.result.winner, cls = w === 0 ? 'draw' : G.pvp || w === G.me ? 'win' : 'lose', big = w === 0 ? '和棋' : G.pvp ? (w > 0 ? '黑勝' : '白勝') : w === G.me ? '勝利' : '敗北', c = cfg.score(pos());
    const say = w === 0 ? '旗鼓相當，誰也不讓誰！' : G.pvp ? '這一盤下得精彩，換邊再來？' : w === G.me ? cfg.cheer[0] : cfg.cheer[1];
    S.modal(`<div class="finish ${cls}"><small class="eyebrow">${cfg.title}・對局結束</small><h2 id="modalTitle" class="finish-title">${big}</h2>
      <div class="hog"><span aria-hidden="true">🦔</span><p>${say}</p></div>${cfg.tally(pos(), c)}<p class="reason">${G.result.reason}</p>
      <div class="stats"><div class="stat"><b>${c.black}：${c.white}</b><small>黑子：白子</small></div><div class="stat"><b>${G.moves.length}</b><small>雙方合計手數</small></div><div class="stat"><b>${S.fmt(G.elapsed)}</b><small>對局用時</small></div></div>
      <div class="actions"><button data-act="close">查看棋局</button><button class="pri" data-act="again">再下一局</button><button data-act="menu">選單</button></div></div>`, 'result');
  }
  function showMenu() {
    save(); const sv = load(), cur = G && !G.preview && !G.over;
    S.modal(`${S.hero(cfg.mark, cfg.sub, cfg.desc)}<div class="modes">
      ${cur || sv ? `<button class="mode big" data-act="${cur ? 'close' : 'resume'}"><span class="mode-ic red" aria-hidden="true">續</span><b>繼續對局</b><small>${(s => `${s.pvp ? '雙人對戰' : LEVELS[s.level]}・已下 ${s.moves.length} 手`)(cur ? G : sv)}</small></button>` : ''}
      <button class="mode" data-act="setup"><span class="mode-ic black" aria-hidden="true">戰</span><b>對戰鳩特</b><small>五級電腦，可選黑白</small></button>
      <button class="mode" data-act="pvp"><span class="mode-ic jade" aria-hidden="true">友</span><b>雙人對戰</b><small>同一台裝置輪流下</small></button></div>
      <div class="menu-links"><button data-act="menurules">規則說明</button></div>`);
  }
  function showSetup() {
    S.modal(`<h2 id="modalTitle">對戰鳩特</h2><h3>選擇對手</h3>${S.levels(LEVELS, OPT.level, LS.get('record', {}))}<p class="note">${INFO[OPT.level]}</p>
      <h3>你執哪一方</h3>${S.choice('side', [[1, '黑方・先手'], [-1, '白方・後手'], [0, '隨機']], OPT.side)}<div class="actions"><button data-act="menu">返回</button><button class="pri" data-act="startai">開始對局</button></div>`);
  }
  function confirmBox(title, text, act, label) { S.modal(`<h2 id="modalTitle">${title}</h2><p>${text}</p><div class="actions"><button data-act="close">繼續下棋</button><button class="danger" data-act="${act}">${label}</button></div>`); }
  function action(a, el) {
    const playing = G && !G.preview && !G.over;
    if (a === 'menu') return showMenu();
    if (a === 'close') { if (!G || G.preview) return showMenu(); S.hideModal(); return render(); }
    if (a === 'setup') return showSetup();
    if (a === 'set') { OPT[el.dataset.k] = Number(el.dataset.v); S.savePrefs(); return showSetup(); }
    if (a === 'startai') return startAI(); if (a === 'pvp') return startPvp();
    if (a === 'resume') { const s = load(); if (!s) return showMenu(); cancel(); G = s; S.hideModal(); S.sfx('start'); render(); S.fit(); return settle(); }
    if (a === 'undo') return undo(); if (a === 'hint') return hint();
    if (a === 'again') return G.pvp ? startPvp() : startAI();
    if (a === 'restart') { if (!G || G.preview) return showMenu(); return playing && G.moves.length ? confirmBox('重新開始', '目前這盤不會保留，確定要重開嗎？', 'again', '重開一局') : action('again'); }
    if (a === 'resign' && playing) return confirmBox('認輸', '確定要結束這盤對局嗎？', 'resignyes', '確定認輸');
    if (a === 'resignyes') { S.hideModal(); if (playing) finish(G.pvp ? -pos().side : -G.me, `${SIDE[G.pvp ? pos().side : G.me]}認輸`); }
  }

  /* ---------- 畫面 ---------- */
  $('points').innerHTML = cfg.points.map(([x, y], i) => `<button class="point" data-sq="${i}" style="left:${x}%;top:${y}%"></button>`).join('');
  const PTS = [...$('points').children];
  function render() {
    if (!G) return; const p = pos(), over = G.over, active = can() ? E.legal(p) : [], lastM = G.moves[G.moves.length - 1], c = cfg.score(p), left = G.pvp ? 1 : G.me, thinking = G.thinking;
    const goals = cfg.oneTap ? active : active.filter(m => E.from(m) === sel).map(E.to), movable = new Set(cfg.oneTap ? [] : active.map(E.from));
    $('board').dataset.side = p.side > 0 ? 'black' : 'white'; $('board').classList.toggle('over', over);
    PTS.forEach((el, i) => {
      const v = p.b[i], goal = goals.includes(i), tipHere = tip !== null && (cfg.oneTap ? tip === i : E.from(tip) === i || E.to(tip) === i);
      const isLast = lastM !== undefined && (cfg.oneTap ? lastM === i : E.from(lastM) === i || E.to(lastM) === i);
      el.className = 'point' + (v ? ' on' : '') + (goal && OPT.guides ? ' target' : '') + (OPT.guides && sel < 0 && movable.has(i) ? ' movable' : '') + (sel === i ? ' selected' : '') + (isLast ? ' last' : '') + (tipHere ? ' goal' : '');
      if (String(v) !== el.dataset.v) { el.innerHTML = v ? cfg.piece(v) : ''; el.dataset.v = v; } // 只重畫有變的格子；過場動畫由 cfg.after 另外加
      el.setAttribute('aria-label', `${cfg.pointName(i)}，${v ? (v > 0 ? '黑子' : '白子') : '空'}${goal ? '，可以走' : movable.has(i) ? '，可以選' : ''}`);
    });
    /* 比分列：左邊是你（雙人時是黑方），右邊是對手 */
    for (const [id, side] of [['self', left], ['opponent', -left]]) {
      const box = $(id), turn = !over && !G.preview && p.side === side, bot = !G.pvp && side !== G.me, mark = side > 0 ? 'black' : 'white';
      box.classList.toggle('active', turn); box.classList.toggle('thinking', turn && thinking); box.classList.toggle('won', over && G.result.winner === side);
      if (box.dataset.side !== mark) { box.dataset.side = mark; box.querySelector('.player-mark').innerHTML = cfg.piece(side); }
      box.querySelector('b').textContent = G.pvp ? SIDE[side] : bot ? LEVELS[G.level] : '你';
      box.querySelector('small').innerHTML = turn ? (thinking ? '思考中<i class="dots"></i>' : '輪到') : (G.pvp ? '' : `${SIDE[side]}<i class="opt">・</i>`) + `<i class="${G.pvp ? '' : 'opt'}">${side > 0 ? '先手' : '後手'}</i>`;
      const n = box.querySelector('.tally'), was = n.textContent, now = String(side > 0 ? c.black : c.white); n.textContent = now;
      if (was && was !== now && !S.RM) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
    }
    $('balance').innerHTML = cfg.balance(c, left);
    S.emoji.setPlayers(G.preview ? [] : [['self', left], ['opponent', -left]].map(([id, side]) => ({ id: side > 0 ? 'black' : 'white', name: G.pvp ? SIDE[side] : side === G.me ? '你' : LEVELS[G.level], anchor: $(id), tip: $(id).querySelector('.player-mark'), canSend: G.pvp || side === G.me })));
    $('modeTag').textContent = G.pvp ? '雙人對戰' : '對戰鳩特'; $('modeLabel').textContent = G.preview ? cfg.sub : G.pvp ? '雙人對戰' : LEVELS[G.level];
    $('status').textContent = G.preview ? '選擇模式開始' : over ? (G.result.winner === 0 ? '和棋' : SIDE[G.result.winner] + '獲勝') : thinking ? '鳩特思考中' : G.pvp ? `輪到${SIDE[p.side]}` : aiSide() ? '輪到鳩特' : '輪到你了';
    $('note').textContent = over ? G.result.reason : cfg.note(p, sel);
    $('undoBtn').disabled = G.preview || over || thinking || !G.moves.length; $('hintBtn').disabled = !can(); $('resignBtn').disabled = G.preview || over;
    $('kifu').innerHTML = G.moves.map((m, i) => `<li class="${G.hist[i].side > 0 ? 'b' : 'w'}"><span class="num">${i + 1}</span><i class="dot"></i>${E.name(m)}${cfg.tag(G.hist[i + 1])}</li>`).join(''); $('kifu').scrollTop = 1e6;
    if (cfg.paint) cfg.paint({ p, sel, goals: OPT.guides ? goals : [], el: PTS });
  }
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  G = { hist: [E.start()], moves: [], elapsed: 0, preview: true, pvp: false, me: 1, level: OPT.level, over: false, thinking: false }; render(); S.fit(); showMenu();
};
