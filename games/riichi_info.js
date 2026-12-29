/* 鳩特立直麻將：說明視窗的內容（役種、莊閒點數表、規則）。只產生 HTML；點數用公式算，測試會拿規則核心的算點結果逐一核對。 */
(function (root) {
  'use strict';
  const num = (x) => Number(x).toLocaleString('en-US'), up = (x) => Math.ceil(x / 100) * 100;
  const FUS = [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110];
  /* 滿貫以上：[番數說明, 名稱, 閒家榮和點數, 最少幾番] */
  const LIMITS = [['5 番', '滿貫', 8000, 5], ['6、7 番', '跳滿', 12000, 6], ['8～10 番', '倍滿', 16000, 8], ['11、12 番', '三倍滿', 24000, 11], ['13 番以上', '累計役滿', 32000, 13], ['役滿', '役滿', 32000, 99],
    ...['雙倍', '三倍', '四倍', '五倍', '六倍'].map((n, i) => [i === 4 ? '最高' : '複合', n + '役滿', 32000 * (i + 2), 99])];
  /** 一格的點數：{ron 榮和, child 自摸時閒家付, parent 自摸時莊家付（莊家和牌時是 0）, limit}；不可能出現的組合回傳 null */
  function cell(han, fu, dealer) {
    const ronOk = !(fu === 20 || (fu === 25 && han < 2)), tsumoOk = !(fu === 20 && han < 2) && !(fu === 25 && han < 3);
    if (!ronOk && !tsumoOk) return null;
    const raw = fu * 2 ** (han + 2), base = Math.min(2000, raw), limit = raw >= 2000 ? '滿貫' : '';
    return { limit, ron: ronOk ? up(base * (dealer ? 6 : 4)) : 0, child: tsumoOk ? up(base * (dealer ? 2 : 1)) : 0, parent: tsumoOk && !dealer ? up(base * 2) : 0 };
  }
  const limitCell = (ron, dealer) => ({ ron: dealer ? ron * 1.5 : ron, child: dealer ? ron / 2 : ron / 4, parent: dealer ? 0 : ron / 2 });
  const tsumoText = (c) => (!c.child ? '—' : c.parent ? `${num(c.child)}/${num(c.parent)}` : `各 ${num(c.child)}`);
  /** 一句話說明 */
  function sentence(c, dealer, how) {
    const t = !c.child ? '不會自摸' : c.parent ? `自摸：閒家各付 ${num(c.child)}、莊家付 ${num(c.parent)}（共 ${num(c.child * 2 + c.parent)}）` : `自摸：三家各付 ${num(c.child)}（共 ${num(c.child * 3)}）`;
    return `<b>${dealer ? '莊家' : '閒家'}・${how}</b>${c.ron ? `榮和 ${num(c.ron)}；` : ''}${t}`;
  }
  /** at：{han, fu, limit, yakuman}＝要標出來的那一格 */
  function pointsHTML(dealer, at) {
    const row = at && !at.limit && !at.yakuman ? at.fu : 0, lim = at && (at.yakuman ? LIMITS[4 + at.yakuman] : at.limit && (at.han >= 5 ? LIMITS.slice(0, 5).filter((l) => at.han >= l[3]).pop() : null));
    const fuAt = at && at.limit === '滿貫' && at.han < 5 ? at.fu : row;
    const td = (c, han, fu) => (c ? `<td><button type="button" data-do="pt:${dealer ? 1 : 0}:${han}:${fu}" class="${at && fuAt === fu && at.han === han ? 'on' : ''} ${c.limit ? 'mg' : ''}"><b>${c.ron ? num(c.ron) : '—'}</b><small>${tsumoText(c)}</small></button></td>` : '<td class="na">—</td>');
    const pick = at ? (lim ? sentence(limitCell(lim[2], dealer), dealer, lim[1]) : sentence(cell(at.han, at.fu, dealer), dealer, `${at.han} 番 ${at.fu} 符`)) : '點一格看說明。每格上面是榮和，下面是自摸' + (dealer ? '（三家各付）' : '（閒家各付／莊家付）') + '；棕底是滿貫。';
    return `<div class="seg pt">${[[1, '莊家'], [0, '閒家']].map(([d, n]) => `<button type="button" data-do="ptd:${d}" aria-pressed="${!!d === !!dealer}">${n}</button>`).join('')}</div>
      <p class="say">${pick}</p>
      <table class="ptb"><thead><tr><th>符</th>${[1, 2, 3, 4].map((h) => `<th>${h} 番</th>`).join('')}</tr></thead><tbody>${FUS.map((fu) => `<tr><th>${fu}</th>${[1, 2, 3, 4].map((h) => td(cell(h, fu, dealer), h, fu)).join('')}</tr>`).join('')}</tbody></table>
      <table class="ptb lim"><thead><tr><th>5 番起不看符</th><th>榮和</th><th>自摸</th></tr></thead><tbody>${LIMITS.map((l) => { const c = limitCell(l[2], dealer); return `<tr class="${lim === l ? 'on' : ''}"><th>${l[1]}${l[0] === l[1] ? '' : `<small>${l[0]}</small>`}</th><td><b>${num(c.ron)}</b></td><td>${tsumoText(c)}</td></tr>`; }).join('')}</tbody></table>
      <p>20 符只有平和自摸，25 符固定是七對子。莊家和牌多拿一半，別人自摸時莊家也付兩份。本場每多 1，再加 300 點。</p>
      <p>國士無雙十三面、四暗刻單騎、大四喜、純正九蓮寶燈，一個就算雙倍役滿；不同的役滿可以相加，最多算到六倍。</p>`;
  }
  const YK = [
    ['1 番', [['立直', '門前清聽牌時宣告，付 1,000 點'], ['一發', '立直後一巡內和牌，中間沒人鳴牌'], ['門前清自摸和', '沒有鳴牌，自己摸到和牌張'], ['平和', '門前清，四組都是順子，雀頭不是役牌，兩面聽'], ['斷么九', '全部是二到八的數牌'], ['一盃口', '門前清，兩組一樣的順子'], ['役牌', '白、發、中，或自己的風、場上的風，湊成刻子'], ['海底摸月', '用最後一張牌自摸'], ['河底撈魚', '用最後一張捨牌榮和'], ['嶺上開花', '開槓後補的牌自摸'], ['搶槓', '別人加槓的牌剛好是你要的']]],
    ['2 番', [['雙立直', '自己第一次打牌就立直'], ['七對子', '門前清，七組不同的對子'], ['三色同順', '萬筒索同樣數字的順子（鳴牌 1 番）'], ['一氣通貫', '同花色 123、456、789（鳴牌 1 番）'], ['混全帶么九', '每組和雀頭都有么九牌或字牌（鳴牌 1 番）'], ['三色同刻', '萬筒索同樣數字的刻子'], ['三暗刻', '三組自己摸齊的刻子'], ['三槓子', '三組槓'], ['對對和', '四組都是刻子'], ['小三元', '白發中兩組刻子加一對'], ['混老頭', '全部是一、九和字牌']]],
    ['3 番以上', [['二盃口', '3 番，門前清，兩組一盃口'], ['純全帶么九', '3 番，每組和雀頭都有一或九（鳴牌 2 番）'], ['混一色', '3 番，一種花色加字牌（鳴牌 2 番）'], ['清一色', '6 番，只有一種花色（鳴牌 5 番）']]],
    ['役滿', [['國士無雙', '十三種么九字牌各一張，再加其中一張'], ['國士無雙十三面', '雙倍役滿。十三種各一張時聽牌，十三種都能和'], ['四暗刻', '四組自己摸齊的刻子'], ['四暗刻單騎', '雙倍役滿。四組刻子都齊了，只等雀頭'], ['大三元', '白發中三組刻子'], ['字一色', '全部是字牌'], ['綠一色', '只有二三四六八索和發'], ['清老頭', '全部是一和九'], ['小四喜', '風牌三組刻子加一對'], ['大四喜', '雙倍役滿。風牌四組刻子'], ['九蓮寶燈', '門前清，同花色 1112345678999 再加一張'], ['純正九蓮寶燈', '雙倍役滿。剛好是 1112345678999 時聽牌，一到九都能和'], ['四槓子', '四組槓'], ['天和', '莊家配牌就和'], ['地和', '閒家第一次摸牌就和']]]
  ];
  /** say：役名 → 日文讀音 */
  const yakuHTML = (say = () => '') => YK.map(([h, l]) => `<h3>${h}</h3><div class="rk">${l.map(([n, d]) => `<b>${n}<small>${say(n)}</small></b><span>${d}</span>`).join('')}</div>`).join('');
  const rulesHTML = () => `<p>輪到你時先摸一張，再打一張。湊成「四組＋一對」而且有役就能和：別人打的牌叫榮和，自己摸的叫自摸。</p>
      <p><b>寶牌：</b>桌子中央的指示牌，下一張就是寶牌（黃底），每張加 1 番；赤五也是。寶牌只加番數，不算役。</p>
      <p><b>鳴牌：</b>吃只能拿上家（左邊）的牌，碰和槓誰的都可以。鳴牌後就不能立直，要靠其他役和牌。</p>
      <p><b>振聽：</b>聽的牌裡只要有一種自己打過，或剛放過可以和的牌，就不能榮和，只能自摸。振聽時手牌上方會亮出紅色的「振聽！」，點一下看原因和解法。</p>
      <p><b>向聽：</b>還差幾張有用的牌才聽牌。一向聽＝再進一張就聽牌。</p>
      <p><b>這裡的規則：</b>25,000 點起、三張赤寶牌、可食斷、一炮可以多響、役滿最多複合到六倍、低於 0 點就結束。</p>`;
  /** 點「振聽！」的說明。why：own 自己打過、turn 剛放過（同巡）、riichi 立直後放過；rii 有沒有立直；mine 自己打過的聽牌；waits 全部的聽牌；open 有沒有鳴牌 */
  function furitenHTML({ why, rii, mine = '', waits = '', open = false, hog = (x) => `<p>${x}</p>` }) {
    const now = why === 'own' ? `你聽${waits}，但${mine === waits ? '' : `其中的${mine}`}自己打過，所以別人打出來${mine === waits ? '' : '，不管是哪一張'}都不能榮和。${rii ? '已經立直，不能換牌，這一局只能等自摸。' : '等自摸，或是換牌改聽沒打過的。'}`
      : why === 'riichi' ? `你立直後放過了能和的牌，這一局都不能再榮和，只能等自摸${waits}。` : `剛才有人打出你等的牌，你沒有和。等你自己再打一張牌，振聽就解除。`;
    const row = (k, n, a, b) => `<tr class="${k === why ? 'on' : ''}"><th>${n}${k === why ? '<em>你現在</em>' : ''}</th><td>${a}</td><td>${b}</td></tr>`;
    return `<h2>振聽</h2>${hog(now)}
      <h3>振聽是什麼</h3><p>已經聽牌，卻不能榮和（胡別人打的牌），只能自摸。很像台麻的「過水」，但管得更嚴，連自己打過的牌都算。</p>
      <table class="fz"><thead><tr><th></th><th>怎麼來的</th><th>什麼時候解除</th></tr></thead><tbody>
      ${row('own', '自己打過', '聽的牌裡，有一種自己打過，被吃碰走的也算。沒打過的那幾種也一起不能榮和', '換牌，改聽全都沒打過的')}
      ${row('turn', '剛放過<small>同巡振聽</small>', '別人打出你等的牌，你沒和。因為沒有役而不能和，也算放過', '自己再打出一張牌')}
      ${row('riichi', '立直後放過<small>立直振聽</small>', '立直以後，放過一次能和的牌', '這一局都不解除')}</tbody></table>
      <h3>怎麼破解</h3><p><b>等自摸：</b>振聽時照樣可以自摸。${open ? '你有鳴牌，自摸也要有役才能和。' : ''}</p><p><b>還沒立直：</b>剛放過的，自己再打一張就解除；自己打過的，就換牌改聽沒打過的。</p><p><b>已經立直：</b>不能換牌，只能等自摸。所以立直前先看一下，要聽的牌自己有沒有打過；選牌時會提醒「會振聽」。</p>
      <div class="row stick"><button type="button" class="pri" data-do="close">知道了</button></div>`;
  }
  const api = { cell, limitCell, pointsHTML, yakuHTML, rulesHTML, furitenHTML, YK, FUS, LIMITS };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.RiichiInfo = api;
})(typeof self !== 'undefined' ? self : globalThis);
