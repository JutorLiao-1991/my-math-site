/* 鳩特立直麻將：橫屏滿版版面的尺寸計算與邊角工具（樣式在 riichi_land.css，只在寬高比 11:10 以上載入套用）。
   直屏完全不走這裡：on() 是 false 時，riichi_ui.js 照原本的方式排版。這裡只管位置與大小，不碰規則與牌局。
   單位：--t 是河裡一張牌的寬度；--cx、--cy 是牌桌中心在 #board 裡的位置；--cw 是教學說明欄的寬度，--sw 是牌桌右邊剩下的寬度。 */
(function (root) {
  'use strict';
  const $ = (q) => document.querySelector(q), MQ = matchMedia('(min-aspect-ratio:11/10)'), on = () => MQ.matches;
  /* 牌桌十字（中央＋四家的河）的大小，單位是 --t；要和 riichi_land.css 的 --d 一致 */
  const CTR_W = 7.3, CTR_H = 3.6, GAP = 0.28, RIVER = 4.14, BACK = 0.78, SIDE = 3.4, ONE = 3.8;
  const HALF_W = CTR_W / 2 + GAP + RIVER + BACK, TOP = 0.74, HIGH = CTR_H + 2 * (GAP + RIVER) + TOP;

  /** 副露一列排不下就換列：在 bw×bh 的範圍內（單位 --t，bw 是那一家看過去的左右方向），牌最大可以多寬 */
  function meldWidth(cor, bw, bh, max) {
    const ws = [...cor.querySelectorAll('.md')].map((m) => m.querySelectorAll(':scope > .mt').length + 1.36 * m.querySelectorAll('.sw').length);
    for (let w = max; w > 0.3; w -= 0.02) {
      let rows = 1, x = 0; for (const u of ws) { if (x && x + u * w + 0.2 > bw) { rows++; x = 0; } x += u * w + 0.2; }
      if (rows * (w * 1.36 + 0.12) <= bh && Math.max(...ws) * w <= bw) return w;
    }
    return 0.3;
  }

  /** 依可用畫面算出手牌、牌河的大小與牌桌位置 */
  function fit() {
    const st = document.documentElement.style, hand = $('#hand'), W = hand.clientWidth, H = $('#board').clientHeight + hand.offsetHeight, px = (k, x) => st.setProperty(k, x + 'px');
    const hw = Math.max(24, Math.floor(Math.min(H * 0.125, (W - 20) / 15.4, 112))), bh = H - Math.ceil(hw * 1.36) - 16;
    const coach = $('#hint').classList.contains('coach'), cw = coach ? Math.round(Math.min(380, Math.max(200, W * 0.3))) : 0;
    const need = 2 * HALF_W + (coach ? 1 : 2) * SIDE, t = Math.max(11, Math.floor(Math.min(bh / HIGH, (W - cw) / need) * 10) / 10);
    /* 一般：牌桌置中。教學：左邊讓給說明，牌桌往右移，剩下的寬度大多留給右邊的按鈕 */
    const cx = coach ? cw + 6 + HALF_W * t + Math.max(0, (W - cw - 6 - need * t) * 0.3) : W / 2, cy = (bh - HIGH * t) / 2 + (TOP + HIGH) / 2 * t;
    st.setProperty('--rows', 1); px('--hw', hw); px('--t', t); px('--cx', Math.round(cx)); px('--cy', Math.round(cy)); px('--cw', cw); px('--sw', Math.round(W - cx - (HALF_W + 0.2) * t));
    const side = (W - cx) / t - HALF_W - 0.35, box = { r1: [5.9, side, 0.86], r2: [RIVER + 0.3, 2.3, 0.86], r3: coach ? [2.1, RIVER + 0.3, 0.8] : [5.5, cx / t - HALF_W - 0.35, 0.86] };
    /* 左右家的副露轉了 90 度，所以寬高對調；放得下就一組一欄（ONE 夠放一組槓），不然一欄放兩組 */
    for (const k of ['r1', 'r2', 'r3']) {
      const c = $('#sq .cor.' + k), [bw, bh, max] = box[k]; if (!c) continue;
      const all = meldWidth(c, bw, bh, max), one = k !== 'r2' && bw > ONE ? meldWidth(c, ONE, bh, max) : 0;
      c.style.setProperty('--ml', one >= all ? ONE : bw); c.style.setProperty('--mw', Math.max(all, one).toFixed(2));
    }
  }

  /** 中央資訊：局數、剩幾張、五個寶牌指示牌的位置（還沒翻的蓋著） */
  const center = (name, left, inds, back, n) => `<div class="c1"><i class="pet" aria-hidden="true">🦔</i><b>${name}</b><span>剩 ${left} 張</span></div><div class="ind" role="group" aria-label="寶牌指示牌">${inds}${back().repeat(Math.max(0, 5 - n))}</div>`;
  /** 三家還蓋著的手牌：只畫張數 */
  const backs = (counts, me) => counts.map((n, s) => (s === me ? '' : `<div class="bk r${(s - me + 4) % 4}" aria-hidden="true">${'<i></i>'.repeat(n)}</div>`)).join('');

  /* ───────── 邊角的工具：平常只有一顆 ☰，點開才有聲音、說明、選單、全螢幕、回首頁；選了或點別處就收起來 ───────── */
  const app = $('#app'), more = $('#bMore'), full = $('#bFull'), doc = document.documentElement;
  const canFull = !!((document.fullscreenEnabled && doc.requestFullscreen) || (document.webkitFullscreenEnabled && doc.webkitRequestFullscreen)), isFull = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  const quiet = (r) => { if (r && r.catch) r.catch(() => { /* 使用者或系統拒絕就維持原狀 */ }); };
  const leave = () => quiet((document.exitFullscreen || document.webkitExitFullscreen).call(document));
  function tools(v) { app.classList.toggle('tools', v); more.setAttribute('aria-expanded', String(v)); more.textContent = v ? '✕' : '☰'; }
  if (canFull) full.classList.add('can');
  const label = () => { full.textContent = isFull() ? '離開全螢幕' : '全螢幕'; };
  ['fullscreenchange', 'webkitfullscreenchange'].forEach((e) => document.addEventListener(e, label)); label();
  document.addEventListener('click', (e) => {
    if (e.target.closest('#bMore')) return tools(!app.classList.contains('tools'));
    if (e.target.closest('#bFull')) { if (isFull()) leave(); else quiet((doc.requestFullscreen || doc.webkitRequestFullscreen).call(doc)); }
    if (!e.target.closest('#bSnd')) tools(false);
  });
  /* 轉回直屏：收起工具、離開全螢幕，畫面和原本的直屏一樣 */
  MQ.addEventListener('change', () => { if (on()) return; tools(false); if (isFull()) leave(); ['--cx', '--cy', '--cw', '--sw'].forEach((k) => doc.style.removeProperty(k)); });

  root.JutorRiichiLand = { on, fit, center, backs, canFull };
})(window);
