/* 鳩特立直麻將：配樂〈刺蝟的牌桌〉與全部音效。都是原創，用 WebAudio 即時合成，沒有音檔、沒有現成曲目，也沒有語音。
   配樂（D 小調，日本五聲音階色彩，32 小節循環）有四種張力，編曲層層加上去，速度也跟著變：
     0 平常 92 拍：箏、低音、三味線反拍、尺八（中段）
     1 別家一人立直 118 拍：低音改成連續八分音符，加太鼓與不安的半音撥弦
     2 自己立直 126 拍：再加十六分音符的箏琶音與拍手，旋律加尺八重疊
     3 兩人以上立直 148 拍：太鼓加密、加鉦與弦樂，旋律高八度
     換張力時從下一個十六分音符開始換速度，這局結束就回到 0。
   音效用聲音本身的樣子來分：吃＝三個往上的音（順子）、碰＝兩聲同音的小鼓、槓＝四下重擊；
     榮和＝拔刀、斬擊、停格；自摸＝拍牌、往上的箏滑音、鐘；役滿＝雷、太鼓滾奏、梵鐘、人聲合唱，每多一個役滿就多一段並升高全音。
   開場與勝利沿用鳩特識別音「靈光」（Do Re Sol La Do，移到 D 調）。
   每個音效都是排程函式 (c 音訊環境, o 輸出, t 起點, p 參數) => 長度秒數，即時播放、離線量測與測試共用同一份。
   用法：const A = RiichiAudio.create({ bgm: 2, sfx: 2, muted: false });   音量 0 關、1 小、2 中、3 大
         A.unlock();（每次觸控都可以呼叫；在這之前不建立音訊環境，所以不會被瀏覽器警告）
         A.play('discard', { pan: .4 }); A.music(true); A.mood(2); A.duck(.4); A.hush(); */
