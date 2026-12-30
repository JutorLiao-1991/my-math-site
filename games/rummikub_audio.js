/* 鳩特拉密：WebAudio 合成音效（不用音檔）＋靜音。所有聲音都是「排程函式」，即時播放與離線渲染（試聽 WAV、測試）共用同一份。 */
(function (root) {
  'use strict';
  const KEY = 'rk_mute';
  let AC = null, muted = false;
  try { muted = localStorage.getItem(KEY) === '1'; localStorage.removeItem('rk_ident'); } catch (_) { /* 沒有 localStorage 就用預設 */ }
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);                 /* MIDI 音高轉頻率 */

  function tone(c, out, t, f, o = {}) {
    const { type = 'sine', a = 0.004, d = 0.3, v = 0.2, vib = 0, glide = 0, h2 = 0 } = o;
    const osc = c.createOscillator(), g = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(f, t);
    if (glide) osc.frequency.exponentialRampToValueAtTime(f * glide, t + a + d);
    if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = 6; lg.gain.value = f * vib; l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + a + d + 0.05); }
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + a + d + 0.05);
    if (h2) tone(c, out, t, f * 2, { type: 'sine', a, d: d * 0.5, v: v * h2 });       /* 二倍頻泛音：鐘／木琴質感 */
  }
  function noise(c, out, t, o = {}) {
    const { d = 0.05, f = 1800, q = 1, v = 0.25, sweep = 0 } = o;
    const len = Math.max(1, Math.floor(c.sampleRate * (d + 0.02))), buf = c.createBuffer(1, len, c.sampleRate), data = buf.getChannelData(0);
    let s = 12345; for (let i = 0; i < len; i++) { s = (s * 1664525 + 1013904223) >>> 0; data[i] = (s / 4294967296) * 2 - 1; }
    const src = c.createBufferSource(), bp = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; bp.type = 'bandpass'; bp.frequency.setValueAtTime(f, t); bp.Q.value = q;
    if (sweep) bp.frequency.exponentialRampToValueAtTime(f * sweep, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    src.connect(bp); bp.connect(g); g.connect(out); src.start(t); src.stop(t + d + 0.03);
  }
  const bell = (c, o, t, m, d = 0.5, v = 0.2) => tone(c, o, t, hz(m), { d, v, h2: 0.35 });
  const wood = (c, o, t, v = 0.3) => { noise(c, o, t, { d: 0.05, f: 1500, q: 2.5, v }); tone(c, o, t, 190, { type: 'triangle', d: 0.09, v: v * 0.7, glide: 0.7 }); };

  /* 鳩特識別音（開局與勝利）：定版為「靈光」——五聲音階快速上行的玻璃琴閃音，像解出題目的「叮叮叮叮叮」 */
  const IDENT = {
    name: '靈光',
    play(c, o, t) {
      [72, 74, 79, 81, 84].forEach((m, i) => bell(c, o, t + i * 0.085, m, 0.45, 0.17));
      bell(c, o, t + 0.5, 91, 0.8, 0.14); return 1.3;
    },
  };
  /* 有諧波的單音（正弦＋2、3 倍頻），指數衰減：叮咚、警告共用。h = [2 倍頻比例, 3 倍頻比例] */
  function chime(c, out, t, f, d, v, h) {
    [[1, 1], [2, h[0] || 0], [3, h[1] || 0]].forEach(([k, r]) => {
      if (!r) return;
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = 'sine'; osc.frequency.setValueAtTime(f * k, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * r, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      osc.connect(g); g.connect(out); osc.start(t); osc.stop(t + d + 0.03);
    });
  }
  /* 以下兩個音效參數已由 Jutor 試聽定案，請勿任意更動 */
  const SOUNDS = {
    /* 叮咚（輪到自己）：E5 起音，0.28 秒後接 C5；正弦＋2 倍頻 0.35＋3 倍頻 0.12，指數衰減，總長約 1.08 秒 */
    turn: (c, o, t) => { chime(c, o, t, 659.25, 0.5, 0.2, [0.35, 0.12]); chime(c, o, t + 0.28, 523.25, 0.8, 0.2, [0.35, 0.12]); return 1.08; },
    /* 警告（自己倒數 10 秒；也用在房主的擱置提醒）：1046.5Hz 雙嗶，第一聲 0.13 秒、間隔 0.09 秒、第二聲 0.16 秒；正弦＋2 倍頻 0.25 */
    warn: (c, o, t) => { chime(c, o, t, 1046.5, 0.13, 0.16, [0.25]); chime(c, o, t + 0.22, 1046.5, 0.16, 0.16, [0.25]); return 0.38; },
    tap: (c, o, t) => { tone(c, o, t, 880, { d: 0.05, v: 0.1 }); return 0.1; },
    place: (c, o, t) => { wood(c, o, t, 0.28); return 0.15; },
    draw: (c, o, t) => { noise(c, o, t, { d: 0.16, f: 700, q: 0.8, v: 0.12, sweep: 3 }); tone(c, o, t + 0.12, hz(76), { d: 0.1, v: 0.08 }); return 0.3; },
    bot: (c, o, t) => { wood(c, o, t, 0.14); return 0.15; },
    error: (c, o, t) => { tone(c, o, t, 150, { type: 'triangle', d: 0.12, v: 0.22 }); tone(c, o, t + 0.1, 130, { type: 'triangle', d: 0.14, v: 0.2 }); return 0.3; },
    ice: (c, o, t) => { bell(c, o, t, 79, 0.4, 0.2); bell(c, o, t + 0.1, 84, 0.6, 0.2); return 0.8; },
    lose: (c, o, t) => { [67, 63, 60].forEach((m, i) => tone(c, o, t + i * 0.2, hz(m), { d: 0.35, v: 0.17, h2: 0.2 })); return 1.0; },
    win: (c, o, t) => { IDENT.play(c, o, t); [72, 76, 79, 84].forEach((m, i) => bell(c, o, t + 1.2 + i * 0.1, m, 0.7, 0.16)); return 2.2; },
    ident: (c, o, t) => IDENT.play(c, o, t),
    /* 特鳩模式：用卡、翻卡、結冰、搓牌、揭曉、飛過 */
    tjuse: (c, o, t) => { noise(c, o, t, { d: 0.22, f: 900, q: 0.8, v: 0.16, sweep: 4 }); [67, 72, 76].forEach((m, i) => bell(c, o, t + 0.18 + i * 0.07, m, 0.4, 0.15)); return 0.8; },
    tjflip: (c, o, t) => { noise(c, o, t, { d: 0.07, f: 2600, q: 1.2, v: 0.2 }); tone(c, o, t + 0.04, hz(79), { d: 0.12, v: 0.09 }); return 0.2; },
    tjice: (c, o, t) => { [96, 91, 98, 93, 88].forEach((m, i) => bell(c, o, t + i * 0.06, m, 0.35, 0.09)); noise(c, o, t + 0.1, { d: 0.3, f: 5200, q: 2, v: 0.12, sweep: 0.5 }); return 0.7; },
    tjrub: (c, o, t) => { for (let i = 0; i < 4; i++) noise(c, o, t + i * 0.36, { d: 0.26, f: 1100 + i * 260, q: 1.4, v: 0.17, sweep: 1.6 }); return 1.4; },
    tjget: (c, o, t) => { [76, 81, 88].forEach((m, i) => bell(c, o, t + i * 0.08, m, 0.5, 0.17)); return 0.7; },
    tjwhoosh: (c, o, t) => { noise(c, o, t, { d: 0.38, f: 420, q: 0.9, v: 0.22, sweep: 5 }); return 0.4; },
    /* 蓋章：印章「砰」一聲落定——低頻悶響＋短促木頭撞擊＋一點紙面沙沙；t 就是落定的那一刻 */
    stamp: (c, o, t) => {
      tone(c, o, t, 118, { type: 'triangle', a: 0.003, d: 0.22, v: 0.55, glide: 0.45 });
      tone(c, o, t, 58, { type: 'sine', a: 0.003, d: 0.28, v: 0.45 });
      noise(c, o, t, { d: 0.07, f: 900, q: 1.2, v: 0.35 });
      wood(c, o, t + 0.012, 0.22);
      return 0.35;
    },
  };

  const GAIN = 2;                                                       /* 總音量：合成音原本偏小，統一放大（仍留足餘裕不爆音） */
  function master(c) { const g = c.createGain(); g.gain.value = GAIN; g.connect(c.destination); return g; }
  function ctx() {
    if (!AC) { try { AC = new (root.AudioContext || root.webkitAudioContext)(); } catch (_) { return null; } }
    if (root.JutorAudioGuard) root.JutorAudioGuard.wake(AC); else if (AC.state !== 'running') AC.resume();
    return AC;
  }
  function play(name) {
    if (muted || !SOUNDS[name]) return;
    const c = ctx(); if (!c) return;
    if (root.JutorAudioGuard && root.JutorAudioGuard.defer(c, () => play(name))) return;     /* 音效引擎醒了才播 */
    try { SOUNDS[name](c, master(c), c.currentTime + 0.01); } catch (_) { /* 音效失敗不影響遊戲 */ }
  }
  /* 離線渲染（試聽 WAV、測試用）：回傳 AudioBuffer */
  async function render(name) {
    const oc = new OfflineAudioContext(1, 44100 * 3, 44100);
    const dur = SOUNDS[name](oc, master(oc), 0.02);
    const buf = await oc.startRendering(); return { buf, dur };
  }
  /* 勝利蓋章音效排程：印章動畫（CSS sealin .5s，60% 時縮到最小＝落下蓋定）開始後 STAMP_LAND_MS 響一次。
     token（例如這一局的 G）保證同一場勝利只響一次，重繪／重複呼叫都不會再響；減少動態時沒有動畫，直接響。失敗一律吞掉，不影響結算。 */
  const STAMP_LAND_MS = 300, stamped = new WeakSet();
  function stampOnLand(el, token, o = {}) {
    try {
      const { reduce = false, setT = setTimeout, playFn = play } = o;
      if (token && typeof token === 'object') { if (stamped.has(token)) return false; stamped.add(token); }
      const fire = () => { try { playFn('stamp'); } catch (_) { /* */ } };
      if (reduce || !el || !el.addEventListener) { fire(); return true; }
      let started = false;
      const go = () => { if (started) return; started = true; setT(fire, STAMP_LAND_MS); };
      el.addEventListener('animationstart', go, { once: true });
      setT(go, 900);                                  /* 保險：animationstart 沒來（動畫被停用）也不會漏掉 */
      return true;
    } catch (_) { return false; }
  }
  /* 瀏覽器 autoplay 限制：AudioContext 要在使用者互動中建立／resume，之後輪到自己的提示音才響得出來。
     監聽常駐不移除：iPhone 切去別的 App 回來後要再叫醒一次 */
  if (root.addEventListener) {
    const touch = () => { if (!muted) ctx(); };
    ['pointerdown', 'keydown', 'touchend'].forEach((e) => root.addEventListener(e, touch, { capture: true, passive: true }));
  }
  const A = {
    play, render, stampOnLand, STAMP_LAND_MS, IDENT, SOUNDS,
    get muted() { return muted; }, setMuted(m) { muted = !!m; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (_) { /* */ } },
    unlock: ctx,
  };
  if (typeof module === 'object' && module.exports) module.exports = A; else root.RummikubAudio = A;
})(typeof window !== 'undefined' ? window : globalThis);
