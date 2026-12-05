(() => {
  'use strict';
  const P = SpectrumCore, Lab = ScienceLab, $ = id => document.getElementById(id), esc = Lab.esc;
  const canvas = $('spectrum'), ctx = canvas.getContext('2d');
  const AR = 1.25;
  const C = { bg: '#07111d', panel: '#0e1d2d', line: '#2b4258', text: '#d7e6f3', muted: '#93a9bc', dim: '#5f7489', yellow: '#ffd866', accent: '#6cb4ff', good: '#5cdd9c', bad: '#ff7b8a' };
  let W = 800, H = 640, fs = 14;

  // ---------- 狀態 ----------
  const fresh = () => ({
    bench: { source: true, gas: 'H', temp: 'none', labels: true },
    lv: { el: 'H', mode: 'emit', level: 'n1', E: 10.2, free: false, tube: false, tubeCount: {}, marks: {}, history: [], last: null, photons: [], jump: null },
    sun: { overlay: new Set(), letters: false, reveal: false, prom: false, picked: null },
    my: { count: 1, truth: [], pick: new Set(), result: null, right: 0, total: 0, hide: false }
  });
  let S = fresh(), topic = 'bench', modeName = 'free', guide = null, last = 0, running = false;
  const log = [];  // 自修任務用：記錄學生做過的操作
  const record = e => { log.push(e); };

  // ---------- 畫布 ----------
  function fit() {
    const w = Math.max(280, Math.round(canvas.clientWidth || 640)), h = Math.round(w / AR), dpr = Math.min(3, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    W = w; H = h; fs = Math.max(10.5, Math.min(18, W / 34)) * (document.body.classList.contains('projection') ? 1.2 : 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  const font = (k = 1, bold = false) => `${bold ? '700 ' : ''}${Math.round(fs * k)}px system-ui,'Microsoft JhengHei',sans-serif`;
  function text(s, x, y, color = C.text, k = 1, align = 'left', bold = false, base = 'alphabetic') { ctx.fillStyle = color; ctx.font = font(k, bold); ctx.textAlign = align; ctx.textBaseline = base; ctx.fillText(s, x, y); }
  function line(x1, y1, x2, y2, color, w = 1, dash = []) { ctx.strokeStyle = color; ctx.lineWidth = w; ctx.setLineDash(dash); ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]); }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  function arrowHead(x, y, ang, color, size = 8) { ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - size * Math.cos(ang - 0.45), y - size * Math.sin(ang - 0.45)); ctx.lineTo(x - size * Math.cos(ang + 0.45), y - size * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill(); }

  // ---------- 可見光光譜條（380～750 nm，紫在左、紅在右） ----------
  const VR = [380, 750], SUN_R = [380, 770];
  const vx = (wl, x, w, r = VR) => x + (wl - r[0]) / (r[1] - r[0]) * w;
  function strip(x, y, w, h, { continuum = 0, lines = [], ticks = true, labels = false, title = '', range = VR } = {}) {
    if (title) text(title, x, y - (labels ? fs * 0.95 + 4 : 6), C.muted, 0.82);
    ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h);
    if (continuum > 0) {
      const g = ctx.createLinearGradient(x, 0, x + w, 0);
      const n = Math.round((range[1] - range[0]) / 5); for (let i = 0; i <= n; i++) { const wl = range[0] + i * 5; g.addColorStop(i / n, css(P.rgb(wl))); }
      ctx.globalAlpha = continuum; ctx.fillStyle = g; ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1;
    }
    const lw = Math.max(2, w / 260);
    lines.forEach(l => {
      if (l.wl < range[0] || l.wl > range[1]) return;
      const px = vx(l.wl, x, w, range);
      if (l.kind === 'dark') { ctx.fillStyle = `rgba(0,0,0,${l.s})`; ctx.fillRect(px - lw / 2, y, lw, h); }
      else { const c = P.rgb(l.wl); ctx.save(); ctx.shadowColor = css(c); ctx.shadowBlur = 8 * l.s; ctx.fillStyle = css(c, Math.min(1, 0.25 + l.s)); ctx.fillRect(px - lw / 2, y, lw, h); ctx.restore(); }
    });
    ctx.strokeStyle = C.line; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    if (ticks) {
      const step = w < 330 ? 100 : 50;
      for (let wl = 400; wl <= range[1]; wl += step) { const px = vx(wl, x, w, range); line(px, y + h, px, y + h + 4, C.muted); text(String(wl), px, y + h + 4 + fs * 0.8, C.muted, 0.72, 'center'); }
      text('nm', x + w, y + h + 4 + fs * 1.65, C.dim, 0.68, 'right');
    }
    if (labels) {
      let lastX = -99;
      lines.slice().sort((a, b) => a.wl - b.wl).forEach(l => { const px = vx(l.wl, x, w, range); if (px - lastX < fs * 2.3) return; lastX = px; text(l.wl.toFixed(1), px, y - 3, l.kind === 'dark' ? C.text : css(P.rgb(l.wl)), 0.62, 'center'); });
    }
  }
  function kindOf(r) {
    const bright = r.lines.some(l => l.kind === 'bright'), dark = r.lines.some(l => l.kind === 'dark');
    if (r.continuum && dark) return '吸收光譜：連續光譜上出現暗線';
    if (r.continuum && bright) return '連續光譜上疊了亮線';
    if (r.continuum) return '連續光譜：從紫到紅連續不斷';
    if (bright) return r.lines.every(l => l.s < 0.6) ? '發射光譜（微弱的亮線）' : '發射光譜（明線光譜）';
    return '一片黑：沒有光進入分光鏡';
  }

  // =====================================================================
  // 主題一：三種光譜（克希荷夫）
  // =====================================================================
  const GAS = { H: '氫氣', He: '氦氣', Na: '鈉蒸氣', Hg: '汞蒸氣', Ne: '氖氣' };
  const TEMP = { none: '沒有氣體', room: '室溫', warm: '高溫，但比光源冷', hot: '加熱或放電（發光）' };
  function benchResult(view) { const b = S.bench; return P.bench(b.temp === 'none' ? null : P.ELEMENTS[b.gas], { source: b.source, temp: b.temp, view }); }
  function drawBench() {
    const b = S.bench, el = P.ELEMENTS[b.gas], hasGas = b.temp !== 'none';
    const front = benchResult('front'), side = benchResult('side');
    const cy = H * 0.2, sx = W * 0.09, gx = W * 0.4, px = W * 0.66, fx = W * 0.9;
    // 光源
    const on = b.source;
    if (on) { const g = ctx.createRadialGradient(sx, cy, 2, sx, cy, W * 0.07); g.addColorStop(0, 'rgba(255,250,225,0.95)'); g.addColorStop(1, 'rgba(255,240,200,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, cy, W * 0.07, 0, 7); ctx.fill(); }
    ctx.strokeStyle = on ? '#fff6d8' : '#4b5c6d'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(sx, cy, W * 0.028, 0, 7); ctx.stroke();
    ctx.strokeStyle = on ? '#ffcf6b' : '#4b5c6d'; ctx.beginPath(); ctx.moveTo(sx - W * 0.012, cy + 4); ctx.lineTo(sx - W * 0.004, cy - 6); ctx.lineTo(sx + W * 0.004, cy + 4); ctx.lineTo(sx + W * 0.012, cy - 6); ctx.stroke();
    text('白光光源', sx, cy + W * 0.06 + fs * 0.4, on ? C.text : C.dim, 0.8, 'center'); text(on ? '（高溫燈絲）' : '（關閉）', sx, cy + W * 0.06 + fs * 1.4, C.muted, 0.7, 'center');
    // 光束：光源 → 氣體 → 稜鏡
    const tubeW = W * 0.17, tubeH = H * 0.1;
    if (on) { line(sx + W * 0.035, cy, gx - tubeW / 2, cy, 'rgba(255,250,235,0.9)', 3); line(gx + tubeW / 2, cy, px - W * 0.035, cy, 'rgba(255,250,235,0.9)', 3); }
    // 氣體管
    rr(gx - tubeW / 2, cy - tubeH / 2, tubeW, tubeH, tubeH / 2); ctx.strokeStyle = '#9fb7cc'; ctx.lineWidth = 1.5; ctx.stroke();
    if (hasGas) {
      const glow = b.temp === 'hot', base = P.rgb(el.lines.filter(l => P.band(l.wl) === 'visible').sort((a, c) => c.I - a.I)[0].wl);
      ctx.save(); rr(gx - tubeW / 2 + 2, cy - tubeH / 2 + 2, tubeW - 4, tubeH - 4, tubeH / 2 - 2); ctx.clip();
      ctx.fillStyle = glow ? css(base, 0.75) : b.temp === 'warm' ? 'rgba(255,170,110,0.22)' : 'rgba(170,200,230,0.16)'; ctx.fillRect(gx - tubeW / 2, cy - tubeH / 2, tubeW, tubeH);
      for (let i = 0; i < 18; i++) { const t = (i * 97) % 100 / 100, u = (i * 61) % 100 / 100; ctx.fillStyle = glow ? 'rgba(255,255,255,0.7)' : 'rgba(220,235,255,0.55)'; ctx.beginPath(); ctx.arc(gx - tubeW / 2 + 6 + t * (tubeW - 12), cy - tubeH / 2 + 4 + u * (tubeH - 8), 1.6, 0, 7); ctx.fill(); }
      ctx.restore();
      if (glow) { line(gx - tubeW / 2 - 6, cy - tubeH * 0.2, gx - tubeW / 2 - 6, cy + tubeH * 0.2, '#c7d3de', 3); line(gx + tubeW / 2 + 6, cy - tubeH * 0.2, gx + tubeW / 2 + 6, cy + tubeH * 0.2, '#c7d3de', 3); text('⚡ 高壓放電', gx, cy - tubeH / 2 - fs * 0.5, C.yellow, 0.72, 'center'); }
      // 被吸收或放出的光往四面八方
      const radiate = side.lines.length;
      if (radiate) { const c = css(P.rgb(side.lines[0].wl), b.temp === 'hot' ? 0.9 : 0.55); [-1.25, -0.65, 0.65, 1.25].forEach(a => { const r0 = tubeH * 0.7, r1 = tubeH * 1.25; const ax = gx + Math.cos(a + Math.PI / 2) * r0 * 1.4, ay = cy + Math.sin(a + Math.PI / 2) * r0; const bx = gx + Math.cos(a + Math.PI / 2) * r1 * 1.4, by = cy + Math.sin(a + Math.PI / 2) * r1; line(ax, ay, bx, by, c, 2, [3, 3]); arrowHead(bx, by, Math.atan2(by - ay, bx - ax), c, 6); }); }
    }
    text(hasGas ? `${GAS[b.gas]}・${TEMP[b.temp]}` : '（管中沒有氣體）', gx, cy - tubeH / 2 - fs * (hasGas && b.temp === 'hot' ? 1.6 : 0.5), hasGas ? C.text : C.dim, 0.78, 'center');
    // 稜鏡與正面分光鏡
    const ps = W * 0.06; ctx.beginPath(); ctx.moveTo(px, cy - ps * 0.9); ctx.lineTo(px + ps * 0.8, cy + ps * 0.55); ctx.lineTo(px - ps * 0.8, cy + ps * 0.55); ctx.closePath(); ctx.fillStyle = 'rgba(160,210,255,0.18)'; ctx.fill(); ctx.strokeStyle = '#bfe0ff'; ctx.lineWidth = 1.5; ctx.stroke();
    text('稜鏡', px, cy + ps * 0.55 + fs * 1.1, C.muted, 0.72, 'center');
    if (front.continuum || front.lines.length) {
      const rays = front.continuum ? [400, 450, 500, 550, 600, 650, 700] : front.lines.filter(l => l.kind === 'bright').map(l => l.wl);
      rays.forEach(wl => { const t = (wl - 380) / 370; line(px + ps * 0.3, cy, fx - W * 0.03, cy + (0.5 - t) * H * 0.09, css(P.rgb(wl), 0.85), 1.6); });
    }
    rr(fx - W * 0.03, cy - H * 0.06, W * 0.05, H * 0.12, 4); ctx.fillStyle = '#16293b'; ctx.fill(); ctx.strokeStyle = '#7f9ab2'; ctx.stroke();
    text('①', fx, cy + 5, C.yellow, 1, 'center', true); text('正面分光鏡', fx - W * 0.005, cy + H * 0.06 + fs * 1.1, C.text, 0.72, 'center');
    // 側面分光鏡（只看得到氣體自己發出的光）
    const sy = cy + H * 0.2;
    rr(gx - W * 0.025, sy - H * 0.035, W * 0.05, H * 0.07, 4); ctx.fillStyle = '#16293b'; ctx.fill(); ctx.strokeStyle = '#7f9ab2'; ctx.stroke();
    text('②', gx, sy + 5, C.yellow, 1, 'center', true); text('側面分光鏡（只看氣體）', gx + W * 0.04, sy + 5, C.text, 0.72, 'left');
    if (side.lines.length) line(gx, cy + tubeH / 2 + 3, gx, sy - H * 0.035, css(P.rgb(side.lines[0].wl), 0.6), 2, [4, 3]);
    // 兩條光譜
    const x0 = W * 0.06, w = W * 0.88, h = H * 0.1, y1 = H * 0.54, y2 = H * 0.8;
    strip(x0, y1, w, h, { ...front, labels: b.labels, title: '① 正面看到：' + kindOf(front) });
    strip(x0, y2, w, h, { ...side, labels: b.labels, title: '② 側面看到：' + kindOf(side) });
  }
  function benchReadout() {
    const b = S.bench, el = P.ELEMENTS[b.gas], front = benchResult('front'), side = benchResult('side');
    let note = '';
    if (b.temp === 'room' && b.source) {
      const dark = front.lines.length;
      note = dark ? `${el.name}原子在室溫時電子都在基態，只吸收「從基態往上跳」剛好需要的能量：${front.lines.map(l => l.wl.toFixed(1) + ' nm').join('、')}。` :
        `室溫的${el.name}在可見光範圍沒有暗線！它的可見光譜線下層都是激發態，室溫時幾乎沒有電子待在那裡，只會吸收看不見的紫外線。試試「高溫，但比光源冷」。`;
    } else if (b.temp === 'warm' && b.source) note = `高溫讓一部分電子先待在激發態，${el.name}的可見光譜線就能被吸收${b.gas === 'He' || b.gas === 'Ne' ? '（氦、氖的下層能階高達十幾到二十 eV，要上萬度的恆星大氣才看得到）' : '（恆星大氣就是這種情況）'}。`;
    else if (b.temp === 'hot') note = `被加熱或放電的${el.name}原子，電子掉回較低能階時放出特定波長的光：亮線的位置就是${el.name}的「指紋」。`;
    else if (b.temp === 'none') note = b.source ? '高溫的固體（燈絲）發出各種波長的光，形成連續光譜。' : '光源關掉，又沒有發光的氣體：什麼都看不到。';
    else if (!b.source) note = `${GAS[b.gas]}沒有被加熱，光源也關了：沒有光，兩邊都一片黑。`;
    $('readout').innerHTML = `<div class="card"><h3>① 正面</h3><b>${esc(kindOf(front))}</b></div><div class="card"><h3>② 側面</h3><b>${esc(kindOf(side))}</b></div><div class="card wide">${esc(note)}</div>`;
  }
  function benchControls() {
    const b = S.bench, el = P.ORDER;
    return `<div class="op-group"><span class="op-label">快速設定</span><div class="actions">
        <button type="button" data-preset="cont">連續光譜</button><button type="button" data-preset="abs">吸收光譜</button><button type="button" data-preset="em">發射光譜</button></div></div>
      <div class="op-group"><span class="op-label">白光光源</span><div class="actions"><button type="button" data-src="1" aria-pressed="${b.source}">開</button><button type="button" data-src="0" aria-pressed="${!b.source}">關</button></div></div>
      <div class="op-group"><span class="op-label">管中的氣體</span><div class="actions">${el.map(k => `<button type="button" data-gas="${k}" aria-pressed="${b.gas === k && b.temp !== 'none'}">${P.ELEMENTS[k].name}</button>`).join('')}</div></div>
      <div class="op-group"><span class="op-label">氣體狀態</span><div class="actions">${Object.entries(TEMP).map(([k, v]) => `<button type="button" data-temp="${k}" aria-pressed="${b.temp === k}">${v}</button>`).join('')}</div></div>
      <div class="op-group"><div class="actions"><button type="button" data-tog="labels" aria-pressed="${b.labels}">標出譜線波長</button></div></div>`;
  }
  function benchBind(root) {
    root.querySelectorAll('[data-preset]').forEach(x => x.onclick = () => {
      const p = x.dataset.preset;
      Object.assign(S.bench, p === 'cont' ? { source: true, temp: 'none' } : p === 'abs' ? { source: true, temp: 'room', gas: 'Na' } : { source: false, temp: 'hot' });
      benchChanged();
    });
    root.querySelectorAll('[data-src]').forEach(x => x.onclick = () => { S.bench.source = x.dataset.src === '1'; benchChanged(); });
    root.querySelectorAll('[data-gas]').forEach(x => x.onclick = () => { S.bench.gas = x.dataset.gas; if (S.bench.temp === 'none') S.bench.temp = 'room'; benchChanged(); });
    root.querySelectorAll('[data-temp]').forEach(x => x.onclick = () => { S.bench.temp = x.dataset.temp; benchChanged(); });
    root.querySelector('[data-tog=labels]').onclick = () => { S.bench.labels = !S.bench.labels; benchChanged(); };
  }
  function benchChanged() { const b = S.bench; record({ t: 'bench', gas: b.gas, temp: b.temp, source: b.source }); buildControls(); draw(); }

  // =====================================================================
  // 主題二：能階與躍遷
  // =====================================================================
  const lvEl = () => P.ELEMENTS[S.lv.el];
  const lvLevel = () => P.levelOf(lvEl(), S.lv.level);
  const fmtE = E => (Math.abs(E) < 0.005 ? 0 : E).toFixed(2).replace('-', '−');
  const levelName = (el, lv) => el.bohr ? lv.label : `${lv.label}（${fmtE(lv.E)} eV）`;
  // 版面：能階圖在上，寬光譜條在下
  function lvGeom() {
    const el = lvEl(), top = H * 0.08, bottom = H * 0.7, left = W * (el.bohr ? 0.2 : 0.12), right = W * (el.bohr ? 0.74 : 0.95);
    const v = el.view;
    let y;
    if (v.ground) {
      const gy = bottom, br = bottom - H * 0.08;
      y = E => E < v.min ? gy : br - (E - v.min) / (v.max - v.min) * (br - top);
    } else y = E => bottom - (E - v.min) / (v.max - v.min) * (bottom - top);
    const n = el.cols.length, cw = (right - left) / n;
    const x = lv => el.bohr ? (left + right) / 2 : left + cw * (lv.col + 0.5);
    const segW = el.bohr ? right - left : Math.min(cw * 0.78, W * 0.12);
    return { top, bottom, left, right, y, x, segW, cw };
  }
  // 寬光譜條：紫外線（對數）｜可見光（線性）｜紅外線（對數）
  const WIDE = { uv: [50, 380], ir: [750, 2000], f: [0.2, 0.55, 0.25] };
  function wx(wl, x, w) {
    const [a, b, c] = WIDE.f;
    if (wl < 380) { const t = (Math.log(Math.max(wl, WIDE.uv[0])) - Math.log(WIDE.uv[0])) / (Math.log(380) - Math.log(WIDE.uv[0])); return x + t * a * w; }
    if (wl <= 750) return x + (a + (wl - 380) / 370 * b) * w;
    const t = Math.min(1, (Math.log(wl) - Math.log(750)) / (Math.log(WIDE.ir[1]) - Math.log(750))); return x + (a + b + t * c) * w;
  }
  function wideStrip(x, y, w, h, marks, absorbMode) {
    const [a, b] = WIDE.f;
    ctx.fillStyle = absorbMode ? '#33304a' : '#000'; ctx.fillRect(x, y, a * w, h);
    ctx.fillStyle = absorbMode ? '#4a2f2f' : '#000'; ctx.fillRect(x + (a + b) * w, y, (1 - a - b) * w, h);
    ctx.fillStyle = '#000'; ctx.fillRect(x + a * w, y, b * w, h);
    if (absorbMode) { const g = ctx.createLinearGradient(x + a * w, 0, x + (a + b) * w, 0); for (let i = 0; i <= 37; i++) g.addColorStop(i / 37, css(P.rgb(380 + i * 10))); ctx.fillStyle = g; ctx.fillRect(x + a * w, y, b * w, h); }
    const lw = Math.max(2, w / 300);
    Object.values(marks).forEach(m => {
      const px = Math.min(x + w - 2, wx(m.wl, x, w));
      if (absorbMode) { ctx.fillStyle = 'rgba(0,0,0,0.92)'; ctx.fillRect(px - lw / 2, y, lw, h); }
      else { const c = P.displayRGB(m.wl), s = Math.min(1, m.s); ctx.save(); ctx.shadowColor = css(c); ctx.shadowBlur = 8 * s; ctx.fillStyle = css(c, 0.25 + 0.75 * s); ctx.fillRect(px - lw / 2, y, lw, h); ctx.restore(); }
      if (m.wl > WIDE.ir[1]) text('→', x + w - 6, y + h / 2 + 4, C.muted, 0.8, 'right');
    });
    ctx.strokeStyle = C.line; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    line(x + a * w, y - 3, x + a * w, y + h + 3, C.muted); line(x + (a + b) * w, y - 3, x + (a + b) * w, y + h + 3, C.muted);
    text('紫外線（假色）', x + a * w / 2, y - 5, '#b8a8ff', 0.68, 'center'); text('可見光', x + (a + b / 2) * w, y - 5, C.muted, 0.68, 'center'); text('紅外線（假色）', x + (a + b + (1 - a - b) / 2) * w, y - 5, '#ff9c8c', 0.68, 'center');
    [100, 200, 400, 500, 600, 700, 1000, 2000].forEach(wl => { const px = wx(wl, x, w); line(px, y + h, px, y + h + 4, C.muted); text(String(wl), px, y + h + 4 + fs * 0.8, C.muted, 0.66, 'center'); });
    text('nm', x + w, y + h + 4 + fs * 1.6, C.dim, 0.64, 'right');
  }
  function drawLevels(now) {
    const el = lvEl(), g = lvGeom(), L = S.lv;
    // 能量軸
    line(g.left - W * 0.05, g.top - H * 0.02, g.left - W * 0.05, g.bottom + 4, C.dim, 1);
    text(el.bohr ? '能量 (eV)' : '能量 (eV，基態 = 0)', g.left - W * 0.06, g.top - H * 0.035, C.muted, 0.7, 'left');
    if (el.view.ground) {
      const br = g.bottom - H * 0.08, ax = g.left - W * 0.05;
      ctx.fillStyle = C.bg; ctx.fillRect(ax - 6, br + 4, 12, H * 0.04);
      line(ax - 6, br + 8, ax + 6, br + 4, C.dim); line(ax - 6, br + H * 0.04, ax + 6, br + H * 0.04 - 4, C.dim);
      text('（中間省略）', ax + 8, br + H * 0.035, C.dim, 0.62);
    }
    // 游離
    const ionY = el.ionE <= el.view.max ? g.y(el.ionE) : null;
    if (ionY !== null) { line(g.left - W * 0.02, ionY, g.right, ionY, '#8fa3b6', 1, [6, 4]); text(el.bohr ? '∞（游離）0 eV' : `游離 ${fmtE(el.ionE)} eV`, g.right, ionY - 4, C.muted, 0.68, 'right'); }
    else text(`↑ ${fmtE(el.ionE)} eV 才游離`, g.right, g.top - H * 0.035, C.muted, 0.68, 'right');
    // 欄位標題
    if (el.groups) el.groups.forEach(([name, a, b]) => { const xa = g.left + g.cw * a, xb = g.left + g.cw * (b + 1); line(xa + 4, g.top - H * 0.012, xb - 4, g.top - H * 0.012, C.dim); text(name, (xa + xb) / 2, g.top - H * 0.02, C.muted, 0.66, 'center'); });
    // 躍遷紀錄（淡出）
    const nowT = performance.now();
    L.history.forEach(h => {
      const age = (nowT - h.t) / 1000; if (age > 8) return;
      const a = P.levelOf(el, h.from), b = P.levelOf(el, h.to); if (!a || !b) return;
      const c = P.displayRGB(h.wl), alpha = Math.max(0.15, 1 - age / 8);
      const xa = el.bohr ? g.left + g.segW * h.slot : g.x(a), xb = el.bohr ? xa : g.x(b), ya = g.y(a.E), yb = g.y(b.E);
      line(xa, ya, xb, yb, css(c, alpha), 2.2, h.kind === 'absorb' ? [5, 4] : []);
      arrowHead(xb, yb, Math.atan2(yb - ya, xb - xa), css(c, alpha), 8);
    });
    // 能階
    let lastLabelY = 1e9, grouped = false;
    el.levels.slice().sort((a, b) => a.E - b.E).forEach(lv => {
      const y = g.y(lv.E), x = g.x(lv), cur = lv.id === L.level && !L.free;
      line(x - g.segW / 2, y, x + g.segW / 2, y, cur ? '#e8f2fb' : '#7d93a8', cur ? 2.4 : 1.5);
      if (el.bohr) {
        const lx = g.left - W * 0.065;
        if (grouped) return;
        if (lv.n === 1 || lastLabelY - y > fs * 0.95) { text(lv.label, lx, y + fs * 0.3, cur ? C.yellow : C.text, 0.74, 'right'); text(fmtE(lv.E), g.right + 6, y + fs * 0.3, C.muted, 0.7, 'left'); lastLabelY = y; }
        else { grouped = true; const ly = lastLabelY - fs * 1.05; const top = el.levels[el.levels.length - 1].n; text(`n = ${lv.n}～${top}`, lx, ly + fs * 0.3, C.muted, 0.68, 'right'); line(lx + 3, ly, g.left - 2, y, C.dim, 1); }
      } else {
        text(lv.label, x, y + fs * 0.95, cur ? C.yellow : C.muted, 0.6, 'center'); text(fmtE(lv.E), x, y + fs * 1.65, C.dim, 0.55, 'center');
      }
    });
    // 電子
    const lv = lvLevel();
    if (L.free) { text('電子已離開原子（游離）', (g.left + g.right) / 2, g.top + fs, C.yellow, 0.85, 'center', true); }
    else if (lv) {
      let ex = el.bohr ? g.left + g.segW * 0.5 : g.x(lv), ey = g.y(lv.E);
      if (L.jump) { const k = Math.min(1, (nowT - L.jump.t) / 420), e = 1 - Math.pow(1 - k, 3); ey = L.jump.y0 + (ey - L.jump.y0) * e; ex = L.jump.x0 + (ex - L.jump.x0) * e; if (k >= 1) L.jump = null; }
      ctx.save(); ctx.shadowColor = '#bfe2ff'; ctx.shadowBlur = 10; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex, ey - 7, 6.5, 0, 7); ctx.fill(); ctx.restore();
      text('e⁻', ex + 9, ey - 10, C.text, 0.62);
    }
    // 光子動畫
    L.photons = L.photons.filter(p => (nowT - p.t) < p.dur);
    L.photons.forEach(p => {
      const k = (nowT - p.t) / p.dur, c = P.displayRGB(p.wl);
      const x = p.x0 + (p.x1 - p.x0) * k, y = p.y0 + (p.y1 - p.y0) * k;
      ctx.strokeStyle = css(c, k > 0.85 ? (1 - k) / 0.15 : 1); ctx.lineWidth = 2.4; ctx.beginPath();
      const amp = 6, len = W * 0.08, waves = Math.max(1.5, Math.min(7, 700 / p.wl * 1.3));
      for (let i = 0; i <= 30; i++) { const s = i / 30, px = x - len + s * len, py = y + amp * Math.sin(s * waves * Math.PI * 2 - k * 30); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
      ctx.stroke();
    });
    // 光譜條
    const sx = W * 0.05, sw = W * 0.9, sy = H * 0.81, sh = H * 0.08;
    const absorbMode = L.mode === 'absorb';
    let marks = L.marks;
    if (L.mode === 'tube') { const max = Math.max(1, ...Object.values(L.tubeCount)); marks = {}; Object.entries(L.tubeCount).forEach(([wl, n]) => { marks[wl] = { wl: +wl, s: Math.pow(n / max, 0.6) }; }); }
    text(absorbMode ? '吸收光譜：白光通過後少了哪些光' : L.mode === 'tube' ? '放電管的發射光譜（大量原子一起發光）' : '發射光譜：這顆原子放出過的光', sx, sy - fs * 1.35, C.text, 0.78);
    wideStrip(sx, sy, sw, sh, marks, absorbMode);
  }
  function animLevels() { return S.lv.photons.length || S.lv.jump || S.lv.tube || S.lv.history.some(h => performance.now() - h.t < 8000); }

  // 動作：激發（模擬被撞擊）、往下躍遷、射入光子、白光、放電管
  function setLevel(id, kind, wl) {
    const el = lvEl(), g = lvGeom(), from = lvLevel(), to = P.levelOf(el, id);
    if (from && !S.lv.free) S.lv.jump = { t: performance.now() + (kind === 'absorb' ? 0 : 0), x0: el.bohr ? g.left + g.segW * 0.5 : g.x(from), y0: g.y(from.E) };
    if (from && kind && wl) S.lv.history.push({ from: from.id, to: id, wl, kind, t: performance.now(), slot: 0.15 + ((S.lv.history.length * 0.137) % 0.7) });
    if (S.lv.history.length > 12) S.lv.history.shift();
    S.lv.level = to.id; S.lv.free = false;
  }
  function excite(id) { if (S.lv.mode !== 'emit') return; setLevel(id); S.lv.last = { kind: 'excite', to: id }; record({ t: 'excite', el: S.lv.el, to: id }); after(); }
  function emit(line) {
    const el = lvEl(), g = lvGeom(), from = lvLevel();
    setLevel(line.l, 'emit', line.wl);
    const y = g.y(P.levelOf(el, line.l).E) - 7, x = el.bohr ? g.left + g.segW * 0.5 : g.x(from);
    S.lv.photons.push({ wl: line.wl, t: performance.now(), dur: 1100, x0: x + W * 0.08, y0: y, x1: W + W * 0.1, y1: y - H * 0.05 });
    S.lv.marks[line.wl] = { wl: line.wl, s: Math.max(0.55, line.I) };
    S.lv.last = { kind: 'emit', line, from: from.id };
    record({ t: 'emit', el: S.lv.el, u: line.u, l: line.l, wl: line.wl });
    after();
  }
  function shoot(E) {
    if (S.lv.free) { S.lv.last = { kind: 'need-reset' }; after(); return; }
    const el = lvEl(), g = lvGeom(), from = lvLevel(), r = P.absorb(el, S.lv.level, E), wl = P.wavelengthFromEnergy(E);
    const ex = el.bohr ? g.left + g.segW * 0.5 : g.x(from), ey = g.y(from.E) - 7;
    const hit = r.type !== 'pass';
    S.lv.photons.push({ wl, t: performance.now(), dur: hit ? 800 : 1500, x0: -W * 0.02, y0: ey, x1: hit ? ex : W + W * 0.12, y1: ey });
    const fromId = from.id;
    setTimeout(() => {
      if (r.type === 'excite') { setLevel(r.to, 'absorb', r.line.wl); S.lv.marks[r.line.wl] = { wl: r.line.wl, s: 1 }; }
      if (r.type === 'ionize') { S.lv.free = true; }
      draw();
    }, hit ? 760 : 0);
    S.lv.last = { kind: 'shot', E, wl, r, from: fromId };
    record({ t: 'shot', el: S.lv.el, E, r: r.type, to: r.to, from: fromId });
    after();
  }
  function whiteLight() {
    if (S.lv.free) { S.lv.last = { kind: 'need-reset' }; after(); return; }
    const el = lvEl(), ups = P.linesUp(el, S.lv.level);
    ups.forEach(l => { S.lv.marks[l.wl] = { wl: l.wl, s: 1 }; });
    S.lv.last = { kind: 'white', lines: ups, from: S.lv.level };
    record({ t: 'white', el: S.lv.el, from: S.lv.level, n: ups.length });
    after();
  }
  function tubeTick(dt) {
    if (!S.lv.tube) return;
    const el = lvEl(); S.lv.tubeAcc = (S.lv.tubeAcc || 0) + dt * 60;
    while (S.lv.tubeAcc >= 1) {
      S.lv.tubeAcc -= 1;
      const em = P.cascade(el);
      em.forEach(l => { S.lv.tubeCount[l.wl] = (S.lv.tubeCount[l.wl] || 0) + 1; });
      if (Math.random() < 0.08 && em.length) { const l = em[0]; S.lv.history.push({ from: l.u, to: l.l, wl: l.wl, kind: 'emit', t: performance.now(), slot: 0.1 + Math.random() * 0.8 }); if (S.lv.history.length > 14) S.lv.history.shift(); }
    }
  }
  function resetLevels(keepEl = true) { const el = S.lv.el, mode = S.lv.mode; S.lv = fresh().lv; if (keepEl) { S.lv.el = el; S.lv.mode = mode; } S.lv.level = P.ground(lvEl()).id; S.lv.E = defaultE(); }
  function defaultE() { const el = lvEl(), g = P.ground(el), up = P.linesUp(el, g.id)[0]; return el.bohr ? 10.0 : +(P.deltaE(el, up) - 0.3).toFixed(2); }
  function after() { buildControls(); draw(); kick(); }

  function lvReadout() {
    const el = lvEl(), L = S.lv, lv = lvLevel();
    const state = L.free ? '<b>電子已被打出原子（游離）</b>' : `<b>${esc(levelName(el, lv))}</b>${el.bohr ? `<br>E = −13.6 ／ ${lv.n}² ≈ <b>${fmtE(lv.E)} eV</b>` : ''}${P.isGround(el, lv.id) ? '<br>（基態：能量最低）' : '<br>（激發態）'}`;
    let photon = '<span class="muted">還沒有光子。</span>';
    const sw = wl => `<span class="swatch" style="background:${css(P.displayRGB(wl))}"></span>`;
    const lineInfo = (line, verb) => {
      const a = P.levelOf(el, line.u), b = P.levelOf(el, line.l), dE = P.deltaE(el, line);
      let s = `${sw(line.wl)}<b>${line.wl.toFixed(1)} nm</b>（${P.bandName(line.wl)}${line.name && !/系/.test(line.name) ? '，' + esc(line.name) : ''}）<br>${verb}：${esc(a.label)} ${verb === '放出' ? '→' : '←'} ${esc(b.label)}，ΔE = ${dE.toFixed(2)} eV`;
      if (el.bohr) s += `<br>${P.seriesName(b.n)}`;
      s += `<div class="calc">${el.bohr ? `ΔE = 13.6 ×（1／${b.n}² − 1／${a.n}²）≈ ${dE.toFixed(2)} eV<br>` : `ΔE = ${fmtE(a.E)} − ${fmtE(b.E)} = ${dE.toFixed(2)} eV<br>`}λ = hc ／ ΔE ≈ 1240 ／ ${dE.toFixed(3)} ≈ ${(1240 / dE).toFixed(0)} nm</div>`;
      return s;
    };
    const x = L.last;
    if (x?.kind === 'emit') photon = lineInfo(x.line, '放出');
    else if (x?.kind === 'excite') photon = '電子被撞到較高能階（模擬放電管中的碰撞）。現在讓它往下跳看看。';
    else if (x?.kind === 'shot') {
      const head = `${sw(x.wl)}射入 <b>${x.E.toFixed(2)} eV</b>（λ ≈ ${x.wl.toFixed(1)} nm，${P.bandName(x.wl)}）<br>`;
      if (x.r.type === 'excite') photon = head + `<span class="good">被吸收！</span>能量剛好等於能階差。` + lineInfo(x.r.line, '吸收').replace(/^.*?<br>/, '<br>');
      else if (x.r.type === 'ionize') photon = head + `<span class="good">能量超過 ${x.r.threshold.toFixed(2)} eV，電子被打出原子（游離）</span>，多出的 ${x.r.excess.toFixed(2)} eV 變成電子的動能。`;
      else { const near = P.linesUp(el, x.from).map(l => P.deltaE(el, l)).sort((a, b) => Math.abs(a - x.E) - Math.abs(b - x.E))[0]; photon = head + `<span class="bad">直接穿過，沒有被吸收。</span>原子不會「只吃一部分」能量${near ? `；最接近的能階差是 ${near.toFixed(2)} eV` : '；這一層往上沒有可見的躍遷'}。`; }
    } else if (x?.kind === 'white') photon = x.lines.length ? `白光裡什麼能量都有，但待在這一層的電子只吃得下 ${x.lines.length} 種：${x.lines.map(l => l.wl.toFixed(1) + ' nm').join('、')}。` : '這一層往上的躍遷不在示範範圍內，白光直接穿過。';
    else if (x?.kind === 'need-reset') photon = '電子已經不在原子裡了，請按「電子回到基態」。';
    if (L.mode === 'tube') {
      const total = Object.values(L.tubeCount).reduce((a, b) => a + b, 0);
      photon = `已放出 <b>${total}</b> 個光子。很多原子同時被撞擊，有的跳到 n=3、有的跳到 n=5……一路往下跳，所以所有譜線同時出現；越常發生的躍遷，譜線越亮。`;
      if (!el.bohr) photon = photon.replace('有的跳到 n=3、有的跳到 n=5……', '被撞到不同的能階，');
    }
    $('readout').innerHTML = `<div class="card"><h3>電子目前的狀態</h3>${state}</div><div class="card"><h3>${L.mode === 'tube' ? '放電管' : '最近一個光子'}</h3>${photon}</div><div class="card wide muted">${esc(el.full)}：${esc(el.about)}</div>`;
  }
  function lvControls() {
    const el = lvEl(), L = S.lv, cur = lvLevel();
    const btnLv = lv => `<button type="button" class="small" data-excite="${lv.id}" ${lv.id === L.level && !L.free ? 'aria-pressed="true"' : ''}>${esc(el.bohr ? lv.label : lv.label + ' ' + fmtE(lv.E))}</button>`;
    let body = '';
    if (L.mode === 'emit') {
      const downs = L.free ? [] : P.linesDown(el, L.level);
      const ups = el.levels.filter(x => x.E > (cur?.E ?? -99) && P.linesDown(el, x.id).length);
      body = `<div class="op-status">電子在：<b>${L.free ? '原子外' : esc(levelName(el, cur))}</b></div>
        <div class="op-group"><span class="op-label">① 把電子撞到較高能階</span><div class="actions">${ups.length ? ups.map(btnLv).join('') : '<span class="op-note">已經在最高的示範能階。</span>'}</div></div>
        <div class="op-group"><span class="op-label">② 讓電子往下跳（放出光子）</span><div class="actions">${downs.length ? downs.map((l, i) => `<button type="button" data-emit="${i}">→ ${esc(P.levelOf(el, l.l).label)}</button>`).join('') : `<span class="op-note">${cur && P.isGround(el, cur.id) ? '在基態，沒辦法再往下了。' : '這一層往下的躍遷不在示範範圍（多半很難直接發生），按「電子回到基態」。'}</span>`}</div></div>
        <div class="op-group"><div class="actions"><button type="button" data-ground>電子回到基態</button><button type="button" data-clear>清除光譜</button></div></div>`;
    } else if (L.mode === 'absorb') {
      const max = +(el.ionE - P.ground(el).E + 1.5).toFixed(1);
      body = `<div class="op-status">電子在：<b>${L.free ? '原子外（已游離）' : esc(levelName(el, cur))}</b></div>
        <div class="op-group"><span class="op-label">射入一個光子</span>
        <div class="energy-row"><input type="range" id="e-range" min="0.5" max="${max}" step="0.01" value="${L.E}" aria-label="光子能量"></div>
        <div class="energy-row"><label for="e-ev">能量</label><input type="number" id="e-ev" min="0.3" max="${max}" step="0.01" value="${L.E.toFixed(2)}"> eV　<label for="e-nm">波長</label><input type="number" id="e-nm" min="20" max="5000" step="0.1" value="${P.wavelengthFromEnergy(L.E).toFixed(1)}"> nm</div>
        <div class="actions"><button type="button" class="small" data-nudge="-0.1">−0.1</button><button type="button" class="small" data-nudge="-0.01">−0.01</button><button type="button" class="small" data-nudge="0.01">+0.01</button><button type="button" class="small" data-nudge="0.1">+0.1</button><button type="button" class="primary" data-shoot>射入光子</button></div>
        <p class="op-note">能量要「剛好」等於能階差（誤差 0.02 eV 內）才會被吸收。</p></div>
        <div class="op-group"><div class="actions"><button type="button" data-white>射入白光（各種能量都有）</button><button type="button" data-ground>電子回到基態</button><button type="button" data-clear>清除光譜</button></div></div>`;
    } else {
      body = `<div class="op-group"><div class="actions"><button type="button" class="primary" data-tube>${L.tube ? '暫停放電' : '開始放電'}</button><button type="button" data-clear>清除光譜</button></div>
        <p class="op-note">放電管裡有非常多原子，電子不斷撞擊它們。看看光譜怎麼慢慢累積出來。</p></div>`;
    }
    return `<div class="op-group"><span class="op-label">元素</span><div class="actions">${P.ORDER.map(k => `<button type="button" data-el="${k}" aria-pressed="${L.el === k}">${P.ELEMENTS[k].name}</button>`).join('')}</div></div>
      <div class="op-group"><span class="op-label">實驗方式</span><div class="actions"><button type="button" data-mode="emit" aria-pressed="${L.mode === 'emit'}">發射（一顆原子）</button><button type="button" data-mode="absorb" aria-pressed="${L.mode === 'absorb'}">吸收（一顆原子）</button><button type="button" data-mode="tube" aria-pressed="${L.mode === 'tube'}">放電管（大量原子）</button></div></div>${body}`;
  }
  function lvBind(root) {
    const el = lvEl();
    root.querySelectorAll('[data-el]').forEach(x => x.onclick = () => { S.lv.el = x.dataset.el; resetLevels(); if (S.lv.mode === 'tube') S.lv.tube = true; record({ t: 'el', el: S.lv.el }); after(); });
    root.querySelectorAll('[data-mode]').forEach(x => x.onclick = () => { const m = x.dataset.mode; S.lv.mode = m; resetLevels(); if (m === 'tube') S.lv.tube = true; record({ t: 'mode', mode: m }); after(); });
    root.querySelectorAll('[data-excite]').forEach(x => x.onclick = () => excite(x.dataset.excite));
    const downs = P.linesDown(el, S.lv.level);
    root.querySelectorAll('[data-emit]').forEach(x => x.onclick = () => emit(downs[+x.dataset.emit]));
    root.querySelector('[data-ground]')?.addEventListener('click', () => { S.lv.level = P.ground(el).id; S.lv.free = false; S.lv.jump = null; S.lv.last = null; record({ t: 'ground' }); after(); });
    root.querySelector('[data-clear]')?.addEventListener('click', () => { S.lv.marks = {}; S.lv.tubeCount = {}; S.lv.history = []; after(); });
    root.querySelector('[data-tube]')?.addEventListener('click', () => { S.lv.tube = !S.lv.tube; after(); });
    const setE = (E, from) => {
      const max = el.ionE - P.ground(el).E + 1.5; E = Math.max(0.3, Math.min(max, E)); S.lv.E = Math.round(E * 100) / 100;
      if (from !== 'range') $('e-range').value = S.lv.E; if (from !== 'ev') $('e-ev').value = S.lv.E.toFixed(2); if (from !== 'nm') $('e-nm').value = P.wavelengthFromEnergy(S.lv.E).toFixed(1);
    };
    $('e-range')?.addEventListener('input', e => setE(+e.target.value, 'range'));
    $('e-ev')?.addEventListener('change', e => { const v = +e.target.value; if (v > 0) setE(v, 'ev'); });
    $('e-nm')?.addEventListener('change', e => { const v = +e.target.value; if (v > 0) setE(P.energyFromWavelength(v), 'nm'); });
    root.querySelectorAll('[data-nudge]').forEach(x => x.onclick = () => setE(S.lv.E + +x.dataset.nudge));
    root.querySelector('[data-shoot]')?.addEventListener('click', () => shoot(S.lv.E));
    root.querySelector('[data-white]')?.addEventListener('click', whiteLight);
  }
  // 在能階圖上點能階：發射模式時，往上＝撞上去、往下＝躍遷
  canvas.addEventListener('click', e => {
    const r = canvas.getBoundingClientRect(), x = (e.clientX - r.left) * W / r.width, y = (e.clientY - r.top) * H / r.height;
    if (topic === 'sun') { sunPick(x, y); return; }
    if (topic !== 'levels' || S.lv.mode !== 'emit' || S.lv.free) return;
    const el = lvEl(), g = lvGeom(); let best = null;
    el.levels.forEach(lv => { const dx = el.bohr ? 0 : Math.max(0, Math.abs(x - g.x(lv)) - g.segW / 2), d = Math.hypot(dx, y - g.y(lv.E)); if (d < fs * 1.2 && (!best || d < best.d)) best = { d, lv }; });
    if (!best || best.lv.id === S.lv.level) return;
    const cur = lvLevel();
    if (best.lv.E > cur.E) { if (P.linesDown(el, best.lv.id).length) excite(best.lv.id); }
    else { const ln = P.linesDown(el, cur.id).find(l => l.l === best.lv.id); if (ln) emit(ln); }
  });

  // =====================================================================
  // 主題三：太陽光譜
  // =====================================================================
  const sunGeom = () => ({ x: W * 0.17, w: W * 0.8, y: H * 0.2, h: H * 0.15 });
  const shortName = k => ({ Ca: '鈣離子', O2: '氧分子' })[k] || P.anyElement(k).name;
  function drawSun() {
    const s = S.sun, g = sunGeom();
    const r = H * 0.045, cx = W * 0.05 + r, cy = H * 0.07;
    const sg = ctx.createRadialGradient(cx, cy, 2, cx, cy, r * 1.4); sg.addColorStop(0, '#fff6c8'); sg.addColorStop(0.6, '#ffc24a'); sg.addColorStop(1, 'rgba(255,150,40,0)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(cx, cy, r * 1.4, 0, 7); ctx.fill();
    text('太陽光譜（陽光經過分光鏡）', cx + r * 1.8, cy + fs * 0.35, C.text, 0.85);
    text('太陽', g.x - 8, g.y + g.h / 2 + fs * 0.3, C.yellow, 0.75, 'right', true);
    const lines = P.FRAUNHOFER.map(f => ({ wl: f.wl, kind: 'dark', s: f.s }));
    strip(g.x, g.y, g.w, g.h, { continuum: 1, lines, ticks: true, range: SUN_R });
    if (s.picked) { const px = vx(s.picked.wl, g.x, g.w, SUN_R); line(px, g.y - 6, px, g.y + g.h + 2, C.yellow, 1.5, [3, 3]); }
    if (s.letters || s.reveal) {
      let lastX = -99, up = false;
      P.FRAUNHOFER.forEach(f => { const px = vx(f.wl, g.x, g.w, SUN_R); const lab = s.reveal ? (shortName(f.by) + (f.earth ? '＊' : '')) : f.mark; if (!lab) return; up = px - lastX < fs * (s.reveal ? 2.8 : 1.2) ? !up : false; lastX = px; text(lab, px, g.y - 4 - (up ? fs * 1.05 : 0), f.earth ? '#9ad7ff' : C.yellow, s.reveal ? 0.6 : 0.72, 'center', true); });
    }
    // 疊上的元素標準光譜
    const rows = [...s.overlay], top = g.y + g.h + fs * 2.2, bottom = H * (s.prom ? 0.8 : 0.97);
    const rowH = rows.length ? Math.max(8, Math.min(H * 0.07, (bottom - top) / rows.length - 5)) : 0;
    let y = top;
    rows.forEach(k => {
      const el = P.anyElement(k), ls = (el.levels ? P.visibleLines(el) : el.lines).map(l => ({ wl: l.wl, kind: 'bright', s: l.I }));
      text(shortName(k), g.x - 8, y + rowH / 2 + fs * 0.3, C.text, 0.72, 'right');
      strip(g.x, y, g.w, rowH, { lines: ls, ticks: false, range: SUN_R });
      P.sunMatches(k).forEach(f => { const px = vx(f.wl, g.x, g.w, SUN_R); line(px, g.y + g.h, px, y, 'rgba(255,216,102,0.5)', 1, [2, 3]); });
      y += rowH + 5;
    });
    if (!rows.length) text('在操作區選元素，把它的標準光譜疊在下面比對。', W / 2, top + fs * 1.5, C.muted, 0.8, 'center');
    if (s.prom) {
      const ph = H * 0.08, py = H * 0.86;
      const prom = [656.3, 486.1, 434.0, 410.2].map(wl => ({ wl, kind: 'bright', s: wl === 656.3 ? 1 : 0.5 })).concat([{ wl: 587.6, kind: 'bright', s: 0.9 }, { wl: 393.4, kind: 'bright', s: 0.5 }, { wl: 396.8, kind: 'bright', s: 0.5 }]);
      text('日珥', g.x - 8, py + ph / 2 + fs * 0.3, '#ff9c8c', 0.75, 'right', true);
      strip(g.x, py, g.w, ph, { lines: prom, ticks: false, title: '日珥的發射光譜（1868 年日全食）', range: SUN_R });
      text('587.6 nm ?', vx(587.6, g.x, g.w, SUN_R), py + ph + fs * 1.05, C.yellow, 0.72, 'center', true);
    }
  }
  function sunPick(x, y) {
    const g = sunGeom(); if (y < g.y - fs * 1.5 || y > g.y + g.h + 4) return;
    let best = null; P.FRAUNHOFER.forEach(f => { const d = Math.abs(vx(f.wl, g.x, g.w, SUN_R) - x); if (d < fs * 0.9 && (!best || d < best.d)) best = { d, f }; });
    S.sun.picked = best ? best.f : null; draw();
  }
  function sunReadout() {
    const s = S.sun, cards = [];
    if (s.picked) { const f = s.picked; cards.push(`<div class="card"><h3>你點的暗線</h3><b>${f.wl.toFixed(1)} nm</b>${f.mark ? `（${esc(f.mark)} 線）` : ''}<br>${s.reveal ? `由 <b>${esc(P.anyElement(f.by).full)}</b> 造成${f.earth ? '，而且是陽光穿過<b>地球大氣</b>時才被吸收的' : ''}` : '把元素的標準光譜疊上來，看看誰對得上。'}</div>`); }
    const rows = [...s.overlay].map(k => { const hits = P.sunMatches(k), el = P.anyElement(k); return `<li>${esc(el.full)}：${hits.length ? `<span class="good">對到 ${hits.length} 條暗線</span>（${hits.map(f => f.wl.toFixed(1)).join('、')} nm）` : '<span class="bad">一條都對不到</span>'}</li>`; });
    cards.push(`<div class="card"><h3>比對結果</h3>${rows.length ? `<ul>${rows.join('')}</ul>` : '還沒有疊上元素。'}</div>`);
    if (s.prom) cards.push(`<div class="card wide">1868 年日全食時，天文學家在日珥（太陽邊緣噴出的高溫氣體）的光譜裡看到一條 587.6 nm 的黃色亮線。它很靠近鈉的 589.0、589.6 nm，${s.overlay.has('Na') ? '但仔細比對就知道<b>不是鈉</b>。' : '它是鈉嗎？把鈉疊上來比比看。'}${s.overlay.has('He') ? '它和<b>氦</b>完全對上！當時地球上還沒發現這種元素，就用希臘文的「太陽（helios）」命名；直到 1895 年才在地球上找到氦。' : ''}</div>`);
    $('readout').innerHTML = cards.join('');
  }
  function sunControls() {
    const s = S.sun, list = ['H', 'He', 'Na', 'Ca', 'Mg', 'Fe', 'O2'];
    return `<div class="op-group"><span class="op-label">疊上元素的標準光譜（亮線）</span><div class="actions">${list.map(k => `<button type="button" data-ov="${k}" aria-pressed="${s.overlay.has(k)}">${esc(P.anyElement(k).full)}</button>`).join('')}</div></div>
      <div class="op-group"><div class="actions"><button type="button" data-st="letters" aria-pressed="${s.letters}">夫朗和斐字母</button><button type="button" data-st="reveal" aria-pressed="${s.reveal}">揭曉：每條暗線是誰</button><button type="button" data-st="prom" aria-pressed="${s.prom}">日珥的光譜</button></div>
      <p class="op-note">點太陽光譜上的暗線，可以看它的波長。標「＊」的是地球大氣造成的。</p></div>`;
  }
  function sunBind(root) {
    root.querySelectorAll('[data-ov]').forEach(x => x.onclick = () => { const k = x.dataset.ov; S.sun.overlay.has(k) ? S.sun.overlay.delete(k) : S.sun.overlay.add(k); record({ t: 'overlay', set: [...S.sun.overlay] }); buildControls(); draw(); });
    root.querySelectorAll('[data-st]').forEach(x => x.onclick = () => { const k = x.dataset.st; S.sun[k] = !S.sun[k]; record({ t: 'sun', k, v: S.sun[k] }); buildControls(); draw(); });
  }

  // =====================================================================
  // 主題四：神秘光譜
  // =====================================================================
  function newMystery() {
    const m = S.my, n = m.count === 1 ? 1 : m.count === 2 ? 2 : 2 + (Math.random() < 0.5 ? 1 : 0);
    let t; do { t = P.mystery(Math.random, n); } while (m.truth.join() === t.join());
    m.truth = t; m.pick = new Set(); m.result = null;
  }
  function drawMystery() {
    const m = S.my, x = W * 0.06, w = W * 0.88;
    text('未知光源', x, H * 0.07, C.yellow, 0.95, 'left', true);
    strip(x, H * 0.1, w, H * 0.13, { lines: P.mysteryLines(m.truth), ticks: true });
    if (m.hide && !m.result) { text('標準光譜已隱藏：憑記憶判斷！', W / 2, H * 0.45, C.muted, 0.9, 'center'); return; }
    let y = H * 0.37; const rowH = H * 0.068, gap = H * 0.052;
    text('標準光譜（實驗室測得）', x, y - fs * 1.35, C.muted, 0.75);
    P.ORDER.forEach(k => {
      const el = P.ELEMENTS[k], on = m.pick.has(k), res = m.result;
      const color = res ? (m.truth.includes(k) ? C.good : on ? C.bad : C.muted) : on ? C.yellow : C.muted;
      text(el.full + (res && m.truth.includes(k) ? '　✓ 在裡面' : res && on ? '　✗ 不在' : ''), x, y - 3, color, 0.72, 'left', on);
      strip(x, y, w, rowH, { lines: P.visibleLines(el).map(l => ({ wl: l.wl, kind: 'bright', s: l.I })), ticks: false });
      if (on || (res && m.truth.includes(k))) { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.strokeRect(x - 2, y - 2, w + 4, rowH + 4); }
      y += rowH + gap;
    });
  }
  function myReadout() {
    const m = S.my, r = m.result;
    let msg = '仔細看未知光源的每一條亮線，選出它含有哪些元素，再按「送出答案」。';
    if (r) {
      const name = k => P.ELEMENTS[k].name;
      msg = r.ok ? `<span class="good"><b>答對了！</b></span>未知光源含有：${m.truth.map(name).join('、')}。每一條亮線都能用這些元素解釋。` :
        `<span class="bad"><b>再看看。</b></span>${r.missing.length ? `漏掉了：${r.missing.map(name).join('、')}。` : ''}${r.extra.length ? `多選了：${r.extra.map(name).join('、')}（它的亮線在未知光源裡找不到）。` : ''}正確答案：${m.truth.map(name).join('、')}。`;
    }
    $('readout').innerHTML = `<div class="card"><h3>成績</h3><span class="mystery-score">答對 ${m.right}／${m.total} 題</span></div><div class="card">${msg}</div>`;
  }
  function myControls() {
    const m = S.my;
    return `<div class="op-group"><span class="op-label">難度</span><div class="actions"><button type="button" data-cnt="1" aria-pressed="${m.count === 1}">單一元素</button><button type="button" data-cnt="2" aria-pressed="${m.count === 2}">兩種混合</button><button type="button" data-cnt="3" aria-pressed="${m.count === 3}">兩到三種混合</button></div></div>
      <div class="op-group el-pick"><span class="op-label">未知光源含有哪些元素？（可複選）</span><div class="actions">${P.ORDER.map(k => `<button type="button" data-pick="${k}" aria-pressed="${m.pick.has(k)}" ${m.result ? 'disabled' : ''} class="${m.result ? (m.truth.includes(k) ? 'right' : m.pick.has(k) ? 'wrong' : '') : ''}">${P.ELEMENTS[k].name}</button>`).join('')}</div></div>
      <div class="op-group"><div class="actions"><button type="button" class="primary" data-submit ${m.result || !m.pick.size ? 'disabled' : ''}>送出答案</button><button type="button" data-next>${m.result ? '下一題' : '換一題'}</button><button type="button" data-hide aria-pressed="${m.hide}">隱藏標準光譜（挑戰）</button></div></div>`;
  }
  function myBind(root) {
    const m = S.my;
    root.querySelectorAll('[data-cnt]').forEach(x => x.onclick = () => { m.count = +x.dataset.cnt; newMystery(); buildControls(); draw(); });
    root.querySelectorAll('[data-pick]').forEach(x => x.onclick = () => { const k = x.dataset.pick; m.pick.has(k) ? m.pick.delete(k) : m.pick.add(k); buildControls(); draw(); });
    root.querySelector('[data-submit]').onclick = () => { m.result = P.checkMystery([...m.pick], m.truth); m.total++; if (m.result.ok) m.right++; record({ t: 'mystery', ok: m.result.ok, n: m.truth.length }); buildControls(); draw(); };
    root.querySelector('[data-next]').onclick = () => { newMystery(); buildControls(); draw(); };
    root.querySelector('[data-hide]').onclick = () => { m.hide = !m.hide; buildControls(); draw(); };
  }

  // =====================================================================
  // 共用：繪圖迴圈、操作區、主題切換
  // =====================================================================
  function draw(now = performance.now()) {
    fit();
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    if (topic === 'bench') drawBench(); else if (topic === 'levels') drawLevels(now); else if (topic === 'sun') drawSun(); else drawMystery();
    if (topic === 'bench') benchReadout(); else if (topic === 'levels') lvReadout(); else if (topic === 'sun') sunReadout(); else myReadout();
  }
  function loop(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
    if (topic === 'levels') { tubeTick(dt); drawLevelsOnly(now); }
    if (topic === 'levels' && animLevels()) requestAnimationFrame(loop); else { running = false; last = 0; if (topic === 'levels') draw(); }
  }
  let readoutAt = 0;
  function drawLevelsOnly(now) { fit(); ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); drawLevels(now); if (now - readoutAt > 400) { readoutAt = now; lvReadout(); } }
  function kick() { if (!running && topic === 'levels' && animLevels() && !(modeName === 'study' && S.lv.paused)) { running = true; last = 0; requestAnimationFrame(loop); } }

  function buildControls() {
    const root = $('controls');
    root.innerHTML = topic === 'bench' ? benchControls() : topic === 'levels' ? lvControls() : topic === 'sun' ? sunControls() : myControls();
    (topic === 'bench' ? benchBind : topic === 'levels' ? lvBind : topic === 'sun' ? sunBind : myBind)(root);
  }
  function stopAll() { S.lv.tube = false; S.lv.photons = []; S.lv.jump = null; running = false; }
  function resetTopic() {
    const keep = { right: S.my.right, total: S.my.total };
    if (topic === 'bench') S.bench = fresh().bench;
    else if (topic === 'levels') { stopAll(); S.lv = fresh().lv; S.lv.level = P.ground(lvEl()).id; }
    else if (topic === 'sun') S.sun = fresh().sun;
    else { S.my = fresh().my; Object.assign(S.my, keep); newMystery(); }
    buildControls(); draw();
  }

  // ---------- 主題內容 ----------
  const TOPICS = {
    bench: { title: '三種光譜：連續、吸收、發射', caption: '光源 → 氣體 → 稜鏡。① 正面的分光鏡看穿過氣體的光，② 側面的分光鏡只看得到氣體自己發出的光。',
      tasks: ['只有光源、沒有氣體，看到什麼光譜？', '光源打開、放入室溫的鈉，正面和側面各看到什麼？', '關掉光源，把鈉加熱放電，亮線出現在哪裡？和剛才的暗線比一比。', '室溫的氫為什麼沒有可見光暗線？改成高溫試試。'],
      model: `<h2>整理：克希荷夫三定律</h2><table><thead><tr><th>光源</th><th>看到</th></tr></thead><tbody><tr><td>高溫固體、液體或高壓氣體</td><td>連續光譜</td></tr><tr><td>低壓氣體被加熱或放電</td><td>發射光譜（亮線）</td></tr><tr><td>連續光譜穿過較冷的氣體</td><td>吸收光譜（暗線）</td></tr></tbody></table><p class="muted">同一種元素的亮線和暗線出現在同樣的波長，因為原子吸收和放出的光子能量都等於它的能階差。1859 年本生與克希荷夫就是用這種方法，從光譜發現了銫和銣。</p>` },
    levels: { title: '能階與躍遷：光譜從哪裡來', caption: '原子裡的電子只能待在特定的能階。往下跳放出光子、往上跳吸收光子，光子能量 E = hc／λ 剛好等於兩個能階的差。',
      tasks: ['把氫的電子撞到 n=3，再讓它跳回 n=2，放出什麼顏色的光？', '4→2 和 3→2，哪一個的波長比較短？為什麼？', '用 10.00 eV 和 10.20 eV 的光子打基態的氫，結果有什麼不同？', '放電管裡為什麼四條巴耳末線會同時出現？'],
      model: `<h2>整理：能階與光譜</h2><ul><li>電子只能有特定的能量（能階），能量最低的叫基態。</li><li>放出或吸收的光子：ΔE = E高 − E低 = hf = hc／λ，λ(nm) ≈ 1240／ΔE(eV)。</li><li>能階差越大 → 光子能量越大 → 波長越短（偏紫）。</li><li>氫：En = −13.6／n² eV。往 n=1 是來曼系（紫外線），往 n=2 是巴耳末系（可見光），往 n=3 是帕申系（紅外線）。</li><li>能量不剛好的光子不會被吸收；超過游離能則把電子打出原子。</li></ul><p class="muted">能階數值取自 NIST 原子光譜資料庫（四捨五入）；200 nm 以上的波長是空氣中的數值。圖中只列出部分能階與譜線，氦、汞、氖畫成「同一欄＝同一類能階」的示意，能量依比例。</p>` },
    sun: { title: '太陽光譜：暗線告訴我們太陽由什麼組成', caption: '太陽內部發出連續光譜，穿過外層較冷的大氣時，特定波長被吸收，留下一條條暗線（夫朗和斐譜線）。',
      tasks: ['疊上鈉的光譜，D 線是誰造成的？', '氫的亮線對到哪些暗線？', 'A、B 兩條暗線是太陽造成的嗎？疊上氧分子看看。', '打開日珥光譜：587.6 nm 那條黃線是鈉嗎？'],
      model: `<h2>整理：從光譜認識恆星</h2><ul><li>太陽光譜是吸收光譜：連續光譜上有許多暗線。</li><li>暗線的位置和實驗室裡元素的亮線一樣 → 知道太陽有氫、鈉、鈣、鎂、鐵……</li><li>A、B 線是氧分子在<b>地球大氣</b>吸收的，不屬於太陽。</li><li>氦先在太陽光譜被發現（1868），後來才在地球上找到（1895）。</li></ul>` },
    mystery: { title: '神秘光譜：用指紋找出元素', caption: '把未知光源的亮線，和各元素的標準光譜一條一條比對。只要有一條亮線找不到主人，就表示還漏了元素。',
      tasks: ['先挑戰「單一元素」，熟悉每種元素的樣子。', '兩種混合時，先找最好認的線（例如鈉的黃色雙線）。', '最後試試「隱藏標準光譜」，憑記憶判斷。'],
      model: `<h2>整理：怎麼判斷？</h2><ul><li>每種元素的亮線位置都是固定的，像指紋。</li><li>某元素「在裡面」：它的主要亮線都要出現。</li><li>某元素「不在」：它的亮線在未知光譜裡找不到。</li><li>天文學家用同樣的方法，分析遙遠恆星與星雲的成分。</li></ul>` }
  };

  // ---------- 自修任務（預測 → 操作驗證 → 記錄觀察 → 說明原因） ----------
  const opt = (question, options, answer, hint) => ({ question, options, answer, hint });
  const since = ctx => log.slice(ctx.mark || 0);
  const benchNow = () => S.bench;
  const lessonsFor = {
    bench: [
      { id: 'bench-cont', title: '連續光譜', prediction: { question: '白熾燈泡的光經過稜鏡，會看到什麼？', options: ['從紫到紅連續不斷的彩色光帶', '只有幾條亮線', '彩色光帶上有幾條暗線'] },
        task: '按「準備」後，把光源打開、管中的氣體狀態設成「沒有氣體」，看①正面的光譜，再讀取結果。',
        prepare() { Object.assign(S.bench, { source: false, gas: 'H', temp: 'hot' }); buildControls(); draw(); },
        check() { const b = benchNow(); if (!b.source) return { ok: false, message: '請把光源打開。' }; if (b.temp !== 'none') return { ok: false, message: '請把氣體狀態設成「沒有氣體」。' }; return { ok: true, evidence: '光源打開、沒有氣體：正面看到從紫到紅連續不斷的彩色光帶，沒有任何暗線或亮線' }; },
        observation: opt('正面看到的光譜是？', ['連續光譜：從紫到紅連續不斷', '發射光譜：幾條亮線', '吸收光譜：有暗線'], 0, '看①那條光譜中間有沒有斷掉。'),
        reason: opt('為什麼是連續的？', ['高溫燈絲（固體）發出各種波長的光', '稜鏡把白光變成彩色', '空氣吸收了某些顏色'], 0, '光源是什麼東西？'),
        conclusion: '高溫的固體（燈絲）會發出各種波長的光，經稜鏡分開後是連續光譜。' },
      { id: 'bench-abs', title: '吸收光譜', prediction: { question: '白光穿過鈉蒸氣後再進分光鏡，光譜會怎樣？', options: ['某些位置出現暗線', '整條光譜變暗', '完全不變'] },
        task: '按「準備」後，在管中放入「鈉」、狀態選「室溫」，比較①正面與②側面，再讀取結果。',
        prepare() { Object.assign(S.bench, { source: true, gas: 'H', temp: 'none' }); buildControls(); draw(); },
        check() { const b = benchNow(); if (!b.source) return { ok: false, message: '請讓光源保持打開。' }; if (b.gas !== 'Na' || b.temp !== 'room') return { ok: false, message: '請選「鈉」，狀態選「室溫」。' }; return { ok: true, evidence: '白光穿過室溫鈉蒸氣：正面在 589.0、589.6 nm 出現兩條暗線；側面在同樣位置看到微弱的黃色亮線' }; },
        observation: opt('正面和側面看到什麼？', ['正面在黃色處有暗線，側面同位置有微弱亮線', '正面有亮線，側面有暗線', '兩邊都沒有變化'], 0, '注意黃色 589 nm 附近。'),
        reason: opt('為什麼正面會出現暗線？', ['鈉原子只吸收能量剛好等於能階差的光子，吸收後往四面八方再放出，正面那個方向就變暗', '鈉把黃光變成別的顏色', '鈉蒸氣擋住了所有光'], 0, '被吸收的能量最後去了哪裡？'),
        conclusion: '連續光譜穿過較冷的氣體，特定波長被吸收後往各方向放出，正面就留下暗線：這是吸收光譜。' },
      { id: 'bench-em', title: '發射光譜與指紋', prediction: { question: '把鈉加熱發光，亮線的位置會和剛才的暗線一樣嗎？', options: ['一樣', '不一樣', '加熱的鈉不會發光'] },
        task: '按「準備」後，關掉光源，把鈉設成「加熱或放電」，打開「標出譜線波長」，再讀取結果。',
        prepare() { Object.assign(S.bench, { source: true, gas: 'Na', temp: 'room', labels: false }); buildControls(); draw(); },
        check() { const b = benchNow(); if (b.source) return { ok: false, message: '請把光源關掉，只看氣體自己的光。' }; if (b.gas !== 'Na' || b.temp !== 'hot') return { ok: false, message: '請選「鈉」，狀態選「加熱或放電」。' }; if (!b.labels) return { ok: false, message: '請打開「標出譜線波長」。' }; return { ok: true, evidence: '關掉光源、加熱鈉：兩邊都看到亮線，最亮的在 589.0、589.6 nm，正好是剛才暗線的位置' }; },
        observation: opt('亮線的位置？', ['和剛才的暗線一樣在 589 nm', '在完全不同的位置', '連續光譜'], 0, '看標出的波長。'),
        reason: opt('為什麼亮線和暗線的位置一樣？', ['兩者都等於同樣的能階差：放出和吸收的光子能量相同', '巧合', '因為都是黃色'], 0, '光子能量和什麼有關？'),
        conclusion: '同一種元素的能階差固定，所以亮線和暗線出現在同樣的波長，光譜就像元素的指紋。' },
      { id: 'bench-hroom', title: '室溫的氫為什麼沒有暗線？', prediction: { question: '白光穿過室溫的氫氣，656 nm（紅色）會出現暗線嗎？', options: ['會', '不會'] },
        task: '按「準備」後，選「氫」，先用「室溫」，再改成「高溫，但比光源冷」，看完兩種再讀取結果。',
        prepare(ctx) { Object.assign(S.bench, { source: true, gas: 'Na', temp: 'room' }); buildControls(); draw(); ctx.mark = log.length; },
        check(ctx) { const seen = since(ctx).filter(e => e.t === 'bench' && e.gas === 'H' && e.source); if (!seen.some(e => e.temp === 'room')) return { ok: false, message: '請先看「氫・室溫」。' }; if (!seen.some(e => e.temp === 'warm')) return { ok: false, message: '再看「氫・高溫，但比光源冷」。' }; return { ok: true, evidence: '室溫氫氣：可見光沒有暗線；高溫（仍比光源冷）：出現 656.3、486.1、434.0、410.2 nm 等暗線' }; },
        observation: opt('比較兩種溫度？', ['室溫沒有可見光暗線，高溫才有', '兩種都有暗線', '兩種都沒有'], 0, '切換溫度時注意①正面。'),
        reason: opt('為什麼？', ['可見光的巴耳末線下層是 n=2；室溫時電子都在 n=1，要高溫才有電子待在 n=2', '室溫的氫太稀薄', '氫不會吸收光'], 0, '到「能階與躍遷」看看巴耳末線從哪一層開始。'),
        conclusion: '吸收要從電子「現在所在」的能階往上跳。室溫的氫只會吸收紫外線（來曼系）；恆星大氣夠熱，才看得到巴耳末暗線。' }
    ],
    levels: [
      { id: 'lv-emit', title: '電子往下跳會放出光', prediction: { question: '氫的電子從 n=3 跳到 n=2，會發生什麼事？', options: ['放出一個光子', '吸收一個光子', '什麼都不會發生'] },
        task: '按「準備」後，用「發射」：把電子撞到 n = 3，再讓它跳到 n = 2，然後讀取結果。',
        prepare(ctx) { S.lv = fresh().lv; Object.assign(S.lv, { el: 'H', mode: 'emit', level: 'n1' }); ctx.mark = log.length; after(); },
        check(ctx) { if (!since(ctx).some(e => e.t === 'emit' && e.el === 'H' && e.u === 'n3' && e.l === 'n2')) return { ok: false, message: '請讓氫的電子從 n = 3 跳到 n = 2。' }; return { ok: true, evidence: '電子從 n = 3 跳到 n = 2，放出 656.3 nm 的紅光，ΔE ≈ 1.89 eV' }; },
        observation: opt('放出的光是？', ['656.3 nm 的紅光，能量 1.89 eV', '121.6 nm 的紫外線', '沒有光'], 0, '看「最近一個光子」。'),
        reason: opt('光子的能量由什麼決定？', ['等於兩個能階的能量差', '電子跳得越久能量越大', '由電子的速度決定'], 0, '比較 ΔE 和光子能量。'),
        conclusion: '電子從高能階跳到低能階，放出一個光子，光子能量剛好等於能階差：hc／λ = E₃ − E₂。' },
      { id: 'lv-color', title: '能階差越大，波長越短', prediction: { question: '和 3→2 相比，4→2 放出的光波長？', options: ['比較短（偏藍）', '比較長（偏紅）', '一樣'] },
        task: '按「準備」後，分別做出 3→2 和 4→2 兩次躍遷，比較兩個光子，再讀取結果。',
        prepare(ctx) { S.lv = fresh().lv; Object.assign(S.lv, { el: 'H', mode: 'emit', level: 'n1' }); ctx.mark = log.length; after(); },
        check(ctx) { const em = since(ctx).filter(e => e.t === 'emit' && e.el === 'H'); const has = (u, l) => em.some(e => e.u === u && e.l === l); if (!has('n3', 'n2') || !has('n4', 'n2')) return { ok: false, message: `還差${has('n3', 'n2') ? '' : ' 3→2'}${has('n4', 'n2') ? '' : ' 4→2'}。` }; return { ok: true, evidence: '3→2：656.3 nm 紅光（1.89 eV）；4→2：486.1 nm 藍綠光（2.55 eV）' }; },
        observation: opt('比較結果？', ['4→2 能量較大、波長較短', '4→2 能量較小、波長較長', '兩者相同'], 0, '比較兩次的 ΔE 與 λ。'),
        reason: opt('為什麼？', ['λ = hc／ΔE：能階差越大，波長越短', '跳越多層，光子越慢', '巧合'], 0, '看讀數裡的公式。'),
        conclusion: '能階差越大，光子能量越大、波長越短。巴耳末系從 n=3、4、5、6 往 n=2，顏色由紅變紫。' },
      { id: 'lv-absorb', title: '吸收是「剛好才收」', prediction: { question: '用 10.00 eV 的光子照基態的氫（n=1 到 n=2 需要 10.20 eV），會怎樣？', options: ['直接穿過，不被吸收', '被吸收，電子跳一部分', '被吸收，電子跳到 n=2'] },
        task: '按「準備」後，用「吸收」：先射入 10.00 eV 的光子，再射入 10.20 eV 的光子，然後讀取結果。',
        prepare(ctx) { S.lv = fresh().lv; Object.assign(S.lv, { el: 'H', mode: 'absorb', level: 'n1', E: 9.5 }); ctx.mark = log.length; after(); },
        check(ctx) { const sh = since(ctx).filter(e => e.t === 'shot' && e.el === 'H' && e.from === 'n1'); if (!sh.some(e => Math.abs(e.E - 10) < 0.005 && e.r === 'pass')) return { ok: false, message: '請先讓基態的電子試試 10.00 eV 的光子。' }; if (!sh.some(e => e.r === 'excite' && e.to === 'n2')) return { ok: false, message: '再射入 10.20 eV 的光子（若電子不在基態，先按「電子回到基態」）。' }; return { ok: true, evidence: '10.00 eV 的光子直接穿過；10.20 eV 的光子被吸收，電子從 n=1 跳到 n=2' }; },
        observation: opt('結果？', ['10.00 eV 穿過，10.20 eV 被吸收', '兩個都被吸收', '兩個都穿過'], 0, '看「最近一個光子」的說明。'),
        reason: opt('為什麼 10.00 eV 不行？', ['電子只能待在特定能階，光子能量必須剛好等於能階差', '光子太慢', '10.00 eV 太大'], 0, '電子可以停在 n=1 和 n=2 中間嗎？'),
        conclusion: '能量是量子化的：光子能量要剛好等於能階差才會被吸收，不會只吸收一部分。' }
    ],
    sun: [
      { id: 'sun-match', title: '用暗線找出太陽的成分', prediction: { question: '太陽光譜上的暗線代表什麼？', options: ['太陽外層的元素吸收了特定波長', '太陽缺少某些顏色的燃料', '儀器的雜訊'] },
        task: '按「準備」後，把「氫」和「鈉」的標準光譜疊上來，再讀取結果。',
        prepare() { S.sun = fresh().sun; buildControls(); draw(); },
        check() { if (!S.sun.overlay.has('H') || !S.sun.overlay.has('Na')) return { ok: false, message: '請疊上氫和鈉。' }; return { ok: true, evidence: '鈉的 589.0、589.6 nm 對到 D 線；氫的 656.3、486.1、434.0、410.2 nm 對到 C、F 等暗線' }; },
        observation: opt('比對結果？', ['氫、鈉的亮線都對得上太陽的暗線', '都對不上', '只有氫對得上'], 0, '看黃色虛線有沒有連到暗線。'),
        reason: opt('這表示什麼？', ['太陽外層大氣含有氫和鈉，吸收了自己能階差對應的光', '地球上的氫和鈉擋住陽光', '太陽中心沒有氫'], 0, '回想「三種光譜」的吸收光譜。'),
        conclusion: '太陽光譜是吸收光譜。暗線和元素的亮線位置相同，所以能從地球得知太陽的成分。' },
      { id: 'sun-earth', title: '不是每條暗線都來自太陽', prediction: { question: 'A、B 兩條紅色區的暗線是太陽造成的嗎？', options: ['不一定，可能是地球大氣造成', '一定是太陽造成'] },
        task: '按「準備」後，疊上「氧分子」的光譜，再讀取結果。',
        prepare() { S.sun = fresh().sun; S.sun.letters = true; buildControls(); draw(); },
        check() { if (!S.sun.overlay.has('O2')) return { ok: false, message: '請疊上氧分子。' }; return { ok: true, evidence: '氧分子的 686.7、759.4 nm 正好對到 B、A 兩條暗線' }; },
        observation: opt('A、B 線對上了誰？', ['氧分子', '氫', '鈉'], 0, '看黃色虛線。'),
        reason: opt('為什麼說它們是地球造成的？', ['陽光進到地面前穿過地球大氣，大氣中的氧分子也會吸收', '太陽上有很多氧氣', '分光鏡壞了'], 0, '陽光在到達地面之前經過了什麼？'),
        conclusion: '陽光到達地面前會穿過地球大氣，所以有些暗線（如 A、B）是地球大氣的氧分子造成的。' },
      { id: 'sun-he', title: '氦：先在太陽被發現的元素', prediction: { question: '日珥光譜中 587.6 nm 的黃色亮線，是鈉造成的嗎？', options: ['不是，位置和鈉雙線不同', '是鈉'] },
        task: '按「準備」後，打開「日珥的光譜」，疊上鈉和氦，再讀取結果。',
        prepare() { S.sun = fresh().sun; buildControls(); draw(); },
        check() { const s = S.sun; if (!s.prom) return { ok: false, message: '請打開「日珥的光譜」。' }; if (!s.overlay.has('Na') || !s.overlay.has('He')) return { ok: false, message: '請疊上鈉和氦。' }; return { ok: true, evidence: '587.6 nm 和鈉的 589.0、589.6 nm 不重合，但和氦的最強亮線完全對上' }; },
        observation: opt('587.6 nm 對上了誰？', ['氦', '鈉', '都對不上'], 0, '仔細看黃色那一區。'),
        reason: opt('為什麼能斷定是新元素？', ['每種元素的譜線位置獨一無二，已知元素都對不上', '因為它很亮', '因為在太陽上'], 0, '光譜像什麼？'),
        conclusion: '譜線位置是元素的指紋。氦（helios＝太陽）1868 年先在太陽光譜被發現，1895 年才在地球上找到。' }
    ],
    mystery: [
      { id: 'my-mix', title: '分析混合光源', prediction: { question: '怎麼判斷未知光源含有某元素？', options: ['它的主要亮線都要在未知光譜中出現', '只要有一條顏色差不多就算', '看整體顏色'] },
        task: '按「準備」後，在「兩種混合」答對一題，再讀取結果。',
        prepare(ctx) { S.my.count = 2; newMystery(); buildControls(); draw(); ctx.mark = log.length; },
        check(ctx) { if (!since(ctx).some(e => e.t === 'mystery' && e.ok && e.n >= 2)) return { ok: false, message: '請在「兩種混合」答對一題。' }; return { ok: true, evidence: '答對一題兩種元素混合的神秘光譜：未知光譜的每一條亮線都能由選出的元素解釋' }; },
        observation: opt('答對時，未知光譜的亮線？', ['每一條都能在選出的元素中找到', '還有幾條找不到主人', '只對上一條'], 0, '回想你怎麼確認的。'),
        reason: opt('為什麼這個方法可靠？', ['每種元素的能階不同，譜線位置也不同，像指紋', '亮線越多越可靠', '顏色是元素的指紋'], 0, '譜線位置由什麼決定？'),
        conclusion: '每種元素的能階結構獨一無二，譜線位置也就固定；比對所有亮線，就能找出光源的成分。' }
    ]
  };
  const quizFor = {
    bench: [
      { id: 'q1', question: '下列何者會產生連續光譜？', options: ['高溫的燈絲', '低壓的氖氣放電管', '白光穿過冷的鈉蒸氣'], answer: 0, hint: '想想克希荷夫三定律。', explain: '高溫的固體、液體或高壓氣體發出連續光譜；低壓氣體放電是發射光譜；穿過冷氣體是吸收光譜。' },
      { id: 'q2', question: '同一種氣體的吸收暗線與發射亮線，位置有什麼關係？', options: ['相同', '暗線都在紅色那一側', '沒有關係'], answer: 0, hint: '光子能量等於什麼？', explain: '兩者對應同樣的能階差，所以波長相同。' }
    ],
    levels: [
      { id: 'q1', question: '氫原子電子從 n=2 跳到 n=1，放出的光屬於？', options: ['紫外線（來曼系）', '紅光', '紅外線'], answer: 0, hint: 'ΔE = 13.6 × (1 − 1/4)。', explain: 'ΔE ≈ 10.2 eV，λ ≈ 1240／10.2 ≈ 122 nm，是紫外線。' },
      { id: 'q2', question: '一個 2.00 eV 的光子，波長約為？', options: ['620 nm', '310 nm', '2480 nm'], answer: 0, hint: 'λ(nm) ≈ 1240／E(eV)。', explain: '1240 ÷ 2.00 = 620 nm，是橙紅色的光。' },
      { id: 'q3', question: '光子能量大於游離能時，基態氫原子會？', options: ['電子被打出原子，多的能量變動能', '光子穿過', '電子跳到 n=∞ 後停住'], answer: 0, hint: '游離是什麼意思？', explain: '超過 13.6 eV 的光子可以把電子打出原子（游離），剩餘能量成為電子的動能。' }
    ],
    sun: [
      { id: 'q1', question: '太陽光譜屬於哪一種光譜？', options: ['吸收光譜', '發射光譜', '單純的連續光譜'], answer: 0, hint: '上面有很多暗線。', explain: '太陽內部的連續光譜穿過外層較冷的氣體，形成吸收光譜。' },
      { id: 'q2', question: '哪一種元素最早是在太陽光譜中被發現的？', options: ['氦', '氫', '鈉'], answer: 0, hint: '名稱來自希臘文的太陽。', explain: '氦（helium）來自 helios（太陽），1868 年在日珥光譜中發現。' }
    ],
    mystery: [
      { id: 'q1', question: '未知光源有一條 589 nm 的黃色雙線，最可能含有？', options: ['鈉', '氫', '氖'], answer: 0, hint: '路燈的黃光。', explain: '鈉的 589.0、589.6 nm 雙線非常有名，也是鈉燈黃光的來源。' },
      { id: 'q2', question: '要確認光源含氫，最好的根據是？', options: ['656、486、434、410 nm 這組亮線都出現', '有一條紅線', '光是粉紅色的'], answer: 0, hint: '只看一條線可靠嗎？', explain: '要看整組特徵譜線是否都出現，單一條線可能和其他元素混淆。' }
    ]
  };
  function startGuide() {
    guide?.destroy?.();
    guide = Lab.guidedStudy($('study-panel'), lessonsFor[topic], `jutor.spectrum.guide.${topic}.v1`, quizFor[topic], `jutor.spectrum.quiz.${topic}.v1`, () => modeName === 'study');
  }

  // ---------- 模式、主題、鍵盤 ----------
  function setMode(name) {
    // 進入自修模式：動畫全部回到初始狀態並停止，等學生按「準備」
    if (name === 'study') { stopAll(); S = Object.assign(fresh(), { my: Object.assign(fresh().my, { right: S.my.right, total: S.my.total }) }); S.lv.level = P.ground(lvEl()).id; if (topic === 'mystery') newMystery(); buildControls(); }
    modeName = name; document.body.dataset.study = String(name === 'study'); document.body.classList.toggle('projection', name === 'projection');
    $('study-panel').hidden = name !== 'study'; $('free-panel').hidden = name !== 'free';
    $('proj-hint').hidden = name !== 'projection'; $('fullscreen').hidden = name !== 'projection';
    [['free-mode', 'free'], ['study-mode', 'study'], ['proj-mode', 'projection']].forEach(([id, n]) => $(id).setAttribute('aria-pressed', String(name === n)));
    if (name !== 'projection' && document.fullscreenElement) document.exitFullscreen?.();
    const url = new URL(location.href); url.searchParams.set('topic', topic); name === 'free' ? url.searchParams.delete('mode') : url.searchParams.set('mode', name);
    try { history.replaceState(null, '', url); } catch (_) { /* 靜態檢視時不更新網址 */ }
    requestAnimationFrame(() => draw());
  }
  function setTopic(name) {
    if (!TOPICS[name]) return; stopAll(); topic = name;
    document.querySelectorAll('[data-topic]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.topic === name)));
    const t = TOPICS[name];
    $('scene-title').textContent = t.title; $('scene-caption').textContent = t.caption;
    $('tasks').innerHTML = t.tasks.map(s => `<p>• ${esc(s)}</p>`).join(''); $('model').innerHTML = t.model;
    if (name === 'mystery' && !S.my.truth.length) newMystery();
    if (name === 'levels') S.lv.level = S.lv.level || P.ground(lvEl()).id;
    buildControls(); startGuide(); setMode(modeName);
  }
  document.querySelectorAll('[data-topic]').forEach(b => b.addEventListener('click', () => setTopic(b.dataset.topic)));
  $('free-mode').onclick = () => setMode('free'); $('study-mode').onclick = () => setMode('study'); $('proj-mode').onclick = () => setMode('projection');
  $('restart').onclick = resetTopic;
  $('fullscreen').onclick = () => { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); };
  document.addEventListener('keydown', e => {
    if (modeName !== 'projection' || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target.tagName, typing = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    if (e.key === 'Escape') { setMode('free'); return; }
    if (typing) return;
    const keys = { 1: 'bench', 2: 'levels', 3: 'sun', 4: 'mystery' };
    if (keys[e.key]) setTopic(keys[e.key]);
    else if (e.key.toLowerCase() === 'r') resetTopic();
    else if (e.key === ' ' && tag !== 'BUTTON' && topic === 'levels' && S.lv.mode === 'tube') { e.preventDefault(); S.lv.tube = !S.lv.tube; after(); }
  });
  let rz = 0; const onResize = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => draw()); };
  window.addEventListener('resize', onResize);
  if ('ResizeObserver' in window) new ResizeObserver(onResize).observe(canvas);
  // 以 ?topic=levels&mode=projection 直接開啟（老師可存成書籤）
  const q = new URLSearchParams(location.search);
  S.lv.level = P.ground(lvEl()).id;
  modeName = ['study', 'projection'].includes(q.get('mode')) ? q.get('mode') : 'free';
  setTopic(TOPICS[q.get('topic')] ? q.get('topic') : 'bench');
})();
