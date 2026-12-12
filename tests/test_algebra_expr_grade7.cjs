const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const A = require('../junior/math/algebra_expr_core.js');

function seeded(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }
const P = (t, vn = 'x') => { const r = A.parseInput(t, vn); assert.ok(r.ok, `無法解析 ${t}：${r.error}`); return r; };
const same = (a, b, vn) => A.peq(P(a, vn).poly, P(b, vn).poly);
// 與出題程式無關的獨立算法：把題目文字直接交給 JavaScript 以浮點數求值
function flo(txt, vn, xv) {
  const js = txt.replace(/−/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/[\[{]/g, '(').replace(/[\]}]/g, ')');
  const j2 = js.replace(new RegExp(`(\\d|\\))\\s*(\\(|${vn})`, 'g'), '$1*$2').replace(new RegExp(`(${vn})\\s*(\\(|\\d)`, 'g'), '$1*$2').replace(/\)\s*\(/g, ')*(');
  return Function(vn, `"use strict"; return (${j2});`)(xv);
}

test('講義範例：化簡答案由程式算出（與使用者提供的答案一致）', () => {
  const cases = [['(-4)(-2x)', '8x'], ['-3x-6-5x-10', '-8x-16'], ['(3-6x)-(4x+10)', '-10x-7'], ['7(x-2)-3(-3x+5)', '16x-29'],
    ['(1/4)(-4x+8)-(3/2)(4x-2)', '-7x+5'], ['(3x-1)/3+(-x+3)/4', '(9x+5)/12'], ['(9x-2)(-0.4)', '-3.6x+0.8'], ['-3[2-(2x-1)]-5x', 'x-9']];
  for (const [q, a] of cases) assert.ok(same(q, a), `${q} 應等於 ${a}`);
});

test('講義範例：代入求值', () => {
  const at = (expr, vn, v) => A.pAt(P(expr, vn).poly, A.parseDec(String(v)));
  assert.ok(A.feq(at('-3x+2', 'x', 2), A.F(-4)));
  assert.ok(A.feq(at('4b-3', 'b', 3.5), A.F(11)));
  assert.ok(A.feq(A.pAt(P('(5/2)x-1').poly, A.F(-1, 2)), A.F(-9, 4)));
  assert.ok(A.feq(A.pAt(P('(9/5)x+32').poly, A.F(25)), A.F(77)));
  // A=3x-2, B=-4x+5, C=-9x-6, x=-1，求 -2A-(3B-4C)
  const expr = '-2(3x-2)-(3(-4x+5)-4(-9x-6))';
  assert.ok(A.feq(A.pAt(P(expr).poly, A.F(-1)), A.F(-5)));
});

test('等價形式都判對；沒化到最簡只提醒、不算答錯', () => {
  const q = { kind: 'simplify', vn: 'x', answer: P('(9x+5)/12').poly, mistakes: [] };
  for (const t of ['(9x+5)/12', '3/4x+5/12', '(3/4)x+5/12', '0.75x+5/12', '5/12+3/4x', '(9x+5)÷12', '３／４ｘ＋５／１２'])
    assert.equal(A.judge(q, t).kind, 'correct', t);
  for (const t of ['(18x+10)/24', '9x/12+5/12', '(9x+5)/12+0', '3/4x+5/12+x-x', '(9x)/12+5/12', '1.5x/2+5/12'])
    assert.equal(A.judge(q, t).kind, 'unsimplified', t);
  for (const t of ['(9x-5)/12', '3/4x', '14/12x']) assert.equal(A.judge(q, t).kind, 'wrong', t);
  assert.equal(A.judge(q, 'x*x').kind, 'invalid'); assert.equal(A.judge(q, '(9x+5').kind, 'invalid'); assert.equal(A.judge(q, '').kind, 'invalid'); assert.equal(A.judge(q, '9x+5÷12').kind, 'wrong');
  const q2 = { kind: 'simplify', vn: 'x', answer: P('-3.6x+0.8').poly, mistakes: [] };
  for (const t of ['-3.6x+0.8', '0.8-3.6x', '−3.6x + 0.8', '-18/5x+4/5', '-(18/5)x+4/5']) assert.equal(A.judge(q2, t).kind, 'correct', t);
  const q3 = { kind: 'simplify', vn: 'x', answer: P('x-9').poly, mistakes: [] };
  assert.equal(A.judge(q3, '1x-9').kind, 'unsimplified'); assert.equal(A.judge(q3, 'x-9').kind, 'correct'); assert.equal(A.judge(q3, '-9+x').kind, 'correct');
  const q4 = { kind: 'simplify', vn: 'a', answer: P('9a-8', 'a').poly, mistakes: [] };
  assert.equal(A.judge(q4, '9a−8').kind, 'correct'); assert.equal(A.judge(q4, '9A-8').kind, 'correct'); assert.equal(A.judge(q4, '9x-8').kind, 'invalid');
});

