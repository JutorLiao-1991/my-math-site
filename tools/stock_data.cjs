#!/usr/bin/env node
/* 鳩特模擬股市：每天收盤後由 GitHub 排程執行
   1. 從證交所抓每日收盤行情（開高低收量）、三大法人買賣超、本益比／殖利率、月營收、公司基本資料。
   2. 整理成小檔案放進 --out 資料夾（排程會推到 stock-data 分支，網頁從 raw.githubusercontent.com 讀）。
   3. 有 Firebase 金鑰（FIREBASE_SA 或 FIREBASE_DB_SECRET）時撮合學生的委託單並更新排行榜，分兩個階段：
      開盤結算（開盤後，用盤中報價的今天開盤價）與收盤結算（收盤後，用證交所正式日行情）。
   用法：node tools/stock_data.cjs --out data [--backfill 200] [--no-settle] */
'use strict';
const fs = require('fs');
const path = require('path');
const SC = require('../games/stock_core.js');

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const OUT = path.resolve(opt('--out') || 'data');
const BACKFILL = Math.max(0, Math.min(400, parseInt(opt('--backfill') || '0', 10) || 0));
const NO_SETTLE = args.includes('--no-settle');
const KEEP = 260, KEEP_DAYS = 60;
const GAP = process.env.STOCK_THROTTLE_MS ? +process.env.STOCK_THROTTLE_MS : 3500; /* 證交所每 5 秒最多 3 次，保守一點 */
const UA = { 'User-Agent': 'Mozilla/5.0 (jutor-stock-sim; educational)', Accept: 'application/json' };

const sleep = ms => new Promise(r => setTimeout(r, ms));
const log = (...a) => console.log(...a);
const num = s => { if (typeof s === 'number') return s; const t = String(s == null ? '' : s).replace(/,/g, '').trim(); if (!t || t === '--' || t === '-' || t === '---') return null; const v = Number(t); return Number.isFinite(v) ? v : null; };
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const writeJSON = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(o)); };
const ymd = date => date.replace(/-/g, '');

let lastReq = 0;
async function getJSON(url, tries) {
  tries = tries || 3;
  for (let i = 0; i < tries; i++) {
    const wait = GAP - (Date.now() - lastReq);
    if (wait > 0) await sleep(wait);
    lastReq = Date.now();
    try {
      const r = await fetch(url, { headers: UA });
      if (r.ok) return await r.json();
      log('  HTTP', r.status, url);
    } catch (e) { log('  連線失敗', e.message, url); }
    await sleep(GAP ? 5000 * (i + 1) : 0);
  }
  return null;
}

