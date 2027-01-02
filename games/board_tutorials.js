/* 黑白棋、西瓜棋、十字戲的新手教學：寫死的棋譜與逐步說明，只教開頭與結局，跳過漫長的中盤。
   log 是一整局真實、合法的對局（結局的盤面就是從開頭一步一步走到的），測試會用規則引擎從頭重播到分出勝負。
     黑白棋、西瓜棋：一手兩個字（36 進位），與連線版的紀錄相同
     十字戲：一回合兩個字，先是骰子點數，再是走第幾枚（0～3），- 代表沒有棋可走
   parts 的 from、to 是第幾個動作；steps 裡 play:1 是要你自己動手的一步，對手的棋會自動走完；沒有 play 的只是說明。 */
(function (root) {
  'use strict';
  const DATA = {
    rv: {
      log: '11170i0j0q0t190p0y180k160l0h0o0b1e150x14030g080d0c1n1m1l1h0504020a1g1p1f1o1q061a010w1c09121i1b0v0u0n131j0m0e1d1k0f1r0700',
      parts: [
        { name: '開局', from: 0, to: 7, learn: '怎麼夾、怎麼翻，角落旁邊為什麼先別碰', steps: [
          { say: '你是黑方，先下。目標很簡單：棋盤下滿時，自己顏色的棋子比較多就贏。' },
          { play: 1, say: '下子一定要夾住對方。下在 f5，就能和 d5 的黑子一起夾住中間的白子 e5。點發亮的格子。' },
          { play: 1, say: 'e5 翻成黑子了。白方下 d6，把 d5 夾走。這次走斜線：下 c3，和 e5 夾住 d4。' },
          { play: 1, say: '白方下 d3，又把 d4 搶回去。下 c4，和 e4 夾住 d4。開局翻得少沒關係，重點是下次還有地方可下。' },
          { play: 1, say: '白方下 f4，斜斜夾走 e5。下 f6，和 d4 夾住 e5，再翻回來。' },
          { say: '開局記住三件事：一定要夾得到才能下、不用急著翻很多、角落旁邊的 b2、g2、b7、g7 先別碰，那會把角落送給對方。中盤省略，直接看結局。' }] },
        { name: '結局', from: 53, to: 60, learn: '搶角落、讓對方停一手，最後數棋子', steps: [
          { say: '中間省略了 46 手，這盤棋只剩 7 格。黑 18、白 39，看起來落後很多，可是四個角落都還空著。' },
          { play: 1, say: '現在只有 g2 和 h2 能下。下 g2，翻掉 f3 和 e4。' },
          { play: 1, say: '白方被逼著下在角落旁邊的 b7。角落開了！下 a8。角落的棋子沒有人夾得到，永遠是你的。' },
          { play: 1, say: '白方只剩 h2 一格可下。輪到你下 h8，和 a8 一起夾住整排底線。' },
          { play: 1, say: '白方沒有地方可下，要停一手，所以還是你下。下 h1，把右邊一整排翻過來。' },
          { play: 1, say: '白方又停一手。最後一格 a1，沿著斜線再翻 6 子。' }] }]
    },
    wm: {
      log: 'bni9ax4h2s0yct79bn6shefn414hf8i9gk5k3k7ahzfm6dgherfmhdgjf8hd4ofndo5hay',
      parts: [
        { name: '開局', from: 0, to: 13, learn: '沿線走一步，設陷阱圍住第一顆', steps: [
          { say: '你是黑方，每方六顆棋子。把對方圍到旁邊沒有空點，就能把它擊飛。對方剩兩顆，你就贏了。' },
          { play: 1, say: '每次沿著線走一步，到旁邊的空點。先點 18 的棋子，再點發亮的 15。' },
          { play: 1, say: '白方從 5 走到 9。換你把 17 走到 13，那裡有四條路，比較不會被圍。' },
          { play: 1, say: '白方從 4 走到 7。把 15 走到 10，貼住白方的 9。' },
          { play: 1, say: '白方從 7 走到 12。後面的棋也要跟上：21 走到 18，別讓前面的棋落單。' },
          { play: 1, say: '白方從 3 走到 4。再把 18 走到 15，連成一片。' },
          { play: 1, say: '白方從 2 走到 5。現在設陷阱：16 走到 8，故意把 16 空出來。' },
          { play: 1, say: '白子走進 16 了！16 旁邊只有 8、9、19，其中 8 和 19 都是你的棋。把 10 走到 9，堵住最後一個出口。' },
          { say: '圍死了，擊飛一顆！走之前也要看看自己的棋旁邊還有沒有空點。中盤省略，直接看結局。' }] },
        { name: '結局', from: 28, to: 35, learn: '一次圍住相連的兩顆，走到只剩兩子', steps: [
          { say: '中間省略了 15 手。你有 6 顆，白方剩 5 顆。白方的 7 和 12 連在一起，要整塊旁邊都沒有空點才算圍死。' },
          { play: 1, say: '7 和 12 這一塊，只剩 10 這個空點可以逃。把 9 走到 10。' },
          { play: 1, say: '一次擊飛兩顆！白方剩 3 顆，再擊飛一顆就贏。下一個目標是 6，它旁邊是 3、13、14。把 4 走到 3。' },
          { play: 1, say: '13 已經是你的棋，還差 14。先把 20 走到 17，準備過去。' },
          { play: 1, say: '白方沒有逃。把 17 走到 14，6 的三條路就全堵住了。' }] }]
    },
    ld: {
      log: '3-5-6060502-506010605061302-5063436061201310535033402351235160233062416363436221434141603312532253634113316062336030315033405350226060401220312062126052413251612241522233105222324232123332432252611233521232332252524232134262436221534163434153514-31322361516-53',
      parts: [
        { name: '開局', from: 0, to: 26, learn: '擲 6 出發、自己的棋不能同格、追上就擊飛', steps: [
          { say: '你是紅色，對手是黃色。把四枚棋子送出基地，順時針繞一圈，走進中間的終點，先全部到家的人贏。' },
          { play: 1, say: '大家輪流擲骰子。點一下骰子。' },
          { play: 1, say: '剛才是 3。棋子都在基地，要擲出 6 才能出發，所以換黃方，黃方也沒擲到 6。再擲一次。' },
          { play: 1, say: '是 6！點發亮的棋子，讓它站上起點。' },
          { play: 1, say: '擲出 6 可以再得一回合。繼續擲。' },
          { play: 1, say: '又是 6。可是起點已經有自己的棋，自己的棋不能站在同一格，其他三枚就不能出發，只能把這枚往前走 6 格。' },
          { play: 1, say: '擲 6 又多一回合，再擲。' },
          { play: 1, say: '往前走 5 格。' },
          { play: 1, say: '不是 6，換黃方。黃方擲出 2，還出不來。又輪到你。' },
          { play: 1, say: '再走 5 格。' },
          { play: 1, say: '黃方擲 6 出發，又走了 1 格，停在你前面 11 格的地方。擲擲看。' },
          { play: 1, say: '6 點可以讓新棋子出發，也可以走場上的棋。這次選擇追上去。' },
          { play: 1, say: '擲 6 再一回合。距離剩 5 格，擲出 5 就剛好追到。' },
          { play: 1, say: '是 5！停在對方棋子的那一格，就能把它擊飛回基地。' },
          { play: 1, say: '擊飛！黃方那枚要重新等 6。擊飛對方，你也能再得一回合。' },
          { play: 1, say: '又是 6。起點現在空著，可以讓第二枚棋子出發。' },
          { play: 1, say: '再擲一次。' },
          { play: 1, say: '這時走哪一枚都可以。這次讓前面那枚走 3 格。' },
          { say: '正式對局可以開「即刻出發」：沒有棋子可動時，金色骰子必擲出 6，出發後就換人、不再擲骰。這段教學沒有開。' },
          { say: '開局記住三件事：擲 6 出發、自己的棋不站同一格、追上對方就擊飛。中盤省略，直接看結局。' }] },
        { name: '結局', from: 244, to: 260, learn: '剛好的點數才能到家，四枚到齊就獲勝', steps: [
          { say: '中間省略了 109 次擲骰。你有兩枚到家了，另外兩枚離終點 3 格和 7 格。黃方也只差最後一枚，很緊張！' },
          { play: 1, say: '輪到你，擲骰子。' },
          { play: 1, say: '剛才是 4：前面那枚會超過終點，後面那枚的落點有自己的棋，兩枚都不能走。黃方走了 3 格，再換你擲。' },
          { play: 1, say: '是 3，剛剛好！讓離終點 3 格的棋子到家。' },
          { play: 1, say: '有棋子到家，可以再得一回合。' },
          { play: 1, say: '剩最後一枚。走 2 格，轉進自己顏色的中心路，在這裡不會被擊飛。' },
          { play: 1, say: '黃方擲出 6，又擲出 5，追得很快。你離終點剩 5 格，擲吧。' },
          { play: 1, say: '6 點會超過終點，不能走。不過擲出 6 還是可以再擲一次。' },
          { play: 1, say: '是 5，剛剛好！把最後一枚送回家。' }] }]
    }
  };
  /** 把 log 拆成一個一個動作 */
  const plies = key => key === 'ld' ? [...DATA[key].log] : DATA[key].log.match(/../g).map(x => parseInt(x, 36));
  /** 每個動作是不是由玩家（黑方、紅方）動手；沒有棋可走的 - 會自動換人 */
  function mine(key, E) {
    let s = key === 'ld' ? E.start(2) : E.start();
    return plies(key).map((m, i) => {
      if (key !== 'ld') { const me = s.side === 1; s = E.play(s, m); return me; }
      const me = s.turn === 0 && m !== '-'; s = i % 2 === 0 ? E.roll(s, +m) : m === '-' ? E.pass(s).s : E.move(s, +m).s; return me;
    });
  }

  /* ---------- 教學流程（兩人棋與十字戲共用） ----------
     畫面發亮的位置才會往下走；點錯由 miss() 說明現在該做什麼，不推進。隨時可以跳到結局或離開。
     host：load(n) 直接擺出第 n 個動作之前的局面；play(m, n) 演出一個動作，回傳 Promise；render() 重畫；start 開始對戰的按鈕動作 */
  function Tutor({ S, key, engine, host }) {
    const { tr } = S, D = DATA[key], list = plies(key), me = mine(key, engine); let part = 0, i = 0, at = 0, run = 0, ready = false, on = false;
    const P = () => D.parts[part], next = n => { while (n < P().to && !me[n]) n++; return n; };
    const label = () => tr(P().steps[i].play ? '示範這步' : i + 1 < P().steps.length ? '下一步' : '看結局'), more = () => part + 1 < D.parts.length && i + 1 < P().steps.length;
    const tools = () => S.mode('tut', `<button data-act="tutprev" ${part || i ? '' : 'disabled'}>${tr('上一步')}</button><button class="pri" data-act="tutnext" ${on && (ready || !P().steps[i].play) ? '' : 'disabled'}>${label()}</button>${more() ? `<button data-act="tutskip">${tr('跳到結局')}</button>` : ''}<button data-act="tutquit">${tr('離開')}</button>`);
    function miss(want) { S.sfx('error'); S.toast(ready ? want : P().steps[i].play ? tr('等這一步走完') : tr`看完說明，再按「${label()}」`); }
    function show() { ready = !!P().steps[i].play; tools(); host.render(); }
    function go(p, k) { part = p; i = k; run++; on = true; at = next(P().from); for (let j = 0; j < k; j++) if (P().steps[j].play) at = next(at + 1); host.load(at); S.hideModal(); show(); }
    async function hit() {
      if (!ready) return; ready = false; const id = run; tools();
      do { await host.play(list[at], at); if (id !== run) return; at++; } while (at < P().to && !me[at]);
      if (i + 1 < P().steps.length) { i++; show(); }
    }
    function step(d) { if (d < 0) return i ? go(part, i - 1) : part && go(part - 1, D.parts[part - 1].steps.length - 1); if (P().steps[i].play) return hit(); if (i + 1 < P().steps.length) { i++; return show(); } if (part + 1 < D.parts.length) go(part + 1, 0); }
    function stop() { if (!on) return; on = ready = false; run++; S.mode(''); }
    const choose = () => S.modal(`<h2 id="modalTitle">${tr('新手教學')}</h2><p>${tr('跟著真實的棋譜一步一步走。中盤很長，所以只練開頭和結局。')}</p><div class="lessons">${D.parts.map((p, n) => `<button data-act="tutgo" data-v="${n}"><b>${tr(p.name)}</b><small>${tr(p.learn)}</small><span>${tr`${p.steps.filter(x => x.play).length} 步`}</span></button>`).join('')}</div><div class="actions"><button data-act="menu">${tr('返回')}</button></div>`);
    const finish = (title, reason, art = '') => S.modal(`<div class="finish win"><small class="eyebrow">${tr('新手教學・結局')}</small><h2 id="modalTitle" class="finish-title">${tr('獲勝')}</h2><div class="hog"><span aria-hidden="true">🦔</span><p>${title}</p></div>${art}<p class="reason">${reason}</p>
      <div class="actions"><button data-act="tutmenu">${tr('再練一次')}</button><button class="pri" data-act="${host.start}">${tr('開始對戰鳩特')}</button><button data-act="menu">${tr('選單')}</button></div></div>`, 'result');
    function action(a, el) { if (a === 'tutmenu') { stop(); return choose(); } if (a === 'tutgo') return go(Number(el.dataset.v), 0); if (a === 'tutprev') return step(-1); if (a === 'tutnext') return step(1); if (a === 'tutskip') return go(part + 1, 0); if (a === 'tutquit') { stop(); host.quit(); } }
    return { action, stop, finish, hit, miss, relang: () => { if (on) tools(); }, get on() { return on; }, want: () => ready ? list[at] : null, list, text: () => ({ title: `${tr(P().name)} ${i + 1}／${P().steps.length}`, say: tr(P().steps[i].say) }) };
  }
  const api = { DATA, plies, mine, Tutor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BoardTutorials = api;
})(typeof self !== 'undefined' ? self : this);
