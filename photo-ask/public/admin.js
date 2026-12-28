import { $, api, el, guard, toast, when } from "/common.js";
import { renderText } from "/render.js";
import { exportJpeg, loadImage, toCanvas } from "/photo.js";
import qrcode from "/vendor/qrcode.mjs";

const app = $("#app"), API = "/api/admin";
const TABS = [["pending", "待補充"], ["all", "全部題目"], ["students", "學生"], ["usage", "用量與成本"], ["settings", "設定"]];
const REASON = { beyond: "可能超綱", mismatch: "抽驗不一致", confused: "還是不懂", ask_teacher: "想問鳩特", verify_failed: "未能驗證", doubt: "學生說答案不對", key_mismatch: "和詳解不一致，待複核" };
const STATE = { understood: "懂了", confused: "還是不懂", doubt: "答案好像不對", ask_teacher: "想問鳩特" };
const SIGNAL = {
  mismatch: "主答與驗證不一致", check_failed: "代回檢查不過", choice_none: "答案不在選項內", choice_many: "多個選項成立", unclear: "照片不清楚", missing: "題目缺條件或缺圖表",
  confused: "學生按還是不懂", doubt: "學生按答案好像不對", challenged: "學生追問時質疑", repeat: "重複問同一題",
  uncertain: "AI 自評沒把握", figure: "圖形題", multipart: "多小題", rounding: "單位或四捨五入", proof: "證明題",
};
const STATUS = { streaming: "處理中", done: "已解答", unreadable: "看不清楚", error: "失敗" };
const KIND = { main: "主答", followup: "追問", verify: "抽驗", key_check: "比對詳解", key_fix: "依詳解更正", stuck: "講解詳解卡點" };
const math = (t) => el("div.math", { innerHTML: renderText(t) });
const card = (title, ...kids) => el("section.card", {}, title && el("h2", {}, title), ...kids);
const num = (n) => Number(n || 0).toLocaleString("zh-TW");
const twd = (usd, rate) => `NT$${(Number(usd || 0) * rate).toLocaleString("zh-TW", { minimumFractionDigits: 2, maximumFractionDigits: usd * rate < 1 ? 4 : 2 })}`;

let view = 0;
function show(active, ...nodes) {
  view++;
  app.replaceChildren(
    el("nav.admin-nav", {}, TABS.map(([k, label]) => el(k === active ? "a.on" : "a", { href: `#/${k}` }, label)),
      el("button.quiet", { onclick: guard(async () => { await api(`${API}/logout`, { method: "POST" }); login(); }) }, "登出")),
    el("div.stack", {}, nodes));
  return view;
}

function login(message = "") {
  view++;
  const input = el("input", { type: "password", autocomplete: "current-password", required: true });
  const button = el("button.primary", { type: "submit" }, "登入");
  app.replaceChildren(el("form.stack", { onsubmit: async (e) => {
    e.preventDefault(); button.disabled = true;
    try { await api(`${API}/login`, { method: "POST", body: { password: input.value } }); route(); }
    catch (err) { toast(err.message); button.disabled = false; }
  } }, el("h1", {}, "拍照問後台"), message && el("p.notice", {}, message), el("label", {}, "密碼", input), button));
  input.focus();
}

// ---------- 題目清單 ----------
async function questions(pending, student = "") {
  const box = el("div.stack");
  const mine = show(pending ? "pending" : "all", el("h1", {}, pending ? "待補充清單" : "全部題目"), box);
  const load = async (before) => {
    const p = new URLSearchParams({ ...(pending && { pending: 1 }), ...(student && { student }), ...(before && { before }) });
    const { questions: rows, more } = await api(`${API}/questions?${p}`);
    if (mine !== view) return;
    if (!before && !rows.length) box.append(el("p.muted", {}, pending ? "目前沒有要補充的題目。" : "還沒有題目。"));
    for (const q of rows) box.append(el("a.card.q-item", { href: `#/q/${q.id}` },
      el("div.top", {}, el("strong", {}, `${q.student_name}　${q.grade}`), el("span.muted", {}, when(q.created_at))),
      el("div.row", {}, q.reasons.map((r) => el("span.tag.bad", {}, REASON[r])), q.supplemented ? el("span.tag.good", {}, "已補充") : null,
        q.status !== "done" && el("span.tag", {}, STATUS[q.status]), q.topic && el("span.tag", {}, q.topic)),
      q.student_note && el("p", {}, `學生說：${q.student_note}`),
      el("div.txt.math", { innerHTML: renderText(q.recognized, true) })));
    if (more) { const b = el("button", { onclick: guard(async () => { b.remove(); await load(rows.at(-1).created_at); }) }, "看更早的"); box.append(b); }
  };
  await load();
}

