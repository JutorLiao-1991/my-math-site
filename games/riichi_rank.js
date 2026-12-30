/* 鳩特立直麻將：單機排行榜的資料層（分榜、名字檢查、Firebase 讀寫）。畫面在 riichi_ui.js。
   分榜＝場長 × 三位對手中最弱的難度，與鳩特拉密同一套慣例：
     south_d3 半莊・全大師 … one_d0 一局・幼年以上，共 12 個。成績 s＝整場結束時自己的最終點數（含第一名收走的立直棒），每榜取前十名。
   資料：mj_rank/{分榜}/{紀錄代號} = {n 名字, s 點數, t 伺服器時間}；2027 年起存在 ss/{季別}/mj_rank/…（季度規則共用 season.js）。
   只能新增，不能改寫或刪除（firebase/riichi.database.rules.json）。走 REST，讀寫完就斷線，不佔即時連線數。
   只給單機模式用：測試模式與教學不登榜；線上對戰不列入排行榜。 */
(function (root) {
  'use strict';
  const S = root.JutorSeason || (typeof require === 'function' ? require('./season.js') : null);
  const ROOT = 'mj_rank', NAME_MAX = 12, SHOW = 10, MAX = 400000;      /* 上限：四家共 100,000 點，加上最後一局莊家六倍役滿 288,000 */
  const LENS = ['south', 'east', 'one'], LEN_NAMES = { one: '一局', east: '東風戰', south: '半莊' };
  const LV = ['easy', 'mid', 'hard', 'master'], LV_NAMES = ['幼年以上', '青年以上', '成年以上', '全大師'];

  /* ───────── 分榜 ───────── */
  const isBoard = (b) => typeof b === 'string' && /^(one|east|south)_d[0-3]$/.test(b);
  /** 這一場屬於哪個分榜：難度混搭時看最弱的那一位。設定不對就回傳 null */
  function boardOf(len, levels) {
    const d = Array.isArray(levels) && levels.length === 3 ? Math.min(...levels.map((l) => LV.indexOf(l))) : -1;
    return LEN_NAMES[len] && d >= 0 ? `${len}_d${d}` : null;
  }
  const lenOf = (b) => b.slice(0, -3), levelOf = (b) => +b.slice(-1);
  const boardName = (b) => (isBoard(b) ? `${LEN_NAMES[lenOf(b)]}・${LV_NAMES[levelOf(b)]}` : '');
  const BOARDS = LENS.flatMap((l) => [3, 2, 1, 0].map((d) => `${l}_d${d}`));
  const isScore = (s) => Number.isInteger(s) && s > 0 && s <= MAX && s % 100 === 0;
  /** 進不進得了前十：同分時先登榜的在前，所以要比第十名高 */
  const fits = (list, s) => isScore(s) && (list.length < SHOW || s > list[SHOW - 1].s);

  /* ───────── 名字：規則與 leaderboard.js 相同（最多 12 字、去掉 HTML 與控制字元、擋不雅字詞） ───────── */
  function cleanName(s) { let out = ''; for (const c of String(s == null ? '' : s).replace(/[\u0000-\u001f<>&"'`]/g, '').trim()) { if (out.length + c.length > NAME_MAX) break; out += c; } return out.trim(); }
  function badName(v) { const t = String(v).normalize('NFKC').toLowerCase().replace(/[\s._\-~*+=#^%&/\\,，。．、·'"`()（）[\]{}<>《》「」『』:：;；?？\u200b]/g, ''); return /幹你|幹妳|靠北|靠杯|靠夭|操你|雞巴|雞掰|機掰|智障|白癡|白痴|腦殘|去死|死全家|婊|賤人|他媽|你媽|媽的|三小|北七|王八|廢物|畜生|做愛|強姦|陰莖|陰道|色情|屁眼|fuck|fuk|fck|shit|bitch|cunt|dick|pussy|asshole|bastard|nigg|retard|porn|penis|vagina|stfu|kys/i.test(t); }
  const NAME = 'jutor_lb_name';                                        /* 與黑白棋、西瓜棋、十字戲共用，填過一次就會帶入 */
  const myName = () => { try { return cleanName(localStorage.getItem(NAME)); } catch (_) { return ''; } };
  const keepName = (n) => { try { localStorage.setItem(NAME, n); } catch (_) { /* 存不下就只用這一次 */ } };

  /* ───────── 讀寫 ───────── */
  const url = (path, q) => `${S.DB}/${path}.json${q ? '?' + q : ''}`;
  async function call(u, opt) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), 8000);
    try { const r = await fetch(u, { cache: 'no-store', signal: c.signal, ...opt }); return { ok: r.ok, status: r.status, body: r.ok ? await r.json() : null }; } finally { clearTimeout(t); }
  }
  const fail = (r) => new Error(r.status === 401 || r.status === 403 ? 'permission' : 'network');
  function rank(data, k) {
    return Object.entries(data || {}).map(([id, v]) => ({ id, n: cleanName(v && v.n), s: v && v.s, t: +(v && v.t) || 0 }))
      .filter((x) => x.n && !badName(x.n) && isScore(x.s) && S.inSeason(x, k)).sort((a, b) => b.s - a.s || a.t - b.t || (a.id < b.id ? -1 : 1)).slice(0, SHOW);
  }
  const mem = {};
  /** 本季這個分榜的前十名；一分鐘內重看用同一份，force 重讀 */
  async function top(b, force) {
    if (!isBoard(b)) throw new Error('bad board');
    const k = S.cur().key, key = k + '/' + b, m = mem[key]; if (m && !force && Date.now() - m.at < 60e3) return m.list;
    let r = await call(url(S.path(ROOT, b, k), 'orderBy=%22s%22&limitToLast=50'));
    if (r.status === 400) r = await call(url(S.path(ROOT, b, k)));      /* 還沒設索引時整包讀 */
    if (!r.ok) throw fail(r);
    const list = rank(r.body, k); mem[key] = { at: Date.now(), list }; return list;
  }
  /** 紀錄代號由那一場固定：重送不會變成兩筆；寫入的回應掉了，就回頭看資料庫裡有沒有 */
  async function submit(b, rec, id) {
    const n = cleanName(rec.n); if (!isBoard(b) || !isScore(rec.s) || !n || badName(n)) throw new Error('bad record');
    const path = `${S.path(ROOT, b)}/${id}`; let r = null;
    try { r = await call(url(path), { method: 'PUT', body: JSON.stringify({ n, s: rec.s, t: { '.sv': 'timestamp' } }) }); } catch (_) { /* 下面再確認一次 */ }
    if (!r || !r.ok) { const back = await call(url(path)); if (!back.ok || !back.body) throw fail(r && !r.ok ? r : back); }
    return id;
  }
  const newId = () => Date.now().toString(36) + '-' + Array.from({ length: 10 }, () => Math.floor(Math.random() * 36).toString(36)).join('');
  const errText = (e) => (/permission/.test(String(e && e.message)) ? '排行榜還沒開通，不影響遊戲。' : '目前連不上排行榜，不影響遊戲。');

  const api = { ROOT, MAX, SHOW, NAME_MAX, LENS, LEN_NAMES, LV_NAMES, BOARDS, isBoard, boardOf, boardName, lenOf, levelOf, isScore, fits, cleanName, badName, myName, keepName, rank, top, submit, newId, errText };
  if (typeof module === 'object' && module.exports) module.exports = api; else root.JutorRiichiRank = api;
})(typeof window !== 'undefined' ? window : globalThis);
