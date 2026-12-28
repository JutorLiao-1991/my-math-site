// 學生端與後台共用的小工具
export const $ = (sel, root = document) => root.querySelector(sel);

// el("button.primary", { onclick }, "文字", 子元素…)；文字一律走 textContent，不會變成 HTML
export function el(tag, props = {}, ...kids) {
  const [name, ...classes] = tag.split(".");
  const node = document.createElement(name || "div");
  if (classes.length) node.className = classes.join(" ");
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k in node && k !== "list") node[k] = v; else node.setAttribute(k, v === true ? "" : v);
  }
  node.append(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  return node;
}

export class ApiError extends Error { constructor(m, status, code) { super(m); this.status = status; this.code = code; } }

async function fail(res) {
  const b = await res.json().catch(() => ({}));
  return new ApiError(b.error || `連線失敗（${res.status}）`, res.status, b.code);
}

export async function request(url, opts = {}) {
  try { return await fetch(url, { credentials: "same-origin", ...opts }); }
  catch (e) { if (e.name === "AbortError") throw e; throw new ApiError("網路不通，請檢查連線", 0); }
}

export async function api(url, { method = "GET", body, form } = {}) {
  const res = await request(url, {
    method, body: form || (body === undefined ? undefined : JSON.stringify(body)),
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
  });
  if (!res.ok) throw await fail(res);
  return res.json();
}

// 讀 POST 回來的 SSE；on(event, data)
export async function stream(url, opts, on) {
  const res = await request(url, { method: "POST", ...opts });
  if (!res.ok) throw await fail(res);
  const reader = res.body.getReader(), dec = new TextDecoder();
  let buf = "", ended = false;
  for (;;) {
    const { value, done } = await reader.read();
    buf += done ? dec.decode() : dec.decode(value, { stream: true });
    const blocks = buf.split("\n\n");
    buf = blocks.pop();
    for (const b of blocks) {
      const event = /^event: (.*)$/m.exec(b)?.[1], data = /^data: (.*)$/m.exec(b)?.[1];
      if (!event) continue;
      if (event === "done" || event === "error") ended = true;
      on(event, JSON.parse(data));
    }
    if (done) break;
  }
  if (!ended) throw new ApiError("連線中斷了，稍後可以到「我的問題」看結果", 0);
}

let toastTimer;
export function toast(text) {
  let t = $("#toast");
  t ||= el("div", { id: "toast", role: "status" });
  ($("dialog[open]") || document.body).append(t); // 對話框開著時要放在裡面才看得到
  t.textContent = text; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 3500);
}

// 按鈕執行期間鎖住，避免連點；錯誤用提示顯示
export const guard = (fn) => async (e) => {
  const b = e?.currentTarget;
  if (b?.disabled) return;
  if (b && "disabled" in b) b.disabled = true;
  try { await fn(e); } catch (err) { if (err.name !== "AbortError") toast(err.message); } finally { if (b) b.disabled = false; }
};

export const when = (ms) => new Date(ms).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
