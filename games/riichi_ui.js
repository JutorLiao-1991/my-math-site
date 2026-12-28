/* 鳩特立直麻將：單人模式畫面與流程（第 2 階段）。規則在 riichi_core.js、電腦在 riichi_ai.js 與 riichi_pro.js、
   配樂音效在 riichi_audio.js、和牌演出在 riichi_show.js；這裡不判斷規則。
   座位 0 是玩家。畫面只讀 viewOf(G, 0)；電腦只拿到自己的 viewOf。 */
(function () {
  'use strict';
  const C = window.RiichiCore, AI = window.RiichiAI, SND = window.RiichiAudio, SHOW = window.RiichiShow, TILES = window.RiichiTiles;
  const $ = (q) => document.querySelector(q);
  const ME = 0, SAVE = 'riichi_save', PREF = 'riichi_pref';
  const BOT_NAMES = ['小廖', '小鳩', '小特'], COLORS = ['#8a5a9c', '#b8892b', '#4a9a5b', '#3b78c4'];
  const SPEED = { slow: 1100, mid: 650, fast: 260 }, LEN = { one: '一局', east: '東風戰', south: '半莊' };
  const REDUCE = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (x) => Number(x).toLocaleString('en-US');
  const sgn = (x) => (x > 0 ? '+' : x < 0 ? '−' : '±') + num(Math.abs(x));
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
  const write = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* 無痕模式存不了就算了 */ } };

  const pref = { speed: 'mid', rows: 'auto', nocall: false, len: 'east', levels: ['easy', 'easy', 'easy'], bgm: 2, sfx: 2, muted: false, ...(read(PREF) || {}) };
  if (!SPEED[pref.speed]) pref.speed = 'mid'; if (!LEN[pref.len]) pref.len = 'east';
  if (!Array.isArray(pref.levels) || pref.levels.length !== 3 || !pref.levels.every((l) => AI.LEVELS.some((x) => x.id === l))) pref.levels = ['easy', 'easy', 'easy'];
  for (const k of ['bgm', 'sfx']) if (![0, 1, 2, 3].includes(pref[k])) pref[k] = 2;
  const savePref = () => write(PREF, pref);
  const A = SND.create({ bgm: pref.bgm, sfx: pref.sfx, muted: pref.muted }), snd = (n, p) => A.play(n, p);
  /* 手機瀏覽器要使用者碰過畫面才准出聲；每次觸控都確認一次，切換 App 或來電後才接得回來 */
  ['touchend', 'click', 'keydown'].forEach((e) => addEventListener(e, () => A.unlock(), { capture: true, passive: true }));

  let G = null, levels = pref.levels.slice(), sel = -1, riichiMode = false, sub = null, timer = 0, toastT = 0, bubs = [], shown = false, newest = null, thinking = false, scene = 0, demo = null;

  /* ───────── 牌 ───────── */
  (function css() {
    const st = document.createElement('style');
    st.textContent = Object.keys(TILES).map((k) => `.mt.${k} i{background-image:url("data:image/svg+xml,${encodeURIComponent(TILES[k])}")}`).join('\n');
    document.head.appendChild(st);
  })();
  const NUM = ['五', '一', '二', '三', '四', '五', '六', '七', '八', '九'], SUIT = { m: '萬', p: '筒', s: '索' }, HON = ['', '東', '南', '西', '北', '白', '發', '中'];
  const tname = (p) => (p[0] === 'z' ? HON[+p[1]] : (p[1] === '0' ? '赤' : '') + NUM[+p[1]] + SUIT[p[0]]);
  const tile = (p, cls = '') => `<span class="mt ${p} ${cls}" role="img" aria-label="${tname(p)}"><i></i></span>`;
  const back = () => '<span class="mt back" role="img" aria-label="蓋著的牌"><svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg></span>';
  const side = (html) => `<span class="sw">${html}</span>`;
  const mini = (list) => list.map((p) => tile(p)).join('');
  /* 對手是三隻刺蝟，自己是鳩特標誌 */
  const av = (seat) => `<span class="av" style="--rc:${COLORS[seat]}" aria-hidden="true">${seat === ME ? '<svg viewBox="0 0 956 936"><use href="#jt"/></svg>' : '🦔'}</span>`;
  const hog = (say) => `<div class="hog"><span aria-hidden="true">🦔</span><p>${say}</p></div>`;
  const pname = (seat) => (seat === ME ? '你' : AI.LEVELS.find((l) => l.id === levels[seat - 1]).stage + BOT_NAMES[seat - 1]);
  const rel = (seat) => (seat - ME + 4) % 4;
  const wind = (v, seat) => C.WINDS[(seat - v.dealer + 4) % 4];
  function meld(m, cls = '') {
    const s = m[0], out = []; let n = 0; const body = m.slice(1), ankan = /^\d{4}$/.test(body);
    for (let i = 0; i < body.length; i++) {
      if (!/\d/.test(body[i])) continue;
      const p = s + body[i], called = /[+=-]/.test(body[i + 1] || '');
      out.push(ankan && (n === 0 || n === 3) ? back() : called ? side(tile(p, cls)) : tile(p, cls)); n++;
    }
    return `<span class="md">${out.join('')}</span>`;
  }

  /* ───────── 流程 ───────── */
  const view = () => C.viewOf(G, ME);
  const stop = () => { clearTimeout(timer); timer = 0; job++; thinking = false; };
  const later = (ms, fn) => { stop(); timer = setTimeout(fn, ms); };

  /* 成年、大師在 Web Worker 裡算，畫面不會卡；太久、出錯時改用青年；瀏覽器不支援 Worker 就直接算 */
  const THINK_MAX = 4000;
  let job = 0, worker = null, noWorker = false, waitFor = null;
  const isPro = (seat) => AI.isPro(levels[seat - 1]);
  function getWorker() {
    if (worker || noWorker) return worker;
    try {
      worker = new Worker('riichi_worker.js');
      worker.onmessage = (e) => { if (waitFor && e.data.id === waitFor.id) answer(e.data.a); };
      worker.onerror = () => { noWorker = true; worker = null; answer(null); };
    } catch (_) { noWorker = true; worker = null; }
    return worker;
  }
  function answer(a) { const w = waitFor; if (!w) return; waitFor = null; clearTimeout(w.t); if (w.id === job) w.fn(a || decideNow(w.seat, 'mid')); }
  function decideNow(seat, level) { try { return AI.decide(C.viewOf(G, seat), level); } catch (e) { console.warn('電腦出錯', e); return null; } }
  /** 請電腦想一步，想好呼叫 fn(動作)；中途 stop() 或換了局面，答案就作廢 */
  function think(seat, fn) {
    stop(); const id = job, level = levels[seat - 1], w = getWorker();
    if (waitFor) { clearTimeout(waitFor.t); waitFor = null; }
    if (!w) { fn(decideNow(seat, level)); return; }
    thinking = true;
    waitFor = { id, seat, fn, t: setTimeout(() => { worker.terminate(); worker = null; answer(null); }, THINK_MAX) };
    w.postMessage({ id, v: C.viewOf(G, seat), level });
  }
  function start() {
    levels = pref.levels.slice(); savePref();
    const seed = new Uint32Array(4); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(seed) : seed.forEach((_, i) => { seed[i] = Math.random() * 4294967296; });
    G = C.newGame({ seed: [...seed], dealer: seed[0] % 4, rules: { length: pref.len } });
    begin();
  }
  function enter() { clearSel(); bubs = []; shown = false; newest = null; scene = 0; SHOW.stop(); closeModal(); A.music(true); }
  function begin() { demo = null; enter(); snd('start'); pump(); }
  /** 配樂的張力：看牌河裡誰宣告過立直。0 沒有、1 別家一人、2 自己、3 兩人以上；這局結束就回到 0 */
  function tension(v) { if (v.phase === 'end' || v.phase === 'over') return 0; const r = [0, 1, 2, 3].filter((s) => v.rivers[s].some((x) => x.r)); return r.length > 1 ? 3 : r.includes(ME) ? 2 : r.length; }
  const clearSel = () => { sel = -1; riichiMode = false; sub = null; };
  /** 存檔只給單人模式用；對局結束就清掉 */
  function save() { if (demo) return; write(SAVE, G && G.phase !== 'over' ? { v: 1, G, levels } : null); }
  function load() {
    const s = read(SAVE);
    try {
      if (!s || s.v !== 1 || !s.G || s.G.phase === 'over' || !Array.isArray(s.levels) || s.levels.length !== 3 || !s.levels.every((l) => AI.LEVELS.some((x) => x.id === l))) return null;
      const g = s.G; if (g.wall.length !== 136 || g.hands.length !== 4 || g.scores.reduce((a, b) => a + b, 0) + g.sticks * 1000 !== 4 * g.rules.start) return null;
      for (let i = 0; i < 4; i++) C.viewOf(g, i);
      return s;
    } catch (_) { return null; }
  }

  /** 推進牌局，直到需要玩家決定或這局結束 */
  function pump() {
    stop(); if (!G) return;
    while (G.phase === 'call') {                                         /* 電腦的回應立刻送出，不會讓玩家看出誰在考慮 */
      const w = C.waiting(G), bot = w.find((x) => x !== ME);
      if (bot !== undefined) {
        if (isPro(bot)) { think(bot, (a) => { botDo(bot, a); pump(); }); if (thinking) render(); return; }
        botDo(bot, decideNow(bot, levels[bot - 1])); continue;
      }
      if (pref.nocall && !C.optionsOf(G, ME).ron) { commit({ seat: ME, t: 'pass' }); continue; }
      break;
    }
    save(); render();
    A.duck(G.phase === 'end' || G.phase === 'over' ? (scene ? 0 : 0.5) : 1);
    if (G.phase === 'end' || G.phase === 'over') { if (!shown) { shown = true; later(scene || 250, showResult); } return; }
    if (G.phase === 'call') { snd('turn'); return; }
    if (G.turn !== ME) { botTurn(G.turn); return; }
    const o = C.optionsOf(G, ME);
    if (G.riichi[ME] && !o.tsumo && !o.kan.length) later(Math.max(420, SPEED[pref.speed] * 0.8), () => { commit(C.autoAction(G, ME)); pump(); });
  }
  function commit(a) {
    const g0 = G, v0 = view(), r = C.apply(G, a);
    if (!r.ok) { console.warn('動作被拒絕', r.code, a); snd('error'); return false; }
    G = r.s; effects(g0, v0, a); return true;
  }
  /** 輪到電腦：邊等固定的出牌間隔邊想，兩者都到了才出手 */
  function botTurn(seat) {
    const act = (a) => { botDo(seat, a); pump(); }, wait = SPEED[pref.speed];
    if (!isPro(seat)) return later(wait, () => act(decideNow(seat, levels[seat - 1])));
    const t0 = Date.now(); think(seat, (a) => later(Math.max(0, wait - (Date.now() - t0)), () => act(a)));
  }
  /** 執行電腦的動作；萬一不合法，改用代打動作，牌局不會卡住 */
  function botDo(seat, a) { if (!a || !commit(a)) commit(C.autoAction(G, seat)); }
  function human(a) { if (!commit({ seat: ME, v: G.v, ...a })) return; clearSel(); pump(); }

  function bubble(seat, text, cls = '') {
    const b = { seat, text, cls, t: Date.now() }; bubs = bubs.filter((x) => x.seat !== seat).concat(b);
    setTimeout(() => { bubs = bubs.filter((x) => x !== b); const e = $('#sq .bub.r' + rel(seat)); if (e && e.textContent === text) e.remove(); }, 1100);
  }
  function effects(g0, v0, a) {
    const ended = G.phase === 'end' || G.phase === 'over', v1 = view(), pan = (s) => [0, 0.45, 0, -0.45][rel(s)];
    if (a.t === 'discard') { newest = { seat: a.seat, i: G.rivers[a.seat].length - 1 }; snd('discard', { me: a.seat === ME, hard: a.riichi, pan: pan(a.seat), n: newest.i + a.seat }); if (a.riichi) { bubble(a.seat, '立直', 'rii'); if (!ended) snd('riichi', { me: a.seat === ME, pan: pan(a.seat) / 2, at: 0.06 }); } }
    for (let i = 0; i < 4; i++) {
      const x = C.meldsOf(g0.hands[i]), y = C.meldsOf(G.hands[i]);
      if (x.join() === y.join()) continue;
      const m = y.find((q) => !x.includes(q)), d = m.replace(/0/g, '5').match(/\d/g);
      const k = d.length === 4 ? 'kan' : d[0] === d[1] ? 'pon' : 'chi';
      bubble(i, { kan: '槓', pon: '碰', chi: '吃' }[k]); newest = null; snd(k, { pan: pan(i) });
    }
    if (v1.dora.length > v0.dora.length && g0.phase !== 'end') snd('dora', { at: 0.35 });
    if (!ended && G.phase === 'act' && g0.phase !== 'end' && v1.left < v0.left) snd('draw', { me: G.turn === ME, pan: pan(G.turn), at: a.t === 'pass' ? 0.02 : a.t === 'kan' ? 0.45 : 0.15 });
    if (ended) {
      if (g0.phase === 'end') return;
      perform(); return;
    }
    if (a.seat === ME && a.t === 'pass' && v0.options && v0.options.ron) return toast(G.riichi[ME] ? '放過了榮和：立直後放過，這一局都不能再榮和，只能自摸。' : '放過了榮和：到你下次打牌之前都算振聽，不能榮和。');
    /* 別家打出我在等的牌，卻不能榮和：說明原因 */
    const open = G.last && (a.t === 'discard' || (a.t === 'kan' && G.last.kind === 'kakan')) && a.seat !== ME;
    if (open && v0.waits.includes(C.norm(G.last.p))) { const o = C.optionsOf(G, ME); if (!o || !o.ron) toast(whyNoRon(v0, G.last.p)); }
    /* 自己摸到等的牌，卻沒有役 */
    if (G.phase === 'act' && G.turn === ME && G.v !== g0.v && a.seat !== ME) {
      const v = view(), t = AI.concealed(v.hand), p = t[t.length - 1];
      if (v.options.kind === 'turn' && !v.options.tsumo && drawnOf(v) && v.waits.includes(C.norm(p))) toast(`摸到${tname(p)}，牌型湊齊了，但沒有役，不能和牌。鳴牌後要有役牌、斷么九這類的役才行。`);
    }
  }
  /** 和牌、流局的演出：決定畫面與聲音，並記下要演多久（scene 毫秒） */
  function perform() {
    const res = G.result, W = res.winners, skip = () => { A.hush(); showResult(); }, opt = { box: $('#sq'), reduce: REDUCE, skip, buzz: !pref.muted && pref.sfx > 0 };
    /* 畫面先出來再排聲音：役滿一次要排幾百個音，先排會讓開頭卡一下 */
    const cue = (n, p) => requestAnimationFrame(() => { if (SHOW.on) snd(n, p); });
    bubs = [];
    if (!W.length) { const n = res.tenpai.filter(Boolean).length; cue('ryukyoku'); scene = SHOW.play({ type: 'draw', title: '流局', sub: n ? `${n} 家聽牌` : '四家都沒聽牌' }, opt); return; }
    const w = W.slice().sort((a, b) => (b.yakuman || 0) - (a.yakuman || 0) || b.points - a.points)[0], ron = res.type === 'ron', by = ron ? `${pname(res.loser)}放銃` : '';
    if (w.yakuman || w.limit === '累計役滿') {
      const yaku = w.yakuman ? w.yaku.map((y) => y.name) : ['累計役滿'], lens = yaku.map((y) => [...y].length); cue('yakuman', { lens });
      scene = SHOW.play({ type: 'yakuman', who: pname(w.seat) + (ron ? '榮和' : '自摸'), sub: by, color: COLORS[w.seat], yaku, count: w.yakuman || 1, plan: A.yakumanPlan(lens) }, opt); return;
    }
    cue(res.type, { me: W.some((x) => x.seat === ME) ? 1 : !ron || res.loser === ME ? -1 : 0, big: W.some((x) => x.limit) });
    scene = SHOW.play({ type: res.type, title: ron ? '榮和' : '自摸', who: W.map((x) => pname(x.seat)).join('、'), sub: by, color: COLORS[w.seat] }, opt);
  }
  function whyNoRon(v, p) {
    const n = tname(C.norm(p));
    if (!v.furiten) return `${n}可以湊齊牌型，但這手牌沒有役，不能榮和。${v.melds[ME].some((m) => /[+=-]/.test(m)) ? '鳴牌後不能立直，要靠役牌、斷么九這類的役。' : '門前清可以先立直，立直本身就是役。'}`;
    const mine = v.waits.filter((w) => v.rivers[ME].some((r) => C.norm(r.p) === w));
    if (mine.length) return `不能榮和${n}：你打過${mine.map(tname).join('、')}，所以是振聽。只要聽的牌裡有一種自己打過，就只能自摸。`;
    return `不能榮和${n}：你剛才放過了可以和的牌，還在振聽。` + (v.riichi[ME] ? '立直後放過，這一局只能自摸。' : '等你下次打牌後就解除。');
  }
  function toast(m, ms = 4200) { const e = $('#toast'); e.textContent = m; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; }, ms); }

  /* ───────── 畫面 ───────── */
  const drawnOf = (v) => !!v.options && v.options.kind === 'turn' && v.options.discard.some((p) => p.length > 2);
  function handList(v) {
    const t = AI.concealed(v.hand), d = drawnOf(v), o = v.options && v.options.kind === 'turn' ? v.options : null;
    return t.map((p, i) => { const drawn = d && i === t.length - 1, key = p + (drawn ? '_' : ''); return { p, drawn, key, ok: !!o && (riichiMode ? o.riichi : o.discard).includes(key) }; });
  }
  function render() {
    if (!G) return;
    const v = view(), list = handList(v); if (sel >= list.length) sel = -1;
    const hot = sel >= 0 ? C.norm(list[sel].p) : '', hit = (p) => (hot && C.norm(p) === hot ? 'same' : '');
    $('#strip').innerHTML = `<b>${C.roundName(v)}</b><em>${v.honba} 本場</em><em>立直棒 ${v.sticks}</em><span class="dora ${v.dora.length > 2 ? 'many' : ''}">寶牌指示 ${v.dora.map((p) => tile(p)).join('')}</span>`;
    const m = tension(v); A.mood(m); $('#board').dataset.mood = m; $('#board').style.setProperty('--beat', (60 / SND.MOODS[m].bpm).toFixed(3) + 's');
    let h = `<svg class="wm" viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg><div id="ctr"><i class="pet" aria-hidden="true">🦔</i><b>${C.roundName(v)}</b><span>剩 ${v.left} 張</span></div>`;
    for (let s = 0; s < 4; s++) {
      const r = rel(s), riv = v.rivers[s], rows = [[], [], []]; let sideways = false;
      riv.forEach((x, i) => {
        if (x.r) sideways = true;
        const isNew = newest && newest.seat === s && newest.i === i && x.c === undefined, gone = x.c !== undefined;
        const t = tile(x.p, `${gone ? 'gone' : ''} ${isNew ? 'new' : ''} ${hit(x.p)}`), turn = sideways && !gone;   /* 立直宣言牌被鳴走，下一張改橫放 */
        if (turn) sideways = false;
        (rows[Math.floor(i / 6)] || (rows[Math.floor(i / 6)] = [])).push(turn ? side(t) : t);
      });
      const active = v.phase !== 'end' && v.phase !== 'over' && v.turn === s;
      h += `<div class="side r${r}"><div class="river" style="--k:${rows.length > 3 ? (2.78 / 1.38 / (rows.length - 1)).toFixed(3) : 1}">${rows.map((x) => `<div class="rw">${x.join('')}</div>`).join('')}</div>${v.riichi[s] ? '<div class="stk"></div>' : ''}
        <div class="sc ${s === v.dealer ? 'dl' : ''} ${active ? 'turn' : ''}"><em>${wind(v, s)}</em>${num(v.scores[s])}</div></div>`;
      const ms = v.melds[s];
      h += `<div class="cor r${r}"><div class="np ${v.riichi[s] ? 'rii' : ''}">${s === v.dealer ? '<i class="av dl">莊</i>' : av(s)}${esc(pname(s))}</div><div class="mds n${ms.length}">${ms.map((m) => meld(m)).join('')}</div></div>`;
    }
    h += bubs.map((b) => `<div class="bub r${rel(b.seat)} ${b.cls}" style="animation-delay:-${Date.now() - b.t}ms">${b.text}</div>`).join('');
    $('#sq').innerHTML = h;
    drawHand(v, list); drawHint(v, list); drawActs(v); fit();
  }
  function drawHand(v, list) {
    const e = $('#hand'), focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.i : undefined;
    e.classList.toggle('idle', !(v.options && v.options.kind === 'turn'));
    const btn = (x, i) => `<button type="button" data-i="${i}" class="${x.drawn ? 'drawn' : ''} ${i === sel ? 'sel' : ''} ${v.options && v.options.kind === 'turn' ? (x.ok ? (riichiMode ? 'ok' : '') : 'no') : ''}" aria-label="${tname(x.p)}${x.drawn ? '（剛摸的牌）' : ''}${i === sel ? '，已選，再按一次打出' : ''}">${tile(x.p, AI.doraCount(v, x.p) ? 'bonus' : '')}</button>`;
    const one = rowsNow() === 1, cut = one ? list.length : 7, out = [];
    for (let i = 0; i < list.length; i += cut) out.push(`<div class="hr">${list.slice(i, i + cut).map((x, k) => btn(x, i + k)).join('')}</div>`);
    e.innerHTML = out.join('');
    if (focus !== undefined && e.contains(e.querySelector(`[data-i="${focus}"]`))) e.querySelector(`[data-i="${focus}"]`).focus({ preventScroll: true });
  }
  const waitHTML = (ws) => ws.map((w) => `<span class="wt">${tile(w.p)}剩 ${w.n}</span>`).join('');
  function drawHint(v, list) {
    let h = ''; const o = v.options, turn = o && o.kind === 'turn';
    if (v.phase === 'end' || v.phase === 'over') h = '';
    else if (turn && sel >= 0 && list[sel].ok) {
      const ws = AI.waitsAfter(v, list[sel].p), n = tname(list[sel].p);
      const fu = ws.some((w) => w.p === C.norm(list[sel].p) || v.rivers[ME].some((r) => C.norm(r.p) === w.p));
      h = ws.length ? `打${n}就聽牌${fu ? '<span class="bad">會振聽</span>' : ''}：${waitHTML(ws)}` : `再點一次打出<b>${n}</b>`;
    } else if (turn && riichiMode) h = '選亮框的牌，點兩下打出並宣告立直';
    else if (v.waits.length && !turn) h = `${v.furiten ? '<span class="bad">振聽</span>只能自摸：' : '聽牌：'}${waitHTML(AI.waitsAfter(v, null))}`;
    else if (turn && v.riichi[ME]) h = '已立直，只能打剛摸的牌';
    else if (turn) { const k = C.shanten(v.hand); h = `<b>輪到你</b>點一下選牌，再點一次打出${k > 0 ? `（還差 ${k} 張聽牌）` : ''}`; }
    else if (o) h = `要拿${pname(v.last.seat)}打的<b>${tname(v.last.p)}</b>嗎？`;
    else h = `等${pname(v.turn)}出牌`;
    $('#hint').innerHTML = thinking && G.phase === 'call' ? '' : h;    /* 別家還在決定要不要鳴牌：先不顯示我的選項 */
  }
  /** 吃、碰、槓按鈕上顯示自己要拿出來的牌 */
  function useOf(t, m) {
    const s = m[0], d = m.slice(1);
    if (t === 'turnkan') return /^\d{4}$/.test(d) ? [s + d[0], s + d[3]] : [s + d[4]];
    return (d.replace(/\d[+=-]/, '').match(/\d/g) || []).map((n) => s + n);
  }
  function drawActs(v) {
    const o = thinking && G.phase === 'call' ? null : v.options, b = [], add = (act, cls, html) => b.push(`<button type="button" data-act="${act}" class="${cls}">${html}</button>`);
    if (o && sub) {
      sub.list.forEach((m, i) => add('pick:' + i, 'call', `${sub.name} ${mini(useOf(sub.t, m))}`)); add('back', '', '返回');
    } else if (o && o.kind === 'call') {
      if (o.ron) add('ron', 'win', '榮和');
      [['pon', '碰'], ['kan', '槓'], ['chi', '吃']].forEach(([t, n]) => { if (o[t].length) add('call:' + t, 'call', n + (o[t].length === 1 ? ' ' + mini(useOf(t, o[t][0])) : '…')); });
      add('pass', '', '過');
    } else if (o) {
      if (o.tsumo) add('tsumo', 'win', '自摸');
      if (o.kan.length) add('call:turnkan', 'call', '槓' + (o.kan.length === 1 ? ' ' + mini(useOf('turnkan', o.kan[0]).slice(0, 1)) : '…'));
      if (o.riichi.length) add('riichi', riichiMode ? '' : 'rii', riichiMode ? '取消立直' : '立直');
      if (v.riichi[ME] && (o.tsumo || o.kan.length)) add('cut', '', '不和不槓，打出');
    }
    $('#acts').innerHTML = `<button type="button" class="tog" data-act="nocall" aria-pressed="${pref.nocall}">不鳴牌</button>` + b.join('');
  }

  /* ───────── 尺寸 ───────── */
  const wide = () => innerWidth / innerHeight >= 1.1;
  let lastRows = 0;
  function handSize(rows) {
    const w = $('#hand').clientWidth - 12, cols = rows === 1 ? 14.3 : 7.25, gap = (rows === 1 ? 13 : 6) * 3;
    const maxH = wide() ? innerHeight - (innerHeight <= 430 ? 152 : 190) : innerHeight * (rows === 1 ? 0.16 : innerHeight <= 620 ? 0.29 : 0.27);
    return Math.floor(Math.min(76, (w - gap) / cols, (maxH - 22 - (rows - 1) * 12) / (1.36 * rows)));
  }
  function rowsNow() { if (pref.rows !== 'auto') return +pref.rows; return handSize(1) >= Math.min(52, handSize(2)) ? 1 : 2; }
  function fit() {
    const st = document.documentElement.style, r = rowsNow(), hw = Math.max(18, handSize(r));
    st.setProperty('--rows', r); st.setProperty('--hw', hw + 'px');
    const b = $('#board'); st.setProperty('--t', Math.max(12, Math.floor((Math.min(b.clientWidth, b.clientHeight) - 6) / 14.6 * 10) / 10) + 'px');
    if (r !== lastRows) { lastRows = r; if (G) { const v = view(); drawHand(v, handList(v)); } }
  }
  new ResizeObserver(fit).observe($('#board')); addEventListener('resize', fit);

  /* ───────── 視窗 ───────── */
  function modal(html, lock) { const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; m.dataset.lock = lock ? '1' : ''; m.hidden = false; }
  function closeModal() { $('#modal').hidden = true; }
  const seg = (key, val, items) => `<div class="seg">${items.map(([id, n]) => `<button type="button" data-do="set:${key}:${id}" aria-pressed="${val === id}">${n}</button>`).join('')}</div>`;
  function showHome() {
    stop(); SHOW.stop(); A.hush(); A.music(false); demo = null; const sv = load();
    modal(`<div class="hero" aria-hidden="true">${mini(['m1', 'm9', 'p1', 'p9', 's1', 'z1', 'z6', 'z7'])}</div>
      <div class="ttl"><svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg><h2>鳩特立直麻將</h2></div>
      ${hog('和三隻鳩特刺蝟打日式麻將：湊成四組加一對，還要有役才能和牌。')}
      ${sv ? `<div class="row"><button type="button" class="pri" data-do="resume">繼續上一場（${C.roundName(sv.G)}，你 ${num(sv.G.scores[ME])} 點）</button></div>` : ''}
      <h3>一場多長</h3>${seg('len', pref.len, Object.entries(LEN))}
      <h3>三位對手</h3>
      ${BOT_NAMES.map((n, i) => `<div class="bot"><span class="np">${av(i + 1)}${n}</span>${seg('lv' + i, pref.levels[i], AI.LEVELS.map((l) => [l.id, l.stage]))}</div>`).join('')}
      <p>幼年只顧自己湊牌；青年會挑有效的牌，也會防守；成年會比打點、看筋與壁；大師會算期望得分，決定要進攻還是防守。四級都不會偷看牌。</p>
      <div class="row stick"><button type="button" data-do="rules">規則與役種</button><button type="button" class="hsnd" data-do="snd" aria-label="聲音開關"></button><button type="button" class="${sv ? '' : 'pri'}" data-do="start">${sv ? '重新開始' : '開始'}</button></div>`, true); sndIcon();
  }
  const VOLS = [['0', '關'], ['1', '小'], ['2', '中'], ['3', '大']];
  function showMenu() {
    modal(`<h2>選單</h2><h3>電腦出牌速度</h3>${seg('speed', pref.speed, [['slow', '慢'], ['mid', '普通'], ['fast', '快']])}
      <h3>配樂音量</h3>${seg('bgm', String(pref.bgm), VOLS)}
      <h3>音效音量</h3>${seg('sfx', String(pref.sfx), VOLS)}
      <h3>手牌排成</h3>${seg('rows', String(pref.rows), [['auto', '自動'], ['1', '一排'], ['2', '兩排']])}
      <div class="row"><button type="button" data-do="home">回開始畫面</button><button type="button" class="pri" data-do="close">繼續打牌</button></div>
      <p>牌局會自動存在這台裝置，回開始畫面後可以繼續。</p>`);
  }
  /* 結算 */
  const LIMIT_RON = { '滿貫': 1, '跳滿': 1, '倍滿': 1, '三倍滿': 1, '累計役滿': 1 };
  function winHTML(w) {
    const v = view(), res = G.result, ron = res.type === 'ron', t = AI.concealed(w.hand), ms = C.meldsOf(w.hand);
    const body = ron ? t : t.slice(0, -1), last = ron ? w.tile : t[t.length - 1];
    const extra = w.delta[w.seat] - w.points, dealer = w.seat === v.dealer;
    const how = w.yakuman ? w.limit : `${w.fu} 符 ${w.han} 翻${LIMIT_RON[w.limit] ? '・' + w.limit : ''}`;
    let pay = '';
    if (!ron) { const p = w.delta.map((x, i) => (i === w.seat ? 0 : -x - res.honbaEach)).filter((x, i) => i !== w.seat); pay = dealer ? `每家付 ${num(p[0])}` : `閒家付 ${num(Math.min(...p))}、莊家付 ${num(Math.max(...p))}`; }
    return `<h2>${esc(pname(w.seat))}${ron ? '榮和' : '自摸'}${ron ? `　<small style="font-size:14px;color:var(--mut)">${esc(pname(res.loser))}放銃</small>` : ''}</h2>
      <div class="wh"><span class="g">${mini(body)}</span>${ms.map((m) => meld(m)).join('')}<span class="g">${tile(last, 'win')}</span><span class="lb">${tname(last)}和牌</span></div>
      <div class="dr"><span>寶牌指示 ${mini(res.dora)}</span>${res.ura && G.riichi[w.seat] ? `<span>裏寶牌指示 ${mini(res.ura)}</span>` : ''}</div>
      <table class="yk"><tbody>${w.yaku.map((y) => `<tr><td>${y.name}</td><td>${y.yakuman ? (y.yakuman > 1 ? y.yakuman + ' 倍役滿' : '役滿') : y.han + ' 翻'}</td></tr>`).join('')}</tbody></table>
      <div class="tot"><span>${how}<br><small style="color:var(--mut)">${dealer ? '莊家' : '閒家'}${ron ? '榮和' : '自摸'}${pay ? '：' + pay : ''}${extra ? `，另加本場與立直棒 ${num(extra)}` : ''}</small></span><strong>${num(w.points)} 點</strong></div>
      ${w.fuDetail ? `<details open><summary>符怎麼算</summary>${w.fuDetail.items.map((x) => `${x.name} ${x.fu}`).join('　＋　')}${w.fuDetail.raw !== w.fuDetail.fu ? `　＝　${w.fuDetail.raw}，進位成 ${w.fuDetail.fu} 符` : `　＝　${w.fuDetail.fu} 符`}</details>` : ''}`;
  }
  function deltaTable() {
    const res = G.result, v = view(), order = [0, 1, 2, 3].map((k) => (v.dealer + k) % 4);
    return `<table class="res"><thead><tr><th>玩家</th><th>這局</th><th>點數</th></tr></thead><tbody>${order.map((s) => `<tr class="${s === ME ? 'me' : ''}"><td>${wind(v, s)}　${esc(pname(s))}</td><td class="${res.delta[s] > 0 ? 'pos' : res.delta[s] < 0 ? 'neg' : ''}">${sgn(res.delta[s])}</td><td>${num(G.scores[s])}</td></tr>`).join('')}</tbody></table>${res.left ? `<p>場上剩下的立直棒 ${res.left} 支（${num(res.left * 1000)} 點）歸第一名。</p>` : ''}`;
  }
  /** 刺蝟對這一局說一句話 */
  function comment(res) {
    const mine = res.winners.find((w) => w.seat === ME);
    if (mine) return mine.yakuman || mine.limit === '累計役滿' ? '役滿！我的刺全都豎起來了！' : mine.limit ? `${mine.limit}，打得漂亮！` : '和了！這局是你的。';
    if (!res.winners.length) return res.tenpai[ME] ? '有聽牌，沒白等。' : '沒聽到牌也沒關係，下一局再來。';
    if (res.loser === ME) return '放銃了。有人立直時，先找對方打過的牌。';
    return res.type === 'tsumo' ? '被自摸了，大家一起付點。' : '這次和你無關，先喘口氣。';
  }
  function showResult() {
    SHOW.stop(); scene = 0; A.duck(0.5); clearTimeout(timer);
    const res = G.result; let h;
    if (res.type === 'tsumo') res.honbaEach = G.honba * 100;
    if (res.type === 'draw') {
      const n = res.tenpai.filter(Boolean).length;
      h = `<h2>流局</h2><p>牌摸完了，沒有人和牌。${n === 0 || n === 4 ? '四家' + (n ? '都聽牌' : '都沒聽牌') + '，點數不變。' : `沒聽牌的人合計付 3,000 點給聽牌的人。`}</p><div class="wt4">${res.hands.map((x, i) => (x ? `<div><b>${esc(pname(i))}</b>　聽 ${G.waits[i].map(tname).join('、')}<div class="wh"><span class="g">${mini(AI.concealed(x))}</span>${C.meldsOf(x).map((m) => meld(m)).join('')}</div></div>` : '')).join('')}</div>`;
    } else h = res.winners.map(winHTML).join('<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">');
    const nx = res.next;
    h = hog(comment(res)) + h + deltaTable() + `<div class="row stick">${demo ? '<button type="button" data-do="demo">回試聽清單</button>' : ''}<button type="button" class="pri" data-do="${nx ? 'next' : 'final'}">${nx ? `下一局：${C.WINDS[nx.wind]}${'一二三四'[nx.kyoku]}局${nx.honba ? ` ${nx.honba} 本場` : ''}` : '看總成績'}</button></div>`;
    modal(h, true);
    $('#modal .pri').focus({ preventScroll: true });
  }
  function showFinal() {
    const f = G.final, place = f.order.indexOf(ME) + 1;
    A.music(false);
    modal(`<h2>${LEN[G.rules.length]}結束：你是第 ${place} 名</h2>${hog(['拿下第一！鳩特刺蝟以你為榮。', '第二名，下一場把第一搶過來！', '第三名，下次多守一點看看。', '這次牌運不好，再打一場討回來！'][place - 1])}
      <table class="res"><thead><tr><th>名次</th><th style="text-align:left">玩家</th><th>點數</th><th>結算分</th></tr></thead><tbody>${f.order.map((s, i) => `<tr class="${s === ME ? 'me' : ''}"><td>${i + 1}</td><td style="text-align:left">${esc(pname(s))}</td><td>${num(f.scores[s])}</td><td class="${f.points[s] >= 0 ? 'pos' : 'neg'}">${f.points[s] > 0 ? '+' : f.points[s] < 0 ? '−' : ''}${Math.abs(f.points[s]).toFixed(1)}</td></tr>`).join('')}</tbody></table>
      <p>結算分＝（點數－30,000）÷1,000，再加順位點 +20、+10、−10、−20；第一名補足差額，四家合計為 0。</p>
      <div class="mark"><svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg>鳩特數理</div>
      <div class="row"><button type="button" data-do="home">回開始畫面</button><button type="button" class="pri" data-do="start">再打一場</button></div>`, true);
    snd(place === 1 ? 'win' : 'over'); if (!demo) write(SAVE, null);
  }
  const YK = [
    ['一翻', [['立直', '門前清聽牌時宣告，付 1,000 點'], ['一發', '立直後一巡內和牌，中間沒人鳴牌'], ['門前清自摸和', '沒有鳴牌，自己摸到和牌張'], ['平和', '門前清，四組都是順子，雀頭不是役牌，兩面聽'], ['斷么九', '全部是二到八的數牌'], ['一盃口', '門前清，兩組一樣的順子'], ['役牌', '白、發、中，或自己的風、場上的風，湊成刻子'], ['海底摸月', '用最後一張牌自摸'], ['河底撈魚', '用最後一張捨牌榮和'], ['嶺上開花', '開槓後補的牌自摸'], ['搶槓', '別人加槓的牌剛好是你要的']]],
    ['二翻', [['雙立直', '自己第一次打牌就立直'], ['七對子', '門前清，七組不同的對子'], ['三色同順', '萬筒索同樣數字的順子（鳴牌一翻）'], ['一氣通貫', '同花色 123、456、789（鳴牌一翻）'], ['混全帶么九', '每組和雀頭都有么九牌或字牌（鳴牌一翻）'], ['三色同刻', '萬筒索同樣數字的刻子'], ['三暗刻', '三組自己摸齊的刻子'], ['三槓子', '三組槓'], ['對對和', '四組都是刻子'], ['小三元', '白發中兩組刻子加一對'], ['混老頭', '全部是一、九和字牌']]],
    ['三翻以上', [['二盃口', '三翻，門前清，兩組一盃口'], ['純全帶么九', '三翻，每組和雀頭都有一或九（鳴牌二翻）'], ['混一色', '三翻，一種花色加字牌（鳴牌二翻）'], ['清一色', '六翻，只有一種花色（鳴牌五翻）']]],
    ['役滿', [['國士無雙', '十三種么九字牌各一張，再加其中一張'], ['四暗刻', '四組自己摸齊的刻子'], ['大三元', '白發中三組刻子'], ['字一色', '全部是字牌'], ['綠一色', '只有二三四六八索和發'], ['清老頭', '全部是一和九'], ['小四喜', '風牌三組刻子加一對'], ['大四喜', '風牌四組刻子'], ['九蓮寶燈', '門前清，同花色 1112345678999 再加一張'], ['四槓子', '四組槓'], ['天和', '莊家配牌就和'], ['地和', '閒家第一次摸牌就和']]],
  ];
  function showRules(back) {
    modal(`<h2>規則與役種</h2><p>輪到你時先摸一張，再打一張。湊成「四組＋一對」而且有役就能和：別人打的牌叫榮和，自己摸的叫自摸。寶牌只加翻數，不算役。</p>
      <p>吃只能拿上家（左邊）的牌，碰和槓誰的都可以。鳴牌後就不能立直，要靠其他役和牌。</p>
      <p><b>振聽：</b>聽的牌裡只要有一種自己打過，或剛放過可以和的牌，就不能榮和，只能自摸。</p>
      <p>這裡的規則：25,000 點起、三張赤寶牌、可食斷、一炮可以多響、低於 0 點就結束。</p>
      ${YK.map(([h, l]) => `<h3>${h}</h3><div class="rk">${l.map(([n, d]) => `<b>${n}</b><span>${d}</span>`).join('')}</div>`).join('')}
      <div class="row"><button type="button" class="pri" data-do="${back}">知道了</button></div>`);
  }

  /* ───────── 操作 ───────── */
  function sndIcon() { document.querySelectorAll('#bSnd,.hsnd').forEach((b) => { b.textContent = pref.muted ? '🔇' : '🔊'; b.setAttribute('aria-pressed', String(!pref.muted)); }); }
  function setMuted(m) { pref.muted = m; savePref(); A.mute(m); sndIcon(); if (!m) snd('tap'); }
  function doAct(a) {
    if (a === 'snd') return setMuted(!pref.muted);
    if (a === 'rules') return showRules('close');
    if (a === 'menu') return showMenu();
    if (a === 'nocall') { pref.nocall = !pref.nocall; savePref(); if (G && G.phase === 'call') pump(); else render(); return; }
    if (!G) return;
    const o = C.optionsOf(G, ME); if (!o) return;
    if (a === 'ron' || a === 'pass' || a === 'tsumo') return human({ t: a });
    if (a === 'cut') return human({ t: 'discard', p: o.discard[0] });
    if (a === 'riichi') { riichiMode = !riichiMode; sel = -1; return render(); }
    if (a === 'back') { sub = null; return render(); }
    if (a.startsWith('call:')) {
      const t = a.slice(5), list = t === 'turnkan' ? o.kan : o[t], name = { pon: '碰', chi: '吃', kan: '槓', turnkan: '槓' }[t];
      if (list.length > 1) { sub = { t, list, name }; return render(); }
      return human({ t: t === 'turnkan' ? 'kan' : t, m: list[0] });
    }
    if (a.startsWith('pick:') && sub) return human({ t: sub.t === 'turnkan' ? 'kan' : sub.t, m: sub.list[+a.slice(5)] });
  }
  function doModal(d) {
    if (d.startsWith('set:')) {
      const [, k, val] = d.split(':');
      if (k.startsWith('lv')) pref.levels[+k[2]] = val; else if (VOLS.some((x) => x[0] === val) && (k === 'bgm' || k === 'sfx')) { pref[k] = +val; A.volume(k, +val); if (+val && pref.muted) setMuted(false); if (k === 'sfx') snd('discard', { me: true }); } else pref[k] = val;
      savePref(); document.querySelectorAll(`[data-do^="set:${k}:"]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.do === d)));
      if (G && k === 'rows') render(); return;
    }
    if (d === 'start') { return start(); }
    if (d === 'resume') { const s = load(); if (!s) return showHome(); G = s.G; levels = s.levels; demo = null; enter(); return pump(); }
    if (d === 'snd') return setMuted(!pref.muted);
    if (d === 'demo' || d.startsWith('demo:')) return window.RiichiDemo.act(d.slice(5));
    if (d === 'home') { save(); return showHome(); }
    if (d === 'rules') return showRules('home');
    if (d === 'close') { closeModal(); return; }
    if (d === 'final') return showFinal();
    if (d === 'next') { const r = C.apply(G, { t: 'next' }); if (r.ok) { G = r.s; clearSel(); shown = false; newest = null; bubs = []; closeModal(); snd('deal'); pump(); } }
  }
  document.addEventListener('click', (e) => {
    const m = e.target.closest('[data-do]'); if (m) return doModal(m.dataset.do);
    if (e.target.id === 'modal') { if (!e.target.dataset.lock) closeModal(); return; }
    const a = e.target.closest('[data-act]'); if (a) return doAct(a.dataset.act);
    const t = e.target.closest('#hand button'); if (!t || !G) return;
    const i = +t.dataset.i, v = view(), x = handList(v)[i]; if (!x) return;
    const turn = v.options && v.options.kind === 'turn';
    if (turn && sel === i && x.ok) return human({ t: 'discard', p: x.key, ...(riichiMode ? { riichi: true } : {}) });
    if (turn && !x.ok) { snd('error'); toast(v.riichi[ME] ? '立直後只能打剛摸的牌。' : riichiMode ? '打這張不會聽牌，不能用來立直。' : '剛鳴牌，不能馬上打出同一張或同組另一端的牌（食替）。', 2200); return; }
    sel = sel === i ? -1 : i; snd('tap'); render();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden && !$('#modal').dataset.lock) closeModal(); });
  sndIcon();

  window.JutorRiichi = { get G() { return G; }, set G(g) { G = g; enter(); pump(); }, get levels() { return levels; }, get thinking() { return thinking; }, get worker() { return !!worker; }, pref, audio: A, play(a) { stop(); if (commit(a)) pump(); },
    /** 試聽試看用：擺出局面 g；這種牌局不會蓋掉自己的存檔 */
    demo(g) { levels = ['easy', 'easy', 'easy']; G = g; demo = {}; enter(); pump(); }, pause: stop, modal, home: showHome };
  fit(); showHome();
  if (/[?&]demo\b/.test(location.search)) { const s = document.createElement('script'); s.src = 'riichi_demo.js'; document.body.appendChild(s); }
})();
