/* 真瀏覽器端對端測試（不在 CI 跑，需要 playwright）：沒安裝就擋住、已安裝直接進站、各平台的引導、Chromium 的可安裝檢查、離線畫面。
   用法：xvfb-run -a node tests/e2e_install_gate.cjs [截圖資料夾]（自己會開伺服器；沒有螢幕的機器才需要 xvfb-run） */
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { chromium } = require('playwright'), { STANDALONE } = require('./pw_app.cjs');
const ROOT = path.join(__dirname, '..'), OUT = process.argv[2];
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
/* 仿 Cloudflare Pages：/a.html 轉到 /a，找不到的網址回首頁 */
const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname);
  if (/\.html$/.test(p)) { r.writeHead(308, { location: p.replace(/(index)?\.html$/, '') + u.search }); return r.end(); }
  const hit = [p, p + '.html', p + 'index.html', p + '/index.html', '/index.html'].map(x => path.join(ROOT, x)).find(f => f.startsWith(ROOT) && fs.existsSync(f) && fs.statSync(f).isFile());
  r.writeHead(200, { 'content-type': TYPE[path.extname(hit)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(hit).pipe(r);
});
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const UA = {
  ios: IOS + ' Version/18.5 Mobile/15E148 Safari/604.1', iosChrome: IOS + ' CriOS/130.0.0.0 Mobile/15E148 Safari/604.1', iosLine: IOS + ' Mobile/15E148 Safari Line/14.10.0', iosFb: IOS + ' Mobile/15E148 [FBAN/FBIOS;FBAV/480.0]',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
  androidLine: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Line/14.10.0/IAB', androidIg: 'Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36 Instagram 350.0',
  firefox: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:130.0) Gecko/20100101 Firefox/130.0', mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15', pc: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36'
};
const PAGES = ['/', '/games/chess', '/games/riichi', '/elementary/rate_grade6.html', '/junior/english/', '/senior/physics/wave_interference', '/language/japanese/jp_menu'];

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r)); const BASE = `http://127.0.0.1:${server.address().port}`, errors = [];
  const browser = await chromium.launch(), ok = m => console.log('✓ ' + m);
  const open = async (ua, { phone = true, installed, size, touch = phone } = {}) => {
    const ctx = await browser.newContext({ userAgent: UA[ua], isMobile: phone, hasTouch: touch, viewport: size || (phone ? { width: 390, height: 844 } : { width: 1280, height: 860 }), deviceScaleFactor: OUT ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'] });
    if (touch) await ctx.addInitScript(() => Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }));
    if (installed) await ctx.addInitScript(STANDALONE);
    const outside = []; await ctx.route(u => u.origin !== BASE, r => { outside.push(r.request().url()); return r.abort(); });
    const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.outside = outside; p.on('pageerror', e => errors.push(`${ua} ${p.url()} ${e}`));
    p.text = () => p.innerText('main'); p.shot = n => OUT && p.screenshot({ path: path.join(OUT, n + '.png') }); return p;
  };
  const gate = async (p, url) => { await p.goto(BASE + url); await p.waitForURL(u => u.pathname === '/install'); await p.waitForSelector('#guide .card'); };
  const fits = async (p, n) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), n + ' 不可左右捲動');

  for (const ua of ['ios', 'android']) {
    const p = await open(ua);
    for (const url of PAGES) { p.outside.length = 0; await gate(p, url); assert.equal(new URL(p.url()).searchParams.get('next'), url.replace('.html', '')); assert.deepEqual(p.outside.filter(x => /firebaseio|googleapis.com\/(?!css)/.test(x)), [], '被擋住的頁面不可計瀏覽次數或連 Firebase'); assert.equal(await p.locator('[data-act=once]').count(), 0); }
    await p.context().close();
  }
  ok(`沒安裝的 iPhone、安卓：${PAGES.length} 種頁面都被擋住，沒有略過的按鈕，也沒有計瀏覽次數或連 Firebase`);

  for (const ua of ['ios', 'android', 'pc']) {
    const p = await open(ua, { installed: true, phone: ua !== 'pc' });
    for (const url of PAGES) { await p.goto(BASE + url); await p.waitForTimeout(150); assert.equal(new URL(p.url()).pathname, url.replace('.html', '')); assert.notEqual(await p.evaluate(() => getComputedStyle(document.documentElement).display), 'none'); }
    await p.goto(BASE + '/install?next=%2Fgames%2Fchess%3Fa%3D1'); await p.waitForURL(BASE + '/games/chess?a=1');
    await p.goto(BASE + '/install?next=https%3A%2F%2Fevil.test%2F'); await p.waitForURL(BASE + '/'); assert.equal(await p.locator('#ipad-register').isVisible(), false); await p.context().close();
  }
  ok('已安裝：直接進站不提示；從安裝頁也會回到原本要去的頁面，外站網址不理會');

  for (const [n, ua, want, not, size] of [
    ['ios-safari', 'ios', /安裝到 iPhone[\s\S]*「分享」[\s\S]*「加入主畫面」[\s\S]*「加入」[\s\S]*鳩特教具/, /複製網址/], ['ipad-safari', 'ipad', /安裝到 iPad[\s\S]*右上角/, /複製網址/, { width: 820, height: 1180 }],
    ['ios-chrome', 'iosChrome', /請改用 Safari 打開[\s\S]*複製網址/, /「加入主畫面」/], ['ios-line', 'iosLine', /請改用 Safari 打開[\s\S]*LINE 裡面不能安裝[\s\S]*用手機的瀏覽器打開/, /「加入主畫面」/],
    ['ios-facebook', 'iosFb', /請改用 Safari 打開[\s\S]*Facebook 裡面不能安裝/, /「加入主畫面」/], ['android-line', 'androidLine', /請改用 Chrome 打開[\s\S]*LINE 裡面不能安裝/, /安裝應用程式/], ['android-instagram', 'androidIg', /請改用 Chrome 打開[\s\S]*Instagram 裡面不能安裝[\s\S]*用 Chrome 打開/, /安裝應用程式/]
  ]) { const p = await open(ua, { size }); await gate(p, '/games/chess?x=1'); const t = await p.text(); assert.match(t, want, n); assert.doesNotMatch(t, not, n); await fits(p, n); await p.shot(n); await p.context().close(); }
  { const p = await open('iosLine'); await gate(p, '/games/chess?x=1'); assert.equal(new URL(p.url()).searchParams.get('openExternalBrowser'), '1'); assert.equal(await p.getAttribute('.btn.pri', 'href'), BASE + '/games/chess?x=1&openExternalBrowser=1'); await p.click('[data-act=copy]'); await p.waitForFunction(() => /已複製/.test(document.querySelector('#msg').textContent)); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), BASE + '/games/chess?x=1'); await p.context().close(); }
  { const p = await open('androidIg'); await gate(p, '/games/chess?x=1'); assert.match(await p.getAttribute('.btn.pri', 'href'), /^intent:\/\/127\.0\.0\.1:\d+\/games\/chess\?x=1#Intent;scheme=http;package=com\.android\.chrome;end$/); await p.context().close(); }
  { const p = await open('ios', { size: { width: 320, height: 568 } }); await gate(p, '/'); await fits(p, '320px'); await p.context().close(); }
  ok('iPhone／iPad Safari、iOS Chrome、LINE、Facebook、Instagram：各自看到對的引導');

  { const p = await open('android'); await gate(p, '/'); assert.match(await p.text(), /正在準備安裝/); await p.waitForFunction(() => /安裝應用程式/.test(document.querySelector('#guide').innerText)); await fits(p, 'android'); await p.shot('android-manual');
    const fire = outcome => p.evaluate(o => { const e = new Event('beforeinstallprompt', { cancelable: true }); window.asked = window.asked || 0; e.prompt = () => { window.asked++; return Promise.resolve(); }; e.userChoice = Promise.resolve({ outcome: o }); window.dispatchEvent(e); }, outcome);
    await fire('dismissed'); await p.waitForSelector('[data-act=install]'); await p.shot('android-button'); await p.click('[data-act=install]'); await p.waitForFunction(() => /還沒有安裝/.test(document.querySelector('#msg').textContent)); assert.match(await p.text(), /安裝應用程式/); assert.equal(new URL(p.url()).pathname, '/install');
    await fire('accepted'); await p.click('[data-act=install]'); await p.waitForFunction(() => /正在安裝到桌面/.test(document.querySelector('#guide').innerText)); assert.equal(await p.evaluate(() => window.asked), 2); assert.equal(new URL(p.url()).pathname, '/install'); await p.shot('android-done');
    await p.goto(BASE + '/'); await p.waitForURL(u => u.pathname === '/install'); await p.context().close(); }
  ok('安卓：沒收到安裝事件給手動步驟；收到才有一鍵安裝；取消仍擋住；裝完的瀏覽器分頁也不放行');

  for (const [ua, want] of [['pc', /網址列右邊的安裝圖示/], ['mac', /加入 Dock/], ['firefox', /請改用 Chrome 或 Edge/]]) { const p = await open(ua, { phone: false }); await gate(p, '/'); assert.match(await p.text(), want); await p.shot('desktop-' + ua); await p.context().close(); }
  { const p = await open('pc', { phone: false }); await gate(p, '/games/chess'); await p.click('[data-act=once]'); await p.waitForURL(BASE + '/games/chess'); await p.goto(BASE + '/'); await p.waitForTimeout(150); assert.equal(new URL(p.url()).pathname, '/'); const q = await p.context().newPage(); await q.goto(BASE + '/'); await q.waitForURL(u => u.pathname === '/install'); await p.context().close(); }
  ok('電腦：先擋住並引導；按「這次先在瀏覽器使用」只放行這個分頁，新分頁再問一次');

  { const p = await open('ipad', { installed: true, size: { width: 820, height: 1180 } }); await p.goto(BASE + '/'); await p.click('#ipad-register a'); await p.waitForURL(BASE + '/classroom/setup'); await p.context().close(); const t = await open('pc', { phone: false }); await t.goto(BASE + '/classroom/'); await t.waitForTimeout(150); assert.equal(new URL(t.url()).pathname, '/classroom/'); await t.context().close(); }
  ok('iPad 的 App 首頁有「教室 iPad 註冊」；老師的教室監控頁不擋');

  { const p = await open('android', { installed: true }); await p.goto(BASE + '/'); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForFunction(() => navigator.serviceWorker.controller); await p.goto(BASE + '/games/chess.html'); assert.equal(p.url(), BASE + '/games/chess'); assert.deepEqual(await p.evaluate(() => caches.keys()), []);
    await p.context().setOffline(true); await p.goto(BASE + '/games/gomoku'); assert.match(await p.innerText('body'), /目前沒有網路/); await p.context().setOffline(false); await p.click('button'); await p.waitForFunction(() => !/目前沒有網路/.test(document.body.innerText)); await p.context().close(); }
  ok('Service Worker：.html 轉址照常、不快取內容、離線顯示中文說明、恢復網路後可繼續'); await browser.close();

  /* 真的 Chromium 安裝流程：不假造事件，要有畫面的瀏覽器 */
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'install-gate-')), real = await chromium.launchPersistentContext(dir, { headless: false, args: ['--bypass-app-banner-engagement-checks'] });
  { const p = real.pages()[0] || await real.newPage(); await p.goto(BASE + '/'); await p.waitForURL(u => u.pathname === '/install'); const cdp = await real.newCDPSession(p);
    await p.waitForSelector('[data-act=install]', { timeout: 20000 }); const inst = await cdp.send('Page.getInstallabilityErrors'), man = await cdp.send('Page.getAppManifest');
    assert.deepEqual([inst.installabilityErrors, man.errors], [[], []]); ok('真的 Chromium 發出 beforeinstallprompt，可安裝檢查 0 個錯誤'); }
  await real.close();
  const app = await chromium.launchPersistentContext(dir, { headless: false, args: ['--app=' + BASE + '/games/chess'] });
  { const p = app.pages()[0] || await app.waitForEvent('page'); await p.waitForURL(BASE + '/games/chess'); await p.waitForLoadState(); assert.equal(await p.evaluate(() => matchMedia('(display-mode: standalone)').matches), true); await p.goto(BASE + '/'); await p.waitForSelector('.card'); assert.equal(p.url(), BASE + '/'); ok('真的獨立視窗（瀏覽器自己回報 standalone，沒有假造）：直接進站'); }
  await app.close(); fs.rmSync(dir, { recursive: true, force: true }); server.close(); assert.deepEqual(errors, []); console.log('install gate e2e passed');
})().catch(e => { console.error(e); process.exit(1); });
