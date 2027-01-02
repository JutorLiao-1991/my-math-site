/* 鳩特數位教具・強制安裝到桌面：沒安裝就不能用
 * 每個學生頁面在 <head> 的第一個腳本引入（一定要同步載入，不能 defer）：<script src="/install_gate.js"></script>
 *   已安裝（從桌面圖示打開）→ 什麼都不做，直接進站。
 *   沒安裝 → 停止載入這一頁，轉到 install.html；原本要去的頁面放在 ?next=。
 * 只看瀏覽器真的回報的顯示模式，不記「曾經裝過」，也沒有給學生的略過參數。
 * 不擋的頁面（老師用的監控、註冊、公告頁與 photo-ask）列在 tests/test_install_gate.py。
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.JutorInstall = api; api.start(root); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /* 電腦怎麼處理（待 Jutor 拍板，改這一行就好）：
     'ask'   一樣先擋住並引導安裝，但可以按「這次先在瀏覽器使用」，只在這個分頁有效
     'block' 和手機一樣，沒安裝就不能用
     'allow' 電腦不擋 */
  const DESKTOP_POLICY = 'ask';
  const DESKTOP_KEY = 'jutor-desktop-once', APP_KEY = 'jutor-app-window';
  const APP_MODES = ['standalone', 'minimal-ui', 'window-controls-overlay'];

  /* env：{ ua, touch（觸控點數）, coarse（主要用手指操作） } → { os, app, browser }
     os：ios｜android｜desktop；app：在哪個 App 的內建瀏覽器裡（空字串＝一般瀏覽器） */
  function platformOf(env) {
    const ua = String(env.ua || ''), touch = env.touch || 0;
    const ipad = /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1);          /* iPad 預設自稱 Mac，靠觸控點數分辨 */
    const ios = ipad || /iPhone|iPod/.test(ua);
    const android = !ios && (/Android/i.test(ua) || (/Linux/.test(ua) && !/CrOS/.test(ua) && !!env.coarse && touch > 0)); /* 後者是安卓切到「電腦版網站」 */
    const os = ios ? 'ios' : android ? 'android' : 'desktop';
    let app = '';
    if (os !== 'desktop') {
      if (/\bLine\//.test(ua)) app = 'line';
      else if (/Instagram/.test(ua)) app = 'instagram';
      else if (/FBAN|FBAV|FB_IAB|FBIOS/.test(ua)) app = 'facebook';
      else if (/MicroMessenger|Barcelona|BytedanceWebview|musical_ly|TikTok|; wv\)/i.test(ua) || (ios && !/Safari\//.test(ua))) app = 'other';
    }
    const pick = list => (list.find(([re]) => re.test(ua)) || [0, 'other'])[1];
    const browser = ios ? (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo|Ddg\//.test(ua) ? 'other' : 'safari')
      : pick([[/SamsungBrowser/, 'samsung'], [/Firefox\//, 'firefox'], [/EdgA?\//, 'edge'], [/OPR\//, 'opera'], [/Chrome\/|Chromium\//, 'chrome'], [/Safari\//, 'safari']]);
    return { os, ipad, app, browser };
  }

  const session = {
    get(win, k) { try { return win.sessionStorage.getItem(k); } catch (_) { return null; } },
    set(win, k) { try { win.sessionStorage.setItem(k, '1'); return win.sessionStorage.getItem(k) === '1'; } catch (_) { return false; } }
  };
  function isInstalled(win) {
    const mode = m => { try { return !!win.matchMedia && win.matchMedia(`(display-mode: ${m})`).matches; } catch (_) { return false; } };
    if (win.navigator.standalone === true || APP_MODES.some(mode)) { session.set(win, APP_KEY); return true; }
    /* 一般分頁按 F11 或進全螢幕也會回報 fullscreen，所以只有這個視窗先前確認過是 App 才算 */
    return mode('fullscreen') && session.get(win, APP_KEY) === '1';
  }
  function envOf(win) {
    const nav = win.navigator; let coarse = false;
    try { coarse = !!win.matchMedia && win.matchMedia('(pointer: coarse)').matches; } catch (_) { /* 當作不是 */ }
    return { ua: nav.userAgent, touch: nav.maxTouchPoints || 0, coarse };
  }
  /* 可不可以進站 */
  function allowed({ installed, os, desktopOnce, policy = DESKTOP_POLICY }) {
    if (installed) return true;
    if (os !== 'desktop') return false;
    return policy === 'allow' || (policy === 'ask' && !!desktopOnce);
  }
  function canEnter(win) {
    return allowed({ installed: isInstalled(win), os: platformOf(envOf(win)).os, desktopOnce: session.get(win, DESKTOP_KEY) === '1' });
  }
  /* ?next= 只接受本站網址，而且不能又指回安裝頁 */
  function safeNext(raw, origin) {
    try {
      const u = new URL(raw || '/', origin + '/');
      if (u.origin === origin && !/^\/install(\.html)?$/.test(u.pathname)) return u.pathname + u.search + u.hash;
    } catch (_) { /* 網址壞掉就回首頁 */ }
    return '/';
  }
  function installUrl(scriptSrc, loc, app) {
    const u = new URL('install.html', scriptSrc);
    u.searchParams.set('next', loc.pathname + loc.search + loc.hash);
    if (app === 'line') u.searchParams.set('openExternalBrowser', '1');           /* LINE 看到這個參數會改用手機的瀏覽器開 */
    return u.href;
  }

  function start(win) {
    const doc = win.document, me = doc.currentScript, src = me.src;
    if ('serviceWorker' in win.navigator && win.isSecureContext) {
      const reg = () => { try { win.navigator.serviceWorker.register(new URL('sw.js', src).href).catch(() => { /* 沒有 SW 也能用 */ }); } catch (_) { /* 同上 */ } };
      win.addEventListener('load', reg);
    }
    if (me.dataset.page === 'install') {                                          /* 安裝頁：事件可能很早就來，先接住 */
      api.prompt = null;
      win.addEventListener('beforeinstallprompt', e => { e.preventDefault(); api.prompt = e; if (api.onchange) api.onchange('prompt'); });
      win.addEventListener('appinstalled', () => { api.prompt = null; if (api.onchange) api.onchange('installed'); });
      return;
    }
    if (canEnter(win)) return;
    doc.documentElement.style.display = 'none';
    if (win.stop) win.stop();                                                     /* 後面的腳本不跑：沒有聲音、不連線、不計瀏覽次數 */
    win.location.replace(installUrl(src, win.location, platformOf(envOf(win)).app));
  }

  const api = { DESKTOP_POLICY, DESKTOP_KEY, APP_KEY, platformOf, envOf, isInstalled, allowed, canEnter, safeNext, installUrl, session, start, prompt: null, onchange: null };
  return api;
});
