/* 鳩特十字戲的介面語言（中文／日本語）。只有十字戲載入這支；譯文在 ludo_ja.js。
   - 原始碼裡的中文就是譯文的鍵：tr('輪到你了')、tr`擲 ${n}，不能走`（鍵是「擲 {}，不能走」）。中文模式原樣傳回，畫面與加入日文前完全相同。
   - 共用外殼、線上對決、教學、表情、排行榜、功能卡畫面都由 ludo.js 把 tr 傳進去；沒有傳的遊戲照舊是中文。
   - 選擇只存在這台裝置的 localStorage（KEY）。不放進 ld_prefs、房間設定或任何送出去的資料；sync.js 的同步清單也不含這個鍵。
   - 沒選過時看瀏覽器語言：ja 開頭用日本語，其他用中文。 */
window.LudoLang = (function () {
  'use strict';
  const KEY = 'ld_lang', JA = window.LudoJa, HAN = /[\u4e00-\u9fff]/, missing = new Set();
  const saved = () => { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  const first = () => /^ja\b/i.test(navigator.language || '') ? 'ja' : 'zh';
  let lang = ['zh', 'ja'].includes(saved()) ? saved() : first(), fixed = [], font = null;

  /* 譯文是字串時，{} 依序填入，{0}、{1} 指定第幾個；也可以是函式 (…參數) => 字串 */
  const fill = (to, v) => { let i = 0; return typeof to === 'function' ? to(...v) : to.replace(/\{(\d?)\}/g, (_, n) => v[n === '' ? i++ : +n]); };
  /* 組好的整句（資料庫層、排行榜設定傳回來的訊息、改版前存檔裡的紀錄）找不到一樣的鍵時，拿有空格的鍵去對 */
  let forms = null;
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function match(s) {
    forms = forms || Object.keys(JA.text).filter(k => k.includes('{}') && HAN.test(k)).sort((a, b) => b.length - a.length).map(k => [new RegExp('^' + k.split('{}').map(esc).join('(.*?)') + '$'), JA.text[k]]);
    for (const [re, to] of forms) { const m = re.exec(s); if (m) return fill(to, m.slice(1).map(x => x.split('・').map(y => tr(y)).join('・'))); } return null;
  }
  function tr(s, ...v) {
    const plain = typeof s === 'string'; if (lang !== 'ja') return plain ? s : String.raw({ raw: s }, ...v);
    const k = plain ? s : s.join('{}'), to = JA.text[k]; if (to !== undefined) return fill(to, v);
    if (!HAN.test(k)) return plain ? s : String.raw({ raw: s }, ...v);
    const all = plain ? s : String.raw({ raw: s }, ...v), hit = plain ? match(s) : null; if (hit !== null) return hit; missing.add(k); return all;
  }
  /* 一段 HTML：逐個 <li>、<p> 翻譯，標籤照原樣 */
  const blocks = html => lang !== 'ja' ? html : html.replace(/(<(li|p)\b[^>]*>)([\s\S]*?)(<\/\2>)/g, (_, a, tag, body, z) => a + tr(body) + z);
  /* 同一句話的兩種語言：對局紀錄兩種都記，中途切換時舊的紀錄也跟著換 */
  function both(f) { const was = lang; try { return ['zh', 'ja'].map(x => { lang = x; return f(); }); } finally { lang = was; } }
  /* 紀錄的一行 [座位, 中文, 日文]；改版前的存檔只有中文，逐段翻譯 */
  const line = x => lang !== 'ja' ? x[1] : x[2] || x[1].split('，').map(s => tr(s)).join('、');

  /* ludo.html 裡寫死的字：記住原文，切換時換掉 */
  function collect() {
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = walk.nextNode())) if (HAN.test(n.data) && !n.parentElement.closest('.title b,#status,script,noscript')) { const s = n.data.trim(), [a, z] = n.data.split(s), at = n; fixed.push(() => { at.data = a + tr(s) + z; }); }
    for (const e of document.body.querySelectorAll('[aria-label]')) { const s = e.getAttribute('aria-label'); if (HAN.test(s)) fixed.push(() => e.setAttribute('aria-label', tr(s))); }
    const title = document.title, meta = document.querySelector('meta[name=description]'), about = meta.content; fixed.push(() => { document.title = tr(title); meta.content = tr(about); });
  }
  /* html 的 lang 決定漢字用日文字形；日文用的手寫體是同一家族的 Klee One，第一次用到才下載 */
  function page() {
    if (!fixed.length) collect(); document.documentElement.lang = lang === 'ja' ? 'ja' : 'zh-Hant'; for (const f of fixed) f();
    if (lang === 'ja' && !font) { font = document.createElement('link'); font.rel = 'stylesheet'; font.href = 'https://fonts.googleapis.com/css2?family=Klee+One:wght@400;600&display=swap'; document.head.append(font); }
  }
  function set(v) { if (!['zh', 'ja'].includes(v)) return false; try { localStorage.setItem(KEY, v); } catch (e) { /* 存不下就只用這一次 */ } if (v === lang) return false; lang = v; return true; }
  /* 切換鈕：兩種語言各用自己的文字寫，看不懂另一種的人也找得到 */
  const toggle = () => `<div class="langsw" role="group" aria-label="${tr('介面語言')}">${[['zh', '中文', 'zh-Hant'], ['ja', '日本語', 'ja']].map(([v, name, code]) => `<button type="button" data-act="lang" data-v="${v}" lang="${code}" aria-pressed="${v === lang}">${name}</button>`).join('')}</div>`;
  /* 功能卡的一行效果：卡圖上是中文，日文模式在縮圖下方補上。中文模式是空的，不顯示 */
  const brief = c => lang === 'ja' ? JA.brief[c] : '';
  return { KEY, tr, blocks, both, line, page, set, toggle, brief, missing, get ja() { return lang === 'ja'; } };
})();
