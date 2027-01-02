/* 鳩特遊戲共用排行榜：戰功牌匾（主選單入口）＋榜單面板＋結算登榜＋Firebase 讀寫（單檔自帶樣式，計分設定在 leaderboard_config.js，難度權重在 rank_weight.js）。
   用法：
     const lb = JutorLeaderboard.create('rv', { onTap() {} });   // 代號對應 leaderboard_config.js 的 GAMES
     lb.plaque(el);            // 把牌匾掛在 el（主選單最底下那一列）的正下方；絕對定位，不推動 el 與其他內容
     lb.claim(el, result);     // 對電腦的完整一局結束後，在 el 裡顯示得分與登榜表單
       result：{r: 'w' 勝｜'d' 和｜'l' 沒贏, l: 等級（0 起算）, o: 對手人數（省略＝1）, x: 各款的附加數字, quit: 認輸, help: 用過悔棋或提示}
       同一局請傳同一個物件，重畫結算時才不會重複登榜。雙人、多人真人座位、線上與教學不要呼叫。
     lb.open(); lb.close();    // 榜單面板
     opt.tr（選用）：翻譯畫面文字的函式，十字戲的日本語介面用；沒給就是中文。名字與送出去的紀錄不受影響
   資料：bg_rank/{遊戲代號}/{季別 YYYY-MM，台灣時間}/{紀錄代號} = {n 名字, s 原始分（2026-12 是當時的得分）, r, l 對手難度, o, x, t 伺服器時間}
     只能新增，不能改寫或刪除；t 由伺服器填，讀取時只承認落在該季內的紀錄。
     一筆就是一局。2027-01 起，榜單在讀取時照 r、l、o、x 算出加權分，同名取最高的 20 局加總；沒有難度的紀錄不計入。2026-12 照舊制全部加總。
     走 REST，讀寫完就斷線，不佔即時連線數。
   連不上或規則還沒發布時：牌匾只寫「排行榜」仍可點，面板顯示暫時無法載入，都不影響主選單與對局。
   網址加 ?season_now=2027-01-02 可模擬日期（只影響顯示）、?bg_emu=localhost:9000 改連本機模擬器（只接受 localhost）。 */
