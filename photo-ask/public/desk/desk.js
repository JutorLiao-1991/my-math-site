// 書桌殼層：同一套 DOM（按鈕、文字、報讀）配兩種畫面，3D 或 2D 靜態圖。題目與回覆的內容仍由 app.js 負責。
import { $, el, toast, when } from "../common.js";
import { SUBJECTS } from "../subjects.js";
import { bounds, DOOR, HIT, ITEMS, look, matrix3d, ROOM, screenQuad, SEAT, toScreen } from "./layout.js";
import { badge, deskState, note, pick3D } from "./logic.js";

const boot = window.deskBoot, { get, set } = boot, PREF = "jutor_desk_3d", SLOW = "jutor_desk_slow_until";
const WORDS = ["卡關很正常，拍下來一步步拆解就好。", "先挑最想搞懂的那一題，不用急著一次補完。", "算累了就喝口水，書桌隨時都在。"];
const VIEW = look(SEAT.eye, SEAT.at), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), mark = (n) => performance.mark(`desk:${n}`);

export function createDesk({ onReply, onLesson, onBook, onTask }) {
  const html = document.documentElement, root = $("#desk"), stage = $(".desk-stage", root), still = $(".desk-still", root), canvas0 = $(".desk-gl", root), items = $(".desk-items", root), door = $(".desk-door", root), live = $("#desk-live"), modeBtn = $("#desk-mode"), art = $(".desk-art", root), topBar = $(".desk-top", root);
  let canvas = canvas0, scene = null, loading = null, shown = false, data = null, me = null, tasks = [], entered = false, playing = null, lampOn = true, word = 0, bubbleTimer = 0, lost = 0, state = "";

  // ---------- 物件 ----------
  const label = (name, ...kids) => { const { w, h } = ITEMS[name], n = el(`span.lb.lb-${name}`, {}, kids); n.style.width = `${w * 100}px`; n.style.height = `${h * 100}px`; return n; };
  const L = { board: label("board"), sticky: label("sticky"), badge: label("badge"), pad: label("pad", el("b.t", {}, "桌面很安靜，適合專心算題。"), el("span.m", {}, "遇到卡關的步驟，隨時拍下來問。")), task: label("task"), plate: label("plate"), plaque: label("plaque", "鳩特自習室") };
  L.plaque.ariaHidden = "true";
  const B = {
    board: el("button.d-board", { onclick: () => (data?.lesson ? onLesson(data.lesson.id) : toast("鳩特老師的講法會寫在這塊黑板上")) }, L.board),
    lamp: el("button.d-lamp", { ariaLabel: "檯燈，切換亮度", ariaPressed: "true", onclick: () => { lampOn = !lampOn; root.dataset.lamp = lampOn ? "on" : "off"; B.lamp.ariaPressed = String(lampOn); scene?.lamp(lampOn); } }),
    hog: el("button.d-hog", { ariaLabel: "陪讀小刺蝟，點一下看鼓勵小語", onclick: cheer }),
    skel: el("span.d-skel"),
    pad: el("div.d-pad", { hidden: true }, L.pad),
    mail: el("button.d-mail", { hidden: true, ariaHasPopup: "dialog", onclick: openMail }, L.badge, L.sticky),
    task: el("button.d-task", { hidden: true, onclick: () => onTask(tasks.at(-1)) }, L.task),
    book: el("a.d-book", { href: "#/list" }, L.plate),
  };
  const bubble = el("p.bubble3", { role: "status" });
  items.append(...Object.values(B), bubble); door.append(L.plaque); for (const k of ["board", "plate"]) L[k].classList.add("on");
  const HOLD = { board: ["board"], pad: ["pad"], mail: ["mail", "badge", "sticky"], task: ["task"], book: ["book", "plate"], skel: ["mail"] };
  const LABELS = [["board", B.board], ["sticky", B.mail], ["badge", B.mail], ["pad", B.pad], ["task", B.task], ["plate", B.book]];

  // 取景直接量 CSS 排好的靜態圖，所以 3D 與 2D 一定對齊
  let rect = {}, W = 0, H = 0;
  function fit() { const w = still.offsetWidth || 1, s = w / (ROOM.x1 - ROOM.x0); return { s, ox: still.offsetLeft - ROOM.x0 * s, oy: still.offsetTop - ROOM.y0 * s }; }
  function stick(view, f) { // 把文字貼到紙面；開門運鏡時每一格都會呼叫
    for (const [k, box] of LABELS) { if (box.hidden) continue; const r = rect[k === "sticky" || k === "badge" ? "mail" : k === "plate" ? "book" : k], { w, h } = ITEMS[k]; L[k].style.transform = matrix3d(w * 100, h * 100, screenQuad(ITEMS[k], view, f).map(([x, y]) => [x - r.x, y - r.y])); }
  }
  function layout() {
    if (!shown) return;
    W = stage.clientWidth; H = stage.clientHeight; const f = fit();
    const points = { ...Object.fromEntries(Object.entries(HOLD).map(([k, list]) => [k, list.flatMap((i) => screenQuad(ITEMS[i], VIEW, f))])), ...Object.fromEntries(Object.entries(HIT).map(([k, p]) => [k, p.map((q) => toScreen(q, VIEW, f))])) };
    for (const [k, p] of Object.entries(points)) { const r = (rect[k] = bounds(p));
      if (k === "lamp") { const y = Math.max(r.y, topBar.offsetTop + topBar.offsetHeight); r.h += r.y - y; r.y = y; B.lamp.hidden = r.h < 44; } // 矮螢幕的檯燈會被標題列蓋住，露不夠就不當按鈕
      Object.assign(B[k].style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); }
    bubble.style.right = `${Math.max(8, W - rect.hog.x - rect.hog.w)}px`; bubble.style.bottom = `${H - rect.hog.y + 6}px`;
    if (scene) scene.resize(W, H); else stick(VIEW, f);
    if (!scene?.busy) plaque0();
  }
  function plaque0() { // 靜態門圖上的門牌，和 door.webp 的 cover 取景一致
    if (html.dataset.enter !== "door") return;
    const s = Math.max(W / (DOOR.x1 - DOOR.x0), H / (DOOR.y1 - DOOR.y0)), f = { s, ox: W / 2, oy: (H - (DOOR.y1 - DOOR.y0) * s) * 0.44 - DOOR.y0 * s }, q = [[-1.35, 0.7], [1.35, 0.7], [1.35, 0], [-1.35, 0]].map(([x, y]) => [f.ox + (s * x) / 19.73, f.oy - (s * (y - 1.7)) / 19.73]);
    L.plaque.style.transform = matrix3d(ITEMS.plaque.w * 100, ITEMS.plaque.h * 100, q); L.plaque.classList.add("on");
  }
  new ResizeObserver(layout).observe(stage);

  // ---------- 3D 載入與降級 ----------
  const skin = (s) => { root.dataset.skin = s; modeBtn.textContent = { "3d": "3D 畫面：開", "2d": "3D 畫面：關" }[s] || "3D 準備中"; modeBtn.ariaPressed = String(s === "3d"); };
  const capable = () => pick3D({ webgl2: "WebGL2RenderingContext" in window, pref: get("localStorage", PREF), slowUntil: Number(get("localStorage", SLOW)) || 0, memory: navigator.deviceMemory, saveData: navigator.connection?.saveData });
  const progress = (p) => { door.style.setProperty("--p", p); $(".desk-load", door).ariaValueNow = Math.round(p * 100); };
  function flat(why) { // 改用 2D 靜態版。原因留在屬性上，方便驗收與回報
    root.dataset.why = why; const dead = scene; scene = null; loading = null; skin("2d"); dead?.dispose();
    if (dead) { const c = canvas.cloneNode(); canvas.replaceWith(c); canvas = c; } // 用過的畫布拿不到新的 context
    if (shown) { layout(); paintArt(); }
  }
  function load() {
    if (scene || loading) return loading;
    const mode = capable();
    if (mode === "no") { flat(get("localStorage", PREF) === "2d" ? "user" : "WebGL2RenderingContext" in window ? "device" : "webgl"); return Promise.resolve(null); }
    progress(0.3);
    const job = (loading = (async () => {
      try {
        const { createScene } = await import("./scene.js"); progress(0.65);
        const s = await createScene(canvas, {
          force: mode === "force", low: mode === "low", still: boot.reduced(), seat: () => fit(),
          onView: (v, f, sign) => { stick(v, f); if (sign) { L.plaque.style.transform = matrix3d(ITEMS.plaque.w * 100, ITEMS.plaque.h * 100, screenQuad({ ...ITEMS.plaque, m: sign }, v, f)); } },
          onLost: () => { lost++; flat("lost"); },
          onSlow: () => { set("localStorage", SLOW, String(Date.now() + 14 * 864e5)); flat("slow"); },
        });
        if (job !== loading) { s?.dispose(); return null; }
        if (!s) { flat("webgl"); return null; }
        if (!shown) s.free();
        progress(1); scene = s; W = stage.clientWidth; H = stage.clientHeight; mark("3d-ready");
        return s;
      } catch (e) { console.warn("3D 自習室載入失敗，改用 2D", e); if (job === loading) flat("error"); return null; }
    })());
    return job;
  }
  const reveal = () => { if (!scene) return; scene.resize(W, H); syncScene(true); skin("3d"); scene.settle(); }; // 沒播開門就接上 3D

  // ---------- 進場 ----------
  function leaveDoor(fast = true) { // 跳過、點門、點拍照都走這裡
    if (html.dataset.enter !== "door") return;
    html.dataset.enter = "done"; door.classList.add("gone"); door.style.display = "block"; if (!fast) door.classList.add("slow");
    root.classList.add("inked", "settling"); L.plaque.classList.remove("on"); setTimeout(() => root.classList.remove("settling"), 450);
    setTimeout(() => { door.style.display = "none"; }, fast ? 130 : 320);
    if (scene) scene.closeDoor(); playing?.(); playing = null; mark("seated");
  }
  async function enter(kind, t0) {
    entered = true; html.dataset.enter = kind;
    if (kind !== "door") root.classList.add("inked");
    layout();
    const job = load();
    if (kind !== "door") { await job; if (shown) reveal(); if (kind !== "none") mark("seated"); return; }
    // 門關著的時候就是載入畫面。2.5 秒還沒好就先入座（靜態圖和 3D 同一個取景，3D 晚到也只是淡入）
    const skipped = new Promise((r) => { playing = r; });
    await Promise.race([job, sleep(Math.max(0, 2500 - (performance.now() - t0))), skipped]);
    if (html.dataset.enter !== "door") { await job; reveal(); return; }
    if (!scene) { leaveDoor(false); await job; reveal(); return; }
    scene.resize(W, H); syncScene(true); scene.busy = true; scene.prepareDoor(); skin("3d");
    await sleep(0); if (html.dataset.enter !== "door") { scene.busy = false; return; }
    door.classList.add("live"); mark("door-start");
    const from = Math.min(250, performance.now() - t0); setTimeout(() => L.plaque.classList.remove("on"), 1050 - from); setTimeout(() => root.classList.add("inked"), 1500 - from);
    await scene.door(from); if (scene) scene.busy = false;
    leaveDoor();
  }
  door.addEventListener("pointerdown", (e) => { // 門一收起來，放開手指的那一下不可以點到底下的信封
    e.preventDefault(); leaveDoor();
    const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); }; root.addEventListener("click", eat, true);
    const end = () => setTimeout(() => root.removeEventListener("click", eat, true), 60); addEventListener("pointerup", end, { once: true }); addEventListener("pointercancel", end, { once: true });
  });
  $(".desk-skip", door).addEventListener("click", () => leaveDoor()); // 鍵盤與報讀軟體

  // ---------- 內容 ----------
  const say = (t) => { live.textContent = ""; setTimeout(() => { live.textContent = t; }, 30); };
  function cheer() {
    bubble.textContent = WORDS[word++ % WORDS.length]; bubble.classList.add("on"); scene?.twitch();
    clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => bubble.classList.remove("on"), 2200);
  }
  function paintArt() { // 2D 版依狀態換圖；圖到了才換上，沒到或離線缺圖時字下面有紙色
    if (root.dataset.skin !== "2d" || !state) return;
    const name = state === "B" && data.unread > 1 ? "b2" : state.toLowerCase();
    if (art.dataset.name === name) return;
    const img = new Image(); img.src = new URL(`./still-${name}.webp`, import.meta.url); art.dataset.name = name; root.classList.remove("arted");
    img.decode().then(() => { if (art.dataset.name !== name) return; art.style.backgroundImage = `url(${img.src})`; art.classList.add("on"); root.classList.add("arted"); }, () => { delete art.dataset.name; });
  }
  function syncScene(now) { if (!scene || !state) return; scene.center(state, data?.unread > 1, now); scene.idle(state === "C"); }
  const put = (node, ...kids) => node.replaceChildren(...kids.filter(Boolean));
  function greet() { $(".desk-name", root).textContent = shown && me ? `${me.name}的書桌` : ""; $("#desk-hello").textContent = shown && me ? `${me.name}，今天想問哪一題？` : "今天想問哪一題？"; } // 離開書桌就不留名字，分享的頁面截圖才乾淨
  function paint() {
    const left = me ? Math.max(0, me.limit - me.used) : null, shoot = $("#desk-shoot");
    if (me) { greet(); for (const b of root.querySelectorAll("[data-pick]")) b.disabled = !left; const quota = left ? `今天還能問 ${left} 題` : "今天的額度用完了，明天再來"; $("small", shoot).textContent = left ? `看 AI 解析・${quota}` : quota; shoot.ariaLabel = `拍照提問，拍題目就看 AI 解析，${quota}`; }
    root.classList.toggle("waiting", !data);
    if (!data) return;
    const n = data.unread, latest = data.replies.get(data.queue[0]), next = deskState({ unread: n, tasks: tasks.length });
    B.pad.hidden = next !== "A"; B.mail.hidden = next !== "B"; B.task.hidden = next !== "C";
    for (const [k, on] of [["pad", next === "A"], ["sticky", next === "B"], ["badge", next === "B"], ["task", next === "C"]]) L[k].classList.toggle("on", on);
    if (next === "B") {
      const t = note({ unread: n, latest });
      put(L.badge, `✉ ${badge(n)} 則新回覆`); put(L.sticky, el("b.t.clip", {}, t.title), el("span.m.clip", {}, `「${t.text}」${t.when}`));
      B.mail.ariaLabel = `老師回覆信封，目前有 ${badge(n)} 則未讀回覆。${t.title}，${t.when}。點一下拆開閱讀。`;
    }
    if (next === "C") {
      const t = tasks.at(-1), done = t.stage === "done", solving = t.stage === "solving", many = tasks.length > 1 ? `，還有 ${tasks.length - 1} 題在排隊` : "";
      put(L.task, el("span.head", {}, t.url && el("img", { src: t.url, alt: "" }), el("span", {}, el("b.t.clip", {}, done ? "解好了，點開來看" : "AI 正在解這一題"), el("span.m", {}, done ? "看完有問題可以再追問" : `可以先拍下一題${many}`))),
        el("ol", {}, [["看清題目", done || solving, !done && !solving], ["推導步驟", done, solving], [done ? "可以看了" : "完成", done, false]].map(([s, ok, now]) => el(ok ? "li.ok" : now ? "li.now" : "li", {}, `${ok ? "✓ " : now ? "● " : "○ "}${s}`))));
    }
    const l = data.lesson;
    put(L.board, el("span.k", {}, "鳩特老師的小黑板", l?.unread && el("span.new", {}, "★ 新講法")), el("b.t.clip", {}, l ? l.title : "老師的講法會寫在這裡"), l && el("span.m", {}, `${SUBJECTS[l.subject]}・${when(l.updated_at).split(" ")[0]}`));
    B.board.ariaLabel = l ? `鳩特老師的小黑板${l.unread ? "，有新講法" : ""}：${l.title}，${SUBJECTS[l.subject]}。點一下打開。` : "鳩特老師的小黑板，目前還沒有講法";
    const busy = tasks.filter((t) => t.stage !== "done").length;
    const line = n > 0 ? `鳩特補充了 ${n} 題 ▸` : me?.unread_lessons ? `鳩特給你 ${me.unread_lessons} 則新講法` : busy ? `${busy} 題 AI 解析中 ▸` : data.total ? `共 ${data.total}${data.more ? "+" : ""} 題 ▸` : "翻開看看 ▸";
    put(L.plate, el("b.t", {}, "我的題目本"), el("span.m", {}, line)); B.book.ariaLabel = `我的題目本，列出所有我的問題。${line.replace(" ▸", "")}`;
    const changed = next !== state; state = next; root.dataset.state = next;
    if (shown) { if (!scene?.busy) layout(); paintArt(); syncScene(!changed); }
  }
  async function openMail() {
    const id = data.queue[0]; if (!id) return onBook();
    if (scene && !boot.reduced()) { root.classList.add("opening"); setTimeout(() => { root.classList.remove("opening"); scene?.shut(); }, 700); scene.open(); await sleep(120); }
    onReply(id);
  }
  modeBtn.addEventListener("click", async () => {
    if (scene) { set("localStorage", PREF, "2d"); flat("user"); return; }
    set("localStorage", PREF, "3d"); set("localStorage", SLOW, "0"); delete root.dataset.why; modeBtn.disabled = true; await load(); modeBtn.disabled = false;
    if (scene) reveal(); else toast("這台裝置開不了 3D，先用簡易畫面");
  });
  // 叫出相機或切到背景時釋放繪圖記憶體，先換上同角度的靜態圖，回來再接上 3D
  const nap = () => { if (!scene || scene.busy) return; scene.free(); if (shown) { root.dataset.skin = "2d"; paintArt(); } };
  const wake = () => { if (!scene) return; scene.resume(); root.dataset.skin = "3d"; };
  root.addEventListener("click", (e) => { if (!e.target.closest("[data-pick]")) return; leaveDoor(); if (e.target.closest('[data-pick="cam"]')) setTimeout(nap, 600); });
  const back = () => { if (html.dataset.layer === "desk" && !document.hidden && root.dataset.skin !== "3d") wake(); };
  addEventListener("focus", back); addEventListener("pageshow", back); for (const id of ["cam", "album"]) $(`#${id}`).addEventListener("cancel", back);
  root.addEventListener("pointerdown", (e) => { if (!e.target.closest("[data-pick]")) back(); }, true); // 有些手機取消相機時什麼事件都不給
  document.addEventListener("visibilitychange", () => { if (document.hidden) nap(); else back(); });

  if (!("WebGL2RenderingContext" in window)) modeBtn.hidden = true;
  skin(capable() === "no" ? "2d" : "wait"); layoutSoon();
  function layoutSoon() { if (html.dataset.layer === "desk") { shown = true; layout(); root.classList.add("waiting"); enter(boot.kind, boot.t0); } }

  boot.stats = () => ({ skin: root.dataset.skin, why: root.dataset.why, state, enter: html.dataset.enter, ...scene?.stats() }); // 驗收頁與測試讀效能用
  let opener = null; const seen = new Map(); // 剛讀過的信：晚到的舊資料不可以把它放回桌上
  return {
    say,
    get ready() { return Boolean(data); }, get ids() { return data?.queue || []; }, reply: (id) => data?.replies.get(id),
    show() { // 回到書桌。第一次才有進場動畫
      set("localStorage", "jutor_desk_home", "1");
      const first = !entered, closing = html.dataset.layer === "sheet"; shown = true; html.dataset.layer = "desk"; root.inert = false;
      if (first) enter(boot.begin(false), performance.now());
      else if (scene) { layout(); wake(); } else { layout(); if (root.dataset.why === "lost" && lost < 3) load().then(() => { if (shown) reveal(); }); }
      paint();
      if (closing) (opener?.isConnected && !opener.hidden ? opener : $("#desk-shoot")).focus({ preventScroll: true });
    },
    under() { // 閱讀卡蓋在上面：桌面留著但停止重畫
      if (root.contains(document.activeElement)) opener = document.activeElement;
      shown = true; html.dataset.layer = "sheet"; root.inert = true; root.classList.add("inked");
      if (!entered) { entered = true; boot.begin(true); html.dataset.enter = "none"; if (root.dataset.skin === "wait") root.dataset.skin = "2d"; layout(); (window.requestIdleCallback || ((f) => setTimeout(f, 600)))(() => load()?.then(() => { if (scene && shown) { reveal(); if (html.dataset.layer === "sheet") scene.pause(); } })); }
      paint(); scene?.pause();
    },
    hide() { if (!shown && html.dataset.layer !== "desk") return; leaveDoor(); shown = false; greet(); html.dataset.layer = "page"; root.inert = true; scene?.free(); },
    set(patch) { if ("me" in patch) me = patch.me; if ("tasks" in patch) tasks = patch.tasks; if ("data" in patch) { data = patch.data; data.queue = data.queue.filter((id) => !(seen.get(id) > data.at)); } if (me && data) data.unread = me.unread; paint(); },
    read(id) { seen.set(id, Date.now()); if (!data) return; data.queue = data.queue.filter((x) => x !== id); data.replies.delete(id); },
  };
}
