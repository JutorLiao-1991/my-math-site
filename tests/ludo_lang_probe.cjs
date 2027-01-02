/* 日本語介面的殘留檢查（e2e_ludo_lang.cjs 與 e2e_ludo_tejiu_online.cjs 共用）：記下頁面上出現過的每一段文字與輔助名稱，逐段確認漢字都出自日文譯文。 */
'use strict';
const fs = require('node:fs'), vm = require('node:vm'), w = { window: {} }; vm.runInNewContext(fs.readFileSync(require('node:path').join(__dirname, '../games/ludo_ja.js'), 'utf8'), w);
const JA = Object.values(w.window.LudoJa.text).concat(Object.values(w.window.LudoJa.brief)).join('\n');
/* 放進頁面：日本語模式時，DOM 一有變動就收集文字（一閃而過的提示也收得到）。切換鈕上的「中文」、圖片裡的字不算 */
const WATCH = () => {
  const seen = window.__seen = new Set(), HAN = /[\u4e00-\u9fff]/, put = s => { s = (s || '').trim(); if (HAN.test(s)) seen.add(s); };
  const visit = n => { if (document.documentElement.lang !== 'ja' || !window.LudoLang || !window.LudoLang.ja) return; const e = n.nodeType === 1 ? n : n.parentElement; if (!e || !e.isConnected || !document.body || !document.body.contains(e) || e.closest('.langsw button,script,noscript,style,[hidden],[id^=sync],[class^=sync],[data-sync]')) return; if (n.nodeType === 3) return put(n.data); if (n.nodeType !== 1) return; for (const a of ['aria-label', 'title', 'alt', 'placeholder']) put(n.getAttribute(a)); for (const c of n.childNodes) visit(c); };
  window.__scan = () => visit(document.body); new MutationObserver(l => { for (const m of l) { visit(m.target.nodeType === 3 || m.type === 'attributes' ? m.target : m.target); for (const n of m.addedNodes) visit(n); } }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'aria-label', 'title', 'alt', 'placeholder'] });
};
/* allow：玩家自己取的名字等使用者輸入，先拿掉再檢查 */
async function residue(page, allow = []) {
  const [seen, missing] = await page.evaluate(() => { window.__scan(); return [[...window.__seen], [...window.LudoLang.missing]]; });
  const strip = s => allow.reduce((t, a) => t.split(a).join('＊'), s), bad = seen.map(strip).filter(s => (s.match(/[\u4e00-\u9fff]+/g) || []).some(k => !JA.includes(k)) || /回合|輪到|玩家|電腦|[你這嗎擲]/.test(s));
  return { n: seen.length, bad, missing: missing.map(strip).filter(s => /[\u4e00-\u9fff]/.test(s)) };
}
module.exports = { WATCH, residue };
