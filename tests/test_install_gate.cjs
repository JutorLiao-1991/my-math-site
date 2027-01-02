/* install_gate.js：裝置判斷、有沒有安裝、擋不擋、轉去哪裡 */
'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const FILE = path.join(__dirname, '..', 'install_gate.js'), J = require(FILE), SRC = fs.readFileSync(FILE, 'utf8');
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)', SAFARI = IOS + ' Version/18.5 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
const AND = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const WIN = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const LINUX = WIN.replace('Windows NT 10.0; Win64; x64', 'X11; Linux x86_64'), CROS = WIN.replace('Windows NT 10.0; Win64; x64', 'X11; CrOS x86_64 14541.0.0');
const WEBVIEW = AND.replace('Pixel 8)', 'Pixel 8; wv)');

test('分辨平台、內建瀏覽器與瀏覽器種類', () => {
  for (const [name, env, want] of [
    ['iPhone Safari', { ua: SAFARI, touch: 5, coarse: true }, 'ios//safari'],
    ['iPad（自稱 Mac）', { ua: MAC, touch: 5, coarse: true }, 'ios//safari'],
    ['Mac Safari', { ua: MAC, touch: 0 }, 'desktop//safari'],
    ['iPhone Chrome', { ua: IOS + ' CriOS/130.0 Mobile/15E148 Safari/604.1', touch: 5 }, 'ios//other'],
    ['iPhone Firefox', { ua: IOS + ' FxiOS/130.0 Mobile/15E148 Safari/605.1.15', touch: 5 }, 'ios//other'],
    ['iPhone LINE', { ua: IOS + ' Mobile/15E148 Safari Line/14.10.0', touch: 5 }, 'ios/line/safari'],
    ['iPhone Facebook', { ua: IOS + ' Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]', touch: 5 }, 'ios/facebook/safari'],
    ['iPhone Instagram', { ua: IOS + ' Mobile/15E148 Instagram 350.0', touch: 5 }, 'ios/instagram/safari'],
    ['iPhone 其他 App', { ua: IOS + ' Mobile/15E148', touch: 5 }, 'ios/other/safari'],
    ['安卓 Chrome', { ua: AND, touch: 5, coarse: true }, 'android//chrome'],
    ['安卓 Chrome 電腦版網站', { ua: LINUX, touch: 5, coarse: true }, 'android//chrome'],
    ['安卓三星', { ua: AND.replace('Chrome/', 'SamsungBrowser/27.0 Chrome/'), touch: 5 }, 'android//samsung'],
    ['安卓 Firefox', { ua: 'Mozilla/5.0 (Android 14; Mobile; rv:130.0) Gecko/130.0 Firefox/130.0', touch: 5 }, 'android//firefox'],
    ['安卓 LINE', { ua: WEBVIEW + ' Line/14.10.0/IAB', touch: 5 }, 'android/line/chrome'],
    ['安卓 Facebook', { ua: WEBVIEW + ' [FB_IAB/FB4A;FBAV/480.0;]', touch: 5 }, 'android/facebook/chrome'],
    ['安卓 Instagram', { ua: WEBVIEW + ' Instagram 350.0', touch: 5 }, 'android/instagram/chrome'],
    ['安卓其他 WebView', { ua: WEBVIEW, touch: 5 }, 'android/other/chrome'],
    ['Windows Chrome', { ua: WIN }, 'desktop//chrome'],
    ['Windows 觸控筆電', { ua: WIN, touch: 10, coarse: false }, 'desktop//chrome'],
    ['Windows Edge', { ua: WIN + ' Edg/130.0' }, 'desktop//edge'],
    ['Linux 觸控筆電', { ua: LINUX, touch: 10, coarse: false }, 'desktop//chrome'],
    ['Chromebook 平板', { ua: CROS, touch: 10, coarse: true }, 'desktop//chrome'],
    ['空的 UA', {}, 'desktop//other']
  ]) { const p = J.platformOf(env); assert.equal(`${p.os}/${p.app}/${p.browser}`, want, name); }
  assert.equal(J.platformOf({ ua: MAC, touch: 5 }).ipad, true); assert.equal(J.platformOf({ ua: SAFARI, touch: 5 }).ipad, false);
});

/* 假的瀏覽器視窗，把整支檔案真的跑一次 */
function open({ ua = SAFARI, touch = 5, coarse = true, mode = 'browser', standalone, store = {}, url = 'https://example.test/games/chess?x=1#b', page, noStorage } = {}) {
  const log = { stop: 0, to: null, sw: [] }, loc = new URL(url), on = {};
  const win = {
    navigator: { userAgent: ua, maxTouchPoints: touch, serviceWorker: { register: async u => { log.sw.push(u); } } }, isSecureContext: true, URL,
    matchMedia: q => ({ matches: q === `(display-mode: ${mode})` || (q === '(pointer: coarse)' && coarse) }),
    location: { pathname: loc.pathname, search: loc.search, hash: loc.hash, origin: loc.origin, replace: u => { log.to = u; } },
    document: { currentScript: { src: 'https://example.test/install_gate.js', dataset: page ? { page } : {} }, documentElement: { style: {} } },
    stop: () => { log.stop++; }, addEventListener: (k, f) => { on[k] = f; }
  };
  Object.defineProperty(win, 'sessionStorage', { get() { if (noStorage) throw new Error('blocked'); return { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; } }; } });
  if (standalone !== undefined) win.navigator.standalone = standalone;
  win.self = win; vm.runInNewContext(SRC, win); return { log, on, store, api: win.JutorInstall, hidden: win.document.documentElement.style.display === 'none' };
}

