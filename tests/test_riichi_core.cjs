/* 日式麻將規則引擎測試（CI 會跑）。環境變數 RIICHI_HANDS 可調整自動對局的局數，預設 400。 */
const assert = require('node:assert/strict');
const C = require('../games/riichi_core.js');
const M = require('../games/riichi_majiang.js');
const { replay, load, tilesOf } = require('./riichi_replay.cjs');
const { run, checkView } = require('./riichi_sim.cjs');
let tests = 0;
function test(name, fn) { const t = Date.now(); fn(); tests++; console.log(`ok ${name}（${Date.now() - t} ms）`); }
const ids = (r) => r.yaku.map((y) => y.id);
const sc = (hand, o = {}) => C.score({ hand, seatWind: 1, roundWind: 0, ...o });

/* ═════════ 一、題庫 ═════════ */
test('和牌算點題庫 10,000 題（majiang-core 附的答案）', () => {
  const rules = C.makeRules({ doubleYakuman: true }), list = load('majiang_hule');
  assert.equal(list.length, 10000);
  /* 同時用規劃文件的公式獨立重算每一題的基本點 */
  const up = (x) => Math.ceil(x / 100) * 100, cells = new Set();
  for (const { in: i, out: o } of list) {
    const h = i.param.hupai, me = i.param.menfeng, { changbang, lizhibang } = i.param.jicun;
    const r = C.score({ hand: i.shoupai, ron: i.rongpai, roundWind: i.param.zhuangfeng, seatWind: me, riichi: h.lizhi, ippatsu: h.yifa, chankan: h.qianggang, rinshan: h.lingshang, last: !!h.haidi, first: !!h.tianhu, dora: i.param.baopai, ura: i.param.fubaopai || [], honba: changbang, sticks: lizhibang, rules });
    assert.equal(r.points, o.defen); assert.deepEqual(r.pay, o.fenpei); assert.equal(r.fu, o.fu || 0); assert.equal(r.han, o.fanshu || 0);
    assert.deepEqual(r.yaku.map((y) => [y.name, y.han || y.yakuman]), o.hupai.map((y) => [C.YAKU[y.name][1], y.fanshu.length || y.fanshu]));
    if (r.yakuman) continue;
    const base = r.han >= 13 ? 8000 : r.han >= 11 ? 6000 : r.han >= 8 ? 4000 : r.han >= 6 ? 3000 : Math.min(2000, r.fu * 2 ** (r.han + 2));
    const want = i.rongpai ? up(base * (me ? 4 : 6)) : me ? up(base * 2) + 2 * up(base) : 3 * up(base * 2);
    assert.equal(r.points, want); cells.add([r.han, r.fu, !!me, !!i.rongpai].join());
    assert.equal(r.fuDetail.fu, r.fu); assert.equal(r.fuDetail.items.reduce((t, x) => t + x.fu, 0), r.fuDetail.raw);
  }
  assert.ok(cells.size > 100);
});
test('向聽數題庫 40,000 題（一般形、國士、七對子）', () => {
  let n = 0;
  for (const k of [1, 2, 3, 4]) for (const { q, x } of load('majiang_xiangting_' + k)) {
    const s = new M.Shoupai(q); n++;
    assert.deepEqual([M.Util.xiangting_yiban(s), M.Util.xiangting_guoshi(s), M.Util.xiangting_qidui(s)], x);
  }
  assert.equal(n, 40000);
});
test('與獨立函式庫（Python mahjong）比對過的抽樣題庫，每種役至少 25 題', () => {
  const list = load('crosscheck'), seen = {};
  for (const { o, r } of list) {
    const x = C.score(o);
    assert.deepEqual({ han: x.han, fu: x.fu, yakuman: x.yakuman, points: x.points, pay: x.pay, yaku: x.yaku.map((y) => [y.id, y.han || y.yakuman]) }, r, JSON.stringify(o));
    for (const y of ids(x)) seen[y] = (seen[y] || 0) + 1;
  }
  const all = [...new Set(Object.values(C.YAKU).map((y) => y[0]))];
  for (const y of all) assert.ok(seen[y] >= 25, y + ' ' + seen[y]);
});
test('重播 37 場、374 局對局紀錄：358 局結果與 315 次下一局狀態一致', () => {
  const r = replay();
  assert.deepEqual(r.errors, []); assert.equal(r.hands, 374); assert.equal(r.compared, 358); assert.equal(r.next, 315);
});

