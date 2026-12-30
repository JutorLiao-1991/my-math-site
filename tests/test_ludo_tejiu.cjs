/* 鳩特十字戲「特鳩模式」規則引擎測試（純函式）。node tests/test_ludo_tejiu.cjs */
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), load = n => require(path.join(__dirname, '../games', n + '.js'));
const E = load('ludo_engine'), T = load('ludo_tejiu'), D = load('tejiu_deck'); let n = 0; const ok = m => console.log(`ok ${++n} ${m}`);
const B = -1, HOME = 56, base = () => [B, B, B, B];
/** 造一個局面：pos 只寫有棋在場上的座位；give 是各座位的功能卡 */
const make = ({ total = 4, pos = {}, give = {}, turn, rush = false, draw = [] } = {}) => { let s = E.start(total, rush); if (turn !== undefined) s.turn = turn; for (const p of s.seats) s.pos[p] = pos[p] ? pos[p].slice() : base(); return T.init(s, 7, { give, draw }); };
const use = (s, a, raw) => { const old = JSON.stringify(s), r = T.card(s, a, raw); assert.equal(r.ok, true, JSON.stringify([a, r.code])); assert.equal(JSON.stringify(s), old, '不能改到原本的局面'); return r; };
const no = (s, a, code) => assert.equal(T.card(s, a, 3).code, code), roll = (s, raw) => T.roll(s, T.cast(s, raw)), step = (s, raw, t) => T.move(roll(s, raw), t);
/** 這位玩家這回合擲 raw、走得動就走第一枚、走不動就換人 */
const idle = (s, raw = 3) => { if (s.tj.offer) s = T.pick(s, 0).s; const r = roll(s, raw), ms = T.legal(r); return ms.length ? T.move(r, ms[0]).s : T.pass(r).s; };

