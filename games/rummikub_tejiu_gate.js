/* 全站「特鳩模式」共用的開放期間與 GM 身分（檔名與 rk_tejiu 沿用最早的拉密，不是拉密專用）。
   - 全站只有這一份設定：拉密、十字戲都讀寫它，在任一款改就全站生效。新的特鳩遊戲載入這支、用 RummikubTejiuGate 就好，不要另開設定。
   - 開著的頁面每分鐘重讀一次，切回來時立刻重讀，所以別款遊戲或別台裝置改的時間會自己跟上。
   - 開放期間：資料庫 rk_tejiu = {from:'YYYY-MM-DD', to:'YYYY-MM-DD', t}，所有裝置都讀得到。
     以台北時間為準：起始日 00:00 開放，結束日整天都開放，隔天 00:00 關閉。沒有設定＝不開放。
   - GM：沿用隱藏同步（sync.js，連點標題六下）的同步碼。任何人都能自己產生同步碼，所以「有開同步」不等於 GM；
     要在資料庫 gm_keys/{同步碼} 登記為 true 的那一組才是（只能從 Firebase 主控台登記，網頁寫不進去）。
   - GM 寫入期間時，同一次寫入要附上同步碼（gm_proof，任何人都讀不到），由資料庫規則核對，所以改網頁程式也冒充不了。
   - 鳩特立直麻將的測試模式也用這裡的 gm（只看是不是 GM，和開放期間無關）。
   - 這支只決定「看不看得到入口、開不開得了」，不碰牌局。規則片段與登記步驟見 firebase/README.md。 */
