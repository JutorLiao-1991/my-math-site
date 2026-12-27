// 把模型文字變成安全的 HTML：先整段跳脫，再處理粗體、編號與 KaTeX 算式。
// 分數一律直式：模型不小心寫成斜線時，這裡會改成 \dfrac。

const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const GROUP = String.raw`(?:\([^()]*\)|\{[^{}]*\})`;
const ATOM = String.raw`(?:\\sqrt(?:\[[^\]]*\])?\{[^{}]*\}|${GROUP}|\d+(?:\.\d+)?(?:\\pi|[a-zA-Z])?|\\[a-zA-Z]+|[a-zA-Z])(?:\^(?:\{[^{}]*\}|\w)|_(?:\{[^{}]*\}|\w))*`;
const SLASH = new RegExp(`(${ATOM})\\s*/\\s*(${ATOM})`);

function unwrap(s) {
  return /^\([^()]*\)$/.test(s) || /^\{[^{}]*\}$/.test(s) ? s.slice(1, -1) : s;
}

export function verticalFractions(tex) {
  const kept = [];
  // \text{km/h} 這類文字裡的斜線不是分數，先收起來
  let s = tex.replace(/\\(?:text|mathrm|textbf|operatorname)\{[^{}]*\}/g, (m) => `\\zz${String.fromCharCode(97 + kept.push(m) - 1)}zz `);
  s = s.replace(/\\(?:s|nice)frac/g, "\\frac");
  for (let i = 0, m; i < 50 && (m = SLASH.exec(s)); i++) {
    s = `${s.slice(0, m.index)}\\dfrac{${unwrap(m[1])}}{${unwrap(m[2])}}${s.slice(m.index + m[0].length)}`;
  }
  return s.replace(/\\zz([a-z])zz ?/g, (_, c) => kept[c.charCodeAt(0) - 97]);
}

function math(tex, display) {
  const src = verticalFractions(tex.trim());
  try {
    // 行內算式也用 displaystyle，分數才不會縮得太小
    return globalThis.katex.renderToString(display ? src : `\\displaystyle ${src}`, {
      displayMode: display, throwOnError: true, strict: false, trust: false, maxSize: 20, maxExpand: 200,
    });
  } catch {
    return `<code class="raw-math">${esc(tex)}</code>`;
  }
}

export function renderText(text, streaming = false) {
  const slots = [];
  const slot = (html, block) => `\u0001${block ? "B" : "I"}${slots.push(html) - 1}\u0001`;
  let s = String(text || "").replace(/[\u0000\u0001]/g, "");
  s = s.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (_, a, b) => `\n${slot(math(a ?? b, true), true)}\n`);
  s = s.replace(/\$([^$\n]+?)\$|\\\((.+?)\\\)/g, (_, a, b) => slot(math(a ?? b, false)));
  if (streaming) s = s.replace(/(\$\$?|\\\(|\\\[)[^$]*$/, "…"); // 還沒收完的算式先不顯示
  // 算式外的 3/4 也轉直式；前後還接著數字或斜線的（像 2026/12/27）是日期，不動
  s = s.replace(/(^|[^\d/.])(\d{1,4})\/(\d{1,4})(?![\d/])/g, (_, p, a, b) => p + slot(math(`\\dfrac{${a}}{${b}}`, false)));
  const inline = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  const html = s.split(/\n+/).map((line) => line.trim()).filter(Boolean).map((line) => {
    const block = /^\u0001B(\d+)\u0001$/.exec(line);
    if (block) return `<div class="math-block">${slots[block[1]]}</div>`;
    const item = /^(?:[-*•]|(\d{1,2})[.、)])\s+(.*)$/.exec(line);
    if (item) return `<p class="item"><span class="no">${item[1] || "•"}</span><span>${inline(item[2])}</span></p>`;
    return `<p>${inline(line.replace(/^#{1,6}\s+/, ""))}</p>`;
  }).join("");
  return html.replace(/\u0001[BI](\d+)\u0001/g, (_, i) => slots[i]);
}
