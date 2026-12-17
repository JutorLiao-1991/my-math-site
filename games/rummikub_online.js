/* 鳩特拉密連線版：大廳、房間、倒數、斷線處理與排行榜畫面。
   牌桌、手牌、拖曳與出牌畫面沿用 rummikub_ui.js（透過 JutorRummikub.setOnline／netSync）；
   規則驗證在 rummikub_online_core.js（房間 transaction 內執行），連線在 rummikub_net.js。
   分工：
   - 輪到的真人自己送出出牌／抽牌。
   - 房主的裝置負責替電腦座位（電腦補位、電腦接管）出牌；房主分頁卡住超過 8 秒，其他真人的裝置會代送。
   - 有時限時，過了期限：本人立即、房主晚 1.5 秒、其他人再晚一點代為送出「逾時」（同一版本只會成功一次）。
   - 斷線：30 秒內保留座位；滿 30 秒只「提示房主」做決定，不自動處理。房主自己斷線滿 30 秒時，由線上的真人接任房主。 */
(function () {
  'use strict';
  const O = window.RummikubOnline, UI = window.JutorRummikub;
  if (!O || !UI) return;
  const $ = (s) => document.querySelector(s);
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* 無痕模式 */ } },
    del(k) { try { localStorage.removeItem(k); } catch (_) { /* */ } },
  };
  const ROOM_KEY = 'rk_net_room', SEAT_RC = ['#b8892b', '#4a9a5b', '#3b78c4'];
  let uid = LS.get('rk_uid');
  if (!/^u[a-z0-9]{8,}$/.test(uid || '')) { uid = 'u' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4); LS.set('rk_uid', uid); }
  let name = LS.get('rk_name') || '';
  let net = window.RKNet || null;

  /* 名字檢查：與站上其他遊戲一致（正規化後比對常見不雅字） */
  function badName(v) { const t = String(v).normalize('NFKC').toLowerCase().replace(/[\s._\-~*+=#^%&/\\,，。．、·'"`()（）[\]{}<>《》「」『』:：;；?？\u200b]/g, ''); return /幹你|幹妳|靠北|靠杯|靠夭|操你|雞巴|雞掰|機掰|智障|白癡|白痴|腦殘|去死|死全家|婊|賤人|他媽|你媽|媽的|三小|北七|王八|廢物|畜生|做愛|強姦|陰莖|陰道|色情|屁眼|fuck|fuk|fck|shit|bitch|cunt|dick|pussy|asshole|bastard|nigg|retard|porn|penis|vagina|stfu|kys/i.test(t); }

  const S = { code: null, room: null, pres: {}, presReady: false, conn: true, screen: '', botV: -1, toV: -1, claimAt: 0, asking: -1, overKey: '', rec: new Set(), lastBy: {}, gkey: '', tick: 0, busy: false, using: false };

  /* ───────── 小元件 ───────── */
  let toastT = 0;
  function toast(msg) {
    let t = $('#rkToast');
    if (!t) { t = document.createElement('div'); t.id = 'rkToast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2800);
  }
  const modal = (html, lock = true) => UI.modal(html, lock);
  const ready = () => { if (!net) net = window.RKNet || null; return !!net; };
  const cfgText = (c) => `30 點破冰：${c.ice ? '開' : '關'}・每人${c.tl ? ' ' + c.tl + ' 秒' : '時間無限制'}`;
  const isHost = () => !!S.room && S.room.host === uid;

  /* ───────── 進入／離開連線模式 ───────── */
  function useNet() { if (!S.using && ready()) { net.use(); net.watchClock(); S.using = true; } }
  function releaseNet() { if (S.using && net) { net.release(); S.using = false; } }

  function open() {
    if (!ready()) { modal(`<h2>線上對決</h2><p>正在連線元件…若一直沒反應，請確認網路後重新整理頁面。</p><div class="row"><button type="button" data-net="solo">回單人模式</button></div>`); return; }
    S.screen = 'menu';
    const saved = LS.get(ROOM_KEY);
    modal(`<h2>線上對決</h2>
      ${saved ? `<button type="button" class="pri wide" data-net="rejoin">回到房間 <b class="code">${esc(saved)}</b><small>斷線後 30 秒內回來，座位都還在</small></button><p class="or">或</p>` : ''}
      <label class="nrow">你的名字<input id="rkName" maxlength="12" autocomplete="nickname" value="${esc(name)}" placeholder="最多 12 字"></label>
      <button type="button" class="${saved ? '' : 'pri '}wide" data-net="create">建立房間<small>你是房主，可設定破冰、時間與電腦補位</small></button>
      <div class="jrow"><input id="rkCode" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="輸入 6 碼房間代碼" inputmode="latin"><button type="button" data-net="join">加入</button></div>
      <p class="err" id="rkErr" role="alert"></p>
      <div class="row"><button type="button" data-net="rank">🏆 排行榜</button><button type="button" data-net="solo">單人模式</button></div>`);
  }
  function err(msg) { const e = $('#rkErr'); if (e) e.textContent = msg; else toast(msg); }
  function takeName() {
    const el = $('#rkName'), v = O.cleanName(el ? el.value : name);
    if (!v) { err('請先輸入名字。'); if (el) el.focus(); return null; }
    if (badName(v)) { err('名字含有不適當的字詞，請換一個。'); return null; }
    name = v; LS.set('rk_name', v); return v;
  }
  async function busy(fn) { if (S.busy) return; S.busy = true; document.querySelectorAll('[data-net]').forEach((b) => { b.disabled = true; }); try { await fn(); } finally { S.busy = false; document.querySelectorAll('[data-net]').forEach((b) => { if (!b.dataset.off) b.disabled = false; }); } }

  async function create() {
    const n = takeName(); if (!n) return;
    useNet();
    let cfg = null; try { cfg = JSON.parse(LS.get('rk_net_cfg')); } catch (_) { /* 用預設 */ }
    const r = await net.create(uid, n, O.normCfg(cfg));
    if (!r.ok) { err(r.msg); releaseNet(); return; }
    enter(r.code);
  }
  async function join(codeIn) {
    const n = takeName(); if (!n) return;
    const code = O.normCode(codeIn);
    if (!O.isCode(code)) { err(O.ERR.BAD_CODE); return; }
    useNet();
    const r = await net.join(code, uid, n);
    if (!r.ok) { err(r.msg); if (LS.get(ROOM_KEY) === code && ['NOT_FOUND', 'STARTED', 'REMOVED'].includes(r.code)) LS.del(ROOM_KEY); releaseNet(); return; }
    enter(code);
  }
  function enter(code) {
    S.code = code; S.room = null; S.pres = {}; S.presReady = false; S.botV = -1; S.toV = -1; S.asking = -1; S.overKey = ''; S.lastBy = {}; S.gkey = '';
    LS.set(ROOM_KEY, code);
    UI.setOnline(adapter);
    net.presence(code, uid);
    net.watchConn((c) => { S.conn = c; bar(); });
    net.watchPres(code, (p) => { S.pres = p; S.presReady = true; });
    net.watchRoom(code, onRoom);
    clearInterval(S.tick); S.tick = setInterval(tick, 250);
    $('#netbar').hidden = false; document.body.classList.add('net');
    modal('<h2>連線中…</h2><p>正在進入房間 <b class="code">' + esc(code) + '</b></p>');
  }
  /** 離開：keep=true 表示對局中暫離（座位保留，交房主決定），房號留著方便回來 */
  async function exit(msg, keep) {
    const code = S.code;
    clearInterval(S.tick); S.tick = 0;
    if (code && net) {
      if (!keep) await net.leave(code, uid).catch(() => {});
      await net.unpresence(code, uid);
      net.unwatch();
    }
    if (!keep) LS.del(ROOM_KEY);
    S.code = null; S.room = null; S.asking = -1;
    releaseNet();
    UI.setOnline(null);
    $('#netbar').hidden = true; document.body.classList.remove('net');
    if (msg) toast(msg);
    UI.showSetup(false);
  }

  /* ───────── 房間更新 ───────── */
  function onRoom(room, gone, e) {
    if (!S.code) return;
    if (e) { toast('讀取房間失敗：' + (/permission/i.test(String(e)) ? '線上對決尚未開通（資料庫權限）。' : '請檢查網路。')); exit('', false); return; }
    if (gone || !room) { exit('房間已經關閉了。', false); return; }
    const seat = room.g ? O.seatOf(room.g, uid) : -1;
    if (!room.mem[uid] && seat < 0) {
      const removed = room.g && room.g.seats.some((s) => s.uid === uid && s.out);
      exit(removed ? '你已被房主移出這一局。' : '你已離開這個房間。', false); return;
    }
    S.room = room;
    if (room.st === 'lobby') { if (S.gkey) { S.gkey = ''; S.screen = ''; UI.setOnline(adapter); } if (S.screen !== 'rank') lobby(); bar(); return; }
    if (seat < 0) { lobbyWait(); return; }                    /* 房間在對局中、但我不在這局（理論上不會發生） */
    game();
  }

  /* ───────── 房間大廳 ───────── */
  function lobby() {
    const r = S.room, host = isHost(), c = r.cfg, mem = O.members(r), nb = O.botCount(r), total = mem.length + nb;
    const offline = S.presReady ? mem.filter((u) => O.isOff(S.pres, u, net.now()) && u !== uid) : [];
    S.screen = 'lobby';
    const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([v, label]) => `<button type="button" class="${JSON.stringify(c[key]) === JSON.stringify(v) ? 'on' : ''}" data-net="cfg" data-k="${key}" data-v='${JSON.stringify(v)}' ${host ? '' : 'disabled data-off="1"'}>${label}</button>`).join('')}</div>`;
    const fillSeg = `<div class="seg" role="group">${[0, 1, 2, 3].map((k) => { const onNow = k === 0 ? !c.fill : c.fill && c.bots === k; return `<button type="button" class="${onNow ? 'on' : ''}" data-net="fill" data-v="${k}" ${host ? '' : 'disabled data-off="1"'}>${k ? '補 ' + k + ' 位' : '不補位'}</button>`; }).join('')}</div>`;
    const lvSeg = `<div class="seg" role="group">${window.RummikubCore.BOT_STAGES.map((b) => `<button type="button" class="${c.bl === b.id ? 'on' : ''}" data-net="cfg" data-k="bl" data-v='"${b.id}"' ${host && c.fill ? '' : 'disabled data-off="1"'}>${b.stage}</button>`).join('')}</div>`;
    const why = total < 2 ? '至少 2 位玩家才能開始（可以開電腦補位）。' : offline.length ? '有玩家離線中，請等他回來或移出房間。' : '';
    const memRows = mem.map((u) => {
      const m = r.mem[u], off = S.presReady && !!O.isOff(S.pres, u, net.now()) && u !== uid;
      return `<li class="${off ? 'off' : ''}"><span>${u === r.host ? '👑 ' : ''}${esc(m.n)}${u === uid ? '（你）' : ''}</span><small>${off ? '離線' : '在線'}</small>${host && u !== uid ? `<button type="button" class="lnk" data-net="kick" data-u="${esc(u)}">移出</button>` : ''}</li>`;
    }).join('') + Array.from({ length: nb }, (_, i) => `<li class="bot"><span>🤖 ${esc(window.RummikubCore.botNames(Array(3).fill(c.bl))[i])}</span><small>電腦補位</small></li>`).join('');
    const html = `<h2>房間 <b class="code" id="rkCodeShow">${esc(r.code)}</b></h2>
      <div class="row"><button type="button" class="pri" data-net="copy">📋 複製房間代碼</button></div>
      <p class="sum">把代碼傳給朋友，在「線上對決」輸入代碼就能加入（最多 4 人）。</p>
      <ul class="mems">${memRows}</ul>
      <div class="cfgs">
        <div class="cf"><b>30 點破冰</b>${seg('ice', [[30, '開'], [0, '關']])}<small>${c.ice ? '第一次出牌要用自己的牌組成合計 30 點以上，破冰前不能接桌上的牌' : '不限點數，第一手就能接桌上的牌'}</small></div>
        <div class="cf"><b>每人時間</b>${seg('tl', [[30, '30 秒'], [60, '60 秒'], [0, '無限制']])}<small>${c.tl ? '時間到自動抽一張牌並結束回合' : '不倒數'}</small></div>
        <div class="cf"><b>電腦補位</b>${fillSeg}<small>${c.fill ? `真人 ${mem.length} 位，電腦補 ${nb} 位` : '只有真人玩家'}</small></div>
        ${c.fill ? `<div class="cf"><b>電腦難度</b>${lvSeg}</div>` : ''}
      </div>
      ${host ? `<p class="err">${why}</p><div class="row"><button type="button" class="pri" data-net="start" ${why ? 'disabled data-off="1"' : ''}>開始對局（${total} 人）</button></div>` : '<p class="sum">等待房主開始對局…</p>'}
      <div class="row"><button type="button" data-net="leave">離開房間</button><button type="button" data-net="rank">🏆 排行榜</button></div>`;
    const sheet = document.querySelector('#modal .sheet');
    if (S.screen === 'lobby' && sheet && sheet.dataset.net === 'lobby' && !$('#modal').hidden) sheet.innerHTML = html;    /* 大廳更新不閃爍 */
    else { modal(html); const sh = document.querySelector('#modal .sheet'); if (sh) sh.dataset.net = 'lobby'; }
  }
  function lobbyWait() { S.screen = 'wait'; modal('<h2>對局進行中</h2><p>這局已經開始了，請等下一局。</p><div class="row"><button type="button" data-net="leave">離開房間</button></div>'); }

  async function copyCode() {
    const code = S.code || '';
    try { await navigator.clipboard.writeText(code); toast('已複製房間代碼 ' + code); return; } catch (_) { /* 改用舊方法 */ }
    const ta = document.createElement('textarea'); ta.value = code; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
    toast(ok ? '已複製房間代碼 ' + code : '無法自動複製，請手動記下代碼：' + code);
  }

  /* ───────── 對局 ───────── */
  const view = () => { const g = S.room.g, me = O.seatOf(g, uid), n = g.seats.length; return { g, me, n, loc: (s) => (s - me + n) % n, seat: (i) => (me + i) % n }; };
  function actText(l) {
    if (!l) return '';
    if (l.a === 'play') return (l.brk ? `拆${l.brk}・` : '') + `出${l.n}`;
    return { draw: '抽牌', timeout: '逾時抽牌', pass: '跳過' }[l.a] || '';
  }
  function game() {
    const { g, me, n, loc, seat } = view();
    const key = S.code + ':' + g.gid + ':' + g.seed;
    if (S.gkey !== key) { S.gkey = key; S.lastBy = {}; S.botV = -1; S.toV = -1; S.asking = -1; UI.closeModal(); }
    if (g.last && g.last.s >= 0) S.lastBy[g.last.s] = actText(g.last);
    const Gl = {
      players: n, hands: Array.from({ length: n }, (_, i) => g.hands[seat(i)]), pool: g.pool, table: g.table,
      iceBroken: Array.from({ length: n }, (_, i) => g.ice[seat(i)]), turn: loc(g.turn), status: g.status,
      winner: g.winner === null ? null : loc(g.winner), stalemate: g.stalemate, iceBreakPoints: g.iceBreakPoints,
    };
    UI.netSync(Gl, {
      key, v: g.v, opps: opps(), lastAct: Array.from({ length: n }, (_, i) => S.lastBy[seat(i)] || ''),
      mine: g.status === 'playing' && g.turn === me && g.seats[me].ctl === 'h',
      last: g.last ? { p: loc(g.last.s), a: g.last.a } : null,
    });
    bar();
    if (g.status === 'finished') finished(key);
    else if (S.screen === 'over') { S.screen = 'game'; UI.closeModal(); }
    else S.screen = 'game';
  }
  /** 對手列：名字、斷線倒數、電腦代打等狀態字（每 250ms 更新，不重畫牌桌） */
  function opps() {
    const { g, n, seat } = view(), now = net.now(), drops = S.presReady ? O.dropInfo(g, S.pres, now) : [];
    return Array.from({ length: n - 1 }, (_, k) => {
      const s = seat(k + 1), st = g.seats[s], d = drops.find((x) => x.seat === s);
      let tag = '';
      if (st.out) tag = '已移出';
      else if (st.k === 'b') tag = '電腦';
      else if (st.ctl === 'b') tag = '電腦代打';
      else if (d) tag = d.ask ? '斷線・等房主決定' : `斷線・保留 ${d.left} 秒`;
      if (st.k === 'h' && st.uid === S.room.host) tag = '👑' + (tag ? ' ' + tag : '');
      return { name: st.n, rc: SEAT_RC[k % 3], tag, off: st.out || !!d };
    });
  }
  function finished(key) {
    const { g, n, seat } = view();
    if (!S.rec.has(key)) { S.rec.add(key); net.record(S.code, g).catch(() => {}); }   /* 每台都記：以對局 key 去重 */
    if (S.overKey === key) return;
    S.overKey = key; S.screen = 'over';
    const host = isHost();
    const buttons = (host ? '<button type="button" class="pri" data-net="next">回房間，再來一局</button>' : '<button type="button" disabled data-off="1">等待房主開下一局…</button>')
      + '<button type="button" data-net="rank">🏆 排行榜</button><button type="button" data-net="leave">離開房間</button>';
    if (g.res && g.res.why === 'abort') {
      modal(`<h2>對局已結束</h2><p>房主結束了這一局，本局不計入排行榜。</p><div class="row">${buttons}</div>`);
      return;
    }
    const names = Array.from({ length: n }, (_, i) => { const st = g.seats[seat(i)]; return i === 0 ? '你' : st.n + (st.out ? '（已移出）' : ''); });
    const note = g.res && g.res.why === 'forfeit' ? '其他玩家都已離開，由你獲勝。' : '成績已記入排行榜（積分＝本局得失分累計）。';
    UI.over({ deltas: Array.from({ length: n }, (_, i) => g.res ? g.res.deltas[seat(i)] : 0), names, buttons, note });
  }

  /* 上方資訊列：房號、規則、倒數、斷線提示 */
  function bar() {
    const el = $('#netbar'); if (!el || !S.code) return;
    const r = S.room, now = net ? net.now() : Date.now();
    let left = '', msg = '';
    if (r && r.st === 'play' && r.g) {
      const { g, me } = view();
      if (g.status === 'playing') {
        const who = g.turn === me ? '輪到你' : '輪到 ' + g.seats[g.turn].n;
        if (g.dl) { const sec = Math.max(0, Math.ceil((g.dl - now) / 1000)); left = `<span class="clock ${sec <= 10 ? 'low' : ''} ${g.turn === me ? 'me' : ''}" id="rkClock">${esc(who)}・⏱ ${sec} 秒</span>`; }
        else left = `<span class="clock ${g.turn === me ? 'me' : ''}" id="rkClock">${esc(who)}</span>`;
        if (me >= 0 && g.seats[me].ctl === 'b') msg = '<span class="warn">電腦正在幫你代打 <button type="button" data-net="reclaim">收回座位</button></span>';
        else {
          const drops = S.presReady ? O.dropInfo(g, S.pres, now) : [];
          if (drops.length) msg = '<span class="warn">' + drops.map((d) => d.ask ? `${esc(d.n)} 斷線超過 30 秒，${isHost() ? '請決定怎麼處理' : '等待房主決定'}` : `${esc(d.n)} 斷線，保留座位 ${d.left} 秒`).join('；') + '</span>';
        }
      }
    }
    if (!S.conn) msg = '<span class="warn">連線中斷，正在重新連線…（30 秒內回來座位都還在）</span>';
    const cfg = r ? (r.st === 'play' && r.g ? { ice: r.g.iceBreakPoints, tl: r.g.tl } : r.cfg) : null;
    const html = `<b class="code" title="房間代碼">${esc(S.code)}</b>${cfg ? `<span class="rule">${cfgText(cfg)}</span>` : ''}${left}${msg}`;
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  }

  /* ───────── 每 250ms：倒數、電腦出牌（房主）、逾時、斷線提示、接任房主 ───────── */
  function tick() {
    if (!S.code || !S.room || !net) return;
    const r = S.room, now = net.now();
    if (!S.presReady) { bar(); return; }                                      /* 在線名單還沒讀到前，不判斷任何人斷線 */
    claimHostIfNeeded(r, now);
    if (r.st === 'lobby') { if (S.screen === 'lobby') { const sig = O.members(r).map((u) => u + (O.isOff(S.pres, u, now) ? 0 : 1)).join(); if (sig !== S.lobbySig) { S.lobbySig = sig; lobby(); } } bar(); return; }
    if (!r.g || O.seatOf(r.g, uid) < 0) return;
    const { g, me } = view();
    bar();
    if (g.status !== 'playing') return;
    UI.netSync(null, { key: S.gkey, v: g.v, opps: opps() });            /* 只更新狀態字 */
    if (isHost()) driveBot(g);
    else if (g.seats[g.turn].ctl === 'b') {                               /* 房主卡住時的備援：依座位順序錯開 */
      const order = r.g.seats.filter((s) => s.k === 'h' && !s.out).findIndex((s) => s.uid === uid);
      if (now - g.ts >= O.LIMITS.botBackupMs + 1500 * Math.max(0, order)) driveBot(g, true);
    }
    if (g.dl) {
      const mine = g.turn === me && g.seats[me].ctl === 'h';
      const order = r.g.seats.filter((s) => s.k === 'h' && !s.out).findIndex((s) => s.uid === uid);
      const delay = mine ? 0 : isHost() ? O.LIMITS.timeGraceMs : O.LIMITS.timeGraceMs * 2 + 500 * Math.max(0, order);
      if (now >= g.dl + delay && S.toV !== g.v) {
        S.toV = g.v;
        net.act(S.code, uid, { t: 'timeout', v: g.v }).then((x) => { if (!x.ok && x.code !== 'STALE') S.toV = -1; if (x.ok && mine) toast('時間到，已自動抽一張牌。'); });
      }
    }
    if (isHost()) askHost(g, now);
  }
  async function driveBot(g, backup) {
    const s = g.turn, st = g.seats[s];
    if (st.ctl !== 'b' || S.botV === g.v) return;
    const v0 = g.v; S.botV = v0;
    const vw = { table: g.table, hand: g.hands[s], iceBroken: g.ice[s], iceBreakPoints: g.iceBreakPoints };
    let mv;
    try { [mv] = await Promise.all([UI.botMove(vw, st.lv || 'mid'), sleep(800 + Math.random() * 700)]); } catch (_) { mv = { action: 'draw' }; }
    if (!S.room || !S.room.g || S.room.g.v !== v0 || (!backup && !isHost())) return;
    const send = (m) => net.act(S.code, uid, { t: 'bot', v: v0, mv: m && m.action === 'play' ? { action: 'play', table: m.table, hand: m.hand } : { action: 'draw' } });
    let x = await send(mv);
    if (!x.ok && x.code === 'BAD_MOVE') x = await send({ action: 'draw' });
    if (!x.ok && x.code === 'NETWORK') { await sleep(1500); if (S.botV === v0) S.botV = -1; }
  }
  /* 斷線滿 30 秒：跳出提示讓房主選，不自動處理 */
  function askHost(g, now) {
    const drops = O.dropInfo(g, S.pres, now), d = drops.find((x) => x.ask);
    if (S.asking >= 0 && (!d || d.seat !== S.asking)) {                     /* 玩家回來了，或已經處理 */
      const was = g.seats[S.asking]; S.asking = -1; UI.closeModal();
      if (was && !was.out && was.ctl === 'h' && !drops.some((x) => x.seat === g.seats.indexOf(was))) toast(was.n + ' 回來了！');
    }
    if (!d || S.asking >= 0 || S.screen === 'over') return;
    S.asking = d.seat;
    modal(`<h2>${esc(d.n)} 斷線超過 30 秒</h2><p>要怎麼處理這個座位？（只有房主會看到這個選項）</p>
      <div class="opts">
        <button type="button" class="nopt" data-net="decide" data-c="wait" data-s="${d.seat}"><b>繼續等待</b><span>再保留 30 秒，回來就能接著打</span></button>
        <button type="button" class="nopt" data-net="decide" data-c="bot" data-s="${d.seat}"><b>由電腦接管</b><span>電腦代打（${esc(window.RummikubCore.BOT_STAGES.find((b) => b.id === S.room.cfg.bl).stage)}），他回來可以收回座位</span></button>
        <button type="button" class="nopt" data-net="decide" data-c="remove" data-s="${d.seat}"><b>移除玩家</b><span>他的手牌洗回牌堆，其他人繼續</span></button>
        <button type="button" class="nopt" data-net="decide" data-c="end" data-s="${d.seat}"><b>結束對局</b><span>本局不計入排行榜</span></button>
      </div>`);
  }
  function claimHostIfNeeded(r, now) {
    if (r.host === uid || now < S.claimAt) return;
    if (!O.offLong(S.pres, r.host, now)) return;
    const humans = r.st === 'play' && r.g ? r.g.seats.filter((s) => s.k === 'h' && !s.out).map((s) => s.uid) : O.members(r);
    const first = humans.find((u) => u !== r.host && !O.isOff(S.pres, u, now));
    if (first !== uid) return;
    S.claimAt = now + 5000;
    net.act(S.code, uid, { t: 'claimHost' }).then((x) => { if (x.ok) toast('房主斷線，你暫時接任房主。'); });
  }

  /* ───────── 排行榜 ───────── */
  async function showRank() {
    const back = S.code ? (S.room && S.room.st === 'play' && S.room.g && S.room.g.status === 'finished' ? 'over' : S.room && S.room.st === 'lobby' ? 'lobby' : 'game') : 'menu';
    const sea = window.JutorSeason ? `<p class="sum">${esc(window.JutorSeason.cur().label)}・${esc(window.JutorSeason.leftText())}</p>` : '';
    S.screen = 'rank';
    modal(`<h2>🏆 線上對決排行榜</h2>${sea}<p class="sum">積分＝每局零和得失分累計（贏家拿走其他人剩牌點數）；同分比勝場。</p><div id="rkRank"><p>讀取中…</p></div><div class="row"><button type="button" class="pri" data-net="back" data-b="${back}">返回</button></div>`, back !== 'game');
    if (!ready()) { $('#rkRank').innerHTML = '<p>連線元件尚未載入。</p>'; return; }
    try {
      const list = await net.top(50), el = $('#rkRank'); if (!el) return;
      el.innerHTML = list.length ? `<table class="res rank"><tr><th>#</th><th>玩家</th><th>積分</th><th>勝場</th><th>對局</th><th>勝率</th></tr>${list.map((x, i) => `<tr class="${x.id === uid ? 'w' : ''}"><td>${i + 1}</td><td>${esc(O.cleanName(x.n))}</td><td>${x.p}</td><td>${x.w}</td><td>${x.g}</td><td>${O.winRate(x)}%</td></tr>`).join('')}</table>` : '<p>本季還沒有人上榜，打完一局線上對決就能上榜！</p>';
    } catch (e) {
      const el = $('#rkRank'); if (el) el.innerHTML = `<p>${/permission/i.test(String(e && e.message || e)) ? '排行榜尚未開通（資料庫權限）。' : '目前連不上排行榜，請稍後再試。'}</p>`;
    }
  }

  /* ───────── 轉接給 rummikub_ui.js ───────── */
  const adapter = {
    play: (next) => net.act(S.code, uid, { t: 'play', v: S.room.g.v, table: next.table, hand: next.hand }),
    draw: () => net.act(S.code, uid, { t: 'draw', v: S.room.g.v }),
    toast,
    menu() {
      if (!S.room || S.room.st === 'lobby') return lobby();
      const g = S.room.g, playing = g && g.status === 'playing', host = isHost();
      modal(`<h2>房間 <b class="code">${esc(S.code)}</b></h2><p>${cfgText({ ice: g.iceBreakPoints, tl: g.tl })}</p>
        ${playing ? '<p>對局中離開：座位保留 30 秒，期間回到「線上對決」就能接著打；超過 30 秒由房主決定怎麼處理。</p>' : ''}
        <div class="row">${playing ? '<button type="button" class="pri" data-net="close">繼續對局</button>' : ''}<button type="button" data-net="${playing ? 'away' : 'leave'}">離開房間</button>${playing && host ? '<button type="button" data-net="abort">結束對局</button>' : ''}<button type="button" data-net="copy">📋 複製代碼</button></div>`, false);
    },
  };

  /* ───────── 按鈕 ───────── */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do="online"],[data-net]'); if (!b || b.disabled) return;
    const a = b.dataset.do === 'online' ? 'open' : b.dataset.net;
    switch (a) {
      case 'open': return open();
      case 'solo': S.screen = ''; return UI.showSetup(false);
      case 'create': return busy(create);
      case 'join': return busy(() => join(($('#rkCode') || {}).value));
      case 'rejoin': return busy(() => join(LS.get(ROOM_KEY)));
      case 'rank': return showRank();
      case 'back': { const to = b.dataset.b; S.screen = ''; if (to === 'menu') return open(); if (to === 'lobby' && S.room && S.room.st === 'lobby') return lobby(); if (S.room && S.room.g) { S.overKey = ''; return game(); } return UI.closeModal(); }
      case 'copy': return copyCode();
      case 'close': return UI.closeModal();
      case 'cfg': { let v; try { v = JSON.parse(b.dataset.v); } catch (_) { return; } const patch = { [b.dataset.k]: v }; return busy(() => setCfg(patch)); }
      case 'fill': { const k = +b.dataset.v; return busy(() => setCfg(k ? { fill: true, bots: k } : { fill: false })); }
      case 'kick': return busy(async () => { const x = await net.kick(S.code, uid, b.dataset.u); if (!x.ok) toast(x.msg); });
      case 'start': return busy(async () => { const x = await net.start(S.code, uid); if (!x.ok) toast(x.msg); });
      case 'leave': return busy(() => exit('', false));
      case 'away': return busy(() => exit('已暫時離開，30 秒內回到「線上對決」就能接著打。', true));
      case 'abort': return modal(`<h2>結束對局？</h2><p>本局不計入排行榜。</p><div class="row"><button type="button" class="pri" data-net="close">繼續對局</button><button type="button" data-net="abortyes">確定結束</button></div>`, false);
      case 'abortyes': return busy(async () => { const x = await net.act(S.code, uid, { t: 'abort' }); if (!x.ok) toast(x.msg); });
      case 'next': return busy(async () => { const x = await net.act(S.code, uid, { t: 'next' }); if (!x.ok) toast(x.msg); });
      case 'reclaim': return busy(async () => { const x = await net.act(S.code, uid, { t: 'reclaim' }); toast(x.ok ? '座位收回來了，輪到你時就能出牌。' : x.msg); });
      case 'decide': return busy(async () => {
        const x = await net.act(S.code, uid, { t: 'decide', seat: +b.dataset.s, choice: b.dataset.c });
        S.asking = -1; UI.closeModal();
        if (!x.ok) toast(x.msg);
      });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target && e.target.id === 'rkCode') busy(() => join(e.target.value));
  });
  async function setCfg(patch) {
    const x = await net.setCfg(S.code, uid, patch);
    if (!x.ok) { toast(x.msg); return; }
    LS.set('rk_net_cfg', JSON.stringify(x.room.cfg));
  }

  /* 連線元件（ES module）比這支晚載入：好了之後，如果有沒打完的房間就直接帶到線上選單 */
  window.addEventListener('rknet-ready', () => { net = window.RKNet; if (LS.get(ROOM_KEY) && !UI.online && (!UI.state.G || UI.state.phase === 'idle')) open(); });
  if (window.RKNet && LS.get(ROOM_KEY)) setTimeout(open, 0);

  window.JutorRummikubOnline = { open, get uid() { return uid; }, get state() { return S; }, toast };
})();