/* ---------- 證交所資料解析 ---------- */
function fieldIndex(fields, test) { return fields.findIndex(f => test(String(f))); }
function parseDaily(j) {
  if (!j || j.stat !== 'OK' || !Array.isArray(j.tables)) return null;
  const t = j.tables.find(x => x && Array.isArray(x.fields) && x.fields.includes('證券代號') && x.fields.includes('收盤價'));
  if (!t || !t.data || !t.data.length) return null;
  const F = t.fields, ix = n => F.indexOf(n);
  const iC = ix('證券代號'), iN = ix('證券名稱'), iV = ix('成交股數'), iA = ix('成交金額'), iO = ix('開盤價'), iH = ix('最高價'), iL = ix('最低價'), iK = ix('收盤價');
  const rows = {};
  for (const r of t.data) {
    const code = String(r[iC]).trim();
    if (!SC.tradable(code)) continue;
    rows[code] = { n: String(r[iN]).trim(), o: num(r[iO]), h: num(r[iH]), l: num(r[iL]), c: num(r[iK]), v: num(r[iV]) || 0, a: num(r[iA]) || 0 };
  }
  let idx = null;
  for (const x of j.tables) {
    if (!x || !Array.isArray(x.data)) continue;
    const row = x.data.find(r => String(r[0]).trim() === '發行量加權股價指數');
    if (row) { idx = num(row[1]); break; }
  }
  return { rows, idx };
}
function parseT86(j) {
  if (!j || j.stat !== 'OK' || !Array.isArray(j.fields) || !Array.isArray(j.data)) return null;
  const F = j.fields;
  const iC = F.indexOf('證券代號');
  const iF = fieldIndex(F, f => f.startsWith('外陸資買賣超股數'));
  const iFD = fieldIndex(F, f => f === '外資自營商買賣超股數');
  const iT = fieldIndex(F, f => f === '投信買賣超股數');
  const iD = fieldIndex(F, f => f === '自營商買賣超股數');
  if (iC < 0 || iF < 0 || iT < 0 || iD < 0) return null;
  const out = {};
  for (const r of j.data) {
    const code = String(r[iC]).trim();
    if (!SC.tradable(code)) continue;
    const lots = v => Math.round((num(v) || 0) / 1000);
    out[code] = [lots((num(r[iF]) || 0) + (iFD >= 0 ? num(r[iFD]) || 0 : 0)), lots(r[iT]), lots(r[iD])];
  }
  return out;
}
function parseValuation(j) {
  if (!j || j.stat !== 'OK' || !Array.isArray(j.fields)) return null;
  const F = j.fields, ix = n => F.indexOf(n);
  const iC = ix('證券代號'), iY = ix('殖利率(%)'), iYr = ix('股利年度'), iPE = ix('本益比'), iPB = ix('股價淨值比'), iQ = ix('財報年/季');
  const out = {};
  for (const r of j.data || []) out[String(r[iC]).trim()] = { pe: num(r[iPE]), pb: num(r[iPB]), dy: num(r[iY]), yr: num(r[iYr]), q: iQ >= 0 ? String(r[iQ]) : '' };
  return out;
}
const INDUSTRY = { '01': '水泥工業', '02': '食品工業', '03': '塑膠工業', '04': '紡織纖維', '05': '電機機械', '06': '電器電纜', '08': '玻璃陶瓷', '09': '造紙工業', '10': '鋼鐵工業', '11': '橡膠工業', '12': '汽車工業', '14': '建材營造', '15': '航運業', '16': '觀光餐旅', '17': '金融保險', '18': '貿易百貨', '19': '綜合', '20': '其他', '21': '化學工業', '22': '生技醫療業', '23': '油電燃氣業', '24': '半導體業', '25': '電腦及週邊設備業', '26': '光電業', '27': '通信網路業', '28': '電子零組件業', '29': '電子通路業', '30': '資訊服務業', '31': '其他電子業', '32': '文化創意業', '33': '農業科技業', '35': '綠能環保', '36': '數位雲端', '37': '運動休閒', '38': '居家生活' };
function parseRevenue(arr) {
  const out = {};
  for (const r of Array.isArray(arr) ? arr : []) {
    const code = String(r['公司代號'] || '').trim();
    if (!code) continue;
    out[code] = { ym: String(r['資料年月'] || ''), ind: String(r['產業別'] || ''), cur: num(r['營業收入-當月營收']), prev: num(r['營業收入-上月營收']), ly: num(r['營業收入-去年當月營收']), mom: num(r['營業收入-上月比較增減(%)']), yoy: num(r['營業收入-去年同月增減(%)']), cum: num(r['累計營業收入-當月累計營收']), cumYoy: num(r['累計營業收入-前期比較增減(%)']), note: String(r['備註'] || '').trim() };
  }
  return out;
}
function parseProfile(arr) {
  const out = {};
  for (const r of Array.isArray(arr) ? arr : []) {
    const code = String(r['公司代號'] || '').trim();
    if (!code) continue;
    out[code] = { full: String(r['公司名稱'] || '').trim(), ind: INDUSTRY[String(r['產業別'] || '').trim()] || '', chair: String(r['董事長'] || '').trim(), est: String(r['成立日期'] || ''), list: String(r['上市日期'] || ''), cap: num(r['實收資本額']), shares: num(r['已發行普通股數或TDR原股發行股數']), web: String(r['網址'] || '').trim() };
  }
  return out;
}

