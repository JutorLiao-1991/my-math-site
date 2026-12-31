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
  const tj = { rs: 3, fo: [] }, cnt = {}; let N = 60000; const ids = T.pool(make()); assert.equal(ids.length, 11); for (let i = 0; i < N; i++) { const c = D.two(tj, ids, T.weight)[0]; cnt[c] = (cnt[c] || 0) + 1; }
  for (const c of ids) assert.ok(Math.abs(cnt[c] / N - (T.CARDS[c].rare ? 1 : 2) / 17) < .008, c + cnt[c]); assert.equal(ids.filter(c => T.CARDS[c].rare).length, 5);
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
  let s = use(make({ pos: { 0: [16, 20, B, B], 1: [0, B, B, B] }, give: { 0: ['hudun'] } }), { c: 'hudun', t: 0 }).s; assert.equal(s.tj.mark[0][0], 'hudun'); const hit = step(s, 3, 0); assert.deepEqual([hit.cap, hit.spared, hit.bump, hit.s.pos[0][0], hit.s.pos[1][0], hit.again], [[], 0, 3, 16, 2, false]);
  const seen = []; s = hit.s; for (; ;) { if (s.turn === 0) { seen.push(T.rounds(s, 0, 0)); if (!seen.at(-1)) break; } assert.equal(s.tj.mark[0][0], 'hudun'); s = idle(s, 1); } assert.deepEqual([seen, s.tj.mark[0][0], s.tj.tc[0]], [[2, 1, 0], '', 4], '用卡那回合之後再撐過自己的兩個回合，第三個回合開始時到期');
  let far = use(make({ pos: { 0: [16, B, B, B], 1: [B, B, B, B] }, give: { 0: ['hudun'] } }), { c: 'hudun', t: 0 }).s; for (let i = 0; i < 3; i++) far = idle(far); far = step(far, 4, 0).s; assert.deepEqual([far.pos[0][0], T.rounds(far, 0, 0)], [20, 2], '走到哪裡都有效'); far.pos[1][1] = 4; const late = step(far, 3, 1); assert.deepEqual([late.cap, late.bump, late.to], [[], 7, 6], '第二輪還踩不走');
  const lane = make({ pos: { 0: [48, B, B, B] } }); lane.tj.mark[0][0] = 'hudun'; lane.tj.sh[0][0] = 3; assert.equal(T.rounds(step(lane, 5, 0).s, 0, 0), 0);
  for (const cut of [x => { delete x.tj.sh; }, x => { x.tj.v1 = true; }]) { let o = make({ pos: { 0: [16, B, B, B] }, give: { 0: ['hudun'] } }); cut(o); assert.ok(T.valid(o)); o = use(o, { c: 'hudun', t: 0 }).s; assert.equal(T.rounds(o, 0, 0), 1); while (o.turn !== 0) o = idle(o); assert.equal(T.rounds(o, 0, 0), 0, '改版前的局照舊保護一輪'); } ok('護盾：三回合內踩不走、跟著棋走；第三個回合開始時到期');
}
{ // 卡 #327：護盾擋落穴
  const go = (cut = x => x) => { const s = make({ pos: { 0: [10, 30, B, B], 1: [B, B, B, B] } }); s.tj.mark[0][0] = 'hudun'; s.tj.sh[0][0] = 2; s.tj.trap[1] = 14; cut(s); return s; };
  /* 有護盾：沒事，護盾不提早用掉，落穴不觸發、留在原地，回報的內容看不出那裡有落穴 */
  const on = step(go(), 4, 0), plain = step(go(s => { s.tj.trap[1] = null; }), 4, 0); assert.deepEqual([on.trap, on.s.pos[0][0], on.s.tj.mark[0][0], on.s.tj.sh[0][0], on.s.tj.trap[1], on.s.turn], [false, 14, 'hudun', 2, 14, 1]); assert.deepEqual({ ...on, s: null }, { ...plain, s: null }, '和沒有落穴時一模一樣');
  /* 沒護盾、同歸、護盾掛在另一枚：照常回家、落穴消失 */
  for (const mark of [['', '', '', ''], ['tonggui', '', '', ''], ['', 'hudun', '', '']]) { const r = step(go(s => { s.tj.mark[0] = mark; s.tj.sh[0] = mark.map(m => m ? 2 : 0); }), 4, 0); assert.deepEqual([r.trap, r.s.pos[0][0], r.s.tj.trap[1]], [true, B, null], mark.join()); }
  /* 自己埋的也擋；停在落穴上時護盾到期不會補觸發，下次別的棋停上來才觸發 */
  assert.equal(step(go(s => { s.tj.trap = { ...s.tj.trap, 0: 14, 1: null }; }), 4, 0).s.pos[0][0], 14); let s = on.s; for (let i = 0; i < 2; i++) { while (s.turn !== 0) s = idle(s, 1); if (!i) s = step(s, 1, 1).s; } assert.deepEqual([s.tj.mark[0][0], s.pos[0][0], s.tj.trap[1]], ['', 14, 14], '到期後還站在原地');
  /* 真的用卡、過完三回合：第二回合擋得住，到期後照常 */
  let u = use(make({ pos: { 0: [10, B, B, B] }, give: { 0: ['hudun'] } }), { c: 'hudun', t: 0 }).s; const next = () => { do u = idle(u, 1); while (u.turn !== 0); u = JSON.parse(JSON.stringify(u)); u.tj.offer = null; u.tj.trap[1] = u.pos[0][0] + 4; }; next(); assert.equal(step(u, 4, 0).trap, false); next(); assert.deepEqual([T.rounds(u, 0, 0), step(u, 4, 0).trap], [1, false]); next(); assert.deepEqual([T.rounds(u, 0, 0), step(u, 4, 0).trap, step(u, 4, 0).s.pos[0][0]], [0, true, B], '第三個回合開始時到期，照常掉進去');
  /* 判定順序：先看那一格的棋，再看落穴。踩到同歸照樣回家，落穴仍不觸發；擊飛照常再一回合 */
  const foe = mark => step(go(s => { s.pos[1][0] = E.abs(0, 14) - 13; s.tj.mark[1][0] = mark; s.tj.sh[1][0] = mark ? 3 : 0; }), 4, 0), boom = foe('tonggui'), kick = foe(''); assert.deepEqual([boom.tong, boom.trap, boom.s.pos[0][0], boom.s.pos[1][0], boom.s.tj.trap[1]], [true, false, B, B, 14]); assert.deepEqual([kick.cap, kick.trap, kick.again, kick.s.pos[0][0]], [[[1, 0]], false, true, 14]);
  /* 退散退進落穴：有護盾的沒事，同一格沒護盾的照常；只有護盾的棋時落穴留著 */
  const wind = (t, mark) => { const s = make({ pos: { 0: [40, B, B, B], 1: [10, B, B, B], 2: [49, B, B, B] }, give: { 0: ['tuisan'] } }); mark.forEach((m, i) => { s.tj.mark[i + 1][0] = m; s.tj.sh[i + 1][0] = m ? 3 : 0; }); s.tj.trap[0] = t; const r = use(s, { c: 'tuisan' }); return [r.s.pos[1][0], r.s.pos[2][0], r.ev.moves.map(m => m.trap), r.s.tj.trap[0]]; }; assert.equal(E.abs(1, 7), E.abs(2, 46), '兩家退到同一格'); assert.deepEqual(wind(E.abs(1, 7), ['hudun', '']), [7, B, [false, true], null]); assert.deepEqual(wind(E.abs(1, 7), ['hudun', 'hudun']), [7, 46, [false, false], E.abs(1, 7)]);
  /* 第 1～6 版開的連線局照當時的規則 */
  assert.deepEqual([step(go(s => { s.tj.soft = true; }), 4, 0).trap, step(go(s => { s.tj.soft = true; }), 4, 0).s.pos[0][0]], [true, B]);
  /* 電腦：場上有落穴才會多看重護盾，但不知道在哪；埋落穴不會只衝著有護盾的對手 */
  const bot = (trap, soft) => { const s = make({ total: 2, pos: { 0: [45, 44, 43, B], 2: [B, B, B, B] }, give: { 0: ['hudun', 'huizhuan', 'luoxue'] } }); s.tj.trap[2] = trap; if (soft) s.tj.soft = true; return JSON.stringify(T.aiCard(T.veil(s, 0), 2, () => 0)); }; assert.equal(bot(47), bot(3), '位置換了，決定不變'); assert.equal(T.veil(go(), 0).tj.pit, true); assert.equal(T.veil(plain.s, 0).tj.pit, false); assert.ok(!JSON.stringify(T.veil(go(), 0).tj.trap).includes('14'));
  const dig = mark => { const s = make({ total: 2, pos: { 0: [B, B, B, B], 2: [30, B, B, B] }, give: { 0: ['luoxue'] } }); s.tj.mark[2][0] = mark; s.tj.sh[2][0] = mark ? 3 : 0; return (T.aiCard(T.veil(s, 0), 2, () => .5) || {}).c; }; assert.deepEqual([dig(''), dig('hudun')], ['luoxue', undefined]);
  ok('卡 #327：護盾擋落穴（護盾照常倒數、落穴留在原地、不透露位置）；沒護盾與到期後照常；同歸仍不擋；退散同理');
}
{ // 卡 #329：攻擊方有沒有護盾，踩人的結果都一樣
  const s = make({ pos: { 0: [10, B, B, B], 1: [1, 30, B, B] }, give: { 0: ['hudun'] } }); let u = use(s, { c: 'hudun', t: 0 }).s; while (u.turn !== 0) u = { ...T.pass({ ...u, pos: { ...u.pos, [u.turn]: [HOME, B, B, B] }, die: 3 }).s, pos: u.pos }; assert.deepEqual([u.tj.mark[0][0], u.tj.sh[0][0]], ['hudun', 2]); const r = step(u, 4, 0); assert.deepEqual([r.cap, r.bump, r.again, r.s.turn, r.s.pos[0][0], r.s.pos[1][0], r.s.tj.mark[0][0]], [[[1, 0]], null, true, 0, 14, B, 'hudun'], '真的用卡再踩：綠棋回家、再一回合，護盾還在');
  let z = 7, hits = 0; const R = k => (z = z * 48271 % 2147483647) % k, key = r => JSON.stringify([r.cap, r.tong, r.spared, r.again, r.bump, r.s.pos]);
  for (let i = 0; i < 6000; i++) { const g = make({ pos: Object.fromEntries([0, 1, 2, 3].map(p => [p, [0, 1, 2, 3].map(k => R(4) ? k * 13 + R(13) : B)])) }); for (const p of [1, 2, 3]) for (let t = 0; t < 4; t++) { if (!R(5)) { g.tj.mark[p][t] = R(2) ? 'hudun' : 'tonggui'; g.tj.sh[p][t] = 2; } if (!R(9)) g.tj.air[p][t] = 2; } g.die = 1 + R(6); const ms = T.legal(g); if (!ms.length) continue; const t = ms[R(ms.length)], h = JSON.parse(JSON.stringify(g)); h.tj.mark[0][t] = 'hudun'; h.tj.sh[0][t] = 2; const a = T.move(g, t), b = T.move(h, t); assert.equal(key(a), key(b)); hits += b.cap.length; } assert.ok(hits > 300, hits); ok('卡 #329：自己有護盾照樣踩人回家、再一回合；六千個局面和沒護盾時完全相同');
}
{ // 卡 #331：踩到護盾反彈
  const sh = (s, ...l) => { for (const [p, t, m = 'hudun'] of l) { s.tj.mark[p][t] = m; s.tj.sh[p][t] = 3; } return s; }, at = (p, a) => (a - E.START[p] + 52) % 52, foe = (s, p, t, a) => { s.pos[p][t] = at(p, a); return s; }, out = r => [r.bump, r.to, r.cap, r.trap, r.tong, r.again], from = pos => make({ pos: { 0: pos } });
  /* 基本：彈回上一格，被擋的那一格什麼都不觸發（同格的落穴、另一家沒護盾的棋） */
  let s = sh(foe(from([10, B, B, B]), 1, 0, 14), [1, 0]); assert.deepEqual(out(step(s, 4, 0)), [14, 13, [], false, false, false]); assert.equal(step(s, 4, 0).s.pos[1][0], at(1, 14)); assert.equal(step(s, 4, 0).s.turn, 1); s.tj.trap[2] = 14; foe(s, 3, 0, 14); { const r = step(s, 4, 0); assert.deepEqual([out(r), r.s.tj.trap[2], r.s.pos[3][0]], [[14, 13, [], false, false, false], 14, at(3, 14)]); }
  /* 彈回的那一格：落穴、敵棋、同歸照常；自己有護盾就不怕落穴；擲 6 照樣再一回合 */
  const base = () => sh(foe(from([10, B, B, B]), 1, 0, 14), [1, 0]); s = base(); s.tj.trap[3] = 13; { const r = step(s, 4, 0); assert.deepEqual([out(r), r.s.pos[0][0], r.s.tj.trap[3]], [[14, 13, [], true, false, false], B, null]); } sh(s, [0, 0]); { const r = step(s, 4, 0); assert.deepEqual([out(r), r.s.pos[0][0], r.s.tj.trap[3]], [[14, 13, [], false, false, false], 13, 13]); }
  s = foe(base(), 2, 0, 13); { const r = step(s, 4, 0); assert.deepEqual([out(r), r.s.pos[2][0], r.s.turn], [[14, 13, [[2, 0]], false, false, true], B, 0], '踩回家、再一回合'); } sh(s, [2, 0, 'tonggui']); { const r = step(s, 4, 0); assert.deepEqual([out(r), r.s.pos[0][0], r.s.pos[2][0]], [[14, 13, [[2, 0]], false, true, false], B, B]); } s = foe(base(), 2, 0, 13); s.tj.trap[3] = 13; { const r = step(s, 4, 0); assert.deepEqual([out(r), r.s.pos[0][0], r.s.pos[2][0]], [[14, 13, [[2, 0]], true, false, true], B, B], '敵棋和落穴都算，和平常停在那格一樣'); } s = sh(foe(from([10, B, B, B]), 1, 0, 16), [1, 0]); assert.deepEqual(out(step(s, 6, 0)), [16, 15, [], false, false, true]);
  /* 彈回的那一格又是護盾、或站著自己的棋：再往回；最多退回原地，每一步都會停 */
  s = sh(foe(base(), 2, 0, 13), [2, 0]); assert.deepEqual(out(step(s, 4, 0)), [14, 12, [], false, false, false]); s.pos[0][1] = 12; assert.deepEqual(out(step(s, 4, 0)), [14, 11, [], false, false, false]); sh(foe(s, 3, 0, 11), [3, 0]); assert.deepEqual(out(step(s, 4, 0)), [14, 10, [], false, false, false]); assert.equal(step(s, 4, 0).s.turn, 1, '退回原地也算走過，換人');
  s = sh(foe(from([13, B, B, B]), 1, 0, 14), [1, 0]); assert.deepEqual(out(step(s, 1, 0)), [14, 13, [], false, false, false], '走 1 格就是原地'); s.tj.trap[2] = 13; assert.equal(step(s, 1, 0).trap, true, '原地的落穴照常觸發'); s.tj.trap[2] = null; sh(foe(s, 2, 0, 13), [2, 0]); assert.deepEqual([out(step(s, 1, 0)), step(s, 1, 0).spared], [[14, 13, [], false, false, false], 1], '原地本來就同格的護盾棋：維持共存');
  /* 起點、外圈尾端、終點通道 */
  s = sh(foe(from([12, B, B, B]), 2, 0, 14), [2, 0]); foe(s, 1, 0, 13); assert.deepEqual(out(step(s, 2, 0)), [14, 13, [[1, 0]], false, false, true], '彈回別人的起點：起點不是安全格，照常踩人'); s = sh(foe(from([B, 5, B, B]), 1, 0, 0), [1, 0]); { const r = step(s, 6, 0); assert.deepEqual([out(r), r.from, r.s.pos[0][0], r.s.turn], [[0, B, [], false, false, true], B, B, 0], '出發時起點有護盾：退回基地，擲 6 照樣再擲'); } const gold = sh(foe(make({ rush: true, pos: {} }), 1, 0, 0), [1, 0]); assert.equal(T.rush(gold), true); { const r = step(gold, 6, 0); assert.deepEqual([out(r), r.s.turn], [[0, B, [], false, false, false], 1], '即刻出發也一樣，之後換人'); }
  s = sh(foe(from([48, B, B, B]), 1, 0, 50), [1, 0]); assert.deepEqual(out(step(s, 2, 0)), [50, 49, [], false, false, false]); assert.deepEqual(out(step(s, 3, 0)), [null, 51, [], false, false, false], '進通道的不受影響'); s = sh(foe(from([E.RIM, B, B, B]), 1, 0, 0), [1, 0]); assert.deepEqual(out(step(s, 1, 0)), [0, E.RIM, [], false, false, false], '衝過頭的那一格也能彈回');
  /* 不反彈：爆點那一步、出國的護盾棋、路過、退散、第 1～6 版的連線局 */
  s = sh(foe(from([10, B, B, B]), 1, 0, 18), [1, 0]); s.tj.mod[0] = 'baodian'; assert.deepEqual([out(step(s, 1, 0)), step(s, 1, 0).spared], [[null, 18, [], false, false, false], 1]); s = base(); s.tj.air[1][0] = 2; assert.deepEqual([out(step(s, 4, 0)), step(s, 4, 0).spared], [[null, 14, [], false, false, false], 1]); assert.equal(step(base(), 5, 0).to, 15); s = base(); s.tj.soft = true; assert.deepEqual([out(step(s, 4, 0)), step(s, 4, 0).spared], [[null, 14, [], false, false, false], 1]);
  /* 亂局面：一定停得下來；停下的地方不會有自己的棋，除了原地也不會和場上的護盾棋同格 */
  let z = 11, n = 0; const R = k => (z = z * 48271 % 2147483647) % k; for (let i = 0; i < 8000; i++) { const g = make({ pos: Object.fromEntries([0, 1, 2, 3].map(p => [p, [0, 1, 2, 3].map(k => R(5) ? (R(9) + k * 9 + 52 - 13 * p) % 51 : B)])) }); for (const p of [1, 2, 3]) for (let t = 0; t < 4; t++) if (R(2)) sh(g, [p, t]); g.die = 1 + R(6); const ms = T.legal(g); if (!ms.length) continue; const t = ms[R(ms.length)], r = T.move(g, t); if (r.bump == null) continue; n++; if (r.to < 0 || r.to === r.from) continue; assert.ok(![0, 1, 2, 3].some(k => k !== t && g.pos[0][k] === r.to)); for (const p of [1, 2, 3]) for (let k = 0; k < 4; k++) assert.ok(!(g.tj.mark[p][k] === 'hudun' && E.abs(p, g.pos[p][k]) === E.abs(0, r.to))); } assert.ok(n > 800, n);
  /* 電腦：會挑彈回去剛好踩到人的走法；不把「彈回基地」當成出發；知道護盾後一格可能被彈回來的棋踩到，會多看重那裡的護盾 */
  s = foe(base(), 2, 0, 13); s.pos[0][1] = 20; s.die = 4; for (const lv of [1, 2]) assert.equal(T.think(T.veil(s, 0), lv, () => .5), 0); s = sh(foe(from([B, 22, B, B]), 1, 0, 0), [1, 0]); s.die = 6; for (const lv of [1, 2]) assert.equal(T.think(T.veil(s, 0), lv, () => .5), 1);
  const near = on => { const s = make({ pos: { 0: [45, B, B, B], 1: [at(1, 46), B, B, B], 2: [at(2, 40), at(2, 41), B, B] }, give: { 0: ['hudun'] } }); if (on) sh(s, [1, 0]); return T.risk(T.veil(s, 0), 0, 0); }; assert.ok(near(true) > near(false));
  ok('卡 #331：踩護盾彈回上一格；那格的落穴、敵棋、同歸照常；護盾或自己的棋再往回，最多退回原地或基地；爆點、出國、舊版房間不反彈');
}
{ // 卡 #332：爆點指定的是玩家，和護盾無關；出國指定的是棋子，別人的護盾棋不能選
  const mk = (give, who = [[1, 0]]) => { const s = make({ pos: { 0: [10, 20, B, B], 1: [3, 30, B, B], 2: [8, B, B, B] }, give: { 0: give } }); for (const [p, t] of who) { s.tj.mark[p][t] = 'hudun'; s.tj.sh[p][t] = 3; } return s; }, rolled = (s, raw = 1) => { while (s.turn !== 1) s = idle(s, 1); return roll(s, raw); };
  /* 有護盾棋的玩家照樣可以被爆點，護盾棋和其他棋都能用那顆骰子走，護盾還在 */
  let s = mk(['baodian']); assert.deepEqual(T.targets(s, 'baodian'), [0, 1, 2, 3]); { const r = rolled(use(s, { c: 'baodian', p: 1 }).s); assert.deepEqual([r.die, r.tj.ram[1], T.legal(r), T.land(r, 0), T.land(r, 1)], [8, true, [0, 1], 11, 38]); const m = T.move(r, 0); assert.deepEqual([m.s.pos[1], m.s.tj.mark[1][0], m.s.tj.ram[1]], [[11, 30, B, B], 'hudun', false]); }
  /* 只有護盾棋能動時也可以被爆點，那一枚照樣要走，也照樣衝過終點入口；出國中的護盾棋不影響指定 */
  s = mk(['baodian']); s.pos[1] = [45, B, B, HOME]; assert.ok(T.targets(s, 'baodian').includes(1)); { const r = rolled(use(s, { c: 'baodian', p: 1 }).s), m = T.move(r, 0); assert.deepEqual([T.legal(r), m.over, m.to, m.s.pos[1][0], m.s.tj.mark[1][0]], [[0], true, 1, 1, 'hudun']); } s.tj.air[1][0] = 2; assert.ok(T.targets(s, 'baodian').includes(1));
  /* 任何局面、任何人：有沒有護盾，爆點能指定誰、每一枚走到哪裡都完全相同 */
  { let z = 9; const R = k => (z = z * 48271 % 2147483647) % k; for (let i = 0; i < 3000; i++) { const g = make({ pos: Object.fromEntries([0, 1, 2, 3].map(p => [p, [0, 1, 2, 3].map(k => R(3) ? k * 13 + R(13) : B)])), give: { 0: ['baodian'] } }), h = JSON.parse(JSON.stringify(g)); for (const p of [0, 1, 2, 3]) for (let t = 0; t < 4; t++) if (R(2)) { h.tj.mark[p][t] = 'hudun'; h.tj.sh[p][t] = 2; } assert.deepEqual(T.targets(h, 'baodian'), T.targets(g, 'baodian')); for (const x of [g, h]) { x.die = 8 + i % 3; x.tj.roll = 'baodian'; x.tj.ram[0] = i % 2 > 0; } assert.deepEqual(T.legal(h), T.legal(g)); for (const t of T.legal(g)) { const a = T.move(g, t), b = T.move(h, t); assert.deepEqual([b.to, b.over, b.cap, b.bump, b.spared], [a.to, a.over, a.cap, a.bump, a.spared]); } } }
  /* 護盾的其他效果不變：爆點走過來的護盾棋一樣抗落穴；一般骰踩到它一樣反彈 */
  s = mk(['baodian']); s.tj.trap[2] = E.abs(1, 11); { const m = T.move(rolled(use(s, { c: 'baodian', p: 1 }).s), 0); assert.deepEqual([m.trap, m.s.pos[1][0], m.s.tj.trap[2]], [false, 11, E.abs(1, 11)]); } s = mk([]); s.pos[0][0] = E.abs(1, 3) - 2; { const m = step(s, 2, 0); assert.deepEqual([m.bump, m.to, m.s.pos[1][0]], [E.abs(1, 3), E.abs(1, 3) - 1, 3]); }
  /* 出國：別人的護盾棋不能選，同一家沒護盾的可以；護盾到期就可以；烏龜、跳過不看護盾 */
  s = mk(['chuguo', 'wugui', 'tiaoguo']); assert.deepEqual(T.picks(s, 'chuguo'), [{ p: 0, t: 0 }, { p: 0, t: 1 }, { p: 1, t: 1 }, { p: 2, t: 0 }]); no(s, { c: 'chuguo', p: 1, t: 0 }, 'BAD_TOK'); assert.equal(use(s, { c: 'chuguo', p: 1, t: 1 }).s.tj.air[1][1], 3); { const x = JSON.parse(JSON.stringify(s)); x.tj.mark[1][0] = ''; assert.ok(T.picks(x, 'chuguo').some(q => q.p === 1 && q.t === 0)); } const only = make({ pos: { 1: [5, B, B, B] }, give: { 0: ['chuguo'] } }); only.tj.mark[1][0] = 'hudun'; only.tj.sh[1][0] = 3; no(only, { c: 'chuguo', p: 1, t: 0 }, 'NO_TOK'); assert.equal(use(s, { c: 'wugui', p: 1 }).s.tj.mod[1], 'wugui'); assert.ok(T.targets(s, 'tiaoguo').includes(1));
  /* 自己：爆點、出國都可以；爆點走到別人的護盾棋是共存、不反彈 */
  s = mk(['baodian', 'chuguo'], [[0, 0], [2, 0]]); s.pos[2][0] = E.abs(0, 18) - 26 + 52; { const r = use(s, { c: 'baodian', p: 0 }).s, m = step(r, 1, 0); assert.deepEqual([r.tj.mod[0], r.tj.ram[0], T.legal(roll(r, 1))], ['baodian', false, [0, 1]]); assert.deepEqual([m.to, m.bump, m.cap, m.spared, m.s.tj.mark[0][0]], [18, null, [], 1, 'hudun']); } { const r = use(s, { c: 'chuguo', t: 0 }).s; assert.deepEqual([r.tj.air[0][0], r.tj.mark[0][0]], [3, 'hudun']); }
  /* 線上重播同一套判定；第 1～6 版的連線局出國照舊 */
  s = mk(['baodian', 'chuguo']); const old = { ...s, tj: { ...s.tj, soft: true } }; assert.equal(T.step(s, 'x', () => 1, { c: 'chuguo', p: 1, t: 0 }), null); assert.ok(T.step(old, 'x', () => 1, { c: 'chuguo', p: 1, t: 0 })); assert.ok(T.step(s, 'x', () => 1, { c: 'baodian', p: 1 })); const r1 = rolled(use(s, { c: 'baodian', p: 1 }).s); for (const t of ['0', '1']) assert.ok(T.step(r1, t, () => 1));
  /* 電腦：要不要對他用爆點，和護盾無關；出國不選護盾棋；用卡都合規則 */
  const bot = (c, foe, on) => { const s = make({ total: 2, pos: { 0: [c === 'chuguo' ? 40 : B, B, B, B], 2: foe }, give: { 0: [c] } }); if (on) { s.tj.mark[2][0] = 'hudun'; s.tj.sh[2][0] = 3; } const a = T.aiCard(T.veil(s, 0), 2, () => .3); return !!a && a.p === 2; }; assert.deepEqual([bot('chuguo', [12, B, B, B], false), bot('chuguo', [12, B, B, B], true)], [true, false]); for (const foe of [[45, B, B, B], [45, 44, B, B]]) assert.deepEqual([bot('baodian', foe, false), bot('baodian', foe, true)], [true, true]);
  let z = 5, n = 0, hit = 0; const R = k => (z = z * 48271 % 2147483647) % k; for (let i = 0; i < 4000; i++) { const c = i % 2 ? 'baodian' : 'chuguo', g = make({ pos: Object.fromEntries([0, 1, 2, 3].map(p => [p, i % 2 ? (p ? [38 + R(6), 44 + R(6), R(2) ? 52 : B, B] : [50, B, B, B]) : [0, 1, 2, 3].map(k => R(3) ? k * 13 + R(12) : B)])), give: { 0: [c] } }), bare = JSON.parse(JSON.stringify(g)); for (const p of [1, 2, 3]) if (R(3)) { if (g.pos[p][0] < 0) g.pos[p][0] = bare.pos[p][0] = 2; g.tj.mark[p][0] = 'hudun'; g.tj.sh[p][0] = 3; } const ai = s => { let y = i + 1; return T.aiCard(T.veil(s, 0), i % 3, () => (y = y * 48271 % 2147483647) / 2147483647); }, a = ai(g); if (c === 'baodian') assert.deepEqual(a, ai(bare), '爆點的決定和護盾無關'); if (!a || a.p === 0) continue; n++; assert.ok(T.card(g, a).ok); if (c === 'chuguo') assert.notEqual(g.tj.mark[a.p][a.t], 'hudun'); else if (g.tj.mark[a.p][0] === 'hudun') hit++; } assert.ok(n > 200 && hit > 50, [n, hit].join());
  ok('卡 #332：爆點和護盾無關，有護盾棋照樣被指定、護盾棋照樣走；抗落穴、反彈、出國限制不變；電腦與線上重播一致');
}
{ // 同歸
  const s = use(make({ pos: { 0: [16, B, B, B], 1: [0, 30, B, B] }, give: { 0: ['tonggui', 'hudun', 'tonggui'] } }), { c: 'tonggui', t: 0 }).s, r = step(s, 3, 0); assert.deepEqual([r.tong, r.cap, r.s.pos[0][0], r.s.pos[1], r.again, r.s.tj.mark[0][0]], [true, [[0, 0]], B, [B, 30, B, B], false, '']);
  assert.equal(T.rounds(s, 0, 0), 5); let me = s, left = []; for (let i = 0; i < 6; i++) { do me = idle(me, 5); while (me.turn !== 0); left.push(T.rounds(me, 0, 0)); if (me.tj.offer) me = T.pick(me, 0).s; } assert.deepEqual(left, [4, 3, 2, 1, 0, 0], '五回合後到期'); assert.equal(me.tj.mark[0][0], '');
  const fixed = make({ pos: { 0: [16, B, B, B], 1: [B, 30, B, B] } }); fixed.tj.mark[0][0] = 'tonggui'; let f = fixed; for (let i = 0; i < 7; i++) do f = idle(f, 1); while (f.turn !== 0); assert.equal(f.tj.mark[0][0], 'tonggui', '改版前掛上的（沒有期限）照舊一直掛著');
  me = s; while (me.turn !== 0) me = idle(me, 5); assert.equal(me.tj.mark[0][0], 'tonggui'); no(me, { c: 'hudun', t: 0 }, 'NO_TOK'); const lane = make({ pos: { 0: [48, B, B, B] } }); lane.tj.mark[0][0] = 'tonggui'; assert.equal(step(lane, 5, 0).s.tj.mark[0][0], '', '進終點通道就卸下');
  ok('同歸：被踩時兩枚一起回家、沒有擊飛獎勵；不能和護盾掛同一枚');
}
{ // 卡 #320：出國中的棋不參與踩棋判定；身上的護盾、同歸照常倒數
  const go = (mark, away, low) => { const s = make({ pos: { 0: [14, B, B, B], 1: [3, 30, B, B] } }); if (mark) { s.tj.mark[1][0] = mark; s.tj.sh[1][0] = 3; } if (away) s.tj.air[1][0] = 2; if (low) s.tj.low = true; return step(s, 2, 0); };
  const r = go('tonggui', true); assert.deepEqual([r.tong, r.cap, r.spared, r.again, r.s.pos[0][0], r.s.pos[1], r.s.tj.mark[1][0], r.s.tj.air[1][0]], [false, [], 1, false, 16, [3, 30, B, B], 'tonggui', 1], '同歸＋出國被走到同一格：不觸發、踩不到，兩枚共存');
  const t = go('tonggui', false); assert.deepEqual([t.tong, t.cap, t.s.pos[0][0], t.s.pos[1][0]], [true, [[1, 0]], B, B], '同歸＋正常在場：照常觸發'); const a = go('', true); assert.deepEqual([a.cap, a.s.pos[1][0], a.s.pos[0][0], a.again], [[], 3, 16, false], '只有出國：踩不到'); const n = go('', false); assert.deepEqual([n.cap, n.s.pos[1][0], n.again], [[[1, 0]], B, true], '正常的棋照常擊飛');
  const six = go('tonggui', true, true); assert.deepEqual([six.tong, six.s.pos[1][0]], [true, B], '第 6 版開的連線局照當時的規則打完');
  /* 倒數不暫停：先掛標記再出國，兩邊一起倒數；護盾會在國外到期，同歸回來時剩下的回合照常有效 */
  for (const [mark, len, left] of [['hudun', T.SHIELD, [[2, 3], [1, 2], [0, 1], [0, 0]]], ['tonggui', T.FUSE, [[4, 3], [3, 2], [2, 1], [1, 0]]]]) {
    let s = use(make({ pos: { 0: [16, B, B, B], 1: [B, 30, B, B] }, give: { 0: [mark, 'chuguo'] } }), { c: mark, t: 0 }).s; assert.equal(T.rounds(s, 0, 0), len); const seen = []; while (s.turn !== 0) s = idle(s, 1); s = use(s, { c: 'chuguo', t: 0 }).s; seen.push([T.rounds(s, 0, 0), T.abroad(s, 0, 0)]);
    for (let i = 0; i < 3; i++) { do s = idle(s, 1); while (s.turn !== 0); if (s.tj.offer) s = T.pick(s, 0).s; seen.push([T.rounds(s, 0, 0), T.abroad(s, 0, 0)]); } assert.deepEqual(seen, left, mark + '：[標記剩幾回合, 還要出國幾回合]');
    if (mark === 'tonggui') { s = JSON.parse(JSON.stringify(s)); s.turn = 1; s.pos[1][1] = 0; s.tj.offer = null; const back = step(s, 3, 1); assert.deepEqual([back.tong, back.s.pos[0][0], back.s.pos[1][1]], [true, B, B], '回國後同歸還沒到期，被踩照常觸發'); }
  } ok('卡 #320：出國的棋踩不到、不觸發同歸；正常在場的同歸照常觸發；出國期間護盾與同歸照常倒數');
}
{ // 卡 #322：隱身
  const P = { 0: [16, 30, B, HOME], 1: [0, 20, 52, B], 2: [5, B, B, B], 3: [8, B, B, B] }, s = use(make({ pos: P, give: { 0: ['yinshen', 'yinshen'], 1: ['chuguo', 'baodian', 'wugui'], 2: ['tiaoguo', 'tuisan', 'luoxue'] } }), { c: 'yinshen' }).s; assert.deepEqual([s.turn, s.tj.hide, s.pos], [1, { 0: 3, 1: 0, 2: 0, 3: 0 }, make({ pos: P }).pos], '用完換人、棋子不動');
  /* 看得到什麼：別人（含電腦）拿到的局面沒有他的位置與標記；自己的完整 */
  const m = JSON.parse(JSON.stringify(s)); m.tj.mark[0][0] = 'hudun'; m.tj.sh[0][0] = 2; m.tj.air[0][1] = 2; for (const f of [T.mask, T.veil]) { const v = f(m, 1); assert.deepEqual([v.pos[0], v.tj.mark[0], v.tj.sh[0], v.tj.air[0]], [[B, B, B, B], ['', '', '', ''], [0, 0, 0, 0], [0, 0, 0, 0]]); assert.deepEqual([v.pos[1], v.pos[2]], [P[1], P[2]]); assert.deepEqual([f(m, 0).pos[0], f(m, 0).tj.mark[0][0]], [P[0], 'hudun'], '自己看得到'); } assert.equal(T.mask(make({ pos: P }), 1).pos[0][0], 16, '沒有隱身時原樣');
  /* 不能指定：出國選不到他的棋，爆點、烏龜、跳過選不到他；自己指定自己可以 */
  assert.deepEqual(T.picks(s, 'chuguo').map(x => x.p), [1, 1, 2, 3]); no(s, { c: 'chuguo', p: 0, t: 0 }, 'BAD_TOK'); for (const c of ['baodian', 'wugui']) { assert.ok(!T.targets(s, c).includes(0)); no(s, { c, p: 0 }, 'BAD_TARGET'); } const two = { ...s, turn: 2 }; no(two, { c: 'tiaoguo', p: 0 }, 'BAD_TARGET'); assert.deepEqual(T.targets({ ...s, turn: 0 }, 'baodian').includes(0), true);
  const duo = use(make({ total: 2, pos: { 0: [16, B, B, B], 2: [5, B, B, B] }, give: { 0: ['yinshen'], 2: ['tiaoguo', 'chuguo'] } }), { c: 'yinshen' }).s; no(duo, { c: 'tiaoguo', p: 0 }, 'NO_TARGET');
  /* 照樣會被踩：擊飛、同歸、護盾都照平常判定 */
  const hit = step(s, 3, 0); assert.deepEqual([hit.cap, hit.again, hit.s.pos[0][0], hit.s.tj.hide[0]], [[[0, 0]], true, B, 3], '被踩回家，隱身還在'); const g = JSON.parse(JSON.stringify(s)); g.tj.mark[0][0] = 'tonggui'; g.tj.sh[0][0] = 5; assert.equal(step(g, 3, 0).tong, true); g.tj.mark[0][0] = 'hudun'; assert.deepEqual([step(g, 3, 0).cap, step(g, 3, 0).bump, step(g, 3, 0).to], [[], 3, 2], '隱身的護盾也會反彈'); g.tj.mark[0][0] = ''; g.tj.air[0][0] = 2; assert.deepEqual(step(g, 3, 0).cap, [], '隱身又出國：踩不到');
  /* 不透露位置：可以埋落穴的格子包含隱身的棋所在的格子；退散一律能用，隱身的棋也會後退 */
  assert.ok(T.cells(two).includes(16) && !T.cells(two).includes(E.abs(3, 8))); assert.ok(!T.cells({ ...s, turn: 0 }).includes(16), '自己的棋知道在哪'); const wind = use(two, { c: 'tuisan' }).s; assert.deepEqual(wind.pos[0], [13, 27, B, HOME]); const empty = use(make({ total: 2, pos: { 2: [5, B, B, B] }, give: { 0: ['yinshen'], 2: ['tuisan'] } }), { c: 'yinshen' }).s; assert.equal(T.blocked(empty, 'tuisan'), '', '對手全在基地也不擋，才看不出來'); assert.equal(T.blocked(make({ total: 2, turn: 2, give: { 2: ['tuisan'] } }), 'tuisan'), 'NO_BACK');
  /* 三回合：和護盾同一種算法，同一回合用會同時到期；被跳過也算；到期時報出是誰現身 */
  let a = s, b = use(make({ pos: P, give: { 0: ['hudun'] } }), { c: 'hudun', t: 1 }).s; const h = [], k = []; for (let i = 0; i < 3; i++) { do a = idle(a, 1); while (a.turn !== 0); do b = idle(b, 1); while (b.turn !== 0); h.push(a.tj.hide[0]); k.push(T.rounds(b, 0, 1)); } assert.deepEqual([h, k], [[2, 1, 0], [2, 1, 0]]); assert.deepEqual([a.tj.seen, T.hid(a, 0), T.mask(a, 1).pos[0]], [[0], false, a.pos[0]], '第三個回合開始時現身');
  let sk = JSON.parse(JSON.stringify(s)); sk.tj.skip[0] = true; while (sk.turn !== 3) sk = idle(sk, 1); sk = idle(sk, 1); assert.deepEqual([sk.turn, sk.tj.hide[0]], [1, 2]); const twice = { ...s, turn: 0 }; no(twice, { c: 'yinshen' }, 'HID');
  /* 改版前開的局：沒有 hide 這一欄，抽不到也用不了；存檔檢查 */
  const old = make({ give: { 0: ['yinshen'] } }); delete old.tj.hide; assert.ok(!T.pool(old).includes('yinshen')); assert.equal(T.pool(old).length, 10); assert.equal(T.card(old, { c: 'yinshen' }).ok, false); assert.ok(T.valid(old) && T.valid(s)); const bad = JSON.parse(JSON.stringify(s)); bad.tj.hide[0] = 4; assert.equal(T.valid(bad), false); assert.equal(T.valid(idle(old)), true);
  /* 電腦：被追兵盯上時會用；別人隱身時，選步與用卡都不會用到他的位置（位置怎麼換，決定都一樣） */
  const run = make({ total: 2, pos: { 0: [40, 38, B, B], 2: [11, 9, B, B] }, give: { 0: ['yinshen'] } }); assert.deepEqual(T.aiCard(T.veil(run, 0), 2, () => .5), { c: 'yinshen' }); let same = 0;
  for (let q = 0; q < 300; q++) { const hide = [[q % 50, (q * 7 + 1) % 50, B, 52], [B, B, B, B]].map(pos0 => { const x = make({ pos: { ...P, 0: pos0 }, give: { 2: ['chuguo', 'luoxue', 'baodian'].slice(q % 3) } }); x.turn = 2; x.tj.hide[0] = 2; let z = q; const rnd = () => (z = (z * 48271 + 11) % 2147483647) / 2147483647, c = T.aiCard(T.veil(x, 2), 2, rnd), y = roll(x, 1 + q % 6); if (c && c.p !== undefined) assert.notEqual(c.p, 0); return JSON.stringify([c, T.think(T.veil(y, 2), 2, rnd)]); }); assert.equal(hide[0], hide[1]); same++; } assert.equal(same, 300);
  ok('卡 #322 隱身：別人看不到、不能指定、照樣會被踩；三回合算法與護盾相同；電腦也不知道位置');
}
{ // 出國
  let s = make({ pos: { 0: [16, B, B, B], 1: [0, 30, B, B] }, give: { 0: ['chuguo'] } }); s = use(s, { c: 'chuguo', t: 0 }).s; const r = step(s, 3, 0); assert.deepEqual([r.cap, r.spared, r.s.pos[0][0], r.s.pos[1][0]], [[], 1, 16, 3]); s = r.s; let turns = 0;
  for (; ;) { if (s.turn === 0 && !s.tj.air[0][0]) break; if (s.tj.offer) s = T.pick(s, 0).s; if (s.turn === 0) { turns++; assert.ok(!T.legal(roll(s, 3)).includes(0), '在國外不能走'); assert.deepEqual(T.tokens(s, 'hudun'), []); } const x = roll(s, 1), ms = T.legal(x); s = ms.includes(1) && s.turn === 1 ? T.move(x, 1).s : ms.length ? T.move(x, ms.at(-1)).s : T.pass(x).s; }
  assert.equal(turns, 2, '用卡那回合加上接下來兩回合'); assert.deepEqual([s.tj.back, s.pos[0][0], s.pos[1][0], s.tj.tc[0]], [[[0, 0]], 16, 3, 4], '回到原格，和對手共存'); ok('出國：三回合不能動也踩不到，回來時不踩人');
}
{ // 出國送走別人的棋
  const s = make({ pos: { 0: [16, B, 52, B], 1: [5, 20, 53, HOME], 2: [7, B, B, B] }, give: { 0: ['chuguo', 'chuguo'] } }); s.tj.mark[1][1] = 'tonggui'; s.tj.mark[2][0] = 'hudun'; assert.deepEqual(T.picks(s, 'chuguo'), [{ p: 0, t: 0 }, { p: 1, t: 0 }, { p: 1, t: 1 }], '自己的在前；基地、終點通道、終點的不能選；有同歸的可以、別人有護盾的不行');
  assert.deepEqual(T.picks(s, 'hudun'), [{ p: 0, t: 0 }], '護盾仍然只能選自己的'); for (const a of [{ p: 1, t: 2 }, { p: 1, t: 3 }, { p: 3, t: 0 }, { p: 2, t: 1 }, { p: 9, t: 0 }, { p: 1 }]) no(s, { c: 'chuguo', ...a }, 'BAD_TOK');
  const r = use(s, { c: 'chuguo', p: 1, t: 0 }); assert.deepEqual([r.ev, r.ends, r.s.turn, r.s.tj.air[1], T.abroad(r.s, 1, 0), T.immune(r.s, 1)], [{ s: 0, c: 'chuguo', p: 1, t: 0 }, true, 1, [3, 0, 0, 0], 3, false], '輪到他，這是第一回合；不算指定型');
  let x = JSON.parse(JSON.stringify(r.s)), stuck = 0; /* 紅方會走到同一格，踩不到 */ for (; ;) { if (x.turn === 1 && !x.tj.air[1][0]) break; if (x.tj.offer) x = T.pick(x, 0).s; if (x.turn === 1) { stuck++; assert.ok(!T.legal(roll(x, 1)).includes(0)); assert.equal(T.abroad(x, 1, 0), 4 - stuck); } const y = roll(x, 1), ms = T.legal(y); x = ms.length ? T.move(y, ms[0]).s : T.pass(y).s; } assert.deepEqual([stuck, x.tj.back, x.pos[1][0]], [3, [[1, 0]], 5], '他的三個回合都不能動，之後回到原格');
  const far = use(make({ pos: { 3: [5, B, B, B] }, give: { 0: ['chuguo'] } }), { c: 'chuguo', p: 3, t: 0 }).s; assert.deepEqual([far.turn, far.tj.air[3][0], T.abroad(far, 3, 0), T.valid(far)], [1, 4, 3, true], '還沒輪到他時顯示 3；自己外圈沒有棋也能用'); no(make({ pos: { 1: [53, HOME, B, B] }, give: { 0: ['chuguo'] } }), { c: 'chuguo', p: 1, t: 0 }, 'NO_TOK');
  const old = make({ pos: { 0: [16, B, B, B], 1: [5, B, B, B] }, give: { 0: ['chuguo'] } }); old.tj.v1 = true; no(old, { c: 'chuguo', p: 1, t: 0 }, 'BAD_TOK'); assert.equal(use(old, { c: 'chuguo', t: 0 }).s.tj.air[0][0], 3); ok('出國送走別人的棋：外圈上誰的都行，他的三個回合都不能動；改版前的連線局只能選自己的');
}
{ // 電腦把出國用在誰身上
  const ai = (o, lv = 2) => { const s = make({ give: { 0: ['chuguo'] }, ...o }); return T.aiCard(T.veil(s, 0), lv, () => .5); }, chase = { 0: [40, B, 52, B], 2: [12, 3, B, B] }; // 黃方 12 在外圈第 38 格，紅方 40 在它前面 2 格
  assert.deepEqual(ai({ total: 2, pos: chase }), { c: 'chuguo', p: 2, t: 0 }, '送走追兵'); assert.deepEqual(ai({ total: 2, pos: { 0: [5, B, B, B], 2: [HOME, HOME, HOME, 45] } }), { c: 'chuguo', p: 2, t: 3 }, '對手只剩最後一枚：拖住他');
  const prey = make({ total: 2, pos: { 0: [36, 5, B, B], 2: [12, 3, B, B] }, give: { 0: ['chuguo'] } }); assert.equal(T.aiCard(T.veil(prey, 0), 2, () => .5), null, '快踩到的棋不送走');
  const gift = o => make({ total: 2, pos: { 0: [5, B, B, B], 2: [HOME, HOME, 45, B] }, give: { 0: ['chuguo'] }, ...o }); assert.ok(T.aiCard(T.veil(gift({}), 0), 2, () => .5)); assert.equal(T.aiCard(T.veil(gift({ rush: true }), 0), 2, () => .5), null, '送走會讓他即刻出發，就不送'); ok('電腦用出國：送走追兵、拖住快贏的人；不幫對手躲、不送他即刻出發');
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
