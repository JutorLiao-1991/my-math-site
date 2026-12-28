import { $, api, el, guard, stream, toast, when } from "/common.js";
import { renderText } from "/render.js";
import { cropper, exportJpeg, loadImage, rotate, toCanvas } from "/photo.js";

const app = $("#app"), tabs = $("#tabs");
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const inApp = /\bLine\/|FBAN|FBAV|Instagram/.test(ua);
const BEYOND = "此作法可能超綱，若有疑慮，請私訊鳩特確認";
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 私密瀏覽 */ } } };

let me = null, installPrompt = null, token = 0; // token：每換一次畫面加一，過期的非同步更新就不動畫面
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; });

function show(...nodes) {
  token++;
  app.replaceChildren(el("div.stack", {}, nodes));
  scrollTo(0, 0);
  return token;
}
const card = (title, ...kids) => el("section.card", {}, title && el("h2", {}, title), ...kids);
const math = (text, streaming) => el("div.math", { innerHTML: renderText(text, streaming) });

// ---------- 進入、說明、安裝、通知 ----------
async function loadMe() {
  me = await api("/api/me");
  const b = $("#badge");
  b.hidden = !me.unread; b.textContent = me.unread;
  b.setAttribute("aria-label", `${me.unread} 則未讀補充`);
  if ("setAppBadge" in navigator) (me.unread ? navigator.setAppBadge(me.unread) : navigator.clearAppBadge()).catch(() => {});
}

