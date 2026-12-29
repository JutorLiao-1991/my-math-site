/* 寫死腳本的一場（games/riichi_guided.js）：不用瀏覽器，照說明把三局打完，用規則核心確認每個情境真的發生。
   檢查：牌序固定而且是合法的 136 張、每個情境的條件、做錯會擋下並說明、沒有多餘的吃碰選項、點數和說明文字一致、每段都能直接跳到。 */
const assert = require('node:assert/strict');
const C = require('../games/riichi_core.js'), S = require('../games/riichi_stage.js'), T = require('../games/riichi_tutorial.js'), G = require('../games/riichi_guided.js');
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);
const plain = (h) => h.replace(/<[^>]+>/g, ''), base = (p) => p.slice(0, 2), opt = (s) => C.optionsOf(s, 0) || {};
const names = (w) => Object.fromEntries(w.yaku.map((y) => [y.name, y.han]));

/* ── 牌序 ── */
{
  const a = G.walls(), b = G.walls(); assert.equal(a.length, 3); assert.deepEqual(a, b, '每次都一樣');
  for (const w of a) { assert.deepEqual(w.slice().sort(), C.fullTiles({ m: 1, p: 1, s: 1 }).sort()); assert.ok(w.every((p) => /^[mps]\d$|^z[1-7]$/.test(p)), '沒有花牌'); }
  assert.deepEqual(G.start().rules, C.makeRules({ aka: { m: 1, p: 1, s: 1 }, length: 'east' }), '用正式規則，沒有特例'); assert.deepEqual(G.stateAt(9), G.stateAt(9));
  assert.deepEqual(G.STEPS.filter((x) => x.sc !== undefined).map((x) => x.sc), G.SCENES.map((_, i) => i), '每一段都有起點，順序照列表'); assert.equal(G.SCENES.length, 11);
  ok('三局牌序固定、各是合法的 136 張（沒有花牌），規則和正式對局相同');
}

/* ── 照說明從頭打到尾，記下走到每一段時的局面 ── */
const seen = {}, results = [], fast = []; let s = G.start(), ended = 0;
{
  const r = G.run(0, () => { ended++; }); let guard = 0;
  while (r.i < G.STEPS.length) {
    assert.ok(guard++ < 900, '卡住');
    if (s.phase === 'end') { results.push(s); s = S.step(s, { t: 'next' }); r.turned(s); continue; }
    const x = G.STEPS[r.i], c = r.coach(s), o = C.optionsOf(s, 0); assert.ok(c && c.say, '每一刻都有說明'); if (r.fast) fast.push(C.live(s));
    const now = x.ok ? r.hold(s) : !!G.wanted(s, x);
    if (now && !seen[r.i]) { seen[r.i] = s; assert.equal(c.say, x.say); } if (!now && x.say) assert.notEqual(c.say, x.say, '還沒發生就先說了：' + x.say);
    if (x.ok && r.hold(s)) { assert.ok(c.ok); assert.ok(r.gate(s, { t: 'discard', p: 'm1' }).length > 5, '看說明時不能亂打'); r.ok(s); continue; }
    const a = G.wanted(s, x);
    if (a) {
      assert.equal(r.gate(s, a), '', x.say);
      /* 其他選擇都要擋下來並說明原因 */
      const bad = o.kind === 'call' ? [...(o.ron ? [{ t: 'ron' }] : []), ...['chi', 'pon', 'kan'].flatMap((t) => o[t].map((m) => ({ t, m }))), { t: 'pass' }] : [...o.discard.map((p) => ({ t: 'discard', p })), ...o.riichi.map((p) => ({ t: 'discard', p, riichi: true })), ...(o.tsumo ? [{ t: 'tsumo' }] : [])];
      for (const q of bad) if (q.t !== a.t || (q.p && (base(q.p) !== base(a.p) || !!q.riichi !== !!a.riichi))) assert.ok(r.gate(s, { seat: 0, ...q }).length > 5, `${r.i} ${JSON.stringify(q)}`);
      assert.equal(!!r.gate(s, { t: 'riichi' }), !a.riichi); s = S.step(s, a); r.did(s, a); if (s.phase === 'end') results.push(s); if (r.i === G.STEPS.length) break; if (s.phase === 'end') { s = S.step(s, { t: 'next' }); r.turned(s); } continue;
    }
    /* 沒輪到腳本時，我只會是立直後自動打出剛摸的牌：不能突然多出吃碰槓和的選項 */
    if (o) assert.ok(o.kind === 'turn' && s.riichi[0] && !o.tsumo && !o.kan.length, `${r.i} 多了選項 ${JSON.stringify(o)}`);
    s = S.step(s, C.autoAction(s, C.waiting(s)[0]));
  }
  assert.equal(results.length, 3); for (const [i, x] of G.STEPS.entries()) assert.ok(x.fast || seen[i], `第 ${i} 步沒有發生：${x.say}`);
  ok(`照說明走完 ${G.STEPS.length} 步、${G.SCENES.length} 段、三局：每一步都真的發生，做錯會擋下並說明`);
}
const at = (k, d = 0) => seen[G.first(k) + d], says = (k, d = 0) => plain(G.STEPS[G.first(k) + d].say), waits = (x) => C.waits(x.hands[0].replace('*', '')).sort();

