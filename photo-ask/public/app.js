import { $, api, el, guard, stream, toast, when } from "/common.js";
import { renderText } from "/render.js";
import { SUBJECTS } from "/subjects.js";
import { cropper, exportJpeg, loadImage, rotate, toCanvas } from "/photo.js";
import { createDesk } from "/desk/desk.js";
import { loadSummary } from "/desk/logic.js";

const app = $("#app"), tabs = $("#tabs"), bar = $("#sheet-bar");
const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
const inApp = /\bLine\/|FBAN|FBAV|Instagram/.test(ua);
const BEYOND = "此作法可能超綱，若有疑慮，請私訊鳩特確認";
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* 私密瀏覽 */ } } };

let me = null, fresh = false, installPrompt = null, token = 0; // token：每換一次畫面加一，過期的非同步更新就不動畫面
addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; });

// sheet = 蓋在書桌上的閱讀卡（拆信、小黑板、推播直達）；false 就是一般頁面
let sheet = false;
const tasks = []; // 正在解、或解好還沒看的題目，書桌用來顯示進度
const desk = createDesk({
  onReply: (id) => openSheet(`#/q/${id}`), onLesson: (id) => openSheet(`#/lesson/${id}`),
  onBook: () => { location.hash = "#/list"; }, onTask: (t) => t.open(),
});

function show(...nodes) {
  token++;
  if (sheet) desk.under(); else desk.hide();
  app.replaceChildren(el("div.stack", {}, nodes));
  scrollTo(0, 0); app.scrollTop = 0;
  return token;
}
const card = (title, ...kids) => el("section.card", {}, title && el("h2", {}, title), ...kids);
const math = (text, streaming) => el("div.math", { innerHTML: renderText(text, streaming) });

// ---------- 進入、說明、安裝、通知 ----------
async function loadMe() {
  me = await api("/api/me");
  const b = $("#badge");
  const n = me.unread + me.unread_lessons;
  b.hidden = !n; b.textContent = n;
  b.setAttribute("aria-label", `${n} 則未讀`); desk.set({ me });
  if ("setAppBadge" in navigator) (n ? navigator.setAppBadge(n) : navigator.clearAppBadge()).catch(() => {});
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
      el("li", {}, "鳩特老師看得到你上傳的照片（題目和詳解）、AI 的解答、你的追問與學習狀態，用來幫你補充說明。"),
      el("li", {}, "照片會傳給 Google 的 Gemini AI 解題。我們使用付費服務，Google 不會拿你的內容訓練 AI。請只拍題目和詳解，不要拍到人臉、姓名、學校或其他個人資料。"),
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
  fresh = true;
  if (!me.consented) return consent();
  if (!standalone && !store.get("pa_install")) return installStep();
  if (canPush() && Notification.permission === "default" && !store.get("pa_push")) return pushStep();
  if (location.pathname !== "/") history.replaceState(null, "", `/${location.hash}`); // 網址列不留個人連結
  if (canPush() && Notification.permission === "granted") subscribe().catch((e) => console.warn("通知登記失敗", e));
  if (picking) return; // 已經拍好照片在裁切，不要把畫面換掉
  // 推播直達：先墊一層書桌再開回覆，看完按返回會回到書桌
  const deep = /^#\/(q|lesson)\/\w/.test(location.hash) && !history.state?.desk && location.hash;
  if (deep) { fresh = false; history.replaceState(null, "", "/#/"); openSheet(deep); refreshDesk().catch(() => {}); } else route(history.state?.desk === true);
}

// ---------- 拍照與裁切 ----------
let picking = false; // 照片已選好、正要進裁切：開機流程不可以蓋掉它
const picker = (capture, use = (canvas) => crop(canvas), input = el("input", { type: "file", accept: "image/*", hidden: true })) => {
  if (capture) input.setAttribute("capture", "environment");
  input.onchange = async () => {
    const f = input.files[0];
    if (!f) return;
    picking = true;
    try { const canvas = toCanvas(await loadImage(f)); input.value = ""; use(canvas); } catch (e) { picking = false; input.value = ""; toast(e.message); }
  };
  if (!input.isConnected) document.body.append(input);
  return input;
};
const camera = picker(true, undefined, $("#cam")), album = picker(false, undefined, $("#album")); // 書桌上的按鈕由 boot.js 接，app.js 還沒載入也能按
let keyFor = null; // 正在幫哪一題翻拍詳解
const useKey = (canvas) => { const q = keyFor; crop(canvas, { title: "框出這一題的詳解", action: "拿去比對", camera: keyCamera, send: (blob) => sendKey(q, blob), cancel: () => { tabs.hidden = false; detail(q, true); } }); };
const keyCamera = picker(true, useKey), keyAlbum = picker(false, useKey);

