/* 鳩特立直麻將：單人模式畫面與流程（第 2 階段）。規則在 riichi_core.js、電腦在 riichi_ai.js 與 riichi_pro.js、
   配樂音效在 riichi_music.js 與 riichi_audio.js、日文播報在 riichi_voice.js、和牌演出與秀牌在 riichi_show.js、說明視窗在 riichi_info.js；這裡不判斷規則。
   新手教學（riichi_tutorial.js）與測試模式（riichi_demo.js）按了才載入，透過最下面的 JutorRiichi 接進來。
   座位 0 是玩家。畫面只讀 viewOf(G, 0)；電腦只拿到自己的 viewOf。
   線上對戰（riichi_online.js）也是按了才載入：net 是它的接口，這時 G 是轉好座位、蓋掉別人手牌的牌局，動作交給 net.send，不在這裡推進。 */
(function () {
  'use strict';
  const C = window.RiichiCore, AI = window.RiichiAI, SND = window.RiichiAudio, SHOW = window.RiichiShow, VO = window.RiichiVoice, INFO = window.RiichiInfo, TILES = window.RiichiTiles;
  const $ = (q) => document.querySelector(q);
  const RANK = window.JutorRiichiRank;
  const ME = 0, SAVE = 'riichi_save', PREF = 'riichi_pref';
  const BOT_NAMES = ['小廖', '小鳩', '小特'], COLORS = ['#8a5a9c', '#b8892b', '#4a9a5b', '#3b78c4'];
  const SPEED = { slow: 1100, mid: 650, fast: 260 }, FAST = 45, LEN = { one: '一局', east: '東風戰', south: '半莊' };
  const REDUCE = matchMedia('(prefers-reduced-motion:reduce)').matches, LAND = window.JutorRiichiLand;      /* LAND：橫屏滿版版面 */
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const num = (x) => Number(x).toLocaleString('en-US');
  const sgn = (x) => (x > 0 ? '+' : x < 0 ? '−' : '±') + num(Math.abs(x));
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } };
  const write = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* 無痕模式存不了就算了 */ } };

  const pref = { speed: 'mid', rows: 'auto', nocall: false, len: 'east', levels: ['easy', 'easy', 'easy'], bgm: 2, sfx: 2, muted: false, song: 'jpop', voice: 2, peek: true, ...(read(PREF) || {}) };
  if (!SPEED[pref.speed]) pref.speed = 'mid'; if (!LEN[pref.len]) pref.len = 'east';
  if (!Array.isArray(pref.levels) || pref.levels.length !== 3 || !pref.levels.every((l) => AI.LEVELS.some((x) => x.id === l))) pref.levels = ['easy', 'easy', 'easy'];
  if (typeof pref.voice === 'boolean') pref.voice = pref.voice ? 2 : 0;       /* 舊版只有開關 */
  for (const k of ['bgm', 'sfx', 'voice']) if (![0, 1, 2, 3].includes(pref[k])) pref[k] = 2;
  if (!SND.SONGS[pref.song]) pref.song = 'jpop'; pref.peek = pref.peek !== false;
  const savePref = () => write(PREF, pref);
  const A = SND.create({ bgm: pref.bgm, sfx: pref.sfx, muted: pref.muted, song: pref.song }), snd = (n, p) => A.play(n, p);
  const V = VO.create({ volume: pref.voice, muted: pref.muted, ctx: () => A.ctx(), out: () => A.bus(), synth: { start: SND.SFX.start } });
  /* 手機瀏覽器要使用者碰過畫面才准出聲；每次觸控都確認一次，切換 App 或來電後才接得回來 */
  ['touchend', 'click', 'keydown'].forEach((e) => addEventListener(e, () => { A.unlock(); V.unlock(); }, { capture: true, passive: true }));

  let G = null, levels = pref.levels.slice(), sel = -1, riichiMode = false, sub = null, timer = 0, toastT = 0, bubs = [], shown = false, newest = null, thinking = false, scene = 0, demo = null, guide = null, net = null, peek = false, seen = null, told = null, reading = 0, cues = [], sure = false, paused = false, fuAt = 0, fuWas = false;

  /* ───────── 牌 ───────── */
  (function css() {
    const st = document.createElement('style');
    st.textContent = Object.keys(TILES).map((k) => `.mt.${k} i{background-image:url("data:image/svg+xml,${encodeURIComponent(TILES[k])}")}`).join('\n');
    document.head.appendChild(st);
  })();
  const NUM = ['五', '一', '二', '三', '四', '五', '六', '七', '八', '九'], SUIT = { m: '萬', p: '筒', s: '索' }, HON = ['', '東', '南', '西', '北', '白', '發', '中'];
  const tname = (p) => (p[0] === 'z' ? HON[+p[1]] : (p[1] === '0' ? '赤' : '') + NUM[+p[1]] + SUIT[p[0]]);
  const tile = (p, cls = '') => `<span class="mt ${p} ${cls}" role="img" aria-label="${tname(p)}"><i></i></span>`;
  /* 寶牌用黃底：赤五，以及指示牌的下一張（結算時含裏寶牌） */
  let doras = new Set(); const setDora = (inds) => { doras = new Set(inds.map((p) => C.doraOf(p))); }, isDora = (p) => p[1] === '0' || doras.has(p);
  const dt = (p, cls = '') => tile(p, cls + (isDora(p) ? ' dora' : ''));
  const back = () => '<span class="mt back" role="img" aria-label="蓋著的牌"><svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg></span>';
  const side = (html) => `<span class="sw">${html}</span>`;
  const mini = (list, f = tile) => list.map((p) => f(p)).join('');
  /* 對手是三隻刺蝟，自己是鳩特標誌 */
  const av = (seat) => `<span class="av" style="--rc:${COLORS[seat]}" aria-hidden="true">${seat === ME ? '<svg viewBox="0 0 956 936"><use href="#jt"/></svg>' : net && net.face(seat) ? esc(net.face(seat)) : '🦔'}</span>`;
  const hog = (say) => `<div class="hog"><span aria-hidden="true">🦔</span><p>${say}</p></div>`;
  /* 教學時叫下家、對家、上家，和說明文字一致 */
  const pname = (seat) => (seat === ME ? '你' : net ? net.name(seat) : guide ? ['', '下家', '對家', '上家'][seat] : AI.LEVELS.find((l) => l.id === levels[seat - 1]).stage + BOT_NAMES[seat - 1]);
  const rel = (seat) => (seat - ME + 4) % 4;
  const wind = (v, seat) => C.WINDS[(seat - v.dealer + 4) % 4];
  function meld(m, cls = '') {
    const s = m[0], out = []; let n = 0; const body = m.slice(1), ankan = /^\d{4}$/.test(body);
    for (let i = 0; i < body.length; i++) {
      if (!/\d/.test(body[i])) continue;
      const p = s + body[i], called = /[+=-]/.test(body[i + 1] || '');
      out.push(ankan && (n === 0 || n === 3) ? back() : called ? side(dt(p, cls)) : dt(p, cls)); n++;
    }
    return `<span class="md">${out.join('')}</span>`;
  }

  /* ───────── 流程 ───────── */
  const view = () => C.viewOf(G, ME);
  const stop = () => { clearTimeout(timer); timer = 0; job++; thinking = false; if (peek) { peek = false; SHOW.stop(); } };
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
  function decideNow(seat, level) { if (guide) return guide.bot(G, seat); try { return AI.decide(C.viewOf(G, seat), level); } catch (e) { console.warn('電腦出錯', e); return null; } }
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
  function enter() { stop(); paused = fuWas = sure = false; fuAt = 0; hushAll(); clearSel(); bubs = []; shown = false; newest = null; scene = 0; seen = null; SHOW.stop(); closeModal(); music(true); }
  let overture = 0;
  const music = (v) => { clearTimeout(overture); A.music(v); };
  /** 收掉還在唸的播報與排好的台詞 */
  function hushAll() { reading++; cues.forEach(clearTimeout); cues = []; V.stop(); }
  /** 開新的一場：太鼓、拍子木開場，播完配樂才進來。剛碰到畫面時音訊環境可能還沒醒，最多試 0.6 秒 */
  function begin() {
    demo = guide = null; enter(); const open = (n) => { if (!V.call('start', ME, { queue: true }) && V.on && n) cues.push(setTimeout(open, 80, n - 1)); }; open(8);
    if (V.on) { music(false); overture = setTimeout(() => A.music(true), 1500); } pump();
  }
  /** 配樂的張力：看牌河裡誰宣告過立直。0 沒有、1 別家一人、2 自己、3 兩人以上；這局結束就回到 0 */
  function tension(v) { if (v.phase === 'end' || v.phase === 'over') return 0; const r = [0, 1, 2, 3].filter((s) => v.rivers[s].some((x) => x.r)); return r.length > 1 ? 3 : r.includes(ME) ? 2 : r.length; }
  const clearSel = () => { sel = -1; riichiMode = false; sub = null; };
  /** 存檔只給單人模式用；對局結束就清掉 */
  function save() { if (demo || net) return; write(SAVE, G && G.phase !== 'over' ? { v: 1, G, levels } : null); }
  function load() {
    const s = read(SAVE);
    try {
      if (!s || s.v !== 1 || !s.G || s.G.phase === 'over' || !Array.isArray(s.levels) || s.levels.length !== 3 || !s.levels.every((l) => AI.LEVELS.some((x) => x.id === l))) return null;
      const g = s.G; if (g.wall.length !== 136 || g.hands.length !== 4 || g.scores.reduce((a, b) => a + b, 0) + g.sticks * 1000 !== 4 * g.rules.start) return null;
      for (let i = 0; i < 4; i++) C.viewOf(g, i);
      g.rules = C.makeRules({ ...g.rules, doubleYakuman: true, maxYakuman: C.RULES.maxYakuman });   /* 舊版存檔也用現在的役滿規則 */
      return s;
    } catch (_) { return null; }
  }

  /** 推進牌局，直到需要玩家決定或這局結束 */
  function pump() {
    stop(); if (!G) return; if (net) return netPump();
    while (G.phase === 'call') {                                         /* 電腦的回應立刻送出，不會讓玩家看出誰在考慮 */
      const w = C.waiting(G), bot = w.find((x) => x !== ME);
      if (bot !== undefined) {
        if (isPro(bot)) { think(bot, (a) => { botDo(bot, a); pump(); }); if (thinking) render(); return; }
        botDo(bot, decideNow(bot, levels[bot - 1])); continue;
      }
      if (pref.nocall && !guide && !C.optionsOf(G, ME).ron) { commit({ seat: ME, t: 'pass' }); continue; }
      break;
    }
    const fast = !!guide && guide.fast;                                  /* 教學快轉：不秀牌，一張接一張 */
    if (G.phase === 'act' && G.turn === ME && G.riichi[ME] && pref.peek && !fast && seen !== G.v) return squeeze();
    save(); render();
    A.duck(G.phase === 'end' || G.phase === 'over' ? (scene ? 0 : 0.5) : 1);
    if (G.phase === 'end' || G.phase === 'over') { if (!shown) { shown = true; later(scene || 250, showResult); } return; }
    if (guide && guide.hold(G)) return;                                  /* 教學停下來等玩家看說明 */
    if (G.phase === 'call') { snd('turn'); return; }
    if (G.turn !== ME) { botTurn(G.turn); return; }
    const o = C.optionsOf(G, ME);
    if (G.riichi[ME] && !o.tsumo && !o.kan.length) later(fast ? FAST : Math.max(420, SPEED[pref.speed] * 0.8), () => { commit(C.autoAction(G, ME)); pump(); });
  }
  /* ───────── 線上對戰：牌局由 riichi_online.js 送進來，這裡只負責顯示、播動畫與聲音 ───────── */
  let chimed = 0;
  function netPump() {
    const o = C.optionsOf(G, ME), ended = G.phase === 'end' || G.phase === 'over';
    if (o && o.kind === 'call' && pref.nocall && !o.ron) return human({ t: 'pass' });
    render(); A.duck(ended ? (scene ? 0 : 0.5) : 1);
    if (ended) { if (!shown) { shown = true; later(scene || 250, showResult); } return; }
    if (o && o.kind === 'call' && chimed !== G.v) { chimed = G.v; snd('turn'); }
  }
  /** 換成新的牌局。a＝造成改變的動作（座位已轉好），照單機的方式播動畫；沒有 a＝直接換過去（重連、漏掉幾步），不補播 */
  function netSync(g, a) {
    const g0 = G, was = g0.phase === 'end' || g0.phase === 'over', ended = g.phase === 'end' || g.phase === 'over';
    if (a && a.t !== 'next' && g.no === g0.no && !(was && !ended)) { const v0 = view(); G = g; if (g.v !== g0.v) { sub = null; riichiMode = false; effects(g0, v0, a); } return pump(); }
    stop(); SHOW.stop(); hushAll(); clearSel(); scene = 0; bubs = []; newest = null; fuAt = 0; G = g; shown = ended;
    if (ended) { render(); return showResult(true); }
    if (was || a || !$('#modal').hidden) closeModal(); if (a) snd('deal'); pump();
  }
  /** 立直後摸牌：先用拇指慢慢秀出來，看完（或點一下跳過）才繼續。秀完之前，手牌、按鈕、提示都不會先透露 */
  function squeeze() {
    seen = G.v; peek = true; save(); render();
    const v = view(), t = AI.concealed(v.hand), p = t[t.length - 1], win = !!v.options.tsumo, ms = { slow: 2300, mid: 1800, fast: 1100 }[pref.speed];
    A.duck(0.5); snd('rub', { d: ms / 1000 });
    SHOW.squeeze({ tile: dt(p), name: tname(p), box: $('#sq'), ms, win, reduce: REDUCE, onOpen: () => { A.hush(); snd(win ? 'glint' : 'tap'); }, done: () => { peek = false; pump(); } });
  }
  function commit(a) {
    const g0 = G, v0 = view(), r = C.apply(G, a);
    if (!r.ok) { console.warn('動作被拒絕', r.code, a); snd('error'); return false; }
    G = r.s; effects(g0, v0, a); return true;
  }
  /** 輪到電腦：邊等固定的出牌間隔邊想，兩者都到了才出手 */
  function botTurn(seat) {
    const act = (a) => { botDo(seat, a); pump(); }, wait = guide && guide.fast ? FAST : SPEED[pref.speed];
    if (!isPro(seat)) return later(wait, () => act(decideNow(seat, levels[seat - 1])));
    const t0 = Date.now(); think(seat, (a) => later(Math.max(0, wait - (Date.now() - t0)), () => act(a)));
  }
  /** 執行電腦的動作；萬一不合法，改用代打動作，牌局不會卡住 */
  function botDo(seat, a) { if (!a || !commit(a)) commit(C.autoAction(G, seat)); }
  function human(a) {
    if (net) { clearSel(); return net.send(a); }
    const why = guide && guide.gate(G, a); if (why) { snd('error'); toast(why, 3600); return; }
    if (!commit({ seat: ME, v: G.v, ...a })) return; clearSel(); if (guide) { $('#toast').hidden = true; guide.did(G, a); } pump();
  }

  function bubble(seat, text, cls = '') {
    const b = { seat, text, cls, t: Date.now() }; bubs = bubs.filter((x) => x.seat !== seat).concat(b);
    setTimeout(() => { bubs = bubs.filter((x) => x !== b); const e = $('#sq .bub.r' + rel(seat)); if (e && e.textContent === text) e.remove(); }, 1100);
  }
  function effects(g0, v0, a) {
    const ended = G.phase === 'end' || G.phase === 'over', v1 = view(), pan = (s) => [0, 0.45, 0, -0.45][rel(s)];
    if (a.t === 'discard') { newest = { seat: a.seat, i: G.rivers[a.seat].length - 1 }; snd('discard', { me: a.seat === ME, hard: a.riichi, pan: pan(a.seat), n: newest.i + a.seat }); if (a.riichi) { bubble(a.seat, '立直', 'rii'); if (!ended) V.call('riichi', a.seat); if (!ended) snd('riichi', { me: a.seat === ME, pan: pan(a.seat) / 2, at: 0.06 }); } }
    for (let i = 0; i < 4; i++) {
      const x = C.meldsOf(g0.hands[i]), y = C.meldsOf(G.hands[i]);
      if (x.join() === y.join()) continue;
      const m = y.find((q) => !x.includes(q)), d = m.replace(/0/g, '5').match(/\d/g);
      const k = d.length === 4 ? 'kan' : d[0] === d[1] ? 'pon' : 'chi';
      bubble(i, { kan: '槓', pon: '碰', chi: '吃' }[k]); newest = null; snd(k, { pan: pan(i) }); if (!ended) V.call(k, i);
    }
    if (v1.dora.length > v0.dora.length && g0.phase !== 'end') snd('dora', { at: 0.35 });
    if (!ended && G.phase === 'act' && g0.phase !== 'end' && v1.left < v0.left) snd('draw', { me: G.turn === ME, pan: pan(G.turn), at: a.t === 'pass' ? 0.02 : a.t === 'kan' ? 0.45 : 0.15 });
    if (ended) {
      if (g0.phase === 'end') return;
      perform(); return;
    }
    if (guide && guide.quiet) return;                                    /* 跟著打一場：每一步的說明已經講了 */
    /* 別家打出我在等的牌，卻不能榮和：振聽就讓紅色徽章跳一下（點了看說明），沒有役才用文字提醒 */
    const open = G.last && (a.t === 'discard' || (a.t === 'kan' && G.last.kind === 'kakan')) && a.seat !== ME;
    if (open && v0.waits.includes(C.norm(G.last.p))) { const o = C.optionsOf(G, ME); if (!o || !o.ron) { if (v0.furiten) fuAt = Date.now(); else toast(noYaku(v0, G.last.p)); } }
    /* 自己摸到等的牌，卻沒有役 */
    if (G.phase === 'act' && G.turn === ME && G.v !== g0.v && a.seat !== ME) {
      const v = view(), t = AI.concealed(v.hand), p = t[t.length - 1];
      if (v.options.kind === 'turn' && !v.options.tsumo && drawnOf(v) && v.waits.includes(C.norm(p))) toast(`摸到${tname(p)}，牌型湊齊了，但沒有役，不能和牌。鳴牌後要有役牌、斷么九這類的役才行。`);
    }
  }
  /** 和牌、流局的演出：決定畫面與聲音，並記下要演多久（scene 毫秒） */
  function perform() {
    const res = G.result, W = res.winners, skip = () => { A.hush(); showResult(); }, at = (sec, fn) => cues.push(setTimeout(fn, sec * 1000)), opt = { box: $('#sq'), reduce: REDUCE, skip, buzz: !pref.muted && pref.sfx > 0 };
    /* 動畫開始跑了才排聲音，聲音和畫面才對得上；進結算的時間也從那一刻起算 */
    const cue = (n, p, more) => SHOW.begun(() => { if (more) more(); if (timer) later(scene, showResult); snd(n, p); });
    bubs = []; hushAll(); told = null;
    if (!W.length) { const n = res.tenpai.filter(Boolean).length; V.call('draw'); scene = SHOW.play({ type: 'draw', title: '流局', sub: n ? `${n} 家聽牌` : '四家都沒聽牌' }, opt); cue('ryukyoku'); return; }
    const w = W.slice().sort((a, b) => (b.yakuman || 0) - (a.yakuman || 0) || b.points - a.points)[0], ron = res.type === 'ron', by = ron ? `${pname(res.loser)}放銃` : '';
    W.forEach((x, i) => V.call(res.type, x.seat, { queue: i > 0 }));
    const calls = (W.length * V.len(VO.CALLS[res.type]) + .15) * 1000;
    if (w.yakuman || w.limit === '累計役滿') {
      const yaku = w.yakuman ? w.yaku.map((y) => y.name) : ['累計役滿'], lens = yaku.map((y) => [...y].length), count = w.yakuman || 1;
      /* 一半機率先說開頭台詞；役名一個一個砸下來時跟著播，喊得長就等它喊完；接一段笑聲，蓋章時播幾倍。這裡播過的，結算不再重播 */
      const says = w.yakuman ? w.yaku.map(VO.clip) : ['kazoe'], last = w.yakuman ? VO.limitClip(w) : '', hi = V.intro(sure), ha = V.laugh(count), voice = { intro: V.len(hi), wait: calls / 1000, names: says.map(V.timing), laugh: V.len(ha), seal: V.len(last) }, plan = A.yakumanPlan(lens, count, voice);
      sure = false; if (w.yakuman) told = { seat: w.seat, level: false };
      scene = SHOW.play({ type: 'yakuman', who: pname(w.seat) + (ron ? '榮和' : '自摸'), sub: by, color: COLORS[w.seat], yaku, titles: Array.from({ length: count }, (_, i) => C.timesName(i + 1)), plan }, opt);
      cue('yakuman', { lens, count, voice }, () => { if (hi) at(plan.intro, () => V.play(hi)); says.forEach((k, i) => at(plan.names[i].t, () => V.play(k))); if (ha) at(plan.laugh, () => V.play(ha)); if (last) at(plan.seal, () => { if (V.play(last)) told.level = true; }); }); return;
    }
    scene = SHOW.play({ type: res.type, title: ron ? '榮和' : '自摸', who: W.map((x) => pname(x.seat)).join('、'), sub: by, color: COLORS[w.seat] }, opt);
    cue(res.type, { me: W.some((x) => x.seat === ME) ? 1 : !ron || res.loser === ME ? -1 : 0, big: W.some((x) => x.limit) });
    /* 一發：喊完榮和、自摸再補一聲 */
    if (W.some((x) => x.yaku.some((y) => y.id === 'ippatsu')) && V.call('ippatsu', w.seat, { queue: true })) scene = Math.max(scene, calls + V.len('act-ippatsu') * 1000); else scene = Math.max(scene, V.on ? calls : 0);
  }
  const noYaku = (v, p) => `${tname(C.norm(p))}可以湊齊牌型，但這手牌沒有役，不能榮和。${v.melds[ME].some((m) => /[+=-]/.test(m)) ? '鳴牌後不能立直，要靠役牌、斷么九這類的役。' : '門前清可以先立直，立直本身就是役。'}`;
  /** 點「振聽！」：先講這一手為什麼振聽、怎麼解，再講三種振聽。看的時候牌局暫停 */
  function showFuriten() {
    const v = view(); if (!v.furiten) return; stop(); paused = true;
    const mine = v.waits.filter((w) => v.rivers[ME].some((r) => C.norm(r.p) === w)), rii = !!v.riichi[ME];
    modal(INFO.furitenHTML({ why: mine.length ? 'own' : rii ? 'riichi' : 'turn', rii, mine: mine.map(tname).join('、'), waits: v.waits.map(tname).join('、'), open: v.melds[ME].some((m) => /[+=-]/.test(m)), hog }));
  }
  /** 提示疊在手牌上方的說明列，不擋對手的牌，也不擋按鈕 */
  function toast(m, ms = 4200) { const e = $('#toast'), r = $('#hint').getBoundingClientRect(); e.style.left = r.left + r.width / 2 + 'px'; e.style.bottom = Math.max(8, innerHeight - r.bottom) + 'px'; e.style.maxWidth = Math.min(460, r.width - 16) + 'px'; e.textContent = m; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { e.hidden = true; }, ms); }

  /* ───────── 畫面 ───────── */
  const drawnOf = (v) => !!v.options && v.options.kind === 'turn' && v.options.discard.some((p) => p.length > 2);
  function handList(v) {
    const t = AI.concealed(v.hand), d = drawnOf(v), o = v.options && v.options.kind === 'turn' ? v.options : null;
    return t.map((p, i) => { const drawn = d && i === t.length - 1, key = p + (drawn ? '_' : ''); return { p, drawn, key, ok: !!o && (riichiMode ? o.riichi : o.discard).includes(key) }; });
  }
  function render() {
    if (!G) return;
    const v = view(), list = handList(v); if (sel >= list.length) sel = -1; setDora(v.dora);
    const hot = sel >= 0 ? C.norm(list[sel].p) : '', hit = (p) => (hot && C.norm(p) === hot ? 'same' : '');
    $('#strip').innerHTML = `<b>${C.roundName(v)}</b><em>${v.honba} 本場</em><em>立直棒 ${v.sticks}</em><span class="dora ${v.dora.length > 2 ? 'many' : ''}">寶牌 ${v.dora.map((p) => dt(C.doraOf(p))).join('')}</span>`;
    const m = tension(v); A.mood(m); $('#board').dataset.mood = m; $('#board').style.setProperty('--beat', (60 / A.state.bpm).toFixed(3) + 's');
    let h = `<svg class="wm" viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg><div id="ctr">${LAND.on() ? LAND.center(C.roundName(v), v.left, mini(v.dora), back, v.dora.length) : `<span>剩 ${v.left} 張</span><div class="ind" style="--n:${v.dora.length}">${v.dora.length < 3 ? '<i class="pet" aria-hidden="true">🦔</i>' : ''}${mini(v.dora)}</div><small>寶牌指示牌</small>`}</div>`;
    if (LAND.on()) h += LAND.backs(v.counts, ME);
    for (let s = 0; s < 4; s++) {
      const r = rel(s), riv = v.rivers[s], rows = [[], [], []]; let sideways = false;
      riv.forEach((x, i) => {
        if (x.r) sideways = true;
        const isNew = newest && newest.seat === s && newest.i === i && x.c === undefined, gone = x.c !== undefined;
        const t = dt(x.p, `${gone ? 'gone' : ''} ${isNew ? 'new' : ''} ${hit(x.p)}`), turn = sideways && !gone;   /* 立直宣言牌被鳴走，下一張改橫放 */
        if (turn) sideways = false;
        (rows[Math.floor(i / 6)] || (rows[Math.floor(i / 6)] = [])).push(turn ? side(t) : t);
      });
      const active = v.phase !== 'end' && v.phase !== 'over' && v.turn === s;
      h += `<div class="side r${r}"><div class="river" style="--k:${rows.length > 3 ? (2.78 / 1.38 / (rows.length - 1)).toFixed(3) : 1}">${rows.map((x) => `<div class="rw">${x.join('')}</div>`).join('')}</div>${v.riichi[s] ? '<div class="stk"></div>' : ''}
        <div class="sc ${s === v.dealer ? 'dl' : ''} ${active ? 'turn' : ''}"><em>${wind(v, s)}</em>${num(v.scores[s])}</div></div>`;
      const ms = v.melds[s];
      h += `<div class="cor r${r}"><div class="np ${v.riichi[s] ? 'rii' : ''}">${s === v.dealer ? '<i class="av dl">莊</i>' : av(s)}${esc(pname(s))}${net ? net.tag(s) : ''}</div><div class="mds n${ms.length}">${ms.map((m) => meld(m)).join('')}</div></div>`;
    }
    h += bubs.map((b) => `<div class="bub r${rel(b.seat)} ${b.cls}" style="animation-delay:-${Date.now() - b.t}ms">${b.text}</div>`).join('');
    $('#sq').innerHTML = h;
    drawHand(v, list); drawHint(v, list); drawActs(v); fit();
  }
  function drawHand(v, list) {
    const e = $('#hand'), focus = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.i : undefined;
    e.classList.toggle('idle', !(v.options && v.options.kind === 'turn'));
    const btn = (x, i) => `<button type="button" data-i="${i}" class="${x.drawn ? 'drawn' : ''} ${i === sel ? 'sel' : ''} ${v.options && v.options.kind === 'turn' ? (x.ok ? (riichiMode ? 'ok' : '') : 'no') : ''}" aria-label="${tname(x.p)}${x.drawn ? '（剛摸的牌）' : ''}${isDora(x.p) ? '，寶牌' : ''}${i === sel ? '，已選，再按一次打出' : ''}">${dt(x.p)}</button>`, hid = () => `<button type="button" class="drawn" aria-label="剛摸的牌，還沒翻開">${back()}</button>`;
    const one = rowsNow() === 1, cut = one ? list.length : 7, out = [];
    for (let i = 0; i < list.length; i += cut) out.push(`<div class="hr">${list.slice(i, i + cut).map((x, k) => (peek && x.drawn ? hid() : btn(x, i + k))).join('')}</div>`);
    if (LAND.on() && v.melds[ME].length) out.push(`<div class="mine" aria-label="我的副露">${v.melds[ME].map((m) => meld(m)).join('')}</div>`);   /* 橫屏：自己的副露接在手牌右邊 */
    e.innerHTML = out.join('');
    if (focus !== undefined && e.contains(e.querySelector(`[data-i="${focus}"]`))) e.querySelector(`[data-i="${focus}"]`).focus({ preventScroll: true });
  }
  const waitHTML = (ws) => ws.map((w) => `<span class="wt">${dt(w.p)}剩 ${w.n}</span>`).join('');
  /** 幾向聽：輪到自己時是「打掉最沒用的牌之後」；選了牌就換成打掉那張之後，變遠會標出來 */
  const shName = (k) => (k < 0 ? '湊齊了' : k === 0 ? '聽牌' : '零一二三四五六'[k] + '向聽');
  function shanten(v, list) {
    if (v.phase === 'end' || v.phase === 'over') return '';
    if (peek) return '<b class="sh t0">聽牌</b>';
    const k = C.shanten(v.hand), x = v.options && v.options.kind === 'turn' && sel >= 0 && list[sel].ok ? C.shantenAfter(v.hand, list[sel].p) : k;
    return `<b class="sh ${x > Math.max(0, k) ? 'far' : x <= 0 ? 't0' : ''}">${x > Math.max(0, k) ? '退成' : ''}${shName(x)}</b>`;
  }
  function drawHint(v, list) {
    let h = ''; const o = v.options, turn = o && o.kind === 'turn', e = $('#hint'), g = guide && guide.coach(G); e.classList.toggle('coach', !!g);
    if (g) { e.innerHTML = `<span class="lf">${shanten(v, list)}${g.tag ? `<small>${g.tag}</small>` : ''}</span><p>${peek ? '看看摸到什麼……點一下直接看。' : g.say}</p>${g.ok && !peek ? `<button type="button" class="pri" data-act="ok">${g.ok === 1 ? '知道了' : g.ok}</button>` : ''}`; return; }
    if (v.phase === 'end' || v.phase === 'over') h = ''; else if (peek) h = '看看摸到什麼……點一下直接看';
    else if (turn && sel >= 0 && list[sel].ok) {
      const ws = AI.waitsAfter(v, list[sel].p), n = tname(list[sel].p);
      const fu = ws.some((w) => w.p === C.norm(list[sel].p) || v.rivers[ME].some((r) => C.norm(r.p) === w.p));
      h = ws.length ? `打${n}就聽牌${fu ? '<span class="bad">會振聽</span>' : ''}：${waitHTML(ws)}` : `再點一次打出<b>${n}</b>`;
    } else if (turn && riichiMode) h = '選亮框的牌，點兩下打出並宣告立直';
    else if (v.waits.length && !turn) h = `${v.furiten ? '<span class="bad">只能自摸</span>' : '等'}${waitHTML(AI.waitsAfter(v, null))}`;
    else if (turn && v.riichi[ME]) h = '已立直，只能打剛摸的牌';
    else if (turn) h = '<b>輪到你</b>點一下選牌，再點一次打出';
    else if (o) h = `要拿${pname(v.last.seat)}打的<b>${tname(v.last.p)}</b>嗎？`;
    else h = `等${pname(v.turn)}出牌`;
    if (net) h = net.hint(v, h);
    e.innerHTML = shanten(v, list) + (thinking && G.phase === 'call' ? '' : h);    /* 別家還在決定要不要鳴牌：先不顯示我的選項 */
  }
  /** 吃、碰、槓按鈕上顯示自己要拿出來的牌 */
  function useOf(t, m) {
    const s = m[0], d = m.slice(1);
    if (t === 'turnkan') return /^\d{4}$/.test(d) ? [s + d[0], s + d[3]] : [s + d[4]];
    return (d.replace(/\d[+=-]/, '').match(/\d/g) || []).map((n) => s + n);
  }
  function drawActs(v) {
    const o = peek || (thinking && G.phase === 'call') ? null : v.options, b = [], add = (act, cls, html) => b.push(`<button type="button" data-act="${act}" class="${cls}">${html}</button>`);
    if (net && net.auto() && v.phase !== 'end' && v.phase !== 'over') b.push(net.auto()); else if (o && sub) {
      sub.list.forEach((m, i) => add('pick:' + i, 'call', `${sub.name} ${mini(useOf(sub.t, m), dt)}`)); add('back', '', '返回');
    } else if (o && o.kind === 'call') {
      if (o.ron) add('ron', 'win', '榮和');
      [['pon', '碰'], ['kan', '槓'], ['chi', '吃']].forEach(([t, n]) => { if (o[t].length) add('call:' + t, 'call', n + (o[t].length === 1 ? ' ' + mini(useOf(t, o[t][0]), dt) : '…')); });
      add('pass', '', '過');
    } else if (o) {
      if (o.tsumo) add('tsumo', 'win', '自摸');
      if (o.kan.length) add('call:turnkan', 'call', '槓' + (o.kan.length === 1 ? ' ' + mini(useOf('turnkan', o.kan[0]).slice(0, 1), dt) : '…'));
      if (o.riichi.length && !(guide && guide.gate(G, { t: 'riichi' }))) add('riichi', riichiMode ? '' : 'rii', riichiMode ? '取消立直' : '立直');
      if (v.riichi[ME] && (o.tsumo || o.kan.length) && !guide) add('cut', '', '不和不槓，打出');
    }
    /* 振聽徽章：振聽期間一直在，解除就消失；剛變成振聽、或又錯過一張時跳一下。按鈕多的時候先收起「不鳴牌」，讓出位置 */
    const fu = v.furiten && v.phase !== 'end' && v.phase !== 'over'; if (fu && !fuWas) fuAt = Date.now(); fuWas = fu; const ago = Date.now() - fuAt;
    const tog = guide ? (guide.skip ? `<button type="button" class="tog" data-do="${guide.skip}">跳過這段</button>` : '') : fu && b.length > 2 ? '' : `<button type="button" class="tog" data-act="nocall" aria-pressed="${pref.nocall}">不鳴牌</button>`;
    $('#acts').innerHTML = `<span class="lt">${tog}${fu ? `<button type="button" class="fu ${ago < 900 ? 'hit' : ''}" style="animation-delay:-${ago}ms" data-act="furiten" aria-label="振聽，只能自摸。點一下看說明">振聽！</button>` : ''}</span>` + b.join('');
  }

  /* ───────── 尺寸 ───────── */
  let lastRows = 0, lastLand = LAND.on();                                  /* 橫屏的大小與位置都在 riichi_land.js；以下是直屏 */
  function handSize(rows) {
    const w = $('#hand').clientWidth - 12, cols = rows === 1 ? 14.3 : 7.25, gap = (rows === 1 ? 13 : 6) * 3;
    const maxH = innerHeight * (rows === 1 ? 0.16 : innerHeight <= 620 ? (guide ? 0.265 : 0.29) : 0.27);   /* 教學時說明較長，小手機的手牌縮一點，讓給牌桌 */
    return Math.floor(Math.min(76, (w - gap) / cols, (maxH - 22 - (rows - 1) * 12) / (1.36 * rows)));
  }
  function rowsNow() { if (LAND.on()) return 1; if (pref.rows !== 'auto') return +pref.rows; return handSize(1) >= Math.min(52, handSize(2)) ? 1 : 2; }
  function fit() {
    if (lastLand !== LAND.on()) { lastLand = !lastLand; lastRows = 0; if (G) return render(); }      /* 轉了方向：整個重畫，render 最後會再回到這裡 */
    if (lastLand) return LAND.fit();
    const st = document.documentElement.style, r = rowsNow(), hw = Math.max(18, handSize(r));
    st.setProperty('--rows', r); st.setProperty('--hw', hw + 'px');
    const b = $('#board'); st.setProperty('--t', Math.max(12, Math.floor((Math.min(b.clientWidth, b.clientHeight) - 6) / 14.6 * 10) / 10) + 'px');
    if (r !== lastRows) { lastRows = r; if (G) { const v = view(); drawHand(v, handList(v)); } }
  }
  new ResizeObserver(fit).observe($('#board')); addEventListener('resize', fit);

  /* ───────── 視窗 ───────── */
  function modal(html, lock) { hushAll(); const m = $('#modal'); m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`; m.dataset.lock = lock ? '1' : ''; m.hidden = false; return m.firstChild; }
  function closeModal() { $('#modal').hidden = true; if (paused) { paused = false; if (G) pump(); } }
  const seg = (key, val, items) => `<div class="seg">${items.map(([id, n]) => `<button type="button" data-do="set:${key}:${id}" aria-pressed="${val === id}">${n}</button>`).join('')}</div>`;
  function showHome() {
    stop(); SHOW.stop(); A.hush(); music(false); demo = guide = net = null; const sv = load();
    modal(`<div class="hero" aria-hidden="true">${mini(['m1', 'm9', 'p1', 'p9', 's1', 'z1', 'z6', 'z7'])}</div>
      <div class="ttl"><svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg><h2>鳩特立直麻將</h2></div>
      ${hog('和三隻鳩特刺蝟打日式麻將：湊成四組加一對，還要有役才能和牌。')}
      ${sv ? `<div class="row"><button type="button" class="pri" data-do="resume">繼續上一場（${C.roundName(sv.G)}，你 ${num(sv.G.scores[ME])} 點）</button></div>` : ''}
      <div class="row top"><button type="button" class="tut" data-do="tut">會打台灣麻將？<small>跟著打一場學會日麻</small></button>${GATE.gm ? NET + LAB : ''}</div>
      <h3>一場多長</h3>${seg('len', pref.len, Object.entries(LEN))}
      <h3>三位對手</h3>
      ${BOT_NAMES.map((n, i) => `<div class="bot"><span class="np">${av(i + 1)}${n}</span>${seg('lv' + i, pref.levels[i], AI.LEVELS.map((l) => [l.id, l.stage]))}</div>`).join('')}
      <p>幼年只顧自己湊牌；青年會挑有效的牌，也會防守；成年會比打點、看筋與壁；大師會算期望得分，決定要進攻還是防守。四級都不會偷看牌。</p>
      <div class="row stick"><button type="button" data-do="rules">說明・點數表</button><button type="button" class="hsnd" data-do="snd" aria-label="聲音開關"></button><button type="button" class="${sv ? '' : 'pri'}" data-do="start">${sv ? '重新開始' : '開始'}</button><button type="button" class="plaque" data-do="rank" aria-haspopup="dialog"></button></div>`, true); sndIcon(); plaque();
  }
  const VOLS = [['0', '關'], ['1', '小'], ['2', '中'], ['3', '大']], ONOFF = [['1', '開'], ['0', '關']];
  const setSound = () => `<h3>配樂音量</h3>${seg('bgm', String(pref.bgm), VOLS)}
      <h3>音效音量</h3>${seg('sfx', String(pref.sfx), VOLS)}
      <h3>配樂風格</h3>${seg('song', pref.song, Object.values(SND.SONGS).map((x) => [x.id, x.name]))}
      <h3>日文播報音量（鳩特老師親錄）</h3>${seg('voice', String(pref.voice), VOLS)}`;
  function showMenu() {
    if (net) return modal(`<h2>選單</h2>${setSound()}${LAND.on() ? '' : `<h3>手牌排成</h3>${seg('rows', String(pref.rows), [['auto', '自動'], ['1', '一排'], ['2', '兩排']])}`}${net.menu()}`);
    modal(`<h2>選單</h2>${demo && !guide && window.RiichiDemo ? window.RiichiDemo.tools() : ''}<h3>電腦出牌速度</h3>${seg('speed', pref.speed, [['slow', '慢'], ['mid', '普通'], ['fast', '快']])}
      ${setSound()}
      <h3>立直後用拇指秀牌</h3>${seg('peek', pref.peek ? '1' : '0', ONOFF)}
      ${LAND.on() ? '' : `<h3>手牌排成</h3>${seg('rows', String(pref.rows), [['auto', '自動'], ['1', '一排'], ['2', '兩排']])}`}
      <div class="row"><button type="button" data-do="home">回開始畫面</button><button type="button" class="pri" data-do="close">繼續打牌</button></div>
      <p>牌局會自動存在這台裝置，回開始畫面後可以繼續。</p>`);
  }
  /* 結算 */
  const LIMIT_RON = { '滿貫': 1, '跳滿': 1, '倍滿': 1, '三倍滿': 1, '累計役滿': 1 };
  function winHTML(w, wi) {
    const v = view(), res = G.result, ron = res.type === 'ron', t = AI.concealed(w.hand), ms = C.meldsOf(w.hand);
    const body = ron ? t : t.slice(0, -1), last = ron ? w.tile : t[t.length - 1];
    const extra = w.delta[w.seat] - w.points, dealer = w.seat === v.dealer, line = (key) => `data-key="${key}" data-seat="${w.seat}"`, bonus = (y) => ['dora', 'aka', 'ura'].includes(y.id);
    setDora(res.dora.concat(res.ura && G.riichi[w.seat] ? res.ura : []));
    const how = w.yakuman ? w.limit : `${w.fu} 符 ${w.han} 番${LIMIT_RON[w.limit] ? '・' + w.limit : ''}`;
    let pay = '';
    if (!ron) { const p = w.delta.map((x, i) => (i === w.seat ? 0 : -x - res.honbaEach)).filter((x, i) => i !== w.seat); pay = dealer ? `每家付 ${num(p[0])}` : `閒家付 ${num(Math.min(...p))}、莊家付 ${num(Math.max(...p))}`; }
    return `<h2>${esc(pname(w.seat))}${ron ? '榮和' : '自摸'}${ron ? `　<small style="font-size:14px;color:var(--mut)">${esc(pname(res.loser))}放銃</small>` : ''}</h2>
      <div class="wh"><span class="g">${mini(body, dt)}</span>${ms.map((m) => meld(m)).join('')}<span class="g">${dt(last, 'win')}</span><span class="lb">${tname(last)}和牌</span></div>
      <div class="dr"><span>寶牌指示 ${mini(res.dora)}</span>${res.ura && G.riichi[w.seat] ? `<span>裏寶牌指示 ${mini(res.ura)}</span>` : ''}</div>
      <table class="yk"><tbody>${w.yaku.map((y) => `<tr class="ln ${y.id === 'aka' ? 'aka' : ''}" ${line(VO.clip(y))}><td>${y.name}<small>${VO.kana(y)}${bonus(y) ? `　${y.han} 張` : ''}</small></td><td>${y.yakuman ? C.timesName(y.yakuman) : y.han + ' 番'}</td></tr>`).join('')}</tbody></table>
      <div class="tot ln" ${line(VO.limitClip(w))}><span>${how}　<button type="button" class="tiny" data-do="pts:${wi}">查點數表</button><br><small style="color:var(--mut)">${dealer ? '莊家' : '閒家'}${ron ? '榮和' : '自摸'}${pay ? '：' + pay : ''}${extra ? `，另加本場與立直棒 ${num(extra)}` : ''}</small></span><strong>${num(w.points)} 點</strong></div>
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
  /** 番名一條一條列出來，邊列邊播；順序是役名、寶牌類、合計（滿貫以上播級距，不到滿貫只蓋章）。點一下視窗就全部列完 */
  function announce(quiet) {
    const rows = [...document.querySelectorAll('#modal .ln')], my = ++reading; let k = 0;
    const show = (e) => e.classList.add('on'); if (quiet) return rows.forEach(show);
    if (told) rows.forEach((e) => { if (+e.dataset.seat === told.seat && !e.classList.contains('tot')) show(e); });      /* 役滿的役名在演出時播過了 */
    const list = rows.filter((e) => !e.classList.contains('on')), step = () => {
      if (my !== reading || k >= list.length) return; const e = list[k++], t0 = Date.now(), big = e.classList.contains('tot'); show(e); snd('stamp', { big }); e.scrollIntoView({ block: 'nearest' });
      V.play(big && told && told.level && +e.dataset.seat === told.seat ? '' : e.dataset.key, { done: (spoke) => cues.push(setTimeout(step, spoke ? 0 : Math.max(0, 380 - (Date.now() - t0)))) });
    };
    cues.push(setTimeout(step, 260));
  }
  function showResult(quiet) {
    SHOW.stop(); scene = 0; A.duck(0.5); clearTimeout(timer);
    const res = G.result; let h;
    if (res.type === 'tsumo') res.honbaEach = G.honba * 100;
    if (res.type === 'draw') {
      const n = res.tenpai.filter(Boolean).length;
      h = `<h2>流局</h2><p>牌摸完了，沒有人和牌。${n === 0 || n === 4 ? '四家' + (n ? '都聽牌' : '都沒聽牌') + '，點數不變。' : `沒聽牌的人合計付 3,000 點給聽牌的人。`}</p>${n ? `<div class="wt4 ln" data-key="tenpai"><h3>聽牌</h3>${(setDora(res.dora || view().dora), res.hands).map((x, i) => (x ? `<div><b>${esc(pname(i))}</b>　聽 ${G.waits[i].map(tname).join('、')}<div class="wh"><span class="g">${mini(AI.concealed(x), dt)}</span>${C.meldsOf(x).map((m) => meld(m)).join('')}</div></div>` : '')).join('')}</div>` : ''}${n < 4 ? `<div class="ln" data-key="noten"><h3>沒聽牌</h3><p>${[0, 1, 2, 3].filter((i) => !res.tenpai[i]).map((i) => esc(pname(i))).join('、')}</p></div>` : ''}`;
    } else h = res.winners.map(winHTML).join('<hr style="border:0;border-top:1px solid var(--line);margin:14px 0">');
    const nx = res.next;
    h = hog(guide ? guide.comment(res) : comment(res)) + h + deltaTable() + `<div class="row stick">${guide && !(guide.more && guide.more(G)) ? `<button type="button" class="pri" data-do="${guide.done || 'tut:done'}">繼續</button>` : `${demo && !guide ? '<button type="button" data-do="demo">回測試模式</button>' : ''}<button type="button" class="pri" data-do="${nx ? 'next' : 'final'}">${nx ? `下一局：${C.WINDS[nx.wind]}${'一二三四'[nx.kyoku]}局${nx.honba ? ` ${nx.honba} 本場` : ''}` : '看總成績'}</button>`}</div>`;
    modal(h, true);
    if (net) net.result(); $('#modal .stick .pri').focus({ preventScroll: true }); announce(quiet);
  }
  function showFinal() {
    const f = G.final, place = f.order.indexOf(ME) + 1;
    music(false);
    modal(`<h2>${LEN[G.rules.length]}結束：你是第 ${place} 名</h2>${hog(['拿下第一！鳩特刺蝟以你為榮。', '第二名，下一場把第一搶過來！', '第三名，下次多守一點看看。', '這次牌運不好，再打一場討回來！'][place - 1])}
      <table class="res"><thead><tr><th>名次</th><th style="text-align:left">玩家</th><th>點數</th><th>結算分</th></tr></thead><tbody>${f.order.map((s, i) => `<tr class="${s === ME ? 'me' : ''}"><td>${i + 1}</td><td style="text-align:left">${esc(pname(s))}</td><td>${num(f.scores[s])}</td><td class="${f.points[s] >= 0 ? 'pos' : 'neg'}">${f.points[s] > 0 ? '+' : f.points[s] < 0 ? '−' : ''}${Math.abs(f.points[s]).toFixed(1)}</td></tr>`).join('')}</tbody></table>${demo || net ? '' : '<div id="rkBox"></div>'}
      <p>結算分＝（點數－30,000）÷1,000，再加順位點 +20、+10、−10、−20；第一名補足差額，四家合計為 0。</p>
      <div class="mark"><svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg>鳩特數理</div>
      ${net ? net.final() : '<div class="row"><button type="button" data-do="home">回開始畫面</button><button type="button" class="pri" data-do="start">再打一場</button></div>'}`, true);
    snd(place === 1 ? 'win' : 'over'); if (!demo && !net) { write(SAVE, null); offer(); }
  }
  /* ───────── 排行榜：只有單機的正式對局（測試模式與教學的 demo 不列入）；資料層在 riichi_rank.js ───────── */
  let entry = null;                     /* 這一場的登榜資料：{G, b 分榜, s 最終點數, id 紀錄代號, done} */
  /** 開始畫面最底下的牌匾：依目前選的對手，顯示那個難度榜的本季榜首 */
  function plaque() {
    const el = $('#modal .plaque'); if (!el) return;
    const b = RANK.boardOf(pref.levels), put = (t, name = '') => { el.innerHTML = `<span>🏆 ${RANK.boardName(b)}</span><span class="who">${t}${name ? `<b>${esc(name)}</b>` : ''}</span><i>›</i>`; el.setAttribute('aria-label', `${RANK.boardName(b)}，${t}${name}，打開排行榜`); };
    el.dataset.b = b; put('排行榜');
    RANK.top(b).then((l) => { if (el.isConnected && el.dataset.b === b) put(l.length ? '本季榜首 ' : '還沒有人上榜，搶第一吧', l.length ? l[0].n : ''); }).catch(() => { /* 連不上：牌匾照樣可以點 */ });
  }
  function rankTable(list, hi) {
    if (!list.length) return '<p>本季這個分榜還沒有人上榜，搶第一吧！</p>';
    return `<table class="res top10"><thead><tr><th>名次</th><th>玩家</th><th>最終點數</th></tr></thead><tbody>${list.map((x, i) => `<tr class="${x.id === hi ? 'me' : ''}"><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td class="rk-nm">${esc(x.n)}</td><td>${num(x.s)}</td></tr>`).join('')}</tbody></table>`;
  }
  function showRank(b = RANK.boardOf(pref.levels)) {
    const sheet = modal(`<div class="lb"><h2>🏆 戰功彪炳</h2><p>單機模式打完整場的最終點數，每個分榜取前十名。依「三位對手中最弱的難度」分榜，一局、東風戰、半莊一起排，每季換新榜。</p>
      <div class="seg">${RANK.BOARDS.map((x) => `<button type="button" data-do="rank:${x}" aria-pressed="${x === b}">${RANK.boardName(x)}</button>`).join('')}</div>
      <div id="rkRank"><p>讀取中…</p></div></div>
      <div class="row stick"><button type="button" class="pri" data-do="home">回開始畫面</button></div>`, true), el = sheet.querySelector('#rkRank');
    RANK.top(b).then((l) => { if (!el.isConnected) return; el.innerHTML = rankTable(l); window.JutorSeason.decorate(el, 'riichi', b); }).catch((e) => { el.innerHTML = `<p>${RANK.errText(e)}</p>`; });
  }
  /** 結算：進得了該分榜前十名就可以填名字登榜；同一場只能登一次 */
  function offer() {
    if (!entry || entry.G !== G) entry = { G, b: RANK.boardOf(levels), s: G.final.scores[ME], id: RANK.newId(), done: false };
    const my = entry, el = $('#rkBox'), head = `<h3>排行榜・${RANK.boardName(my.b)}</h3>`; if (!el || !my.b) return;
    if (!RANK.isScore(my.s)) { el.innerHTML = head + '<p>最終點數大於 0 才能登榜，下一場再來。</p>'; return; }
    el.innerHTML = head + '<p>讀取中…</p>';
    RANK.top(my.b, true).then((l) => {
      if (!el.isConnected) return;
      if (my.done) { el.innerHTML = head + rankTable(l, my.id); return; }
      el.innerHTML = head + (RANK.fits(l, my.s) ? `<p>${num(my.s)} 點可以排第 ${l.filter((x) => x.s >= my.s).length + 1} 名！填名字登上排行榜，名字會公開顯示，用暱稱就好。</p>
        <div class="row rkf"><input id="rkName" maxlength="${RANK.NAME_MAX}" autocomplete="nickname" aria-label="登榜的名字" placeholder="輸入你的名字" value="${esc(RANK.myName())}"><button type="button" class="pri" data-do="rksend">登上排行榜</button></div><p class="rke" role="status"></p>`
        : `<p>再多 ${num(l[l.length - 1].s - my.s + 100)} 點就能進前十。</p>`) + rankTable(l);
    }).catch((e) => { el.innerHTML = head + `<p>${RANK.errText(e)}</p>`; });
  }
  async function sendRank() {
    const my = entry, el = $('#rkBox'), inp = $('#rkName'), btn = $('[data-do="rksend"]'); if (!my || my.done || !inp || btn.disabled) return;
    const say = (t) => { el.querySelector('.rke').textContent = t; }, n = RANK.cleanName(inp.value);
    if (!n) { inp.focus(); return say('請輸入名字。'); }
    if (RANK.badName(n)) { inp.focus(); return say('名字含有不適當的字詞，請換一個。'); }
    RANK.keepName(n); inp.disabled = btn.disabled = true; btn.textContent = '送出中…'; say('');
    try { await RANK.submit(my.b, { n, s: my.s }, my.id); my.done = true; } catch (_) {
      inp.disabled = btn.disabled = false; btn.textContent = '再送一次'; return say('排行榜暫時連不上，這場還沒登榜，請再送一次。');
    }
    const ok = `<h3>排行榜・${RANK.boardName(my.b)}</h3><p>已登上排行榜！</p>`; if (el.isConnected) el.innerHTML = ok; snd('stamp', { big: true });
    RANK.top(my.b, true).then((l) => { if (el.isConnected) el.innerHTML = ok + rankTable(l, my.id); }).catch(() => { /* 已經寫進去了，名次之後再看 */ });
  }
  /* ───────── 說明：役種、點數表、規則 ───────── */
  let info = null;
  const KANA = Object.fromEntries(Object.values(C.YAKU).map(([id, name]) => [name, (VO.YAKU[id] || [])[1]]));
  const SAY = (n) => (n === '役牌' ? 'ヤクハイ' : KANA[n] || '');
  /** back：關掉說明後回哪裡（close 牌桌、home 開始畫面、result 結算） */
  function showInfo(tab, back, opt = {}) {
    info = { tab, back, dealer: false, at: null, ...opt };
    const body = tab === 'yaku' ? INFO.yakuHTML(SAY) : tab === 'pts' ? INFO.pointsHTML(info.dealer, info.at) : INFO.rulesHTML();
    const el = modal(`<h2>${{ yaku: '役種', pts: '點數表', rules: '規則' }[tab]}</h2><div class="seg">${[['yaku', '役種'], ['pts', '點數表'], ['rules', '規則']].map(([k, n]) => `<button type="button" data-do="info:${k}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div>${body}
      <div class="row stick"><button type="button" class="pri" data-do="${back}">知道了</button></div>`, back !== 'close'), on = info.at && el.querySelector('.on');
    if (on) on.scrollIntoView({ block: 'center' }); return el;
  }
  /** 換標出來的格子時，視窗停在原來的捲動位置 */
  function repoint(opt) { const y = $('#modal .sheet').scrollTop; showInfo('pts', info.back, { ...info, tab: 'pts', ...opt }).scrollTop = y; }

  /* ───────── 按了才載入的部分 ───────── */
  /* 測試模式只給 GM，在哪個網址都一樣。GM 的認法和特鳩模式相同（rummikub_tejiu_gate.js：隱藏同步的同步碼有在資料庫登記）。
     一般玩家看不到按鈕，網址加 ?test=1、?demo=1 也沒有作用；GM 加了就直接打開。 */
  const GATE = window.RummikubTejiuGate, LAB = '<button type="button" class="lab" data-do="demo">🧪 測試模式<small>GM 限定</small></button>', NET = '<button type="button" class="lab net" data-do="online">👥 線上對戰<small>GM 限定</small></button>';
  let ask = /[?&](test|demo)\b/.test(location.search);
  /** 認出 GM（要等資料庫回應）就補上按鈕；不再是 GM 就收掉，正在用測試模式的話回開始畫面 */
  function gmUI() {
    const top = $('#modal .row.top'), b = top && top.querySelector('.lab');
    if (!GATE.gm) { if (b) top.querySelectorAll('.lab').forEach((x) => x.remove()); if ((demo && !guide) || $('#modal .lab2')) showHome(); return; }
    if (top && !b) top.insertAdjacentHTML('beforeend', NET + LAB);
    if (top && ask) { ask = false; doModal('demo'); }
  }
  const add = (f) => new Promise((ok, no) => { const x = document.createElement('script'); x.src = f; x.onload = ok; x.onerror = () => { x.remove(); no(new Error(f)); }; document.body.appendChild(x); });
  async function lazy(name, file, arg) {
    try { if (!window.RiichiStage) await add('riichi_stage.js'); if (!window[name]) await add(file); } catch (_) { return toast('沒有載入成功，請確認網路後再按一次。'); }
    window[name].act(arg);
  }

  /** 線上對戰：房間邏輯、連線層、畫面三個檔案，按了才載入；單機完全不會用到 */
  async function online(arg) {
    try { for (const [k, f] of [['RiichiRoom', 'riichi_room.js'], ['RiichiNet', 'riichi_net.js'], ['RiichiOnline', 'riichi_online.js']]) if (!window[k]) await add(f); } catch (_) { return toast('沒有載入成功，請確認網路後再按一次。'); }
    window.RiichiOnline.act(arg);
  }

  /* ───────── 操作 ───────── */
  function sndIcon() { document.querySelectorAll('#bSnd,.hsnd').forEach((b) => { b.textContent = pref.muted ? '🔇' : '🔊'; b.setAttribute('aria-pressed', String(!pref.muted)); }); }
  function setMuted(m) { pref.muted = m; savePref(); A.mute(m); V.mute(m); sndIcon(); if (!m) snd('tap'); }
  function doAct(a) {
    if (a === 'snd') return setMuted(!pref.muted);
    if (a === 'rules') return showInfo('yaku', 'close');
    if (a === 'ok') { if (guide) { $('#toast').hidden = true; guide.ok(G); if (G) pump(); } return; }
    if (a === 'menu') return showMenu();
    if (a === 'furiten') return showFuriten();
    if (a === 'nocall') { pref.nocall = !pref.nocall; savePref(); if (G && G.phase === 'call') pump(); else render(); return; }
    if (!G) return;
    const o = C.optionsOf(G, ME); if (!o) return;
    if (a === 'ron' || a === 'pass' || a === 'tsumo') return human({ t: a });
    if (a === 'cut') return human({ t: 'discard', p: o.discard[0] });
    if (a === 'riichi') { const why = guide && !riichiMode && guide.gate(G, { t: 'riichi' }); if (why) { snd('error'); return toast(why, 3600); } riichiMode = !riichiMode; sel = -1; return render(); }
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
      if (k.startsWith('lv')) pref.levels[+k[2]] = val; else if (VOLS.some((x) => x[0] === val) && (k === 'bgm' || k === 'sfx' || k === 'voice')) { pref[k] = +val; if (k === 'voice') V.volume(+val); else A.volume(k, +val); if (+val && pref.muted) setMuted(false); if (k === 'sfx') snd('discard', { me: true }); if (k === 'voice') V.call('riichi'); } else if (k === 'peek') pref[k] = val === '1'; else if (k === 'song') { pref.song = val; A.song(val); } else pref[k] = val;
      savePref(); document.querySelectorAll(`[data-do^="set:${k}:"]`).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.do === d)));
      if (k.startsWith('lv')) plaque(); if (G && k === 'rows') render(); return;
    }
    if (d === 'start') { return start(); }
    if (d === 'resume') { const s = load(); if (!s) return showHome(); G = s.G; levels = s.levels; demo = guide = null; enter(); return pump(); }
    if (d === 'snd') return setMuted(!pref.muted);
    if (d === 'demo' || d.startsWith('demo:')) return GATE.gm && lazy('RiichiDemo', 'riichi_demo.js', d.slice(5));
    if (d === 'online') return GATE.gm && online('');
    if (d === 'tut' || d.startsWith('tut:')) return lazy('RiichiTutorial', 'riichi_tutorial.js', d.slice(4));
    if (d === 'gd' || d.startsWith('gd:')) return lazy('RiichiGuided', 'riichi_guided.js', d.slice(3));
    if (d.startsWith('info:')) return showInfo(d.slice(5), info.back);
    if (d.startsWith('ptd:')) return repoint({ dealer: d[4] === '1' });
    if (d.startsWith('pt:')) { const [, x, han, fu] = d.split(':').map(Number); return repoint({ dealer: !!x, at: { han, fu, limit: INFO.cell(han, fu, !!x).limit } }); }
    if (d.startsWith('pts:')) { const w = G.result.winners[+d.slice(4)]; return showInfo('pts', 'result', { dealer: w.seat === G.dealer, at: { han: w.han, fu: w.fu, limit: w.limit, yakuman: w.yakuman } }); }
    if (d === 'result') return showResult(true);
    if (net && d === 'next') return net.send({ t: 'next' });
    if (d === 'home') { save(); return showHome(); }
    if (d === 'rules') return showInfo('yaku', 'home');
    if (d === 'rank') return showRank();
    if (d.startsWith('rank:')) return showRank(d.slice(5));
    if (d === 'rksend') return sendRank();
    if (d === 'close') { closeModal(); return; }
    if (d === 'final') return showFinal();
    if (d === 'next') { const r = C.apply(G, { t: 'next' }); if (r.ok) { G = r.s; if (guide && guide.turned) guide.turned(G); hushAll(); clearSel(); shown = false; newest = null; bubs = []; closeModal(); snd('deal'); pump(); } }
  }
  document.addEventListener('click', (e) => {
    const m = e.target.closest('[data-do]'); if (m) return doModal(m.dataset.do);
    if (e.target.closest('.sheet') && document.querySelector('#modal .ln:not(.on)')) { hushAll(); return announce(true); }
    if (e.target.id === 'modal') { if (!e.target.dataset.lock) closeModal(); return; }
    const a = e.target.closest('[data-act]'); if (a) return doAct(a.dataset.act);
    const t = e.target.closest('#hand button'); if (!t || !G) return;
    const i = +t.dataset.i, v = view(), x = handList(v)[i]; if (!x || peek) return;
    if (guide && guide.tap && guide.tap(G, x.p)) return pump();
    const turn = v.options && v.options.kind === 'turn';
    if (turn && sel === i && x.ok) return human({ t: 'discard', p: x.key, ...(riichiMode ? { riichi: true } : {}) });
    if (turn && !x.ok) { snd('error'); toast(v.riichi[ME] ? '立直後只能打剛摸的牌。' : riichiMode ? '打這張不會聽牌，不能用來立直。' : '剛鳴牌，不能馬上打出同一張或同組另一端的牌（食替）。', 2200); return; }
    sel = sel === i ? -1 : i; snd('tap'); render();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'rkName' && !e.isComposing) { e.preventDefault(); return sendRank(); } if (e.key === 'Escape' && !$('#modal').hidden && !$('#modal').dataset.lock) closeModal(); });
  sndIcon();

  window.JutorRiichi = { get G() { return G; }, set G(g) { G = g; enter(); pump(); }, get levels() { return levels; }, get thinking() { return thinking; }, get worker() { return !!worker; }, pref, audio: A, play(a) { stop(); if (commit(a)) pump(); },
    /** 測試模式與教學用：擺出局面 g；這種牌局不會蓋掉自己的存檔。hooks 見 riichi_tutorial.js；intro＝下一個役滿一定先說開頭台詞 */
    demo(g, hooks = null, intro = false) { levels = ['easy', 'easy', 'easy']; demo = {}; guide = hooks; G = g; enter(); sure = intro; pump(); },
    /** 線上對戰用：hooks 是 riichi_online.js 的接口；fresh＝剛開局，播開場 */
    online(g, hooks, fresh) { net = hooks; G = g; if (fresh) begin(); else { demo = guide = null; const e = g.phase === 'end' || g.phase === 'over'; enter(); if (e) netSync(g); else pump(); } }, sync: netSync, refresh() { if (G && net) render(); },
    pause: stop, modal, home: showHome, toast, voice: V, tile, name: tname, mini, hog, info: showInfo };
  fit(); showHome(); GATE.on(gmUI); gmUI(); if (read('mj_room')) online('resume');   /* 上次在線上房間裡關掉網頁：回到原來的位子 */
})();