/* ═════════ 二、題庫沒有的 12 種役，每種 3 題（含反例） ═════════ */
const yes = (name, hand, o, id, points) => { const r = sc(hand, o); assert.ok(r, name); assert.ok(ids(r).includes(id), name + ' ' + ids(r)); assert.equal(r.points, points, name); return r; };
const no = (name, hand, o, id) => { const r = sc(hand, o); assert.ok(r, name); assert.ok(!ids(r).includes(id), name + ' ' + ids(r)); return r; };
test('三槓子', () => {
  assert.equal(yes('三明槓', 'p234s5,m2222+,s8888=,z1111-', { ron: 's5-' }, 'sankantsu', 7700).fu, 60);
  yes('三暗槓自摸', 'p23s55p4,m2222,s8888,p9999', {}, 'sankantsu', 8000);
  no('只有兩槓', 'p234s5,m2222+,s8888=,z111-', { ron: 's5-' }, 'sankantsu');
});
test('搶槓', () => {
  yes('平和斷么加搶槓', 'm234567p234s6788', { ron: 's5+', chankan: true }, 'chankan', 3900);
  assert.deepEqual(ids(yes('只有搶槓一個役', 'm12368p456s789z22', { ron: 'm7=', chankan: true, seatWind: 2 }, 'chankan', 1300)), ['chankan']);
  assert.equal(sc('m12368p456s789z22', { ron: 'm7=', seatWind: 2 }).points, 0, '同一手牌不是搶槓就沒有役');
});
test('大三元', () => {
  yes('三副露', 'm234p1,z555+,z666=,z777-', { ron: 'p1+' }, 'daisangen', 32000);
  yes('莊家門清', 'm22p23z555666777', { ron: 'p4+', seatWind: 0 }, 'daisangen', 48000);
  const r = no('小三元不算', 'm23p123z55,z666=,z777-', { ron: 'm4-' }, 'daisangen'); assert.ok(ids(r).includes('shousangen')); assert.equal(r.points, 7700);
});
test('字一色', () => {
  yes('刻子形', 'z1112223335566', { ron: 'z5+' }, 'tsuuiisou', 32000);
  yes('七對子形', 'z1122334455667', { ron: 'z7+' }, 'tsuuiisou', 32000);
  no('混了萬子', 'm22z11122233355', { ron: 'z5+' }, 'tsuuiisou');
});
test('綠一色', () => {
  yes('門清', 's22334466888z66', { ron: 'z6+' }, 'ryuuiisou', 32000);
  yes('鳴牌', 's2344z666,s888+,s666=', { ron: 's4-' }, 'ryuuiisou', 32000);
  no('含七索', 's2344z666,s888+,s777=', { ron: 's4-' }, 'ryuuiisou');
});
test('清老頭', () => {
  yes('鳴牌', 'm111p11s99,m999+,p999=', { ron: 's9+' }, 'chinroutou', 32000);
  yes('自摸時與四暗刻複合為兩倍', 'm111999p111s11999', {}, 'chinroutou', 64000);
  assert.ok(ids(no('含字牌是混老頭', 'm111p11z77,m999+,p999=', { ron: 'z7+' }, 'chinroutou')).includes('honroutou'));
});
test('小四喜', () => {
  yes('門清', 'm23z11122233344', { ron: 'm1+' }, 'shousuushii', 32000);
  yes('鳴牌', 'm23z44,z111+,z222=,z333-', { ron: 'm4-' }, 'shousuushii', 32000);
  no('雀頭不是風牌', 'm23p55,z111+,z222=,z333-', { ron: 'm4-' }, 'shousuushii');
});
test('大四喜', () => {
  yes('四副露', 'm5,z111+,z222=,z333-,z444+', { ron: 'm5-' }, 'daisuushii', 64000);
  yes('關掉雙倍役滿設定', 'm5,z111+,z222=,z333-,z444+', { ron: 'm5-', rules: C.makeRules({ doubleYakuman: false }) }, 'daisuushii', 32000);
  no('第四組風牌只是雀頭', 'm23z44,z111+,z222=,z333-', { ron: 'm4-' }, 'daisuushii');
});
test('九蓮寶燈', () => {
  yes('九面聽', 'm1112345678999', { ron: 'm5+' }, 'chuuren9', 64000);
  yes('一般形', 'm1112345678899', { ron: 'm9+' }, 'chuuren', 32000);
  assert.ok(ids(no('只是清一色', 'm1112223334567', { ron: 'm7+' }, 'chuuren')).includes('chinitsu'));
});
test('四槓子', () => {
  yes('含明槓', 'm5,m2222+,p3333=,s4444-,z1111', { ron: 'm5-' }, 'suukantsu', 32000);
  yes('四暗槓單騎自摸，與四暗刻複合', 'm55,m2222,p3333,s4444,z1111', {}, 'suukantsu', 96000);
  assert.ok(ids(no('三槓一碰', 'm5,m2222+,p3333=,s4444-,z111+', { ron: 'm5-' }, 'suukantsu')).includes('sankantsu'));
});

