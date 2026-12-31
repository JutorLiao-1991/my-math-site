// 書桌場景：模型、開門時間軸、按需渲染。畫面靜止時完全不重畫（不耗電），文字都在 DOM，不在這裡。
import { arc, Batch, box, createGL, ellipsoid, lathe, prism, sheet, tube } from "./gl.js";
import { apply, DOOR_Z, doorFit, HALL, HOG, ITEMS, LAMP, look, mul, place, projection, SEAT, unit } from "./layout.js";

const at = (...p) => place({ at: p }), clamp = (v) => Math.min(1, Math.max(0, v)), mix = (a, b, k) => a + (b - a) * k;
const out = (k) => 1 - (1 - clamp(k)) ** 4, inOut = (k) => { k = clamp(k); return k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2; }, wave = (k) => Math.sin(clamp(k) * Math.PI);
const shift = (hex, k) => [1, 3, 5].map((c) => Math.min(255, Math.max(0, parseInt(hex.slice(c, c + 2), 16) * k)));

// ---------- 模型 ----------
function room() {
  const b = new Batch(), W = "#6b4a37", Z = -2.95;
  b.add(box(24, 18, 0.2, 0.01), W, 10, at(0, 4, Z - 0.1));
  for (const x of [-8, 8]) b.add(box(0.2, 18, 18, 0.01), "#4c3528", 10, at(x, 4, 6));
  b.add(box(24, 0.2, 18, 0.01), "#4a2f1e", 1, at(0, -5.1, 6)); b.add(box(24, 0.2, 18, 0.01), "#3a2a22", 0, at(0, 11, 6));
  b.add(box(24, 0.14, 0.1), "#4a2e1b", 0, at(0, 0.62, Z + 0.04)); // 腰線
  // 夜窗
  const w = at(-1.0, 3.02, Z), F = "#5a3820";
  b.add(sheet(1.7, 1.62, undefined, 1, 6), "#1b2850", 6, mul(w, at(0, 0, 0.02)), ([, y]) => [mix(52, 16, y / 1.62 + 0.5), mix(66, 24, y / 1.62 + 0.5), mix(112, 58, y / 1.62 + 0.5)]);
  b.add(ellipsoid(0.17, 0.17, 0.01, 18), "#fdf0c0", 6, mul(w, at(0.42, 0.36, 0.03))); b.add(ellipsoid(0.15, 0.15, 0.01, 18), "#18224a", 6, mul(w, at(0.35, 0.41, 0.045)));
  for (const [x, y, r] of [[-0.55, 0.5, 0.016], [-0.3, 0.2, 0.012], [-0.62, -0.1, 0.012], [0.16, -0.12, 0.014], [0.62, -0.3, 0.012], [-0.12, 0.6, 0.012]]) b.add(ellipsoid(r, r, 0.005, 6), "#dbe6ff", 6, mul(w, at(x, y, 0.03)));
  for (const [x, y, sx, sy] of [[-0.88, 0, 0.12, 1.86], [0.88, 0, 0.12, 1.86], [0, 0.86, 1.88, 0.12], [0, -0.86, 1.88, 0.12], [0, 0, 0.06, 1.62], [0, 0.02, 1.7, 0.05]]) b.add(box(sx, sy, 0.14, 0.03), F, 2, mul(w, at(x, y, 0.07)));
  b.add(box(2.1, 0.08, 0.34, 0.03), "#6d4527", 1, mul(w, at(0, -0.96, 0.16)));
  // 書架
  const s = at(1.16, 3.0, Z + 0.24), S = "#5b3921";
  for (const y of [-0.78, 0.02, 0.86]) b.add(box(1.76, 0.08, 0.46, 0.02), S, 1, mul(s, at(0, y, 0)));
  for (const x of [-0.85, 0.85]) b.add(box(0.08, 1.7, 0.46, 0.02), S, 2, mul(s, at(x, 0.04, 0)));
  b.add(box(1.7, 1.66, 0.03, 0.01), "#3a2314", 2, mul(s, at(0, 0.04, -0.2)));
  const books = [["#7f4f24", 0.13, 0.52], ["#3f6259", 0.17, 0.6], ["#9a5b3c", 0.11, 0.48], ["#c08a4a", 0.14, 0.57], ["#4a5568", 0.18, 0.55], ["#8c3f2c", 0.12, 0.61], ["#5c6b46", 0.15, 0.5]];
  for (const [row, order] of [[-0.74, [1, 0, 5, 4, 2, 3, 6]], [0.06, [4, 3, 6, 2, 1]]]) {
    let x = -0.76;
    for (const k of order) { const [c, bw, bh] = books[k]; b.add(box(bw, bh, 0.32, 0.02), c, 0, mul(s, at(x + bw / 2, row + bh / 2, 0.02))); b.add(box(bw * 1.01, 0.03, 0.325, 0.01), shift(c, 1.7), 0, mul(s, at(x + bw / 2, row + bh * 0.8, 0.02))); x += bw + 0.012; }
    b.add(box(0.13, 0.52, 0.32, 0.02), "#a8763e", 0, mul(s, place({ at: [x + 0.17, row + 0.27, 0.02], rz: 14 })));
  }
  b.add(lathe([[0.001, 0], [0.13, 0], [0.16, 0.2], [0.15, 0.2], [0.13, 0.17], [0.001, 0.17]]), "#b8683f", 0, mul(s, at(0.6, 0.06, 0.04))); // 小盆栽
  for (let k = 0; k < 9; k++) b.add(ellipsoid(0.045, 0.16, 0.02, 7), k % 2 ? "#55794a" : "#6c9159", 0, mul(s, mul(place({ at: [0.6, 0.24, 0.04], ry: k * 40, rx: 22 + (k % 3) * 14 }), at(0, 0.13, 0))));
  // 書桌
  b.add(box(13, 0.3, 7.3, 0.06), "#a06a42", 1, at(0, -0.15, 0.75));
  b.add(box(12.6, 0.7, 0.16), "#6e4023", 1, at(0, -0.62, 4.1)); for (const x of [-6, 6]) b.add(box(0.5, 4.8, 0.5), "#5e371e", 2, at(x, -2.6, 3.6));
  // 斜面閱讀架
  const t = ITEMS.stand, O = "#8d5730";
  b.add(box(t.w, t.h, 0.07, 0.03), O, 1, mul(t.m, at(0, 0, -0.035))); b.add(box(t.w, 0.09, 0.2, 0.035), "#7a4826", 1, mul(t.m, at(0, -t.h / 2 + 0.03, 0.06)));
  for (const x of [-1.45, 1.45]) b.add(box(0.12, 0.72, 0.12, 0.03), "#6b3f22", 2, at(x, 0.34, -0.55));
  // 檯燈底座與燈臂
  const [lx, , lz] = LAMP.at, [hx, hy, hz] = LAMP.head;
  b.add(lathe([[0.001, 0], [0.42, 0], [0.42, 0.05], [0.36, 0.1], [0.1, 0.13], [0.07, 0.2], [0.001, 0.2]], 28), "#b9812f", 3, at(lx, 0, lz));
  const path = Array.from({ length: 17 }, (_, k) => { const u = k / 16, q = (a, m, z) => (1 - u) ** 2 * a + 2 * u * (1 - u) * m + u * u * z; return [q(lx, lx - 0.35, hx), q(0.12, hy + 0.85, hy + 0.24), q(lz, lz, hz)]; });
  b.add(tube(path, 0.045, 10), "#c08a35", 3);
  // 筆筒
  b.add(lathe([[0.001, 0], [0.17, 0], [0.19, 0.42], [0.165, 0.42], [0.15, 0.06], [0.001, 0.06]]), "#5b6f7c", 11, at(0.5, 0, -2.32));
  for (const [x, z, rx, rz, c] of [[0.46, -2.3, 4, 8, "#d9a441"], [0.55, -2.36, -6, -9, "#b4503a"], [0.5, -2.28, 8, -2, "#4f7a6a"]]) b.add(tube([[0, 0, 0], [0, 0.62, 0], [0, 0.72, 0]], [0.032, 0.032, 0.006], 6), c, 0, place({ at: [x, 0.08, z], rx, rz }));
  return b;
}