// ---------- 單題 ----------
function verifyCard(q) {
  const v = q.verify, yes = (b) => (b ? "是" : "否");
  if (!v) return card("背景抽驗", el("p", {}, { none: "這題沒有抽驗", pending: "排隊中", running: "驗證中", failed: "三次都沒跑成功，請人工確認" }[q.verify_status] || "—"));
  return card("背景抽驗", el("ul.plain", {},
    el("li", {}, `題目抄寫正確：${yes(v.recognition_ok)}`), el("li", {}, `答案一致：${yes(v.answer_match)}`),
    el("li", {}, `推理正確：${yes(v.solution_valid)}`),
    el("li", {}, `超出課綱：${yes(v.beyond_curriculum)}${v.beyond_tools?.length ? `（${v.beyond_tools.join("、")}）` : ""}`)),
    el("p.muted", {}, "驗證模型的答案"), math(v.own_answer), v.note && el("p.muted", {}, "備註"), v.note && math(v.note));
}

function keyCards(q) {
  return [q.signals.length > 0 && card("請學生翻拍詳解的原因", el("ul.plain", {}, q.signals.map((s) => el("li", {}, SIGNAL[s.reason] || s.reason, s.detail && ["：", el("span.math", { innerHTML: renderText(s.detail) })])))),
    ...q.keys.map((k) => el("section.card", {}, el("h2", {}, k.verdict === "match" ? "學生翻拍的詳解：答案一致" : "學生翻拍的詳解：答案不一致"),
      el("div.marked", {}, el("img.thumb.big", { src: `${API}/key-photos/${k.id}`, alt: "學生翻拍的詳解" }),
        k === q.keys[0] && q.messages.filter((m) => m.mark).map(({ mark: m }) => el("i", { style: `left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%` }))), el("p.muted", {}, `詳解答案（${when(k.created_at)}）`), math(k.key_answer || "（沒有寫答案）"),
      k.teacher_note && el("p.notice", {}, k.teacher_note), k.explanation && [el("p.muted", {}, "AI 給學生的更正"), math(k.explanation)],
      k.closed_at && el("p.muted", {}, `學生在 ${when(k.closed_at)} 說都懂了`)))];
}

async function question(id) {
  const q = await api(`${API}/questions/${id}`);
  const open = q.flags.filter((f) => !f.resolved_at), s = q.supplement;
  const total = q.calls.reduce((n, c) => n + c.cost_usd, 0);
  show("", el("div.row", {}, el("h1.grow", {}, `${q.student_name}　${q.grade}`), el("span.muted", {}, when(q.created_at))),
    open.length > 0 && el("div.row", {}, open.map((f) => el("span.tag.bad", {}, REASON[f.reason])),
      el("button", { onclick: guard(async () => { await api(`${API}/questions/${id}/resolve`, { method: "POST" }); toast("已移出待補充清單"); route(); }) }, "不用補充，標記已處理")),
    el("div.cols", {},
      el("div.stack", {},
        card("原圖", el("img.thumb.big", { src: `${API}/questions/${id}/photo`, alt: "學生上傳的題目" })),
        card("學生狀態", el("p", {}, STATE[q.student_state] || "還沒回報"), q.student_note && el("p", {}, `學生說：${q.student_note}`)),
        keyCards(q), verifyCard(q),
        card("這題的用量", el("div.table", {}, el("table", {}, el("tbody", {}, q.calls.map((c) => el("tr", {},
          el("td", {}, KIND[c.kind] + (c.ok ? "" : "（失敗）"), el("div.muted", {}, c.model)), el("td.n", {}, `${num(c.input_tokens)} 進 ${num(c.output_tokens + c.think_tokens)} 出`),
          el("td.n", {}, c.total_ms ? `${(c.total_ms / 1000).toFixed(1)} 秒` : "—"), el("td.n", {}, twd(c.cost_usd, q.usd_twd))))))),
          el("p.muted", {}, `合計 ${twd(total, q.usd_twd)}`))),
      el("div.stack", {},
        editor(q, s),
        q.recognized && card("題目辨識", math(q.recognized)), q.hint && card("破題點", math(q.hint)),
        q.solution && card("AI 解法", math(q.solution), q.answer && el("div.answer.math", { innerHTML: `<b>答案</b>${renderText(q.answer)}` })),
        q.error && card("錯誤", el("p", {}, q.error)),
        q.messages.length > 0 && card("追問紀錄", el("div.stack", {}, q.messages.map((m) => { const b = el(`div.bubble.${m.role}.math`); if (m.role === "ai" || m.kind === "stuck") b.innerHTML = renderText(m.text + (m.mark ? "\n（圈了詳解上的一塊，見左邊照片的藍框）" : "")); else b.textContent = m.text; return b; }))),
        el("button.quiet.danger", { onclick: guard(async () => {
          if (!confirm("刪除這一題？照片、解答與補充都會刪掉，無法復原。")) return;
          await api(`${API}/questions/${id}`, { method: "DELETE" }); toast("已刪除"); location.hash = "#/pending";
        }) }, "刪除這一題"))));
}

