/* 鳩特十字戲：棋盤、棋兵、立體骰子，單機、本地多人、線上對決與新手教學；規則在 ludo_engine.js。
   節慶「特鳩模式」：對局有 s.tj 時才會用到 ludo_tejiu.js（規則）與 ludo_tejiu_ui.js（畫面），沒有就完全照一般模式。
   入口只在開放期間或 GM 的裝置上出現：GATE（rummikub_tejiu_gate.js）與拉密共用同一份開放期間、同一套 GM 辨識。
   介面語言（中文／日本語）在 ludo_lang.js：L.tr 包住所有顯示的字，只換這台裝置的畫面，不進存檔以外的任何資料，也不送到連線房。
   每位玩家的名牌直接放在棋盤上自己的基地裡，手機不用另外留位置。 */
(function () {
  'use strict';
  const E = window.LudoEngine, TJ = window.LudoTejiu, GATE = window.RummikubTejiuGate, L = window.LudoLang, { tr } = L, NAMES = ['紅', '綠', '黃', '藍'], COLORS = ['#d63c30', '#2c9a58', '#f0b429', '#2f74d6'], LEVELS = ['嬰兒鳩特', '青年鳩特', '大師鳩特'];
  const INFO = ['骰骰子的運氣非常差，隨意挑一枚棋走。', '骰骰子的運氣比較差，會搶著擊飛對手、進終點和出發。', '骰骰子的運氣正常，還會衡量被追上的風險，保護走得遠的棋。'];
  L.page(); let G = null, epoch = 0, X = null; // X：特鳩模式的畫面
  const S = window.BoardShell({
    key: 'ld', title: '鳩特十字戲', sound: 'ludo', defaults: { tj: 0, level: 1, total: 4, humans: 1, rush: 1 }, game: () => G && !G.preview ? G : null, render, pick, action, tr, langs: L.toggle, onEmoji: e => { if (G && G.net) N.emoji(e); }, cover: () => `<div class="crest" aria-hidden="true"><svg viewBox="0 0 120 132"><path d="M32 20l-7-15 17 9L60 0l18 14 17-9-7 15z" fill="#ffd76b" stroke="#8a5f12" stroke-width="2.5" stroke-linejoin="round"/><path d="M12 26h96v44c0 30-22 48-48 60C34 118 12 100 12 70z" fill="#fff6e0" stroke="#d9a93f" stroke-width="5"/><path d="M19 33h39v43H19.6C19 73 19 70 19 68z" fill="#2c9a58"/><path d="M62 33h39v35c0 3 0 5-.6 8H62z" fill="#f0b429"/><path d="M20.5 80H58v41C40 112 25 99 20.5 80z" fill="#d63c30"/><path d="M62 80h37.5C95 99 80 112 62 121z" fill="#2f74d6"/><rect x="41" y="56" width="38" height="38" rx="9" fill="#fffdf4" stroke="#c9ab6d" stroke-width="2.5"/><g fill="#26315f"><circle cx="50.5" cy="65.5" r="3.7"/><circle cx="69.5" cy="65.5" r="3.7"/><circle cx="50.5" cy="75" r="3.7"/><circle cx="69.5" cy="75" r="3.7"/><circle cx="50.5" cy="84.5" r="3.7"/><circle cx="69.5" cy="84.5" r="3.7"/></g></svg></div><h2 id="modalTitle">${tr('鳩特十字戲')}</h2><p>${tr('擲骰子、繞一圈，把四枚棋子都送回家')}</p>`,
    icon: i => `<svg class="pawn" style="--c:${COLORS[i]}"><use href="#pawn"/></svg>`, rank: i => `<span class="mini-die">${'<i></i>'.repeat([1, 3, 6][i])}</span>`,
    rules: () => L.blocks(`<ol class="rules"><li>2～4 人，每人四枚棋子，由電腦補足空位；順時針輪流擲一顆骰子。</li>
      <li><b>擲出 6</b> 才能把一枚棋子從基地放到自己的起點，也可以改走場上的棋子。</li>
      <li><b>即刻出發</b>（開局時可選，預設開）：沒有棋子可動時，該回合必擲出 6。這時骰子會變成金色，六面都是六點；每位玩家都適用，電腦也一樣。棋子<b>出發後停在起點，這回合就結束</b>，換下一位，不再擲骰；出發時擊飛對方也一樣。</li>
      <li>棋子<b>順時針</b>繞外圈，快滿一圈時轉進自己顏色的中心路；途中可以越過任何棋子。</li>
      <li>停在對方棋子所在的格子，就把對方<b>擊飛</b>回基地。</li>
      <li><b>自己的棋子不能站在同一格</b>：落點已經有自己的棋，那枚就不能走；起點被自己佔住時也不能出發。只有終點可以都站上去。</li>
      <li><b>擲出 6、擊飛對方、有棋子到終點</b>，都可以再得一回合（同時發生也只多一回合）；只有「即刻出發」的金色 6 例外。</li>
      <li>必須擲出<b>剛好的點數</b>才能進終點；點數太多，那枚棋就不能走。沒有棋可走就換下一位。</li>
      <li><b>最先讓四枚棋子全部到終點的人獲勝</b>。</li></ol>
      <p class="note">除了「即刻出發」是本站自訂，其餘照條目規則：不設安全格，連擲三次 6 也不受罰。骰子有運氣成分，所以沒有悔棋。</p>
      <p class="note">電腦的程度也看骰運：嬰兒鳩特骰骰子的運氣非常差，青年鳩特比較差，大師鳩特正常。真人的骰子不受影響。</p>
      <p class="note">規則依據：<a href="https://zh.wikipedia.org/wiki/%E8%8B%B1%E5%9C%8B%E5%8D%81%E5%AD%97%E6%88%B2" target="_blank" rel="noopener">維基百科的 Ludo 條目</a></p>`)
  });
  const { $, LS, OPT } = S, wait = ms => new Promise(r => setTimeout(r, ms));
  const fresh = (s, o) => ({ s, view: copy(s.pos), humans: [0], level: 1, elapsed: 0, log: [], over: false, busy: false, cue: 0, ...o });
  function reset() { epoch++; S.clearEmoji(); if (X) X.reset(); G = fresh(E.start(4), { preview: true }); render(); S.fit(); }

  /* ---------- 新手教學、線上對決：流程各在自己的模組，這裡只負責把動作擺出來 ---------- */
  const T = window.BoardTutorials.Tutor({ S, key: 'ld', engine: E, host: {
    start: 'solo', render: () => { render(); S.fit(); }, quit: () => { reset(); showMenu(); },
    load(n) { epoch++; let s = E.start(2); T.list.slice(0, n).forEach((m, i) => { s = i % 2 === 0 ? E.roll(s, +m) : m === '-' ? E.pass(s).s : E.move(s, +m).s; }); G = fresh(s, { tut: true, lastDie: n ? +T.list[(n - 1) >> 1 << 1] : 6 }); },
    async play(m, n) { if (!human(G.s.turn) && !await hold(450, epoch)) return; return m === '-' ? skip() : n % 2 === 0 ? roll(+m) : play(+m); }
  } });
  const N = window.BoardOnline({ S, key: 'ld', engine: E, tejiu: {
    rules: TJ, allowed: () => GATE.allowed(), wish: () => tjOn(), gate: () => ({ open: GATE.isOpen(), gm: GATE.gm }), online: net => { GATE.setClock(net.now); GATE.refresh(); }, // 連線後改用伺服器時間判斷開放期間
    get tag() { return X.PLATE; }, get note() { return tr('每 3 回合抽 2 張功能卡選 1 張；用一般卡那回合不能走棋。'); }, theme: on => X.theme(on), cards: back => cardsHtml(back, tr(back === 'close' ? '回到對局' : '回房間'))
  }, host: {
    log: () => G.acts || '', render: g => { if (!G.net) return; if (g) G.g = g; G.names = names(G.g); render(); }, reset, menu: showMenu, confirm: confirmBox, emojiId: s => String(s.p), apply: (a, g) => { G.g = g; if (human(G.s.turn) && g.status === 'playing' && g.seats.find(x => x.p === G.s.turn).ctl === 'h') S.toast(tr(G.s.tj && G.s.tj.offer ? '時間到，自動幫你收下一張功能卡' : '時間到，自動幫你走了一步')); return step(a); },
    begin(g, me) { S.clearEmoji(); X.reset(); G = fresh(E.start(g.seats.length), { net: true, seed: g.seed, humans: [g.seats[me].p] }); this.load(g); S.sfx('start'); S.fit(); },
    load(g) { epoch++; X.reset(); const v = N.O.replay(g); Object.assign(G, { g, s: v.s, view: copy(v.s.pos), acts: g.log, names: names(g), busy: false, rolling: false, walking: false, lastDie: v.last }); render(); if (g.tj) S.fit(); },
    same: v => !!v && sum(G.s) === sum(v.s),
    end(g) { if (g.why === 'win') return finish(); epoch++; G.over = true; G.why = '有玩家離線太久，房主結束了這局。'; render(); showAbort(); }
  } });
  S.routes.tut = T.action; S.routes.net = N.action;
  /* 局面的摘要：連線時比對畫面和房間紀錄是不是同一個局面 */
  const sum = s => JSON.stringify([s.turn, s.die, s.winner, s.seats.map(k => s.pos[k]), s.tj && Object.entries(s.tj).sort((a, b) => a[0] < b[0] ? -1 : 1)]);
  function names(g) { const out = {}; for (const x of g.seats) if (x.k === 'h') out[x.p] = { me: x.uid === N.uid, n: x.n, bot: x.ctl === 'b' }; return out; } // 顯示時才組成文字，換語言不必重抓
  const eng = () => G.s.tj ? TJ : E; // 這局用哪一套規則
  const tjOn = () => GATE.allowed() && !!OPT.tj; // 開局要不要用特鳩模式；OPT.tj 是裝置記住的選擇，不在開放期間時保留但不生效
  const human = seat => G.humans.includes(seat), local = () => G && !G.preview && !G.over && !G.tut && !G.net; // local：可以存檔續局的單機對局
  /* 特鳩模式的「隱身」：這個座位的棋現在不能出現在畫面上（自己看得到，是半透明的）。同一台裝置輪流玩時，輪到本人按「看自己的棋」才會出現，換人就收起來。對局結束後全部現身 */
  const veiled = seat => !!G.s.tj && !G.preview && !G.over && TJ.hid(G.s, seat) && (G.humans.length === 1 ? G.humans[0] : G.eye) !== seat;
  const color = seat => tr(NAMES[seat]), side = seat => tr`${color(seat)}方`, botName = seat => color(seat) + '・' + tr(LEVELS[G.level]), called = x => x.me ? tr('你') : x.n + (x.bot ? tr('（電腦代走）') : '');
  const label = seat => G.net ? (G.names[seat] ? called(G.names[seat]) : botName(seat)) : G.tut ? (seat ? side(2) : tr('你')) : human(seat) ? (G.humans.length === 1 ? tr('你') : side(seat)) : botName(seat), isYou = seat => label(seat) === tr('你');

  /* ---------- 棋盤 ---------- */
  const TOP = s => s === 1 || s === 2, SLOT = (s, t) => { const [r, c] = E.YARD[s]; return [r + (TOP(s) ? 2.5 : .7) + (t >> 1) * 1.8, c + 1.4 + (t & 1) * 2.2]; }; // 基地四個位置（格）：上方兩家的名牌在上緣，下方兩家在下緣
  const spot = (s, p, t) => p < 0 ? SLOT(s, t) : E.cell(s, p, t);
  (function art() {
    const tile = ([r, c], fill, edge) => `<rect x="${c * 100 + 5}" y="${r * 100 + 9}" width="90" height="88" rx="17" fill="${edge}"/><rect x="${c * 100 + 5}" y="${r * 100 + 4}" width="90" height="87" rx="17" fill="${fill}"/><rect x="${c * 100 + 11}" y="${r * 100 + 9}" width="78" height="30" rx="13" fill="#fff" fill-opacity=".22"/>`;
    const DARK = ['#9c2219', '#1b6d3b', '#b87f0c', '#1c4f9c'], CREAM = ['#fffaf0', '#d8c49a'];
    let h = '<rect width="1500" height="1500" fill="#ecdcb4"/>';
    E.YARD.forEach(([r, c], s) => {
      const x = c * 100, y = r * 100, by = y + (TOP(s) ? 196 : 24);
      h += `<rect x="${x + 8}" y="${y + 14}" width="584" height="580" rx="52" fill="${DARK[s]}"/><rect x="${x + 8}" y="${y + 6}" width="584" height="580" rx="52" fill="${COLORS[s]}"/><rect x="${x + 30}" y="${by}" width="540" height="376" rx="38" fill="${DARK[s]}" fill-opacity=".55"/><rect x="${x + 30}" y="${by + 7}" width="540" height="369" rx="36" fill="#fff6e0"/>`;
      for (let t = 0; t < 4; t++) { const [a, b] = SLOT(s, t), X = b * 100 + 50, Y = a * 100 + 50; h += `<ellipse cx="${X}" cy="${Y + 8}" rx="74" ry="66" fill="${COLORS[s]}" fill-opacity=".2"/><ellipse cx="${X}" cy="${Y + 8}" rx="74" ry="66" fill="none" stroke="${COLORS[s]}" stroke-opacity=".75" stroke-width="6"/>`; }
    });
    E.TRACK.forEach((p, i) => { const s = E.START.indexOf(i); h += s >= 0 ? tile(p, COLORS[s], DARK[s]) : tile(p, ...CREAM); });
    for (let s = 0; s < 4; s++) for (let i = 0; i < 5; i++) h += tile(E.HOMEWAY[s](i), COLORS[s], DARK[s]);
    /* 起點箭頭：指向順時針前進方向 */
    for (let s = 0; s < 4; s++) { const [r, c] = E.TRACK[E.START[s]]; h += `<path d="M-19 13L0 -16L19 13" transform="translate(${c * 100 + 50} ${r * 100 + 47}) rotate(${s * 90})" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" stroke-linejoin="round"/>`; }
    h += '<rect x="596" y="596" width="308" height="308" rx="30" fill="#c8b07c"/>';
    ['604 896 896 896', '604 604 604 896', '604 604 896 604', '896 604 896 896'].forEach((p, s) => { h += `<path d="M750 750L${p}Z" fill="${COLORS[s]}" stroke="#fff6e0" stroke-width="10" stroke-linejoin="round"/>`; });
    h += '<circle cx="750" cy="750" r="56" fill="#fff6e0" stroke="#d9a93f" stroke-width="9"/><path d="M720 752l30-27 30 27M729 746v30h42v-30M744 776v-17h12v17" fill="none" stroke="#7a5318" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>';
    $('boardArt').setAttribute('viewBox', '0 0 1500 1500'); $('boardArt').innerHTML = h;
    /* 棋兵：同一個圖形，顏色由 --c 決定，光影用半透明黑白疊上去 */
    document.querySelector('body>svg defs').insertAdjacentHTML('beforeend', `<linearGradient id="pl" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset=".38" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".38"/></linearGradient><radialGradient id="ph" cx=".36" cy=".3" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".35" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#000" stop-opacity=".36"/></radialGradient>
      <symbol id="pawn" viewBox="0 0 40 54"><ellipse cx="20" cy="47.5" rx="16.5" ry="5.6" fill="#000" fill-opacity=".34"/><path d="M15.2 22C14.6 31 9.6 36.5 5.2 40.5C3 43 4.4 48.6 20 48.6S37 43 34.8 40.5C30.4 36.5 25.4 31 24.8 22Z" fill="var(--c)" stroke="#fffaf0" stroke-width="2.2"/><path d="M15.2 22C14.6 31 9.6 36.5 5.2 40.5C3 43 4.4 48.6 20 48.6S37 43 34.8 40.5C30.4 36.5 25.4 31 24.8 22Z" fill="url(#pl)"/><circle cx="20" cy="13.6" r="10.6" fill="var(--c)" stroke="#fffaf0" stroke-width="2.2"/><circle cx="20" cy="13.6" r="9.8" fill="url(#ph)"/></symbol>`);
    $('points').innerHTML = '<span class="tok-goal" hidden></span>'.repeat(4) + [0, 1, 2, 3].flatMap(s => [0, 1, 2, 3].map(t => `<button class="tok" data-sq="${s * 4 + t}" style="--c:${COLORS[s]}" hidden><svg aria-hidden="true"><use href="#pawn"/></svg></button>`)).join('');
    for (let s = 0; s < 4; s++) { $('seat' + s).style.setProperty('--c', COLORS[s]); $('seat' + s).firstElementChild.innerHTML = '<svg aria-hidden="true"><use href="#pawn"/></svg>'; }
  })();
  const TOKS = [...$('points').querySelectorAll('.tok')], GOALS = [...$('points').querySelectorAll('.tok-goal')], pct = n => (n + .5) / 15 * 100 + '%';
  function place() {
    const at = {}; for (const s of G.s.seats) if (!veiled(s)) G.view[s].forEach((p, t) => { const [r, c] = spot(s, p, t), key = r + ',' + c; (at[key] = at[key] || []).push([s * 4 + t, r, c, p]); });
    TOKS.forEach((el, i) => { const p = i >> 2, on = G.s.seats.includes(p), no = on && veiled(p); el.hidden = !on || no; el.classList.toggle('ghost', on && !no && !!G.s.tj && !G.preview && !G.over && TJ.hid(G.s, p)); if (no) { el.style.left = el.style.top = el.style.zIndex = ''; el.classList.remove('small', 'base'); el.removeAttribute('aria-label'); } }); // 隱身的棋：位置也不留在頁面上
    for (const list of Object.values(at)) list.forEach(([i, r, c, p], n) => {
      const k = list.length, dx = k > 1 ? (n % 2 - .5) * .46 : 0, dy = k > 2 ? ((n >> 1) - .5) * .4 : 0, el = TOKS[i];
      el.style.left = pct(c + dx); el.style.top = pct(r + dy); el.style.zIndex = 10 + Math.round((r + dy) * 4); el.classList.toggle('small', k > 1); el.classList.toggle('base', p < 0); // 靠下的棋兵疊在前面
    });
  }
  /* 立體骰子：六面固定，轉到指定點數那一面 */
  const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }, TURN = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] }, cube = $('dice').firstElementChild; let spins = 0;
  /* 即刻出發的骰子：換成金色，六面都是六點，所以翻滾途中每一面也都是 6 */
  let gold = null, skin = '', dieName = '擲骰子'; function paintDie(on, mod = '') { // mod：特鳩模式的爆點（面上寫 8、9、10）與烏龜（六面都是一點）
    if (on === gold && mod === skin) return; gold = on; skin = mod; $('dice').classList.toggle('gold', on); $('dice').classList.toggle('boom', mod === 'baodian'); $('dice').classList.toggle('slow', mod === 'wugui'); $('dice').setAttribute('aria-label', tr(dieName = on ? '擲骰子，即刻出發，必擲出 6' : mod ? `擲骰子，${TJ.CARDS[mod].name}骰子` : '擲骰子'));
    cube.innerHTML = [1, 2, 3, 4, 5, 6].map(n => mod === 'baodian' ? `<span class="face num f${n}">${TJ.BOOM[n - 1]}</span>` : `<span class="face f${n}">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => PIPS[on ? 6 : mod ? 1 : n].includes(i) ? '<i></i>' : '<b></b>').join('')}</span>`).join('');
  }
  const face = n => { const [x, y] = TURN[n > 6 ? { 8: 1, 9: 4, 10: 6 }[n] : n]; cube.style.transform = `rotateX(-17deg) rotateY(21deg) rotateX(${x + spins * 360}deg) rotateY(${y + spins * 360}deg)`; };
  const mayAct = () => G && !G.preview && !G.over && !G.busy && human(G.s.turn) && !(G.s.tj && (G.s.tj.offer || X.aiming)) && (!G.tut || T.want() !== null) && (!G.net || N.free()), canRoll = () => mayAct() && G.s.die == null, canMove = () => mayAct() && G.s.die != null;
  const land = i => G.s.tj ? TJ.land(G.s, i) : E.target(G.s.pos[G.s.turn][i], G.s.die);
  const lost = () => T.miss(tr(G.s.die == null ? '請先點骰子' : '請點發亮的棋子')); // 教學時點錯：不推進，說出現在該點什麼
  /* 現在可以走的棋：教學時只有棋譜那一枚 */
  const moves = () => !canMove() || veiled(G.s.turn) ? [] : G.tut ? [+T.want()] : eng().legal(G.s);

  function render() {
    if (!G) return; const s = G.s, t = s.turn; if (!G.walking && G.eye !== t) G.eye = null; const ms = moves(), guide = OPT.guides || G.tut; place(); if (!G.walking) { const k = s.tj && !G.preview ? TJ.kind(s) : ''; paintDie(!G.preview && (s.tj ? k === 'gold' && !veiled(t) : E.rush(s)), k === 'gold' ? '' : k); } // 棋子還在走就先不換骰子，那是上一次擲的
    TOKS.forEach((el, i) => {
      const seat = i >> 2, ok = seat === t && ms.includes(i & 3), p = s.pos[seat] ? s.pos[seat][i & 3] : -1; el.classList.toggle('can', ok); el.classList.toggle('ring', ok && guide); el.tabIndex = ok ? 0 : -1; if (s.pos[seat] && veiled(seat)) return;
      el.setAttribute('aria-label', `${tr`${color(seat)}方第 ${(i & 3) + 1} 枚，`}${p < 0 ? tr('在基地') : p === E.GOAL ? tr('已到終點') : tr`離終點 ${E.GOAL - E.lap(p)} 格`}${s.tj && s.pos[seat] ? X.markText(seat, i & 3) : ''}${ok ? tr('，可以走') : ''}`);
    });
    GOALS.forEach((el, i) => { const on = guide && ms.includes(i); el.hidden = !on; if (on) { const m = eng().move(s.tj ? TJ.mask(s, t) : s, i), [r, c] = E.cell(t, m.to, i); el.style.left = pct(c); el.style.top = pct(r); el.style.setProperty('--c', COLORS[t]); el.classList.toggle('hit', m.cap.length > 0); el.classList.toggle('back', m.bump != null); } }); // 會擊飛對方的落點畫大一圈、會被護盾彈回的標在彈回後的那一格；隱身的棋不能透露
    const st = G.preview ? tr('選擇模式開始') : G.over && s.winner == null ? tr('對局結束') : G.over ? (isYou(s.winner) ? tr('你贏了！') : tr`${label(s.winner)} 獲勝`) : isYou(t) ? tr('輪到你了') : tr`輪到 ${label(t)}`;
    const tip = G.preview ? '' : G.over ? tr(G.why || '四枚棋子全部到達終點。') : s.tj && !G.busy && human(t) && s.tj.offer ? tr('先從兩張功能卡中選一張。') : s.tj && X.aiming ? tr('在棋盤上選好，再按「確定」。') : canRoll() && skin ? tr(skin === 'wugui' ? '烏龜骰子：這次只會擲出 1。' : s.tj.ram && s.tj.ram[t] ? '被爆點了：擲 8～10，不會轉進終點！' : '爆點骰子：這次會擲出 8、9 或 10！') : canMove() && veiled(t) ? tr`擲出 ${s.die}。你在隱身中，先按「看自己的棋」。` : stuck() ? tr`擲出 ${s.die}，沒有棋可以走。用${extra()}，或換下一位。` : canRoll() ? tr(gold ? '沒有棋子可動，這次必擲出 6！' : '點骰子擲出點數。') : canMove() ? (ms.length ? gold ? tr('點發亮的棋子出發，然後換下一位。') : extra() ? tr`擲出 ${s.die}，點發亮的棋子，或用${extra()}。` : tr`擲出 ${s.die}，點發亮的棋子。` : tr`擲出 ${s.die}，沒有棋可以走。`) : tr(human(t) ? (G.net && !G.busy ? '連線中…' : '移動中…') : G.names && G.names[t] ? '等對方走…' : '電腦行動中…');
    $('status').textContent = st; $('note').textContent = G.net && !G.over && N.notice || tip || tr('擲 6 出發，順時針繞一圈，剛好的點數才能進終點。'); $('say').style.setProperty('--c', COLORS[G.over && s.winner != null ? s.winner : t]);
    if (G.tut && !G.over) { const x = T.text(); $('status').textContent = x.title; $('note').textContent = x.say; }
    $('dice').disabled = !canRoll() && !(G.tut && !G.over); $('dice').classList.toggle('ready', canRoll()); if (!G.rolling) face(s.die || G.lastDie || 6);
    $('modeTag').textContent = G.tut ? tr('新手教學') : (s.tj && !G.preview ? tr('特鳩模式・') : '') + tr(G.net ? '線上對決' : G.humans.length > 1 ? '本地多人' : '對戰鳩特'); $('modeLabel').textContent = G.preview ? tr('擲六出發・步步為營') : G.tut ? tr('新手教學') : G.net ? tr`線上・${s.seats.length} 人局` : tr`${s.seats.length} 人局・真人 ${G.humans.length}`;
    for (let k = 0; k < 4; k++) { // 基地裡的名牌：名字、到家幾枚；輪到的那一家整塊亮起來
      const el = $('seat' + k), on = !G.preview && s.seats.includes(k), dark = on && veiled(k), n = on && !dark ? E.done(s, k) : 0; el.classList.toggle('empty', !G.preview && !on); el.classList.toggle('plain', !!G.preview); el.classList.toggle('active', on && k === t && !G.over); el.classList.toggle('won', on && G.over && k === s.winner); el.classList.toggle('gone', !!G.net && N.gone.includes(k)); if (!on) continue;
      el.querySelector('b').textContent = human(k) || G.tut || (G.names && G.names[k]) ? label(k) : tr(LEVELS[G.level]); const m = el.querySelector('small'); m.innerHTML = [0, 1, 2, 3].map(i => `<i class="${i < n ? 'in' : ''}"></i>`).join(''); m.setAttribute('aria-label', dark ? tr`${color(k)}方，隱身中` : tr`${color(k)}方，到家 ${n} 枚`);
    }
    S.emoji.setPlayers(G.preview || G.tut ? [] : s.seats.map(k => ({ id: String(k), name: label(k), anchor: $('seat' + k), tip: $('seat' + k).querySelector('.seat-dot'), canSend: human(k) })));
    $('seats').innerHTML = s.seats.map(k => `<li class="${k === t && !G.over ? 'on' : ''}"><span class="seat-dot" style="--c:${COLORS[k]}"></span><b>${label(k)}</b>${veiled(k) ? '<span class="bar dark"></span><small>' + tr('隱身中') + '</small></li>' : `<span class="bar"><i style="width:${E.progress(s, k) / (4 * (E.GOAL + 1)) * 100}%;background:${COLORS[k]}"></i></span><small>${E.done(s, k)}／4</small></li>`}`).join('');
    $('kifu').innerHTML = G.log.map(x => `<li><i class="dot" style="background:${COLORS[x[0]] || '#8d8267'}"></i>${L.line(x)}</li>`).join(''); $('kifu').scrollTop = 1e6; X.paint();
  }

  /* ---------- 流程：每次狀態改變先存檔再演出，重新整理也不能重擲 ---------- */
  function save() { if (local() && G.s.winner == null) LS.set('save', { v: 1, s: G.s, humans: G.humans, level: G.level, elapsed: G.elapsed, log: G.log, lastDie: G.lastDie }); }
  /* text 是函式：中文、日文各組一次，紀錄才能跟著介面語言切換 */
  function log(seat, text) { G.log.push([seat, ...L.both(text)]); if (G.log.length > 60) G.log.shift(); }
  function copy(pos) { return JSON.parse(JSON.stringify(pos)); }
  /* 等待；期間換局就回傳 false，開著選單時先停住 */
  async function hold(ms, e) { await wait(S.RM ? Math.min(ms, 120) : ms); while (e === epoch && !G.net && S.paused()) await wait(150); return e === epoch; }
  async function next() { // 換下一個動作；連線與教學時只處理「沒有棋可走」，其餘由各自的模組推進
    const e = ++epoch; if (!G || G.preview || G.over) return; G.busy = G.walking = false; render(); if (G.tut) return; // 教學：下一步由棋譜決定
    if (G.s.tj) return tjNext(e);
    if (G.s.die != null && !E.legal(G.s).length) return skip(); // 沒有棋可走
    if (G.net && !human(G.s.turn)) { G.cue = null; return; }
    if (human(G.s.turn)) { if (G.s.die == null && G.cue !== G.s.turn) S.sfx('turn'); G.cue = G.s.turn; return; } // 換到真人時叮咚一聲；再得一回合不重複
    G.cue = null; if (!await hold(550, e)) return;
    if (G.s.die == null) return roll(); return play(E.botThink(G.s, G.level));
  }
  async function skip() { const e = epoch, seat = G.s.turn, die = G.s.die; G.busy = true; if (human(seat)) S.sfx('pass'); if (!await hold(850, e)) return; const r = eng().pass(G.s); G.s = r.s; log(seat, () => tr`擲 ${die}，不能走` + (r.again ? tr('，再擲') : '')); save(); if (G.s.tj && !r.again) X.news(G.s); return next(); }
  /* 單機擲骰：真人每面 1/6；電腦照難度加權（爆點、烏龜照卡片的骰面，不加權）。連線的點數在 step() 由房間紀錄算 */
  const d6 = (s = G.s, k = s.tj ? TJ.kind(s) : '') => !human(s.turn) && (!s.tj || TJ.fair(k)) ? E.botDie(G.level, Math.random()) : 1 + Math.floor(Math.random() * 6);
  async function roll(fixed) {
    const e = ++epoch, die = fixed || (G.s.tj ? TJ.cast(G.s, d6()) : E.cast(G.s, d6())); G.busy = true; G.s = eng().roll(G.s, die); return spin(die, e);
  }
  /* 演出擲骰：局面已經有點數，先存檔再翻滾 */
  async function spin(die, e) {
    G.rolling = true; G.lastDie = Math.min(6, die); save();
    render(); S.sfx('roll'); const d = $('dice'); d.classList.add('spin'); if (!S.RM) spins += 2; face(die); // 骰子翻滾兩圈，停在擲出的那一面
    await wait(S.RM ? 80 : 620); d.classList.remove('spin'); if (e !== epoch) return; G.rolling = false; S.sfx('land', { n: die }); if (gold) S.banner(tr('即刻出發！'), 'go'); return next();
  }
  async function play(tok) {
    const e = ++epoch, seat = G.s.turn, die = G.s.die, r = eng().move(G.s, tok), rush = eng().rush(G.s), dark = veiled(seat), shy = dark || (!!G.s.tj && G.humans.length > 1 && TJ.hid(G.s, seat)); /* dark 這台看不到他；shy 紀錄不寫他走到哪 */ G.busy = G.walking = true; G.s = r.s; const g = G;
    log(seat, () => `${shy ? tr`擲 ${die}，隱身移動` : `${rush ? tr('即刻出發，') : ''}${r.from < 0 ? tr`擲 ${die}，出發` : tr`擲 ${die}，走 ${die} 格`}${r.over ? tr('，衝過終點入口') : ''}${r.bump == null ? '' : tr(r.to < 0 ? '，被護盾彈回基地' : r.to === r.from ? '，被護盾彈回原地' : '，被護盾彈回')}`}${r.cap.length ? tr`，擊飛 ${r.cap.length} 枚` : ''}${r.home && !shy ? tr('，到終點') : ''}${r.tong ? tr('，同歸於盡') : ''}${r.trap ? tr('，掉進落穴') : ''}${r.again ? tr('，再一回合') : ''}`);
    if (r.s.winner != null) { if (!G.net && !G.tut) LS.del('save'); } else save(); render();
    if (dark) { S.sfx('tjwhoosh'); await wait(S.RM ? 0 : 650); if (e !== epoch) return; } // 每次都一樣久，聽不出走了幾格
    else for (const [i, p] of E.trail(r.from, r.bump == null ? r.to : r.bump).entries()) {
      g.view[seat][tok] = p; place(); if (r.from < 0) S.sfx('out'); else S.sfx('step', { n: i }); hop(seat * 4 + tok); await wait(S.RM ? 0 : r.from < 0 ? 260 : 130); if (e !== epoch) return;
    }
    if (r.bump != null && !dark) { // 踩到護盾：滑回真正停下的那一格。別人看不到的隱身棋不演，也不寫進紀錄
      X.bump(E.cell(seat, r.bump)); await wait(S.RM ? 60 : 220); if (e !== epoch) return; const el = TOKS[seat * 4 + tok]; g.view[seat][tok] = r.to; el.classList.add('slide', 'quick'); place(); await wait(S.RM ? 0 : 330); el.classList.remove('slide', 'quick'); if (e !== epoch) return;
    }
    if (r.tong || r.trap) { await X.fall(r.trap ? 'trap' : 'tong', dark ? null : E.cell(seat, r.to)); if (e !== epoch) return; }
    const sent = r.cap.concat(r.tong || r.trap ? [[seat, tok]] : []).map(([k, i]) => TOKS[k * 4 + i]); if (!S.RM) sent.forEach(el => { el.classList.add('fly'); setTimeout(() => el.classList.remove('fly'), 620); });
    g.view = copy(r.s.pos); place();
    const quiet = dark && !r.cap.length; if (r.tong || r.trap) S.sfx('knock'); else if (quiet) S.sfx('stop'); else if (r.cap.length) { S.sfx('knock'); S.banner(r.cap.length > 1 ? tr`擊飛 ${r.cap.length} 枚` : tr('擊飛！'), 'hit'); } else if (r.home) { S.sfx('home'); S.banner(tr('到家')); } else if (r.over) { S.sfx('stop'); S.banner(tr('衝過頭了！'), 'hit'); } else if (r.from >= 0) S.sfx('stop');
    if (r.s.winner != null) return G.net ? undefined : finish(); // 連線時由伺服器的紀錄決定何時結束
    if (!await hold(sent.length || (r.home && !dark) ? 700 : 160, e)) return; if (G.s.tj && !r.again) X.news(G.s); return next();
  }

  /* ---------- 特鳩模式：抽卡、用卡、電腦用卡（對局有 s.tj 才會走到） ---------- */
  /* 擲出後沒有棋可走，但手上還有重擲或出國可以用：等真人決定 */
  const stuck = () => !!G && !!G.s.tj && !G.preview && !G.over && !G.busy && human(G.s.turn) && TJ.stuck(G.s);
  const extra = () => G.s.tj ? TJ.after(G.s).map(c => `「${tr(TJ.CARDS[c].name)}」`).join('') : ''; // 擲完骰還能用的卡
  async function tjNext(e) {
    const s = G.s, seat = s.turn;
    if (G.net && !human(seat)) { G.cue = null; if (s.die != null && !TJ.legal(s).length && !TJ.stuck(s)) return skip(); return; } // 連線：別人和電腦的動作由房間紀錄推進
    if (human(seat)) { if (s.die != null && !stuck() && !TJ.legal(s).length) return skip(); if (s.die == null && G.cue !== seat) S.sfx('turn'); G.cue = seat; return; }
    G.cue = null; if (!await hold(550, e)) return; const v = TJ.veil(s, seat); // 電腦只拿得到遮住手牌與落穴的局面
    if (s.tj.offer) return tjPick(TJ.aiPick(v));
    const a = TJ.aiCard(v, G.level); if (a) return tjUse(a); if (s.die == null) return roll();
    return TJ.legal(s).length ? play(TJ.botThink(v, G.level)) : skip();
  }
  async function tjPick(k) { const seat = G.s.turn, r = TJ.pick(G.s, k); if (!r.ok) { if (G.net) throw new Error(r.code); return next(); } G.s = r.s; log(seat, () => tr('抽了一張功能卡')); if (human(seat)) S.sfx('tjget'); save(); return next(); }
  async function tjUse(a, raw = d6()) {
    const e = ++epoch, g = G, r = TJ.card(g.s, a, raw); if (!r.ok) { if (g.net) throw new Error(r.code); if (!human(g.s.turn)) return g.s.die == null ? roll() : TJ.legal(g.s).length ? play(TJ.think(TJ.veil(g.s, g.s.turn), g.level)) : skip(); S.sfx('error'); S.toast(tr(TJ.WHY[r.code])); return next(); } const { ev } = r, seat = ev.s, def = TJ.CARDS[ev.c], fell = (ev.moves || []).filter(m => m.trap), seen = (ev.moves || []).filter(m => !veiled(m.p)), blur = !!ev.moves && g.s.seats.some(p => p !== seat && veiled(p)); // 退散：隱身的棋不數出來
    g.busy = true; g.s = r.s; log(def.cell ? null : seat, () => { const to = ev.p === seat ? tr('自己') : def.target || def.any ? label(ev.p) : ''; return def.cell ? tr('有人埋了一個落穴') : `${tr`使用「${tr(def.name)}」`}${def.any ? '：' + tr`${to}的棋` : def.target ? '：' + to : ''}${seen.length ? tr`，${seen.length} 枚後退` : ''}${blur ? tr('，隱身的棋也會後退') : ''}${fell.length ? tr`，${fell.length} 枚掉進落穴` : ''}`; }); save(); $('note').textContent = ''; $('dice').disabled = true; $('dice').classList.remove('ready'); TOKS.forEach(el => el.classList.remove('can', 'ring')); GOALS.forEach(el => { el.hidden = true; });
    await X.fx(ev, r.s); if (e !== epoch) return;
    if (ev.c === 'chongzhi') { log(seat, () => tr`重擲成 ${ev.die}`); return spin(ev.die, e); }
    if (ev.moves) { // 退散：先滑到落點，再把掉進落穴的送回基地
      for (const m of ev.moves) g.view[m.p][m.t] = m.to; TOKS.forEach(el => el.classList.add('slide')); place(); S.sfx('stop'); await wait(S.RM ? 60 : 750); TOKS.forEach(el => el.classList.remove('slide')); if (e !== epoch) return;
      if (fell.length) { await X.fall('trap', fell.some(m => seen.includes(m)) ? (m => E.cell(m.p, m.to))(fell.find(m => seen.includes(m))) : null); if (e !== epoch) return; const els = fell.map(m => TOKS[m.p * 4 + m.t]); if (!S.RM) els.forEach(el => { el.classList.add('fly'); setTimeout(() => el.classList.remove('fly'), 620); }); }
    }
    g.view = copy(r.s.pos); if (ev.c === 'yinshen') render(); else place(); if (r.ends) X.news(r.s); /* 隱身：棋子、名牌與賽況一起收起來 */ if (!await hold(fell.length ? 700 : 260, e)) return; return next();
  }
  /* GM 測試用網址參數（只在單機的特鳩模式有效）：?tj_cards=baodian,luoxue 我開局就有這些卡；?tj_bot=wugui 第一位電腦開局就有；?tj_draw=… 接下來抽卡依序出現的卡 */
  function tjForce(s, humans) { if (!GATE.gm) return {}; const q = new URLSearchParams(location.search), l = k => (q.get(k) || '').split(',').filter(TJ.isCard), bot = s.seats.find(p => !humans.includes(p)); return { give: { [humans[0]]: l('tj_cards'), ...(bot === undefined ? {} : { [bot]: l('tj_bot') }) }, draw: l('tj_draw') }; }
  const hop = i => { const el = TOKS[i].firstElementChild; if (!S.RM && el.animate) el.animate([{ transform: 'none' }, { transform: 'translateY(-32%) scale(1.08)' }, { transform: 'none' }], { duration: 130, easing: 'ease-out' }); };
  /* 手機上棋兵比手指小又常擠在一起：點棋盤時挑離手指最近、可以走的棋（點亮起的落點也算） */
  $('board').addEventListener('click', e => {
    if (!e.detail || e.target.closest('.seat')) return; let hit = null, best = 34;
    [...TOKS.map((el, i) => [el, i]).filter(x => x[0].classList.contains('can')), ...GOALS.map((el, i) => [el, G.s.turn * 4 + i]).filter(x => !x[0].hidden)].forEach(([el, i]) => { const b = el.getBoundingClientRect(), d = Math.hypot(b.x + b.width / 2 - e.clientX, b.y + b.height / 2 - e.clientY); if (d < best) { best = d; hit = i; } });
    if (hit !== null) { e.stopPropagation(); pick(hit); } else if (G && G.tut && !G.over && !e.target.closest('[data-sq]')) lost();
  });
  /* 不能走的原因，講給玩家聽 */
  function why(t) { const p = G.s.pos[G.s.turn][t], to = land(t); return G.s.tj && G.s.tj.air[G.s.turn][t] ? '這枚正在出國，還不能移動' : p === E.GOAL ? '這枚已經到終點了' : to === null ? (p < 0 ? '要擲出 6 才能出發' : '點數超過終點，這枚不能走') : p < 0 ? '起點有自己的棋子，先把它走開才能出發' : '落點已經有自己的棋子，不能站在同一格'; } // 傳回中文，顯示時再翻譯
  /* 自己動手：單機直接演出；連線時先演出再送出；教學交給棋譜 */
  function act(a) {
    if (G.tut) return T.hit(); if (!G.net) return a === 'r' ? roll() : play(+a);
    const n = G.acts.length; N.send(a, n, step(a[0], a.slice(1))); // 演完才接別人的下一步
  }
  /* 連線與教學共用：演出一個動作。連線的骰子點數由房間種子決定，每台裝置都一樣 */
  async function step(a, cell) {
    if (!G.s.tj) return stepPlain(a);
    const k = G.acts.split('x').length - 1, nth = G.acts.replace(/[^rc89]/g, '').length, c = a, raw = N.O.rawAt(G.g, c, nth, TJ.fair(TJ.kind(G.s))); G.acts += c; a = N.O.plainCh(G.g, c); // k 第幾個落穴、nth 第幾次擲骰
    if (G.s.tj.offer) return tjPick(+a); if (a === 'r') return roll(TJ.cast(G.s, raw)); if (a === 'p') return skip(); if (/[0-3]/.test(a)) return play(+a);
    return tjUse(cell ? TJ.dec(a, cell) : TJ.dec(a, G.g.tp, k), raw);
  }
  function stepPlain(a) { const nth = G.acts.replace(/[^r8]/g, '').length; G.acts += a; return a === 'r' || a === '8' ? roll(E.cast(G.s, N.O.rawAt(G.g, a, nth))) : play(+a); }
  function pick(i) {
    const own = canMove() && i >> 2 === G.s.turn; if (own && moves().includes(i & 3)) return act(String(i & 3));
    if (G && G.tut && !G.over) return lost(); if (own) { S.sfx('error'); S.toast(tr(why(i & 3))); }
  }
  function finish() {
    G.over = true; G.busy = false; const w = G.s.winner; if (!G.s.tj) if (G.humans.length === 1 && !G.tut && !G.net) { S.record(G.level, human(w) ? 'w' : 'l'); G.rank = { r: human(w) ? 'w' : 'l', l: G.level, o: G.s.seats.length - 1, x: E.ranking(G.s).indexOf(G.humans[0]) + 1 }; } render(); // 只有一位真人對電腦能登榜，依名次與對手數計分；特鳩模式不列入戰績與排行榜
    const g = G;
    setTimeout(() => { if (G !== g) return; S.sfx(human(w) ? 'win' : 'lose'); if (G.net) N.close(); if (!S.modalOpen()) showFinish(); }, S.RM ? 100 : 900);
  }
  function showFinish() {
    if (G.tut) return T.finish(tr('四枚棋子都到家了！換你自己玩一局試試。'), tr('最先讓四枚棋子全部到達終點的人獲勝。'));
    const w = G.s.winner, solo = G.humans.length === 1, big = solo ? tr(human(w) ? '勝利' : '敗北') : tr`${color(w)}勝`, rank = E.ranking(G.s), pawn = k => `<svg class="pawn" style="--c:${COLORS[k]}" aria-hidden="true"><use href="#pawn"/></svg>`;
    const say = human(w) ? (solo ? tr('四枚都到家，恭喜你！') : tr`恭喜${label(w)}，全員到家！`) : tr('骰子下次會站在你這邊！');
    S.modal(`<div class="finish ${human(w) ? 'win' : 'lose'}"><small class="eyebrow">${tr('鳩特十字戲')}・${G.s.tj ? tr('特鳩模式・') : ''}${tr('對局結束')}</small><h2 id="modalTitle" class="finish-title">${big}</h2>
      <div class="hog"><span aria-hidden="true">🦔</span><p>${say}</p></div>
      <div class="podium" aria-hidden="true">${[1, 0, 2].map(i => rank[i] === undefined ? '' : `<span class="p${i + 1}">${pawn(rank[i])}<i>${i + 1}</i></span>`).join('')}</div>
      <p class="reason">${tr`${label(w)}最先讓四枚棋子全部到達終點，用時 ${S.fmt(G.elapsed)}。`}</p>
      <ol class="places">${rank.map((k, i) => `<li><b>${i + 1}</b><span class="seat-dot" style="--c:${COLORS[k]}"></span><span>${label(k)}</span><small>${tr`到終點 ${E.done(G.s, k)} 枚`}</small></li>`).join('')}</ol><div id="lbClaim"></div>
      <div class="actions"><button data-act="close">${tr('查看棋局')}</button>${G.net ? `<button class="pri" data-act="netroom">${tr('回房間再來一局')}</button><button data-act="netleave">${tr('離開房間')}</button>` : `<button class="pri" data-act="again">${tr('再玩一局')}</button><button data-act="menu">${tr('選單')}</button>`}</div></div>`, 'result');
    X.stamp($('box').querySelector('.eyebrow'), !!G.s.tj); if (G.rank) S.claim(G.rank);
  }
  function confirmBox(title, text, a, name) { S.modal(`<h2 id="modalTitle">${title}</h2><p>${text}</p><div class="actions"><button data-act="close">${tr('繼續玩')}</button><button class="danger" data-act="${a}">${name}</button></div>`); }
  function showAbort() { S.modal(`<h2 id="modalTitle">${tr('這局結束了')}</h2><p>${tr('有玩家離線太久，房主結束了這局，不分勝負。')}</p><div class="actions"><button data-act="netleave">${tr('離開房間')}</button><button class="pri" data-act="netroom">${tr('回房間')}</button></div>`); }
  /* 真人座位平均分散：兩人局坐對面 */
  function newGame(total, humans, level, rush, tj) { T.stop(); epoch++; S.clearEmoji(); X.reset(); let s = E.start(total, rush); const order = total === 4 ? [0, 2, 1, 3] : s.seats; if (tj) s = TJ.init(s, Math.random() * 2 ** 32, tjForce(s, order.slice(0, humans))); G = fresh(s, { humans: order.slice(0, humans), level }); S.hideModal(); S.sfx('start'); save(); S.fit(); next(); }
  function load() {
    const v = LS.get('save', null); if (!v || v.v !== 1) return null;
    if (v.s && v.s.tj && !GATE.allowed()) return null; // 特鳩模式的存檔：不在開放期間就當作沒有，但不刪除
    try { E.legal(v.s); if (v.s.tj && !TJ.valid(v.s)) throw new Error('bad tj'); return { s: v.s, view: copy(v.s.pos), humans: v.humans, level: v.level, elapsed: +v.elapsed || 0, log: v.log || [], lastDie: v.lastDie, over: false, busy: false }; } catch (e) { LS.del('save'); return null; }
  }
  function showMenu() {
    if (N.active) return N.menu(); if (T.on) { T.stop(); reset(); }
    save(); const cur = local(), sv = cur ? G : load();
    S.menu([['solo', '對戰鳩特', '你對一到三位電腦'], ['party', '本地多人', '同一台輪流，電腦補位'], ['netopen', '線上對決', '二到四人，和朋友連線'], ['tutmenu', '新手教學', '開局與結局，跟著走一次']].map(([a, name, note]) => [a, tr(name), tr(note)]),
      sv && [cur ? 'close' : 'resume', `${sv.s.tj && GATE.allowed() ? tr('特鳩模式・') : ''}${tr`${sv.s.seats.length} 人局・真人 ${sv.humans.length} 位`}`]);
    tjMenu();
  }
  /* 主選單：節慶企劃的入口，只有開放期間或 GM 才有；開啟後標題蓋上「特鳩」印章，兩種單機模式與線上對決掛小牌。GM 另有設定開放期間的按鈕 */
  function tjMenu() {
    const on = tjOn(); X.theme(on); if (!GATE.allowed()) return;
    $('box').querySelector('.menu-items').insertAdjacentHTML('beforebegin', `<div class="tjrow"><button class="tjentry ${on ? 'on' : ''}" data-act="tjmenu" role="switch" aria-checked="${on}"><span>${GATE.isOpen() ? tr`開放到 ${X.md(GATE.win.to)}` : tr('節慶企劃')}</span><b>${tr('特鳩模式')}</b><i>${tr(on ? '開' : '關')}</i></button>${GATE.gm ? `<button class="tjentry tjgm" data-act="tjgm"><b>${tr('GM 設定')}</b><small>${tr({ none: '未開放', before: '還沒開始', open: '開放中', after: '已結束' }[GATE.phase()])}</small></button>` : ''}</div>`);
    if (on) { X.stamp($('modalTitle')); for (const i of [0, 1, 2]) $('box').querySelector(`.menu-item.i${i} b`).insertAdjacentHTML('beforeend', X.PLATE); }
  }
  function showGm(msg = '', bad = false) { S.modal(X.gmForm(GATE, { msg, bad, row: 'actions', back: `<button data-act="menu">${tr('返回主選單')}</button>` })); X.theme(tjOn()); }
  /* 讀到新的開放期間、到了開關的時刻、辨識出 GM：更新正在看的選單；已經開打的那一局不動 */
  GATE.on(() => {
    if (N.active || !S.modalOpen()) return; const has = q => $('modal').querySelector(q);
    if (has('.menu-items')) showMenu(); else if (has('[data-act=start]') || (has('.tjgal') && !GATE.allowed())) showSetup(); else if (has('.gmp')) GATE.gm ? X.gmSync(GATE, showGm) : showMenu();
  });
  /* 換介面語言：只重畫這台的字。不動對局、計時與亂數，也不送任何東西到連線房 */
  function relang() {
    const menu = S.modalOpen() && $('modal').className === 'menu'; X.relang(); L.page(); S.emoji.relabel(); $('dice').setAttribute('aria-label', tr(dieName)); S.sync(); T.relang(); N.relang(); pane(); render(); if (menu) showMenu(); S.fit();
  }
  /* 側欄底下也放一組切換鈕：對局、連線、教學中都點得到，不必離開 */
  function pane() { const e = $('panelLang'); e.innerHTML = L.toggle(); }
  let party = false;
  function showSetup() {
    if (T.on) { T.stop(); reset(); }
    if (!party) OPT.humans = 1; else OPT.humans = Math.max(2, OPT.humans); if (OPT.total < OPT.humans) OPT.total = OPT.humans; const bots = OPT.total - OPT.humans, tj = tjOn();
    S.modal(`<h2 id="modalTitle">${tr(party ? '本地多人' : '對戰鳩特')}${tj ? X.PLATE : ''}</h2>${GATE.allowed() ? `<div class="sheet">${X.toggle(tj)}</div>` : ''}${tj ? `<p class="note">${tr('不列入戰績與排行榜。')}<button class="tjlink" data-act="tjcards">${tr`看 ${TJ.IDS.length} 張功能卡與規則`}</button></p>` : ''}${party ? `<h3>${tr('真人幾位')}</h3>${S.choice('humans', [2, 3, 4].map(n => [n, tr`${n} 位`]), OPT.humans)}` : ''}
      <h3>${tr('這局幾人')}</h3>${S.choice('total', [2, 3, 4].filter(n => n >= OPT.humans).map(n => [n, tr`${n} 人`]), OPT.total)}<p class="note">${bots ? tr`其中 ${bots} 位由電腦補位。` : tr('全部都是真人，不需要電腦。')}</p>
      ${bots ? `<h3>${tr('電腦程度')}</h3>${S.levels(LEVELS.map(x => tr(x)), OPT.level, party ? {} : LS.get('record', {}))}<p class="note">${tr(INFO[OPT.level])}</p>` : ''}
      <h3>${tr('即刻出發')}</h3>${S.choice('rush', [[1, tr('開')], [0, tr('關')]], OPT.rush)}<p class="note">${tr('沒有棋子可動時，該回合必擲出 6；出發後換下一位，不再擲骰。')}</p><div class="actions"><button data-act="menu">${tr('返回')}</button><button class="pri" data-act="start">${tr('開始對局')}</button></div>`); X.theme(tj);
  }
  const cardsHtml = (act, text) => `<h2 id="modalTitle">${tr`特鳩模式的 ${TJ.IDS.length} 張功能卡`}</h2>${X.rules()}<div class="actions"><button class="pri" data-act="${act}">${text}</button></div>`;
  function showCards() { S.modal(cardsHtml('tjback', tr('返回設定'))); }
  function action(a, el) {
    if (a === 'roll') { if (canRoll()) act('r'); else if (G.tut && !G.over) lost(); return; }
    if (a === 'menu') return showMenu(); if (a === 'lang') return L.set(el.dataset.v) ? relang() : undefined;
    if (a === 'close') { if (N.active && G.preview) return; if (!G || G.preview) return showMenu(); S.hideModal(); return render(); }
    if (a === 'tjgm') { if (!GATE.gm) return showMenu(); showGm(); GATE.refresh(true); return; } if (a === 'tjmode' || a === 'tjmenu') { if (GATE.allowed()) OPT.tj = OPT.tj ? 0 : 1; S.savePrefs(); return a === 'tjmenu' ? showMenu() : showSetup(); } if (a === 'tjcards') return showCards(); if (a === 'tjback') return showSetup();
    if (a === 'solo' || a === 'party') { party = a === 'party'; return showSetup(); }
    if (a === 'set') { OPT[el.dataset.k] = Number(el.dataset.v); S.savePrefs(); return showSetup(); }
    if (a === 'start') { S.savePrefs(); return newGame(OPT.total, OPT.humans, OPT.level, OPT.rush, tjOn()); }
    if (a === 'resume') { const v = load(); if (!v) return showMenu(); X.reset(); G = v; G.cue = v.s.turn; S.hideModal(); S.sfx('start'); S.fit(); return next(); }
    if (a === 'again') return newGame(G.s.seats.length, G.humans.length, G.level, G.s.rush ?? OPT.rush, !!G.s.tj && GATE.allowed()); // 改版前的存檔沒有 rush
    if (a === 'restart') { if (!G || G.preview) return showMenu(); if (G.over) return action('again'); return confirmBox(tr('重新開始'), tr('目前這局不會保留，確定要重開嗎？'), 'again', tr('重開一局')); }
  }
  /* 連線時要等畫面追上房間、網路正常才能動手；動不了就說明，畫面回到最新狀態（選卡面板會再出現） */
  const ready = () => !G.net || N.free();
  function notReady() { S.toast(tr('連線中，請稍等一下再試')); X.again(); render(); }
  X = window.LudoTejiuUI({ S, L, G: () => G, human, label, colors: COLORS, get names() { return NAMES.map(x => tr(x)); }, toks: TOKS, veiled, look: () => { G.eye = G.s.turn; }, stuck, gmRun: a => GATE.gm && X.gmRun(GATE, a, showGm, S.modalOpen), use: a => G.net ? (ready() ? act(TJ.enc(a, G.s.turn)) : notReady()) : tjUse(a), pick: k => G.net ? (ready() ? act(String(k)) : notReady()) : tjPick(k), pass: () => { if (stuck() && ready()) return G.net ? act('p') : skip(); }, redraw: render, free: () => !!G && !!G.s.tj && !G.preview && !G.over && !G.busy && human(G.s.turn) && !G.s.tj.offer && ready() });
  addEventListener('pagehide', save); document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  X.relang(); S.emoji.relabel(); pane(); reset(); if (!N.resume()) showMenu();
})();
