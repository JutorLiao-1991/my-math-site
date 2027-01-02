/* 鳩特棋盤遊戲共用外殼（黑白棋、西瓜棋、十字戲）：彈窗、提示、橫幅、音效、配樂、計時與本機存檔。
   外觀在 board_game_theme.css，音效在 board_game_audio.js、配樂在 board_game_music.js，都由 cfg.sound 選自己的一套。
   排行榜（主選單底部的戰功牌匾、結算登榜）是共用元件 leaderboard.js，計分設定在 leaderboard_config.js。
   cfg.tr、cfg.langs（選用，目前只有十字戲）：介面翻譯與語言切換鈕；沒給就照原文顯示，也沒有切換鈕。cover、rules 可以是字串或函式。
   主選單由 menu() 組出來，插圖與按鈕材質各款不同：cfg.cover 是標題區，cfg.icon(第幾個) 是按鈕上的圖。 */
window.BoardShell = function (cfg) {
  'use strict';
  const $ = id => document.getElementById(id), k = cfg.key, tr = cfg.tr || ((s, ...v) => typeof s === 'string' ? s : String.raw({ raw: s }, ...v)), langs = cfg.langs || (() => ''), now$ = v => typeof v === 'function' ? v() : v;
  const LS = {
    get(n, d) { try { const s = localStorage.getItem(k + '_' + n); return s == null ? d : JSON.parse(s); } catch (e) { return d; } },
    set(n, v) { try { localStorage.setItem(k + '_' + n, JSON.stringify(v)); } catch (e) { /* 無法儲存就只玩這一局 */ } },
    del(n) { try { localStorage.removeItem(k + '_' + n); } catch (e) { /* 同上 */ } }
  };
  const OPT = { ...cfg.defaults, muted: false, music: false, guides: true, ...LS.get('prefs', {}) };
  const MUSIC = window.BoardGameMusic.create(cfg.sound);
  const SND = window.BoardGameAudio.create(cfg.sound, { context: () => MUSIC.unlock() }); // 音效、配樂與 emoji 共用同一個 AudioContext
  const LAND = matchMedia('(orientation:landscape) and (min-width:640px)'); // 與 board_game_theme.css 的橫向版面同一條件
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = ms => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  let lastFocus = null, toastTimer, bannerTimer, musicOn = false, last = performance.now();

  const savePrefs = () => LS.set('prefs', OPT);
  const sfx = (t, p) => SND.play(t, p);
  /* 提示訊息浮在狀態列的位置，不蓋住棋盤與按鈕 */
  function toast(s) {
    const el = $('toast'), r = $('say').getBoundingClientRect(), on = !modalOpen() && r.bottom > 0 && r.bottom < innerHeight;
    el.textContent = s; el.style.left = on ? r.left + r.width / 2 + 'px' : ''; el.style.bottom = on ? Math.max(10, innerHeight - r.bottom) + 'px' : '';
    el.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }
  function banner(s, cls = '') {
    const b = $('banner'), r = $('board').getBoundingClientRect(); b.innerHTML = `<span>${s}</span>`; b.className = cls; b.style.left = r.left + r.width / 2 + 'px'; b.style.top = r.top + r.height / 2 + 'px';
    void b.offsetWidth; b.classList.add('show'); clearTimeout(bannerTimer); bannerTimer = setTimeout(() => b.classList.remove('show'), 1250);
  }
  /* emoji 泡泡聲改用本遊戲的音色：元件內建的聲音關掉，冷卻規則用元件公開的 limiter 同步（冷卻中只換圖、不出聲） */
  const popGate = window.JutorEmoji.limiter(2000);
  const emoji = window.JutorEmoji.create({ muted: () => true, tr, onSend: (e, id) => { if (popGate.hit(id, performance.now()) === 'new') sfx('pop'); if (cfg.onEmoji) cfg.onEmoji(e, id); } });
  /* 線上對手送來的表情：只顯示並出聲，不再送出去 */
  const react = (id, e) => { if (emoji.showReaction(id, e) && popGate.hit(id, performance.now()) === 'new') sfx('pop'); };
  function clearEmoji() { emoji.clear(); popGate.clear(); }
  /* 排行榜：元件沒載入或出錯時整個略過，不影響主選單與對局 */
  let ranks = null; try { ranks = window.JutorLeaderboard.create(k, { tr, onTap: () => sfx('tap') }); } catch (e) { /* 沒有排行榜也能玩 */ }
  /* 對電腦的一局結束：在結算畫面的 #lbClaim 顯示得分與登榜表單 */
  const claim = res => { if (ranks && $('lbClaim')) ranks.claim($('lbClaim'), res); };
  const modalOpen = () => !$('modal').hidden, paused = () => modalOpen() || document.hidden;
  function modal(html, cls = '') {
    emoji.close(); if (cls === 'result') $('toast').classList.remove('show'); if (!modalOpen()) lastFocus = document.activeElement;
    $('box').innerHTML = html; $('modal').className = cls; $('modal').hidden = false; $('app').inert = true; $('box').scrollTop = 0; $('box').focus();
  }
  function hideModal() { $('modal').hidden = true; $('app').inert = false; if (lastFocus && lastFocus.isConnected) lastFocus.focus(); }
  /* 「聲音」是總開關：關掉時音效、配樂、表情泡泡聲全部安靜，再打開時配樂照原本的設定恢復。「配樂」只管配樂，靜音中按下會把聲音一起打開 */
  const playing = () => musicOn && !OPT.muted;
  function sync() {
    const set = (id, on, icon) => { const b = $(id); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('off', !on); if (icon) b.querySelector('use').setAttribute('href', icon); };
    set('sound', !OPT.muted, OPT.muted ? '#i-mute' : '#i-sound'); set('music', playing(), playing() ? '#i-music' : '#i-music-off'); set('guides', OPT.guides);
    const m = $('menuMusic'); if (m) { m.setAttribute('aria-pressed', String(playing())); m.textContent = tr('配樂：') + tr(playing() ? '開' : '關'); }
  }
  /* 教學與連線時換成另一排按鈕；倒數顯示在狀態文字旁邊 */
  const extra = document.createElement('div'), tick = document.createElement('span'); extra.className = 'game-tools extra'; extra.hidden = true; document.querySelector('.game-tools').after(extra); tick.id = 'turnClock'; tick.hidden = true; $('status').after(tick);
  let lastTools = '';
  function mode(name, html = '') { const c = document.body.classList, was = c.contains('tut') || c.contains('net'); c.toggle('tut', name === 'tut'); c.toggle('net', name === 'net'); if (html !== lastTools) extra.innerHTML = lastTools = html; extra.hidden = !name; if (was !== !!name) fit(); }
  function clock(sec) { tick.hidden = sec === null; if (sec !== null) { tick.textContent = tr`${sec} 秒`; tick.classList.toggle('hurry', sec <= 5); } }
  /* 棋盤大小：直向時標題、比分、棋盤、狀態與操作列要在一個畫面內放完。
     高度用 100svh（網址列展開時的高度）量，捲動時網址列收放才不會讓棋盤忽大忽小 */
  const probe = document.createElement('i'); probe.className = 'svh-probe'; document.body.appendChild(probe);
  function fit() {
    const H = Math.min(probe.offsetHeight || innerHeight, innerHeight), W = document.documentElement.clientWidth, h = q => { const e = document.querySelector(q); return e ? e.getBoundingClientRect().height : 0; };
    const tray = h('#tjTray') && h('#tjTray') + parseFloat(getComputedStyle(document.querySelector('main')).rowGap); // 十字戲特鳩模式的卡牌列；沒有或隱藏時是 0
    const css = getComputedStyle(document.querySelector('main')), wrap = getComputedStyle($('boardWrap')), px = parseFloat, frame = 2 * px(wrap.paddingLeft), tools = [...document.querySelectorAll('.game-tools')].reduce((n, e) => n + e.getBoundingClientRect().height, 0), size = LAND.matches
      ? Math.min(H - h('header') - frame - 20, W - 340 - frame, 660)
      : Math.min(W - 16 - frame, 600, H - h('header') - h('#hud') - h('#say') - tray - tools - frame - px(css.paddingTop) - px(css.rowGap) * ($('hud') ? 3 : 2) - px(wrap.marginBottom) - 6);
    document.documentElement.style.setProperty('--board', Math.floor(Math.max(236, size)) + 'px');
  }
  /* 計時：彈窗開著或切到背景時不算 */
  setInterval(() => { const now = performance.now(), G = cfg.game(); if (G && !G.over && !paused()) G.elapsed += Math.min(now - last, 1500); last = now; if (G) $('clock').textContent = fmt(G.elapsed); }, 500);

  function common(a) {
    if (a === 'sound') { OPT.muted = !OPT.muted; SND.mute(OPT.muted); MUSIC.music(playing()); savePrefs(); sync(); sfx('turn'); return true; }
    if (a === 'music') { musicOn = OPT.music = !playing(); if (musicOn && OPT.muted) { OPT.muted = false; SND.mute(false); } MUSIC.unlock(); MUSIC.music(musicOn); savePrefs(); sync(); return true; }
    if (a === 'guides') { OPT.guides = !OPT.guides; savePrefs(); sync(); cfg.render(); toast(tr(OPT.guides ? '會標出可以走的位置' : '已關閉走法提示')); return true; }
    if (a === 'rules' || a === 'menurules') { modal(`<h2 id="modalTitle">${tr('規則說明')}</h2>${now$(cfg.rules)}<div class="actions"><button class="pri" data-act="${a === 'rules' ? 'close' : 'menu'}">${tr('我知道了')}</button></div>`); return true; }
    return false;
  }
  const OWN = ['sound', 'music', 'roll', 'undo', 'hint', 'startai', 'pvp', 'start', 'again', 'resume'], routes = {}; // routes：tut…、net… 開頭的動作交給教學與連線模組
  const route = (a, el) => { const r = routes[a.slice(0, 3)]; (r || cfg.action)(a, el); };
  // 這些動作自己有聲音，不再加按鍵聲
  document.addEventListener('click', e => {
    const sq = e.target.closest('[data-sq]'); if (sq) return cfg.pick(Number(sq.dataset.sq));
    const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    if (!OWN.includes(el.dataset.act)) sfx('tap');
    if (!common(el.dataset.act)) route(el.dataset.act, el);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalOpen()) cfg.action('close'); });
  document.addEventListener('pointerdown', e => {
    SND.unlock(); if (OPT.music && !musicOn && !(e.target.closest && e.target.closest('[data-act=music]'))) { musicOn = true; MUSIC.music(playing()); sync(); }
  }, { once: true });
  SND.mute(OPT.muted); addEventListener('resize', fit); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit); sync(); fit();

  const choice = (name, list, cur) => `<div class="opts">${list.map(([v, t]) => `<button data-act="set" data-k="${name}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${t}</button>`).join('')}</div>`;
  /* 主選單：resume 是未完的對局（沒有就不顯示），items 固定四個 [動作, 名稱, 說明] */
  const menu = (items, resume) => { modal(`${langs()}<div class="cover">${now$(cfg.cover)}</div>${resume ? `<button class="menu-resume" data-act="${resume[0]}"><b>${tr('繼續對局')}</b><small>${resume[1]}</small></button>` : ''}
    <div class="menu-items">${items.map(([a, name, note], i) => `<button class="menu-item i${i}" data-act="${a}"><span class="mi-art" aria-hidden="true">${cfg.icon ? cfg.icon(i) : ''}</span><b>${name}</b><small>${note}</small></button>`).join('')}</div>
    <div class="menu-foot"><button data-act="menurules">${tr('規則說明')}</button><button id="menuMusic" data-act="music"></button><a href="../index.html">${tr('回教材首頁')}</a></div>`, 'menu'); sync(); try { if (ranks) ranks.plaque(document.querySelector('.menu-foot')); } catch (e) { /* 牌匾出錯也不影響選單 */ } };
  const levels = (names, cur, rec) => `<div class="level-grid" style="grid-template-columns:repeat(${names.length},1fr)">${names.map((n, i) => { const r = rec[i]; return `<button data-act="set" data-k="level" data-v="${i}" aria-pressed="${cur === i}"><span class="lv" aria-hidden="true">${cfg.rank(i)}</span><span>${n}</span>${r ? `<small>${tr`勝${r.w || 0} 敗${r.l || 0}`}${r.d ? tr` 和${r.d}` : ''}</small>` : ''}</button>`; }).join('')}</div>`;
  function record(level, res) { const all = LS.get('record', {}), r = all[level] || (all[level] = { w: 0, l: 0, d: 0 }); r[res]++; LS.set('record', all); }
  return { $, LS, tr, langs, emoji, clearEmoji, react, routes, mode, clock, menu, OPT, RM, sfx, toast, banner, modal, hideModal, modalOpen, paused, savePrefs, sync, fit, fmt, choice, levels, record, claim };
};
