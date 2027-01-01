/* 鳩特遊戲排行榜：電腦難度的加權（2027 年第一季起），以及「單局榜」的資料層。畫面在各遊戲自己的檔案。
   加權分＝原始分 × 難度權重。權重逐遊戲校準：讓基準玩家（青年鳩特）對每個難度各打一批，
     權重＝1.2 ×（基準對青年的勝率 ÷ 基準對該難度的勝率）^1.15，夾在 0.5～3.0，四捨五入到 0.1。
     1.15 次方是給挑戰高難度約一成的期望分溢價。勝場數來自 tools/rank_sim.cjs；改了某款電腦的強弱就重跑、更新 SIM 那一列。
   對手難度混搭（拉密、日麻）：取三家權重的平均，四捨五入到 0.01，不再看最弱的對手。
   黑白棋、西瓜棋、十字戲是累計榜，只用這裡的權重，讀寫在 leaderboard.js。
   單局榜（rk 拉密、hf 花牌、mj 立直麻將）每款一張：wt_rank/{rk|hf|mj}/{季別}/{紀錄代號}
     = {n 名字, s 原始分, w 加權分, lv 對手難度（每位一個數字，0 起算、由小到大，例如 "013"）, r 局數（拉密、花牌）, o 對手文數與 sd 牌局編號（花牌）, t 伺服器時間}
     只能新增，不能改寫或刪除（firebase/rank_weight.database.rules.json）。走 REST，讀寫完就斷線，不佔即時連線數。
     讀取時用 s、lv 重算加權分；沒有難度欄位、不在這一季、名字不雅的紀錄不計入。 */