function editor(q, s) {
  const body = el("textarea", { value: s?.body || "", rows: 8, placeholder: "可以用 $...$ 寫算式，例如 $\\dfrac{1}{2}x$" });
  const preview = el("div.math");
  const paint = () => { preview.innerHTML = renderText(body.value); };
  body.oninput = paint; paint();
  const video = el("input", { type: "url", value: s?.video_url || "", placeholder: "https://…" });
  const shared = el("input", { type: "checkbox", checked: s?.visibility === "shared" });
  const problem = el("textarea", { value: s?.shared_problem || q.recognized, rows: 4 });
  const sharedBox = el("div.stack", { hidden: !shared.checked },
    el("label", {}, "分享時顯示的題目（請確認沒有姓名、學校等資訊）", problem),
    el("p.muted", {}, "試辦群同學只會看到這段題目和你的補充。原圖、提問者、AI 解答與追問都不會顯示。補充圖片請自己確認沒有個資。"));
  shared.onchange = () => { sharedBox.hidden = !shared.checked; };
  const notify = el("input", { type: "checkbox", checked: true });
  let keep = [...(s?.images || [])], added = [];
  const pics = el("div.pics");
  const paintPics = () => pics.replaceChildren(
    ...keep.map((x) => el("figure", {}, el("img", { src: `${API}/supplement-images/${x}`, alt: "補充圖片" }), el("button.quiet", { type: "button", onclick: () => { keep = keep.filter((y) => y !== x); paintPics(); } }, "移除"))),
    ...added.map((b) => el("figure", {}, el("img", { src: b.url, alt: "新的補充圖片" }), el("button.quiet", { type: "button", onclick: () => { added = added.filter((y) => y !== b); paintPics(); } }, "移除"))));
  paintPics();
  const file = el("input", { type: "file", accept: "image/*", multiple: true, onchange: async () => {
    for (const f of file.files) try { const blob = await exportJpeg(toCanvas(await loadImage(f))); added.push({ blob, url: URL.createObjectURL(blob) }); } catch (e) { toast(e.message); }
    file.value = ""; paintPics();
  } });
  const save = el("button.primary", { onclick: guard(async () => {
    const form = new FormData();
    form.set("body", body.value); form.set("video_url", video.value.trim());
    form.set("visibility", shared.checked ? "shared" : "private"); form.set("shared_problem", problem.value);
    form.set("notify", notify.checked ? "1" : "0");
    for (const x of keep) form.append("keep", x);
    for (const b of added) form.append("images", b.blob, "photo.jpg");
    const { push } = await api(`${API}/questions/${q.id}/supplement`, { method: "POST", form });
    toast(!push ? "已儲存" : push.sent ? `已儲存，通知送到 ${push.sent} 個裝置` : `已儲存；通知沒有送出（${push.reason || "推播失敗"}），學生打開 App 會看到徽章`);
    route();
  }) }, s ? "更新補充" : "送出補充");
  return el("section.card.teacher", {}, el("h2", {}, s ? "編輯補充" : "寫補充"), el("div.stack", {},
    el("label", {}, "說明", body), preview, el("label", {}, "圖片（最多 8 張）", file), pics, el("label", {}, "影片連結", video),
    el("label.check", {}, shared, "去識別後也分享給試辦群"), sharedBox, el("label.check", {}, notify, "通知這位學生"), save,
    s && el("p.muted", {}, s.read_at ? `學生在 ${when(s.read_at)} 看過` : "學生還沒看")));
}

