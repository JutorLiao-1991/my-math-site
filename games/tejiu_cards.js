/* 節慶企劃「特鳩模式」共用的卡牌畫面：卡牌列、抽 2 選 1 翻牌、卡片一覽、用卡時的大卡圖、飛行小物、中央短訊。
   拉密（rummikub_tejiu_ui.js）與十字戲（ludo_tejiu_ui.js）共用，樣式在 tejiu_cards.css；各款自己的卡片效果動畫留在各自的檔案。
   選用：tr 翻譯函式、brief(卡) 縮圖下方的一行效果（十字戲的日本語介面用，卡圖上的字不變）；沒給就和原本一樣。
   用法：const K = TejiuCards({ T 規則引擎（要有 CARDS、IDS、HAND、EVERY、imgOf）, snd: 播音效(名稱), pick: 收下第幾張(k) }); */
window.TejiuCards = function (cfg) {
  'use strict';
  const { T, snd, pick, brief = () => '' } = cfg, tr = cfg.tr || ((s, ...v) => typeof s === 'string' ? s : String.raw({ raw: s }, ...v)), nameOf = (c) => tr(T.CARDS[c].name);
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const reduce = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const buzz = (p) => { try { if (navigator.vibrate) navigator.vibrate(p); } catch (_) { /* 不支援震動 */ } };
  const el = (id, cls) => { let e = document.getElementById(id); if (!e) { e = document.createElement('div'); e.id = id; if (cls) e.className = cls; e.hidden = true; document.body.appendChild(e); } return e; };
  const img = (c, cls) => `<img class="${cls || ''}" src="${T.imgOf(c)}" alt="${c === 'back' ? tr('特鳩卡背') : nameOf(c)}" draggable="false">`;
  /* 卡圖是中文的：日本語介面在縮圖下方補上卡名與效果 */
  const cap = (c) => (brief(c) ? `<span class="tjcap"><b>${nameOf(c)}</b><small>${brief(c)}</small></span>` : '');
  let loaded = false, fxSeq = 0, pickKey = '', two = null, noteT = 0;

  function preload() { if (loaded) return; loaded = true; for (const c of ['back', ...T.IDS]) { const i = new Image(); i.src = T.imgOf(c); } }

  /* ───────── 卡牌列 ───────── */
  /** cards 我的卡；ok(c) 現在能不能用；title／sub 右邊兩行字；dir 行動方向 1｜-1（0＝不顯示），dirIcon 反向與正向的符號；down＝先蓋著（同一台裝置輪流玩時） */
  function tray({ cards, ok, title, sub, dir = 0, dirName = tr('出牌順序'), dirIcon = '←→', down = false }) {
    const list = Array.from({ length: T.HAND }, (_, i) => {
      const c = cards[i];
      return !c ? '<span class="tjslot" aria-hidden="true"></span>' : down ? `<button type="button" class="tjcard" data-tj="peek" aria-label="${tr('蓋著的功能卡：翻開')}">${img('back')}</button>`
        : `<button type="button" class="tjcard ${ok(c) ? 'ok' : ''}" data-tj="open" data-c="${c}" aria-label="${tr`${nameOf(c)}：看說明`}">${img(c)}${cap(c)}</button>`;
    }).join('');
    return `<div class="tjhand">${list}</div><div class="tjinfo"><b>${title}</b><span>${sub}</span></div>${dir ? `<div class="tjdir" title="${dirName}">${dirIcon[dir > 0 ? 1 : 0]}<small>${dirName}</small></div>` : ''}`;
  }
  /** 名牌上的小標：功能卡張數（張數公開、內容不公開）與狀態圖示 */
  const badge = (n, icons = '') => `${icons ? `<span class="tjs">${icons}</span>` : ''}<span class="tjb"><img src="${T.imgOf('back')}" alt="${tr('功能卡')}" draggable="false">${n}</span>`;
  /** 全部卡片一覽（開局設定、規則說明用）；mark(c) 可以在卡名後面加註 */
  const gallery = (mark = () => '') => `<div class="tjgal">${T.IDS.map((c) => `<div>${img(c)}<b>${nameOf(c)}${mark(c)}</b><span>${tr(T.CARDS[c].desc)}</span></div>`).join('')}</div>`;

  /* ───────── 抽 2 選 1：卡背翻開，點一張收下 ───────── */
  function hidePick() { const e = el('tjPick'); if (!e.hidden) { e.hidden = true; e.innerHTML = ''; } pickKey = ''; two = null; }
  /** cards 兩張卡；key 不變就不重畫；bottom 面板底邊留多少（px）；gate 有給時先蓋著，按下這個按鈕才翻開（同一台裝置輪流玩時） */
  function offer(cards, key, { bottom = 0, gate = '', title = tr('抽卡！選一張留下') } = {}) {
    const e = el('tjPick'); e.style.bottom = bottom + 'px'; if (key === pickKey) return;
    pickKey = key; two = cards;
    e.innerHTML = `<div class="tjpin"><h3>${title}</h3><div class="tjtwo">${cards.map((c, k) => `<button type="button" class="tjflip" data-tj="sel" data-k="${k}" aria-label="${gate ? tr('還沒翻開的卡') : nameOf(c)}"><span class="tjin">${img('back', 'bk')}${gate ? '' : img(c, 'ft')}</span></button>${gate ? '' : cap(c)}`).join('')}</div><p class="tjdesc" aria-live="polite">${tr(gate ? '其他人先別看，準備好再翻牌' : '翻牌中…')}</p><button type="button" class="pri" ${gate ? 'data-tj="flip"' : 'data-tj="take" disabled'}>${gate || tr('收下這張')}</button></div>`;
    e.hidden = false; snd('draw'); if (!gate) flip(key);
  }
  function flip(key) {
    const e = el('tjPick');
    [...e.querySelectorAll('.tjflip')].forEach((b, k) => setTimeout(() => { if (pickKey === key) { b.classList.add('open'); snd('tjflip'); if (k) e.querySelector('.tjdesc').textContent = tr('點一張看說明，再按「收下這張」'); } }, reduce ? 0 : 450 + k * 380));
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest('#tjPick [data-tj]'); if (!b || b.disabled || !two) return; const e = el('tjPick'), a = b.dataset.tj;
    if (a === 'flip') { const c = two, k = pickKey; pickKey = ''; return offer(c, k + '!', { bottom: parseFloat(e.style.bottom) || 0, title: e.querySelector('h3').textContent }); }
    if (a === 'sel') {
      if (!b.classList.contains('open')) return;
      e.querySelectorAll('.tjflip').forEach((x) => x.classList.toggle('on', x === b)); snd('tap');
      const c = two[+b.dataset.k]; e.querySelector('.tjdesc').textContent = tr`${nameOf(c)}：${tr(T.CARDS[c].desc)}`; const g = e.querySelector('[data-tj="take"]'); g.disabled = false; g.dataset.k = b.dataset.k; return;
    }
    if (a === 'take') { b.disabled = true; pick(+b.dataset.k); }
  });

  /* ───────── 動畫 ───────── */
  function clearFx() { fxSeq++; const e = document.getElementById('tjFx'); if (e) { e.hidden = true; e.innerHTML = ''; } }
  const mid = (e) => { const r = e && e.getBoundingClientRect(); return r && r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight * 0.8 }; };
  /** 一個小東西從元素 a 飛到元素 b */
  function fly(box, html, a, b, delay = 0, ms = 700) {
    const d = document.createElement('div'), p = mid(a), q = mid(b); d.className = 'tjfly'; d.innerHTML = html; box.appendChild(d);
    d.animate([{ transform: `translate(${p.x}px,${p.y}px) translate(-50%,-50%) scale(.5)`, opacity: 0 }, { transform: `translate(${(p.x + q.x) / 2}px,${(p.y + q.y) / 2 - 40}px) translate(-50%,-50%) scale(1.25)`, opacity: 1, offset: 0.5 },
      { transform: `translate(${q.x}px,${q.y}px) translate(-50%,-50%) scale(.8)`, opacity: 1 }], { duration: reduce ? 1 : ms, delay: reduce ? 0 : delay, fill: 'both', easing: 'cubic-bezier(.3,.7,.3,1)' });
  }
  function say(box, html) { const d = box.querySelector('.tjsay'); if (d) d.innerHTML = html; }
  /** 用卡開場：卡圖從 from 飛到中央放大。回傳 {box, live 還是不是這次動畫, out 收起大卡, ms 等待}；播完由呼叫端 clearFx() */
  async function intro(c, { from, html, hot = false }) {
    const my = ++fxSeq, box = el('tjFx'), ms = (x) => sleep(reduce ? Math.min(x, 500) : x);
    box.className = 'c-' + c + (hot ? ' me' : ''); box.innerHTML = `<div class="tjbig">${img(c)}</div><div class="tjsay">${html}</div>`;
    box.hidden = false; snd('tjuse'); buzz(hot ? [60, 40, 60] : 35);
    const big = box.querySelector('.tjbig'), a = mid(from), z = { x: innerWidth / 2, y: innerHeight * 0.42 };
    if (!reduce) big.animate([{ transform: `translate(${a.x - z.x}px,${a.y - z.y}px) scale(.12) rotate(-25deg)`, opacity: 0.2 }, { transform: 'scale(1.08) rotate(3deg)', opacity: 1, offset: 0.75 }, { transform: 'none', opacity: 1 }], { duration: 560, easing: 'cubic-bezier(.2,.9,.3,1)' });
    await ms(1450); return { box, live: () => my === fxSeq, out: () => big.classList.add('off'), ms };
  }
  /** 中央短訊（有人被跳過、輪到再行動一次） */
  function note(text) { const e = el('tjNote'); e.textContent = text; e.hidden = false; e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); clearTimeout(noteT); noteT = setTimeout(() => { e.hidden = true; }, 1700); }
  function reset() { clearFx(); hidePick(); el('tjNote').hidden = true; }

  /* ───────── 開放期間與 GM 設定：g 是 rummikub_tejiu_gate.js 的閘門，全站的特鳩遊戲讀寫同一份設定 ───────── */
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  /** 開放期間的一句話說明（GM 看的） */
  function gmState(g) {
    const w = g.win, span = w ? `${w.from.replace(/-/g, '/')}～${w.to.replace(/-/g, '/')}` : '';
    return { none: tr('特鳩模式沒有開放，只有 GM 看得到'), before: tr`特鳩模式還沒開始（${span}）`, open: tr`特鳩模式開放中（${span}）`, after: tr`特鳩模式已結束（${span}）` }[g.phase()];
  }
  /** 設定面板；row 是各款遊戲按鈕列的 class，back 是返回按鈕 */
  function gmForm(g, { msg = '', bad = false, row = 'row', back = '' } = {}) {
    const w = g.win, t = g.today(g.now());
    return `<div class="gmp" data-was="${g.keyOf(w)}"><h2 id="modalTitle">${tr('GM 設定')}</h2><p class="stp"><b>${tr('特鳩模式開放期間（全站共用）')}</b></p>
      <p class="gmst">${gmState(g)}</p>
      <div class="gmd"><label>${tr('起始日')}<input type="date" id="gmFrom" value="${w ? w.from : t}"></label><label>${tr('結束日')}<input type="date" id="gmTo" value="${w ? w.to : g.addDays(t, 6)}"></label></div>
      <p class="sum">${tr('鳩特拉密與鳩特十字戲共用這份設定，在哪一款改都會一起生效。以台北時間為準：起始日 00:00 開放，結束日整天都能玩，隔天 00:00 關閉。')}</p>
      <p class="gmsg ${bad ? 'err' : ''}" role="status">${esc(tr(msg))}</p>
      <div class="${row}"><button type="button" class="pri" data-tj="gmsave">${tr('儲存開放期間')}</button>${w ? `<button type="button" data-tj="gmclear">${tr('立即關閉')}</button>` : ''}</div>
      <p class="sum">${tr('關閉後，已經開打的那一場可以打完。你是 GM，不受期間限制，隨時都能開特鳩模式測試。')}</p>
      <div class="${row}">${back}</div></div>`;
  }
  /** 按下儲存或立即關閉（a 是 gmsave／gmclear）；show(訊息, 失敗) 由各款遊戲重畫面板，open() 面板還開著嗎 */
  async function gmRun(g, a, show, open) {
    const q = (s) => document.querySelector(s), box = q('.gmp'); if (!box) return; const ins = ['#gmFrom', '#gmTo'].map(q), [from, to] = ins.map((i) => i.value), edited = ins.some((i) => i.value !== i.defaultValue);
    box.querySelectorAll('button').forEach((b) => { b.disabled = true; }); box.querySelector('.gmsg').textContent = tr('儲存中…');
    const r = await (a === 'gmsave' ? g.save(from, to, box.dataset.was) : g.clear(box.dataset.was)); if (!box.isConnected || !open()) return;
    snd(r.ok ? 'tjget' : 'error'); show(!r.ok ? r.msg : a === 'gmsave' ? '已儲存，所有玩家的裝置都會照這個期間開放。' : '已關閉，一般玩家看不到特鳩模式了。', !r.ok);
    if (!r.ok && (edited || !r.stale)) { q('#gmFrom').value = from; q('#gmTo').value = to; }      /* 沒寫成功：保留剛才選的日期；沒改過日期、只是畫面太舊，就留著最新值 */
  }
  /** 設定面板開著時，別處改了期間：還沒動過日期就換成新的；動過的不打斷，儲存時會再核對 */
  function gmSync(g, show) {
    const box = document.querySelector('.gmp'), now = g.keyOf(g.win); if (!box || box.dataset.was === now || box.querySelector('button:disabled')) return;
    const ins = [...box.querySelectorAll('input')]; if (ins.every((i) => i.value === i.defaultValue) && !ins.includes(document.activeElement)) show();
  }

  return { esc, sleep, reduce, buzz, el, img, preload, tray, badge, gallery, offer, hidePick, clearFx, mid, fly, say, intro, note, reset, md, gmState, gmForm, gmRun, gmSync };
};
