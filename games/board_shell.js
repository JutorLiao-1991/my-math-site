/* 鳩特棋盤遊戲共用外殼（黑白棋、西瓜棋、英國十字戲）：彈窗、提示、橫幅、音效、配樂、計時與本機存檔。
   外觀在 board_game_theme.css，音效在 board_game_audio.js（cfg.sound 選音色）；配樂沿用 xiangqi_audio.js。 */
window.BoardShell = function (cfg) {
  'use strict';
  const $ = id => document.getElementById(id), k = cfg.key;
  const LS = {
    get(n, d) { try { const s = localStorage.getItem(k + '_' + n); return s == null ? d : JSON.parse(s); } catch (e) { return d; } },
    set(n, v) { try { localStorage.setItem(k + '_' + n, JSON.stringify(v)); } catch (e) { /* 無法儲存就只玩這一局 */ } },
    del(n) { try { localStorage.removeItem(k + '_' + n); } catch (e) { /* 同上 */ } }
  };
  const OPT = { ...cfg.defaults, muted: false, music: false, guides: true, ...LS.get('prefs', {}) };
  const MUSIC = window.XiangqiAudio || { music() { }, unlock() { } };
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
  const emoji = window.JutorEmoji.create({ muted: () => true, onSend: (e, id) => { if (popGate.hit(id, performance.now()) === 'new') sfx('pop'); if (cfg.onEmoji) cfg.onEmoji(e, id); } });
  function clearEmoji() { emoji.clear(); popGate.clear(); }
  const modalOpen = () => !$('modal').hidden, paused = () => modalOpen() || document.hidden;
  function modal(html, cls = '') {
    emoji.close(); if (!modalOpen()) lastFocus = document.activeElement;
    $('box').innerHTML = html; $('modal').className = cls; $('modal').hidden = false; $('app').inert = true; $('box').scrollTop = 0; $('box').focus();
  }
  function hideModal() { $('modal').hidden = true; $('app').inert = false; if (lastFocus && lastFocus.isConnected) lastFocus.focus(); }
  function sync() {
    const set = (id, on, icon) => { const b = $(id); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('off', !on); if (icon) b.querySelector('use').setAttribute('href', icon); };
    set('sound', !OPT.muted, OPT.muted ? '#i-mute' : '#i-sound'); set('music', musicOn, musicOn ? '#i-music' : '#i-music-off'); set('guides', OPT.guides);
  }
  /* 棋盤大小：直向時標題、比分、棋盤、狀態與操作列要在一個畫面內放完。
     高度用 100svh（網址列展開時的高度）量，捲動時網址列收放才不會讓棋盤忽大忽小 */
  const probe = document.createElement('i'); probe.className = 'svh-probe'; document.body.appendChild(probe);
  function fit() {
    const H = Math.min(probe.offsetHeight || innerHeight, innerHeight), W = document.documentElement.clientWidth, h = q => { const e = document.querySelector(q); return e ? e.getBoundingClientRect().height : 0; };
    const css = getComputedStyle(document.querySelector('main')), wrap = getComputedStyle($('boardWrap')), px = parseFloat, frame = 2 * px(wrap.paddingLeft), size = LAND.matches
      ? Math.min(H - h('header') - frame - 20, W - 340 - frame, 660)
      : Math.min(W - 16 - frame, 600, H - h('header') - h('#hud') - h('#say') - h('.game-tools') - frame - px(css.paddingTop) - px(css.rowGap) * ($('hud') ? 3 : 2) - px(wrap.marginBottom) - 6);
    document.documentElement.style.setProperty('--board', Math.floor(Math.max(236, size)) + 'px');
  }
  /* 計時：彈窗開著或切到背景時不算 */
  setInterval(() => { const now = performance.now(), G = cfg.game(); if (G && !G.over && !paused()) G.elapsed += Math.min(now - last, 1500); last = now; if (G) $('clock').textContent = fmt(G.elapsed); }, 500);

  function common(a) {
    if (a === 'sound') { OPT.muted = !OPT.muted; SND.mute(OPT.muted); savePrefs(); sync(); sfx('turn'); return true; }
    if (a === 'music') { musicOn = !musicOn; OPT.music = musicOn; SND.unlock(); MUSIC.music(musicOn); savePrefs(); sync(); return true; }
    if (a === 'guides') { OPT.guides = !OPT.guides; savePrefs(); sync(); cfg.render(); toast(OPT.guides ? '會標出可以走的位置' : '已關閉走法提示'); return true; }
    if (a === 'rules' || a === 'menurules') { modal(`<h2 id="modalTitle">規則說明</h2>${cfg.rules}<div class="actions"><button class="pri" data-act="${a === 'rules' ? 'close' : 'menu'}">我知道了</button></div>`); return true; }
    return false;
  }
  const OWN = ['sound', 'music', 'roll', 'undo', 'hint', 'startai', 'pvp', 'start', 'again', 'resume']; // 這些動作自己有聲音，不再加按鍵聲
  document.addEventListener('click', e => {
    const sq = e.target.closest('[data-sq]'); if (sq) return cfg.pick(Number(sq.dataset.sq));
    const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    if (!OWN.includes(el.dataset.act)) sfx('tap');
    if (!common(el.dataset.act)) cfg.action(el.dataset.act, el);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalOpen()) cfg.action('close'); });
  document.addEventListener('pointerdown', e => {
    SND.unlock(); if (OPT.music && !musicOn && !(e.target.closest && e.target.closest('[data-act=music]'))) { musicOn = true; MUSIC.music(true); sync(); }
  }, { once: true });
  SND.mute(OPT.muted); addEventListener('resize', fit); if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit); sync(); fit();

  const choice = (name, list, cur) => `<div class="opts">${list.map(([v, t]) => `<button data-act="set" data-k="${name}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${t}</button>`).join('')}</div>`;
  const hero = (mark, sub, desc) => `<div class="hero"><div class="brand"><span class="emblem" aria-hidden="true">${mark}</span><div><small>${sub}</small><h2 id="modalTitle">${cfg.title}</h2></div></div><p class="brand-sub">${desc}</p></div>`;
  const levels = (names, cur, rec) => `<div class="level-grid" style="grid-template-columns:repeat(${names.length},1fr)">${names.map((n, i) => { const r = rec[i]; return `<button data-act="set" data-k="level" data-v="${i}" aria-pressed="${cur === i}"><span class="lv" aria-hidden="true">${n[0]}</span><span>${n}</span><span class="stars" aria-hidden="true">${'★'.repeat(i + 1)}</span>${r ? `<small>勝${r.w || 0} 敗${r.l || 0}${r.d ? ' 和' + r.d : ''}</small>` : ''}</button>`; }).join('')}</div>`;
  function record(level, res) { const all = LS.get('record', {}), r = all[level] || (all[level] = { w: 0, l: 0, d: 0 }); r[res]++; LS.set('record', all); }
  return { $, LS, emoji, clearEmoji, OPT, RM, sfx, toast, banner, modal, hideModal, modalOpen, paused, savePrefs, sync, fit, fmt, choice, hero, levels, record };
};