function needLink(message) {
  tabs.hidden = true;
  const input = el("input", { type: "text", placeholder: "貼上鳩特給你的個人連結", autocomplete: "off", ariaLabel: "個人連結" });
  show(el("h1", {}, "鳩特拍照問"), el("p", {}, message),
    card("從個人連結進入", el("div.stack", {},
      el("p.muted", {}, "掃描鳩特給你的 QR code，或把個人連結貼在這裡。"), input,
      el("button.primary", { onclick: () => {
        const m = /(?:\/s\/|^\s*)([\w-]{20,64})(?=$|[?#\s])/.exec(input.value);
        if (m) location.href = `/s/${m[1]}`; else toast("這不像個人連結，請再確認一次");
      } }, "進入"))));
}

function consent() {
  tabs.hidden = true;
  show(el("h1", {}, `${me.name}，歡迎使用鳩特拍照問`),
    card("開始前請先知道", el("ul.plain", {},
      el("li", {}, "鳩特老師看得到你上傳的照片、AI 的解答、你的追問與學習狀態，用來幫你補充說明。"),
      el("li", {}, "照片會傳給 Google 的 Gemini AI 解題。我們使用付費服務，Google 不會拿你的內容訓練 AI。請只拍題目，不要拍到人臉、姓名、學校或其他個人資料。"),
      el("li", {}, `紀錄保留 ${me.retention_days} 天後自動刪除，你也可以隨時自己刪掉任何一題。`),
      el("li", {}, "這個連結等於你的鑰匙，不要傳給別人。不小心外流請告訴鳩特，馬上換一個。"),
      el("li", {}, "不會收集你的定位與通訊錄；照片裡的拍攝資訊會先去掉。"),
      el("li", {}, "AI 也會出錯，覺得怪怪的就按「想問鳩特」。"))),
    el("button.primary.wide", { onclick: guard(async () => { await api("/api/consent", { method: "POST" }); await loadMe(); next(); }) }, "我知道了，開始使用"));
}

function installStep() {
  const go = el("button.primary.wide", {}, "加到主畫面");
  go.onclick = guard(async () => {
    if (!installPrompt) { toast("請從瀏覽器選單選「加到主畫面」或「安裝應用程式」"); return; }
    installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; done();
  });
  const done = () => { store.set("pa_install", "1"); next(); };
  const steps = inApp
    ? ["點右上角或右下角的選單", "選「用預設瀏覽器開啟」", "在瀏覽器裡再照步驟加到主畫面"]
    : isIOS ? ["點 Safari 的「分享」按鈕（方框加向上箭頭）", "往下滑，選「加入主畫面」", "之後從主畫面的「拍照問」圖示打開"] : null;
  show(el("h1", {}, "放到主畫面，下次一點就拍"),
    card("", steps ? el("ol.steps", {}, steps.map((s) => el("li", {}, s))) : el("p", {}, "之後從主畫面打開就能直接拍照，也才收得到鳩特的補充通知。"),
      isIOS && !inApp && el("p.muted", {}, "iPhone 要從主畫面打開，才能開啟通知。")),
    !steps && go, el("button.wide", { onclick: done }, steps ? "我加好了／之後再說" : "之後再說"));
}

const canPush = () => Boolean(me.vapid_key) && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function subscribe() {
  const reg = await navigator.serviceWorker.ready;
  const key = Uint8Array.from(atob(me.vapid_key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  let sub = await reg.pushManager.getSubscription();
  if (sub) { // 伺服器換過金鑰時，舊的訂閱收不到通知，要重訂
    const old = new Uint8Array(sub.options.applicationServerKey || []);
    if (old.length !== key.length || old.some((v, i) => v !== key[i])) { await sub.unsubscribe(); sub = null; }
  }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api("/api/push", { method: "POST", body: sub.toJSON() });
}

function pushStep() {
  const done = () => { store.set("pa_push", "1"); next(); };
  show(el("h1", {}, "鳩特補充時通知你"),
    card("", el("p", {}, "老師幫你的題目加上說明時，手機會跳通知，點開直接看到那一題。通知上不會顯示題目內容。")),
    el("button.primary.wide", { onclick: guard(async () => {
      if (await Notification.requestPermission() === "granted") { await subscribe(); toast("通知已開啟"); }
      else toast("沒有開啟通知，之後可以到手機設定裡打開");
      done();
    }) }, "開啟通知"), el("button.wide", { onclick: done }, "之後再說"));
}

function next() {
  if (!me.consented) return consent();
  if (!standalone && !store.get("pa_install")) return installStep();
  if (canPush() && Notification.permission === "default" && !store.get("pa_push")) return pushStep();
  if (location.pathname !== "/") history.replaceState(null, "", `/${location.hash}`); // 網址列不留個人連結
  if (canPush() && Notification.permission === "granted") subscribe().catch((e) => console.warn("通知登記失敗", e));
  tabs.hidden = false;
  route();
}

// ---------- 拍照與裁切 ----------
const picker = (capture) => {
  const input = el("input", { type: "file", accept: "image/*", hidden: true });
  if (capture) input.setAttribute("capture", "environment");
  input.onchange = async () => {
    const f = input.files[0]; input.value = "";
    if (f) try { crop(toCanvas(await loadImage(f))); } catch (e) { toast(e.message); }
  };
  document.body.append(input);
  return input;
};
const camera = picker(true), album = picker(false);

const CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h3.5L9 4.5h6L16.5 7H20a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 20 19H4a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4 7Z"/><circle cx="12" cy="13" r="3.8"/></svg>';

function home() {
  const left = Math.max(0, me.limit - me.used);
  const shoot = el("button.primary.shoot", { disabled: !left, onclick: () => camera.click(), innerHTML: CAM });
  shoot.append("拍題目");
  show(el("h1", {}, `${me.name}，今天想問哪一題？`),
    me.unread > 0 && el("a.notice", { href: "#/list" }, `鳩特補充了 ${me.unread} 題，點這裡看`),
    shoot, el("button.wide", { disabled: !left, onclick: () => album.click() }, "從相簿選圖"),
    el("p.muted.center", {}, left ? `今天還可以問 ${left} 題` : "今天的額度用完了，明天再來"),
    el("p.muted.center", {}, "一次拍一題，題目拍正、光線夠，辨識會更準。"));
}

function crop(canvas) {
  tabs.hidden = true;
  const stage = el("div.crop-stage");
  let rect = cropper(stage, canvas);
  const send = el("button.primary.grow", { onclick: guard(async () => { ask(await exportJpeg(canvas, rect)); }) }, "就問這題");
  show(el("h1", {}, "框出要問的那一題"), stage,
    el("div.row", {},
      el("button", { onclick: () => camera.click() }, "重拍"),
      el("button", { onclick: () => { canvas = rotate(canvas); rect = cropper(stage, canvas); } }, "轉 90°"), send),
    el("button.quiet", { onclick: leaveCapture }, "取消"),
    el("p.muted", {}, "拉四個角調整範圍，避免拍到姓名或其他人的臉。"));
}

function leaveCapture() { tabs.hidden = false; if (location.hash && location.hash !== "#/") location.hash = "#/"; else home(); }

// ---------- 串流解題 ----------
async function ask(blob) {
  const text = { recognized: "", hint: "", solution: "", answer: "" };
  const control = new AbortController();
  const url = URL.createObjectURL(blob);
  let id = "", opened = false, timer = 0;
  const parts = {
    recognized: el("div.math.waiting", { ariaLive: "polite" }, "正在看題目"),
    hint: el("div.math.waiting", { ariaLive: "polite" }, "想一下切入點"),
    solution: el("div.math"), answer: el("div.answer.math", { hidden: true }),
  };
  const solution = el("section.card", { hidden: true }, el("h2", {}, "完整解法"), parts.solution, parts.answer);
  const open = el("button.primary.wide", { disabled: true, onclick: () => { opened = true; open.hidden = true; solution.hidden = false; } }, "展開完整解");
  const retake = guard(async () => {
    control.abort();
    if (id) await api(`/api/questions/${id}`, { method: "DELETE" }).catch(() => {});
    URL.revokeObjectURL(url);
    tabs.hidden = false; await loadMe(); home(); camera.click();
  });
  const view = show(el("img.thumb", { src: url, alt: "你上傳的題目" }), card("題目辨識", parts.recognized,
    el("button.quiet", { onclick: retake }, "辨識錯了，重拍")), card("破題點", parts.hint), open, solution);
  tabs.hidden = false;

  const paint = () => {
    timer = 0;
    for (const k of ["recognized", "hint", "solution"]) if (text[k]) { parts[k].classList.remove("waiting"); parts[k].innerHTML = renderText(text[k], true); }
    if (text.answer) { parts.answer.hidden = false; parts.answer.innerHTML = `<b>答案</b>${renderText(text.answer, true)}`; }
    if (text.solution) open.disabled = false;
  };
  const failed = (message) => {
    if (view !== token) { toast(message); return; }
    show(el("img.thumb", { src: url, alt: "你上傳的題目" }), el("p.notice.bad", {}, message),
      el("button.primary.wide", { onclick: () => ask(blob) }, "再試一次"), el("button.wide", { onclick: () => camera.click() }, "重拍"));
  };
  try {
    let error = "";
    await stream("/api/questions", { body: blob, headers: { "Content-Type": "image/jpeg" }, signal: control.signal }, (event, d) => {
      if (event === "start") id = d.id;
      if (event === "delta") { text[d.s] += d.t; timer ||= setTimeout(paint, 100); }
      if (event === "error") error = d.message;
    });
    clearTimeout(timer);
    await loadMe();
    if (error) return failed(error);
    if (view !== token) return;
    const q = await api(`/api/questions/${id}`);
    if (view !== token) return;
    history.replaceState(null, "", `/#/q/${id}`);
    markTabs();
    detail(q, opened);
  } catch (e) {
    clearTimeout(timer);
    if (e.name !== "AbortError") failed(e.message);
  }
}

// ---------- 單題頁 ----------
function videoLink(url) { return url && el("p", {}, el("a.btn", { href: url, target: "_blank", rel: "noopener noreferrer" }, "看影片說明")); }
function supplementCard(s) {
  return el("section.card.teacher", {}, el("h2", {}, "鳩特的補充"), s.body && math(s.body),
    s.images.map((x) => el("img.thumb.big", { src: `/api/supplement-images/${x}`, alt: "鳩特的補充圖片", loading: "lazy" })),
    videoLink(s.video_url), el("p.muted", {}, `更新於 ${when(s.updated_at)}`));
}

function detail(q, opened = false) {
  const base = `/api/questions/${q.id}`;
  const photo = el("img.thumb", { src: `${base}/photo`, alt: "你上傳的題目" });
  const remove = el("button.quiet.danger", { onclick: guard(async () => {
    if (!confirm("刪除這一題？照片、解答和鳩特的補充都會一起刪掉，無法復原。")) return;
    await api(base, { method: "DELETE" }); await loadMe(); toast("已刪除"); location.hash = "#/list";
  }) }, "刪除這一題");
  const again = el("button.primary.wide", { onclick: () => camera.click() }, "重拍");

  if (q.status !== "done") {
    const msg = { streaming: "這題還在處理中，稍等一下再回來看。", unreadable: "這張看不太清楚，請靠近一點、拍正、光線亮一點再試。", error: "這題處理失敗了，沒有算進額度。" }[q.status];
    show(photo, el("p.notice.bad", {}, msg), q.recognized && card("看到的內容", math(q.recognized)), q.status !== "streaming" && again, remove);
    return;
  }

  const notices = el("div.stack");
  const paintNotices = () => notices.replaceChildren(...[
    q.beyond && el("p.notice", {}, BEYOND),
    q.reviewing && el("p.notice", {}, "這題的解答正在請鳩特再確認，先不要急著背答案。"),
  ].filter(Boolean));
  paintNotices();

  const solution = el("section.card", { hidden: !opened }, el("h2", {}, "完整解法"), math(q.solution),
    q.answer && el("div.answer.math", { innerHTML: `<b>答案</b>${renderText(q.answer)}` }));
  const open = el("button.primary.wide", { hidden: opened, onclick: () => { open.hidden = true; solution.hidden = false; } }, "展開完整解");

  // 懂了／還是不懂／想問鳩特
  const STATES = [["understood", "懂了"], ["confused", "還是不懂"], ["ask_teacher", "想問鳩特"]];
  const noteBox = el("div.stack", { hidden: true });
  const paintStates = () => { for (const b of states.children) { const on = b.value === q.student_state; b.classList.toggle("on", on); b.ariaPressed = String(on); } };
  const setState = async (state, note) => { await api(`${base}/feedback`, { method: "POST", body: { state, note } }); q.student_state = state; paintStates(); };
  const states = el("div.row.states", {}, STATES.map(([value, label]) => el("button.grow", { value, onclick: guard(async () => {
    noteBox.hidden = value !== "ask_teacher";
    if (value === "ask_teacher") { noteBox.querySelector("textarea").focus(); return; }
    await setState(value);
    if (value === "understood") toast("太好了！");
    else { toast("已告訴鳩特，也可以先在下面追問"); input.focus(); }
  }) }, label)));
  const note = el("textarea", { maxLength: 500, placeholder: "哪裡卡住了？可以不寫" });
  noteBox.append(el("label", {}, "想跟鳩特說什麼", note), el("button.primary", { onclick: guard(async () => {
    await setState("ask_teacher", note.value); noteBox.hidden = true; toast("已送給鳩特，補充後會通知你");
  }) }, "送給鳩特"));
  paintStates();

  // 同題追問
  const log = el("div.stack");
  const bubble = (role, text) => { const b = el(`div.bubble.math.${role}`); if (role === "ai") b.innerHTML = renderText(text); else b.textContent = text; log.append(b); return b; };
  for (const m of q.messages) bubble(m.role, m.text);
  const input = el("textarea", { maxLength: 500, placeholder: "例如：第二步為什麼可以這樣移項？", ariaLabel: "追問內容" });
  const leftNote = el("p.muted");
  const paintLeft = () => {
    const left = me.followup_limit - q.messages.filter((m) => m.role === "student").length;
    leftNote.textContent = left > 0 ? `這題還可以追問 ${left} 次` : "追問次數用完了，可以按「想問鳩特」";
    input.disabled = sendBtn.disabled = left <= 0;
  };
  const sendBtn = el("button.primary", {}, "送出追問");
  sendBtn.onclick = async () => {
    const text = input.value.trim();
    if (!text || sendBtn.disabled) return;
    input.disabled = sendBtn.disabled = true;
    const mine = bubble("student", text), reply = bubble("ai", "");
    reply.classList.add("waiting");
    let answer = "", error = "";
    try {
      await stream(`${base}/followup`, { body: JSON.stringify({ text }), headers: { "Content-Type": "application/json" } }, (event, d) => {
        if (event === "delta") { answer += d.t; reply.classList.remove("waiting"); reply.innerHTML = renderText(answer, true); }
        if (event === "error") error = d.message;
      });
      if (error) throw new Error(error);
      reply.innerHTML = renderText(answer);
      q.messages.push({ role: "student", text }, { role: "ai", text: answer });
      input.value = "";
    } catch (e) { mine.remove(); reply.remove(); toast(e.message); }
    paintLeft();
  };
  paintLeft();

  const view = show(q.supplement && supplementCard(q.supplement), photo,
    card("題目辨識", math(q.recognized), el("button.quiet", { onclick: () => camera.click() }, "辨識錯了，重拍")),
    q.hint && card("破題點", math(q.hint)), notices, open, solution,
    card("看完之後", states, noteBox), card("繼續追問這一題", el("div.stack", {}, log, input, sendBtn, leftNote)), remove);
  if (q.supplement?.unread) api(`${base}/read`, { method: "POST" }).then(loadMe).catch(() => {});

  // 有抽到抽驗的題目，完成後補上提醒，不擋學生閱讀
  if (q.verifying) (async () => {
    for (const wait of [4, 6, 10, 20, 60, 120, 180]) {
      await new Promise((r) => setTimeout(r, wait * 1000));
      if (view !== token) return;
      const now = await api(base).catch(() => null);
      if (!now || view !== token) continue;
      Object.assign(q, { beyond: now.beyond, reviewing: now.reviewing });
      paintNotices();
      if (!now.verifying) return;
    }
  })();
}

// ---------- 清單 ----------
const STATE_TAG = { understood: ["good", "懂了"], confused: ["bad", "還是不懂"], ask_teacher: ["", "已問鳩特"] };
async function list() {
  const box = el("div.stack");
  const view = show(el("h1", {}, "我的問題"), box);
  const more = async (before) => {
    const { questions, more: hasMore } = await api(`/api/questions${before ? `?before=${before}` : ""}`);
    if (view !== token) return;
    if (!before && !questions.length) box.append(el("p.muted", {}, "還沒有問過問題。"));
    for (const q of questions) {
      const [cls, label] = q.unread ? ["new", "有新補充"] : q.supplemented ? ["good", "鳩特已補充"] : STATE_TAG[q.student_state] || [];
      box.append(el("a.card.q-item", { href: `#/q/${q.id}` },
        el("div.top", {}, el("span.muted", {}, [when(q.created_at), q.topic].filter(Boolean).join("・")), label && el(`span.tag${cls ? `.${cls}` : ""}`, {}, label)),
        el("div.txt.math", { innerHTML: renderText(q.recognized || { error: "處理失敗", unreadable: "看不清楚" }[q.status] || "處理中", true) })));
    }
    if (hasMore) { const b = el("button", { onclick: guard(async () => { b.remove(); await more(questions.at(-1).created_at); }) }, "看更早的"); box.append(b); }
  };
  await more();
}

async function sharedList() {
  const view = show(el("h1", {}, "大家的補充"), el("p.muted", {}, "載入中…"));
  const { items } = await api("/api/shared");
  if (view !== token) return;
  show(el("h1", {}, "大家的補充"), el("p.muted", {}, "鳩特挑出來分享的題目，已經去掉提問的人是誰。"),
    items.length ? items.map((s) => el("a.card.q-item", { href: `#/shared/${s.id}` }, el("span.muted", {}, when(s.updated_at)), el("div.txt.math", { innerHTML: renderText(s.shared_problem) }))) : el("p.muted", {}, "目前還沒有。"));
}

// ---------- 路由 ----------
function markTabs() {
  const h = location.hash || "#/";
  for (const a of tabs.children) {
    const own = a.getAttribute("href");
    a.classList.toggle("on", own === "#/" ? h === "#/" : h.startsWith(own) || (own === "#/list" && h.startsWith("#/q/")));
  }
}
async function route() {
  if (!me?.consented) return;
  markTabs();
  tabs.hidden = false;
  const [, page, id] = (location.hash || "#/").split("/");
  const loading = show(el("p.muted.center", {}, "載入中…"));
  try {
    if (page === "q" && id) { const q = await api(`/api/questions/${id}`); if (loading === token) detail(q, Boolean(q.supplement)); }
    else if (page === "list") await list();
    else if (page === "shared" && id) {
      const s = await api(`/api/shared/${id}`);
      if (loading === token) show(card("題目", math(s.shared_problem)), supplementCard(s), el("a.btn", { href: "#/shared" }, "回到大家的補充"));
    } else if (page === "shared") await sharedList();
    else { await loadMe(); if (loading === token) home(); }
  } catch (e) {
    if (e.code === "token") needLink(e.message);
    else show(el("p.notice.bad", {}, e.message), el("button.wide", { onclick: route }, "再試一次"));
  }
}
addEventListener("hashchange", route);
navigator.serviceWorker?.addEventListener("message", (e) => {
  if (e.data?.type === "open") { if (location.hash === e.data.hash) route(); else location.hash = e.data.hash; }
  if (e.data?.type === "refresh") loadMe().catch(() => {});
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && me?.consented) loadMe().catch(() => {}); });

(async function start() {
  navigator.serviceWorker?.register("/sw.js").catch((e) => console.warn("SW", e));
  if (location.hash === "#/invalid") { history.replaceState(null, "", "/"); return needLink("這個連結無效或已經停用，請向鳩特索取新的連結。"); }
  try { await loadMe(); next(); }
  catch (e) {
    if (e.code === "token") needLink("還不認得你是誰。");
    else show(el("p.notice.bad", {}, e.message), el("button.wide", { onclick: () => location.reload() }, "重新整理"));
  }
})();