// 沿著光線方向擺燈罩
const LIGHT_TO = [0.2, 0, 0.75];
function lampHead() {
  const b = new Batch(), prof = [[0.12, 0.26], [0.16, 0.24], [0.46, -0.2], [0.44, -0.2], [0.14, 0.2]].reverse();
  b.add(lathe(prof, 32), "#a9702f", 4, null, ([, y], c) => c.map((v) => v * mix(1.18, 0.5, clamp((y + 0.2) / 0.46))));
  b.add(lathe([[0.001, 0.31], [0.05, 0.31], [0.13, 0.25], [0.001, 0.2]].reverse(), 20), "#c08a35", 3);
  b.add(ellipsoid(0.13, 0.13, 0.13, 12), "#fff2c4", 4, at(0, -0.1, 0));
  return b;
}
const LAMP_DIR = unit(LIGHT_TO.map((v, k) => v - LAMP.head[k]));
const lampM = (() => { const y = LAMP_DIR.map((v) => -v), x = unit([y[1], -y[0], 0]), z = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...LAMP.head, 1]); })();

function board() {
  const { w, h } = ITEMS.board, b = new Batch(), F = "#8a5730";
  b.add(box(w, h, 0.05, 0.01), "#24463a", 9, at(0, 0, -0.03));
  for (const [x, y, sx, sy] of [[0, h / 2 + 0.05, w + 0.24, 0.13], [0, -h / 2 - 0.05, w + 0.24, 0.13], [-w / 2 - 0.05, 0, 0.13, h + 0.2], [w / 2 + 0.05, 0, 0.13, h + 0.2]]) b.add(box(sx, sy, 0.12, 0.035), F, sx > sy ? 1 : 2, at(x, y, 0));
  b.add(box(w * 0.92, 0.05, 0.2, 0.02), "#7a4a28", 1, at(0, -h / 2 - 0.1, 0.12));
  for (const [x, c, l] of [[-0.7, "#f6f1e4", 0.2], [-0.42, "#f2c14e", 0.15], [0.62, "#e58f7b", 0.17]]) b.add(tube([[0, 0, 0], [l, 0, 0]], 0.025, 7), c, 0, at(x, -h / 2 - 0.05, 0.14));
  b.add(box(0.3, 0.09, 0.12, 0.03), "#3c4a55", 0, at(0.2, -h / 2 - 0.03, 0.13));
  for (const x of [-0.8, 0.8]) { b.add(box(0.1, 1.3, 0.06, 0.02), "#6b3f22", 2, at(x, -0.62, -0.1)); b.add(box(0.08, 1.8, 0.07, 0.02), "#5e371e", 2, place({ at: [x * 0.9, -0.2, -0.56], rx: 26 })); }
  return b;
}

