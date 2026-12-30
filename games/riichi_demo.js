/* 鳩特立直麻將：測試模式。只有 GM 看得到（認法同特鳩模式，見 riichi_ui.js 的 gmUI）；GM 在網址加 ?test=1 或 ?demo=1 會直接打開。
   每個情境都是真的牌局：只是預先排好牌山，之後走正式的規則、按鈕與演出，也不會動到自己的存檔。
   情境：SCENES[id] = { g 分頁, name, tip 要按什麼, make() → { s 局面, then? 1.2 秒後由程式替別家做的動作 }, want? 應該出現的役（測試用） }
   自己配牌：custom({ hand 13 張, win 和牌張, how 'ron'｜'tsumo', riichi 0 沒有｜1 立直｜2 一發｜3 雙立直, dealer, dora, ura }) */
(function () {
  'use strict';
  const C = window.RiichiCore, S = window.RiichiStage, J = window.JutorRiichi, A = J.audio, VO = window.RiichiVoice, { step, last, cut, tilesOf, passAll } = S;
  const T = 'm159p159s1z123456', K = 'm258p258s258m3p3s3m6', WAIT = 'm234567p23488s67';   /* 兩種散牌；聽五、八索的牌 */
  /** 沒指定的牌用固定種子洗過再補，每次排出來都一樣 */
  const mix = () => { let x = 20261229; return () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; }; }, deal = (o) => S.deal({ rnd: mix(), ...o });
  const KINDS = [...'mps'].flatMap((x) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => x + n)).concat([1, 2, 3, 4, 5, 6, 7].map((n) => 'z' + n));

  /** 排出「差一步就和牌」的真牌局：我拿 hand，等 win。沒用到的牌都挑不會讓我和、也不會讓我開槓的 */
  function custom({ hand, win, how = 'ron', riichi = 0, dealer = 0, dora = '', ura = '' }) {
    const mine = Array.isArray(hand) ? hand : tilesOf(hand), all = mine.concat(win, dora || [], ura || []), aka = { m: 0, p: 0, s: 0 };
    for (const p of all) if (p[1] === '0') aka[p[0]] = 1;
    const cnt = {}; all.forEach((p) => { cnt[C.norm(p)] = (cnt[C.norm(p)] || 0) + 1; });
    const waits = C.waits(mine.join('')), bad = new Set(waits.concat(win, mine).map(C.norm)), junk = [];
    for (let r = 0; r < 4; r++) for (const p of KINDS.slice().reverse()) if (!bad.has(p) && (cnt[p] || 0) + r < 4 && !(p[1] === '5' && aka[p[0]] && r > 2)) junk.push(p);
    const mineAt = (4 - dealer) % 4, quiet = () => junk.splice(junk.findIndex((p) => !all.some((q) => C.norm(q) === C.doraOf(p))), 1)[0], declare = riichi === 3 ? 0 : 1, turns = riichi ? (riichi === 1 ? declare + 2 : declare + 1) : 1, at = mineAt + 4 * turns - (how === 'ron' ? 1 : 0), d = [];
    for (let i = 0; i <= at; i++) d.push(i === at ? win : junk.shift());
    let s = deal({ h: [mine.join('')], d, dealer, aka, dora: [dora || quiet()], ura: [ura || quiet()], avoid: waits });
    for (let i = 0, my = 0; i < at; i++) s = s.turn === 0 ? cut(s, null, !!riichi && my++ === declare) : cut(s);
    return how === 'ron' ? step(s, { seat: s.turn, t: 'discard', p: last(s) }) : s;
  }
  const RON = '按「榮和」。', TSU = '按「自摸」。', PEEK = '拇指會先秀牌，再按「自摸」。';
  /** 一般情境：hand＋win，want 是應該出現的役 */
  const hu = (g, name, hand, win, o = {}, want = name) => ({ g, name, tip: o.tip || (o.how === 'tsumo' ? (o.riichi ? PEEK : TSU) : RON), want: [].concat(want), hand, win, o, make: () => ({ s: custom({ hand, win, dealer: 3, ...o }) }) });
  const real = (g, name, tip, make, want) => ({ g, name, tip, make, want: want && [].concat(want) });
  /** 上家打出我要的牌，停在我能決定的時候 */
  const offer = (o) => { const s = deal({ dealer: 3, ...o }); return { s: step(s, { seat: 3, t: 'discard', p: last(s) }) }; };
  const Y = { how: 'tsumo' };

  const SCENES = {
    /* 役滿 */
    kokushi: hu('ym', '國士無雙', 'm19p19s19z1123456', 'z7'),
    kokushi13: hu('ym', '國士無雙十三面（雙倍）', 'm19p19s19z1234567', 'z1', {}, '國士無雙十三面'),
    suuankou: hu('ym', '四暗刻', 'm222p555s888z1122', 'z2', Y),
    tanki: hu('ym', '四暗刻單騎（雙倍）', 'm222p555s888z1112', 'z2', {}, '四暗刻單騎'),
    daisangen: hu('ym', '大三元', 'm234p11z55566677', 'z7'),
    tsuuiisou: hu('ym', '字一色', 'z1122334455667', 'z7'),
    ryuuiisou: hu('ym', '綠一色', 's22334466688z66', 'z6'),
    chinroutou: hu('ym', '清老頭', 'm111999p11199s11', 'p9'),
    shousuushii: hu('ym', '小四喜', 'm234z1112223334', 'z4'),
    daisuushii: hu('ym', '大四喜（雙倍）', 'm55z11122233344', 'z4', {}, '大四喜'),
    chuuren: hu('ym', '九蓮寶燈', 'm1112345567899', 'm9'),
    chuuren9: hu('ym', '純正九蓮寶燈（雙倍）', 'm1112345678999', 'm5', {}, '純正九蓮寶燈'),
    suukantsu: real('ym', '四槓子', '按「槓」四次，最後按「自摸」。', () => offer({ h: ['m222p555s888z3334'], d: ['m2'], rin: ['p5', 's8', 'z3', 'z4'], dora: ['m7'] }), '四槓子'),
    tenho: real('ym', '天和', TSU, () => ({ s: deal({ h: [WAIT, T, T, T], d: ['s8'] }) }), '天和'),
    chiho: real('ym', '地和', TSU, () => ({ s: cut(deal({ h: [WAIT, T, T, T], d: ['z7', 's8'], dealer: 3 })) }), '地和'),
    kazoe: hu('ym', '累計役滿', 'm1234567899923', 'm4', { how: 'tsumo', riichi: 2, dora: 'm8', dealer: 3 }, ['清一色', '一氣通貫']),
    /* 複合：雙倍到六倍 */
    x2: real('ym', '雙倍：大三元＋字一色', RON, () => offer({ h: ['z5556667771122', K, K, K], d: ['z2'] }), ['大三元', '字一色']),
    x3k: real('ym', '三倍：四槓子＋四暗刻單騎', '按「槓」四次，最後按「自摸」。', () => ({ s: deal({ h: ['m222p555s888z3334'], d: ['m2'], rin: ['p5', 's8', 'z3', 'z4'], dora: ['m7'] }) }), ['四槓子', '四暗刻單騎']),
    x3: real('ym', '三倍：大三元＋字一色＋四暗刻', TSU, () => { let s = deal({ h: ['z5556667771122', K, K, K], d: ['m9', 'm9', 'p9', 's9', 'z2'] }); for (let i = 0; i < 4; i++) s = cut(s); return { s }; }, ['四暗刻', '大三元', '字一色']),
    x4: hu('ym', '四倍：大四喜＋字一色＋四暗刻', 'z1112223334455', 'z4', Y, ['大四喜', '字一色', '四暗刻']),
    x5: hu('ym', '五倍：大四喜＋字一色＋四暗刻單騎', 'z1112223334445', 'z5', Y, ['大四喜', '字一色', '四暗刻單騎']),
    x6k: real('ym', '六倍：大四喜＋字一色＋四暗刻單騎＋四槓子', '按「槓」四次，最後按「自摸」。', () => ({ s: deal({ h: ['z1112223334445'], d: ['z1'], rin: ['z2', 'z3', 'z4', 'z5'], dora: ['m7'] }) }), ['大四喜', '字一色', '四暗刻單騎', '四槓子']),
    x6: real('ym', '六倍：天和＋大四喜＋字一色＋四暗刻單騎', TSU, () => ({ s: deal({ h: ['z1112223334445', K, K, K], d: ['z5'] }) }), ['天和', '大四喜', '字一色', '四暗刻單騎']),
    /* 滿貫以上 */
    mangan: hu('yk', '滿貫（5 番）', WAIT, 's8', { how: 'tsumo', riichi: 2 }, ['立直', '一發', '門前清自摸和', '平和', '斷么九']),
    haneman: hu('yk', '跳滿（7 番）', WAIT, 's8', { how: 'tsumo', riichi: 2, dora: 'p7' }, ['寶牌']),
    baiman: hu('yk', '倍滿（8 番）', 'm1233455677899', 'm9', { riichi: 1 }, ['清一色', '立直', '平和']),
    sanbaiman: hu('yk', '三倍滿（11 番）', 'm1234567899923', 'm4', { how: 'tsumo', riichi: 1 }, ['清一色', '一氣通貫', '平和']),
    /* 番種 */
    ron: real('yk', '平和、斷么九', RON, () => offer({ h: [WAIT, T, T, T], d: ['s8'] }), ['平和', '斷么九']),
    tsumo: real('yk', '門前清自摸和', TSU, () => { let s = deal({ h: [WAIT, T, T, T], d: ['z7', 'm9', 'p9', 's1', 's8'], dora: ['z6'] }); for (let i = 0; i < 4; i++) s = cut(s); return { s }; }, '門前清自摸和'),
    y_riichi: hu('yk', '立直', 'm12378p456s789z22', 'm9', { riichi: 1 }),
    y_ippatsu: hu('yk', '一發', 'm12378p456s789z22', 'm9', { riichi: 2 }),
    y_double: hu('yk', '雙立直', 'm12378p456s789z22', 'm9', { riichi: 3 }),
    y_doras: hu('yk', '寶牌、赤寶牌、裏寶牌', 'm234067p23488s67', 's8', { how: 'tsumo', riichi: 1, dora: 'p7', ura: 's7' }, ['寶牌', '赤寶牌', '裏寶牌']),
    y_iipei: hu('yk', '一盃口', 'm223344p789s78z11', 's9'),
    y_haku: hu('yk', '役牌 白', 'm12399p456s78z555', 's9'), y_hatsu: hu('yk', '役牌 發', 'm12399p456s78z666', 's9'), y_chun: hu('yk', '役牌 中', 'm12399p456s78z777', 's9'),
    y_wind: hu('yk', '場風、自風', 'm12399p456s78z111', 's9', { dealer: 0 }, ['場風 東', '自風 東']),
    y_chiitoi: hu('yk', '七對子', 'm1133p2255s77z446', 'z6'),
    y_sanshoku: hu('yk', '三色同順', 'm23499p234678s23', 's4'),
    y_ittsuu: hu('yk', '一氣通貫', 'm123456789p45s22', 'p6'),
    y_chanta: hu('yk', '混全帶么九', 'm123789p12s99z333', 'p3'),
    y_doukou: hu('yk', '三色同刻', 'm22299p222567s22', 's2'),
    y_sanankou: hu('yk', '三暗刻', 'm22299p23555s888', 'p4'),
    y_toitoi: hu('yk', '對對和', 'm222p55599s88z333', 's8'),
    y_shousangen: hu('yk', '小三元', 'm123p45z55566677', 'p6'),
    y_honroutou: hu('yk', '混老頭', 'm111p999s11z33344', 's1'),
    y_ryanpei: hu('yk', '二盃口', 'm223344p667788s9', 's9'),
    y_junchan: hu('yk', '純全帶么九', 'm123789p12399s12', 's3'),
    y_honitsu: hu('yk', '混一色', 'm1234567899z333', 'm9'),
    y_chinitsu: hu('yk', '清一色', 'p1112345567889', 'p7'),
    y_haitei: real('yk', '海底摸月', '最後一張。' + TSU, () => ({ s: ending(3, 's8') }), '海底摸月'),
    y_houtei: real('yk', '河底撈魚', '最後一張捨牌。' + RON, () => { const s = ending(2, 's8'); return { s: step(s, { seat: 3, t: 'discard', p: last(s) }) }; }, '河底撈魚'),
    y_rinshan: real('yk', '嶺上開花', '按「槓」，再按「自摸」。', () => ({ s: my(deal({ h: ['m12399p456s78z444'], d: ['z7', 'z4'], rin: ['s9'], dealer: 3, dora: ['p7'] })) }), '嶺上開花'),
    y_chankan: real('yk', '搶槓', '下家加槓，按「榮和」。', () => { let s = deal({ h: [WAIT, 'm19p19s188z123456'], d: ['s8', 'z7', 'z7', 'z7', 's8'], dealer: 3, dora: ['z4'] }); s = passMe(step(s, { seat: 3, t: 'discard', p: last(s) })); s = step(s, { seat: 1, t: 'pon', m: C.optionsOf(s, 1).pon[0] }); s = cut(s, 'm1'); for (let i = 0; i < 3; i++) s = cut(s); return { s, then: (x) => ({ seat: 1, t: 'kan', m: C.optionsOf(x, 1).kan[0] }) }; }, '搶槓'),
    y_sankantsu: real('yk', '三槓子', '按「槓」三次，最後按「自摸」。', () => ({ s: deal({ h: ['m22267p555s888z33'], d: ['m2'], rin: ['p5', 's8', 'm8'], dora: ['z4'] }) }), '三槓子'),
    /* 流程 */
    riichi: real('fl', '自己立直', '按「立直」，再點亮框的牌兩下。配樂變快、跳進副歌；之後摸牌用拇指秀。', () => ({ s: deal({ h: [WAIT, T, T, T], d: ['z7'] }) })),
    peek: real('fl', '拇指秀牌', '第一次沒中，第二次摸到要的牌。', () => { let s = cut(deal({ h: [WAIT], d: ['z7', 'z7', 'm9', 'p9', 'z6', 'm9', 'p9', 's1', 's8'], dora: ['z4'], avoid: ['s5', 's8'] }), null, true); for (let i = 0; i < 3; i++) s = cut(s); return { s }; }),
    rival: real('fl', '別家立直', '上家馬上宣告立直，配樂變快。', () => ({ s: deal({ h: [T, T, T, WAIT], d: ['z7'], dealer: 3 }), then: (s) => ({ seat: 3, t: 'discard', p: last(s), riichi: true }) })),
    multi: real('fl', '多人立直', '對家已立直，上家跟著立直，配樂最快；你也可以立直。', () => ({ s: cut(deal({ h: ['p345678s678m9923', T, WAIT, 'm345678p678s2234'], d: ['z7', 'z7', 'z7'], dealer: 2 }), null, true), then: (s) => ({ seat: 3, t: 'discard', p: last(s), riichi: true }) })),
    chi: real('fl', '吃', '按「吃」，有三種吃法。', () => offer({ h: ['m4578p159s19z1234'], d: ['m6'] })),
    pon: real('fl', '碰，再加槓', '按「碰」、打一張，下一輪摸到第四張白可以加槓。', () => offer({ h: ['m23499p456s7z5512'], d: ['z5', 'z7', 'z7', 'z7', 'z5'] })),
    kan: real('fl', '明槓', '按「槓」。打牌時才翻新的寶牌指示牌。', () => offer({ h: ['m23499p456s78z333'], d: ['z3'] })),
    ankan: real('fl', '暗槓', '按「槓」。馬上翻新的寶牌指示牌。', () => ({ s: deal({ h: ['m23499p456s78z333'], d: ['z3'] }) })),
    furiten: real('fl', '振聽', '你打過八索，下家打出五索也不能榮和。左下角紅色「振聽！」點了看說明。', () => { let s = deal({ h: [WAIT, T, T, T], d: ['s8', 's5'] }); s = cut(s); return { s, then: (x) => ({ seat: 1, t: 'discard', p: last(x) }) }; }),
    noyaku: real('fl', '湊齊但沒有役', '下家打出你缺的七萬，但沒有役，會跳出說明。', () => { let s = deal({ h: ['m12368p456s789z77'], dora: ['p1'], d: ['z6', 'm7'] }); s = cut(s); return { s, then: (x) => ({ seat: 1, t: 'discard', p: last(x) }) }; }),
    double: real('fl', '一炮雙響', '上家同時放銃給你和下家。' + RON, () => offer({ h: [WAIT, 'p234567m23488s67', T, T], d: ['s8'] })),
    lose: real('fl', '放銃', '你打出五索，下家榮和。', () => ({ s: deal({ h: ['m159p159s5z123456', WAIT, T, T], d: ['z7'] }), then: () => ({ seat: 0, t: 'discard', p: 's5' }) })),
    others: real('fl', '別家自摸', '下家自摸，三家一起付。', () => { let s = deal({ h: [T, WAIT, T, T], d: ['z7', 'z7', 'm9', 'p9', 'z7', 's8'] }); for (let i = 0; i < 5; i++) s = cut(s); return { s }; }),
    draw: real('fl', '流局', '最後一張打完，你有聽牌。', () => { const s = S.until(deal({ h: [WAIT, T, T, T], d: ['z7'] }), 0); return { s, then: (x) => ({ seat: x.turn, t: 'discard', p: last(x) }) }; })
  };
  /** 打到只剩最後一張：dealer 決定最後一張是誰摸（3 → 我、2 → 上家），那張是 win；其餘我等的牌都塞到摸不到的地方 */
  function ending(dealer, win) { const d = Array(70).fill(null); d[69] = win; let s = deal({ h: [WAIT], d, dealer, avoid: ['s5', 's8'] }); while (C.live(s) > 0) s = cut(s); return s; }
  /** 打到輪到我 */
  function my(s) { do s = cut(s); while (s.turn !== 0); return s; }
  /** 我選過，其他人還沒決定 */
  function passMe(s) { return C.optionsOf(s, 0) ? step(s, { seat: 0, t: 'pass' }) : s; }

  /* ───────── 擺出局面 ───────── */
  let again = null, timer = 0, tab = 'ym';
  function put(m) {
    again = m; clearTimeout(timer); const { s, then, intro } = m(); J.demo(s, null, intro); A.play('deal');
    if (then) { J.pause(); timer = setTimeout(() => { if (J.G && J.G.v === s.v) J.play(then(J.G)); }, 1200); }
  }

  /* ───────── 自己配牌 ───────── */
  const mk = { hand: [], win: '', how: 'ron', riichi: '0', dealer: '0', dora: '', put: 'hand' };
  const order = (l) => l.slice().sort((a, b) => 'mpsz'.indexOf(a[0]) - 'mpsz'.indexOf(b[0]) || (+a[1] || 5) - (+b[1] || 5));
  const used = (p) => mk.hand.concat(mk.win || [], mk.dora || []).filter((x) => (p[1] === '0' ? x === p : C.norm(x) === p)).length;
  const full = (p) => used(p[1] === '0' ? p : C.norm(p)) >= (p[1] === '0' ? 1 : 4) || (p[1] === '0' && used(C.norm(p)) >= 4);
  const chosen = () => ({ hand: mk.hand, win: mk.win, how: mk.how, riichi: +mk.riichi, dealer: mk.dealer === '1' ? 0 : 3, dora: mk.dora });
  /** 用真的規則先試算：{ok, text} */
  function preview() {
    if (mk.hand.length < 13) return { text: `再選 ${13 - mk.hand.length} 張手牌` };
    const k = C.shanten(mk.hand.join('')), w = C.waits(mk.hand.join(''));
    if (k > 0) return { text: `這 13 張是${'零一二三四五六'[k]}向聽，還沒聽牌；可以直接「照平常打」。` };
    if (!mk.win) return { text: `聽 ${w.map(J.name).join('、')}。再選一張和牌張。` };
    if (!w.includes(C.norm(mk.win))) return { text: `這副牌聽 ${w.map(J.name).join('、')}，${J.name(mk.win)}不能和。` };
    try {
      const s = custom(chosen()), o = C.optionsOf(s, 0); if (!o || !(mk.how === 'ron' ? o.ron : o.tsumo)) return { text: '牌型湊齊了，但沒有役，不能和。可以改成立直或自摸。' };
      let e = step(s, { seat: 0, t: mk.how }); e = passAll(e); const x = e.result.winners.find((q) => q.seat === 0);
      return { ok: 1, text: `${x.yaku.map((y) => y.name + (y.han ? ` ${y.han} 番` : '')).join('、')}　<b>${x.yakuman ? x.limit : `${x.fu} 符 ${x.han} 番${x.limit ? '・' + x.limit : ''}`}，${x.points.toLocaleString('en-US')} 點</b>` };
    } catch (_) { return { text: '這樣排牌不夠用，請換一張寶牌指示牌或和牌張。' }; }
  }
  const pick = (p, d, cls = '') => `<button type="button" class="tb ${cls}" data-do="demo:${d}">${J.tile(p)}</button>`;
  const seg = (k, items) => `<div class="seg">${items.map(([v, n]) => `<button type="button" data-do="demo:mk:set:${k}:${v}" aria-pressed="${mk[k] === v}">${n}</button>`).join('')}</div>`;
  const palette = (d, off = () => false) => ['m', 'p', 's', 'z'].map((x) => `<div class="pal">${(x === 'z' ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5, 0, 6, 7, 8, 9]).map((n) => pick(x + n, d + x + n, off(x + n) ? 'off' : '')).join('')}</div>`).join('');
  function maker() {
    const r = preview(), slot = (p, d, name) => `<div class="slot"><small>${name}</small>${p ? pick(p, d) : '<span class="tb none"></span>'}</div>`;
    return `<p>點下面的牌加進去，點上面選好的牌拿掉。先 13 張手牌，第 14 張是和牌張。</p>
      <div class="mk"><div class="g">${order(mk.hand).map((p) => pick(p, 'mk:del:' + p)).join('')}${'<span class="tb none"></span>'.repeat(13 - mk.hand.length)}</div>${slot(mk.win, 'mk:win:', '和牌張')}${slot(mk.dora, 'mk:dora:', '寶牌指示')}</div>
      <p class="say">${r.text}</p>${palette('mk:add:', full)}
      ${seg('put', [['hand', '選手牌與和牌張'], ['dora', '選寶牌指示牌']])}${seg('how', [['ron', '榮和'], ['tsumo', '自摸']])}${seg('riichi', [['0', '沒立直'], ['1', '立直'], ['2', '立直一發']])}${seg('dealer', [['0', '閒家'], ['1', '莊家']])}
      <h3>從範例開始改</h3><div class="dm">${Object.entries(SCENES).filter(([, x]) => x.hand).map(([k, x]) => btn('mk:from:' + k, x.name)).join('')}</div>
      <div class="row stick"><button type="button" data-do="demo:mk:clear">清空</button><button type="button" data-do="demo:mk:free" ${mk.hand.length === 13 ? '' : 'disabled'}>照平常打</button><button type="button" class="pri" data-do="demo:mk:go" ${r.ok ? '' : 'disabled'}>直接和牌</button></div>`;
  }
  function make(a) {
    const [k, x, y] = a.split(':');
    if (k === 'add') { if (full(x)) return; if (mk.put === 'dora') { mk.dora = x; mk.put = 'hand'; } else if (mk.hand.length < 13) mk.hand.push(x); else mk.win = x; }
    else if (k === 'del') mk.hand.splice(mk.hand.indexOf(x), 1); else if (k === 'win') mk.win = ''; else if (k === 'dora') mk.dora = ''; else if (k === 'set') mk[x] = y;
    else if (k === 'clear') Object.assign(mk, { hand: [], win: '', dora: '' });
    else if (k === 'from') { const q = SCENES[x]; Object.assign(mk, { hand: tilesOf(q.hand), win: q.win, dora: q.o.dora || '', how: q.o.how || 'ron', riichi: String(Math.min(2, q.o.riichi || 0)), dealer: q.o.dealer === 0 ? '1' : '0', put: 'hand' }); open(); document.querySelector('#modal .sheet').scrollTop = 0; return; }
    else if (k === 'go') return put(() => ({ s: custom(chosen()) }));
    else if (k === 'free') { const o = chosen(); return put(() => { const aka = { m: 1, p: 1, s: 1 }; return { s: deal({ h: [o.hand.join('')], dealer: o.dealer, aka, dora: o.dora ? [o.dora] : [], rnd: Math.random }) }; }); }
    open();
  }

  /* ───────── 對局中的測試工具（在「選單」裡） ───────── */
  /** 我下一張會摸到牌山的哪個位置（中間沒人鳴牌的話） */
  function nextAt(g) { return g.pos + (g.phase === 'call' ? (0 - g.last.seat - 1 + 8) % 4 : ((4 - g.turn) % 4 || 4) - 1); }
  function setNext(p) {
    const g = J.G, i = nextAt(g), ok = (j) => j < 126 || j >= 126 + g.doraN, j = g.wall.findIndex((q, n) => n >= g.pos && n < g.end && q === p), k = j >= 0 ? j : g.wall.findIndex((q, n) => n >= g.end && ok(n) && q === p);
    if (i >= g.end) return J.toast('剩下的牌輪不到你摸了。'); if (k < 0) return J.toast(`${J.name(p)}已經不在牌山裡。`, 2600);
    [g.wall[i], g.wall[k]] = [g.wall[k], g.wall[i]]; document.querySelector('#modal').hidden = true; J.toast(`你下一張會摸到${J.name(p)}（中間沒人鳴牌的話）。`, 2600);
  }
  const leftInWall = (g, p) => g.wall.some((q, n) => n >= g.pos && (n < 126 || n >= 126 + g.doraN) && q === p);
  const tools = () => `<h3>測試工具</h3><div class="dm wide">${btn('t:next', '指定我的下一張')}${btn('t:see', '看三家手牌')}${btn('t:again', '這一局重來')}${btn('', '回測試清單')}</div>`;
  function tool(k) {
    const g = J.G;
    if (k === 'again') return again ? put(again) : open();
    if (k === 'next') return J.modal(`<h2>我的下一張</h2><p>點一張，輪到你時就會摸到它。變暗的已經不在牌山裡。</p>${palette('t:', (p) => !leftInWall(g, p))}<div class="row stick"><button type="button" class="pri" data-do="close">算了</button></div>`);
    if (k === 'see') return J.modal(`<h2>三家手牌</h2>${[1, 2, 3].map((i) => `<h3>${['', '下家', '對家', '上家'][i]}${g.waits[i].length ? `（聽 ${g.waits[i].map(J.name).join('、')}）` : ''}</h3><div class="wh"><span class="g">${J.mini(g.hands[i].split(',')[0].replace(/[*_]/g, '').match(/[mpsz]\d+/g).flatMap((x) => [...x.slice(1)].map((n) => x[0] + n)))}</span></div>`).join('')}<div class="row"><button type="button" class="pri" data-do="close">繼續打牌</button></div>`);
    setNext(k);
  }

  /* ───────── 清單 ───────── */
  const SOUNDS = [['draw', '摸牌', { me: 1 }], ['discard', '丟牌', { me: 1 }], ['chi', '吃'], ['pon', '碰'], ['kan', '槓'], ['dora', '翻寶牌'], ['riichi', '立直', { me: 1 }], ['rub', '搓牌'], ['glint', '秀出好牌'], ['turn', '輪到你決定'], ['ron', '榮和', { me: 1 }], ['tsumo', '自摸', { me: 1 }], ['stamp', '列番名'], ['stamp', '列合計', { big: 1 }], ['yakuman', '役滿', { lens: [4] }], ['yakuman', '二倍役滿', { lens: [3, 3] }], ['ryukyoku', '流局'], ['win', '第一名'], ['deal', '發牌'], ['error', '不能這樣打']];
  /* 真人播報逐句試聽。役滿排最前面，編號就是錄音切開的順序；NOTE、INTRO 是補充說明 */
  const VRANK = ['役滿', '役滿開頭', '笑聲'], VGROUPS = [...VRANK.map((g) => VO.GROUPS.find((x) => x[0] === g)), ['開場', { start: '開場音效' }], ...VO.GROUPS.filter((x) => !VRANK.includes(x[0]))];
  const NOTE = { 'yakuman-renhou': '遊戲沒有這個役' }, INTRO = { 役滿開頭: '任何役滿都有一半機率，在喊役名之前先說這句，一次演出最多一次。想一定聽到，按「一定出現」，進牌局後按「榮和」。', 笑聲: '役滿喊完役名後接一段：一倍隨機播，雙倍以上固定播笑聲 1。', 開場: '開新的一場時播：太鼓一擊、拍子木兩敲。這一段是程式合成的，音量跟著播報。' };
  const readingOf = Object.fromEntries(Object.entries(VO.YAKU).map(([, [k, r]]) => [k, r]));
  const btn = (d, n, sub = '') => `<button type="button" data-do="demo:${d}">${n}${sub ? `<small>${sub}</small>` : ''}</button>`;
  const list = (g) => `<div class="dm wide">${Object.entries(SCENES).filter(([, x]) => x.g === g).map(([k, x]) => btn('go:' + k, x.name, x.tip)).join('')}</div>`;
  const TABS = {
    ym: ['役滿', () => list('ym')], yk: ['番種', () => list('yk')], fl: ['流程', () => list('fl')], mk: ['配牌', maker],
    vo: ['播報', () => `<p>鳩特老師親錄，共 ${VO.ALL.length} 段，點一段播一段。小字是檔名。</p>
      ${VGROUPS.map(([g, list], n) => { const ks = Object.keys(list); return `<h3>${g}（${ks.length} ${INTRO[g] ? '段' : '句'}）</h3>${INTRO[g] ? `<p>${INTRO[g]}</p>` : ''}${n ? '' : `<p>請核對喊的和按鈕寫的是不是同一個役。</p><div class="row lead"><button type="button" class="pri" data-do="demo:vo:all">16 句從頭連播</button><button type="button" data-do="demo:vo:stop">停止</button></div>`}<div class="dm wide vo">${ks.map((k, i) => `<button type="button" data-do="demo:vo:${k}" data-vo="${k}">${n ? '' : i + 1 + '. '}${list[k]}${n ? '' : `<small>${readingOf[k] || 'レンホー'}</small>`}<small>${k === 'start' ? '程式合成' : k}</small>${NOTE[k] ? `<small>${NOTE[k]}</small>` : ''}</button>`).join('')}${g === '役滿開頭' ? btn('in:daisangen', '一定出現：大三元', '真的牌局演出') + btn('in:tanki', '一定出現：四暗刻單騎', '雙倍，修剪版') : ''}</div>`; }).join('')}`],
    snd: ['聲音', () => `<p>iPhone 請先關掉側邊的靜音鍵。</p>
      ${Object.values(window.RiichiAudio.SONGS).map((x) => `<h3>配樂：${x.name}〈${x.title}〉</h3><div class="dm wide">${x.moods.map((m, i) => btn(`mood:${x.id}:${i}`, m.name, m.bpm + ' 拍')).join('')}</div>`).join('')}<div class="dm" style="margin-top:7px">${btn('mood:x', '停止配樂')}</div>
      <h3>音效</h3><div class="dm">${SOUNDS.map((x, i) => btn('snd:' + i, x[1])).join('')}</div>`]
  };
  function open(t = tab) {
    const same = document.querySelector('#modal .sheet.lab2') && t === tab ? document.querySelector('#modal .sheet').scrollTop : 0; tab = t; clearTimeout(timer); if (J.G) J.home();
    const e = J.modal(`<h2>測試模式</h2>${tab === 'mk' ? '' : '<p>每個按鈕都是真的牌局，牌先排好，按一兩下就看得到結果，不會動到存檔。對局中按「選單」可以指定下一張牌。</p>'}
      <div class="seg tabs">${Object.entries(TABS).map(([k, x]) => `<button type="button" data-do="demo:tab:${k}" aria-pressed="${k === tab}">${x[0]}</button>`).join('')}</div>${TABS[tab][1]()}${tab === 'mk' ? '' : '<div class="row stick"><button type="button" data-do="home">回開始畫面</button></div>'}`, true);
    e.classList.add('lab2'); e.scrollTop = same;
  }
  /** 試聽一句或 16 句連播；正在播的按鈕會亮起來。這裡不能安靜跳過，沒播出來要說原因 */
  function listen(k) {
    const V = J.voice, mark = (x) => document.querySelectorAll('[data-vo]').forEach((e) => { e.classList.toggle('now', e.dataset.vo === x); if (x && e.dataset.vo === x) e.scrollIntoView({ block: 'nearest' }); });
    const one = (x, next) => { mark(x); if (!V.play(x, { done: () => { mark(''); if (next) next(); } })) { mark(''); V.stop(); J.toast(V.on ? '這一句還沒載入好，等一下再點。' : '播報是關著的：請到開始畫面打開聲音，或在對局的選單調播報音量。'); } };
    clearTimeout(timer); V.stop(); mark(''); if (k === 'stop') return; if (k !== 'all') return one(k);
    const list = Object.keys(VGROUPS[0][1]); let i = 0; const step = () => { if (i < list.length && document.querySelector('[data-vo]')) one(list[i++], () => { timer = setTimeout(step, 500); }); }; step();
  }
  function act(d) {
    const [k, x, y] = d.split(':');
    if (k === 'go') return put(SCENES[x].make);
    if (k === 'in') return put(() => ({ ...SCENES[x].make(), intro: true }));
    if (k === 'tab') return open(x);
    if (k === 'mk') return make(d.slice(3));
    if (k === 't') return tool(x);
    if (k === 'mood') { if (x === 'x') { A.music(false); return A.song(J.pref.song); } A.duck(1); A.song(x); A.mood(+y); return A.music(true); }
    if (k === 'snd') { A.hush(); return A.play(SOUNDS[+x][0], SOUNDS[+x][2]); }
    if (k === 'vo') return listen(x);
    open();
  }
  window.RiichiDemo = { act, open, tools, custom, SCENES };
})();