(function (root) {
  'use strict';
  const season = () => root.JutorSeason || require('./season.js');
  const ROOT = 'wt_rank', NAME_MAX = 12, SHOW = 10, FETCH = 200, L4 = ['幼年', '青年', '成年', '大師'], L5 = ['嬰兒', ...L4];

  /* ───────── 權重 ───────── */
  const YOUNG = 1.2, POWER = 1.15, MIN = 0.5, MAX = 3;
  /* 基準玩家對各難度的 [勝場, 局數]，由弱到強 */
  const SIM = {
    rv: { levels: L5, wins: [[1955, 2000], [1931, 2000], [1943, 4000], [213, 2000], [30, 1000]] },
    wm: { levels: L5, wins: [[1986, 2000], [1551, 2000], [1082, 4000], [14, 1000], [15, 1000]] },
    ld: { levels: ['嬰兒', '青年', '大師'], wins: [[58708, 60000], [49127, 60000], [27786, 60000]] },       /* 對一、二、三位電腦各 20,000 局合計 */
    rk: { levels: L4, wins: [[3905, 4000], [976, 4000], [300, 2000], [200, 2000]] },
    hf: { levels: L4, wins: [[15517, 20000], [9684, 20000], [8780, 20000], [1200, 4000]] },
    mj: { levels: L4, wins: [[2000, 4000], [1000, 4000], [450, 3000], [250, 2000]] },
  };
  const weightFrom = (young, rate) => Math.round(Math.min(MAX, Math.max(MIN, rate > 0 ? YOUNG * (young / rate) ** POWER : MAX)) * 10) / 10;
  const WEIGHTS = Object.fromEntries(Object.entries(SIM).map(([g, { levels, wins }]) => { const p = wins.map(([w, n]) => w / n), young = p[levels.indexOf('青年')]; return [g, p.map((x) => weightFrom(young, x))]; }));
  /** 這一局的權重：lv＝每位對手的難度（0 起算）；難度不合理回傳 null */
  function weight(g, lv) {
    const W = WEIGHTS[g]; if (!W || !Array.isArray(lv) || !lv.length || !lv.every((x) => Number.isInteger(x) && x >= 0 && x < W.length)) return null;
    return Math.round(lv.reduce((a, x) => a + Math.round(W[x] * 10), 0) * 10 / lv.length) / 100;
  }
  /** 加權分（整數）；沒有難度就不能加權，回傳 null */
  const weigh = (g, s, lv) => { const w = weight(g, lv); return w === null || !Number.isFinite(s) ? null : Math.round(s * w); };
  const times = (w) => '×' + (Math.round(w * 100) % 10 ? w.toFixed(2) : w.toFixed(1));
  /** 難度標籤：「大師 ×3.0」「三家大師 ×2.0」「幼年・青年・大師 ×1.47」 */
  function tag(g, lv) {
    const L = SIM[g].levels, a = lv.slice().sort((x, y) => x - y), same = a.length > 1 && a.every((x) => x === a[0]);
    return (same ? '三家' + L[a[0]] : a.map((x) => L[x]).join('・')) + ' ' + times(weight(g, lv));
  }

  /* ───────── 單局榜的紀錄 ───────── */
  const BOARDS = {                                                     /* max：原始分上限；step：最小單位；foes：對手人數；rounds：收哪幾種局數 */
    rk: { max: 2400, step: 1, foes: 3, unit: '點', rounds: [1, 3] },
    hf: { max: 3000, step: 1, foes: 1, unit: '文', rounds: [3, 6, 12] },
    mj: { max: 400000, step: 100, foes: 3, unit: '點' },                /* 四家共 100,000 點，加上最後一局莊家六倍役滿 288,000 */
  };
  const num = (x) => x.toLocaleString('en-US');
  const isScore = (g, s) => Number.isInteger(s) && s > 0 && s <= BOARDS[g].max && s % BOARDS[g].step === 0;
  const pack = (lv) => lv.slice().sort((a, b) => a - b).join('');
  const unpack = (g, x) => (typeof x === 'string' && x.length === BOARDS[g].foes && /^[0-3]+$/.test(x) ? [...x].map(Number) : null);
  const okRounds = (g, r) => (BOARDS[g].rounds ? BOARDS[g].rounds.includes(r) : r === undefined);
  /** 每一列要顯示的說明：原始分、難度標籤、局數 */
  const detail = (g, x) => `原始 ${num(x.s)} ${BOARDS[g].unit}・${tag(g, x.lv)}${x.r ? `・${x.r} 局` : ''}`;
  function read(g, id, v, k) {
    const lv = v && unpack(g, v.lv), n = cleanName(v && v.n);
    if (!lv || !n || badName(n) || !isScore(g, v.s) || !okRounds(g, v.r) || typeof v.t !== 'number' || !season().inSeason(v, k)) return null;
    return { id, n, s: v.s, w: weigh(g, v.s, lv), lv, r: v.r, t: v.t };
  }
  /** 一季的資料 → 加權分由高到低；同分先登榜的在前；同名不合併 */
  const rank = (g, data, k, show = SHOW) => Object.entries(data || {}).map(([id, v]) => read(g, id, v, k)).filter(Boolean).sort((a, b) => b.w - a.w || a.t - b.t || (a.id < b.id ? -1 : 1)).slice(0, show);
  /** 進不進得了前十：同分時先登榜的在前，所以要比第十名高 */
  const fits = (list, w) => w > 0 && (list.length < SHOW || w > list[SHOW - 1].w);

  /* ───────── 名字：規則與 leaderboard.js 相同（最多 12 字、去掉 HTML 與控制字元、擋不雅字詞） ───────── */
  function cleanName(s) { let out = ''; for (const c of String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"'`]/g, '').trim()) { if (out.length + c.length > NAME_MAX) break; out += c; } return out.trim(); }
  function badName(v) { const t = String(v).normalize('NFKC').toLowerCase().replace(/[\s._\-~*+=#^%&/\\,，。．、·'"`()（）[\]{}<>《》「」『』:：;；?？\u200b]/g, ''); return /幹你|幹妳|靠北|靠杯|靠夭|操你|雞巴|雞掰|機掰|智障|白癡|白痴|腦殘|去死|死全家|婊|賤人|他媽|你媽|媽的|三小|北七|王八|廢物|畜生|做愛|強姦|陰莖|陰道|色情|屁眼|fuck|fuk|fck|shit|bitch|cunt|dick|pussy|asshole|bastard|nigg|retard|porn|penis|vagina|stfu|kys/i.test(t); }
  const NAME = 'jutor_lb_name';                                        /* 各遊戲共用，填過一次就會帶入 */
  const myName = () => { try { return cleanName(localStorage.getItem(NAME)); } catch (_) { return ''; } };
  const keepName = (n) => { try { localStorage.setItem(NAME, n); } catch (_) { /* 存不下就只用這一次 */ } };

  /* ───────── 讀寫 ───────── */
  const path = (g, k) => season().path(ROOT, g, k), url = (p, q) => `${season().DB}/${p}.json${q ? '?' + q : ''}`;
  async function call(u, opt) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
    try { const r = await fetch(u, { cache: 'no-store', signal: c.signal, ...opt }); return { ok: r.ok, status: r.status, body: r.ok ? await r.json() : null }; } finally { clearTimeout(t); }
  }
  const fail = (r) => new Error(r.status === 401 || r.status === 403 ? 'permission' : 'network');
  const known = (g) => { if (!BOARDS[g]) throw new Error('bad board'); };
  const mem = {};
  /** 某一季（省略＝本季）的前幾名；一分鐘內重看用同一份，force 重讀 */
  async function top(g, force, k = season().cur().key, show = SHOW) {
    known(g); const key = k + '/' + g, m = mem[key]; if (m && !force && Date.now() - m.at < 60e3) return m.list.slice(0, show);
    let r = await call(url(path(g, k), `orderBy=%22w%22&limitToLast=${FETCH}`));
    if (r.status === 400) r = await call(url(path(g, k)));              /* 還沒設索引時整包讀 */
    if (!r.ok) throw fail(r);
    const list = rank(g, r.body, k); mem[key] = { at: Date.now(), list }; return list.slice(0, show);
  }
  /** rec＝{n, s 原始分, lv 對手難度陣列, r, o, sd}。紀錄代號由那一場固定：重送不會變成兩筆；寫入的回應掉了，就回頭看資料庫裡有沒有 */
  async function submit(g, rec, id) {
    known(g); const n = cleanName(rec.n), lv = Array.isArray(rec.lv) ? pack(rec.lv) : '', w = unpack(g, lv) && weigh(g, rec.s, rec.lv);
    if (!n || badName(n) || !isScore(g, rec.s) || !w || !okRounds(g, rec.r)) throw new Error('bad record');
    const v = { n, s: rec.s, w, lv, t: { '.sv': 'timestamp' } }; for (const f of ['r', 'o', 'sd']) if (Number.isInteger(rec[f])) v[f] = rec[f];
    const p = `${path(g)}/${id}`; let r = null;
    try { r = await call(url(p), { method: 'PUT', body: JSON.stringify(v) }); } catch (_) { /* 下面再確認一次 */ }
    if (!r || !r.ok) { const back = await call(url(p)); if (!back.ok || !back.body) throw fail(r && !r.ok ? r : back); }
    return id;
  }
  const newId = () => Date.now().toString(36) + '-' + Array.from({ length: 10 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
  const errText = (e) => (/permission/.test(String(e && e.message)) ? '排行榜還沒開通，不影響遊戲。' : '目前連不上排行榜，不影響遊戲。');
  /** 各遊戲榜單上方的說明 */
  const NOTE = '加權分＝原始分 × 對手難度權重，越難的對手權重越高。', MIX = NOTE + '三位對手難度不同時，取三家權重的平均。';
  const table = (g) => SIM[g].levels.map((n, i) => `${n} ${times(WEIGHTS[g][i])}`).join('、');

  const api = { ROOT, SHOW, NAME_MAX, SIM, WEIGHTS, BOARDS, NOTE, MIX, weightFrom, weight, weigh, times, tag, table, num, isScore, pack, detail, read, rank, fits, cleanName, badName, myName, keepName, top, submit, newId, errText };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.JutorRankWeight = api;
})(typeof window !== 'undefined' ? window : globalThis);