// ---------- 信封、紙墊、AI 進度夾板 ----------
const E = { w: 3.0, h: 1.72 };
function envelope() {
  const b = new Batch(), x = E.w / 2, y = E.h / 2;
  b.add(box(E.w, E.h, 0.03, 0.015), "#cfa36a", 9, at(0, 0, 0));
  b.add(prism([[-x + 0.01, y - 0.01], [-x + 0.01, -y + 0.01], [0.05, -0.06]], 0.012), "#e0b985", 9, at(0, 0, 0.032));
  b.add(prism([[x - 0.01, -y + 0.01], [x - 0.01, y - 0.01], [-0.05, -0.06]], 0.012), "#dcb47e", 9, at(0, 0, 0.032));
  b.add(prism([[-x + 0.02, -y + 0.01], [x - 0.02, -y + 0.01], [0.12, 0.05], [-0.12, 0.05]], 0.012), "#e6c08d", 9, at(0, 0, 0.046));
  return b;
}
function flap() { // 轉軸在上緣
  const b = new Batch(), x = E.w / 2;
  b.add(prism([[-x + 0.01, 0], [-0.16, -0.8], [0.16, -0.8], [x - 0.01, 0]], 0.014), "#eccb9a", 9);
  b.add(lathe([[0.001, 0], [0.24, 0], [0.25, 0.02], [0.235, 0.05], [0.19, 0.055], [0.18, 0.04], [0.001, 0.045]], 26), "#a3201f", 11, place({ at: [0, -0.64, 0.012], rx: 90 }));
  b.add(ellipsoid(0.1, 0.075, 0.03, 12), "#c43a33", 11, at(-0.01, -0.65, 0.055)); b.add(ellipsoid(0.045, 0.03, 0.026, 8), "#d8574b", 11, at(0.09, -0.675, 0.055));
  for (let k = 0; k < 7; k++) { const a = ((28 + k * 22) * Math.PI) / 180; b.add(tube([[Math.cos(a) * 0.08 - 0.01, -0.65 + Math.sin(a) * 0.055, 0.06], [Math.cos(a) * 0.15 - 0.01, -0.65 + Math.sin(a) * 0.12, 0.055]], [0.018, 0.003], 5), "#d04c42", 11); }
  return b;
}
const letter = () => new Batch().add(box(2.72, 1.5, 0.008, 0.004), "#fdfaf2", 0);
const second = () => new Batch().add(box(E.w, E.h, 0.03, 0.015), "#c4965c", 9).add(prism([[-E.w / 2, E.h / 2], [0, -0.1], [E.w / 2, E.h / 2]], 0.01), "#d6ab72", 9, at(0, 0, 0.012));
function sticky() {
  const { w, h } = ITEMS.sticky, b = new Batch();
  b.add(sheet(w, h, (x, y) => 0.015 + 0.42 * Math.max(0, -y - 0.12) ** 2 * (0.35 + Math.abs(x) * 1.6), 14, 8), "#fbdf6b", 0, null, ([, y], c) => c.map((v) => v * mix(0.97, 1.04, y / h + 0.5)));
  b.add(tube([[0, 0, 0.02], [0, 0, 0.12]], [0.035, 0.05], 10), "#b91c1c", 11, at(0, h / 2 - 0.02, 0)); b.add(ellipsoid(0.085, 0.085, 0.045, 14), "#dc2f2f", 11, at(0, h / 2 - 0.02, 0.14));
  return b;
}
const pencil = (b, m, c = "#e0a02f") => b.add(tube([[0, 0, 0], [1.25, 0, 0]], 0.05, 6), c, 11, m).add(tube([[1.25, 0, 0], [1.42, 0, 0]], [0.05, 0.012], 6), "#ecd2a4", 0, m).add(tube([[1.41, 0, 0], [1.46, 0, 0]], [0.014, 0.002], 6), "#2a2a2a", 0, m).add(tube([[-0.14, 0, 0], [0, 0, 0]], 0.052, 8), "#d9776a", 0, m);
function pad() {
  const { w, h } = ITEMS.pad, b = new Batch();
  b.add(box(w, h, 0.04, 0.01), "#e9e2d2", 0, place({ at: [0.04, -0.02, -0.045], rz: -2.4 }));
  b.add(box(w, h, 0.05, 0.01), "#f8f3e7", 7, at(0, 0, 0)); b.add(box(w + 0.04, 0.16, 0.07, 0.02), "#7a3b26", 0, at(0, h / 2 - 0.06, 0));
  return pencil(b, place({ at: [0.58, -0.68, 0.09], rz: 9 }));
}
function task() {
  const { w, h } = ITEMS.task, b = new Batch();
  b.add(box(w + 0.14, h + 0.2, 0.05, 0.03), "#6f4426", 1, at(0, 0.02, -0.035)); b.add(box(w - 0.06, h - 0.06, 0.012, 0.004), "#fbf7ec", 0, at(0, -0.02, 0.002));
  b.add(box(0.72, 0.13, 0.08, 0.03), "#c9a25a", 3, at(0, h / 2 + 0.03, 0.03)); b.add(tube(arc(0.13, 0, 180, 10, [0, h / 2 + 0.09, 0.03]), 0.022, 8), "#c9a25a", 3);
  return b;
}
function book() {
  const { w, h } = ITEMS.book, b = new Batch();
  b.add(box(w - 0.1, h - 0.08, 0.13, 0.01), "#efe6d2", 0, at(0.02, 0.0, -0.1)); b.add(box(w, h, 0.035, 0.015), "#5d3a22", 9, at(0, 0, -0.018)); b.add(box(w, h, 0.03, 0.015), "#4a2d1a", 9, at(0, 0, -0.185));
  b.add(box(0.2, h, 0.2, 0.05), "#3f2514", 9, at(-w / 2 + 0.06, 0, -0.1));
  b.add(box(w - 0.5, h - 0.2, 0.01, 0.004), "#f4ead3", 9, at(0.08, 0, 0.002));
  for (const [k, c] of ["#c9573f", "#d99a3a", "#5d8a72"].entries()) b.add(box(0.3, 0.16, 0.02, 0.008), c, 0, at(0.55 + k * 0.38, h / 2 + 0.05, -0.06 - k * 0.03));
  return b;
}

