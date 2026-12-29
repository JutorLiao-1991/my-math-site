/* 鳩特立直麻將：寫死腳本的一場，給會打台灣 16 張麻將的人。從開場跟到自摸，連打三局，每一段都是台麻與日麻打法或算法不同的地方。
   三局的配牌與摸牌順序都固定（HANDS），三位對手只打剛摸的牌，所以每一段一定會發生；規則、按鈕、結算都是正式的，沒有特例。
     第一局：沒有花牌 → 吃之前想一想 → 立直後不能換牌 → 自己打過的牌（振聽）→ 流局罰符、連莊
     第二局：本場與立直棒 → 寶牌不是役 → 吃過少一番、莊家多拿一半
     第三局：放過榮和、拚自摸 → 同一張又出現（立直振聽）→ 自摸，逐條算番
   SCENES＝段落；STEPS＝一步一步的說明，格式見 riichi_tutorial.js，另加 sc（這一步起是第幾段）。
   stateAt(k)：照腳本從頭算到第 k 步的局面。跳過、選段重看都靠它，所以每次看到的都一樣。
   全域 RiichiGuided.act(arg)：''＝選段選單、go＝從頭開始、go:3＝從第 4 段開始、skip＝跳過這段、end＝總結。 */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, C = node ? require('./riichi_core.js') : root.RiichiCore, S = node ? require('./riichi_stage.js') : root.RiichiStage, T = node ? require('./riichi_tutorial.js') : root.RiichiTutorial;
  /* ───────── 牌序 ───────── */
  const AKA = { m: 1, p: 1, s: 1 };
  /* d 是依序摸的牌：我、下家、對家、上家……（第二局我吃了上家的牌，之後跳過一次自己摸牌） */
  const HANDS = [
    { h: ['m23567p3458s29z15'], dora: ['p4'], ura: ['m8'], avoid: ['s6', 's9'],
      d: ['p8', 'z3', 'z4', 'm1',   'm4', 'p1', 's1', 'z6',   's7', 'm9', 'z2', 'p9',   's8', 'z7', 'm9', 'z2',   'p0', 's9', 's6', 'z6'] },
    { h: ['m1234079p34s88z34'], dora: ['s7'], ura: ['z6'], avoid: ['m3', 'm6'],
      d: ['p5', 'z7', 's1', 'm8',   'm3', 'p9', 'z2',   'z6', 'p1', 'm6'] },
    { h: ['m234067p234s67p8z3'], dora: ['p3'], ura: ['p7'], avoid: ['s5', 's8'],
      d: ['z4', 'm9', 'z1', 's1',   'p8', 'z2', 'p9', 'z7',   'z6', 'm1', 's8', 'z5',   's1', 's8', 'z2', 'p9',   's8'] }
  ];
  const mix = (x) => () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const walls = () => HANDS.map((o, i) => S.wall({ ...o, aka: AKA, rnd: mix(20261229 + i) }));
  const start = () => C.newGame({ rules: { aka: AKA, length: 'east' }, walls: walls(), dealer: 0 });

  /* ───────── 段落與說明 ───────── */
  const SCENES = ['開場不用補花', '吃之前想一想', '立直後不能換牌', '自己打過的牌：振聽', '流局也要算點', '連莊、本場與立直棒', '湊齊了，但寶牌不是役', '吃過的牌少一番', '可以榮和，故意放過', '立直後放過：整局振聽', '自摸，一條一條算番'];
  const lastIs = (s, p, seat) => s.phase === 'act' && s.last && s.last.p.slice(0, 2) === p && s.last.seat === seat;
  const STEPS = [
    /* 第一局 */
    { hand: 0, sc: 0, ok: 1, say: '開局！日麻只有 <b>13 張</b>，湊成四組加一對。台麻這時要補花，日麻<b>沒有花牌</b>，拿好就直接打。' },
    { ok: 1, say: '代替花牌的是<b>寶牌</b>：桌子中央翻開四筒，它的下一張<b>五筒</b>就是寶牌（黃底），和牌時每張加 1 番。' },
    { want: { t: 'discard', p: 's9' }, say: '你是莊家，剛摸了第 14 張。<b>九索</b>旁邊沒有牌，點一下選它，再點一次打出。' },
    { sc: 1, want: { t: 'pass' }, wait: '別家也只是摸一張、打一張，沒有人補花。', say: '上家打出一萬，可以吃。先想一想：吃了就<b>不是門前清</b>，不能立直；有一萬也不算斷么九。湊齊也<b>沒有役，不能和</b>。按<b>「過」</b>。', no: '台麻可以先吃再說。日麻吃下這張就沒有役，湊齊了也不能和。這次按「過」。' },
    { want: { t: 'discard', p: 'z1' }, say: '沒有吃，反而自己摸到四萬，門前清還在！打掉用不到的<b>東風</b>。' },
    { want: { t: 'discard', p: 'z5' }, wait: '看別家打牌……', say: '摸到七索，又近一步。打掉<b>白</b>。' },
    { sc: 2, want: { t: 'discard', p: 's2', riichi: 1 }, wait: '看別家打牌……', say: '摸到八索，差一張就和，而且門前清。按<b>「立直」</b>（付 1,000 點，保證有役），再把<b>二索</b>點兩下打出。', no: '先按「立直」，再打二索。' },
    { man: 1, want: { t: 'discard', p: 'p0' }, wait: '聽六索、九索。立直後摸牌，拇指會慢慢把牌秀出來。', say: '摸到<b>赤五筒</b>！台麻會拿它換掉普通的五筒，但立直後<b>不能換牌</b>，摸到什麼就打什麼。點它兩下打出。', no: '立直後只能打剛摸的那一張。' },
    { sc: 3, ok: '只能跳過', at: (s) => lastIs(s, 's9', 1), wait: '等別家打出六索或九索……', say: '下家打出<b>九索</b>，你在等的牌，卻沒有「榮和」可以按！因為你第一張就打過九索，這叫<b>振聽</b>。' },
    { ok: '也要跳過', at: (s) => lastIs(s, 's6', 2), wait: '再等等看六索……', say: '對家打出<b>六索</b>，你沒打過六索，還是不能榮和：等的牌裡只要有<b>一種</b>自己打過，<b>全部</b>都不能榮和，只剩自摸。' },
    { sc: 4, ok: '快轉', say: '立直後不能換牌，又不能榮和，只好等自摸。這局一直沒摸到，我們<b>快轉</b>到最後。' },
    { fast: 1, wait: '快轉中，一直打到牌摸完……' },
    /* 第二局 */
    { hand: 1, sc: 5, ok: 1, say: '你流局時有聽牌，所以<b>連莊</b>。畫面上方變成 <b>1 本場</b>，和牌多拿 300 點；上一局的<b>立直棒</b>還在桌上，誰先和牌誰拿走。' },
    { want: { t: 'discard', p: 'z3' }, say: '指示牌是七索，寶牌是八索。你有兩張，加上赤五萬，還沒打就有 <b>3 張寶牌</b>。先打掉<b>西風</b>。' },
    { sc: 6, want: { t: 'chi' }, wait: '看別家打牌……', say: '上家打出八萬。這次有路：一到九萬湊齊就是<b>一氣通貫</b>，吃了也算役。先找到役，再按<b>「吃」</b>。', no: '這次吃下去還有「一氣通貫」可以走，按「吃」。' },
    { want: { t: 'discard', p: 'z4' }, say: '打掉<b>北風</b>就聽牌，等三萬和六萬。' },
    { ok: '只能跳過', at: (s) => lastIs(s, 'm3', 1), wait: '等別家打出三萬或六萬……', say: '下家打出<b>三萬</b>，湊齊了！但三萬湊不成一氣通貫。手上有 3 張寶牌也沒用：<b>寶牌只加番，不是役</b>，不能和。' },
    { sc: 7, want: { t: 'discard', p: 'z6' }, wait: '看別家打牌……', say: '湊齊卻沒有和，也算放過，要等自己打一張牌才能再榮和（<b>同巡振聽</b>，像過水）。打掉剛摸的<b>發</b>。' },
    { want: { t: 'ron' }, wait: '這次等六萬……', say: '對家打出<b>六萬</b>：一二三、四五六、七八九萬，一氣通貫！按<b>「榮和」</b>。', no: '這次有役了，按「榮和」。' },
    /* 第三局 */
    { hand: 2, sc: 8, want: { t: 'discard', p: 'z3' }, say: '你和了牌，繼續連莊，現在 <b>2 本場</b>。這手牌很順，不用吃碰。打掉<b>西風</b>。' },
    { want: { t: 'discard', p: 'z4', riichi: 1 }, wait: '看別家打牌……', say: '打掉北風就聽五索、八索。先檢查：這兩種你都<b>沒打過</b>，不會振聽。按<b>「立直」</b>，再打<b>北風</b>。', no: '先按「立直」，再打北風。' },
    { want: { t: 'pass' }, wait: '一巡內和牌會多 1 番「一發」。先看這一巡有沒有。', say: '對家打出八索，可以榮和：5 番滿貫，12,000 點。但<b>自摸</b>再多 1 番，變成跳滿 18,000。這次故意按<b>「過」</b>拚自摸。', no: '平常直接榮和最穩。這次示範放過會怎樣，請按「過」。' },
    { sc: 9, ok: '只能跳過', at: (s) => s.last && lastIs(s, 's8', 1), wait: '放過了。接下來……', say: '下家也打出<b>八索</b>，這次不能榮和了。立直後放過一次，<b>整局</b>都振聽，只能自摸。沒立直的話，自己打過一張就解除。' },
    { sc: 10, want: { t: 'tsumo' }, wait: '只剩自己摸到五索或八索這條路……', say: '摸到<b>八索</b>！振聽也可以自摸。按<b>「自摸」</b>，看看總共幾番。' }
  ];
  /* 每一局結算時刺蝟說的話 */
  const TALK = [
    '只有你聽牌，收到 3,000 點；台麻流局通常不付錢。沒有人和牌，你的立直棒就留在桌上。',
    '一氣通貫沒吃碰是 2 番，吃過只剩 1 番。加 3 張寶牌共 4 番；閒家拿 7,700，莊家多一半，拿 11,600。放銃的對家一個人付。',
    '立直、自摸、平和、斷么九各 1 番；寶牌、赤寶牌、裏寶牌再加 4 番，共 8 番倍滿！裏寶牌只有立直的人能翻。'
  ];
  const RECAP = [
    ['花牌', '摸到要補', '沒有花牌，靠寶牌加番'],
    ['吃、碰', '湊齊照樣能胡', '不能立直，還要另外有役'],
    ['聽牌以後', '隨時可以換牌', '立直後只能打剛摸的牌'],
    ['自己打過的牌', '照樣能胡', '聽的牌有一種打過，全都不能榮和'],
    ['放過能胡的牌', '過水，之後還能胡', '等自己打過牌；立直後放過，整局只能自摸'],
    ['流局', '通常不付錢', '沒聽牌的人合計付 3,000 點'],
    ['連莊', '加連莊的台', '每本場加 300 點；桌上的立直棒歸和牌的人'],
    ['湊齊牌型', '沒有台也能胡', '至少一個役；寶牌不算役'],
    ['吃碰後的分數', '只少門清', '一氣通貫、三色同順、混一色等再少 1 番'],
    ['莊家', '多莊家的台', '和牌多拿一半，別人自摸時付兩份']
  ];

  /* ───────── 流程（純邏輯，畫面與測試共用） ───────── */
  const run = (from, onEnd) => T.run({ steps: STEPS }, onEnd, from);
  const first = (k) => STEPS.findIndex((x) => x.sc === k);                       /* 第 k 段從哪一步開始 */
  const sceneOf = (i) => { let k = 0; for (let j = 0; j <= Math.min(i, STEPS.length - 1); j++) if (STEPS[j].sc !== undefined) k = STEPS[j].sc; return k; };
  /** 這一步要玩家做的動作；還沒輪到就回傳 null */
  function wanted(s, x) {
    const w = x.want, o = w && C.optionsOf(s, 0); if (!o) return null;
    if (w.t === 'discard') { const p = o.kind === 'turn' && (w.riichi ? o.riichi : o.discard).find((q) => q.slice(0, 2) === w.p); return p ? { seat: 0, t: 'discard', p, ...(w.riichi ? { riichi: true } : {}) } : null; }
    if (w.t === 'pass') return o.kind === 'call' ? { seat: 0, t: 'pass' } : null;
    if (w.t === 'chi') return o.kind === 'call' && o.chi.length ? { seat: 0, t: 'chi', m: o.chi[0] } : null;
    return o[w.t] ? { seat: 0, t: w.t } : null;
  }
  /** 往前推一下：該按「知道了」就按、該我動就照腳本、其餘照規則自動打 */
  function tick(s, r) {
    if (s.phase === 'end') { s = S.step(s, { t: 'next' }); r.turned(s); return s; }
    const x = STEPS[r.i]; if (x.ok && r.hold(s)) { r.ok(s); return s; }
    const a = wanted(s, x); if (a) { s = S.step(s, a); r.did(s, a); return s; }
    return S.step(s, C.autoAction(s, C.waiting(s)[0]));
  }
  function stateAt(n) { let s = start(), guard = 0; const r = run(0); while ((r.i < n || s.phase === 'end') && guard++ < 2000) s = tick(s, r); if (r.i !== n) throw new Error('腳本走不到第 ' + n + ' 步'); return s; }
  const api = { HANDS, SCENES, STEPS, TALK, RECAP, walls, start, run, first, sceneOf, wanted, tick, stateAt };
  if (node) { module.exports = api; return; }

  /* ───────── 畫面 ───────── */
  const J = root.JutorRiichi, KEY = 'riichi_guided';
  const load = () => { try { const x = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(x) ? x : []; } catch (_) { return []; } };
  const mark = (k) => { const x = load(); if (!x.includes(k)) try { localStorage.setItem(KEY, JSON.stringify(x.concat(k))); } catch (_) { /* 存不了就算了 */ } };
  const b = (d, n, pri) => `<button type="button" class="${pri ? 'pri' : ''}" data-do="${d}">${n}</button>`;
  const nextOne = () => { const d = load(); return SCENES.findIndex((_, i) => !d.includes(i)); };
  let r = null;
  /** 從第 k 段開始 */
  function go(k) {
    r = run(first(k)); let at = k;
    const moved = () => { const now = r.i >= STEPS.length ? SCENES.length : sceneOf(r.i); for (; at < now; at++) mark(at); };
    J.demo(stateAt(first(k)), {
      bot: r.bot, gate: r.gate, hold: r.hold, get fast() { return r.fast; },
      did(s, a) { r.did(s, a); moved(); }, ok(s) { r.ok(s); moved(); }, turned(s) { r.turned(s); moved(); },
      coach(s) { const c = r.coach(s); return c && { ...c, tag: `${sceneOf(r.i) + 1}/${SCENES.length}` }; },
      comment: () => TALK[J.G.no], quiet: true, skip: 'gd:skip', done: 'gd:end', more: (s) => s.no + 1 < HANDS.length
    });
  }
  function menu() {
    const d = load(), nx = nextOne();
    J.modal(`<h2>跟著打一場</h2>${J.hog('三局牌都排好了，照著打就會遇到台麻和日麻不一樣的地方。點一段可以直接從那裡看。')}
      <div class="les">${SCENES.map((n, i) => `${{ 0: '<h3>第一局</h3>', 5: '<h3>第二局</h3>', 8: '<h3>第三局</h3>' }[i] || ''}<button type="button" data-do="gd:go:${i}" class="${i === nx ? 'n' : ''}"><i>${d.includes(i) ? '✓' : i + 1}</i>${n}</button>`).join('')}</div>
      <div class="row stick">${b('tut:', '課程表')}${b(nx > 0 ? 'gd:go:' + nx : 'gd:go', nx > 0 ? `從第 ${nx + 1} 段接著打` : nx < 0 ? '從頭再打一次' : '從頭開始', 1)}</div>`, true);
  }
  function end() {
    J.pause(); mark(SCENES.length - 1);
    J.modal(`<h2>這一場學到的</h2>${J.hog('麻將的手感你本來就有，記住這十件事就能上桌了。')}<table class="cmp"><thead><tr><th></th><th>台麻</th><th>日麻</th></tr></thead><tbody>${RECAP.map(([x, y, z]) => `<tr><th>${x}</th><td>${y}</td><td>${z}</td></tr>`).join('')}</tbody></table>
      <p>放槍（日麻叫放銃）的人自己付全部，這點和常見的台麻一樣。台麻各地規則不同，這裡講的是常見的玩法。</p>
      <div class="row stick">${b('gd:', '選一段重看')}${b('gd:go', '再打一次')}${b('home', '開始打一場', 1)}</div>`, true);
    J.audio.play('win');
  }
  function act(d) {
    const [x, y] = d.split(':');
    if (x === 'go') return go(+y || 0);
    if (x === 'skip') { const k = sceneOf(r.i) + 1; mark(k - 1); return k < SCENES.length ? go(k) : end(); }
    if (x === 'end') return end();
    if (J.G) J.home(); menu();
  }
  root.RiichiGuided = { ...api, act, load, nextOne };
})(typeof self !== 'undefined' ? self : globalThis);
