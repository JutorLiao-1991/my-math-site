/* 鳩特拉密連線版：大廳、房間、倒數、斷線處理與排行榜畫面。
   牌桌、手牌、拖曳與出牌畫面沿用 rummikub_ui.js（透過 JutorRummikub.setOnline／netSync）；
   規則驗證在 rummikub_online_core.js（房間 transaction 內執行），連線在 rummikub_net.js。
   開房方式比照鳩特五子棋／鳩特花牌：先填名字 → 大廳列出三間固定房（空房／等待玩家／已滿／對戰中）→ 按「加入」進房；
   空房的第一位玩家是房主，房內每位真人按「準備」後房主才能開始。已經在某間房裡（重新整理、斷線回來）會自動回到那間房。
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

  const S = { rid: null, room: null, rooms: {}, roomsReady: false, presAll: {}, pres: {}, presReady: false, conn: true, screen: '', botV: -1, toV: -1, claimAt: 0, asking: -1, overKey: '', rec: new Set(), lastBy: {}, gkey: '', tick: 0, busy: false, using: false, watching: false, auto: false, clean: {}, sig: '' };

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
  const fillText = (c) => (c.fill ? `電腦補位最多 ${c.bots} 位（${window.RummikubCore.BOT_STAGES.find((b) => b.id === c.bl).stage}）` : '不補電腦');
  const isHost = () => !!S.room && S.room.host === uid;
  const pres = (rid) => (S.presAll && S.presAll[rid]) || {};
  const offNow = (rid, u) => S.presReady && u !== uid && !!O.isOff(pres(rid), u, net.now());
  /** 這間房裡有沒有我（大廳成員，或對局中還在座位上） */
  const mine = (room) => !!room && (!!room.mem[uid] || (!!room.g && O.seatOf(room.g, uid) >= 0));
  /** 把內容放進同一張面板：同一個畫面的更新直接換內容，不會閃爍 */
  function sheet(kind, html, lock = true) {
    const sh = document.querySelector('#modal .sheet');
    if (sh && sh.dataset.net === kind && !$('#modal').hidden) { sh.innerHTML = html; return; }
    modal(html, lock); const n = document.querySelector('#modal .sheet'); if (n) n.dataset.net = kind;
  }

  /* ───────── 進入／離開連線模式 ───────── */
  function useNet() {
    if (S.using || !ready()) return;
    net.use(); net.watchClock(); S.using = true;
    net.watchConn((c) => { S.conn = c; bar(); });
    net.watchRooms(onRooms);
    net.watchPres((p) => { S.presAll = p; S.pres = S.rid ? pres(S.rid) : {}; S.presReady = true; });
    clearInterval(S.tick); S.tick = setInterval(tick, 250);
  }
  function quit() {
    clearInterval(S.tick); S.tick = 0;
    if (net) net.unwatch();
    S.rid = null; S.room = null; S.rooms = {}; S.roomsReady = false; S.presAll = {}; S.pres = {}; S.presReady = false; S.screen = '';
    if (S.using && net) { net.release(); S.using = false; }
  }

  /** 「線上對決」入口：先填名字（同五子棋／花牌），再進大廳看三間房 */
  /**
   * 主目錄「多人對戰」入口：先填名字（同五子棋／花牌），再進大廳看三間房。
   * resume=true：開頁時發現有沒打完的連線對局（重新整理、斷線回來），先嘗試直接回房間；不在任何房間裡就回主目錄。
   */
  function open(resume) {
    if (!ready()) { modal(`<h2>多人對戰</h2><p>正在連線元件…若一直沒反應，請確認網路後重新整理頁面。</p><div class="row"><button type="button" data-net="home">返回主目錄</button></div>`); return; }
    useNet();
    S.auto = true;                                     /* 這次打開大廳時，如果我已經在某間房裡就直接回去 */
    S.resume = resume === true;
    if (S.resume) { S.screen = 'resume'; sheet('resume', '<h2>多人對戰</h2><p>正在回到你的房間…</p><div class="row"><button type="button" data-net="home">返回主目錄</button></div>'); return; }
    if (!name || badName(name)) return nameForm();
    list();
  }
  function nameForm() {
    S.screen = 'name';
    sheet('name', `<h2>線上對決</h2>
      <label class="nrow">你的名字<input id="rkName" maxlength="${O.LIMITS.nameMax}" autocomplete="nickname" value="${esc(name)}" placeholder="最多 ${O.LIMITS.nameMax} 字"></label>
      <p class="err" id="rkErr" role="alert"></p>
      <div class="row"><button type="button" class="pri" data-net="name">確定</button><button type="button" data-net="home">返回主目錄</button></div>`);
    const el = $('#rkName'); if (el) el.focus();
  }
  function err(msg) { const e = $('#rkErr'); if (e) e.textContent = msg; else toast(msg); }
  function takeName() {
    const el = $('#rkName'), v = O.cleanName(el ? el.value : name);
    if (!v) { err('請先輸入名字。'); if (el) el.focus(); return null; }
    if (badName(v)) { err('名字含有不適當的字詞，請換一個。'); return null; }
    name = v; LS.set('rk_name', v); return v;
  }
  async function busy(fn) { if (S.busy) return; S.busy = true; document.querySelectorAll('[data-net]').forEach((b) => { b.disabled = true; }); try { await fn(); } finally { S.busy = false; document.querySelectorAll('[data-net]').forEach((b) => { if (!b.dataset.off) b.disabled = false; }); } }

  /* ───────── 大廳：三間固定房間 ───────── */
  function roomState(room) {
    if (!room) return { cls: 'empty', text: '空房', can: true, btn: '加入（成為房主）' };
    const n = O.humans(room);
    if (room.st === 'play') return mine(room) ? { cls: 'play', text: '對戰中', can: true, btn: '回到對局' } : { cls: 'play', text: '對戰中', can: false, btn: '對戰中' };
    if (room.mem[uid]) return { cls: 'wait', text: '等待玩家', can: true, btn: '回到房間' };
    return n >= O.LIMITS.maxSeats ? { cls: 'full', text: '已滿', can: false, btn: '已滿' } : { cls: 'wait', text: '等待玩家', can: true, btn: '加入' };
  }
  function list() {
    S.screen = 'list';
    if (!S.roomsReady) { sheet('list', '<h2>線上對決</h2><p>正在讀取房間…</p><div class="row"><button type="button" data-net="home">返回主目錄</button></div>'); return; }
    const cards = O.ROOMS.map(({ id, name: rn }) => {
      const room = S.rooms[id], st = roomState(room);
      let chips = '<span class="none">目前沒有人</span>', info = '';
      if (room) {
        const who = room.st === 'play' && room.g ? room.g.seats.filter((x) => x.k === 'h' && !x.out).map((x) => x.uid) : O.members(room);
        const nameOf = (u) => (room.mem[u] ? room.mem[u].n : ((room.g && room.g.seats.find((x) => x.uid === u)) || {}).n || '玩家');
        chips = who.map((u) => `<span class="chip${offNow(id, u) ? ' off' : ''}">${esc(nameOf(u))}${u === room.host ? '<i>房主</i>' : ''}${offNow(id, u) ? '<i class="o">離線</i>' : ''}</span>`).join('');
        const c = room.st === 'play' && room.g ? { ice: room.g.iceBreakPoints, tl: room.g.tl } : room.cfg;
        info = `${cfgText(c)}${room.st === 'lobby' ? '・' + fillText(room.cfg) : ''}`;
      }
      return `<div class="rcard ${st.cls}" data-room="${id}">
        <div class="rh"><b>${esc(rn)}</b><span class="st">${st.text}${room ? `・真人 ${O.humans(room)}/${O.LIMITS.maxSeats}` : ''}</span></div>
        ${info ? `<p class="ri">${info}</p>` : ''}
        <div class="chips">${chips}</div>
        <button type="button" class="${st.can ? 'pri' : ''}" data-net="join" data-r="${id}" ${st.can ? '' : 'disabled data-off="1"'}>${st.btn}</button>
      </div>`;
    }).join('');
    sheet('list', `<h2>線上對決</h2>
      <p class="sum">你的名字：<b>${esc(name)}</b> <button type="button" class="lnk" data-net="rename">修改</button></p>
      <div class="rooms">${cards}</div>
      <p class="sum">每間最多 ${O.LIMITS.maxSeats} 位真人。第一位進房的人是房主，可以設定 30 點破冰、每人時間與電腦補位；人數不足時由電腦補滿空位。</p>
      <p class="err" id="rkErr" role="alert"></p>
      <div class="row"><button type="button" data-net="rank">🏆 排行榜</button><button type="button" data-net="home">返回主目錄</button></div>`);
  }

  async function join(rid) {
    if (!name) return nameForm();
    useNet();
    let cfg = null; try { cfg = JSON.parse(LS.get('rk_net_cfg')); } catch (_) { /* 用預設 */ }
    const r = await net.join(rid, uid, name, O.normCfg(cfg));
    if (!r.ok) { if (S.screen === 'list') err(r.msg); else toast(r.msg); if (LS.get(ROOM_KEY) === rid) LS.del(ROOM_KEY); return; }
    enter(rid);
  }
  function enter(rid) {
    S.rid = rid; S.room = null; S.pres = pres(rid); S.botV = -1; S.toV = -1; S.asking = -1; S.overKey = ''; S.lastBy = {}; S.gkey = ''; S.sig = '';
    S.screen = 'enter';
    LS.set(ROOM_KEY, rid);
    UI.setOnline(adapter);
    net.presence(rid, uid);
    $('#netbar').hidden = false; document.body.classList.add('net');
    modal('<h2>連線中…</h2><p>正在進入「' + esc(O.roomName(rid)) + '」</p>');
    if (S.roomsReady) onRoom(S.rooms[rid]);
  }
  /** 離開房間回大廳：keep=true 表示對局中暫離（座位保留 30 秒，之後交房主決定） */
  async function exit(msg, keep) {
    const rid = S.rid;
    if (rid && net) {
      if (!keep) await net.leave(rid, uid).catch(() => {});
      await net.unpresence(rid, uid, !keep);
    }
    if (!keep) LS.del(ROOM_KEY);
    S.rid = null; S.room = null; S.asking = -1; S.gkey = ''; S.auto = false;
    UI.setOnline(null);
    $('#netbar').hidden = true; document.body.classList.remove('net');
    if (msg) toast(msg);
    if (S.using) list(); else UI.showHome();
  }

  /* ───────── 房間更新（整個 rk_rooms 一起看） ───────── */
  function onRooms(rooms, e) {
    if (e || !rooms) {
      toast('讀取房間失敗：' + (/permission/i.test(String(e)) ? '線上對決尚未開通（資料庫權限）。' : '請檢查網路。'));
      if (S.rid) exit('', true); else if (S.screen === 'list') list();
      return;
    }
    S.rooms = rooms; S.roomsReady = true;
    if (S.rid) { onRoom(rooms[S.rid]); return; }
    if (S.auto) {                                          /* 重新整理或斷線回來：我還在某間房裡就直接回去 */
      S.auto = false;
      const back = O.ROOMS.map((x) => x.id).find((id) => mine(rooms[id]));
      if (back && name) { busy(() => join(back)); return; }
      if (LS.get(ROOM_KEY)) LS.del(ROOM_KEY);
      if (S.resume) { S.resume = false; if (S.screen === 'resume') { quit(); UI.showHome(); } return; }   /* 已經不在任何房間：留在主目錄 */
    }
    if (S.screen === 'list') list();
  }
  function onRoom(room) {
    if (!S.rid) return;
    if (!room) { exit('房間已經關閉了。', false); return; }
    const seat = room.g ? O.seatOf(room.g, uid) : -1;
    if (!room.mem[uid] && seat < 0) {
      const removed = room.g && room.g.seats.some((s) => s.uid === uid && s.out);
      exit(removed ? '你已被房主移出這一局。' : '你已離開這個房間。', false); return;
    }
    S.room = room;
    if (room.st === 'lobby') { if (S.gkey) { S.gkey = ''; S.screen = ''; UI.setOnline(adapter); } if (S.screen !== 'rank') roomView(); bar(); return; }
    if (seat < 0) { lobbyWait(); return; }                    /* 房間在對局中、但我不在這局（理論上不會發生） */
    game();
  }

  /* ───────── 房間內（開局前）：座位、準備、房主設定 ───────── */
  function roomView() {
    const r = S.room, host = isHost(), c = r.cfg, mem = O.members(r), nb = O.botCount(r), total = mem.length + nb;
    const offline = mem.filter((u) => offNow(S.rid, u)), me = r.mem[uid], allReady = mem.every((u) => r.mem[u].rd);
    S.screen = 'lobby';
    const dis = host ? '' : 'disabled data-off="1"';
    const seg = (key, opts) => `<div class="seg" role="group">${opts.map(([v, label]) => `<button type="button" class="${JSON.stringify(c[key]) === JSON.stringify(v) ? 'on' : ''}" data-net="cfg" data-k="${key}" data-v='${JSON.stringify(v)}' ${dis}>${label}</button>`).join('')}</div>`;
    const fillSeg = `<div class="seg" role="group">${[0, 1, 2, 3].map((k) => { const onNow = k === 0 ? !c.fill : c.fill && c.bots === k; return `<button type="button" class="${onNow ? 'on' : ''}" data-net="fill" data-v="${k}" ${dis}>${k ? '補 ' + k + ' 位' : '不補位'}</button>`; }).join('')}</div>`;
    const lvSeg = `<div class="seg" role="group">${window.RummikubCore.BOT_STAGES.map((b) => `<button type="button" class="${c.bl === b.id ? 'on' : ''}" data-net="cfg" data-k="bl" data-v='"${b.id}"' ${host && c.fill ? '' : 'disabled data-off="1"'}>${b.stage}</button>`).join('')}</div>`;
    const why = total < 2 ? '至少 2 位玩家才能開始（可以開電腦補位）。' : offline.length ? '有玩家離線中，請等他回來或移出房間。' : !allReady ? '等所有玩家按「準備」後才能開始。' : '';
    const botNames = window.RummikubCore.botNames(Array(3).fill(c.bl));
    const seats = mem.map((u) => {
      const m = r.mem[u], off = offNow(S.rid, u);
      return `<div class="nseat${u === uid ? ' me' : ''}${off ? ' off' : ''}"><b>${esc(m.n)}</b><span>${u === r.host ? '<i>房主</i>' : ''}${u === uid ? '<i class="y">你</i>' : ''}</span>`
        + `<span class="${off ? 'offt' : m.rd ? 'rd' : 'nr'}">${off ? '離線中' : m.rd ? '✔ 已準備' : '未準備'}</span>`
        + `${host && u !== uid ? `<button type="button" class="lnk" data-net="kick" data-u="${esc(u)}">移出</button>` : ''}</div>`;
    }).concat(Array.from({ length: nb }, (_, i) => `<div class="nseat bot"><b>🤖 ${esc(botNames[i])}</b><span><i>電腦補位</i></span><span class="rd">開局時加入</span></div>`))
      .concat(Array.from({ length: Math.max(0, O.LIMITS.maxSeats - total) }, () => '<div class="nseat empty"><b>空位</b><span></span><span class="nr">等待加入</span></div>')).join('');
    const cfgHtml = host ? `<div class="cfgs">
        <div class="cf"><b>30 點破冰</b>${seg('ice', [[30, '開'], [0, '關']])}<small>${c.ice ? '第一次出牌要用自己的牌組成合計 30 點以上，破冰前不能接桌上的牌' : '不限點數，第一手就能接桌上的牌'}</small></div>
        <div class="cf"><b>每人時間</b>${seg('tl', [[30, '30 秒'], [60, '60 秒'], [0, '無限制']])}<small>${c.tl ? '時間到自動抽一張牌並結束回合' : '不倒數'}</small></div>
        <div class="cf"><b>電腦補位</b>${fillSeg}<small>${c.fill ? `真人 ${mem.length} 位，開局時電腦補 ${nb} 位；真人進房會先占用空位` : '只有真人玩家'}</small></div>
        ${c.fill ? `<div class="cf"><b>電腦難度</b>${lvSeg}</div>` : ''}
        <small class="note">改設定會取消其他玩家的「準備」。</small>
      </div>` : `<div class="cfgs ro"><p>${cfgText(c)}</p><p>${fillText(c)}</p><small class="note">由房主決定；房主改設定時你的「準備」會被取消。</small></div>`;
    sheet('lobby', `<h2>${esc(O.roomName(S.rid))}</h2>
      <p class="sum">真人 ${mem.length}/${O.LIMITS.maxSeats}${nb ? `・電腦 ${nb}` : ''}・共 ${total} 人</p>
      <div class="nseats">${seats}</div>
      ${cfgHtml}
      ${host ? `<p class="err">${why}</p>` : ''}
      <div class="row"><button type="button" data-net="leave">離開房間</button><button type="button" class="${me && me.rd ? '' : 'pri'}" data-net="ready">${me && me.rd ? '取消準備' : '準備'}</button>${host ? `<button type="button" class="pri" data-net="start" ${why ? 'disabled data-off="1"' : ''}>開始對局（${total} 人）</button>` : ''}</div>
      <div class="row"><button type="button" data-net="rank">🏆 排行榜</button></div>`);
  }
  function lobbyWait() { S.screen = 'wait'; modal('<h2>對局進行中</h2><p>這局已經開始了，請等下一局。</p><div class="row"><button type="button" data-net="leave">離開房間</button></div>'); }

  /* ───────── 對局 ───────── */
  const view = () => { const g = S.room.g, me = O.seatOf(g, uid), n = g.seats.length; return { g, me, n, loc: (s) => (s - me + n) % n, seat: (i) => (me + i) % n }; };
  function actText(l) {
    if (!l) return '';
    if (l.a === 'play') return (l.brk ? `拆${l.brk}・` : '') + `出${l.n}`;
    return { draw: '抽牌', timeout: '逾時抽牌', pass: '跳過' }[l.a] || '';
  }
  function game() {
    const { g, me, n, loc, seat } = view();
    const key = S.rid + ':' + g.gid + ':' + g.seed;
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
    if (!S.rec.has(key)) { S.rec.add(key); net.record(S.rid, g).catch(() => {}); }   /* 每台都記：以對局 key 去重 */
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
    const el = $('#netbar'); if (!el || !S.rid) return;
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
    const html = `<b class="code" title="房間">${esc(O.roomName(S.rid))}</b>${cfg ? `<span class="rule">${cfgText(cfg)}</span>` : ''}${left}${msg}`;
    if (el.dataset.h !== html) { el.innerHTML = html; el.dataset.h = html; }
  }

  /* ───────── 每 250ms：倒數、電腦出牌（房主）、逾時、斷線提示、接任房主 ───────── */
  function tick() {
    if (!net || !S.using) return;
    const now = net.now();
    if (S.presReady && S.roomsReady) autoClean(now);
    if (!S.rid) {                                                            /* 大廳：有人上線／離線時更新房間卡片 */
      if (S.screen === 'list' && S.presReady) { const sig = offSig(); if (sig !== S.sig) { S.sig = sig; list(); } }
      return;
    }
    if (!S.room) return;
    const r = S.room;
    if (!S.presReady) { bar(); return; }                                      /* 在線名單還沒讀到前，不判斷任何人斷線 */
    claimHostIfNeeded(r, now);
    if (r.st === 'lobby') { if (S.screen === 'lobby') { const sig = offSig(); if (sig !== S.sig) { S.sig = sig; roomView(); } } bar(); return; }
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
        net.act(S.rid, uid, { t: 'timeout', v: g.v }).then((x) => { if (!x.ok && x.code !== 'STALE') S.toV = -1; if (x.ok && mine) toast('時間到，已自動抽一張牌。'); });
      }
    }
    if (isHost()) askHost(g, now);
  }
  /** 誰在線／離線的摘要：變了才重畫 */
  function offSig() {
    return O.ROOMS.map(({ id }) => { const room = S.rooms[id]; return room ? O.members(room).map((u) => u + (offNow(id, u) ? 0 : 1)).join() : ''; }).join('|');
  }
  /** 清理（比照五子棋／花牌由看大廳的裝置執行）：大廳離線超過 90 秒的人移出、空房刪除、對局中全員離線 2 分鐘收房、殘留的在線紀錄刪除 */
  function autoClean(now) {
    for (const { id } of O.ROOMS) {
      if (S.clean[id] > now) continue;
      const room = S.rooms[id], p = pres(id);
      const inRoom = (u) => !!room && (!!room.mem[u] || (!!room.g && room.g.seats.some((x) => x.uid === u)));
      const leftover = Object.keys(p).some((u) => !inRoom(u) && (!p[u] || p[u].on !== true));
      if ((room && O.cleanup(room, now, p).ok) || leftover) { S.clean[id] = now + 8000; net.cleanup(id).catch(() => {}); }
    }
  }
  async function driveBot(g, backup) {
    const s = g.turn, st = g.seats[s];
    if (st.ctl !== 'b' || S.botV === g.v) return;
    const v0 = g.v; S.botV = v0;
    const vw = { table: g.table, hand: g.hands[s], iceBroken: g.ice[s], iceBreakPoints: g.iceBreakPoints };
    let mv;
    try { [mv] = await Promise.all([UI.botMove(vw, st.lv || 'mid'), sleep(800 + Math.random() * 700)]); } catch (_) { mv = { action: 'draw' }; }
    if (!S.room || !S.room.g || S.room.g.v !== v0 || (!backup && !isHost())) return;
    const send = (m) => net.act(S.rid, uid, { t: 'bot', v: v0, mv: m && m.action === 'play' ? { action: 'play', table: m.table, hand: m.hand } : { action: 'draw' } });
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
    net.act(S.rid, uid, { t: 'claimHost' }).then((x) => { if (x.ok) toast('房主斷線，你暫時接任房主。'); });
  }

  /* ───────── 排行榜 ───────── */
  /* 排行榜比照站上其他遊戲的季度榜：只列本季；上方是季別列（第幾季・倒數幾天＋「🏆 歷屆前三」名人堂），
     上一季前三名在名字前掛 🥇🥈🥉；名次牌面用共用的 rank_medals.css。換季後新的一季從零開始，舊季保留在名人堂。 */
  /** 排行榜；from='home' 表示從主目錄「戰功彪炳」進來，返回主目錄 */
  async function showRank(from) {
    const back = from === 'home' && !S.rid ? 'home' : S.rid ? (S.room && S.room.st === 'play' && S.room.g && S.room.g.status === 'finished' ? 'over' : S.room && S.room.st === 'lobby' ? 'lobby' : 'game') : 'list';
    S.screen = 'rank';
    modal(`<h2>🏆 ${back === 'home' ? '戰功彪炳' : '線上對決排行榜'}</h2><p class="sum">積分＝本季每局零和得失分累計（贏家拿走其他人剩牌點數）；同分比勝場。</p><div id="rkRank"><p>讀取中…</p></div><div class="row"><button type="button" class="pri" data-net="back" data-b="${back}">${back === 'home' ? '返回主目錄' : '返回'}</button></div>`, back !== 'game');
    if (!ready()) { $('#rkRank').innerHTML = '<p>連線元件尚未載入。</p>'; return; }
    try {
      const list = await net.top(50), el = $('#rkRank'); if (!el) return;
      const medal = (i) => 'medal m' + (i < 3 ? i + 1 : i < 5 ? 4 : 5);
      el.innerHTML = list.length ? `<table class="res rank"><tr><th>#</th><th>玩家</th><th>積分</th><th>勝場</th><th>對局</th><th>勝率</th></tr>${list.map((x, i) => `<tr class="${medal(i)}${x.id === uid ? ' me' : ''}"><td>${i + 1}</td><td class="rk-nm">${esc(O.cleanName(x.n))}</td><td>${x.p}</td><td>${x.w}</td><td>${x.g}</td><td>${O.winRate(x)}%</td></tr>`).join('')}</table>` : '<p>本季還沒有人上榜，打完一局線上對決就能上榜！</p>';
      if (window.JutorSeason) window.JutorSeason.decorate(el, 'rummikub', 'online');
    } catch (e) {
      const el = $('#rkRank'); if (el) el.innerHTML = `<p>${/permission/i.test(String(e && e.message || e)) ? '排行榜尚未開通（資料庫權限）。' : '目前連不上排行榜，請稍後再試。'}</p>`;
    }
  }

  /* ───────── 轉接給 rummikub_ui.js ───────── */
  const adapter = {
    play: (next) => net.act(S.rid, uid, { t: 'play', v: S.room.g.v, table: next.table, hand: next.hand }),
    draw: () => net.act(S.rid, uid, { t: 'draw', v: S.room.g.v }),
    toast,
    menu() {
      if (!S.room || S.room.st === 'lobby') return roomView();
      const g = S.room.g, playing = g && g.status === 'playing', host = isHost();
      modal(`<h2>${esc(O.roomName(S.rid))}</h2><p>${cfgText({ ice: g.iceBreakPoints, tl: g.tl })}</p>
        ${playing ? '<p>對局中離開：座位保留 30 秒，期間在大廳按「回到對局」就能接著打；超過 30 秒由房主決定怎麼處理。</p>' : ''}
        <div class="row">${playing ? '<button type="button" class="pri" data-net="close">繼續對局</button>' : ''}<button type="button" data-net="${playing ? 'away' : 'leave'}">離開房間</button>${playing && host ? '<button type="button" data-net="abort">結束對局</button>' : ''}</div>`, false);
    },
  };

  /* ───────── 按鈕 ───────── */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-do="online"],[data-net]'); if (!b || b.disabled) return;
    const a = b.dataset.do === 'online' ? 'open' : b.dataset.net;
    switch (a) {
      case 'open': return open();
      case 'home': quit(); return UI.showHome();
      case 'name': { if (!takeName()) return; return list(); }
      case 'rename': return nameForm();
      case 'join': return busy(() => join(b.dataset.r));
      case 'ready': return busy(async () => { const me = S.room && S.room.mem[uid]; const x = await net.ready(S.rid, uid, !(me && me.rd)); if (!x.ok) toast(x.msg); });
      case 'rank': return showRank();
      case 'back': { const to = b.dataset.b; S.screen = ''; if (to === 'home') { if (!S.rid) quit(); return UI.showHome(); } if (to === 'list') return list(); if (to === 'lobby' && S.room && S.room.st === 'lobby') return roomView(); if (S.room && S.room.g) { S.overKey = ''; return game(); } return UI.closeModal(); }
      case 'close': return UI.closeModal();
      case 'cfg': { let v; try { v = JSON.parse(b.dataset.v); } catch (_) { return; } const patch = { [b.dataset.k]: v }; return busy(() => setCfg(patch)); }
      case 'fill': { const k = +b.dataset.v; return busy(() => setCfg(k ? { fill: true, bots: k } : { fill: false })); }
      case 'kick': return busy(async () => { const x = await net.kick(S.rid, uid, b.dataset.u); if (!x.ok) toast(x.msg); });
      case 'start': return busy(async () => { const x = await net.start(S.rid, uid); if (!x.ok) toast(x.msg); });
      case 'leave': return busy(() => exit('', false));
      case 'away': return busy(() => exit('已暫時離開，30 秒內在大廳按「回到對局」就能接著打。', true));
      case 'abort': return modal(`<h2>結束對局？</h2><p>本局不計入排行榜。</p><div class="row"><button type="button" class="pri" data-net="close">繼續對局</button><button type="button" data-net="abortyes">確定結束</button></div>`, false);
      case 'abortyes': return busy(async () => { const x = await net.act(S.rid, uid, { t: 'abort' }); if (!x.ok) toast(x.msg); });
      case 'next': return busy(async () => { const x = await net.act(S.rid, uid, { t: 'next' }); if (!x.ok) toast(x.msg); });
      case 'reclaim': return busy(async () => { const x = await net.act(S.rid, uid, { t: 'reclaim' }); toast(x.ok ? '座位收回來了，輪到你時就能出牌。' : x.msg); });
      case 'decide': return busy(async () => {
        const x = await net.act(S.rid, uid, { t: 'decide', seat: +b.dataset.s, choice: b.dataset.c });
        S.asking = -1; UI.closeModal();
        if (!x.ok) toast(x.msg);
      });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    if (e.target && e.target.id === 'rkName') { if (takeName()) list(); }
  });
  async function setCfg(patch) {
    const x = await net.setCfg(S.rid, uid, patch);
    if (!x.ok) { toast(x.msg); return; }
    LS.set('rk_net_cfg', JSON.stringify(x.room.cfg));
  }

  /* 連線元件（ES module）比這支晚載入：好了之後，如果有沒打完的房間就直接帶到線上選單 */
  /* 連線元件（ES module）比這支晚載入：有沒打完的連線對局就優先帶回房間（勝過主目錄），不在房裡就留在主目錄 */
  window.addEventListener('rknet-ready', () => { net = window.RKNet; if (LS.get(ROOM_KEY) && !UI.online && (!UI.state.G || UI.state.phase === 'idle')) open(true); });
  if (window.RKNet && LS.get(ROOM_KEY)) setTimeout(() => open(true), 0);

  window.JutorRummikubOnline = { open, showRank, get uid() { return uid; }, get state() { return S; }, toast };
})();
