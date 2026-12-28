const enc = new TextEncoder();

export class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });

export function b64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const b64url = (bytes) => b64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const randomId = (bytes = 16) => b64url(crypto.getRandomValues(new Uint8Array(bytes)));

export async function sha256(text) {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(text))));
}

// 比對兩個字串，花費時間不透露差在哪裡（先雜湊成等長）
export async function safeEqual(a, b) {
  const [x, y] = await Promise.all([sha256(a), sha256(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

export function cookie(request, name) {
  for (const part of (request.headers.get("Cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

export const taipeiDay = (at = Date.now()) => new Date(at + 8 * 3600e3).toISOString().slice(0, 10);

export const clip = (v, max) => (typeof v === "string" ? v.replace(/\u0000/g, "").trim().slice(0, max) : "");

export async function readJson(request) {
  if (Number(request.headers.get("Content-Length") || 0) > 100_000) throw new HttpError(413, "內容太長");
  try {
    const v = await request.json();
    if (v && typeof v === "object") return v;
  } catch { /* 下面統一回 400 */ }
  throw new HttpError(400, "格式不對");
}

// 檢查是 JPEG，並拿掉 APP1–APP15 與註解區段（EXIF、GPS、XMP 都在裡面）。
// 前端重新編碼時已經去掉，這裡再保險一次，確保定位不會進 R2。
export function cleanJpeg(bytes) {
  const bad = () => new HttpError(415, "照片格式不對，請重新拍一張");
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw bad();
  const keep = [bytes.subarray(0, 2)];
  let i = 2;
  for (;;) {
    if (i + 4 > bytes.length || bytes[i] !== 0xff) throw bad();
    const m = bytes[i + 1];
    if (m === 0xff) { i++; continue; }          // 填充位元組
    if (m === 0xda) break;                      // 影像資料開始，後面原封不動
    const end = i + 2 + ((bytes[i + 2] << 8) | bytes[i + 3]);
    if (end <= i + 3 || end > bytes.length) throw bad();
    if (!((m >= 0xe1 && m <= 0xef) || m === 0xfe)) keep.push(bytes.subarray(i, end));
    i = end;
  }
  keep.push(bytes.subarray(i));
  const out = new Uint8Array(keep.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of keep) { out.set(p, at); at += p.length; }
  return out;
}

// 回傳 SSE Response 與 send。學生中途關掉頁面時 send 靜靜略過，工作照樣做完存檔。
export function sseStream() {
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  let open = true;
  writer.closed.catch(() => { open = false; });
  return {
    response: new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        "Content-Encoding": "identity", // 避免中途被壓縮而整段緩衝
      },
    }),
    async send(event, data) {
      if (!open) return;
      try { await writer.write(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)); } catch { open = false; }
    },
    async close() { try { await writer.close(); } catch { /* 對方已離線 */ } },
  };
}
