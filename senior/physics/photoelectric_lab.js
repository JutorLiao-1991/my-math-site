(() => {
  'use strict';
  const P = PhotoCore, Lab = ScienceLab, $ = id => document.getElementById(id), esc = Lab.esc;
  const canvas = $('photo'), ctx = canvas.getContext('2d');
  const AR = 1.1;
  const C = { bg: '#07111d', glass: 'rgba(170,210,255,0.22)', wire: '#8fa6bb', text: '#d7e6f3', muted: '#93a9bc', dim: '#5f7489', yellow: '#ffd866', e: '#6cdcff', good: '#5cdd9c', bad: '#ff7b8a', grid: '#1d3247' };
  const METAL_COLOR = { Cs: '#ffb347', Na: '#ffd84d', Ca: '#9be37a', Zn: '#6cb4ff', Cu: '#ff7f50', Pt: '#d59bff' };
  let W = 880, H = 800, fs = 14;

  // ---------- 狀態 ----------
  const DEF = { metal: 'Na', wl: 400, P: 50, V: 0 };
  let S = { ...DEF };
  let topic = 'tube', modeName = 'free', guide = null, playing = true, slow = false, last = 0;
  let series = [], stops = {}, sweepAnim = null, stopMsg = '';
  const log = []; const record = e => log.push({ ...e, at: performance.now() });
  const newSim = model => ({ model, photons: [], electrons: [], acc: 0, t: 0, hits: 0, flash: 0, charge: [0, 0, 0, 0, 0, 0], firstAt: null });
  let simMain = newSim('photon'), simWave = newSim('wave'), simPhoton = newSim('photon');
  const phi = () => P.metal(S.metal).phi;

  // ---------- 小工具 ----------
  function fit() {
    const w = Math.max(280, Math.round(canvas.clientWidth || 640)), h = Math.round(w / AR), dpr = Math.min(3, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    W = w; H = h; fs = Math.max(10.5, Math.min(18, W / 34)) * (document.body.classList.contains('projection') ? 1.2 : 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const font = (k = 1, bold = false) => `${bold ? '700 ' : ''}${Math.round(fs * k)}px system-ui,'Microsoft JhengHei',sans-serif`;
  function text(s, x, y, color = C.text, k = 1, align = 'left', bold = false) { ctx.fillStyle = color; ctx.font = font(k, bold); ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y); }
  function line(x1, y1, x2, y2, color, w = 1, dash = []) { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]); }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  function rgbOf(wl) {
    if (wl < 380) return [176, 150, 255]; if (wl > 750) return [255, 120, 100];
    let r = 0, g = 0, b = 0;
    if (wl < 440) { r = -(wl - 440) / 60; b = 1; } else if (wl < 490) { g = (wl - 440) / 50; b = 1; } else if (wl < 510) { g = 1; b = -(wl - 510) / 20; } else if (wl < 580) { r = (wl - 510) / 70; g = 1; } else if (wl < 645) { r = 1; g = -(wl - 645) / 65; } else r = 1;
    let f = wl < 420 ? 0.3 + 0.7 * (wl - 380) / 40 : wl > 700 ? 0.3 + 0.7 * (750 - wl) / 50 : 1;
    const c = v => Math.round(255 * Math.pow(v * f, 0.8)); return [c(r), c(g), c(b)];
  }
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const lightColor = (wl, a = 1) => css(rgbOf(wl), a);
  const sup = n => String(n).replace(/-/g, '⁻').replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
  const sci = (x, d = 1) => { if (!x) return '0'; const e = Math.floor(Math.log10(Math.abs(x))); return `${(x / Math.pow(10, e)).toFixed(d)}×10${sup(e)}`; };
  const fmtV = v => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2);
  const fmtI = i => i >= 100 ? i.toFixed(0) : i >= 10 ? i.toFixed(1) : i.toFixed(2);

  // =====================================================================
  // 光電管模擬（光子說／波動說）
  // =====================================================================
  const CV = 0.8; // 速度尺度：1 eV 的電子每秒跨過 0.8 個極板間距
  function geom(r) {
    const x = r.x, y = r.y, w = r.w, h = r.h;
    return { r, cx: x + w * 0.27, ax: x + w * 0.73, top: y + h * 0.2, bot: y + h * 0.6, lampX: x + w * 0.5, lampY: y + h * 0.07, tubeY: y + h * 0.12, tubeB: y + h * 0.68, wireY: y + h * 0.86, pw: Math.max(6, w * 0.022) };
  }
  function current(sim) {
    if (sim.model === 'wave') { if (sim.firstAt === null) return 0; return P.current(S.V, S.P, S.wl, 0, P.waveKmax(S.P)); }
    return P.current(S.V, S.P, S.wl, phi());
  }
  function stepSim(sim, g, dt) {
    sim.t += dt; sim.flash = Math.max(0, sim.flash - dt);
    const gap = g.ax - g.cx - g.pw;
    if (sim.model === 'photon') {
      // 光子：數量和「每秒光子數」成正比（畫面只畫出一小部分）
      const rate = S.P <= 0 ? 0 : Math.min(45, 0.33 * S.P * (S.wl / 400));
      sim.acc += rate * dt;
      while (sim.acc >= 1) { sim.acc -= 1; const ty = g.top + 8 + Math.random() * (g.bot - g.top - 16); sim.photons.push({ x: g.lampX, y: g.lampY, tx: g.cx + g.pw / 2, ty, k: 0 }); }
      sim.photons.forEach(p => { p.k += dt / 0.55; });
      sim.photons = sim.photons.filter(p => {
        if (p.k < 1) return true;
        if (P.emits(S.wl, phi())) { emit(sim, g, p.ty, Math.random() * P.kmax(S.wl, phi())); if (sim.firstAt === null) sim.firstAt = sim.t; }
        else sim.sparks = (sim.sparks || []).concat([{ x: p.tx, y: p.ty, t: 0.3 }]);
        return false;
      });
    } else if (S.P > 0) {
      // 波動說：每個表面電子連續吸收能量，累積到功函數才飛出；飛出的動能和光強度成正比
      const rate = 0.015 * S.P;
      sim.charge = sim.charge.map((c, i) => {
        c += rate * dt * (0.9 + 0.2 * ((i * 37) % 10) / 10);
        if (c >= phi()) { const y = g.top + (i + 0.5) / 6 * (g.bot - g.top); emit(sim, g, y, P.waveKmax(S.P) * (0.85 + Math.random() * 0.15)); if (sim.firstAt === null) sim.firstAt = sim.t; return 0; }
        return c;
      });
    }
    if (sim.sparks) { sim.sparks.forEach(s => s.t -= dt); sim.sparks = sim.sparks.filter(s => s.t > 0); }
    // 電子：垂直極板方向受電場加速（V > 0 往陽極加速，V < 0 減速被拉回）
    const a = CV * CV * S.V / 2;
    sim.electrons.forEach(e => {
      if (e.dead) { e.fade -= dt; return; }
      e.vs += a * dt; e.s += e.vs * dt; e.y += e.vy * dt * gap;
      if (e.s >= 1) { e.dead = true; e.fade = 0.15; e.s = 1; sim.hits++; sim.flash = 0.18; }
      else if (e.s <= 0 && e.vs < 0) { e.dead = true; e.fade = 0.4; e.s = 0; e.back = true; }
      else if (e.y < g.top - 18 || e.y > g.bot + 18) { e.dead = true; e.fade = 0.3; }
    });
    sim.electrons = sim.electrons.filter(e => !e.dead || e.fade > 0);
    if (sim.electrons.length > 260) sim.electrons.splice(0, sim.electrons.length - 260);
  }
  function emit(sim, g, y, K) {
    const u = Math.random(), sign = Math.random() < 0.5 ? -1 : 1;
    sim.electrons.push({ s: 0.002, y, vs: CV * Math.sqrt(Math.max(0, K * u)), vy: sign * CV * Math.sqrt(Math.max(0, K * (1 - u))), dead: false });
  }
  function drawTube(sim, r, title) {
    const g = geom(r), gap = g.ax - g.cx - g.pw, k = r.w < 360 ? 0.82 : 1, m = P.metal(S.metal);
    if (title) text(title, r.x + 8, r.y + fs * 1.0, sim.model === 'wave' ? '#ffb4a8' : C.good, 0.78 * k, 'left', true);
    // 玻璃真空管
    rr(r.x + r.w * 0.1, g.tubeY, r.w * 0.8, g.tubeB - g.tubeY, Math.min(40, r.w * 0.08)); ctx.fillStyle = 'rgba(120,170,220,0.06)'; ctx.fill(); ctx.strokeStyle = C.glass; ctx.lineWidth = 1.5; ctx.stroke();
    // 光源
    const lc = rgbOf(S.wl), on = S.P > 0;
    ctx.save(); if (on) { ctx.shadowColor = css(lc); ctx.shadowBlur = 14; } ctx.fillStyle = on ? css(lc) : '#33465a'; ctx.beginPath(); ctx.arc(g.lampX, g.lampY, Math.max(5, r.w * 0.022), 0, 7); ctx.fill(); ctx.restore();
    text(`${S.wl} nm${S.wl < 380 ? '（紫外線，假色）' : S.wl > 750 ? '（紅外線，假色）' : ''}`, g.lampX + r.w * 0.04, g.lampY + fs * 0.35, C.muted, 0.72 * k);
    if (sim.model === 'wave' && on) {
      // 連續的波：一道道波前從光源傳到陰極
      for (let i = 0; i < 7; i++) {
        const f = ((sim.t * 0.9 + i / 7) % 1);
        const x = g.lampX + (g.cx + g.pw / 2 - g.lampX) * f, y = g.lampY + ((g.top + g.bot) / 2 - g.lampY) * f, len = (g.bot - g.top) * 0.5 * f + 6;
        const ang = Math.atan2((g.top + g.bot) / 2 - g.lampY, g.cx - g.lampX) + Math.PI / 2;
        line(x - Math.cos(ang) * len, y - Math.sin(ang) * len, x + Math.cos(ang) * len, y + Math.sin(ang) * len, css(lc, 0.25 + 0.5 * Math.min(1, S.P / 60)), 2);
      }
    }
    // 極板
    ctx.fillStyle = m.color; ctx.fillRect(g.cx - g.pw / 2, g.top, g.pw, g.bot - g.top);
    ctx.fillStyle = '#8b9aa8'; ctx.fillRect(g.ax - g.pw / 2, g.top, g.pw, g.bot - g.top);
    text(`陰極（${m.name}）`, g.cx, g.bot + fs * 1.15, C.text, 0.72 * k, 'center'); text('陽極', g.ax, g.bot + fs * 1.15, C.text, 0.72 * k, 'center');
    // 光子
    sim.photons.forEach(p => {
      const x = g.lampX + (p.tx - g.lampX) * p.k, y = g.lampY + (p.ty - g.lampY) * p.k, ang = Math.atan2(p.ty - g.lampY, p.tx - g.lampX), L = Math.max(14, r.w * 0.05);
      ctx.strokeStyle = css(lc); ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i <= 16; i++) { const t = i / 16, d = -L + t * L, off = Math.sin(t * Math.PI) * 4 * Math.sin(t * 5 * Math.PI * 2 * (400 / S.wl)); const px = x + Math.cos(ang) * d - Math.sin(ang) * off, py = y + Math.sin(ang) * d + Math.cos(ang) * off; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke();
    });
    (sim.sparks || []).forEach(s => { ctx.fillStyle = `rgba(255,255,255,${s.t / 0.3 * 0.7})`; ctx.beginPath(); ctx.arc(s.x + 3, s.y, 3, 0, 7); ctx.fill(); });
    // 波動說：表面電子的能量條
    if (sim.model === 'wave') text('累積的能量', g.cx - g.pw / 2 - r.w * 0.05 - 4, g.top - 5, '#ff9c8c', 0.58 * k, 'center');
    if (sim.model === 'wave') sim.charge.forEach((c, i) => {
      const y = g.top + (i + 0.5) / 6 * (g.bot - g.top), bw = r.w * 0.09, f = Math.min(1, c / phi());
      ctx.fillStyle = '#1b2d40'; ctx.fillRect(g.cx - g.pw / 2 - bw - 4, y - 3, bw, 6); ctx.fillStyle = f > 0.9 ? C.yellow : '#ff9c8c'; ctx.fillRect(g.cx - g.pw / 2 - bw - 4, y - 3, bw * f, 6);
      ctx.fillStyle = C.e; ctx.beginPath(); ctx.arc(g.cx + g.pw / 2 + 3 + Math.sin(sim.t * 20 + i) * Math.min(3, S.P / 30), y, 3, 0, 7); ctx.fill();
    });
    // 電子
    sim.electrons.forEach(e => {
      const x = g.cx + g.pw / 2 + e.s * gap, a = e.dead ? Math.max(0, e.fade / 0.4) : 1;
      ctx.fillStyle = e.back ? `rgba(255,150,140,${a})` : `rgba(108,220,255,${a})`; ctx.beginPath(); ctx.arc(x, e.y, Math.max(2.5, r.w * 0.009), 0, 7); ctx.fill();
    });
    // 電場方向
    if (Math.abs(S.V) > 0.05) { const y = g.tubeB - (g.tubeB - g.bot) * 0.35, x1 = g.cx + gap * 0.3, x2 = g.cx + gap * 0.7; const toAnode = S.V > 0; text(toAnode ? '電子被拉向陽極 →' : '← 電子被推回陰極', (x1 + x2) / 2 + g.pw / 2, y, toAnode ? C.good : '#ff9c8c', 0.66 * k, 'center'); }
    // 電路：電源與電流計
    const yW = g.wireY, I = current(sim);
    line(g.cx, g.bot, g.cx, yW, C.wire, 2); line(g.ax, g.bot, g.ax, yW, C.wire, 2);
    const bx = r.x + r.w * 0.4, mx = r.x + r.w * 0.62, mr = Math.max(12, r.w * 0.05);
    line(g.cx, yW, bx - 8, yW, C.wire, 2); line(bx + 8, yW, mx - mr, yW, C.wire, 2); line(mx + mr, yW, g.ax, yW, C.wire, 2);
    // 電源（長線為正極）：V > 0 表示陽極接正極
    const longLeft = S.V < 0; line(bx - 6, yW - (longLeft ? 14 : 8), bx - 6, yW + (longLeft ? 14 : 8), '#e8f2fb', 2.5); line(bx + 6, yW - (longLeft ? 8 : 14), bx + 6, yW + (longLeft ? 8 : 14), '#e8f2fb', 2.5);
    text(longLeft ? '+ −' : '− +', bx, yW - 16, C.muted, 0.62 * k, 'center');
    text(`電壓 ${fmtV(S.V)} V`, bx, yW + fs * 1.6, Math.abs(S.V) < 0.005 ? C.muted : S.V > 0 ? C.good : '#ff9c8c', 0.72 * k, 'center', true);
    // 電流計
    ctx.fillStyle = '#132538'; ctx.beginPath(); ctx.arc(mx, yW, mr, 0, 7); ctx.fill(); ctx.strokeStyle = sim.flash > 0 ? C.yellow : '#7f9ab2'; ctx.lineWidth = 2; ctx.stroke();
    const full = Math.max(1, P.saturation(100, 400, 0)), ang = -Math.PI * 0.8 + Math.min(1, I / full * 2.2) * Math.PI * 0.6;
    line(mx, yW + mr * 0.4, mx + Math.cos(ang) * mr * 0.85, yW + mr * 0.4 + Math.sin(ang) * mr * 0.85, '#ff9c8c', 2);
    text('A', mx, yW + mr * 0.25, C.dim, 0.6 * k, 'center');
    text(`${fmtI(I)} nA`, mx, yW + fs * 1.6, I > 0 ? C.yellow : C.muted, 0.72 * k, 'center', true);
  }

  // =====================================================================
  // 圖表
  // =====================================================================
  function axes(rc, xr, yr, xlab, ylab, xticks, yticks, fmtY = v => v) {
    const L = rc.x + rc.w * 0.13, R = rc.x + rc.w * 0.96, T = rc.y + fs * 2.2, B = rc.y + rc.h - fs * 2.4;
    const X = v => L + (v - xr[0]) / (xr[1] - xr[0]) * (R - L), Y = v => B - (v - yr[0]) / (yr[1] - yr[0]) * (B - T);
    ctx.fillStyle = '#0b1826'; ctx.fillRect(L, T, R - L, B - T);
    xticks.forEach(v => { line(X(v), T, X(v), B, C.grid); text(String(v), X(v), B + fs * 1.0, C.muted, 0.66, 'center'); });
    yticks.forEach(v => { line(L, Y(v), R, Y(v), C.grid); text(fmtY(v), L - 5, Y(v) + fs * 0.25, C.muted, 0.66, 'right'); });
    if (xr[0] < 0 && xr[1] > 0) line(X(0), T, X(0), B, '#5b7590', 1.2);
    if (yr[0] < 0 && yr[1] > 0) line(L, Y(0), R, Y(0), '#5b7590', 1.2);
    text(xlab, (L + R) / 2, B + fs * 2.1, C.text, 0.72, 'center'); text(ylab, L, T - fs * 0.55, C.text, 0.72, 'left');
    return { L, R, T, B, X, Y };
  }
  const niceMax = v => { if (v <= 0) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))), n = v / e; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * e; };
  const seriesColor = s => lightColor(s.wl);
  function drawIV(rc) {
    const live = P.sweep(S.P, S.wl, phi(), -8, 10, 181);
    const maxI = Math.max(1e-6, ...live.map(p => p[1]), ...series.flatMap(s => s.pts.map(p => p[1])));
    const ym = niceMax(maxI * 1.1), yt = [0, ym / 2, ym];
    const a = axes(rc, [-8, 10], [0, ym], '電壓 V（陽極對陰極）', '光電流 I (nA)', [-8, -6, -4, -2, 0, 2, 4, 6, 8, 10], yt, v => fmtI(v));
    const path = (pts, color, w, dash) => { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.beginPath(); pts.forEach(([v, i], k) => k ? ctx.lineTo(a.X(v), a.Y(i)) : ctx.moveTo(a.X(v), a.Y(i))); ctx.stroke(); ctx.setLineDash([]); };
    series.forEach((s, i) => { path(s.pts, seriesColor(s), 2.4, s.dash); if (s.vs > 0) { line(a.X(-s.vs), a.B, a.X(-s.vs), a.B - 6, seriesColor(s), 2); } });
    if (!sweepAnim) path(live, 'rgba(255,255,255,0.35)', 1.2, [4, 4]);
    else { const k = Math.min(1, (performance.now() - sweepAnim.t0) / sweepAnim.dur); path(live.slice(0, Math.max(2, Math.round(k * live.length))), lightColor(S.wl), 2.4, []); }
    // 目前的工作點
    const I = current(simMain); ctx.fillStyle = C.yellow; ctx.beginPath(); ctx.arc(a.X(Math.max(-8, Math.min(10, S.V))), a.Y(I), 4.5, 0, 7); ctx.fill();
    // 圖例
    series.slice(-4).forEach((s, i) => { const y = a.T + fs * (1 + i * 1.05); line(a.L + 8, y - fs * 0.3, a.L + 26, y - fs * 0.3, seriesColor(s), 2.4, s.dash); text(`${s.wl} nm・${s.P} μW・${P.metal(s.metal).name}`, a.L + 30, y, C.text, 0.62); });
    if (!series.length) text('按「掃描並記錄」畫出一條 I–V 曲線', (a.L + a.R) / 2, a.T + fs * 1.2, C.muted, 0.7, 'center');
  }
  function drawPlanck(rc) {
    const a = axes(rc, [0, 20], [-6, 8], '頻率 f（×10¹⁴ Hz）', '停止電壓 Vs (V)', [0, 4, 8, 12, 16, 20], [-6, -4, -2, 0, 2, 4, 6, 8]);
    const fNow = P.frequency(S.wl); if (fNow <= 20) { line(a.X(fNow), a.T, a.X(fNow), a.B, 'rgba(255,216,102,0.5)', 1, [3, 3]); text('目前頻率', a.X(fNow), a.T + fs * 0.9, C.yellow, 0.6, 'center'); }
    Object.entries(stops).forEach(([key, pts]) => {
      const col = METAL_COLOR[key], f = P.fitLine(pts);
      if (f) { ctx.save(); ctx.beginPath(); ctx.rect(a.L, a.T, a.R - a.L, a.B - a.T); ctx.clip(); line(a.X(0), a.Y(f.intercept), a.X(20), a.Y(f.intercept + 20 * f.slope), col, 1.6, [6, 4]); ctx.restore(); }
      pts.forEach(([x, y]) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(a.X(x), a.Y(y), 4.5, 0, 7); ctx.fill(); });
    });
    let i = 0; Object.keys(stops).forEach(key => { const y = a.T + fs * (1 + i * 1.05); ctx.fillStyle = METAL_COLOR[key]; ctx.beginPath(); ctx.arc(a.L + 14, y - fs * 0.3, 4, 0, 7); ctx.fill(); text(`${P.metal(key).name}（${stops[key].length} 點）`, a.L + 24, y, C.text, 0.62); i++; });
    if (!Object.keys(stops).length) text('找到停止電壓後按「記錄停止電壓」，點會畫在這裡', (a.L + a.R) / 2, a.T + fs * 1.2, C.muted, 0.7, 'center');
  }
  function drawWaveStatus(rc) {
    const pad = rc.w * 0.04, half = (rc.w - pad * 3) / 2, y0 = rc.y + fs * 0.6;
    [[simWave, '波動說的預測'], [simPhoton, '實際實驗（光子說）']].forEach(([sim, name], i) => {
      const x = rc.x + pad + i * (half + pad), h = rc.h - fs * 1.2;
      rr(x, y0, half, h, 10); ctx.fillStyle = '#0d1b2b'; ctx.fill(); ctx.strokeStyle = i ? '#2f6b52' : '#6b3a3a'; ctx.stroke();
      let y = y0 + fs * 1.4; const lineH = fs * 1.35;
      text(name, x + 10, y, i ? C.good : '#ffb4a8', 0.8, 'left', true); y += lineH;
      if (i === 0) {
        const d = P.waveDelay(S.P, phi());
        text(`第一個電子：${S.P > 0 ? (sim.firstAt === null ? `要等約 ${d.toFixed(1)} 秒（已等 ${sim.t.toFixed(1)} 秒）` : `等了 ${sim.firstAt.toFixed(1)} 秒才出現`) : '沒有光'}`, x + 10, y, C.text, 0.68); y += lineH;
        text(`電子最大動能：${P.waveKmax(S.P).toFixed(2)} eV（光越強越大）`, x + 10, y, C.text, 0.68); y += lineH;
        text('任何顏色的光，只要夠強都會有電子', x + 10, y, C.muted, 0.64);
      } else {
        const ok = P.emits(S.wl, phi());
        text(`第一個電子：${!ok ? '永遠不會出現（光子能量不夠）' : S.P > 0 ? (sim.firstAt === null ? '等第一顆光子…' : `立刻（${sim.firstAt.toFixed(1)} 秒）`) : '沒有光'}`, x + 10, y, ok ? C.text : C.bad, 0.68); y += lineH;
        text(`電子最大動能：${P.kmax(S.wl, phi()).toFixed(2)} eV（和光強度無關）`, x + 10, y, C.text, 0.68); y += lineH;
        text(`只有波長短於 ${P.thresholdWavelength(phi()).toFixed(0)} nm 才會有電子`, x + 10, y, C.muted, 0.64);
      }
    });
  }

  // =====================================================================
  // 繪圖與動畫
  // =====================================================================
  function draw() {
    fit(); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    if (topic === 'wave') {
      drawTube(simWave, { x: 0, y: 0, w: W / 2, h: H * 0.62 }, '波動說');
      line(W / 2, H * 0.03, W / 2, H * 0.6, '#1f3347', 1);
      drawTube(simPhoton, { x: W / 2, y: 0, w: W / 2, h: H * 0.62 }, '實際');
      drawWaveStatus({ x: 0, y: H * 0.62, w: W, h: H * 0.38 });
    } else {
      drawTube(simMain, { x: 0, y: 0, w: W, h: H * 0.56 });
      const rc = { x: 0, y: H * 0.56, w: W, h: H * 0.44 };
      topic === 'tube' ? drawIV(rc) : drawPlanck(rc);
    }
    readout();
  }
  function tick(now) {
    if (!playing) { last = 0; return; }
    const dt = last ? Math.min(0.05, (now - last) / 1000) * (slow ? 0.25 : 1) : 0; last = now;
    if (topic === 'wave') { stepSim(simWave, geom({ x: 0, y: 0, w: W / 2, h: H * 0.62 }), dt); stepSim(simPhoton, geom({ x: W / 2, y: 0, w: W / 2, h: H * 0.62 }), dt); }
    else stepSim(simMain, geom({ x: 0, y: 0, w: W, h: H * 0.56 }), dt);
    if (sweepAnim) {
      const k = Math.min(1, (now - sweepAnim.t0) / sweepAnim.dur); S.V = +(-8 + 18 * k).toFixed(2); syncControls(false);
      if (k >= 1) finishSweep();
    }
    draw(); requestAnimationFrame(tick);
  }
  function setPlaying(v) { playing = v; $('play').textContent = playing ? '暫停' : '播放'; if (playing) { last = 0; requestAnimationFrame(tick); } else draw(); }

  // =====================================================================
  // 讀數
  // =====================================================================
  let readoutAt = 0;
  function readout(force) {
    const now = performance.now(); if (!force && now - readoutAt < 250) return; readoutAt = now;
    const m = P.metal(S.metal), E = P.photonEnergy(S.wl), ok = P.emits(S.wl, phi()), K = P.kmax(S.wl, phi());
    const sw = `<span class="swatch" style="background:${lightColor(S.wl)}"></span>`;
    const cards = [];
    cards.push(`<div class="card"><h3>光</h3>${sw}<b>${S.wl} nm</b>（${P.band(S.wl)}）<br>f = ${P.frequency(S.wl).toFixed(2)}×10¹⁴ Hz<br>光子能量 E = hf ≈ 1240／${S.wl} = <b>${E.toFixed(2)} eV</b><br>每秒光子數 ≈ ${sci(P.photonRate(S.P, S.wl))}</div>`);
    cards.push(`<div class="card"><h3>陰極：${esc(m.name)}</h3>功函數 φ = <b>${m.phi.toFixed(1)} eV</b><br>截止頻率 f₀ = ${P.thresholdFrequency(m.phi).toFixed(2)}×10¹⁴ Hz<br>截止波長 λ₀ ≈ 1240／${m.phi.toFixed(1)} = <b>${P.thresholdWavelength(m.phi).toFixed(0)} nm</b></div>`);
    if (topic === 'wave') {
      cards.push(`<div class="card wide"><table class="compare"><thead><tr><th>情況</th><th>波動說預測</th><th>實驗結果</th></tr></thead><tbody>
        <tr class="${!ok && S.P >= 60 ? 'now' : ''}"><th>頻率低於門檻、但光很強</th><td>夠強就會有電子</td><td class="no">完全沒有電子</td></tr>
        <tr class="${ok && S.P <= 10 ? 'now' : ''}"><th>光很弱</th><td>要等一段時間累積能量</td><td class="yes">立刻有電子，只是比較少</td></tr>
        <tr><th>光變強</th><td>電子動能變大</td><td class="yes">動能不變，電子數變多</td></tr>
        <tr><th>頻率變高</th><td>動能和頻率無關</td><td class="yes">動能變大：Kmax = hf − φ</td></tr></tbody></table>
        <p class="muted">波動說的數值只是示意：古典理論認為能量連續、平均分給表面的電子，所以弱光要「存」很久。愛因斯坦（1905）提出光子說：光的能量一份一份，一個光子把能量 hf 一次全交給一個電子。</p></div>`);
    } else {
      const I = current(simMain), Is = P.saturation(S.P, S.wl, phi());
      cards.push(`<div class="card"><h3>結果</h3>${ok ? `最大動能 Kmax = hf − φ = ${E.toFixed(2)} − ${m.phi.toFixed(1)} = <b>${K.toFixed(2)} eV</b><br>停止電壓 Vs = Kmax／e = <b>${K.toFixed(2)} V</b>` : `<span class="bad"><b>光子能量 ${E.toFixed(2)} eV 小於功函數，打不出電子。</b></span>光再強也一樣。`}<br>目前電流 <b>${fmtI(I)} nA</b>　飽和電流 ${fmtI(Is)} nA</div>`);
      if (topic === 'planck') {
        const rows = Object.entries(stops).map(([key, pts]) => { const f = P.fitLine(pts); return `<li>${esc(P.metal(key).name)}：${pts.length} 點${f ? `，斜率 ${f.slope.toFixed(3)} V／(10¹⁴ Hz)<br>h = 斜率 × e ≈ <b>${sci(P.planckFromSlope(f.slope), 2)} J·s</b>，截距 ${f.intercept.toFixed(2).replace('-', '−')} V（φ ≈ ${(-f.intercept).toFixed(2)} eV）` : '（至少要 2 點才畫得出直線）'}</li>`; });
        cards.push(`<div class="card wide"><h3>停止電壓量測</h3>${stopMsg ? `<p>${stopMsg}</p>` : ''}${rows.length ? `<ul>${rows.join('')}</ul><p class="muted">普朗克常數的公認值是 6.63×10⁻³⁴ J·s。</p>` : '<p class="muted">反向電壓慢慢加大，電流「剛好」歸零時按「記錄停止電壓」。至少用 3 種差很多的頻率。</p>'}</div>`);
      }
      cards.push(`<div class="card wide muted">畫面只畫出一小部分光子；實際上大約 1000 個光子才打出 1 個電子。飛出的電子動能從 0 到 Kmax 都有，所以加反向電壓時電流是慢慢減少的。</div>`);
    }
    $('readout').innerHTML = cards.join('');
  }

  // =====================================================================
  // 操作區
  // =====================================================================
  function buildControls() {
    const extra = topic === 'tube' ? `<div class="actions"><button type="button" class="primary" id="sweep">掃描並記錄 I–V 曲線</button><button type="button" id="clear">清除圖表</button></div>`
      : topic === 'planck' ? `<div class="actions"><button type="button" class="primary" id="rec-stop">記錄停止電壓</button><button type="button" id="clear">清除圖表</button></div>`
      : `<div class="actions"><button type="button" id="rewave">重新計時比較</button></div>`;
    $('controls').innerHTML = `
      <div class="op-group"><span class="op-label">陰極金屬（功函數 φ）</span><div class="actions">${P.METALS.map(m => `<button type="button" class="small" data-metal="${m.key}">${m.name} ${m.phi.toFixed(1)} eV</button>`).join('')}</div></div>
      <div class="op-group"><span class="op-label">光的波長</span>
        <div class="ctrl-row"><input type="range" id="c-wl" min="150" max="800" step="1" aria-label="波長"><input type="number" id="n-wl" min="150" max="800" step="1" aria-label="波長數值"> nm <span class="swatch" id="wl-sw"></span></div></div>
      <div class="op-group"><span class="op-label">光的強度（功率）</span>
        <div class="ctrl-row"><input type="range" id="c-p" min="0" max="100" step="1" aria-label="功率"><output id="o-p"></output></div></div>
      <div class="op-group"><span class="op-label">電壓（陽極對陰極，負的就是反向電壓）</span>
        <div class="ctrl-row"><input type="range" id="c-v" min="-8" max="10" step="0.01" aria-label="電壓"><input type="number" id="n-v" min="-8" max="10" step="0.01" aria-label="電壓數值"> V</div>
        <div class="actions"><button type="button" class="small" data-dv="-0.1">−0.1</button><button type="button" class="small" data-dv="-0.01">−0.01</button><button type="button" class="small" data-dv="0.01">+0.01</button><button type="button" class="small" data-dv="0.1">+0.1</button><button type="button" class="small" data-setv="0">0 V</button></div></div>
      <div class="op-group">${extra}<p class="op-note" id="op-msg" role="status" aria-live="polite"></p></div>`;
    document.querySelectorAll('[data-metal]').forEach(b => b.onclick = () => { S.metal = b.dataset.metal; changed('metal'); });
    $('c-wl').oninput = e => { S.wl = +e.target.value; changed('wl'); };
    $('n-wl').onchange = e => { const v = Math.round(+e.target.value); if (v >= 150 && v <= 800) { S.wl = v; changed('wl'); } else syncControls(); };
    $('c-p').oninput = e => { S.P = +e.target.value; changed('P'); };
    $('c-v').oninput = e => { S.V = +e.target.value; changed('V'); };
    $('n-v').onchange = e => { const v = +e.target.value; if (v >= -8 && v <= 10) { S.V = Math.round(v * 100) / 100; changed('V'); } else syncControls(); };
    document.querySelectorAll('[data-dv]').forEach(b => b.onclick = () => { S.V = Math.max(-8, Math.min(10, Math.round((S.V + +b.dataset.dv) * 100) / 100)); changed('V'); });
    document.querySelector('[data-setv]').onclick = () => { S.V = 0; changed('V'); };
    $('sweep')?.addEventListener('click', startSweep);
    $('rec-stop')?.addEventListener('click', recordStop);
    $('clear')?.addEventListener('click', () => { if (topic === 'tube') series = []; else { stops = {}; stopMsg = ''; } record({ t: 'clear' }); draw(); readout(true); });
    $('rewave')?.addEventListener('click', resetWave);
    syncControls();
  }
  function syncControls(all = true) {
    if (!$('c-wl')) return;
    if (all) { $('c-wl').value = S.wl; $('n-wl').value = S.wl; $('c-p').value = S.P; }
    $('o-p').textContent = `${S.P} μW`; $('wl-sw').style.background = lightColor(S.wl);
    $('c-v').value = S.V; if (document.activeElement !== $('n-v')) $('n-v').value = S.V.toFixed(2);
    document.querySelectorAll('[data-metal]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.metal === S.metal)));
    const sweepBtn = $('sweep'); if (sweepBtn) sweepBtn.disabled = !!sweepAnim;
  }
  function changed(key) {
    if (sweepAnim && key !== 'V') sweepAnim = null;
    if (key !== 'V') { simMain.electrons = []; simMain.photons = []; }
    if (topic === 'wave' && key !== 'V') resetWave(false);
    if (key === 'wl' && document.activeElement !== $('n-wl')) $('n-wl').value = S.wl;
    if (key === 'wl' && document.activeElement !== $('c-wl')) $('c-wl').value = S.wl;
    if (key === 'metal' || key === 'wl') stopMsg = '';
    record({ t: 'set', key, wl: S.wl, P: S.P, V: S.V, metal: S.metal });
    syncControls(key === 'metal'); if (!playing) draw(); readout(true);
  }
  function resetWave(redraw = true) { simWave = newSim('wave'); simPhoton = newSim('photon'); if (redraw) { record({ t: 'rewave' }); if (!playing) draw(); } }
  function startSweep() { if (sweepAnim) return; sweepAnim = { t0: performance.now(), dur: 2600 }; S.V = -8; syncControls(false); $('op-msg').textContent = '掃描中：電壓從 −8 V 加到 +10 V…'; if (!playing) setPlaying(true); }
  function finishSweep() {
    const vs = P.emits(S.wl, phi()) ? P.stopping(S.wl, phi()) : 0;
    const dashes = [[], [8, 4], [2, 4], [10, 3, 2, 3]];
    series.push({ wl: S.wl, P: S.P, metal: S.metal, vs, pts: P.sweep(S.P, S.wl, phi(), -8, 10, 181), dash: dashes[series.length % 4] });
    if (series.length > 6) series.shift();
    sweepAnim = null; syncControls(false);
    $('op-msg').textContent = vs ? `已記錄：停止電壓 ${vs.toFixed(2)} V、飽和電流 ${fmtI(P.saturation(S.P, S.wl, phi()))} nA。` : '已記錄：這個條件下沒有光電流。';
    record({ t: 'sweep', wl: S.wl, P: S.P, metal: S.metal, vs });
  }
  function recordStop() {
    const r = P.judgeStop(S.V, S.wl, phi());
    if (!r.ok) {
      stopMsg = r.why === 'none' ? '<span class="bad">這個光打不出電子，沒有停止電壓可以量。</span>' : r.why === 'flowing' ? '<span class="bad">電流還沒歸零：反向電壓再加大一點（電壓往負的方向調）。</span>' : '<span class="bad">反向電壓加太多了：往回調到電流「剛好」變成 0 的位置。</span>';
    } else {
      const f = P.frequency(S.wl), list = (stops[S.metal] = stops[S.metal] || []);
      const i = list.findIndex(p => Math.abs(p[0] - f) < 0.05); if (i >= 0) list.splice(i, 1);
      list.push([f, r.vs]); list.sort((a, b) => a[0] - b[0]);
      stopMsg = `<span class="good">已記錄：${P.metal(S.metal).name}，f = ${f.toFixed(2)}×10¹⁴ Hz，Vs = ${r.vs.toFixed(2)} V</span>`;
      record({ t: 'stop', metal: S.metal, f, vs: r.vs });
    }
    $('op-msg').innerHTML = stopMsg; draw(); readout(true);
  }

  // =====================================================================
  // 主題、自修任務、模式
  // =====================================================================
  const TOPICS = {
    tube: { title: '光電管實驗：電流、電壓與停止電壓', caption: '光照在陰極打出電子，電子飛到陽極形成光電流。把電壓反過來（負值）擋住電子，電流剛好歸零時的電壓叫停止電壓，它告訴我們電子的最大動能。',
      tasks: ['用鈉，把波長從 650 nm 慢慢調短，幾 nm 開始有電流？', '同一個波長，功率 30 和 90 μW 各掃描一條曲線，停止電壓一樣嗎？', '同一個功率，換兩種波長掃描，哪一條的停止電壓比較大？', '正向電壓越來越大，電流為什麼不再增加？'],
      model: `<h2>整理：光電效應</h2><ul><li>光子能量 E = hf = hc／λ；hc ≈ 1240 eV·nm。</li><li>只有 hf 大於功函數 φ 才打得出電子（截止頻率 f₀ = φ／h）。</li><li>最大動能 Kmax = hf − φ = e·Vs（停止電壓）。</li><li>光變強：光子數變多 → 電流（飽和電流）變大，但停止電壓不變。</li><li>頻率變高：停止電壓變大。</li></ul><p class="muted">1887 年赫茲發現紫外線照到電極時火花比較容易跳過；1905 年愛因斯坦用光子說解釋；1916 年密立坎原本想推翻光子說，精密量測後反而證實了它，並量出普朗克常數。</p>` },
    planck: { title: '求普朗克常數：停止電壓對頻率', caption: '用不同頻率的光照同一種金屬，量出每次的停止電壓。e·Vs = hf − φ，畫成圖是一條直線：斜率 × e 就是普朗克常數 h。',
      tasks: ['用鈉，至少量 3 種頻率差很多的停止電壓。', '直線的斜率乘以 e，和 6.63×10⁻³⁴ J·s 比一比。', '換成鋅再量幾點，兩條直線有什麼關係？', '直線延伸到 Vs = 0 時，頻率是多少？代表什麼？'],
      model: `<h2>整理：密立坎的實驗</h2><ul><li>e·Vs = hf − φ → Vs = (h／e)·f − φ／e。</li><li>斜率 = h／e，和金屬種類無關，所以不同金屬的直線互相平行。</li><li>橫軸截距 = 截止頻率 f₀；縱軸截距 = −φ／e。</li></ul>` },
    wave: { title: '波動說 vs 光子說：誰說對了？', caption: '左邊照古典波動說的想法：光的能量連續、慢慢累積。右邊是真正的實驗結果。用同樣的光照同樣的金屬，比一比。',
      tasks: ['把功率調到很小（例如 3 μW），左右哪一邊先出現電子？', '用 650 nm 的強光照鈉，左右結果有什麼不同？', '把光調強，左右的電子動能各怎麼變？'],
      model: `<h2>整理：為什麼需要光子說？</h2><ul><li>有截止頻率：頻率不夠，光再強也沒用。</li><li>沒有延遲：再弱的光，電子也是立刻出現。</li><li>最大動能只和頻率有關，和強度無關。</li></ul><p class="muted">這三點都和「能量連續、可以慢慢累積」的波動說矛盾；把光看成一顆顆能量 hf 的光子，就全部說得通。</p>` }
  };
  const opt = (question, options, answer, hint) => ({ question, options, answer, hint });
  const since = ctx => log.filter(e => e.at >= (ctx.at || 0));
  const prep = (vals, ctx) => { stopSweep(); Object.assign(S, DEF, vals); simMain = newSim('photon'); resetWave(false); syncControls(); setPlaying(true); if (ctx) ctx.at = performance.now(); readout(true); };
  function stopSweep() { sweepAnim = null; }
  const lessonsFor = {
    tube: [
      { id: 'pe-threshold', title: '截止頻率', prediction: { question: '用很強的紅光（650 nm）照鈉，會打出電子嗎？', options: ['不會', '會，光夠強就會', '會，但要等一下'] },
        task: '按「準備」後（鈉、650 nm、功率 100），把波長慢慢調短，直到「剛好」開始有電流，再讀取結果。',
        prepare(ctx) { prep({ metal: 'Na', wl: 650, P: 100, V: 0 }, ctx); },
        check() { const l0 = P.thresholdWavelength(phi()); if (S.metal !== 'Na') return { ok: false, message: '請用鈉。' }; if (!P.emits(S.wl, phi())) return { ok: false, message: '還沒有電流，波長再調短一點。' }; if (S.wl < l0 - 20) return { ok: false, message: '波長調太短了，往回調到「剛好」開始有電流的地方。' }; return { ok: true, evidence: `鈉：波長大於約 ${l0.toFixed(0)} nm 時，功率 100 μW 也沒有電流；調到 ${S.wl} nm 才開始有電流` }; },
        observation: opt('觀察到什麼？', [`波長要短於約 ${P.thresholdWavelength(2.3).toFixed(0)} nm 才有電子，再亮也沒用`, '光夠亮就會有電子', '任何波長都有電子'], 0, '看功率 100 時，紅光有沒有電流。'),
        reason: opt('為什麼？', ['一個光子只把能量 hf 交給一個電子；hf 小於功函數就打不出來，光子再多也一樣', '紅光太暗', '鈉不導電'], 0, '光子能量和什麼有關？'),
        conclusion: '光電效應有截止頻率 f₀ = φ／h：頻率低於它，光再強也打不出電子。' },
      { id: 'pe-intensity', title: '光的強度與停止電壓', prediction: { question: '把光調強，停止電壓會怎樣？', options: ['不變', '變大', '變小'] },
        task: '按「準備」後，用同一個波長，分別在功率 30 μW 和 90 μW 各按一次「掃描並記錄」，再讀取結果。',
        prepare(ctx) { prep({ metal: 'Na', wl: 400, P: 30, V: 0 }, ctx); series = []; },
        check(ctx) { const sw = since(ctx).filter(e => e.t === 'sweep' && e.vs > 0); const pair = sw.some(a => sw.some(b => a.wl === b.wl && a.metal === b.metal && b.P - a.P >= 40)); if (!pair) return { ok: false, message: '請用同一個波長、同一種金屬，掃描功率相差 40 μW 以上的兩條曲線（例如 30 和 90）。' }; const s = sw.find(a => sw.some(b => a.wl === b.wl && Math.abs(b.P - a.P) >= 40)); return { ok: true, evidence: `${s.wl} nm：兩條曲線的停止電壓都是 ${s.vs.toFixed(2)} V；功率大的那條飽和電流比較大` }; },
        observation: opt('兩條曲線？', ['停止電壓一樣，強光的飽和電流較大', '強光的停止電壓較大', '兩條完全一樣'], 0, '看曲線和橫軸交在哪裡、平台有多高。'),
        reason: opt('為什麼？', ['每個電子的最大動能只由單一光子的能量決定；光變強只是光子變多，電子也變多', '強光讓電子跑得更快', '電壓變了'], 0, '光變強時，改變的是光子的數量還是能量？'),
        conclusion: '光的強度只影響光子數，也就是電流大小；停止電壓（最大動能）和強度無關。' },
      { id: 'pe-frequency', title: '頻率與停止電壓', prediction: { question: '波長變短（頻率變高），停止電壓會？', options: ['變大', '變小', '不變'] },
        task: '按「準備」後，用同一個功率，掃描兩種相差至少 50 nm 的波長（都要有電流），再讀取結果。',
        prepare(ctx) { prep({ metal: 'Na', wl: 450, P: 60, V: 0 }, ctx); series = []; },
        check(ctx) { const sw = since(ctx).filter(e => e.t === 'sweep' && e.vs > 0); const pair = sw.find(a => sw.some(b => a.metal === b.metal && a.P === b.P && b.wl - a.wl >= 50)); if (!pair) return { ok: false, message: '請用同一個功率、同一種金屬，掃描相差 50 nm 以上、而且都有電流的兩種波長。' }; const b = sw.find(x => x.metal === pair.metal && x.P === pair.P && x.wl - pair.wl >= 50); return { ok: true, evidence: `${pair.wl} nm 的停止電壓 ${pair.vs.toFixed(2)} V，${b.wl} nm 只有 ${b.vs.toFixed(2)} V` }; },
        observation: opt('比較結果？', ['波長較短的停止電壓較大', '波長較長的停止電壓較大', '一樣'], 0, '看兩條曲線和橫軸的交點。'),
        reason: opt('為什麼？', ['Kmax = hf − φ：頻率越高，光子能量越大，剩給電子的動能越多', '短波長的光比較亮', '巧合'], 0, '看讀數裡的公式。'),
        conclusion: '停止電壓隨頻率增加：e·Vs = hf − φ。' }
    ],
    planck: [
      { id: 'pe-planck', title: '量出普朗克常數', prediction: { question: '把不同頻率的停止電壓畫成圖，會是？', options: ['一條直線', '一條曲線', '散亂沒有規律'] },
        task: '按「準備」後，用鈉量 3 種以上的頻率（最高和最低至少差 3×10¹⁴ Hz），每次都按「記錄停止電壓」，再讀取結果。',
        prepare(ctx) { prep({ metal: 'Na', wl: 450, P: 60, V: 0 }, ctx); stops = {}; stopMsg = ''; },
        check() { const pts = stops.Na || []; if (pts.length < 3) return { ok: false, message: `鈉目前有 ${pts.length} 點，請至少記錄 3 點。` }; if (pts[pts.length - 1][0] - pts[0][0] < 3) return { ok: false, message: '頻率差太小了，請用差更多的波長（例如 250、350、450 nm）。' }; const f = P.fitLine(pts); return { ok: true, evidence: `鈉 ${pts.length} 點排成直線，斜率 ${f.slope.toFixed(3)} V／(10¹⁴ Hz)，h ≈ ${sci(P.planckFromSlope(f.slope), 2)} J·s` }; },
        observation: opt('結果？', ['排成直線，斜率 × e ≈ 6.6×10⁻³⁴ J·s', '排成曲線', '看不出規律'], 0, '看讀數裡的 h。'),
        reason: opt('為什麼是直線？', ['e·Vs = hf − φ 是 f 的一次函數，斜率是 h／e', '因為電壓和電流成正比', '巧合'], 0, '把愛因斯坦的式子整理成 Vs = ?'),
        conclusion: '停止電壓和頻率成直線關係，斜率就是 h／e；密立坎正是這樣量出普朗克常數。' },
      { id: 'pe-metals', title: '換一種金屬', prediction: { question: '把鈉換成鋅，直線會怎樣？', options: ['平行移動，斜率不變', '斜率變大', '和鈉的直線重合'] },
        task: '按「準備」後，鈉和鋅各記錄至少 2 點停止電壓（鋅需要紫外線），再讀取結果。',
        prepare(ctx) { prep({ metal: 'Na', wl: 300, P: 60, V: 0 }, ctx); stopMsg = ''; },
        check() { const na = P.fitLine(stops.Na || []), zn = P.fitLine(stops.Zn || []); if (!na) return { ok: false, message: '鈉至少要 2 點。' }; if (!zn) return { ok: false, message: '鋅至少要 2 點（波長要短於約 288 nm）。' }; return { ok: true, evidence: `鈉的斜率 ${na.slope.toFixed(3)}、鋅的斜率 ${zn.slope.toFixed(3)}；截距分別約 −${(-na.intercept).toFixed(1)} V 和 −${(-zn.intercept).toFixed(1)} V` }; },
        observation: opt('兩條直線？', ['互相平行，鋅的直線在右邊（截距不同）', '斜率不同', '重合'], 0, '比較兩條直線的斜率和截距。'),
        reason: opt('為什麼？', ['斜率 h／e 是自然界的常數；截距 −φ／e 由金屬的功函數決定', '鋅比較重', '紫外線比較強'], 0, '式子裡哪一項和金屬有關？'),
        conclusion: '不同金屬的直線互相平行（斜率都是 h／e），只是截止頻率不同。' }
    ],
    wave: [
      { id: 'pe-delay', title: '弱光：電子要等多久？', prediction: { question: '用非常弱的光（但頻率夠高）照鈉，電子什麼時候出現？', options: ['立刻出現，只是比較少', '要等一段時間累積能量', '永遠不會出現'] },
        task: '按「準備」後，把功率調到 3 μW 以下，看左右兩邊等幾秒才出現電子，再讀取結果。',
        prepare(ctx) { prep({ metal: 'Na', wl: 400, P: 40, V: 1 }, ctx); },
        check() { if (S.P > 3 || S.P <= 0) return { ok: false, message: '請把功率調到 1～3 μW。' }; if (simPhoton.firstAt === null) return { ok: false, message: '右邊還沒出現電子，再等一下。' }; if (simWave.t < 4) return { ok: false, message: '讓左邊多跑幾秒，看看它要等多久。' }; return { ok: true, evidence: `功率 ${S.P} μW：右邊（實際）約 ${simPhoton.firstAt.toFixed(1)} 秒就有電子；左邊（波動說）預測要等約 ${P.waveDelay(S.P, phi()).toFixed(0)} 秒` }; },
        observation: opt('比較結果？', ['實際上幾乎立刻有電子，波動說卻要等很久', '兩邊都要等很久', '兩邊一樣快'], 0, '看下方左右兩格的「第一個電子」。'),
        reason: opt('為什麼實驗不用等？', ['光的能量一份一份：只要一個光子打到，就一次把 hf 全交給一個電子', '電子本來就在飛', '弱光其實很強'], 0, '光子說和波動說對「能量怎麼傳過去」的想法有什麼不同？'),
        conclusion: '弱光也是立刻打出電子，只是數量少；這和「能量要慢慢累積」的波動說矛盾。' },
      { id: 'pe-red', title: '強烈的紅光', prediction: { question: '用很強的 650 nm 紅光照鈉，結果是？', options: ['不會有電子', '光夠強就會有電子'] },
        task: '按「準備」後，把波長調到 600 nm 以上、功率調到 80 μW 以上，比較左右，再讀取結果。',
        prepare(ctx) { prep({ metal: 'Na', wl: 450, P: 40, V: 1 }, ctx); },
        check() { if (S.wl < 600) return { ok: false, message: '請把波長調到 600 nm 以上。' }; if (S.P < 80) return { ok: false, message: '請把功率調到 80 μW 以上。' }; if (S.metal !== 'Na') return { ok: false, message: '請用鈉。' }; return { ok: true, evidence: `${S.wl} nm、${S.P} μW：左邊（波動說）照樣打出電子，右邊（實際）一個電子都沒有` }; },
        observation: opt('結果？', ['波動說預測有電子，實際完全沒有', '兩邊都有電子', '兩邊都沒有'], 0, '看兩邊的陰極有沒有電子飛出來。'),
        reason: opt('為什麼？', ['每個紅光光子的能量 hf 小於鈉的功函數，光子再多也沒用（一個電子一次只吸收一個光子）', '紅光被玻璃擋住', '鈉不怕紅光'], 0, '算算 650 nm 光子的能量。'),
        conclusion: '頻率低於截止頻率時，光再強也沒有光電效應，這只能用光子說解釋。' }
    ]
  };
  const quizFor = {
    tube: [
      { id: 'q1', question: '只把光的強度加倍，下列何者會改變？', options: ['飽和光電流', '停止電壓', '截止頻率'], answer: 0, hint: '強度改變的是光子數。', explain: '光子數加倍，打出的電子數加倍，飽和電流加倍；停止電壓與截止頻率不變。' },
      { id: 'q2', question: '波長 310 nm 的光（約 4.0 eV）照功函數 2.3 eV 的金屬，停止電壓約為？', options: ['1.7 V', '4.0 V', '2.3 V'], answer: 0, hint: 'Kmax = hf − φ。', explain: 'Kmax = 4.0 − 2.3 = 1.7 eV，所以停止電壓約 1.7 V。' }
    ],
    planck: [
      { id: 'q1', question: '停止電壓對頻率的直線，斜率代表？', options: ['h／e', 'φ／e', 'e／h'], answer: 0, hint: '把 e·Vs = hf − φ 整理成 Vs = ?', explain: 'Vs = (h／e)f − φ／e，斜率是 h／e。' },
      { id: 'q2', question: '兩種金屬的停止電壓—頻率直線會？', options: ['互相平行', '交於一點', '斜率和功函數成正比'], answer: 0, hint: '斜率和金屬有關嗎？', explain: '斜率都是 h／e，所以平行；功函數不同只讓直線左右平移。' }
    ],
    wave: [
      { id: 'q1', question: '下列哪個實驗結果最難用波動說解釋？', options: ['頻率低於某值時，光再強都沒有光電子', '光越強電流越大', '加正向電壓電流會增加'], answer: 0, hint: '波動說認為能量和強度有關。', explain: '波動說認為夠強的光一定能給足能量，無法解釋截止頻率。' },
      { id: 'q2', question: '愛因斯坦用什麼解釋光電效應？', options: ['光由一份份能量 hf 的光子組成', '電子會累積光能', '光的速度會變'], answer: 0, hint: '1905 年。', explain: '光子說：一個光子把能量 hf 全部交給一個電子，Kmax = hf − φ。' }
    ]
  };
  function startGuide() {
    guide?.destroy?.();
    guide = Lab.guidedStudy($('study-panel'), lessonsFor[topic], `jutor.photo.guide.${topic}.v1`, quizFor[topic], `jutor.photo.quiz.${topic}.v1`, () => modeName === 'study');
  }
  function resetAll() { stopSweep(); S = { ...DEF }; simMain = newSim('photon'); resetWave(false); syncControls(); readout(true); draw(); }
  function setMode(name) {
    // 進入自修模式：動畫全部回到初始狀態並停止，等學生按「準備」
    if (name === 'study') { resetAll(); series = []; stops = {}; stopMsg = ''; setPlaying(false); }
    modeName = name; document.body.dataset.study = String(name === 'study'); document.body.classList.toggle('projection', name === 'projection');
    $('study-panel').hidden = name !== 'study'; $('free-panel').hidden = name !== 'free';
    $('proj-hint').hidden = name !== 'projection'; $('fullscreen').hidden = name !== 'projection';
    [['free-mode', 'free'], ['study-mode', 'study'], ['proj-mode', 'projection']].forEach(([id, n]) => $(id).setAttribute('aria-pressed', String(name === n)));
    if (name !== 'projection' && document.fullscreenElement) document.exitFullscreen?.();
    const url = new URL(location.href); url.searchParams.set('topic', topic); name === 'free' ? url.searchParams.delete('mode') : url.searchParams.set('mode', name);
    try { history.replaceState(null, '', url); } catch (_) { /* 靜態檢視時不更新網址 */ }
    requestAnimationFrame(() => { draw(); readout(true); });
  }
  function setTopic(name) {
    if (!TOPICS[name]) return; topic = name; stopSweep();
    document.querySelectorAll('[data-topic]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.topic === name)));
    const t = TOPICS[name];
    $('scene-title').textContent = t.title; $('scene-caption').textContent = t.caption;
    $('tasks').innerHTML = t.tasks.map(s => `<p>• ${esc(s)}</p>`).join(''); $('model').innerHTML = t.model;
    if (name === 'wave') { if (S.V < 0) S.V = 1; resetWave(false); }
    simMain = newSim('photon');
    buildControls(); startGuide(); setMode(modeName);
  }
  document.querySelectorAll('[data-topic]').forEach(b => b.addEventListener('click', () => setTopic(b.dataset.topic)));
  $('free-mode').onclick = () => setMode('free'); $('study-mode').onclick = () => setMode('study'); $('proj-mode').onclick = () => setMode('projection');
  $('play').onclick = () => setPlaying(!playing);
  $('slow').onclick = () => { slow = !slow; $('slow').setAttribute('aria-pressed', String(slow)); };
  $('restart').onclick = () => { resetAll(); if (topic === 'tube') series = []; if (topic === 'planck') { stops = {}; stopMsg = ''; } setPlaying(true); };
  $('fullscreen').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); };
  document.addEventListener('keydown', e => {
    if (modeName !== 'projection' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target.tagName, typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    if (e.key === 'Escape') { setMode('free'); return; }
    if (typing) return;
    const keys = { 1: 'tube', 2: 'planck', 3: 'wave' };
    if (keys[e.key]) setTopic(keys[e.key]);
    else if (e.key.toLowerCase() === 'r') $('restart').click();
    else if (e.key.toLowerCase() === 's' && topic === 'tube') startSweep();
    else if (e.key === ' ' && tag !== 'BUTTON') { e.preventDefault(); setPlaying(!playing); }
  });
  document.addEventListener('pointerup', () => { if (modeName === 'projection' && document.activeElement?.matches?.('input[type=range]')) document.activeElement.blur(); });
  let rz = 0; const onResize = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (!playing) draw(); }); };
  window.addEventListener('resize', onResize); if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(canvas);
  // 以 ?topic=planck&mode=projection 直接開啟（老師可存成書籤）
  const q = new URLSearchParams(location.search);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) playing = false;
  modeName = ['study', 'projection'].includes(q.get('mode')) ? q.get('mode') : 'free';
  setTopic(TOPICS[q.get('topic')] ? q.get('topic') : 'tube');
  if (modeName !== 'study') setPlaying(playing);
})();
