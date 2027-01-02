/* 鳩特十字戲「特鳩模式」的畫面：用卡面板、在棋盤上選棋／選格、棋子上的標記、隱身、十一張卡的動畫。
   規則在 ludo_tejiu.js；卡牌列、抽 2 選 1、大卡圖等與拉密共用 tejiu_cards.js。一般模式時這裡的元素全部隱藏，配色也不套用。
   app（ludo.js 提供）：L 介面語言（ludo_lang.js）、S 外殼、G() 目前對局、human(座位)、label(座位)、colors、names、toks 棋子按鈕、veiled(座位) 正在隱身而且這台不能看、look() 輪流玩時本人要看自己隱身的棋、free() 真人可以動手、use(卡)、pick(k)、pass()、place() 重擺棋子。 */
window.LudoTejiuUI = function (app) {
  'use strict';
  const T = window.LudoTejiu, { S, L } = app, { tr } = L, { $ } = S, nameOf = c => tr(T.CARDS[c].name), K = window.TejiuCards({ T, tr, brief: L.brief, snd: n => S.sfx(n), pick: k => app.pick(k) }), { esc, img, el, fly, buzz, reduce, sleep } = K;
  const PLANE = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M37 5c2 2 1 5-1 7l-7 7 5 15-3 3-9-12-7 7 1 5-3 2-3-6-6-3 2-3 5 1 7-7L6 12l3-3 15 5 7-7c2-2 5-3 6-2z" fill="#fff" stroke="#8c1c13" stroke-width="2.6" stroke-linejoin="round"/></svg>';
  const MARK = {
    hudun: '<svg viewBox="0 0 40 44" aria-hidden="true"><path d="M20 2l16 5v13c0 11-7 18-16 22C11 38 4 31 4 20V7z" fill="#2f74d6" stroke="#fff" stroke-width="3.5"/><path d="M12 21l6 6 11-12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    tonggui: '<svg viewBox="0 0 40 44" aria-hidden="true"><circle cx="18" cy="27" r="14.5" fill="#241014" stroke="#fff" stroke-width="3.5"/><path d="M27 15l5-6" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M33 1l1.8 5L40 8l-5.2 2L33 15l-1.8-5L26 8l5.2-2z" fill="#ffcf57"/><path d="M12 23l5 5m0-5l-5 5M20 23l5 5m0-5l-5 5" stroke="#ff6b57" stroke-width="2.6" stroke-linecap="round"/></svg>'
  };
  const board = $('board'), title = document.querySelector('header .title b'), tray = document.createElement('section'), aimArt = document.createElement('div'); let sh = null, aim = null, peek = '';
  /* 遊戲標題：特鳩模式時在「鳩特」兩個字上蓋「特鳩」印章，讀作「特鳩十字戲」。印章是 CSS 畫的，原本的字留在底下不動，位置與寬度都不變；關掉就還原成純文字 */
  const NAME = () => tr('鳩特十字戲');
  function stamp(el, on = true) {
    if (!el || !!el.querySelector('.tjseal') === on) return; const i = el.textContent.indexOf('鳩特'), t = el.textContent; if (i < 0) return;
    if (!on) { el.textContent = t; el.removeAttribute('aria-label'); if (el.tagName !== 'H2') el.removeAttribute('role'); return; }
    const s = document.createElement('span'); s.className = 'tjseal'; s.textContent = '鳩特'; el.replaceChildren(t.slice(0, i), s, t.slice(i + 2)); el.setAttribute('aria-label', t === NAME() ? NAME() + tr('・特鳩模式') : t); if (el.tagName !== 'H2') el.setAttribute('role', 'img');
  }
  tray.id = 'tjTray'; tray.hidden = true; tray.setAttribute('aria-label', tr('我的功能卡')); $('say').after(tray); aimArt.id = 'tjAim'; aimArt.hidden = true; board.append(aimArt);
  const tj = () => { const G = app.G(); return G && !G.preview && G.s.tj ? G : null; }, dot = p => `<span class="seat-dot" style="--c:${app.colors[p]}"></span>`;
  /** 卡牌列顯示誰的卡：一位真人時固定是他；同一台裝置輪流玩時是輪到的那位，而且要自己翻開 */
  const mine = G => G.humans.length === 1 ? G.humans[0] : app.human(G.s.turn) ? G.s.turn : null, shared = G => G.humans.length > 1, turnKey = G => G.s.turn + '.' + G.s.tj.n;

  function theme(on) { const was = document.body.classList.contains('tj'); document.body.classList.toggle('tj', !!on); stamp(title, !!on); if (on) K.preload(); if (was !== !!on) S.fit(); }

  /* ---------- 每次重畫時更新 ---------- */
  function paint() {
    const G = tj(), was = tray.hidden; theme(!!G || (S.modalOpen() && !!document.querySelector('#modal .tjsw.on'))); tray.hidden = !G; if (was !== tray.hidden) S.fit(); marks(G); badges(G);
    if (!G || G.over) { K.hidePick(); stopAim(); if (G && !tray.hidden) put(`<div class="tjinfo"><b>${tr('特鳩模式')}</b><span>${tr('這局結束了')}</span></div>`); return; }
    if (aim && !app.free()) stopAim();
    stale(); const s = G.s, X = s.tj, me = mine(G); if (aim) return drawAim();
    if (me === null) put(K.tray({ cards: [], ok: () => false, title: tr('輪到電腦'), sub: tr('輪到真人時才會顯示他的卡'), dir: s.seats.length > 2 ? X.dir : 0, dirName: tr('行動順序'), dirIcon: '↺↻' }));
    else {
      const cards = X.cards[me], full = cards.length >= T.HAND, left = T.EVERY - X.tc[me] % T.EVERY, go = app.free() && s.turn === me, down = shared(G) && peek !== turnKey(G);
      const st = X.mod[me] ? tr`下一次擲骰會是「${nameOf(X.mod[me])}」骰子` : X.skip[me] ? tr('⏭ 你的下一回合會被跳過') : T.hid(s, me) ? tr`👻 隱身中，再 ${X.hide[me]} 回合` : T.immune(s, me) ? tr('🛡 這一輪不會再被指定') : '';
      put(K.tray({ cards, ok: c => go && !T.blocked(s, c), down, title: full ? tr('已滿 3 張，先用掉才會再抽') : tr`再 ${left} 回合抽卡`, sub: st || tr(!cards.length ? '抽 2 張選 1 張' : down ? '點卡背看自己的卡' : X.used && s.turn === me ? '這回合已經用過卡' : '點卡片看說明、使用'), dir: s.seats.length > 2 ? X.dir : 0, dirName: tr('行動順序'), dirIcon: '↺↻' })
        + (go && app.veiled(me) ? `<button type="button" class="tjpass" data-tj="peek">${tr('看自己<br>的棋')}</button>` : app.stuck() ? `<button type="button" class="tjpass" data-tj="pass">${tr('不用卡<br>換下一位')}</button>` : ''));
    }
    if (X.offer && app.human(s.turn) && !S.modalOpen() && !G.busy) K.offer(X.offer, turnKey(G), shared(G) ? { gate: tr`我是${app.names[s.turn]}方，翻牌`, title: tr`${app.names[s.turn]}方抽卡！選一張留下` } : {}); else K.hidePick();
  }
  function put(html) { if (tray.dataset.h !== html) { tray.innerHTML = html; tray.dataset.h = html; } }
  /** 棋子上的標記：護盾、同歸（含剩下幾回合）；出國的棋換成原格的飛機標記。看不到的棋不留標記 */
  function marks(G) {
    app.toks.forEach((e, i) => {
      const p = i >> 2, t = i & 3, on = G && G.s.seats.includes(p) && !app.veiled(p), away = on && !hold.has(i) ? T.abroad(G.s, p, t) : 0, m = on && !away ? G.s.tj.mark[p][t] : '', left = away || (on ? T.rounds(G.s, p, t) : 0), key = away ? 'a' + away : m && m + (left || ''); if ((e.dataset.mk || '') === key) return;
      e.dataset.mk = key; const old = e.querySelector('.tokm'); if (old) old.remove(); e.classList.toggle('away', !!away); if (key) e.insertAdjacentHTML('beforeend', `<span class="tokm ${away ? 'air' : m}">${away ? PLANE : MARK[m]}${left ? `<i>${left}</i>` : ''}</span>`);
    });
  }
  const hold = new Set(); // 起飛動畫播完前，先不要換成飛機標記
  function markText(p, t) { const G = tj(); if (!G) return ''; const n = T.abroad(G.s, p, t), m = G.s.tj.mark[p][t], k = T.rounds(G.s, p, t); return (n ? tr`，出國中，再 ${n} 回合回來` : '') + (m ? tr`，掛著${nameOf(m)}` + (k ? tr`，再 ${k} 回合` : '') : '') + (T.hid(G.s, p) ? tr('，隱身中') : ''); }
  /** 名牌上的小標：卡片張數公開、內容不公開；💥🐢 下一次擲骰被改、⏭ 下回合被跳過、👻 隱身中（剩幾回合）、🛡 這一輪不能再被指定 */
  function badges(G) {
    for (let p = 0; p < 4; p++) {
      const e = $('seat' + p); let b = e.querySelector('.tjseat'); if (!G || !G.s.seats.includes(p)) { if (b) b.remove(); continue; } if (!b) { b = document.createElement('span'); b.className = 'tjseat'; e.append(b); }
      const X = G.s.tj, icon = [X.mod[p] === 'baodian' ? '💥' : X.mod[p] ? '🐢' : '', X.skip[p] ? '⏭' : '', T.hid(G.s, p) ? `👻<i>${X.hide[p]}</i>` : '', !X.mod[p] && !X.skip[p] && T.immune(G.s, p) ? '🛡' : ''].join(''), h = K.badge(X.cards[p].length, icon); if (b.dataset.h !== h) { b.innerHTML = h; b.dataset.h = h; }
    }
  }

  /* ---------- 用卡面板：放大看卡圖與說明，選玩家後使用；要選棋或選格的卡，接著在棋盤上選 ---------- */
  function open(c) { sh = { c, p: null }; draw(); }
  function draw() {
    const G = tj(); if (!G || !sh) return; const { c } = sh, def = T.CARDS[c], s = G.s, go = app.free() && s.turn === mine(G), why = (sh.go = go, !go) ? tr('輪到你時才能使用。') : tr(T.WHY[T.blocked(s, c)] || ''), ts = why ? [] : T.targets(s, c); if (sh.p === null && ts.length === 1) sh.p = ts[0];
    const who = why || !def.target ? '' : `<p class="stp"><b>${tr(c === 'tiaoguo' ? '指定對手' : '指定玩家')}</b></p><div class="tjwho">${s.seats.filter(p => c !== 'tiaoguo' || p !== s.turn).map(p => `<button type="button" class="${sh.p === p ? 'on' : ''}" data-tj="who" data-p="${p}" ${ts.includes(p) ? '' : 'disabled'}><b>${dot(p)}${p === s.turn ? tr('自己') : tr`${app.names[p]}方`}</b><small>${ts.includes(p) ? tr`到家 ${T.done(s, p)}／4` : tr(p !== s.turn && T.hid(s, p) ? '👻 隱身中，不能指定' : T.immune(s, p) ? '🛡 這輪已被指定' : '場上沒有棋')}</small></button>`).join('')}</div>`;
    S.modal(`<div class="sheet tjsheet"><div class="tjtop">${img(c, 'big')}<div><h2 id="modalTitle">${nameOf(c)}</h2><p>${tr(def.desc)}</p><p class="tjwarn">${def.dice ? tr('骰子卡：不佔回合，用完照常擲骰、走棋。') : def.late && s.die != null && go && !why ? tr`用卡後這回合直接結束，放棄這次擲出的 ${s.die}，不能移動。` : tr('用卡後這回合直接結束，不能擲骰、不能移動。')}</p></div></div>${why ? `<p class="tjwhy">${why}</p>` : who}
      <div class="actions"><button type="button" data-tj="close">${tr('關閉')}</button><button type="button" class="pri" data-tj="use" ${why || (def.target && sh.p === null) ? 'disabled' : ''}>${tr(def.tok ? '去棋盤選棋子' : def.cell ? '去棋盤選格子' : '使用')}</button></div></div>`, 'tjm');
  }
  /** 說明開著時換人了（連線時會發生）：重畫，按鈕跟著變 */
  const stale = () => { const G = tj(); if (sh && G && S.modalOpen() && $('modal').className === 'tjm' && sh.go !== (app.free() && G.s.turn === mine(G))) draw(); };
  function closeSheet() { sh = null; if (S.modalOpen() && $('modal').className === 'tjm') S.hideModal(); }

  /* ---------- 在棋盤上選：可以選的地方發亮，點最靠近的一個，再按確定 ---------- */
  function startAim(c) { const s = tj().s; aim = { c, list: T.CARDS[c].tok ? T.picks(s, c).map(({ p, t }) => ({ p, t, at: T.cell(p, s.pos[p][t]) })) : T.cells(s).map(a => ({ cell: a, at: T.TRACK[a] })), k: -1 }; if (aim.list.length === 1) aim.k = 0; board.classList.add('aiming'); drawAim(); app.redraw(); }
  function stopAim() { if (!aim) return; aim = null; aimArt.hidden = true; aimArt.innerHTML = ''; board.classList.remove('aiming'); }
  const stack = x => aim.list.filter(y => y.at[0] === x.at[0] && y.at[1] === x.at[1]); // 不同人的棋可能停在同一格
  function drawAim() {
    const tok = T.CARDS[aim.c].tok, any = T.CARDS[aim.c].any, on = aim.k >= 0, x = aim.list[aim.k], twin = tok && on ? stack(x).length : 0; aimArt.hidden = false; aimArt.className = tok ? 'aimt' : 'aimc'; aimArt.innerHTML = aim.list.map((x, k) => `<i class="${k === aim.k ? 'on' : ''}" style="left:${(x.at[1] + .5) / 15 * 100}%;top:${(x.at[0] + .5) / 15 * 100}%"></i>`).join('');
    put(`${img(aim.c, 'tjmini')}<div class="tjinfo"><b>${nameOf(aim.c)}：${any && on ? tr`${x.p === tj().s.turn ? tr('自己') : tr`${app.names[x.p]}方`}的棋` : tr(any ? '選一枚，別人的也行' : tok ? '選一枚棋子' : '選一格埋陷阱')}</b><span>${tr(on ? (tok ? (twin > 1 ? '再點一次換同格另一枚' : '選好了，按「確定」') : '選好了；埋下後不會有記號，記住位置') : '點棋盤上發亮的地方')}</span></div><button type="button" class="tjgo" data-tj="cancel">${tr('取消')}</button><button type="button" class="tjgo pri" data-tj="go" ${on ? '' : 'disabled'}>${tr('確定')}</button>`);
  }
  board.addEventListener('click', e => {
    if (!aim) return; e.stopPropagation(); e.preventDefault(); const b = board.getBoundingClientRect(), c = (e.clientX - b.left) / b.width * 15 - .5, r = (e.clientY - b.top) / b.height * 15 - .5; let best = 1.6, k = -1;
    aim.list.forEach((x, i) => { const d = Math.hypot(x.at[0] - r, x.at[1] - c); if (d < best) { best = d; k = i; } }); if (k < 0) return S.sfx('error'); const same = stack(aim.list[k]), i = same.indexOf(aim.list[aim.k]); aim.k = aim.list.indexOf(same[(i + 1) % same.length]); S.sfx('tap'); drawAim();
  }, true);

  /* ---------- 說明與開關 ---------- */
  const rare = c => T.CARDS[c].rare ? `<em>${tr('稀有')}</em>` : '';
  const rules = () => L.blocks(`<p>每 3 個自己的回合抽 2 張功能卡、選 1 張留下，手上最多 3 張，每回合限用 1 張。</p><p><b>用卡那回合不能擲骰、不能移動</b>，而且要在回合一開始用。只有骰子卡例外：重擲、爆點、烏龜免費，用完照常走棋。</p>
    <p><b>出國比較特別</b>：擲骰後、走棋前也能用，用了就放棄這次的點數，直接換下一位；擲完沒有棋可走時也可以用。</p>
    <p>爆點、烏龜、跳過是指定型：同一位玩家一輪最多被指定一次（🛡）。「即刻出發」的金色骰子一定是 6，爆點和烏龜會留到他下一次一般擲骰。兩人局沒有迴轉。</p>
    <p><b>爆點用在別人身上</b>：他這次走的棋一律不會轉進終點通道，走到入口會直接衝過去，再繞一圈。已經在通道裡的棋不受影響，點數太多就不能走。用在自己身上則照平常轉進終點。</p>
    <p><b>護盾擋不了爆點、烏龜、跳過</b>：這三張指定的是玩家，不是棋子。被爆點時，有護盾的棋和其他棋一樣走 8～10，也一樣會衝過終點入口。出國選的是棋子，所以<b>別人有護盾的棋不能選</b>，只有主人自己可以。</p>
    <p>護盾擋「被踩」和「落穴」：用卡那回合算第一回合，到你的第三個回合開始時結束，擋幾次都不會提早用掉。有護盾的棋<b>自己照樣可以踩人</b>。有護盾的棋停在落穴上沒事，也不會有提示，落穴還留在原地。自己踩到同歸的棋還是會回家，進終點通道就卸下。</p>
    <p><b>踩到別人的護盾會反彈</b>：沿原路彈回上一格。那一格有對手的棋就踩回家，有同歸或落穴也照常觸發；又是護盾，或站著自己的棋，就再往回一格，最多退回原本出發的地方。擲 6 出發時起點有護盾，就退回基地。爆點那一步不踩人，不會反彈；出國的護盾棋不在場上，也不會擋。</p>
    <p>同歸有效五回合：用卡那回合算第一回合，到你的第五個回合開始時消失。標記上的數字是剩下的回合，進終點通道也會卸下。</p>
    <p>出國可以選<b>外圈上任何人的棋</b>（別人有護盾的除外），讓它三回合動不了，期間<b>不會被踩到</b>：送自己的棋躲開追兵，或送別人的棋讓它動不了。身上的護盾、同歸照常倒數，不會暫停；出國時被走到同一格，也不會觸發同歸。送自己的，用卡那回合算第一回合；送別人的，從他的下一回合開始算。出國不是指定型，不受 🛡 限制。</p>
    <p><b>隱身</b>三回合：用卡那回合算第一回合，到你的第三個回合開始時現身。期間別人看不到你的棋、到家幾枚和走到哪裡，爆點、烏龜、跳過、出國也都不能用在你身上；你自己看是半透明的。<b>隱身不是無敵</b>：剛好被走到同一格，照樣回家。落穴有效，退散也會讓隱身的棋後退。</p>`) + K.gallery(rare);
  const toggle = on => `<button type="button" class="tjsw ${on ? 'on' : ''}" data-act="tjmode" role="switch" aria-checked="${!!on}"><img src="${T.imgOf('back')}" alt=""><span><b>${tr('特鳩模式')}</b>${tr('每 3 回合抽功能卡：爆點、烏龜、出國、落穴…')}</span><i>${tr(on ? '開' : '關')}</i></button>`;

  /* ---------- 動畫 ---------- */
  const seat = p => $('seat' + p), tok = (p, t) => app.toks[p * 4 + t], who = p => esc(app.label(p));
  const add = (box, cls, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; box.append(d); return d; };
  /** 用卡：大卡圖＋效果。落穴只說「有人」，不寫是誰、在哪一格。ev 是規則引擎給的公開內容（落穴沒有位置），before 是用卡前的局面 */
  async function fx(ev, after) {
    const { s: p, c } = ev, def = T.CARDS[c], at = def.any ? ev.p : p, from = app.veiled(at) ? seat(at) : tok(at, ev.t), /* 隱身的棋：動畫從名牌出發，不透露位置 */ hot = (def.target || def.any) && ev.p !== p && app.human(ev.p); if (c === 'chuguo') hold.add(at * 4 + ev.t); marks(tj());
    const { box, live, out, ms } = await K.intro(c, { from: def.cell ? board : app.human(p) ? tray : seat(p), hot, html: (def.cell ? tr('有人使用「落穴」') : tr`<b>${who(p)}</b> 使用「${nameOf(c)}」` + (def.target || def.any ? ` → <b>${def.any ? tr`${ev.p === p ? tr('自己') : who(ev.p)}的棋` : ev.p === p ? tr('自己') : who(ev.p)}</b>` : '')) + (L.brief(c) ? `<small class="tjfxs">${L.brief(c)}</small>` : '') }), end = () => { hold.delete(at * 4 + ev.t); if (live()) K.clearFx(); }; if (!live()) return end();
    out(); box.classList.add('see');
    if (c === 'baodian') { S.sfx('tjboom'); buzz([30, 30, 120]); add(box, 'tjboom', '<b>9</b>' + [8, 8, 8, 9, 9, 10].map((n, i) => `<i style="--a:${i * 60 + 10}deg">${n}</i>`).join('')); await ms(1000); fly(box, '<span class="tjsnow big">💥</span>', box, seat(ev.p), 0, 500); await ms(550); }
    else if (c === 'wugui') { S.sfx('tjslow'); buzz([40, 160, 40]); add(box, 'tjturtle', '<span>🐢</span><i>1</i>'); await ms(2000); }
    else if (c === 'chuguo') { await takeoff(box, from, ms); }
    else if (c === 'hudun' || c === 'tonggui') { S.sfx('tjget'); fly(box, `<span class="tjbigm">${MARK[c]}</span>`, box, from, 0, 750); await ms(900); }
    else if (c === 'yinshen') { S.sfx('tjwhoosh'); add(box, 'tjhide', '<svg aria-hidden="true"><use href="#pawn"/></svg>'.repeat(4)).style.setProperty('--c', app.colors[p]); K.say(box, tr`<b>${who(p)}</b> 的棋隱身了…`); await ms(1500); }
    else if (c === 'huizhuan') { S.sfx('tjwhoosh'); add(box, 'tjspin' + (after.tj.dir < 0 ? ' rev' : ''), '↻'); await ms(1200); }
    else if (c === 'tiaoguo') { S.sfx('tjwhoosh'); fly(box, '<span class="tjsnow big">⏭</span>', seat(p), seat(ev.p), 0, 800); await ms(1000); }
    else if (c === 'luoxue') { S.sfx('tjdig'); buzz([20, 60, 20]); add(box, 'tjhole', '<i></i><i></i><i></i>'); K.say(box, tr('路上某一格多了一個落穴…')); await ms(1500); }
    else if (c === 'chongzhi') { S.sfx('tjwhoosh'); fly(box, '<span class="tjsnow big">🎲</span>', box, $('dice'), 0, 600); await ms(650); }
    else if (c === 'tuisan') { S.sfx('tjwhoosh'); add(box, 'tjwind', '<i></i><i></i><i></i><i></i>'); await ms(600); }
    end();
  }
  /** 出國：飛機從棋子的位置起飛，繞一圈飛出畫面 */
  async function takeoff(box, from, ms) {
    S.sfx('tjplane'); buzz([20, 40, 20, 40, 60]); const a = K.mid(from), d = add(box, 'tjplane', PLANE), W = innerWidth, H = innerHeight, at = (x, y, r, k) => ({ transform: `translate(${x}px,${y}px) translate(-50%,-50%) rotate(${r}deg) scale(${k})` });
    if (d.animate) d.animate([at(a.x, a.y, 0, .3), { ...at(a.x + (W / 2 - a.x) * .5, a.y - 30, 10, .7), offset: .25 }, { ...at(W * .3, H * .42, -25, 1.3), offset: .55 }, { ...at(W * .62, H * .3, 5, 1.2), offset: .78 }, at(W + 90, -60, 0, .8)], { duration: reduce ? 1 : 1900, easing: 'ease-in-out', fill: 'both' }); await ms(1900);
  }
  /** 踩到護盾：在那一格亮一下，接著由棋盤把棋滑回去 */
  function bump(at) { S.sfx('knock'); buzz([25, 30, 25]); S.banner(tr('護盾反彈！'), 'hit'); if (!reduce) spot('bump', at); }
  const spot = (kind, at) => { const d = document.createElement('div'); d.className = 'tjspot ' + kind; d.style.left = (at[1] + .5) / 15 * 100 + '%'; d.style.top = (at[0] + .5) / 15 * 100 + '%'; $('effects').append(d); setTimeout(() => d.remove(), 1400); };
  /** 停下來之後的反應：掉進落穴、同歸於盡。at 是哪一格；隱身的棋沒有 at，只說發生了什麼 */
  async function fall(kind, at) { S.sfx(kind === 'trap' ? 'tjfall' : 'tjboom'); buzz([60, 40, 90]); S.banner(tr(kind === 'trap' ? '掉進落穴！' : '同歸於盡！'), 'tjbad'); if (at) spot(kind, at); await sleep(reduce ? 100 : 620); }
  /** 剛換人：誰被跳過、誰回國了、誰現身了 */
  function news(s) { const x = [s.tj.sk.length ? tr`${s.tj.sk.map(who).join('、')} 被跳過！` : '', s.tj.back.length ? tr`✈ ${[...new Set(s.tj.back.map(b => b[0]))].map(who).join('、')} 的棋回國了` : '', (s.tj.seen || []).length ? tr`👻 ${s.tj.seen.map(who).join('、')} 現身了` : ''].filter(Boolean); if (x.length) K.note(x.join('　')); }
  /* 換了介面語言：標題換字（印章先拿掉，重畫時再蓋上），抽卡面板收起來讓它用新的語言重開 */
  function relang() { stamp(title, false); title.textContent = NAME(); tray.setAttribute('aria-label', tr('我的功能卡')); K.hidePick(); }
  function reset() { K.reset(); stopAim(); hold.clear(); sh = null; peek = ''; }

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-tj]'); if (!b || b.disabled || b.closest('#tjPick')) return; const a = b.dataset.tj, G = tj(); if (a === 'gmsave' || a === 'gmclear') return app.gmRun(a); if (!G) return;
    if (a === 'peek') { peek = turnKey(G); app.look(); S.sfx('tjflip'); return app.redraw(); }
    if (a === 'open') { S.sfx('tap'); return open(b.dataset.c); }
    if (a === 'pass') { S.sfx('tap'); return app.pass(); }
    if (a === 'cancel') { S.sfx('tap'); stopAim(); return app.redraw(); }
    if (a === 'go' && aim && aim.k >= 0) { const x = aim.list[aim.k], u = { c: aim.c, ...(x.t === undefined ? { cell: x.cell } : T.CARDS[aim.c].any ? { p: x.p, t: x.t } : { t: x.t }) }; stopAim(); app.redraw(); return app.use(u); }
    if (a === 'close') { S.sfx('tap'); closeSheet(); return app.redraw(); }
    if (!sh) return;
    if (a === 'who') { sh.p = +b.dataset.p; S.sfx('tap'); return draw(); }
    if (a === 'use') { const { c, p } = sh; closeSheet(); if (!app.free()) return app.redraw(); if (T.CARDS[c].tok || T.CARDS[c].cell) { S.sfx('tap'); return startAim(c); } return app.use(T.CARDS[c].target ? { c, p } : { c }); }
  });
  return { PLATE: '<em class="tjtag">特鳩</em>', stamp, again: () => K.hidePick(), md: K.md, gmForm: K.gmForm, gmRun: K.gmRun, gmSync: K.gmSync, theme, paint, reset, fx, bump, fall, news, rules, toggle, markText, relang, get aiming() { return !!aim; } };
};
