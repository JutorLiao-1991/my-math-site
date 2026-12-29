/* 鳩特拉密「特鳩模式」的畫面：卡牌列、抽卡翻牌、用卡面板、用卡動畫、冰框、節慶配色。
   只負責顯示與收集選擇；牌局狀態在 rummikub_ui.js（單人）或房間（連線），規則在 rummikub_tejiu.js。
   一般模式（牌局沒有 tj）時，這裡的元素全部隱藏、配色也不套用。 */
(function () {
  'use strict';
  const C = window.RummikubCore, T = window.RummikubTejiu;
  const $ = (s) => document.querySelector(s);
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  /* 遊戲標題：特鳩模式把「特鳩」印章蓋在「鳩特」上；螢幕閱讀讀 aria-label */
  const title = (on) => (on ? '<span role="img" aria-label="鳩特拉密特鳩模式"><span class="tjold">鳩特<em class="tjtag">特鳩</em></span>拉密</span>' : '鳩特拉密');
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (_) { /* 不支援震動 */ } };
  const el = (id, cls) => { let e = document.getElementById(id); if (!e) { e = document.createElement('div'); e.id = id; if (cls) e.className = cls; e.hidden = true; document.body.appendChild(e); } return e; };
  const img = (c, cls) => `<img class="${cls || ''}" src="${T.imgOf(c)}" alt="${c === 'back' ? '特鳩卡背' : T.CARDS[c].name}" draggable="false">`;
  const ART = '<svg viewBox="0 0 956 936" aria-hidden="true"><use href="#jt"/></svg>';
  const JNAME = ['紅鬼牌', '黑鬼牌'];
  /* 沉睡中的鳩牌：牌角的鎖頭＋剩餘回合數（只畫在自己的手牌上，對手看不到） */
  const zzText = (k) => `鳩牌沉睡中，還剩 ${k} 回合`, zzTag = (k) => `<em class="zzt" aria-label="${zzText(k)}">🔒${k}</em>`;

  /** app：rummikub_ui.js 提供的接口 {G, phase, names(p), seatEl(p), face(id), use(a), pick(k), modal, closeModal, snd, sorted(ids), look() 依目前畫面套主題, home 主目錄是否開著} */
  let app = null, loaded = false, fxSeq = 0, pickKey = '', detT = 0, noteT = 0;
  let sh = null;                                           /* 用卡面板：{c, tile, t} */

  function preload() { if (loaded) return; loaded = true; for (const c of ['back', ...T.IDS]) { const i = new Image(); i.src = T.imgOf(c); } }
  function theme(on) {
    document.body.classList.toggle('tj', !!on);
    const t = $('#rkTitle'); if (t && !!t.querySelector('.tjtag') !== !!on) t.innerHTML = title(on);
    if (on) preload();
  }

  /* ───────── 每次重畫牌桌時更新 ───────── */
  function paint() {
    const G = app.G, tj = !app.home && G && G.tj, live = !!tj && G.status === 'playing';      /* 主目錄開著時，背景的牌局不顯示任何特鳩畫面 */
    app.look();
    const tray = $('#tjTray'); tray.hidden = !tj;
    el('tjIce').hidden = !(live && tj.frz[0]);
    if (!live) { hidePick(); if (sh) closeSheet(); }
    if (!tj) { clearFx(); return; }
    const left = T.EVERY - (tj.tc[0] % T.EVERY), full = tj.cards[0].length >= T.HAND, mine = app.phase === 'human';
    const cards = Array.from({ length: T.HAND }, (_, i) => {
      const c = tj.cards[0][i];
      return c ? `<button type="button" class="tjcard ${mine && !T.blocked(G, 0, c) ? 'ok' : ''}" data-tj="open" data-c="${c}" aria-label="${T.CARDS[c].name}：看說明">${img(c)}</button>` : '<span class="tjslot" aria-hidden="true"></span>';
    }).join('');
    const st = tj.frz[0] ? '❄ 你被凍結：只能出自己的組合或抽牌' : tj.skip[0] ? '⏭ 你的下一回合會被跳過' : T.immune(G, 0) ? '🛡 這一輪不會再被指定' : '';
    const html = `<div class="tjhand">${cards}</div><div class="tjinfo"><b>${full ? '已滿 3 張，先用掉才會再抽' : `再 ${left} 回合抽卡`}</b><span>${st || (tj.cards[0].length ? '點卡片看說明、使用' : '抽 2 張選 1 張')}</span></div>`
      + (G.players > 2 ? `<div class="tjdir" title="出牌方向">${tj.dir > 0 ? '→' : '←'}<small>出牌順序</small></div>` : '');
    if (tray.dataset.h !== html) { tray.innerHTML = html; tray.dataset.h = html; }
    if (live) offer();
    if (sh) drawSheet();
  }
  /** 對手名牌上的小標：功能卡張數（張數公開、內容不公開）、凍結、將被跳過、本輪已被指定 */
  function badge(p) {
    const G = app.G, tj = G.tj;
    if (!tj || G.status !== 'playing') return '';
    const s = [tj.frz[p] ? '❄' : '', tj.skip[p] ? '⏭' : '', !tj.frz[p] && !tj.skip[p] && T.immune(G, p) ? '🛡' : ''].join('');
    return `${s ? `<span class="tjs">${s}</span>` : ''}<span class="tjb"><img src="${T.imgOf('back')}" alt="功能卡" draggable="false">${tj.cards[p].length}</span>`;
  }

  /* ───────── 抽 2 選 1：卡背翻開，點一張收下 ───────── */
  function hidePick() { const e = el('tjPick'); if (!e.hidden) { e.hidden = true; e.innerHTML = ''; } pickKey = ''; }
  function offer() {
    const G = app.G, o = G.tj.offer, e = el('tjPick');
    if (!o || o.s !== 0 || app.phase !== 'human') return hidePick();
    const r = $('#hand').getBoundingClientRect();              /* 蓋到手牌上緣為止：選卡時看得到自己的手牌 */
    e.style.bottom = innerHeight > 520 ? Math.max(0, innerHeight - r.top) + 'px' : '0';
    const key = o.c.join() + G.tj.n; if (key === pickKey) return;
    pickKey = key;
    e.innerHTML = `<div class="tjpin"><h3>抽卡！選一張留下</h3><div class="tjtwo">${o.c.map((c, k) => `<button type="button" class="tjflip" data-tj="sel" data-k="${k}" aria-label="${T.CARDS[c].name}"><span class="tjin">${img('back', 'bk')}${img(c, 'ft')}</span></button>`).join('')}</div><p class="tjdesc" aria-live="polite">翻牌中…</p><button type="button" class="pri" data-tj="take" disabled>收下這張</button></div>`;
    e.hidden = false; app.snd('draw');
    [...e.querySelectorAll('.tjflip')].forEach((b, k) => setTimeout(() => { if (pickKey === key) { b.classList.add('open'); app.snd('tjflip'); if (k) e.querySelector('.tjdesc').textContent = '點一張看說明，再按「收下這張」'; } }, reduce ? 0 : 450 + k * 380));
  }

  /* ───────── 用卡面板：放大看卡圖與說明，選手牌、選對手後使用 ───────── */
  function closeSheet() { sh = null; if (document.querySelector('#modal .tjsheet')) app.closeModal(); }
  function open(c) { sh = { c, tile: null, t: null }; app.modal('<div class="tjsheet"></div>'); drawSheet(); }
  function drawSheet() {
    const box = document.querySelector('#modal .tjsheet'), G = app.G;
    if (!box || $('#modal').hidden) { sh = null; return; }
    const { c } = sh, def = T.CARDS[c], mine = app.phase === 'human';
    if (!G.tj.cards[0].includes(c)) return closeSheet();
    const why = !mine ? '輪到你時才能使用。' : T.WHY[T.blocked(G, 0, c)] || '';
    const ts = why ? [] : T.targets(G, 0, c);
    if (sh.t !== null && !ts.includes(sh.t)) sh.t = null;
    if (sh.t === null && ts.length === 1) sh.t = ts[0];
    if (sh.tile !== null && !G.hands[0].includes(sh.tile)) sh.tile = null;
    const top = box.scrollTop;
    const tiles = !why && def.tile ? `<p class="stp"><b>選一張手牌</b></p><div class="tjtiles">${app.sorted(G.hands[0]).map((id) => `<button type="button" class="${sh.tile === id ? 'on' : ''}" data-tj="tile" data-id2="${id}">${app.face(id, T.asleep(G, id))}</button>`).join('')}</div>` : '';
    const who = !why && def.target ? `<p class="stp"><b>指定${c === 'jiaohuan' ? '玩家' : '對手'}</b></p><div class="tjwho">${G.hands.map((h, i) => (i === 0 || (!h.length && !ts.includes(i)) ? '' : `<button type="button" class="${sh.t === i ? 'on' : ''}" data-tj="who" data-p="${i}" ${ts.includes(i) ? '' : 'disabled'}><b>${esc(app.names(i))}</b><small>${ts.includes(i) ? h.length + ' 張' : '🛡 這輪已被指定'}</small></button>`)).join('')}</div>` : '';
    const ok = !why && (!def.tile || sh.tile !== null) && (!def.target || sh.t !== null);
    box.innerHTML = `<div class="tjtop">${img(c, 'big')}<div><h2>${def.name}</h2><p>${def.desc}</p><p class="tjwarn">用卡後這回合直接結束，不能出牌也不能抽牌。</p></div></div>${why ? `<p class="tjwhy">${why}</p>` : tiles + who}
      <div class="row"><button type="button" class="pri" data-tj="use" ${ok ? '' : 'disabled'}>使用</button><button type="button" data-tj="close">關閉</button></div>`;
    box.scrollTop = top;
  }
  /** 八張卡一覽（開局設定、規則說明用） */
  const gallery = () => `<div class="tjgal">${T.IDS.map((c) => `<div>${img(c)}<b>${T.CARDS[c].name}</b><span>${T.CARDS[c].desc}</span></div>`).join('')}</div>`;
  const rulesHTML = () => `<p>每 3 個自己的回合抽 2 張功能卡、選 1 張留下，手上最多 3 張。<b>用卡那回合不能出牌也不能抽牌</b>，用完就換下一位。</p>
    <p>凍結、跳過、連抽、交換是指定型：同一位玩家一輪最多被指定一次（🛡）。</p>
    <p>召喚來的鳩牌會先沉睡（🔒 旁邊的數字是還剩幾回合）：<b>召喚那回合不算，之後你自己的 ${T.LOCK} 個回合都不能打出</b>，再下一回合才能用。被換到別人手上時，剩下的回合由新主人接著數。</p>${gallery()}`;

  /* ───────── 動畫 ───────── */
  function clearFx() { fxSeq++; const e = document.getElementById('tjFx'); if (e) { e.hidden = true; e.innerHTML = ''; } }
  const mid = (e) => { const r = e && e.getBoundingClientRect(); return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight * 0.8 }; };
  /** 從座位 a 飛到座位 b 的一個小東西 */
  function fly(box, html, a, b, delay = 0, ms = 700) {
    const d = document.createElement('div'), p = mid(a), q = mid(b); d.className = 'tjfly'; d.innerHTML = html; box.appendChild(d);
    d.animate([{ transform: `translate(${p.x}px,${p.y}px) translate(-50%,-50%) scale(.5)`, opacity: 0 }, { transform: `translate(${(p.x + q.x) / 2}px,${(p.y + q.y) / 2 - 40}px) translate(-50%,-50%) scale(1.25)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${q.x}px,${q.y}px) translate(-50%,-50%) scale(.8)`, opacity: 1 }], { duration: reduce ? 1 : ms, delay: reduce ? 0 : delay, fill: 'both', easing: 'cubic-bezier(.3,.7,.3,1)' });
  }
  const bk = `<span class="tjbk">${ART}</span>`;
  /**
   * 用卡動畫。ev = {s, c, t}（座位以我為 0），before／after 是用卡前後的牌局，用來算「我自己」看得到的結果（換到哪張牌）。
   * 別人換牌、交換時只看得到牌背，不洩漏內容。
   */
  async function fx(ev, before, after) {
    const my = ++fxSeq, box = el('tjFx'), live = () => my === fxSeq, ms = (x) => sleep(reduce ? Math.min(x, 500) : x);
    const { s, c, t } = ev, seat = (p) => (p === 0 ? $('#tjTray') : app.seatEl(p)), iAm = s === 0, hitMe = t === 0;
    const lost = before.hands[0].filter((id) => !after.hands[0].includes(id)), got = after.hands[0].filter((id) => !before.hands[0].includes(id));
    const face = (id) => app.face(id, T.asleep(after, id));
    box.className = 'c-' + c + (hitMe ? ' me' : '');
    box.innerHTML = `<div class="tjbig">${img(c)}</div><div class="tjsay"><b>${esc(iAm ? '你' : app.names(s))}</b> 使用「${T.CARDS[c].name}」${t > 0 || hitMe ? ` → <b>${esc(hitMe ? '你' : app.names(t))}</b>` : ''}</div>`;
    box.hidden = false; app.snd('tjuse'); buzz(hitMe ? [60, 40, 60] : 35);
    const big = box.querySelector('.tjbig'), a = mid(seat(s)), z = { x: innerWidth / 2, y: innerHeight * 0.42 };
    if (!reduce) big.animate([{ transform: `translate(${a.x - z.x}px,${a.y - z.y}px) scale(.12) rotate(-25deg)`, opacity: 0.2 }, { transform: 'scale(1.08) rotate(3deg)', opacity: 1, offset: 0.75 }, { transform: 'none', opacity: 1 }], { duration: 560, easing: 'cubic-bezier(.2,.9,.3,1)' });
    await ms(1450); if (!live()) return;
    const out = () => { big.classList.add('off'); };
    if (c === 'dongjie') {
      out(); app.snd('tjice'); buzz([20, 30, 20, 30, 90]);
      if (hitMe) { const ice = el('tjIce'); ice.hidden = false; ice.classList.remove('grow'); void ice.offsetWidth; ice.classList.add('grow'); }
      else { const e = seat(t); if (e) e.classList.add('frz'); for (let k = 0; k < 7; k++) fly(box, '<span class="tjsnow">❄</span>', seat(s), e, k * 70, 620); }
      await ms(1400);
    } else if (c === 'huanpai') {
      /* 麻將自摸式搓牌：牌先蓋著，拇指往下搓，牌面一點一點露出來，最後翻開 */
      out();
      const old = iAm && lost.length ? face(lost[0]) : bk, nw = iAm && got.length ? face(got[0]) : bk, d = document.createElement('div');
      d.className = 'tjrub' + (iAm ? '' : ' hid'); d.innerHTML = `<div class="old">${old}</div><div class="new">${nw}<span class="cover">${ART}</span><span class="thumb">👍</span></div>`; box.appendChild(d);
      await ms(450); if (!live()) return; d.classList.add('go'); app.snd('tjrub'); buzz([15, 60, 15, 60, 15, 60, 15]);
      await ms(1500); if (!live()) return; d.classList.add('done'); app.snd('tjget'); buzz(80);
      await ms(700);
    } else if (c === 'tiaoguo') { out(); app.snd('tjwhoosh'); fly(box, '<span class="tjsnow big">⏭</span>', seat(s), seat(t), 0, 800); await ms(1000); }
    else if (c === 'huizhuan') { out(); app.snd('tjwhoosh'); const d = document.createElement('div'); d.className = 'tjspin' + (after.tj.dir < 0 ? ' rev' : ''); d.textContent = '↻'; box.appendChild(d); await ms(1200); }
    else if (c === 'jiaohuan') {
      out(); app.snd('tjwhoosh');
      const mineIn = iAm || hitMe, give = mineIn && lost.length ? face(lost[0]) : bk, take = mineIn && got.length ? face(got[0]) : bk, o = iAm ? t : s;
      if (mineIn) { fly(box, give, seat(0), seat(o), 0, 1000); fly(box, take, seat(o), seat(0), 150, 1000); say(box, `你送出 ${give} 換來 ${take}`); }
      else { fly(box, bk, seat(s), seat(t), 0, 1000); fly(box, bk, seat(t), seat(s), 150, 1000); }
      await ms(1650);
    } else if (c === 'lianchou') {
      out(); const n = after.hands[t].length - before.hands[t].length, pool = $('#pool');
      for (let k = 0; k < n; k++) { fly(box, bk, pool, seat(t), k * 260, 650); setTimeout(() => { if (live()) app.snd('draw'); }, k * 260); }
      say(box, `${hitMe ? '你' : esc(app.names(t))}抽了 ${n} 張牌`); await ms(1300);
    } else if (c === 'zhaohuan') {
      out(); app.snd('tjget'); buzz([30, 40, 90]);
      const d = document.createElement('div'); d.className = 'tjrays'; d.innerHTML = app.face(C.JIU_BASE, after.tj.v ? T.LOCK : 0); box.appendChild(d); await ms(950); if (!live()) return; fly(box, d.innerHTML, d, seat(s), 0, 500); d.remove(); await ms(450);
    } else if (c === 'zhence') {
      if (iAm) { detect(after.tj.intel[0]); out(); } else say(box, '只有他看得到結果'); await ms(900);
    }
    if (live()) clearFx();
  }
  function say(box, html) { const d = box.querySelector('.tjsay'); if (d) d.innerHTML = html; }
  /** 偵測結果（只有用卡的人看得到）：點一下關閉，8 秒後自動關 */
  function detect(loc) {
    const e = el('tjDet'), at = (x) => (x === 0 ? '在你手上' : x > 0 ? `在 <b>${esc(app.names(x))}</b> 手上` : x === -1 ? '還在牌池' : '已經在桌上');
    e.innerHTML = `<div data-tj="det"><h3>🔍 偵測結果</h3>${loc.map((x, k) => `<p>${app.face(C.JOKER_IDS[k])}<span>${JNAME[k]}${at(x)}</span></p>`).join('')}<button type="button" class="pri" data-tj="det">知道了</button></div>`;
    e.hidden = false; app.snd('tjget'); clearTimeout(detT); detT = setTimeout(() => { e.hidden = true; }, 8000);
  }
  /** 中央短訊（有人被跳過、輪到再行動一次） */
  function note(text) { const e = el('tjNote'); e.textContent = text; e.hidden = false; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); clearTimeout(noteT); noteT = setTimeout(() => { e.hidden = true; }, 1700); }
  /** 想打出沉睡中的鳩牌 */
  const asleep = (id) => note(zzText(T.asleep(app.G, id)));
  el('tjIce').innerHTML = '<i>❄</i><i>❄</i><i>❄</i><i>❄</i>';
  function reset() { clearFx(); hidePick(); sh = null; el('tjDet').hidden = true; el('tjIce').hidden = true; el('tjNote').hidden = true; }

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tj]'); if (!b || b.disabled || !app) return;
    const a = b.dataset.tj, p = el('tjPick');
    if (a === 'mode') return app.toggle();
    if (a === 'cards') return app.cards();
    if (a === 'det') { el('tjDet').hidden = true; return; }
    if (a === 'close') return closeSheet();
    if (!app.G || !app.G.tj) return;
    if (a === 'open') { app.snd('tap'); return open(b.dataset.c); }
    if (a === 'sel') {
      if (!b.classList.contains('open')) return;
      p.querySelectorAll('.tjflip').forEach((x) => x.classList.toggle('on', x === b)); app.snd('tap');
      const c = app.G.tj.offer && app.G.tj.offer.c[+b.dataset.k]; if (!c) return;
      p.querySelector('.tjdesc').textContent = `${T.CARDS[c].name}：${T.CARDS[c].desc}`; const g = p.querySelector('[data-tj="take"]'); g.disabled = false; g.dataset.k = b.dataset.k; return;
    }
    if (a === 'take') { b.disabled = true; return app.pick(+b.dataset.k); }
    if (!sh) return;
    if (a === 'tile') { sh.tile = +b.dataset.id2; app.snd('tap'); return drawSheet(); }
    if (a === 'who') { sh.t = +b.dataset.p; app.snd('tap'); return drawSheet(); }
    if (a === 'use') { const x = { c: sh.c }; if (T.CARDS[x.c].tile) x.tile = sh.tile; if (T.CARDS[x.c].target) x.t = sh.t; closeSheet(); return app.use(x); }
  });

  /** 開放期間的一句話說明（GM 看的） */
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  function gmState(g) {
    const w = g.win, span = w ? `${w.from.replace(/-/g, '/')}～${w.to.replace(/-/g, '/')}` : '';
    return { none: '特鳩模式沒有開放，只有 GM 看得到', before: `特鳩模式還沒開始（${span}）`, open: `特鳩模式開放中（${span}）`, after: `特鳩模式已結束（${span}）` }[g.phase()];
  }

  window.RummikubTejiuUI = { md, gmState, init(a) { app = a; }, theme, paint, badge, fx, note, asleep, zzTag, zzText, reset, gallery, rulesHTML, title };
})();
