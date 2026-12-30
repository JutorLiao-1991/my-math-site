/* 黑白棋、西瓜棋、十字戲專用音效：全部用 WebAudio 即時合成，不用音檔。
   三款各有一組音色，事件名稱相同的部分（tap、turn、win…）用各自的樂器演奏：
   - reversi    鋼琴：黑方從 F、白方從 G 起，一子一音往上爬，翻得越多越像滑奏
   - watermelon 敲西瓜的「咚」、水滴、咬瓜的脆聲與吐籽，旋律用拇指琴
   - ludo       骰盅與木琴，走幾格就由 Do 往上唱幾個音；擊飛是滑笛往下溜；到家與獲勝用西敏寺鐘聲
   共通：輪到你＝往下大三度的「叮咚」（與鳩特拉密同音程）；獲勝都帶「靈光」五音 Do Re Sol La Do。
   調性跟著各款配樂走，配樂開著時才不會打架：黑白棋 D 小調、西瓜棋 F 大調、十字戲 D 大調（所以十字戲整組比 C 高一個全音）。
   每個音效都是排程函式 (c 音訊環境, o 輸出, t 起點, p 參數) => 長度秒數，即時播放、離線量測與測試共用同一份。
   用法：const snd = BoardGameAudio.create('reversi', { context: () => 共用的 AudioContext });
         snd.unlock();（第一次觸控時） snd.play('flip', { n: 3, side: 1 }); snd.mute(true); */