// ---------- 學生 ----------
function linkDialog(name, link) {
  const qr = qrcode(0, "M"); qr.addData(link); qr.make();
  const n = qr.getModuleCount(), unit = 10, canvas = el("canvas.qr", { width: (n + 4) * unit, height: (n + 4) * unit });
  const g = canvas.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, canvas.width, canvas.height); g.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) g.fillRect((c + 2) * unit, (r + 2) * unit, unit, unit);
  const d = el("dialog", { onclose: () => d.remove() }, el("div.stack", {}, el("h2", {}, `${name} 的個人連結`),
    el("p.notice", {}, "這個連結等同密碼，只能私下傳給本人。關掉後就看不到了，弄丟時請重新產生。"), canvas,
    el("input", { value: link, readOnly: true, ariaLabel: "個人連結", onfocus: (e) => e.target.select() }),
    el("div.row", {}, el("button.primary.grow", { onclick: guard(async () => { await navigator.clipboard.writeText(link); toast("已複製"); }) }, "複製連結"),
      el("a.btn.grow", { href: canvas.toDataURL(), download: `拍照問-${name}.png` }, "下載 QR"), el("button", { onclick: () => d.close() }, "關閉"))));
  document.body.append(d); d.showModal();
}

function studentDialog(s, onSave) {
  const name = el("input", { value: s?.name || "", maxLength: 40, required: true });
  const grade = el("select", {}, ["", "七年級", "八年級", "九年級", "高一", "高二", "高三"].map((g) => el("option", { value: g, selected: g === (s?.grade || "") }, g || "不指定")));
  const limit = el("input", { type: "number", min: 0, max: 500, value: s?.daily_limit ?? "", placeholder: "空白＝用全站預設" });
  const d = el("dialog", { onclose: () => d.remove() }, el("form.stack", { onsubmit: async (e) => {
    e.preventDefault();
    try { await onSave({ name: name.value, grade: grade.value, daily_limit: limit.value }); d.close(); } catch (err) { toast(err.message); }
  } }, el("h2", {}, s ? "編輯學生" : "新增學生"), el("label", {}, "名稱（用暱稱就好）", name), el("label", {}, "年級（影響課綱範圍）", grade), el("label", {}, "每日題數上限", limit),
  el("div.row", {}, el("button.primary.grow", { type: "submit" }, "儲存"), el("button", { type: "button", onclick: () => d.close() }, "取消"))));
  document.body.append(d); d.showModal();
}

async function students() {
  const { students: rows } = await api(`${API}/students`);
  const act = (label, fn, cls = "") => el(`button.quiet${cls}`, { onclick: guard(fn) }, label);
  show("students", el("div.row", {}, el("h1.grow", {}, "學生"), el("button.primary", { onclick: () => studentDialog(null, async (v) => {
    const { link } = await api(`${API}/students`, { method: "POST", body: v }); await students(); linkDialog(v.name, link);
  }) }, "新增學生")),
  rows.length ? el("div.table", {}, el("table", {}, el("thead", {}, el("tr", {}, ["名稱", "年級", "今天", "總題數", "通知裝置", "最後使用", "狀態", ""].map((h) => el("th", {}, h)))),
    el("tbody", {}, rows.map((s) => el("tr", {}, el("td", {}, el("a", { href: `#/all/${s.id}` }, s.name)), el("td", {}, s.grade || "—"),
      el("td", {}, `${s.used_today}／${s.daily_limit ?? "預設"}`), el("td", {}, s.questions), el("td", {}, s.devices), el("td", {}, s.last_seen_at ? when(s.last_seen_at) : "還沒用過"),
      el("td", {}, s.revoked_at ? el("span.tag.bad", {}, "已停用") : el("span.tag.good", {}, "使用中")),
      el("td", {}, act("編輯", async () => studentDialog(s, async (v) => { await api(`${API}/students/${s.id}`, { method: "PUT", body: v }); await students(); })),
        act(s.revoked_at ? "重新啟用" : "換新連結", async () => {
          if (!s.revoked_at && !confirm(`幫 ${s.name} 產生新連結？舊連結會立刻失效，主畫面上的 App 也要重新加入。`)) return;
          const { link } = await api(`${API}/students/${s.id}/token`, { method: "POST" }); await students(); linkDialog(s.name, link);
        }),
        !s.revoked_at && act("停用", async () => { if (!confirm(`停用 ${s.name} 的連結？`)) return; await api(`${API}/students/${s.id}/revoke`, { method: "POST" }); await students(); }, ".danger"),
        act("刪除", async () => { if (!confirm(`刪除 ${s.name} 和全部 ${s.questions} 題的照片與紀錄？無法復原。`)) return; await api(`${API}/students/${s.id}`, { method: "DELETE" }); await students(); }, ".danger"))))))) : el("p.muted", {}, "還沒有學生，先新增一位。"));
}

