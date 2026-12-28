// 照片處理：在手機上裁切、縮到長邊 1600px、重新編碼成 JPEG（EXIF 與定位不會留下）。
export const MAX_SIDE = 1600;

export async function loadImage(file) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try { await img.decode(); } catch { throw new Error("這張圖打不開，請換一張 JPG 或 PNG"); }
  finally { URL.revokeObjectURL(img.src); }
  return img;
}

const canvasOf = (w, h) => Object.assign(document.createElement("canvas"), { width: Math.round(w), height: Math.round(h) });

// 先縮到可操作的大小再旋轉，避免高畫素照片在舊手機上爆記憶體
export function toCanvas(img, max = 3200) {
  const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(w, h));
  const c = canvasOf(w * k, h * k), g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  return c;
}

export function rotate(src) {
  const c = canvasOf(src.height, src.width), g = c.getContext("2d");
  g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0);
  return c;
}

export async function exportJpeg(src, rect = { x: 0, y: 0, w: 1, h: 1 }, max = MAX_SIDE) {
  const sw = src.width * rect.w, sh = src.height * rect.h, k = Math.min(1, max / Math.max(sw, sh));
  const c = canvasOf(Math.max(1, sw * k), Math.max(1, sh * k)), g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(src, src.width * rect.x, src.height * rect.y, sw, sh, 0, 0, c.width, c.height);
  for (const q of [0.85, 0.7, 0.5]) {
    const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", q));
    if (blob && (blob.size < 1_500_000 || q === 0.5)) return blob;
  }
  throw new Error("照片處理失敗，請再試一次");
}

// 裁切框：回傳 rect，0–1 比例。四角可拉、框內可拖。
export function cropper(stage, canvas, first = { x: 0, y: 0, w: 1, h: 1 }) {
  const rect = { ...first }, MIN = 0.08;
  const box = document.createElement("div");
  box.className = "crop-box";
  for (const c of ["nw", "ne", "sw", "se"]) {
    const h = document.createElement("i");
    h.className = `h ${c}`; h.dataset.c = c; box.append(h);
  }
  stage.replaceChildren(canvas, box);
  const paint = () => Object.assign(box.style, {
    left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%`,
  });
  paint();
  box.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    box.setPointerCapture(e.pointerId);
    const corner = e.target.dataset?.c || "", size = stage.getBoundingClientRect();
    const from = { ...rect, px: e.clientX, py: e.clientY };
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const move = (ev) => {
      const dx = (ev.clientX - from.px) / size.width, dy = (ev.clientY - from.py) / size.height;
      if (!corner) {
        rect.x = clamp(from.x + dx, 0, 1 - rect.w); rect.y = clamp(from.y + dy, 0, 1 - rect.h);
      } else {
        const r = from.x + from.w, b = from.y + from.h;
        if (corner.includes("w")) { rect.x = clamp(from.x + dx, 0, r - MIN); rect.w = r - rect.x; } else rect.w = clamp(from.w + dx, MIN, 1 - from.x);
        if (corner.includes("n")) { rect.y = clamp(from.y + dy, 0, b - MIN); rect.h = b - rect.y; } else rect.h = clamp(from.h + dy, MIN, 1 - from.y);
      }
      paint();
    };
    const up = () => { box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", up); box.removeEventListener("pointercancel", up); };
    box.addEventListener("pointermove", move); box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  });
  return rect;
}