/* ---------- 每支股票的歷史檔 ---------- */
const S = {};
function stockFile(code) {
  if (!S[code]) S[code] = readJSON(path.join(OUT, 's', code + '.json'), null) || { c: code, n: '', d: [], o: [], h: [], l: [], k: [], v: [], fi: [], it: [], dl: [] };
  return S[code];
}
function putDay(code, date, row, inst) {
  const s = stockFile(code);
  if (row.n) s.n = row.n;
  let i = s.d.indexOf(date);
  if (i < 0) {
    i = s.d.findIndex(x => x > date);
    if (i < 0) i = s.d.length;
    for (const k of ['d', 'o', 'h', 'l', 'k', 'v', 'fi', 'it', 'dl']) s[k].splice(i, 0, null);
  }
  s.d[i] = date; s.o[i] = row.o; s.h[i] = row.h; s.l[i] = row.l; s.k[i] = row.c; s.v[i] = Math.round((row.v || 0) / 1000);
  if (inst) { s.fi[i] = inst[0]; s.it[i] = inst[1]; s.dl[i] = inst[2]; }
  if (s.d.length > KEEP) for (const k of ['d', 'o', 'h', 'l', 'k', 'v', 'fi', 'it', 'dl']) s[k].splice(0, s.d.length - KEEP);
}

const { firebaseAuth, fb, acquireLock, releaseLock } = require('./stock_fb.cjs');

/* 帳號加入時的大盤基準：加入當下「最近一次已收盤」的加權指數 */
function baseIndex(t0, dates, closes) {
  const p = SC.tp(+t0 || 0);
  let v = null;
  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    if (d < p.date || (d === p.date && p.min >= SC.CLOSE)) v = closes[i];
    else break;
  }
  return v == null ? closes[0] : v;
}

/* ---------- 盤中報價（證交所基本市況報導網站）：只用來拿「今天的開盤價」 ---------- */
async function misOpen(codes, date) {
  const out = { ok: false, px: {}, idx: null };
  const list = ['t00'].concat(codes);
  for (let i = 0; i < list.length; i += 50) {
    const ex = list.slice(i, i + 50).map(c => `tse_${c}.tw`).join('|');
    const j = await getJSON(`https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=${ex}&json=1&delay=0&_=${Date.now()}`, 2);
    if (!j || !Array.isArray(j.msgArray)) return out;
    for (const r of j.msgArray) {
      if (!r || String(r.d) !== ymd(date)) continue;        /* 日期不是今天：休市或還沒開盤 */
      const o = num(r.o);
      if (!(o > 0)) continue;                                /* 還沒有第一筆成交 */
      if (r.c === 't00') out.idx = o; else if (r.c) out.px[String(r.c)] = o;
    }
  }
  out.ok = true;
  return out;
}

/* 結算分兩個階段，狀態存在 Firebase stk/meta：
   open    = 已經做過「開盤結算」的交易日（用開盤價撮合 09:00 前和更早下的單）
   settled = 已經做過「收盤結算」的交易日（用證交所正式日行情：剩下的開盤單＋盤中的單用收盤價）
   每張單成交後狀態變成 f，加上同一個 PATCH 一起寫入階段紀錄，所以同一階段重跑不會重複成交或重複扣款。 */
function openBlocked(meta, m, now) {
  const D = now.date, w = SC.wdOf(D);
  if (w === 0 || w === 6) return '今天是週末';
  if (now.min < SC.OPEN + 3) return '還沒開盤';
  if (!m.settled) return '還沒有任何收盤結算紀錄';
  if (m.settled >= D) return '今天已經收盤結算過了';
  if (m.open === D) return '今天的開盤結算已經做過了';
  if (meta.noTrade.includes(D)) return '今天休市';
  if (meta.last !== m.settled) return `前面的交易日（${meta.last}）還沒收盤結算`;
  for (let t = new Date(m.settled + 'T12:00:00Z').getTime() + 864e5; ; t += 864e5) {
    const d = new Date(t).toISOString().slice(0, 10);
    if (d >= D) break;
    const wd = SC.wdOf(d);
    if (wd !== 0 && wd !== 6 && !meta.noTrade.includes(d)) return `${d} 的收盤資料還沒進來，不能先做今天的開盤結算`;
  }
  return '';
}