(function (root) {
  'use strict';
  const B = typeof module !== 'undefined' && module.exports ? require('./board_game_audio.js') : root.BoardGameAudio;
  const { tone, noise: puff, bell } = B.INST;
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const midi = (s) => { const m = /^([A-G])([#b]?)(\d)$/.exec(s); return 12 * (+m[3] + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
  const GLOW = [74, 76, 81, 83, 86];                                       /* 靈光五音 */

  /* ───────── 樂器：(c, o, 時間, 音高, 音量, 秒數) ───────── */
  /* 共用的雜訊只有一秒，長的雷聲、漸強要用循環版 */
  const loops = new WeakMap();
  function hiss(c) { let b = loops.get(c); if (b) return b; b = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = b.getChannelData(0); for (let i = 0, s = 777; i < d.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; } loops.set(c, b); return b; }
  function noise(c, o, t, p) {
    const { type = 'bandpass', f = 1800, to = 0, q = 1, a = .002, d = .05, v = .2, at = 0 } = p; if (a + d < .3) return puff(c, o, t, p);
    const s = c.createBufferSource(), k = c.createBiquadFilter(), g = c.createGain(); s.buffer = hiss(c); s.loop = true; k.type = type; k.frequency.setValueAtTime(f, t); k.Q.value = q; if (to) k.frequency.exponentialRampToValueAtTime(to, t + a + d);
    g.gain.value = .0001; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d);
    s.connect(k); k.connect(g); g.connect(o); s.start(t, at); s.stop(t + a + d + .02);
  }
  /** 可以延長的音：起音、持續、收尾，加上慢慢出現的抖音 */
  function sus(c, o, t, f, { type = 'sine', a = .05, d = .5, r = .12, v = .1, vib = 0, det = 0 } = {}) {
    const osc = c.createOscillator(), g = c.createGain(); osc.type = type; osc.frequency.setValueAtTime(f * (1 + det), t);
    if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.setValueAtTime(5.2, t); lg.gain.value = 0; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * vib, t + Math.min(d, a + .35)); l.connect(lg); lg.connect(osc.frequency); l.start(t); l.stop(t + d + r + .03); }
    g.gain.value = .0001; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(.0002, v), t + a); g.gain.setValueAtTime(Math.max(.0002, v), t + Math.max(a, d)); g.gain.exponentialRampToValueAtTime(.0001, t + Math.max(a, d) + r);
    osc.connect(g); g.connect(o); osc.start(t); osc.stop(t + Math.max(a, d) + r + .03);
  }
  function koto(c, o, t, m, v, d) {
    const f = hz(m); tone(c, o, t, f * 1.012, { type: 'triangle', a: .002, d, v, to: f, bend: .05 });
    for (const [k, r, l] of [[2.002, .42, .6], [3.006, .24, .38], [5.02, .1, .16]]) if (f * k < 9000) tone(c, o, t, f * k, { a: .002, d: d * l, v: v * r });
    noise(c, o, t, { f: 2600, q: 1.1, d: .012, v: v * .35, at: m * .011 });
  }
  function shami(c, o, t, m, v, d) { const f = hz(m); tone(c, o, t, f * 1.02, { type: 'sawtooth', a: .001, d: d * .6, v: v * .5, to: f, bend: .03 }); tone(c, o, t, f * 2, { type: 'triangle', a: .001, d: d * .4, v: v * .5 }); noise(c, o, t, { f: 1700, q: 1.6, d: .02, v: v * .9, at: m * .013 }); }
  function shaku(c, o, t, m, v, d) { const f = hz(m); sus(c, o, t, f, { a: .07, d, r: .16, v, vib: .011 }); sus(c, o, t, f * 2, { type: 'triangle', a: .09, d, r: .12, v: v * .22, vib: .011 }); noise(c, o, t, { f: f * 2.1, q: 2.2, a: .04, d: Math.min(.5, d), v: v * .5, at: m * .017 }); }
  const bass = (c, o, t, m, v, d) => { const f = hz(m); tone(c, o, t, f, { type: 'triangle', a: .006, d, v }); tone(c, o, t, f * 2, { a: .004, d: d * .7, v: v * .55 }); tone(c, o, t, f * 3, { a: .003, d: d * .3, v: v * .18 }); };
  const taiko = (c, o, t, m, v) => { const f = m || 82; tone(c, o, t, f * 2.1, { a: .002, d: .34, v, to: f, bend: .07 }); tone(c, o, t, f * 3.4, { type: 'triangle', a: .001, d: .07, v: v * .5, to: f * 2 }); noise(c, o, t, { type: 'lowpass', f: 620, q: .7, d: .06, v: v * .8, at: f * .003 }); };
  const tsuzumi = (c, o, t, m, v) => { const f = hz(m); tone(c, o, t, f * .82, { a: .002, d: .2, v, to: f, bend: .06 }); tone(c, o, t, f * 1.65, { type: 'triangle', a: .001, d: .07, v: v * .35 }); noise(c, o, t, { f: 1300, q: 1.4, d: .018, v: v * .8 }); };
  const kane = (c, o, t, m, v, d = .16) => { for (const [f, k] of [[1880, 1], [2840, .7], [4010, .45], [5630, .25]]) tone(c, o, t, f, { a: .001, d, v: v * k }); };
  const hat = (c, o, t, m, v) => noise(c, o, t, { type: 'highpass', f: 6800, q: .7, a: .002, d: .032, v, at: m * .019 });
  const clap = (c, o, t, m, v) => { noise(c, o, t, { f: 1500, q: .9, d: .02, v: v * .7, at: .1 }); noise(c, o, t + .014, { f: 1750, q: .8, d: .075, v, at: .23 }); };
  const wood = (c, o, t, m, v) => { tone(c, o, t, hz(m), { a: .001, d: .045, v }); tone(c, o, t, hz(m) * 2.7, { type: 'triangle', a: .001, d: .02, v: v * .4 }); };
  const strings = (c, o, t, m, v, d) => { const f = hz(m); sus(c, o, t, f, { type: 'triangle', a: .12, d, r: .25, v, det: .003 }); sus(c, o, t, f, { type: 'triangle', a: .16, d, r: .25, v: v * .8, det: -.003 }); };
  const crash = (c, o, t, m, v, d = 1.5) => { noise(c, o, t, { type: 'highpass', f: 4200, q: .5, d, v, at: .3 }); noise(c, o, t, { f: 7600, q: .6, d: d * .6, v: v * .6, at: .05 }); };
  /** 梵鐘：不成倍數的泛音，兩兩略差一點，拖出「嗡——」的拍頻 */
  const bonsho = (c, o, t, m, v, d = 3) => { const f = hz(m); for (const [k, r, l] of [[.5, .5, 1], [1, 1, .9], [1.006, .7, .9], [1.19, .34, .6], [1.52, .28, .5], [2.01, .4, .45], [2.56, .2, .3], [3.03, .16, .22], [4.2, .08, .12]]) tone(c, o, t, f * k, { a: .004, d: d * l, v: v * r }); noise(c, o, t, { type: 'lowpass', f: 900, q: .7, d: .07, v: v * .9 }); };
  /** 人聲「啊」：兩把略差一點的鋸齒波，經過三個共振峰 */
  function choir(c, o, t, m, v, d) {
    const f = hz(m), mix = c.createGain(); mix.gain.value = 1;
    for (const det of [-.004, .005]) sus(c, mix, t, f, { type: 'sawtooth', a: .16, d, r: .35, v: v * .5, vib: .007, det });
    for (const [q, g, w] of [[780, 1, 7], [1180, .6, 8], [2850, .3, 9]]) { const k = c.createBiquadFilter(), x = c.createGain(); k.type = 'bandpass'; k.frequency.setValueAtTime(q, t); k.Q.value = w; x.gain.value = g * 2.4; mix.connect(k); k.connect(x); x.connect(o); }
  }
  /** 雷：先裂開，再滾過去 */
  function thunder(c, o, t, v, d = 1.4) {
    noise(c, o, t, { type: 'highpass', f: 2600, q: .5, d: .09, v: v * .8, at: .4 }); noise(c, o, t + .05, { type: 'highpass', f: 1800, q: .5, d: .12, v: v * .5, at: .15 });
    noise(c, o, t + .02, { type: 'lowpass', f: 700, to: 90, q: .8, a: .02, d, v: v * 1.5, at: .2 }); noise(c, o, t + .28, { type: 'lowpass', f: 330, to: 80, q: .9, a: .08, d: d * .8, v, at: .5 });
    tone(c, o, t, 74, { a: .01, d: d * .7, v: v * .9, to: 38 });
  }
  const VOICES = { koto, shami, shaku, bass, taiko, tsuzumi, kane, hat, clap, wood, strings, crash };

  /* ───────── 配樂 ───────── */
  const SONG = {
    title: '刺蝟的牌桌', bars: 32, swing: .09, scale: 'D E F G A Bb C C#',
    lead: `A4/1 D5/1 E5/.5 F5/.5 E5/1 D5/1.5 Bb4/.5 A4/2 Bb4/1 D5/1 E5/.5 D5/.5 Bb4/1 A4/3 -/1
      A4/1 D5/1 F5/.5 E5/.5 D5/1 F5/1.5 E5/.5 D5/1 Bb4/1 G4/.5 Bb4/.5 D5/1 C#5/1 E5/1 D5/3 -/1
      D5/.5 E5/.5 F5/1 A5/1.5 F5/.5 G5/1 E5/1 C5/1 E5/1 F5/1 D5/.5 F5/.5 Bb5/1.5 A5/.5 A5/2 F5/1 -/1
      Bb5/1 A5/.5 F5/.5 D5/1 Bb4/1 A4/.5 D5/.5 F5/1 E5/1 D5/1 E5/1.5 F5/.5 E5/1 C#5/1 D5/3 -/1
      D5/3 F5/1 E5/3 C5/1 E5/2 A5/2 F5/3 E5/1 D5/2 Bb4/1 D5/1 C5/3 A4/1 Bb4/1 D5/1 F5/1 E5/1 E5/3 -/1
      F5/.5 A5/.5 Bb5/1 A5/1 F5/1 E5/.5 G5/.5 A5/1 G5/1 E5/1 F5/1 A5/1 D6/1.5 C6/.5 A5/2 E5/1 -/1
      D5/.5 G5/.5 Bb5/1 A5/1 G5/1 E5/1 G5/1 F5/.5 E5/.5 C#5/1 D5/1 A4/1 D5/1 E5/1 E5/1 C#5/1 A4/1 -/1`,
    harmony: 'Dm Bb Gm A Dm Bb Gm:A Dm Dm C Bb F Gm Dm A Dm Bb C Am Dm Gm F Gm A Bb C Dm Am Gm A Dm A',
    /* 根音、五音、三個和弦音 */
    chords: { Dm: [38, 45, 57, 62, 65], Bb: [46, 41, 58, 62, 65], Gm: [43, 50, 58, 62, 67], A: [45, 40, 57, 61, 64], C: [48, 43, 55, 60, 64], F: [41, 48, 57, 60, 65], Am: [45, 40, 57, 60, 64] }
  };
  const MOODS = [{ name: '平常', bpm: 92 }, { name: '別家立直', bpm: 118 }, { name: '自己立直', bpm: 126 }, { name: '多人立直', bpm: 148 }];
  const STEPS = SONG.bars * 16, LEAD = new Map();
  { let b = 0; for (const x of SONG.lead.trim().split(/\s+/)) { const [n, d] = x.split('/'); if (n !== '-') LEAD.set(b * 4, { m: midi(n), d: +d }); b += +d; } SONG.beats = b; }
  const HARM = SONG.harmony.split(' ').map((x) => x.split(':'));
  const chordAt = (i) => { const h = HARM[Math.floor(i / 16) % SONG.bars]; return SONG.chords[h[h.length > 1 && i % 16 >= 8 ? 1 : 0]]; };
  /** 第 i 個十六分音符要發出的聲音：[{i 樂器, m 音高, v 音量, d 幾拍, lead?}]；mood 決定編曲 */
  function arrange(i, mood) {
    i %= STEPS; const s = i % 16, bar = Math.floor(i / 16), [r, f, ...ch] = chordAt(i), out = [], add = (n, m, v, d = .5, x) => out.push({ i: n, m, v, d, ...x });
    const L = LEAD.get(i), blow = bar >= 16 && bar < 24;                    /* 中段由尺八主奏 */
    if (L) {
      add(blow ? 'shaku' : 'koto', L.m, blow ? .085 : .12, Math.max(.8, L.d * 1.2), { lead: 1 });
      if (mood >= 2) add(blow ? 'koto' : 'shaku', L.m, .05, L.d * .9);
      if (mood === 3) add('koto', L.m + 12, .05, Math.max(.5, L.d * .8));
    }
    if (mood === 0) {
      if (s === 0) add('bass', r, .12, 1.6); if (s === 8) add('bass', f, .09, 1.3);
      if (s === 0) ch.forEach((m) => add('strings', m, .012, 3.4)); if (s === 4 || s === 12) ch.forEach((m) => add('shami', m, .048, .5)); if (s === 14 && bar % 2) add('shami', ch[2] + 12, .024, .4);
      if (s % 4 === 2) add('hat', s, .012); if (s === 10 && bar % 2 === 0) add('tsuzumi', 62, .06);
      if (bar % 4 === 3 && (s === 12 || s === 14)) add('wood', 86, .035);
      return out;
    }
    const down = s % 4 === 0;
    if (mood === 1) {
      if (s % 2 === 0) add('bass', s >= 14 ? f : r, down ? .105 : .075, .42);
      if ([0, 6, 8].includes(s)) add('taiko', 82, s === 0 ? .2 : .13); if (s % 4 === 2) add('hat', s, .026);
      if (s % 4 === 0 || s % 4 === 3) add('shami', s % 8 < 4 ? 81 : 82, .02, .25);
      if (s === 4 || s === 12) ch.forEach((m) => add('shami', m, .04, .4));
      return out;
    }
    if (s % 2 === 0 || (mood === 3 && s % 4 === 3)) add('bass', s % 4 === 2 ? r + 12 : r, down ? .105 : .075, .36);
    if ((mood === 3 ? [0, 2, 3, 6, 8, 10, 11, 14] : [0, 3, 6, 8, 11]).includes(s)) add('taiko', s % 8 === 0 ? 82 : 98, s % 8 === 0 ? .2 : .12);
    if (s === 4 || s === 12) add('clap', 0, .085);
    if (mood === 3 || s % 2 === 0) add('hat', s, s % 4 === 2 ? .028 : .016);
    if (!L) add('koto', ch[[0, 1, 2, 1][s % 4]] + (s % 8 > 3 || mood === 3 ? 12 : 0), .03, .4);
    if (mood === 3) { if (s % 8 === 6) add('kane', 0, .02); if (s === 0) ch.forEach((m) => add('strings', m, .02, 3.6)); if (s === 0 && bar % 4 === 0) add('crash', 0, .035); }
    return out;
  }

  /* ───────── 音效 ───────── */
  /** 牌落桌：硬殼的「咔」、桌面的悶響，再彈一下「噠」 */
  function clack(c, o, t, v = 1, k = 1) {
    noise(c, o, t, { f: 3500 * k, q: 1.5, a: .001, d: .02, v: .5 * v, at: k * .2 }); tone(c, o, t, 1750 * k, { type: 'triangle', a: .001, d: .026, v: .24 * v }); tone(c, o, t, 790 * k, { a: .001, d: .05, v: .27 * v, to: 640 * k });
    tone(c, o, t, 215, { a: .002, d: .065, v: .34 * v, to: 140 });
    noise(c, o, t + .042, { f: 2700 * k, q: 1.8, a: .001, d: .013, v: .22 * v, at: .3 }); tone(c, o, t + .042, 1380 * k, { type: 'triangle', a: .001, d: .02, v: .12 * v });
  }
  const run = (inst, c, o, t, notes, gap, v, d) => { notes.forEach((m, i) => inst(c, o, t + i * gap, m, v, d)); return (notes.length - 1) * gap + d; };
  const ident = (c, o, t, v = 1) => { run(bell, c, o, t, GLOW, .085, .16 * v, .5); bell(c, o, t + .5, 93, .13 * v, .9); return 1.5; };

  /** 役滿演出的時間表：聲音與畫面共用。lens 是每個役名的字數。{names:[{t 起點, gap 每字間隔, n 字數}], flashes 閃光, seal 蓋章, end}（秒） */
  function yakumanPlan(lens) {
    const names = [], flashes = [.35, 1.1]; let t = 1.9;
    for (const n of lens) { const gap = Math.min(.24, 1.2 / n); names.push({ t, gap, n }); flashes.push(t); t += n * gap + 1.1; }
    flashes.push(t); return { names, flashes, seal: t, end: t + (lens.length > 1 ? 3.1 : 2.4) };
  }
  const SFX = {
    tap: (c, o, t) => { wood(c, o, t, 84, .09); return .06; },
    /* 摸牌：牌從牌山滑過來，輕輕一扣 */
    draw: (c, o, t, p) => { const v = p.me ? 1 : .38; noise(c, o, t, { f: 2100, to: 3600, q: 1.1, a: .02, d: .05, v: .16 * v }); tone(c, o, t + .06, 1950, { type: 'triangle', a: .001, d: .022, v: .16 * v }); tone(c, o, t + .06, 480, { a: .001, d: .035, v: .16 * v }); return .13; },
    /* 發牌：一把牌嘩啦啦推過來 */
    deal: (c, o, t) => { for (let i = 0; i < 9; i++) clack(c, o, t + i * .05 + (i * 5 % 3) * .011, .2 + (i % 3) * .07, .92 + (i * 4 % 5) * .045); noise(c, o, t, { f: 1500, to: 2600, q: .7, a: .2, d: .32, v: .06 }); return .7; },
    /* 丟牌：每次音高略有不同，自己的牌較響，立直宣言牌拍得更重 */
    discard: (c, o, t, p) => { clack(c, o, t, (p.me ? 1 : .72) * (p.hard ? 1.25 : 1), 1 + (((p.n || 0) * 7) % 5 - 2) * .025); if (p.hard) taiko(c, o, t, 90, .3); return .16; },
    chi: (c, o, t) => { clack(c, o, t, .6, 1.08); clack(c, o, t + .08, .5, 1); return .12 + run(koto, c, o, t + .1, [74, 76, 77], .075, .2, .4); },
    pon: (c, o, t) => { clack(c, o, t, .7); tsuzumi(c, o, t + .05, 69, .42); clack(c, o, t + .17, .6); tsuzumi(c, o, t + .2, 69, .46); return .5; },
    kan: (c, o, t) => { for (let i = 0; i < 4; i++) { clack(c, o, t + i * .085, .7, .94); taiko(c, o, t + i * .085, 92 - i * 6, .26 + i * .06); } kane(c, o, t + .34, 0, .1, .5); bonsho(c, o, t + .34, 57, .16, 1); return 1.4; },
    /* 翻開新的寶牌指示牌 */
    dora: (c, o, t) => { clack(c, o, t, .4, 1.12); bell(c, o, t + .06, 86, .1, .4); bell(c, o, t + .14, 93, .1, .6); return .8; },
    /* 立直：立直棒落桌、箏由低往高掃，兩下太鼓；自己立直再加一聲尺八 */
    riichi: (c, o, t, p) => {
      for (const d of [0, .055]) { tone(c, o, t + d, 2350, { type: 'triangle', a: .001, d: .05, v: .2 }); tone(c, o, t + d, 1420, { a: .001, d: .06, v: .2 }); }
      noise(c, o, t + .1, { f: 500, to: 5200, q: .9, a: .2, d: .09, v: .22 }); run(koto, c, o, t + .12, [62, 65, 69, 70, 74, 77, 81], .032, .13, .5);
      taiko(c, o, t + .38, 82, .5); taiko(c, o, t + .55, 74, .6); kane(c, o, t + .55, 0, .06, .35); if (p.me) { shaku(c, o, t + .55, 74, .15, .45); shaku(c, o, t + .55, 81, .1, .45); }
      return 1.2;
    },
    /* 輪到你決定要不要鳴牌、榮和：往下大三度的叮咚，與鳩特拉密同音程 */
    turn: (c, o, t) => { bell(c, o, t, 81, .13, .4); bell(c, o, t + .17, 77, .13, .55); return .75; },
    error: (c, o, t) => { taiko(c, o, t, 110, .16); taiko(c, o, t + .1, 98, .16); return .4; },
    /* 榮和：拔刀、斬擊、停格，再一記重鼓 */
    ron: (c, o, t, p) => {
      noise(c, o, t, { f: 800, to: 7000, q: 1.3, a: .13, d: .05, v: .34 });
      const s = t + .18; noise(c, o, s, { type: 'highpass', f: 5000, q: .6, a: .001, d: .13, v: .85, at: .2 }); noise(c, o, s, { f: 3200, to: 900, q: .8, a: .001, d: .16, v: .4, at: .4 });
      for (const [f, v] of [[2310, .2], [3470, .16], [4870, .11], [6240, .07]]) tone(c, o, s, f, { a: .001, d: .6, v, to: f * .985 });
      tone(c, o, s, 170, { a: .002, d: .26, v: .46, to: 46 });
      const h = t + .62; taiko(c, o, h, 70, .75); kane(c, o, h, 0, .07, .5); if (p.big) bonsho(c, o, h, 50, .24, 2.2);
      if (p.me > 0) run(koto, c, o, h + .06, [74, 81, 86], .07, .17, .9); else if (p.me < 0) run(koto, c, o, h + .1, [69, 65, 62], .16, .14, .8);
      return p.big ? 2.9 : 1.75;
    },
    /* 自摸：牌往桌上一拍，箏一路往上，最後敲鐘 */
    tsumo: (c, o, t, p) => {
      clack(c, o, t, 1.3, .96); taiko(c, o, t, 88, .5); run(koto, c, o, t + .1, [62, 64, 66, 69, 71, 74, 76, 78, 81, 83, 86], .044, .16, .6);
      const h = t + .62; taiko(c, o, h, 82, .45); kane(c, o, h, 0, .05, .4); [74, 78, 81, 86].forEach((m, i) => bell(c, o, h + i * .012, m, .12, 1.3));
      if (p.me > 0) { run(bell, c, o, h + .22, GLOW.map((m) => m + 12), .08, .06, .6); [86, 90, 93].forEach((m, i) => koto(c, o, h + .7 + i * .012, m, .1, 1)); }
      if (p.big) { bonsho(c, o, h, 50, .2, 2.2); crash(c, o, h, 0, .1, 1.2); }
      return p.big ? 2.9 : 2.2;
    },
    /* 役滿：p.lens＝每個役名的字數，時間表見 yakumanPlan */
    yakuman: (c, o, t, p) => {
      const lens = p.lens && p.lens.length ? p.lens : [3], P = yakumanPlan(lens), n = lens.length, multi = n > 1;
      /* 前奏：天色暗下來，兩道雷，太鼓由慢到快 */
      taiko(c, o, t, 60, .8); tone(c, o, t, 62, { a: .3, d: 1.5, v: .3, to: 46 }); noise(c, o, t + .1, { type: 'lowpass', f: 90, to: 900, q: .8, a: 1.5, d: .25, v: .4 }); noise(c, o, t + .6, { f: 300, to: 6500, q: .9, a: 1.15, d: .1, v: .16 });
      thunder(c, o, t + .35, .36, 1.1); thunder(c, o, t + 1.1, .42, 1.2);
      for (let x = .7, g = .2; x < 1.85; x += g, g = Math.max(.055, g * .84)) taiko(c, o, t + x, 84 + x * 14, .14 + x * .14);
      /* 每個役名一段：梵鐘＋合唱＋一字一鼓；下一段整個升高全音 */
      P.names.forEach((s, k) => {
        const at = t + s.t, up = k * 2, len = s.n * s.gap + 1.1, minor = [50, 57, 62, 65].map((m) => m + up);
        bonsho(c, o, at, 45 + up, .34, 2.6); crash(c, o, at, 0, .15, 1.3); if (k) thunder(c, o, at, .3, 1);
        minor.forEach((m) => choir(c, o, at, m, .1, len * .92)); if (k) choir(c, o, at, 74 + up, .07, len * .9);
        for (let i = 0; i < s.n; i++) { taiko(c, o, at + i * s.gap, 76 + i * 5, .52); koto(c, o, at + i * s.gap, [62, 65, 69, 74, 77, 81, 86][i % 7] + up, .15, .7); }
        for (let x = s.n * s.gap + .1; x < len - .06; x += .125) { bass(c, o, at + x, 38 + up, .13, .12); if (k) taiko(c, o, at + x, 96, .12); }
      });
      /* 蓋章：轉成大調，靈光五音；複合時雙鐘、兩層靈光、再一道雷 */
      const h = t + P.seal, up = (n - 1) * 2, tail = P.end - P.seal;
      taiko(c, o, h, 58, .9); tone(c, o, h, 120, { a: .002, d: .5, v: .5, to: 36 }); crash(c, o, h, 0, .22, 1.9); bonsho(c, o, h, 38 + up, .3, tail);
      [50, 57, 62, 66, 69].forEach((m) => choir(c, o, h + .02, m + up, .1, tail * .72)); run(bell, c, o, h + .2, GLOW.map((m) => m + up), .1, .15, 1); bell(c, o, h + .75, 93 + up, .12, 1.4);
      if (multi) { bonsho(c, o, h + .42, 50 + up, .26, tail - .5); thunder(c, o, h + .4, .36, 1.6); taiko(c, o, h + .42, 58, .8); choir(c, o, h + .02, 81 + up, .07, tail * .72); run(bell, c, o, h + .95, GLOW.map((m) => m + up + 12), .07, .08, .9); for (let i = 0; i < 8; i++) taiko(c, o, h + .9 + i * .075, 80 + i * 4, .22 + i * .04); taiko(c, o, h + 1.55, 56, .9); crash(c, o, h + 1.55, 0, .16, 1.4); }
      return P.end;
    },
    /* 流局：尺八往下，遠處一聲鐘 */
    ryukyoku: (c, o, t) => { shaku(c, o, t, 69, .13, .35); shaku(c, o, t + .42, 65, .12, .35); shaku(c, o, t + .84, 62, .12, .7); bonsho(c, o, t + .84, 50, .15, 1.8); return 2.6; },
    start: (c, o, t) => { taiko(c, o, t, 82, .35); const d = ident(c, o, t + .1); clack(c, o, t + .75, .5); return d + .1; },
    win: (c, o, t) => { ident(c, o, t); taiko(c, o, t + .9, 82, .4); taiko(c, o, t + 1.05, 74, .5); [62, 66, 69, 74, 78].forEach((m, i) => koto(c, o, t + 1.05 + i * .014, m, .13, 1.4)); return 2.6; },
    over: (c, o, t) => { taiko(c, o, t, 78, .4); run(koto, c, o, t + .08, [62, 69, 74], .13, .16, 1); return 1.4; }
  };
  const STAGE = ['ron', 'tsumo', 'yakuman'];                                /* 演出用的長音效：跳過演出時可以一起收掉 */

  /* ───────── 播放 ───────── */
  const VOL = [0, .4, .7, 1], BGM = .5, SFXV = .62, AHEAD = .32, TICK = 80, MAX = 16;
  function create(opt = {}) {
    let c = null, out = null, sfx = null, stage = null, mus = null, timer = 0, on = false, step = 0, next = 0, cur = 0, duck = 1, muted = !!opt.muted, live = [];
    const vol = { bgm: 2, sfx: 2 }, last = {}; for (const k in vol) if (VOL[opt[k]] !== undefined) vol[k] = +opt[k];
    const want = () => (muted ? 0 : VOL[vol.bgm] * BGM * duck), wantS = () => (muted ? 0 : VOL[vol.sfx] * SFXV);
    const slide = (g, v, k) => { if (!g) return; g.gain.cancelScheduledValues(c.currentTime); g.gain.setTargetAtTime(v, c.currentTime, k); };
    const running = () => !!c && c.state === 'running', hidden = () => !!(root.document && root.document.hidden);
    /** 小房間的殘響：用固定種子的雜訊做脈衝響應 */
    function room() {
      const n = Math.floor(c.sampleRate * 1.3), b = c.createBuffer(2, n, c.sampleRate), k = c.createConvolver();
      for (let ch = 0, s = 9; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = (s / 2147483648 - 1) * Math.pow(1 - i / n, 3.2); } }
      k.buffer = b; return k;
    }
    function build() {
      out = B.chain(c); sfx = c.createGain(); mus = c.createGain(); sfx.gain.value = wantS(); mus.gain.value = 0; sfx.connect(out); mus.connect(out);
      try { const r = room(), a = c.createGain(), b = c.createGain(); a.gain.value = .16; b.gain.value = .2; sfx.connect(a); mus.connect(b); a.connect(r); b.connect(r); r.connect(out); } catch (_) { /* 沒有殘響也能播 */ }
      newStage();
    }
    function newStage() { stage = c.createGain(); stage.gain.value = 1; stage.connect(sfx); }
    /** 只在使用者操作時呼叫：第一次建立音訊環境，之後被中斷（切換 App、來電）就喚醒 */
    function unlock() {
      if (!c) { const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return false; try { c = new AC(); build(); } catch (_) { c = null; return false; } }
      if (c.state !== 'running') try { Promise.resolve(c.resume()).then(sync, () => { }); } catch (_) { /* 下次觸控再試 */ }
      sync(); return true;
    }
    function fire(n, p) {
      const now = c.currentTime; live = live.filter((x) => x > now);
      if (n !== 'yakuman' && (live.length >= MAX || now - (last[n] ?? -1) < .03)) return false;
      try {
        last[n] = now; let to = STAGE.includes(n) ? stage : sfx;
        if (p.pan && c.createStereoPanner) { const s = c.createStereoPanner(); s.pan.value = p.pan; s.connect(to); to = s; }
        live.push(now + SFX[n](c, to, now + .01 + (p.at || 0), p)); return true;
      } catch (_) { return false; }                                          /* 沒有聲音也照常遊戲 */
    }
    function play(n, p = {}) {
      if (!c || muted || !vol.sfx || !SFX[n] || hidden()) return false;
      if (running()) return fire(n, p);
      const asked = Date.now(); try { Promise.resolve(c.resume()).then(() => { if (running() && !muted && Date.now() - asked < 400) fire(n, p); }, () => { }); } catch (_) { /* 還不能發聲 */ }
      return false;
    }
    /** 收掉還在響的演出音效 */
    function hush() { if (!c) return; const s = stage; slide(s, 0, .06); newStage(); live = []; setTimeout(() => { try { s.disconnect(); } catch (_) { /* 已經收掉 */ } }, 700); }
    /** 每 80 毫秒往前排一小段；分頁凍結後醒來從現在接著排，不補播錯過的 */
    function pump() {
      if (!running()) return; const now = c.currentTime; if (next < now) next = now + .06;
      while (next < now + AHEAD) {
        const beat = 60 / MOODS[cur].bpm, late = cur === 0 && step % 4 === 2 ? SONG.swing * beat : 0;
        for (const e of arrange(step, cur)) try { VOICES[e.i](c, mus, next + late, e.m, e.v, e.d * beat); } catch (_) { /* 少一個音不影響遊戲 */ }
        next += beat / 4; step = (step + 1) % STEPS;
      }
    }
    /** 依開關、音量、頁面是否在前景，決定配樂要不要跑 */
    function sync() {
      if (!c) return; slide(sfx, wantS(), .02); const go = on && !muted && vol.bgm > 0 && !hidden();
      if (go && !timer) { next = 0; timer = setInterval(pump, TICK); pump(); } else if (!go && timer) { clearInterval(timer); timer = 0; }
      slide(mus, go ? want() : 0, go ? .12 : .08);
    }
    if (root.document && root.document.addEventListener) root.document.addEventListener('visibilitychange', () => {
      if (!c) return; sync();
      try { Promise.resolve(hidden() ? c.suspend() : c.resume()).then(sync, () => { }); } catch (_) { /* iPhone 要再碰一下畫面才會恢復 */ }
    });
    return {
      play, unlock, hush, yakumanPlan,
      /** 配樂開始／停止；重新開始時從頭播放 */
      music(v) { if (!!v !== on) { on = !!v; if (on) step = 0; } sync(); },
      mood(m) { cur = Math.max(0, Math.min(3, m | 0)); },
      duck(v) { duck = v; if (timer) slide(mus, want(), .15); },
      volume(k, v) { if (k in vol && VOL[v] !== undefined) { vol[k] = +v; sync(); } },
      mute(v) { muted = !!v; if (muted) hush(); sync(); },
      get muted() { return muted; }, get playing() { return !!timer; }, get state() { return { mood: cur, bpm: MOODS[cur].bpm, step, at: next, on, duck, ...vol, ctx: c ? c.state : 'none' }; }, ctx: () => c
    };
  }
  const api = { create, SFX, VOICES, SONG, MOODS, STEPS, arrange, yakumanPlan, midi, GLOW, STAGE, VOL, BGM, SFXV };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RiichiAudio = api;
})(typeof self !== 'undefined' ? self : this);