// ---------- 書桌（首頁） ----------
async function refreshDesk() {
  const data = await loadSummary(api, me);
  for (const id of data.solving) if (!tasks.some((t) => t.id === id)) watchTask(id);
  desk.set({ data, tasks });
  if (sheet && barArgs) paintBar(...barArgs); // 推播直達時，未讀數比回覆晚到
}

function home() {
  token++; sheet = false; tabs.hidden = true; app.replaceChildren();
  desk.show(); desk.set({ me, tasks });
  const here = token, ready = fresh; fresh = false; // 開機剛拿過 /api/me，第一次不用再問
  (ready ? Promise.resolve() : loadMe()).then(refreshDesk).catch((e) => { if (here === token) { if (e.code === "token") needLink(e.message); else toast(e.message); } });
}

// 重開 App 時還在解的題目：畫面上沒有串流可接，改用查詢等結果
function watchTask(id) {
  const t = { id, url: `/api/questions/${id}/photo`, stage: "solving", open: () => { drop(t); location.hash = `#/q/${id}`; } };
  tasks.push(t);
  (async () => {
    for (let k = 0; k < 45; k++) {
      await new Promise((r) => setTimeout(r, 4000));
      const q = await api(`/api/questions/${id}`).catch((e) => (e.status === 404 ? { status: "error" } : null));
      if (q && q.status !== "streaming") { if (q.status === "done") { t.stage = "done"; desk.set({ tasks }); } else drop(t); return; }
    }
    drop(t);
  })();
}
function drop(t) { const k = tasks.indexOf(t); if (k >= 0) tasks.splice(k, 1); desk.set({ tasks }); }

// 閱讀卡一律疊在書桌上：歷史紀錄的上一頁就是書桌，按返回鍵不會跳出 App
function openSheet(hash) { history.pushState({ desk: true }, "", `/${hash}`); route(true); }
function closeSheet() { if (history.state?.desk) history.back(); else location.hash = "#/"; }
const stayed = async (view, fn) => { // 內容真的畫出來、停留滿 400ms 才算已讀；切到背景的時間不算
  await Promise.race([$(".card.teacher img")?.decode().catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  const check = () => { if (view !== token) return; if (document.hidden) document.addEventListener("visibilitychange", () => setTimeout(check, 400), { once: true }); else fn().catch(() => {}); };
  setTimeout(check, 400);
};

let barArgs = null;
function paintBar(id, title) {
  barArgs = [id, title];
  const rest = desk.ids.filter((x) => x !== id), left = desk.ready ? rest.length : Math.max(0, me.unread - (id ? 1 : 0)); // 清單還沒到就先用總數佔好位置
  const go = (x) => { history.replaceState({ desk: true }, "", `/#/q/${x}`); route(true); };
  bar.replaceChildren(el("strong", {}, title), el("button.close", { onclick: closeSheet, ariaLabel: "關閉，回到書桌" }, "✕ 回書桌"),
    ...(left ? [el("div.more", {}, el("span.left", {}, `還有 ${left} 則未讀`),
      el("button.quiet", { disabled: !rest.length, onclick: guard(async () => { await Promise.all([id, ...rest].filter(Boolean).map(async (x) => { await api(`/api/questions/${x}/read`, { method: "POST" }); desk.read(x); })); await loadMe(); paintBar(id, title); desk.say("已全部標為已讀，信封已收進我的題目本。"); }) }, "全部標為已讀"),
      el("button", { disabled: !rest.length, onclick: () => go(rest[0]) }, "下一則 ▸"))] : []));
}
addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet && !$("dialog[open]")) closeSheet(); });
document.addEventListener("click", (e) => { if (sheet && (e.target === document.body || e.target === document.documentElement)) closeSheet(); }); // 點卡片外面（書桌是 inert）
bar.addEventListener("pointerdown", (e) => { // 往下拉關閉
  if (e.target.closest("button")) return;
  bar.setPointerCapture(e.pointerId); const box = bar.parentElement;
  const move = (ev) => { box.style.translate = `0 ${Math.max(0, ev.clientY - e.clientY)}px`; };
  const up = (ev) => { bar.removeEventListener("pointermove", move); box.style.translate = ""; if (ev.type === "pointerup" && ev.clientY - e.clientY > 80) closeSheet(); };
  bar.addEventListener("pointermove", move); bar.addEventListener("pointerup", up, { once: true }); bar.addEventListener("pointercancel", up, { once: true });
});