// ---------- 刺蝟 ----------
function hog() {
  const body = new Batch(), head = new Batch(), open = new Batch(), closed = new Batch(), ear = new Batch(), specs = new Batch();
  body.add(ellipsoid(0.5, 0.42, 0.44, 20), "#5b3a22", 8, at(0, 0.42, -0.05));
  const tint = (tip) => ([, y], c) => (y > 0.1 ? tip : c);
  for (let k = 0, n = 330; k < n; k++) { // 斐波那契球面撒刺，臉的方向留空
    const y = 1 - (2 * (k + 0.5)) / n, r = Math.sqrt(1 - y * y), a = k * 2.39996, d = [Math.cos(a) * r, y, Math.sin(a) * r];
    if (d[1] < -0.45 || (d[2] > 0.42 && d[1] < 0.72 && Math.abs(d[0]) < 0.8)) continue;
    const p = [d[0] * 0.47, 0.42 + d[1] * 0.39, -0.05 + d[2] * 0.41], up = unit([d[0], d[1] + 0.25, d[2] - 0.38]), x = unit([up[1], -up[0], 0.001]), z = [x[1] * up[2] - x[2] * up[1], x[2] * up[0] - x[0] * up[2], x[0] * up[1] - x[1] * up[0]];
    body.add({ ...tube([[0, 0, 0], [0, 0.1, 0], [0, 0.23, 0]], [0.045, 0.036, 0.003], 5) }, ["#6b4527", "#7d5230", "#533319"][k % 3], 8, new Float32Array([...x, 0, ...up, 0, ...z, 0, ...p, 1]), tint(shift("#e2bf8f", 0.9 + (k % 4) * 0.06)));
  }
  const cream = "#f2cfa4";
  head.add(ellipsoid(0.34, 0.29, 0.25, 18), cream, 8, at(0, 0, 0)); head.add(ellipsoid(0.13, 0.105, 0.15, 14), "#f6dcba", 8, at(0, -0.07, 0.22)); head.add(ellipsoid(0.055, 0.045, 0.045, 12), "#2a1c16", 11, at(0, -0.035, 0.37));
  for (const x of [-1, 1]) {
    head.add(ellipsoid(0.06, 0.038, 0.02, 10), "#f08a72", 0, place({ at: [x * 0.215, -0.075, 0.182], ry: x * 44 }));
    open.add(ellipsoid(0.048, 0.056, 0.034, 12), "#1c1412", 11, at(x * 0.125, 0.05, 0.219)); open.add(ellipsoid(0.016, 0.016, 0.01, 6), "#ffffff", 6, at(x * 0.125 + 0.015, 0.072, 0.247));
    closed.add(tube(arc(0.05, 200, 340, 8, [x * 0.125, 0.06, 0.226]), 0.011, 6), "#2a1c16", 0);
    specs.add(tube(arc(0.092, 0, 360, 22, [x * 0.125, 0.045, 0.272]), 0.013, 7), "#c98a2e", 3); specs.add(tube([[x * 0.215, 0.05, 0.265], [x * 0.33, 0.07, 0.02]], 0.01, 6), "#c98a2e", 3);
    body.add(ellipsoid(0.1, 0.06, 0.13, 10), "#e3c39c", 8, at(x * 0.2, 0.07, 0.34)); // 腳掌
  }
  specs.add(tube([[-0.035, 0.055, 0.278], [0, 0.07, 0.282], [0.035, 0.055, 0.278]], 0.011, 6), "#c98a2e", 3);
  ear.add(ellipsoid(0.1, 0.115, 0.05, 12), "#d6ac80", 8, at(0, 0.08, 0)); ear.add(ellipsoid(0.06, 0.07, 0.03, 10), "#eab8a0", 8, at(0, 0.075, 0.032));
  const cushion = new Batch().add(lathe([[0.001, 0], [0.42, 0], [0.55, 0.04], [0.57, 0.09], [0.52, 0.14], [0.3, 0.17], [0.001, 0.15]], 28), "#a8402e", 9, at(0, HOG.pile, 0));
  let y = 0; for (const [c, h, w, ry] of [["#3f6259", 0.2, 1.24, 7], ["#b98544", 0.16, 1.16, -5], ["#4a5a78", 0.2, 1.2, 3]]) { const m = place({ at: [0, y + h / 2, 0], ry }); cushion.add(box(w, h, 0.95, 0.03), c, 9, m).add(box(w - 0.04, h - 0.07, 0.03, 0.005), "#efe6d2", 0, mul(m, at(0.03, 0, 0.47))); y += h; }
  return { body, head, open, closed, ear, specs, cushion };
}