/* ═════════ 三、規則開關 ═════════ */
test('規則開關：食斷、連風牌、進位滿貫、累計役滿、雙倍役滿', () => {
  const tan = 'm234p34s88,m678-,p678-';
  assert.equal(sc(tan, { ron: 'p5-' }).points, 1000); assert.equal(sc(tan, { ron: 'p5-', rules: C.makeRules({ kuitan: false }) }).points, 0);
  const dw = 'm123p456s78z11,z777+';
  const fu = (o) => sc(dw, { ron: 's9-', seatWind: 0, ...o }).fuDetail.raw;
  assert.equal(fu({}), 28); assert.equal(fu({ rules: C.makeRules({ doubleWindFu2: true }) }), 26);
  const k = { ron: 's5+', riichi: 1, dora: ['z1'] };
  const four = sc('m234567p234s6788', k), up = sc('m234567p234s6788', { ...k, rules: C.makeRules({ kiriage: true }) });
  assert.equal(four.points, 3900); assert.equal(up.points, 3900);
  const kk = { ...k, dora: ['m1'] };
  assert.equal(sc('m234567p234s6788', kk).points, 7700); assert.equal(sc('m234567p234s6788', kk).limit, '');
  assert.equal(sc('m234567p234s6788', { ...kk, rules: C.makeRules({ kiriage: true }) }).points, 8000);
  const big = { ron: 'm4+', riichi: 1, ippatsu: true, dora: ['m1', 'm1', 'm1'], ura: ['m1'] };
  assert.equal(sc('m1122334456789', big).limit, '累計役滿'); assert.equal(sc('m1122334456789', big).points, 32000);
  assert.equal(sc('m1122334456789', { ...big, rules: C.makeRules({ kazoe: false }) }).points, 24000);
  assert.equal(sc('m1112223334445', { ron: 'm5+' }).points, 64000); assert.equal(sc('m1112223334445', { ron: 'm5+', rules: C.makeRules({ doubleYakuman: false }) }).points, 32000);
  assert.throws(() => C.makeRules({ players: 3 })); assert.throws(() => C.makeRules({ length: 'west' }));
});
test('雙倍役滿四種、複合相加到六倍、超過六倍只算六倍', () => {
  const at = (hand, o, ids2, n) => { const r = sc(hand, o); assert.deepEqual(ids(r).sort(), ids2.slice().sort(), hand); assert.equal(r.yakuman, n, hand); assert.equal(r.limit, ['', '役滿', '雙倍役滿', '三倍役滿', '四倍役滿', '五倍役滿', '六倍役滿'][n]); assert.equal(r.points, (o.seatWind === 0 ? 48000 : 32000) * n, hand); assert.equal(r.pay.reduce((t, x) => t + x, 0), 1000 * (o.sticks || 0)); return r; };
  /* 單獨一個就是雙倍；聽法不同（不是十三面、不是單騎、不是九面）仍是一倍 */
  at('m19p19s19z1234567', { ron: 'z1+' }, ['kokushi13'], 2); at('m19p19s19z1123456', { ron: 'z7+' }, ['kokushi'], 1);
  at('m222p555s888z1112', { ron: 'z2+' }, ['suuankou_tanki'], 2); at('m222p555s888z11222', {}, ['suuankou'], 1);
  at('m55z11122233344', { ron: 'z4+' }, ['daisuushii'], 2); at('m234z1112223334', { ron: 'z4+' }, ['shousuushii'], 1);
  at('m1112345678999', { ron: 'm5+' }, ['chuuren9'], 2); at('m1112345678899', { ron: 'm9+' }, ['chuuren'], 1);
  /* 複合：一倍＋一倍、雙倍＋一倍…… */
  at('z5556667771122', { ron: 'z2+' }, ['daisangen', 'tsuuiisou'], 2);
  at('z55566677711222', {}, ['daisangen', 'tsuuiisou', 'suuankou'], 3);
  at('z11122233344555', {}, ['suuankou', 'tsuuiisou', 'shousuushii'], 3);
  at('z1112223334455', { ron: 'z4+' }, ['daisuushii', 'tsuuiisou'], 3);
  at('z11122233344554', {}, ['daisuushii', 'tsuuiisou', 'suuankou'], 4);
  at('z1112223334445', { ron: 'z5+' }, ['daisuushii', 'tsuuiisou', 'suuankou_tanki'], 5);
  const four = ',z1111,z2222,z3333,z4444', six = ['daisuushii', 'tsuuiisou', 'suuankou_tanki', 'suukantsu'];
  assert.deepEqual(at('z5' + four, { ron: 'z5+' }, six, 6).pay, [0, 192000, -192000, 0]);
  assert.deepEqual(at('z55' + four, { seatWind: 0, honba: 2, sticks: 1 }, six, 6).pay, [289600, -96200, -96200, -96200]);
  at('z11122233344455', { seatWind: 0, first: true }, ['tenhou', 'daisuushii', 'tsuuiisou', 'suuankou_tanki'], 6);
  /* 上限：把上限調低，看多出來的是否剛好被切掉，本場與立直棒照付 */
  const cap = C.makeRules({ maxYakuman: 4 }), o = { rules: cap, honba: 2, sticks: 3 };
  let r = sc('z5' + four, { ...o, ron: 'z5+' }); assert.deepEqual([r.yakuman, r.limit, r.points, r.pay], [4, '四倍役滿', 128000, [0, 131600, -128600, 0]]);
  r = sc('z55' + four, o); assert.deepEqual([r.points, r.pay], [128000, [-64200, 131600, -32200, -32200]]); r = sc('z55' + four, { ...o, seatWind: 0 }); assert.deepEqual([r.points, r.pay], [192000, [195600, -64200, -64200, -64200]]);
  assert.equal(C.RULES.maxYakuman, 6);
});
test('符的明細：七對子 25、平和自摸 20、鳴牌平和形 30、嵌張邊張單騎', () => {
  assert.equal(sc('m1133p5577s9z1122', { ron: 's9+' }).fu, 25);
  assert.equal(sc('m234567p234s67885', {}).fu, 20);
  const names = (h, o) => sc(h, o).fuDetail.items.map((x) => x.name);
  assert.ok(names('m234p34s88,m678-,p678-', { ron: 'p5-' }).includes('鳴牌平和形'));
  assert.ok(names('m13456p456s78988', { ron: 'm2+', riichi: 1 }).includes('嵌張聽'));
  assert.ok(names('m12456p456s78988', { ron: 'm3+', riichi: 1 }).includes('邊張聽'));
  assert.ok(names('m123456p456s7898', { ron: 's8+', riichi: 1 }).includes('單騎聽'));
  /* 雙碰榮和完成的是明刻，自摸才是暗刻 */
  assert.ok(names('m234567p22s888z77', { ron: 'z7+' }).includes('么九明刻')); assert.ok(names('m234567p22s888z777', {}).includes('么九暗刻'));
});