function crop(canvas, o = { title: "框出要問的那一題", action: "就問這題", camera, send: ask, cancel: leaveCapture }) {
  tabs.hidden = true; sheet = false; picking = true;
  const stage = el("div.crop-stage");
  let rect = cropper(stage, canvas);
  const send = el("button.primary.grow", { onclick: guard(async () => { o.send(await exportJpeg(canvas, rect)); }) }, o.action);
  show(el("h1", {}, o.title), stage,
    el("div.row", {},
      el("button", { onclick: () => o.camera.click() }, "重拍"),
      el("button", { onclick: () => { canvas = rotate(canvas); rect = cropper(stage, canvas); } }, "轉 90°"), send),
    el("button.quiet", { onclick: o.cancel }, "取消"),
    el("p.muted", {}, "拉四個角調整範圍，避免拍到姓名或其他人的臉。"));
}

function leaveCapture() { picking = false; if (!me) return start(); tabs.hidden = false; if (location.hash && location.hash !== "#/") location.hash = "#/"; else home(); }

// ---------- 串流解題 ----------
async function ask(blob) {
  picking = false;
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
  const nodes = [el("img.thumb", { src: url, alt: "你上傳的題目" }), card("題目辨識", parts.recognized,
    el("button.quiet", { onclick: retake }, "辨識錯了，重拍")), card("破題點", parts.hint), open, solution, el("button.wide", { onclick: () => home() }, "先回書桌，解好會放在桌上")];
  let view = 0;
  // 解題畫面可以先離開再回來；書桌上的夾板卡就是入口
  const task = { id: "", url, stage: "reading", open: () => { if (task.stage === "done") { drop(task); location.hash = `#/q/${id}`; return; } sheet = false; view = show(...nodes); tabs.hidden = false; } };
  tasks.push(task); task.open();

  const paint = () => {
    timer = 0;
    for (const k of ["recognized", "hint", "solution"]) if (text[k]) { parts[k].classList.remove("waiting"); parts[k].innerHTML = renderText(text[k], true); }
    if (text.answer) { parts.answer.hidden = false; parts.answer.innerHTML = `<b>答案</b>${renderText(text.answer, true)}`; }
    if (text.solution) open.disabled = false;
    if (task.stage === "reading" && text.hint) { task.stage = "solving"; desk.set({ tasks }); }
  };
  const failed = (message) => {
    drop(task);
    if (view !== token) { toast(message); return; }
    show(el("img.thumb", { src: url, alt: "你上傳的題目" }), el("p.notice.bad", {}, message),
      el("button.primary.wide", { onclick: () => ask(blob) }, "再試一次"), el("button.wide", { onclick: () => camera.click() }, "重拍"));
  };
  try {
    let error = "";
    await stream("/api/questions", { body: blob, headers: { "Content-Type": "image/jpeg" }, signal: control.signal }, (event, d) => {
      if (event === "start") task.id = id = d.id;
      if (event === "delta") { text[d.s] += d.t; timer ||= setTimeout(paint, 100); }
      if (event === "error") error = d.message;
    });
    clearTimeout(timer);
    await loadMe();
    if (error) return failed(error);
    if (view !== token) { task.stage = "done"; desk.set({ tasks }); desk.say("有一題解好了，放在書桌上。"); return; }
    const q = await api(`/api/questions/${id}`);
    drop(task);
    if (view !== token) return;
    history.pushState(null, "", `/#/q/${id}`); // 上一頁是書桌
    markTabs();
    detail(q, opened);
  } catch (e) {
    clearTimeout(timer);
    if (e.name !== "AbortError") failed(e.message); else drop(task);
  }
}