// ---------- 走廊與門 ----------
const HINGE = -3, LEAF = 6;
function hall() {
  const b = new Batch(), W = "#3a4560", z = DOOR_Z, F = "#6e4527";
  b.add(box(8, 22, 0.3, 0.02), W, 10, at(-7.2, 3, z)); b.add(box(8, 22, 0.3, 0.02), W, 10, at(7.2, 3, z)); b.add(box(8, 7, 0.3, 0.02), W, 10, at(0, 10.7, z));
  b.add(box(5, 1.1, 0.12, 0.03), "#2b3347", 0, at(-5.9, -4.4, z + 0.2)); b.add(box(5, 1.1, 0.12, 0.03), "#2b3347", 0, at(5.9, -4.4, z + 0.2));
  for (const x of [-3.22, 3.22]) b.add(box(0.5, 12.5, 0.7, 0.08), F, 2, at(x, 1.1, z + 0.1)); b.add(box(7.0, 0.55, 0.74, 0.08), F, 1, at(0, 7.3, z + 0.1));
  b.add(box(24, 0.3, 30, 0.02), "#2f3547", 0, at(0, -5.15, z + 15)); b.add(box(6.6, 0.06, 0.8, 0.03), "#4a2f1e", 0, at(0, -4.98, z));
  b.add(box(5.0, 0.05, 2.4, 0.02), "#5a3a34", 9, at(0, -4.97, z + 2.4)); // 門墊
  return b;
}
function leaf() {
  const b = new Batch(), c = "#8f5a32", x = LEAF / 2, P = "#7a4a28";
  // 四邊門框圍住毛玻璃，下半是凹板
  for (const [cx, cy, w, h] of [[0.6, 1, 1.2, 12], [LEAF - 0.6, 1, 1.2, 12], [x, 6.35, 3.7, 1.3], [x, 0.35, 3.7, 1.5], [x, -4.3, 3.7, 1.4]]) b.add(box(w, h, 0.26, 0.05), c, 2, at(cx, cy, 0));
  b.add(box(3.7, 3.4, 0.12, 0.04), P, 2, at(x, -2.0, 0)); b.add(box(2.9, 2.6, 0.2, 0.08), c, 2, at(x, -2.0, 0.02));
  b.add(box(3.7, 4.7, 0.06, 0.01), "#ffc873", 5, at(x, 3.4, 0));
  b.add(box(0.12, 4.7, 0.16, 0.03), P, 2, at(x, 3.4, 0.02)); b.add(box(3.7, 0.12, 0.16, 0.03), P, 2, at(x, 4.3, 0.02));
  // 刺蝟剪影
  const sil = [[-1.0, 0]]; for (let k = 0; k <= 9; k++) { const a = Math.PI * (1 - k / 11.5), r = 1; sil.push([Math.cos(a) * r - 0.1, Math.sin(a) * r * 0.86], [Math.cos(a - 0.12) * 1.26 - 0.1, Math.sin(a - 0.12) * 1.1]); } sil.push([0.95, 0.4], [1.22, 0.14], [1.2, 0.02], [1.05, 0]);
  const flat = [...sil].reverse(); for (let k = 1; k < flat.length - 1; k++) b.add(prism([[0, 0.01], flat[k], flat[k + 1]], 0.03), "#3d2413", 0, at(x, 1.35, 0.05)); b.add(prism([[0, 0.01], [1.05, 0], [1.2, 0.02]], 0.03), "#3d2413", 0, at(x, 1.35, 0.05));
  // 門牌
  b.add(box(ITEMS.plaque.w, ITEMS.plaque.h, 0.12, 0.05), "#e8c48c", 9, at(x, 0.35, 0.2));
  b.add(lathe([[0.001, 0], [0.26, 0], [0.26, 0.06], [0.001, 0.08]], 20), "#c08a35", 3, place({ at: [5.4, 0.2, 0.13], rx: 90 }));
  return b;
}
const handle = () => new Batch().add(tube([[0, 0, 0], [0, 0, 0.34]], 0.09, 12), "#d19a3c", 3).add(tube([[0.06, 0, 0.34], [-0.4, 0, 0.36], [-0.86, -0.03, 0.33]], [0.1, 0.085, 0.07], 12), "#d19a3c", 3);

