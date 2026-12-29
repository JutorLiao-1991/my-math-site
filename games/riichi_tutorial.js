/* 鳩特立直麻將：給會打台灣 16 張麻將的人的新手教學。
   設計：不從頭教麻將，只教「和台麻不一樣的地方」。每課先放一張台麻／日麻對照卡，再到真的牌桌上動手一次（或答題），最後一句話收尾。
   牌局預先排好，三位對手照本宣科（只打剛摸的牌、不鳴牌也不和），規則、按鈕、結算都是正式的，所以教學裡看到的和實際打牌完全一樣。
   一課：{ name, sum 重點, cmp [[項目, 台麻, 日麻]], quiz?, scene?() 局面, steps? }
   一步：want 要做的動作 {t, p?, riichi?}｜tap 點哪張牌｜ok 看完按「知道了」（寫字串＝換按鈕的字；at 條件成立才出現）；say 說明、wait 還沒輪到時的說明、no 做錯時的提示、end 做完就下課
       man 立直後本來會自動打出，這一步改成自己動手｜fast 快轉到這局結束｜hand 這一步起是第幾局（0 起算）
   接到畫面的方式：JutorRiichi.demo(局面, hooks)，hooks＝{ bot, gate, did, coach, hold, ok, tap, comment, fast, turned }。
   從頭跟到尾的一場在 riichi_guided.js。 */