// ---------- 翻拍詳解 ----------
const plainMath = (text) => el("span.math", { innerHTML: renderText(text) });
const WHY = {
  mismatch: "我用兩種方式各算一次，結果不一樣。", check_failed: "我把答案代回去檢查，沒有通過。",
  choice_none: "我算出來的答案不在選項裡。", choice_many: "我算出來有不只一個選項成立。",
  unclear: "照片有地方看不清楚，可能有不同讀法。", missing: "題目好像缺了條件，或有沒拍到的圖表、前一小題。",
  confused: "你手邊有詳解嗎？翻拍給我看，我可以對著詳解講你卡住的地方。", doubt: "覺得答案不對的話，翻拍詳解給我看，我馬上核對。",
  challenged: "你好像對答案有疑問。翻拍詳解給我看，我馬上核對。", repeat: "這題你之前也問過。手邊有詳解的話翻拍給我看，我對著詳解講。",
};

// 要不要問、問多重，都由伺服器的 ask.level 決定，這裡只負責呈現
function askCard(q) {
  const { level, reasons } = q.ask;
  const pick = (input) => () => { keyFor = q; input.click(); };
  const album = el("button.quiet", { onclick: pick(keyAlbum) }, "從相簿選詳解");
  if (level === "hard" || level === "student") {
    const blurry = reasons.some((r) => r.reason === "unclear" || r.reason === "missing");
    return el(level === "hard" ? "section.card.ask.hard" : "section.card.ask", {},
      el("h2", {}, level === "hard" ? "這題的答案先當作暫定" : "拿詳解來對對看"),
      el("ul.plain", {}, reasons.map((r) => el("li", {}, WHY[r.reason], level === "hard" && r.detail && r.reason !== "choice_many" && el("div.muted", {}, plainMath(r.detail))))),
      level === "hard" && el("p.big-ask", {}, "你手邊有答案或詳解嗎？翻拍給我看一下，我幫你確認。"),
      el("button.primary.wide", { onclick: pick(keyCamera) }, "翻拍詳解"),
      el("div.row", {}, album, blurry && el("button.quiet", { onclick: () => camera.click() }, "重拍題目")));
  }
  if (level === "soft") return el("div.row.ask", {}, el("button.grow", { onclick: pick(keyCamera) }, "有詳解可以拍給我對一下"), album);
  return el("div.row.ask", {}, el("button.quiet", { onclick: pick(keyCamera) }, "拍詳解對答案"), album);
}

async function sendKey(q, blob) {
  const url = URL.createObjectURL(blob), base = `/api/questions/${q.id}`;
  const status = el("p.waiting", { role: "status" }, "正在比對詳解"), text = el("div.math");
  const view = show(el("img.thumb", { src: url, alt: "你翻拍的詳解" }), card("對答案", status, text));
  tabs.hidden = false;
  let explanation = "", error = "", timer = 0;
  try {
    await stream(`${base}/keys`, { body: blob, headers: { "Content-Type": "image/jpeg" } }, (event, d) => {
      if (event === "verdict") {
        if (d.verdict === "match") status.textContent = "和詳解一致";
        else status.replaceChildren("我剛才算錯了，抱歉。詳解的答案是 ", plainMath(d.key_answer), "，正在重新講解");
      }
      if (event === "delta") { explanation += d.t; timer ||= setTimeout(() => { timer = 0; text.innerHTML = renderText(explanation, true); }, 100); }
      if (event === "error") error = d.message;
    });
  } catch (e) { error = e.message; }
  clearTimeout(timer); URL.revokeObjectURL(url);
  if (error) toast(error);
  if (view !== token) return;
  const now = await api(base).catch(() => null);
  if (view !== token) return;
  history.replaceState(null, "", `/#/q/${q.id}`); markTabs();
  detail(now || q, true);
  if (now?.keys.length && !error) $(".card.ask")?.scrollIntoView({ block: "start" }); // 直接看到比對結果
}

const STUCK = [["first_step", "第一步就卡住"], ["formula", "某個公式不懂"], ["skipped", "中間跳步看不懂"], ["different", "跟我算的不同"]];