// ---------- 場景 ----------
export async function createScene(canvas, { force = false, low = false, still = false, density = 0, seat, onView = () => {}, onLost = () => {}, onSlow = () => {} }) {
  const G = await createGL(canvas, { caveat: !force, fine: !low, shadow: low ? 512 : 1024 });
  if (!G) return null;
  const H = hog(), M = Object.fromEntries(Object.entries({
    room: room(), lamp: lampHead(), board: board(), mail: envelope(), flap: flap(), letter: letter(), second: second(), sticky: sticky(), pad: pad(), task: task(), book: book(), ...H,
    glow: new Batch().add(sheet(2, 2), "#ffb765", 13), contact: new Batch().add(sheet(2, 2), "#ffffff", 14),
  }).map(([k, b]) => [k, G.mesh(b)]));

  const light = { at: LAMP.head.map((v, k) => v + LAMP_DIR[k] * 0.12), dir: LAMP_DIR, lamp: 1, glow: 0.72, hall: 0 };
  light.vp = mul(new Float32Array([0.62, 0, 0, 0, 0, 0.62, 0, 0, 0, 0, -1.05, -1, 0, 0, -0.62, 0]), look(light.at, LIGHT_TO));
  // 狀態：center 是桌面中央的東西（A 紙墊、B 信封、C 夾板、null 還在載入）
  const S = { center: null, multi: false, shown: { A: 0, B: 0, C: 0 }, bright: 1, dim: 1, warm: 1, lift: 0, flap: 0, letter: 0, ear: 0, breath: 0, pose: { yaw: -18, nod: 16, sit: 0 }, eyes: "closed", door: null };
  const POSE = { A: { yaw: -18, nod: 16, sit: 0 }, B: { yaw: -52, nod: 6, sit: 1 }, C: { yaw: -46, nod: 20, sit: 0.7 } };
  let W = 1, Hh = 1, dpr = 1, cap = density || Math.min(low ? 1.25 : 2, devicePixelRatio || 1), camera = null, dirty = true, shadows = true, raf = 0, timer = 0, paused = false, dead = false, freed = false;

  const CENTER = ITEMS.stand.m, fx = (m, sx, sy, sz = 1) => mul(m, place({ s: [sx, sy, sz] }));
  function items() {
    const list = [{ mesh: M.room, cast: true }, { mesh: M.lamp, m: lampM }, { mesh: M.board, m: ITEMS.board.m, cast: true }, { mesh: M.book, m: ITEMS.book.m, cast: true }, { mesh: M.cushion, m: at(...HOG.at), cast: true }];
    const flat = (x, z, w, h, a) => list.push({ mesh: M.contact, m: fx(place({ at: [x, 0.004, z], rx: -90 }), w, h), fx: "blend", alpha: a });
    flat(0, 0.32, 1.95, 1.25, 0.5); flat(0, 2.16, 1.9, 0.62, 0.5); flat(HOG.at[0], HOG.at[2], 0.86, 0.74, 0.5); flat(-0.6, -1.9, 1.35, 0.42, 0.45); flat(LAMP.at[0], LAMP.at[2], 0.56, 0.56, 0.5); flat(0.5, -2.32, 0.28, 0.28, 0.5);
    list.push({ mesh: M.glow, m: fx(at(LAMP.head[0], LAMP.head[1] - 0.1, LAMP.head[2]), 1.7, 1.7), fx: "add", alpha: 0.34 });
    for (const [k, a] of Object.entries(S.shown)) {
      if (a <= 0) continue;
      const up = at(0, 0, (1 - out(a)) * 0.35 + (k === "B" ? S.lift : 0)), alpha = clamp(a * 1.5), put = (mesh, m, cast = true) => list.push({ mesh, m, cast, alpha });
      if (k === "A") put(M.pad, mul(ITEMS.pad.m, up));
      if (k === "C") put(M.task, mul(ITEMS.task.m, up));
      if (k === "B") {
        const m = mul(ITEMS.mail.m, up);
        if (S.multi) put(M.second, mul(CENTER, place({ at: [-0.07, 0.17, 0.035], rz: 3.4 })));
        put(M.mail, m); put(M.letter, mul(m, at(0, -0.04 + S.letter * 0.95, 0.024)));
        put(M.flap, mul(m, place({ at: [0, E.h / 2 - 0.01, 0.06], rx: -150 * S.flap })));
        put(M.sticky, mul(ITEMS.sticky.m, up));
      }
    }
    // 刺蝟
    const p = S.pose, br = 1 + 0.028 * wave(S.breath), base = mul(at(HOG.at[0], HOG.pile + 0.14, HOG.at[2]), place({ ry: p.yaw * 0.45, rx: -10 * p.sit, s: [1, (0.9 + 0.1 * p.sit) * br, 1] }));
    const head = mul(base, place({ at: [0, 0.36 + 0.07 * p.sit, 0.27], ry: p.yaw * 0.55, rx: p.nod + 10 * p.sit }));
    list.push({ mesh: M.body, m: base, cast: true }, { mesh: M.head, m: head, cast: true }, { mesh: S.eyes === "closed" ? M.closed : M.open, m: head });
    if (S.eyes === "specs") list.push({ mesh: M.specs, m: head });
    list.push({ mesh: M.ear, m: mul(head, place({ at: [-0.24, 0.17, -0.02], rz: 24 })) }, { mesh: M.ear, m: mul(head, place({ at: [0.24, 0.17, -0.02], rz: -24 + S.ear })) });
    if (S.door) {
      const d = S.door, m = mul(at(HINGE, 0, DOOR_Z), place({ ry: d.angle })); d.m = m;
      list.push({ mesh: M.hall }, { mesh: M.leaf, m }, { mesh: M.handle, m: mul(m, place({ at: [5.4, 0.2, 0.16], rz: d.press })) },
        { mesh: M.glow, m: mul(m, fx(at(LEAF / 2, 3.3, 0.5), 4.4, 4.6)), fx: "add", alpha: 0.26 * light.glow },
        { mesh: M.spill, m: fx(place({ at: [0, -4.93, DOOR_Z + 4], rx: 90 }), 3.6 + d.open, 4.4), fx: "add", alpha: 0.25 + 0.75 * d.open });
    }
    return list;
  }

  function draw() {
    dirty = false;
    const c = camera || (camera = { eye: SEAT.eye, v: look(SEAT.eye, SEAT.at), fit: seat(W, Hh) });
    light.lamp = S.bright * S.dim * S.warm;
    G.render(items(), { eye: c.eye, v: c.v, p: projection(c.fit, W, Hh) }, light, { shadows });
    shadows = false; onView(c.v, c.fit, S.door && mul(S.door.m, at(LEAF / 2, 0.35, 0.27)));
  }
  // ---------- 時間軸 ----------
  const tracks = new Set();
  // step(經過毫秒) 回傳 true 代表結束；fps 給慢動作（呼吸、燈光）省電用
  const play = (step, { fps = 0 } = {}) => new Promise((done) => { tracks.add({ step, fps, done, t0: 0 }); wake(); });
  const wake = () => { if (dead || paused || freed || raf || document.hidden) return; clearTimeout(timer); timer = 0; raf = requestAnimationFrame(tick); };
  const frames = [];
  function tick(now) {
    raf = 0;
    if (dead || paused || freed) return;
    for (const t of tracks) { t.t0 ||= now; if (t.step(now - t.t0)) { tracks.delete(t); t.done(); } }
    draw(); frames.push(now); if (frames.length > 240) frames.shift();
    if (!tracks.size) return;
    const slow = [...tracks].every((t) => t.fps);
    if (slow) timer = setTimeout(() => { timer = 0; wake(); }, 1000 / Math.max(...[...tracks].map((t) => t.fps)) - 8); else raf = requestAnimationFrame(tick);
  }
  const redraw = (shadow = true) => { dirty = true; shadows ||= shadow; wake(); };
  const tween = (ms, fn, opt) => (still ? (fn(1), redraw(), Promise.resolve()) : play((t) => { fn(clamp(t / ms)); return t >= ms; }, opt));

  function size() {
    dpr = cap; const w = Math.max(1, Math.round(W * dpr)), h = Math.max(1, Math.round(Hh * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); if (!dead) { api.dispose(); onLost(); } });

  // 量最近的畫格間隔：先降解析度，降到底還是慢就回報改用 2D。省電模式的 30fps 不算慢
  function tune() {
    if (frames.length < 9 && !(frames.length > 3 && frames.at(-1) - frames[0] > 500)) return "wait"; // 越慢的機器越早有結論
    const gaps = frames.slice(1).map((t, k) => t - frames[k]).sort((a, b) => a - b), mid = gaps[gaps.length >> 1];
    if (mid < 38) return "ok";
    if (cap > 1) { cap = cap > 1.5 && mid < 75 ? 1.5 : 1; size(); frames.length = 0; return "lower"; }
    if (mid > 55 && !force) { onSlow(mid); return "slow"; }
    return "ok";
  }

  const meter = () => { let n = 0, last = "wait"; return () => { if (n < 3) { const r = tune(); if (r !== "wait") { n++; last = r; frames.splice(0, Math.max(0, frames.length - 1)); } } return last; }; }; // 最多下三次結論

  const cam = (eye, to, fit) => { camera = { eye, v: look(eye, to), fit }; };
  const seated = () => { camera = null; };
  const blend = (a, b, k) => ({ s: a.s * (b.s / a.s) ** k, ox: mix(a.ox, b.ox, k), oy: mix(a.oy, b.oy, k) });
  // 開門分鏡：0–450 門前、–1150 推門、–1850 入座、–2200 就緒
  function doorAt(t) {
    const p1 = clamp(t / 450), p2 = out((t - 450) / 700), k = inOut((t - 1150) / 700), z = HALL.eye[2] - 3 * p2, d = S.door;
    d.press = 8 * Math.sin(clamp(t / 450) * Math.PI * 0.75) * (1 - p2); d.open = p2; d.angle = 68 * p2 + 20 * k;
    light.glow = mix(0.72, 1, p1); light.hall = 1 - inOut((t - 1150) / 500); S.dim = mix(0.45, 1, clamp((t - 700) / 1000));
    const eye = [0, mix(HALL.eye[1], SEAT.eye[1], k * k), mix(z, SEAT.eye[2], k)], to = [0, mix(HALL.at[1], SEAT.at[1], k), SEAT.at[2] * k];
    cam(eye, to, blend(doorFit(W, Hh), seat(W, Hh), k));
  }
  let leave = null;
  const api = {
    stats: () => ({ ...G.stats, dpr, frames: [...frames], active: tracks.size, size: [canvas.width, canvas.height] }),
    tune, redraw, snap: () => { shadows = true; draw(); }, // 立刻畫一格，拍靜態圖用
    resize(w, h) { if (!w || !h) return; W = w; Hh = h; if (freed) return; size(); if (!S.door) seated(); draw(); },
    // 先畫好門前第一格，交接給靜態門圖
    prepareDoor() {
      for (const [k, make] of Object.entries({ hall, leaf, handle, spill: () => new Batch().add(sheet(2, 2), "#e08a3a", 15) })) M[k] = G.mesh(make());
      S.door = { angle: 0, press: 0, open: 0 }; doorAt(0); shadows = true; draw();
    },
    async door(from = 0) {
      let stop = false; leave = () => { stop = true; };
      frames.length = 0; const speed = meter();
      await play((t) => {
        t += from; if (stop) return true;
        if (speed() === "slow") return true;
        doorAt(Math.min(t, 2200));
        const k = clamp((t - 1850) / 350); S.lift = 0.06 * (1 - out(k)); S.ear = 3 * wave(k); if (t > 1850) shadows = true; // 信封落到架上，影子要跟著
        return t >= 2200;
      });
      api.closeDoor();
    },
    closeDoor() { leave?.(); leave = null; if (!S.door) return; S.door = null; S.dim = 1; S.lift = S.ear = 0; light.hall = 0; for (const k of ["hall", "leaf", "handle", "spill"]) M[k].free(); seated(); redraw(); },
    // 沒播開門就入座時（回訪、3D 晚到），用燈光漸亮的這一小段量速度
    async settle() {
      if (still) return;
      frames.length = 0; const speed = meter();
      await play((t) => { const r = speed(); S.warm = mix(0.86, 1, out(t / 450)); return r === "slow" || (t >= 450 && (r === "ok" || t > 3000)); });
      S.warm = 1;
    },
    burn: (ms) => { frames.length = 0; return play((t) => { shadows = true; return t >= ms; }); }, // 量極限用：每格都重畫，含陰影
    async center(kind, multi = false, now = false) {
      const old = S.center, p = POSE[kind || "A"], from = { ...S.pose };
      if (old === kind && S.multi === multi) { if (now) redraw(); return; }
      S.multi = multi; S.center = kind; S.eyes = kind === "B" ? "open" : kind === "C" ? "specs" : "closed"; S.flap = S.letter = 0;
      const step = (k) => {
        for (const c of ["A", "B", "C"]) if (c === kind) S.shown[c] = Math.max(S.shown[c], k); else S.shown[c] = Math.min(S.shown[c], 1 - k);
        const e = inOut(k); S.pose = { yaw: mix(from.yaw, p.yaw, e), nod: mix(from.nod, p.nod, e), sit: mix(from.sit, p.sit, e) }; shadows = true;
      };
      if (now) { step(1); redraw(); } else await tween(320, step);
    },
    // 拆信：0–100ms 掀蓋、80–280ms 抽信
    async open() { await tween(280, (k) => { S.flap = out((k * 280) / 100); S.letter = out((k * 280 - 80) / 200); shadows = true; }); },
    shut() { S.flap = S.letter = 0; redraw(); },
    twitch: () => (still ? Promise.resolve() : tween(360, (k) => { S.ear = 9 * Math.sin(k * Math.PI * 3) * (1 - k); })),
    lamp: (on) => { const a = S.bright, b = on ? 1 : 0.42; return tween(350, (k) => { S.bright = mix(a, b, k); }); },
    // 慢動作：8 秒呼吸一次；AI 解題時燈光 2.4 秒一個循環
    idle(pulse) {
      for (const t of [...tracks]) if (t.idle) tracks.delete(t);
      clearInterval(api.breathing); if (still) { S.dim = 1; return; }
      const add = (step, fps) => { const t = { step, fps, done() {}, t0: 0, idle: true }; tracks.add(t); wake(); };
      if (pulse) add((t) => { S.dim = 0.86 + 0.14 * Math.cos((t / 2400) * 2 * Math.PI); return false; }, 15); else S.dim = 1;
      api.breathing = setInterval(() => { if (!paused && !document.hidden && !freed) add((t) => { S.breath = t / 1800; return t >= 1800; }, 15); }, 8000);
    },
    pause() { paused = true; cancelAnimationFrame(raf); clearTimeout(timer); raf = timer = 0; },
    resume() { if (dead) return; paused = false; if (freed) { freed = false; size(); shadows = true; draw(); } if (dirty || tracks.size) wake(); },
    // 叫出相機時把繪圖緩衝區縮到 1px，避免低階手機記憶體不足而重整
    free() { if (dead) return; api.pause(); freed = true; canvas.width = canvas.height = 1; },
    dispose() { if (dead) return; api.pause(); dead = true; clearInterval(api.breathing); for (const t of tracks) t.done(); tracks.clear(); G.lose(); },
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden && tracks.size) wake(); });
  return api;
}