(function (root) {
  'use strict';
  const node = typeof module === 'object' && module.exports, C = node ? require('./riichi_core.js') : root.RiichiCore, S = node ? require('./riichi_stage.js') : root.RiichiStage;
  const { cut, step, last, deal } = S;
  const cuts = (s, n) => { while (n--) s = cut(s); return s; };
  const LESSONS = [
    { name: '13 張，四組加一對', sum: '日麻 13 張，摸進第 14 張湊成四組＋一對。吃、碰、槓、聽牌的想法都和台麻一樣，只是少一組。',
      cmp: [['手牌', '16 張', '13 張'], ['湊成', '五組＋一對（17 張）', '四組＋一對（14 張）'], ['花牌', '8 張，摸到要補', '沒有花牌'], ['打出的牌', '放中間', '每人排在自己面前，叫「河」，要記得自己打過什麼']],
      scene: () => deal({ h: ['m12378p1456s78z55'], d: ['m9', 'z1', 'z2', 'z3', 's9'], dora: ['z6'] }),
      steps: [
        { want: { t: 'discard', p: 'p1' }, say: '你剛摸到九萬，七八九萬成一組。<b>一筒</b>用不到：點一下選它，再點一次打出，就聽牌了。' },
        { want: { t: 'tsumo' }, wait: '聽牌了，等六索或九索。先看別家打牌。', say: '摸到九索！四組＋一對，共 14 張。按<b>「自摸」</b>。' }] },
    { name: '湊齊還不夠，要有「役」', sum: '日麻至少要有一個役才能和。沒把握時最簡單的三種：立直、役牌（白發中、自己的風）、斷么九（沒有一、九和字牌）。',
      cmp: [['湊齊牌型', '沒有台也能胡（屁胡），拿底', '沒有役就不能和，連「榮和」按鈕都不會出現'], ['計分名稱', '台', '番；能讓你和牌的番種叫「役」']],
      quiz: [
        { q: '吃過一組，全部湊齊了，沒有立直也沒有役牌。能和嗎？', meld: ['吃', 'm123'], hand: 'm456p789s34522', opts: ['能', '不能'], a: 1, why: '台麻可以屁胡，日麻不行：這副牌一個役也沒有。' },
        { q: '碰了三張「發」，其他湊齊。能和嗎？', meld: ['碰', 'z666'], hand: 'm456p789s34522', opts: ['能', '不能'], a: 0, why: '白、發、中湊成三張就是「役牌」，有 1 番，可以和。' },
        { q: '沒有吃碰，聽牌時宣告了立直，湊齊了。能和嗎？', hand: 'm123456p789s34522', opts: ['能', '不能'], a: 0, why: '立直本身就是役。沒有吃碰的牌，靠立直就一定能和。' }],
      scene: () => { const s = deal({ h: ['m23499p678s45z355'], d: ['z5', 'z1', 'z2', 's6'], dealer: 3, dora: ['z6'] }); return step(s, { seat: 3, t: 'discard', p: last(s) }); },
      steps: [
        { want: { t: 'pon' }, say: '上家打出「白」。湊成三張就是<b>役牌</b>。按<b>「碰」</b>。', no: '先按「碰」，把役牌拿到手。' },
        { want: { t: 'discard', p: 'z3' }, say: '役牌到手，這副牌有役了。打掉<b>西風</b>就聽牌。' },
        { want: { t: 'ron' }, wait: '聽三索和六索，等別家打出來。', say: '上家打出六索：牌型湊齊，又有役牌。按<b>「榮和」</b>（就是台麻的胡別人的牌）。' }] },
    { name: '立直：沒吃碰的大絕招', sum: '沒吃碰又聽牌，就可以立直：付 1,000 點、不能再換牌，換來 1 番、一發和裏寶牌的機會。新手先以立直為目標。',
      cmp: [['聽牌', '不用說，心裡知道就好', '沒吃碰的話，可以宣告「立直」'], ['代價', '—', '先付 1,000 點（和牌的人拿走），之後只能打剛摸的牌'], ['好處', '—', '保證有役＋1 番；一巡內和牌再加「一發」；和牌時多翻一張裏寶牌']],
      scene: () => cuts(deal({ h: ['m234567p23488s67'], d: ['z1', 'z2', 'z3', 'z4', 'z7', 'z6', 'z6', 's8'], dora: ['z4'], ura: ['p7'] }), 4),
      steps: [
        { want: { t: 'discard', p: 'z7', riichi: 1 }, say: '沒有吃碰，而且差一張就和。按<b>「立直」</b>，再把亮框的<b>紅中</b>點兩下打出去。', no: '先按「立直」，再打紅中。' },
        { want: { t: 'ron' }, wait: '付了 1,000 點，牌橫著放。現在只等五索和八索。', say: '上家馬上打出八索！按<b>「榮和」</b>，看看立直帶來幾番。' }] },
    { name: '吃碰有代價', sum: '一吃一碰就不能立直，很多役也會少 1 番或消失。鳴牌前先問自己：這樣還有什麼役？',
      cmp: [['吃、碰', '只少了門清，照樣能胡', '不能立直了；剩下的牌要自己有役'], ['什麼時候吃碰', '想快就吃碰', '有役牌、斷么九這類的路，才吃碰']],
      scene: () => { const s = cuts(deal({ h: ['m12367p78922s67z4'], d: ['z1', 'z2', 'z3', 'z6', 'm8', 'm8', 'z7', 'z7', 'z3', 's8'], dealer: 3, dora: ['z6'] }), 4); return step(s, { seat: 3, t: 'discard', p: last(s) }); },
      steps: [
        { want: { t: 'pass' }, say: '上家打出八萬，可以吃成六七八萬。但吃了就不能立直，這副牌也沒有別的役。這次按<b>「過」</b>。', no: '吃了就不能立直，這副牌會變成沒有役。先按「過」。' },
        { want: { t: 'discard', p: 'z4', riichi: 1 }, say: '自己摸到八萬，沒吃碰就聽牌了！按<b>「立直」</b>，打掉<b>北風</b>。', no: '先按「立直」，再打北風。' },
        { want: { t: 'tsumo' }, wait: '立直後摸牌，拇指會慢慢把牌秀出來；點一下畫面可以直接看。', say: '摸到八索！按<b>「自摸」</b>。' }] },
    { name: '沒有花牌，看寶牌', sum: '桌子中央指示牌的「下一張」是寶牌，畫面上是黃底，每張加 1 番。紅色的五也是寶牌。但只有寶牌不能和，還是要有役。',
      cmp: [['額外加分', '花牌', '寶牌：翻一張指示牌，它的下一張就是寶牌'], ['數牌順序', '—', '一到九循環：九的下一張是一'], ['字牌順序', '—', '東→南→西→北→東；白→發→中→白'], ['紅色的五', '—', '赤寶牌，萬筒索各一張，本身就是寶牌']],
      scene: () => deal({ h: ['m3456p23406s88z12'], d: ['m9'], aka: { m: 0, p: 1, s: 0 }, dora: ['m4'] }),
      steps: [
        { tap: 'm5', say: '桌子中央的指示牌是四萬，所以寶牌是下一張<b>五萬</b>。點一下你手上的五萬。', no: { p0: '這張是赤寶牌，也算寶牌！現在先找指示牌指的那張：五萬。' }, wrong: '寶牌是指示牌的下一張：四萬的下一張是五萬。' },
        { ok: 1, end: 1, say: '對了！和牌時每張寶牌加 1 番。旁邊<b>紅色的五筒</b>是赤寶牌，也加 1 番。寶牌只加番，不算役。' }],
      quizAfter: [
        { q: '指示牌是九筒，寶牌是哪一張？', hand: 'p9', opts: ['一筒', '八筒', '九筒'], a: 0, why: '九的下一張繞回一。' },
        { q: '指示牌是北風，寶牌是？', hand: 'z4', opts: ['白', '東風', '西風'], a: 1, why: '風牌照東南西北循環，北的下一張是東。' },
        { q: '指示牌是紅中，寶牌是？', hand: 'z7', opts: ['白', '發', '東風'], a: 0, why: '三元牌照白、發、中循環，中的下一張是白。' }] },
    { name: '振聽：過水的加強版', sum: '聽的牌裡只要有一種自己打過，就不能榮和，只能自摸。放過別人的牌也會振聽，到下次自己打牌為止；立直後放過，這一局都不能榮和。',
      cmp: [['放過能胡的牌', '很多牌桌有「過水」，自己摸過牌才能再胡', '一樣，叫「同巡振聽」；立直後放過則整局都不行'], ['自己打過的牌', '別人再打出來照樣能胡', '聽的牌有任何一種自己打過，全部都不能榮和'], ['自摸', '可以', '振聽時也可以']],
      scene: () => deal({ h: ['m234567p23488s6z7'], d: ['s8', 'z1', 'z2', 'z3', 's7', 's5', 'z1', 'z2', 's5'], dora: ['z4'] }),
      steps: [
        { want: { t: 'discard', p: 's8' }, say: '故意示範一次：把剛摸的<b>八索</b>打掉。' },
        { want: { t: 'discard', p: 'z7' }, say: '摸到七索。打掉<b>紅中</b>就聽五索、八索。可是八索你剛才打過了……', no: '這次先不立直，直接打紅中看看會怎樣。' },
        { ok: 1, at: (s) => s.turn === 2, wait: '等別家打出五索。', say: '下家打出五索，卻沒有「榮和」可以按。八索打過，連五索也不能榮和，這就是<b>振聽</b>。' },
        { want: { t: 'tsumo' }, wait: '振聽只是不能榮和，還可以自摸。', say: '自己摸到五索！振聽也可以自摸。按<b>「自摸」</b>。' }] },
    { name: '番是倍增，不是一台一台加', sum: '每多 1 番，點數大約加倍；到 5 番「滿貫」就封頂，再往上分級跳。符只是零頭，不會算也沒關係，畫面會幫你算好。',
      cmp: [['算法', '底＋台數×每台', '番每多 1，大約加倍；再用符微調'], ['上限', '看牌桌約定', '5 番滿貫、6 番跳滿、8 番倍滿、11 番三倍滿、役滿'], ['放槍（放銃）', '放槍的人付', '一樣，放銃的人全付'], ['自摸', '三家付', '三家付，莊家付兩份'], ['莊家', '多莊家台、連莊台', '和牌多拿一半，別人自摸時付兩份；連莊每本場加 300']],
      ladder: 1,
      quiz: [
        { q: '閒家 2 番 30 符榮和是 2,000 點。3 番 30 符是多少？', opts: ['2,300', '3,000', '3,900'], a: 2, why: '不是多加一台，而是大約加倍：1,000 → 2,000 → 3,900 → 7,700。' },
        { q: '閒家 5 番是滿貫 8,000 點。6 番是多少？', opts: ['9,000', '12,000', '16,000'], a: 1, why: '滿貫以上分級跳：6、7 番都是跳滿 12,000，8 番才到倍滿 16,000。' }] },
    { name: '不和的時候要會守', sum: '有人立直時，打他打過的牌一定安全。流局時沒聽牌的人要付點數，所以最後幾張也值得湊到聽牌。',
      cmp: [['安全牌', '大多靠猜', '對方打過的牌（現物）一定安全，因為他振聽'], ['流局', '通常不付錢', '沒聽牌的人合計付 3,000 點給聽牌的人'], ['一場多長', '一將四圈', '東風戰四局，半莊八局；最後比名次']],
      scene: () => { let s = cuts(deal({ h: ['m4579p3467s34577', '', '', 'm234567p23488s67'], d: ['m9', 'z2', 'z3', 'z6', 'z7', 'p6'], dealer: 3, dora: ['z4'] }), 4); s = cut(s, null, true); return s; },
      steps: [
        { want: { t: 'discard', p: 'm9' }, say: '上家立直了。看左邊他面前的河：<b>他打過的牌</b>，他一定不能榮和。把你手上同樣的牌點兩下打出。', no: '這張他沒打過，有可能放銃。找找他打過的九萬。' },
        { ok: 1, end: 1, say: '這叫「現物」，百分之百安全。牌不好又有人立直時，就一直打現物，不要硬拚。' }] }
  ];
  const GLOSS = [['胡', '和（榮和＝胡別人的牌，自摸＝自己摸到）'], ['放槍', '放銃'], ['眼、將', '雀頭'], ['台', '番'], ['進聽', '向聽'], ['門清', '門前清'], ['花牌', '寶牌（只有加分的作用相同）'], ['連莊', '連莊，每次加一「本場」'], ['一將', '半莊（東場＋南場）']];

  /** 一課的牌局流程（純邏輯，畫面與測試共用）；from＝從第幾步開始 */
  function run(L, onEnd = () => { }, from = 0) {
    const base = (p) => (p || '').slice(0, 2); let i = from;
    const cur = () => L.steps[i], held = (s) => { const x = cur(); return !!(x && x.ok && (!x.at || x.at(s))); };
    /* 現在做得到這一步要的動作嗎（立直後自動打牌的回合不算） */
    const can = (s) => { const w = cur() && cur().want, o = w && C.optionsOf(s, 0); return !!o && (w.t === 'discard' ? o.kind === 'turn' && o.discard.some((p) => !w.p || base(p) === w.p) : w.t === 'pass' ? o.kind === 'call' : Array.isArray(o[w.t]) ? !!o[w.t].length : !!o[w.t]); };
    const next = () => { const x = cur(); i++; if (x.end) onEnd(); };
    return {
      get i() { return i; },
      bot: (s, seat) => C.autoAction(s, seat),
      hold: (s) => held(s) || !!(cur() && cur().man && can(s)),
      get fast() { return !!(cur() && cur().fast); },
      /** 換到下一局：接到那一局的第一步 */
      turned(s) { const k = L.steps.findIndex((x) => x.hand === s.no); if (k >= 0) i = k; },
      gate(s, a) {
        const x = cur(), w = x && x.want; if (!w) return x && x.tap ? x.say.replace(/<[^>]+>/g, '') : '先看完說明，按「知道了」。';
        if (a.t === 'riichi') return w.riichi ? '' : x.no || '這次先不立直。';
        return a.t === w.t && (!w.p || base(a.p) === w.p) && !!a.riichi === !!w.riichi ? '' : x.no || '先照刺蝟說的做做看：' + x.say.replace(/<[^>]+>/g, '');
      },
      did: next,
      coach(s) { const x = cur(); if (!x || s.phase === 'end' || s.phase === 'over') return null; return held(s) ? { say: x.say, ok: x.ok } : x.tap || can(s) ? { say: x.say } : { say: x.wait || '看別家打牌……' }; },
      ok(s) { if (held(s)) next(); },
      /** 點手牌：這一步是「點牌」時由這裡處理；回傳要顯示的提示，null＝不是點牌的步驟 */
      tapped(p) { const x = cur(); if (!x || !x.tap) return null; if (p === x.tap) { next(); return ''; } return (x.no && x.no[p]) || x.wrong; }
    };
  }
  const api = { LESSONS, GLOSS, run };
  if (node) { module.exports = api; return; }

  /* ───────── 畫面 ───────── */
  const J = root.JutorRiichi, KEY = 'riichi_tut', num = (x) => x.toLocaleString('en-US');
  const load = () => { try { const x = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(x) ? x : []; } catch (_) { return []; } };
  const mark = (k) => { const x = load(); if (!x.includes(k)) try { localStorage.setItem(KEY, JSON.stringify(x.concat(k))); } catch (_) { /* 存不了就算了 */ } };
  const tiles = (t) => S.tilesOf(t).map((p) => J.tile(p)).join('');
  const cmp = (l) => `<table class="cmp"><thead><tr><th></th><th>台麻</th><th>日麻</th></tr></thead><tbody>${l.map(([a, b, c]) => `<tr><th>${a}</th><td>${b}</td><td>${c}</td></tr>`).join('')}</tbody></table>`;
  const bar = (k) => `<div class="tbar" aria-label="第 ${k + 1} 課，共 ${LESSONS.length} 課">${LESSONS.map((_, i) => `<i class="${i < k ? 'd' : i === k ? 'n' : ''}"></i>`).join('')}</div>`;
  const LADDER = [['1 番', 1000], ['2 番', 2000], ['3 番', 3900], ['4 番', 7700], ['5 番・滿貫', 8000], ['6 番・跳滿', 12000], ['8 番・倍滿', 16000], ['11 番・三倍滿', 24000], ['役滿', 32000]];
  const ladder = () => `<h3>閒家榮和，30 符</h3><div class="lad">${LADDER.map(([n, p]) => `<span>${n}</span><i style="width:${(p / 320).toFixed(1)}%"></i><b>${num(p)}</b>`).join('')}</div>`;
  const row = (h) => `<div class="row stick">${h}</div>`, b = (d, n, pri) => `<button type="button" class="${pri ? 'pri' : ''}" data-do="${d === 'home' ? d : 'tut:' + d}">${n}</button>`;
  let k = 0, quiz = null;
  /* 跟著打一場（riichi_guided.js）學過哪幾段 */
  const PARTS = 11, parts = () => { try { const x = JSON.parse(localStorage.getItem('riichi_guided')); return Array.isArray(x) ? x : []; } catch (_) { return []; } };
  function menu() {
    const d = load(), nx = LESSONS.findIndex((_, i) => !d.includes(i)), p = parts(), at = Array.from({ length: PARTS }, (_, i) => i).findIndex((i) => !p.includes(i)), all = at < 0;
    J.modal(`<h2>會打台麻，學日麻</h2>${J.hog('麻將你早就會了，這裡只教不一樣的地方。先跟著打一場最快。')}
      <button type="button" class="big ${all ? '' : 'n'}" data-do="gd:${all || at > 0 ? '' : 'go'}"><b>${all ? '✓ ' : ''}跟著打一場</b><span>三局牌都排好了，照說明打，一次遇到 11 個和台麻不一樣的地方。${all ? '可以選一段重看。' : at > 0 ? `已經看完 ${p.length} 段。` : '隨時可以跳過。'}</span></button>
      <h3>一課練一件事</h3>
      <div class="les">${LESSONS.map((L, i) => `<button type="button" data-do="tut:card:${i}" class="${i === nx && (all || nx > 0) ? 'n' : ''}"><i>${d.includes(i) ? '✓' : i + 1}</i>${L.name}</button>`).join('')}</div>
      <h3>台麻的說法，日麻叫什麼</h3><div class="rk">${GLOSS.map(([x, y]) => `<b>${x}</b><span>${y}</span>`).join('')}</div><p>台麻各地規則不同，這裡講的是常見的玩法。</p>
      ${row(b('home', '回開始畫面') + (all || nx > 0 ? b('card:' + (nx < 0 ? 0 : nx), nx < 0 ? '再看第 1 課' : `第 ${nx + 1} 課`, 1) : `<button type="button" class="pri" data-do="gd:${at ? 'go:' + at : 'go'}">${at ? '接著打' : '跟著打一場'}</button>`))}`, true);
  }
  function card(i) {
    k = i; const L = LESSONS[i];
    J.modal(`${bar(i)}<h2>第 ${i + 1} 課　${L.name}</h2>${cmp(L.cmp)}${L.ladder ? ladder() : ''}${row(b('', '課程表') + (L.ladder ? b('pts', '看點數表') : '') + b(L.quiz ? 'quiz:0' : 'play', L.quiz ? '考考看' : '上桌試試', 1))}`, true);
  }
  /** list：這一輪題目；after：題目做完接哪裡 */
  function ask(list, n, after, pick = -1) {
    quiz = { list, n, after }; const q = list[n], done = pick >= 0, right = pick === q.a;
    J.modal(`${bar(k)}<h2 class="q">${q.q}</h2>${q.hand || q.meld ? `<div class="wh">${q.hand ? `<span class="g">${tiles(q.hand)}</span>` : ''}</div>${q.meld ? `<div class="wh"><span class="lb">${q.meld[0]}過</span><span class="g">${tiles(q.meld[1])}</span></div>` : ''}` : ''}
      <div class="opt">${q.opts.map((o, i) => `<button type="button" data-do="tut:pick:${i}" class="${done ? (i === q.a ? 'yes' : i === pick ? 'no' : '') : ''}" ${done ? 'disabled' : ''}>${o}</button>`).join('')}</div>
      ${done ? J.hog((right ? '答對了！' : `答案是「${q.opts[q.a]}」。`) + q.why) : ''}${done ? row(b(n + 1 < list.length ? 'quiz:' + (n + 1) : after, n + 1 < list.length ? '下一題' : after === 'play' ? '上桌試試' : '繼續', 1)) : ''}`, true);
    if (done) { document.querySelector('#modal .hog').scrollIntoView({ block: 'end' }); J.audio.play(right ? 'glint' : 'error'); }
  }
  function play() {
    const L = LESSONS[k], r = run(L, () => setTimeout(done, 0));
    J.demo(L.scene(), { ...r, tap(s, p) { const m = r.tapped(p); if (m === null) return false; if (m) { J.audio.play('error'); J.toast(m, 3600); } else J.audio.play('glint'); return true; }, comment: () => '做到了！看看得分是怎麼來的。' });
  }
  function done() { const L = LESSONS[k]; J.pause(); if (L.quizAfter && (!quiz || quiz.list !== L.quizAfter || quiz.n + 1 < L.quizAfter.length)) return ask(L.quizAfter, 0, 'end'); end(); }
  function end() {
    mark(k); quiz = null; const fin = k + 1 === LESSONS.length, all = load().length === LESSONS.length;
    J.modal(`${bar(k + 1)}<h2>${fin && all ? '八課全部學完！' : '這課記住這個'}</h2>${J.hog(LESSONS[k].sum)}${fin ? '<h3>第一場先記四個役</h3><div class="rk"><b>立直</b><span>沒吃碰，聽牌時宣告</span><b>斷么九</b><span>沒有一、九和字牌，吃碰也算</span><b>役牌</b><span>白、發、中，或自己的風，湊三張</span><b>平和</b><span>沒吃碰，四組都是順子，兩面聽，雀頭不是役牌</span></div>' : ''}
      ${row(b('', '課程表') + (fin ? b('home', '開始打一場', 1) : b('card:' + (k + 1), `第 ${k + 2} 課`, 1)))}`, true);
    J.audio.play(fin ? 'win' : 'glint');
  }
  function act(d) {
    const [x, y] = d.split(':');
    if (x === 'card') { if (J.G) J.home(); return card(+y); }
    if (x === 'pts') return J.info('pts', 'tut:card:' + k);
    if (x === 'quiz') return quiz && +y ? ask(quiz.list, +y, quiz.after) : ask(LESSONS[k].quiz, 0, LESSONS[k].scene ? 'play' : 'end');
    if (x === 'pick') return ask(quiz.list, quiz.n, quiz.after, +y);
    if (x === 'play') return play();
    if (x === 'done') return done();
    if (x === 'end') return end();
    if (J.G) J.home(); menu();
  }
  root.RiichiTutorial = { ...api, act };
})(typeof self !== 'undefined' ? self : globalThis);