(function (root) {
  'use strict';
  const hz = m => 440 * Math.pow(2, (m - 69) / 12), GLOW = [72, 74, 79, 81, 84];

  /* ---------- 基本元件 ---------- */
  function tone(c, o, t, f, { type = 'sine', a = .003, d = .3, v = .2, to = 0, bend = 0 } = {}) {
    const osc = c.createOscillator(), g = c.createGain(); osc.type = type; osc.frequency.setValueAtTime(f, t);
    if (to) osc.frequency.exponentialRampToValueAtTime(to, t + (bend || a + d));
    g.gain.value = .0001; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
    osc.connect(g); g.connect(o); osc.start(t); osc.stop(t + a + d + .03);
  }
  const buffers = new WeakMap();
  function hiss(c) { // 一秒雜訊，每個音訊環境只做一次；用固定種子，離線量測可重現
    let b = buffers.get(c); if (b) return b; b = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = b.getChannelData(0);
    for (let i = 0, s = 12345; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
    buffers.set(c, b); return b;
  }
  /* 增益要先壓到接近 0：預設值是 1，雜訊在排定時間前漏出一個取樣點就會「喀」一聲 */
  function noise(c, o, t, { type = 'bandpass', f = 1800, to = 0, q = 1, a = .002, d = .05, v = .2, at = 0 } = {}) {
    const s = c.createBufferSource(), k = c.createBiquadFilter(), g = c.createGain(); s.buffer = hiss(c); k.type = type; k.frequency.setValueAtTime(f, t); k.Q.value = q;
    if (to) k.frequency.exponentialRampToValueAtTime(to, t + a + d);
    g.gain.value = .0001; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
    s.connect(k); k.connect(g); g.connect(o); s.start(t, at % .6); s.stop(t + a + d + .02);
  }
  /* 樂器：泛音表 [倍頻, 音量, 長度比例] 加上一點敲擊聲 */
  const voice = (partials, knock) => (c, o, t, m, v = .2, d = .6) => { const f = hz(m); for (const [r, k, l] of partials) if (f * r < 9000) tone(c, o, t, f * r, { d: d * l, v: v * k }); if (knock) noise(c, o, t, { f: knock[0], q: 1.2, d: .014, v: v * knock[1], at: m * .037 }); };
  const piano = voice([[1, 1, 1], [2.002, .4, .62], [3.006, .17, .42], [4.014, .07, .28]], [2400, .3]);
  const kalimba = voice([[1, 1, 1], [2, .1, .5], [5.42, .13, .16]], [1500, .35]);
  const marimba = voice([[1, 1, 1], [3.93, .24, .26], [9.2, .04, .08]], [1100, .5]);
  const bell = voice([[.5, .22, 1.1], [1, 1, 1], [2, .42, .8], [2.76, .16, .5], [5.4, .05, .22]]);
  const run = (inst, notes, gap, v, d) => (c, o, t) => { notes.forEach((m, i) => inst(c, o, t + i * gap, m, v, d)); return (notes.length - 1) * gap + d; };
  const chord = (c, o, t, inst, notes, v, d) => notes.forEach((m, i) => inst(c, o, t + i * .012, m, v, d));
  /* 氣泡聲：音高往上滑的短促正弦 */
  const bubble = (c, o, t, f, v, d = .09) => tone(c, o, t, f, { a: .006, d, v, to: f * 2.3, bend: d });

  /* ---------- 黑白棋：鋼琴 ---------- */
  const BLACK = [65, 67, 69, 72, 74, 77, 79, 81, 84, 86, 89], WHITE = [67, 69, 72, 74, 76, 79, 81, 84, 86, 88, 91];
  const felt = (c, o, t, v = 1) => { tone(c, o, t, 185, { d: .1, v: .4 * v, to: 105 }); noise(c, o, t, { f: 1500, q: .9, d: .034, v: .46 * v }); noise(c, o, t + .004, { type: 'lowpass', f: 480, q: .7, d: .07, v: .42 * v }); };
  const flipGap = n => Math.min(.065, .56 / Math.max(1, n)); // 翻子間隔（秒）：畫面與聲音共用
  const reversi = {
    tap: (c, o, t) => { piano(c, o, t, 84, .1, .12); return .15; },
    /* 落子：棋子放上絨布；佔到角落時多一個明亮的和弦 */
    place: (c, o, t, p) => { felt(c, o, t, 1.4); piano(c, o, t, p.side < 0 ? 60 : 53, .17, .3); if (p.corner) chord(c, o, t + .05, piano, p.side < 0 ? [76, 79, 84] : [74, 77, 81], .08, .7); return p.corner ? .8 : .35; },
    /* 翻子：一子一鍵。走到最高音就折返，n 越大單音越輕 */
    flip: (c, o, t, p) => {
      const n = Math.min(24, Math.max(1, p.n | 0)), keys = p.side < 0 ? WHITE : BLACK, gap = flipGap(n), v = .15 * Math.min(1, Math.sqrt(5 / n)), top = keys.length - 1;
      for (let i = 0; i < n; i++) { const k = i % (2 * top), at = t + i * gap; piano(c, o, at, keys[k > top ? 2 * top - k : k], v, .42); noise(c, o, at, { f: 3200, q: 1.4, d: .016, v: .05, at: i * .05 }); }
      return n * gap + .45;
    },
    pass: (c, o, t) => { piano(c, o, t, 55, .2, .3); piano(c, o, t + .2, 48, .2, .5); return .7; },
    error: (c, o, t) => { piano(c, o, t, 47, .24, .2); piano(c, o, t, 48, .22, .2); return .25; },
    undo: (c, o, t) => run(piano, [76, 72, 67], .07, .1, .22)(c, o, t),
    hint: (c, o, t) => run(piano, [77, 81, 86], .09, .09, .4)(c, o, t),
    start: (c, o, t) => { felt(c, o, t, .7); return run(piano, [65, 67, 72, 74, 77], .07, .1, .5)(c, o, t + .05) + .05; },
    turn: (c, o, t) => { piano(c, o, t, 76, .11, .4); piano(c, o, t + .17, 72, .11, .55); return .75; },
    win: (c, o, t) => { run(piano, GLOW, .09, .16, .6)(c, o, t); chord(c, o, t + .52, piano, [60, 67, 76, 84, 88], .11, 1.4); piano(c, o, t + .7, 91, .1, 1); return 2; },
    lose: (c, o, t) => { run(piano, [69, 65, 62], .24, .15, .7)(c, o, t); piano(c, o, t + .72, 50, .15, 1); return 1.75; },
    draw: (c, o, t) => { chord(c, o, t, piano, [60, 67, 74], .12, .8); chord(c, o, t + .36, piano, [60, 67, 72], .11, 1); return 1.4; },
    pop: (c, o, t) => { bubble(c, o, t, 380, .22); piano(c, o, t + .05, 88, .1, .25); return .3; }
  };

  /* ---------- 西瓜棋：敲瓜、水滴、拇指琴 ---------- */
  const thump = (c, o, t, f = 205, v = 1) => { tone(c, o, t, f, { d: .17, v: .42 * v, to: f * .74, bend: .1 }); tone(c, o, t, f * 2.3, { d: .055, v: .11 * v, to: f * 1.9 }); noise(c, o, t, { f: 460, q: 2.2, d: .05, v: .36 * v }); };
  const crunch = (c, o, t, v = 1) => { [0, .028, .05, .083, .105, .15].forEach((dt, i) => noise(c, o, t + dt, { f: [2300, 1500, 2700, 1300, 2000, 1100][i], q: 1.1, d: .024 + i * .004, v: [.3, .22, .26, .2, .16, .12][i] * v, at: i * .11 })); noise(c, o, t + .02, { type: 'lowpass', f: 1000, to: 260, q: .8, d: .22, v: .3 * v }); };
  const watermelon = {
    tap: (c, o, t) => { bubble(c, o, t, 520, .2, .06); return .1; },
    select: (c, o, t) => { bubble(c, o, t, 400, .34, .09); return .14; },
    move: (c, o, t) => { noise(c, o, t, { f: 900, to: 600, q: .8, a: .03, d: .1, v: .05 }); thump(c, o, t + .12, 205, .46); return .35; },
    /* 圍死擊飛：先重重一敲再咬下去，把籽一顆一顆吐出來（敲和咬錯開，才不會被限幅器一起壓低） */
    capture: (c, o, t, p) => { const n = Math.min(6, Math.max(1, p.n | 0)); thump(c, o, t, 160, 1); crunch(c, o, t + .06, 1.1); for (let i = 0; i < n; i++) { const at = t + .3 + i * .085; noise(c, o, at, { f: 1700, to: 3000, q: 1, d: .03, v: .1, at: i * .09 }); kalimba(c, o, at + .015, [72, 74, 76, 79, 81, 84][i], .17, .35); } return .36 + n * .085 + .35; },
    error: (c, o, t) => { thump(c, o, t, 135, .55); thump(c, o, t + .1, 118, .5); return .3; },
    undo: (c, o, t) => run(kalimba, [79, 76, 72], .07, .1, .22)(c, o, t),
    hint: (c, o, t) => run(kalimba, [79, 84, 88], .09, .1, .4)(c, o, t),
    start: (c, o, t) => { thump(c, o, t, 205, .8); thump(c, o, t + .16, 230, .8); kalimba(c, o, t + .32, 72, .14, .4); kalimba(c, o, t + .4, 79, .14, .5); return .95; },
    turn: (c, o, t) => { kalimba(c, o, t, 76, .13, .4); kalimba(c, o, t + .17, 72, .13, .55); return .75; },
    win: (c, o, t) => { run(kalimba, GLOW, .1, .19, .6)(c, o, t); [0, .13, .26].forEach((d, i) => thump(c, o, t + .56 + d, [170, 190, 230][i], .6)); chord(c, o, t + .82, kalimba, [72, 76, 79, 84], .13, 1.1); bubble(c, o, t + 1.1, 700, .08); bubble(c, o, t + 1.22, 900, .07); return 2; },
    lose: (c, o, t) => { run(kalimba, [67, 64, 60, 57], .2, .18, .6)(c, o, t); thump(c, o, t + .85, 130, .6); return 1.3; },
    draw: (c, o, t) => run(kalimba, [72, 76, 72, 67], .17, .15, .6)(c, o, t),
    pop: (c, o, t) => { bubble(c, o, t, 330, .26, .11); bubble(c, o, t + .075, 620, .2, .08); return .2; }
  };

  /* ---------- 十字戲：骰盅、木琴、西敏寺鐘 ---------- */
  const SCALE = [62, 64, 66, 67, 69, 71], tick = (c, o, t, f, v) => { noise(c, o, t, { f, q: 3, d: .016, v, at: f / 9000 }); tone(c, o, t, f * .42, { type: 'triangle', d: .026, v: v * .5 }); };
  const ludo = {
    tap: (c, o, t) => { tick(c, o, t, 2100, .5); return .05; },
    /* 骰盅搖動：約 0.5 秒，間隔越來越長 */
    roll: (c, o, t) => { [0, .045, .1, .15, .21, .28, .36, .46].forEach((d, i) => tick(c, o, t + d, [2500, 1900, 2900, 2200, 2700, 2000, 2400, 1800][i], [.8, 1, .8, 1.05, .86, 1, .8, .62][i])); noise(c, o, t, { type: 'lowpass', f: 500, q: .6, a: .05, d: .42, v: .3 }); return .55; },
    /* 骰子停下：點數越大音越高；六點多一聲鐘 */
    land: (c, o, t, p) => { const n = Math.min(6, Math.max(1, p.n | 0)); tone(c, o, t, 170, { d: .1, v: .4, to: 95 }); tick(c, o, t, 1700, .55); marimba(c, o, t + .05, SCALE[n - 1] + 12, .13, .35); if (n === 6) { bell(c, o, t + .14, 86, .11, .7); return .9; } return .45; },
    /* 一格一音：走幾格就唱幾個音 */
    step: (c, o, t, p) => { marimba(c, o, t, SCALE[Math.max(0, p.n | 0) % 6], .32, .24); return .25; },
    out: (c, o, t) => { bubble(c, o, t, 260, .2, .07); marimba(c, o, t + .07, 69, .2, .3); marimba(c, o, t + .16, 74, .2, .4); return .6; },
    stop: (c, o, t) => { tone(c, o, t, 200, { d: .09, v: .42, to: 120 }); tick(c, o, t, 1500, .35); return .12; },
    /* 擊飛：滑笛往下溜，再「咚」一聲回基地 */
    knock: (c, o, t) => { tick(c, o, t, 1900, .3); tone(c, o, t + .04, 1180, { a: .02, d: .42, v: .15, to: 330 }); tone(c, o, t + .04, 2360, { a: .02, d: .36, v: .025, to: 660 }); tone(c, o, t + .46, 150, { d: .16, v: .42, to: 78 }); marimba(c, o, t + .46, 50, .16, .3); return .8; },
    home: (c, o, t) => run(bell, [78, 76, 74, 69], .17, .15, .7)(c, o, t),
    pass: (c, o, t) => { marimba(c, o, t, 59, .17, .18); marimba(c, o, t + .13, 55, .17, .25); return .4; },
    error: (c, o, t) => { marimba(c, o, t, 50, .2, .12); marimba(c, o, t + .09, 49, .2, .16); return .27; },
    start: (c, o, t) => { bell(c, o, t, 74, .12, .8); return run(marimba, [62, 66, 69, 74], .08, .16, .35)(c, o, t + .1) + .1; },
    turn: (c, o, t) => { marimba(c, o, t, 78, .15, .35); marimba(c, o, t + .17, 74, .15, .5); return .7; },
    win: (c, o, t) => { run(bell, [74, 78, 76, 69, 69, 76, 78, 74], .19, .15, .9)(c, o, t); run(marimba, GLOW.map(m => m + 2), .08, .13, .4)(c, o, t + 1.5); chord(c, o, t + 1.9, bell, [74, 81, 86], .09, 1.1); return 3; },
    lose: (c, o, t) => { run(marimba, [69, 67, 64, 61], .17, .19, .4)(c, o, t); marimba(c, o, t + .72, 50, .22, .7); return 1.45; },
    /* 特鳩模式：抽卡、翻卡、用卡、收下、飛過、爆開、烏龜慢爬、飛機、挖洞、掉下去 */
    draw: (c, o, t) => { noise(c, o, t, { f: 1500, to: 3400, q: 1, a: .02, d: .12, v: .24 }); marimba(c, o, t + .08, 69, .14, .3); return .4; },
    tjflip: (c, o, t) => { noise(c, o, t, { f: 2600, q: 1.2, d: .07, v: .28 }); marimba(c, o, t + .04, 78, .12, .25); return .3; },
    tjuse: (c, o, t) => { noise(c, o, t, { f: 800, to: 3200, q: .8, a: .03, d: .22, v: .24 }); run(bell, [69, 74, 78], .07, .13, .5)(c, o, t + .18); return .85; },
    tjget: (c, o, t) => run(bell, [78, 81, 86], .08, .14, .5)(c, o, t),
    tjwhoosh: (c, o, t) => { noise(c, o, t, { f: 420, to: 2200, q: .9, a: .04, d: .4, v: .34 }); return .5; },
    tjboom: (c, o, t) => { tone(c, o, t, 150, { d: .5, v: .5, to: 42 }); noise(c, o, t, { type: 'lowpass', f: 2600, to: 200, q: .6, d: .55, v: .5 }); [86, 90, 93].forEach((m, i) => bell(c, o, t + .12 + i * .05, m, .07, .5)); return .8; },
    tjslow: (c, o, t) => { [50, 54, 50, 47].forEach((m, i) => marimba(c, o, t + i * .42, m, .24, .4)); return 1.75; },
    tjplane: (c, o, t) => { tone(c, o, t, 92, { type: 'triangle', a: .2, d: 1.5, v: .3, to: 260, bend: 1.6 }); noise(c, o, t, { f: 500, to: 1900, q: .7, a: .25, d: 1.4, v: .2 }); return 1.8; },
    tjdig: (c, o, t) => { [0, .3, .6].forEach((d, i) => { noise(c, o, t + d, { f: 700 + i * 150, q: 1.1, a: .01, d: .13, v: .34, at: i * .2 }); tone(c, o, t + d, 130, { d: .08, v: .25, to: 90 }); }); return .85; },
    tjfall: (c, o, t) => { tone(c, o, t, 900, { a: .01, d: .55, v: .2, to: 120 }); tone(c, o, t + .55, 110, { d: .2, v: .45, to: 60 }); return .85; },
    pop: (c, o, t) => { bubble(c, o, t, 300, .42, .09); tick(c, o, t + .06, 2300, .3); return .16; }
  };
  const PACKS = { reversi, watermelon, ludo };

  /* ---------- 播放：總音量 → 限幅器（同時響再多也不爆音）---------- */
  const LEVEL = 1.8, MAX = 14;
  function chain(c) {
    const input = c.createGain(), limit = c.createDynamicsCompressor(), out = c.createGain(); input.gain.value = LEVEL;
    limit.threshold.value = -9; limit.knee.value = 6; limit.ratio.value = 14; limit.attack.value = .002; limit.release.value = .14; out.gain.value = .82;
    input.connect(limit); limit.connect(out); out.connect(c.destination); return input;
  }
  const failed = e => console.warn('音效喚醒失敗，下次觸碰再試：', e);
  function create(name, opt = {}) {
    const pack = PACKS[name]; if (!pack) throw new Error('unknown sound pack: ' + name);
    let c = null, bus = null, muted = false; const last = {}; let live = [];
    function ctx() {
      if (c) return c;
      try { c = (opt.context && opt.context()) || new (root.AudioContext || root.webkitAudioContext)(); bus = chain(c); if (muted) bus.gain.value = 0; } catch (e) { c = null; }
      return c;
    }
    function fire(n, p) {
      const now = c.currentTime; live = live.filter(x => x > now);
      if (live.length >= MAX || now - (last[n] ?? -1) < .03) return false; // 同一個聲音 30 毫秒內不重複，同時最多 14 個
      try { last[n] = now; live.push(now + pack[n](c, bus, now + .006, p || {})); return true; } catch (e) { return false; } // 沒有聲音也照常遊戲
    }
    function play(n, p) {
      if (muted || !pack[n]) return false; const a = ctx(); if (!a) return false;
      if (a.state === 'running') return fire(n, p);
      /* 還沒喚醒（或被來電中斷）：先喚醒，太晚才醒就不補播，避免一次湧出一堆聲音 */
      const G = root.JutorAudioGuard; if (G) { G.defer(a, () => { if (!muted) fire(n, p); }, 350); return false; }
      const asked = Date.now(); try { Promise.resolve(a.resume()).then(() => { if (!muted && Date.now() - asked < 350) fire(n, p); }, failed); } catch (e) { failed(e); }
      return false;
    }
    function unlock() { const a = ctx(), G = root.JutorAudioGuard; if (a && G) G.wake(a); else if (a && a.state !== 'running') try { Promise.resolve(a.resume()).catch(failed); } catch (e) { failed(e); } }
    function mute(on) { muted = !!on; if (bus) { bus.gain.cancelScheduledValues(c.currentTime); bus.gain.setTargetAtTime(muted ? 0 : LEVEL, c.currentTime, .015); } }
    return { play, unlock, mute, ctx: () => c, names: Object.keys(pack) };
  }
  const INST = { tone, noise, piano, kalimba, marimba, bell }; // 配樂（board_game_music.js）用同一組樂器
  const api = { PACKS, INST, create, chain, flipGap };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BoardGameAudio = api;
})(typeof self !== 'undefined' ? self : this);