(function (root) {
  'use strict';
  const CONFIG = root.JutorLeaderboardConfig || (typeof require === 'function' ? require('./leaderboard_config.js') : { FIRST: '2026-12', GAMES: {} });
  const W = root.JutorRankWeight || (typeof require === 'function' ? require('./rank_weight.js') : null);
  const DB = 'https://element-uno-default-rtdb.firebaseio.com', H8 = 8 * 3600e3, DAY = 864e5, NAME_MAX = 12, SHOW = 50, ROWS = 5000, HALL = 12;

  /* ---------- 季別：台灣時間每月 1 日零點換季 ---------- */
  const seasonOf = ms => new Date(ms + H8).toISOString().slice(0, 7);
  const range = k => { const [y, m] = k.split('-').map(Number); return [Date.UTC(y, m - 1, 1) - H8, Date.UTC(y, m, 1) - H8]; };
  const prevSeason = k => seasonOf(range(k)[0] - 1);
  const label = k => `${+k.slice(0, 4)} 年 ${+k.slice(5)} 月`;
  function pastSeasons(cur, first = CONFIG.FIRST) { const out = []; for (let k = cur; k > first;) { k = prevSeason(k); out.push(k); } return out; }
  const day = t => { const d = new Date(t + H8); return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`; };

  /* ---------- 名字：比照鳩特拉密的登榜欄位（最多 12 字、去掉 HTML 與控制字元、擋不雅字詞） ---------- */
  function cleanName(s) { let out = ''; for (const c of String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"'`]/g, '').trim()) { if (out.length + c.length > NAME_MAX) break; out += c; } return out.trim(); }
  function badName(v) { const t = String(v).normalize('NFKC').toLowerCase().replace(/[\s._\-~*+=#^%&/\\,，。．、·'"`()（）[\]{}<>《》「」『』:：;；?？\u200b]/g, ''); return /幹你|幹妳|靠北|靠杯|靠夭|操你|雞巴|雞掰|機掰|智障|白癡|白痴|腦殘|去死|死全家|婊|賤人|他媽|你媽|媽的|三小|北七|王八|廢物|畜生|做愛|強姦|陰莖|陰道|色情|屁眼|fuck|fuk|fck|shit|bitch|cunt|dick|pussy|asshole|bastard|nigg|retard|porn|penis|vagina|stfu|kys/i.test(t); }

  /* ---------- 積分 ---------- */
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const weighted = k => k >= CONFIG.WEIGHTED_FROM, rules = (G, k) => weighted(k) ? G.raw : G.points;
  /* 一局在 k 這一季的得分 {base, bonus, raw 原始分, wt 難度權重, s 得分}；結果不合理就回傳 null。舊制的季沒有權重，s 就是原始分 */
  function score(G, { r, l, o = 1, x = 0 }, k) {
    const P = rules(G, k), multi = !!P.places; if (!['w', 'd', 'l'].includes(r) || !int(l, 0, G.levels.length - 1) || !int(o, 1, multi ? P.places.length : 1) || !int(x, 0, 64)) return null;
    if (multi && (r === 'w' ? x !== 1 : r !== 'l' || !int(x, 2, o + 1))) return null;
    const base = r === 'w' ? (multi ? P.win[l][o - 1] : P.win[l]) : r === 'd' ? P.draw[l] : multi ? P.places[o - 1][x - 2] : P.loss[l];
    const bonus = r === 'w' && P.bonus ? Math.min(P.bonus.cap, Math.floor(x / P.bonus.per)) : 0;
    const raw = base + bonus; return weighted(k) ? { base, bonus, raw, wt: W.weight(G.id, [l]), s: W.weigh(G.id, raw, [l]) } : { base, bonus, raw, wt: null, s: raw };
  }
  /* 資料庫讀回來的一筆：形狀不對、不在這一季、名字不雅、沒有難度的丟掉。加權季的分數一律由結果重算，不看寫入的數字；舊制的季不會高過照規則算出來的分數 */
  function record(G, k, id, v) {
    if (!v || typeof v !== 'object') return null; const [from, to] = range(k), n = cleanName(v.n), rec = { r: v.r, l: v.l, o: v.o === undefined ? 1 : v.o, x: v.x === undefined ? 0 : v.x };
    if (!n || badName(n) || typeof v.t !== 'number' || v.t < from || v.t >= to || !int(v.s, 1, 1e6)) return null;
    const p = score(G, rec, k); return p && { id, n, t: v.t, ...rec, raw: p.raw, wt: p.wt, s: weighted(k) ? p.s : Math.min(v.s, p.s) };
  }
  /* 同名加總：積分高者在前，同分比勝場，再比誰先達到。best 是得分最高的一局（同分取新的）。
     加權季每人只取得分最高的 BEST 局，勝場、局數也只算這幾局；敗場與和棋超過每季上限的部分不給分，也不佔名額 */
  function rank(G, list, k) {
    const cap = rules(G, k).seasonCap || {}, max = weighted(k) ? CONFIG.BEST : Infinity, by = new Map();
    for (const x of list.slice().sort((a, b) => (weighted(k) ? b.s - a.s : 0) || a.t - b.t)) {
      let p = by.get(x.n); if (!p) by.set(x.n, p = { n: x.n, s: 0, raw: 0, w: 0, games: 0, l: 0, d: 0, best: x, t: 0 });
      if (x.s > p.best.s || (x.s === p.best.s && x.t > p.best.t)) p.best = x;
      const add = x.r === 'w' || cap[x.r] === undefined ? x.s : Math.max(0, Math.min(x.s, cap[x.r] - p[x.r]));
      if (weighted(k) && (!add || p.games >= max)) continue;
      if (x.r === 'w') p.w++; else p[x.r] += add;
      p.games++; p.raw += x.raw; if (add) { p.s += add; p.t = Math.max(p.t, x.t); }
    }
    return [...by.values()].sort((a, b) => b.s - a.s || b.w - a.w || a.t - b.t).map((p, i) => ({ n: p.n, s: p.s, raw: p.raw, w: p.w, games: p.games, best: p.best, rank: i + 1 }));
  }
  /* 牌匾上的字：[前段, 榜首名字, 後段]。list 是 null 表示還沒載入或載入失敗 */
  function plaqueText(list, me) {
    if (!list) return ['🏆 排行榜', '', '']; if (!list.length) return ['🏆 贏鳩特一局，搶下本季第一名', '', ''];
    const mine = me && list.find(p => p.n === me); return ['🏆 本季榜首', list[0].n, mine ? `· 你第 ${mine.rank} 名` : '· 贏鳩特一局登上排行榜'];
  }

  /* ---------- 讀寫 ---------- */
  const LS = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 存不下就只用這一次 */ } } };
  const NAME = 'jutor_lb_name', query = () => new URLSearchParams(root.location && root.location.search || '');
  let offset = 0; { const raw = query().get('season_now'), t = raw && Date.parse(/T/.test(raw) ? raw : raw + 'T00:00:00+08:00'); if (t) offset = t - Date.now(); }
  const now = () => Date.now() + offset, current = () => { const k = seasonOf(now()); return k < CONFIG.FIRST ? CONFIG.FIRST : k; };
  function url(path, q = '') { const e = query().get('bg_emu'); return e && /^(localhost|127\.0\.0\.1):\d{2,5}$/.test(e) ? `http://${e}/${path}.json?ns=element-uno-default-rtdb${q && '&' + q}` : `${DB}/${path}.json${q && '?' + q}`; }
  async function call(u, opt = {}) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
    try { const r = await fetch(u, { cache: 'no-store', signal: c.signal, ...opt }), body = r.ok ? await r.json() : null; return { ok: r.ok, status: r.status, body }; } finally { clearTimeout(t); }
  }
  function store(id, G) {
    const mem = {}, base = k => `bg_rank/${id}/${k}`;
    /* 整季的紀錄（最近 ROWS 局）；一分鐘內重複看用同一份 */
    async function load(k, force) {
      const m = mem[k]; if (m && !force && now() - m.at < 60e3) return m.list;
      let r = await call(url(base(k), `orderBy=%22t%22&limitToLast=${ROWS}`)); if (r.status === 400) r = await call(url(base(k))); // 還沒設索引時整包讀
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const list = Object.entries(r.body || {}).map(([i, v]) => record(G, k, i, v)).filter(Boolean); mem[k] = { at: now(), list }; return list;
    }
    return {
      board: async (k, force) => rank(G, await load(k, force), k),
      peek: k => mem[k] ? rank(G, mem[k].list, k) : null,
      /* 已結束的季只留前三名，讀過就存在這台裝置 */
      async podium(k) {
        const key = `jutor_lb_pod_${id}_${k}`, done = now() > range(k)[1] + 3600e3; if (done) try { const c = JSON.parse(LS.get(key)); if (Array.isArray(c)) return c; } catch (e) { /* 壞掉就重讀 */ }
        const top = rank(G, await load(k), k).slice(0, 3).map(({ n, s, w }) => ({ n, s, w })); if (done) LS.set(key, JSON.stringify(top)); return top;
      },
      /* 紀錄代號由這一局固定，重送不會變成兩筆；回應掉了就回頭看資料庫裡有沒有 */
      async add(rec, rid) {
        const k = current(), path = `${base(k)}/${rid}`; let ok = false;
        try { ok = (await call(url(path), { method: 'PUT', body: JSON.stringify({ ...rec, t: { '.sv': 'timestamp' } }) })).ok; } catch (e) { /* 下面再確認一次 */ }
        if (!ok) { const r = await call(url(path)); if (!r.ok || !r.body) throw new Error('rejected'); }
        return k;
      }
    };
  }

  /* ---------- 樣式：顏色與材質由設定的 theme 帶入 ---------- */
  const CSS = `
.lb-anchor{position:relative}
.lb-slot{position:absolute;top:100%;left:50%;z-index:1;width:min(400px,100vw - 28px);padding:clamp(4px,1.6vh - 4px,14px) 0 5px;transform:translateX(-50%)}
.lb-slot .lb-plaque{all:unset;box-sizing:border-box;position:relative;display:flex;align-items:center;justify-content:center;gap:5px;width:100%;height:44px;padding:0 23px;border-radius:9px;color:var(--lb-ink);background:var(--lb-bg);box-shadow:var(--lb-frame);font-size:13.5px;font-weight:700;line-height:1.3;white-space:nowrap;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:#0000;transition:transform .08s,filter .15s}
.lb-plaque:before,.lb-plaque:after{content:"";position:absolute;top:50%;width:7px;height:7px;margin-top:-3.5px;border-radius:50%;background:var(--lb-nail);box-shadow:0 1px 1px #0006}.lb-plaque:before{left:10px}.lb-plaque:after{right:10px}
.lb-plaque:hover{filter:brightness(1.06)}.lb-plaque:active{transform:translateY(2px)}
.lb-slot .lb-plaque:focus-visible{outline:3px solid var(--lb-accent);outline-offset:3px}
.lb-lead{display:flex;gap:5px;min-width:0}.lb-lead>*{flex:none}.lb-lead b{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;color:var(--lb-accent)}.lb-tail,.lb-go{flex:none}.lb-tail i{font-style:normal}.lb-go{color:var(--lb-accent);font-size:17px;line-height:1}
@media(max-height:600px) and (orientation:portrait){.lb-slot{padding:0 0 1px}}
@media(max-width:345px){.lb-slot .lb-plaque{font-size:12px}.lb-plaque.two{flex-wrap:wrap;gap:0 5px;align-content:center;padding:0 25px}.lb-plaque.two .lb-tail i{display:none}.lb-plaque.two .lb-lead{flex:1 0 100%;justify-content:center}}
@media(orientation:landscape) and (max-height:560px){.lb-slot{width:min(330px,44vw);padding-top:0;padding-bottom:3px}.lb-slot .lb-plaque{font-size:12.5px}}
.lb-panel{position:fixed;inset:0;z-index:60;display:flex;align-items:flex-end;justify-content:center;background:#0009;animation:lbFade .2s both}
.lb-panel *{box-sizing:border-box}
.lb-sheet{display:flex;flex-direction:column;width:min(720px,100%);height:min(88dvh,760px);max-height:100dvh;padding-bottom:env(safe-area-inset-bottom);border-radius:22px 22px 0 0;color:var(--lb-text);background:var(--lb-sheet);box-shadow:inset 0 3px 0 var(--lb-line),0 -10px 40px #0008;font-size:15px;line-height:1.5;text-align:left;overflow:hidden;animation:lbUp .3s cubic-bezier(.2,.9,.3,1) both}
.lb-sheet:focus{outline:0}
.lb-sheet button{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:4px 16px;border-radius:12px;font-weight:700;text-align:center;cursor:pointer;touch-action:manipulation}
.lb-sheet button:focus-visible{outline:3px solid var(--lb-line);outline-offset:-3px}
.lb-head{flex:none;display:flex;align-items:center;gap:10px;padding:16px 10px 6px 18px}.lb-head h2{flex:1;margin:0;font-size:22px;line-height:1.3;letter-spacing:.05em}.lb-head small{display:block;font-size:13px;font-weight:400;letter-spacing:0;color:var(--lb-soft)}
.lb-sheet .lb-x{flex:none;width:44px;padding:0;font-size:26px;line-height:1}
.lb-tabs{flex:none;display:flex;gap:6px;margin:4px 14px 8px;padding:4px;border-radius:15px;background:var(--lb-row)}.lb-sheet .lb-tabs button{flex:1;padding:4px 6px}.lb-sheet .lb-tabs [aria-selected=true]{color:var(--lb-on-ink);background:var(--lb-on)}
.lb-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:0 14px 12px}.lb-body:focus-visible{outline:3px solid var(--lb-line);outline-offset:-3px}
.lb-row{display:grid;grid-template-columns:38px minmax(0,1fr) 54px 42px;grid-template-areas:"k n s w" "k b b b";align-items:center;gap:0 6px;margin-top:6px;padding:7px 10px 7px 6px;border-radius:12px;background:var(--lb-row)}
.lb-row.me{box-shadow:inset 0 0 0 2px var(--lb-line)}
.lb-row.th{margin-top:0;padding-block:2px;font-size:12.5px;color:var(--lb-soft);background:none}
.lb-k{grid-area:k;text-align:center;font-weight:700}.lb-row:not(.th).top .lb-k{font-size:23px;line-height:1.2}.lb-n{grid-area:n;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700}.lb-s{grid-area:s;text-align:right;font-weight:700;font-variant-numeric:tabular-nums}.lb-w{grid-area:w;text-align:right;font-variant-numeric:tabular-nums}
.lb-row:not(.th) .lb-s{font-size:18px}.lb-row.th>*{font-weight:400}
.lb-b{grid-area:b;display:flex;flex-wrap:wrap;gap:0 10px;font-size:13px;color:var(--lb-soft)}.lb-row.th .lb-b{display:none}.lb-o i{font-style:normal}
.lb-note,.lb-msg p{margin:8px 4px 0;font-size:13px;line-height:1.6;color:var(--lb-soft)}
.lb-msg{display:grid;place-items:center;align-content:center;gap:4px;min-height:200px;padding:20px;text-align:center}.lb-msg b{font-size:18px}.lb-msg i{font-size:42px;font-style:normal;line-height:1.2}.lb-sheet .lb-msg button{margin-top:12px;color:var(--lb-on-ink);background:var(--lb-on)}
.lb-hall{margin:0 0 12px;padding:10px 12px;border-radius:14px;background:var(--lb-row)}.lb-hall h3{margin:0 0 4px;font-size:16px}.lb-hall ol{margin:0;padding:0;list-style:none}.lb-hall li{display:flex;align-items:center;gap:8px;min-height:32px}.lb-hall li b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lb-hall li span{flex:none;font-size:13.5px;color:var(--lb-soft)}
.lb-me{flex:none;display:flex;align-items:center;gap:12px;padding:10px 14px 12px 18px;border-top:2px solid var(--lb-line)}.lb-me div{flex:1;min-width:0}.lb-me small{display:block;font-size:12.5px;color:var(--lb-soft)}.lb-me b{overflow-wrap:anywhere}.lb-sheet .lb-close{flex:none;color:var(--lb-on-ink);background:var(--lb-on)}
.lb-claim{margin:0 0 14px;padding:10px 12px 12px;border-radius:14px;color:var(--lb-text);background:var(--lb-sheet);box-shadow:inset 0 0 0 1.5px var(--lb-line);text-align:center}
.box .lb-claim p{margin:0;font-size:13px;line-height:1.55;color:var(--lb-soft)}.box .lb-claim .lb-got{font-size:16px;font-weight:700;color:var(--lb-text)}.box .lb-claim .lb-err{font-weight:700;color:var(--lb-text)}
.lb-form{display:flex;gap:8px;margin:8px 0 4px}.lb-form input{flex:1;min-width:0;box-sizing:border-box;height:46px;margin:0;padding:0 12px;border:1.5px solid var(--lb-line);border-radius:12px;font:inherit;font-size:16px;color:#222;background:#fffdf5}
.lb-claim button{all:unset;box-sizing:border-box;flex:none;min-height:46px;padding:4px 14px;border-radius:12px;font-size:15px;font-weight:700;color:var(--lb-on-ink);background:var(--lb-on);cursor:pointer;touch-action:manipulation}.lb-claim button:disabled{opacity:.55;cursor:default}.lb-claim button:focus-visible{outline:3px solid var(--lb-line);outline-offset:2px}.lb-claim>button{margin-top:8px}
@media(min-width:700px){.lb-panel{align-items:center;padding:20px}.lb-sheet{height:min(80dvh,720px);border-radius:22px}.lb-row{grid-template-columns:40px minmax(0,1fr) 54px 36px 48px 126px 100px 42px;column-gap:10px;grid-template-areas:"k n s w o f r d"}.lb-b,.lb-row.th .lb-b{display:contents}.lb-b>*{font-size:14px}.lb-row.th .lb-b>*{font-size:12.5px}.lb-o{grid-area:o;text-align:right}.lb-o i{display:none}.lb-f{grid-area:f}.lb-r{grid-area:r}.lb-d{grid-area:d;text-align:right}}
@media(max-height:480px){.lb-sheet{height:100dvh;border-radius:0}.lb-head{padding-top:8px}.lb-head small{display:inline;margin-left:8px}.lb-me{padding-block:5px}}
@keyframes lbUp{from{transform:translateY(100%)}}@keyframes lbFade{from{opacity:0}}
@media(prefers-reduced-motion:reduce){.lb-panel,.lb-sheet{animation:none}.lb-plaque{transition:none!important}}`;

  /* 畫面一律用 textContent 組出來，名字不會被當成 HTML */
  function h(tag, cls, ...kids) { const e = root.document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(x => x !== null && x !== undefined)); if (tag === 'button') e.type = 'button'; return e; }
  const MEDAL = ['🥇', '🥈', '🥉'];

  function create(id, opt = {}) {
    const G = CONFIG.GAMES[id]; if (!G) throw new Error('leaderboard_config.js 沒有 ' + id);
    const tr = opt.tr || ((s, ...v) => typeof s === 'string' ? s : String.raw({ raw: s }, ...v)), lab = k => tr(label(k)); // label() 組好的「2027 年 1 月」整句翻譯
    const doc = root.document, db = store(id, G), tap = () => { if (opt.onTap) opt.onTap(); }, myName = () => cleanName(LS.get(NAME));
    if (!doc.getElementById('lb-css')) { const st = h('style', '', CSS); st.id = 'lb-css'; doc.head.append(st); }
    const T = G.theme, vars = { bg: T.bg, ink: T.ink, accent: T.accent, nail: T.nail, frame: T.frame, sheet: T.sheet, text: T.text, soft: T.soft, line: T.line, row: T.row, on: T.on, 'on-ink': T.onInk };
    const skin = el => { for (const k in vars) el.style.setProperty('--lb-' + k, vars[k]); return el; };
    const foe = b => tr(G.foe ? G.foe(b) : G.levels[b.l]) + (b.wt ? ' ' + W.times(b.wt) : '');
    let btn = null, panel = null;

    /* ---------- 牌匾 ---------- */
    function paintPlaque(list) {
      if (!btn) return; const [a, name, b] = plaqueText(list, myName()).map((x, i) => i === 1 ? x : tr(x));
      btn.replaceChildren(h('span', 'lb-lead', h('span', '', a), name ? h('b', '', name) : null), ...(b ? [h('span', 'lb-tail', h('i', '', '· '), b.slice(2))] : []), h('span', 'lb-go', '›')); btn.classList.toggle('two', !!b);
      btn.setAttribute('aria-label', [a.replace('🏆 ', ''), name, b.replace('· ', tr('，'))].filter(Boolean).join(' ') + tr('，打開排行榜'));
    }
    function plaque(anchor) {
      btn = h('button', 'lb-plaque'); btn.setAttribute('aria-haspopup', 'dialog'); btn.addEventListener('click', () => { tap(); open(); });
      anchor.classList.add('lb-anchor'); anchor.append(skin(h('div', 'lb-slot', btn))); const k = current(); paintPlaque(db.peek(k));
      db.board(k).then(paintPlaque, () => { /* 連不上：維持原本的字，仍然可以點 */ });
    }

    /* ---------- 面板 ---------- */
    const msg = (icon, title, text, again) => { const e = h('div', 'lb-msg', h('i', '', icon), h('b', '', title), h('p', '', text)); e.firstChild.setAttribute('aria-hidden', 'true'); if (again) { const b = h('button', '', tr('再試一次')); b.addEventListener('click', again); e.append(b); } return e; };
    const cell = (cls, role, text) => { const e = h('span', cls, text); e.setAttribute('role', role); return e; };
    function row(cls, role, [k, n, s, w, o, f, r, d]) { const raw = cell('lb-o', role, o); if (role === 'cell') raw.prepend(h('i', '', tr('原始 '))); const b = h('span', 'lb-b', raw, cell('lb-f', role, f), cell('lb-r', role, r), cell('lb-d', role, d)), e = h('div', 'lb-row ' + cls, cell('lb-k', role, k), cell('lb-n', role, n), cell('lb-s', role, s), cell('lb-w', role, w), b); b.setAttribute('role', 'presentation'); e.setAttribute('role', 'row'); return e; }
    function table(list) {
      const t = h('div', 'lb-table', row('th', 'columnheader', ['名次', '名字', '積分', '勝場', '原始分', '對手', '結果', '日期'].map(x => tr(x))), ...list.slice(0, SHOW).map(p => row((p.rank < 4 ? 'top' : '') + (p.n === myName() ? ' me' : ''), 'cell', [MEDAL[p.rank - 1] || String(p.rank), p.n, String(p.s), String(p.w), String(p.raw), foe(p.best), tr(G.result(p.best)), day(p.best.t)])));
      t.setAttribute('role', 'table'); t.setAttribute('aria-label', tr('本季排行榜')); return t;
    }
    const left = () => { const n = Math.ceil((range(current())[1] - now()) / DAY); return n <= 1 ? tr('本季最後一天') : tr`本季倒數 ${n} 天`; };
    function open() {
      if (panel) return; const back = doc.activeElement, k = current(), uid = 'lb' + id;
      const title = h('h2', '', tr('🏆 戰功彪炳'), h('small', '', `${tr(G.name)}・${lab(k)}・${left()}`)), x = h('button', 'lb-x', '×'), shut = h('button', 'lb-close', tr('關閉')); title.id = uid + 't'; x.setAttribute('aria-label', tr('關閉排行榜'));
      const tabs = ['本季排行榜', '歷屆前三名人堂'].map((t, i) => { const b = h('button', '', tr(t)); b.id = uid + 'b' + i; b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', uid + 'p'); b.addEventListener('click', () => { tap(); show(i); }); return b; });
      const bar = h('div', 'lb-tabs', ...tabs), body = h('div', 'lb-body'), mine = h('div', '', h('small', '', tr('我的排名')), h('b', '', tr('讀取中…')));
      bar.setAttribute('role', 'tablist'); bar.setAttribute('aria-label', tr('排行榜分頁')); body.id = uid + 'p'; body.tabIndex = 0; body.setAttribute('role', 'tabpanel');
      const sheet = h('section', 'lb-sheet', h('div', 'lb-head', title, x), bar, body, h('div', 'lb-me', mine, shut)); sheet.tabIndex = -1; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', title.id);
      const el = skin(h('div', 'lb-panel', sheet)); let req = 0;
      const say = t => { mine.lastChild.textContent = t; };
      function me(list) {
        const n = myName(), p = n && list.find(q => q.n === n);
        say(p ? tr`${n}・第 ${p.rank} 名・${p.s} 分・${p.w} 勝` : n ? tr`${n}・本季還沒登榜，贏鳩特一局就上榜` : tr('還沒登榜，贏鳩特一局就上榜'));
      }
      async function show(i, force) {
        const my = ++req, live = () => panel && panel.el === el && my === req; tabs.forEach((b, n) => { b.setAttribute('aria-selected', String(n === i)); b.tabIndex = n === i ? 0 : -1; }); body.setAttribute('aria-labelledby', tabs[i].id); body.replaceChildren(msg('⏳', tr('讀取中…'), '')); body.scrollTop = 0;
        const fail = () => { if (live()) body.replaceChildren(msg('🦔', tr('暫時無法載入排行榜'), tr('可能是網路不穩，遊戲可以照常玩，等一下再回來看看。'), () => show(i, true))); };
        if (i) {
          const all = pastSeasons(k).slice(0, HALL), got = await Promise.all(all.map(s => db.podium(s).then(v => v, () => null))); if (!live()) return; if (all.length && got.every(v => !v)) return fail();
          const cards = all.map((s, n) => !got[n] ? h('section', 'lb-hall', h('h3', '', lab(s)), h('span', '', tr('讀取失敗'))) : got[n].length ? h('section', 'lb-hall', h('h3', '', lab(s)), h('ol', '', ...got[n].map((p, m) => h('li', '', MEDAL[m], h('b', '', p.n), h('span', '', tr`${p.s} 分・${p.w} 勝`))))) : null).filter(Boolean);
          return body.replaceChildren(...(cards.length ? cards : [msg('👑', tr('名人堂虛位以待'), tr('每個月 1 日換季，上一季的前三名會永久留在這裡。現在開始累積積分，第一屆就是你！'))]));
        }
        try {
          const list = await db.board(k, force); if (panel && panel.el === el) { me(list); paintPlaque(list); } if (!live()) return;
          body.replaceChildren(...(list.length ? [table(list), h('p', 'lb-note', `${weighted(k) ? tr`一局的得分＝原始分 × 對手難度權重（${W.table(id).split('、').map(x => tr(x)).join('、')}）。積分是本季得分最高的 ${CONFIG.BEST} 局加總，原始分與勝場也只算這幾局；` : tr('積分是本季每一局的加總；')}${tr('對手、結果與日期是得分最高的那一局。')}${list.length > SHOW ? tr`這裡列出前 ${SHOW} 名。` : ''}`)] : [msg('🏆', tr('本季還沒有人登榜'), tr('對戰鳩特贏一局，填上名字，第一名就是你！'))]));
        } catch (e) { if (panel && panel.el === el) say(tr('暫時無法載入')); fail(); }
      }
      /* 面板開著時，後面的主選單或結算畫面不能操作；Esc 只關面板 */
      const others = [...doc.body.children].filter(e => !e.inert), key = e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
        const at = tabs.indexOf(doc.activeElement); if (at >= 0 && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); show(1 - at); tabs[1 - at].focus(); }
      };
      for (const e of others) e.inert = true; doc.body.append(el); doc.addEventListener('keydown', key, true);
      panel = { el, off() { doc.removeEventListener('keydown', key, true); for (const e of others) e.inert = false; el.remove(); if (back && back.isConnected) back.focus({ preventScroll: true }); } };
      for (const b of [x, shut]) b.addEventListener('click', () => { tap(); close(); }); el.addEventListener('click', e => { if (e.target === el) close(); }); sheet.focus(); show(0);
    }
    function close() { if (!panel) return; const p = panel; panel = null; p.off(); }

    /* ---------- 結算登榜 ---------- */
    const vs = (r, who, n) => r === 'w' ? tr`贏${who} ${n} 分` : r === 'd' ? tr`和${who} ${n} 分` : tr`挑戰${who} ${n} 分`;
    function claim(el, res) {
      const box = skin(h('div', 'lb-claim')), say = (...kids) => { box.replaceChildren(...kids); return box; }, p = (t, cls) => h('p', cls || '', t); el.replaceChildren(box);
      if (res.quit) return say(p('認輸的對局不計入排行榜。')); const K = current(), P = rules(G, K); if (res.help && P.noAssist) return say(p('使用過悔棋或提示的對局不計入排行榜。'));
      const rec = { r: res.r, l: res.l, o: res.o || 1, x: res.x || 0 }, got = score(G, rec, K); if (!got) return el.replaceChildren();
      const look = () => { const b = h('button', '', tr('看排行榜')); b.addEventListener('click', () => { tap(); open(); }); return b; };
      const done = async () => {
        say(p(tr('已登上排行榜！'), 'lb-got'), look()); try { const list = await db.board(current(), true), me = list.find(q => q.n === res.name); if (me) say(p(tr`已登上排行榜！本季第 ${me.rank} 名`, 'lb-got'), p(tr`${me.n}・本季積分 ${me.s} 分・${me.w} 勝`), look()); } catch (e) { /* 已經寫進去了，名次之後再看 */ }
      };
      if (res.name) return done();
      const cap = rec.r !== 'w' && (P.seasonCap || {})[rec.r], input = h('input'), send = h('button', '', tr('登上排行榜')), err = p(tr('名字會公開顯示，用暱稱就好。'));
      input.maxLength = NAME_MAX; input.autocomplete = 'nickname'; input.placeholder = tr('輸入你的名字'); input.setAttribute('aria-label', tr('登榜的名字')); input.value = myName(); err.setAttribute('role', 'status');
      const warn = t => { err.textContent = t; err.className = 'lb-err'; };
      async function submit() {
        if (send.disabled) return; const n = cleanName(input.value); if (!n) { input.focus(); return warn(tr('請輸入名字。')); } if (badName(n)) { input.focus(); return warn(tr('名字含有不適當的字詞，請換一個。')); }
        LS.set(NAME, n); input.disabled = send.disabled = true; send.textContent = tr('送出中…'); res.rid = res.rid || now().toString(36) + '-' + Array.from({ length: 10 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
        try { await db.add({ n, s: got.raw, ...rec }, res.rid); res.name = n; return done(); } catch (e) { input.disabled = send.disabled = false; send.textContent = tr('再送一次'); warn(tr('排行榜暫時連不上，這局還沒登榜，請稍後再送一次。')); }
      }
      send.addEventListener('click', submit); input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      return say(p(tr`這局得 ${got.s} 分`, 'lb-got'), p(`${vs(rec.r, foe(rec).replace(/^(?=\d)/, ' '), got.base)}${got.bonus ? `＋${P.bonus.label} ${got.bonus} 分` : ''}${got.wt ? tr`，難度 ${W.times(got.wt)}` : ''}${cap ? tr`（${tr(rec.r === 'd' ? '和棋' : '沒贏的對局')}每季最多累計 ${cap} 分）` : ''}`), h('div', 'lb-form', input, send), err);
    }
    return { plaque, claim, open, close };
  }

  const api = { create, seasonOf, range, prevSeason, pastSeasons, label, day, cleanName, badName, score, record, rank, plaqueText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.JutorLeaderboard = api;
})(typeof self !== 'undefined' ? self : this);
