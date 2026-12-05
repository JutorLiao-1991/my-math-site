/* 光譜實驗室的物理模型：無 DOM，可在 Node 中測試。
   能量單位 eV、波長單位 nm。200 nm 以上的波長一律用「空氣中」的數值（和課本、光譜表一致），
   200 nm 以下（真空紫外線）用真空波長。 */
(function (root) {
  'use strict';
  const HC = 1239.842;      // h·c，單位 eV·nm（真空）
  const VISIBLE = [380, 750];
  // 空氣折射率（Edlén 公式，標準空氣），λ 為真空波長 nm
  const AIR = vac => { const s2 = Math.pow(1000 / vac, 2); return 1 + (8342.13 + 2406030 / (130 - s2) + 15997 / (38.9 - s2)) * 1e-8; };
  const airFromVacuum = vac => vac > 200 ? vac / AIR(vac) : vac;
  const vacuumFromAir = wl => { if (wl <= 200) return wl; let v = wl; for (let i = 0; i < 3; i++) v = wl * AIR(v); return v; };

  const wavelengthFromEnergy = E => E > 0 ? airFromVacuum(HC / E) : NaN;
  const energyFromWavelength = wl => wl > 0 ? HC / vacuumFromAir(wl) : NaN;
  const band = wl => wl < VISIBLE[0] ? 'uv' : wl > VISIBLE[1] ? 'ir' : 'visible';
  const bandName = wl => ({ uv: '紫外線', visible: '可見光', ir: '紅外線' })[band(wl)];

  // ---------- 氫：波耳模型 En = −13.6 eV ／ n²（數值用考慮原子核運動的 13.598 eV） ----------
  const RY_H = 13.5984;
  const H_MAX = 7;
  const seriesName = l => ({ 1: '來曼系', 2: '巴耳末系', 3: '帕申系', 4: '布拉克系', 5: '蒲芬德系', 6: '韓福瑞系' })[l] || '';
  function buildHydrogen() {
    const levels = [];
    for (let n = 1; n <= H_MAX; n++) levels.push({ id: 'n' + n, n, E: -RY_H / (n * n), label: 'n = ' + n, col: 0 });
    const balmerI = { 3: 1, 4: 0.5, 5: 0.28, 6: 0.17, 7: 0.11 };
    const greek = { 3: 'α', 4: 'β', 5: 'γ', 6: 'δ', 7: 'ε' };
    const lines = [];
    for (let u = 2; u <= H_MAX; u++) for (let l = 1; l < u; l++) {
      const dE = RY_H * (1 / (l * l) - 1 / (u * u));
      lines.push({ u: 'n' + u, l: 'n' + l, wl: +wavelengthFromEnergy(dE).toFixed(1), I: l === 2 ? balmerI[u] : 0.6 / (u - l),
        name: l === 2 ? 'H' + greek[u] : seriesName(l) + ' ' + u + '→' + l });
    }
    return {
      key: 'H', name: '氫', full: '氫 (H)', ionE: 0, bohr: true, cols: [''],
      view: { min: -14.4, max: 0.9 }, color: '#7fb6ff', levels, lines,
      about: '只有一個電子，能階可以用 En = −13.6 ／ n² eV 算出來。'
    };
  }

  // ---------- 其他元素：能量以「基態 = 0 eV」計，取 NIST 能階資料（四捨五入） ----------
  // col：畫能階圖時放在第幾欄（同一欄的能階為同一類型），groups：欄位上方的標題
  const L = (id, E, label, col) => ({ id, E, label, col });
  const N = (u, l, wl, I, name) => ({ u, l, wl, I, name: name || '' });
  const ELEMENTS = {
    H: buildHydrogen(),
    He: {
      key: 'He', name: '氦', full: '氦 (He)', ionE: 24.587, cols: ['S', 'P', 'D', 'S', 'P', 'D'], groups: [['單重態', 0, 2], ['三重態', 3, 5]],
      view: { min: 19.4, max: 24.9, ground: true }, color: '#ffd27a',
      levels: [L('g', 0, '1¹S', 0), L('2s1', 20.616, '2¹S', 0), L('2p1', 21.218, '2¹P', 1), L('3s1', 22.920, '3¹S', 0), L('3p1', 23.087, '3¹P', 1), L('3d1', 23.074, '3¹D', 2), L('4d1', 23.737, '4¹D', 2),
        L('2s3', 19.820, '2³S', 3), L('2p3', 20.964, '2³P', 4), L('3s3', 22.718, '3³S', 3), L('3d3', 23.074, '3³D', 5), L('4s3', 23.594, '4³S', 3), L('4d3', 23.736, '4³D', 5)],
      lines: [N('3d3', '2p3', 587.6, 1, 'D₃ 黃線'), N('3d1', '2p1', 667.8, 0.45), N('3s3', '2p3', 706.5, 0.35), N('3p1', '2s1', 501.6, 0.35), N('4s3', '2p3', 471.3, 0.15),
        N('4d3', '2p3', 447.1, 0.4), N('4d1', '2p1', 492.2, 0.15), N('3s1', '2p1', 728.1, 0.15), N('2p3', '2s3', 1083.0, 0.8), N('2p1', 'g', 58.43, 0.8), N('3p1', 'g', 53.7, 0.4)],
      about: '基態和第一激發態相差將近 20 eV，所以要很高的能量才能讓氦發光。'
    },
    Na: {
      key: 'Na', name: '鈉', full: '鈉 (Na)', ionE: 5.139, cols: ['S', 'P', 'P', 'D'], view: { min: -0.25, max: 5.4 }, color: '#ffc23a',
      levels: [L('g', 0, '3s', 0), L('3p1', 2.102, '3p₁/₂', 1), L('3p3', 2.104, '3p₃/₂', 2), L('4s', 3.191, '4s', 0), L('3d', 3.617, '3d', 3), L('4p', 3.753, '4p', 1), L('5s', 4.116, '5s', 0), L('4d', 4.284, '4d', 3)],
      lines: [N('3p3', 'g', 589.0, 1, 'D₂'), N('3p1', 'g', 589.6, 0.6, 'D₁'), N('4p', 'g', 330.3, 0.3), N('4s', '3p3', 1138.2, 0.3), N('3d', '3p3', 818.3, 0.35), N('4d', '3p3', 568.8, 0.12), N('5s', '3p3', 615.4, 0.1)],
      about: '最亮的黃光（589.0、589.6 nm）是電子從 3p 回到基態，兩條線靠得非常近，叫鈉雙線。'
    },
    Hg: {
      key: 'Hg', name: '汞', full: '汞 (Hg)', ionE: 10.438, cols: ['S', 'P', 'D', 'S', 'P', 'P', 'P', 'D'], groups: [['單重態', 0, 2], ['三重態', 3, 7]],
      view: { min: -0.4, max: 11 }, color: '#7ff0ff',
      levels: [L('g', 0, '6¹S', 0), L('6p1', 6.704, '6¹P', 1), L('6d1', 8.852, '6¹D', 2), L('6p30', 4.667, '6³P₀', 4), L('6p31', 4.886, '6³P₁', 5), L('6p32', 5.461, '6³P₂', 6), L('7s3', 7.730, '7³S', 3), L('6d3', 8.844, '6³D', 7)],
      lines: [N('7s3', '6p32', 546.1, 1, '綠線'), N('7s3', '6p31', 435.8, 0.9, '藍線'), N('7s3', '6p30', 404.7, 0.5, '紫線'), N('6d1', '6p1', 577.0, 0.45), N('6d3', '6p1', 579.1, 0.5),
        N('6p31', 'g', 253.7, 1, '殺菌燈的紫外線'), N('6p1', 'g', 184.9, 0.6)],
      about: '日光燈、殺菌燈裡都有汞蒸氣；最強的 253.7 nm 是紫外線，眼睛看不到。'
    },
    Ne: {
      key: 'Ne', name: '氖', full: '氖 (Ne)', ionE: 21.565, cols: ['', '', '', '', '', '', '', '', '', ''], groups: [['1s 組（較低）', 0, 3], ['2p 組（較高）', 4, 9]],
      view: { min: 16.4, max: 19.2, ground: true }, color: '#ff6a4d',
      levels: [L('g', 0, '基態', 0), L('1s5', 16.619, '1s₅', 0), L('1s4', 16.671, '1s₄', 1), L('1s3', 16.716, '1s₃', 2), L('1s2', 16.848, '1s₂', 3),
        L('2p10', 18.382, '2p₁₀', 4), L('2p9', 18.555, '2p₉', 5), L('2p8', 18.576, '2p₈', 6), L('2p6', 18.637, '2p₆', 7), L('2p2', 18.726, '2p₂', 8), L('2p1', 18.966, '2p₁', 9)],
      lines: [N('2p9', '1s5', 640.2, 1), N('2p8', '1s4', 650.7, 0.7), N('2p6', '1s5', 614.3, 0.6), N('2p1', '1s2', 585.2, 0.8), N('2p2', '1s2', 659.9, 0.45), N('2p10', '1s5', 703.2, 0.5),
        N('2p10', '1s4', 724.5, 0.3), N('2p1', '1s4', 540.1, 0.25), N('1s4', 'g', 74.4, 0.7), N('1s2', 'g', 73.6, 0.6)],
      about: '霓虹燈的橘紅色就是這一大群紅、橙色譜線；這裡只列出代表性的幾條。'
    }
  };
  // 只用在太陽光譜比對（不做能階圖）
  const EXTRA = {
    Ca: { key: 'Ca', name: '鈣離子', full: '鈣離子 (Ca⁺)', color: '#c69bff', lines: [{ wl: 393.4, I: 1 }, { wl: 396.8, I: 0.9 }] },
    Mg: { key: 'Mg', name: '鎂', full: '鎂 (Mg)', color: '#9fffa8', lines: [{ wl: 516.7, I: 0.6 }, { wl: 517.3, I: 0.8 }, { wl: 518.4, I: 1 }] },
    Fe: { key: 'Fe', name: '鐵', full: '鐵 (Fe)', color: '#d0d0d0', lines: [{ wl: 527.0, I: 1 }, { wl: 430.8, I: 0.9 }, { wl: 438.4, I: 0.8 }, { wl: 495.8, I: 0.5 }] },
    O2: { key: 'O2', name: '氧分子', full: '氧分子 (O₂)', color: '#9ad7ff', lines: [{ wl: 759.4, I: 1 }, { wl: 686.7, I: 0.8 }] }
  };
  const ORDER = ['H', 'He', 'Na', 'Hg', 'Ne'];

  const levelOf = (el, id) => el.levels.find(x => x.id === id);
  const ground = el => el.levels.reduce((a, b) => (b.E < a.E ? b : a));
  const deltaE = (el, line) => levelOf(el, line.u).E - levelOf(el, line.l).E;
  const linesDown = (el, id) => el.lines.filter(x => x.u === id);
  const linesUp = (el, id) => el.lines.filter(x => x.l === id);
  const visibleLines = el => el.lines.filter(x => band(x.wl) === 'visible');
  const isGround = (el, id) => ground(el).id === id;

  // 光子打到「目前在 levelId 的電子」：能量剛好等於某個能階差才會被吸收；超過游離能就把電子打出原子
  function absorb(el, levelId, E, tol = 0.02) {
    const cur = levelOf(el, levelId);
    if (!cur || !(E > 0)) return { type: 'pass' };
    const ionize = el.ionE - cur.E;
    if (E >= ionize - 1e-9) return { type: 'ionize', threshold: ionize, excess: E - ionize };
    let best = null;
    for (const line of linesUp(el, levelId)) {
      const d = Math.abs(deltaE(el, line) - E);
      if (d <= tol && (!best || d < best.d)) best = { d, line };
    }
    if (best) return { type: 'excite', line: best.line, to: best.line.u };
    return { type: 'pass', threshold: ionize };
  }

  // 克希荷夫三種光譜：source 光源開關、temp 氣體狀態（none 沒有氣體／room 室溫／warm 高溫但比光源冷／hot 加熱或放電發光）、view 正面或側面
  function bench(el, { source, temp, view }) {
    const out = { continuum: 0, lines: [] };
    const vis = el ? visibleLines(el) : [];
    if (view === 'front' && source) out.continuum = 1;
    if (!el || temp === 'none') return out;
    const absorbs = line => temp === 'warm' || (temp === 'room' && isGround(el, line.l));
    if (temp === 'hot') { vis.forEach(line => out.lines.push({ wl: line.wl, kind: 'bright', s: line.I })); return out; }
    if (!source) return out;
    vis.filter(absorbs).forEach(line => out.lines.push(view === 'front' ? { wl: line.wl, kind: 'dark', s: 0.92 } : { wl: line.wl, kind: 'bright', s: 0.35 * line.I + 0.15 }));
    return out;
  }

  // 放電管：很多原子被電子撞擊，隨機激發後一路往下躍遷；回傳這一次放出的譜線
  function cascade(el, rng = Math.random) {
    const g = ground(el), uppers = el.levels.filter(x => x.id !== g.id && linesDown(el, x.id).length);
    const w = uppers.map(x => el.bohr ? 1 / Math.pow(x.n, 3) : 1);
    let r = rng() * w.reduce((a, b) => a + b, 0), cur = uppers[uppers.length - 1];
    for (let i = 0; i < uppers.length; i++) { r -= w[i]; if (r <= 0) { cur = uppers[i]; break; } }
    const emitted = [];
    for (let guard = 0; guard < 10; guard++) {
      const down = linesDown(el, cur.id);
      if (!down.length) break;
      const ws = down.map(x => x.I);
      let q = rng() * ws.reduce((a, b) => a + b, 0), pick = down[down.length - 1];
      for (let i = 0; i < down.length; i++) { q -= ws[i]; if (q <= 0) { pick = down[i]; break; } }
      emitted.push(pick); cur = levelOf(el, pick.l);
    }
    return emitted;
  }

  // ---------- 太陽光譜的夫朗和斐暗線（空氣中波長 nm） ----------
  const FRAUNHOFER = [
    { mark: 'K', wl: 393.4, by: 'Ca', s: 1 }, { mark: 'H', wl: 396.8, by: 'Ca', s: 1 }, { mark: 'h', wl: 410.2, by: 'H', s: 0.6 },
    { mark: 'G', wl: 430.8, by: 'Fe', s: 0.8 }, { mark: '', wl: 434.0, by: 'H', s: 0.6 }, { mark: '', wl: 438.4, by: 'Fe', s: 0.6 },
    { mark: 'F', wl: 486.1, by: 'H', s: 0.85 }, { mark: '', wl: 495.8, by: 'Fe', s: 0.45 }, { mark: 'b', wl: 516.7, by: 'Mg', s: 0.55 }, { mark: '', wl: 517.3, by: 'Mg', s: 0.65 }, { mark: '', wl: 518.4, by: 'Mg', s: 0.7 },
    { mark: 'E', wl: 527.0, by: 'Fe', s: 0.6 }, { mark: 'D₂', wl: 589.0, by: 'Na', s: 0.9 }, { mark: 'D₁', wl: 589.6, by: 'Na', s: 0.85 },
    { mark: 'C', wl: 656.3, by: 'H', s: 0.9 }, { mark: 'B', wl: 686.7, by: 'O2', s: 0.8, earth: true }, { mark: 'A', wl: 759.4, by: 'O2', s: 0.9, earth: true }
  ];
  const SUN_ELEMENTS = ['H', 'Na', 'Ca', 'Mg', 'Fe', 'O2'];
  const anyElement = key => ELEMENTS[key] || EXTRA[key];
  // 某元素的譜線有沒有對到太陽光譜的暗線（誤差 0.6 nm 內）
  function sunMatches(key) {
    const el = anyElement(key); if (!el) return [];
    const vis = (el.levels ? visibleLines(el) : el.lines).map(x => x.wl);
    return FRAUNHOFER.filter(f => vis.some(wl => Math.abs(wl - f.wl) <= 0.6));
  }

  // ---------- 神秘光譜 ----------
  function mystery(rng = Math.random, count = 1, pool = ORDER) {
    const bag = pool.slice(), pick = [];
    while (pick.length < count && bag.length) pick.push(bag.splice(Math.floor(rng() * bag.length), 1)[0]);
    return pick.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  }
  function mysteryLines(keys) { return keys.flatMap(k => visibleLines(ELEMENTS[k]).map(line => ({ wl: line.wl, kind: 'bright', s: line.I, el: k }))); }
  function checkMystery(answer, truth) {
    const a = new Set(answer), t = new Set(truth);
    const missing = [...t].filter(k => !a.has(k)), extra = [...a].filter(k => !t.has(k));
    return { ok: !missing.length && !extra.length, missing, extra };
  }

  // ---------- 波長 → 顏色（Bruton 演算法，邊緣漸暗） ----------
  function rgb(wl) {
    let r = 0, g = 0, b = 0;
    if (wl >= 380 && wl < 440) { r = -(wl - 440) / 60; b = 1; }
    else if (wl >= 440 && wl < 490) { g = (wl - 440) / 50; b = 1; }
    else if (wl >= 490 && wl < 510) { g = 1; b = -(wl - 510) / 20; }
    else if (wl >= 510 && wl < 580) { r = (wl - 510) / 70; g = 1; }
    else if (wl >= 580 && wl < 645) { r = 1; g = -(wl - 645) / 65; }
    else if (wl >= 645 && wl <= 780) { r = 1; }
    let f = 1;
    if (wl < 420) f = 0.3 + 0.7 * (wl - 380) / 40; else if (wl > 750) f = 0.3 * (780 - wl) / 30; else if (wl > 700) f = 0.3 + 0.7 * (750 - wl) / 50;
    if (wl < 380 || wl > 780) f = 0;
    const c = v => Math.round(255 * Math.pow(Math.max(0, v * f), 0.8));
    return [c(r), c(g), c(b)];
  }
  // 看不見的光用假色：紫外線偏紫灰、紅外線偏暗紅
  function displayRGB(wl) { const b = band(wl); return b === 'uv' ? [176, 150, 255] : b === 'ir' ? [255, 120, 100] : rgb(wl); }

  const api = { HC, AIR, VISIBLE, RY_H, ELEMENTS, EXTRA, ORDER, FRAUNHOFER, SUN_ELEMENTS, wavelengthFromEnergy, energyFromWavelength, band, bandName, seriesName,
    levelOf, ground, deltaE, linesDown, linesUp, visibleLines, isGround, absorb, bench, cascade, anyElement, sunMatches, mystery, mysteryLines, checkMystery, rgb, displayRGB };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SpectrumCore = api;
})(typeof window === 'undefined' ? globalThis : window);
