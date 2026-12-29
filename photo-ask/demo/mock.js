// 驗收頁：用假資料跑「真的」學生 App（public/ 底下的檔案），不連後端、不用金鑰。只給驗收用，Worker 不會部署這個資料夾。
(async function () {
  "use strict";
  const P = "../public/", SAVE = "desk_demo", here = location.pathname, real = window.fetch.bind(window), wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const query = new URLSearchParams(location.search);
  let conf = { unread: 2, state: "", enter: "door", still: false, quota: 20 };
  try { conf = { ...conf, ...JSON.parse(sessionStorage.getItem(SAVE) || "{}") }; } catch { /* 用預設 */ }
  for (const [k, v] of query) if (k in conf) conf[k] = typeof conf[k] === "number" ? Number(v) : typeof conf[k] === "boolean" ? v === "1" : v;

  // ---------- 假資料：題目都是虛構的，沒有任何真實學生 ----------
  const now = Date.now(), MIN = 60e3;
  const BASE = [
    ["math", "空間平面與直線", "求兩平行平面 $E_1: 2x-y+2z=4$ 與 $E_2: 4x-2y+4z=-1$ 的距離。", "兩平面的係數要先化成一樣，才能代距離公式。", "1. 把 $E_1$ 乘以 2：$4x-2y+4z=8$\n2. 距離 $=\\dfrac{|8-(-1)|}{\\sqrt{4^2+(-2)^2+4^2}}=\\dfrac{9}{6}=\\dfrac{3}{2}$", "$\\dfrac{3}{2}$", "法向量外積算對了！卡住是因為忘記先把兩平行平面係數化同，再代距離公式。\n\n先把 $E_1$ 整式乘以 2，變成 $4x-2y+4z=8$，兩式的 $x,y,z$ 係數完全一樣後，常數項相減才有意義：$$\\dfrac{|8-(-1)|}{6}=\\dfrac{3}{2}$$"],
    ["physics", "斜面上的靜摩擦力", "水平推力 $F$ 推著斜面上的木塊，木塊靜止。靜摩擦力的方向是沿斜面向上還是向下？", "把 $F$ 和重力都分解到斜面方向再比大小。", "1. 沿斜面向上的分力是 $F\\cos\\theta$\n2. 沿斜面向下的分力是 $mg\\sin\\theta$\n3. 哪一邊不夠，靜摩擦力就補哪一邊", "看 $F\\cos\\theta$ 與 $mg\\sin\\theta$ 的大小", "輔助線方向抓得很準！靜摩擦力沒有固定方向，哪邊不夠就補哪邊。\n\n先比較 $F\\cos\\theta$ 和 $mg\\sin\\theta$，再決定箭頭往哪裡畫。"],
    ["math", "三角函數的疊合", "求 $y=\\sqrt{3}\\sin x-\\cos x$ 在 $0\\le x\\le \\pi$ 的最小值。", "先疊合成一個正弦函數，再看角度範圍。", "1. $y=2\\sin\\left(x-\\dfrac{\\pi}{6}\\right)$\n2. 角度範圍是 $-\\dfrac{\\pi}{6}$ 到 $\\dfrac{5\\pi}{6}$\n3. 左端點 $x=0$ 時最小", "$-1$", "疊合寫得很漂亮！要小心定義域：括號裡的角度走不到 $-\\dfrac{\\pi}{2}$，所以最小值要看端點。"],
    ["chemistry", "氣體莫耳體積", "某氣體 0.5 莫耳，在 0°C、1 atm 下體積約多少公升？", "先想 1 莫耳氣體在這個狀態下的體積。", "1. 0°C、1 atm 下 1 莫耳氣體約 22.4 L\n2. $0.5\\times 22.4=11.2$", "$11.2$ L", "單位有寫清楚，很好。記得先看題目給的溫度和壓力，不同狀態的莫耳體積不一樣。"],
    ["biology", "單基因遺傳", "$Aa$ 與 $Aa$ 的子代中，表現隱性性狀的機率是多少？", "畫棋盤方格。", "1. 子代基因型是 $AA$、$Aa$、$Aa$、$aa$\n2. 只有 $aa$ 表現隱性", "$\\dfrac{1}{4}$", "棋盤方格畫得很整齊！下次先圈出題目問的是基因型還是性狀，就不會數錯格子。"],
    ["earth_science", "月相變化", "傍晚時在正南方看到半個月亮，這一天大約是農曆哪一段時間？", "先畫出太陽、地球、月球的相對位置。", "1. 傍晚太陽在西方\n2. 月球在正南方，和太陽夾角約 $90^\\circ$\n3. 所以是上弦月", "上弦月", "位置圖畫對了！再練習把觀測者的東西南北標在地球上，方位就不會搞混。"],
  ];
  const total = Math.max(14, conf.unread), questions = Array.from({ length: total }, (_, k) => {
    const [subject, topic, recognized, hint, solution, answer, body] = BASE[k % BASE.length], fresh = k < conf.unread, created = now - (k * 9 + 1) * 37 * MIN;
    return { id: `demo${k}`, subject, topic, recognized, hint, solution, answer, status: "done", created_at: created, closed_subject: false, student_state: fresh ? "ask_teacher" : "understood", beyond: false, ask: { level: "none", reasons: [], provisional: false }, keys: [], reviewing: false, verifying: false, messages: [],
      supplement: fresh || k % 3 === 0 ? { body, video_url: "", images: [], updated_at: fresh ? now - (5 + k * 17) * MIN : created + 90 * MIN, unread: fresh } : null };
  });
  if (conf.state === "none") questions.forEach((q) => { q.supplement = null; });
  if (conf.state === "C") questions.unshift({ ...questions[1], id: "demoC", status: "streaming", created_at: now, supplement: null });
  const lessons = conf.state === "none" ? [] : [
    { id: "les1", subject: "math", title: "三角函數疊合：正負號不寫反", body: "疊合時先提出 $\\sqrt{a^2+b^2}$，剩下的兩個係數就是同一個角的 $\\cos$ 和 $\\sin$。\n\n口訣：**跟著 $\\sin$ 的係數是 $\\cos$，跟著 $\\cos$ 的係數是 $\\sin$**。", video_url: "", images: [], updated_at: now - 200 * MIN, unread: true },
    { id: "les2", subject: "physics", title: "力圖三步驟", body: "先圈物體，再畫重力，最後找接觸面。", video_url: "", images: [], updated_at: now - 4000 * MIN, unread: false },
  ];
  let used = 20 - conf.quota, asked = 0;
  const json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
  const sse = (run) => new Response(new ReadableStream({ async start(c) { const enc = new TextEncoder(), send = (e, d) => c.enqueue(enc.encode(`event: ${e}\ndata: ${JSON.stringify(d)}\n\n`)); try { await run(send); c.close(); } catch { /* 畫面關掉了 */ } } }), { headers: { "Content-Type": "text/event-stream" } });
  const type = async (send, s, text, ms) => { for (let k = 0; k < text.length; k += 12) { send("delta", { s, t: text.slice(k, k + 12) }); await wait(ms); } };

  async function api(path, method, body) {
    await wait(60);
    const [, a, id, sub] = path.split("?")[0].split("/").filter(Boolean), q = questions.find((x) => x.id === id);
    if (a === "me") return json({ name: "小安", grade: "高二", consented: true, used, limit: 20, followup_limit: 5, retention_days: 180, unread: questions.filter((x) => x.supplement?.unread).length, unread_lessons: lessons.filter((x) => x.unread).length, vapid_key: "" });
    if (a === "lessons") { const l = lessons.find((x) => x.id === id); if (sub === "read") { l.unread = false; return json({ ok: true }); } return json(id ? l : { lessons }); }
    if (a === "shared") return json({ items: [] });
    if (a === "questions" && method === "POST" && !id) {
      const [subject, topic, recognized, hint, solution, answer] = BASE[(asked++ * 2 + 2) % BASE.length], n = { ...questions.at(-1), id: `new${asked}`, subject, topic, recognized, hint, solution, answer, status: "streaming", created_at: Date.now(), supplement: null, student_state: null, messages: [] };
      questions.unshift(n); used++;
      return sse(async (send) => { send("start", { id: n.id }); await wait(500); await type(send, "recognized", recognized, 90); await type(send, "hint", hint, 90); await type(send, "solution", solution, 260); await type(send, "answer", answer, 60); n.status = "done"; send("done", { id: n.id, status: "done", beyond: false }); });
    }
    if (a === "questions" && !id) return json({ questions: questions.map((x) => ({ id: x.id, created_at: x.created_at, status: x.status, recognized: x.recognized, topic: x.topic, student_state: x.student_state, supplemented: x.supplement ? 1 : 0, unread: x.supplement?.unread ? 1 : 0 })), more: false });
    if (!q) return json({ error: "找不到這一題" }, 404);
    if (method === "DELETE") { questions.splice(questions.indexOf(q), 1); return json({ ok: true }); }
    if (sub === "read") { if (q.supplement) q.supplement.unread = false; return json({ ok: true }); }
    if (sub === "feedback") { q.student_state = JSON.parse(body).state; return json({ ok: true, ask: q.ask }); }
    if (sub === "followup") return sse(async (send) => { await type(send, "reply", "這是假資料的回覆，正式版會由 AI 針對你的問題說明。", 80); send("done", { id, ask: q.ask }); });
    if (sub) return json({ error: "驗收頁沒有這個功能" }, 400);
    return json(q);
  }
  window.fetch = (url, opts = {}) => (typeof url === "string" && url.startsWith("/api/") ? api(url, (opts.method || "GET").toUpperCase(), opts.body) : real(url, opts));

  // 題目照片不走 fetch，換成一張畫出來的假題目
  const PHOTO = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="480" height="300" fill="#f3eee1"/><path d="M60 240H420M60 240L300 90V240" fill="none" stroke="#444" stroke-width="4"/><rect x="170" y="128" width="56" height="40" transform="rotate(-32 198 148)" fill="none" stroke="#b45309" stroke-width="4"/><text x="60" y="54" font-size="26" fill="#333">假題目照片（驗收用）</text></svg>')}`;
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
  Object.defineProperty(HTMLImageElement.prototype, "src", { ...src, set(v) { src.set.call(this, String(v).startsWith("/api/") ? PHOTO : v); } });
  // App 以為自己在網站根目錄，把網址改寫留在這一頁
  for (const f of ["pushState", "replaceState"]) { const old = history[f].bind(history); history[f] = (s, t, url) => old(s, t, typeof url === "string" && url.startsWith("/") ? here + location.search + url.slice(1) : url); }
  if (navigator.serviceWorker) navigator.serviceWorker.register = () => Promise.reject(new Error("驗收頁不裝 Service Worker"));

  // ---------- 進場方式 ----------
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  localStorage.setItem("jutor_desk_home", "1"); localStorage.setItem("pa_install", "1");
  if (!sessionStorage.getItem("desk_demo_keep")) {
    sessionStorage.removeItem("jutor_desk_mounted");
    if (conf.enter === "door") localStorage.removeItem("jutor_desk_last_door_date"); else localStorage.setItem("jutor_desk_last_door_date", today);
    if (conf.enter === "none") sessionStorage.setItem("jutor_desk_mounted", "1");
  }
  if (conf.still) { const mm = window.matchMedia.bind(window); window.matchMedia = (q) => (q.includes("prefers-reduced-motion") ? { matches: true, addEventListener() {} } : mm(q)); }

  const [page, app, css] = await Promise.all(["index.html", "app.js", "desk/desk.css"].map((f) => real(P + f, { cache: "no-store" }).then((r) => r.text())));
  const imports = Object.fromEntries([...app.matchAll(/from "(\/[^"]+)"/g)].map(([, f]) => [f, P + f.slice(1)]));
  let html = page.replace(/<link rel="manifest"[^>]*>/, "").replace(/(src|href)="\/(?!\/)/g, `$1="${P}`)
    .replace("<head>", `<head><meta name="robots" content="noindex, nofollow"><script type="importmap">${JSON.stringify({ imports })}</scr` + "ipt>");
  if (conf.still) html = html.replace(/<link rel="stylesheet" href="[^"]*desk\.css">/, () => `<style>${css.replace("@media (prefers-reduced-motion: reduce)", "@media all").replace(/url\((\w[^)]*)\)/g, `url(${P}desk/$1)`)}</style>`);
  html = html.replace("</body>", () => `<style>
    #demo { position: fixed; z-index: 99; left: 0; top: 34%; font: 13px/1.5 system-ui, sans-serif; } #demo > button { width: 30px; min-height: 0; padding: 10px 7px; line-height: 1.3; white-space: normal; word-break: break-all; border-radius: 0 10px 10px 0; background: #0f172ae0; color: #fde68a; font-size: 12px; border: 1px solid #fde68a66; border-left: 0; }
    #demo div { display: none; width: 268px; max-height: 60dvh; overflow: auto; background: #0f172af2; color: #e2e8f0; padding: 10px; border-radius: 0 12px 12px 0; } #demo.on div { display: block; } #demo.on > button { display: none; }
    #demo div button { min-height: 40px; padding: 4px 10px; margin: 2px; font-size: 13px; font-weight: 500; } #demo p { margin: 8px 0 2px; color: #fde68a; } #demo pre { font: 11px/1.45 ui-monospace, monospace; white-space: pre-wrap; margin: 6px 0 0; }
  </style><aside id="demo" aria-label="驗收控制"><button>驗收</button><div></div></aside></body>`);
  document.open(); document.write(html); document.close();

  // ---------- 驗收控制 ----------
  const go = (patch, hash = "") => { sessionStorage.setItem(SAVE, JSON.stringify({ unread: 2, state: "", enter: "none", still: false, quota: 20, ...patch })); location.replace(here + hash); if (location.hash === hash || (!hash && !location.hash)) location.reload(); else location.reload(); };
  addEventListener("load", () => {
    const box = document.getElementById("demo"), panel = box.lastElementChild; box.firstElementChild.onclick = () => box.classList.add("on");
    const group = (title, list) => { const t = document.createElement("p"); t.textContent = title; panel.append(t); for (const [name, fn] of list) { const b = document.createElement("button"); b.textContent = name; b.onclick = fn; panel.append(b); } };
    group("進場", [["完整開門 2.2 秒", () => go({ ...conf, enter: "door" })], ["當日回訪 0.45 秒", () => go({ ...conf, enter: "warm" })]]);
    group("狀態", [["A 安靜", () => go({ unread: 0 })], ["B 1 則", () => go({ unread: 1 })], ["B 2 則", () => go({ unread: 2 })], ["B 9+", () => go({ unread: 12 })], ["C 解題中", () => go({ unread: 0, state: "C" })], ["D 推播直達", () => go({ unread: 2, enter: "door" }, "#/q/demo0")], ["E 減少動態", () => go({ still: true, enter: "door" })], ["新學生（全空）", () => go({ unread: 0, state: "none" })], ["額度用完", () => go({ quota: 0 })]]);
    group("畫面", [["收起", () => box.classList.remove("on")]]);
    const pre = document.createElement("pre"); panel.append(pre);
    setInterval(() => { if (!box.classList.contains("on")) return; const s = window.deskBoot.stats?.() || {}, f = s.frames || [], g = f.slice(1).map((t, k) => t - f[k]).filter((x) => x < 400).sort((a, b) => a - b), m = Object.fromEntries(performance.getEntriesByType("mark").map((x) => [x.name, Math.round(x.startTime)])); pre.textContent = `畫面 ${s.skin}${s.why ? `（${s.why}）` : ""}　狀態 ${s.state}\n3D 就緒 ${m["desk:3d-ready"] ?? "-"}ms　入座 ${m["desk:seated"] ?? "-"}ms\n畫格中位 ${(g[g.length >> 1] || 0).toFixed(1)}ms（${g.length} 格）\n${s.size?.join("×") || ""}＠${s.dpr || ""}x　${s.draws || 0} 次繪製　${s.triangles || 0} 三角形`; }, 500);
  });
})();
