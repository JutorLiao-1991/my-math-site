/* 黑白棋、西瓜棋、十字戲共用的線上對決畫面：取名字 → 大廳三間房 → 房間準備 → 對局 → 回房間再來一局。
   作法比照鳩特拉密與鳩特花牌；規則與房間狀態機在 board_online_core.js，連線在 board_net.js。
   host（各遊戲提供）：begin(g, 我的位置)、load(g) 直接擺到最新局面、apply(一步) 演出一步並回傳 Promise、log() 目前畫面上的紀錄、
        same(重播結果)（選用）：畫面上的局面和房間紀錄是不是同一個、
        tejiu（選用，只有十字戲）：特鳩模式的 {rules 規則引擎, gate() 開放期間與 GM, allowed() 看不看得到開關, wish() 開房時預設要不要開, online(net), tag, note, cards(), theme(開)}。
        end(g) 顯示結算、reset() 回到選單前的空棋盤、render() 重畫、emojiId(座位)、menu() 主選單、confirm(標題, 內文, 動作, 按鈕)。 */
window.BoardOnline = function (cfg) {
  'use strict';
  const { S, key, engine, host, tejiu: TJ } = cfg, { tr, langs } = S; // tr、langs：十字戲的介面語言，只影響這台畫面上的字，不寫進房間
  const O = window.BoardOnlineCore.create(key, engine, TJ && TJ.rules), gate = () => TJ ? TJ.gate() : null, { $, LS } = S, duel = O.duel, stepLen = duel ? 2 : 1;
  const store = { get(k) { try { return localStorage.getItem('bg_' + k) || ''; } catch (e) { return ''; } }, set(k, v) { try { localStorage.setItem('bg_' + k, v); } catch (e) { /* 無法儲存就只用這一次 */ } } };
  let uid = store.get('uid'); if (!/^u[a-z0-9]{8,24}$/.test(uid)) { uid = 'u' + Array.from({ length: 16 }, () => Math.floor(Math.random() * 36).toString(36)).join(''); store.set('uid', uid); }
  let NET = null, active = false, view = '', rid = '', rooms = null, pres = {}, conn = true, seen = null, cur = 0, ended = 0, pending = 0, chain = Promise.resolve(), pumping = false, showing = null, dirty = false, timer = 0, slow = 0, busy = false, notice = '', html = '', waitDrop = 0, asking = -1, last = {}, oops = ''; const PLAY_MS = 12000; // 一步最久演多久，正常不超過 5 秒
  function badName(v) { const t = String(v).normalize('NFKC').toLowerCase().replace(/[\s._\-~*+=#^%&/\\,，。．、·'"`()（）[\]{}<>《》「」『』:：;；?？\u200b]/g, ''); return /幹你|幹妳|靠北|靠杯|靠夭|操你|雞巴|雞掰|機掰|智障|白癡|白痴|腦殘|去死|死全家|婊|賤人|他媽|你媽|媽的|三小|北七|王八|廢物|畜生|做愛|強姦|陰莖|陰道|色情|屁眼|fuck|fuk|fck|shit|bitch|cunt|dick|pussy|asshole|bastard|nigg|retard|porn|penis|vagina|stfu|kys/i.test(t); }
  const myName = () => { const n = O.cleanName(store.get('name')); return n && !badName(n) ? n : ''; };
  const room = () => rid && rooms ? rooms[rid] : null, presIn = () => pres[rid] || {};
  /* 同一件事短時間內只送一次 */
  const once = (k, ms, fn) => { const t = Date.now(); if (last[k] && t - last[k] < ms) return; last[k] = t; fn(); };
  /* 內容有變才重畫，避免正要按的按鈕被換掉 */
  function box(h) { if (S.modalOpen() && $('modal').className === 'net') { if (h !== html) $('box').innerHTML = html = h; } else { html = h; S.modal(h, 'net'); } }
  /* 有人繞過畫面送出不合規則的步法（或兩邊網頁版本不同）：這局作廢，回到房間，可以重新開始 */
  function broken(r) { if (ended === r.g.gid) return; cur = ended = r.g.gid; view = 'room'; notice = ''; S.mode(''); S.clock(null); host.reset(); S.toast(tr('有一步棋不合規則，這局不算。請重新整理後再開一局')); }
  const sorry = msg => { view = 'sorry'; box(`<h2 id="modalTitle">${tr('線上對決')}</h2><p>${tr(msg)}</p><div class="actions"><button data-act="netquit">${tr('回選單')}</button><button class="pri" data-act="netretry">${tr('再試一次')}</button></div>`); };

  /* ---------- 進出 ---------- */
  async function open(back) {
    active = true; view = 'wait'; rooms = null; box(`<h2 id="modalTitle">${tr('線上對決')}</h2><p>${tr(back ? '正在回到剛才的房間…' : '正在連線…')}</p><div class="actions"><button data-act="netquit">${tr('返回')}</button></div>`);
    clearTimeout(slow); slow = setTimeout(() => { if (active && view === 'wait') sorry('連不上伺服器，請檢查網路。'); }, 12000);
    try { NET = await window.BoardNet.load(O); } catch (e) { if (active) sorry('連線元件載入失敗，請檢查網路。'); return; }
    if (!active) return; NET.use(); if (TJ) TJ.online(NET);
    NET.watchConn(v => { conn = v; if (active) tick(); });
    NET.watchPres(p => { pres = p; if (active) { emojis(); refresh(); } });
    NET.watchRooms((r, err) => { if (!active) return; if (!r) return sorry(err.msg); rooms = r; if (view === 'wait') first(back); refresh(); });
    clearInterval(timer); timer = setInterval(tick, 250);
  }
  const isMine = r => !!r && (!!r.mem[uid] || (r.st === 'play' && O.seatOf(r.g, uid) >= 0));
  function first(back) { if (back) { if (isMine(rooms[back])) return enter(back); LS.del('room'); quit(); return S.toast(tr('剛才的房間已經關閉了')); } myName() ? lobby() : form(); }
  function quit() { active = false; view = ''; clearInterval(timer); clearTimeout(slow); if (NET) NET.release(); S.mode(''); S.clock(null); host.reset(); host.menu(); }
  async function enter(id) {
    if (busy) return; busy = true; const r = await NET.join(id, uid, myName() || '玩家', { ...LS.get('cfg', {}), ...(TJ && TJ.wish() ? { tj: O.TJV } : {}) }, gate()); busy = false; if (!active) return;
    if (!r.ok) { S.toast(tr(r.msg)); return lobby(); }
    /* view 要先設好：標記在線會立刻觸發回呼，那時就可能已經進到對局畫面 */
    rid = id; view = 'room'; rooms[id] = r.room; cur = ended = 0; seen = null; last = {}; waitDrop = 0; asking = -1; LS.set('room', id); NET.presence(id, uid); refresh();
  }
  function out() { const id = rid; rid = ''; cur = 0; notice = ''; LS.del('room'); NET.unpresence(id, uid, true); S.mode(''); S.clock(null); host.reset(); }
  async function leave() { const id = rid; if (!id || busy) return; busy = true; const r = await NET.leave(id, uid); busy = false; if (!r.ok) return S.toast(tr(r.msg)); rooms[id] = r.room; out(); lobby(); }

  /* ---------- 名字、大廳、房間 ---------- */
  function form(err = '', v = myName()) { view = 'name'; oops = err; box(`${langs()}<h2 id="modalTitle">${tr('你的名字')}</h2><p>${tr`朋友會在房間裡看到這個名字，最多 ${O.LIMITS.nameMax} 個字。`}</p><input id="netName" maxlength="${O.LIMITS.nameMax}" autocomplete="off" aria-label="${tr('你的名字')}" value="${v}"><p class="warn" role="alert">${tr(err)}</p><div class="actions"><button data-act="${myName() ? 'netlobby' : 'netquit'}">${tr('返回')}</button><button class="pri" data-act="netname">${tr('進入大廳')}</button></div>`); $('netName').focus(); }
  function saveName() { const v = O.cleanName($('netName').value); if (!v) return form('請輸入名字。'); if (badName(v)) return form('名字含有不適當的字詞，請換一個。'); store.set('name', v); lobby(); }
  function lobby() { view = 'lobby'; refresh(); }
  function paintLobby() {
    if (TJ) TJ.theme(false);
    box(`${langs()}<div class="net-head"><h2 id="modalTitle">${tr('線上對決')}</h2><button data-act="netrename">${myName()}${tr('・改名')}</button></div><p>${tr('和朋友約好同一間房，先進去的人當房主。')}</p>
      <ul class="rooms">${O.ROOMS.map(({ id, name }, i) => { const r = rooms[id], us = r ? O.playersIn(r) : [], full = !!r && us.length >= O.max, mine = isMine(r), st = !r ? ['empty', '空房'] : r.st === 'play' ? ['play', '對戰中'] : full ? ['full', '已滿'] : ['wait', '等人中'], names = us.map(u => nick(u, r.mem[u] ? r.mem[u].n : (r.g.seats.find(s => s.uid === u) || {}).n)).join('、');
      return `<li><button class="room ${st[0]}" data-act="netjoin" data-rid="${id}" ${r && !mine && (full || r.st === 'play') ? 'disabled' : ''}><i class="room-no" aria-hidden="true">${i + 1}</i><b>${tr(name)}${O.isTj(r) ? TJ.tag : ''}</b><span class="room-tag">${tr(st[1])}</span><small>${r ? tr`${us.length}／${O.max} 人：` + names : tr('進去就是房主')}</small></button></li>`; }).join('')}</ul>
      <div class="actions"><button data-act="netquit">${tr('回選單')}</button></div>`);
  }
  const TL = t => t ? tr`每步 ${t} 秒` : tr('不限時間'), where = () => tr(O.roomName(rid));
  /* 名字照玩家取的顯示；只有系統替舊版頁面放的佔位名字（tejiuroom）要翻譯 */
  const nick = (u, n) => /^utejiuroom\d$/.test(u) ? tr(n) : n;
  function paintRoom(r) {
    const us = O.members(r), host1 = r.host === uid, now = NET.now(), c = r.cfg, me = r.mem[uid] || {}, on = u => u === uid || !O.isOff(presIn(), u, now), all = us.length >= (duel ? 2 : 1) && us.every(u => r.mem[u].rd), bots = duel ? 0 : Math.max(0, c.total - us.length), tj = O.isTj(r); if (TJ) TJ.theme(tj);
    const pick = (k, list) => `<div class="opts">${list.map(([v, t]) => `<button data-act="netset" data-k="${k}" data-v="${v}" aria-pressed="${String(c[k] ?? 0) === String(v)}">${t}</button>`).join('')}</div>`;
    const RUSH = tr('沒有棋子可動時，該回合必擲出 6；出發後換下一位，不再擲骰。'), FIRST = { r: '隨機', h: '房主先', g: '對手先' }, LV = ['嬰兒', '青年', '大師'].map(x => tr(x)), LUCK = ['嬰兒鳩特骰骰子的運氣非常差。', '青年鳩特骰骰子的運氣比較差。', '大師鳩特骰骰子的運氣正常。'].map(x => tr(x)), ON = [[1, tr('開')], [0, tr('關')]];
    box(`${langs()}<div class="net-head"><h2 id="modalTitle">${where()}${tj ? TJ.tag : ''}</h2><span class="room-tag">${tr`${us.length}／${O.max} 人`}</span></div>
      <ul class="mates">${us.map(u => `<li class="${r.mem[u].rd ? 'rd' : ''}"><b>${nick(u, r.mem[u].n)}</b>${u === r.host ? `<em>${tr('房主')}</em>` : ''}${u === uid ? `<em>${tr('你')}</em>` : ''}<span>${tr(!on(u) ? '離線' : r.mem[u].rd ? '準備好了' : '還沒準備')}</span>${host1 && u !== uid ? `<button data-act="netkick" data-u="${u}">${tr('移出')}</button>` : ''}</li>`).join('')}
        ${us.length < O.max ? `<li class="none">${duel ? '等對手加入，請朋友進「' + O.roomName(rid) + '」' : bots ? tr`空位由 ${bots} 位電腦補上，朋友也可以再加入` : tr('朋友還可以加入')}</li>` : ''}</ul>
      ${TJ ? tejiuRow(c, host1) : ''}${host1 ? `${duel ? `<h3>誰先手</h3>${pick('first', Object.entries(FIRST))}` : `<h3>${tr('這局幾人')}</h3>${pick('total', [2, 3, 4].map(n => [n, tr`${n} 人`]))}<h3>${tr('電腦程度')}</h3>${pick('lv', LV.map((t, i) => [i, t]))}<p class="note">${LUCK[c.lv]}</p><h3>${tr('即刻出發')}</h3>${pick('rush', ON)}<p class="note">${RUSH}</p>`}<h3>${tr('每步時間')}</h3>${pick('tl', O.TIME_OPTS.map(t => [t, t ? tr`${t} 秒` : tr('不限')]))}`
        : `<p class="note">${tr`房主設定：${duel ? FIRST[c.first] + (c.first === 'r' ? '先手' : '手') : tr`${Math.max(c.total, us.length)} 人局、電腦${LV[c.lv]}`}・${TL(c.tl)}。設定一改，就要重新按準備。`}</p>${duel ? '' : `<p class="note">${LUCK[c.lv]}</p><p class="note">${tr('即刻出發：')}${c.rush ? tr('開。') + RUSH : tr('關。')}</p>`}`}
      <div class="actions"><button data-act="netleave">${tr('離開房間')}</button><button class="${me.rd ? '' : 'pri'}" data-act="netready">${tr(me.rd ? '取消準備' : '準備')}</button>${host1 ? `<button class="pri" data-act="netstart" ${all ? '' : 'disabled'}>${tr('開始對局')}</button>` : ''}</div>
      <p class="note">${tr(all ? (host1 ? '大家都準備好了，可以開始。' : '等房主開始。') : host1 ? '大家都按「準備」後，房主就能開始。' : '')}</p>`);
  }
  /* 特鳩模式：房主決定開或關，其他人跟著房間。開關只給開放期間內的玩家與 GM；已經是特鳩房的，每個人都看得到 */
  function tejiuRow(c, host1) {
    const link = `<button class="tjlink" data-act="netcards">${tr`看 ${TJ.rules.IDS.length} 張功能卡與規則`}</button>`;
    if (host1 && (c.tj || TJ.allowed())) return `<h3>${tr('特鳩模式')}</h3><div class="opts">${[[c.tj || O.TJV, tr('開')], [0, tr('關')]].map(([v, t]) => `<button data-act="netset" data-k="tj" data-v="${v}" aria-pressed="${(c.tj || 0) === v}">${t}</button>`).join('')}</div><p class="note">${c.tj ? TJ.note + link : tr('節慶企劃：每 3 回合抽功能卡整對手。')}</p>`;
    return c.tj ? `<p class="note"><b>${tr('特鳩模式：開。')}</b>${TJ.note}${link}</p>` : '';
  }
  function refresh() {
    if (!active || !rooms || busy) return;
    if (rid) {
      const r = room(); if (!isMine(r)) { out(); lobby(); return S.toast(tr(r ? '你已經不在這個房間了' : '房間已經關閉了')); }
      if (r.g && (r.st === 'play' || cur === r.g.gid)) game(r); if (view === 'room') paintRoom(r);
    } else if (view === 'lobby') paintLobby();
  }

  /* ---------- 對局：伺服器上的紀錄是唯一標準，畫面照著一步一步演出 ---------- */
  function game(r) {
    if (r.g.why === 'void' || !O.verify(r.g)) return broken(r);
    if (cur !== r.g.gid) { cur = r.g.gid; view = 'game'; dirty = false; showing = null; asking = -1; S.hideModal(); host.begin(r.g, O.seatOf(r.g, uid)); tools(r.g); }
    pump();
  }
  const tools = g => S.mode('net', `${duel ? '<button data-act="netresign">認輸</button>' : ''}<button data-act="rules">${tr('規則')}</button>${g.tj ? `<button data-act="netcards">${tr('功能卡')}</button>` : ''}<button data-act="netmenu">${tr('房間')}</button>`);
  /* 換了介面語言：把目前的畫面換掉就好。名字打到一半的留著；不碰連線、不送任何東西 */
  function relang() {
    if (!active) return; if (view === 'name') return form(oops, O.cleanName($('netName').value)); if (view === 'lobby' || view === 'room') return refresh();
    const r = room(); if (view === 'game' && r && r.g) { tools(r.g); if (S.modalOpen() && $('modal').querySelector('[data-net=menu]')) action('netmenu'); }
  }
  /* 防凍結：等一步演完。中途出錯或太久沒演完，就改成直接擺到最新局面，同步流程不能停在這裡 */
  async function played(f) {
    let t = 0; try { await Promise.race([Promise.resolve().then(f), new Promise((_, no) => { t = setTimeout(() => no(new Error('演出逾時')), PLAY_MS); })]); } catch (e) { dirty = true; console.warn('線上對決：這一步沒有演完，重新載入', e.message); } clearTimeout(t);
  }
  async function pump() {
    if (pumping) return; pumping = true; const id = cur; let healed = false;
    for (;;) {
      if (showing) { const p = showing; await played(() => p); if (showing === p) showing = null; continue; } // 自己剛走的一步還在演：演完才能接下一步，不然會套到舊局面上
      const r = room(); if (!r || !r.g || cur !== id || r.g.gid !== id || view !== 'game' || !O.verify(r.g)) break; const g = r.g, L = host.log();
      if (g.log === L && !dirty) { if (pending || healed || !host.same || host.same(O.replay(g))) break; healed = dirty = true; console.warn('線上對決：畫面和房間紀錄對不上，重新載入'); } // 防凍結：步數一樣、局面卻不同
      if (L.startsWith(g.log) && pending) break; // 自己剛走的一步還在路上
      if (dirty || !g.log.startsWith(L) || g.log.length - L.length > stepLen * 8) { dirty = false; host.load(g); continue; } // 對不上或落後太多：直接擺到最新
      await played(() => host.apply(g.log.substr(L.length, stepLen), g));
    }
    pumping = false; const r = room(); if (!active || !r || !r.g) return; if (cur !== id) { if (cur && view === 'game') pump(); return; } if (!O.verify(r.g)) return; host.render(r.g);
    if (r.g.status === 'finished' && ended !== id && !pending) { ended = id; S.clock(null); host.end(r.g); }
  }
  /** 自己走了一步：畫面已經先動了，再送出去；伺服器不接受就回到伺服器的局面。done 是這一步的演出（Promise），演完才會接著演別人的 */
  function send(m, n, done) {
    if (done) { showing = done; done.catch(() => { }); }
    pending++; const id = rid, gid = cur; chain = chain.then(() => NET.act(id, uid, { t: 'move', m, n })).catch(() => ({ ok: false, msg: '連線失敗，請稍後再試。' })).then(x => {
      pending--; if (rid !== id || cur !== gid) return; if (!x.ok) { dirty = true; S.toast(tr(x.msg)); } else if (x.room && x.room.g && (!room() || !room().g || x.room.g.log.length >= room().g.log.length)) rooms[id] = x.room; refresh();
    });
  }
  async function act(a, quiet) { const x = await NET.act(rid, uid, a); if (!x.ok && !quiet) S.toast(tr(x.msg)); return x; }
  function tick() {
    if (!active || !rooms || !NET) return; const now = NET.now();
    if (O.untagged(room(), uid)) once('tag', 5000, () => NET.join(rid, uid, room().mem[uid].n, null, gate()));
    if (TJ) tejiuTick(now);
    if (!rid) { if (view === 'lobby' && conn) for (const { id } of O.ROOMS) if (rooms[id] && O.cleanup(rooms[id], now, pres[id] || {}).ok) once('clean' + id, 5000, () => NET.cleanup(id)); return; }
    const r = room(); if (!r) return; if (view === 'room') paintRoom(r);
    const rank = O.playersIn(r).filter(u => !O.isOff(presIn(), u, now)).indexOf(uid);
    if (conn && r.host !== uid && O.offLong(presIn(), r.host, now) && r.mem[uid]) once('claim', 4000, () => act({ t: 'claimHost' }, true));
    let say = conn ? '' : tr('連線中斷，正在重新連線…');
    if (r.st === 'play' && cur === r.g.gid) {
      const g = r.g, v = O.replay(g), n = O.steps(g), me = O.seatOf(g, uid), turn = v && g.seats[v.turn]; if (!O.verify(g)) return conn && once('void', 3000, () => act({ t: 'void' }, true));
      S.clock(g.dl ? Math.min(g.tl || 999, Math.max(0, Math.ceil((g.dl - now) / 1000))) : null); // 期限含過場動畫的時間，不顯示超過設定的秒數
      if (view === 'game' && !pumping && !pending && g.log !== host.log()) pump(); // 防凍結：沒有新的通知進來，畫面也要自己追上
      if (conn) {
        if (g.dl && now > g.dl + (v.turn === me ? 200 : 1800 + rank * 700)) once('late' + n, 3000, () => act({ t: 'timeout', n }, true));
        if (turn.ctl === 'b' && (r.host === uid ? !pumping && now - g.ts > 700 : now - g.ts > O.LIMITS.botBackupMs + rank * 1200)) once('bot' + n, 3000, () => act({ t: 'bot', n }, true));
        if (me >= 0 && g.seats[me].ctl === 'b') once('back', 3000, () => act({ t: 'reclaim' }, true).then(x => { if (x.ok) S.toast(tr('你離線時由電腦代走，現在換你接手')); })); else if (me >= 0 && O.held(g, me)) once('back', 3000, () => act({ t: 'unhold' }, true));
      }
      const gone = O.dropInfo(g, presIn(), now).filter(d => d.uid !== uid);
      if (asking >= 0 && !gone.some(d => d.seat === asking)) { if (S.modalOpen() && $('modal').className === 'drop') { S.hideModal(); S.toast(tr`${g.seats[asking].n} 回來了`); } asking = -1; } // 還沒決定，對方就回來了
      if (gone.length && !say) { const d = gone[0]; say = d.hold ? tr`${d.n} 離線，先等對方回來。` : d.left ? tr`${d.n} 離線，再等 ${d.left} 秒。` : tr`${d.n} 離線太久了。`; if (d.ask && conn && now > waitDrop && !S.modalOpen() && (duel || r.host === uid)) askDrop(d); }
    }
    if (say !== notice) { notice = say; if (view === 'game') host.render(); }
  }
  /* 特鳩房的例行工作：進房後才認出是 GM 就補上標記；開放期間結束、GM 也不在了，房主的裝置把房間改回一般模式；定時報平安 */
  function tejiuTick(now) {
    const r = room(); if (!conn || !O.isTj(r)) return; const g = gate(), me = r.mem[uid];
    if (g.gm && me && !me.gm) once('gm', 5000, () => NET.join(rid, uid, me.n, null, g));
    else if (r.st === 'lobby' && r.host === uid && !O.tjCan(r, g.open)) once('shut', 4000, () => NET.setCfg(rid, uid, { tj: 0 }, g).then(x => { if (x.ok) S.toast(tr('特鳩模式目前沒有開放，房間改回一般模式')); }));
    const rank = O.playersIn(r).filter(u => !O.isOff(presIn(), u, now)).indexOf(uid); if (rank >= 0 && now - r.upd > O.LIMITS.beatMs + rank * 10000) once('beat', 8000, () => NET.beat(rid, uid));
  }
  function askDrop(d) {
    asking = d.seat;
    const pick = (v, text, cls = '') => `<button class="${cls}" data-act="netdecide" data-seat="${d.seat}" data-v="${v}">${text}</button>`;
    S.modal(`<h2 id="modalTitle">${tr`${d.n} 離線了`}</h2><p>${tr`已經超過 ${O.LIMITS.dropMs / 1000} 秒。`}${duel ? '' : tr('你是房主，')}${tr('請決定怎麼做。')}</p><div class="actions col">${pick('bot', tr('電腦先幫忙走，回來後再接手'), 'pri')}${pick('hold', tr('暫停，再等 30 秒'))}${pick('end', tr(duel ? '結束這局，算我獲勝' : '結束這局'))}</div>`, 'drop');
  }
  /* ---------- 表情：寫進自己的在線紀錄，每次覆寫同一格 ---------- */
  function emojis() {
    if (!rid || !NET) return; const x = O.newReactions(presIn(), seen, uid, NET.now()), r = room(); seen = x.seen; if (view !== 'game' || !r || !r.g) return;
    for (const { uid: u, e } of x.show) { const i = O.seatOf(r.g, u); if (i >= 0) S.react(host.emojiId(r.g.seats[i]), e); }
  }

  function action(a, el) {
    if (a === 'netopen') return open(); if (a === 'netretry') { if (NET) NET.release(); return open(LS.get('room', '')); } if (a === 'netquit') return quit(); if (!active) return;
    if (a === 'netname') return saveName(); if (a === 'netrename') return form(); if (a === 'netlobby') return lobby(); if (a === 'netjoin') return enter(el.dataset.rid);
    const r = room(); if (!r) return;
    const call = async p => { const x = await p; if (!x.ok) S.toast(tr(x.msg)); };
    if (a === 'netready') return call(NET.ready(rid, uid, !r.mem[uid].rd));
    if (a === 'netset') { const v = isNaN(el.dataset.v) ? el.dataset.v : Number(el.dataset.v); { const { tj, ...keep } = { ...r.cfg, [el.dataset.k]: v }; LS.set('cfg', keep); } return call(NET.setCfg(rid, uid, { [el.dataset.k]: v }, gate())); }
    if (a === 'netcards') { if (view === 'game') return S.modal(TJ.cards('close')); view = 'cards'; return S.modal(TJ.cards('netback'), 'tjcards'); } if (a === 'netback') { view = 'room'; return refresh(); }
    if (a === 'netkick') return call(NET.kick(rid, uid, el.dataset.u)); if (a === 'netstart') return call(NET.start(rid, uid, gate()));
    if (a === 'netroom') { view = 'room'; S.mode(''); S.clock(null); return refresh(); }
    if (a === 'netmenu') return S.modal(`${langs()}<h2 id="modalTitle" data-net="menu">${where()}</h2><p>${tr(r.st === 'play' ? '對局還在進行，時間會繼續走。' : '這局已經結束。')}</p><div class="actions"><button class="danger" data-act="${r.st === 'play' ? 'netleaveask' : 'netleave'}">${tr('離開房間')}</button><button class="pri" data-act="${r.st === 'play' ? 'close' : 'netroom'}">${tr(r.st === 'play' ? '回到對局' : '回房間')}</button></div>`);
    if (a === 'netleaveask') return host.confirm(tr('離開房間'), tr(duel ? '離開就算對手獲勝，確定要離開嗎？' : '離開後，你的棋子會交給電腦走，確定要離開嗎？'), 'netleave', tr('確定離開'));
    if (a === 'netleave') { S.hideModal(); return leave(); }
    if (a === 'netresign') return host.confirm('認輸', '確定要結束這盤對局嗎？', 'netresignyes', '確定認輸'); if (a === 'netresignyes') { S.hideModal(); return act({ t: 'resign' }); }
    if (a === 'netdecide') { S.hideModal(); waitDrop = NET.now() + 3000; return act({ t: 'decide', seat: Number(el.dataset.seat), choice: el.dataset.v }); }
  }
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'netName') saveName(); });
  return {
    O, open, action, send, badName, relang, get active() { return active; }, get uid() { return uid; }, get notice() { return notice; }, get gone() { const r = room(); return r && r.g ? r.g.seats.filter(s => s.k === 'h' && s.uid !== uid && O.isOff(presIn(), s.uid, NET.now())).map(s => s.p) : []; },
    /* 可以動手：沒有斷線、畫面已經追上伺服器 */
    free: () => active && conn && !pumping && !pending && !!room() && !!room().g && room().st === 'play' && room().g.log === host.log(),
    emoji: e => { if (active && rid && conn && cur) NET.react(rid, uid, e); },
    /* 重新整理後自動回到房間 */
    resume() { const id = LS.get('room', ''); if (!O.isRoomId(id)) return false; open(id); return true; },
    close() { if (view === 'game') S.hideModal(); }, menu() { if (view === 'game') action('netmenu'); }
  };
};
