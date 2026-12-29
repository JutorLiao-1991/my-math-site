/* 鳩特立直麻將：和牌、流局的演出畫面。只負責畫面；聲音由 riichi_audio.js 播，役滿的時間表也由它提供，兩邊才對得上。
   榮和、自摸、流局只蓋住牌桌，手牌與按鈕照樣看得到；役滿才用整個畫面。點一下畫面可以跳過。
   閃光每秒最多三次以內；系統設定「減少動態效果」時不閃、不震、不轉，只淡入文字。
   用法：RiichiShow.play({ type:'ron'|'tsumo'|'yakuman'|'draw', title, who, sub, color, yaku:[役名], titles 蓋章的字（['役滿','雙倍役滿',…] 數到幾倍就有幾個）, plan }, { box 牌桌元素, reduce, skip, buzz 手機震動 }) => 演出幾毫秒
         RiichiShow.stop();
   立直後摸牌：RiichiShow.squeeze({ tile 牌面 HTML, name 牌名, box, ms, win 是不是要的牌, reduce, onOpen 秀完那一刻, done })，拇指慢慢往下移，牌面從上面一點一點露出來；點一下直接看。
         拇指圖是占位用的 riichi_thumb.svg，換掉同名檔案就好。 */
(function (root) {
  'use strict';
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  /* 役滿的登場詞：鳩特自己寫的 */
  const LINES = {
    '國士無雙': '十三孤星，聚於一掌', '國士無雙十三面': '十三孤星，道道皆通天', '四暗刻': '四重暗影，無聲收網', '四暗刻單騎': '四影已成，只等這一張',
    '大三元': '白發中，三元歸位', '字一色': '萬數退散，唯字獨尊', '綠一色': '翠色千里，寸草皆兵', '清老頭': '始與終，皆在我手',
    '小四喜': '三風已至，一風相迎', '大四喜': '東南西北，盡歸麾下', '九蓮寶燈': '九蓮燃燈，照破長夜', '純正九蓮寶燈': '九蓮齊放，萬夜皆明',
    '四槓子': '四道重鎖，一擊全開', '天和': '牌局未始，天命已定', '地和': '大地回應了你的召喚', '累計役滿': '積刺成山，一念役滿'
  };
  const chars = (s) => [...String(s)];
  const hog = (cls = '') => `<span class="hg ${cls}" aria-hidden="true">🦔</span>`;
  let el = null, onSkip = null, born = 0, shaken = null, buzzed = false, turn = 0;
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
    const P = o.plan, T = o.titles, multi = T.length > 1;
    const names = o.yaku.map((n, k) => { const s = P.names[k], end = k + 1 < P.names.length ? P.names[k + 1].t : 0; return `<div class="nm ${end ? 'up' : ''}" style="--n:${s.n};--k:${k};--out:${(end - .3).toFixed(2)}s"><b>${chars(n).map((c, i) => `<i style="${at(s.t + i * s.gap)}">${esc(c)}</i>`).join('')}</b><small style="${at(s.t + s.n * s.gap + .1)}">${esc(LINES[n] || '')}</small></div>`; }).join('');
    return { ms: P.end * 1000, h: `<div class="veil"></div><div class="rays" style="${at(P.names[0].t)}"></div>${multi ? `<div class="rays b" style="${at(P.names[1] ? P.names[1].t : P.seal)}"></div>` : ''}
      ${P.flashes.map((t, k) => `<div class="fl" style="${at(t)}"></div>${P.bolts.includes(t) ? `<div class="bl" style="${at(t)}">${bolt(k)}</div>` : ''}`).join('')}
      <p class="who" style="--c:${o.color};--at:.5s"><span>${esc(o.who)}<small>${esc(o.sub || '')}</small></span></p>
      <div class="nms" style="${o.yaku.length > 3 ? '--y:52%;--up:33' : '--y:44%;--up:25'}">${names}</div>
      <div class="ft"><div class="aura" style="${at(P.names[0].t)}">${hog('xl')}</div><div class="seals">${T.map((x, k) => (k < T.length - 1 ? `<div class="seal st" style="${at(P.steps[k])}">${x}</div>` : `<div class="seal" style="${at(P.seal)}">${x}</div>`)).join('')}</div></div><p class="sk">點一下跳過</p>` };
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
    e.className = `${o.type} ${full && o.titles.length > 1 ? 'multi' : ''} ${reduce ? 'calm' : ''}`; e.innerHTML = S.h; e.setAttribute('role', 'status');
    e.setAttribute('aria-label', full ? `${o.who}：${o.yaku.join('、')}` : `${o.who || ''}${o.title || ''}`);
    const r = !full && box ? box.getBoundingClientRect() : null; e.style.cssText = r ? `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px` : 'inset:0';
    e.hidden = false; born = Date.now(); onSkip = skip || null;
    if (full) { const P = o.plan; shake([.02, ...P.names.flatMap((s) => Array.from({ length: s.n }, (_, i) => s.t + i * s.gap).filter((_, i) => i % 2 === 0).concat(s.hits)), ...P.steps, P.seal, ...(P.steps.length ? [P.seal + .42, P.seal + 1.55] : [])], reduce, 1 + Math.min(.5, P.steps.length * .2)); if (!reduce && shakePhone) buzz([80, 270, 60, 690, 60, 740, ...P.names.flatMap(() => [160, 200])]);
      /* 播報喊第二聲時，役名跟著再撞一次 */
      if (!reduce && shaken) e.querySelectorAll('.nm b').forEach((b, k) => P.names[k].hits.forEach((h) => shaken.push(b.animate([{ scale: '1' }, { scale: '1.14' }, { scale: '.98' }, { scale: '1' }], { duration: 420, delay: h * 1000, easing: 'ease-out' })))); }
    else if (o.type === 'ron') shake([.18, .62], reduce, .8); else if (o.type === 'tsumo') shake([.01, .62], reduce, .5);
    return S.ms;
  }
  /** 動畫真的開始跑了才呼叫 fn：大畫面第一次畫出來要一點時間，手機越慢越久，聲音要從那一刻起算才對得上。
      瀏覽器不回報就最多等 0.6 秒；中途跳過或換了別的演出就不呼叫 */
  function begun(fn) {
    const me = ++turn, a = el && el.getAnimations ? el.getAnimations({ subtree: true })[0] : null; let t = 0;
    const go = () => { clearTimeout(t); if (turn !== me || !el || el.hidden) return; turn++; fn(); };
    t = setTimeout(go, a ? 600 : 30); if (a) a.ready.then(go, () => { });
  }
  function stop() { endSqueeze(); stopShake(); turn++; if (el) { el.hidden = true; el.innerHTML = ''; } onSkip = null; if (buzzed) buzz(0); }
  /* ───────── 立直後用拇指秀出摸到的牌 ───────── */
  /* 每一格：[時間比例, 露出比例]。中間停兩次，最後一下抽開 */
  const PEEK = [[0, 0], [.14, 0], [.34, .2], [.44, .22], [.64, .52], [.74, .55], [.9, .86], [1, 1]];
  let sq = null;
  function squeeze({ tile, name = '', box, ms = 1700, win = false, reduce = false, onOpen, done }) {
    endSqueeze(); const e = document.createElement('div'), r = box.getBoundingClientRect(), w = Math.min(r.width * .34, r.height * .3, 170); e.id = 'sqz';
    e.innerHTML = `<div class="ps" style="left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;--w:${w.toFixed(1)}px"><div class="tw"><span class="mt"></span><div class="fc">${tile}</div><img class="th" src="riichi_thumb.svg" alt=""></div><p>點一下直接看</p></div>`;
    e.setAttribute('role', 'status'); e.setAttribute('aria-label', '正在看摸到的牌，點一下跳過'); document.body.appendChild(e);
    const me = { e, t: 0, open: false, anims: [] }, face = e.querySelector('.fc'), th = e.querySelector('.th'); sq = me;
    const finish = () => { if (sq !== me) return; endSqueeze(); done(); };
    const open = () => {
      if (sq !== me || me.open) return; me.open = true; clearTimeout(me.t); me.anims.forEach((a) => a.cancel()); face.style.clipPath = 'none'; th.hidden = true; e.classList.add('open'); if (win) e.classList.add('hit');
      e.setAttribute('aria-label', name); if (onOpen) onOpen(); me.t = setTimeout(finish, win ? 800 : 320);
    };
    if (reduce) { face.style.clipPath = 'none'; th.hidden = true; me.anims.push(face.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 400, fill: 'both' })); me.t = setTimeout(open, 450); }
    else {
      const go = (el, f) => me.anims.push(el.animate(PEEK.map(([offset, p]) => ({ offset, ...f(p) })), { duration: ms, fill: 'both' }));
      go(face, (p) => ({ clipPath: `inset(-2% -2% ${((1 - p) * 104).toFixed(1)}% -2%)` })); go(th, (p) => ({ transform: `translateY(${(p * 1.5 * w).toFixed(1)}px) rotate(${(p * 5 - 2).toFixed(1)}deg)` })); me.t = setTimeout(open, ms);
    }
    /* 點任何地方都算跳過：第一下直接看牌，已經看到了就往下走 */
    e.addEventListener('click', (x) => { x.stopPropagation(); if (me.open) finish(); else open(); });
  }
  function endSqueeze() { if (!sq) return; clearTimeout(sq.t); sq.anims.forEach((a) => a.cancel()); sq.e.remove(); sq = null; }

  const api = { play, begun, stop, squeeze, LINES, get peeking() { return !!sq; }, get on() { return !!el && !el.hidden; } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.RiichiShow = api;
})(typeof self !== 'undefined' ? self : this);
