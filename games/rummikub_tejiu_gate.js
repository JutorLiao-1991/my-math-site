/* 全站「特鳩模式」共用的開放期間與 GM 身分（檔名與 rk_tejiu 沿用最早的拉密，不是拉密專用）。
   - 全站只有這一份設定：拉密、十字戲都讀寫它，在任一款改就全站生效。新的特鳩遊戲載入這支、用 RummikubTejiuGate 就好，不要另開設定。
   - 開著的頁面每分鐘重讀一次，切回來時立刻重讀，所以別款遊戲或別台裝置改的時間會自己跟上。
   - 開放期間：資料庫 rk_tejiu = {from:'YYYY-MM-DD', to:'YYYY-MM-DD', t}，所有裝置都讀得到。
     以台北時間為準：起始日 00:00 開放，結束日整天都開放，隔天 00:00 關閉。沒有設定＝不開放。
   - GM：沿用隱藏同步（sync.js，連點標題六下）的同步碼。任何人都能自己產生同步碼，所以「有開同步」不等於 GM；
     要在資料庫 gm_keys/{同步碼} 登記為 true 的那一組才是（只能從 Firebase 主控台登記，網頁寫不進去）。
   - GM 寫入期間時，同一次寫入要附上同步碼（gm_proof，任何人都讀不到），由資料庫規則核對，所以改網頁程式也冒充不了。
   - 儲存與關閉都會核對版本：別處剛改過就不寫，先顯示最新值；舊頁面（不附版本）由資料庫規則擋下。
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
    /** 儲存與關閉都走這裡（w 是 null＝關閉）。was＝設定面板上看到的期間（keyOf），沒給就用這一頁最後讀到的。
        兩道核對，免得用舊畫面蓋掉別處剛改的設定：
        1. 先讀現值，和 was 不同就不寫，帶回最新的讓 GM 確認。
        2. 寫入時附上「改的是哪一版」（gm_proof.was＝現值的 t，沒有設定是 0），由資料庫規則在寫入的那一刻核對；不附的舊頁面一律寫不進去。 */
    async function write(w, was = keyOf(win)) {
      const fail = (msg, more) => ({ ok: false, msg, ...more }), OFF = '連線失敗，設定沒有改變，請再試一次。', t = { '.sv': 'timestamp' };
      if (!gm || !code) return fail('這台裝置不是 GM。');
      const now = async () => { const raw = await read('rk_tejiu'); return { w: normWin(raw), t: raw && typeof raw.t === 'number' ? raw.t : 0 }; };
      const put = (proof) => env.fetch(env.url(''), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ gm_proof: { k: code, t, ...proof }, rk_tejiu: w && { ...w, t } }) });
      const take = (v) => { seq++; keep(v); emit(); };                  /* seq++：更早送出、還沒回來的讀取作廢 */
      const stale = (v) => { take(v); return fail(`還沒${w ? '儲存' : '關閉'}：開放期間剛剛在別的地方${v ? `改成 ${v.from}～${v.to}` : '關閉了'}，畫面已同步最新值。${w ? '要改成別的日期，請確認後再按一次儲存。' : v ? '確定要關閉，請再按一次。' : ''}`, { stale: true }); };
      const no = (r) => r.status === 401 || r.status === 403;
      let r, cur;
      try {
        cur = await now(); if (keyOf(cur.w) !== was) return stale(cur.w);
        r = await put({ was: cur.t });
        if (no(r)) {
          const v = await now(); if (v.t !== cur.t) return stale(v.w);   /* 讀完到寫入之間，別處剛好改了 */
          r = await put({});                                             /* 正式規則還沒更新時不認得 was：照舊格式寫。新規則發布後舊格式一律被拒，這行就沒有作用，可以刪掉 */
        }
      } catch (_) { return fail(OFF); }
      if (!r.ok) return fail(no(r) ? '資料庫拒絕寫入，設定沒有改變。請確認資料庫規則已更新。' : '寫入失敗，設定沒有改變，請再試一次。');
      take(w); return { ok: true };
    }
    return {
      refresh, isOpen, phase, get gm() { return gm; }, get win() { return win; }, allowed: () => gm || isOpen(), now: () => clock(),
      setClock(f) { clock = f; emit(); }, on(f) { subs.push(f); },
      /** 每隔一下子叫一次：到了開放／關閉的時刻、剛輸入同步碼，畫面會自己更新 */
      tick() { if (codeOf(env.get(SYNC)) !== code) return refresh(true); emit(); return refresh(); },
      back() { emit(); return refresh(false, BACK); },                /* 切回這個頁面 */
      save(from, to, was) { const w = normWin({ from, to }); return w ? write(w, was) : Promise.resolve({ ok: false, msg: isDate(from) && isDate(to) ? '結束日不能早於起始日。' : '請選好起始日和結束日。' }); },
      clear: (was) => write(null, was),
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