test('已安裝（standalone）：不提示、不轉址', () => {
  for (const o of [{ standalone: true }, { standalone: true, noStorage: true }, { ua: AND, mode: 'standalone' }, { ua: WIN, touch: 0, coarse: false, mode: 'standalone' }, { ua: WIN, touch: 0, mode: 'window-controls-overlay' }]) {
    const r = open(o); assert.deepEqual([r.log.to, r.log.stop, r.hidden], [null, 0, false], JSON.stringify(o));
  }
});

test('沒安裝：手機平板一律擋住，停止載入並帶著原本的網址', () => {
  for (const ua of [SAFARI, AND, MAC, LINUX, IOS + ' CriOS/130.0 Mobile/15E148 Safari/604.1', WEBVIEW]) {
    const r = open({ ua, standalone: false }); assert.equal(r.log.to, 'https://example.test/install.html?next=%2Fgames%2Fchess%3Fx%3D1%23b', ua);
    assert.deepEqual([r.log.stop, r.hidden], [1, true]);
  }
});

test('手機沒有略過的方法：電腦用的暫時標記、網址參數、舊的 App 標記都沒有用', () => {
  const store = { [J.DESKTOP_KEY]: '1', [J.APP_KEY]: '1' };
  for (const ua of [SAFARI, AND, MAC]) assert.ok(open({ ua, store: { ...store }, url: 'https://example.test/?source=pwa&standalone=1' }).log.to, ua);
});

test('LINE 裡轉址時要求改用手機的瀏覽器開', () => {
  assert.match(open({ ua: IOS + ' Safari Line/14.10.0' }).log.to, /[?&]openExternalBrowser=1$/);
  assert.doesNotMatch(open({ ua: SAFARI }).log.to, /openExternalBrowser/);
});

test('電腦：先擋，選過「這次先用」的分頁才放行；三種政策', () => {
  const pc = { ua: WIN, touch: 0, coarse: false };
  assert.ok(open(pc).log.to); assert.equal(open({ ...pc, store: { [J.DESKTOP_KEY]: '1' } }).log.to, null); assert.ok(open({ ...pc, noStorage: true }).log.to);
  const a = (policy, desktopOnce, os = 'desktop') => J.allowed({ installed: false, os, desktopOnce, policy });
  assert.deepEqual([a('ask', false), a('ask', true), a('block', true), a('allow', false)], [false, true, false, true]);
  for (const os of ['ios', 'android']) for (const policy of ['ask', 'block', 'allow']) assert.equal(a(policy, true, os), false);
  assert.equal(J.allowed({ installed: true, os: 'desktop', policy: 'block' }), true);
});

test('全螢幕不等於已安裝：先前確認過是 App 的視窗才算', () => {
  const pc = { ua: WIN, touch: 0, coarse: false }, store = {};
  assert.ok(open({ ...pc, mode: 'fullscreen' }).log.to);
  assert.equal(open({ ...pc, mode: 'standalone', store }).log.to, null); assert.equal(open({ ...pc, mode: 'fullscreen', store }).log.to, null);
  assert.ok(open({ ...pc, mode: 'browser', store }).log.to);
});

test('安裝頁自己不轉址，而且接得住 beforeinstallprompt', () => {
  const r = open({ ua: AND, page: 'install', url: 'https://example.test/install' }); assert.equal(r.log.to, null);
  let stopped = 0; const seen = []; r.api.onchange = x => seen.push(x); const ev = { preventDefault: () => stopped++ };
  r.on.beforeinstallprompt(ev); assert.deepEqual([stopped, r.api.prompt === ev], [1, true]); r.on.appinstalled(); assert.equal(r.api.prompt, null); assert.deepEqual(seen, ['prompt', 'installed']);
  r.on.load(); assert.deepEqual(r.log.sw, ['https://example.test/sw.js']);
});

test('?next= 只接受本站，也不會轉回安裝頁', () => {
  const o = 'https://example.test', n = x => J.safeNext(x, o);
  assert.equal(n('/games/chess?x=1#b'), '/games/chess?x=1#b');
  for (const bad of [null, '', 'https://evil.test/', '//evil.test/a', '/\\evil.test', 'javascript:alert(1)', 'data:text/html,x', '/install', '/install.html?next=/a', 'http://[']) assert.equal(n(bad), '/', String(bad));
});