/* ═════════ 四、牌局流程 ═════════ */
const J = 'm159p159s1z123456';                       /* 湊不出任何鳴牌與聽牌的雜牌 */
const W = 'm234567p23488s67';                        /* 聽五索、八索（平和、斷么九） */
/** 指定四家配牌、摸牌順序、嶺上牌與寶牌指示，建立一局；座位 0 是莊家 */
function deal({ h, d = [], rin = [], dora = ['s2'], ura = [], rules = {}, at }) {
  const r = { aka: { m: 0, p: 0, s: 0 }, ...rules }, left = C.fullTiles(r.aka), w = Array(136).fill(null);
  const put = (i, p) => { const k = left.indexOf(p); assert.ok(k >= 0, '測試牌局的牌超過四張：' + p); left.splice(k, 1); w[i] = p; };
  const hs = h.map(tilesOf); hs.forEach((x) => assert.equal(x.length, 13));
  let pos = 0; for (const k of [4, 4, 4, 1]) for (let i = 0; i < 4; i++) for (let j = 0; j < k; j++) put(pos++, hs[i].shift());
  d.forEach((p, i) => put(52 + i, p)); rin.forEach((p, i) => put(122 + i, p)); dora.forEach((p, i) => put(126 + i, p)); ura.forEach((p, i) => put(131 + i, p));
  for (let i = 0; i < 136; i++) if (!w[i]) w[i] = left.pop();
  return C.newGame({ rules: r, walls: [w], at });
}
const doit = (s, a) => { const r = C.apply(s, a); assert.ok(r.ok, r.code + ' ' + JSON.stringify(a)); return r.s; };
const bad = (s, a, code) => assert.equal(C.apply(s, a).code, code);
const cut = (s, p) => doit(s, { seat: s.turn, t: 'discard', p: p || C.optionsOf(s, s.turn).discard.at(-1) });
const cuts = (s, n) => { for (let i = 0; i < n; i++) { assert.equal(s.phase, 'act'); s = cut(s); } return s; };
const opt = (s, seat) => C.optionsOf(s, seat);

