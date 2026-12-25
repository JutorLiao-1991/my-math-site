/* 兩人棋共用流程（黑白棋、西瓜棋）：對戰鳩特／同機雙人／線上對決／新手教學，悔棋、提示、認輸、重開、續局與結算。
   cfg：engine 規則引擎、worker 引擎檔名、points 棋點座標、piece 一枚棋子的 HTML、balance 比分條、
        after 走完一步後的演出與音效（回傳演出毫秒數）、paint 每次重畫後的補充、tally 結算圖、margin 登榜紀錄的附加數字，其餘是文字。 */
window.BoardDuel = function (cfg) {
  'use strict';
  const E = cfg.engine, LEVELS = ['嬰兒鳩特', '幼年鳩特', '青年鳩特', '成年鳩特', '大師鳩特'];
  const INFO = cfg.levelInfo, SIDE = { '1': '黑方', '-1': '白方' };
  let G = null, sel = -1, epoch = 0, worker = null, tip = null, busyUntil = 0;
  const S = window.BoardShell({ key: cfg.key, sound: cfg.sound, title: cfg.title, rules: cfg.rules, cover: cfg.cover, icon: cfg.icon, rank: cfg.rank, defaults: { level: 1, side: 1 }, game: () => G && !G.preview ? G : null, render, pick, action, onEmoji: e => { if (G && G.net) N.emoji(e); } });
  const { $, LS, OPT } = S, pos = () => G.hist[G.hist.length - 1], wait = ms => new Promise(r => setTimeout(r, ms));
  const blank = o => ({ hist: [E.start()], moves: [], elapsed: 0, over: false, thinking: false, pvp: false, me: 1, level: OPT.level, ...o }), local = () => G && !G.preview && !G.over && !G.tut && !G.net; // local：可以存檔續局的單機對局

  /* ---------- 新手教學、線上對決：流程各在自己的模組，這裡只負責把棋步擺出來 ---------- */
  const T = window.BoardTutorials.Tutor({ S, key: cfg.key, engine: E, host: {
    start: 'setup', render: () => { render(); S.fit(); }, quit: () => { reset(); showMenu(); },
    load(n) { cancel(); still(); const hist = [E.start()], moves = T.list.slice(0, n); for (const m of moves) hist.push(E.play(hist[hist.length - 1], m)); G = blank({ hist, moves, tut: true }); },
    async play(m) { const g = G; if (pos().side !== 1) await wait(S.RM ? 0 : 550); if (G !== g) return; const ms = commit(m); await wait(S.RM ? 0 : ms + 150); } // 等的時候可能已經跳段、離開或開了新局
  } });
  const N = window.BoardOnline({ S, key: cfg.key, engine: E, host: {
    log: () => G.moves.map(N.O.enc).join(''), render: g => { if (!G.net) return; if (g) G.bots = g.seats.filter(s => s.ctl === 'b').map(s => s.p); render(); }, reset, menu: showMenu, confirm: confirmBox, emojiId: s => s.p > 0 ? 'black' : 'white',
    begin(g, me) { cancel(); still(); S.clearEmoji(); G = blank({ net: true, bots: [], me: g.seats[me].p, names: { [g.seats[0].p]: g.seats[0].n, [g.seats[1].p]: g.seats[1].n } }); this.load(g); S.sfx('start'); S.fit(); },
    load(g) { const v = N.O.replay(g); cancel(); still(); G.hist = v.hist; G.moves = v.moves; render(); },
    async apply(a, g) { const was = G; await wait(Math.max(0, busyUntil + 60 - performance.now())); if (G !== was) return; const mine = pos().side === G.me, ms = commit(parseInt(a, 36)); if (mine && g.status === 'playing' && g.seats.find(s => s.p === G.me).ctl === 'h') S.toast('時間到，自動幫你走了一步'); await wait(S.RM ? 0 : ms); },
    end(g) { const w = g.win < 0 ? 0 : g.seats[g.win].p, o = w === G.me ? '對手' : '你'; finish(w, { win: () => N.O.replay(g).over.text, draw: () => N.O.replay(g).over.text, resign: () => `${SIDE[-w]}認輸`, leave: () => `${o}離開房間`, drop: () => `${o}離線太久，判定離席` }[g.why]()); }
  } });
  S.routes.tut = T.action; S.routes.net = N.action;
  function still() { busyUntil = 0; $('points').style.setProperty('--wait', '0ms'); }
  function reset() { cancel(); still(); S.clearEmoji(); G = blank({ preview: true }); render(); S.fit(); }
  /* 現在可以下的棋：教學時只有棋譜那一步 */
  const moves = () => G.tut ? (T.want() === null ? [] : [T.want()]) : E.legal(pos());
  function choose(m) { if (G.tut) return T.hit(); if (!G.net) return commit(m); const n = G.moves.length; commit(m); N.send(N.O.enc(m), n); }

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
  const aiSide = () => !G.pvp && pos().side !== G.me, can = () => G && !G.preview && !G.over && !G.thinking && !aiSide() && (!G.tut || T.want() !== null) && (!G.net || N.free());
  async function settle() {
    if (!G || G.preview || G.over) return;
    if (G.net) return render(); // 連線時由伺服器的紀錄決定何時結束
    const r = E.status(pos(), G.hist); if (r.over) return finish(r.winner, r.reason);
    render(); if (G.tut) return; if (!aiSide() || G.thinking) return;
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
    if (!G.pvp && before.side !== G.me && after.side === G.me && !G.over) setTimeout(() => { if (G === g && !g.over && pos() === after && (G.net || !S.paused())) S.sfx('turn'); }, ms + 120);
    return ms;
  }
  function pick(s) {
    if (!G || G.preview || G.over) return; if (!can()) return G.tut ? T.miss() : S.toast(G.net && !aiSide() ? '連線中，請稍等' : '等對方走完再換你');
    const p = pos(), ms = moves();
    if (G.tut) { // 教學：點錯不推進，說出該點哪裡
      const [a, b] = E.name(ms[0]).split('→'), at = cfg.oneTap ? ms[0] : sel < 0 ? E.from(ms[0]) : E.to(ms[0]);
      if (s !== at && s !== sel) return T.miss(cfg.oneTap ? `請點發亮的 ${a}` : sel < 0 ? `請先點發亮的 ${a} 號棋子` : `請點發亮的 ${b} 號空點`);
    }
    if (cfg.oneTap) { if (ms.includes(s)) return choose(s); if (!p.b[s]) { S.sfx('error'); S.toast('這裡夾不到對方的棋子，不能下'); } return; }
    if (p.b[s] === p.side) { sel = sel === s ? -1 : s; S.sfx('select'); if (sel >= 0 && !ms.some(m => E.from(m) === s)) { sel = -1; S.toast('這枚棋旁邊沒有空位'); } return render(); }
    if (sel >= 0) { const m = ms.find(x => E.from(x) === sel && E.to(x) === s); if (m !== undefined) return choose(m); if (!p.b[s]) { S.sfx('error'); S.toast('只能沿著線走到相鄰的空點'); } }
  }
  function newGame(o) { cancel(); S.clearEmoji(); still(); G = blank(o); S.hideModal(); S.sfx('start'); save(); render(); S.fit(); settle(); }
  const startAI = () => newGame({ level: OPT.level, me: OPT.side || (Math.random() < .5 ? 1 : -1) }), startPvp = () => newGame({ pvp: true });
  function save() { if (local()) LS.set('save', { v: 1, moves: G.moves, pvp: G.pvp, me: G.me, level: G.level, elapsed: G.elapsed, help: G.help }); }
  function load() {
    const s = LS.get('save', null); if (!s || s.v !== 1) return null;
    try { const hist = [E.start()]; for (const m of s.moves) hist.push(E.play(hist[hist.length - 1], m)); return { hist, moves: s.moves, pvp: !!s.pvp, me: s.me === -1 ? -1 : 1, level: Math.min(4, Math.max(0, s.level | 0)), elapsed: +s.elapsed || 0, help: !!s.help, over: false, thinking: false }; } catch (e) { LS.del('save'); return null; }
  }
  /* 悔棋：雙人收回一步；對電腦收回到你上一次落子之前 */
  function undo() {
    if (!local() || G.thinking) return;
    let n = G.moves.length - 1; if (!G.pvp) while (n >= 0 && G.hist[n].side !== G.me) n--;
    if (n < 0) return S.toast('還沒有可以悔的棋'); cancel(); G.moves.length = n; G.hist.length = n + 1; G.help = true; still(); save(); S.sfx('undo'); settle();
  }
  async function hint() {
    if (!can() || !local()) return; const g = G, e = ++epoch; S.toast('想一想…');
    const m = await ask(pos(), { level: 3, history: G.hist.slice(0, -1), time: 900 }); if (e !== epoch || G !== g || !can()) return;
    tip = m; G.help = true; save(); sel = cfg.oneTap ? -1 : E.from(m); render(); S.sfx('hint'); S.toast('建議：' + E.name(m));
  }
  function finish(winner, reason, quit) {
    if (G.over) return; cancel(); G.over = true; G.result = { winner, reason }; if (!G.pvp && !G.tut && !G.net) G.rank = { r: winner === 0 ? 'd' : winner === G.me ? 'w' : 'l', l: G.level, x: cfg.margin(cfg.score(pos()), G.me), quit, help: G.help }; // 只有對電腦的對局能登榜
    if (!G.tut && !G.net) LS.del('save'); if (!G.pvp && !G.tut && !G.net) S.record(G.level, winner === 0 ? 'd' : winner === G.me ? 'w' : 'l');
    render(); const g = G, hold = Math.max(1000, busyUntil + 450 - performance.now()), good = winner === 0 ? 'draw' : G.pvp || winner === G.me ? 'win' : 'lose';
    setTimeout(() => { if (G !== g) return; S.sfx(good); if (G.net) N.close(); if (!S.modalOpen()) showFinish(); }, S.RM ? 100 : hold);
  }
  function showFinish() {
    if (G.tut) return T.finish('你走完一整盤的結局了！換你自己下一盤試試。', G.result.reason, cfg.tally(pos(), cfg.score(pos())));
    const w = G.result.winner, cls = w === 0 ? 'draw' : G.pvp || w === G.me ? 'win' : 'lose', big = w === 0 ? '和棋' : G.pvp ? (w > 0 ? '黑勝' : '白勝') : w === G.me ? '勝利' : '敗北', c = cfg.score(pos());
    const say = w === 0 ? '旗鼓相當，誰也不讓誰！' : G.pvp ? '這一盤下得精彩，換邊再來？' : w === G.me ? cfg.cheer[0] : cfg.cheer[1];
    S.modal(`<div class="finish ${cls}"><small class="eyebrow">${cfg.title}・對局結束</small><h2 id="modalTitle" class="finish-title">${big}</h2>
      <div class="hog"><span aria-hidden="true">🦔</span><p>${say}</p></div>${cfg.tally(pos(), c)}<p class="reason">${G.result.reason}</p>
      <div class="stats"><div class="stat"><b>${c.black}：${c.white}</b><small>黑子：白子</small></div><div class="stat"><b>${G.moves.length}</b><small>雙方合計手數</small></div><div class="stat"><b>${S.fmt(G.elapsed)}</b><small>對局用時</small></div></div><div id="lbClaim"></div>
      <div class="actions"><button data-act="close">查看棋局</button>${G.net ? '<button class="pri" data-act="netroom">回房間再來一局</button><button data-act="netleave">離開房間</button>' : '<button class="pri" data-act="again">再下一局</button><button data-act="menu">選單</button>'}</div></div>`, 'result');
    if (G.rank) S.claim(G.rank);
  }
  function showMenu() {
    if (N.active) return N.menu(); if (T.on) { T.stop(); reset(); }
    save(); const cur = local(), sv = cur ? G : load();
    S.menu([['setup', '對戰鳩特', '五級電腦'], ['pvp', '雙人對戰', '同一台輪流下'], ['netopen', '線上對決', '和朋友連線'], ['tutmenu', '新手教學', '開局與結局']],
      sv && [cur ? 'close' : 'resume', `${sv.pvp ? '雙人對戰' : LEVELS[sv.level]}・已下 ${sv.moves.length} 手`]);
  }
  function showSetup() {
    if (T.on) { T.stop(); reset(); }
    S.modal(`<h2 id="modalTitle">對戰鳩特</h2><h3>選擇對手</h3>${S.levels(LEVELS, OPT.level, LS.get('record', {}))}<p class="note">${INFO[OPT.level]}</p>
      <h3>你執哪一方</h3>${S.choice('side', [[1, '黑方・先手'], [-1, '白方・後手'], [0, '隨機']], OPT.side)}<div class="actions"><button data-act="menu">返回</button><button class="pri" data-act="startai">開始對局</button></div>`);
  }
  function confirmBox(title, text, act, label) { S.modal(`<h2 id="modalTitle">${title}</h2><p>${text}</p><div class="actions"><button data-act="close">繼續下棋</button><button class="danger" data-act="${act}">${label}</button></div>`); }
  function action(a, el) {
    const playing = local();
    if (a === 'menu') return showMenu();
    if (a === 'close') { if (N.active && G.preview) return; if (!G || G.preview) return showMenu(); S.hideModal(); return render(); }
    if (a === 'setup') return showSetup();
    if (a === 'set') { OPT[el.dataset.k] = Number(el.dataset.v); S.savePrefs(); return showSetup(); }
    if (a === 'startai') return startAI(); if (a === 'pvp') return startPvp();
    if (a === 'resume') { const s = load(); if (!s) return showMenu(); cancel(); G = s; S.hideModal(); S.sfx('start'); render(); S.fit(); return settle(); }
    if (a === 'undo') return undo(); if (a === 'hint') return hint();
    if (a === 'again') return G.pvp ? startPvp() : startAI();
    if (a === 'restart') { if (!G || G.preview) return showMenu(); return playing && G.moves.length ? confirmBox('重新開始', '目前這盤不會保留，確定要重開嗎？', 'again', '重開一局') : action('again'); }
    if (a === 'resign' && playing) return confirmBox('認輸', '確定要結束這盤對局嗎？', 'resignyes', '確定認輸');
    if (a === 'resignyes') { S.hideModal(); if (playing) finish(G.pvp ? -pos().side : -G.me, `${SIDE[G.pvp ? pos().side : G.me]}認輸`, true); }
  }

  /* ---------- 畫面 ---------- */
  $('points').innerHTML = cfg.points.map(([x, y], i) => `<button class="point" data-sq="${i}" style="left:${x}%;top:${y}%"></button>`).join('');
  const PTS = [...$('points').children], nm = side => G.pvp ? SIDE[side] : side === G.me ? '你' : G.net ? G.names[side] : G.tut ? '對手' : LEVELS[G.level];
  function render() {
    if (!G) return; const p = pos(), over = G.over, active = can() ? moves() : [], lastM = G.moves[G.moves.length - 1], c = cfg.score(p), left = G.pvp ? 1 : G.me, thinking = G.thinking;
    const goals = cfg.oneTap ? active : active.filter(m => E.from(m) === sel).map(E.to), movable = new Set(cfg.oneTap ? [] : active.map(E.from));
    $('board').dataset.side = p.side > 0 ? 'black' : 'white'; $('board').classList.toggle('over', over);
    PTS.forEach((el, i) => {
      const v = p.b[i], goal = goals.includes(i), tipHere = tip !== null && (cfg.oneTap ? tip === i : E.from(tip) === i || E.to(tip) === i);
      const isLast = lastM !== undefined && (cfg.oneTap ? lastM === i : E.from(lastM) === i || E.to(lastM) === i);
      el.className = 'point' + (v ? ' on' : '') + (goal && (OPT.guides || G.tut) ? ' target' : '') + (G.tut && (cfg.oneTap ? goal : sel < 0 ? movable.has(i) : goal) ? ' goal' : '') + (OPT.guides && sel < 0 && movable.has(i) ? ' movable' : '') + (sel === i ? ' selected' : '') + (isLast ? ' last' : '') + (tipHere ? ' goal' : '');
      if (String(v) !== el.dataset.v) { el.innerHTML = v ? cfg.piece(v) : ''; el.dataset.v = v; } // 只重畫有變的格子；過場動畫由 cfg.after 另外加
      el.setAttribute('aria-label', `${cfg.pointName(i)}，${v ? (v > 0 ? '黑子' : '白子') : '空'}${goal ? '，可以走' : movable.has(i) ? '，可以選' : ''}`);
    });
    /* 比分列：左邊是你（雙人時是黑方），右邊是對手 */
    for (const [id, side] of [['self', left], ['opponent', -left]]) {
      const box = $(id), turn = !over && !G.preview && p.side === side, bot = !G.pvp && side !== G.me, mark = side > 0 ? 'black' : 'white';
      box.classList.toggle('active', turn); box.classList.toggle('thinking', turn && thinking); box.classList.toggle('won', over && G.result.winner === side);
      if (box.dataset.side !== mark) { box.dataset.side = mark; box.querySelector('.player-mark').innerHTML = cfg.piece(side); }
      box.querySelector('b').textContent = nm(side); box.classList.toggle('gone', !!G.net && N.gone.includes(side));
      box.querySelector('small').innerHTML = G.net && G.bots.includes(side) ? '電腦代走' : turn ? (thinking ? '思考中<i class="dots"></i>' : '輪到') : (G.pvp ? '' : `${SIDE[side]}<i class="opt">・</i>`) + `<i class="${G.pvp ? '' : 'opt'}">${side > 0 ? '先手' : '後手'}</i>`;
      const n = box.querySelector('.tally'), was = n.textContent, now = String(side > 0 ? c.black : c.white); n.textContent = now;
      if (was && was !== now && !S.RM) { n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
    }
    $('balance').innerHTML = cfg.balance(c, left);
    S.emoji.setPlayers(G.preview || G.tut ? [] : [['self', left], ['opponent', -left]].map(([id, side]) => ({ id: side > 0 ? 'black' : 'white', name: nm(side), anchor: $(id), tip: $(id).querySelector('.player-mark'), canSend: G.pvp || side === G.me })));
    $('modeTag').textContent = G.tut ? '新手教學' : G.net ? '線上對決' : G.pvp ? '雙人對戰' : '對戰鳩特'; $('modeLabel').textContent = G.preview ? cfg.sub : G.pvp ? '雙人對戰' : G.tut ? '新手教學' : G.net ? '線上對決' : LEVELS[G.level];
    $('status').textContent = G.preview ? '選擇模式開始' : over ? (G.result.winner === 0 ? '和棋' : SIDE[G.result.winner] + '獲勝') : thinking ? '鳩特思考中' : G.pvp ? `輪到${SIDE[p.side]}` : aiSide() ? '輪到' + (G.net ? '對手' : '鳩特') : '輪到你了';
    $('note').textContent = over ? G.result.reason : G.net && N.notice || cfg.note(p, sel);
    if (G.tut && !over) { const x = T.text(); $('status').textContent = x.title; $('note').textContent = x.say; }
    $('undoBtn').disabled = !local() || thinking || !G.moves.length; $('hintBtn').disabled = !can(); $('resignBtn').disabled = G.preview || over;
    $('kifu').innerHTML = G.moves.map((m, i) => `<li class="${G.hist[i].side > 0 ? 'b' : 'w'}"><span class="num">${i + 1}</span><i class="dot"></i>${E.name(m)}${cfg.tag(G.hist[i + 1])}</li>`).join(''); $('kifu').scrollTop = 1e6;
    if (cfg.paint) cfg.paint({ p, sel, goals: OPT.guides || G.tut ? goals : [], el: PTS });
  }
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  G = blank({ preview: true }); render(); S.fit(); if (!N.resume()) showMenu();
};