{ // 抽卡
  let s = make({ draw: ['hudun', 'wugui'] }); for (let i = 0; i < 8; i++) { assert.equal(s.tj.offer, null); s = idle(s); }
  assert.equal(s.turn, 0); assert.deepEqual([s.tj.tc[0], s.tj.offer], [3, ['hudun', 'wugui']]); assert.throws(() => T.roll(s, 3)); no(s, { c: 'hudun' }, 'PICK'); assert.equal(T.pick(s, 2).ok, false);
  s = T.pick(s, 1).s; assert.deepEqual([s.tj.cards[0], s.tj.offer], [['wugui'], null]); s = idle(s); assert.ok(s.tj.offer, '下一位也是第 3 回合'); assert.notEqual(s.tj.offer[0], s.tj.offer[1]);
  s = make({ give: { 0: ['hudun', 'hudun', 'wugui', 'tuisan'] } }); assert.equal(s.tj.cards[0].length, 3); for (let i = 0; i < 8; i++) s = idle(s); assert.deepEqual([s.turn, s.tj.tc[0], s.tj.offer], [0, 3, null], '手牌滿 3 張不抽');
  ok('每 3 個自己的回合抽 2 選 1、兩張不同、選完才能行動、滿 3 張不抽');
}
{ // 權重與兩人局卡池
  const tj = { rs: 3, fo: [] }, cnt = {}; let N = 60000; const ids = T.pool(make()); assert.equal(ids.length, 10); for (let i = 0; i < N; i++) { const c = D.two(tj, ids, T.weight)[0]; cnt[c] = (cnt[c] || 0) + 1; }
  for (const c of ids) assert.ok(Math.abs(cnt[c] / N - (T.CARDS[c].rare ? 1 : 2) / 15) < .008, c + cnt[c]); assert.equal(ids.filter(c => T.CARDS[c].rare).length, 5);
  const two = make({ total: 2, give: { 0: ['huizhuan', 'hudun'] }, draw: ['huizhuan', 'wugui', 'hudun'] }); assert.ok(!T.pool(two).includes('huizhuan')); assert.deepEqual([two.tj.cards[0], two.tj.fo], [['hudun'], ['wugui', 'hudun']]);
  let s = make({ total: 2 }), seen = 0; for (let i = 0; i < 4000; i++) { if (s.tj.offer) { seen++; assert.ok(!s.tj.offer.includes('huizhuan')); s = T.pick(s, 0).s; s.tj.cards[s.turn] = []; } s.pos = { 0: base(), 2: base() }; s = idle(s); } assert.ok(seen > 1000);
  ok('抽卡權重 常見 2：稀有 1；兩人局完全不會出現迴轉');
}
{ // 弱卡：回合開始、還沒擲骰才能用，用完換人；一回合一張
  const s = make({ pos: { 0: [10, B, B, B] }, give: { 0: ['hudun', 'tonggui', 'wugui'] } }); let r = use(s, { c: 'hudun', t: 0 }); assert.deepEqual([r.ends, r.s.turn, r.s.pos[0], r.s.die], [true, 1, [10, B, B, B], null]); no(r.s, { c: 'tonggui', t: 0 }, 'NO_CARD');
  no(roll(s, 3), { c: 'hudun', t: 0 }, 'ROLLED'); const again = step(s, 6, 0); assert.deepEqual([again.again, again.s.turn], [true, 0]); no(again.s, { c: 'hudun', t: 0 }, 'ROLLED'); assert.equal(T.blocked(again.s, 'wugui'), '', '再擲一次之前還能用骰子卡');
  r = use(s, { c: 'wugui', p: 0 }); assert.deepEqual([r.ends, r.s.turn], [false, 0]); no(r.s, { c: 'hudun', t: 0 }, 'USED'); no(s, { c: 'hudun', t: 1 }, 'BAD_TOK'); no(make({ give: { 0: ['hudun'] } }), { c: 'hudun', t: 0 }, 'NO_TOK');
  ok('一般卡用完回合就結束、不能移動；骰子卡不吃回合；一回合限用一張');
}
{ // 重擲
  const s = make({ pos: { 0: [10, B, B, B] }, give: { 0: ['chongzhi'] } }); no(s, { c: 'chongzhi' }, 'NOT_ROLLED'); const r = use(roll(s, 2), { c: 'chongzhi' }, 5); assert.deepEqual([r.s.die, r.s.turn, r.ends, r.s.tj.cards[0]], [5, 0, false, []]); assert.equal(T.move(r.s, 0).to, 15);
  const g = make({ rush: true, give: { 0: ['chongzhi'] } }); assert.equal(T.cast(g, 2), 6); no(roll(g, 2), { c: 'chongzhi' }, 'GOLD');
  const b = make({ pos: { 0: [10, B, B, B] }, give: { 0: ['chongzhi'] } }); b.tj.mod[0] = 'baodian'; assert.equal(use(roll(b, 1), { c: 'chongzhi' }, 6).s.die, 10, '爆點骰子重擲還是爆點的面'); b.tj.mod[0] = 'wugui'; no(roll(b, 1), { c: 'chongzhi' }, 'SLOW');
  ok('重擲：擲完、走棋前免費重擲一次；金色骰子與烏龜骰子不能重擲');
}
{ // 護盾
  let s = use(make({ pos: { 0: [16, 20, B, B], 1: [0, B, B, B] }, give: { 0: ['hudun'] } }), { c: 'hudun', t: 0 }).s; assert.equal(s.tj.mark[0][0], 'hudun'); const hit = step(s, 3, 0); assert.deepEqual([hit.cap, hit.spared, hit.s.pos[0][0], hit.s.pos[1][0], hit.again], [[], 1, 16, 3, false]);
  const seen = []; s = hit.s; for (; ;) { if (s.turn === 0) { seen.push(T.rounds(s, 0, 0)); if (!seen.at(-1)) break; } assert.equal(s.tj.mark[0][0], 'hudun'); s = idle(s, 1); } assert.deepEqual([seen, s.tj.mark[0][0], s.tj.tc[0]], [[2, 1, 0], '', 4], '用卡那回合之後再撐過自己的兩個回合，第三個回合開始時到期');
  let far = use(make({ pos: { 0: [16, B, B, B], 1: [B, B, B, B] }, give: { 0: ['hudun'] } }), { c: 'hudun', t: 0 }).s; for (let i = 0; i < 3; i++) far = idle(far); far = step(far, 4, 0).s; assert.deepEqual([far.pos[0][0], T.rounds(far, 0, 0)], [20, 2], '走到哪裡都有效'); far.pos[1][1] = 4; const late = step(far, 3, 1); assert.deepEqual([late.cap, late.spared], [[], 1], '第二輪還踩不走');
  const lane = make({ pos: { 0: [48, B, B, B] } }); lane.tj.mark[0][0] = 'hudun'; lane.tj.sh[0][0] = 3; assert.equal(T.rounds(step(lane, 5, 0).s, 0, 0), 0); const hole = make({ pos: { 0: [10, B, B, B] } }); hole.tj.mark[0][0] = 'hudun'; hole.tj.sh[0][0] = 2; hole.tj.trap[1] = 14; assert.equal(step(hole, 4, 0).s.pos[0][0], B, '落穴不擋');
  for (const cut of [x => { delete x.tj.sh; }, x => { x.tj.v1 = true; }]) { let o = make({ pos: { 0: [16, B, B, B] }, give: { 0: ['hudun'] } }); cut(o); assert.ok(T.valid(o)); o = use(o, { c: 'hudun', t: 0 }).s; assert.equal(T.rounds(o, 0, 0), 1); while (o.turn !== 0) o = idle(o); assert.equal(T.rounds(o, 0, 0), 0, '改版前的局照舊保護一輪'); } ok('護盾：三回合內踩不走、兩枚共存、跟著棋走；第三個回合開始時到期');
}
{ // 同歸
  const s = use(make({ pos: { 0: [16, B, B, B], 1: [0, 30, B, B] }, give: { 0: ['tonggui', 'hudun', 'tonggui'] } }), { c: 'tonggui', t: 0 }).s, r = step(s, 3, 0); assert.deepEqual([r.tong, r.cap, r.s.pos[0][0], r.s.pos[1], r.again, r.s.tj.mark[0][0]], [true, [[0, 0]], B, [B, 30, B, B], false, '']);
  assert.equal(T.rounds(s, 0, 0), 5); let me = s, left = []; for (let i = 0; i < 6; i++) { do me = idle(me, 5); while (me.turn !== 0); left.push(T.rounds(me, 0, 0)); if (me.tj.offer) me = T.pick(me, 0).s; } assert.deepEqual(left, [4, 3, 2, 1, 0, 0], '五回合後到期'); assert.equal(me.tj.mark[0][0], '');
  const fixed = make({ pos: { 0: [16, B, B, B], 1: [B, 30, B, B] } }); fixed.tj.mark[0][0] = 'tonggui'; let f = fixed; for (let i = 0; i < 7; i++) do f = idle(f, 1); while (f.turn !== 0); assert.equal(f.tj.mark[0][0], 'tonggui', '改版前掛上的（沒有期限）照舊一直掛著');
  me = s; while (me.turn !== 0) me = idle(me, 5); assert.equal(me.tj.mark[0][0], 'tonggui'); no(me, { c: 'hudun', t: 0 }, 'NO_TOK'); const lane = make({ pos: { 0: [48, B, B, B] } }); lane.tj.mark[0][0] = 'tonggui'; assert.equal(step(lane, 5, 0).s.tj.mark[0][0], '', '進終點通道就卸下');
  ok('同歸：被踩時兩枚一起回家、沒有擊飛獎勵；不能和護盾掛同一枚');
}
{ // 出國中的棋留在原格，照樣會被踩回家
  const go = mark => { const s = make({ pos: { 0: [20, B, B, B], 1: [3, 30, B, B] }, give: { 0: ['chuguo'] } }); if (mark) { s.tj.mark[1][0] = mark; s.tj.sh[1][0] = 3; } let u = use(s, { c: 'chuguo', p: 1, t: 0 }).s; u.turn = 0; u.pos[0][0] = 14; u.tj.offer = null; return step(u, 2, 0); };
  const r = go(); assert.deepEqual([r.cap, r.spared, r.again, r.s.pos[1], r.s.tj.air[1][0], T.abroad(r.s, 1, 0)], [[[1, 0]], 0, true, [B, 30, B, B], 0, 0], '擊飛、再得一回合，出國也結束'); assert.equal(T.valid(r.s), true);
  const h = go('hudun'); assert.deepEqual([h.cap, h.spared, h.s.pos[1][0], h.s.tj.air[1][0]], [[], 1, 3, 2], '有護盾就擋得住，出國繼續算'); const t = go('tonggui'); assert.deepEqual([t.tong, t.s.pos[0][0], t.s.pos[1][0]], [true, B, B], '帶著同歸就一起回家');
  const boom = make({ pos: { 0: [8, B, B, B], 1: [3, B, B, B] } }); boom.tj.air[1][0] = 2; boom.tj.mod[0] = 'baodian'; assert.deepEqual([step(boom, 1, 0).cap, step(boom, 1, 0).spared], [[], 1], '爆點照樣不踩人');
  const v = make({ total: 2, pos: { 0: [40, B, B, B], 2: [12, B, B, B] }, give: { 0: ['chuguo'] } }); assert.equal(T.aiCard(T.veil(v, 0), 2, () => .5).p, 2); const mine = make({ total: 2, pos: { 0: [40, B, B, B], 2: [B, B, B, B] }, give: { 0: ['chuguo'] } }); assert.equal(T.aiCard(T.veil(mine, 0), 2, () => .99), null, '電腦不送自己的'); ok('出國中的棋照樣會被踩回家；護盾擋得住、同歸照樣觸發');
}
{ // 出國；第 1～5 版的連線局踩不到（safe）
  let s = make({ pos: { 0: [16, B, B, B], 1: [0, 30, B, B] }, give: { 0: ['chuguo'] } }); s.tj.safe = true; s = use(s, { c: 'chuguo', t: 0 }).s; const r = step(s, 3, 0); assert.deepEqual([r.cap, r.spared, r.s.pos[0][0], r.s.pos[1][0]], [[], 1, 16, 3]); s = r.s; let turns = 0;
  for (; ;) { if (s.turn === 0 && !s.tj.air[0][0]) break; if (s.tj.offer) s = T.pick(s, 0).s; if (s.turn === 0) { turns++; assert.ok(!T.legal(roll(s, 3)).includes(0), '在國外不能走'); assert.deepEqual(T.tokens(s, 'hudun'), []); } const x = roll(s, 1), ms = T.legal(x); s = ms.includes(1) && s.turn === 1 ? T.move(x, 1).s : ms.length ? T.move(x, ms.at(-1)).s : T.pass(x).s; }
  assert.equal(turns, 2, '用卡那回合加上接下來兩回合'); assert.deepEqual([s.tj.back, s.pos[0][0], s.pos[1][0], s.tj.tc[0]], [[[0, 0]], 16, 3, 4], '回到原格，和對手共存'); ok('出國：三回合不能動，回來時不踩人；改版前的連線局照舊踩不到');
}
{ // 出國送走別人的棋
  const s = make({ pos: { 0: [16, B, 52, B], 1: [5, 20, 53, HOME], 2: [7, B, B, B] }, give: { 0: ['chuguo', 'chuguo'] } }); s.tj.mark[1][1] = 'tonggui'; s.tj.mark[2][0] = 'hudun'; assert.deepEqual(T.picks(s, 'chuguo'), [{ p: 0, t: 0 }, { p: 1, t: 0 }, { p: 1, t: 1 }, { p: 2, t: 0 }], '自己的在前；基地、終點通道、終點的不能選；有標記的可以');
  assert.deepEqual(T.picks(s, 'hudun'), [{ p: 0, t: 0 }], '護盾仍然只能選自己的'); for (const a of [{ p: 1, t: 2 }, { p: 1, t: 3 }, { p: 3, t: 0 }, { p: 2, t: 1 }, { p: 9, t: 0 }, { p: 1 }]) no(s, { c: 'chuguo', ...a }, 'BAD_TOK');
  const r = use(s, { c: 'chuguo', p: 1, t: 0 }); assert.deepEqual([r.ev, r.ends, r.s.turn, r.s.tj.air[1], T.abroad(r.s, 1, 0), T.immune(r.s, 1)], [{ s: 0, c: 'chuguo', p: 1, t: 0 }, true, 1, [3, 0, 0, 0], 3, false], '輪到他，這是第一回合；不算指定型');
  let x = JSON.parse(JSON.stringify(r.s)), stuck = 0; x.pos[0][0] = 30; /* 紅方挪開，免得走過去踩到 */ for (; ;) { if (x.turn === 1 && !x.tj.air[1][0]) break; if (x.tj.offer) x = T.pick(x, 0).s; if (x.turn === 1) { stuck++; assert.ok(!T.legal(roll(x, 1)).includes(0)); assert.equal(T.abroad(x, 1, 0), 4 - stuck); } const y = roll(x, 1), ms = T.legal(y); x = ms.length ? T.move(y, ms[0]).s : T.pass(y).s; } assert.deepEqual([stuck, x.tj.back, x.pos[1][0]], [3, [[1, 0]], 5], '他的三個回合都不能動，之後回到原格');
  const far = use(make({ pos: { 3: [5, B, B, B] }, give: { 0: ['chuguo'] } }), { c: 'chuguo', p: 3, t: 0 }).s; assert.deepEqual([far.turn, far.tj.air[3][0], T.abroad(far, 3, 0), T.valid(far)], [1, 4, 3, true], '還沒輪到他時顯示 3；自己外圈沒有棋也能用'); no(make({ pos: { 1: [53, HOME, B, B] }, give: { 0: ['chuguo'] } }), { c: 'chuguo', p: 1, t: 0 }, 'NO_TOK');
  const old = make({ pos: { 0: [16, B, B, B], 1: [5, B, B, B] }, give: { 0: ['chuguo'] } }); old.tj.v1 = true; no(old, { c: 'chuguo', p: 1, t: 0 }, 'BAD_TOK'); assert.equal(use(old, { c: 'chuguo', t: 0 }).s.tj.air[0][0], 3); ok('出國送走別人的棋：外圈上誰的都行，他的三個回合都不能動；改版前的連線局只能選自己的');
}
{ // 電腦把出國用在誰身上
  const ai = (o, lv = 2) => { const s = make({ give: { 0: ['chuguo'] }, ...o }); return T.aiCard(T.veil(s, 0), lv, () => .5); }, chase = { 0: [40, B, 52, B], 2: [12, 3, B, B] }; // 黃方 12 在外圈第 38 格，紅方 40 在它前面 2 格
  assert.deepEqual(ai({ total: 2, pos: chase }), { c: 'chuguo', p: 2, t: 0 }, '送走追兵'); assert.deepEqual(ai({ total: 2, pos: { 0: [5, B, B, B], 2: [HOME, HOME, HOME, 45] } }), { c: 'chuguo', p: 2, t: 3 }, '對手只剩最後一枚：拖住他');
  const prey = make({ total: 2, pos: { 0: [36, 5, B, B], 2: [12, 3, B, B] }, give: { 0: ['chuguo'] } }); assert.equal(T.aiCard(T.veil(prey, 0), 2, () => .5), null, '送走快踩到的棋沒有多大好處，留著用');
  const gift = o => make({ total: 2, pos: { 0: [5, B, B, B], 2: [HOME, HOME, 45, B] }, give: { 0: ['chuguo'] }, ...o }); assert.ok(T.aiCard(T.veil(gift({}), 0), 2, () => .5)); assert.equal(T.aiCard(T.veil(gift({ rush: true }), 0), 2, () => .5), null, '送走會讓他即刻出發，就不送'); ok('電腦用出國：送走追兵、拖住快贏的人；不送他即刻出發');
}
{ // 迴轉、跳過
  let s = use(make({ give: { 0: ['huizhuan'] } }), { c: 'huizhuan' }).s; assert.deepEqual([s.tj.dir, s.turn], [-1, 3]); s = idle(s); assert.equal(s.turn, 2);
  s = use(make({ give: { 0: ['tiaoguo'], 1: ['tiaoguo'] } }), { c: 'tiaoguo', p: 1 }).s; assert.deepEqual([s.turn, s.tj.sk, s.tj.tc[1]], [2, [1], 0], '被跳過的不算自己的回合'); no(make({ give: { 0: ['tiaoguo'] } }), { c: 'tiaoguo', p: 0 }, 'BAD_TARGET');
  s = use(make({ total: 2, give: { 0: ['tiaoguo'] } }), { c: 'tiaoguo', p: 2 }).s; assert.equal(s.turn, 0); ok('迴轉反向；跳過略過下一回合');
}
{ // 爆點、烏龜
  const s = make({ pos: { 0: [10, B, B, B], 1: [6, B, B, B] }, give: { 0: ['baodian', 'wugui'] } }), r = use(s, { c: 'baodian', p: 0 }); assert.deepEqual([r.s.turn, T.kind(r.s), [1, 2, 3, 4, 5, 6].map(x => T.cast(r.s, x))], [0, 'baodian', [8, 8, 8, 9, 9, 10]]);
  const m = step(r.s, 4, 0); assert.deepEqual([m.to, m.cap, m.spared, m.s.pos[1][0], m.again, m.s.tj.mod[0], m.s.turn], [19, [], 1, 6, false, '', 1], '不踩人、共存、不多一回合'); assert.deepEqual(T.legal(roll(use(make({ pos: { 0: [48, B, B, B] }, give: { 0: ['baodian'] } }), { c: 'baodian', p: 0 }).s, 4)), [], '超過終點與出發都不行');
  const w = use(s, { c: 'wugui', p: 1 }).s; assert.deepEqual([1, 6].map(x => T.cast(w, x)), [1, 6], '自己不受影響'); const o = T.move(roll(w, 2), 0).s; assert.deepEqual([o.turn, [1, 3, 6].map(x => T.cast(o, x))], [1, [1, 1, 1]]); assert.equal(roll(o, 5).tj.mod[1], ''); no(s, { c: 'wugui', p: 2 }, 'BAD_TARGET');
  /* 金色骰子優先，修飾留到下一次一般擲骰 */
  const g = make({ rush: true, pos: { 0: [10, B, B, B] }, give: { 0: ['baodian'] } }), g1 = use(g, { c: 'baodian', p: 1 }).s, g2 = T.move(roll(g1, 2), 0).s; assert.deepEqual([g2.turn, T.kind(g2), T.cast(g2, 1)], [1, 'gold', 6]); const g3 = step(g2, 1, 0); assert.deepEqual([g3.again, g3.s.tj.mod[1]], [false, 'baodian']); let g4 = g3.s; while (g4.turn !== 1) g4 = idle(g4); assert.equal(T.kind(g4), 'baodian');
  ok('爆點 8,8,8,9,9,10、不踩人；烏龜只出 1、場上沒棋不能指定；金色骰子不受影響、修飾留到下一次');
}
{ // 防集火
  let s = make({ pos: { 0: [10, B, B, B], 1: [20, B, B, B], 2: [20, B, B, B], 3: [5, B, B, B] }, give: { 0: ['wugui'], 1: ['tiaoguo'], 2: ['baodian', 'tiaoguo'], 3: ['tiaoguo'] } }); s = use(s, { c: 'wugui', p: 3 }).s; s = step(s, 3, 0).s; no(s, { c: 'tiaoguo', p: 3 }, 'BAD_TARGET'); s = idle(s); assert.ok(!T.targets(s, 'baodian').includes(3)); s = idle(s); assert.equal(s.turn, 3); s = idle(s); assert.equal(s.turn, 0);
  s.tj.cards[0] = ['tiaoguo']; assert.ok(T.targets(s, 'tiaoguo').includes(3), '過了一輪又能指定'); const self = use(make({ pos: { 0: [9, B, B, B] }, give: { 0: ['baodian'], 1: ['tiaoguo'] } }), { c: 'baodian', p: 0 }).s; no(step(self, 1, 0).s, { c: 'tiaoguo', p: 0 }, 'BAD_TARGET'); ok('防集火：一輪最多被爆點／烏龜／跳過命中一次（指定自己也算）');
}
{ // 退散
  const s = make({ pos: { 0: [10, B, B, B], 1: [1, 3, 20, 52], 2: [0, 30, 33, HOME], 3: [12, B, B, B] }, give: { 0: ['tuisan'] } }); s.tj.air[3][0] = 2; const r = use(s, { c: 'tuisan' }).s; assert.deepEqual([r.pos[1], r.pos[2], r.pos[3], r.pos[0]], [[0, 1, 17, 52], [0, 27, 30, HOME], [12, B, B, B], [10, B, B, B]], '最多退到起點、不疊自己的棋；通道、終點與出國的不動');
  const t = make({ pos: { 0: [4, B, B, B], 1: [10, B, B, B] }, give: { 0: ['tuisan'] } }); t.tj.trap[2] = E.abs(1, 7); const q = use(t, { c: 'tuisan' }); assert.deepEqual([q.ev.moves, q.s.pos[1][0], q.s.tj.trap[2]], [[{ p: 1, t: 0, from: 10, to: 7, trap: true }], B, null]); no(make({ pos: { 1: [0, 53, B, B] }, give: { 0: ['tuisan'] } }), { c: 'tuisan' }, 'NO_BACK');
  const c = make({ pos: { 0: [20, B, B, B], 1: [10, B, B, B] }, give: { 0: ['tuisan'] } }); assert.equal(use(c, { c: 'tuisan' }).s.pos[0][0], 20, '後退落在別人那格不踩人'); ok('退散：後退 3 格、停在起點、不進通道、不踩人；退進落穴也會回家');
}
{ // 落穴
  const s = make({ pos: { 0: [10, B, B, B], 1: [5, B, B, B] }, give: { 0: ['luoxue', 'luoxue'] } }), cells = T.cells(s); for (const a of [...E.START, E.abs(0, 10), E.abs(1, 5)]) { assert.ok(!cells.includes(a)); no(s, { c: 'luoxue', cell: a }, 'BAD_CELL'); } no(s, { c: 'luoxue', cell: 99 }, 'BAD_CELL');
  const r = use(s, { c: 'luoxue', cell: 13 + 8 }); assert.deepEqual(r.ev, { s: 0, c: 'luoxue' }, '廣播的內容沒有位置'); const foe = step(r.s, 3, 0); assert.deepEqual([foe.trap, foe.s.pos[1][0], foe.s.tj.trap[0]], [true, B, null]);
  let me = use(make({ pos: { 0: [10, B, B, B] }, give: { 0: ['luoxue', 'luoxue'] } }), { c: 'luoxue', cell: 14 }).s; while (me.turn !== 0) me = idle(me); no(me, { c: 'luoxue', cell: 20 }, 'TRAP'); const own = step(me, 4, 0); assert.deepEqual([own.trap, own.to, own.s.pos[0][0], own.s.tj.trap[0]], [true, 14, B, null], '自己踩到也回家'); const six = make({ pos: { 0: [10, B, B, B] } }); six.tj.trap[1] = 16; const x = step(six, 6, 0); assert.deepEqual([x.trap, x.again, x.s.turn], [true, true, 0]); const by = make({ pos: { 0: [10, B, B, B] } }); by.tj.trap[1] = 12; assert.equal(step(by, 4, 0).trap, false, '路過不算');
  ok('落穴：停下才觸發、自己也中、觸發後消失、同時最多 1 個、不能埋起點與有棋的格子');
}
{ // 電腦看到的局面
  const s = make({ pos: { 0: [10, B, B, B], 1: [5, B, B, B] }, give: { 0: ['wugui', 'hudun'], 1: ['luoxue'] }, turn: 1 }); s.tj.trap[0] = 22; s.tj.trap[1] = 30; const v = T.veil(s, 1), text = JSON.stringify(v); assert.deepEqual([v.tj.cards, v.tj.cnt, v.tj.trap, v.tj.rs, v.tj.fo], [{ 0: [], 1: ['luoxue'], 2: [], 3: [] }, { 0: 2, 1: 1, 2: 0, 3: 0 }, { 0: null, 1: -1, 2: null, 3: null }, 0, []]); assert.ok(!text.includes('wugui') && !text.includes(':22') && !text.includes(':30'));
  /* 改動看不到的資料（別人的手牌、所有落穴的位置、亂數狀態），電腦的決定完全不變 */
  let seed = 1; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 400; i++) {
    const g = make({ pos: Object.fromEntries([0, 1, 2, 3].map(p => [p, [0, 1, 2, 3].map(k => rnd() < .3 ? B : k * 13 + Math.floor(rnd() * 12))])), give: Object.fromEntries([0, 1, 2, 3].map(p => [p, [0, 1].map(() => T.IDS[Math.floor(rnd() * 10)])])) }); const h = JSON.parse(JSON.stringify(g)); for (const p of [1, 2, 3]) h.tj.cards[p] = [T.IDS[i % 10], T.IDS[(i + 3) % 10]]; g.tj.trap = { 0: 7, 1: 8, 2: null, 3: 40 }; h.tj.trap = { 0: 44, 1: 3, 2: null, 3: 21 }; h.tj.rs = 99;
    const fix = () => { let k = i; return () => (k = (k * 16807 + 11) % 2147483647) / 2147483647; }, brain = x => { const a = T.aiCard(T.veil(x, 0), 2, fix()), r = roll(x, 1 + i % 6); return JSON.stringify([a, T.think(T.veil(r, 0), 2, fix()), T.aiCard(T.veil(r, 0), 1, fix())]); }; assert.equal(brain(g), brain(h));
  } ok('電腦不偷看：手牌只剩張數，落穴（連自己埋的）位置全部遮掉；改動這些資料不影響決定');
}
{ // 出國：擲骰後、走棋前也能用，放棄這次的點數
  const s = make({ pos: { 0: [10, B, B, B], 1: [5, B, B, B] }, give: { 0: ['chuguo', 'hudun'] } }), r = roll(s, 3); assert.deepEqual(T.after(r), ['chuguo']); no(r, { c: 'hudun', t: 0 }, 'ROLLED'); const u = use(r, { c: 'chuguo', p: 1, t: 0 }); assert.deepEqual([u.ends, u.s.turn, u.s.die, u.s.pos[0][0], u.s.tj.roll, T.abroad(u.s, 1, 0)], [true, 1, null, 10, '', 3]);
  const more = step(s, 6, 0).s; assert.deepEqual([more.turn, more.die, T.blocked(more, 'chuguo'), T.blocked(more, 'hudun')], [0, null, '', 'ROLLED'], '再得一回合時也能用');
  /* 沒有棋可走時不會直接換人；可以用，也可以不用 */
  const w = make({ pos: { 0: [52, 53, B, B], 1: [5, B, B, B] }, give: { 0: ['chuguo'] } }), k = roll(w, 5); assert.deepEqual([T.legal(k), T.stuck(k), T.stuck(roll(make({ pos: { 0: [52, 53, B, B] }, give: { 0: ['chuguo'] } }), 5))], [[], true, false], '沒有對象可以選就照舊換人'); assert.equal(T.step(k, 'p').turn, 1); assert.equal(T.step(k, 'x', () => 1, { c: 'chuguo', p: 1, t: 0 }).turn, 1); assert.equal(T.step(w, 'r', () => 5).turn, 0, '等他決定');
  /* 被別人爆點後擲出 8，改用出國：爆點用掉了，不會留到下次 */
  const b = make({ total: 2, pos: { 0: [45, B, B, B], 2: [5, B, B, B] }, give: { 0: ['chuguo'] } }); b.tj.mod[0] = 'baodian'; b.tj.ram[0] = true; const x = use(roll(b, 1), { c: 'chuguo', t: 0 }).s; assert.deepEqual([x.tj.mod[0], x.tj.ram[0], x.pos[0][0], x.tj.air[0][0]], ['', false, 45, 3]);
  /* 第 1～4 版的連線局：只能擲骰前用。用過卡就不能再用 */
  const old = make({ pos: { 0: [10, B, B, B] }, give: { 0: ['chuguo'] } }); old.tj.early = true; assert.equal(T.blocked(old, 'chuguo'), ''); assert.equal(T.blocked(roll(old, 3), 'chuguo'), 'ROLLED'); const twice = make({ pos: { 0: [10, B, B, B] }, give: { 0: ['wugui', 'chuguo'] } }); no(roll(use(twice, { c: 'wugui', p: 0 }).s, 3), { c: 'chuguo', t: 0 }, 'USED');
  /* 電腦：走不動時有好對象就順便用；走得動就照常走 */
  const ai = make({ total: 2, pos: { 0: [52, 53, B, B], 2: [50, HOME, HOME, HOME] }, give: { 0: ['chuguo'] } }); assert.deepEqual(T.aiCard(T.veil(roll(ai, 5), 0), 1, () => .5), { c: 'chuguo', p: 2, t: 0 }); assert.equal(T.aiCard(T.veil(roll(ai, 1), 0), 1, () => .5), null); ok('出國：擲骰後也能用，放棄這次的點數');
}
{ // 爆點用在別人身上：一律不轉進終點，衝過入口再繞一圈
  const RIM = E.RIM, at = (x, raw, own) => { const s = make({ total: 2, turn: own ? 0 : 2, pos: { 0: [x, B, B, B] }, give: { [own ? 0 : 2]: ['baodian'] } }); let r = use(s, { c: 'baodian', p: 0 }).s; if (!own) { r = idle(r); assert.equal(r.turn, 0); assert.equal(r.tj.ram[0], true); } r = roll(r, raw); return T.legal(r).length ? T.move(r, 0) : null; };
  for (let x = 0; x <= 50; x++) for (const [raw, die] of [[1, 8], [4, 9], [6, 10]]) {
    const m = at(x, raw), n = x + die; assert.deepEqual([m.to, m.over, m.home, m.s.tj.ram[0]], [n < 51 ? n : n === 51 ? RIM : n - 52, n >= 51, false, false], `${x} 走 ${die}`); assert.equal(E.abs(0, m.to), (E.START[0] + n) % 52, '外圈上剛好前進那麼多格');
    const path = E.trail(x, m.to); assert.equal(path.length, die); path.forEach((q, i) => assert.equal(E.abs(0, q), (x + i + 1) % 52, '一格一格都在外圈'));
    const own = at(x, raw, true); if (n > 56) assert.equal(own, null, '用在自己身上：超過終點照樣不能走'); else assert.deepEqual([own.to, own.over, own.s.tj.ram[0]], [n, false, false], '用在自己身上照常轉進終點');
  }
  for (const x of [51, 53, 55]) assert.equal(at(x, 1), null, '已經在通道裡的不受影響，點數太多不能走');
  /* 停在入口外側那一格：會被踩、能被送出國、退散不動；下一次一般擲骰 1 點就到起點，再繞一圈照樣能進終點 */
  const rim = make({ total: 2, pos: { 0: [RIM, B, B, B], 2: [20, B, B, B] }, give: { 2: ['chuguo', 'tuisan'] } }); assert.equal(E.abs(0, RIM), 51); assert.deepEqual([step(rim, 1, 0).to, step(rim, 6, 0).to, E.progress(rim, 0)], [0, 5, 0]); assert.deepEqual(E.trail(RIM, 5), [0, 1, 2, 3, 4, 5]); assert.equal(T.valid(rim), true); rim.turn = 2; assert.ok(T.picks(rim, 'chuguo').some(x => x.p === 0 && x.t === 0)); assert.deepEqual(T.retreat(rim), []);
  const hit = make({ total: 2, turn: 2, pos: { 0: [RIM, B, B, B], 2: [24, B, B, B] } }); assert.deepEqual([E.abs(2, 25), E.threats(hit, 0, RIM), step(hit, 1, 0).cap], [51, 1, [[0, 0]]]); const lane = make({ pos: { 0: [55, B, B, B] } }); assert.equal(E.threats(lane, 3, 12), 0, '終點通道裡的棋不會踩到外圈'); assert.equal(E.abs(3, 12), 51);
  /* 改版前的存檔與第 1、2 版的連線局沒有 ram：照舊 */
  const old = make({ total: 2, turn: 2, pos: { 0: [45, B, B, B] }, give: { 2: ['baodian'] } }); delete old.tj.ram; assert.equal(T.valid(old), true); assert.equal(step(idle(use(old, { c: 'baodian', p: 0 }).s), 1, 0).to, 53);
  /* 落點有自己的棋不能走；金骰先用掉也不會忘記 */
  const b = make({ total: 2, turn: 2, pos: { 0: [45, 1, B, B] }, give: { 2: ['baodian'] } }); assert.deepEqual(T.legal(roll(idle(use(b, { c: 'baodian', p: 0 }).s), 1)), [1]); assert.match(T.CARDS.baodian.desc, /一律不會轉進終點/);
  /* 電腦：會讓對手白走一圈時才打出去 */
  const ai = x => { const v = make({ total: 2, turn: 2, pos: { 0: x, 2: [10, B, B, B] }, give: { 2: ['baodian'] } }); return T.aiCard(T.veil(v, 2), 1, () => .1); }; assert.deepEqual(ai([46, B, B, B]), { c: 'baodian', p: 0 }); assert.notDeepEqual(ai([20, B, B, B]), { c: 'baodian', p: 0 }); ok('爆點用在別人身上：不轉進終點，衝過入口再繞一圈');
}
{ // 整局模擬：各種人數與等級都打得完，十種卡電腦都會用
  const used = {}, turns = {}; let seed = 5; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, d6 = () => 1 + Math.floor(rnd() * 6), events = { trap: 0, tong: 0, spared: 0, own: 0, away: 0, sent: 0 };
  for (let game = 0; game < 180; game++) {
    const total = 2 + game % 3, rush = game % 2 === 0; let s = T.init(E.start(total, rush), game * 77 + 1), k = 0;
    while (s.winner == null) {
      assert.ok(k++ < 6000, '打不完'); const p = s.turn, v = T.veil(s, p), lv = (p + game) % 3; assert.ok(T.valid(s)); for (const q of s.seats) { assert.ok(s.tj.cards[q].length <= 3); const on = s.pos[q].filter(x => x >= 0 && x < HOME); assert.equal(new Set(on).size, on.length, '自己的棋不疊在同一格'); }
      if (s.tj.offer) { s = T.pick(s, T.aiPick(v, rnd)).s; continue; } const a = T.aiCard(v, lv, rnd); if (a) { const was = s, r = T.card(s, a, d6()); assert.ok(r.ok, JSON.stringify([a, r.code])); used[a.c] = (used[a.c] || 0) + 1; if (a.c === 'chuguo') events[a.p === p ? 'away' : 'sent']++; if (r.ends) assert.deepEqual(r.s.pos[p], was.pos[p], '用卡那回合自己的棋不動'); s = r.s; continue; }
      if (s.die == null) { s = roll(s, d6()); continue; } if (!T.legal(s).length) { s = T.pass(s).s; continue; } const tr = s.tj.trap[p], r = T.move(s, T.think(v, lv, rnd)); if (r.trap) { events.trap++; if (tr === E.abs(p, r.to)) events.own++; } if (r.tong) events.tong++; events.spared += r.spared; s = r.s;
    } (turns[total] = turns[total] || []).push(s.tj.n);
  }
  assert.deepEqual(Object.keys(used).sort(), T.IDS.slice().sort()); assert.ok(events.trap && events.tong && events.spared && events.own && events.away && events.sent, JSON.stringify(events)); ok(`180 局整局模擬全部打完；電腦用卡次數 ${JSON.stringify(used)}；事件 ${JSON.stringify(events)}；平均回合 ${Object.entries(turns).map(([t, l]) => t + ' 人 ' + Math.round(l.reduce((a, b) => a + b) / l.length)).join('、')}`);
}
{ // 存檔往返與損壞的存檔
  const s = make({ give: { 0: ['wugui'] } }); assert.ok(T.valid(JSON.parse(JSON.stringify(s)))); for (const bad of [{ cards: { 0: ['xx'] } }, { dir: 0 }, { trap: { ...s.tj.trap, 1: 77 } }, { offer: ['wugui'] }, { air: {} }, { sh: { ...s.tj.sh, 1: [9, 0, 0, 0] } }]) assert.ok(!T.valid({ ...s, tj: { ...s.tj, ...bad } }), JSON.stringify(bad)); ok('存檔檢查');
}
console.log(`${n} Ludo tejiu checks passed`);
