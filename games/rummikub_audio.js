/* 鳩特拉密：WebAudio 合成音效（不用音檔）＋靜音。所有聲音都是「排程函式」，即時播放與離線渲染（試聽 WAV、測試）共用同一份。 */
(function (root) {
  'use strict';
  const KEY = 'rk_mute', VKEY = 'rk_ident';
  let AC = null, muted = false, ident = 1;
  try { muted = localStorage.getItem(KEY) === '1'; ident = +localStorage.getItem(VKEY) || 1; } catch (_) { /* 沒有 localStorage 就用預設 */ }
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

  /* 鳩特識別音（開局與勝利）：三個版本供選 */
  const IDENT = {
    1: { name: '鳩鳴', note: '兩聲柔和的「咕—咕」（像鴿子），最後接一個亮音收尾，溫和', play(c, o, t) {
      tone(c, o, t, hz(64), { d: 0.22, v: 0.22, vib: 0.012, glide: 1.04 });
      tone(c, o, t + 0.26, hz(67), { d: 0.26, v: 0.22, vib: 0.012, glide: 1.04 });
      bell(c, o, t + 0.56, 79, 0.7, 0.2); return 1.3; } },
    2: { name: '靈光', note: '五聲音階快速上行的玻璃琴閃音，像解出題目的「叮叮叮叮叮」，輕快', play(c, o, t) {
      [72, 74, 79, 81, 84].forEach((m, i) => bell(c, o, t + i * 0.085, m, 0.45, 0.17));
      bell(c, o, t + 0.5, 91, 0.8, 0.14); return 1.3; } },
    3: { name: '落牌定音', note: '兩下木牌敲桌聲，接一個溫暖的大三和弦，像把牌落桌定案，穩重', play(c, o, t) {
      wood(c, o, t, 0.32); wood(c, o, t + 0.16, 0.26);
      [60, 64, 67, 72].forEach((m, i) => tone(c, o, t + 0.36, hz(m), { type: 'triangle', a: 0.03, d: 0.8, v: 0.13 - i * 0.012 })); return 1.3; } },
  };
  const SOUNDS = {
    tap: (c, o, t) => { tone(c, o, t, 880, { d: 0.05, v: 0.1 }); return 0.1; },
    place: (c, o, t) => { wood(c, o, t, 0.28); return 0.15; },
    draw: (c, o, t) => { noise(c, o, t, { d: 0.16, f: 700, q: 0.8, v: 0.12, sweep: 3 }); tone(c, o, t + 0.12, hz(76), { d: 0.1, v: 0.08 }); return 0.3; },
    bot: (c, o, t) => { wood(c, o, t, 0.14); return 0.15; },
    error: (c, o, t) => { tone(c, o, t, 150, { type: 'triangle', d: 0.12, v: 0.22 }); tone(c, o, t + 0.1, 130, { type: 'triangle', d: 0.14, v: 0.2 }); return 0.3; },
    ice: (c, o, t) => { bell(c, o, t, 79, 0.4, 0.2); bell(c, o, t + 0.1, 84, 0.6, 0.2); return 0.8; },
    lose: (c, o, t) => { [67, 63, 60].forEach((m, i) => tone(c, o, t + i * 0.2, hz(m), { d: 0.35, v: 0.17, h2: 0.2 })); return 1.0; },
    win: (c, o, t) => { const n = IDENT[ident] || IDENT[1]; n.play(c, o, t); [72, 76, 79, 84].forEach((m, i) => bell(c, o, t + 1.2 + i * 0.1, m, 0.7, 0.16)); return 2.2; },
    ident: (c, o, t) => (IDENT[ident] || IDENT[1]).play(c, o, t),
  };

  const GAIN = 2;                                                       /* 總音量：合成音原本偏小，統一放大（仍留足餘裕不爆音） */
  function master(c) { const g = c.createGain(); g.gain.value = GAIN; g.connect(c.destination); return g; }
  function ctx() {
    if (!AC) { try { AC = new (root.AudioContext || root.webkitAudioContext)(); } catch (_) { return null; } }
    if (AC.state === 'suspended') AC.resume();
    return AC;
  }
  function play(name) {
    if (muted || !SOUNDS[name]) return;
    const c = ctx(); if (!c) return;
    try { SOUNDS[name](c, master(c), c.currentTime + 0.01); } catch (_) { /* 音效失敗不影響遊戲 */ }
  }
  function previewIdent(v) { const was = ident; ident = v; const c = ctx(); if (c) IDENT[v].play(c, master(c), c.currentTime + 0.01); ident = was; }
  /* 離線渲染（試聽 WAV、測試用）：回傳 AudioBuffer */
  async function render(name, v) {
    const was = ident; if (v) ident = v;
    const oc = new OfflineAudioContext(1, 44100 * 3, 44100);
    const dur = SOUNDS[name](oc, master(oc), 0.02); ident = was;
    const buf = await oc.startRendering(); return { buf, dur };
  }
  const A = {
    play, previewIdent, render, IDENT, SOUNDS,
    get muted() { return muted; }, setMuted(m) { muted = !!m; try { localStorage.setItem(KEY, muted ? '1' : '0'); } catch (_) { /* */ } },
    get ident() { return ident; }, setIdent(v) { if (IDENT[v]) { ident = v; try { localStorage.setItem(VKEY, v); } catch (_) { /* */ } } },
    unlock: ctx,
  };
  if (typeof module === 'object' && module.exports) module.exports = A; else root.RummikubAudio = A;
})(typeof window !== 'undefined' ? window : globalThis);