// 對完答案之後：確認或認錯，再問「詳解有哪邊看不懂嗎？」
function keyCard(q, reload) {
  const [k] = q.keys, base = `/api/questions/${q.id}`, wrong = k.verdict === "mismatch";
  const retake = el("button.quiet", { onclick: () => { keyFor = q; keyCamera.click(); } }, "再拍一張詳解");
  const result = el(wrong ? "section.card.ask.hard" : "section.card.ask.ok", {}, el("h2", {}, wrong ? "我剛才算錯了，抱歉" : "和詳解一致，答案確認"),
    el("div.answer.math", { innerHTML: `<b>${wrong ? "正確答案（依詳解）" : "答案"}</b>${renderText(k.key_answer || q.answer)}` }),
    wrong && q.answer && el("p.muted", {}, "我原本寫的是 ", plainMath(q.answer)),
    wrong && (k.explanation ? math(k.explanation) : el("p", {}, "更正的講解這次沒有產生，可以在下面告訴我哪裡看不懂。")),
    wrong && el("p.muted", {}, "這題已經交給鳩特複核。"),
    el("img.thumb", { src: `/api/key-photos/${k.id}`, alt: "你翻拍的詳解" }), retake);
  if (k.closed) return [result, card("", el("p", {}, "你已經看懂這題的詳解了。"), el("button.quiet", { onclick: () => { k.closed = false; reload(); } }, "還有地方想問"))];

  const log = el("div.stack"), past = q.messages.filter((m) => m.kind === "stuck");
  const bubble = (role, text) => { const b = el(`div.bubble.math.${role}`, { innerHTML: renderText(text) }); log.append(b); return b; };
  for (const m of past) bubble(m.role, m.text + (m.mark ? "\n（圈了詳解上的一塊）" : ""));
  let choice = "", step = null, rect = null;
  const input = el("textarea", { maxLength: 500, placeholder: "例如：為什麼這裡可以直接約掉？", ariaLabel: "詳解哪裡看不懂" });
  const left = me.followup_limit - past.filter((m) => m.role === "student").length;
  const send = el("button.primary", {}, "講這裡給我聽");
  const buttons = STUCK.map(([value, label]) => el("button.grow", { value, onclick: () => { choice = choice === value ? "" : value; paint(); } }, label));
  const steps = k.steps.map((s, i) => el("button.step", { onclick: () => { step = step === i ? null : i; paint(); } }, el("span.no", {}, `${i + 1}`), plainMath(s)));
  const stage = el("div.crop-stage", { hidden: true });
  const circle = el("button.quiet", { onclick: guard(async () => {
    if (rect) { rect = null; stage.hidden = true; stage.replaceChildren(); paint(); return; }
    const res = await fetch(`/api/key-photos/${k.id}`);
    if (!res.ok) throw new Error("詳解照片讀不到，請稍後再試");
    const canvas = toCanvas(await loadImage(await res.blob()));
    stage.hidden = false; rect = cropper(stage, canvas, { x: 0.15, y: 0.35, w: 0.7, h: 0.3 }); paint();
  }) });
  function paint() {
    for (const b of buttons) { b.classList.toggle("on", b.value === choice); b.ariaPressed = String(b.value === choice); }
    steps.forEach((b, i) => { b.classList.toggle("on", i === step); b.ariaPressed = String(i === step); });
    circle.textContent = rect ? "取消圈選" : "在詳解照片上圈出來";
    send.disabled = input.disabled = left <= 0;
  }
  send.onclick = async () => {
    const text = input.value.trim();
    if (!choice && !text && step === null && !rect) return toast("先選一個、點一個步驟，或寫下看不懂的地方");
    send.disabled = true;
    const said = [STUCK.find(([v]) => v === choice)?.[1], step !== null && `詳解第 ${step + 1} 步`, text, rect && "（圈了詳解上的一塊）"].filter(Boolean).join("\n");
    const mine = bubble("student", said);
    const reply = bubble("ai", ""); reply.classList.add("waiting"); mine.scrollIntoView({ block: "start", behavior: "smooth" });
    let answer = "", error = "";
    try {
      await stream(`${base}/stuck`, { body: JSON.stringify({ choice: choice || "other", text, step, mark: rect }), headers: { "Content-Type": "application/json" } }, (event, d) => {
        if (event === "delta") { answer += d.t; reply.classList.remove("waiting"); reply.innerHTML = renderText(answer, true); }
        if (event === "error") error = d.message;
      });
      if (error) throw new Error(error);
      q.messages.push({ role: "student", kind: "stuck", text: said }, { role: "ai", kind: "stuck", text: answer });
      if (log.isConnected) reload();
    } catch (e) { mine.remove(); reply.remove(); toast(e.message); paint(); }
  };
  const done = el("button.wide", { onclick: guard(async () => {
    await api(`${base}/stuck`, { method: "POST", body: { choice: "got_it" } });
    k.closed = true; q.student_state = "understood"; toast("太好了，這題結案！"); reload();
  }) }, "都懂了，只是想確認");
  paint();
  return [result, el("section.card.ask", {}, el("h2", {}, past.length ? "還有哪邊看不懂嗎？" : "詳解有哪邊看不懂嗎？"), el("div.stack", {}, log,
    done, el("div.row.states", {}, buttons),
    steps.length > 0 && el("div.steps-pick", {}, el("p.muted", {}, "或點看不懂的那一步"), steps), circle, stage, input, send,
    el("p.muted", {}, left > 0 ? `還可以問 ${left} 次` : "次數用完了，可以按「想問鳩特」")))];
}

