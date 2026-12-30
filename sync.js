/* 鳩特老師的隱藏功能：跨裝置同步進度（只給鳩特老師自己用）
   - 開啟方式：在 logo／標題上快速連點六下，跳出同步面板。
   - 第一台裝置按「產生同步碼」，其他裝置（含每個加到主畫面的 App）輸入同一組同步碼。
   - 進度存在 Firebase element-uno 的 sync/同步碼/ 底下；同步碼只存在自己的裝置，不寫進程式。
   - 合併一律取「進度最大值」：完成過的課與題目取聯集、戰績取較大的次數、最佳成績取較好的那個、
     戰鬥紀錄取聯集，名字這類設定以最後修改的那台為準。兩邊都不會被歸零。
   - 不同步：教室 iPad 註冊、音量／2D3D／鏡頭等各裝置自己的偏好、進行中的棋局存檔、小白板筆跡。 */
(function () {
  'use strict';
  if (window.JutorSync) return;
  const DB = 'https://element-uno-default-rtdb.firebaseio.com/sync/';
  const CFG = 'jutor-sync-v1', SHADOW = 'jutor-sync-shadow-v1';
  const TAP_SEL = '.logo,.logo-area,.title,.title-seal,.brand,.mhead,.menuTop,h1,h2,#rinfo,.jutor-sync-tap';

  /* ---------- 要同步的資料與合併方式 ---------- */
  const RULES = [
    [/^jutor-battle-log-v1$/, 'log'],
    [/^(xq|cs)_local_rank$/, 'rank'],
    [/^sdk_best$/, 'min'],
    [/^ms_rec$/, 'msrec'],
    [/^(xq|cs|sg)_record$|^jutor-gomoku-stats-v1$|^rec_sg_\d+$|^rec_hf$/, 'max'],
    [/^xq_progress_.+$|^cs_progress$|^sg_les$|^sg_tsu3$|^sdk_lessons$|^sdk_tactics$|^sdk_daily_done$|^cc_prog$|^jutor-gomoku-lessons-v1$|^jutor-gomoku-puz-v1$/, 'max'],
    [/^ms_les$|^zk\d+_(best|step)$/, 'num'],
    [/^jc_seen_[a-z]+$/, 'strmax'],
    [/^(xq|cs|sg|sdk|ms)_name$|^hf_name$|^hf_pname$|^jutor-gomoku-name-v1$|^zk_last$|^cc_last$/, 'latest']
  ];
  const typeOf = k => { for (const [re, t] of RULES) if (re.test(k)) return t; return null; };
  const J = s => { try { return JSON.parse(s); } catch (e) { return undefined; } };
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  /* 深層取最大值：數字取大、真假取或、陣列取聯集、物件逐欄合併 */
  function dmax(a, b, min) {
    if (a === undefined || a === null) return b;
    if (b === undefined || b === null) return a;
    if (typeof a === 'number' && typeof b === 'number') return min ? Math.min(a, b) : Math.max(a, b);
    if ((a === true || a === 1) && (b === true || b === 1)) return a;
    if (typeof a === 'boolean' || typeof b === 'boolean') return a || b;
    if (Array.isArray(a) && Array.isArray(b)) { const seen = new Set(a.map(x => JSON.stringify(x))), out = a.slice(); b.forEach(x => { const s = JSON.stringify(x); if (!seen.has(s)) { seen.add(s); out.push(x); } }); return out.every(x => typeof x === 'number') ? out.sort((x, y) => x - y) : out; }
    if (isObj(a) && isObj(b)) { const o = { ...a }; for (const k of Object.keys(b)) o[k] = dmax(a[k], b[k], min); return o; }
    return a;
  }
  function merge(type, l, r, shadow) {
    if (l === r || r === undefined || r === null) return l;
    if (l === undefined || l === null) return r;
    switch (type) {
      case 'max': case 'min': { const a = J(l), b = J(r); if (a === undefined || b === undefined) return l; return JSON.stringify(dmax(a, b, type === 'min')); }
      case 'num': { const a = +J(l), b = +J(r); return (isFinite(b) && b > a) ? r : l; }
      case 'strmax': return r > l ? r : l;
      case 'latest': return l !== shadow ? l : r; /* 這台改過就用這台的，否則用雲端的 */
      case 'log': {
        const a = J(l) || {}, b = J(r) || {}, seen = new Set(), all = [];
        [].concat(a.e || [], b.e || []).forEach(x => { const s = JSON.stringify(x); if (!seen.has(s)) { seen.add(s); all.push(x); } });
        all.sort((x, y) => (x.t || 0) - (y.t || 0));
        return JSON.stringify({ v: 1, e: all.slice(-6000) });
      }
      case 'rank': {
        const a = J(l) || {}, b = J(r) || {}, o = {};
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
          const seen = new Set(), list = [];
          [].concat(a[k] || [], b[k] || []).forEach(x => { const s = [x.date, x.moves, x.sec].join(); if (!seen.has(s)) { seen.add(s); list.push(x); } });
          o[k] = list.sort((x, y) => x.moves - y.moves || x.sec - y.sec).slice(0, 10);
        }
        return JSON.stringify(o);
      }
      case 'msrec': {
        const a = J(l) || {}, b = J(r) || {}, o = {};
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
          const x = a[k] || {}, y = b[k] || {}, bs = [x.best, y.best].filter(v => typeof v === 'number');
          o[k] = { p: Math.max(x.p || 0, y.p || 0), w: Math.max(x.w || 0, y.w || 0), best: bs.length ? Math.min(...bs) : null };
        }
        return JSON.stringify(o);
      }
    }
    return l;
  }

  /* ---------- 設定與雲端 ---------- */
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* 沒有就算了 */ } }
  };
  const cfg = () => J(LS.get(CFG) || 'null');
  const setCfg = v => v ? LS.set(CFG, JSON.stringify(v)) : LS.del(CFG);
  const clean = c => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const okCode = c => /^[A-Z0-9]{24,40}$/.test(c);
  const pretty = c => c.replace(/(.{4})(?=.)/g, '$1-');
  const enc = k => encodeURIComponent(k).replace(/\./g, '%2E');
  const dec = k => decodeURIComponent(k);
  function newCode() {
    const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', r = new Uint32Array(28);
    (window.crypto || window.msCrypto).getRandomValues(r);
    return 'JT' + Array.from(r, x => A[x % A.length]).join('');
  }
  function localKeys() { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (typeOf(k)) out.push(k); } } catch (e) { /* 讀不到 */ } return out; }
  function dirty() { const sh = J(LS.get(SHADOW) || '{}') || {}; return localKeys().some(k => LS.get(k) !== sh[k]); }

  let busy = null;
  async function sync(why) {
    const c = cfg(); if (!c || !okCode(c.code)) return { off: true };
    if (busy) return busy;
    busy = (async () => {
      const url = DB + c.code + '/d.json';
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error(res.status === 401 || res.status === 403 ? '雲端拒絕存取（Firebase 規則還沒加 sync？）' : '連線失敗');
      const remoteRaw = await res.json() || {}, remote = {};
      for (const k of Object.keys(remoteRaw)) remote[dec(k)] = remoteRaw[k];
      const sh = J(LS.get(SHADOW) || '{}') || {}, keys = new Set([...localKeys(), ...Object.keys(remote).filter(typeOf)]);
      const up = {}, changedLocal = []; const nextShadow = {};
      for (const k of keys) {
        const l = LS.get(k), r = typeof remote[k] === 'string' ? remote[k] : undefined;
        const m = merge(typeOf(k), l === null ? undefined : l, r, sh[k]);
        if (m === undefined || m === null) continue;
        if (m !== l) { LS.set(k, m); changedLocal.push(k); }
        if (m !== r) up[enc(k)] = m;
        nextShadow[k] = m;
      }
      if (Object.keys(up).length) {
        const p = await fetch(url, { method: 'PATCH', body: JSON.stringify(up), headers: { 'Content-Type': 'application/json' } });
        if (!p.ok) throw new Error('上傳失敗');
      }
      LS.set(SHADOW, JSON.stringify(nextShadow));
      setCfg({ ...c, last: Date.now() });
      return { down: changedLocal.length, up: Object.keys(up).length, why };
    })();
    try { return await busy; } finally { busy = null; }
  }
  async function auto(why) {
    try {
      const r = await sync(why);
      if (r && r.down && why !== 'hide') toast(`☁ 已從其他裝置同步 ${r.down} 項進度`, true);
    } catch (e) { /* 自動同步失敗就等下次 */ }
  }

  /* ---------- 面板 ---------- */
  let host = null, toastEl = null;
  const CSS = `:host{all:initial}
.w{position:fixed;inset:0;z-index:2147483646;background:#0009;display:flex;align-items:center;justify-content:center;padding:14px;font-family:-apple-system,"PingFang TC","Noto Sans TC",sans-serif}
.b{width:min(420px,100%);background:#1d1a16;color:#f4ead6;border:1px solid #c9a24a;border-radius:16px;padding:18px 16px 14px;box-shadow:0 20px 60px #000b}
h2{margin:0 0 4px;font-size:18px;color:#f3cf72}
p{margin:6px 0;font-size:13px;line-height:1.6;opacity:.85}
.code{font:600 16px/1.4 ui-monospace,Menlo,monospace;letter-spacing:.04em;background:#0006;border:1px dashed #c9a24a;border-radius:10px;padding:10px;margin:8px 0;word-break:break-all;text-align:center;user-select:all;-webkit-user-select:all}
input{width:100%;box-sizing:border-box;font:600 15px ui-monospace,Menlo,monospace;padding:10px;border-radius:10px;border:1px solid #c9a24a;background:#0006;color:#fff;margin:6px 0}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
button{flex:1 1 auto;font:inherit;font-size:14px;padding:9px 12px;border-radius:10px;border:1px solid #c9a24a;background:transparent;color:#f4ead6;cursor:pointer}
button.pri{background:#c9a24a;color:#1d1a16;font-weight:700}
button.warn{border-color:#c0574a;color:#f3a497}
.msg{min-height:1.4em;font-size:13px;color:#f3cf72;margin-top:8px}
.t{position:fixed;left:50%;bottom:max(18px,env(safe-area-inset-bottom));transform:translateX(-50%);z-index:2147483646;background:#1d1a16ee;color:#f4ead6;border:1px solid #c9a24a;border-radius:999px;padding:8px 14px;font:14px -apple-system,"PingFang TC",sans-serif;display:flex;gap:10px;align-items:center;box-shadow:0 8px 24px #0008}
.t button{flex:none;padding:4px 10px;font-size:13px}`;
  function root() {
    if (host && host.isConnected) return host.shadowRoot;
    host = document.createElement('div'); host.id = 'jutor-sync-host';
    const sh = host.attachShadow({ mode: 'open' }); const st = document.createElement('style'); st.textContent = CSS; sh.appendChild(st);
    ['pointerdown', 'click', 'keydown', 'touchstart'].forEach(ev => host.addEventListener(ev, e => e.stopPropagation()));
    document.body.appendChild(host); return sh;
  }
  function toast(text, reload) {
    const sh = root(); if (toastEl) toastEl.remove();
    toastEl = document.createElement('div'); toastEl.className = 't';
    toastEl.innerHTML = `<span></span>${reload ? '<button type="button">重新整理</button>' : ''}`;
    toastEl.querySelector('span').textContent = text;
    if (reload) toastEl.querySelector('button').onclick = () => location.reload();
    sh.appendChild(toastEl); const me = toastEl; setTimeout(() => me.remove(), reload ? 9000 : 3000);
  }
  function panel() {
    const sh = root(); sh.querySelectorAll('.w').forEach(e => e.remove());
    const w = document.createElement('div'); w.className = 'w'; sh.appendChild(w);
    const close = () => w.remove(), born = Date.now();
    w.addEventListener('click', e => { if (e.target === w && Date.now() - born > 500) close(); }); /* 觸控時第六下的 click 會落在剛跳出來的遮罩上，不能算點外面關閉 */
    const draw = (msg = '') => {
      const c = cfg();
      if (c && okCode(c.code)) {
        const last = c.last ? new Date(c.last).toLocaleString('zh-TW', { hour12: false }) : '尚未同步';
        w.innerHTML = `<div class="b"><h2>☁ 跨裝置同步（已開啟）</h2><p>其他裝置或主畫面 App 輸入同一組同步碼，進度就會合併成同一份（取最大值，不會歸零）。</p>
          <div class="code">${pretty(c.code)}</div><p>上次同步：${last}</p>
          <div class="row"><button class="pri" data-a="now">立即同步</button><button data-a="copy">複製同步碼</button></div>
          <div class="row"><button class="warn" data-a="off">這台停止同步</button><button data-a="x">關閉</button></div><div class="msg"></div></div>`;
      } else {
        w.innerHTML = `<div class="b"><h2>☁ 跨裝置同步</h2><p>第一台裝置按「產生同步碼」；其他裝置貼上同一組同步碼。同步碼等於鑰匙，不要給別人。</p>
          <input placeholder="貼上同步碼（JT 開頭）" autocapitalize="characters" autocomplete="off" spellcheck="false">
          <div class="row"><button class="pri" data-a="join">使用這組同步碼</button></div>
          <div class="row"><button data-a="new">產生新的同步碼</button><button data-a="x">關閉</button></div><div class="msg"></div></div>`;
      }
      w.querySelector('.msg').textContent = msg;
    };
    const run = async (label) => {
      w.querySelector('.msg').textContent = '同步中…';
      try { const r = await sync('manual'); draw(`${label}：下載 ${r.down} 項、上傳 ${r.up} 項。`); if (r.down) toast(`☁ 已同步 ${r.down} 項進度`, true); }
      catch (e) { draw('同步失敗：' + (e.message || '請確認網路')); }
    };
    w.addEventListener('click', async e => {
      const a = e.target.closest('[data-a]'); if (!a) return;
      const act = a.dataset.a;
      if (act === 'x') return close();
      if (act === 'new') { if (!confirm('產生新的同步碼？\n（如果其他裝置已經在用舊的同步碼，請改用「貼上同步碼」）')) return; setCfg({ code: newCode() }); LS.del(SHADOW); draw(); return run('已開啟同步'); }
      if (act === 'join') { const code = clean(w.querySelector('input').value); if (!okCode(code)) return draw('同步碼格式不對，請整串貼上。'); setCfg({ code }); LS.del(SHADOW); draw(); return run('已加入同步'); }
      if (act === 'now') return run('同步完成');
      if (act === 'copy') { const code = pretty(cfg().code); try { await navigator.clipboard.writeText(code); draw('已複製，到另一台裝置貼上。'); } catch (err) { draw('無法自動複製，請長按上面的同步碼複製。'); } return; }
      if (act === 'off') { if (!confirm('這台裝置停止同步？（進度會留在這台，不會刪除）')) return; setCfg(null); LS.del(SHADOW); draw('這台已停止同步。'); }
    });
    draw();
  }

  /* ---------- 連點六下開啟 ---------- */
  let taps = [];
  document.addEventListener('pointerdown', e => {
    const t = e.target && e.target.closest && e.target.closest(TAP_SEL);
    if (!t) { taps = []; return; }
    const now = Date.now(); taps = taps.filter(x => now - x < 2500); taps.push(now);
    if (taps.length >= 6) { taps = []; panel(); }
  }, true);

  /* ---------- 自動同步：打開時、回到畫面時、離開畫面前，以及每兩分鐘 ---------- */
  let lastAuto = 0;
  const kick = why => { if (!cfg()) return; const n = Date.now(); if (why !== 'hide' && n - lastAuto < 20000) return; lastAuto = n; auto(why); };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') kick('show');
    else if (cfg() && dirty()) auto('hide');
  });
  setInterval(() => { if (document.visibilityState === 'visible' && cfg() && dirty()) auto('tick'); }, 120000);
  const start = () => setTimeout(() => kick('load'), 600);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();

  window.JutorSync = { sync, panel, merge, typeOf, RULES };
})();
