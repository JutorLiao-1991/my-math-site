/* 日式麻將的說明、日文播報、台麻玩家教學、測試模式：node tests/test_riichi_guide.cjs
   全部用正式規則核對：點數表逐格比對、教學每課照著做走得完、測試模式每個情境都走到該有的役。 */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), zlib = require('node:zlib'), path = require('node:path'), G = (f) => require(path.join(__dirname, '../games', f));
const C = G('riichi_core.js'), AI = G('riichi_ai.js'), I = G('riichi_info.js'), S = G('riichi_stage.js'), T = G('riichi_tutorial.js'), VO = G('riichi_voice.js'), A = G('riichi_audio.js');
let n = 0; const ok = (m) => console.log('ok ' + (++n) + ' ' + m);

/* ── 莊閒點數表：和規則核心對過答案的題庫逐題比 ── */
{
  const list = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(__dirname, 'data/riichi/crosscheck.json.gz')))), seen = new Set();
  const limitOf = (r) => (r.yakuman ? I.LIMITS[4 + r.yakuman] : I.LIMITS.slice(0, 5).filter((l) => r.han >= l[3]).pop());
  for (const { o, r } of list) {
    if (!r.points || (o.pay || []).length) continue; const dealer = (o.seatWind || 0) === 0, low = !r.yakuman && r.han < 5, x = low ? I.cell(r.han, r.fu, dealer) : I.limitCell(limitOf(r)[2], dealer), tag = JSON.stringify([r.han, r.fu, r.yakuman, dealer, o.ron || 'tsumo']);
    assert.ok(x, tag); if (o.ron) assert.equal(x.ron, r.points, tag);
    else { assert.equal(dealer ? x.child * 3 : x.child * 2 + x.parent, r.points, tag); const lose = r.pay.filter((v) => v < 0).map((v) => -v - 100 * (o.honba || 0)).sort((a, b) => a - b); assert.deepEqual(lose, dealer ? [x.child, x.child, x.child] : [x.child, x.child, x.parent], tag); }
    seen.add([low ? r.han : limitOf(r)[1], low ? r.fu : 0, dealer, !!o.ron].join());
  }
  let cells = 0; for (const d of [0, 1]) for (const f of I.FUS) for (const h of [1, 2, 3, 4]) if (I.cell(h, f, d)) cells++;
  for (const d of [0, 1]) { const h = I.pointsHTML(!!d); assert.equal((h.match(/data-do="pt:/g) || []).length, cells / 2); assert.ok(/莊家/.test(h) && /閒家/.test(h)); for (const w of ['滿貫', '跳滿', '倍滿', '三倍滿', '累計役滿', '役滿', '雙倍役滿', '三倍役滿', '四倍役滿', '五倍役滿', '六倍役滿']) assert.ok(h.includes('<th>' + w), w); }
  const mark = (at, d) => (I.pointsHTML(d, at).match(/class="on[^"]*"|<tr class="on"><th>([^<]+)/g) || []); assert.equal(mark({ han: 3, fu: 40, limit: '' }, false).length, 1); assert.equal(mark({ han: 4, fu: 40, limit: '滿貫' }, true).length, 1); assert.match(mark({ han: 7, fu: 30, limit: '跳滿' }, true)[0], /跳滿/); assert.match(I.pointsHTML(true, { han: 0, fu: 0, limit: '雙倍役滿', yakuman: 2 }), /雙倍役滿<\/b>榮和 96,000/); assert.match(I.pointsHTML(false, { han: 0, fu: 0, limit: '六倍役滿', yakuman: 6 }), /六倍役滿<\/b>榮和 192,000/); assert.match(mark({ yakuman: 6, limit: '六倍役滿' }, true)[0], /六倍役滿/);
  assert.ok(seen.size > 100, seen.size); ok(`莊閒點數表 ${cells} 格與滿貫以上：和 ${list.length} 題算點題庫一致（涵蓋 ${seen.size} 種組合）；結算時標出那一格`);
}

/* ── 日文播報 ── */
(async () => {
  const names = new Set(Object.values(C.YAKU).map((y) => y[0])); for (const [id, name] of Object.values(C.YAKU)) assert.match(VO.kana({ id, name }), /^[゠-ヿ ]+$/, name + ' 沒有讀音');
  for (const [h, l] of I.YK) for (const [name] of l) assert.ok(Object.values(C.YAKU).some((y) => y[1] === name || y[1].startsWith(name)), h + name);
  assert.equal(VO.speech({ id: 'dora', name: '寶牌', han: 3 }), 'ドラ サン'); assert.equal(VO.kana({ id: 'seat_wind', name: '自風 南' }), 'ジカゼ ナン');
  assert.equal(VO.total({ fu: 30, han: 3, limit: '', points: 3900 }), 'サンジュップ サンハン、3900点'); assert.equal(VO.total({ fu: 20, han: 10, limit: '倍滿', points: 24000 }), 'バイマン、24000点'); assert.equal(VO.total({ yakuman: 2, limit: '2 倍役滿', points: 64000 }), 'ダブルヤクマン、64000点');
  for (const f of I.FUS) assert.doesNotMatch(VO.total({ fu: f, han: 4, limit: '', points: 1 }), /符/); assert.deepEqual(VO.REC, {}, '還沒有真人錄音');
  /* 假的語音：記下唸了什麼 */
  const log = [], synth = { list: [{ lang: 'zh-TW' }, { lang: 'ja-JP', name: 'ja' }], speaking: false, pending: false, getVoices() { return this.list; }, speak(u) { this.speaking = true; if (u.volume !== 0) log.push(u); setTimeout(() => { this.speaking = false; if (u.onend) u.onend(); }, 1); }, cancel() { this.speaking = false; log.push('cancel'); } };
  globalThis.self = globalThis; globalThis.speechSynthesis = synth; globalThis.SpeechSynthesisUtterance = function (t) { this.text = t; }; delete require.cache[require.resolve('../games/riichi_voice.js')];
  const mod = G('riichi_voice.js'), V = (mod.create || VO.create)({ on: true }); assert.equal(V.able, true); V.unlock(); V.unlock();
  for (const k of ['riichi', 'chi', 'pon', 'kan', 'ron', 'tsumo']) await new Promise((r) => V.call(k, 2, { done: r })); const said = log.filter((x) => x.text); assert.deepEqual(said.map((x) => x.text), ['リーチ', 'チー', 'ポン', 'カン', 'ロン', 'ツモ']); assert.ok(said.every((x) => x.lang === 'ja-JP' && x.voice.name === 'ja'));
  log.length = 0; V.call('pon', 0); V.call('pon', 1); assert.notEqual(log.filter((x) => x.text)[0].pitch, log.filter((x) => x.text)[1].pitch, '四家聲音高低不同'); V.stop();
  let late = 0; V.say('ドラ', { done: () => { late = 1; } }); V.stop(); await new Promise((r) => setTimeout(r, 20)); assert.equal(late, 0, '停止後不會再接下一句');
  V.on = false; log.length = 0; const spoke = await new Promise((r) => V.say('ドラ', { done: r })); assert.equal(spoke, false); assert.equal(log.filter((x) => x.text).length, 0, '關掉就不唸，但照樣往下列'); V.on = true;
  synth.list = [{ lang: 'zh-TW' }]; assert.equal(V.able, false); assert.equal(await new Promise((r) => V.say('ドラ', { done: r })), false); assert.equal(log.filter((x) => x.text).length, 0, '沒有日文語音就不要用中文硬唸');
  ok(`日文播報：立直、吃、碰、槓、榮和、自摸與 ${names.size} 種役都有讀音，合計唸符番點；關閉或沒有日文語音時不唸也不卡住`);

  /* ── 台麻玩家的教學：照說明做，每課都走得完；做錯會被擋下來並說明 ── */
  const sums = []; let quizzes = 0;
  T.LESSONS.forEach((L, i) => {
    const tag = `第 ${i + 1} 課 ${L.name}`; assert.ok(L.cmp.length >= 2 && L.cmp.every((x) => x.length === 3 && x.every(Boolean)) && L.sum, tag);
    for (const q of [...(L.quiz || []), ...(L.quizAfter || [])]) { quizzes++; assert.ok(q.opts[q.a] && q.why && q.opts.length >= 2, q.q); }
    if (!L.scene) return assert.ok(L.quiz); let s = L.scene(), end = 0, guard = 0; const r = T.run(L, () => { end++; });
    while (!end && !s.result) {
      assert.ok(guard++ < 60, tag + ' 卡住'); const c = r.coach(s); assert.ok(c && c.say, tag); const x = L.steps[r.i];
      if (r.hold(s)) { assert.ok(c.ok, '要有「知道了」'); r.ok(s); continue; }
      if (x.tap) { assert.ok(C.optionsOf(s, 0).discard.some((p) => p.startsWith(x.tap))); assert.ok(r.tapped('z1').length > 5, '點錯要有提示'); assert.equal(r.tapped(x.tap), ''); continue; }
      const o = C.optionsOf(s, 0);
      if (o && !(s.riichi[0] && o.kind === 'turn' && !o.tsumo)) {
        const w = x.want; let a = { seat: 0, t: w.t };
        if (w.t === 'discard') { a.p = (w.riichi ? o.riichi : o.discard).find((p) => p.slice(0, 2) === w.p); assert.ok(a.p, tag + ' 沒有 ' + w.p); if (w.riichi) a.riichi = true; const other = o.discard.find((p) => p.slice(0, 2) !== w.p); assert.ok(r.gate(s, { t: 'discard', p: other }).length > 5, tag + ' 打錯牌要擋'); assert.equal(!r.gate(s, { t: 'riichi' }), !!w.riichi); } else { assert.ok(w.t === 'pass' || (w.t === 'pon' ? o.pon.length : o[w.t]), tag + ' 不能 ' + w.t); if (w.t === 'pon') a.m = o.pon[0]; if (w.t !== 'pass') assert.ok(r.gate(s, { t: 'pass' }), tag); }
        assert.equal(r.gate(s, a), '', tag); s = S.step(s, a); r.did(s, a); continue;
      }
      const who = C.waiting(s)[0]; s = S.step(s, who === 0 ? C.autoAction(s, 0) : r.bot(s, who));
    }
    if (s.result) { const w = s.result.winners; assert.equal(w.length, 1, tag); assert.equal(w[0].seat, 0, tag); sums.push(w[0].yaku.map((y) => y.name)); } assert.equal(r.i, L.steps.length, tag + ' 步驟沒走完');
  });
  assert.equal(T.LESSONS.length, 8); assert.deepEqual(sums[1], ['役牌 白']); assert.ok(sums[2].includes('立直') && sums[2].includes('一發')); assert.ok(sums[3].includes('立直') && sums[3].includes('門前清自摸和'));
  /* 小測驗的答案用規則核心驗證 */
  const Q = T.LESSONS[1].quiz, can = (q, riichi) => !!(C.score({ hand: 'm456p789s3452' + (q.meld ? ',' + (q.meld[0] === '吃' ? 'm1-23' : 'z666-') : 'm123'), ron: 's2-', riichi }) || { yaku: [] }).yaku.length;
  assert.deepEqual([can({ meld: Q[0].meld }, 0), can({ meld: Q[1].meld }, 0)].map((x) => (x ? '能' : '不能')), [Q[0], Q[1]].map((q) => q.opts[q.a]));
  const NM = { 一筒: 'p1', 八筒: 'p8', 九筒: 'p9', 東風: 'z1', 西風: 'z3', 白: 'z5', 發: 'z6' }; for (const q of T.LESSONS[4].quizAfter) assert.equal(NM[q.opts[q.a]], C.doraOf(q.hand), q.q);
   assert.equal(I.cell(3, 30, false).ron, 3900); assert.equal(I.cell(2, 30, false).ron, 2000); assert.equal(I.cell(4, 30, false).ron, 7700); assert.match(T.LESSONS[6].quiz[0].opts[T.LESSONS[6].quiz[0].a], /3,900/); assert.match(T.LESSONS[6].quiz[1].opts[T.LESSONS[6].quiz[1].a], /12,000/);
  ok(`台麻玩家教學 ${T.LESSONS.length} 課、${quizzes} 題小測驗：照說明做每課都走得完，做錯會擋下並說明，答案和規則一致`);

  /* ── 測試模式 ── */
  let s = null, queue = []; const st = globalThis.setTimeout; globalThis.setTimeout = (f) => { queue.push(f); return queue.length; }; globalThis.clearTimeout = () => { };
  const played = [], toasts = [], sayings = [], J = { audio: { play: (x) => { played.push(x); return true; }, hush() { }, music() { }, duck() { }, mood() { }, song() { } }, voice: { able: true, stop() { }, call: (k) => sayings.push(k), say: (t) => sayings.push(t) }, pref: { song: 'jpop' }, name: (p) => p, tile: (p) => `<i>${p}</i>`, mini: (l) => l.join(''), demo(g) { s = g; }, pause() { }, home() { }, toast: (m) => toasts.push(m), modal(h) { J.html = h; return { classList: { add() { } } }; }, get G() { return s; }, play(a) { s = S.step(s, a); } };
  globalThis.document = { querySelector: () => ({ hidden: false, scrollTop: 0 }) }; globalThis.window = { RiichiCore: C, RiichiStage: S, JutorRiichi: J, RiichiAudio: A, RiichiVoice: VO }; G('riichi_demo.js'); const D = window.RiichiDemo;
  const go = (k) => { queue = []; D.act('go:' + k); queue.forEach((f) => f()); }, me = (a) => J.play({ seat: 0, ...a });
  /** 照按鈕說明走到和牌：能和就和，能槓就槓，其餘打剛摸的 */
  const finish = () => { for (let i = 0; i < 14 && !s.result; i++) { const o = C.optionsOf(s, 0); if (!o) { const w = C.waiting(s)[0]; s = S.step(s, s.phase === 'call' ? { seat: w, t: 'pass' } : C.autoAction(s, w)); continue; } me(o.ron ? { t: 'ron' } : o.tsumo ? { t: 'tsumo' } : { t: 'kan', m: o.kan[0] }); } return s.result.winners.find((w) => w.seat === 0); };
  const covered = new Set(), yakuman = new Set(), limits = new Set();
  for (const [k, x] of Object.entries(D.SCENES)) { if (!x.want) continue; go(k); const w = finish(); assert.ok(w, k); const got = w.yaku.map((y) => y.name); for (const y of x.want) assert.ok(got.includes(y), `${x.name}：${got}`); w.yaku.forEach((y) => { covered.add(y.id); if (w.yakuman) yakuman.add(y.id); }); limits.add(w.limit); if (x.g === 'ym') assert.ok(w.yakuman || w.limit === '累計役滿', x.name); if (/（(\d+) 番）/.test(x.name)) assert.equal(w.han, +RegExp.$1, x.name); if (/(.)倍(?:：|）)/.test(x.name)) assert.equal(w.yakuman, ' 　雙三四五六'.indexOf(RegExp.$1), x.name); }
  assert.deepEqual([...new Set(Object.values(C.YAKU).map((y) => y[0]))].filter((id) => !covered.has(id)), [], '每種役都叫得出來'); for (const l of ['滿貫', '跳滿', '倍滿', '三倍滿', '累計役滿', '役滿', '雙倍役滿', '三倍役滿', '四倍役滿', '五倍役滿', '六倍役滿']) assert.ok(limits.has(l), l);
  const riichi = () => [0, 1, 2, 3].filter((i) => s.rivers[i].some((x) => x.r));
  go('riichi'); assert.ok(C.optionsOf(s, 0).riichi.includes('z7_')); me({ t: 'discard', p: 'z7_', riichi: true }); assert.deepEqual(riichi(), [0]); go('rival'); assert.deepEqual(riichi(), [3]); assert.equal(s.turn, 0); go('multi'); assert.deepEqual(riichi(), [2, 3]); assert.ok(C.optionsOf(s, 0).riichi.length, '自己也能立直');
  go('peek'); assert.equal(s.turn, 0); assert.ok(s.riichi[0] && !C.optionsOf(s, 0).tsumo); s = S.cut(s); while (s.turn !== 0) s = S.cut(s); assert.ok(C.optionsOf(s, 0).tsumo, '第二次摸到要的牌');
  go('chi'); assert.equal(C.optionsOf(s, 0).chi.length, 3); go('kan'); assert.ok(C.optionsOf(s, 0).kan.length); go('ankan'); assert.ok(C.optionsOf(s, 0).kan.length); go('pon'); me({ t: 'pon', m: C.optionsOf(s, 0).pon[0] }); s = S.cut(s, 'm2'); while (s.turn !== 0) s = S.cut(s); assert.ok(C.optionsOf(s, 0).kan.length, '摸到第四張可以加槓');
  for (const [k, p] of [['furiten', 's5'], ['noyaku', 'm7']]) { go(k); assert.equal(s.last.p.slice(0, 2), p, k); assert.ok(!(C.optionsOf(s, 0) || {}).ron, k); }
  go('double'); me({ t: 'ron' }); while (s.phase === 'call') { const w = C.waiting(s)[0]; J.play({ seat: w, ...AI.decide(C.viewOf(s, w), 'easy') }); } assert.equal(s.result.winners.length, 2);
  go('lose'); assert.deepEqual(C.waiting(s), [1]); J.play({ seat: 1, ...AI.decide(C.viewOf(s, 1), 'easy') }); assert.deepEqual([s.result.winners[0].seat, s.result.loser], [1, 0]); go('others'); assert.ok(s.turn === 1 && C.optionsOf(s, 1).tsumo); go('draw'); assert.equal(s.result.type, 'draw');
  ok(`測試模式 ${Object.keys(D.SCENES).length} 個情境都走到該有的結果：${covered.size} 種役全部叫得出來（役滿 ${yakuman.size} 種），滿貫到六倍役滿都有`);

  /* 自己配牌 */
  const tapAll = (l) => l.forEach((p) => D.act('mk:add:' + p)), can2 = () => /data-do="demo:mk:go" >/.test(J.html), say = () => J.html.match(/<p class="say">([\s\S]*?)<\/p>/)[1];
  D.act('tab:mk'); D.act('mk:clear'); assert.match(say(), /再選 13 張/); tapAll(S.tilesOf('m123m456p789s34s22')); assert.equal(say(), '聽 s2、s5。再選一張和牌張。'); tapAll(['s5']); assert.ok(can2()); assert.match(say(), /平和/);
  D.act('mk:set:riichi:1'); assert.ok(can2()); assert.match(say(), /立直/); D.act('mk:set:how:tsumo'); assert.match(say(), /門前清自摸和/); D.act('mk:go'); assert.ok(C.optionsOf(s, 0).tsumo); const w = finish(); assert.ok(w.yaku.some((y) => y.id === 'riichi')); D.act('t:again'); assert.ok(C.optionsOf(s, 0).tsumo, '重來');
  D.act('mk:clear'); tapAll(Array(6).fill('m1')); assert.equal((J.html.match(/demo:mk:del:/g) || []).length, 4, '一種牌最多四張'); D.act('mk:clear'); tapAll(['m0', 'm0', 'm5', 'm5', 'm5', 'm5']); assert.equal((J.html.match(/demo:mk:del:/g) || []).length, 4, '赤五也算一張五');
  for (const [k, x] of Object.entries(D.SCENES)) if (x.hand) { D.act('mk:from:' + k); assert.ok(can2(), `${k} 用範例配牌後可以直接和：${say()}`); }
  D.act('mk:clear'); tapAll(S.tilesOf('m147p258s369z1234')); assert.match(say(), /向聽/); assert.ok(!can2()); D.act('mk:free'); assert.equal(s.hands[0].replace(/_/g, '').match(/\d/g).length, 13); assert.equal(s.turn, 3, '閒家：上家先打'); D.act('mk:set:dealer:1'); D.act('mk:free'); assert.equal(s.turn, 0, '莊家：自己先打');
  /* 指定下一張 */
  go('riichi'); me({ t: 'discard', p: 'z7_', riichi: true }); s = S.passAll(s); D.act('t:s8'); assert.match(toasts.at(-1), /s8/); while (s.turn !== 0) s = S.cut(s); assert.ok(C.optionsOf(s, 0).tsumo, '指定的牌真的摸到了'); assert.deepEqual(s.wall.slice().sort(), C.fullTiles(s.rules.aka).slice().sort(), '牌山仍是 136 張，沒有多也沒有少');
  D.act('t:next'); assert.match(J.html, /我的下一張/); D.act('t:see'); assert.match(J.html, /下家/); assert.match(D.tools(), /demo:t:next/);
  ok('自己配牌：即時試算、張數上限、所有範例可直接和、照平常打；指定下一張會真的摸到，牌山張數不變');

  D.act('tab:snd'); const ids = [...J.html.matchAll(/data-do="demo:([^"]+)"/g)].map((x) => x[1]); played.length = 0; ids.filter((x) => /^(snd|say):/.test(x)).forEach((x) => D.act(x)); assert.ok(played.every((x) => A.SFX[x])); for (const x of ['draw', 'discard', 'chi', 'pon', 'kan', 'riichi', 'ron', 'tsumo', 'yakuman', 'stamp', 'rub', 'glint']) assert.ok(played.includes(x), x); assert.ok(sayings.includes('riichi') && sayings.includes('コクシムソウ') && sayings.length > 45); assert.equal(ids.filter((x) => /^mood:(jpop|wafu):\d/.test(x)).length, 8);
  let btns = 0; for (const t of ['ym', 'yk', 'fl']) { D.act('tab:' + t); btns += [...J.html.matchAll(/demo:go:/g)].length; } assert.equal(btns, Object.keys(D.SCENES).length); globalThis.setTimeout = st;
  ok('聲音分頁：兩首配樂各四段、全部音效、所有役的日文讀音都能點');
  console.log('Riichi guide checks passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