(function (root) {
  'use strict';
  const DAY = 86400000, SYNC = 'jutor-sync-v1', CACHE = 'rk_tj_win', EVERY = 60000, BACK = 3000;      /* 多久重讀一次；切回頁面時 3 秒內讀過就不再讀 */
  const isDate = (s) => { if (typeof s !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(s)) return false; const d = new Date(s + 'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s; };
  const startOf = (d) => Date.parse(d + 'T00:00:00+08:00');          /* 台北那天的 00:00 */
  const endOf = (d) => startOf(d) + DAY;                             /* 隔天 00:00（這一刻起關閉） */
  const today = (now) => new Date(now + 8 * 3600000).toISOString().slice(0, 10);
  const addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
  const normWin = (w) => (w && isDate(w.from) && isDate(w.to) && w.from <= w.to ? { from: w.from, to: w.to } : null);
  /** 期間的代號，用來比對是不是同一份；沒有設定是空字串 */
  const keyOf = (w) => (w ? `${w.from},${w.to}` : '');
  /** none 沒設定｜before 還沒開始｜open 開放中｜after 已結束 */
  const phaseOf = (w, now) => (!w ? 'none' : now < startOf(w.from) ? 'before' : now < endOf(w.to) ? 'open' : 'after');
  const codeOf = (raw) => { try { const c = JSON.parse(raw).code; return typeof c === 'string' && /^[A-Z0-9]{24,40}$/.test(c) ? c : ''; } catch (_) { return ''; } };

  /** env：{fetch, get(k), set(k, v|null), now(), url(path)}；瀏覽器用真的，Node 測試用假的 */
  function make(env) {
    let clock = env.now, gm = false, code = '', last = -Infinity, seq = 0, sig = '';
    let win = (() => { try { return normWin(JSON.parse(env.get(CACHE))); } catch (_) { return null; } })();     /* 上次讀到的期間：先用著，讀到新的就換掉 */
    const subs = [];
    const phase = () => phaseOf(win, clock()), isOpen = () => phase() === 'open';
    const mark = () => [phase(), gm, win && win.from, win && win.to].join();
    function emit() { const s = mark(); if (s === sig) return; sig = s; subs.forEach((f) => f()); }
    function keep(w) { win = w; env.set(CACHE, w ? JSON.stringify(w) : null); }
    async function read(path) { const r = await env.fetch(env.url(path), { cache: 'no-store' }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return r.json(); }
    /** 重新讀開放期間與 GM 身分；讀不到（離線、規則還沒加）就維持原狀，換了同步碼一定重新確認 */
    async function refresh(force, every = EVERY) {
      if (!force && Math.abs(clock() - last) < every) return;
      last = clock(); const my = ++seq, c = codeOf(env.get(SYNC));
      if (c !== code) { code = c; gm = false; }
      await Promise.all([
        read('rk_tejiu').then((w) => { if (my === seq) keep(normWin(w)); }, () => {}),
        c ? read('gm_keys/' + c).then((v) => { if (my === seq) gm = v === true; }, (e) => { if (my === seq && e.status) gm = false; }) : null,
      ]);
      if (my === seq) emit();
    }
    /** was＝設定面板打開時看到的期間（keyOf）：資料庫裡已經不是這一份，代表別處剛改過，先不寫，免得用舊畫面把時間改回去 */
    async function write(w, was) {
      if (!gm || !code) return { ok: false, msg: '這台裝置不是 GM。' };
      if (was !== undefined) {
        let cur; try { cur = normWin(await read('rk_tejiu')); } catch (_) { return { ok: false, msg: '連線失敗，設定沒有改變，請再試一次。' }; }
        if (keyOf(cur) !== was) { seq++; keep(cur); emit(); return { ok: false, msg: `還沒儲存：開放期間剛剛在別的地方${cur ? `改成 ${cur.from}～${cur.to}` : '關閉了'}。要用你選的日期，請再按一次儲存。` }; }
      }
      const t = { '.sv': 'timestamp' };
      let r; try { r = await env.fetch(env.url(''), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gm_proof: { k: code, t }, rk_tejiu: w && { ...w, t } }) }); } catch (_) { return { ok: false, msg: '連線失敗，設定沒有改變，請再試一次。' }; }
      if (!r.ok) return { ok: false, msg: r.status === 401 || r.status === 403 ? '資料庫拒絕寫入，設定沒有改變。請確認資料庫規則已更新。' : '寫入失敗，設定沒有改變，請再試一次。' };
      seq++; keep(w); emit(); return { ok: true };                    /* seq++：更早送出、還沒回來的讀取作廢 */
    }
    return {
      refresh, isOpen, phase, get gm() { return gm; }, get win() { return win; }, allowed: () => gm || isOpen(), now: () => clock(),
      setClock(f) { clock = f; emit(); }, on(f) { subs.push(f); },
      /** 每隔一下子叫一次：到了開放／關閉的時刻、剛輸入同步碼，畫面會自己更新 */
      tick() { if (codeOf(env.get(SYNC)) !== code) return refresh(true); emit(); return refresh(); },
      back() { emit(); return refresh(false, BACK); },                /* 切回這個頁面 */
      save(from, to, was) { const w = normWin({ from, to }); return w ? write(w, was) : Promise.resolve({ ok: false, msg: isDate(from) && isDate(to) ? '結束日不能早於起始日。' : '請選好起始日和結束日。' }); },
      clear: () => write(null),
    };
  }

  const api = { make, isDate, startOf, endOf, today, addDays, normWin, keyOf, phaseOf, codeOf };
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  const emu = /^(localhost|127\.0\.0\.1):\d{2,5}$/.exec(new URLSearchParams(location.search).get('rk_emu') || ''), NS = 'element-uno-default-rtdb';      /* 本機模擬器（開發測試） */
  const gate = make({
    fetch: (u, o) => fetch(u, o), now: () => Date.now(),
    get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (_) { /* 無痕模式 */ } },
    url: (p) => (emu ? `http://${emu[0]}/${p}.json?ns=${NS}` : `https://${NS}.firebaseio.com/${p}.json`),
  });
  root.RummikubTejiuGate = Object.assign(gate, { today, addDays, keyOf });
  gate.refresh(true);
  setInterval(() => { if (!document.hidden) gate.tick(); }, 2000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { gate.tick(); gate.back(); } });
})(typeof window !== 'undefined' ? window : globalThis);
