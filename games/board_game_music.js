/* 黑白棋、西瓜棋、十字戲專用配樂：三首原創曲，全部用 WebAudio 即時演奏，不用音檔，也不沿用別款遊戲的配樂。
   - reversi    〈夜玉〉：D 小調三拍夜曲，鋼琴單音旋律，中段換成鐘琴，左手稀疏和弦
   - watermelon 〈瓜田午後〉：F 大調搖擺四拍，拇指琴旋律、撥弦反拍、沙鈴
   - ludo       〈衛兵巡禮〉：D 大調進行曲，木琴旋律、撥弦伴奏、輕輕的小鼓，中段鐘琴
   樂譜寫法：「音名/拍數」，- 是休止；和弦用「名稱/拍數」。events(name) 把樂譜攤平成音符表，測試與離線量測都用同一份。
   用法：const bgm = BoardGameMusic.create('reversi'); bgm.unlock() 回傳 AudioContext（第一次觸控時）; bgm.music(true); bgm.music(false); */
(function (root) {
  'use strict';
  const A = typeof module !== 'undefined' && module.exports ? require('./board_game_audio.js') : root.BoardGameAudio, { tone, noise, piano, kalimba, marimba, bell } = A.INST;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);
  const midi = s => { const m = /^([A-G])([#b]?)(\d)$/.exec(s); return 12 * (+m[3] + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0); };
  /* 樂器：(音訊環境, 輸出, 時間, 音高, 音量, 秒數) */
  const VOICES = {
    piano, kalimba, marimba, bell,
    pad: (c, o, t, m, v, d) => { tone(c, o, t, hz(m), { a: .5, d: d + .5, v }); tone(c, o, t, hz(m) * 1.004, { type: 'triangle', a: .7, d: d + .3, v: v * .35 }); },
    bass: (c, o, t, m, v, d) => { tone(c, o, t, hz(m), { a: .008, d, v }); tone(c, o, t, hz(m) * 2, { a: .004, d: d * .5, v: v * .3 }); },
    pluck: (c, o, t, m, v, d) => { tone(c, o, t, hz(m), { type: 'triangle', a: .003, d, v }); tone(c, o, t, hz(m) * 2.003, { a: .002, d: d * .45, v: v * .35 }); tone(c, o, t, hz(m) * 3.01, { a: .002, d: d * .22, v: v * .2 }); },
    shaker: (c, o, t, m, v) => noise(c, o, t, { type: 'highpass', f: 5200, q: .7, a: .012, d: .045, v, at: m * .013 }),
    snare: (c, o, t, m, v) => noise(c, o, t, { f: 1900, q: .8, a: .002, d: .07, v, at: m * .017 })
  };
  const chords = (base, list) => Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.split(' ').map(midi)]));
  const SONGS = {
    reversi: {
      title: '夜玉', bpm: 76, bar: 3, swing: 0, form: [['piano', 48], ['bell', 24]], leadV: .1, scale: 'D E F G A Bb C C#',
      lead: `A5/2 F5/1 G5/3 F5/1 E5/1 D5/1 D5/3 Bb4/1 D5/1 G5/1 E5/2 C5/1 A4/3 -/1 E5/1 C#5/1
        A5/2 F5/1 G5/1 Bb5/2 A5/1 F5/1 D5/1 F5/3 G5/1 F5/1 D5/1 E5/1 G5/1 E5/1 C#5/1 E5/2 D5/3
        D6/1 C6/1 Bb5/1 C6/2 G5/1 A5/1 C6/1 E5/1 F5/3 Bb5/1 A5/1 G5/1 G5/1 E5/1 C5/1 E5/2 C#5/1 -/3`,
      harmony: 'Dm/3 Gm/3 Dm/3 Bb/3 Gm/3 C/3 F/3 A/3 Dm/3 Gm/3 Dm/3 Bb/3 Gm/3 C/3 A/3 Dm/3 Bb/3 C/3 Am/3 Dm/3 Gm/3 C/3 A/3 A/3',
      /* 每個和弦第一個音是低音 */
      chords: chords(0, { Dm: 'D2 F3 A3 E4', Gm: 'G2 Bb3 D4 F4', Bb: 'Bb2 F3 A3 D4', C: 'C3 G3 Bb3 E4', F: 'F2 A3 C4 E4', A: 'A2 G3 C#4 E4', Am: 'A2 G3 C4 E4' }),
      play: (ch, len, add) => { add(0, 2.6, ch[0], 'piano', .085); add(0, len, ch[1], 'pad', .016); add(0, len, ch[2], 'pad', .014); add(1, 1.6, ch[1], 'piano', .034); add(1, 1.6, ch[2], 'piano', .032); add(2, 1.4, ch[3], 'piano', .038); }
    },
    watermelon: {
      title: '瓜田午後', bpm: 112, bar: 4, swing: .14, form: [['kalimba', 96]], leadV: .12, scale: 'F G A Bb C D E B',
      lead: `C5/1 A4/.5 C5/.5 F5/1.5 E5/.5 D5/1 F5/1 D5/.5 C5/.5 A4/1 Bb4/1 D5/.5 F5/.5 G5/1 F5/1 E5/1.5 D5/.5 C5/2
        C5/1 A4/.5 C5/.5 F5/1.5 G5/.5 A5/1 F5/1 D5/1 F5/1 G5/1 F5/.5 D5/.5 E5/1 C5/1 F5/3 -/1
        A5/1 A5/.5 G5/.5 F5/1 C5/1 D5/.5 F5/.5 A5/1 F5/2 G5/1 F5/.5 D5/.5 Bb4/1 D5/1 C5/1 E5/1 G5/2
        A5/1 A5/.5 Bb5/.5 A5/1 F5/1 D5/1 F5/.5 D5/.5 C5/1 A4/1 Bb4/.5 D5/.5 G5/1 E5/.5 D5/.5 C5/1 F5/1 C5/1 F4/2
        D5/.5 F5/.5 Bb5/1 A5/1 F5/1 C5/1 F5/1 A5/2 Bb5/1 A5/.5 G5/.5 D5/1 G5/1 E5/1 G5/1 C5/2
        D5/.5 F5/.5 Bb5/1 C6/1 Bb5/1 A5/1 F5/1 C5/2 B4/1 D5/1 G5/1 F5/1 E5/1 G5/.5 E5/.5 C5/2`,
      harmony: 'F/4 Dm/4 Bb/4 C/4 F/4 Dm/4 Gm/2 C/2 F/4 F/4 Dm/4 Bb/4 C/4 F/4 Dm/4 Gm/2 C/2 F/4 Bb/4 F/4 Gm/4 C/4 Bb/4 F/4 G/4 C/4',
      chords: chords(0, { F: 'F2 A3 C4 F4', Dm: 'D3 A3 D4 F4', Bb: 'Bb2 Bb3 D4 F4', C: 'C3 G3 C4 E4', Gm: 'G2 Bb3 D4 G4', G: 'G2 B3 D4 F4' }),
      play: (ch, len, add) => { for (let b = 0; b < len; b += 2) { add(b, .7, ch[0] + (b % 4 ? 7 : 0), 'bass', .085); add(b + 1, .35, ch[1], 'pluck', .045); add(b + 1, .35, ch[2], 'pluck', .045); add(b + 1, .35, ch[3], 'pluck', .04); add(b + 1.5, .25, ch[3], 'pluck', .028); } for (let b = 0; b < len; b += .5) add(b, .1, b * 2, 'shaker', b % 1 ? .03 : .017); }
    },
    ludo: {
      title: '衛兵巡禮', bpm: 116, bar: 4, swing: 0, form: [['marimba', 64], ['bell', 32]], leadV: .15, scale: 'D E F# G A B C# G#',
      lead: `D5/1.5 E5/.5 F#5/1 A5/1 G5/.5 F#5/.5 E5/1 C#5/1 A4/1 B4/1 D5/1 F#5/1.5 E5/.5 D5/1 B4/1 G4/2
        A4/.5 D5/.5 F#5/1 A5/1 F#5/1 E5/1.5 F#5/.5 E5/1 C#5/1 B4/1 D5/1 C#5/1 E5/1 D5/2 A4/1 -/1
        D5/1.5 E5/.5 F#5/1 A5/1 C#6/1 B5/.5 A5/.5 E5/2 D6/1 C#6/.5 B5/.5 F#5/1 B5/1 G5/1 B5/1 D5/2
        F#5/.5 A5/.5 D6/1 A5/1 F#5/1 G5/.5 F#5/.5 E5/1 A5/2 B5/1 G5/1 E5/1 C#5/1 D5/1 F#5/1 D5/1 -/1
        B5/2 G5/2 A5/2 F#5/2 E5/1 F#5/1 G5/1 E5/1 F#5/3 -/1 G5/1 B5/1 D6/2 A5/1 F#5/1 D5/2 E5/1 G#5/1 B5/1 G#5/1 A5/2 E5/.5 F#5/.5 G5/1`,
      harmony: 'D/4 A/4 Bm/4 G/4 D/4 A/4 G/2 A/2 D/4 D/4 A/4 Bm/4 G/4 D/4 A/4 G/2 A/2 D/4 G/4 D/4 A/4 Bm/4 G/4 D/4 E/4 A/4',
      chords: chords(0, { D: 'D3 A3 D4 F#4', A: 'A2 A3 C#4 E4', Bm: 'B2 B3 D4 F#4', G: 'G2 B3 D4 G4', E: 'E3 B3 D4 G#4' }),
      play: (ch, len, add) => { for (let b = 0; b < len; b += 2) { add(b, .8, ch[0] - (b % 4 ? 5 : 0), 'bass', .12); for (let k = 1; k < 4; k++) add(b + 1, .3, ch[k], 'pluck', .038); add(b + 1, .1, b + 3, 'snare', .036); if (b % 4) { add(b + 1.5, .1, b + 5, 'snare', .02); add(b + 1.75, .1, b + 6, 'snare', .024); } } }
    }
  };
  const parse = s => { let b = 0; const list = s.trim().split(/\s+/).map(x => { const [n, d] = x.split('/'), e = { n, b, d: +d }; b += +d; return e; }); return { list, len: b }; };
  /** 攤平成 {b:第幾拍, d:幾拍, m:音高, i:樂器, v:音量}，依時間排序；len 是一輪的總拍數 */
  function events(name) {
    const S = SONGS[name], out = [], lead = parse(S.lead), har = parse(S.harmony), at = b => { let x = b % lead.len, i = 0; while (x >= S.form[i][1]) x -= S.form[i++][1]; return S.form[i][0]; };
    for (const e of lead.list) if (e.n !== '-') out.push({ b: e.b, d: Math.max(.6, e.d * 1.15), m: midi(e.n), i: at(e.b), v: S.leadV * (at(e.b) === 'bell' ? .62 : 1) * (e.b % S.bar === 0 ? 1.1 : .94), lead: true });
    for (const e of har.list) S.play(S.chords[e.n], e.d, (b, d, m, i, v) => out.push({ b: e.b + b, d, m, i, v }));
    return { list: out.sort((x, y) => x.b - y.b), len: lead.len, harmony: har.len };
  }
  const swung = (S, b) => b + (Math.abs(b % 1 - .5) < .01 ? S.swing : 0);

  function create(name) {
    const S = SONGS[name]; if (!S) throw new Error('沒有這款遊戲的配樂：' + name);
    let ctx = null, bus = null, on = false, timer = 0, song = null, idx = 0, zero = 0, held = false; const spb = 60 / S.bpm, LEVEL = api.LEVEL;
    function unlock() {
      if (!ctx) { const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return null; try { ctx = new AC(); } catch (e) { return null; } }
      const G = root.JutorAudioGuard, failed = e => console.warn('配樂喚醒失敗，下次觸碰再試：', e);
      if (G) G.wake(ctx); else if (ctx.state !== 'running') try { Promise.resolve(ctx.resume()).catch(failed); } catch (e) { failed(e); }
      return ctx;
    }
    const when = i => zero + (Math.floor(i / song.list.length) * song.len + swung(S, song.list[i % song.list.length].b)) * spb;
    const follow = () => { zero += ctx.currentTime + .15 - when(idx); }; // 把下一個音對到現在之後，樂曲從原位接續
    /* 每 200 毫秒往前排 0.7 秒的音符；分頁被凍結後醒來，錯過的直接跳過，不補播。
       被系統中斷（切 App、來電）時不排，醒來後從停下的那個音接著排 */
    function pump() {
      if (ctx.state !== 'running') { held = true; return; }
      if (held) { held = false; follow(); }
      const now = ctx.currentTime; if (when(idx) < now - .1) { if (now - when(idx) > song.len * spb) { zero = now + .2; idx = 0; } else while (when(idx) < now) idx++; }
      for (let n = 0; when(idx) < now + .7 && n < 90; idx++, n++) { const e = song.list[idx % song.list.length]; VOICES[e.i](ctx, bus, Math.max(now + .005, when(idx)), e.m, e.v, e.d * spb); }
    }
    function start(again) {
      if (timer || !unlock()) return; song = song || events(name);
      bus = ctx.createGain(); bus.gain.setValueAtTime(.0001, ctx.currentTime); bus.gain.setTargetAtTime(LEVEL, ctx.currentTime, .35); bus.connect(A.chain(ctx));
      if (again) follow(); else { zero = ctx.currentTime + .15; idx = 0; } pump(); timer = setInterval(pump, 200);
    }
    function stop() { if (!timer) return; clearInterval(timer); timer = 0; const b = bus; b.gain.cancelScheduledValues(ctx.currentTime); b.gain.setTargetAtTime(0, ctx.currentTime, .12); setTimeout(() => { try { b.disconnect(); } catch (e) { /* 已經收掉 */ } }, 1200); }
    if (root.document) root.document.addEventListener('visibilitychange', () => { if (on) root.document.hidden ? stop() : start(true); });
    return { title: S.title, unlock, music(v) { on = !!v; on ? start() : stop(); }, get playing() { return !!timer; } };
  }
  const api = { LEVEL: .36 /* 配樂最大聲的一瞬間也比主要音效小，兩者同時出現也不爆音 */, SONGS, VOICES, events, create, midi };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BoardGameMusic = api;
})(typeof self !== 'undefined' ? self : this);