test('代入答案：整數、小數、最簡分數都可；未約分或寫成算式只提醒', () => {
  const q = { kind: 'value', val: A.F(-9, 4), mistakes: [] };
  for (const t of ['-9/4', '−9÷4', '-2.25']) assert.equal(A.judge(q, t).kind, 'correct', t);
  for (const t of ['-18/8', '5/2*(-1/2)-1', '-(9/4)']) assert.equal(A.judge(q, t).kind, 'unsimplified', t);
  assert.equal(A.judge(q, '9/4').kind, 'wrong'); assert.match(A.judge(q, '9/4').msg, /正負號/);
  assert.equal(A.judge(q, '2x').kind, 'invalid'); assert.equal(A.judge(q, '').kind, 'invalid'); assert.equal(A.judge({ kind: 'value', val: A.F(-4), mistakes: [] }, '-4').kind, 'correct');
});

test('常見錯誤提示：5x 不是 5+x、不同類項不合併', () => {
  const q = { kind: 'simplify', vn: 'x', answer: P('8x').poly, mistakes: [] };
  assert.match(A.judge(q, '8+x').msg, /不是 8 \+ x/); assert.match(A.judge(q, 'x+8').msg, /乘/);
  const q2 = { kind: 'simplify', vn: 'x', answer: P('3x+5').poly, mistakes: [] };
  assert.match(A.judge(q2, '8x').msg, /同類項/); assert.match(A.judge(q2, '8').msg, /同類項/);
  assert.match(A.judge(q2, '3x+4').msg, /常數項/); assert.match(A.judge(q2, '4x+5').msg, /係數/);
});

