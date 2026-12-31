/* 鳩特立直麻將線上對戰：大廳、房間、線上牌桌的接線。按了「線上對戰」才載入，單機不會用到。
   房間規則在 riichi_room.js（純函式）、連線在 riichi_net.js；牌桌、動畫、語音全部沿用單機的 riichi_ui.js（JutorRiichi.online／sync），直屏與橫屏各用原本的版面。
   - 每台裝置只把「自己該看到的牌局」交給畫面（RiichiRoom.frame），看不到別人的手牌，也看不出誰在考慮鳴牌。
   - 每次打牌後畫面固定停 0.65 秒才輪到下一家，中間不管有沒有人能鳴牌，看起來都一樣。
   - 自己打牌先動畫面，再送出；被拒絕就換回最新的牌局。
   - 線上對戰不登排行榜。只有 GM 看得到入口。 */
(function () {
  'use strict';
  const R = window.RiichiRoom, C = window.RiichiCore, AI = window.RiichiAI, UI = window.JutorRiichi, RANK = window.JutorRiichiRank, $ = (q) => document.querySelector(q);
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } }, write = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_) { /* 無痕模式：重新整理就認不回座位 */ } };
  const SDK = 'https://www.gstatic.com/firebasejs/10.7.1/', DB = 'https://element-uno-default-rtdb.firebaseio.com';   /* 和站上其他線上遊戲同一個資料庫與公開設定 */
  const LOBBY_IDLE = 300000, ROOM_IDLE = 600000, REL = ['', '下家', '對家', '上家'];
  const LEN = { one: '一局', east: '東風戰', south: '半莊' }, LV = { easy: '幼年', mid: '青年', hard: '成年' }, TM = { slow: '慢', std: '標準', fast: '快' };
  const NOTE = `<p class="mj-note" role="note">🔓 ${R.NOTICE}<small>牌局存在共用資料庫，懂程式的人看得到所有人的牌。沒有排行榜，輕鬆玩就好。</small></p>`;
  let uid = read('mj_uid'); if (!R.isUid(uid)) { const a = new Uint32Array(3); crypto.getRandomValues(a); uid = 'u' + [...a].map((x) => x.toString(36)).join('').slice(0, 16).padEnd(8, '0'); write('mj_uid', uid); }
  let name = R.cleanName(read('mj_name') || RANK.myName()), net = null, loading = null;
  /* screen：'' 沒開｜name｜lobby｜room｜table｜sleep。fed＝已經排給畫面的牌局、ahead＝自己先動了、還沒確認的版本、queue＝等著播的畫面、hold＝在這之前不能換下一家 */
  const S = { screen: '', rid: null, room: undefined, rooms: null, pres: {}, err: null, gid: 0, fed: null, ahead: 0, queue: [], timer: 0, hold: 0, seats: [], me: 0, touch: Date.now(), tick: 0, duty: null, backing: 0, tried: 0, voted: 0, resume: false, busy: false, cleaned: {} };

  /* ───────── 連線元件：第一次用到才下載 ───────── */
  function boot() {
    if (loading) return loading;
    const emu = /^(localhost|127\.0\.0\.1):(\d{2,5})$/.exec(new URLSearchParams(location.search).get('rk_emu') || '');       /* 本機模擬器（開發測試） */
    const css = new Promise((ok) => { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'riichi_online.css'; l.onload = l.onerror = ok; document.head.appendChild(l); });
    loading = Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-database.js'), css]).then(([app, fb]) => {
      const db = fb.getDatabase(app.initializeApp({ apiKey: 'AIzaSyA7TJh1sfGLUVGQgFhdvFLd9Xm5_l447Ug', authDomain: 'element-uno.firebaseapp.com', databaseURL: DB, projectId: 'element-uno', appId: '1:665324599764:web:d151cd9014e600fcd53e41' }, 'riichi-online'));
      if (emu) fb.connectDatabaseEmulator(db, emu[1], +emu[2]); net = window.RiichiNet(fb, db); fb.goOffline(db);
    }).catch((e) => { loading = null; throw e; });
    return loading;
  }
  function open() { if (S.tick) return; net.open((on) => { if (on) S.backing = 0; status(); }); S.touch = S.tried = Date.now(); S.tick = setInterval(tick, 200); }
  function close() { clearInterval(S.tick); S.tick = 0; clearQueue(); if (net) net.close(); Object.assign(S, { rid: null, room: undefined, rooms: null, gid: 0, fed: null, ahead: 0, duty: null }); }

  /* ───────── 視窗 ───────── */
  let drawn = '';
  /** 同一個畫面只換內容，不會閃、也不會捲回最上面 */
  function sheet(kind, html) {
    S.screen = kind; const el = $('#modal .sheet'); if (el && el.dataset.mj === kind && !$('#modal').hidden) { if (drawn !== html) { drawn = html; const y = el.scrollTop; el.innerHTML = html; el.scrollTop = y; } return el; }
    drawn = html; const n = UI.modal(html, true); n.dataset.mj = kind; return n;
  }
  const btn = (act, text, cls = '', off = false) => `<button type="button" class="${cls}" data-mj="${act}" ${off ? 'disabled' : ''}>${text}</button>`;
  const say = (t) => { if (S.screen === 'table') UI.toast(t, 3200); else { S.err = t; draw(); } };
  const draw = () => { if (S.screen === 'lobby') lobby(); else if (S.screen === 'room') room(); };
  const err = () => `<p class="mj-err" role="alert">${esc(S.err || '')}</p>`;
  function home() { close(); write('mj_room', null); S.screen = ''; UI.home(); }

  /** 入口。arg＝'resume'：上次在房間裡關掉網頁，回到原來的位子；已經不在房裡就留在開始畫面 */
  async function act(arg) {
    S.resume = arg === 'resume'; S.err = null; S.touch = Date.now();
    sheet('load', `<h2 class="q">線上對戰</h2><p>${S.resume ? '正在回到你的房間…' : '正在連線…'}</p><div class="row">${btn('home', '回開始畫面')}</div>`);
    try { await boot(); } catch (_) { if (S.screen === 'load') sheet('load', `<h2 class="q">線上對戰</h2><p>連線元件沒有載入成功，請確認網路後再試一次。</p><div class="row">${btn('home', '回開始畫面')}${btn('retry', '再試一次', 'pri')}</div>`); return; }
    if (S.screen !== 'load') return; open(); if (S.resume || name) toLobby(); else naming();
  }
  function naming() {
    sheet('name', `<h2 class="q">線上對戰</h2><p>取個名字，同房的人會看到，用暱稱就好。</p><div class="row rkf"><input id="mjName" maxlength="16" autocomplete="nickname" aria-label="你的名字" placeholder="最多 ${R.T.nameMax} 個字" value="${esc(name)}">${btn('named', '確定', 'pri')}</div>${err()}<div class="row">${btn('home', '回開始畫面')}</div>`).querySelector('input').focus();
  }
  function named() {
    const n = R.cleanName($('#mjName').value), bad = !n ? '請先輸入名字。' : RANK.badName(n) ? '名字含有不適當的字詞，請換一個。' : ''; if (bad) { $('.mj-err').textContent = bad; return $('#mjName').focus(); }
    name = n; write('mj_name', n); S.err = null; toLobby();
  }

  /* ───────── 大廳 ───────── */
  function toLobby() {
    S.rid = null; S.room = undefined; S.rooms = null; S.gid = 0; S.duty = null; if (!S.resume) lobby();
    net.watchLobby((rooms, pres, bad) => {
      S.rooms = rooms || {}; S.pres = pres; if (bad) S.err = bad.msg;
      const mine = Object.values(S.rooms).find((x) => x && x.mem[uid] && !x.mem[uid].out && x.ver === R.VER);
      if (S.resume) { S.resume = false; if (!mine) return home(); }
      if (mine) return enter(mine.id, mine.mem[uid].n);                  /* 已經在某一間：直接回去 */
      if (S.screen === 'load') S.screen = 'lobby'; if (S.screen === 'lobby') { lobby(); tidy(); }
    });
  }
  const isOff = (pres, u) => !!pres && !!pres[u] && pres[u].on === false;
  const cfgText = (c) => `${LEN[c.len]}・思考${TM[c.tm]}・${c.fill ? '電腦' + LV[c.lv] : '不補電腦'}`;
  function lobby() {
    const card = ({ id, name: rn }) => {
      const x = S.rooms && S.rooms[id], pres = S.pres[id] || {}; if (!S.rooms) return `<div class="mj-card"><h3>${rn}</h3><p>讀取中…</p></div>`;
      const list = x ? R.members(x).filter((u) => !x.mem[u].out) : [], mine = !!x && !!x.mem[uid], old = !!x && x.ver !== R.VER, full = !!x && x.st === 'wait' && list.length >= 4;
      const st = !x ? '空房' : old ? '版本不同' : x.st === 'play' ? `對局中・${x.rnd || ''}` : x.st === 'over' ? '結算中' : full ? '已滿' : '等待中';
      const can = !old && (!x || mine || (x.st === 'wait' && !full)), t = !x ? '開房' : mine ? '回到對局' : x.st !== 'wait' ? '對局中' : full ? '已滿' : '加入';
      return `<div class="mj-card ${x ? x.st : 'none'}" data-room="${id}"><h3>${rn}<span>${st}${x ? `・真人 ${list.length}／4` : ''}</span></h3><p class="who">${x ? list.map((u) => `<span class="${isOff(pres, u) ? 'off' : ''}">${esc(x.mem[u].n)}${u === x.host ? '<i>房主</i>' : ''}${isOff(pres, u) ? '<i>斷線</i>' : ''}</span>`).join('') : '還沒有人，進去就是房主。'}</p>${x && !old ? `<p>${cfgText(x.cfg)}</p>` : ''}${old ? '<p>請重新整理網頁。</p>' : ''}${btn('join:' + id, t, can ? 'pri' : '', !can || S.busy)}</div>`;
    };
    sheet('lobby', `<h2 class="q">線上對戰</h2>${NOTE}<p>你的名字：<b>${esc(name)}</b>　${btn('rename', '修改', 'tiny')}</p>${err()}<div class="mj-cards">${R.ROOMS.map(card).join('')}</div><p>每間最多 4 位真人，至少 2 位才能開打，空位由電腦補滿。</p><div class="row stick">${btn('home', '回開始畫面')}</div>`);
  }
  /** 沒有伺服器會主動清房間：看大廳的裝置順便清掉沒人的 */
  function tidy() {
    if (!net.conn) return;
    for (const { id } of R.ROOMS) { const x = S.rooms[id]; if (!x || Date.now() - (S.cleaned[id] || 0) < 20000) continue; const p = S.pres[id] || {}, l = R.members(x).filter((u) => !x.mem[u].out); if (x.st !== 'play' || l.every((u) => R.offMs(p, u, net.now()) >= 0 || !p[u])) { S.cleaned[id] = Date.now(); net.clean(id, p); } }
  }
  async function busy(f) { if (S.busy) return; S.busy = true; S.err = null; draw(); try { return await f(); } finally { S.busy = false; draw(); } }
  const join = (rid) => busy(async () => { const r = await net.join(rid, uid, name); if (r.ok) enter(rid); else say(r.msg); });
  function enter(rid) {
    S.rid = rid; S.room = undefined; S.err = null; S.gid = 0; S.fed = null; S.ahead = 0; S.backing = 0; write('mj_room', rid); net.enter(rid, uid); S.duty = window.RiichiDuty(net, rid, uid, { decide });
    net.watchRoom(rid, onRoom, (p) => { S.pres = p; status(); });
  }

  /* ───────── 房間（等待中） ───────── */
  const OPT = [['len', '場長', LEN], ['fill', '空位補電腦', { true: '開', false: '關' }], ['lv', '電腦難度', LV], ['tm', '思考時間', { slow: '慢<small>15 秒＋30</small>', std: '標準<small>8 秒＋20</small>', fast: '快<small>5 秒＋10</small>' }], ['aka', '赤寶牌', { true: '有', false: '無' }], ['kuitan', '食斷（鳴牌後的斷么九）', { true: '有', false: '無' }], ['bust', '飛（低於 0 點就結束）', { true: '有', false: '無' }], ['multi', '一炮多響', { true: '有', false: '無' }]];
  function room() {
    const x = S.room; if (!x) return; const host = x.host === uid, list = R.members(x), me = x.mem[uid], now = net.now(), why = R.cannotStart(x, now, S.pres);
    const seat = (i) => { const u = list[i]; if (!u) return `<li class="${x.cfg.fill ? 'pc' : 'none'}"><b>${x.cfg.fill ? '🦔 電腦（' + LV[x.cfg.lv] + '）' : '空位'}</b><span>${x.cfg.fill ? '沒有真人就由電腦補' : '等真人加入'}</span></li>`; const m = x.mem[u], off = isOff(S.pres, u); return `<li class="${m.rd ? 'rd' : ''} ${off ? 'off' : ''}"><b>${esc(m.n)}${u === uid ? '（你）' : ''}</b><span>${u === x.host ? '房主・' : ''}${off ? '斷線' : m.rd ? '準備好了' : '還沒準備'}</span>${host && u !== uid ? btn('kick:' + u, '移出', 'tiny') : ''}</li>`; };
    const cfg = host ? OPT.map(([k, t, o]) => `<div class="mj-opt"><h3>${t}</h3><div class="seg">${Object.entries(o).map(([v, n]) => `<button type="button" data-mj="cfg:${k}:${v}" aria-pressed="${String(x.cfg[k]) === v}">${n}</button>`).join('')}</div></div>`).join('') : `<dl class="mj-cfg">${OPT.map(([k, t, o]) => `<dt>${t}</dt><dd>${o[x.cfg[k]].replace(/<small>/, '（').replace(/<\/small>/, '）')}</dd>`).join('')}</dl>`;
    sheet('room', `<h2 class="q">${R.roomName(x.id)}</h2>${NOTE}<ul class="mj-seats">${[0, 1, 2, 3].map(seat).join('')}</ul>${err()}${host ? cfg : `<h3>房主的設定</h3>${cfg}`}
      <div class="row stick">${btn('leave', '離開房間')}${btn('ready', me.rd ? '取消準備' : '準備', me.rd ? '' : 'pri')}${host ? btn('start', '開始', why ? '' : 'pri', !!why) : ''}<p class="mj-why">${host ? (why ? R.ERR[why] : '可以開始了。') : me.rd ? '等房主開始。' : '準備好就按「準備」。'}</p></div>`);
  }
  function onRoom(x, bad) {
    if (bad) { S.room = null; S.err = bad.msg; if (S.screen !== 'table') toLobby(); return; }
    const was = S.room; S.room = x;
    if (!x || !R.inRoom(x, uid) || x.ver !== R.VER) {
      if (!x && was === undefined) return;                               /* 剛進房，資料還沒到 */
      const seen = S.screen === 'table' && UI.G.phase === 'over'; S.err = x && x.ver !== R.VER ? R.ERR.VERSION : x ? '你已經離開這間房。' : '這間房已經收掉了。'; write('mj_room', null); net.exit(true); net.unwatch(); S.duty = null; if (!seen) { S.gid = 0; UI.home(); toLobby(); } return;
    }
    if (x.st === 'wait') { if (S.screen === 'table' && UI.G.phase === 'over') return; clearQueue(); S.fed = null; S.gid = 0; if (S.screen === 'table') UI.home(); return room(); }   /* 別人先回房間了：我的總成績照樣留著看 */
    table(x);
  }

  /* ───────── 牌桌 ───────── */
  const rel = (s) => (s - S.me + 4) % 4, auto = (x) => x.seats[S.me].ctl === 'b', frame = (g, x = S.room) => R.frame(g, S.me, x.st === 'play' && auto(x));
  function table(x) {
    S.seats = x.seats; const g = x.g;
    if (S.gid !== x.gid) {                                               /* 新的一場，或剛回到這一場 */
      clearQueue(); S.gid = x.gid; S.me = R.seatOf(x, uid); S.ahead = 0; S.voted = 0; S.fed = { g, f: frame(g, x) }; S.screen = 'table'; drawn = ''; const fresh = x.last.a.t === 'start' && net.now() - x.gid < 5000; UI.online(S.fed.f, hooks, fresh); return status();
    }
    feed(x);
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /** 收到新的牌局：算出要播什麼，排進隊伍 */
  function feed(x) {
    const g = x.g, L = x.last; if (S.ahead && g.v < S.ahead) return status(); if (g.v < S.fed.g.v && !S.reset) return status(); const f = frame(g, x);
    if (S.reset || (g.v !== S.fed.g.v && L.from !== S.fed.g.v)) { S.reset = false; clearQueue(); S.hold = 0; push(f, null, 0); }     /* 漏掉幾步，或自己先動的被拒絕：直接換成最新的 */
    else if (g.v === S.fed.g.v) { if (!same(f, S.fed.f)) push(f, { t: 'none', seat: 0 }, S.hold); }
    else step(g, L, f);
    S.fed = { g, f }; if (g.v >= S.ahead) S.ahead = 0; status();
  }
  function step(g, L, f) {
    const a = { ...L.a, seat: rel(L.a.seat || 0) }, prev = S.fed.g, said = a.t === 'discard' || (a.t === 'kan' && g.last && g.last.kind === 'kakan' && !same(g.last, prev.last));
    if (R.passed(g, L.a)) { const u = R.unsettle(g, { seat: S.me, temp: prev.tempFuriten[S.me], rii: prev.riichiFuriten[S.me] }), t = push(frame(u), a, 0); S.hold = t + R.T.hold; push(f, { t: 'pass', seat: a.seat }, S.hold); }
    else if (said) S.hold = push(f, a, 0) + R.T.hold; else push(f, a, S.hold);
  }
  function push(f, a, at) {
    const last = S.queue[S.queue.length - 1], t = Math.max(Date.now(), at, last ? last.t : 0); S.queue.push({ f, a, t });
    if (S.queue.length > 6) { S.queue = [{ f, a: null, t: Date.now() }]; S.hold = 0; }      /* 落後太多（例如剛切回這個分頁）：不補播 */
    play(); return t;
  }
  function play() { clearTimeout(S.timer); while (S.queue.length && S.queue[0].t <= Date.now() + 5) { const { f, a } = S.queue.shift(); if (S.voted && f.v !== S.voted) S.voted = 0; UI.sync(f, a); } if (S.queue.length) S.timer = setTimeout(play, S.queue[0].t - Date.now()); }
  function clearQueue() { clearTimeout(S.timer); S.queue = []; }

  /** 自己的動作 */
  async function send(a) {
    const x = S.room, g = S.fed.g, v = UI.G.v; if (!x || x.st !== 'play') return; if (v !== g.v || S.ahead) return UI.toast(R.ERR.STALE, 1800); if (!net.conn) return UI.toast('重新連線中，等一下再按。', 1800);
    if (a.t === 'next') { if (S.voted === v) return; S.voted = v; status(); }
    else {
      const r = C.apply(g, { ...a, seat: S.me }); if (!r.ok) return UI.toast('這個動作現在不能做。', 1800); const L = { from: v, v: r.s.v, a: { ...a, seat: S.me } };
      if (g.phase === 'call') { UI.sync(R.frame(g, S.me, true), { t: 'none', seat: 0 }); S.fed = { g, f: R.frame(g, S.me, true) }; S.sent = v; }      /* 回應別家：等全部的人決定，先收起按鈕 */
      else { const f = frame(r.s); S.ahead = r.s.v; step(r.s, L, f); S.fed = { g: r.s, f }; }
    }
    const r = await net.act(S.rid, uid, { v, ...a }, window.riichiSeed()); if (r.ok) return; if (a.t === 'next') { S.voted = 0; return status(); }
    S.ahead = 0; if (S.room && S.room.st !== 'wait' && S.screen === 'table') { S.reset = true; feed(S.room); if (r.msg) UI.toast(r.msg, 2200); }
  }

  /* 電腦座位怎麼打：成年在 Web Worker 裡算，太久或出錯就用青年 */
  let worker = null, jobs = {}, job = 0;
  function decide(v, lv) {
    const now = (l) => { try { return AI.decide(v, l); } catch (_) { return null; } }; if (!AI.isPro(lv) || worker === false) return now(lv);
    try { if (!worker) { worker = new Worker('riichi_worker.js'); worker.onmessage = (e) => { const j = jobs[e.data.id]; if (j) j(e.data.a); }; worker.onerror = () => { worker = false; Object.values(jobs).forEach((j) => j(null)); }; } } catch (_) { worker = false; return now('mid'); }
    return new Promise((ok) => { const id = ++job, t = setTimeout(() => jobs[id] && jobs[id](null), 2000); jobs[id] = (a) => { clearTimeout(t); delete jobs[id]; ok(a || now('mid')); }; worker.postMessage({ id, v, level: lv }); });
  }

  /** 給 riichi_ui.js 用的接口；seat 都是轉好的座位（0＝自己） */
  const at = (s) => S.seats[(s + S.me) % 4];
  const hooks = {
    send, name: (s) => (at(s).k === 'b' ? `電腦${['小廖', '小鳩', '小特'][at(s).ico] || ''}` : at(s).n), face: (s) => (at(s).k === 'h' ? [...at(s).n][0] : ''),
    tag: (s) => { const x = at(s), t = x.k === 'b' ? '' : x.ctl === 'b' ? '代打' : s && isOff(S.pres, x.uid) ? '斷線' : ''; return t ? `<i class="mj-tag">${t}</i>` : ''; },
    auto: () => (S.room && S.room.st === 'play' && auto(S.room) ? btn('back', '我回來了', 'win') : ''),
    hint(v, h) {
      if (v.phase === 'end' || v.phase === 'over') return h; const o = v.options, tm = '<b class="mj-tm" data-tm></b>', mine = o && (o.kind === 'call' || v.turn === 0);
      if (S.room && S.room.st === 'play' && auto(S.room)) return '電腦正在替你打牌，按「我回來了」拿回座位'; if (!net.conn) return '<span class="bad">重新連線中…</span>';
      return tm + (mine || v.waits.length ? h : UI.G.phase === 'call' ? '等待其他玩家' : h);
    },
    menu: () => `${NOTE}<div class="row">${btn('quit', '離開牌桌')}<button type="button" class="pri" data-do="close">繼續打牌</button></div><p>開著選單時牌局照常進行。</p>`,
    result() { const b = $('#modal [data-do=next]'); if (b) { b.dataset.t = b.textContent; b.innerHTML = `<span></span><small data-tm></small>`; } status(true); },
    final: () => `<p>線上對戰不列入排行榜。</p><div class="row">${btn('lobby', '離開房間')}${btn('again', '回到房間', 'pri')}</div>`,
  };

  /* ───────── 狀態、倒數、自動工作 ───────── */
  let mark = '';
  /** 名牌、提示、結算按鈕的狀態有變才重畫 */
  function status(force) {
    if (S.screen === 'room') return room(); if (S.screen !== 'table' || !S.room || !S.room.seats) return;
    const m = JSON.stringify([net.conn, S.seats.map((s) => [s.ctl, s.uid && isOff(S.pres, s.uid)])]); if (m !== mark) { mark = m; UI.refresh(); }
    const b = $('#modal [data-do=next]'); if (b && (force || b.dataset.t)) { const l = S.seats.filter((s) => s.k === 'h' && s.ctl === 'h'), n = l.filter((s) => s.nx || (s.uid === uid && S.voted)).length, v = !!S.voted; b.disabled = v; b.firstChild.textContent = v ? `等其他人（${n}／${l.length}）` : b.dataset.t; }
    paint();
  }
  /** 倒數：先數每一步的時間，用完再數備用時間。別人在考慮鳴牌時不顯示 */
  function paint() {
    const x = S.room, list = document.querySelectorAll('[data-tm]'); if (!list.length || !x || !x.g) return; const now = net.now(), g = x.g; let t = '', hot = false;
    if (x.st === 'play' && UI.G.v === g.v) {
      const left = Math.ceil((x.dl - now) / 1000); if (g.phase === 'end') t = `${Math.max(0, Math.min(15, left))} 秒後自動開始`;
      else if (g.phase === 'call') { if (C.optionsOf(UI.G, 0)) { t = Math.max(0, left); hot = left <= 3; } }
      else if (x.seats[g.turn].ctl === 'h' && !R.forced(g)) { const s = Math.ceil((x.ts + R.TIMES[x.cfg.tm][0] - now) / 1000); t = s > 0 ? Math.min(s, R.TIMES[x.cfg.tm][0] / 1000) : `備用 ${Math.max(0, left)}`; hot = s <= 0; }
    }
    list.forEach((e) => { if (e.textContent !== String(t)) e.textContent = t; e.classList.toggle('hot', hot); });
  }
  function tick() {
    if (!net) return; const idle = Date.now() - S.touch; if (idle > (S.rid ? ROOM_IDLE : LOBBY_IDLE)) return sleep();
    if (net.conn) S.tried = Date.now(); else if (Date.now() - S.tried > 6000) { S.tried = Date.now(); net.nudge(); }
    const x = S.room; if (S.screen === 'lobby') return tidy2(); if (!x || !S.rid) return; paint(); if (!net.conn) return;
    if (x.st === 'play' && x.seats[R.seatOf(x, uid)].why === 'off') { if (Date.now() - S.backing > 3000) { S.backing = Date.now(); net.back(S.rid, uid); } return; }      /* 斷線被接管、現在連回來了：自動拿回座位 */
    if (S.duty && !S.ahead && R.inRoom(x, uid)) S.duty(x);
  }
  let tidied = 0; function tidy2() { if (S.rooms && Date.now() - tidied > 5000) { tidied = Date.now(); tidy(); } }
  /** 太久沒操作就斷線，把免費額度留給別人 */
  function sleep() { const rid = S.rid; close(); S.rid = rid; sheet('sleep', `<h2 class="q">線上對戰</h2><p>太久沒有操作，先幫你斷線了。${rid ? '對局還在的話，回來就能拿回座位。' : ''}</p><div class="row">${btn('home', '回開始畫面')}${btn('wake', '重新連上', 'pri')}</div>`); }
  async function leave(back) { const rid = S.rid; S.duty = null; net.unwatch(); clearQueue(); if (net.conn) { await net.leave(rid, uid); await net.exit(true); } write('mj_room', null); S.rid = null; S.err = null; if (back) { UI.home(); toLobby(); } }

  async function press(d) {
    const [k, a, b] = d.split(':'), after = (r) => { if (r && !r.ok && r.msg) say(r.msg); };
    if (k === 'home') return S.rid && S.screen === 'room' ? leave().then(home) : home(); if (k === 'retry' || k === 'wake') return act(''); if (k === 'rename') return naming(); if (k === 'named') return named();
    if (k === 'join') return join(a); if (k === 'leave' || k === 'lobby') return busy(() => leave(true)); if (!S.rid) return;
    if (k === 'ready') return busy(async () => after(await net.ready(S.rid, uid, !S.room.mem[uid].rd))); if (k === 'cfg') return after(await net.setCfg(S.rid, uid, { [a]: b === 'true' ? true : b === 'false' ? false : b }));
    if (k === 'kick') return after(await net.kick(S.rid, uid, a)); if (k === 'start') return busy(async () => after(await net.start(S.rid, uid, window.riichiSeed())));
    if (k === 'back') return after(await net.back(S.rid, uid));
    if (k === 'again') { S.gid = 0; S.fed = null; if (!S.room) { UI.home(); return toLobby(); } const r = await net.again(S.rid, uid); UI.home(); if (!r.ok) { S.err = r.msg; return toLobby(); } S.room = r.room; S.screen = 'room'; return room(); }
    if (k === 'quit') return UI.modal(`<h2 class="q">離開牌桌？</h2><p>離開後由電腦替你打完。想回來的話，從大廳按「回到對局」就能拿回座位。</p><div class="row">${btn('lobby', '離開')}<button type="button" class="pri" data-do="close">繼續打牌</button></div>`);
  }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-mj]'); if (b && b.tagName === 'BUTTON') press(b.dataset.mj); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'mjName' && !e.isComposing) { e.preventDefault(); named(); } });
  ['pointerdown', 'keydown'].forEach((k) => addEventListener(k, () => { S.touch = Date.now(); }, { capture: true, passive: true }));
  window.RiichiOnline = { act, send, get state() { return S; }, get net() { return net; }, uid };
})();
