/* 光電效應的物理模型：無 DOM，可在 Node 中測試。
   能量 eV、波長 nm、頻率以 10¹⁴ Hz 為單位、功率 μW、電流 nA、電壓 V（陽極對陰極）。 */
(function (root) {
  'use strict';
  const HC = 1239.84;          // h·c（eV·nm）
  const H = 6.626e-34;         // 普朗克常數（J·s）
  const E_CHARGE = 1.602e-19;  // 基本電荷（C）
  const C_LIGHT = 2.998e8;     // 光速（m/s）
  const YIELD = 1e-3;          // 量子效率：約 1000 個光子才打出 1 個電子（示意值）
  const COLLECT0 = 0.55;       // 電壓為 0 時，飛出的電子約有這麼多比例打到陽極
  const V_SAT = 1.2;           // 正向電壓的「收集」特徵電壓（V）

  // 功函數取常見教科書／手冊的近似值
  const METALS = [
    { key: 'Cs', name: '銫', phi: 2.1, color: '#e7c77a' },
    { key: 'Na', name: '鈉', phi: 2.3, color: '#d9dde2' },
    { key: 'Ca', name: '鈣', phi: 2.9, color: '#cfd6cf' },
    { key: 'Zn', name: '鋅', phi: 4.3, color: '#b7c3cf' },
    { key: 'Cu', name: '銅', phi: 4.7, color: '#d48a5a' },
    { key: 'Pt', name: '鉑', phi: 5.6, color: '#e4e4ea' }
  ];
  const metal = key => METALS.find(m => m.key === key) || METALS[1];

  const photonEnergy = wl => HC / wl;                    // eV
  const frequency = wl => C_LIGHT / (wl * 1e-9) / 1e14;  // 10¹⁴ Hz
  const thresholdWavelength = phi => HC / phi;           // nm
  const thresholdFrequency = phi => phi * E_CHARGE / H / 1e14;
  const band = wl => wl < 380 ? '紫外線' : wl > 750 ? '紅外線' : '可見光';
  // 每秒光子數
  const photonRate = (P, wl) => (P * 1e-6) / (photonEnergy(wl) * E_CHARGE);
  // 最大動能與停止電壓（光子說）
  const kmax = (wl, phi) => Math.max(0, photonEnergy(wl) - phi);
  const stopping = (wl, phi) => kmax(wl, phi);
  const emits = (wl, phi) => photonEnergy(wl) > phi;
  // 飽和電流（nA）：每秒打出的電子數 × e
  const saturation = (P, wl, phi) => emits(wl, phi) ? YIELD * photonRate(P, wl) * E_CHARGE * 1e9 : 0;

  // 反向電壓擋下的比例：電子動能 K 在 0～Kmax 均勻分布、垂直分量比例 u 在 0～1 均勻分布，
  // 「垂直方向動能 K·u 大於 eVr」的機率 = 1 − x + x ln x（x = Vr ／ Vs）
  function passFraction(x) { if (x <= 0) return 1; if (x >= 1) return 0; return 1 - x + x * Math.log(x); }
  function collectFraction(V) { return V <= 0 ? COLLECT0 : COLLECT0 + (1 - COLLECT0) * (1 - Math.exp(-V / V_SAT)); }
  // 光電流（nA），V 為陽極相對陰極的電壓
  function current(V, P, wl, phi, Ks) {
    const Is = saturation(P, wl, phi); if (!Is) return 0;
    const vs = Ks === undefined ? stopping(wl, phi) : Ks;
    if (V >= 0) return Is * collectFraction(V);
    return Is * COLLECT0 * passFraction(-V / vs);
  }
  function sweep(P, wl, phi, from = -8, to = 10, n = 181) {
    const pts = []; for (let i = 0; i < n; i++) { const V = from + (to - from) * i / (n - 1); pts.push([V, current(V, P, wl, phi)]); } return pts;
  }

  // 停止電壓的量測判定：電流要剛好歸零（反向電壓不能加過頭）
  function judgeStop(V, wl, phi, tol = 0.05) {
    if (!emits(wl, phi)) return { ok: false, why: 'none' };
    const vs = stopping(wl, phi);
    if (-V < vs - 1e-9) return { ok: false, why: 'flowing' };
    if (-V > vs + tol) return { ok: false, why: 'over' };
    return { ok: true, vs: -V };
  }

  // 最小平方法直線
  function fitLine(points) {
    const n = points.length; if (n < 2) return null;
    let sx = 0, sy = 0, sxx = 0, sxy = 0;
    points.forEach(([x, y]) => { sx += x; sy += y; sxx += x * x; sxy += x * y; });
    const d = n * sxx - sx * sx; if (Math.abs(d) < 1e-12) return null;
    const slope = (n * sxy - sx * sy) / d, intercept = (sy - slope * sx) / n;
    return { slope, intercept, n };
  }
  // 停止電壓（V）對頻率（10¹⁴ Hz）的斜率 → h（J·s）
  const planckFromSlope = slope => slope * E_CHARGE / 1e14;

  // ---------- 古典波動說的預測（示意）：能量連續、慢慢累積，和頻率無關 ----------
  const WAVE_RATE = 0.015;  // 每 μW 每秒，一個電子累積到的能量（eV）
  const WAVE_K = 0.03;      // 波動說：電子動能和光強度成正比（eV／μW）
  const waveDelay = (P, phi) => P > 0 ? phi / (WAVE_RATE * P) : Infinity;
  const waveKmax = P => WAVE_K * P;

  const api = { HC, H, E_CHARGE, YIELD, COLLECT0, METALS, metal, photonEnergy, frequency, thresholdWavelength, thresholdFrequency, band, photonRate, kmax, stopping, emits, saturation,
    passFraction, collectFraction, current, sweep, judgeStop, fitLine, planckFromSlope, waveDelay, waveKmax };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.PhotoCore = api;
})(typeof window === 'undefined' ? globalThis : window);