// ---------- 單題頁 ----------
function videoLink(url) { return url && el("p", {}, el("a.btn", { href: url, target: "_blank", rel: "noopener noreferrer" }, "看影片說明")); }
function supplementCard(s, title = "鳩特的補充", images = "supplement-images") {
  return el("section.card.teacher", {}, el("h2", {}, title), s.body && math(s.body),
    s.images.map((x) => el("img.thumb.big", { src: `/api/${images}/${x}`, alt: "鳩特的補充圖片", loading: "lazy" })),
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
    show(photo, el("p.notice.bad", {}, q.closed_subject ? `目前只開放${Object.values(SUBJECTS).join("、")}，這題沒有解。` : msg), q.recognized && card("看到的內容", math(q.recognized)), q.status !== "streaming" && again, remove);
    return;
  }

  const wrong = q.keys[0]?.verdict === "mismatch";
  if (wrong) opened = false; // 原本的解法是錯的，收起來，看上面的更正
  const topAsk = el("div.stack"), lowAsk = el("div.stack"), solutionBox = el("div");
  // 暫定的問題放在答案前面；其他的放在答案後面，不擋閱讀
  const paintAsk = () => {
    const hard = q.ask.level === "hard";
    topAsk.replaceChildren(...(q.keys.length ? keyCard(q, () => { paintAsk(); paintStates(); }) : hard ? [askCard(q)] : []));
    lowAsk.replaceChildren(...(q.keys.length || hard ? [] : [askCard(q)]));
    solutionBox.replaceChildren(el("h2", {}, wrong ? "我原本的解法（有錯，請看上面的更正）" : "完整解法"), math(q.solution),
      ...(q.answer ? [el(q.ask.provisional ? "div.answer.math.provisional" : wrong ? "div.answer.math.old" : "div.answer.math", { innerHTML: `<b>${q.ask.provisional ? "暫定答案" : wrong ? "原本的答案（已更正）" : "答案"}</b>${renderText(q.answer)}` })] : []));
  };
  const raiseAsk = (next) => { const before = q.ask.level; q.ask = next; paintAsk(); if (next.level !== before && next.level === "student") lowAsk.scrollIntoView({ block: "center", behavior: "smooth" }); };
  const notices = el("div.stack");
  const paintNotices = () => notices.replaceChildren(...[
    q.beyond && el("p.notice", {}, BEYOND),
    q.reviewing && el("p.notice", {}, "這題的解答正在請鳩特再確認，先不要急著背答案。"),
  ].filter(Boolean));
  paintNotices();

  const solution = el("section.card", { hidden: !opened }, solutionBox);
  const open = el(wrong ? "button.wide" : "button.primary.wide", { hidden: opened, onclick: () => { open.hidden = true; solution.hidden = false; } }, wrong ? "看我原本的解法" : "展開完整解");

  // 懂了／還是不懂／想問鳩特
  const STATES = [["understood", "懂了"], ["confused", "還是不懂"], ["doubt", "答案好像不對"], ["ask_teacher", "想問鳩特"]];
  const noteBox = el("div.stack", { hidden: true });
  const paintStates = () => { for (const b of states.children) { const on = b.value === q.student_state; b.classList.toggle("on", on); b.ariaPressed = String(on); } };
  const setState = async (state, note) => { const r = await api(`${base}/feedback`, { method: "POST", body: { state, note } }); q.student_state = state; paintStates(); raiseAsk(r.ask); };
  const states = el("div.row.states", {}, STATES.map(([value, label]) => el("button.grow", { value, onclick: guard(async () => {
    noteBox.hidden = value !== "ask_teacher";
    if (value === "ask_teacher") { noteBox.querySelector("textarea").focus(); return; }
    await setState(value);
    if (value === "understood") toast("太好了！");
    else toast("已告訴鳩特，有詳解可以先拍給我，也可以在下面追問");
  }) }, label)));
  const note = el("textarea", { maxLength: 500, placeholder: "哪裡卡住了？可以不寫" });
  noteBox.append(el("label", {}, "想跟鳩特說什麼", note), el("button.primary", { onclick: guard(async () => {
    await setState("ask_teacher", note.value); noteBox.hidden = true; toast("已送給鳩特，補充後會通知你");
  }) }, "送給鳩特"));
  paintStates();

  // 同題追問
  const log = el("div.stack");
  const bubble = (role, text) => { const b = el(`div.bubble.math.${role}`); if (role === "ai") b.innerHTML = renderText(text); else b.textContent = text; log.append(b); return b; };
  for (const m of q.messages) if (m.kind !== "stuck") bubble(m.role, m.text);
  const input = el("textarea", { maxLength: 500, placeholder: "例如：第二步為什麼可以這樣移項？", ariaLabel: "追問內容" });
  const leftNote = el("p.muted");
  const paintLeft = () => {
    const left = me.followup_limit - q.messages.filter((m) => m.role === "student" && m.kind !== "stuck").length;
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
    let answer = "", error = "", nextAsk = null;
    try {
      await stream(`${base}/followup`, { body: JSON.stringify({ text }), headers: { "Content-Type": "application/json" } }, (event, d) => {
        if (event === "delta") { answer += d.t; reply.classList.remove("waiting"); reply.innerHTML = renderText(answer, true); }
        if (event === "error") error = d.message;
        if (event === "done") nextAsk = d.ask;
      });
      if (error) throw new Error(error);
      reply.innerHTML = renderText(answer);
      if (nextAsk) raiseAsk(nextAsk);
      q.messages.push({ role: "student", text }, { role: "ai", text: answer });
      input.value = "";
    } catch (e) { mine.remove(); reply.remove(); toast(e.message); }
    paintLeft();
  };
  paintLeft(); paintAsk();

  const view = show(q.supplement && supplementCard(q.supplement), photo,
    card("題目辨識", math(q.recognized), el("button.quiet", { onclick: () => camera.click() }, "辨識錯了，重拍")),
    q.hint && card("破題點", math(q.hint)), notices, topAsk, open, solution, lowAsk,
    card("看完之後", states, noteBox), card("繼續追問這一題", el("div.stack", {}, log, input, sendBtn, leftNote)), remove);
  if (q.supplement?.unread) stayed(view, async () => {
    await api(`${base}/read`, { method: "POST" }); q.supplement.unread = false; desk.read(q.id); await loadMe();
    desk.say(me.unread ? `這則已標為已讀，還有 ${me.unread} 則未讀。` : "已讀完所有老師回覆，信封已收進我的題目本。");
  });

  // 有抽到抽驗的題目，完成後補上提醒，不擋學生閱讀
  if (q.verifying) (async () => {
    for (const wait of [4, 6, 10, 20, 60, 120, 180]) {
      await new Promise((r) => setTimeout(r, wait * 1000));
      if (view !== token) return;
      const now = await api(base).catch(() => null);
      if (!now || view !== token) continue;
      Object.assign(q, { beyond: now.beyond, reviewing: now.reviewing });
      paintNotices();
      if (now.ask.level !== q.ask.level) raiseAsk(now.ask); // 驗證不一致時，答案改標暫定
      if (!now.verifying) return;
    }
  })();
}