/* ── 每個情境的條件 ── */
{
  /* 1 開場 */
  let x = at(0); assert.equal(C.live(x), 69); assert.equal(S.tilesOf(G.HANDS[0].h[0]).length, 13); assert.match(says(0), /13 張.*沒有花牌/); assert.equal(C.doraOf(C.viewOf(x, 0).dora[0]), 'p5'); assert.match(says(0, 1), /五筒/);
  ok('1 開場：13 張、沒有花牌、不用補牌，寶牌指示牌四筒指的是五筒');
  /* 2 吃：真的可以吃，而且吃下去以後不能立直、湊齊也沒有役 */
  x = at(1); assert.equal(base(x.last.p), 'm1'); assert.equal(x.last.seat, 3); assert.equal(opt(x).chi.length, 1); assert.match(says(1), /不是門前清.*沒有役，不能和/);
  assert.equal(C.score({ hand: 'm567p34588s78,m1-23', ron: 's9-', seatWind: 0, roundWind: 0 }).points, 0, '吃了一二三萬，湊齊也沒有役'); assert.ok(C.score({ hand: 'm123567p34588s78', ron: 's9-', seatWind: 0, roundWind: 0, riichi: 1 }).points > 0, '不吃可以立直');
  const eaten = S.step(x, { seat: 0, t: 'chi', m: opt(x).chi[0] }); assert.deepEqual(opt(eaten).riichi, []); assert.equal(base(S.tilesOf(at(1, 1).hands[0]).at(-1)), 'm4', '過了以後自己摸到四萬');
  ok('2 上家打一萬可以吃；吃下去不能立直，湊齊也是 0 點');
  /* 3 立直後不能換牌 */
  x = at(2, 1); assert.ok(x.riichi[0]); assert.deepEqual(opt(x).discard, ['p0_'], '只能打剛摸的赤五筒'); assert.ok(x.hands[0].includes('5'), '手上有普通的五筒'); assert.equal(C.apply(x, { seat: 0, t: 'discard', p: 'p5' }).ok, false); assert.equal(at(2, 0).scores[0] - x.scores[0], 1000);
  ok('3 立直付 1,000 點；摸到赤五筒也只能打出去，不能換掉普通五筒');
  /* 4 振聽 */
  assert.deepEqual(waits(at(3)), ['s6', 's9']); assert.ok(at(3).rivers[0].some((q) => base(q.p) === 's9')); assert.ok(!at(3).rivers[0].some((q) => base(q.p) === 's6'));
  for (const [d, p] of [[0, 's9'], [1, 's6']]) { x = at(3, d); assert.equal(base(x.last.p), p); assert.ok(C.isFuriten(x, 0)); assert.ok(!opt(x).ron); assert.ok(C.score({ hand: x.hands[0], ron: p + '+', riichi: 1, seatWind: 0, roundWind: 0 }).points > 0, '牌型和役都夠，只差振聽'); assert.match(says(3, d), d ? /六索.*全部/ : /九索.*振聽/); }
  ok('4 九索、六索都湊得齊、也有役，但打過九索所以振聽，兩張都不能榮和');
  /* 5 流局 */
  const r1 = results[0]; assert.equal(r1.result.type, 'draw'); assert.deepEqual(r1.result.tenpai, [true, false, false, false]); assert.deepEqual(r1.result.delta, [3000, -1000, -1000, -1000]); assert.equal(r1.sticks, 1); assert.ok(r1.result.next.honba === 1 && r1.result.next.kyoku === 0); assert.equal(fast.at(-1), 0); assert.match(G.TALK[0], /3,000.*立直棒/);
  ok(`5 快轉 ${fast[0]} 張到流局：只有我聽牌，收 3,000 點；立直棒留在桌上，莊家連莊`);
  /* 6 本場與供託 */
  x = at(5); assert.deepEqual([x.dealer, x.honba, x.sticks], [0, 1, 1]); assert.match(says(5), /連莊.*1 本場.*300.*立直棒/);
  ok('6 第二局：連莊、1 本場、桌上有上一局的立直棒');
  /* 7 寶牌不是役 */
  x = at(6, 2); assert.equal(base(x.last.p), 'm3'); assert.deepEqual(waits(x), ['m3', 'm6']); assert.ok(!opt(x).ron); const no = C.score({ hand: x.hands[0], ron: 'm3+', seatWind: 0, roundWind: 0, dora: ['s7'] }); assert.equal(no.points, 0); assert.equal(C.score({ hand: x.hands[0], ron: 'm3+', riichi: 0, seatWind: 0, roundWind: 0, dora: ['s7'] }).yaku.length, 0); assert.equal(S.tilesOf(x.hands[0].split(',')[0]).filter((p) => p === 's8' || p === 'm0').length, 3, '手上 3 張寶牌');
  ok('7 三萬湊齊、手上 3 張寶牌，但沒有役，不能和');
  /* 8 食下、莊家 1.5 倍、收供託 */
  x = at(7); assert.ok(C.isFuriten(x, 0) || opt(x).kind === 'turn'); const w2 = results[1].result.winners[0], shut = C.score({ hand: 'm12340789p345s88', ron: 'm6=', seatWind: 0, roundWind: 0 }), kid = C.score({ hand: results[1].result.winners[0].hand, ron: 'm6=', seatWind: 1, roundWind: 0, dora: ['s7'] });
  assert.deepEqual(names(w2), { 一氣通貫: 1, 寶牌: 2, 赤寶牌: 1 }); assert.equal(names(shut)['一氣通貫'], 2, '沒吃是 2 番'); assert.deepEqual([w2.han, w2.fu, w2.points, kid.points], [4, 30, 11600, 7700]); assert.deepEqual(results[1].result.delta, [12900, 0, -11900, 0]); assert.equal(results[1].sticks, 0); assert.match(G.TALK[1], /2 番.*1 番.*4 番.*7,700.*11,600/);
  ok('8 吃過的一氣通貫 2 番變 1 番；莊家 11,600（閒家 7,700），另收 300 點本場與 1,000 點立直棒，放銃的人全付');
  /* 9 放過榮和 */
  x = at(8, 2); assert.equal(base(x.last.p), 's8'); assert.equal(opt(x).ron, true); assert.equal(C.isFuriten(x, 0), false); assert.equal(x.ippatsu ? !!x.ippatsu[0] : false, false, '一發已經過了'); const ron = S.passAll(S.step(x, { seat: 0, t: 'ron' })).result.winners[0], known = (o) => C.score({ hand: x.hands[0], riichi: 1, seatWind: 0, roundWind: 0, dora: ['p3'], ...o });
  assert.deepEqual([known({ ron: 's8=' }).han, known({ ron: 's8=' }).limit, known({ ron: 's8=' }).points], [5, '滿貫', 12000]); const self = known({ hand: 'm234067p23488s678' }); assert.deepEqual([self.han, self.limit, self.points], [6, '跳滿', 18000]); assert.match(says(8, 2), /5 番滿貫，12,000 點.*跳滿 18,000/); assert.ok(ron.points > 0);
  ok('9 可以榮和（5 番滿貫 12,000），故意放過拚自摸（6 番跳滿 18,000）');
  /* 10 立直振聽 */
  x = at(9); assert.equal(base(x.last.p), 's8'); assert.ok(C.isFuriten(x, 0)); assert.ok(!opt(x).ron); assert.ok(!x.rivers[0].some((q) => ['s5', 's8'].includes(base(q.p))), '不是因為自己打過'); assert.ok(x.rivers[0].length > at(8, 2).rivers[0].length, '中間自己打過牌，仍然振聽'); assert.match(says(9), /整局/);
  ok('10 同一張八索又出現：立直後放過一次，自己打過牌也不解除，不能榮和');
  /* 11 自摸 */
  x = at(10); assert.equal(opt(x).tsumo, true); assert.ok(C.isFuriten(x, 0)); const w3 = results[2].result.winners[0]; assert.equal(results[2].result.type, 'tsumo');
  assert.deepEqual(names(w3), { 立直: 1, 門前清自摸和: 1, 平和: 1, 斷么九: 1, 寶牌: 1, 赤寶牌: 1, 裏寶牌: 2 }); assert.deepEqual([w3.han, w3.limit, w3.points], [8, '倍滿', 24000]); assert.match(G.TALK[2], /立直、自摸、平和、斷么九各 1 番.*4 番.*8 番倍滿/); assert.ok(ron.points < w3.points, '放過榮和真的比較多點'); assert.deepEqual(results.at(-1).scores, [64500, 15800, 3900, 15800]);
  ok(`11 振聽也能自摸：立直、自摸、平和、斷么九＋寶牌 4 張＝8 番倍滿 24,000 點；當時榮和只有 ${ron.points}`);
}

/* ── 跳過、選段重看 ── */
{
  for (let k = 0; k < G.SCENES.length; k++) { const a = G.stateAt(G.first(k)); assert.equal(a.no, k < 5 ? 0 : k < 8 ? 1 : 2, G.SCENES[k]); assert.equal(G.sceneOf(G.first(k)), k); let t = a, guard = 0; const r = G.run(G.first(k)); while (r.i === G.first(k) && guard++ < 400) t = G.tick(t, r); assert.ok(r.i !== G.first(k), G.SCENES[k]); }
  assert.equal(G.RECAP.length, 10); assert.ok(G.RECAP.every((x) => x.length === 3)); assert.equal(T.LESSONS.length, 8, '原本的 8 課還在');
  for (const x of G.STEPS) if (x.say) assert.ok(plain(x.say).length <= 76, `說明太長：${plain(x.say).length} ${x.say}`);
  ok('11 段都能直接跳到，也能從任何一段往下打；說明都在 76 字以內');
}
console.log('Riichi guided match checks passed');