async function settleAll(meta, index, days, lastClose, now) {
  if (NO_SETTLE) return log('略過結算（--no-settle）');
  const auth = await firebaseAuth();
  if (!auth) return log('沒有 Firebase 金鑰，這次只更新股價資料，不撮合委託單。');
  /* 同時被觸發好幾次（GitHub 排程、外部觸發、手動）時，只讓拿到鎖的那一次結算，其他的直接結束 */
  const lockId = `${process.env.GITHUB_RUN_ID || 'local'}-${process.pid}-${Date.now()}`;
  const lk = await acquireLock(auth, lockId);
  if (!lk.ok) return log(`另一個結算正在進行（${lk.holder && lk.holder.id}），這次不結算，交給它處理。`);
  try { await settleLocked(meta, index, days, lastClose, now, auth); }
  finally { await releaseLock(auth, lockId).catch(e => log('釋放結算鎖失敗（15 分鐘後自動失效）：' + e.message)); }
}

async function settleLocked(meta, index, days, lastClose, now, auth) {
  const users = (await fb('GET', 'u', auth)) || {};
  const m = (await fb('GET', 'meta', auth)) || {};
  const idxAt = d => { const i = index.d.indexOf(d); return i >= 0 ? index.c[i] : null; };
  const accts = {};
  for (const [uid, u0] of Object.entries(users)) {
    if (!u0 || typeof u0 !== 'object' || typeof u0.n !== 'string') continue;
    accts[uid] = { u0, hist: Object.assign({}, u0.hist || {}), u: { cash: +u0.cash || 0, hold: u0.hold || {}, ord: u0.ord || {}, gifts: u0.gifts || null } };
  }
  /* u/{uid}/hist 存的是「總資產 − 已領贈禮」。贈禮剛上線時的舊版會把贈禮算進去：收盤紀錄沒有 net 標記、
     而且在那次收盤前就領了的，這裡扣回來一次並補上標記（每個交易日只會校正一次）。 */
  const fix = {};
  for (const [d, l] of Object.entries(m.log || {})) {
    if (!l || !l.c || l.c.net) continue;
    for (const [uid, a] of Object.entries(accts)) {
      const g = SC.giftOf(a.u);
      if (g && +g.claimedAt < +l.c.at && a.hist[d] != null) fix[`u/${uid}/hist/${d}`] = a.hist[d] = +a.hist[d] - SC.giftAmt(a.u);
    }
    if (Object.keys(fix).length) fix[`meta/log/${d}/c/net`] = true;
  }
  if (Object.keys(fix).length) { await fb('PATCH', '', auth, fix); log(`每日歷史校正：扣掉誤算的贈禮，共 ${Object.keys(fix).filter(k => k.startsWith('u/')).length} 筆。`); }
  /* 今日損益金額 dv = 這次估值 − 前一個交易日收盤後的資產（沒有就用開戶時的 100 萬），兩邊都不含贈禮 */
  const prevValue = (a, d) => { const ks = Object.keys(a.hist).filter(x => x < d).sort(); return ks.length ? +a.hist[ks[ks.length - 1]] : SC.START; };
  const sumOf = (a, px, idx, d, k) => {
    const v = SC.value(a.u, px), net = SC.netValue(a.u, px), b0 = baseIndex(a.u0.t0, index.d, index.c);
    return { v, r: SC.returnOf(net, a.u), dv: Math.round(net - prevValue(a, d)), b: b0 && idx ? idx / b0 - 1 : 0, d, k, nf: Object.values(a.u.ord).filter(o => o && o.st === 'f').length };
  };
  /* 依這次的估值價格重算每個人的資產並寫排行榜 */
  const boardUp = (up, px, idx, d, k) => {
    const board = [];
    for (const [uid, a] of Object.entries(accts)) {
      const sum = sumOf(a, px, idx, d, k);
      up[`u/${uid}/sum`] = sum;
      if (!a.u0.hide) board.push(Object.assign({ n: a.u0.n, t0: +a.u0.t0 || 0 }, sum));
    }
    board.sort((a, b) => b.r - a.r || a.t0 - b.t0);
    up.board = { d, k, at: Date.now(), idx, list: board.slice(0, 300) };
  };
  /* 現金寫「增減多少」而不是算好的餘額：讀帳戶到寫回之間，學生可能剛好領了登入贈禮，寫絕對值會把那筆錢蓋掉 */
  const apply = (up, uid, a, r) => {
    const diff = r.acct.cash - a.u.cash;
    a.u = r.acct;
    for (const id of r.changed) up[`u/${uid}/ord/${id}`] = a.u.ord[id];
    if (r.changed.length) { if (diff) up[`u/${uid}/cash`] = { '.sv': { increment: diff } }; up[`u/${uid}/hold`] = a.u.hold; }
    return r.changed;
  };
  /* 每個階段的成交統計（寫進 log 和 stk/meta/log，方便事後核對） */
  const tally = () => ({ f: 0, r: 0, ko: 0, acc: new Set(), add(uid, a, ids) {
    for (const id of ids) { const o = a.u.ord[id]; if (o.st === 'f') { this.f++; if (o.k === 'o') this.ko++; } else this.r++; this.acc.add(uid); }
  } });

  /* ① 補結算：證交所正式日行情進來的交易日（可能一次補好幾天，依日期先後）。
     每個交易日都分兩步寫入：先「開盤階段」（還沒做過才做，用正式開盤價）→ 排行榜用開盤價估值；
     再「收盤階段」（剩下的開盤單＋盤中的單）→ 排行榜用收盤價估值。 */
  const todo = meta.dates.filter(d => (m.settled ? d > m.settled : d === meta.last) && days[d]);
  log(`補結算：${Object.keys(accts).length} 個帳號，交易日 ${todo.join('、') || '（沒有新的）'}`);
  let did = false;
  for (const d of todo) {
    const prev = meta.dates.filter(x => x < d).pop();
    if (!(m.open >= d)) {
      const up = {}, st = tally();
      for (const [uid, a] of Object.entries(accts)) st.add(uid, a, apply(up, uid, a, SC.settle(a.u, d, days[d], { only: 'o', wait: true })));
      const val = Object.assign({}, prev ? lastClose.at(prev) : {});
      for (const [c, r] of Object.entries(days[d])) if (r[0] > 0) val[c] = r[0];
      const live = d === now.date ? await misOpen([], d) : null;
      boardUp(up, val, (live && live.idx) || (prev ? idxAt(prev) : null), d, 'o');
      up['meta/open'] = d;
      up[`meta/log/${d}/o`] = { at: Date.now(), src: 'official', f: st.f, r: st.r, acc: st.acc.size };
      up['meta/at'] = Date.now();
      await fb('PATCH', '', auth, up);
      m.open = d; did = true;
      log(`${d} 開盤階段（正式開盤價）：成交 ${st.f} 筆、退回 ${st.r} 筆、${st.acc.size} 個帳號；排行榜已用開盤價更新。`);
    }
    const up = {}, st = tally();
    for (const [uid, a] of Object.entries(accts)) {
      st.add(uid, a, apply(up, uid, a, SC.settle(a.u, d, days[d])));
      up[`u/${uid}/hist/${d}`] = SC.netValue(a.u, Object.assign({}, lastClose.at(d)));
    }
    boardUp(up, lastClose.at(d), idxAt(d), d, 'c');
    for (const a of Object.values(accts)) a.hist[d] = SC.netValue(a.u, Object.assign({}, lastClose.at(d)));
    up['meta/settled'] = d;
    up[`meta/log/${d}/c`] = { at: Date.now(), f: st.f, r: st.r, acc: st.acc.size, ko: st.ko, net: true };
    up['meta/at'] = Date.now();
    await fb('PATCH', '', auth, up);
    m.settled = d; did = true;
    log(`${d} 收盤階段：成交 ${st.f} 筆（其中開盤價 ${st.ko} 筆、收盤價 ${st.f - st.ko} 筆）、退回 ${st.r} 筆、${st.acc.size} 個帳號；排行榜已用收盤價更新。`);
  }

  /* ② 開盤結算：今天開盤後，用今天的開盤價撮合「開盤價成交」的單 */
  const why = openBlocked(meta, m, now);
  if (why) log('開盤結算：略過（' + why + '）');
  else {
    const D = now.date, need = new Set(), held = new Set();
    for (const a of Object.values(accts)) {
      for (const o of Object.values(a.u.ord)) if (o && o.st === 'p' && SC.whenFill(+o.t, D) === 'o') need.add(o.c);
      for (const c of Object.keys(a.u.hold || {})) held.add(c);
    }
    const mis = await misOpen([...new Set([...need, ...held])], D);
    const missing = [...need].filter(c => !(mis.px[c] > 0));
    if (!mis.ok) log('開盤結算：盤中報價連不上，下次排程再試（收盤結算時也會用正式開盤價補上）');
    else if (!mis.idx) log('開盤結算：今天還沒有開盤資料（可能休市），下次排程再試');
    else if (missing.length && now.min < SC.OPEN + 40) log(`開盤結算：${missing.join('、')} 還沒有開盤價，09:40 前先等下一次排程`);
    else {
      const up = {}, pxO = {};
      for (const [c, o] of Object.entries(mis.px)) pxO[c] = [o, 0];
      const st = tally();
      for (const [uid, a] of Object.entries(accts)) st.add(uid, a, apply(up, uid, a, SC.settle(a.u, D, pxO, { only: 'o', wait: true })));
      const n = st.f + st.r;
      up[`meta/log/${D}/o`] = { at: Date.now(), src: 'mis', f: st.f, r: st.r, acc: st.acc.size };
      const val = Object.assign({}, lastClose.at(meta.last), mis.px);
      boardUp(up, val, mis.idx, D, 'o');
      up['meta/open'] = D;
      up['meta/at'] = Date.now();
      await fb('PATCH', '', auth, up);
      writeJSON(path.join(OUT, 'open.json'), { d: D, at: Date.now(), idx: mis.idx, px: mis.px });
      did = true;
      log(`${D} 開盤階段（盤中報價開盤價）：成交 ${st.f} 筆、退回 ${st.r} 筆、${st.acc.size} 個帳號（共 ${n} 筆）；排行榜已用開盤價更新。${missing.length ? `還沒開盤價的 ${missing.join('、')} 留到收盤結算用正式開盤價成交。` : ''}`);
    }
  }

  /* ③ 兩個階段都沒事：只刷新排行榜（讓新開戶的人出現）；今天做過開盤結算就不動，避免把開盤估值蓋回昨天收盤 */
  if (!did && m.settled && !(m.open > m.settled)) {
    const up = {};
    boardUp(up, lastClose.at(m.settled), idxAt(m.settled), m.settled, 'c');
    await fb('PATCH', '', auth, up);
    log(`排行榜已刷新（${m.settled} 收盤價）。`);
  }
}

