/* e2e 共用：用「已安裝的 App」身分開頁面。全站沒安裝就會被擋（install_gate.js），
   所以其他 e2e 一律從這裡拿 chromium；正式程式裡沒有給測試用的後門。擋住的情況由 e2e_install_gate.cjs 檢查。 */
'use strict';
const { chromium } = require('playwright');
const STANDALONE = () => Object.defineProperty(navigator, 'standalone', { configurable: true, get: () => true });
/* 不註冊 Service Worker，免得攔截請求的測試受影響（不用 Playwright 的 serviceWorkers: 'block'，它會在 console 印警告） */
const NO_SW = () => { if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error('測試不裝 Service Worker')); };
function wrap(browser) {
  const make = browser.newContext.bind(browser);
  browser.newContext = async opts => { const ctx = await make(opts); await ctx.addInitScript(STANDALONE); await ctx.addInitScript(NO_SW); return ctx; };
  browser.newPage = async opts => { const ctx = await browser.newContext(opts), page = await ctx.newPage(); page.once('close', () => ctx.close().catch(() => {})); return page; };
  return browser;
}
module.exports = { STANDALONE, chromium: { launch: async opts => wrap(await chromium.launch(opts)) } };
