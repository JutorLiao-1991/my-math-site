/* 鳩特益智遊戲：季度排行榜共用模組
   - 台灣時間 1/1、4/1、7/1、10/1 凌晨 0 點換季。
   - 2026 年第 4 季沿用原本的榜單路徑（之前的成績都算這一季）；之後每季改存在 ss/季別/原榜名/分榜。
   - 舊季資料不刪，名人堂、徽章、頒獎典禮都直接讀舊季的前三名。
   - 拉密、花牌、立直麻將 2027 年第 1 季起改成一款一張加權總榜（wt_rank/榜名/季別，資料層在 rank_weight.js）；更早的季照原本的分榜封存，不換算。
   - 成績的 t 是伺服器時間，讀取時只承認落在該季時間內的成績，換季後才送到舊榜的成績不算。
   - 網址加 ?season_now=2027-01-02 可以模擬日期（只影響顯示，測試用）。 */
(function (root) {
  'use strict';
  const DB = 'https://element-uno-default-rtdb.firebaseio.com', H8 = 8 * 3600e3, DAY = 864e5, FIRST = '2026Q4', WEIGHTED = '2027Q1';
  let offset = 0;
  try {
    const raw = new URLSearchParams(root.location && root.location.search || '').get('season_now');
    if (raw) { const t = Date.parse(/T/.test(raw) ? raw : raw + 'T00:00:00+08:00'); if (t) offset = t - Date.now(); }
  } catch (e) { /* 沒有網址列就算了 */ }
  const now = () => Date.now() + offset;
  const keyOf = ms => { const d = new Date(ms + H8); return d.getUTCFullYear() + 'Q' + (Math.floor(d.getUTCMonth() / 3) + 1); };
  function info(k) {
    const y = +k.slice(0, 4), q = +k[5];
    const start = Date.UTC(y, (q - 1) * 3, 1) - H8, end = Date.UTC(q === 4 ? y + 1 : y, q === 4 ? 0 : q * 3, 1) - H8;
    return { key: k, y, q, label: `${y} 年第 ${q} 季`, start, end, from: k === FIRST ? -Infinity : start };
  }
  const prevKey = k => { const y = +k.slice(0, 4), q = +k[5]; return q === 1 ? (y - 1) + 'Q4' : y + 'Q' + (q - 1); };
  const nextKey = k => { const y = +k.slice(0, 4), q = +k[5]; return q === 4 ? (y + 1) + 'Q1' : y + 'Q' + (q + 1); };
  const cur = () => info(keyOf(now()) < FIRST ? FIRST : keyOf(now()));
  /* 已結束的季，新的在前 */
  function past() { const out = []; for (let k = cur().key; k > FIRST;) { k = prevKey(k); out.push(info(k)); } return out; }
  const path = (rt, b, k) => { k = k || cur().key; return rt === 'wt_rank' ? `${rt}/${b}/${k}` : k === FIRST ? `${rt}/${b}` : `ss/${k}/${rt}/${b}`; };
  const inSeason = (x, k) => { const s = info(k || cur().key), t = +x.t || 0; return t >= s.from && t < s.end; };
  const clean = (list, k) => (list || []).filter(x => inSeason(x, k));
  const daysLeft = () => Math.max(1, Math.ceil((cur().end - now()) / DAY));
  const leftText = () => { const d = daysLeft(); return d <= 1 ? '本季最後一天' : `本季倒數 ${d} 天`; };

  /* ---------- 各遊戲的榜單 ---------- */
  const L5 = ['嬰兒鳩特', '幼年鳩特', '青年鳩特', '成年鳩特', '大師鳩特'], L4 = ['幼年鳩特', '青年鳩特', '成年鳩特', '大師鳩特'];
  const hand = s => `${Math.floor(s / 1e5)} 手 ${s % 1e5} 秒`;
  const secs = (d) => s => (s / 1000).toFixed(d) + ' 秒';
  const clock = ms => { const t = Math.max(0, ms) / 1000, m = Math.floor(t / 60); return m ? `${m} 分 ${(t - m * 60).toFixed(1)} 秒` : `${t.toFixed(1)} 秒`; };
  const NN = ['一', '兩', '三', '四', '五'];
  /* 加權總榜：成績 s 是加權分，x 是整筆紀錄（原始分、對手難度） */
  const wt = (b, vac) => ({ r: 'wt_rank', b, n: '加權總榜', vac, f: (s, x) => `${s.toLocaleString('en-US')} 分${x && x.d ? `（${x.d}）` : ''}` });
  const GAMES = {
    xiangqi: { name: '鳩特象棋', url: 'xiangqi.html', thumb: 'thumbs/xiangqi.svg', theme: 'xiangqi', boards: L5.map((n, i) => ({ r: 'sg_rank', b: 'xq_' + i, n, f: hand })), ladder: ['xq_4', 'xq_3', 'xq_2', 'xq_1', 'xq_0'], vac: '打贏大師鳩特' },
    chess: { name: '鳩特西洋棋', url: 'chess.html', thumb: 'thumbs/chess.svg', theme: 'chess', boards: L5.map((n, i) => ({ r: 'sg_rank', b: 'cs_' + i, n, f: hand })), ladder: ['cs_4', 'cs_3', 'cs_2', 'cs_1', 'cs_0'], vac: '打贏大師鳩特' },
    shogi: { name: '鳩特將棋', url: 'shogi.html', thumb: 'thumbs/shogi.svg', theme: 'shogi', boards: [9, 5].flatMap(W => L5.map((n, d) => ({ r: 'sg_rank', b: W + '_' + d, n: (W === 9 ? '本將棋' : '五五將棋') + '・' + n, f: hand }))), ladder: [9, 5].flatMap(W => [4, 3, 2, 1, 0].map(d => W + '_' + d)), vac: '在本將棋打贏大師鳩特' },
    gomoku: { name: '鳩特五子棋', url: 'gomoku.html', thumb: 'thumbs/gomoku.svg', theme: 'gomoku', mainOnly: true,
      boards: [0, 1, 2, 3].flatMap(l => [1, 2, 3, 4, 5].map(c => ({ r: 'gm_battle', b: l + '_' + c, n: ['幼年鳩特', '青年鳩特', '成年鳩特', '作弊鳩特'][l] + '・連' + NN[c - 1] + '條', f: s => s + ' 手' })))
        .concat([3, 5, 7].map(k => ({ r: 'gm_rank', b: String(k), n: k + ' 手殺限時賽', f: clock }))), ladder: ['3_1', '2_1', '1_1', '0_1'], vac: '在連一條打贏作弊鳩特' },
    minesweeper: { name: '鳩特踩地雷', url: 'minesweeper.html', thumb: 'thumbs/minesweeper.svg', theme: 'minesweeper', boards: [['b', '新兵'], ['i', '士官'], ['e', '特戰']].map(([b, n]) => ({ r: 'ms_rank', b, n, f: secs(2) })), ladder: ['e', 'i', 'b'], vac: '完成特戰級' },
    sudoku: { name: '鳩特數獨', url: 'sudoku.html', thumb: 'thumbs/sudoku.svg', theme: 'sudoku', boards: L5.map((n, i) => ({ r: 'sdk_rank', b: String(i + 1), n, f: secs(1) })), ladder: ['5', '4', '3', '2', '1'], vac: '解開大師級' },
    /* 拉密只有單人模式有榜（比照花牌，多人對戰不列入）：只收標準破冰的一局、三局，依三位對手中最弱的難度分榜，成績是整場累計點數 s（高者在前）。
       一局沿用原本的 i30_d{d}，三局是 i30_d{d}_r3；分榜順序、名稱與 rummikub_core.js 的 SOLO_BOARDS／soloBoardName 一致 */
    rummikub: { name: '鳩特拉密', url: 'rummikub.html', thumb: 'thumbs/rummikub.svg', theme: 'rummikub', desc: true,
      boards: [1, 3].flatMap(r => [3, 2, 1, 0].map(d => ({ r: 'rk_rank', b: `i30_d${d}` + (r === 1 ? '' : '_r' + r), n: (r === 1 ? '一局' : '三局') + '・' + (d === 3 ? '全大師' : L4[d].slice(0, 2) + '以上'), f: s => s + ' 點' }))),
      ladder: [3, 2, 1, 0].flatMap(d => [`i30_d${d}_r3`, `i30_d${d}`]), vac: '在三局賽打贏三位大師鳩特', wt: wt('rk', '打贏鳩特、登上本季加權總榜') },
    hanafuda: { name: '鳩特花牌', url: 'hanafuda_koikoi.html', thumb: 'thumbs/hanafuda.svg', theme: 'hanafuda', desc: true, boards: L4.flatMap((n, d) => [3, 6, 12].map(r => ({ r: 'hanafuda_rank', b: `d${d}_r${r}`, n: n + '・' + r + ' 局', f: s => s + ' 文' }))), ladder: [3, 2, 1, 0].flatMap(d => [6, 12, 3].map(r => `d${d}_r${r}`)), vac: '在 6 局賽贏過大師鳩特', wt: wt('hf', '登上本季加權總榜') },
    /* 立直麻將只有單機有榜，不分場長，成績是整場的最終點數 s（高者在前）。這 4 個分榜（三位對手中最弱的難度）只用在 2026 年第 4 季。
       since：這一季起才有完整一季的榜；更早的季沒人上榜時不播頒獎典禮 */
    riichi: { name: '鳩特立直麻將', url: 'riichi.html', thumb: 'thumbs/riichi.svg', theme: 'riichi', desc: true, since: '2027Q1',
      boards: [3, 2, 1, 0].map(d => ({ r: 'mj_rank', b: 'd' + d, n: d === 3 ? '全大師' : L4[d].slice(0, 2) + '以上', f: s => s.toLocaleString('en-US') + ' 點' })), ladder: ['d3', 'd2', 'd1', 'd0'], vac: '挑戰三位大師鳩特、打完一場', wt: wt('mj', '打完一場、登上本季加權總榜') }
  };
  const ORDER = ['xiangqi', 'chess', 'shogi', 'gomoku', 'hanafuda', 'rummikub', 'riichi', 'minesweeper', 'sudoku'];
  /* 某一季有哪些榜（k 省略＝本季）：改成加權總榜的遊戲，從 WEIGHTED 那一季起只有一張 */
  const weighted = (g, k) => !!GAMES[g].wt && (k || cur().key) >= WEIGHTED;
  const boardsOf = (g, k) => weighted(g, k) ? [GAMES[g].wt] : GAMES[g].boards;
  const boardOf = (g, b, k) => { const bs = boardsOf(g, k); return bs.find(x => x.b === b) || bs[0]; };
  /* 主榜＝「有人上榜的最高難度」：沿著 ladder 由難到易找第一個有人上榜的榜；最難的榜沒人上榜時顯示「虛位以待」 */
  const ladder = (g, k) => weighted(g, k) ? boardsOf(g, k) : GAMES[g].ladder.map(b => boardOf(g, b, k));
  const topOf = (g, k) => ladder(g, k)[0];
  const mainOf = topOf;
  function pickMain(g, data, k) { for (const B of ladder(g, k)) { const d = data.find(x => x.B === B); if (d && d.list && d.list.length) return d; } return null; }
  const vacText = g => `第一個${weighted(g) ? GAMES[g].wt.vac : GAMES[g].vac}的人，直接登上冠軍！`;
  /* 已經停用的分榜（改成加權總榜之前的季）不再徵求挑戰者 */
  const retired = (g, k) => weighted(g) && !weighted(g, k);
  async function gameData(g, k, boards) {
    const bs = boards || boardsOf(g, k);
    const lists = await Promise.all(bs.map(B => podium(g, B, k).then(v => v, () => null)));
    return bs.map((B, i) => ({ B, list: lists[i] }));
  }
  /* 頒獎典禮：主榜＋其他有人上榜的項目（五子棋只用主榜） */
  async function stage(g, k) {
    const G = GAMES[g], data = await gameData(g, k, G.mainOnly ? ladder(g, k) : null);
    if (data.every(x => x.list === null)) return null;
    const top = topOf(g, k), main = pickMain(g, data, k), topD = data.find(x => x.B === top);
    const vacant = !retired(g, k) && !!(topD && topD.list && !topD.list.length);
    const others = G.mainOnly ? [] : data.filter(x => x !== main && x.list && x.list.length);
    const empty = G.mainOnly ? 0 : data.filter(x => x !== main && x.B !== top && !(x.list && x.list.length)).length;
    return { main: main || { B: top, list: [] }, fallback: !!main && main.B !== top, vacant, others, empty };
  }

  /* ---------- 讀取前三名（REST，不佔即時連線） ---------- */
  const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 存不下就算了 */ } } };
  const mem = {};
  async function fetchJSON(url) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null, tm = setTimeout(() => ctrl && ctrl.abort(), 8000);
    try { const r = await fetch(url, ctrl ? { signal: ctrl.signal, cache: 'no-store' } : { cache: 'no-store' }); return r; } finally { clearTimeout(tm); }
  }
  async function podium(g, board, k) {
    const G = GAMES[g], B = typeof board === 'string' ? boardOf(g, board, k) : board, S = info(k), id = `${k}/${B.r}/${B.b}`;
    const ck = 'js_pod_' + id, done = now() > S.end + 3600e3;
    if (done) { const c = LS.get(ck); if (Array.isArray(c)) return c; }
    if (mem[id] && now() - mem[id].at < 60e3) return mem[id].list;
    const url = `${DB}/${path(B.r, B.b, k)}.json`;
    const W = root.JutorRankWeight || (typeof require === 'function' ? require('./rank_weight.js') : null);
    const sk = B === G.wt ? 'w' : G.sk || 's';                      /* 成績欄位：預設 s；遊戲可用 sk 指定別的欄位；加權總榜是 w */
    let r = await fetchJSON(url + `?orderBy=%22${sk}%22&${G.desc ? 'limitToLast' : 'limitToFirst'}=${B === G.wt ? 200 : 25}`);
    if (r.status === 400) r = await fetchJSON(url); /* 舊榜沒設索引時整包讀 */
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? 'permission' : 'network');
    const data = await r.json() || {};
    const list = B === G.wt ? W.rank(B.b, data, k, 3).map(x => ({ n: x.n, s: x.w, d: W.detail(B.b, x) })) : Object.entries(data).map(([id, v]) => ({ id, n: String(v && v.n || '').slice(0, 12), s: v && v[sk], t: v && v.t || 0 }))
      .filter(x => typeof x.s === 'number' && isFinite(x.s) && x.n && inSeason(x, k))
      .sort((a, b) => (G.desc ? b.s - a.s : a.s - b.s) || a.t - b.t).slice(0, 3).map(x => ({ n: x.n, s: x.s }));
    mem[id] = { at: now(), list };
    if (done) LS.set(ck, list);
    return list;
  }
  const settle = ps => Promise.all(ps.map(p => p.then(v => v, () => null)));

  /* ---------- 樣式 ---------- */
  function css() {
    if (!root.document || document.getElementById('js-season-css')) return;
    const s = document.createElement('style'); s.id = 'js-season-css';
    s.textContent = `.js-sbar{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:2px 0 8px;font-size:12px;opacity:.85;line-height:1.4}
.js-sbar button{font:inherit;font-size:12px;padding:3px 10px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer;opacity:1}
.js-badge{display:inline-block;margin-right:3px;font-size:.95em;line-height:1;vertical-align:-1px}
.js-hall{position:fixed;inset:0;z-index:2147483000;background:rgba(12,9,6,.78);display:flex;align-items:center;justify-content:center;padding:12px;font-family:"LXGW WenKai TC","Noto Serif TC","PingFang TC",serif;-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px)}
.js-hall .box{width:min(560px,100%);max-height:calc(100dvh - 24px);overflow:auto;background:linear-gradient(#2a2017,#1b140e);color:#f6e7c4;border:1px solid #c9a24a;border-radius:16px;box-shadow:0 20px 60px #000a;padding:18px 16px 14px;position:relative}
.js-hall h2{margin:0 0 2px;text-align:center;font-size:22px;letter-spacing:.12em;color:#f3cf72}
.js-hall .sub{text-align:center;font-size:13px;opacity:.75;margin:0 0 12px}
.js-hall .x{position:absolute;top:8px;right:10px;border:0;background:none;color:#f6e7c4;font-size:24px;cursor:pointer;line-height:1}
.js-hall .seasons{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;margin:0 0 10px}
.js-hall .seasons button,.js-hall .act{font:inherit;font-size:13px;padding:5px 12px;border-radius:999px;border:1px solid #c9a24a;background:transparent;color:#f6e7c4;cursor:pointer}
.js-hall .seasons button[aria-pressed=true],.js-hall .act.pri{background:#c9a24a;color:#22180f}
.js-hall .game{border-top:1px solid #c9a24a44;padding:10px 0 4px}
.js-hall .game h3{margin:0 0 6px;font-size:16px;display:flex;align-items:center;gap:8px;color:#f3cf72}
.js-hall .game h3 img{width:26px;height:26px;border-radius:6px}
.js-hall .bd{display:grid;grid-template-columns:minmax(84px,auto) 1fr;gap:2px 10px;font-size:14px;padding:3px 0;border-bottom:1px dashed #c9a24a22}
.js-hall .bd b{font-weight:400;opacity:.8;font-size:13px}
.js-hall .pod{display:flex;flex-wrap:wrap;gap:2px 12px}
.js-hall .pod span small{opacity:.65;font-size:11px;margin-left:3px}
.js-hall .none{opacity:.55}
.js-hall .main .pod{font-size:15px}
.js-hall .note{font-size:13px;opacity:.8;text-align:center;margin:10px 0}
.js-hall .acts{display:flex;justify-content:center;gap:8px;margin-top:12px;flex-wrap:wrap}
.jsg{border-top:1px solid #c9a24a44;padding:10px 0 6px;color:inherit}
.jsg h3{margin:0 0 6px;font-size:16px;display:flex;align-items:center;gap:8px;color:#f3cf72}
.jsg h3 img{width:26px;height:26px;border-radius:6px}
.jsg h3 .sp{margin-left:auto}
.jsg h3 a,.jsg h3 button{font:inherit;font-size:12px;font-weight:400;text-decoration:none;color:#f3cf72;background:transparent;border:1px solid #c9a24a;border-radius:999px;padding:2px 9px;cursor:pointer}
.jsg .vac{margin:0 0 6px;padding:6px 10px;border-radius:10px;background:#c9a24a1f;border:1px dashed #c9a24a88;font-size:13px;line-height:1.5}
.jsg .vac b{color:#f3cf72}
.jsg .chips{display:flex;flex-wrap:wrap;gap:5px;margin:2px 0 6px}
.jsg .chips button{font:inherit;font-size:12px;padding:3px 9px;border-radius:999px;border:1px solid #c9a24a77;background:transparent;color:inherit;cursor:pointer}
.jsg .chips button[aria-pressed=true]{background:#c9a24a;color:#22180f;border-color:#c9a24a}
.jsg .chips button.e{opacity:.5}
.jsg .lbl{font-size:13px;opacity:.8;margin:0 0 3px}
.jsg .pod{display:flex;flex-wrap:wrap;gap:3px 14px;font-size:15px}
.jsg .pod small{opacity:.6;font-size:11px;margin-left:3px}
.jsg .none{opacity:.5}
.jsg .more{font:inherit;font-size:12px;background:none;border:0;color:inherit;opacity:.65;text-decoration:underline;cursor:pointer;padding:4px 0 0}
.jsg .msg{font-size:13px;opacity:.75;margin:2px 0}`;
    document.head.appendChild(s);
  }
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MEDAL = ['🥇', '🥈', '🥉'];

  /* ---------- 榜單上方的季別列＋上季前三名徽章 ---------- */
  function decorate(el, g, board) {
    if (!el || !GAMES[g]) return;
    css();
    if (!el.querySelector('.js-sbar')) el.insertAdjacentHTML('afterbegin', `<div class="js-sbar"><span>${cur().label}・${leftText()}</span><button type="button" data-js-hall="${g}">🏆 歷屆前三</button></div>`);
    const p = past()[0];
    if (!p) return;
    /* 上一季的榜已經不同（剛改成加權總榜的那一季）：徽章改看上一季的主榜 */
    const last = boardsOf(g, p.key).some(B => B.b === board) ? podium(g, board, p.key) : gameData(g, p.key).then(d => (pickMain(g, d, p.key) || { list: [] }).list);
    last.then(list => {
      if (!el.isConnected) return;
      const rank = {}; list.forEach((x, i) => { if (!(x.n in rank)) rank[x.n] = i; });
      el.querySelectorAll('.nm,.rk-nm').forEach(nm => {
        if (nm.querySelector('.js-badge')) return;
        const i = rank[nm.textContent.trim()];
        if (i !== undefined) nm.insertAdjacentHTML('afterbegin', `<span class="js-badge" title="${p.label}${['冠軍', '亞軍', '季軍'][i]}">${MEDAL[i]}</span>`);
      });
    }).catch(() => { /* 連不上就不顯示徽章 */ });
  }

  /* ---------- 名人堂 ---------- */
  function podHTML(g, B, list) {
    if (!list) return '<span class="none">讀取失敗</span>';
    return [0, 1, 2].map(i => list[i] ? `<span>${MEDAL[i]} ${esc(list[i].n)}<small>${esc(B.f(list[i].s, list[i]))}</small></span>` : `<span class="none">${MEDAL[i]} 從缺</span>`).join('');
  }
  /* 一個遊戲的名人堂卡片：可點選想看的榜，預設只列有人上榜的項目 */
  function gameCard(g, k, data, opt = {}) {
    const G = GAMES[g], top = topOf(g, k), main = pickMain(g, data, k), topD = data.find(x => x.B === top);
    const el = document.createElement('div'); el.className = 'jsg';
    const failed = data.every(x => x.list === null), vacant = !retired(g, k) && !!(topD && topD.list && !topD.list.length);
    let all = false, sel = main ? main.B : null;
    const tag = B => B === top ? '（主榜）' : main && B === main.B ? '（最高難度）' : '';
    function draw() {
      const L = ladder(g, k), rk = x => { const i = L.indexOf(x.B); return i < 0 ? 1000 + data.indexOf(x) : i; };
      const order = data.filter(x => all || (x.list && x.list.length)).sort((a, b) => rk(a) - rk(b));
      if (sel && !order.some(x => x.B === sel)) sel = order[0] && order[0].B;
      if (!sel && all && order[0]) sel = order[0].B;
      const d = data.find(x => x.B === sel);
      const pod = !d ? '' : !d.list ? '<span class="none">讀取失敗</span>' : [0, 1, 2].map(i => d.list[i] ? `<span>${MEDAL[i]} ${esc(d.list[i].n)}<small>${esc(d.B.f(d.list[i].s, d.list[i]))}</small></span>` : `<span class="none">${MEDAL[i]} 從缺</span>`).join('');
      el.innerHTML = `<h3>${opt.icon ? `<img src="${opt.base || ''}${G.thumb}" alt="">` : ''}${esc(G.name)}<span class="sp"></span>${opt.head || ''}</h3>`
        + (failed ? '<p class="msg">讀取失敗，請確認網路後再試。</p>' : (vacant ? `<p class="vac">👑 <b>${esc(top.n)}</b> 虛位以待<br>${esc(vacText(g))}</p>` : '')
          + (order.length > 1 ? `<div class="chips">${order.map(x => `<button type="button" data-jsg="${x.B.r}/${x.B.b}" aria-pressed="${x.B === sel}" class="${x.list && x.list.length ? '' : 'e'}">${esc(x.B.n)}</button>`).join('')}</div>` : '')
          + (d ? `<p class="lbl">${esc(d.B.n)}${tag(d.B)}</p><div class="pod">${pod}</div>` : `<p class="msg">${opt.current ? '本季還沒有人上榜' : '這一季全部從缺'}</p>`)
          + (data.length > 1 ? `<button type="button" class="more" data-jsg-all>${all ? '只顯示有人上榜的項目' : `顯示全部 ${data.length} 個項目（含從缺）`}</button>` : ''));
    }
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-jsg]'); if (b) { e.stopPropagation(); sel = data.find(x => x.B.r + '/' + x.B.b === b.dataset.jsg).B; draw(); return; }
      if (e.target.closest('[data-jsg-all]')) { e.stopPropagation(); all = !all; draw(); }
    });
    draw(); return el;
  }
  async function gameEl(g, k, opt) { return gameCard(g, k, await gameData(g, k), opt); }
  let hosts = [];                                  /* 開著的名人堂視窗（#193 不小心刪掉這行，按「🏆 歷屆前三」會出錯） */
  function overlay(html) {
    css(); close();
    const host = document.createElement('div'), sh = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    const st = document.createElement('style'); st.textContent = (document.getElementById('js-season-css') || {}).textContent || ''; sh.appendChild(st);
    const o = document.createElement('div'); o.className = 'js-hall'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
    o.innerHTML = `<div class="box" tabindex="-1"><button class="x" type="button" data-js-close aria-label="關閉">×</button>${html}</div>`;
    o.addEventListener('click', e => { e.stopPropagation(); if (e.target === o || e.target.closest('[data-js-close]')) close(); });
    sh.appendChild(o); document.body.appendChild(host); hosts.push(host); o.querySelector('.box').focus(); return o;
  }
  function close() { hosts.forEach(h => h.remove()); hosts = []; }
  function firstNote() { const c = cur(); return `<p class="note">第一屆頒獎典禮將在 ${info(nextKey(c.key)).y} 年 ${(info(nextKey(c.key)).q - 1) * 3 + 1} 月 1 日舉行。<br>${c.label}結束時的前三名，會永久留在名人堂。</p>`; }
  async function openHall(g, k) {
    if (!GAMES[g]) return;
    const ps = past(), sel = k || (ps[0] && ps[0].key);
    const tabs = ps.length > 1 ? `<div class="seasons">${ps.map(p => `<button type="button" data-js-season="${p.key}" aria-pressed="${p.key === sel}">${p.label}</button>`).join('')}</div>` : '';
    const o = overlay(`<h2>🏆 名人堂</h2><p class="sub">${esc(GAMES[g].name)}・歷屆前三名</p>${tabs}<div class="js-body">${sel ? '<p class="note">讀取中…</p>' : firstNote()}</div>
      <div class="acts">${sel && root.JutorCeremony ? `<button class="act" type="button" data-js-replay="${g}" data-k="${sel}">重播頒獎典禮</button>` : ''}<button class="act pri" type="button" data-js-close>關閉</button></div>`);
    o.addEventListener('click', e => {
      const t = e.target.closest('[data-js-season]'); if (t) { e.stopPropagation(); openHall(g, t.dataset.jsSeason); }
      const r = e.target.closest('[data-js-replay]'); if (r) { e.stopPropagation(); close(); root.JutorCeremony.play(g, r.dataset.k, true); }
    });
    if (!sel) return;
    const el = await gameEl(g, sel, {});
    const body = o.querySelector('.js-body'); if (body && o.isConnected) { body.innerHTML = `<p class="sub" style="margin:0 0 4px">${info(sel).label}</p>`; body.appendChild(el); }
  }
  if (root.document) document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-js-hall]');
    if (b) { e.preventDefault(); e.stopPropagation(); openHall(b.dataset.jsHall); }
  }, true);

  root.JutorSeason = { FIRST, WEIGHTED, DB, now, keyOf, info, cur, past, prevKey, nextKey, path, clean, inSeason, daysLeft, leftText, GAMES, ORDER, weighted, boardsOf, boardOf, mainOf, topOf, ladder, pickMain, vacText, gameData, stage, gameCard, gameEl, podium, decorate, openHall, firstNote, close, css, esc, MEDAL };
  if (typeof module !== 'undefined') module.exports = root.JutorSeason;
})(typeof window !== 'undefined' ? window : globalThis);