test('振聽一：打過的牌（正例可榮和、反例不可），振聽仍可自摸', () => {
  let s = cuts(deal({ h: [J, W, J, J], d: ['z7', 'z7', 's8'] }), 3);
  assert.equal(opt(s, 1).ron, true);
  s = cuts(deal({ h: [J, W, J, J], d: ['z7', 's5', 's8', 'z7', 'z7', 's8'] }), 3);
  assert.equal(opt(s, 1), null); assert.equal(s.phase, 'act'); assert.equal(C.viewOf(s, 1).furiten, true);
  s = cuts(s, 2); assert.equal(s.turn, 1); assert.equal(opt(s, 1).tsumo, true);
});
test('振聽一：被別家鳴走的捨牌也算', () => {
  let s = cuts(deal({ h: [J, W, 'm159p159s1155z123', J], d: ['z7', 's5', 's8'] }), 2);
  s = doit(s, { seat: 2, t: 'pon', m: 's555-' }); s = cut(s, 'm1'); s = cut(s);
  assert.ok(C.isFuriten(s, 1));
});
test('振聽二：同巡放過，自己打牌後解除', () => {
  let s = cuts(deal({ h: [J, W, J, J], d: ['z7', 'z7', 's8', 's5', 'z7', 'z7', 's5'] }), 3);
  s = doit(s, { seat: 1, t: 'pass' });
  s = cut(s); assert.equal(s.phase, 'act', '同巡的五索不能榮和'); assert.ok(C.isFuriten(s, 1));
  s = cuts(s, 2); assert.equal(C.isFuriten(s, 1), false);
  s = cut(s); assert.equal(opt(s, 1).ron, true, '下一巡恢復');
});
test('振聽二：沒有役而不能榮和，也算同巡放過', () => {
  const s = cuts(deal({ h: [J, 'm12368p456s789z77', J, J], dora: ['p1'], d: ['z6', 'z5', 'm7'] }), 3);
  assert.equal(s.phase, 'act'); assert.equal(C.isFuriten(s, 1), true);
});
test('振聽三：立直後放過，到這局結束都不能榮和', () => {
  let s = cut(deal({ h: [J, W, J, J], d: ['z7', 'z7', 's8', 'p6', 'p6', 'p7', 's5'] }));
  s = doit(s, { seat: 1, t: 'discard', p: 'z7_', riichi: true }); s = cut(s); s = doit(s, { seat: 1, t: 'pass' });
  s = cuts(s, 4); assert.equal(s.phase, 'act'); assert.equal(C.viewOf(s, 1).furiten, true);
});
test('食替：吃、碰後不能打出同一張或另一端', () => {
  const h = [J, 'm45678p159s19z123', J, J], d = ['m3', 'z7'];
  let s = cut(deal({ h, d })); s = doit(s, { seat: 1, t: 'chi', m: 'm3-45' });
  assert.ok(!opt(s, 1).discard.includes('m6')); assert.ok(opt(s, 1).discard.includes('m7')); bad(s, { seat: 1, t: 'discard', p: 'm6' }, 'CANNOT_DISCARD');
  s = cut(deal({ h, d, rules: { kuikae: true } })); s = doit(s, { seat: 1, t: 'chi', m: 'm3-45' }); assert.ok(opt(s, 1).discard.includes('m6'));
  s = cut(deal({ h: [J, J, 'm333p159s19z12345', J], d: ['m3'] })); s = doit(s, { seat: 2, t: 'pon', m: 'm333=' });
  assert.ok(!opt(s, 2).discard.includes('m3')); assert.deepEqual(opt(s, 2).riichi, []); assert.equal(opt(s, 2).tsumo, false);
});
test('吃只限上家；碰優先於吃；榮和優先於碰；不必等搶不過的人', () => {
  const h = [J, 'm45678p159s19z123', 'm333p159s19z12345', 'm12p456789s22233'], d = ['m3'];
  let s = cut(deal({ h, d }));
  assert.equal(opt(s, 1).chi.length, 1); assert.equal(opt(s, 2).chi.length, 0); assert.equal(opt(s, 3), null, '沒有役不能榮和');
  let t = doit(s, { seat: 1, t: 'chi', m: 'm3-45' }); assert.equal(t.phase, 'call', '還要等能碰的人');
  assert.equal(opt(t, 1), null); bad(t, { seat: 1, t: 'pass' }, 'ANSWERED');
  assert.equal(doit(t, { seat: 2, t: 'pon', m: 'm333=' }).turn, 2); assert.equal(doit(t, { seat: 2, t: 'pass' }).turn, 1);
  t = doit(s, { seat: 2, t: 'pon', m: 'm333=' }); assert.equal(t.phase, 'act', '碰了就不等吃'); assert.equal(t.turn, 2);
  s = cut(deal({ h: [J, J, 's88m159p159z12345', W], d: ['s8'] })); s = doit(s, { seat: 2, t: 'pon', m: 's888=' }); assert.equal(s.phase, 'call');
  s = doit(s, { seat: 3, t: 'ron' }); assert.equal(s.result.winners[0].seat, 3);
});
test('立直：條件（門清、1,000 點、牌山剩 4 張）與立直棒', () => {
  const g = (o) => cut(deal({ h: [J, W, J, J], d: ['z7', 'z7'], ...o }));
  let s = g({}); assert.ok(opt(s, 1).riichi.includes('z7_')); assert.ok(!opt(s, 1).riichi.includes('m2'));
  bad(s, { seat: 1, t: 'discard', p: 'm2', riichi: true }, 'CANNOT_RIICHI');
  assert.deepEqual(opt(g({ at: { scores: [49100, 900, 25000, 25000] } }), 1).riichi, []);
  assert.ok(opt(g({ at: { scores: [49000, 1000, 25000, 25000] } }), 1).riichi.length);
  const late = (left) => { const x = deal({ h: [J, W, J, J], d: ['z7', 'z7'] }); x.pos = x.end - left - 1; x.wall[x.pos] = 'z7'; return cut(x); };
  assert.ok(opt(late(4), 1).riichi.length); assert.deepEqual(opt(late(3), 1).riichi, []);
  s = doit(s, { seat: 1, t: 'discard', p: 'z7_', riichi: true });
  assert.equal(s.scores[1], 24000); assert.equal(s.sticks, 1); assert.equal(s.riichi[1], 2, '第一巡立直是雙立直');
  s = cuts(s, 3); assert.equal(s.turn, 1); assert.equal(opt(s, 1).discard.length, 1, '立直後只能打剛摸的牌');
  s = cut(deal({ h: [J, 'm22567p234s6788z1', J, J], d: ['m2', 'z7'] }));
  s = doit(s, { seat: 1, t: 'pon', m: 'm222-' }); s = cut(s, 'z1'); s = cuts(s, 3); assert.deepEqual(opt(s, 1).riichi, [], '鳴牌後不能立直');
});
test('立直宣言牌被榮和：不放立直棒', () => {
  let s = cut(deal({ h: [J, W, 'm234567p567s6799', J], d: ['z7', 's8'] }));
  s = doit(s, { seat: 1, t: 'discard', p: 's8_', riichi: true }); assert.equal(s.scores[1], 25000);
  const won = doit(s, { seat: 2, t: 'ron' }); assert.equal(won.scores[1], 25000 - won.result.winners[0].points); assert.equal(won.sticks, 0);
  assert.equal(doit(s, { seat: 2, t: 'pass' }).scores[1], 24000);
});
test('一發：一巡內有效，被鳴牌就消失', () => {
  const start = (h2, d) => { let s = cuts(deal({ h: [J, W, h2, J], d }), 1); return doit(s, { seat: 1, t: 'discard', p: 'z7_', riichi: true }); };
  let s = cuts(start(J, ['z7', 'z7', 'z7', 'p6', 'p7', 's8']), 3); s = doit(s, { seat: 1, t: 'tsumo' }); assert.ok(ids(s.result.winners[0]).includes('ippatsu'));
  s = cuts(start('m159p15669s1z1234', ['z7', 'z7', 'z7', 'p6', 's2', 's3', 's9']), 2); s = doit(s, { seat: 2, t: 'pon', m: 'p666+' }); s = cut(s, 'm1');
  while (s.turn !== 1) s = cut(s);
  assert.equal(s.ippatsu[1], 0); assert.equal(s.riichi[1], 2);
});
test('立直後暗槓：不改變聽牌才可以', () => {
  const g = (h, p) => { let s = cut(deal({ h: [J, h, J, J], d: ['z7', 'z7', 'z7', 'z6', 'z5', p] })); s = doit(s, { seat: 1, t: 'discard', p: 'z7_', riichi: true }); return cuts(s, 3); };
  assert.deepEqual(opt(g('m222p234567s6788', 'm2'), 1).kan, ['m2222']);
  const s = g('m22234p234567s88', 'm2'); assert.equal(opt(s, 1).tsumo, true); assert.deepEqual(opt(s, 1).kan, []);
});
test('搶槓：加槓可搶（一發仍有效），放過就振聽；暗槓不可搶', () => {
  /* 座位 2 碰八索後摸到第四張；座位 1 聽五、八索並已立直 */
  let s = deal({ h: [J, 'm234567p234s6799', 's88m159p159z12345', J], d: ['s8', 'z7', 'z7', 'z6', 's8'] });
  s = cut(s); s = doit(s, { seat: 1, t: 'pass' }); s = doit(s, { seat: 2, t: 'pon', m: 's888=' }); s = cut(s, 'm1');
  s = cut(s);                                              /* 座位 3 */
  s = cut(s);                                              /* 座位 0 */
  assert.equal(s.turn, 1); s = doit(s, { seat: 1, t: 'discard', p: opt(s, 1).riichi.at(-1), riichi: true });
  assert.equal(s.turn, 2); assert.deepEqual(opt(s, 2).kan, ['s888=8']);
  const kan = doit(s, { seat: 2, t: 'kan', m: 's888=8' });
  assert.equal(kan.phase, 'call'); assert.deepEqual(Object.keys(kan.pend.opt), ['1']); assert.equal(kan.doraN, 1);
  const won = doit(kan, { seat: 1, t: 'ron' }), y = ids(won.result.winners[0]);
  assert.ok(y.includes('chankan') && y.includes('ippatsu')); assert.equal(won.result.loser, 2);
  const miss = doit(kan, { seat: 1, t: 'pass' });
  assert.equal(miss.turn, 2); assert.equal(miss.ippatsu[1], 0); assert.equal(miss.riichiFuriten[1], 1); assert.equal(miss.rinshan, 1);
  /* 暗槓：聽那張牌的人也不能榮和 */
  s = deal({ h: ['s888m159p159z1234', 'm234567p234s6799', J, J], d: ['s8'] }); s = doit(s, { seat: 0, t: 'kan', m: 's8888' });
  assert.equal(s.phase, 'act'); assert.equal(s.turn, 0);
});
test('槓寶牌：暗槓立刻翻，明槓等打牌才翻；嶺上開花', () => {
  let s = deal({ h: ['s888m159p159z1234', J, J, J], d: ['s8'], rin: ['z7'], dora: ['s2', 's3'] });
  s = doit(s, { seat: 0, t: 'kan', m: 's8888' }); assert.equal(s.doraN, 2); assert.equal(C.live(s), 68);
  s = cut(deal({ h: [J, 'm888s159p159z1234', J, J], d: ['m8', 'z6'], rin: ['z7'] }));
  s = doit(s, { seat: 1, t: 'kan', m: 'm8888-' }); assert.equal(s.doraN, 1); assert.equal(s.turn, 1); s = cut(s); assert.equal(s.doraN, 2);
  s = deal({ h: ['m234567p222s67z77', J, J, J], d: ['p2'], rin: ['s8'] });
  s = doit(s, { seat: 0, t: 'kan', m: 'p2222' }); assert.equal(opt(s, 0).tsumo, true); s = doit(s, { seat: 0, t: 'tsumo' });
  assert.ok(ids(s.result.winners[0]).includes('rinshan')); assert.ok(!ids(s.result.winners[0]).includes('tenhou'));
});
test('四槓之後不能再槓', () => {
  const s = deal({ h: [J, 'm888s159p159z1234', J, J], d: ['m8', 'z6'] });
  assert.equal(opt(cut(s), 1).kan.length, 1); const t = cut({ ...s, kans: 4 }); assert.equal(opt(t, 1).kan.length, 0); assert.equal(opt(t, 1).pon.length, 1);
  /* 自己摸到第四張也一樣（暗槓、加槓共用同一個判斷） */
  const own = (kans) => cut({ ...deal({ h: [J, 'm888s159p159z1234', J, J], d: ['p6', 'm8'] }), kans });
  assert.deepEqual(opt(own(3), 1).kan, ['m8888']); assert.deepEqual(opt(own(4), 1).kan, []);
});
test('一炮雙響：本場與供託只給放銃者下家起最近的贏家；關閉時只有一家和', () => {
  const g = (rules) => cut(deal({ h: [J, J, 'm234567p567s6799', W], d: ['s8'], at: { honba: 2, sticks: 1, scores: [24000, 25000, 25000, 25000] }, rules }));
  let s = g({}); s = doit(s, { seat: 3, t: 'ron' }); assert.equal(s.phase, 'call', '要等另一家'); s = doit(s, { seat: 2, t: 'ron' });
  const [a, b] = s.result.winners; assert.equal(a.seat, 2); assert.equal(b.seat, 3);
  assert.equal(a.delta[2], a.points + 600 + 1000); assert.equal(b.delta[3], b.points); assert.equal(s.result.delta[0], -(a.points + b.points + 600)); assert.equal(s.sticks, 0);
  s = g({ multiRon: false }); s = doit(s, { seat: 3, t: 'ron' }); s = doit(s, { seat: 2, t: 'ron' }); assert.deepEqual(s.result.winners.map((w) => w.seat), [2]);
});
/** 直接跳到最後一張牌：座位 seat 摸到 p，牌山歸零 */
const lastDraw = (h, p, o = {}) => { const s = deal({ h, d: ['z7'], ...o }); s.pos = s.end - 1; s.wall[s.pos] = p; s.calls = 1; return cut(s); };
test('海底、河底；最後一張捨牌只能榮和', () => {
  let s = lastDraw([J, W, J, J], 's8'); assert.equal(C.live(s), 0); s = doit(s, { seat: 1, t: 'tsumo' }); assert.ok(ids(s.result.winners[0]).includes('haitei'));
  s = cut(lastDraw([J, J, W, 's88m159p159z12345'], 's8')); assert.equal(opt(s, 3), null, '不能碰'); s = doit(s, { seat: 2, t: 'ron' }); assert.ok(ids(s.result.winners[0]).includes('houtei'));
});
test('荒牌流局：罰符 3,000 的四種分配、連莊與本場、供託留場', () => {
  const end = (h, o) => cut(lastDraw(h, 'z7', o));
  let s = end([J, W, J, J], { at: { sticks: 2, honba: 1, scores: [25000, 23000, 25000, 25000] } });
  assert.deepEqual(s.result.delta, [-1000, 3000, -1000, -1000]); assert.deepEqual(s.result.next, { wind: 0, kyoku: 1, honba: 2 }, '莊家沒聽牌就輪莊，本場照加'); assert.equal(s.sticks, 2);
  s = end([W, 'm234567p567s6799', J, J]); assert.deepEqual(s.result.delta, [1500, 1500, -1500, -1500]); assert.deepEqual(s.result.next, { wind: 0, kyoku: 0, honba: 1 }, '莊家聽牌連莊');
  s = end([W, 'm234567p567s6799', 'm123p123789s1144', J]); assert.deepEqual(s.result.delta, [1000, 1000, 1000, -3000]);
  s = end([J, J, J, 'm159p159s2z123456']); assert.deepEqual(s.result.delta, [0, 0, 0, 0]); assert.equal(s.result.hands.filter(Boolean).length, 0);
});
test('連莊與本場：莊家和牌加一本場；閒家和牌歸零並輪莊；下一局帶入供託', () => {
  let s = cuts(deal({ h: [W, J, J, J], d: ['z7', 's8'], at: { honba: 1 } }), 2); s = doit(s, { seat: 0, t: 'ron' });
  assert.equal(s.result.winners[0].delta[0], s.result.winners[0].points + 300); assert.deepEqual(s.result.next, { wind: 0, kyoku: 0, honba: 2 });
  s = cut(deal({ h: [J, W, J, J], d: ['s8'], at: { honba: 3 } })); s = doit(s, { seat: 1, t: 'ron' }); assert.deepEqual(s.result.next, { wind: 0, kyoku: 1, honba: 0 });
  bad(s, { seat: 1, t: 'pass' }, 'HAND_OVER'); const n = doit(s, { t: 'next' }); assert.equal(n.dealer, 1); assert.equal(n.turn, 1); assert.deepEqual(n.scores, s.scores); bad(n, { t: 'next' }, 'NOT_ENDED');
});
test('天和、地和：流程判定；有人鳴牌或開槓後不成立', () => {
  let s = deal({ h: [W, J, J, J], d: ['s8'] }); s = doit(s, { seat: 0, t: 'tsumo' }); assert.deepEqual(ids(s.result.winners[0]), ['tenhou']); assert.equal(s.result.winners[0].points, 48000);
  s = cut(deal({ h: [J, W, J, J], d: ['z7', 's8'] })); s = doit(s, { seat: 1, t: 'tsumo' }); assert.deepEqual(ids(s.result.winners[0]), ['chiihou']); assert.deepEqual(s.result.delta, [-16000, 32000, -8000, -8000]);
  s = cut(deal({ h: [J, J, 'm159p159s199z6677', W], d: ['z7', 's8'] })); s = doit(s, { seat: 2, t: 'pon', m: 'z777=' }); s = cut(s, 's1');
  assert.equal(s.turn, 3); s = doit(s, { seat: 3, t: 'tsumo' }); assert.ok(!ids(s.result.winners[0]).includes('chiihou')); assert.ok(ids(s.result.winners[0]).includes('tsumo'));
});
test('終局：東風四局打完、低於 0 點、最後一局莊家第一名；順位點合計 0；供託歸第一名', () => {
  const win = (at, h, rules) => { const x = deal({ h, d: ['s8'], at, rules }); return doit(cut(x), { seat: (x.dealer + 1) % 4, t: 'ron' }); };
  /* 座位要跟著莊家轉：kyoku 3 時座位 3 是莊家，配牌順序也從座位 3 開始 */
  let s = win({ kyoku: 3, sticks: 0 }, [J, W, J, J]); assert.equal(s.phase, 'over'); assert.equal(s.final.order[0], 0); assert.equal(s.final.points.reduce((a, b) => a + b, 0), 0);
  s = win({ kyoku: 3 }, [J, W, J, J], { length: 'south' }); assert.equal(s.phase, 'end'); assert.deepEqual(s.result.next, { wind: 1, kyoku: 0, honba: 0 });
  s = win({ scores: [500, 33500, 33000, 33000] }, [J, W, J, J]); assert.equal(s.phase, 'over'); assert.ok(s.scores[0] < 0);
  s = win({ scores: [500, 33500, 33000, 33000] }, [J, W, J, J], { bust: false }); assert.equal(s.phase, 'end');
  const dealerWin = (scores, rules) => { let x = cuts(deal({ h: [W, J, J, J], d: ['z7', 's8'], at: { kyoku: 3, scores }, rules }), 2); return doit(x, { seat: 3, t: 'ron' }); };
  assert.equal(dealerWin([25000, 25000, 25000, 25000]).phase, 'over'); assert.equal(dealerWin([50000, 20000, 20000, 10000]).phase, 'end', '莊家不是第一名就續打');
  assert.equal(dealerWin([25000, 25000, 25000, 25000], { allLastStop: false }).phase, 'end');
  s = cut(lastDraw([J, J, J, 'm159p159s2z123456'], 'z7', { at: { kyoku: 3, sticks: 2, scores: [30000, 28000, 20000, 20000] } }));
  assert.equal(s.phase, 'over'); assert.deepEqual(s.scores, [32000, 28000, 20000, 20000]); assert.deepEqual(s.final.order, [0, 1, 2, 3]); assert.deepEqual(s.final.points, [42, 8, -20, -30]);
});
test('不合法的動作與過期的動作都被拒絕，而且不改動狀態', () => {
  const s = deal({ h: [J, W, J, J], d: ['z7', 'z7', 's8'] }), before = JSON.stringify(s);
  bad(s, { seat: 1, t: 'discard', p: 'm2' }, 'NOT_YOUR_TURN'); bad(s, { seat: 0, t: 'discard', p: 's9' }, 'CANNOT_DISCARD'); bad(s, { seat: 0, t: 'tsumo' }, 'CANNOT_TSUMO');
  bad(s, { seat: 0, t: 'kan', m: 'm1111' }, 'CANNOT_KAN'); bad(s, { seat: 0, t: 'fly' }, 'BAD_ACTION'); bad(s, { seat: 7, t: 'pass' }, 'BAD_SEAT'); bad(s, null, 'BAD_ACTION'); bad(s, { seat: 0, t: 'discard', p: 'm1', v: s.v + 1 }, 'STALE');
  assert.equal(JSON.stringify(s), before);
  const t = cuts(s, 3); bad(t, { seat: 3, t: 'ron' }, 'NO_OPTION'); bad(t, { seat: 1, t: 'pon', m: 's888-' }, 'CANNOT_PON');
});
test('視角：看不到別家手牌、牌山、裏寶牌，也不知道有人正在考慮鳴牌', () => {
  const s = cuts(deal({ h: [J, W, J, J], d: ['z7', 'z7', 's8'] }), 3);
  assert.equal(s.phase, 'call'); assert.equal(C.viewOf(s, 1).phase, 'call'); for (const i of [0, 2, 3]) { assert.equal(C.viewOf(s, i).phase, 'wait'); checkView(s, i); }
  /* 欄位採白名單：新增欄位時要先確認不會洩漏資訊，再改這裡 */
  assert.deepEqual(Object.keys(C.viewOf(s, 0)).sort(), ['counts', 'dealer', 'dealer0', 'dora', 'final', 'furiten', 'hand', 'honba', 'kyoku', 'last', 'left', 'melds', 'no', 'options', 'phase', 'result', 'riichi', 'rivers', 'rules', 'scores', 'seat', 'sticks', 'turn', 'v', 'waits', 'wind']);
  const text = JSON.stringify(C.viewOf(s, 0)); assert.ok(!text.includes(W)); assert.ok(!('ura' in C.viewOf(s, 0)));
  /* 沒人能鳴與有人放過，版本號增加得一樣多 */
  const a = deal({ h: [J, W, J, J], d: ['z7', 'z7', 'z7'] }), b = deal({ h: [J, W, J, J], d: ['z7', 'z7', 's8'] });
  assert.equal(cuts(a, 3).v, doit(cuts(b, 3), { seat: 1, t: 'pass' }).v);
  /* 沒立直的人和牌不公開裏寶牌 */
  assert.equal(doit(s, { seat: 1, t: 'ron' }).result.ura, null);
});
test('洗牌：136 張完整、同種子可重現、不同局不同牌山；逾時代打不會出錯', () => {
  const r = C.makeRules(), a = C.makeWall(r, 5, 0); assert.deepEqual(a.slice().sort(), C.fullTiles(r.aka).sort()); assert.deepEqual(a, C.makeWall(r, 5, 0));
  assert.notDeepEqual(a, C.makeWall(r, 5, 1)); assert.notDeepEqual(a, C.makeWall(r, 6, 0)); assert.notDeepEqual(C.makeWall(r, [1, 2, 3, 4], 0), C.makeWall(r, [1, 2, 3, 5], 0));
  /* 第一張牌的分布：34 種牌（赤五併入五）大致平均 */
  const n = {}; for (let i = 0; i < 13600; i++) { const p = C.norm(C.makeWall(r, i, 0)[0]); n[p] = (n[p] || 0) + 1; }
  assert.equal(Object.keys(n).length, 34); assert.ok(Object.values(n).every((x) => x > 300 && x < 500), JSON.stringify(n));
  let s = C.newGame({ seed: 9 }), k = 0; while (s.phase !== 'over' && k++ < 5000) { s = s.phase === 'end' ? doit(s, { t: 'next' }) : doit(s, C.autoAction(s, C.waiting(s)[0])); } assert.equal(s.phase, 'over');
});

/* ═════════ 五、自動對局 ═════════ */
const HANDS = +process.env.RIICHI_HANDS || 400;
test(`自動對局 ${HANDS} 局：不當機、牌與點數守恆、視角不外洩`, () => {
  const r = run(HANDS, +process.env.RIICHI_SEED || 20261228, { freeze: HANDS <= 1000 });
  assert.equal(r.hands, HANDS); assert.ok(r.tsumo && r.ron && r.draw && r.riichi && r.kans);
  console.log(`   ${r.games} 場、${r.actions} 個動作；自摸 ${r.tsumo}、榮和 ${r.ron}（雙響以上 ${r.multi}、搶槓 ${r.chankan}）、流局 ${r.draw}、立直 ${r.riichi}、開槓 ${r.kans}`);
});
console.log(`Riichi core checks passed (${tests})`);
