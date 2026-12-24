/* 鳩特棋盤遊戲共用外殼（黑白棋、西瓜棋、英國十字戲）：彈窗、提示、橫幅、音效、配樂、計時與本機存檔。
   外觀沿用鳩特象棋的 xiangqi.css，音效沿用 xiangqi_audio.js。 */
window.BoardShell = function (cfg) {
  'use strict';
  const $ = id => document.getElementById(id), k = cfg.key;
  const LS = {
    get(n, d) { try { const s = localStorage.getItem(k + '_' + n); return s == null ? d : JSON.parse(s); } catch (e) { return d; } },
    set(n, v) { try { localStorage.setItem(k + '_' + n, JSON.stringify(v)); } catch (e) { /* 無法儲存就只玩這一局 */ } },
    del(n) { try { localStorage.removeItem(k + '_' + n); } catch (e) { /* 同上 */ } }
  };
  const OPT = { ...cfg.defaults, muted: false, music: false, guides: true, ...LS.get('prefs', {}) };
  const SND = window.XiangqiAudio || { sfx() { }, music() { }, unlock() { } };
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fmt = ms => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  let lastFocus = null, toastTimer, bannerTimer, musicOn = false, last = performance.now();

  const savePrefs = () => LS.set('prefs', OPT);
  const sfx = t => { if (!OPT.muted) SND.sfx(t); };
  function toast(s) { $('toast').textContent = s; $('toast').classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2600); }
  function banner(s, cls = '') {
    const b = $('banner'), r = $('board').getBoundingClientRect(); b.innerHTML = [...s].map(c => `<span>${c}</span>`).join('');
    b.className = (s.length > 2 ? 'four' : 'two') + (cls ? ' ' + cls : ''); b.style.left = r.left + r.width / 2 + 'px'; b.style.top = r.top + r.height / 2 + 'px';
    void b.offsetWidth; b.classList.add('show'); clearTimeout(bannerTimer); bannerTimer = setTimeout(() => b.classList.remove('show'), 1400);
  }
  const emoji = window.JutorEmoji.create({ muted: () => OPT.muted, audio: () => SND.ctx && SND.ctx(), onSend: cfg.onEmoji });
  const modalOpen = () => !$('modal').hidden, paused = () => modalOpen() || document.hidden;
  function modal(html) {
    emoji.close(); if (!modalOpen()) lastFocus = document.activeElement;
    $('box').innerHTML = html; $('modal').hidden = false; $('app').inert = true; $('box').scrollTop = 0; $('box').focus();
  }
  function hideModal() { $('modal').hidden = true; $('app').inert = false; if (lastFocus && lastFocus.isConnected) lastFocus.focus(); }
  function sync() {
    const set = (id, on, icon) => { const b = $(id); b.setAttribute('aria-pressed', String(on)); b.classList.toggle('off', !on); if (icon) b.querySelector('use').setAttribute('href', icon); };
    set('sound', !OPT.muted, OPT.muted ? '#i-mute' : '#i-sound'); set('music', musicOn, musicOn ? '#i-music' : '#i-music-off'); set('guides', OPT.guides);
  }
  /* 棋盤大小：與象棋相同的算法，扣掉標題列與棋盤上下的資訊列 */
  function fit() {
    const land = innerWidth > 760 && innerWidth > innerHeight, side = !!cfg.plates && land && (innerHeight <= 650 || innerWidth >= 1200), h = id => $(id) ? $(id).getBoundingClientRect().height : 0;
    if (cfg.plates) $('app').classList.toggle('side', side); // 英國十字戲：寬螢幕或矮螢幕把座位名牌放到棋盤兩側
    const extra = ['opponent', 'self', 'files', 'diceBar', ...(cfg.plates && !side ? cfg.plates : [])].reduce((n, id) => n + h(id), 0) + (innerHeight <= 650 ? 34 : 70);
    const b = land ? Math.min((innerHeight - document.querySelector('header').getBoundingClientRect().height - extra) * .97, innerWidth - 400, side ? innerWidth * .67 - 320 : 640, 640) : Math.min(innerWidth - 32, 520);
    document.documentElement.style.setProperty('--board', Math.floor(Math.max(180, b)) + 'px');
  }
  /* 計時：彈窗開著或切到背景時不算 */
  setInterval(() => { const now = performance.now(), G = cfg.game(); if (G && !G.over && !paused()) G.elapsed += Math.min(now - last, 1500); last = now; if (G) $('clock').textContent = fmt(G.elapsed); }, 500);

  function common(a) {
    if (a === 'sound') { OPT.muted = !OPT.muted; savePrefs(); sync(); sfx('tap'); return true; }
    if (a === 'music') { musicOn = !musicOn; OPT.music = musicOn; SND.unlock(); SND.music(musicOn); savePrefs(); sync(); return true; }
    if (a === 'guides') { OPT.guides = !OPT.guides; savePrefs(); sync(); cfg.render(); toast(OPT.guides ? '會標出可以走的位置' : '已關閉走法提示'); return true; }
    if (a === 'rules' || a === 'menurules') { modal(`<h2 id="modalTitle">規則說明</h2>${cfg.rules}<div class="actions"><button class="pri" data-act="${a === 'rules' ? 'close' : 'menu'}">我知道了</button></div>`); return true; }
    return false;
  }
  document.addEventListener('click', e => {
    const sq = e.target.closest('[data-sq]'); if (sq) return cfg.pick(Number(sq.dataset.sq));
    const el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
    if (!['sound', 'music'].includes(el.dataset.act)) sfx('tap');
    if (!common(el.dataset.act)) cfg.action(el.dataset.act, el);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalOpen()) cfg.action('close'); });
  document.addEventListener('pointerdown', e => {
    SND.unlock(); if (OPT.music && !musicOn && !(e.target.closest && e.target.closest('[data-act=music]'))) { musicOn = true; SND.music(true); sync(); }
  }, { once: true });
  addEventListener('resize', fit); sync(); fit();

  const choice = (name, list, cur) => `<div class="opts">${list.map(([v, t]) => `<button data-act="set" data-k="${name}" data-v="${v}" aria-pressed="${String(cur) === String(v)}">${t}</button>`).join('')}</div>`;
  const hero = (mark, sub, desc) => `<div class="hero"><div class="brand"><span class="emblem" aria-hidden="true">${mark}</span><div><small>${sub}</small><h2 id="modalTitle">${cfg.title}</h2></div></div><p class="brand-sub">${desc}</p></div>`;
  const levels = (names, cur, rec) => `<div class="level-grid" style="grid-template-columns:repeat(${names.length},1fr)">${names.map((n, i) => { const r = rec[i]; return `<button data-act="set" data-k="level" data-v="${i}" aria-pressed="${cur === i}"><span class="lv" aria-hidden="true">${n[0]}</span><span>${n}</span><span class="stars" aria-hidden="true">${'★'.repeat(i + 1)}</span>${r ? `<small>勝${r.w || 0} 敗${r.l || 0}${r.d ? ' 和' + r.d : ''}</small>` : ''}</button>`; }).join('')}</div>`;
  function record(level, res) { const all = LS.get('record', {}), r = all[level] || (all[level] = { w: 0, l: 0, d: 0 }); r[res]++; LS.set('record', all); }
  return { $, LS, emoji, OPT, RM, sfx, toast, banner, modal, hideModal, modalOpen, paused, savePrefs, sync, fit, fmt, choice, hero, levels, record };
};
