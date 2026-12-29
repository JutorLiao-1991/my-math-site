/* 鳩特拉密：單人對三位電腦的畫面與操作。規則全部交給 rummikub_core.js（同一份驗證，之後多人也共用）。
   草稿（draft）是純客戶端狀態：拖曳、點選、批次都只改草稿，按「出牌」才送核心驗證。
   手感重點：拖曳牌跟手（無延遲、不用 filter）、放下時從手指位置吸附進位（FLIP）、理牌／抽牌／出牌全部是 FLIP 位移。 */
(function () {
  'use strict';
  const C = window.RummikubCore, A = window.RummikubAudio, Hd = window.RummikubHard;
  const TJ = window.RummikubTejiu, TU = window.RummikubTejiuUI;      /* 特鳩模式：規則與畫面；牌局有 G.tj 才會用到 */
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

  /* emoji 互動（emoji_reactions.js）：只有自己（0 號座位）有按鈕；連線時送出交給 NET.emoji 同步，別人的由 react() 顯示。新手教學不開 */
  const emo = window.JutorEmoji ? window.JutorEmoji.create({ muted: () => !A || A.muted, audio: () => A && A.unlock(), onSend: (e) => { if (NET && NET.emoji) NET.emoji(e); } }) : null;
  function syncEmoji() {
    if (!emo) return;
    if (!G || G.tut) { emo.setPlayers([]); return; }
    const me = $('#meSeat');
    emo.setPlayers([{ id: 'p0', name: '你', anchor: me, tip: me.querySelector('b'), canSend: true }, ...[...$('#opps').children].map((el, k) => ({ id: 'p' + (k + 1), name: bots[k].name, anchor: el, tip: el.querySelector('.av'), canSend: false }))]);
  }
  const clearEmoji = () => { if (emo) emo.clear(); };
  /** 顯示別人的表情（連線版收到同步時用）；p＝以我為 0 的座位 */
  const react = (p, e) => !!emo && emo.showReaction('p' + p, e);

  let G = null, view, draft, hist = [], order = [], phase = 'idle', run = 0;
  let NET = null, netV = -1, netKey = '', netM = null, netWaitT = 0;   /* netM：連線多局賽的 {round, rounds, tot 我的累計}（一局賽為 null） */                /* 連線版轉接器（rummikub_online.js 設定）；null＝單人模式 */
  let sel = new Set(), marks = new Set(), markMode = false, sortMode = '789', drawn = new Set();
  /* 手牌排列：handMode 'auto'＝照 sortMode（777／789）自動歸位，抽到的牌插進正確位置；
     'manual'＝玩家自己拖曳排過，排列完全照 order，之後新進手牌的牌放進 xtra（排在最後、標「新」，由玩家自己決定放哪）。
     再按一次理牌就回到 'auto'。order 是本機唯一的排列來源，連線同步、回合切換只增刪牌、不重排。 */
  let handMode = 'auto', xtra = new Set();
  /* 桌牌標記（非自己回合點桌上的牌）：id → 標記當下所在牌組的簽章；純本機視覺輔助，不同步、不影響出牌 */
  let tmarks = new Map(), tmShow = new Set();
  let showT = null, showF = [], fresh = new Set(), thinking = -1, lastAct = ['', '', '', ''], dragIds = new Set(), dg = null;
  const GATE = window.RummikubTejiuGate;        /* 特鳩模式的開放期間與 GM 身分：GATE.allowed() 才看得到入口、開得了 */
  let rules = { ice: 30, rounds: 1, tj: false }, tjPref = false;       /* tjPref＝這台裝置記住的開關；不在開放期間時保留但不生效 */
  try { const r = JSON.parse(localStorage.getItem('rk_rules')); if (r && (r.ice === 0 || r.ice === 30)) rules = { ice: r.ice, rounds: C.isMatchRounds(r.rounds) ? r.rounds : 1, tj: GATE.allowed() && r.tj === true }; tjPref = !!r && r.tj === true; } catch (_) { /* 用預設 */ }
  /* rules.tj 只是「單人設定畫面」的開關（決定那個畫面的樣子與開出來的局），主目錄不看它。
     節慶主題與印章由「現在看的是哪個畫面」決定：
       'home'＝主目錄與從它進去的畫面（GM 設定、戰功彪炳、規則、連線大廳）→ 一律一般主題
       'setup'＝單人設定 → 看 rules.tj；'room'＝連線房間 → 由連線元件指定；null＝牌桌 → 看這一局 G.tj */
  let scene = 'home';
  const look = () => { if (scene !== 'room') TU.theme(scene === 'setup' ? rules.tj : scene === null && !!(G && G.tj)); };
  /* 單人一場（一／三／五局）：M = {rounds, round 目前第幾局, hist:[每局四人的得失分]}；累計＝hist 加總。連線對局與新手教學不用 M */
  let M = null;
  const totals = () => [0, 1, 2, 3].map((i) => (M ? M.hist : []).reduce((a, d) => a + (d[i] || 0), 0));
  const fmt = (x) => (x > 0 ? '+' : '') + x;

  /* ───────── 排序（理牌，任何時候都能切，電腦回合也可以） ───────── */
  function sortHand(ids, mode) {
    const key = (id) => C.isJoker(id) ? 1e6 + id : mode === '789' ? C.colorOf(id) * 100 + C.numOf(id) : C.numOf(id) * 10 + C.colorOf(id);
    return ids.slice().sort((a, b) => key(a) - key(b) || a - b);
  }
  /* 回合交界：把 order 對齊目前手牌。自動歸位時整副照理牌重排；手動排列時保留原順序，新進的牌加到最後並標為 xtra */
  function syncOrder() {
    const hand = G.hands[0], h = new Set(hand);
    if (handMode === 'auto') { order = sortHand(hand, sortMode); xtra.clear(); }
    else {
      order = order.filter((id) => h.has(id));
      const have = new Set(order);
      for (const id of hand) if (!have.has(id)) { order.push(id); xtra.add(id); }
      for (const id of [...xtra]) if (!h.has(id)) xtra.delete(id);
    }
    keepNet();
  }
  /* 依目前排列模式排出 ids（手牌顯示、草稿手牌都走這裡）：自動＝理牌順序；手動＝照 order，新抽的（xtra）一律排在最後 */
  function arrange(ids) {
    if (handMode === 'auto') return sortHand(ids, sortMode);
    const s = new Set(ids), out = order.filter((id) => s.has(id)), have = new Set(out);
    for (const id of ids) if (!have.has(id)) out.push(id);
    return [...out.filter((id) => !xtra.has(id)), ...out.filter((id) => xtra.has(id))];
  }
  /* 手動理牌：把 ids 放到 before 這張牌前面（null＝排列的最後、新抽的牌之前）。回傳排列有沒有變 */
  function placeInHand(ids, before) {
    const prev = arrange(order).join(','), prevMode = handMode;
    if (handMode === 'auto') order = sortHand(order, sortMode);
    handMode = 'manual';
    const move = new Set(ids);
    ids = arrange(order).filter((id) => move.has(id)).concat(ids.filter((id) => !order.includes(id)));   /* 多張一起拖：照原本的先後 */
    ids.forEach((id) => xtra.delete(id));
    const base = order.filter((id) => !move.has(id));
    let i = before != null && !move.has(before) && !xtra.has(before) ? base.indexOf(before) : -1;
    if (i < 0) { i = base.findIndex((id) => xtra.has(id)); if (i < 0) i = base.length; }
    base.splice(i, 0, ...ids);
    order = base;
    const changed = arrange(order).join(',') !== prev;
    if (!changed && prevMode === 'auto') handMode = 'auto';                    /* 原地放下：不算手動改過 */
    if (draft) draft.hand = arrange(draft.hand);
    keepNet(); save();
    return changed;
  }
  /* 放下位置 → 插在哪張牌前面：同一列中，第一張中心在手指右邊的牌；列尾就接到下一列第一張前；最後面回傳 null */
  function insertBefore(x, y, skip) {
    const els = [...document.querySelectorAll('#hand .tile[data-id]')].filter((e) => !skip.has(+e.dataset.id));
    if (!els.length) return null;
    const rects = els.map((e) => e.getBoundingClientRect());
    let rowTop = null;
    for (const r of rects) if (y <= r.bottom + 3) { rowTop = r.top; break; }
    if (rowTop === null) return null;                                         /* 比最後一列還低：放最後 */
    for (let k = 0; k < els.length; k++) {
      const r = rects[k];
      if (r.top < rowTop - 2) continue;
      if (r.top > rowTop + 2) return +els[k].dataset.id;                      /* 已經是下一列：插在下一列開頭 */
      if (x < r.left + r.width / 2) return +els[k].dataset.id;
    }
    return null;
  }
  /* 連線對局：本機排列記在這台裝置（同一局重新整理／斷線重連也保留） */
  const NETHAND = 'rk_net_hand';
  function keepNet() {
    if (!NET || !netKey) return;
    try { localStorage.setItem(NETHAND, JSON.stringify({ k: netKey, order, mode: handMode, sm: sortMode, x: [...xtra] })); } catch (_) { /* */ }
  }
  function loadNet(key) {
    try {
      const s = JSON.parse(localStorage.getItem(NETHAND));
      if (!s || s.k !== key || !Array.isArray(s.order)) return false;
      order = s.order.filter(C.isTileId); handMode = s.mode === 'manual' ? 'manual' : 'auto';
      sortMode = s.sm === '777' ? '777' : '789'; xtra = new Set((s.x || []).filter(C.isTileId));
      return true;
    } catch (_) { return false; }
  }
  /* 桌牌標記：牌組變了（被拆、被接牌、整組消失）就自動清掉 */
  function pruneTmarks(table) {
    if (!tmarks.size) return;
    const at = new Map(); for (const m of table) { const k = sig(m); for (const id of m) at.set(id, k); }
    for (const [id, k] of tmarks) if (at.get(id) !== k) tmarks.delete(id);
  }
  function toggleTmark(id) {
    const m = (showT || G.table).find((x) => x.includes(id)); if (!m) return;
    if (tmarks.has(id)) tmarks.delete(id); else tmarks.set(id, sig(m));
    if (tmarks.has(id)) tmShow.add(id); else tmShow.delete(id);
    setClass(id, 'tmk', tmarks.has(id)); $('#bUnmark').disabled = !marks.size && !tmarks.size;
    save(); snd('tap');
  }

  /* ───────── 存檔（單局中途續玩）：每次牌局狀態改變就存一份，離開後可接續 ───────── */
  const SAVE = 'rk_save';
  function save() {
    if (NET) return;                                      /* 連線對局不寫單人存檔 */
    try {
      if (G && G.tut) return;                             /* 新手教學不存檔，也不動原本的存檔 */
      if (G && G.status === 'finished' && M && M.hist.length >= M.round && M.round < M.rounds) {   /* 一場還沒打完：存「等下一局」 */
        localStorage.setItem(SAVE, JSON.stringify({ v: 1, t: Date.now(), next: true, M, ice: G.iceBreakPoints, tj: !!G.tj, sortMode, bots: bots.map((b) => b.id) }));
        return;
      }
      if (!G || G.status !== 'playing') { localStorage.removeItem(SAVE); return; }
      localStorage.setItem(SAVE, JSON.stringify({ v: 1, t: Date.now(), G, M, order, marks: [...marks], sortMode, handMode, xtra: [...xtra], tmarks: [...tmarks], lastAct, bots: bots.map((b) => b.id) }));
    } catch (_) { /* 存不了（無痕模式等）就算了 */ }
  }
  function loadSave() {                                   /* 讀出並檢查；壞掉或被改過的存檔一律丟棄 */
    try {
      const s = JSON.parse(localStorage.getItem(SAVE)); if (!s || s.v !== 1) return null;
      if (s.M !== undefined && !okMatch(s.M)) return null;
      if (s.next) return s.M && s.M.hist.length === s.M.round && s.M.round < s.M.rounds && [0, 30].includes(s.ice) && C.botsComplete(s.bots) && (GATE.allowed() || s.tj !== true) ? s : null;
      if (!s.G) return null;
      const g = s.G;
      if (s.M && s.M.hist.length !== s.M.round - 1) return null;
      if (g.players !== 4 || g.status !== 'playing' || !(g.turn >= 0 && g.turn < 4) || ![0, 30].includes(g.iceBreakPoints)) return null;
      if (![g.hands, g.pool, g.table, g.iceBroken].every(Array.isArray) || g.hands.length !== 4 || g.iceBroken.length !== 4) return null;
      const all = [...g.pool, ...g.table.flat(), ...g.hands.flat()];
      if (g.tj !== undefined) { if (!GATE.allowed()) return null; g.tj = TJ.norm(g.tj, 4); if (!g.tj) return null; g.tj = TJ.upgrade(g.tj); }
      const jiu = g.tj ? g.tj.jn : 0;                     /* 特鳩模式：召喚過的鳩牌編號接在 106 之後 */
      if (all.length !== C.RULES.tileCount + jiu || new Set(all).size !== all.length || !all.every((id) => C.isTileId(id) && id < C.JIU_BASE + jiu)) return null;
      if (!g.table.every((m) => Array.isArray(m) && C.isValidMeld(m))) return null;
      if (s.bots !== undefined && !C.botsComplete(s.bots)) return null;
      return s;
    } catch (_) { return null; }
  }
  function okMatch(m) {
    return !!m && C.isMatchRounds(m.rounds) && Number.isInteger(m.round) && m.round >= 1 && m.round <= m.rounds && Array.isArray(m.hist) && m.hist.length <= m.round
      && m.hist.every((d) => Array.isArray(d) && d.length === 4 && d.every(Number.isInteger) && d.reduce((a, x) => a + x, 0) === 0);
  }
  function resume(s) {
    TUT.off();
    if (s.next) {                                         /* 一場打到一半、下一局還沒開始：直接開下一局 */
      M = { rounds: s.M.rounds, round: s.M.round + 1, hist: s.M.hist.map((d) => d.slice()) };
      rules = { ice: s.ice, rounds: M.rounds, tj: s.tj === true }; setBots(s.bots); sortMode = s.sortMode === '777' ? '777' : '789';
      return newRound();
    }
    run++; G = s.G; M = s.M ? { rounds: s.M.rounds, round: s.M.round, hist: s.M.hist.map((d) => d.slice()) } : { rounds: 1, round: 1, hist: [] };
    rules = { ice: G.iceBreakPoints, rounds: M.rounds, tj: !!G.tj }; setBots(s.bots || ['easy', 'mid', 'hard']);
    sortMode = s.sortMode === '777' ? '777' : '789'; handMode = s.handMode === 'manual' ? 'manual' : 'auto';
    order = (s.order || []).filter((id) => G.hands[0].includes(id)); xtra = new Set((s.xtra || []).filter((id) => G.hands[0].includes(id)));
    tmarks = new Map((Array.isArray(s.tmarks) ? s.tmarks : []).filter((e) => Array.isArray(e) && C.isTileId(e[0]) && typeof e[1] === 'string'));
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
  const viewFor = (g, p) => (g.tj ? TJ.viewOf(g, p) : C.viewOf(g, p));                  /* 特鳩模式被凍結的人，驗證條件不同 */
  const chooseMove = (p, b) => pickMove(viewFor(G, p), b);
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
    if (r) rules = { ice: r.ice, rounds: C.isMatchRounds(r.rounds) ? r.rounds : 1, tj: r.tj === true };
    if (GATE.allowed()) tjPref = rules.tj; else rules.tj = false;
    try { localStorage.setItem('rk_rules', JSON.stringify({ ...rules, tj: tjPref })); } catch (_) { /* */ }
    M = { rounds: rules.rounds, round: 1, hist: [] };
    newRound();
    return true;
  }
  /** 開一局（第 M.round 局）：多局時先手輪流（第 1 局你先、第 2 局小廖先…） */
  function newRound() {
    TUT.off(); clearEmoji();
    run++; killWorker();
    G = C.newGame({ players: 4, seed: (Date.now() ^ (Math.random() * 1e9)) >>> 0, iceBreakPoints: rules.ice });
    G.turn = (M.round - 1) % 4;
    TU.reset(); if (rules.tj) TJ.init(G, (Math.random() * 2 ** 32) >>> 0, tjForce());
    handMode = 'auto'; xtra.clear(); tmarks.clear();
    order = sortHand(G.hands[0], sortMode); marks.clear(); sel.clear(); fresh.clear(); drawn.clear(); lastAct = ['', '', '', ''];
    closeModal();
    const deal = { from: $('#pool').getBoundingClientRect(), stagger: true, dur: 420 };
    if (G.turn === 0) { beginHuman(); render(deal); const my = run; setTimeout(() => { if (my === run && phase === 'human') snd('turn'); }, reduce ? 300 : 1300); }   /* 開局識別音之後才叮咚 */
    else { draft = null; phase = 'bots'; render(deal); const my = run; setTimeout(() => { if (my === run) runBots(); }, reduce ? 50 : 900); }
    save(); snd('ident');
  }
  function beginHuman() {
    syncOrder();
    view = viewFor(G, 0); view = { ...view, table: clone(view.table), hand: view.hand.slice() };
    draft = { table: clone(view.table), hand: arrange(view.hand) };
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
    if (!target.hand && view.asleep) {                      /* 沉睡中的鳩牌不能上桌：說明還剩幾回合 */
      const zz = ids.filter((id) => view.asleep.includes(id));
      if (zz.length) { shake(zz); snd('error'); TU.asleep(zz[0]); return false; }
    }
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
    draft.hand = arrange(draft.hand);                       /* 收回手牌：自動歸位或回到玩家原本排的位置 */
    sel.clear();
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
    if (C.isJiu(id)) cls.splice(cls.indexOf('jb'), 1, 'ju');
    if (sel.has(id)) cls.push('sel'); if (marks.has(id)) cls.push('mark'); if (drawn.has(id)) cls.push('newt');
    if (fresh.has(id)) cls.push('fresh'); if (dragIds.has(id)) cls.push('drag');
    if (tmShow.has(id)) cls.push('tmk'); if (xtra.has(id) && handMode === 'manual') cls.push('xtra');
    const inner = C.isJoker(id)
      ? `<svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg>${num ? `<span class="jn">${num}</span>` : ''}`
      : `<b>${C.numOf(id)}</b><i>${SHAPES[C.colorOf(id)]}</i>`;
    const zz = G.tj ? TJ.asleep(G, id) : 0; if (zz) cls.push('zz');
    return `<div class="${cls.join(' ')}" data-id="${id}"${zz ? ` title="${TU.zzText(zz)}"` : ''}>${inner}${zz ? TU.zzTag(zz) : ''}${cls.includes('xtra') ? '<em class="nw">新</em>' : ''}</div>`;
  }
  function meldHTML(m, i, status, locked, flag) {
    let ids = m, nums = {};
    if (status !== 'bad') { const L = C.layoutMeld(m); if (L) { ids = L.map((x) => x.id); L.forEach((x) => { nums[x.id] = x.num; }); } }
    return `<div class="meld ${status === 'bad' ? 'bad' : status === 'valid' ? 'valid' : ''} ${locked ? 'locked' : ''} ${flag || ''}" data-mi="${i}">${status === 'bad' ? '<span class="bang">!</span>' : ''}<button type="button" class="plus" data-plus="${i}" aria-label="加入此組">+</button>${ids.map((id) => tileHTML(id, nums[id])).join('')}</div>`;
  }
  function snapshot() { const m = new Map(); document.querySelectorAll('.tile[data-id]').forEach((e) => { if (!e.closest('#ghost')) m.set(+e.dataset.id, e.getBoundingClientRect()); }); return m; }

  /* 對手名牌：元素保留（表情泡泡掛在上面），重畫只換內容 */
  function drawOpps(cards) {
    const box = $('#opps');
    while (box.children.length > cards.length) box.lastElementChild.remove();
    while (box.children.length < cards.length) box.appendChild(document.createElement('div'));
    cards.forEach((c, k) => { const el = box.children[k]; el.className = c.cls; el.dataset.p = k + 1; el.innerHTML = c.html; });
  }
  function render(o = {}) {
    if (!G) return;
    const before = o.noAnim ? new Map() : snapshot();
    const human = phase === 'human' && draft, shown = (human || phase === 'sending') && draft;   /* sending：連線送出中，畫面保留草稿但不能操作 */
    const handIds = shown ? arrange(draft.hand) : arrange(G.hands[0]);
    const tableMelds = shown ? draft.table : (showT || G.table);
    pruneTmarks(G.table);                                   /* 桌上那組被動過 → 標記自動消失 */
    tmShow = new Set(); for (const m of tableMelds) { const k = sig(m); for (const id of m) if (tmarks.get(id) === k) tmShow.add(id); }   /* 自己回合的草稿裡移動了標記牌：暫時不顯示，復原就回來 */
    const an = shown ? C.checkDraft(view, draft) : null;

    $('#poolN').textContent = G.pool.length;
    const rm = NET ? netM : !G.tut && M && M.rounds > 1 ? { round: M.round, rounds: M.rounds, tot: totals()[0] } : null;
    const ri = $('#rinfo'), rOn = !!rm;
    if (ri) { ri.hidden = !rOn; if (rOn) { const t = fmt(rm.tot); ri.innerHTML = `<b>${rm.round}/${rm.rounds}局</b><i>${t}</i>`; ri.title = ri.ariaLabel = `第 ${rm.round}/${rm.rounds} 局・累計 ${t} 點`; } }
    drawOpps(bots.map((b, k) => {
      const p = k + 1, turn = G.status === 'playing' && G.turn === p;
      return { cls: `opp ${turn ? 'turn' : ''} ${b.off ? 'off' : ''}${G.tj && G.tj.frz[p] ? ' frz' : ''}`, html: `<span class="av" style="--rc:${b.rc}"><svg viewBox="0 0 956 936"><use href="#jt"/></svg></span><span class="nm">${esc(b.name)}<small>${G.hands[p].length} 張${lastAct[p] ? '・' + lastAct[p] : ''}${thinking === p ? '<span class="dots"></span>' : ''}</small>${NET ? `<em class="tag" data-tag="${p}">${esc(b.tag || '')}</em>` : ''}</span>${G.iceBroken[p] && (!NET || G.iceBreakPoints) ? '<span class="ck" title="已破冰">✓</span>' : ''}${G.tj ? TU.badge(p) : ''}` };
    }));
    $('#melds').innerHTML = tableMelds.map((m, i) => meldHTML(m, i, an ? an.melds[i].status : showT && showF[i] === 'brk' ? '' : 'valid', shown && isLocked(m), showT ? showF[i] : '')).join('');
    const firstX = handIds.find((id) => xtra.has(id) && handMode === 'manual');
    $('#hand').innerHTML = handIds.map((id) => id === firstX ? tileHTML(id).replace('class="tile ', 'class="tile xtra1 ') : tileHTML(id)).join('');
    $('#hand').dataset.mode = handMode === 'auto' ? `自動歸位・${sortMode}` : `手動排列${xtra.size ? '・新抽的牌在最後' : ''}`;
    $('#hand').classList.toggle('mine', !!human);
    document.body.classList.toggle('hasSel', !!human && sel.size > 0);

    /* 破冰進度條：只在還沒破冰、且規則有點數門檻時顯示 */
    const need = G.iceBreakPoints, broken = G.iceBroken[0];
    $('#ice').classList.toggle('off', broken || need === 0);
    const pts = an && an.ice ? an.ice.points : 0;
    $('#ice .bar i').style.width = Math.min(100, need ? pts / need * 100 : 0) + '%';
    $('#iceTxt').textContent = broken || !need ? '' : `破冰 ${Math.min(pts, 99)}/${need}`;

    chrome(an, human && !(G.tj && G.tj.offer));               /* 特鳩模式：先選完卡才能出牌、抽牌 */
    TU.paint();
    syncEmoji();
    fit(handIds.length, tableMelds);
    flip(before, o);
    if (TUT.active) TUT.place();
  }
  function chrome(an, human) {
    $('#bDraw').disabled = !(human && an.canDraw); $('#bDraw').textContent = G.pool.length ? '抽牌' : '跳過';
    $('#bSubmit').disabled = !(human && an.canSubmit);
    $('#bUndo').disabled = !(human && hist.length);
    $('#bReset').disabled = !(human && !an.canDraw);
    $('#bSort').textContent = '理牌' + sortMode;                         /* 理牌隨時可切，電腦回合也行 */
    $('#bSort').classList.toggle('manual', handMode === 'manual');
    $('#bSort').title = handMode === 'manual' ? `目前是手動排列；按下依 ${sortMode} 重新理牌並恢復自動歸位` : `目前依 ${sortMode} 自動歸位；按下改用 ${sortMode === '789' ? '777' : '789'}`;
    $('#bMark').classList.toggle('on', markMode); $('#bMark').textContent = markMode ? '停止標註' : '標註';
    $('#bUnmark').disabled = !marks.size && !tmarks.size;
    $('#bSnd').textContent = A && A.muted ? '🔇' : '🔊';
    $('#bRestart').textContent = NET || G.tut ? '離開' : '重開';
  }

  /* 手牌固定大尺寸；桌面依牌數自動縮放。直放：手牌區高度由牌數決定；橫放（左右並排）：手牌區吃滿右側高度 */
  const SIDE = matchMedia('(orientation:landscape) and (max-height:520px)');
  function fit(n, melds) {
    const hand = $('#hand'), tbl = $('#table');
    const W = hand.clientWidth - 16 - (hand.querySelector('.xtra1') ? 18 : 0), g = 4, rg = 6;   /* 「新抽的牌」前面多留的間隔也算進去，才不會被擠到看不到的下一列 */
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
      c.classList.remove('drag', 'sel', 'mark', 'fresh', 'newt', 'tmk', 'xtra', 'xtra1', 'insb', 'insa'); c.style.setProperty('--tw', r.width + 'px'); c.querySelectorAll('.nw').forEach((x) => x.remove());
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
    document.querySelectorAll('.tile.drag,.over,.insb,.insa').forEach((e) => e.classList.remove('drag', 'over', 'insb', 'insa'));
    document.body.classList.remove('dragging', 'dsort');
    dragIds = new Set(); dg = null; hoverRaf = 0;
  }
  let hoverRaf = 0, lastPt = null;
  function hover(e) {
    lastPt = e; if (hoverRaf) return;
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = 0; if (!dg || !dg.active) return;
      document.querySelectorAll('.over,.insb,.insa').forEach((x) => x.classList.remove('over', 'insb', 'insa'));
      const el = document.elementFromPoint(lastPt.clientX, lastPt.clientY), m = el && el.closest('.meld');
      if (m && dg.kind === 'play') m.classList.add('over');
      if (el && el.closest('#hand')) {                       /* 手牌區內：金色插入線標出會放在哪裡 */
        const b = insertBefore(lastPt.clientX, lastPt.clientY, dragIds);
        const t = b !== null ? document.querySelector(`#hand .tile[data-id="${b}"]`) : [...document.querySelectorAll('#hand .tile[data-id]')].filter((x) => !dragIds.has(+x.dataset.id) && !x.classList.contains('xtra')).pop();
        if (t) t.classList.add(b !== null ? 'insb' : 'insa');
      }
    });
  }
  document.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('selectstart', (e) => e.preventDefault());
  document.addEventListener('pointerdown', (e) => {
    if (A) A.unlock();
    if (!G || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target.closest('.tile'); if (!t || t.closest('#ghost') || !t.dataset.id) return;
    /* 自己回合：play（手牌區內拖＝理牌、拖到桌面＝出牌）；別人回合：手牌只能拖來理牌（sort），桌牌只能點來標記（tbl） */
    const kind = phase === 'human' && draft ? 'play' : (phase === 'bots' || phase === 'remote' || phase === 'human') ? (t.closest('#hand') ? 'sort' : t.closest('#melds') ? 'tbl' : '') : '';
    if (!kind) return;
    endDrag(); dg = { id: +t.dataset.id, x0: e.clientX, y0: e.clientY, active: false, pid: e.pointerId, el: t, ids: [], kind };
  });
  window.addEventListener('pointermove', (e) => {
    if (!dg || e.pointerId !== dg.pid) return;
    if (!dg.active) {
      if (Math.hypot(e.clientX - dg.x0, e.clientY - dg.y0) < 5) return;
      if (TUT.active) return;                                                  /* 教學局只用點的（放開時當成點選） */
      if (dg.kind === 'tbl') { dg = null; return; }                          /* 別人回合的桌牌不能拖 */
      dg.active = true;
      dg.ids = dg.kind === 'play' && sel.has(dg.id) && sel.size > 1 ? [dg.id, ...[...sel].filter((x) => x !== dg.id && inDraft(x))] : [dg.id];
      dragIds = new Set(dg.ids);
      dg.ghost = ghostFor(dg.ids, dg.el);
      document.body.classList.toggle('dsort', dg.kind === 'sort');            /* 理牌拖曳：只亮手牌區，不亮桌面 */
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
        const inHand = el && el.closest('#hand'), before = inHand ? insertBefore(x, y, new Set(d.ids)) : null;
        endDrag();
        if (d.kind === 'sort' && G) {                          /* 理牌（任何人的回合）：只改本機排列；拖到別處就飛回原位 */
          const ok = inHand && d.ids.every((id) => G.hands[0].includes(id)) && placeInHand(d.ids, before);
          if (ok) snd('place');
          render({ fromMap: from, dur: ok ? 240 : 280, ease: ok ? 'cubic-bezier(.2,1,.3,1)' : 'cubic-bezier(.3,.9,.3,1)' });
        } else if (phase === 'human') {
          let ok = false;
          if (meldEl) ok = moveTo(d.ids, { meld: draft.table[+meldEl.dataset.mi] });
          else if (inHand) ok = toHand(d.ids, before);
          else if (el && el.closest('#table')) ok = moveTo(d.ids, { fresh: true });
          render({ fromMap: from, dur: ok ? 240 : 280, ease: ok ? 'cubic-bezier(.2,1,.3,1)' : 'cubic-bezier(.3,.9,.3,1)' });   /* 成功：吸附進位；失敗：飛回原位 */
        }
      } else if (!cancelled) { endDrag(); tap(d.id, d.kind); }
    } finally { endDrag(); }
  };
  window.addEventListener('pointerup', (e) => finish(e, false));
  window.addEventListener('pointercancel', (e) => finish(e, true));
  const abort = () => { if (dg) { const was = dg.active; endDrag(); if (was) render({ noAnim: true }); } };
  window.addEventListener('blur', abort);
  document.addEventListener('visibilitychange', abort);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape') abort(); });

  /* 點選：直接切 class（不重畫），牌才會有「上浮」過渡 */
  /* 放回手牌區：手牌裡的牌＝理牌（換位置）；這回合從手牌放上桌的牌＝收回（自動歸位時回到理牌位置，手動排列時放在手指的位置） */
  function toHand(ids, before) {
    ids = [...new Set(ids)].filter(inDraft);
    if (!ids.length) return false;
    const back = ids.some((id) => !draft.hand.includes(id));
    if (back) { const wasAuto = handMode === 'auto'; if (!moveTo(ids, { hand: true })) return false; if (wasAuto) return true; }
    const ok = placeInHand(ids, before);
    if (ok && !back) { sel.clear(); snd('place'); }
    return ok || back;
  }
  function tap(id, kind) {
    if (TUT.active) return tutTap(id, kind);
    if (kind === 'tbl') return toggleTmark(id);              /* 別人回合點桌上的牌：金框標記／再點取消 */
    if (markMode) { marks.has(id) ? marks.delete(id) : marks.add(id); setClass(id, 'mark', marks.has(id)); $('#bUnmark').disabled = !marks.size && !tmarks.size; return; }
    if (phase !== 'human') return;
    const m = draft.table.find((x) => x.includes(id));
    if (m && isLocked(m)) { shake([id]); snd('error'); return; }
    sel.has(id) ? sel.delete(id) : sel.add(id);
    setClass(id, 'sel', sel.has(id)); document.body.classList.toggle('hasSel', sel.size > 0);
    snd('tap');
  }
  /* 教學局：只接受目前步驟框起來的牌 */
  function tutTap(id, kind) {
    const s = TUT.cur;
    if (!TUT.shown || s.k !== 'tap' || kind !== 'play' || phase !== 'human' || !s.ids.includes(id) || sel.has(id)) return;
    sel.add(id); setClass(id, 'sel', true); document.body.classList.add('hasSel'); snd('tap');
    if (s.ids.every((x) => sel.has(x))) TUT.next(); else TUT.place();
  }
  /* 教學局的點擊：只有目前步驟要的「+」、桌面空白處、按鈕有作用 */
  function tutClick(e) {
    const s = TUT.cur, ok = TUT.shown && phase === 'human' && !!draft;
    const plus = e.target.closest('.plus');
    if (plus) {
      const m = draft && draft.table[+plus.dataset.plus];
      if (ok && s.k === 'plus' && m && m.includes(s.id) && sel.size && moveTo([...sel], { meld: m })) { render({ dur: 240, ease: 'cubic-bezier(.2,1,.3,1)' }); TUT.next(); }
      return;
    }
    const act = e.target.closest('[data-act]');
    if (act) return action(act.dataset.act);
    if (ok && s.k === 'table' && sel.size && e.target.closest('#table') && !e.target.closest('.tile,.meld') && moveTo([...sel], { fresh: true })) { render({ dur: 240 }); TUT.next(); }
  }
  const setClass = (id, c, on) => document.querySelectorAll(`.tile[data-id="${id}"]`).forEach((e) => { if (!e.closest('#ghost')) e.classList.toggle(c, on); });

  /* ───────── 按鈕與點選操作 ───────── */
  document.addEventListener('click', (e) => {
    if (TUT.active) { if (!e.target.closest('#tutBox,#modal')) tutClick(e); return; }
    const plus = e.target.closest('.plus');
    if (plus && phase === 'human') { const ok = moveTo([...sel], { meld: draft.table[+plus.dataset.plus] }); render({ dur: 240, ease: 'cubic-bezier(.2,1,.3,1)' }); return ok; }
    const act = e.target.closest('[data-act]');
    if (act) return action(act.dataset.act);
    if (phase !== 'human' || !sel.size || e.target.closest('.tile,.meld')) return;
    if (e.target.closest('#table')) { moveTo([...sel], { fresh: true }); render({ dur: 240 }); }
    else if (e.target.closest('#hand')) { toHand([...sel], insertBefore(e.clientX, e.clientY, new Set(sel))); render({ dur: 240 }); }
  });
  /* 理牌：自動歸位時在 789／777 之間切換；手動排列過的話，先依目前的 777／789 重新理好並恢復自動歸位 */
  function sortNow() {
    if (handMode === 'auto') sortMode = sortMode === '789' ? '777' : '789';
    handMode = 'auto'; xtra.clear();
    if (G) order = sortHand(order, sortMode);
    if (phase === 'human' && draft) draft.hand = arrange(draft.hand);
    keepNet(); save();
    snd('tap'); render({ wave: true, dur: 380, ease: 'cubic-bezier(.3,.8,.25,1)' });
  }
  function action(a) {
    if (TUT.active && a !== 'rules' && a !== 'snd' && a !== 'sort') {        /* 教學局：重開＝離開教學；其他按鈕只在步驟要求時有作用 */
      if (a === 'restart') return tutQuit();
      const s = TUT.cur;
      if (!TUT.shown || s.k !== 'act' || s.act !== a || phase !== 'human' || !draft) return;
      const an = C.checkDraft(view, draft);
      if (a === 'submit' ? !an.canSubmit : !an.canDraw) return;
      const r = a === 'submit' ? submit() : humanDraw();
      TUT.next();
      return r;
    }
    if (a === 'rules') return showRules();
    if (a === 'restart') return NET ? NET.menu() : showSetup(!!G && phase !== 'over' && phase !== 'idle');
    if (a === 'snd') { A.setMuted(!A.muted); if (!A.muted) snd('tap'); return render({ noAnim: true }); }
    if (!G) return;
    if (a === 'sort') return sortNow();
    if (a === 'mark') { markMode = !markMode; return render({ noAnim: true }); }
    if (a === 'unmark') { marks.clear(); tmarks.clear(); save(); return render({ noAnim: true }); }
    if (phase !== 'human') return;
    if (a === 'undo') { if (hist.length) { draft = JSON.parse(hist.pop()); draft.hand = arrange(draft.hand); sel.clear(); render({ dur: 260 }); } return; }   /* 復原只退出牌動作，不退玩家的理牌 */
    if (a === 'reset') { pushHist(); draft = { table: clone(view.table), hand: arrange(view.hand) }; sel.clear(); return render({ dur: 320 }); }
    if (a === 'submit') return submit();
    if (a === 'draw') return humanDraw();
  }
  async function submit() {
    const an = C.checkDraft(view, draft); if (!an.canSubmit) return;
    if (NET) return netSend(() => NET.play({ table: draft.table.filter((m) => m.length), hand: draft.hand.slice() }), G.iceBroken[0] ? 'place' : 'ice');
    const nx = { table: draft.table.filter((m) => m.length), hand: draft.hand }, iced = G.iceBroken[0], r = G.tj ? TJ.play(G, nx) : C.applyPlay(G, nx);
    if (!r.ok) { snd('error'); return; }
    G = r.state; draft = null; sel.clear(); drawn.clear(); fresh = new Set(an.played); syncOrder(); lastAct[0] = '';
    snd(iced ? 'place' : 'ice'); tjSkipped();
    render({ dur: 280 }); setTimeout(() => { fresh.clear(); }, 1500);
    save(); await afterHuman();
  }
  async function humanDraw() {
    if (!C.checkDraft(view, draft).canDraw || (G.tj && G.tj.offer)) return;
    if (NET) return netSend(() => NET.draw(), 'draw');
    const my = run, rect = $('#pool').getBoundingClientRect(), t = G.pool.length ? G.pool[G.pool.length - 1] : null;
    G = G.tj ? TJ.draw(G) : C.applyDraw(G); draft = null; sel.clear(); drawn.clear(); if (t !== null) drawn.add(t); syncOrder(); tjSkipped();
    snd('draw');
    render({ from: rect, dur: 560, ease: 'cubic-bezier(.15,.9,.25,1)' });     /* 抽牌立刻進手牌，飛入動畫播完才換電腦 */
    save(); await sleep(reduce ? 50 : 620); if (my !== run) return;
    await afterHuman();
  }
  /* ───────── 特鳩模式（G.tj 存在時才會走到）：抽卡、用卡、電腦用卡 ───────── */
  /** GM 單人測試用網址參數（連線房無效）：?tj_cards=dongjie,huanpai 開局就有這些卡；?tj_bot=dongjie 第一位電腦開局就有；?tj_draw=… 指定接下來抽到的卡 */
  function tjForce() {
    if (!GATE.gm) return {};                                /* 只有 GM 能用，免得活動期間有人指定抽卡 */
    const q = new URLSearchParams(location.search), l = (k) => (q.get(k) || '').split(',').filter(TJ.isCard);
    return { give: { 0: l('tj_cards'), 1: l('tj_bot') }, draw: l('tj_draw') };
  }
  /** 剛剛換人時有人被跳過：名牌標示＋中央短訊 */
  function tjSkipped() {
    if (!G.tj || !G.tj.sk.length || G.status !== 'playing') return;
    for (const p of G.tj.sk) lastAct[p] = '被跳過';
    TU.note(G.tj.sk.map((p) => (p === 0 ? '你' : bots[p - 1].name)).join('、') + ' 被跳過！');
  }
  function tjPick(k) {
    if (phase !== 'human' || !G.tj) return;
    if (NET) return netSend(() => NET.pick(k), 'tjget');
    const r = TJ.pick(G, k); if (!r.ok) return snd('error');
    G = r.state; snd('tjget'); save(); render({ noAnim: true });
  }
  /** 用卡：a = {c, tile?, t?}。草稿作廢，這回合直接結束 */
  async function tjUse(a) {
    if (phase !== 'human' || !G.tj) return;
    if (NET) return netSend(() => NET.card(a), 'tap');
    const r = TJ.card(G, a); if (!r.ok) return snd('error');
    const my = run, old = G;
    G = r.state; draft = null; hist = []; sel.clear(); drawn = new Set(G.hands[0].filter((id) => !old.hands[0].includes(id)));
    lastAct[0] = ''; phase = 'bots'; syncOrder(); save();
    await TU.fx(r.ev, old, G); if (my !== run) return;
    render({ from: $('#pool').getBoundingClientRect(), dur: 420 }); tjSkipped();
    await sleep(reduce ? 50 : 350); if (my !== run) return;
    await afterHuman();
  }
  /** 電腦用卡：動畫播完才更新畫面；輪到我被交換／連抽時，新來的牌標綠框 */
  async function tjBot(a, my, p) {
    const r = TJ.card(G, a); if (!r.ok) return false;
    const old = G; G = r.state; fresh = new Set(); lastAct[p] = '用' + TJ.CARDS[a.c].name;
    for (const id of G.hands[0]) if (!old.hands[0].includes(id)) drawn.add(id);
    syncOrder(); save();
    await TU.fx(r.ev, old, G); if (my !== run) return true;
    render({ from: document.querySelector(`.opp[data-p="${p}"]`).getBoundingClientRect(), dur: 420 }); tjSkipped();
    await sleep(reduce ? 50 : 500);
    return true;
  }
  TU.init({
    get G() { return G; }, get phase() { return phase; }, names: (p) => (p === 0 ? '你' : bots[p - 1].name), seatEl: (p) => document.querySelector(`.opp[data-p="${p}"]`),
    face: (id, zz = 0) => `<span class="tile ${zz ? 'zz ' : ''}${C.isJiu(id) ? 'jk ju' : C.isJoker(id) ? 'jk ' + (id === 104 ? 'jr' : 'jb') : 'c' + C.colorOf(id)}">${C.isJoker(id) ? '<svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg>' : `<b>${C.numOf(id)}</b><i>${SHAPES[C.colorOf(id)]}</i>`}${zz ? TU.zzTag(zz) : ''}</span>`,
    sorted: (ids) => arrange(ids), use: tjUse, pick: tjPick, modal, closeModal, snd, look, get home() { return scene === 'home'; },
    toggle: () => {                                         /* 主目錄的「試試看」一定是打開；設定畫面的開關才是切換 */
      if (!GATE.allowed()) return;
      const fest = scene === 'home'; rules = { ...rules, tj: fest || !rules.tj }; snd('tap'); if (fest) showSetup(false); else drawSetup();
    },
    cards: () => modal(`<div class="tut"><h2>特鳩模式的 8 張功能卡</h2>${TU.rulesHTML()}<div class="row"><button type="button" class="pri" data-tj="back">返回設定</button></div></div>`, true),
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tj]'), a = b && b.dataset.tj;
    if (a === 'back') drawSetup();
    else if (a === 'gm' && GATE.gm) { snd('tap'); showGm(); }
    else if (a === 'gmsave') gmWrite(() => GATE.save($('#gmFrom').value, $('#gmTo').value), '已儲存，所有玩家的裝置都會照這個期間開放。');
    else if (a === 'gmclear') gmWrite(() => GATE.clear(), '已關閉，一般玩家看不到特鳩模式了。');
  });

  /* ───────── GM 設定（只有 GM 看得到入口；寫入由資料庫規則再核對一次） ───────── */
  function showGm(msg = '', bad = false) {
    const w = GATE.win, t = GATE.today(GATE.now());
    modal(`<div class="gmp"><h2>GM 設定</h2><p class="stp"><b>特鳩模式開放期間</b></p>
      <p class="gmst">${TU.gmState(GATE)}</p>
      <div class="gmd"><label>起始日<input type="date" id="gmFrom" value="${w ? w.from : t}"></label><label>結束日<input type="date" id="gmTo" value="${w ? w.to : GATE.addDays(t, 6)}"></label></div>
      <p class="sum">以台北時間為準：起始日 00:00 開放，結束日整天都能玩，隔天 00:00 關閉。</p>
      <p class="gmsg ${bad ? 'err' : ''}" role="status">${msg}</p>
      <div class="row"><button type="button" class="pri" data-tj="gmsave">儲存開放期間</button>${w ? '<button type="button" data-tj="gmclear">立即關閉</button>' : ''}</div>
      <p class="sum">關閉後，已經開打的那一場可以打完。你是 GM，不受期間限制，隨時都能開特鳩模式測試。</p>
      <div class="row"><button type="button" data-do="home">返回主目錄</button></div></div>`, true);
  }
  async function gmWrite(f, done) {
    const box = document.querySelector('.gmp'), from = $('#gmFrom').value, to = $('#gmTo').value; if (!box) return;
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; }); box.querySelector('.gmsg').textContent = '儲存中…';
    const r = await f(); if (!box.isConnected || $('#modal').hidden) return;
    snd(r.ok ? 'tjget' : 'error'); showGm(r.ok ? done : esc(r.msg), !r.ok);
    if (!r.ok) { $('#gmFrom').value = from; $('#gmTo').value = to; }      /* 沒寫成功：保留剛才選的日期 */
  }
  /** 不在開放期間：開局設定裡的特鳩模式一律當作關（已經開打的那一場不動） */
  const tjClamp = () => { if (!GATE.allowed()) rules.tj = false; };
  let tjWas = GATE.allowed();
  GATE.on(() => {                                          /* 讀到新的期間、到了開關時刻、辨識出 GM：更新正在看的選單 */
    const ok = GATE.allowed(), home = document.querySelector('#modal .hm'), setup = document.querySelector('#modal #opts, #modal .orows');
    if (ok && !tjWas && tjPref && !(G && !G.tj && G.status === 'playing')) rules.tj = true;
    tjWas = ok;
    if (NET || $('#modal').hidden) return;
    if (home) showHome(); else if (setup) drawSetup();
    else if (document.querySelector('.gmp') && !GATE.gm) showHome();
  });

  async function afterHuman() {
    if (G.status === 'finished') return over();
    await runBots();
  }
  async function runBots() {
    if (scene === 'home') return;                          /* 已經回主目錄：牌局停在存檔，等「繼續上一局」 */
    const my = run;
    phase = 'bots'; render({ noAnim: true });
    while (G.status === 'playing' && G.turn !== 0) { await botTurn(); if (my !== run) return; }
    if (G.status === 'finished') return over();
    beginHuman(); render({ noAnim: true }); snd('turn');              /* 電腦都下完、輪到自己：叮咚 */
  }
  async function botTurn() {
    const my = run, p = G.turn, b = bots[p - 1];
    thinking = p; render({ noAnim: true });
    if (G.tj && G.tj.offer) { G = TJ.pick(G, TJ.aiPick(TJ.pub(G, p))).state; save(); }                 /* 電腦抽卡二選一 */
    const [mv] = await Promise.all([G.tut ? Promise.resolve(TUT.botMove(C.viewOf(G, p))) : chooseMove(p, b), sleep(700 + Math.random() * 600)]);   /* 教學局照劇本走 */      /* 運算與「思考延遲」並行 */
    if (my !== run) return;
    thinking = -1;
    if (G.tj) { const a = TJ.aiCard(TJ.pub(G, p), mv); if (a && await tjBot(a, my, p)) return; }       /* 只用公開資訊決定要不要用卡 */
    const rect = document.querySelector(`.opp[data-p="${p}"]`).getBoundingClientRect();
    const old = new Set(G.table.flat());
    const r = mv.action === 'play' ? (G.tj ? TJ.play(G, mv) : C.applyPlay(G, mv)) : { ok: false };
    if (r.ok) {
      const oldT = clone(G.table);
      G = r.state;
      fresh = new Set(G.table.flat().filter((id) => !old.has(id)));
      const nb = C.brokenOriginals(oldT, G.table).length;
      lastAct[p] = (nb ? `拆${nb}・` : '') + `出${fresh.size}`;
      save();
      await animatePlay(my, oldT, G.table, rect);
      if (my !== run) return;
      tjSkipped();
    } else {
      G = G.tj ? TJ.draw(G) : C.applyDraw(G); fresh = new Set(); lastAct[p] = '抽牌'; snd('draw'); tjSkipped();
      render({ from: rect, dur: 420 });
      save();
    }
    await sleep(reduce ? 50 : 900); if (my !== run) return;
    const f = fresh; setTimeout(() => { if (fresh === f) { fresh = new Set(); document.querySelectorAll('.tile.fresh').forEach((e) => e.classList.remove('fresh')); } }, 600);
  }

  /* 電腦出牌的逐步動畫：①被拆的牌組先標示（橘色虛線）②每個步驟：要接牌的牌組先亮金框，牌依序一張一張飛到位（手牌從電腦頭像飛出、桌牌從原牌組飛出）③新組完成短暫綠框；Joker 發光。
     最終桌面＝核心驗證過的結果；動畫期間 showT 只是「顯示用的中間桌面」，不影響遊戲狀態。
     節奏（每段幾毫秒）在 core 的 ANIM／animPlan：連線版權威端用同一份時間表算「動畫結束＝下一位開始倒數」。連線版其他玩家出牌（真人、電腦）也播這段。 */
  async function animatePlay(my, oldT, newT, rect) {
    const T = C.ANIM, plan = C.planTable(oldT, newT), { stag } = C.animPlan(oldT, newT, plan), wait = (ms) => sleep(reduce ? 40 : ms), live = () => my === run;
    const ents = oldT.map((m, i) => ({ key: i, ids: m.slice(), flag: '' }));
    const show = () => { showT = ents.map((e) => e.ids); showF = ents.map((e) => e.flag); };
    try {
      if (plan.broken.length) {
        plan.broken.forEach((i) => { ents[i].flag = 'brk'; });
        show(); render({ noAnim: true }); snd('tap'); await wait(T.broken); if (!live()) return;
      }
      for (const st of plan.steps) {
        const moving = C.stepMoving(oldT, st);
        let dest = st.bases.length ? ents.find((e) => e.key === st.bases[0]) : null;
        if (dest) { dest.flag = 'tgt'; show(); render({ noAnim: true }); await wait(T.target); if (!live()) return; }
        const mset = new Set(moving);
        for (const e of ents) e.ids = e.ids.filter((id) => !mset.has(id));
        if (!dest) { dest = { key: 'n' + ents.length, ids: [], flag: 'new' }; ents.push(dest); }
        dest.ids = dest.ids.concat(moving);
        for (let i = ents.length - 1; i >= 0; i--) if (!ents[i].ids.length) ents.splice(i, 1);
        show(); snd('bot');
        render({ from: rect, order: moving, stagger: stag, dur: T.fly });
        moving.filter(C.isJoker).forEach((id) => { const el = document.querySelector(`.tile[data-id="${id}"]`); if (el) { el.classList.add('jglow'); setTimeout(() => el.classList.remove('jglow'), 1400); } });
        await wait(moving.length * stag + T.fly + T.settle); if (!live()) return;
        dest.flag = '';
      }
    } finally {
      showT = null; showF = [];
    }
    if (live()) { render({ dur: T.final }); }
  }
  /** 連線版的短版（重組太複雜、逐步動畫會超過時限時）：直接換成新桌面，所有變動過的牌組亮綠框一下 */
  async function flashChanged(my, oldT, newT, rect) {
    const was = new Set(oldT.map(sig));
    try {
      showT = newT; showF = newT.map((m) => (was.has(sig(m)) ? '' : 'new'));
      snd('bot'); render({ from: rect, dur: C.ANIM.fly });
      await sleep(reduce ? 40 : C.ANIM.netSimple);
    } finally { if (my === run) { showT = null; showF = []; } }
    if (my === run) render({ dur: C.ANIM.final });
  }

  /* ───────── 開局設定、結算、規則、對話框 ───────── */
  function modal(html, lock) { if (emo) emo.close(); const m = $('#modal'); m.innerHTML = `<div class="sheet">${html}</div>`; m.dataset.lock = lock ? '1' : ''; m.hidden = false; }
  function closeModal() { $('#modal').hidden = true; scene = null; if (G) look(); }
  $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && !e.target.dataset.lock) closeModal(); });
  /* 開局流程：① 選破冰規則 → ② 依序替三位對手各選難度（可混搭）→ 開始。可返回上一步修改，選擇會保留。 */
  let su = { step: 'ice', lv: [null, null, null], inGame: false };
  function showSetup(inGame) {
    su = { step: 'ice', lv: [null, null, null], inGame: !!inGame };
    drawSetup();
  }
  function drawSetup() {
    tjClamp();
    const inGame = su.inGame, sv = !inGame && su.step === 'ice' ? loadSave() : null;
    scene = 'setup'; look();
    const iceName = (rules.tj ? '特鳩模式・' : '') + (rules.ice === 0 ? '免破冰點數' : '標準破冰') + '・' + C.ROUND_NAMES[rules.rounds || 1], title = `<h2>${TU.title(rules.tj)}</h2>`;
    const ranked = !rules.tj && rules.ice === 30 && C.RANK_ROUNDS.includes(rules.rounds || 1);
    if (su.step === 'ice') {
      const svRound = (sv && (sv.tj || (sv.G && sv.G.tj)) ? '特鳩模式・' : '') + (sv && sv.M && sv.M.rounds > 1 ? `${C.ROUND_NAMES[sv.M.rounds]}賽第 ${sv.next ? sv.M.round + 1 : sv.M.round} 局・` : '');
      const svInfo = !sv ? '' : sv.next ? `${svRound}下一局還沒開始・${sv.ice ? '標準破冰' : '免破冰點數'}` : `${svRound}你 ${sv.G.hands[0].length} 張・牌堆 ${sv.G.pool.length} 張・${sv.G.iceBreakPoints ? '標準破冰' : '免破冰點數'}`;
      const resumeBtn = sv ? `<button type="button" class="pri wide" data-do="resume">繼續上一局<small>${svInfo}</small></button><p class="or">或開新的一局</p>` : '';
      modal(`${title}
      ${resumeBtn}<p class="stp"><b>第 1 步 / 共 2 步</b>　選擇規則與局數</p>
      <div class="opts" id="opts">
        <button type="button" class="opt ${rules.ice === 30 ? 'on' : ''}" data-ice="30"><b>標準破冰</b><span>第一次出牌，自己的牌要組成合計 30 點以上</span></button>
        <button type="button" class="opt ${rules.ice === 0 ? 'on' : ''}" data-ice="0"><b>免破冰點數</b><span>第一次出牌只要全靠自己的牌、不借桌牌，點數不限；之後就能動桌上的牌</span></button>
      </div>
      <p class="stp">局數</p>
      <div class="seg rnds">${C.MATCH_ROUNDS.map((r) => `<button type="button" class="${(rules.rounds || 1) === r ? 'on' : ''}" data-rounds="${r}">${C.ROUND_NAMES[r]}</button>`).join('')}</div>
      ${GATE.allowed() ? `<p class="stp">節慶特別企劃</p>
      <button type="button" class="tjsw ${rules.tj ? 'on' : ''}" data-tj="mode" role="switch" aria-checked="${rules.tj}"><img src="${TJ.imgOf('back')}" alt=""><span><b>特鳩模式</b>每 3 回合抽功能卡：凍結、跳過、換牌、召喚鳩牌…</span><i>${rules.tj ? '開' : '關'}</i></button>` : ''}
      ${rules.tj ? '<p class="sum"><button type="button" class="lnk" data-tj="cards">看 8 張功能卡與規則</button></p>' : ''}
      <p class="sum" id="rkHint">${ranked ? '這個設定的成績可以登上排行榜。' : rules.tj ? '特鳩模式不列入排行榜。' : '排行榜只收「標準破冰」的一局、三局；這個設定不列入排行榜。'}</p>
      <div class="row"><button class="pri" data-do="next">下一步：選對手</button>${inGame ? '<button type="button" data-do="cancel">繼續目前這局</button>' : ''}</div>
      <div class="row"><button type="button" data-do="home">返回主目錄</button></div>`, !inGame);
      return;
    }
    const names = C.botNames(su.lv), done = su.lv.filter(Boolean).length, cur = su.lv.findIndex((x) => !x);
    const rows = su.lv.map((lv, k) => {
      const locked = k > 0 && !su.lv[k - 1];                         /* 逐一選：前一位選完才開放下一位 */
      const chips = C.BOT_STAGES.map((b) => `<button type="button" class="chip ${lv === b.id ? 'on' : ''}" data-lv="${k}:${b.id}" ${locked ? 'disabled' : ''}><b>${b.stage}</b></button>`).join('');
      return `<div class="orow ${k === cur ? 'cur' : ''} ${locked ? 'lock' : ''}" data-k="${k}"><div class="oh"><span class="on">對手 ${k + 1}・${C.BOT_SEATS[k]}</span><span class="pick">${names[k] ? names[k] : (k === cur ? '請選擇難度' : '尚未選擇')}</span></div><div class="chips">${chips}</div></div>`;
    }).join('');
    modal(`${title}
      <p class="stp"><b>第 2 步 / 共 2 步</b>　選三位對手的難度（可混搭）</p>
      <p class="sum">規則：<b>${iceName}</b>${ranked ? '' : '（不列入排行榜）'}　<button type="button" class="lnk" data-do="back">修改</button></p>
      <div class="orows">${rows}</div>
      <p class="roster">已選 ${done} / 3${done ? '：' + names.filter(Boolean).join('、') : ''}</p>
      <div class="row"><button type="button" data-do="back">上一步</button><button class="pri" data-do="go" ${done === 3 ? '' : 'disabled'}>${inGame ? '重新開始' : '開始對局'}</button></div><div class="row">${inGame ? '<button type="button" data-do="cancel">繼續目前這局</button>' : ''}<button type="button" data-do="home">返回主目錄</button></div>`, !inGame);
  }
  document.addEventListener('click', (e) => {
    const o = e.target.closest('.opt'); if (o) { rules = { ...rules, ice: +o.dataset.ice }; return drawSetup(); }
    const rb = e.target.closest('[data-rounds]'); if (rb) { rules = { ...rules, rounds: +rb.dataset.rounds }; return drawSetup(); }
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
    if (d === 'cancel') { if (G && !NET && !G.tut) rules.tj = !!G.tj; closeModal(); }   /* 沒有重開：這一場的模式不變 */
    if (d === 'again') showSetup(false);
    if (d === 'nextround') { if (M && G && G.status === 'finished' && M.hist.length >= M.round && M.round < M.rounds) { M.round++; newRound(); } return; }
    if (d === 'home') return showHome();
    if (d === 'solo') return showSetup(false);
    if (d === 'tutorial') return startTutorial();
    if (d === 'rank') return showRank();
    if (d === 'rkopt') { RKV[b.dataset.k] = +b.dataset.v; return showRank(); }
    if (d === 'rules') return showRules(true);
    if (d === 'tutquit') return tutQuit();
    if (d === 'tutnext') return TUT.next();
    if (d === 'rksubmit') return rkDoSubmit();
  });
  /* ───────── 排行榜：只有單人模式有（比照鳩特花牌：連線對局不顯示、不記錄） ─────────
     分榜＝破冰規則 × 三位對手中最低的難度（C.soloBoard）；成績＝贏牌時拿到的點數（其他三家剩牌點數總和），每個分榜取前十名。
     贏牌且進得了前十，結算畫面會出現填名字「登上排行榜」；資料走 rummikub_net.js 的 soloTop／soloSubmit（季度路徑、讀寫完就斷線）。 */
  const RK_LV = ['幼年', '青年', '成年', '大師'];          /* 與開局選對手的難度（C.BOT_STAGES）同名 */
  let RKV = { r: 1, d: 3 };
  function rkNet(ms = 6000) {
    return new Promise((res, rej) => {
      if (window.RKNet) return res(window.RKNet);
      const t = setTimeout(() => rej(new Error('offline')), ms);
      addEventListener('rknet-ready', () => { clearTimeout(t); res(window.RKNet); }, { once: true });
    });
  }
  const rkTimeout = (pr, ms = 8000) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  const rkTop = async (board) => rkTimeout((await rkNet()).soloTop(board, 10));
  const rkErr = (e) => (/permission|denied/i.test(String(e && e.message || e)) ? '排行榜尚未開通（資料庫權限）。' : '目前連不上排行榜，請確認網路後再試。');
  function rkTable(list, hi) {
    if (!list.length) return '<p>本季這個分榜還沒有人上榜，搶第一吧！</p>';
    const medal = (i) => 'medal m' + (i < 3 ? i + 1 : i < 5 ? 4 : 5);
    return `<table class="res rank"><tr><th>#</th><th>玩家</th><th>點數</th></tr>${list.map((x, i) => `<tr class="${medal(i)}${x.id === hi ? ' me' : ''}"><td>${i + 1}</td><td class="rk-nm">${esc(x.n)}</td><td>${x.s}</td></tr>`).join('')}</table>`;
  }
  /** 主目錄「戰功彪炳」：單人模式各分榜的本季前十名（上方季別列＋歷屆前三）。只有標準破冰；局數只有一局、三局 */
  function showRank() {
    const o = (k, v, t) => `<button type="button" data-do="rkopt" data-k="${k}" data-v="${v}" class="${RKV[k] === v ? 'on' : ''}">${t}</button>`;
    const bOf = () => `i30_d${RKV.d}` + (RKV.r === 1 ? '' : '_r' + RKV.r), board = bOf();
    modal(`<h2>🏆 戰功彪炳</h2><p class="sum">單人模式排行榜（標準破冰）：整場累計點數。依局數（一局／三局）與「三位對手中最弱的難度」分榜，各取前十名；免破冰點數、五局與多人對戰不列入。</p>
      <div class="seg">${C.RANK_ROUNDS.map((r) => o('r', r, C.ROUND_NAMES[r])).join('')}</div>
      <div class="seg">${[3, 2, 1, 0].map((d) => o('d', d, d === 3 ? '全大師' : RK_LV[d] + '以上')).join('')}</div>
      <div id="rkRank"><p>讀取中…</p></div>
      <div class="row"><button type="button" class="pri" data-do="home">返回主目錄</button></div>`, true);
    rkTop(board).then((list) => {
      const el = $('#rkRank'); if (!el || bOf() !== board) return;
      el.innerHTML = rkTable(list);
      if (window.JutorSeason) window.JutorSeason.decorate(el, 'rummikub', board);
    }).catch((e) => { const el = $('#rkRank'); if (el) el.innerHTML = `<p>${rkErr(e)}</p>`; });
  }
  /** 單人結算（整場最後一局）：累計點數為正且進得了該分榜前十名，就讓玩家填名字登上排行榜 */
  function rkFinal(score, board) {
    const el = $('#rkBox'); if (!el || !board) return;
    const g = G, title = `<p class="sum">排行榜・${C.soloBoardName(board)}</p>`;
    if (!(score > 0)) { el.innerHTML = ''; return; }
    el.innerHTML = title + '<p>讀取排行榜中…</p>';
    rkTop(board).then((list) => {
      if (G !== g || !$('#rkBox')) return;
      const ok = list.length < 10 || score > list[list.length - 1].s;
      let nm = ''; try { nm = localStorage.getItem('rk_name') || ''; } catch (_) { /* */ }
      $('#rkBox').innerHTML = title + (ok
        ? `<div class="row"><input id="rkSoloName" maxlength="12" autocomplete="nickname" placeholder="輸入你的名字" value="${esc(nm)}"><button type="button" class="pri" data-do="rksubmit">登上排行榜</button></div>`
        : `<p>再多 ${list[list.length - 1].s - score + 1} 點就能進前十！</p>`) + `<div id="rkList">${rkTable(list)}</div>`;
      g.rkPending = ok ? { board, score } : null;
    }).catch((e) => { const b = $('#rkBox'); if (b) b.innerHTML = title + `<p>${rkErr(e)}</p>`; });
  }
  async function rkDoSubmit() {
    const inp = $('#rkSoloName'), p = G && G.rkPending; if (!inp || !p) return;
    const ON = window.JutorRummikubOnline, n = inp.value.replace(/[\u0000-\u001f<>&"'`]/g, '').trim().slice(0, 12);
    if (!n) { inp.focus(); return toastMsg('請輸入名字'); }
    if (ON && ON.badName && ON.badName(n)) { inp.focus(); return toastMsg('名字含有不適當的字詞，請換一個'); }
    try { localStorage.setItem('rk_name', n); } catch (_) { /* */ }
    const btn = document.querySelector('[data-do="rksubmit"]'); if (btn) { btn.disabled = true; btn.textContent = '送出中…'; }
    const g = G;
    try {
      const net = await rkNet(), id = await rkTimeout(net.soloSubmit(p.board, { n, s: p.score }));
      g.rkPending = null;
      const list = await rkTop(p.board), box = $('#rkBox');
      if (G === g && box) box.innerHTML = `<p class="sum">排行榜・${C.soloBoardName(p.board)}</p><p>已登上排行榜！</p>${rkTable(list, id)}`;
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = '登上排行榜'; }
      toastMsg('送出失敗：' + rkErr(e));
    }
  }
  function toastMsg(m) { const ON = window.JutorRummikubOnline; if (ON && ON.toast) ON.toast(m); else alert(m); }
  const STAMP = '<div class="stamp"><svg viewBox="0 0 956 936"><use href="#jt"/></svg><b>勝</b></div>';      /* 勝利才蓋章 */
  /** 結算畫面；連線版傳入 net = {deltas, names, buttons, note, head?, tot?, champ?}（座位已轉成「我」在 0 號；多局賽帶 tot 累計與整場排名 champ） */
  function over(net) {
    if (!net && G && G.tut) return tutOver();
    phase = 'over'; scene = null;
    const d = net ? net.deltas : C.scoreRound(G.hands, G.winner), names = net ? net.names : ['你', ...bots.map((b) => b.name)];
    if (!net && M && M.hist.length < M.round) M.hist.push(d.slice());          /* 每局只記一次（重畫結算不重複加） */
    render({ noAnim: true }); save();
    const multi = net ? !!net.tot : M && M.rounds > 1, last = !net && (!M || M.round >= M.rounds), tot = net ? net.tot : multi ? totals() : null;
    const rows = names.map((n, i) => `<tr class="${i === G.winner ? 'w' : ''}"><td>${esc(n)}${i === G.winner ? ' 勝' : ''}</td><td>${C.handPoints(G.hands[i])}</td><td class="${d[i] >= 0 ? 'pos' : 'neg'}">${fmt(d[i])}</td>${multi ? `<td class="${tot[i] >= 0 ? 'pos' : 'neg'}">${fmt(tot[i])}</td>` : ''}</tr>`).join('');
    const mine = G.winner === 0;
    const head = net ? net.head || '' : multi ? `<p class="sum">${C.ROUND_NAMES[M.rounds]}賽・第 ${M.round} / ${M.rounds} 局</p>` : '';
    let champ = net ? net.champ || '' : '';
    if (!net && multi && last) {
      const top = Math.max(...tot), who = names.filter((_, i) => tot[i] === top);
      champ = `<p class="champ"><b>整場結束</b>：${tot[0] === top ? (who.length > 1 ? '你和 ' + who.slice(1).map(esc).join('、') + ' 並列第一' : '你拿下整場第一！') : esc(who.join('、')) + ' 拿下整場第一'}（你累計 ${fmt(tot[0])} 點）</p>`;
    }
    const board = !net && last && !G.tj ? C.soloBoard(G.iceBreakPoints, bots.map((b) => b.id), M ? M.rounds : 1) : null;
    const score = !net && last ? (M ? totals()[0] : d[0]) : 0;
    const noRank = !net && last && !board && score > 0 ? `<p class="sum">${G.tj ? '特鳩模式不列入排行榜。' : '排行榜只收「標準破冰」的一局、三局，這場不列入排行榜。'}</p>` : '';
    const btns = net ? net.buttons : last
      ? '<button class="pri" data-do="again">再來一局</button><button type="button" data-do="home">返回主目錄</button>'
      : `<button class="pri" data-do="nextround">下一局（第 ${M.round + 1} / ${M.rounds} 局）</button><button type="button" data-do="home">返回主目錄</button>`;
    snd(mine ? 'win' : 'lose');
    setTimeout(() => {
      if (net && (!NET || phase !== 'over')) return;
      modal(`${mine ? STAMP : ''}${head}<h2>${mine ? '你贏了' : esc(names[G.winner]) + ' 獲勝'}</h2>${G.stalemate ? '<p>牌堆用完、沒人能出牌：剩牌點數最低者獲勝。</p>' : ''}${net && net.note ? `<p>${net.note}</p>` : ''}<table class="res"><tr><th></th><th>剩牌點數</th><th>本局</th>${multi ? '<th>累計</th>' : ''}</tr>${rows}</table>${champ}${noRank}${!net && last ? '<div id="rkBox"></div>' : ''}<div class="row">${btns}</div>`, !net && !last);
      if (board && score > 0) rkFinal(score, board);
      if (mine && A) { const sv = document.querySelector('.stamp svg'); A.stampOnLand(sv, G, { reduce }); }
    }, 500);
  }
  /* ───────── 主目錄：單人模式／多人對戰／新手教學／戰功彪炳 ─────────
     主目錄是權威畫面：GM 設定只看 GATE.gm，節慶入口只看 GATE.allowed()（GM 或開放期間），主題與標題固定是一般版。
     不看 rules.tj、上一局或房間留下的狀態，所以從哪裡回來都一樣。 */
  function showHome() {
    if (NET) return;                                     /* 連線房間內不回主目錄（由連線畫面自己處理） */
    const sv = loadSave();
    if (G && phase !== 'over' && phase !== 'idle') save();
    if (G && !G.tut && G.status === 'playing') { run++; killWorker(); }      /* 打到一半回來：背景的牌局停下，不會再跳出畫面 */
    scene = 'home'; tjClamp(); TU.reset(); look(); $('#tjTray').hidden = true;
    modal(`<div class="hm">
      <div class="hhd"><svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg><div><h2>${TU.title(false)}</h2><p>把數字牌排成順子與同號組，先出完的人獲勝</p></div></div>
      <div class="hmenu">
        <button type="button" class="hbtn" data-do="solo"><i aria-hidden="true">👤</i><b>單人模式</b><small>${sv ? '有上一局可以繼續・' : ''}選破冰規則、局數與三位電腦對手</small></button>
        <button type="button" class="hbtn" data-do="online"><i aria-hidden="true">🌐</i><b>多人對戰</b><small>進大廳選房間，和其他玩家連線對戰</small></button>
        <button type="button" class="hbtn" data-do="tutorial"><i aria-hidden="true">📖</i><b>新手教學</b><small>和幼年小廖打一場 1 對 1 教學局，一步一步學會出牌</small></button>
        <button type="button" class="hbtn" data-do="rank"><i aria-hidden="true">🏆</i><b>戰功彪炳</b><small>單人模式本季排行榜與歷屆前三名人堂</small></button>${GATE.gm ? `
        <button type="button" class="hbtn" data-tj="gm"><i aria-hidden="true">🛠</i><b>GM 設定</b><small>${TU.gmState(GATE)}</small></button>` : ''}
      </div>${!GATE.allowed() ? '' : `<p></p><button type="button" class="tjsw" data-tj="mode"><img src="${TJ.imgOf('back')}" alt=""><span><b>節慶企劃：特鳩模式</b>抽功能卡、整對手，和電腦熱鬧打一場${GATE.isOpen() ? `（開放到 ${TU.md(GATE.win.to)}）` : ''}</span><i>試試看</i></button>`}<div class="row"><button type="button" class="lnk" data-do="rules">規則說明</button></div></div>`, true);
  }

  /* ───────── 新手教學：比照鳩特花牌，寫死的 1 對 1 教學局（固定發牌、固定牌堆、對手照劇本走），聚光燈＋箭頭＋說明 ─────────
     不存檔、不進排行榜、不影響單人／連線對局。步驟種類：
       next：看說明按「下一步」；tap：依序點框起來的牌（ids 全選到才往下）；table：點桌面空白處放成新牌組；
       plus：點指定牌組右上角的「+」；act：按指定按鈕（出牌／抽牌）。wait：等輪到你（對手回合結束）才出現。 */
  const TT = (c, n, k = 0) => C.makeTileId(c, n, k);            /* 顏色 0 黑◆ 1 藍▲ 2 紅● 3 橘■ */
  const TUT_HAND = [TT(0, 10), TT(1, 10), TT(2, 10), TT(3, 10), TT(2, 1), TT(2, 2), TT(2, 3), TT(2, 4), TT(2, 5), TT(2, 8), TT(2, 9), TT(3, 5), TT(3, 7), TT(3, 8)];
  const TUT_BOT = [TT(1, 11), TT(1, 12), TT(1, 10, 1), TT(0, 1), TT(0, 4), TT(0, 7), TT(0, 12, 1), TT(3, 2), TT(3, 12), TT(2, 6, 1), TT(2, 13), TT(1, 3), TT(1, 6, 1), TT(0, 9, 1)];
  const TUT_JOKER = 104;
  /* 牌堆從尾端抽：①小廖抽到藍 13 ②小廖再抽一張 ③你抽到 Joker */
  const TUT_POOL_TOP = [TT(1, 13), TT(3, 13, 1), TUT_JOKER];
  const TUT_BOT_MOVES = [
    () => ({ action: 'draw' }),
    (v) => { const m = [TT(1, 11), TT(1, 12), TT(1, 13)]; return { action: 'play', table: [...clone(v.table), m], hand: v.hand.filter((id) => !m.includes(id)) }; },
    () => ({ action: 'draw' }),
    (v) => ({ action: 'play', table: v.table.map((m) => (m.includes(TT(1, 11)) ? [...m, TT(1, 10, 1)] : m.slice())), hand: v.hand.filter((id) => id !== TT(1, 10, 1)) }),
  ];
  const tn = (c, n) => `<span class="tt c${c}">${['黑', '藍', '紅', '橘'][c]} ${n}</span>`;
  const TUT_STEPS = [
    { k: 'next', t: '歡迎來到鳩特拉密！', x: '這是一場寫死的 1 對 1 教學局：你和「幼年小廖」對打，從破冰一路打到出完牌，大約 3 分鐘。教學中的發牌和對手的動作都是固定的。' },
    { k: 'next', sel: '#hand', t: '你的手牌', x: '下面是你的 14 張手牌：數字 1～13、四種顏色（黑◆ 藍▲ 紅● 橘■）。目標是<b>先把手牌全部出完</b>。' },
    { k: 'next', sel: '#opps', t: '對手', x: '教學只有一位對手；正式的單人模式是三位電腦對手，可以各自選幼年／青年／成年／大師。' },
    { k: 'next', sel: '#table', t: '桌面', x: '大家出的牌都放在桌面。每一組都要是<b>順子</b>（同色連號、至少 3 張）或<b>同號組</b>（同數字不同色、3～4 張）。' },
    { k: 'next', sel: '#ice', t: '破冰', x: '第一次出牌叫「破冰」：只能用自己的牌組成新牌組，合計要 <b>30 點</b>以上。這條進度條會顯示你湊到幾點。' },
    { k: 'tap', ids: [TT(0, 10), TT(1, 10), TT(2, 10)], t: '選牌', x: `依序點 ${tn(0, 10)}、${tn(1, 10)}、${tn(2, 10)}：同數字、不同顏色，可以組成同號組。` },
    { k: 'table', t: '放到桌上', x: '點桌面的空白處，選好的牌就會放成一個新牌組。（正式對局也可以直接把牌拖到桌上。）' },
    { k: 'act', act: 'submit', t: '出牌破冰', x: '10＋10＋10＝30 點，剛好破冰！按「出牌」送出。' },
    { k: 'next', wait: true, sel: '#opps', t: '換對手', x: '輪到小廖：他湊不到 30 點，只好抽一張牌。現在又輪到你了。' },
    { k: 'tap', wait: true, ids: [TT(3, 10)], t: '接牌', x: `破冰之後就能把牌接到桌上的牌組。先點你的 ${tn(3, 10)}。` },
    { k: 'plus', id: TT(0, 10), t: '點「+」', x: '再點這組右上角的「+」，把它加進去，變成四張的同號組。' },
    { k: 'tap', ids: [TT(2, 1), TT(2, 2), TT(2, 3), TT(2, 4), TT(2, 5)], t: '再組一個順子', x: `依序點${tn(2, 1)}、2、3、4、5：同顏色、數字連續，就是順子。` },
    { k: 'table', t: '放到桌上', x: '點桌面空白處，放成新牌組。' },
    { k: 'act', act: 'submit', t: '出牌', x: '同一回合可以接牌、也可以放新牌組，只要桌上每一組都合法就能出牌。' },
    { k: 'next', wait: true, sel: '#melds', t: '小廖破冰了', x: `小廖剛剛抽到${tn(1, 13)}，用藍 11、12、13（36 點）破冰。` },
    { k: 'next', sel: '#melds', t: '重組桌面', x: `破冰後還能<b>拆開桌上的牌組</b>來用，只要回合結束時桌上每一組都合法。你有${tn(2, 8)}、${tn(2, 9)}，缺一張紅 10……桌上的同號組正好有！` },
    { k: 'tap', ids: [TT(2, 8), TT(2, 9), TT(2, 10)], t: '借桌上的牌', x: `點你的${tn(2, 8)}、${tn(2, 9)}，再點桌上同號組裡的${tn(2, 10)}。` },
    { k: 'table', t: '組成新順子', x: '點桌面空白處，排成紅 8、9、10 順子。同號組剩黑、藍、橘三張 10，仍然合法。' },
    { k: 'act', act: 'submit', t: '出牌', x: '按「出牌」。' },
    { k: 'next', wait: true, sel: '#hand', t: '出不了牌的時候', x: `小廖又抽了一張。你剩${tn(3, 5)}、${tn(3, 7)}、${tn(3, 8)}，湊不成牌組，也接不上桌上任何一組。` },
    { k: 'act', act: 'draw', t: '抽牌', x: '出不了牌（或不想出）就按「抽牌」，抽一張後換下一位。' },
    { k: 'next', wait: true, sel: '#hand', t: '抽到鳩特 Joker！', x: '綠框的就是剛抽到的 <b>Joker</b>，它可以代替任何一張牌。另外，小廖把藍 10 接到了他的順子前面。' },
    { k: 'tap', ids: [TT(3, 5), TUT_JOKER, TT(3, 7), TT(3, 8)], t: '最後一手', x: `點${tn(3, 5)}、Joker、${tn(3, 7)}、${tn(3, 8)}：Joker 會當作橘 6。` },
    { k: 'table', t: '放到桌上', x: '點桌面空白處。' },
    { k: 'act', act: 'submit', t: '出完獲勝', x: '按「出牌」，手牌全部出完就贏了！' },
    { k: 'end' },
  ];
  const TUT = {
    i: -1, active: false, raf: 0, iv: 0, botN: 0,
    get cur() { return TUT_STEPS[this.i] || {}; },
    on() { this.active = true; this.botN = 0; document.body.classList.add('tutor'); $('#tut').hidden = false; cancelAnimationFrame(this.raf); clearInterval(this.iv); const f = () => { this.raf = requestAnimationFrame(f); this.place(); }; f(); this.iv = setInterval(() => this.place(), 150); },
    off() { if (!this.active) return; this.active = false; cancelAnimationFrame(this.raf); clearInterval(this.iv); document.body.classList.remove('tutor'); $('#tut').hidden = true; },
    go(i) { this.i = i; this.paint(); },
    next() { if (!this.active) return; this.go(this.i + 1); },
    get shown() { const s = this.cur; return this.active && !!s.t && (!s.wait || (phase === 'human' && !!draft)); },
    botMove(v) { const f = TUT_BOT_MOVES[this.botN++]; return f ? f(v) : { action: 'draw' }; },
    paint() {
      const s = this.cur, b = $('#tutBox'); if (!this.shown) { this.place(); return; }
      const cue = { next: '', tap: '點框起來的牌', table: '點桌面空白處', plus: '點「+」', act: '按框起來的按鈕' }[s.k] || '';
      b.innerHTML = `<b>${s.t}</b><div class="tx">${s.x}</div><div class="tb"><span class="pill">${cue}</span>${s.k === 'next' ? '<button type="button" class="pri" data-do="tutnext">下一步</button>' : ''}<button type="button" data-do="tutquit">跳過教學</button></div>`;
      b.dataset.i = this.i; this.place();
    },
    target() {
      const s = this.cur;
      if (s.sel) return document.querySelector(s.sel);
      if (s.k === 'tap') { const id = s.ids.find((x) => !sel.has(x)); return id == null ? null : document.querySelector(`#hand .tile[data-id="${id}"],#melds .tile[data-id="${id}"]`); }
      if (s.k === 'table') return $('#table');
      if (s.k === 'plus') { const el = document.querySelector(`#melds .tile[data-id="${s.id}"]`); return el && el.closest('.meld'); }
      if (s.k === 'act') return $(s.act === 'draw' ? '#bDraw' : '#bSubmit');
      return null;
    },
    place() {
      const box = $('#tutBox'), sp = $('#tutSpot'), ar = $('#tutArrow'), dim = $('#tutDim');
      if (!this.shown) { box.hidden = sp.hidden = ar.hidden = dim.hidden = true; return; }
      if (+box.dataset.i !== this.i) this.paint();
      box.hidden = false;
      const el = this.target(), H = innerHeight;
      if (!el || !el.getBoundingClientRect().width) { sp.hidden = ar.hidden = true; dim.hidden = false; box.style.top = Math.max(10, (H - box.offsetHeight) / 2) + 'px'; return; }
      dim.hidden = true; sp.hidden = ar.hidden = false;
      const r = el.getBoundingClientRect(), p = 5, below = r.top + r.height / 2 < H * 0.5;
      Object.assign(sp.style, { left: r.left - p + 'px', top: r.top - p + 'px', width: r.width + 2 * p + 'px', height: r.height + 2 * p + 'px' });
      box.style.top = (below ? Math.min(H - box.offsetHeight - 10, r.bottom + p + 30) : Math.max(10, r.top - p - 30 - box.offsetHeight)) + 'px';
      ar.className = below ? 'up' : ''; ar.style.left = r.left + r.width / 2 - 12 + 'px'; ar.style.top = (below ? r.bottom + p + 2 : r.top - p - 28) + 'px';
    },
  };
  /** 開始新手教學：寫死的發牌（你 14 張、幼年小廖 14 張、牌堆尾端是劇本要抽的牌） */
  function startTutorial() {
    if (NET) return;
    if (G && !G.tut && phase !== 'over' && phase !== 'idle') save();          /* 單人對局中途進教學：原本的存檔保留 */
    run++; killWorker(); endDrag(); closeModal(); clearEmoji(); TU.reset();
    const used = new Set([...TUT_HAND, ...TUT_BOT, ...TUT_POOL_TOP]);
    const rest = C.createDeck().filter((id) => !used.has(id));
    G = { players: 2, hands: [sortHand(TUT_HAND, '789'), TUT_BOT.slice()], pool: [...rest, ...TUT_POOL_TOP.slice().reverse()], table: [], iceBroken: [false, false], turn: 0, passes: 0, status: 'playing', winner: null, stalemate: false, iceBreakPoints: 30, tut: true };
    M = null; bots = [{ id: 'easy', name: C.botNames(['easy', 'easy', 'easy'])[0], rc: SEAT_RC[0], ...LEVEL_CFG.easy }];
    sortMode = '789'; handMode = 'auto'; xtra.clear(); tmarks.clear(); marks.clear(); markMode = false; sel.clear(); fresh = new Set(); drawn.clear(); lastAct = ['', '', '', ''];
    order = sortHand(G.hands[0], sortMode);
    beginHuman(); render({ from: $('#pool').getBoundingClientRect(), stagger: true, dur: 420 });
    snd('ident');
    TUT.on(); TUT.go(0);
  }
  function tutQuit() {
    TUT.off(); run++; killWorker(); endDrag();
    G = null; draft = null; view = null; phase = 'idle'; showT = null; bots = []; sel.clear();
    $('#melds').innerHTML = ''; $('#hand').innerHTML = ''; $('#opps').innerHTML = ''; syncEmoji(); $('#rinfo').hidden = true;
    showHome();
  }
  /** 教學局結算：說明計分，不進排行榜、不存檔 */
  function tutOver() {
    phase = 'over'; TUT.off(); render({ noAnim: true });
    const d = C.scoreRound(G.hands, G.winner), names = ['你', bots[0].name];
    const rows = names.map((n, i) => `<tr class="${i === G.winner ? 'w' : ''}"><td>${esc(n)}${i === G.winner ? ' 勝' : ''}</td><td>${C.handPoints(G.hands[i])}</td><td class="${d[i] >= 0 ? 'pos' : 'neg'}">${fmt(d[i])}</td></tr>`).join('');
    snd('win');
    setTimeout(() => {
      if (!G || !G.tut) return;
      modal(`${STAMP}<h2>教學完成！</h2>
        <table class="res"><tr><th></th><th>剩牌點數</th><th>本局</th></tr>${rows}</table>
        <p class="tutnote">計分：有人出完牌時，其他人扣掉手上剩牌的點數（Joker 一張 30 點），贏家拿走這些點數的總和。</p>
        <p class="sum">你已經學會破冰、接牌、重組桌面、抽牌和 Joker。正式單人模式可選破冰規則、局數（一／三／五局）與三位對手的難度；「標準破冰」的一局、三局成績可以登上排行榜。</p>
        <div class="row"><button type="button" class="pri" data-do="solo">開始單人模式</button><button type="button" data-do="tutorial">再玩一次教學</button></div>
        <div class="row"><button type="button" data-do="rules">看完整規則</button><button type="button" data-do="home">返回主目錄</button></div>`, true);
      if (A) { const sv = document.querySelector('.stamp svg'); A.stampOnLand(sv, G, { reduce }); }
    }, 500);
  }

  /* ───────── 規則說明（主目錄「規則說明」、遊戲中按「規則」都看這一份） ───────── */
  const T_ = C.makeTileId;
  const demo = (ids) => `<div class="demo">${ids.map((id) => C.isJoker(id)
    ? `<span class="tile jk ${id === 104 ? 'jr' : 'jb'}"><svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg></span>`
    : `<span class="tile c${C.colorOf(id)}"><b>${C.numOf(id)}</b><i>${SHAPES[C.colorOf(id)]}</i></span>`).join('')}</div>`;
  function showRules(fromHome) {
    const sec = (icon, title, body) => `<section class="tsec"><h3><span aria-hidden="true">${icon}</span>${title}</h3>${body}</section>`;
    modal(`<div class="tut"><h2>📖 規則說明</h2>
      ${sec('🎯', '目標', '<p>先把手上的牌<b>全部出完</b>的人獲勝。</p>')}
      ${sec('🀄', '牌組', `<p>共 106 張：1～13 的數字牌有黑◆、藍▲、紅●、橘■四種顏色，每種顏色各兩套；另外有黑、紅兩張<b>鳩特 Joker</b>。</p>${demo([T_(0, 1), T_(1, 5), T_(2, 9), T_(3, 13), 105, 104])}<p>每人先拿 14 張，其餘蓋著當牌堆。</p>`)}
      ${sec('🧩', '兩種組合', `<p><b>順子</b>：同一個顏色、數字連續，至少 3 張（13 後面不能再接 1）。</p>${demo([T_(2, 4), T_(2, 5), T_(2, 6), T_(2, 7)])}
        <p><b>同號組</b>：同一個數字、顏色都不同，3～4 張。</p>${demo([T_(0, 8), T_(1, 8), T_(3, 8)])}
        <p><b>Joker</b> 可以代替任何一張牌。</p>${demo([T_(1, 11), 105, T_(1, 13)])}`)}
      ${sec('🧊', '30 點破冰', `<p>每個人的<b>第一次出牌</b>叫「破冰」：只能用自己手上的牌組成新的牌組，不能動桌上的牌，而且合計要 <b>30 點以上</b>（數字就是點數，Joker 算它代替的那張牌）。</p>${demo([T_(0, 10), T_(1, 10), T_(2, 10)])}<p class="cap">10＋10＋10＝30 點，可以破冰。</p>
        <p>單人模式可選「免破冰點數」：第一次出牌一樣只用自己的牌、不借桌牌，但點數不限（不列入排行榜）。多人對戰的房主可以關掉「30 點破冰」：完全不限制，第一手就能接桌上的牌。</p>`)}
      ${sec('🔄', '回合流程', `<ol><li>輪到你時，<b>出牌</b>或<b>抽一張牌</b>，二選一。</li>
        <li>出牌：可以放新的牌組，或把牌接到桌上的牌組；破冰後還可以拆開、合併桌上的牌重新排列。</li>
        <li>桌上的牌不能收回手裡；結束回合時，桌上每一組都要是合法的順子或同號組。</li>
        <li>不出牌（或出不了）就抽 1 張，換下一位。多人對戰可能有每人時間，時間到會自動抽一張。</li></ol>
        <p>牌堆抽完、大家都出不了牌時，剩牌點數最低的人獲勝。</p>`)}
      ${sec('🧮', '計分', `<p>有人出完牌時，其他人<b>扣掉手上剩牌的點數</b>（Joker 一張 30 點），贏家拿走這些點數的總和，大家加起來剛好是 0（零和）。</p>
        <p>單人模式一場可選<b>一局、三局或五局</b>，每局得失分累計；多局時先手輪流。整場累計點數為正時，<b>標準破冰的一局、三局</b>成績可以登上排行榜（依三位對手中最弱的難度：幼年／青年／成年／大師分榜）；免破冰點數、五局與多人對戰不列入排行榜。</p>`)}
      ${sec('✋', '操作', `<p>拖牌到桌面空白處＝新牌組，拖到牌組上＝加入；也可以點選多張牌，再點牌組右上角的 <b>+</b>。橘色「!」表示那一組還不合法。</p>
        <p><b>理牌</b>：任何時候（別人的回合也可以）在手牌區裡拖動自己的牌，放到喜歡的位置（金色直線＝會放在哪）；拖到桌面才是出牌。按「理牌789」（同色順序）或「理牌777」（同數字）整副重排，之後抽到的牌會自動歸位；自己拖動排過以後，新抽的牌放在最後並標「新」，由你決定放哪，再按一次理牌就恢復自動歸位。</p>
        <p><b>標記桌上的牌</b>：別人的回合點桌上的牌，外框變金色，再點一次取消；只是給自己看的記號，不會移動牌，也不會讓別人看到。那組牌被別人動過，記號就自動消失；「取消標註」一次清掉全部。</p>`)}
      ${(fromHome ? GATE.allowed() : G && G.tj) ? sec('🎉', '特鳩模式', TU.rulesHTML()) : ''}
      ${NET ? sec('🌐', '這個房間', '<p>房主可選<b>一局、三局或五局</b>，開關「30 點破冰」，並設定每人每回合 60 秒、120 秒或無限制；時間到自動抽一張牌並換下一位。</p><p>多局時每局零和計分累計，先手每局往下一位輪替；每局結束由房主按「下一局」（房主 20 秒沒按，其他玩家也能按），最後一局結束看整場排名。多人對戰不列入排行榜。</p>') : ''}
      <div class="row">${fromHome ? '<button type="button" class="pri" data-do="home">返回主目錄</button><button type="button" data-do="tutorial">新手教學</button><button type="button" data-do="solo">開始單人模式</button>' : '<button class="pri" data-do="cancel">知道了</button>'}</div></div>`, !!fromHome);
  }

  window.addEventListener('resize', () => { if (G) render({ noAnim: true }); });
  /* ───────── 連線版轉接：畫面永遠以「我」為 0 號座位；出牌／抽牌送到房間 transaction，由 rummikub_online_core.js 驗證 ───────── */
  function setOnline(adapter) {
    run++; killWorker(); endDrag();
    NET = adapter || null; netV = -1; netKey = ''; netM = null;
    G = null; draft = null; view = null; phase = 'idle'; showT = null;
    marks.clear(); sel.clear(); fresh = new Set(); drawn.clear(); lastAct = ['', '', '', '']; tmarks.clear(); xtra.clear(); handMode = 'auto';
    if (!NET) { bots = []; $('#melds').innerHTML = ''; $('#hand').innerHTML = ''; $('#opps').innerHTML = ''; }
    clearEmoji(); syncEmoji(); TU.reset(); $('#tjTray').hidden = true;
    scene = 'home'; look();                                /* 進房前、離開房間後都是一般主題；進到房間或牌桌再換 */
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
    const oldG = newGame ? null : G, oldT = newGame ? null : clone(G.table), seqOk = !newGame && o.v === netV + 1;   /* 只播「剛剛那一手」：重連、跳過版本都不重播 */
    run++; clearTimeout(netWaitT);
    if (dg && dg.kind !== 'sort') { const was = dg.active; endDrag(); if (was) snd('error'); }   /* 別人回合的理牌拖曳不受同步打斷 */
    netKey = o.key; netV = o.v; G = Gl; netM = o.match || null; lastAct = o.lastAct; showT = null;
    sel.clear(); drawn.clear();
    if (newGame) { marks.clear(); tmarks.clear(); if (!loadNet(o.key)) { handMode = 'auto'; xtra.clear(); order = sortHand(G.hands[0], sortMode); } }
    else for (const id of G.hands[0]) if (!prevHand.has(id)) drawn.add(id);
    fresh = prevTable ? new Set(G.table.flat().filter((id) => !prevTable.has(id))) : new Set();
    syncOrder();
    const oppEl = o.last && o.last.p > 0 ? document.querySelector(`.opp[data-p="${o.last.p}"]`) : null;
    const from = newGame || drawn.size ? $('#pool').getBoundingClientRect() : oppEl ? oppEl.getBoundingClientRect() : null;
    /* 別人（真人或電腦）出的牌：播跟單人電腦一樣的過場動畫；出牌的本人不播。o.anim＝權威端算的動畫還沒結束 */
    const animate = seqOk && o.anim && o.last && o.last.a === 'play' && o.last.p > 0 && G.status === 'playing' && !!oppEl;
    if (G.status === 'finished') { draft = null; phase = 'over'; }
    else if (G.turn === 0 && o.mine && !(o.startIn > 0)) beginHuman();
    else {
      draft = null; phase = 'remote';
      if (G.turn === 0 && o.mine) {                       /* 輪到我，但上一手的動畫還沒播完：動畫結束、倒數開始後才能出牌（期間仍可理牌） */
        const my = run;
        netWaitT = setTimeout(() => { if (my === run && NET && phase === 'remote') { beginHuman(); render({ noAnim: true }); } }, o.startIn);
      }
    }
    if (newGame) TU.reset();
    if (seqOk && G.tj && o.last && o.last.a === 'card' && o.anim) {          /* 有人用卡：先播動畫，播完才換成新牌面 */
      const my = run, at = from || $('#pool').getBoundingClientRect();
      TU.fx({ s: o.last.p, c: o.last.c, t: o.last.t }, oldG, G).then(() => { if (my === run) { render({ from: at, dur: 420 }); if (G.tj.sk.length) tjSkipped(); } });
    } else if (animate) {
      const rect = oppEl.getBoundingClientRect(), my = run;
      if (o.anim.simple) flashChanged(my, oldT, G.table, rect); else animatePlay(my, oldT, G.table, rect);
    } else render(newGame ? { from, stagger: true, dur: 420 } : { from, dur: 420 });
    if (seqOk && G.tj && G.tj.sk.length && o.last && o.last.a !== 'card' && o.last.a !== 'pick') tjSkipped();
    if (newGame) snd('ident');
    else if (animate) { /* 動畫自己會響 */ }
    else if (o.last && o.last.a === 'play') snd(o.last.p === 0 ? 'place' : 'bot');
    else if (o.last && (o.last.a === 'draw' || o.last.a === 'timeout')) snd('draw');
    const f = fresh; setTimeout(() => { if (fresh === f) { fresh = new Set(); document.querySelectorAll('.tile.fresh').forEach((e) => e.classList.remove('fresh')); } }, 1500);
  }
  /** 音效（連線版用：叮咚、警告）：遵守同一個靜音設定 */
  const sound = (n) => snd(n);
  const theme = (on) => { scene = 'room'; TU.theme(on); };  /* 連線房間（等待開局）的主題 */
  const botMove = (v, lv) => pickMove(v, { id: lv, ...(LEVEL_CFG[lv] || LEVEL_CFG.mid) });

  window.JutorRummikub = { get match() { return M ? { rounds: M.rounds, round: M.round, hist: M.hist.map((d) => d.slice()), totals: totals() } : null; }, get tutorial() { return { active: TUT.active, step: TUT.i, shown: TUT.shown, k: TUT.cur.k || '' }; }, startTutorial, newRound, get hand() { return { order: G ? arrange(draft && phase === 'human' ? draft.hand : G.hands[0]) : [], mode: handMode, sortMode, xtra: [...xtra], tmarks: [...tmarks.keys()] }; }, start, showSetup, showHome, showRules, get setup() { return su; }, get bots() { return bots; }, save, loadSave, resume, get state() { return { G, draft, view, phase, rules }; }, moveTo, render,
    setOnline, netSync, react, botMove, theme, sound, over, modal, closeModal, get online() { return !!NET; } };
  showHome();                                            /* 開頁先到主目錄；有沒打完的連線對局時，連線元件載入後會直接帶回房間 */
})();
