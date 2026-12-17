/* 鳩特拉密：單人對三位電腦的畫面與操作。規則全部交給 rummikub_core.js（同一份驗證，之後多人也共用）。
   草稿（draft）是純客戶端狀態：拖曳、點選、批次都只改草稿，按「出牌」才送核心驗證。
   手感重點：拖曳牌跟手（無延遲、不用 filter）、放下時從手指位置吸附進位（FLIP）、理牌／抽牌／出牌全部是 FLIP 位移。 */
(function () {
  'use strict';
  const C = window.RummikubCore, A = window.RummikubAudio, Hd = window.RummikubHard;
  const $ = (s) => document.querySelector(s);
  /* 三種難度的實際 AI 設定與頭像色；開局時三位對手各自選一種（可混搭），bots[] 存每位的 {id,name,...}，之後所有顯示與運算都只看 bots[]。
     幼年：找手牌牌組＋接牌，只用手牌 Joker 組新牌組（不取場上 Joker、不接 Joker）、不動桌面；青年：加上 Joker、重組桌面（每回合最多拆 3 組）；成年：最多拆 5 組；大師：最多拆 7 組。重組搜尋在 Web Worker */
  const LEVEL_CFG = {
    easy: { level: 'easy' },
    mid: { level: 'hard', maxDissolve: 3, opts: { timeLimitMs: 900, maxK: 3, candCap: 8, maxRounds: 3, maxDissolve: 3 } },
    hard: { level: 'hard', maxDissolve: 5, opts: { timeLimitMs: 1800, maxK: 5, candCap: 10, maxRounds: 4, maxDissolve: 5 } },
    master: { level: 'hard', maxDissolve: 7, opts: { timeLimitMs: 2600, maxK: 6, candCap: 12, maxRounds: 5, maxDissolve: 7 } },
  };
  const SEAT_RC = ['#b8892b', '#4a9a5b', '#3b78c4'];            /* 頭像色跟座位走（小廖／小鳩／小特） */
  let bots = [];
  function setBots(levels) { const names = C.botNames(levels); bots = levels.map((id, i) => ({ id, name: names[i], rc: SEAT_RC[i], ...LEVEL_CFG[id] })); }
  const SHAPES = ['◆', '▲', '●', '■'];                 /* 顏色輔助記號：黑◆ 藍▲ 紅● 橘■ */
  const PAD = 12;                                      /* meld 內縮：padding4 + border2，雙邊 */
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const clone = (t) => t.map((m) => m.slice());
  const sig = (m) => m.slice().sort((a, b) => a - b).join(',');
  const snd = (n) => { try { A && A.play(n); } catch (_) { /* */ } };
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  let G = null, view, draft, hist = [], order = [], phase = 'idle', run = 0;
  let NET = null, netV = -1, netKey = '';                /* 連線版轉接器（rummikub_online.js 設定）；null＝單人模式 */
  let sel = new Set(), marks = new Set(), markMode = false, sortMode = '789', drawn = new Set();
  let showT = null, showF = [], fresh = new Set(), thinking = -1, lastAct = ['', '', '', ''], dragIds = new Set(), dg = null;
  let rules = { ice: 30 };
  try { const r = JSON.parse(localStorage.getItem('rk_rules')); if (r && (r.ice === 0 || r.ice === 30)) rules = r; } catch (_) { /* 用預設 */ }

  /* ───────── 排序（理牌，任何時候都能切，電腦回合也可以） ───────── */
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

  /* ───────── 存檔（單局中途續玩）：每次牌局狀態改變就存一份，離開後可接續 ───────── */
  const SAVE = 'rk_save';
  function save() {
    if (NET) return;                                      /* 連線對局不寫單人存檔 */
    try {
      if (!G || G.status !== 'playing') { localStorage.removeItem(SAVE); return; }
      localStorage.setItem(SAVE, JSON.stringify({ v: 1, t: Date.now(), G, order, marks: [...marks], sortMode, lastAct, bots: bots.map((b) => b.id) }));
    } catch (_) { /* 存不了（無痕模式等）就算了 */ }
  }
  function loadSave() {                                   /* 讀出並檢查；壞掉或被改過的存檔一律丟棄 */
    try {
      const s = JSON.parse(localStorage.getItem(SAVE)); if (!s || s.v !== 1 || !s.G) return null;
      const g = s.G;
      if (g.players !== 4 || g.status !== 'playing' || !(g.turn >= 0 && g.turn < 4) || ![0, 30].includes(g.iceBreakPoints)) return null;
      if (![g.hands, g.pool, g.table, g.iceBroken].every(Array.isArray) || g.hands.length !== 4 || g.iceBroken.length !== 4) return null;
      const all = [...g.pool, ...g.table.flat(), ...g.hands.flat()];
      if (all.length !== C.RULES.tileCount || new Set(all).size !== all.length || !all.every(C.isTileId)) return null;
      if (!g.table.every((m) => Array.isArray(m) && C.isValidMeld(m))) return null;
      if (s.bots !== undefined && !C.botsComplete(s.bots)) return null;
      return s;
    } catch (_) { return null; }
  }
  function resume(s) {
    run++; G = s.G; rules = { ice: G.iceBreakPoints }; setBots(s.bots || ['easy', 'mid', 'hard']);
    sortMode = s.sortMode === '777' ? '777' : '789';
    order = (s.order || []).filter((id) => G.hands[0].includes(id));
    marks = new Set((s.marks || []).filter(C.isTileId)); lastAct = Array.isArray(s.lastAct) ? s.lastAct.slice(0, 4) : ['', '', '', ''];
    sel.clear(); fresh = new Set(); drawn = new Set(); thinking = -1; closeModal(); syncOrder();
    if (G.turn === 0) { beginHuman(); render({ noAnim: true }); } else runBots();
  }

  /* ───────── 困難 AI：運算放 Web Worker；逾時、出錯、不支援（例如 file://）一律退路 ───────── */
  let worker = null, workerBad = false, wseq = 0, wpend = null;
  function killWorker() { if (worker) { worker.terminate(); worker = null; } if (wpend) { clearTimeout(wpend.timer); wpend.resolve(null); wpend = null; } }
  function getWorker() {
    if (workerBad) return null;
    if (worker) return worker;
    try {
      worker = new Worker('rummikub_worker.js');
      worker.onmessage = (e) => { if (wpend && e.data.id === wpend.id) { clearTimeout(wpend.timer); const r = wpend.resolve; wpend = null; r(e.data.mv || null); } };
      worker.onerror = () => { workerBad = true; killWorker(); };
    } catch (_) { workerBad = true; worker = null; }
    return worker;
  }
  function hardMove(v, opts) {
    return new Promise((resolve) => {
      const w = getWorker();
      if (!w) { try { resolve(Hd.aiChooseMoveHard(v, { ...opts, timeLimitMs: Math.min(700, opts.timeLimitMs) })); } catch (_) { resolve(null); } return; }
      const id = ++wseq;
      const timer = setTimeout(() => { if (wpend && wpend.id === id) { killWorker(); } }, opts.timeLimitMs + 1100);      /* 逾時：砍掉 worker，改用普通 AI */
      wpend = { id, resolve, timer };
      w.postMessage({ id, view: v, opts });
    });
  }
  const chooseMove = (p, b) => pickMove(C.viewOf(G, p), b);
  async function pickMove(v, b) {
    const level = b.level;
    let mv = null;
    try { mv = level === 'hard' ? await hardMove(v, b.opts) : C.aiChooseMove(v, level); } catch (_) { mv = null; }
    if (!mv || (mv.action === 'play' && !C.validateTurn(v, mv).ok)) { try { mv = C.aiChooseMove(v, level === 'hard' ? 'normal' : level); } catch (_) { mv = { action: 'draw' }; } }
    return mv;
  }

  /* ───────── 開局與回合 ───────── */
  function start(r, levels) {
    if (!C.botsComplete(levels)) return false;               /* 三位對手都選好才能開局 */
    setBots(levels);
    if (r) rules = r;
    try { localStorage.setItem('rk_rules', JSON.stringify(rules)); } catch (_) { /* */ }
    run++; killWorker();
    G = C.newGame({ players: 4, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, iceBreakPoints: rules.ice });
    order = sortHand(G.hands[0], sortMode); marks.clear(); sel.clear(); fresh.clear(); drawn.clear(); lastAct = ['', '', '', ''];
    closeModal(); beginHuman(); render({ from: $('#pool').getBoundingClientRect(), stagger: true, dur: 420 });
    save(); snd('ident');
  }
  function beginHuman() {
    syncOrder();
    view = C.viewOf(G, 0); view = { table: clone(view.table), hand: view.hand.slice(), iceBroken: view.iceBroken, iceBreakPoints: view.iceBreakPoints };
    draft = { table: clone(view.table), hand: order.slice() };
    hist = []; sel.clear(); phase = 'human';
  }
  const inDraft = (id) => draft.hand.includes(id) || draft.table.some((m) => m.includes(id));
  const origSigs = () => new Set(view.table.map(sig));
  const isLocked = (m) => !view.iceBroken && origSigs().has(sig(m));
  const pushHist = () => { hist.push(JSON.stringify(draft)); if (hist.length > 30) hist.shift(); };

  /* 把 ids 移到 target：{hand} | {meld:陣列參照} | {fresh:true}；回傳是否成功 */
  function moveTo(ids, target) {
    ids = [...new Set(ids)].filter(inDraft);
    if (!ids.length) return false;
    const handSet = new Set(view.hand), bad = new Set();
    const where = (id) => draft.table.find((m) => m.includes(id));
    for (const id of ids) { const m = where(id); if (m && isLocked(m)) bad.add(id); }
    if (target.hand) for (const id of ids) if (!handSet.has(id)) bad.add(id);     /* 桌牌不可拖回手牌 */
    if (target.meld && isLocked(target.meld)) ids.forEach((id) => bad.add(id));    /* 破冰前不可加進桌上原有牌組 */
    if (bad.size) { shake(bad.size === ids.length ? ids : [...bad]); snd('error'); return false; }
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
    snd('place');
    return true;
  }
  function shake(ids) {
    for (const id of ids) document.querySelectorAll(`.tile[data-id="${id}"]`).forEach((e) => { if (e.closest('#ghost')) return; e.classList.remove('shake'); void e.offsetWidth; e.classList.add('shake'); });
  }

  /* ───────── 渲染（含 FLIP 動畫） ───────── */
  function tileHTML(id, num) {
    const cls = ['tile'];
    if (C.isJoker(id)) cls.push('jk', id === 104 ? 'jr' : 'jb'); else cls.push('c' + C.colorOf(id));
    if (sel.has(id)) cls.push('sel'); if (marks.has(id)) cls.push('mark'); if (drawn.has(id)) cls.push('newt');
    if (fresh.has(id)) cls.push('fresh'); if (dragIds.has(id)) cls.push('drag');
    const inner = C.isJoker(id)
      ? `<svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg>${num ? `<span class="jn">${num}</span>` : ''}`
      : `<b>${C.numOf(id)}</b><i>${SHAPES[C.colorOf(id)]}</i>`;
    return `<div class="${cls.join(' ')}" data-id="${id}">${inner}</div>`;
  }
  function meldHTML(m, i, status, locked, flag) {
    let ids = m, nums = {};
    if (status !== 'bad') { const L = C.layoutMeld(m); if (L) { ids = L.map((x) => x.id); L.forEach((x) => { nums[x.id] = x.num; }); } }
    return `<div class="meld ${status === 'bad' ? 'bad' : status === 'valid' ? 'valid' : ''} ${locked ? 'locked' : ''} ${flag || ''}" data-mi="${i}">${status === 'bad' ? '<span class="bang">!</span>' : ''}<button type="button" class="plus" data-plus="${i}" aria-label="加入此組">+</button>${ids.map((id) => tileHTML(id, nums[id])).join('')}</div>`;
  }
  function snapshot() { const m = new Map(); document.querySelectorAll('.tile[data-id]').forEach((e) => { if (!e.closest('#ghost')) m.set(+e.dataset.id, e.getBoundingClientRect()); }); return m; }

  function render(o = {}) {
    if (!G) return;
    const before = o.noAnim ? new Map() : snapshot();
    const human = phase === 'human' && draft, shown = (human || phase === 'sending') && draft;   /* sending：連線送出中，畫面保留草稿但不能操作 */
    const handIds = shown ? draft.hand : order.filter((id) => G.hands[0].includes(id));
    const tableMelds = shown ? draft.table : (showT || G.table);
    const an = shown ? C.checkDraft(view, draft) : null;

    $('#poolN').textContent = G.pool.length;
    $('#opps').innerHTML = bots.map((b, k) => {
      const p = k + 1, turn = G.status === 'playing' && G.turn === p;
      return `<div class="opp ${turn ? 'turn' : ''} ${b.off ? 'off' : ''}" data-p="${p}"><span class="av" style="--rc:${b.rc}"><svg viewBox="0 0 956 936"><use href="#jt"/></svg></span><span class="nm">${esc(b.name)}<small>${G.hands[p].length} 張${lastAct[p] ? '・' + lastAct[p] : ''}${thinking === p ? '<span class="dots"></span>' : ''}</small>${NET ? `<em class="tag" data-tag="${p}">${esc(b.tag || '')}</em>` : ''}</span>${G.iceBroken[p] && (!NET || G.iceBreakPoints) ? '<span class="ck" title="已破冰">✓</span>' : ''}</div>`;
    }).join('');
    $('#melds').innerHTML = tableMelds.map((m, i) => meldHTML(m, i, an ? an.melds[i].status : showT && showF[i] === 'brk' ? '' : 'valid', shown && isLocked(m), showT ? showF[i] : '')).join('');
    $('#hand').innerHTML = handIds.map((id) => tileHTML(id)).join('');
    $('#hand').classList.toggle('mine', !!human);
    document.body.classList.toggle('hasSel', !!human && sel.size > 0);

    /* 破冰進度條：只在還沒破冰、且規則有點數門檻時顯示 */
    const need = G.iceBreakPoints, broken = G.iceBroken[0];
    $('#ice').classList.toggle('off', broken || need === 0);
    const pts = an && an.ice ? an.ice.points : 0;
    $('#ice .bar i').style.width = Math.min(100, need ? pts / need * 100 : 0) + '%';
    $('#iceTxt').textContent = broken || !need ? '' : `破冰 ${Math.min(pts, 99)}/${need}`;

    chrome(an, human);
    fit(handIds.length, tableMelds);
    flip(before, o);
  }
  function chrome(an, human) {
    $('#bDraw').disabled = !(human && an.canDraw); $('#bDraw').textContent = G.pool.length ? '抽牌' : '跳過';
    $('#bSubmit').disabled = !(human && an.canSubmit);
    $('#bUndo').disabled = !(human && hist.length);
    $('#bReset').disabled = !(human && !an.canDraw);
    $('#bSort').textContent = '理牌' + sortMode;                         /* 理牌隨時可切，電腦回合也行 */
    $('#bMark').classList.toggle('on', markMode); $('#bMark').textContent = markMode ? '停止標註' : '標註';
    $('#bUnmark').disabled = !marks.size;
    $('#bSnd').textContent = A && A.muted ? '🔇' : '🔊';
    $('#bRestart').textContent = NET ? '離開' : '重開';
  }

  /* 手牌固定大尺寸；桌面依牌數自動縮放。直放：手牌區高度由牌數決定；橫放（左右並排）：手牌區吃滿右側高度 */
  const SIDE = matchMedia('(orientation:landscape) and (max-height:520px)');
  function fit(n, melds) {
    const hand = $('#hand'), tbl = $('#table');
    const W = hand.clientWidth - 16, g = 4, rg = 6;
    const rowsAt = (t) => Math.ceil(n / Math.max(1, Math.floor((W + g) / (t + g))));
    const hOf = (t, r) => r * (t * 1.32 + rg) + 20;
    let tw = 30, overflow = false;
    if (SIDE.matches) {
      hand.style.height = '';
      const H = hand.clientHeight;
      tw = 0; for (let t = 54; t >= 30; t--) if (hOf(t, rowsAt(t)) <= H) { tw = t; break; }
      if (!tw) { tw = 30; overflow = true; }
    } else {
      const maxH = innerHeight * 0.36;
      let t2 = 0; for (let t = 54; t >= 30; t--) if (rowsAt(t) <= 2) { t2 = t; break; }
      let t3 = 0; for (let t = 54; t >= 30; t--) if (rowsAt(t) <= 3 && hOf(t, 3) <= maxH) { t3 = t; break; }
      if (t2 >= 38) tw = t2; else if (t3) tw = t3; else { tw = 30; overflow = hOf(30, rowsAt(30)) > maxH; }
      const rows = Math.max(2, Math.min(rowsAt(tw), 6));
      hand.style.height = Math.min(maxH, hOf(tw, rows)) + 'px';
    }
    hand.style.setProperty('--tw', tw + 'px');
    hand.style.overflowY = overflow ? 'auto' : 'hidden';
    const TW = tbl.clientWidth - 16, TH = tbl.clientHeight - 16 - 8;
    const gapX = 10, gapY = 12;
    const fits = (t) => {
      const th = t * 1.32 + PAD;
      let x = 0, r = 1;
      for (const m of melds) {
        const w = m.length * t + (m.length - 1) * 2 + PAD;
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

  /* FLIP：舊位置 → 新位置。o.fromMap（放下時的手指位置）優先；o.from 給「新出現的牌」（發牌、抽牌、電腦出牌）；o.wave 給理牌的波浪延遲 */
  function flip(before, o) {
    if (reduce) return;
    let k = 0;
    document.querySelectorAll('.tile[data-id]').forEach((e) => {
      if (e.closest('#ghost')) return;
      const id = +e.dataset.id, r1 = e.getBoundingClientRect();
      let r0 = (o.fromMap && o.fromMap.get(id)) || before.get(id), delay = 0, born = false;
      const oi = o.order ? o.order.indexOf(id) : -1;
      if (!r0 && o.from) { r0 = o.from; born = true; if (o.stagger) delay = (k++) * 32; }
      if (!r0) return;
      if (oi >= 0) delay = oi * o.stagger;                      /* 電腦出牌：照順序一張一張飛 */
      const dx = r0.left - r1.left, dy = r0.top - r1.top, s = Math.max(.3, r0.width / r1.width);
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < .02) return;
      if (o.wave) delay = Math.min(150, [...e.parentElement.children].indexOf(e) * 9);
      e.animate([
        { transformOrigin: '0 0', transform: `translate(${dx}px,${dy}px) scale(${s}) rotate(${born ? -8 : 0}deg)`, opacity: born ? .15 : 1 },
        { transformOrigin: '0 0', transform: 'none', opacity: 1 }],
        { duration: o.dur || 300, delay, easing: o.ease || 'cubic-bezier(.2,.85,.25,1)', fill: 'backwards' });
    });
  }

  /* ───────── 拖曳（不用長按；拖到空白處成新牌組、拖到牌組加入、拖到手牌區收回） ───────── */
  function ghostFor(ids, srcEl) {
    const g = document.createElement('div'); g.id = 'ghost';
    const r = srcEl.getBoundingClientRect(); g.style.width = r.width + 'px'; g.style.height = r.height + 'px';
    g.dataset.w = r.width; g.dataset.h = r.height;
    const show = ids.slice(0, 3);
    show.slice().reverse().forEach((id, i) => {
      const src = document.querySelector(`.tile[data-id="${id}"]`); if (!src) return;
      const k = show.length - 1 - i, c = src.cloneNode(true);
      c.classList.remove('drag', 'sel', 'mark', 'fresh', 'newt'); c.style.setProperty('--tw', r.width + 'px');
      c.style.left = k * 10 + 'px'; c.style.top = -k * 4 + 'px'; c.style.rotate = (k * 3) + 'deg'; c.dataset.k = k;
      g.appendChild(c);
    });
    if (ids.length > 1) { const em = document.createElement('em'); em.textContent = '×' + ids.length; g.appendChild(em); }
    document.body.appendChild(g); document.body.classList.add('dragging'); return g;
  }
  function ghostRects(ids) {                                 /* 放下前記下 ghost 每張牌的位置，吸附動畫從這裡出發 */
    const m = new Map(), g = $('#ghost'); if (!g) return m;
    const kids = [...g.querySelectorAll('.tile')], last = kids.length ? kids[kids.length - 1] : null;
    ids.forEach((id, i) => { const el = kids.find((x) => +x.dataset.k === Math.min(i, 2)) || last; if (el) m.set(id, el.getBoundingClientRect()); });
    return m;
  }
  function endDrag() {
    const g = $('#ghost'); if (g) g.remove();
    document.querySelectorAll('.tile.drag,.over').forEach((e) => e.classList.remove('drag', 'over'));
    document.body.classList.remove('dragging');
    dragIds = new Set(); dg = null; hoverRaf = 0;
  }
  let hoverRaf = 0, lastPt = null;
  function hover(e) {
    lastPt = e; if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0; if (!dg || !dg.active) return;
      document.querySelectorAll('.over').forEach((x) => x.classList.remove('over'));
      const el = document.elementFromPoint(lastPt.clientX, lastPt.clientY), m = el && el.closest('.meld');
      if (m) m.classList.add('over');
    });
  }
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('selectstart', (e) => e.preventDefault());
  document.addEventListener('pointerdown', (e) => {
    if (A) A.unlock();
    if (phase !== 'human' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target.closest('.tile'); if (!t || t.closest('#ghost')) return;
    endDrag(); dg = { id: +t.dataset.id, x0: e.clientX, y0: e.clientY, active: false, pid: e.pointerId, el: t, ids: [] };
  });
  window.addEventListener('pointermove', (e) => {
    if (!dg || e.pointerId !== dg.pid) return;
    if (!dg.active) {
      if (Math.hypot(e.clientX - dg.x0, e.clientY - dg.y0) < 5) return;
      dg.active = true;
      dg.ids = sel.has(dg.id) && sel.size > 1 ? [dg.id, ...[...sel].filter((x) => x !== dg.id && inDraft(x))] : [dg.id];
      dragIds = new Set(dg.ids);
      dg.ghost = ghostFor(dg.ids, dg.el);
      document.querySelectorAll('.tile').forEach((x) => { if (dragIds.has(+x.dataset.id) && !x.closest('#ghost')) x.classList.add('drag'); });
    }
    const ev = e.getCoalescedEvents ? (e.getCoalescedEvents().pop() || e) : e;      /* 用最新一筆座標，減少跟手延遲 */
    const w = +dg.ghost.dataset.w, h = +dg.ghost.dataset.h;
    dg.ghost.style.transform = `translate3d(${ev.clientX - w / 2}px,${ev.clientY - h * 0.85}px,0) scale(1.1)`;
    hover(ev);
    e.preventDefault();
  }, { passive: false });
  const finish = (e, cancelled) => {
    if (!dg || (e && e.pointerId !== dg.pid)) return;
    const d = dg;
    try {
      if (d.active) {
        const from = ghostRects(d.ids);
        const x = e ? e.clientX : 0, y = e ? e.clientY : 0;
        const g = $('#ghost'); if (g) g.style.display = 'none';
        const el = cancelled ? null : document.elementFromPoint(x, y);
        const meldEl = el && el.closest('.meld');
        endDrag();
        if (phase === 'human') {
          let ok = false;
          if (meldEl) ok = moveTo(d.ids, { meld: draft.table[+meldEl.dataset.mi] });
          else if (el && el.closest('#hand')) ok = moveTo(d.ids, { hand: true });
          else if (el && el.closest('#table')) ok = moveTo(d.ids, { fresh: true });
          render({ fromMap: from, dur: ok ? 240 : 280, ease: ok ? 'cubic-bezier(.2,1,.3,1)' : 'cubic-bezier(.3,.9,.3,1)' });   /* 成功：吸附進位；失敗：飛回原位 */
        }
      } else if (!cancelled) { endDrag(); tap(d.id); }
    } finally { endDrag(); }
  };
  window.addEventListener('pointerup', (e) => finish(e, false));
  window.addEventListener('pointercancel', (e) => finish(e, true));
  const abort = () => { if (dg) { const was = dg.active; endDrag(); if (was) render({ noAnim: true }); } };
  window.addEventListener('blur', abort);
  document.addEventListener('visibilitychange', abort);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') abort(); });

  /* 點選：直接切 class（不重畫），牌才會有「上浮」過渡 */
  function tap(id) {
    if (markMode) { marks.has(id) ? marks.delete(id) : marks.add(id); setClass(id, 'mark', marks.has(id)); $('#bUnmark').disabled = !marks.size; return; }
    if (phase !== 'human') return;
    const m = draft.table.find((x) => x.includes(id));
    if (m && isLocked(m)) { shake([id]); snd('error'); return; }
    sel.has(id) ? sel.delete(id) : sel.add(id);
    setClass(id, 'sel', sel.has(id)); document.body.classList.toggle('hasSel', sel.size > 0);
    snd('tap');
  }
  const setClass = (id, c, on) => document.querySelectorAll(`.tile[data-id="${id}"]`).forEach((e) => { if (!e.closest('#ghost')) e.classList.toggle(c, on); });

  /* ───────── 按鈕與點選操作 ───────── */
  document.addEventListener('click', (e) => {
    const plus = e.target.closest('.plus');
    if (plus && phase === 'human') { const ok = moveTo([...sel], { meld: draft.table[+plus.dataset.plus] }); render({ dur: 240, ease: 'cubic-bezier(.2,1,.3,1)' }); return ok; }
    const act = e.target.closest('[data-act]');
    if (act) return action(act.dataset.act);
    if (phase !== 'human' || !sel.size || e.target.closest('.tile,.meld')) return;
    if (e.target.closest('#table')) { moveTo([...sel], { fresh: true }); render({ dur: 240 }); }
    else if (e.target.closest('#hand')) { moveTo([...sel], { hand: true }); render({ dur: 240 }); }
  });
  function sortNow() {
    sortMode = sortMode === '789' ? '777' : '789';
    if (phase === 'human' && draft) { draft.hand = sortHand(draft.hand, sortMode); order = draft.hand.slice(); }
    else if (G) order = sortHand(order, sortMode);
    snd('tap'); render({ wave: true, dur: 380, ease: 'cubic-bezier(.3,.8,.25,1)' });
  }
  function action(a) {
    if (a === 'rules') return showRules();
    if (a === 'restart') return NET ? NET.menu() : showSetup(!!G && phase !== 'over' && phase !== 'idle');
    if (a === 'snd') { A.setMuted(!A.muted); if (!A.muted) snd('tap'); return render({ noAnim: true }); }
    if (!G) return;
    if (a === 'sort') return sortNow();
    if (a === 'mark') { markMode = !markMode; return render({ noAnim: true }); }
    if (a === 'unmark') { marks.clear(); return render({ noAnim: true }); }
    if (phase !== 'human') return;
    if (a === 'undo') { if (hist.length) { draft = JSON.parse(hist.pop()); sel.clear(); order = draft.hand.slice(); render({ dur: 260 }); } return; }
    if (a === 'reset') { pushHist(); draft = { table: clone(view.table), hand: sortHand(view.hand, sortMode) }; order = draft.hand.slice(); sel.clear(); return render({ dur: 320 }); }
    if (a === 'submit') return submit();
    if (a === 'draw') return humanDraw();
  }
  async function submit() {
    const an = C.checkDraft(view, draft); if (!an.canSubmit) return;
    if (NET) return netSend(() => NET.play({ table: draft.table.filter((m) => m.length), hand: draft.hand.slice() }), view.iceBroken === false ? 'ice' : 'place');
    const r = C.applyPlay(G, { table: draft.table.filter((m) => m.length), hand: draft.hand });
    if (!r.ok) { snd('error'); return; }
    G = r.state; draft = null; sel.clear(); drawn.clear(); fresh = new Set(an.played); syncOrder(); lastAct[0] = '';
    snd(view.iceBroken === false ? 'ice' : 'place');
    render({ dur: 280 }); setTimeout(() => { fresh.clear(); }, 1500);
    save(); await afterHuman();
  }
  async function humanDraw() {
    if (!C.checkDraft(view, draft).canDraw) return;
    if (NET) return netSend(() => NET.draw(), 'draw');
    const my = run, rect = $('#pool').getBoundingClientRect(), t = G.pool.length ? G.pool[G.pool.length - 1] : null;
    G = C.applyDraw(G); draft = null; sel.clear(); drawn.clear(); if (t !== null) drawn.add(t); syncOrder();
    snd('draw');
    render({ from: rect, dur: 560, ease: 'cubic-bezier(.15,.9,.25,1)' });     /* 抽牌立刻進手牌，飛入動畫播完才換電腦 */
    save(); await sleep(reduce ? 50 : 620); if (my !== run) return;
    await afterHuman();
  }
  async function afterHuman() {
    if (G.status === 'finished') return over();
    await runBots();
  }
  async function runBots() {
    const my = run;
    phase = 'bots'; render({ noAnim: true });
    while (G.status === 'playing' && G.turn !== 0) { await botTurn(); if (my !== run) return; }
    if (G.status === 'finished') return over();
    beginHuman(); render({ noAnim: true });
  }
  async function botTurn() {
    const my = run, p = G.turn, b = bots[p - 1];
    thinking = p; render({ noAnim: true });
    const [mv] = await Promise.all([chooseMove(p, b), sleep(700 + Math.random() * 600)]);      /* 運算與「思考延遲」並行 */
    if (my !== run) return;
    thinking = -1;
    const rect = document.querySelector(`.opp[data-p="${p}"]`).getBoundingClientRect();
    const old = new Set(G.table.flat());
    const r = mv.action === 'play' ? C.applyPlay(G, mv) : { ok: false };
    if (r.ok) {
      const oldT = clone(G.table), handBefore = new Set(G.hands[p]);
      G = r.state;
      fresh = new Set(G.table.flat().filter((id) => !old.has(id)));
      const nb = C.brokenOriginals(oldT, G.table).length;
      lastAct[p] = (nb ? `拆${nb}・` : '') + `出${fresh.size}`;
      save();
      await animatePlay(my, oldT, G.table, rect, handBefore);
      if (my !== run) return;
    } else {
      G = C.applyDraw(G); fresh = new Set(); lastAct[p] = '抽牌'; snd('draw');
      render({ from: rect, dur: 420 });
      save();
    }
    await sleep(reduce ? 50 : 900); if (my !== run) return;
    const f = fresh; setTimeout(() => { if (fresh === f) { fresh = new Set(); document.querySelectorAll('.tile.fresh').forEach((e) => e.classList.remove('fresh')); } }, 600);
  }

  /* 電腦出牌的逐步動畫：①被拆的牌組先標示（橘色虛線）②每個步驟：要接牌的牌組先亮金框，牌依序一張一張飛到位（手牌從電腦頭像飛出、桌牌從原牌組飛出）③新組完成短暫綠框；Joker 發光。
     最終桌面＝核心驗證過的結果；動畫期間 showT 只是「顯示用的中間桌面」，不影響遊戲狀態。 */
  async function animatePlay(my, oldT, newT, rect, handBefore) {
    const plan = C.planTable(oldT, newT), wait = (ms) => sleep(reduce ? 40 : ms), live = () => my === run;
    const ents = oldT.map((m, i) => ({ key: i, ids: m.slice(), flag: '' }));
    const show = () => { showT = ents.map((e) => e.ids); showF = ents.map((e) => e.flag); };
    const total = plan.steps.reduce((a, st) => a + st.moving.length, 0) || 1;
    const stag = Math.max(60, Math.min(170, 2200 / total));
    try {
      if (plan.broken.length) {
        plan.broken.forEach((i) => { ents[i].flag = 'brk'; });
        show(); render({ noAnim: true }); snd('tap'); await wait(750); if (!live()) return;
      }
      for (const st of plan.steps) {
        const extra = st.bases.slice(1).flatMap((i) => oldT[i]);
        const moving = st.meld.filter((id) => st.moving.includes(id) || extra.includes(id));
        let dest = st.bases.length ? ents.find((e) => e.key === st.bases[0]) : null;
        if (dest) { dest.flag = 'tgt'; show(); render({ noAnim: true }); await wait(420); if (!live()) return; }
        const mset = new Set(moving);
        for (const e of ents) e.ids = e.ids.filter((id) => !mset.has(id));
        if (!dest) { dest = { key: 'n' + ents.length, ids: [], flag: 'new' }; ents.push(dest); }
        dest.ids = dest.ids.concat(moving);
        for (let i = ents.length - 1; i >= 0; i--) if (!ents[i].ids.length) ents.splice(i, 1);
        show(); snd('bot');
        render({ from: rect, order: moving, stagger: stag, dur: 420 });
        moving.filter(C.isJoker).forEach((id) => { const el = document.querySelector(`.tile[data-id="${id}"]`); if (el) { el.classList.add('jglow'); setTimeout(() => el.classList.remove('jglow'), 1400); } });
        await wait(moving.length * stag + 420 + 250); if (!live()) return;
        dest.flag = '';
      }
    } finally {
      showT = null; showF = [];
    }
    if (live()) { render({ dur: 320 }); }
  }

  /* ───────── 開局設定、結算、規則、對話框 ───────── */
  function modal(html, lock) { const m = $('#modal'); m.innerHTML = `<div class="sheet">${html}</div>`; m.dataset.lock = lock ? '1' : ''; m.hidden = false; }
  function closeModal() { $('#modal').hidden = true; }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && !e.target.dataset.lock) closeModal(); });
  /* 開局流程：① 選破冰規則 → ② 依序替三位對手各選難度（可混搭）→ 開始。可返回上一步修改，選擇會保留。 */
  let su = { step: 'ice', lv: [null, null, null], inGame: false };
  function showSetup(inGame) {
    su = { step: 'ice', lv: [null, null, null], inGame: !!inGame };
    drawSetup();
  }
  function drawSetup() {
    const inGame = su.inGame, sv = !inGame && su.step === 'ice' ? loadSave() : null;
    const iceName = rules.ice === 0 ? '免破冰點數' : '標準破冰';
    if (su.step === 'ice') {
      const resumeBtn = sv ? `<button type="button" class="pri wide" data-do="resume">繼續上一局<small>你 ${sv.G.hands[0].length} 張・牌堆 ${sv.G.pool.length} 張・${sv.G.iceBreakPoints ? '標準破冰' : '免破冰點數'}</small></button><p class="or">或開新的一局</p>` : '';
      modal(`<h2>鳩特拉密</h2>
      ${resumeBtn}<p class="stp"><b>第 1 步 / 共 2 步</b>　選擇規則</p>
      <div class="opts" id="opts">
        <button type="button" class="opt ${rules.ice === 30 ? 'on' : ''}" data-ice="30"><b>標準破冰</b><span>第一次出牌，自己的牌要組成合計 30 點以上</span></button>
        <button type="button" class="opt ${rules.ice === 0 ? 'on' : ''}" data-ice="0"><b>免破冰點數</b><span>第一次出牌只要全靠自己的牌、不借桌牌，點數不限；之後就能動桌上的牌</span></button>
      </div>
      <div class="row"><button class="pri" data-do="next">下一步：選對手</button>${inGame ? '<button type="button" data-do="cancel">繼續目前這局</button>' : ''}</div>
      <p class="or">或</p><button type="button" class="wide" data-do="online">🌐 線上對決<small>進大廳選房間，和其他玩家連線對戰、看排行榜</small></button>`, !inGame);
      return;
    }
    const names = C.botNames(su.lv), done = su.lv.filter(Boolean).length, cur = su.lv.findIndex((x) => !x);
    const rows = su.lv.map((lv, k) => {
      const locked = k > 0 && !su.lv[k - 1];                         /* 逐一選：前一位選完才開放下一位 */
      const chips = C.BOT_STAGES.map((b) => `<button type="button" class="chip ${lv === b.id ? 'on' : ''}" data-lv="${k}:${b.id}" ${locked ? 'disabled' : ''}><b>${b.stage}</b></button>`).join('');
      return `<div class="orow ${k === cur ? 'cur' : ''} ${locked ? 'lock' : ''}" data-k="${k}"><div class="oh"><span class="on">對手 ${k + 1}・${C.BOT_SEATS[k]}</span><span class="pick">${names[k] ? names[k] : (k === cur ? '請選擇難度' : '尚未選擇')}</span></div><div class="chips">${chips}</div></div>`;
    }).join('');
    modal(`<h2>鳩特拉密</h2>
      <p class="stp"><b>第 2 步 / 共 2 步</b>　選三位對手的難度（可混搭）</p>
      <p class="sum">規則：<b>${iceName}</b>　<button type="button" class="lnk" data-do="back">修改</button></p>
      <div class="orows">${rows}</div>
      <p class="roster">已選 ${done} / 3${done ? '：' + names.filter(Boolean).join('、') : ''}</p>
      <div class="row"><button type="button" data-do="back">上一步</button><button class="pri" data-do="go" ${done === 3 ? '' : 'disabled'}>${inGame ? '重新開始' : '開始對局'}</button></div>${inGame ? '<div class="row"><button type="button" data-do="cancel">繼續目前這局</button></div>' : ''}`, !inGame);
  }
  document.addEventListener('click', (e) => {
    const o = e.target.closest('.opt'); if (o) { rules = { ice: +o.dataset.ice }; document.querySelectorAll('.opt').forEach((x) => x.classList.toggle('on', x === o)); return; }
    const ch = e.target.closest('.chip'); if (ch) {
      const [k, id] = ch.dataset.lv.split(':'); su.lv[+k] = id;
      for (let i = +k + 1; i < 3; i++) if (!su.lv[i - 1]) su.lv[i] = null;
      drawSetup(); return;
    }
    const b = e.target.closest('[data-do]'); if (!b) return;
    const d = b.dataset.do;
    if (d === 'resume') { const sv = loadSave(); if (sv) resume(sv); else showSetup(false); return; }
    if (d === 'next') { su.step = 'bots'; drawSetup(); return; }
    if (d === 'back') { su.step = 'ice'; drawSetup(); return; }
    if (d === 'go') { if (C.botsComplete(su.lv)) start(rules, su.lv.slice()); return; }
    if (d === 'cancel') closeModal();
    if (d === 'again') showSetup(false);
  });
  /** 結算畫面；連線版傳入 net = {deltas, names, buttons, note}（座位已轉成「我」在 0 號） */
  function over(net) {
    phase = 'over'; render({ noAnim: true }); save();
    const d = net ? net.deltas : C.scoreRound(G.hands, G.winner), names = net ? net.names : ['你', ...bots.map((b) => b.name)];
    const rows = names.map((n, i) => `<tr class="${i === G.winner ? 'w' : ''}"><td>${esc(n)}${i === G.winner ? ' 勝' : ''}</td><td>${C.handPoints(G.hands[i])}</td><td class="${d[i] >= 0 ? 'pos' : 'neg'}">${d[i] > 0 ? '+' : ''}${d[i]}</td></tr>`).join('');
    const mine = G.winner === 0;
    snd(mine ? 'win' : 'lose');
    setTimeout(() => { if (net && (!NET || phase !== 'over')) return; modal(`${mine ? '<div class="stamp"><svg viewBox="0 0 956 936"><use href="#jt"/></svg><b>勝</b></div>' : ''}<h2>${mine ? '你贏了' : names[G.winner] + ' 獲勝'}</h2>${G.stalemate ? '<p>牌堆用完、沒人能出牌：剩牌點數最低者獲勝。</p>' : ''}${net && net.note ? `<p>${net.note}</p>` : ''}<table class="res"><tr><th></th><th>剩牌點數</th><th>本局</th></tr>${rows}</table><div class="row">${net ? net.buttons : '<button class="pri" data-do="again">再來一局</button><a href="../index.html"><button type="button">回首頁</button></a>'}</div>`); if (mine && A) { const sv = document.querySelector('.stamp svg'); A.stampOnLand(sv, G, { reduce }); } }, 500);
  }
  function showRules() {
    modal(`<h2>🦔 鳩特拉密規則</h2><ul>
      <li>每人 14 張。把牌排成<b>順子</b>（同色連號，至少 3 張）或<b>同號組</b>（同數字不同色，3～4 張）。</li>
      <li>黑紅兩張<b>鳩特 Joker</b> 可替代任何牌，剩牌計 30 點。</li>
      <li><b>破冰</b>：第一次出牌只能用自己手牌組成新牌組，不能動桌上的牌。標準規則要合計 30 點以上；「免破冰點數」規則不限點數。</li>
      <li>破冰後可以拆、併桌上的牌重新排列，但桌上的牌不能收回手裡，結束時每組都要合法。</li>
      <li>不出牌就抽 1 張。先把手牌出完的人獲勝，其他人扣剩牌點數、贏家加總（零和）。</li>
      ${NET ? '<li><b>線上對決</b>：房主可開關「30 點破冰」（關閉時第一手就能接桌上的牌、不限點數），並設定每人每回合 30 秒、60 秒或無限制；時間到自動抽一張牌並換下一位。</li>' : ''}
      <li><b>操作</b>：拖牌到桌面空白處＝新牌組，拖到牌組上＝加入；也可以點選多張牌，再點牌組右上角的 <b>+</b>。橘色「!」表示那一組還不合法。理牌隨時都能切換。</li></ul>
      <div class="row"><button class="pri" data-do="cancel">知道了</button></div>`);
  }

  window.addEventListener('resize', () => { if (G) render({ noAnim: true }); });
  /* ───────── 連線版轉接：畫面永遠以「我」為 0 號座位；出牌／抽牌送到房間 transaction，由 rummikub_online_core.js 驗證 ───────── */
  function setOnline(adapter) {
    run++; killWorker(); endDrag();
    NET = adapter || null; netV = -1; netKey = '';
    G = null; draft = null; view = null; phase = 'idle'; showT = null;
    marks.clear(); sel.clear(); fresh = new Set(); drawn.clear(); lastAct = ['', '', '', ''];
    if (!NET) { bots = []; $('#melds').innerHTML = ''; $('#hand').innerHTML = ''; $('#opps').innerHTML = ''; }
  }
  /** 送出出牌／抽牌：等房間 transaction 結果；失敗（版本過期、逾時、不合規）就恢復可操作並跳出訊息 */
  async function netSend(fn, sound) {
    const v = netV;
    phase = 'sending'; sel.clear(); render({ noAnim: true });
    let r;
    try { r = await fn(); } catch (e) { r = { ok: false, msg: '連線失敗，請再試一次。' }; }
    if (r && r.ok) { snd(sound); return; }
    snd('error');
    if (NET && NET.toast) NET.toast((r && r.msg) || '送出失敗。');
    if (phase === 'sending' && netV === v) { phase = 'human'; render({ noAnim: true }); }
  }
  /**
   * 收到房間最新狀態。Gl：已轉成本機視角的牌局（同 core 的 state 形狀）；o = {key 對局代號, v 版本, opps:[{name, rc, tag, off}], lastAct, mine 是否輪到我操作, last:{p, a}}
   * 版本沒變時只更新名字旁的狀態字（不重畫，避免打斷拖曳）。
   */
  function netSync(Gl, o) {
    if (!NET) return;
    bots = o.opps;
    if (!Gl || (o.key === netKey && o.v === netV && G)) {
      if (!G) return;
      if (o.lastAct) lastAct = o.lastAct;
      document.querySelectorAll('.opp').forEach((el) => { const b = bots[+el.dataset.p - 1]; if (!b) return; el.classList.toggle('off', !!b.off); const t = el.querySelector('.tag'); if (t && t.textContent !== (b.tag || '')) t.textContent = b.tag || ''; });
      return;
    }
    const newGame = o.key !== netKey || !G;
    const prevHand = newGame ? null : new Set(G.hands[0]), prevTable = newGame ? null : new Set(G.table.flat());
    if (dg) { const was = dg.active; endDrag(); if (was) snd('error'); }
    netKey = o.key; netV = o.v; G = Gl; lastAct = o.lastAct; showT = null;
    sel.clear(); drawn.clear();
    if (newGame) { order = sortHand(G.hands[0], sortMode); marks.clear(); }
    else for (const id of G.hands[0]) if (!prevHand.has(id)) drawn.add(id);
    fresh = prevTable ? new Set(G.table.flat().filter((id) => !prevTable.has(id))) : new Set();
    syncOrder();
    const oppEl = o.last && o.last.p > 0 ? document.querySelector(`.opp[data-p="${o.last.p}"]`) : null;
    const from = newGame || drawn.size ? $('#pool').getBoundingClientRect() : oppEl ? oppEl.getBoundingClientRect() : null;
    if (G.status === 'finished') { draft = null; phase = 'over'; }
    else if (G.turn === 0 && o.mine) beginHuman();
    else { draft = null; phase = 'remote'; }
    render(newGame ? { from, stagger: true, dur: 420 } : { from, dur: 420 });
    if (newGame) snd('ident');
    else if (o.last && o.last.a === 'play') snd(o.last.p === 0 ? 'place' : 'bot');
    else if (o.last && (o.last.a === 'draw' || o.last.a === 'timeout')) snd('draw');
    if (G.status === 'playing' && G.turn === 0 && o.mine && !newGame) snd('tap');
    const f = fresh; setTimeout(() => { if (fresh === f) { fresh = new Set(); document.querySelectorAll('.tile.fresh').forEach((e) => e.classList.remove('fresh')); } }, 1500);
  }
  const botMove = (v, lv) => pickMove(v, { id: lv, ...(LEVEL_CFG[lv] || LEVEL_CFG.mid) });

  window.JutorRummikub = { start, showSetup, get setup() { return su; }, get bots() { return bots; }, save, loadSave, resume, get state() { return { G, draft, view, phase, rules }; }, moveTo, render,
    setOnline, netSync, botMove, over, modal, closeModal, get online() { return !!NET; } };
  showSetup(false);
})();
