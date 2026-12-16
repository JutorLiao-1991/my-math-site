/* 鳩特拉密：單人對三位電腦的畫面與操作。規則全部交給 rummikub_core.js（同一份驗證，之後多人也共用）。
   草稿（draft）是純客戶端狀態：拖曳、點選、批次都只改草稿，按「出牌」才送核心驗證。 */
(function () {
  'use strict';
  const C = window.RummikubCore;
  const $ = (s) => document.querySelector(s);
  const BOTS = [
    { name: '幼年小鳩', stage: '幼年', level: 'easy', rc: '#4a9a5b' },
    { name: '青年小特', stage: '青年', level: 'normal', rc: '#3b78c4' },
    { name: '成年小廖', stage: '成年', level: 'normal', rc: '#b8892b' },   /* 成年 = 困難，桌面重組 AI 在第 5 段接上 */
  ];
  const SHAPES = ['◆', '▲', '●', '■'];                 /* 顏色輔助記號：黑◆ 藍▲ 紅● 橘■ */
  const NUMCOL = 12;                                   /* meld 內縮：padding4 + border2，雙邊 */
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clone = (t) => t.map((m) => m.slice());
  const sig = (m) => m.slice().sort((a, b) => a - b).join(',');

  let G, view, draft, hist = [], order = [], phase = 'idle', run = 0;
  let sel = new Set(), marks = new Set(), markMode = false, sortMode = '789';
  let fresh = new Set(), thinking = -1, lastAct = ['', '', '', ''], dragIds = new Set(), dg = null, results = null;

  /* ───────── 排序（理牌） ───────── */
  function sortHand(ids, mode) {
    const key = (id) => C.isJoker(id) ? 1e6 + id : mode === '789' ? C.colorOf(id) * 100 + C.numOf(id) : C.numOf(id) * 10 + C.colorOf(id);
    return ids.slice().sort((a, b) => key(a) - key(b) || a - b);
  }
  function syncOrder() {
    const h = new Set(G.hands[0]);
    order = order.filter((id) => h.has(id));
    const have = new Set(order);
    for (const id of G.hands[0]) if (!have.has(id)) order.push(id);
  }

  /* ───────── 開局與回合 ───────── */
  function start() {
    run++;
    G = C.newGame({ players: 4, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0 });
    order = sortHand(G.hands[0], sortMode); marks.clear(); sel.clear(); fresh.clear(); lastAct = ['', '', '', ''];
    closeModal(); beginHuman(); render({ from: $('#pool').getBoundingClientRect(), stagger: true });
  }
  function beginHuman() {
    syncOrder();
    view = { table: clone(G.table), hand: G.hands[0].slice(), iceBroken: G.iceBroken[0] };
    draft = { table: clone(view.table), hand: order.slice() };
    hist = []; sel.clear(); phase = 'human';
  }
  const inDraft = (id) => draft.hand.includes(id) || draft.table.some((m) => m.includes(id));
  const origSigs = () => new Set(view.table.map(sig));
  const isLocked = (m) => !view.iceBroken && origSigs().has(sig(m));
  const pushHist = () => { hist.push(JSON.stringify(draft)); if (hist.length > 30) hist.shift(); };

  /* 把 ids 移到 target：{hand} | {meld:陣列參照} | {fresh:true} */
  function moveTo(ids, target) {
    ids = [...new Set(ids)].filter(inDraft);
    if (!ids.length) return;
    const handSet = new Set(view.hand), bad = new Set();
    const where = (id) => draft.table.find((m) => m.includes(id));
    for (const id of ids) { const m = where(id); if (m && isLocked(m)) bad.add(id); }
    if (target.hand) for (const id of ids) if (!handSet.has(id)) bad.add(id);     /* 桌牌不可拖回手牌 */
    if (target.meld && isLocked(target.meld)) ids.forEach((id) => bad.add(id));    /* 破冰前不可加進桌上原有牌組 */
    if (bad.size) { shake([...bad].length === ids.length ? ids : [...bad]); return false; }
    pushHist();
    let dest;
    if (target.meld) dest = target.meld; else if (target.fresh) { dest = []; draft.table.push(dest); }
    for (const id of ids) {
      draft.hand = draft.hand.filter((x) => x !== id);
      for (const m of draft.table) { const i = m.indexOf(id); if (i >= 0) m.splice(i, 1); }
    }
    if (target.hand) draft.hand.push(...ids); else dest.push(...ids);
    draft.table = draft.table.filter((m) => m.length);
    sel.clear(); order = draft.hand.slice();
    return true;
  }
  function shake(ids) {
    for (const id of ids) document.querySelectorAll(`.tile[data-id="${id}"]`).forEach((e) => { e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); });
  }

  /* ───────── 渲染（含 FLIP 動畫） ───────── */
  function tileHTML(id, num, extra = '') {
    const cls = ['tile'];
    if (C.isJoker(id)) cls.push('jk', id === 104 ? 'jr' : 'jb'); else cls.push('c' + C.colorOf(id));
    if (sel.has(id)) cls.push('sel'); if (marks.has(id)) cls.push('mark');
    if (fresh.has(id)) cls.push('fresh'); if (dragIds.has(id)) cls.push('drag');
    const inner = C.isJoker(id)
      ? `<svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg>${num ? `<span class="jn">${num}</span>` : ''}`
      : `<b>${C.numOf(id)}</b><i>${SHAPES[C.colorOf(id)]}</i>`;
    return `<div class="${cls.join(' ')} ${extra}" data-id="${id}">${inner}</div>`;
  }
  function meldHTML(m, i, status, locked) {
    let ids = m, nums = {};
    if (status !== 'bad') { const L = C.layoutMeld(m); if (L) { ids = L.map((x) => x.id); L.forEach((x) => { nums[x.id] = x.num; }); } }
    return `<div class="meld ${status === 'bad' ? 'bad' : status === 'valid' ? 'valid' : ''} ${locked ? 'locked' : ''}" data-mi="${i}">${status === 'bad' ? '<span class="bang">!</span>' : ''}<button type="button" class="plus" data-plus="${i}" aria-label="加入此組">+</button>${ids.map((id) => tileHTML(id, nums[id])).join('')}</div>`;
  }

  function snapshot() { const m = new Map(); document.querySelectorAll('.tile[data-id]').forEach((e) => { if (!e.closest('#ghost')) m.set(+e.dataset.id, e.getBoundingClientRect()); }); return m; }

  function render(o = {}) {
    const before = o.noAnim ? new Map() : snapshot();
    const human = phase === 'human' && draft;
    const handIds = human ? draft.hand : order.filter((id) => G.hands[0].includes(id));
    const tableMelds = human ? draft.table : G.table;
    const an = human ? C.checkDraft(view, draft) : null;

    $('#poolN').textContent = G.pool.length;
    $('#opps').innerHTML = BOTS.map((b, k) => {
      const p = k + 1, turn = G.status === 'playing' && G.turn === p;
      return `<div class="opp ${turn ? 'turn' : ''}" data-p="${p}"><span class="av" style="--rc:${b.rc}"><svg viewBox="0 0 956 936"><use href="#jt"/></svg></span><span class="nm">${b.name}<small>${G.hands[p].length} 張${lastAct[p] ? '・' + lastAct[p] : ''}${thinking === p ? '<span class="dots"></span>' : ''}</small></span>${G.iceBroken[p] ? '<span class="ck" title="已破冰">✓</span>' : ''}</div>`;
    }).join('');
    $('#melds').innerHTML = tableMelds.map((m, i) => {
      const st = an ? an.melds[i].status : 'valid';
      return meldHTML(m, i, st, human && isLocked(m));
    }).join('');
    $('#hand').innerHTML = handIds.map((id) => tileHTML(id)).join('');
    $('#hand').classList.toggle('mine', !!human);
    document.body.classList.toggle('hasSel', human && sel.size > 0);

    /* 破冰進度條：只在還沒破冰時顯示 */
    const ice = $('#ice'), broken = G.iceBroken[0];
    ice.classList.toggle('off', broken);
    const pts = an && an.ice ? an.ice.points : 0;
    $('#ice .bar i').style.width = Math.min(100, pts / C.RULES.iceBreakPoints * 100) + '%';
    $('#iceTxt').textContent = broken ? '' : `破冰 ${Math.min(pts, 99)}/${C.RULES.iceBreakPoints}`;

    /* 按鈕 */
    const canDraw = human && an.canDraw;
    $('#bDraw').disabled = !canDraw; $('#bDraw').textContent = G.pool.length ? '抽牌' : '跳過';
    $('#bSubmit').disabled = !(human && an.canSubmit);
    $('#bUndo').disabled = !(human && hist.length);
    $('#bReset').disabled = !(human && !an.canDraw);
    $('#bSort').disabled = !human; $('#bSort').textContent = '理牌' + sortMode;
    $('#bMark').classList.toggle('on', markMode); $('#bMark').textContent = markMode ? '停止標註' : '標註';
    $('#bUnmark').disabled = !marks.size;

    fit(handIds.length, tableMelds);
    flip(before, o);
  }

  /* 手牌固定大尺寸；桌面依牌數自動縮放 */
  function fit(n, melds) {
    const hand = $('#hand'), tbl = $('#table');
    const W = hand.clientWidth - 16, g = 4, rg = 6;
    let tw = 30, rows = 3;
    for (let t = 54; t >= 30; t--) { const per = Math.max(1, Math.floor((W + g) / (t + g))); const r = Math.ceil(n / per); if (r <= 2) { tw = t; rows = Math.max(2, r); break; } tw = t; rows = r; }
    const maxH = innerHeight * 0.36;
    hand.style.setProperty('--tw', tw + 'px');
    hand.style.height = Math.min(maxH, rows * (tw * 1.32 + rg) + 12 + 4) + 'px';
    hand.style.overflowY = rows * (tw * 1.32 + rg) > maxH ? 'auto' : 'hidden';
    const TW = tbl.clientWidth - 16, TH = tbl.clientHeight - 16 - 8;
    const gapX = 10, gapY = 12;
    const fits = (t) => {
      const th = t * 1.32 + NUMCOL;
      let x = 0, r = 1;
      for (const m of melds) {
        const w = m.length * t + (m.length - 1) * 2 + NUMCOL;
        if (w > TW) return false;
        if (x > 0 && x + gapX + w > TW) { r++; x = 0; }
        x += (x > 0 ? gapX : 0) + w;
      }
      return r * th + (r - 1) * gapY <= TH;
    };
    let best = 16;
    for (let t = 56; t >= 16; t--) if (fits(t)) { best = t; break; }
    tbl.style.setProperty('--tw', best + 'px');
  }

  function flip(before, o) {
    if (reduce) return;
    let k = 0;
    document.querySelectorAll('.tile[data-id]').forEach((e) => {
      if (e.closest('#ghost')) return;
      const id = +e.dataset.id, r1 = e.getBoundingClientRect();
      let r0 = before.get(id), delay = 0;
      if (!r0 && o.from) { r0 = o.from; if (o.stagger) delay = (k++) * 35; }
      if (!r0) return;
      const dx = r0.left - r1.left, dy = r0.top - r1.top, s = Math.max(.3, r0.width / r1.width);
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < .02) return;
      e.animate([{ transformOrigin: '0 0', transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: o.from && !before.get(id) ? .2 : 1 }, { transformOrigin: '0 0', transform: 'none', opacity: 1 }],
        { duration: 320, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    });
  }

  /* ───────── 拖曳（不用長按；拖到空白處成新牌組、拖到牌組加入、拖到手牌區收回） ───────── */
  function ghostFor(ids, srcEl) {
    const g = document.createElement('div'); g.id = 'ghost';
    const r = srcEl.getBoundingClientRect(); g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
    g.dataset.w = r.width; g.dataset.h = r.height;
    const c = srcEl.cloneNode(true); c.classList.remove('drag', 'sel', 'mark', 'fresh'); c.style.setProperty('--tw', r.width + 'px'); g.appendChild(c);
    if (ids.length > 1) { const em = document.createElement('em'); em.textContent = ids.length; g.appendChild(em); }
    document.body.appendChild(g); return g;
  }
  function endDrag() {
    const g = $('#ghost'); if (g) g.remove();
    document.querySelectorAll('.tile.drag').forEach((e) => e.classList.remove('drag'));
    dragIds = new Set(); dg = null;
  }
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('selectstart', (e) => e.preventDefault());
  document.addEventListener('pointerdown', (e) => {
    if (phase !== 'human' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target.closest('.tile'); if (!t || t.closest('#ghost')) return;
    endDrag(); dg = { id: +t.dataset.id, x0: e.clientX, y0: e.clientY, active: false, pid: e.pointerId, el: t, ids: [] };
  });
  window.addEventListener('pointermove', (e) => {
    if (!dg || e.pointerId !== dg.pid) return;
    if (!dg.active) {
      if (Math.hypot(e.clientX - dg.x0, e.clientY - dg.y0) < 8) return;
      dg.active = true;
      dg.ids = sel.has(dg.id) && sel.size > 1 ? [...sel].filter(inDraft) : [dg.id];
      dragIds = new Set(dg.ids);
      dg.ghost = ghostFor(dg.ids, dg.el);
      document.querySelectorAll('.tile').forEach((x) => { if (dragIds.has(+x.dataset.id) && !x.closest('#ghost')) x.classList.add('drag'); });
    }
    const w = +dg.ghost.dataset.w, h = +dg.ghost.dataset.h;
    dg.ghost.style.transform = `translate(${e.clientX - w / 2}px,${e.clientY - h * 0.8}px)`;
    e.preventDefault();
  }, { passive: false });
  const finish = (e, cancelled) => {
    if (!dg || (e && e.pointerId !== dg.pid)) return;
    const d = dg;
    try {
      if (d.active && !cancelled) {
        const g = $('#ghost'); if (g) g.style.display = 'none';
        const el = document.elementFromPoint(e.clientX, e.clientY);
        const meldEl = el && el.closest('.meld');
        endDrag();
        if (phase === 'human') {
          if (meldEl) moveTo(d.ids, { meld: draft.table[+meldEl.dataset.mi] });
          else if (el && el.closest('#hand')) moveTo(d.ids, { hand: true });
          else if (el && el.closest('#table')) moveTo(d.ids, { fresh: true });
          render();
        }
      } else if (!d.active && !cancelled) { endDrag(); tap(d.id); }
      else endDrag();
    } finally { endDrag(); }
  };
  window.addEventListener('pointerup', (e) => finish(e, false));
  window.addEventListener('pointercancel', (e) => finish(e, true));
  window.addEventListener('blur', () => { if (dg) { endDrag(); render({ noAnim: true }); } });
  document.addEventListener('visibilitychange', () => { if (dg) { endDrag(); render({ noAnim: true }); } });
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && dg) { endDrag(); render({ noAnim: true }); } });

  function tap(id) {
    if (markMode) { marks.has(id) ? marks.delete(id) : marks.add(id); render({ noAnim: true }); return; }
    if (phase !== 'human') return;
    const m = draft.table.find((x) => x.includes(id));
    if (m && isLocked(m)) { shake([id]); return; }
    sel.has(id) ? sel.delete(id) : sel.add(id);
    render({ noAnim: true });
  }

  /* ───────── 按鈕與點選操作 ───────── */
  document.addEventListener('click', (e) => {
    const plus = e.target.closest('.plus');
    if (plus && phase === 'human') { moveTo([...sel], { meld: draft.table[+plus.dataset.plus] }); render(); return; }
    const act = e.target.closest('[data-act]');
    if (act) return action(act.dataset.act);
    if (phase !== 'human' || !sel.size || e.target.closest('.tile,.meld')) return;
    if (e.target.closest('#table')) { moveTo([...sel], { fresh: true }); render(); }
    else if (e.target.closest('#hand')) { moveTo([...sel], { hand: true }); render(); }
  });
  function action(a) {
    if (a === 'rules') return showRules();
    if (a === 'restart') return confirmRestart();
    if (a === 'mark') { markMode = !markMode; return render({ noAnim: true }); }
    if (a === 'unmark') { marks.clear(); return render({ noAnim: true }); }
    if (phase !== 'human') return;
    if (a === 'sort') { sortMode = sortMode === '789' ? '777' : '789'; draft.hand = sortHand(draft.hand, sortMode); order = draft.hand.slice(); return render(); }
    if (a === 'undo') { if (hist.length) { draft = JSON.parse(hist.pop()); sel = new Set([...sel].filter(inDraft)); order = draft.hand.slice(); render(); } return; }
    if (a === 'reset') { pushHist(); draft = { table: clone(view.table), hand: order.slice() }; draft.hand = sortHand(view.hand, sortMode); order = draft.hand.slice(); sel.clear(); return render(); }
    if (a === 'submit') return submit();
    if (a === 'draw') return humanDraw();
  }
  async function submit() {
    const an = C.checkDraft(view, draft); if (!an.canSubmit) return;
    const r = C.applyPlay(G, { table: draft.table.filter((m) => m.length), hand: draft.hand });
    if (!r.ok) { shake(draft.hand.slice(0, 1)); return; }
    G = r.state; draft = null; sel.clear(); fresh = new Set(an.played); syncOrder(); lastAct[0] = '';
    render(); setTimeout(() => { fresh.clear(); }, 1500);
    await afterHuman();
  }
  async function humanDraw() {
    if (!C.checkDraft(view, draft).canDraw) return;
    const my = run, rect = $('#pool').getBoundingClientRect(), t = G.pool.length ? G.pool[G.pool.length - 1] : null;
    G = C.applyDraw(G); draft = null; sel.clear(); syncOrder();
    render({ from: rect, noAnim: false });                  /* 抽牌立刻進手牌，飛入動畫播完才換電腦 */
    await sleep(reduce ? 50 : 520); if (my !== run) return;
    await afterHuman();
  }
  async function afterHuman() {
    const my = run;
    if (G.status === 'finished') return over();
    phase = 'bots'; render({ noAnim: true });
    while (G.status === 'playing' && G.turn !== 0) { await botTurn(); if (my !== run) return; }
    if (G.status === 'finished') return over();
    beginHuman(); render({ noAnim: true });
  }
  async function botTurn() {
    const my = run, p = G.turn, b = BOTS[p - 1];
    thinking = p; render({ noAnim: true });
    await sleep(700 + Math.random() * 600); if (my !== run) return;
    let mv; try { mv = C.aiChooseMove(C.viewOf(G, p), b.level); } catch (_) { mv = { action: 'draw' }; }
    thinking = -1;
    const rect = document.querySelector(`.opp[data-p="${p}"]`).getBoundingClientRect();
    const old = new Set(G.table.flat());
    let r = mv.action === 'play' ? C.applyPlay(G, mv) : { ok: false };
    if (r.ok) { G = r.state; fresh = new Set(G.table.flat().filter((id) => !old.has(id))); lastAct[p] = `出${fresh.size}`; }
    else { G = C.applyDraw(G); fresh = new Set(); lastAct[p] = '抽牌'; }
    render({ from: rect });
    await sleep(reduce ? 50 : 900); if (my !== run) return;
    const f = fresh; setTimeout(() => { if (fresh === f) { fresh = new Set(); document.querySelectorAll('.tile.fresh').forEach((e) => e.classList.remove('fresh')); } }, 600);
  }

  /* ───────── 結算、規則、對話框 ───────── */
  function modal(html) { const m = $('#modal'); m.innerHTML = `<div class="sheet">${html}</div>`; m.hidden = false; }
  function closeModal() { $('#modal').hidden = true; }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') closeModal(); });
  function over() {
    phase = 'over'; render({ noAnim: true });
    const d = C.scoreRound(G.hands, G.winner), names = ['你', ...BOTS.map((b) => b.name)];
    const rows = names.map((n, i) => `<tr class="${i === G.winner ? 'w' : ''}"><td>${n}${i === G.winner ? ' 勝' : ''}</td><td>${C.handPoints(G.hands[i])}</td><td class="${d[i] >= 0 ? 'pos' : 'neg'}">${d[i] > 0 ? '+' : ''}${d[i]}</td></tr>`).join('');
    const mine = G.winner === 0;
    setTimeout(() => modal(`${mine ? '<div class="stamp"><svg viewBox="0 0 956 936"><use href="#jt"/></svg><b>勝</b></div>' : ''}<h2>${mine ? '你贏了' : names[G.winner] + ' 獲勝'}</h2>${G.stalemate ? '<p>牌堆用完、沒人能出牌：剩牌點數最低者獲勝。</p>' : ''}<table class="res"><tr><th></th><th>剩牌點數</th><th>本局</th></tr>${rows}</table><div class="row"><button class="pri" data-do="again">再來一局</button><a href="../index.html"><button type="button">回首頁</button></a></div>`), 500);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-do]'); if (!b) return; if (b.dataset.do === 'again') start(); if (b.dataset.do === 'cancel') closeModal(); });
  function confirmRestart() { if (phase === 'over') return start(); modal(`<h2>重新開始？</h2><p>目前這一局會結束，重新發牌。</p><div class="row"><button class="pri" data-do="again">重新開始</button><button type="button" data-do="cancel">繼續玩</button></div>`); }
  function showRules() {
    modal(`<h2>🦔 鳩特拉密規則</h2><ul>
      <li>每人 14 張。把牌排成<b>順子</b>（同色連號，至少 3 張）或<b>同號組</b>（同數字不同色，3～4 張）。</li>
      <li>黑紅兩張<b>鳩特 Joker</b> 可替代任何牌，剩牌計 30 點。</li>
      <li><b>破冰</b>：第一次出牌，只能用自己手牌組成新牌組，合計要 30 點以上；破冰前不能動桌上的牌。</li>
      <li>破冰後可以拆、併桌上的牌重新排列，但桌上的牌不能收回手裡，結束時每組都要合法。</li>
      <li>不出牌就抽 1 張。先把手牌出完的人獲勝，其他人扣剩牌點數、贏家加總（零和）。</li>
      <li><b>操作</b>：拖牌到桌面空白處＝新牌組，拖到牌組上＝加入；也可以點選多張牌，再點牌組右上角的 <b>+</b>。橘色「!」表示那一組還不合法。</li></ul>
      <div class="row"><button class="pri" data-do="cancel">知道了</button></div>`);
  }

  window.addEventListener('resize', () => { if (G) render({ noAnim: true }); });
  window.JutorRummikub = { start, debugSetHand(ids) { G.hands[0] = ids.slice(); order = ids.slice(); beginHuman(); render({ noAnim: true }); }, get state() { return { G, draft, view, phase }; }, moveTo, render };
  start();
})();
