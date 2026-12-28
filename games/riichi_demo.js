/* 鳩特立直麻將：試聽試看清單（驗收用）。只有網址加上 ?demo=1 才會載入，例如 games/riichi.html?demo=1。
   「打一手看看」是真的牌局：預先排好牌山，走正式的規則、按鈕與演出，只是不用等好牌；不會動到自己的存檔。
   「單獨聽」直接播一種音效或配樂。 */
(function () {
  'use strict';
  const C = window.RiichiCore, J = window.JutorRiichi, A = J.audio, M = window.RiichiAudio.MOODS;
  const tilesOf = (str) => (str.match(/[mpsz]\d+/g) || []).flatMap((x) => [...x.slice(1)].map((k) => x[0] + k));
  /** 排好四家配牌 h（座位 0 是玩家）與接下來摸的牌 d，其餘隨便補滿 */
  function deal({ h, d, dealer = 0, dora = ['s1'] }) {
    const rules = { aka: { m: 0, p: 0, s: 0 }, length: 'east' }, left = C.fullTiles(rules.aka), w = Array(136).fill(null);
    const put = (i, q) => { const k = left.indexOf(q); if (k < 0) throw new Error('牌不夠 ' + q); left.splice(k, 1); w[i] = q; };
    const hs = h.map(tilesOf); let pos = 0; for (const k of [4, 4, 4, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < k; j++) put(pos++, hs[(dealer + i) % 4].shift());
    d.forEach((q, i) => put(52 + i, q)); dora.forEach((q, i) => put(126 + i, q)); for (let i = 0; i < 136; i++) if (!w[i]) w[i] = left.pop();
    return C.newGame({ rules, walls: [w], dealer });
  }
  const step = (s, a) => { const r = C.apply(s, a); if (!r.ok) throw new Error(r.code); return r.s; };
  /** 這家打一張（預設打剛摸的），其他人都不鳴牌 */
  function cut(s, p, riichi) {
    const o = C.optionsOf(s, s.turn); s = step(s, { seat: s.turn, t: 'discard', p: p || o.discard[o.discard.length - 1], ...(riichi ? { riichi: true } : {}) });
    while (s.phase === 'call') s = step(s, { seat: C.waiting(s)[0], t: 'pass' }); return s;
  }
  const last = (s) => { const o = C.optionsOf(s, s.turn); return o.discard[o.discard.length - 1]; };
  const T = 'm159p159s1z123456', K = 'm258p258s258m3p3s3m6', WAIT = 'm234567p23488s67';   /* 兩種散牌；聽五、八索的牌 */
  const SCENES = {
    riichi: { name: '自己立直', tip: '按「立直」，再點亮框的牌兩下。配樂 92 → 126 拍。', run: () => J.demo(deal({ h: [WAIT, T, T, T], d: ['z7'] })) },
    rival: { name: '別家立直', tip: '上家馬上宣告立直。配樂 92 → 118 拍。', run: () => then(deal({ h: [T, T, T, WAIT], d: ['z7'], dealer: 3 }), (s) => ({ seat: 3, t: 'discard', p: last(s), riichi: true })) },
    multi: { name: '多人立直', tip: '對家已立直，上家跟著立直。配樂 118 → 148 拍；你也可以立直。', run: () => then(cut(deal({ h: ['p345678s678m9923', T, WAIT, 'm345678p678s2234'], d: ['z7', 'z7', 'z7'], dealer: 2 }), null, true), (s) => ({ seat: 3, t: 'discard', p: last(s), riichi: true })) },
    ron: { name: '榮和', tip: '按「榮和」。', run: () => prompt({ h: [WAIT, T, T, T], d: ['s8'], dealer: 3 }) },
    tsumo: { name: '自摸', tip: '按「自摸」。', run: () => { let s = deal({ h: [WAIT, T, T, T], d: ['z7', 'm9', 'p9', 's1', 's8'], dora: ['z6'] }); for (let i = 0; i < 4; i++) s = cut(s); J.demo(s); } },
    lose: { name: '放銃', tip: '你打出五索，下家榮和。', run: () => then(deal({ h: ['m159p159s5z123456', WAIT, T, T], d: ['z7'] }), () => ({ seat: 0, t: 'discard', p: 's5' })) },
    draw: { name: '流局', tip: '最後一張打完。', run: () => { const s = deal({ h: [WAIT, T, T, T], d: ['z7'] }), x = exhaust(s); then(x.s, () => x.a); } },
    kokushi: { name: '役滿：國士無雙', tip: '按「榮和」。', run: () => prompt({ h: ['m19p19s19z1123456', K, K, K], d: ['z7'], dealer: 3 }) },
    tenho: { name: '役滿：天和', tip: '按「自摸」。', run: () => J.demo(deal({ h: [WAIT, T, T, T], d: ['s8'] })) },
    x2: { name: '二倍役滿', tip: '大三元＋字一色。按「榮和」。', run: () => prompt({ h: ['z5556667771122', K, K, K], d: ['z2'], dealer: 3 }) },
    x3: { name: '三倍役滿', tip: '字一色＋大三元＋四暗刻。按「自摸」。', run: () => { let s = deal({ h: ['z5556667771122', K, K, K], d: ['m9', 'm9', 'p9', 's9', 'z2'] }); for (let i = 0; i < 4; i++) s = cut(s); J.demo(s); } }
  };
  /** 擺好局面，過一下再由程式替那一家打牌 */
  function then(s, act) { J.demo(s); const a = act(s); J.audio.play('deal'); clearTimeout(then.t); then.t = setTimeout(() => { if (J.G.v === s.v) J.play(a); }, 1200); J.pause(); }
  /** 上家打出我要的牌，直接停在「榮和」按鈕 */
  function prompt(o) { const s = deal(o), r = C.apply(s, { seat: s.turn, t: 'discard', p: last(s) }); if (!r.ok) throw new Error(r.code); J.demo(r.s); }
  /** 大家只打剛摸的牌、不鳴牌也不和，打到剩最後一張；{s 局面, a 最後一打} */
  function exhaust(s) { for (;;) { const a = { seat: s.turn, t: 'discard', p: last(s) }; let n = step(s, a); while (n.phase === 'call') n = step(n, { seat: C.waiting(n)[0], t: 'pass' }); if (n.phase === 'end') return { s, a }; s = n; } }

  const SOUNDS = [['draw', '摸牌', { me: 1 }], ['discard', '丟牌', { me: 1 }], ['chi', '吃'], ['pon', '碰'], ['kan', '槓'], ['dora', '翻寶牌'], ['riichi', '立直', { me: 1 }], ['turn', '輪到你決定'], ['ron', '榮和', { me: 1 }], ['tsumo', '自摸', { me: 1 }], ['yakuman', '役滿', { lens: [4] }], ['yakuman', '二倍役滿', { lens: [3, 3] }], ['ryukyoku', '流局'], ['start', '開場'], ['win', '第一名'], ['deal', '發牌'], ['error', '不能這樣打']];
  const btn = (d, n, sub = '') => `<button type="button" data-do="demo:${d}">${n}${sub ? `<small>${sub}</small>` : ''}</button>`;
  function open() {
    J.home(); clearTimeout(then.t);
    J.modal(`<h2>試聽試看（驗收用）</h2><p>iPhone 請先關掉側邊的靜音鍵。演出中點一下畫面可以跳過。</p>
      <h3>打一手看看</h3><div class="dm wide">${Object.entries(SCENES).map(([k, x]) => btn('go:' + k, x.name, x.tip)).join('')}</div>
      <h3>單獨聽配樂</h3><div class="dm">${M.map((m, i) => btn('mood:' + i, m.name, m.bpm + ' 拍')).join('')}${btn('mood:x', '停止')}</div>
      <h3>單獨聽音效</h3><div class="dm">${SOUNDS.map((x, i) => btn('snd:' + i, x[1])).join('')}</div>
      <div class="row stick"><button type="button" data-do="home">回開始畫面</button></div>`, true);
  }
  function act(d) {
    const [k, x] = d.split(':');
    if (k === 'go') return SCENES[x].run();
    if (k === 'mood') { if (x === 'x') return A.music(false); A.duck(1); A.mood(+x); return A.music(true); }
    if (k === 'snd') { A.hush(); return A.play(SOUNDS[+x][0], SOUNDS[+x][2]); }
    open();
  }
  window.RiichiDemo = { act, open, SCENES };
  open();
})();
