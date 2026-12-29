/* 鳩特老師的互動教學網站・全站音訊守門員
 * iPhone 切去別的 App、鎖屏或來電時，Safari 會把 AudioContext 停成 'interrupted' 或 'suspended'，回來後不會自己醒。
 * 這一支只管「叫醒」：不建立 AudioContext、不碰音量與音色。每個有聲音的頁面引入：
 *   <script src="/audio_guard.js" defer></script>
 * 用法（各頁都先檢查 window.JutorAudioGuard 在不在；沒載入時退回自己 resume，不會整頁沒聲音）：
 *   JutorAudioGuard.wake(ctx)            登記這個 ctx，沒在跑就叫醒。之後切回前景、每次觸碰、狀態改變都會自動再試
 *   JutorAudioGuard.defer(ctx, fn, ms)   音效入口用。在跑：回傳 false，呼叫端照常排音。沒在跑：回傳 true，叫醒後才呼叫 fn；
 *                                        超過 ms（預設 1 秒）才醒，或頁面在背景，就不補播，免得舊音效一次湧出來
 *   JutorAudioGuard.play(el, wanted)     播 HTML 的 audio 標籤。被瀏覽器擋下就記在 console，下次觸碰再試；wanted() 回傳 false 就不再試
 */
(function (root) {
  'use strict';
  if (root.JutorAudioGuard) return;
  const LATE = 1000, SILENT = 1500, AGAIN = 500, MAX = 64;
  const doc = root.document, all = new Map(), blocked = new Map();
  let touched = false;
  const hidden = () => !!(doc && doc.hidden);
  /* 只要不是 running 就算睡著，包含 suspended 與 iOS 才有的 interrupted；closed 已經救不回來 */
  const asleep = c => !!c.state && c.state !== 'running' && c.state !== 'closed';

  /* 第一次觸碰之前瀏覽器本來就不給聲音，不用記；同一次睡著只記一筆，醒來後重新計 */
  function warn(c, e, why) {
    if (!touched || e.warned) return;
    e.warned = true; console.warn(`[音訊守門員] 叫不醒音效（${c.state}），下次觸碰再試：`, why);
  }
  function awake(c, e) {
    clearTimeout(e.timer); e.timer = 0; e.warned = false;
    const list = e.queue, now = Date.now(); e.queue = [];
    if (!hidden()) for (const x of list) if (now - x.at <= x.late) try { x.fn(); } catch (err) { console.warn('[音訊守門員] 音效播放失敗：', err); }
  }
  function resume(c, e) {
    if (!asleep(c) || hidden()) return;
    /* iOS 可能一直不回應（既不成功也不失敗），所以另外計時 */
    if (!e.timer) e.timer = setTimeout(() => { e.timer = 0; if (asleep(c) && !hidden()) warn(c, e, 'resume() 沒有回應'); }, SILENT);
    let p; try { p = Promise.resolve(c.resume()); } catch (err) { p = Promise.reject(err); }
    p.then(() => { if (!asleep(c)) awake(c, e); }, err => warn(c, e, err));
  }
  function watch(c) {
    let e = all.get(c); if (e) return e;
    e = { queue: [], timer: 0, warned: false, auto: 0 }; all.set(c, e);
    const changed = () => {
      if (c.state === 'closed') { clearTimeout(e.timer); all.delete(c); return; }
      if (!asleep(c)) return awake(c, e);
      /* 頁面還看得到卻被停掉（例如來電橫幅、Siri）；系統連續打斷時不要一直搶 */
      if (Date.now() - e.auto >= AGAIN) { e.auto = Date.now(); resume(c, e); }
    };
    if (c.addEventListener) c.addEventListener('statechange', changed); else c.onstatechange = changed;
    return e;
  }

  function wake(c) { if (c) resume(c, watch(c)); }
  function defer(c, fn, late = LATE) {
    if (!c) return false;
    const e = watch(c); if (!asleep(c)) return false;
    if (hidden()) return true;
    const now = Date.now(); e.queue = e.queue.filter(x => now - x.at <= x.late).slice(1 - MAX); e.queue.push({ fn, at: now, late });
    resume(c, e); return true;
  }
  function play(el, wanted = () => true) {
    blocked.delete(el);
    let p; try { p = Promise.resolve(el.play()); } catch (err) { p = Promise.reject(err); }
    p.catch(err => {
      if (err && err.name === 'AbortError') return;                       /* 還沒播出來就被 pause()，是頁面自己停的 */
      console.warn('[音訊守門員] 播放被擋下，下次觸碰再試：', err);
      if (!err || err.name !== 'NotSupportedError') blocked.set(el, wanted); /* 檔案壞掉或不存在，再試也沒用 */
    });
  }

  function wakeAll() { if (!hidden()) all.forEach((e, c) => resume(c, e)); }
  function touch() {
    touched = true; wakeAll();
    if (!hidden()) [...blocked].forEach(([el, wanted]) => { if (wanted()) play(el, wanted); else blocked.delete(el); });
  }
  /* 常駐不移除：回到前景時系統不一定准我們自動叫醒，要靠下一次觸碰 */
  ['pointerdown', 'touchend', 'keydown'].forEach(t => root.addEventListener(t, touch, { capture: true, passive: true }));
  ['pageshow', 'focus'].forEach(t => root.addEventListener(t, wakeAll));
  if (doc) doc.addEventListener('visibilitychange', wakeAll);

  root.JutorAudioGuard = { wake, defer, play };
})(window);
