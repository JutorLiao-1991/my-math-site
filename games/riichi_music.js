/* 鳩特立直麻將：兩首原創配樂的樂譜與編曲（只有資料與「第幾個十六分音符要出哪些音」，不碰音訊；樂器與播放在 riichi_audio.js）。
     jpop〈刺蝟全速前進〉（預設）：D 大調流行曲，A 段 8 小節、B 段 8、副歌 16、間奏 8。自己立直或多人立直時直接跳進副歌，之後在副歌與間奏之間循環。
     wafu〈刺蝟的牌桌〉：D 小調和風，32 小節循環（第一版配樂，選單可以切回來）。
   兩首都有四種張力，一級比一級快、樂器一級比一級多：0 平常、1 別家一人立直、2 自己立直、3 兩人以上立直。這局結束就回到 0。
   每首歌：{ title, scale, bars, steps, moods:[{name, bpm}], swing, arrange(i, mood) → [{i 樂器, m 音高, v 音量, d 幾拍, lead?}],
             cue(從哪級, 到哪級, 現在第幾格) → 要跳到哪一格（null＝不跳）, after(i, mood) → 下一格 } */
(function (root) {
  'use strict';
  const midi = (s) => { const m = /^([A-G])([#b]?)(\d)$/.exec(s); return 12 * (+m[3] + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
  /** 旋律「音名/拍數」→ { map: 第幾格開始 → {m, d}, beats } */
  function score(text) { const map = new Map(); let b = 0; for (const x of text.trim().split(/\s+/)) { const [n, d] = x.split('/'); if (n !== '-') map.set(Math.round(b * 4), { m: midi(n), d: +d }); b += +d; } return { map, beats: b }; }
  const NAMES = ['平常', '別家立直', '自己立直', '多人立直'], moods = (...bpm) => bpm.map((b, i) => ({ name: NAMES[i], bpm: b }));

  /* ───────── 〈刺蝟全速前進〉 ───────── */
  const J = {
    id: 'jpop', name: 'J-POP', title: '刺蝟全速前進', scale: 'D E F# G A B C# C', bars: 40, swing: 0, moods: moods(112, 138, 150, 170),
    parts: { verse: 0, pre: 8, hook: 16, solo: 32 },
    lead: `-/.5 F#4/.5 A4/.5 A4/.5 B4/.5 A4/.5 F#4/1       -/.5 E4/.5 A4/.5 A4/.5 B4/.5 C#5/.5 A4/1       -/.5 D5/.5 C#5/.5 B4/1 A4/.5 F#4/1        A4/1.5 F#4/.5 A4/2
      -/.5 B4/.5 B4/.5 A4/.5 B4/.5 D5/1 B4/.5           A4/1.5 F#4/.5 F#4/1 -/1                         -/.5 G4/.5 B4/.5 B4/.5 C#5/.5 D5/1 E5/.5    C#5/1.5 D5/.5 E5/1 -/1
      F#5/1.5 E5/.5 D5/1 B4/1                           C#5/1.5 D5/.5 C#5/.5 A4/1.5                      B4/.5 B4/.5 D5/.5 G5/1 F#5/.5 D5/1         E5/.5 F#5/1.5 D5/1 A4/1
      G4/.5 B4/.5 E5/1 D5/.5 E5/.5 G5/1                 F#5/.5 E5/.5 C#5/1 A4/.5 C#5/.5 F#5/1            G5/1 F#5/.5 G5/1 A5/.5 B5/1                A5/3 -/.5 A4/.5
      B4/.5 D5/.5 G5/.75 F#5/.75 E5/.5 D5/1             E5/.75 E5/.75 C#5/.5 E5/1 F#5/1                  A5/1.5 F#5/.5 E5/.5 F#5/.5 C#5/1           D5/1.5 B4/.5 D5/1 E5/.5 F#5/.5
      G5/.75 G5/.75 F#5/.5 G5/.5 A5/.5 B5/1             A5/.75 A5/.75 E5/.5 G5/1 F#5/.5 E5/.5            F#5/3 D5/.5 E5/.5                          F#5/1 E5/.5 D5/.5 C5/1 A4/1
      B4/.5 D5/.5 G5/.75 F#5/.75 E5/.5 D5/1             E5/.75 E5/.75 C#5/.5 E5/1 A5/1                   C#6/1.5 B5/.5 A5/.5 F#5/.5 E5/1            F#5/1.5 D5/.5 B4/1 D5/.5 E5/.5
      G5/.5 F#5/.5 E5/.5 G5/.5 B5/1 A5/.5 G5/.5         E5/.5 F#5/.5 G5/.5 A5/1 G5/.5 C#5/1              D5/3 -/1                                   -/1 A4/.5 D5/.5 E5/.5 F#5/.5 A5/1
      F#5/.5 B5/.5 A5/.5 F#5/.5 D5/.5 E5/.5 F#5/1       D5/.5 G5/.5 B5/.5 A5/.5 G5/.5 F#5/.5 D5/1        A5/.75 F#5/.75 D5/.5 A4/.5 D5/.5 F#5/1     E5/1.5 C#5/.5 E5/.5 A5/1.5
      B5/1 F#5/.5 D5/.5 B4/.5 D5/.5 F#5/1               G5/1 D5/.5 B4/.5 G4/.5 B4/.5 D5/1                E5/.5 G5/.5 B5/1 G5/.5 E5/.5 G5/1          A5/2 E5/1 -/1`,
    harmony: 'D A Bm F#m G D Em A Bm F#m G D Em F#m G A G A F#m Bm G A D D7 G A F#m Bm Em A D D Bm G D A Bm G Em A',
    /* 低音根音、五音、三個和弦音 */
    chords: { D: [38, 45, 62, 66, 69], A: [45, 40, 61, 64, 69], Bm: [47, 42, 62, 66, 71], 'F#m': [42, 49, 61, 66, 69], G: [43, 50, 62, 67, 71], Em: [40, 47, 64, 67, 71], D7: [38, 45, 60, 66, 69] }
  };
  J.steps = J.bars * 16; J.score = score(J.lead); J.harm = J.harmony.split(' ');
  const HOOK = J.parts.hook * 16;                                           /* 副歌開頭 */
  J.cue = (from, to, i) => (to >= 2 ? (i < HOOK ? HOOK : null) : from >= 2 ? 0 : null);
  J.after = (i, mood) => (i + 1 < J.steps ? i + 1 : mood >= 2 ? HOOK : 0);
  J.arrange = (i, mood) => {
    i %= J.steps; const s = i % 16, bar = Math.floor(i / 16), [r, f, ...ch] = J.chords[J.harm[bar]], out = [], add = (n, m, v, d = .5, x) => out.push({ i: n, m, v, d, ...x });
    const L = J.score.map.get(i), sec = bar < 8 ? 'A' : bar < 16 ? 'B' : bar < 32 ? 'C' : 'D', last = bar % 8 === 7, down = s % 4 === 0;
    if (L) {
      const soft = mood === 0 && sec !== 'C';
      add(soft ? 'epiano' : 'synth', L.m, soft ? .12 : mood ? .062 : .05, Math.max(.4, L.d * .94), { lead: 1 });
      if (!soft) add('epiano', L.m, .045, Math.max(.5, L.d));
      if (mood >= 2) add('synth', L.m + 12, .02, Math.max(.3, L.d * .8));
    }
    /* 過門：每 8 小節最後一拍小鼓連打；段落開頭一記鈸 */
    const fill = mood >= 1 && last && s >= 12;
    if (fill) add('snare', 0, .06 + (s - 12) * .02);
    if (s === 0 && bar % 8 === 0 && (mood >= 1 || bar === 16)) add('crash', 0, mood ? .05 : .03);
    if (mood === 0) {
      /* 平常：鋼琴切分和弦、輕鼓；A 段前四小節沒有鼓 */
      if (s === 0 || s === 6 || s === 10) ch.forEach((m) => add('piano', m, s === 0 ? .034 : .026, s === 0 ? 1.4 : .9));
      if (s === 0) add('ebass', r, .12, 1.3); if (s === 6) add('ebass', r, .08, .4); if (s === 8) add('ebass', f, .1, 1.1); if (s === 14 && bar % 2) add('ebass', r, .07, .4);
      if (sec !== 'A' && s === 0) ch.forEach((m) => add('pad', m, .011, 3.7));
      if (bar >= 4) { if (s === 0 || s === 10) add('kick', 0, .16); if (s === 4 || s === 12) add(sec === 'C' ? 'clap' : 'rim', 0, .05); if (s % 2 === 0) add('hat', s, s % 4 === 2 ? .02 : .012); }
      return out;
    }
    if (mood === 1) {
      /* 別家立直：八分音符低音、實鼓、悶音吉他；高音的 D 一直敲，像心跳 */
      if (s % 2 === 0) { add('ebass', s === 14 ? f : r, down ? .11 : .085, .42); add('guitar', r + 12, down ? .035 : .024, .3); add('guitar', r + 19, down ? .026 : .018, .3); }
      if ([0, 6, 8].includes(s)) add('kick', 0, s === 6 ? .16 : .22); if ((s === 4 || s === 12) && !fill) add('snare', 0, .12); if (s % 2 === 0) add('hat', s, s % 4 === 2 ? .034 : .02);
      if (s === 0) ch.forEach((m) => add('pad', m, .013, 3.7)); if (s % 4 === 2) add('epiano', 86, .02, .3);
      return out;
    }
    /* 自己立直、多人立直：四拍大鼓、反拍開鈸、厚合成器和弦、十六分琶音；多人時鼓加密、加弦樂高音 */
    const hot = mood === 3;
    if (s % 2 === 0 || (hot && s % 4 === 3)) add('ebass', s % 4 === 2 ? r + 12 : r, down ? .11 : .085, .34);
    if (down || (hot && (s === 6 || s === 14))) add('kick', 0, down ? .24 : .16); if ((s === 4 || s === 12) && !fill) { add('snare', 0, .13); add('clap', 0, .06); }
    if (s % 4 === 2) add('ohat', s, .034); else if (hot || s % 2 === 0) add('hat', s, .018);
    if ([0, 3, 6, 10, 12].includes(s)) ch.forEach((m) => add('saws', m, .021, s === 0 ? .7 : .45));
    add('pluck', ch[[0, 1, 2, 1][s % 4]] + (s % 8 > 3 ? 24 : 12), hot ? .026 : .022, .3);
    if (hot) { if (s === 0) ch.forEach((m) => add('strings', m + 12, .016, 3.7)); if (s % 4 === 3 && !fill) add('snare', 0, .028); if (s === 0 && bar % 4 === 0 && bar % 8) add('crash', 0, .035); }
    return out;
  };

  /* ───────── 〈刺蝟的牌桌〉 ───────── */
  const W = {
    id: 'wafu', name: '和風', title: '刺蝟的牌桌', scale: 'D E F G A Bb C C#', bars: 32, swing: .09, moods: moods(92, 118, 126, 148),
    lead: `A4/1 D5/1 E5/.5 F5/.5 E5/1 D5/1.5 Bb4/.5 A4/2 Bb4/1 D5/1 E5/.5 D5/.5 Bb4/1 A4/3 -/1
      A4/1 D5/1 F5/.5 E5/.5 D5/1 F5/1.5 E5/.5 D5/1 Bb4/1 G4/.5 Bb4/.5 D5/1 C#5/1 E5/1 D5/3 -/1
      D5/.5 E5/.5 F5/1 A5/1.5 F5/.5 G5/1 E5/1 C5/1 E5/1 F5/1 D5/.5 F5/.5 Bb5/1.5 A5/.5 A5/2 F5/1 -/1
      Bb5/1 A5/.5 F5/.5 D5/1 Bb4/1 A4/.5 D5/.5 F5/1 E5/1 D5/1 E5/1.5 F5/.5 E5/1 C#5/1 D5/3 -/1
      D5/3 F5/1 E5/3 C5/1 E5/2 A5/2 F5/3 E5/1 D5/2 Bb4/1 D5/1 C5/3 A4/1 Bb4/1 D5/1 F5/1 E5/1 E5/3 -/1
      F5/.5 A5/.5 Bb5/1 A5/1 F5/1 E5/.5 G5/.5 A5/1 G5/1 E5/1 F5/1 A5/1 D6/1.5 C6/.5 A5/2 E5/1 -/1
      D5/.5 G5/.5 Bb5/1 A5/1 G5/1 E5/1 G5/1 F5/.5 E5/.5 C#5/1 D5/1 A4/1 D5/1 E5/1 E5/1 C#5/1 A4/1 -/1`,
    harmony: 'Dm Bb Gm A Dm Bb Gm:A Dm Dm C Bb F Gm Dm A Dm Bb C Am Dm Gm F Gm A Bb C Dm Am Gm A Dm A',
    chords: { Dm: [38, 45, 57, 62, 65], Bb: [46, 41, 58, 62, 65], Gm: [43, 50, 58, 62, 67], A: [45, 40, 57, 61, 64], C: [48, 43, 55, 60, 64], F: [41, 48, 57, 60, 65], Am: [45, 40, 57, 60, 64] }
  };
  W.steps = W.bars * 16; W.score = score(W.lead); W.harm = W.harmony.split(' ').map((x) => x.split(':'));
  W.cue = () => null; W.after = (i) => (i + 1) % W.steps;
  const chordAt = (i) => { const h = W.harm[Math.floor(i / 16) % W.bars]; return W.chords[h[h.length > 1 && i % 16 >= 8 ? 1 : 0]]; };
  W.arrange = (i, mood) => {
    i %= W.steps; const s = i % 16, bar = Math.floor(i / 16), [r, f, ...ch] = chordAt(i), out = [], add = (n, m, v, d = .5, x) => out.push({ i: n, m, v, d, ...x });
    const L = W.score.map.get(i), blow = bar >= 16 && bar < 24;                    /* 中段由尺八主奏 */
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
  };

  const api = { SONGS: { jpop: J, wafu: W }, midi, HOOK };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RiichiMusic = api;
})(typeof self !== 'undefined' ? self : this);