test('隨機題：答案、文字算式、獨立浮點驗算三者一致（每個題型×難度各 300 題）', () => {
  const rng = seeded(20261212), seen = new Set();
  for (const mode of ['simplify', 'value']) for (const t of A.TYPES[mode]) for (const L of t.levels) {
    const texts = new Set();
    for (let i = 0; i < 300; i++) {
      const q = A.makeQuestion(mode, L, t.id, rng); texts.add(q.text); const ctx = `${mode}/${t.id}/L${L}: ${q.text}`;
      assert.equal(q.type, t.id); assert.equal(q.level, L);
      if (mode === 'simplify') {
        const parsed = A.parseInput(q.text, q.vn); assert.ok(parsed.ok, ctx);
        assert.ok(A.peq(parsed.poly, q.answer), `${ctx}：文字算式與答案不一致`);
        for (const xv of [-3, -1.5, 0, 2, 4]) { const ex = q.answer.a.n / q.answer.a.d * xv + q.answer.b.n / q.answer.b.d; assert.ok(Math.abs(flo(q.text, q.vn, xv) - ex) < 1e-9, `${ctx} x=${xv}`); }
        assert.equal(A.judge(q, q.answerText).kind, 'correct', `${ctx} → ${q.answerText}`);
        assert.equal(A.judge(q, A.polyText(q.answer, 'single', q.vn)).kind, 'correct', ctx);
        assert.equal(A.judge(q, A.polyText(q.answer, 'frac', q.vn)).kind, 'correct', ctx);
        for (const m of q.mistakes) { assert.ok(Number.isInteger(m.poly.a.n) && Number.isInteger(m.poly.b.n), `${ctx}：錯誤模型不是有效數字`); assert.ok(!A.peq(m.poly, q.answer), ctx); const r = A.judge(q, A.polyText(m.poly, 'frac', q.vn)); assert.equal(r.kind, 'wrong', ctx); assert.equal(r.msg, m.msg, ctx); }
        if (q.expanded) { const ex = q.expanded.reduce((p, tm) => tm.v ? A.P(A.fadd(p.a, tm.c), p.b) : A.P(p.a, A.fadd(p.b, tm.c)), A.P(A.F(0), A.F(0))); assert.ok(A.peq(ex, q.answer), `${ctx}：展開式與答案不一致`); }
        assert.equal(q.hints.h3.length, 4); assert.deepEqual(q.hints.h3.map(s => s.label), ['先說觀念', '寫出列式', '展開整理', '回答所求']); assert.ok(q.hints.h3.every(s => s.html) && q.hints.h1 && q.hints.h2, ctx);
        assert.ok(q.answerHtml.length > 0 && Math.abs(q.answer.a.n) <= 999 && q.answer.a.d <= 60, ctx);
      } else {
        let expect;
        if (q.type === 'simsub') {
          const m = /^(.+)，當 (\w) = (.+?) 時，求 (.+?) 的值。$/.exec(q.text); assert.ok(m, ctx);
          let target = m[4]; for (const d of m[1].split('，')) { const [n, e] = d.split(' = '); target = target.replace(new RegExp(n, 'g'), `(${e})`); }
          expect = flo(target, m[2], flo(m[3], 'q', 0));
        } else if (q.type === 'formula') {
          const m = /(?:為|華氏 =) ([^。]+)。當.*?(\w) = (.+?) (?:時|度時)/.exec(q.text); assert.ok(m, ctx); expect = flo(m[1].replace(/^華氏 = /, ''), m[2], flo(m[3], 'q', 0));
        } else { const m = /^當 (\w) = (.+?) 時，求 (.+?) 的值。$/.exec(q.text); assert.ok(m, ctx); expect = flo(m[3], m[1], flo(m[2].replace(/(\d+)\/(\d+)/, '($1/$2)'), 'q', 0)); }
        assert.ok(Math.abs(expect - q.val.n / q.val.d) < 1e-9, `${ctx}：${expect} vs ${A.fstr(q.val)}`);
        assert.equal(A.judge(q, q.answerText).kind, 'correct', ctx);
        const dv = A.decStr(q.val); if (dv) assert.equal(A.judge(q, dv).kind, 'correct', ctx);
        for (const m of q.mistakes) { assert.ok(Number.isInteger(m.val.n) && m.val.d > 0, `${ctx}：錯誤模型不是有效數字`); assert.ok(!A.feq(m.val, q.val), ctx); assert.equal(A.judge(q, A.valText(m.val, false)).msg, m.msg, ctx); }
        assert.equal(q.hints.h3.length, 4);
      }
    }
    assert.ok(texts.size >= 60, `${mode}/${t.id}/L${L} 變化太少：${texts.size}`); seen.add(`${mode}/${t.id}/${L}`);
  }
  assert.ok(seen.size >= 26);
});

test('四個難度都有題型；範例題型在指定難度可出現', () => {
  for (const mode of ['simplify', 'value']) for (const L of [1, 2, 3, 4]) assert.ok(A.typesAt(mode, L).length >= 1, `${mode} L${L}`);
  const ids = (m, L) => A.typesAt(m, L).map(t => t.id);
  assert.deepEqual(ids('simplify', 1).sort(), ['coef', 'like', 'paren']);
  assert.ok(ids('simplify', 4).includes('nested') && ids('simplify', 4).includes('common') && ids('simplify', 3).includes('decimal'));
  assert.deepEqual(A.SIMPLIFY_TYPES.map(t => t.label), ['係數乘除與簡記', '同類項合併', '去括號與負號', '分配律展開後合併', '小數係數', '分數係數', '含代數式分子的通分', '多層括號']);
  assert.deepEqual(A.SUB_TYPES.map(t => t.label), ['直接代入求值', '負分數代入', '情境公式代入', '先化簡再代入']);
});

