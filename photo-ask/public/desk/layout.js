// 取景與投影：3D、2D 靜態版、可點範圍共用同一份座標，切換時版面不會跳。純運算，沒有 DOM 也沒有 WebGL。
// 世界座標：x 右、y 上、z 朝學生；桌面是 y = 0，1 單位在畫面上約 100px。
export const mul = (a, b) => { // 4×4，欄優先
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
};
const D = Math.PI / 180;
// 位移 → 轉 y → 轉 x → 轉 z → 縮放，角度用度
export function place({ at = [0, 0, 0], ry = 0, rx = 0, rz = 0, s = 1 } = {}) {
  const [sx, sy, sz] = Array.isArray(s) ? s : [s, s, s];
  const a = Math.cos(ry * D), b = Math.sin(ry * D), c = Math.cos(rx * D), d = Math.sin(rx * D), e = Math.cos(rz * D), f = Math.sin(rz * D);
  return new Float32Array([
    (a * e + b * d * f) * sx, c * f * sx, (-b * e + a * d * f) * sx, 0,
    (-a * f + b * d * e) * sy, c * e * sy, (b * f + a * d * e) * sy, 0,
    b * c * sz, -d * sz, a * c * sz, 0, at[0], at[1], at[2], 1]);
}
export const apply = (m, [x, y, z]) => [0, 1, 2].map((r) => m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]);
const sub = (a, b) => a.map((v, i) => v - b[i]), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function look(eye, at) {
  const z = unit(sub(eye, at)), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

// 坐在書桌前（約 40° 俯視）與站在門前的兩個機位
export const SEAT = { eye: [0, 6.5, 7.2], at: [0, 0.3, 0.05] };
export const HALL = { eye: [0, 1.7, 34], at: [0, 1.7, 0] };
export const DOOR_Z = 14;

// 靜態圖涵蓋的範圍（以「距離 1 時的寬高」為單位，原點是鏡頭中心，y 向下）。desk.css 的比例要跟這裡一致
export const ROOM = { x0: -0.34, x1: 0.34, y0: -0.62, y1: 0.36 };
export const DOOR = { x0: -0.216, x1: 0.216, y0: -0.43, y1: 0.51 };
// 一定要看得到的內容：左右半寬、上緣（黑板頂）、下緣（題目本前緣）
export const CONTENT = { half: 0.196, top: -0.255, bottom: 0.246 };

// 各物件的擺放。面板的本地座標：x 右、y 上、z 朝外。信封等物件放在斜面閱讀架上，朝學生傾斜 20°，字才不會被壓扁
const stand = place({ at: [0, 0.4, 0.3], rx: -70 }), on = (o) => mul(stand, place(o));
export const ITEMS = {
  board: { m: place({ at: [-0.6, 0.98, -1.75], rx: -14, ry: 3 }), w: 2.36, h: 1.12 },
  stand: { m: stand, w: 3.3, h: 2.04 },
  mail: { m: on({ at: [0, 0.12, 0.07] }), w: 3.0, h: 1.72 },
  sticky: { m: on({ at: [0.03, -0.46, 0.15], rz: 1.2 }), w: 2.7, h: 0.92 },
  pad: { m: on({ at: [-0.1, 0.03, 0.09], rz: 1.4 }), w: 2.7, h: 1.72 },
  task: { m: on({ at: [0, 0, 0.09] }), w: 2.96, h: 1.66 },
  book: { m: place({ at: [0, 0.2, 2.16], rx: -90 }), w: 3.0, h: 0.86 },
  plaque: { m: null, w: 2.7, h: 0.7 }, // 門牌掛在會轉的門扇上，矩陣由 scene.js 算
};
export const HOG = { at: [1.27, 0, -1.42], pile: 0.56 };
export const LAMP = { at: [-1.72, 0, -2.2], head: [-0.7, 2.62, -1.35] };

export const corners = ({ m, w, h, z = 0.02 }) => [[-w / 2, h / 2, z], [w / 2, h / 2, z], [w / 2, -h / 2, z], [-w / 2, -h / 2, z]].map((p) => apply(m, p));
// view：look() 的結果；fit：{ s, ox, oy }，把距離 1 的平面換成畫面 px
export function toScreen(p, view, { s, ox, oy }) {
  const [x, y, z] = apply(view, p);
  return [ox + (s * x) / -z, oy - (s * y) / -z];
}
export const screenQuad = (item, view, fit) => corners(item).map((p) => toScreen(p, view, fit));
export function bounds(points, min = 44) { // 外框，小於 min 就往四周補到可以點
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  let x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y;
  if (w < min) { x -= (min - w) / 2; w = min; }
  if (h < min) { y -= (min - h) / 2; h = min; }
  return { x, y, w, h };
}
const ball = ([x, y, z], rx, ry) => [[x - rx, y - ry, z], [x + rx, y - ry, z], [x - rx, y + ry, z], [x + rx, y + ry, z]];
export const HIT = {
  hog: ball([HOG.at[0], 1.08, HOG.at[2]], 0.56, 0.5),
  lamp: ball([LAMP.head[0] - 0.1, LAMP.head[1] - 0.02, LAMP.head[2]], 0.52, 0.42),
};

// GL 投影矩陣，和 toScreen 完全相同的取景
export function projection({ s, ox, oy }, W, H, near = 0.5, far = 60) {
  return new Float32Array([(2 * s) / W, 0, 0, 0, 0, (2 * s) / H, 0, 0, 1 - (2 * ox) / W, (2 * oy) / H - 1, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
}
// 把 w×h 的平面 HTML 貼到畫面上的四邊形（左上、右上、右下、左下）
export function matrix3d(w, h, [a, b, c, d]) {
  const dx1 = b[0] - c[0], dx2 = d[0] - c[0], sx = a[0] - b[0] + c[0] - d[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], sy = a[1] - b[1] + c[1] - d[1];
  const q = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / q, k = (dx1 * sy - sx * dy1) / q;
  const v = [b[0] - a[0] + g * b[0], b[1] - a[1] + g * b[1], 0, g, d[0] - a[0] + k * d[0], d[1] - a[1] + k * d[1], 0, k, 0, 0, 1, 0, a[0], a[1], 0, 1];
  for (let i = 0; i < 4; i++) { v[i] /= w; v[4 + i] /= h; }
  return `matrix3d(${v.map((n) => +n.toFixed(7)).join(",")})`;
}
// 書桌取景。desk.css 用 calc() 算同一條式子，讓載入 JS 之前的靜態圖就在正確位置
export const PAD = 12, TOP = 58;
export function seatFit(W, H, ctaH) {
  const s = Math.min((W / 2 - PAD) / CONTENT.half, (H - TOP - ctaH) / (CONTENT.bottom - CONTENT.top));
  return { s, ox: W / 2, oy: H - ctaH - CONTENT.bottom * s };
}
// 門前取景，等同 CSS 的 background-size: cover、background-position: 50% 44%
export function doorFit(W, H) {
  const s = Math.max(W / (DOOR.x1 - DOOR.x0), H / (DOOR.y1 - DOOR.y0));
  return { s, ox: W / 2, oy: (H - (DOOR.y1 - DOOR.y0) * s) * 0.44 - DOOR.y0 * s };
}