/* ---------- 主程式 ---------- */
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const meta = readJSON(path.join(OUT, 'meta.json'), null) || { dates: [], noTrade: [] };
  meta.noTrade = meta.noTrade || [];
  const index = readJSON(path.join(OUT, 'index.json'), null) || { d: [], c: [] };
  const now = SC.tp(Date.now());

  /* 要抓哪幾天：最近 7 天（或回補天數）裡還沒有的平日 */
  const span = Math.max(7, BACKFILL), want = [];
  for (let i = span; i >= 0; i--) {
    const d = SC.tp(Date.now() - i * 864e5).date, w = SC.wdOf(d);
    if (w === 0 || w === 6) continue;
    if (meta.dates.includes(d) || meta.noTrade.includes(d)) continue;
    if (d === now.date && now.min < 13 * 60 + 45) continue;
    want.push(d);
  }
  log('要抓的日子：', want.join('、') || '（沒有）');

  let added = 0;
  const failed = [];
  for (const d of want) {
    const rawDaily = await getJSON(`https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=${ymd(d)}&type=ALLBUT0999&response=json`);
    if (rawDaily === null) { log(d, '證交所連不上，下次排程再試（不當成休市）'); failed.push(d); continue; }
    const daily = parseDaily(rawDaily);
    if (!daily) {
      if (d < now.date) { meta.noTrade.push(d); log(d, '沒有交易（休市）'); } else log(d, '今天的收盤資料還沒出來');
      continue;
    }
    const inst = parseT86(await getJSON(`https://www.twse.com.tw/rwd/zh/fund/T86?date=${ymd(d)}&selectType=ALLBUT0999&response=json`)) || {};
    for (const [code, row] of Object.entries(daily.rows)) putDay(code, d, row, inst[code]);
    const px = {};
    for (const [code, row] of Object.entries(daily.rows)) if (row.o > 0 && row.c > 0) px[code] = [row.o, row.c];
    writeJSON(path.join(OUT, 'days', d + '.json'), { d, px });
    if (daily.idx) {
      let i = index.d.indexOf(d);
      if (i < 0) { i = index.d.findIndex(x => x > d); if (i < 0) i = index.d.length; index.d.splice(i, 0, d); index.c.splice(i, 0, daily.idx); } else index.c[i] = daily.idx;
    }
    if (!meta.dates.includes(d)) meta.dates.push(d);
    added++;
    log(d, `收盤行情 ${Object.keys(daily.rows).length} 檔、法人 ${Object.keys(inst).length} 檔`);
  }
  /* 三大法人常在收盤後 1～3 小時才公布：最近 3 個交易日如果還缺，就再抓一次（用台積電判斷有沒有） */
  for (const d of meta.dates.slice(-3)) {
    const probe = stockFile('2330'), i = probe.d.indexOf(d);
    if (i < 0 || probe.fi[i] != null) continue;
    const inst = parseT86(await getJSON(`https://www.twse.com.tw/rwd/zh/fund/T86?date=${ymd(d)}&selectType=ALLBUT0999&response=json`));
    if (!inst || !Object.keys(inst).length) { log(d, '三大法人還沒公布'); continue; }
    for (const [code, v] of Object.entries(inst)) {
      const sf = S[code] || (fs.existsSync(path.join(OUT, 's', code + '.json')) ? stockFile(code) : null);
      const j = sf ? sf.d.indexOf(d) : -1;
      if (j >= 0) { sf.fi[j] = v[0]; sf.it[j] = v[1]; sf.dl[j] = v[2]; }
    }
    added++;
    log(d, `補上三大法人 ${Object.keys(inst).length} 檔`);
  }
  meta.dates.sort();
  if (meta.dates.length > KEEP) meta.dates = meta.dates.slice(-KEEP);
  meta.noTrade = meta.noTrade.filter(d => d >= SC.tp(Date.now() - 400 * 864e5).date).sort();
  if (index.d.length > KEEP) { index.c = index.c.slice(-KEEP); index.d = index.d.slice(-KEEP); }
  meta.last = meta.dates[meta.dates.length - 1] || null;
  if (!meta.last) { writeJSON(path.join(OUT, 'meta.json'), meta); return log('還沒有任何交易日資料。'); }

  /* 讀進所有既有股票檔，補上基本面 */
  for (const f of fs.existsSync(path.join(OUT, 's')) ? fs.readdirSync(path.join(OUT, 's')) : []) if (f.endsWith('.json')) stockFile(f.slice(0, -5));
  if (added || !meta.fundAt || meta.fundAt < meta.last) {
    const val = parseValuation(await getJSON(`https://www.twse.com.tw/rwd/zh/afterTrading/BWIBBU_d?date=${ymd(meta.last)}&selectType=ALL&response=json`));
    const rev = parseRevenue(await getJSON('https://openapi.twse.com.tw/v1/opendata/t187ap05_L'));
    const pro = parseProfile(await getJSON('https://openapi.twse.com.tw/v1/opendata/t187ap03_L'));
    for (const [code, s] of Object.entries(S)) {
      if (val && val[code]) s.f = val[code];
      if (rev[code]) s.r = rev[code];
      if (pro[code]) s.i = pro[code];
    }
    if (val) meta.fundAt = meta.last;
    log(`本益比 ${val ? Object.keys(val).length : 0} 檔、月營收 ${Object.keys(rev).length} 家、公司資料 ${Object.keys(pro).length} 家`);
  }

  /* 今日行情總表（搜尋、持股市值、預留款都用它） */
  const quotes = {};
  for (const [code, s] of Object.entries(S)) {
    const n = s.d.length;
    if (!n || s.d[n - 1] < SC.tp(Date.now() - 30 * 864e5).date) continue;
    let last = n - 1;
    while (last >= 0 && !(s.k[last] > 0)) last--;
    if (last < 0) continue;
    let prev = last - 1;
    while (prev >= 0 && !(s.k[prev] > 0)) prev--;
    const today = s.d[n - 1] === meta.last, amt = today ? Math.round((s.k[n - 1] || 0) * (s.v[n - 1] || 0) * 1000) : 0;
    const ind = (s.r && s.r.ind) || (s.i && s.i.ind) || (SC.kind(code) === 'stock' ? '' : 'ETF');
    quotes[code] = [s.n, today ? s.o[n - 1] : null, today ? s.h[n - 1] : null, today ? s.l[n - 1] : null, s.k[last], prev >= 0 ? s.k[prev] : null, today ? s.v[n - 1] : 0, amt, ind, s.d[last]];
  }
  writeJSON(path.join(OUT, 'quotes.json'), { d: meta.last, f: ['名稱', '開盤', '最高', '最低', '收盤', '前一日收盤', '成交量(張)', '成交值', '產業', '收盤日'], s: quotes });
  for (const [code, s] of Object.entries(S)) writeJSON(path.join(OUT, 's', code + '.json'), s);
  writeJSON(path.join(OUT, 'index.json'), index);

  /* 只留最近 60 個交易日的撮合價 */
  const daysDir = path.join(OUT, 'days'), keepDays = new Set(meta.dates.slice(-KEEP_DAYS));
  const days = {};
  for (const f of fs.existsSync(daysDir) ? fs.readdirSync(daysDir) : []) {
    const d = f.replace('.json', '');
    if (!keepDays.has(d)) { fs.unlinkSync(path.join(daysDir, f)); continue; }
    days[d] = readJSON(path.join(daysDir, f), {}).px || {};
  }
  meta.updated = new Date().toISOString();
  meta.days = [...keepDays].filter(d => days[d]).sort();
  writeJSON(path.join(OUT, 'meta.json'), meta);
  log(`資料寫好了：${Object.keys(quotes).length} 檔，最新交易日 ${meta.last}`);

  /* 每個交易日的收盤價（停牌就沿用最近一次收盤） */
  const lastClose = {
    cache: {},
    at(d) {
      if (this.cache[d]) return this.cache[d];
      const out = {};
      for (const [code, s] of Object.entries(S)) {
        let i = s.d.length - 1;
        while (i >= 0 && (s.d[i] > d || !(s.k[i] > 0))) i--;
        if (i >= 0) out[code] = s.k[i];
      }
      return (this.cache[d] = out);
    }
  };
  try { await settleAll(meta, index, days, lastClose, now); } catch (e) { console.error('::error::結算失敗：' + e.message); process.exitCode = 1; }

  /* 落後檢查：最新的平日（今天要等 17:00 之後）還沒有行情就報警。前幾天落後會讓這次執行失敗，GitHub 會寄信給 repo 擁有者。 */
  for (let i = 0; i < 8; i++) {
    const d = SC.tp(Date.now() - i * 864e5).date, w = SC.wdOf(d);
    if (w === 0 || w === 6 || meta.noTrade.includes(d)) continue;
    if (d === now.date && now.min < 17 * 60) continue;
    if (d > meta.last) {
      const msg = `模擬股市行情落後：最新只有 ${meta.last}，應該要有 ${d}。${failed.length ? '證交所連線失敗：' + failed.join('、') : ''}`;
      if (d < now.date) { console.error('::error::' + msg); process.exitCode = 1; } else console.log('::warning::' + msg + '（若今天休市可忽略）');
    }
    break;
  }
})().catch(e => { console.error(e); process.exit(1); });