// ---------- 清單 ----------
const STATE_TAG = { understood: ["good", "懂了"], confused: ["bad", "還是不懂"], doubt: ["bad", "答案好像不對"], ask_teacher: ["", "已問鳩特"] };
async function lesson(id) {
  const here = token, l = await api(`/api/lessons/${id}`);
  if (here !== token) return;
  if (sheet) paintBar("", "鳩特老師的小黑板");
  const view = show(supplementCard(l, l.title, "lesson-images"), el("a.btn", { href: "#/list" }, "回到我的問題"));
  if (l.unread) stayed(view, async () => { await api(`/api/lessons/${id}/read`, { method: "POST" }); await loadMe(); });
}

async function list() {
  const box = el("div.stack"), here = token;
  const { lessons } = await api("/api/lessons");
  if (here !== token) return;
  const view = show(lessons.length > 0 && [el("h1", {}, "鳩特給你的講法"), lessons.map((l) => el("a.card.q-item", { href: `#/lesson/${l.id}` },
    el("div.top", {}, el("strong", {}, l.title), el(l.unread ? "span.tag.new" : "span.tag", {}, l.unread ? "新講法" : "看過了")), el("span.muted", {}, `${when(l.updated_at)}・${SUBJECTS[l.subject]}`)))],
  el("h1", {}, "我的問題"), box);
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
    if (own === "#/") a.onclick = () => { if ((location.hash || "#/") === "#/") route(); }; // 解題中網址還是首頁，不會有 hashchange
    a.classList.toggle("on", own === "#/" ? h === "#/" : h.startsWith(own) || (own === "#/list" && /^#\/(q|lesson)\//.test(h)));
  }
}
async function route(over = false) {
  if (!me?.consented) return;
  markTabs(); picking = false;
  const [, page, id] = (location.hash || "#/").split("/");
  sheet = over === true && Boolean(id);
  tabs.hidden = sheet || !page;
  if (!page) { home(); return; }
  const ready = sheet && page === "q" && desk.reply(id); // 書桌已經拿過內容，拆信不用再等
  if (sheet && !ready) paintBar(id, "鳩特老師的回覆");
  const loading = ready ? token : show(el("p.muted.center", {}, "載入中…"));
  try {
    if (page === "q" && id) {
      const q = ready || await api(`/api/questions/${id}`);
      if (loading !== token) return;
      if (sheet && !q.supplement) { sheet = false; tabs.hidden = false; } // 沒有老師回覆的題目用一般頁面
      if (sheet) paintBar(id, "鳩特老師的回覆");
      detail(q, Boolean(q.supplement));
      if (sheet) $("button.close", bar)?.focus({ preventScroll: true });
    }
    else if (page === "list") await list();
    else if (page === "lesson" && id) await lesson(id);
    else if (page === "shared" && id) {
      const s = await api(`/api/shared/${id}`);
      if (loading === token) show(card("題目", math(s.shared_problem)), supplementCard(s), el("a.btn", { href: "#/shared" }, "回到大家的補充"));
    } else if (page === "shared") await sharedList();
    else { location.hash = "#/"; }
  } catch (e) {
    if (e.code === "token") needLink(e.message);
    else show(el("p.notice.bad", {}, e.message), el("button.wide", { onclick: route }, "再試一次"));
  }
}
addEventListener("hashchange", () => route(history.state?.desk === true));
navigator.serviceWorker?.addEventListener("message", (e) => {
  if (e.data?.type === "open") { if (location.hash === e.data.hash) route(sheet); else if (/^#\/(q|lesson)\//.test(e.data.hash)) openSheet(e.data.hash); else location.hash = e.data.hash; }
  if (e.data?.type === "refresh") sync();
});
const sync = () => loadMe().then(() => (document.documentElement.dataset.layer === "desk" ? refreshDesk() : null)).catch(() => {}); // 有新回覆時，桌上的信封跟著更新
document.addEventListener("visibilitychange", () => { if (!document.hidden && me?.consented) sync(); });

async function start() {
  if (location.hash === "#/invalid") { history.replaceState(null, "", "/"); return needLink("這個連結無效或已經停用，請向鳩特索取新的連結。"); }
  try { await loadMe(); next(); }
  catch (e) {
    if (e.code === "token") needLink("還不認得你是誰。");
    else if (!picking) show(el("p.notice.bad", {}, e.message), el("button.wide", { onclick: () => location.reload() }, "重新整理"));
  }
}
navigator.serviceWorker?.register("/sw.js").catch((e) => console.warn("SW", e));
for (const input of [camera, album]) if (input.files.length) input.onchange(); // app.js 載入前就選好的照片
start();
