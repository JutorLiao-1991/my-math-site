/* 鳩特立直麻將：和牌、流局的演出畫面。只負責畫面；聲音由 riichi_audio.js 播，役滿的時間表也由它提供，兩邊才對得上。
   榮和、自摸、流局只蓋住牌桌，手牌與按鈕照樣看得到；役滿才用整個畫面。點一下畫面可以跳過。
   閃光每秒最多三次以內；系統設定「減少動態效果」時不閃、不震、不轉，只淡入文字。
   用法：RiichiShow.play({ type:'ron'|'tsumo'|'yakuman'|'draw', title, who, sub, color, yaku:[役名], count 幾倍, plan }, { box 牌桌元素, reduce, skip, buzz 手機震動 }) => 演出幾毫秒
         RiichiShow.stop(); */
(function (root) {
  'use strict';
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const CN = ['', '', '二', '三', '四', '五', '六'];
  /* 役滿的登場詞：鳩特自己寫的 */
  const LINES = {
    '國士無雙': '十三孤星，聚於一掌', '國士無雙十三面': '十三孤星，道道皆通天', '四暗刻': '四重暗影，無聲收網', '四暗刻單騎': '四影已成，只等這一張',
    '大三元': '白發中，三元歸位', '字一色': '萬數退散，唯字獨尊', '綠一色': '翠色千里，寸草皆兵', '清老頭': '始與終，皆在我手',
    '小四喜': '三風已至，一風相迎', '大四喜': '東南西北，盡歸麾下', '九蓮寶燈': '九蓮燃燈，照破長夜', '純正九蓮寶燈': '九蓮齊放，萬夜皆明',
    '四槓子': '四道重鎖，一擊全開', '天和': '牌局未始，天命已定', '地和': '大地回應了你的召喚', '累計役滿': '積刺成山，一念役滿'
  };
  const chars = (s) => [...String(s)];
  const hog = (cls = '') => `<span class="hg ${cls}" aria-hidden="true">🦔</span>`;
  let el = null, onSkip = null, born = 0, shaken = null, buzzed = false;
  function host() {
    if (el) return el;
    el = document.createElement('div'); el.id = 'show'; el.hidden = true; document.body.appendChild(el);
    el.addEventListener('click', (e) => { e.stopPropagation(); if (Date.now() - born > 450 && onSkip) onSkip(); });   /* 按「榮和」的那一下不會順便跳過 */
    return el;
  }
  const at = (s) => `--at:${s.toFixed(2)}s`;
  function petals(n) { let h = ''; for (let i = 0; i < n; i++) { const a = i * 2.39996, r = 26 + (i * 37 % 30); h += `<i class="pt c${i % 4}" style="--x:${(Math.cos(a) * r).toFixed(1)}cqmin;--y:${(Math.sin(a) * r).toFixed(1)}cqmin;--r:${i * 67 % 360}deg;${at(.6 + (i % 5) * .03)}"></i>`; } return h; }
  /** 閃電：固定的折線，每道略有不同 */
  function bolt(k) {
    const line = (x, y, end, n) => { let d = `M${x} ${y}`; const h = (end - y) / n; for (let i = 0; i < n; i++) { x += (i % 2 ? -1 : 1) * (4 + (i * 7 + k * 5) % 8) + (k % 2 ? 1.6 : -1.6); y += h; d += `L${x.toFixed(1)} ${y.toFixed(1)}`; } return d; }, x = 34 + (k * 41) % 44;
    return `<svg class="bolt" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${line(x, -4, 104, 9)}"/><path class="br" d="${line(x + 4, 30, 72, 5)}"/></svg>`;
  }

  function plain(o) {
    if (o.type === 'draw') return { ms: 1500, h: `<div class="veil"></div><div class="big"><b>流局</b></div><p class="who">${hog()}<span>${esc(o.sub)}</span></p>` };
    const ron = o.type === 'ron';
    return { ms: ron ? 1900 : 2200, h: `<div class="veil"></div>${ron ? '<div class="slash"></div><div class="fl" style="--at:.18s"></div>' : `<div class="rays"></div>${petals(22)}`}
      <div class="big"><b>${ron ? '榮和' : '自摸'}</b></div><p class="who" style="--c:${o.color}">${hog()}<span>${esc(o.who)}${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span></p>` };
  }
  function yakuman(o) {
    const P = o.plan, multi = o.yaku.length > 1 || o.count > 1, title = o.count > 1 ? (CN[o.count] || o.count) + '倍役滿' : '役滿';
    const names = o.yaku.map((n, k) => { const s = P.names[k], end = k + 1 < P.names.length ? P.names[k + 1].t : 0; return `<div class="nm ${end ? 'up' : ''}" style="--n:${s.n};--k:${k};--out:${(end - .3).toFixed(2)}s"><b>${chars(n).map((c, i) => `<i style="${at(s.t + i * s.gap)}">${esc(c)}</i>`).join('')}</b><small style="${at(s.t + s.n * s.gap + .1)}">${esc(LINES[n] || '')}</small></div>`; }).join('');
    return { ms: P.end * 1000, h: `<div class="veil"></div><div class="rays" style="${at(P.names[0].t)}"></div>${multi ? `<div class="rays b" style="${at(P.names[1] ? P.names[1].t : P.seal)}"></div>` : ''}
      ${P.flashes.map((t, k) => `<div class="fl" style="${at(t)}"></div>${k < 2 || (multi && k > 2) ? `<div class="bl" style="${at(t)}">${bolt(k)}</div>` : ''}`).join('')}
      <p class="who" style="--c:${o.color};--at:.5s"><span>${esc(o.who)}<small>${esc(o.sub || '')}</small></span></p>
      <div class="nms" style="--all:${o.yaku.length}">${names}</div>
      <div class="ft"><div class="aura" style="${at(P.names[0].t)}">${hog('xl')}</div><div class="seal" style="${at(P.seal)}">${title}</div></div>` };
  }
  /** 牌桌跟著震：每個重拍一次 */
  function shake(times, reduce, k) {
    if (reduce) return; const app = document.getElementById('app'); if (!app || !app.animate) return; stopShake();
    shaken = times.map((t) => app.animate([{ transform: 'none' }, { transform: `translate(${-7 * k}px,${5 * k}px)` }, { transform: `translate(${6 * k}px,${-5 * k}px)` }, { transform: `translate(${-4 * k}px,${-3 * k}px)` }, { transform: 'none' }], { duration: 300, delay: t * 1000 }));
    /* 演出本身只震文字，底色不動，邊緣才不會露出牌桌 */
    el.querySelectorAll('.nms,.ft,.big').forEach((x) => shaken.push(...times.map((t) => x.animate([{ translate: '0' }, { translate: `${-6 * k}px ${4 * k}px` }, { translate: `${5 * k}px ${-4 * k}px` }, { translate: '0' }], { duration: 280, delay: t * 1000 }))));
  }
  function stopShake() { if (shaken) shaken.forEach((a) => a.cancel()); shaken = null; }

  function buzz(p) { if (!root.navigator || !root.navigator.vibrate) return; try { root.navigator.vibrate(p); buzzed = !!p; } catch (_) { /* 不支援就算了 */ } }
  function play(o, { box, reduce = false, skip, buzz: shakePhone = false } = {}) {
    const e = host(), full = o.type === 'yakuman', S = full ? yakuman(o) : plain(o);
    e.className = `${o.type} ${full && (o.yaku.length > 1 || o.count > 1) ? 'multi' : ''} ${reduce ? 'calm' : ''}`; e.innerHTML = S.h; e.setAttribute('role', 'status');
    e.setAttribute('aria-label', full ? `${o.who}：${o.yaku.join('、')}` : `${o.who || ''}${o.title || ''}`);
    const r = !full && box ? box.getBoundingClientRect() : null; e.style.cssText = r ? `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px` : 'inset:0';
    e.hidden = false; born = Date.now(); onSkip = skip || null;
    if (full) { const P = o.plan; shake([.02, ...P.names.flatMap((s) => Array.from({ length: s.n }, (_, i) => s.t + i * s.gap).filter((_, i) => i % 2 === 0)), P.seal, ...(P.names.length > 1 ? [P.seal + .42, P.seal + 1.55] : [])], reduce, P.names.length > 1 ? 1.35 : 1); if (!reduce && shakePhone) buzz([80, 270, 60, 690, 60, 740, ...P.names.flatMap(() => [160, 200])]); }
    else if (o.type === 'ron') shake([.18, .62], reduce, .8); else if (o.type === 'tsumo') shake([.01, .62], reduce, .5);
    return S.ms;
  }
  function stop() { stopShake(); if (el) { el.hidden = true; el.innerHTML = ''; } onSkip = null; if (buzzed) buzz(0); }
  const api = { play, stop, LINES, get on() { return !!el && !el.hidden; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RiichiShow = api;
})(typeof self !== 'undefined' ? self : this);