// ---------- 用量 ----------
function table(heads, rows) {
  return el("div.table", {}, el("table", {}, el("thead", {}, el("tr", {}, heads.map((h, i) => el(i ? "th.n" : "th", {}, h)))),
    el("tbody", {}, rows.map((r) => el("tr", {}, r.map((c, i) => el(i ? "td.n" : "td", {}, c)))))));
}
async function usage(month = "") {
  const u = await api(`${API}/usage${month ? `?month=${month}` : ""}`), T = (v) => twd(v, u.usd_twd);
  const usd = u.kinds.reduce((n, k) => n + k.usd, 0), asked = u.days.reduce((n, d) => n + d.questions, 0);
  const sec = (ms) => (ms ? `${(ms / 1000).toFixed(1)} 秒` : "—");
  const today = new Date().toISOString().slice(0, 10);
  show("usage", el("div.row", {}, el("h1.grow", {}, "用量與估算成本"), el("div", {}, el("input", { type: "month", value: u.month, ariaLabel: "月份", onchange: (e) => e.target.value && guard(() => usage(e.target.value))() }))),
    el("div.stats", {}, [["本月估算", T(usd)], ["完成題數", num(asked)], ["平均每題", asked ? T(usd / asked) : "—"]].map(([k, v]) => el("div.card", {}, el("span.muted", {}, k), el("b", {}, v)))),
    card("依用途", table(["用途", "模型", "次數", "失敗", "輸入 token", "輸出 token", "思考 token", "平均首字", "平均完成", "成本"], u.kinds.map((k) => [KIND[k.kind], k.model, num(k.calls), num(k.failed), num(k.input), num(k.output), num(k.think), sec(k.first_ms), sec(k.total_ms), T(k.usd)]))),
    card("依學生", table(["學生", "完成題數", "呼叫次數", "成本"], u.students.map((s) => [s.name, num(s.questions), num(s.calls), T(s.usd)]))),
    card("依日期", table(["日期", "完成題數", "呼叫次數", "成本"], u.days.map((d) => [d.day, num(d.questions), num(d.calls), T(d.usd)]))),
    card("牌價設定", table(["模型", "生效日", "輸入／百萬 token", "輸出／百萬 token"], Object.entries(u.prices).flatMap(([m, ps]) => ps.map((p) => [m, p.from + (p.from > today ? "（未生效）" : ""), `US$${p.input.toFixed(2)}`, `US$${p.output.toFixed(2)}`]))),
      el("p.muted", {}, `匯率 1 美元＝${u.usd_twd} 台幣，可在設定調整。牌價改在 src/pricing.js。這是估算，實際以 Google 帳單為準；中斷的呼叫可能沒有回報用量。`)));
}

async function settings() {
  const { settings: s, push_ready, ai_ready } = await api(`${API}/settings`);
  const F = { daily_limit: "每人每日題數上限（預設）", followup_limit: "每題追問次數上限", verify_percent: "背景抽驗比例（%，0＝不抽驗）", verify_uncertain: "AI 沒把握時加跑一次驗證（1＝開，0＝關）", retention_days: "照片與紀錄保留天數", usd_twd: "美元匯率（只影響成本顯示）" };
  const inputs = Object.fromEntries(Object.keys(F).map((k) => [k, el("input", { type: "number", step: k === "usd_twd" ? "0.01" : "1", value: s[k] })]));
  show("settings", el("h1", {}, "設定"), !ai_ready && el("p.notice.bad", {}, "還沒設定 GEMINI_API_KEY，學生送題會失敗。"), !push_ready && el("p.notice", {}, "還沒設定 VAPID 金鑰，不會送出通知。"),
    el("form.card.stack", { onsubmit: async (e) => {
      e.preventDefault();
      try { await api(`${API}/settings`, { method: "PUT", body: Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value])) }); toast("已儲存"); } catch (err) { toast(err.message); }
    } }, Object.entries(F).map(([k, label]) => el("label", {}, label, inputs[k])), el("button.primary", { type: "submit" }, "儲存")),
    el("p.muted", {}, "縮短保留天數後，超過天數的題目會在當天凌晨清掉，無法復原。"));
}

async function route() {
  const [, page, id] = (location.hash || "#/pending").split("/");
  try {
    if (page === "q" && id) await question(id);
    else if (page === "all") await questions(false, id);
    else if (page === "students") await students();
    else if (page === "usage") await usage();
    else if (page === "settings") await settings();
    else await questions(true);
  } catch (e) { if (e.code === "admin") login(); else toast(e.message); }
}
addEventListener("hashchange", route);
route();