test('加減題項卡片：符號跟著項走，同類項排在一起才算排好', () => {
  // 使用者的範例：-5a-3+9a-7
  const terms = [{ c: A.F(-5), v: true }, { c: A.F(-3), v: false }, { c: A.F(9), v: true }, { c: A.F(-7), v: false }];
  assert.deepEqual(terms.map(t => A.cardLabel(t, 'a')), ['−5a', '−3', '+9a', '−7']);
  assert.equal(A.isGrouped([0, 1, 2, 3], terms), false);
  assert.equal(A.arrangedText([0, 2, 1, 3], terms, 'a'), '−5a +9a −3 −7'); assert.equal(A.isGrouped([0, 2, 1, 3], terms), true);
  assert.equal(A.isGrouped([1, 3, 0, 2], terms), true); assert.equal(A.isGrouped([0, 1, 3, 2], terms), false);
  const rng = seeded(7); let cards = 0;
  for (const [id, L] of [['like', 2], ['decimal', 2]]) for (let i = 0; i < 200; i++) {
    const q = A.makeQuestion('simplify', L, id, rng); if (!q.cards) continue; cards++;
    const ord = q.cards.map((_, k) => k); assert.equal(A.isGrouped(ord, q.cards), false, q.text);
    const sorted = [...ord].sort((a, b) => Number(q.cards[b].v) - Number(q.cards[a].v)); assert.equal(A.isGrouped(sorted, q.cards), true);
    // 排好之後再合併的結果，與原式相同
    const text = sorted.map(k => A.cardLabel(q.cards[k], q.vn)).join('').replace(/\+/g, '+'); assert.ok(A.peq(P(text, q.vn).poly, q.answer), q.text);
  }
  assert.ok(cards > 100);
});

test('作答流程：未排好卡片不判題、未化最簡不扣分、提示三層與訂正', () => {
  let now = 0; const rng = seeded(99);
  const s = new A.Session({ mode: 'simplify', level: 2, types: ['like'] }, rng, () => now);
  let guard = 0; while (!s.current.q.cards && guard++ < 50) { s.current.solved = true; s.next(); }
  const q = s.current.q, ord = q.cards.map((_, k) => k), grouped = [...ord].sort((a, b) => Number(q.cards[b].v) - Number(q.cards[a].v));
  assert.equal(s.submit(q.answerText, ord).kind, 'arrange'); assert.equal(s.attempted, 0);
  assert.equal(s.submit('', grouped).kind, 'invalid'); assert.equal(s.attempted, 0);
  const wrong = s.submit('9999x', grouped); assert.equal(wrong.kind, 'wrong'); assert.equal(s.attempted, 1); assert.equal(s.streak, 0);
  assert.equal(s.hint().level, 1); assert.equal(s.hint().level, 2); assert.equal(s.hint().level, 3); assert.equal(s.hint().level, 3); assert.equal(s.hintCount, 3);
  assert.equal(s.submit(q.answerText, grouped).kind, 'corrected'); assert.equal(s.firstCorrect, 0); assert.equal(s.completed, 1);
  s.next(); const q2 = s.current.q; const ok = s.submit(q2.answerText, q2.cards ? q2.cards.map((_, k) => k).sort((a, b) => Number(q2.cards[b].v) - Number(q2.cards[a].v)) : undefined);
  assert.equal(ok.kind, 'correct'); assert.equal(s.firstCorrect, 1); assert.equal(s.streak, 1);
  s.finish(); const sum = s.summary(); assert.equal(sum.completed, 2); assert.equal(sum.records.length, 2); assert.equal(sum.hintCount, 3); assert.ok(sum.records[0].errors >= 1);
  // 沒化到最簡：不算作答
  const t = new A.Session({ mode: 'simplify', level: 1, types: ['coef'] }, seeded(3), () => 0), cq = t.current.q;
  const r = t.submit(`${A.polyText(cq.answer, 'frac', cq.vn)}+0`); assert.equal(r.kind, 'unsimplified'); assert.equal(t.attempted, 0);
});

