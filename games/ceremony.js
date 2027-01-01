/* 鳩特益智遊戲：每季頒獎典禮
   - 新一季開季 14 天內，這台裝置第一次進入某個遊戲時播放（每季每個遊戲只播一次）。
   - 先出現帷幕「點一下入場」（iPhone 要點過畫面才能出聲音），接著頒獎台升起，
     鼓聲滾奏後依序揭曉季軍、亞軍、冠軍；冠軍出場時鑼／鈸＋彩帶。
   - 主榜完整演出，其他項目用翻牌總覽（五子棋只用主榜）；沒人上榜寫「從缺」。
   - 各遊戲沿用自己的風格；配樂用網站內的真實樂器取樣（FluidR3_GM，CC BY 3.0），打擊樂即時合成。
   - 網址加 ?ceremony=1 可強制播放（測試用），搭配 ?season_now=2027-01-02 模擬日期。
   用法：<script src="season.js"></script><script src="ceremony.js" data-game="xiangqi" defer></script> */
(function () {
  'use strict';
  const S = window.JutorSeason;
  if (!S) return;
  const me = document.currentScript, GAME = me && me.dataset.game, BASE = (me && me.src || '').replace(/[^/]*$/, '');
  const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const DAY = 864e5, WINDOW = 14 * DAY;

  /* ---------- 風格 ---------- */
  const T = {
    xiangqi: { music: 'east', roll: 'tanggu', climax: 'luo', num: ['壹', '貳', '參'], conf: ['#d62c1f', '#f2c14e', '#ff8fa3', '#fff1c1'], shape: 'petal',
      v: '--bg:#2b0c08;--bg2:#5a1610;--cur:#9e1b14;--cur2:#6a0f0a;--trim:#e9c46a;--ink:#fff3d6;--pod:#7a1c12;--pod2:#3e0d08;--podink:#f3cf72;--card:#fff4dc;--cardink:#4a1208;--font:"LXGW WenKai TC","Noto Serif TC",serif', hello: '鑼鼓齊鳴' },
    chess: { music: 'organ', roll: 'timpani', climax: 'cymbal', num: ['I', 'II', 'III'], conf: ['#e8d28a', '#ffffff', '#b9c3cf', '#d4af37'], shape: 'rect',
      v: '--bg:#0d1118;--bg2:#27303d;--cur:#2a1f3d;--cur2:#140f20;--trim:#d4af37;--ink:#f3efe6;--pod:#f2f0ea;--pod2:#b8b4aa;--podink:#3a3a3a;--card:#ffffff;--cardink:#1b1f27;--font:"Cormorant Garamond","Noto Serif TC",Georgia,serif', hello: '群英加冕' },
    shogi: { music: 'east', roll: 'taiko', climax: 'kane', num: ['一', '二', '三'], conf: ['#ffc2d1', '#ffe5ec', '#f7a1b5', '#fffaf0'], shape: 'petal',
      v: '--bg:#14192e;--bg2:#2e3a63;--cur:#24305a;--cur2:#121a36;--trim:#e9d8a6;--ink:#fbf4e4;--pod:#e3c28d;--pod2:#a97c43;--podink:#3b2612;--card:#fffaf0;--cardink:#2b1d0f;--font:"Noto Serif TC","Hiragino Mincho ProN",serif', hello: '表彰式' },
    hanafuda: { music: 'east', roll: 'taiko', climax: 'kane', num: ['壹', '貳', '參'], conf: ['#ffb7c5', '#e63946', '#f4a261', '#fff1e6'], shape: 'maple',
      v: '--bg:#1a0b0b;--bg2:#4a1414;--cur:#b3202a;--cur2:#5e0e14;--trim:#f1d48a;--ink:#fff4e6;--pod:#2b2b2b;--pod2:#0e0e0e;--podink:#e9c46a;--card:#f4ecd6;--cardink:#3a1010;--font:"Noto Serif TC","Hiragino Mincho ProN",serif', hello: '花合わせ表彰' },
    gomoku: { music: 'east', roll: 'taiko', climax: 'luo', num: ['一', '二', '三'], conf: ['#111111', '#f8f8f2', '#d9b26f', '#f8f8f2'], shape: 'stone',
      v: '--bg:#1b130a;--bg2:#4a3518;--cur:#3d5a3a;--cur2:#1f3320;--trim:#e2c37a;--ink:#fbf3df;--pod:#e1b56b;--pod2:#a87a35;--podink:#3a2610;--card:#fffaf0;--cardink:#2a1d0c;--font:"LXGW WenKai TC","Noto Serif TC",serif', hello: '黑白對弈' },
    rummikub: { music: 'organ', roll: 'snare', climax: 'chime', num: ['1', '2', '3'], conf: ['#d8402f', '#2f6fd8', '#1d1d1d', '#e89a22'], shape: 'rect',
      v: '--bg:#0f2219;--bg2:#24503a;--cur:#1f5a3c;--cur2:#0f3322;--trim:#e6c46a;--ink:#fdf6e3;--pod:#f6efdc;--pod2:#c9bb94;--podink:#1f5a3c;--card:#fffaf0;--cardink:#14281d;--font:"LXGW WenKai TC","Noto Serif TC",serif', hello: '牌桌封王' },
    riichi: { music: 'east', roll: 'taiko', climax: 'luo', num: ['一', '二', '三'], conf: ['#e8c15a', '#c0392b', '#2f8f6b', '#fbf6e9'], shape: 'rect',
      v: '--bg:#0b161b;--bg2:#1d3f44;--cur:#1f5a4c;--cur2:#0e2f2a;--trim:#e8c15a;--ink:#f6f1e2;--pod:#fbf6e9;--pod2:#cdbf98;--podink:#1f5a4c;--card:#fffaf0;--cardink:#1a2a2e;--font:"LXGW WenKai TC","Noto Serif TC",serif', hello: '雀士加冕' },
    minesweeper: { music: 'bugle', roll: 'snare', climax: 'cymbal', num: ['1', '2', '3'], conf: ['#c9e05a', '#e3d27a', '#6b7140', '#f3eccf'], shape: 'star',
      v: '--bg:#151809;--bg2:#3c4322;--cur:#4b5326;--cur2:#2a2f14;--trim:#e3d27a;--ink:#f3eccf;--pod:#6e6e3b;--pod2:#3b3b1d;--podink:#f0dc72;--card:#efe6c8;--cardink:#1d2114;--font:"Bahnschrift","DIN Condensed","PingFang TC",sans-serif', hello: '授勳典禮' },
    sudoku: { music: 'east', roll: 'snare', climax: 'chime', num: ['1', '2', '3'], conf: ['#2c4f86', '#c23b2a', '#b08a3e', '#f4ecda'], shape: 'rect',
      v: '--bg:#efe6d0;--bg2:#fffaf0;--cur:#2c4f86;--cur2:#1b335c;--trim:#b08a3e;--ink:#211c18;--pod:#fffdf6;--pod2:#d9ccad;--podink:#2c4f86;--card:#ffffff;--cardink:#211c18;--font:"Noto Serif TC","Songti TC",serif', hello: '解題名人' }
  };

  /* ---------- 聲音 ---------- */
  let ctx = null, out = null, mus = null, sfx = null, live = [];
  const NN = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'], nm = m => NN[m % 12] + (Math.floor(m / 12) - 1);
  const midi = s => { const m = /^([A-G]b?)(\d)$/.exec(s); return NN.indexOf(m[1]) + 12 * (+m[2] + 1); };
  const SETS = {
    flute: ['audio/xiangqi/flute/', 'A4 A5 B4 B5 D4 D5 D6 E4 E5 G4 G5'],
    koto: ['audio/xiangqi/koto/', 'A2 A3 A4 B2 B3 B4 D3 D4 D5 E3 E4 E5 G2 G3 G4 G5'],
    strings: ['audio/xiangqi/strings/', 'A2 A3 B2 B3 D3 D4 E3 E4 G2 G3'],
    organ: ['audio/chess/organ/', 'A2 A3 A4 A5 B2 B3 B4 B5 D2 D3 D4 D5 D6 Db3 Db4 Db5 Db6 E2 E3 E4 E5 G2 G3 G4 G5 Gb2 Gb3 Gb4 Gb5'],
    bells: ['audio/chess/bells/', 'A5 D5 D6 Gb5']
  };
  const bank = {}, loading = {};
  function audio() {
    if (!ctx) {
      const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
      try { ctx = new C(); } catch (e) { return null; }
      out = ctx.createGain(); out.gain.value = .9;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
      out.connect(comp); comp.connect(ctx.destination);
      mus = ctx.createGain(); mus.gain.value = .55; mus.connect(out);
      sfx = ctx.createGain(); sfx.gain.value = .9; sfx.connect(out);
    }
    if (window.JutorAudioGuard) JutorAudioGuard.wake(ctx); else if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }
  /* 典禮的每一段聲音：醒著才排；中途切走就跳過，回來從當下那一段接著響，不會一次湧出來 */
  function cue(fn) { if (ctx && !(window.JutorAudioGuard && JutorAudioGuard.defer(ctx, fn))) fn(); }
  function load(insts) {
    if (!audio()) return Promise.resolve();
    return Promise.all(insts.map(inst => loading[inst] || (loading[inst] = Promise.all(SETS[inst][1].split(' ').map(n =>
      fetch(BASE + SETS[inst][0] + n + '.mp3').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })
        .then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej))).then(ab => { (bank[inst] = bank[inst] || {})[midi(n)] = ab; })
    )).catch(() => { /* 取樣載入失敗就用合成音 */ }))));
  }
  const track = n => { live.push(n); return n; };
  function tone(m, t, { vol = .2, dur = 1, type = 'triangle', to = mus, attack = .02, vib = 0 } = {}) {
    const o = track(ctx.createOscillator()), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = type; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
    if (vib) { const l = track(ctx.createOscillator()), lg = ctx.createGain(); l.frequency.value = 5.2; lg.gain.value = vib; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur + .1); }
    f.type = 'lowpass'; f.frequency.value = 2600;
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.setValueAtTime(vol, t + Math.max(attack, dur * .6)); g.gain.exponentialRampToValueAtTime(.0001, t + dur);
    o.connect(f); f.connect(g); g.connect(to); o.start(t); o.stop(t + dur + .05);
  }
  function note(inst, m, t, { vol = .3, dur = 1.6, to = mus, attack = .015, release = .4 } = {}) {
    const set = bank[inst];
    if (!set) return tone(m, t, { vol: vol * .7, dur, type: inst === 'organ' ? 'sawtooth' : inst === 'koto' ? 'triangle' : 'sine', to, attack: inst === 'strings' || inst === 'organ' ? .12 : .01 });
    let k = m; if (!set[k]) k = Object.keys(set).map(Number).reduce((a, b) => Math.abs(b - m) < Math.abs(a - m) ? b : a);
    const src = track(ctx.createBufferSource()), g = ctx.createGain();
    src.buffer = set[k]; src.playbackRate.value = Math.pow(2, (m - k) / 12);
    const end = Math.min(t + dur, t + src.buffer.duration / src.playbackRate.value);
    g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.setValueAtTime(vol, Math.max(t + attack, end - release)); g.gain.linearRampToValueAtTime(.0001, end);
    src.connect(g); g.connect(to); src.start(t); src.stop(end + .05);
  }
  function noise(t, dur, { vol = .3, type = 'bandpass', f = 1800, q = .8, to = sfx, decay = dur } = {}) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur)), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const s = track(ctx.createBufferSource()), fl = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = buf; fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + decay);
    s.connect(fl); fl.connect(g); g.connect(to); s.start(t); s.stop(t + dur + .02);
  }
  function drum(t, { f = 70, vol = .8, decay = .5, click = .25 } = {}) {
    const o = track(ctx.createOscillator()), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f * 2.2, t); o.frequency.exponentialRampToValueAtTime(f, t + .06);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0001, t + decay);
    o.connect(g); g.connect(sfx); o.start(t); o.stop(t + decay + .05);
    if (click) noise(t, .05, { vol: click, f: 900, q: .7 });
  }
  function metal(t, base, ratios, { vol = .25, decay = 2.4, bend = 0 } = {}) {
    ratios.forEach((r, i) => {
      const o = track(ctx.createOscillator()), g = ctx.createGain(); o.type = 'sine';
      o.frequency.setValueAtTime(base * r, t); if (bend) o.frequency.exponentialRampToValueAtTime(base * r * bend, t + .35);
      g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(vol / (1 + i * .45), t + .004); g.gain.exponentialRampToValueAtTime(.0001, t + decay * (1 - i * .08));
      o.connect(g); g.connect(sfx); o.start(t); o.stop(t + decay + .05);
    });
  }
  const PERC = {
    hit(kind, t, v = 1) {
      if (kind === 'tanggu') drum(t, { f: 95, vol: .7 * v, decay: .35, click: .2 * v });
      else if (kind === 'taiko') drum(t, { f: 62, vol: .9 * v, decay: .6, click: .3 * v });
      else if (kind === 'timpani') drum(t, { f: 73, vol: .7 * v, decay: .9, click: .08 * v });
      else noise(t, .12, { vol: .35 * v, f: 2600, q: .6, decay: .11 }); /* 小鼓 */
    },
    roll(kind, t, dur) {
      const n = Math.round(dur * (kind === 'snare' ? 26 : kind === 'timpani' ? 18 : 11));
      for (let i = 0; i < n; i++) { const p = i / n; this.hit(kind, t + dur * Math.pow(p, kind === 'snare' || kind === 'timpani' ? 1 : .85), .25 + .75 * p); }
      return t + dur;
    },
    climax(kind, t) {
      if (kind === 'luo') { metal(t, 620, [1, 1.52, 2.11, 2.73, 3.4], { vol: .3, decay: 1.6, bend: 1.12 }); noise(t, .5, { vol: .25, type: 'highpass', f: 5000, decay: .45 }); }
      else if (kind === 'kane') { metal(t, 196, [1, 1.47, 2.09, 2.56, 3.2, 4.1], { vol: .35, decay: 3.6 }); drum(t, { f: 55, vol: .9, decay: .8 }); }
      else if (kind === 'chime') { [86, 81, 78, 74].forEach((m, i) => note('bells', m, t + i * .12, { vol: .35, dur: 3, to: sfx })); }
      else { noise(t, 2.6, { vol: .5, type: 'highpass', f: 6000, decay: 2.4 }); noise(t, .3, { vol: .3, f: 3500, q: .5, decay: .25 }); drum(t, { f: 60, vol: .8, decay: .9 }); }
    },
    small(kind, t) {
      if (kind === 'luo') metal(t, 780, [1, 1.52, 2.11], { vol: .18, decay: .9, bend: 1.1 });
      else if (kind === 'kane') metal(t, 392, [1, 1.47, 2.09, 2.56], { vol: .2, decay: 1.8 });
      else if (kind === 'chime') note('bells', 81, t, { vol: .25, dur: 2, to: sfx });
      else noise(t, 1, { vol: .25, type: 'highpass', f: 7000, decay: .9 });
    },
    tick(t) { noise(t, .04, { vol: .22, f: 3200, q: 2, decay: .04 }); }
  };
  /* 配樂片段：east＝笛子＋筝＋弦樂，G 宮五聲音階（G A B D E）；organ＝管風琴＋管鐘，D 大調；bugle＝軍號＋弦樂 */
  const MUS = {
    east: {
      insts: ['flute', 'koto', 'strings'],
      pad(t, dur, root = 43) { [root, root + 7, root + 12 + 4].forEach(m => note('strings', m, t, { vol: .12, dur, attack: .4, release: 1 })); },
      intro(t) {
        const b = .32, mel = [[74, 1], [76, 1], [79, 1], [81, 1], [79, 2], [76, 1], [74, 1], [76, 1], [79, 1], [81, 1], [83, 1], [81, 4]];
        let x = t; mel.forEach(([m, d]) => { note('flute', m, x, { vol: .32, dur: d * b + .4 }); x += d * b; });
        for (let i = 0; i < 16; i++) note('koto', [55, 62, 67, 71][i % 4] + (i >= 8 ? 2 : 0), t + i * b, { vol: .2, dur: 1.2 });
        this.pad(t, 16 * b + 1);
        return x;
      },
      champion(t) {
        const b = .26, mel = [[79, 1], [81, 1], [83, 1], [86, 2], [83, 1], [81, 1], [83, 1], [86, 1], [88, 2], [86, 4]];
        let x = t; mel.forEach(([m, d]) => { note('flute', m, x, { vol: .36, dur: d * b + .5 }); x += d * b; });
        for (let i = 0; i < 10; i++) note('koto', 55 + [0, 2, 4, 7, 9, 12, 14, 16, 19, 21][i], t + i * .05, { vol: .18, dur: 1.4 });
        for (let i = 0; i < 16; i++) note('koto', [43, 50, 55, 59][i % 4], t + .6 + i * b, { vol: .16, dur: 1 });
        this.pad(t, x - t + 1.5);
        return x;
      },
      calm(t, dur) { const b = .5; for (let i = 0; i * b < dur; i++) note('koto', [67, 71, 74, 76, 74, 71][i % 6], t + i * b, { vol: .13, dur: 1.4 }); this.pad(t, dur, 43); },
      end(t) { [55, 62, 67, 71, 74, 79].forEach((m, i) => note('koto', m, t + i * .07, { vol: .2, dur: 2.2 })); note('flute', 79, t + .4, { vol: .3, dur: 2.4 }); this.pad(t, 3); }
    },
    organ: {
      insts: ['organ', 'bells'],
      chord(t, ms, dur, vol = .15) { ms.forEach(m => note('organ', m, t, { vol, dur, attack: .05, release: .5 })); },
      intro(t) {
        const b = .55, ch = [[50, 62, 66, 69], [45, 61, 64, 69], [47, 62, 66, 71], [42, 61, 66, 69], [43, 59, 62, 67], [38, 57, 62, 66], [43, 59, 62, 67], [45, 61, 64, 69]];
        ch.forEach((c, i) => this.chord(t + i * b, c, b + .1, .11));
        [78, 76, 74, 73, 71, 69, 71, 73].forEach((m, i) => note('organ', m, t + i * b, { vol: .16, dur: b + .1 }));
        return t + ch.length * b;
      },
      champion(t) {
        const b = .24, mel = [[74, 1], [78, 1], [81, 1], [86, 3], [81, 1], [86, 4]];
        let x = t; mel.forEach(([m, d]) => { note('organ', m, x, { vol: .2, dur: d * b + .2 }); x += d * b; });
        this.chord(t, [38, 50, 57, 62, 66], x - t + 1.6, .12);
        [74, 78, 81, 86].forEach((m, i) => note('bells', m, t + .2 + i * .25, { vol: .28, dur: 3, to: sfx }));
        return x;
      },
      calm(t, dur) { const ch = [[50, 62, 66], [45, 61, 64], [47, 62, 66], [42, 61, 66]]; for (let i = 0; i * 1.6 < dur; i++) this.chord(t + i * 1.6, ch[i % 4], 1.7, .08); },
      end(t) { this.chord(t, [38, 50, 57, 62, 66, 74], 3.2, .13); note('bells', 86, t, { vol: .3, dur: 3, to: sfx }); }
    },
    bugle: {
      insts: ['strings'],
      horn(m, t, d, vol = .22) { tone(m, t, { vol, dur: d, type: 'sawtooth', attack: .03, vib: 3 }); tone(m - 12, t, { vol: vol * .35, dur: d, type: 'square', attack: .03 }); },
      pad(t, dur) { [48, 55, 64].forEach(m => note('strings', m, t, { vol: .12, dur, attack: .4, release: 1 })); },
      intro(t) { const b = .22, mel = [[67, 1], [72, 1], [76, 2], [72, 1], [76, 1], [79, 3], [76, 1], [72, 4]]; let x = t; mel.forEach(([m, d]) => { this.horn(m, x, d * b + .08); x += d * b; }); this.pad(t, x - t + 1); return x; },
      champion(t) { const b = .2, mel = [[67, 1], [67, 1], [72, 2], [76, 2], [79, 3], [76, 1], [79, 1], [84, 5]]; let x = t; mel.forEach(([m, d]) => { this.horn(m, x, d * b + .08, .25); x += d * b; }); this.pad(t, x - t + 1.5); return x; },
      calm(t, dur) { this.pad(t, dur); for (let i = 0; i * .5 < dur; i++) PERC.hit('snare', t + i * .5, i % 2 ? .25 : .4); },
      end(t) { this.horn(72, t, .3); this.horn(79, t + .3, .3); this.horn(84, t + .6, 1.6); this.pad(t, 2.5); }
    }
  };
  function hush() {
    if (!ctx) return;
    const t = ctx.currentTime; out.gain.cancelScheduledValues(t); out.gain.setValueAtTime(out.gain.value, t); out.gain.linearRampToValueAtTime(.0001, t + .35);
    const nodes = live; live = [];
    setTimeout(() => { nodes.forEach(n => { try { n.stop(); } catch (e) { /* 已經停了 */ } }); out.gain.value = .9; }, 420);
  }

  /* ---------- 樣式 ---------- */
  /* 典禮畫面放在 Shadow DOM 裡，遊戲頁自己的 .card、.grid 等樣式不會互相干擾 */
  const CSS = `.jc{position:fixed;inset:0;z-index:2147483600;overflow:hidden;font-family:var(--font);color:var(--ink);background:radial-gradient(120% 80% at 50% 10%,var(--bg2),var(--bg) 70%);user-select:none;-webkit-user-select:none;touch-action:manipulation}
.jc *{box-sizing:border-box}
.jc .cur{position:absolute;top:0;bottom:0;width:51%;z-index:5;background:repeating-linear-gradient(90deg,var(--cur2) 0,var(--cur) 3.5%,var(--cur) 5%,var(--cur2) 8.5%);box-shadow:inset 0 -30px 60px #0007;transition:transform 1.6s cubic-bezier(.6,.05,.3,1)}
.jc .cur.l{left:0;border-right:3px solid var(--trim)}.jc .cur.r{right:0;border-left:3px solid var(--trim)}
.jc.open .cur.l{transform:translateX(-102%)}.jc.open .cur.r{transform:translateX(102%)}
.jc .valance{position:absolute;left:0;right:0;top:0;height:46px;z-index:6;background:repeating-radial-gradient(ellipse at 50% 0,var(--cur) 0 22px,var(--cur2) 23px 26px);background-size:64px 46px;border-bottom:3px solid var(--trim);box-shadow:0 6px 16px #0008}
.jc .gate{position:absolute;inset:0;z-index:7;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:24px;cursor:pointer;transition:opacity .5s}
.jc.open .gate{opacity:0;pointer-events:none}
.jc .gate img{width:min(28vw,120px);height:auto;border-radius:22%;box-shadow:0 6px 22px #000a;border:3px solid var(--trim)}
.jc .gate h1{margin:6px 0 0;font-size:clamp(26px,8vw,46px);letter-spacing:.2em;color:var(--trim);text-shadow:0 3px 0 #0008}
.jc .gate h2{margin:0;font-size:clamp(17px,4.8vw,24px);letter-spacing:.18em;color:#fff;opacity:.95;text-shadow:0 2px 0 #0008}
.jc .gate p{margin:18px 0 0;font-size:16px;letter-spacing:.3em;color:#fff;padding:10px 22px;border:2px solid var(--trim);border-radius:999px;background:#0004;animation:jcp 1.4s ease-in-out infinite}
@keyframes jcp{50%{transform:scale(1.07);box-shadow:0 0 22px var(--trim)}}
.jc .skip{position:absolute;top:max(10px,env(safe-area-inset-top));right:10px;z-index:9;font:inherit;font-size:14px;padding:6px 14px;border-radius:999px;border:1px solid var(--trim);background:#0006;color:#fff;cursor:pointer}
.jc .stage{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;padding:calc(max(14px,env(safe-area-inset-top)) + 40px) 14px max(16px,env(safe-area-inset-bottom))}
.jc .spot{position:absolute;inset:0;pointer-events:none;background:radial-gradient(40% 55% at 50% 62%,#fff2,#0000 70%);opacity:0;transition:opacity .8s}
.jc .spot.on{opacity:1}
.jc .head{text-align:center;z-index:2}
.jc .head small{display:block;font-size:13px;letter-spacing:.3em;opacity:.8}
.jc .head h3{margin:4px 0 0;font-size:clamp(20px,6vw,30px);letter-spacing:.14em;color:var(--trim);text-shadow:0 2px 0 #0008}
.jc .podium{position:relative;margin-top:auto;height:min(66vh,560px);width:min(560px,100%);display:grid;grid-template-columns:1fr 1.12fr 1fr;align-items:end;gap:8px;padding-top:12px;z-index:1}
.jc .floor{position:absolute;left:0;right:0;bottom:0;height:max(16px,env(safe-area-inset-bottom));background:linear-gradient(var(--pod2),#000);border-top:2px solid var(--trim);opacity:.85}
.jc .col{display:flex;flex-direction:column;align-items:center;justify-content:flex-end;height:100%}
.jc .blk{width:100%;border-radius:8px 8px 0 0;background:linear-gradient(var(--pod),var(--pod2));border:2px solid var(--trim);border-bottom:0;box-shadow:inset 0 2px 0 #fff5,0 -6px 26px #0006;display:flex;align-items:flex-start;justify-content:center;padding-top:10px;font-size:clamp(28px,9vw,52px);font-weight:900;color:var(--podink);text-shadow:0 2px 0 #0004;transform:scaleY(0);transform-origin:bottom;transition:transform .9s cubic-bezier(.2,1.2,.4,1)}
.jc .podium.up .blk{transform:none}
.jc .c1 .blk{height:46%}.jc .c2 .blk{height:33%}.jc .c3 .blk{height:24%}
.jc .card{width:100%;margin-bottom:8px;padding:10px 6px 9px;border-radius:12px;background:var(--card);color:var(--cardink);text-align:center;box-shadow:0 8px 22px #0009;border:2px solid var(--trim);opacity:0;transform:translateY(-60vh) rotate(-8deg)}
.jc .card.in{opacity:1;transform:none;transition:transform .7s cubic-bezier(.2,1.4,.4,1),opacity .2s}
.jc .card .md{font-size:clamp(28px,9vw,44px);line-height:1}
.jc .card .nm{display:block;margin-top:4px;font-size:clamp(15px,4.6vw,21px);font-weight:900;word-break:break-all;line-height:1.2}
.jc .card .sc{display:block;margin-top:3px;font-size:12px;opacity:.7}
.jc .card.none{opacity:.0}.jc .card.none.in{opacity:.6;filter:grayscale(1)}
.jc .c1 .card.in{animation:jcg 1.6s ease-in-out .7s infinite alternate}
@keyframes jcg{to{box-shadow:0 0 34px var(--trim),0 8px 22px #0009}}
.jc .crown{font-size:30px;line-height:1;margin-bottom:-4px;opacity:0;transform:translateY(-14px)}
.jc .crown.in{opacity:1;transform:none;transition:all .6s .2s}
.jc .grid{z-index:2;width:min(640px,100%);display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;overflow:auto;padding:8px 2px;max-height:calc(100% - 90px)}
.jc .mini{padding:8px 10px;border-radius:10px;background:var(--card);color:var(--cardink);border:1px solid var(--trim);box-shadow:0 4px 12px #0007;font-size:13px;line-height:1.5;transform:rotateY(90deg);opacity:0}
.jc .mini.in{transform:none;opacity:1;transition:transform .45s ease-out,opacity .2s}
.jc .mini b{display:block;font-size:13px;margin-bottom:2px;opacity:.8}
.jc .mini .x{opacity:.45}
.jc .vacline{margin:6px 0 0;font-size:14px;letter-spacing:.05em;opacity:.9}
.jc .mini.vac{grid-column:1/-1;background:linear-gradient(135deg,var(--card),#fff6d6);border:2px dashed var(--trim);font-size:14px}
.jc .fin{z-index:2;margin:auto;text-align:center;max-width:520px;animation:jcf .7s ease-out both}
.jc .fin h3{font-size:clamp(26px,8vw,40px);margin:0 0 6px;color:var(--trim);letter-spacing:.16em}
.jc .fin p{margin:6px 0;font-size:16px;line-height:1.7}
.jc .fin button{margin-top:16px;font:inherit;font-size:18px;padding:10px 28px;border-radius:999px;border:2px solid var(--trim);background:var(--trim);color:#1b140e;cursor:pointer;letter-spacing:.2em}
@keyframes jcf{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
.jc .cf{position:absolute;top:-6vh;z-index:3;pointer-events:none;animation:jcfall linear forwards}
@keyframes jcfall{to{transform:translate(var(--dx),112vh) rotate(var(--r))}}
.jc .cf.petal{width:12px;height:9px;border-radius:70% 0 70% 0}
.jc .cf.rect{width:8px;height:14px;border-radius:2px}
.jc .cf.stone{width:13px;height:13px;border-radius:50%;box-shadow:inset -2px -3px 4px #0005,inset 2px 2px 3px #fff4}
.jc .cf.star{width:14px;height:14px;clip-path:polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)}
.jc .cf.maple{width:15px;height:15px;clip-path:polygon(50% 0,60% 30%,85% 20%,72% 45%,100% 52%,70% 62%,78% 90%,52% 72%,50% 100%,48% 72%,22% 90%,30% 62%,0 52%,28% 45%,15% 20%,40% 30%)}
.jc .flash{position:absolute;inset:0;z-index:4;background:#fff;opacity:0;pointer-events:none}
.jc .flash.go{animation:jcfl .6s ease-out}
@keyframes jcfl{0%{opacity:.7}100%{opacity:0}}
@media (prefers-reduced-motion:reduce){.jc .cur,.jc .blk,.jc .card.in,.jc .mini.in{transition:none!important}.jc .cf{display:none}}`;
  const esc = S.esc, MEDAL = S.MEDAL;

  /* ---------- 典禮 ---------- */
  let running = null;
  const seenKey = g => 'jc_seen_' + g;
  function seen(g) { try { return localStorage.getItem(seenKey(g)); } catch (e) { return null; } }
  function markSeen(g) { try { localStorage.setItem(seenKey(g), S.cur().key); } catch (e) { /* 存不下下次再播 */ } }
  function forced() { try { return new URLSearchParams(location.search).get('ceremony'); } catch (e) { return null; } }

  async function maybe(g) {
    if (!S.GAMES[g] || !T[g]) return;
    const f = forced(); if (f === '0') return;
    const prev = S.past()[0]; if (!prev) return;
    if (f !== '1' && (S.now() - S.cur().start > WINDOW || seen(g) === S.cur().key)) return;
    const data = await gather(g, prev.key);
    if (!data) return; /* 連不上就下次再播，不算看過 */
    if (f !== '1' && prev.key < (S.GAMES[g].since || '') && !data.main.list.length && !data.others.length) return; /* 那一季還沒有完整的榜，也沒人上榜 */
    play(g, prev.key, false, data);
  }
  const gather = (g, k) => S.stage(g, k).then(v => v, () => null);

  async function play(g, k, replay, data) {
    if (running) return;
    if (!data) { data = await gather(g, k); if (!data) { alert('目前連不上網路，請稍後再看頒獎典禮。'); return; } }
    const th = T[g], G = S.GAMES[g], season = S.info(k), M = MUS[th.music];
    const root = document.createElement('div');
    root.className = 'jc'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', G.name + ' ' + season.label + ' 頒獎典禮');
    root.style.cssText = th.v;
    root.innerHTML = `<div class="stage" id="jcStage"></div><div class="flash"></div>
      <div class="cur l"></div><div class="cur r"></div><div class="valance"></div>
      <div class="gate"><img src="${BASE}${G.thumb}" alt=""><h1>${esc(G.name)}</h1><h2>${season.label}<br>頒獎典禮</h2><p>點一下入場</p></div>
      <button class="skip" type="button">跳過</button>`;
    /* 典禮期間不讓點擊傳到底下的遊戲（避免遊戲配樂同時響起） */
    ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click', 'keydown'].forEach(ev => root.addEventListener(ev, e => e.stopPropagation()));
    const host = document.createElement('div'); host.style.cssText = 'position:fixed;inset:0;z-index:2147483600';
    const sh = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    const style = document.createElement('style'); style.textContent = CSS; sh.appendChild(style); sh.appendChild(root);
    document.body.appendChild(host);
    const st = root.querySelector('#jcStage'), flash = root.querySelector('.flash');
    let alive = true, entered = false;
    running = root;
    const timers = [];
    const wait = ms => new Promise(r => { timers.push(setTimeout(r, RM ? Math.min(ms, 250) : ms)); });
    const now = () => ctx ? ctx.currentTime + .03 : 0;
    const finish = () => {
      if (!alive) return; alive = false; timers.forEach(clearTimeout); hush();
      if (!replay) markSeen(g);
      root.style.transition = 'opacity .45s'; root.style.opacity = '0';
      setTimeout(() => { host.remove(); running = null; }, 470);
    };
    root.querySelector('.skip').addEventListener('click', finish);
    root.addEventListener('keydown', e => { if (e.key === 'Escape') finish(); });
    const go = async () => {
      if (entered) return; entered = true;
      const a = audio();
      const ready = a ? Promise.race([load(M.insts.concat(th.climax === 'chime' && !M.insts.includes('bells') ? ['bells'] : [])), new Promise(r => setTimeout(r, 1800))]) : Promise.resolve();
      if (a) cue(() => PERC.roll(th.roll, now(), .9));
      await ready; if (!alive) return;
      root.classList.add('open');
      if (a) cue(() => { PERC.climax(th.climax, now()); M.intro(now() + .15); });
      await wait(1700); if (!alive) return;
      await sequence();
    };
    root.querySelector('.gate').addEventListener('click', go);

    function confetti(n, big) {
      if (RM) return;
      for (let i = 0; i < n; i++) {
        const e = document.createElement('i');
        e.className = 'cf ' + th.shape;
        e.style.left = (big ? Math.random() * 100 : 30 + Math.random() * 40) + 'vw';
        e.style.background = th.conf[i % th.conf.length];
        e.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px');
        e.style.setProperty('--r', (Math.random() * 900 - 450) + 'deg');
        e.style.animationDuration = (2.6 + Math.random() * 2.4) + 's';
        e.style.animationDelay = (Math.random() * (big ? 1.2 : .4)) + 's';
        root.appendChild(e); setTimeout(() => e.remove(), 6200);
      }
    }
    const cardHTML = (x, i, B) => x
      ? `<div class="card"><span class="md">${MEDAL[i]}</span><span class="nm">${esc(x.n)}</span><span class="sc">${esc(B.f(x.s, x))}</span></div>`
      : `<div class="card none"><span class="md">${MEDAL[i]}</span><span class="nm">從缺</span></div>`;

    async function sequence() {
      const main = data.main, rest = data.others;
      st.innerHTML = `<div class="spot"></div><div class="head"><small>${season.label}・${esc(th.hello)}</small><h3>${esc(main.B.n)}${data.fallback ? '（最高難度）' : '（主榜）'}</h3>${main.list.length ? '' : `<p class="vacline">👑 虛位以待・${esc(S.vacText(g))}</p>`}</div>
        <div class="podium">${[1, 0, 2].map(i => `<div class="col c${i + 1}">${i === 0 ? '<div class="crown">👑</div>' : ''}${cardHTML(main.list[i], i, main.B)}<div class="blk">${th.num[i]}</div></div>`).join('')}</div><div class="floor"></div>`;
      await wait(250); if (!alive) return;
      st.querySelector('.podium').classList.add('up'); st.querySelector('.spot').classList.add('on');
      cue(() => PERC.hit(th.roll, now(), 1));
      await wait(1000);
      for (const i of [2, 1, 0]) {
        if (!alive) return;
        const has = !!main.list[i], dur = i === 0 ? 2.2 : 1.3;
        cue(() => { PERC.roll(th.roll, now(), dur); if (M.pad) M.pad(now(), dur + .6); });
        await wait(dur * 1000); if (!alive) return;
        const card = st.querySelector(`.c${i + 1} .card`); card.classList.add('in');
        if (i === 0) {
          st.querySelector('.crown').classList.add('in');
          if (has) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); confetti(70, true); }
          cue(() => { PERC.climax(th.climax, now()); if (has) M.champion(now() + .05); else PERC.hit(th.roll, now(), .6); });
          await wait(has ? 3600 : 1800);
        } else {
          cue(() => { PERC.hit(th.roll, now(), 1); if (has) PERC.small(th.climax, now() + .02); });
          if (has) confetti(14, false);
          await wait(1100);
        }
      }
      if (!alive) return;
      if (rest.length || data.vacant) {
        const full = rest, empty = data.empty;
        const vac = data.vacant && data.fallback ? `<div class="mini vac"><b>👑 ${esc(S.topOf(g, k).n)}</b>虛位以待<br>${esc(S.vacText(g))}</div>` : '';
        st.innerHTML = `<div class="head"><small>${season.label}</small><h3>${rest.length ? '其他項目' : '下一季的挑戰'}</h3></div>
          <div class="grid">${vac}${full.map(x => `<div class="mini"><b>${esc(x.B.n)}</b>${[0, 1, 2].map(i => x.list[i] ? `${MEDAL[i]} ${esc(x.list[i].n)}` : `<span class="x">${MEDAL[i]} 從缺</span>`).join('<br>')}</div>`).join('')}
          ${empty ? `<div class="mini"><b>其餘 ${empty} 項</b><span class="x">全部從缺</span></div>` : ''}</div>`;
        cue(() => M.calm(now(), Math.min(9, 2 + st.querySelectorAll('.mini').length * .3)));
        const minis = st.querySelectorAll('.mini');
        for (const m of minis) { if (!alive) return; m.classList.add('in'); cue(() => PERC.tick(now())); await wait(260); }
        await wait(2400); if (!alive) return;
      }
      const c = S.cur();
      st.innerHTML = `<div class="fin"><h3>恭喜得獎者！</h3><p>${season.label}的前三名已刻進名人堂。<br>${c.label}開始了，${S.leftText()}。</p><p style="font-size:14px;opacity:.8">下一季，換你站上頒獎台！</p><button type="button">進入遊戲</button></div>`;
      st.querySelector('.fin button').addEventListener('click', finish);
      cue(() => M.end(now()));
      confetti(26, true);
    }
  }

  window.JutorCeremony = { maybe, play, THEMES: T };
  if (GAME) {
    const start = () => setTimeout(() => maybe(GAME), 300);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }
})();