test('設定檢查與出題器：難度與題型不相容時提示；不連續出相同題', () => {
  assert.throws(() => A.validate({ mode: 'simplify', level: 1, types: ['nested'] }), /沒有所選的題型/);
  assert.throws(() => A.validate({ mode: 'x', level: 1 }), /練習內容/); assert.throws(() => A.validate({ mode: 'value', level: 9 }), /難度/);
  assert.deepEqual(A.validate({ mode: 'value', level: 0 }).types.sort(), ['direct', 'formula', 'negfrac', 'simsub']);
  const g = new A.Generator({ mode: 'simplify', level: 0 }, seeded(5)); let prev = '';
  const kinds = new Set(); for (let i = 0; i < 200; i++) { const q = g.next(); assert.notEqual(q.text, prev); prev = q.text; kinds.add(q.type + q.level); }
  assert.ok(kinds.size >= 12);
});

test('鍵盤緩衝、顯示與分數預覽', () => {
  let b = ''; for (const k of ['(', '9', 'x', '+', '5', ')', '/', '1', '2']) b = A.editBuffer(b, k);
  assert.equal(b, '(9x+5)/12'); assert.equal(A.displayInput('-3/4x'), '−3÷4x'); assert.equal(A.editBuffer(b, 'delete'), '(9x+5)/1'); assert.equal(A.editBuffer(b, 'clear'), '');
  assert.equal(A.editBuffer('a'.repeat(40), '1').length, 40);
  assert.match(A.previewHtml('(9x+5)/12', 'x'), /<span class="fr"><span>9x \+ 5<\/span><span>12<\/span><\/span>/); assert.equal(A.previewHtml('(9x+', 'x'), '');
});

test('首頁入口：國一數學清單有這個練習', () => {
  const ctx = {}; vm.runInNewContext(fs.readFileSync('data.js', 'utf8') + ';globalThis.lessons=lessonData;', ctx);
  const hit = ctx.lessons.find(l => l.url === 'junior/math/algebra_expr_grade7.html');
  assert.ok(hit); assert.equal(hit.category, 'junior'); assert.deepEqual([...hit.grades], [7]); assert.match(hit.title, /3-1/);
  assert.ok(fs.existsSync('junior/math/algebra_expr_grade7.html'));
  assert.equal(ctx.lessons.filter(l => l.category === 'junior' && l.grades.includes(7))[0].title, '整數加減闖關（國一）');
});

test('進入頁面的第一題固定是可拖曳卡片的加減化簡（−5a − 3 + 9a − 7）', () => {
  const q = A.openingQuestion(seeded(1));
  assert.equal(q.text, '−5a − 3 + 9a − 7'); assert.equal(q.vn, 'a'); assert.ok(q.cards && q.cards.length === 4);
  assert.deepEqual(q.cards.map(t => A.cardLabel(t, 'a')), ['−5a', '−3', '+9a', '−7']);
  assert.equal(A.isGrouped([0, 1, 2, 3], q.cards), false);
  assert.equal(A.judge(q, '4a-10').kind, 'correct'); assert.equal(A.judge(q, '4a−10').kind, 'correct'); assert.equal(A.judge(q, '-10+4a').kind, 'correct'); assert.equal(A.judge(q, '4a+10').kind, 'wrong');
  // 頁面預設設定：化簡、基礎2、同類項 → 第一題是開場題，之後每題都是卡片題
  const s = new A.Session({ mode: 'simplify', level: 2, types: ['like'], opening: true }, seeded(4), () => 0);
  assert.equal(s.current.q.text, '−5a − 3 + 9a − 7');
  for (let i = 0; i < 30; i++) { const c = s.current.q; assert.ok(c.cards, c.text); const ord = c.cards.map((_, k) => k).sort((a, b) => Number(c.cards[b].v) - Number(c.cards[a].v)); assert.equal(s.submit(c.answerText, ord).kind, 'correct'); s.next(); }
  // 不是化簡練習時不出開場題
  assert.notEqual(new A.Session({ mode: 'value', level: 1, opening: true }, seeded(2), () => 0).current.q.kind, 'simplify');
  // 預設難度下，「同類項合併」每一題都有卡片；其他題型不一定
  const g = new A.Generator({ mode: 'simplify', level: 2, types: ['like'] }, seeded(8)); for (let i = 0; i < 100; i++) assert.ok(g.next().cards);
  assert.ok(A.SIMPLIFY_TYPES.find(t => t.id === 'like').cards.includes(2));
});
