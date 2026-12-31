import { $, api, el, guard, toast, when } from "/common.js";
import { renderText } from "/render.js";
import { exportJpeg, loadImage, toCanvas } from "/photo.js";
import { SUBJECTS } from "/subjects.js";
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
const VERIFY = { none: "沒有抽驗", pending: "等待抽驗", running: "抽驗中", failed: "未能驗證" };
const verifyTag = (q) => q.status === "done" && (q.verify_status === "done"
  ? el(q.verify_ok ? "span.tag.good" : "span.tag.bad", {}, q.verify_ok ? "抽驗通過" : "抽驗不一致")
  : el(q.verify_status === "failed" ? "span.tag.bad" : "span.tag", {}, VERIFY[q.verify_status]));
const card = (title, ...kids) => el("section.card", {}, title && el("h2", {}, title), ...kids);
const num = (n) => Number(n || 0).toLocaleString("zh-TW");
const nt = (v) => `NT$${Number(v || 0).toLocaleString("zh-TW", { minimumFractionDigits: 2, maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2 })}`;
const twd = (usd, rate) => nt(Number(usd || 0) * rate);
const pct = (v) => (v === null ? "—" : `${(v * 100).toLocaleString("zh-TW", { maximumFractionDigits: 1 })}%`);
const spent = (sec) => (sec < 60 ? `${sec} 秒` : sec < 3600 ? `${Math.floor(sec / 60)} 分` : `${Math.floor(sec / 3600)} 小時 ${Math.floor((sec % 3600) / 60)} 分`);
const stats = (rows) => el("div.stats", {}, rows.map(([k, v, note]) => el("div.card", {}, el("span.muted", {}, k), el("b", {}, v), note && el("span.muted", {}, note))));
const subjectSelect = (value, blank, props = {}) => el("select", { ariaLabel: "科目", ...props },
  blank && el("option", { value: "", selected: !value }, blank), Object.entries(SUBJECTS).map(([k, v]) => el("option", { value: k, selected: k === value }, v)));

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
// full：逐生頁用，多顯示原圖與 AI 解法摘要
function questionRow(q, full) {
  const tags = el("div.row", {}, q.reasons.map((r) => el("span.tag.bad", {}, REASON[r])),
    q.status !== "done" && el("span.tag", {}, q.error === "不在開放科目" ? q.error : STATUS[q.status]),
    el("span.tag", {}, SUBJECTS[q.subject] || "未分類"), q.topic && el("span.tag", {}, q.topic), verifyTag(q),
    q.key_verdict && el(q.key_verdict === "match" ? "span.tag.good" : "span.tag.bad", {}, q.key_verdict === "match" ? "和詳解一致" : "和詳解不一致"),
    q.supplemented ? el("span.tag.good", {}, q.supplement_read_at ? "已補充・已讀" : "已補充・未讀") : null);
  const said = (q.student_state || q.student_note) && el("p", {}, `學生：${STATE[q.student_state] || ""}${q.student_note ? `「${q.student_note}」` : ""}`);
  const brief = (text) => el("div.txt.math", { innerHTML: renderText(text, true) });
  const text = el("div.stack.tight", {}, el("div.top", {}, full ? el("strong", {}, when(q.created_at)) : el("strong", {}, `${q.student_name}　${q.grade}`), !full && el("span.muted", {}, when(q.created_at))),
    tags, said, brief(q.recognized),
    full && q.status === "done" && el("div.brief", {}, el("p.muted", {}, "AI 解法摘要"), q.hint && brief(q.hint), q.answer && el("div.txt.math", { innerHTML: `<b>答案</b>${renderText(q.answer, true)}` })));
  return el(full ? "a.card.q-item.with-photo" : "a.card.q-item", { href: `#/q/${q.id}` },
    full && el("img.thumb", { loading: "lazy", alt: "原圖", src: `${API}/questions/${q.id}/photo` }), text);
}

// 可篩選、可分頁的清單。fixed 是固定條件（待補充、某位學生）
function questionList(fixed, empty, full = false) {
  const box = el("div.stack"), subject = subjectSelect("", "全部科目"), state = el("select", { ariaLabel: "學生留言" },
    [["", "全部學生留言"], ["any", "有留言"], ["none", "沒有留言"], ["confused", "還是不懂"], ["ask_teacher", "想問鳩特"], ["doubt", "答案好像不對"]].map(([v, t]) => el("option", { value: v }, t)));
  let turn = 0;
  const load = async (before) => {
    const mine = turn;
    const picked = { ...(subject.value && { subject: subject.value }), ...(state.value && { state: state.value }) };
    const { questions: rows, more } = await api(`${API}/questions?${new URLSearchParams({ ...fixed, ...picked, ...(before && { before }) })}`);
    if (mine !== turn) return;
    if (!before && !rows.length) box.append(el("p.muted", {}, Object.keys(picked).length ? "沒有符合篩選的題目。" : empty));
    box.append(...rows.map((q) => questionRow(q, full)));
    if (more) { const b = el("button", { onclick: guard(async () => { b.remove(); await load(rows.at(-1).created_at); }) }, "看更早的"); box.append(b); }
  };
  const reload = () => { turn++; box.replaceChildren(); return load(); };
  subject.onchange = state.onchange = guard(reload);
  return { node: el("div.stack", {}, el("div.filters", {}, subject, state), box), reload };
}

async function questions(pending) {
  const list = questionList(pending ? { pending: 1 } : {}, pending ? "目前沒有要補充的題目。" : "還沒有題目。");
  show(pending ? "pending" : "all", el("h1", {}, pending ? "待補充清單" : "全部題目"), list.node);
  await list.reload();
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
  show("", el("div.row", {}, el("h1.grow", {}, el("a", { href: `#/student/${q.student_id}` }, q.student_name), `　${q.grade}`), el("span.muted", {}, when(q.created_at))),
    open.length > 0 && el("div.row", {}, open.map((f) => el("span.tag.bad", {}, REASON[f.reason])),
      el("button", { onclick: guard(async () => { await api(`${API}/questions/${id}/resolve`, { method: "POST" }); toast("已移出待補充清單"); route(); }) }, "不用補充，標記已處理")),
    el("div.cols", {},
      el("div.stack", {},
        card("原圖", el("img.thumb.big", { src: `${API}/questions/${id}/photo`, alt: "學生上傳的題目" })),
        card("科目", subjectSelect(q.subject, q.subject ? "" : "未分類，請選擇", { onchange: async (e) => {
          if (!e.target.value) return;
          try { await api(`${API}/questions/${id}/subject`, { method: "PUT", body: { subject: e.target.value } }); toast("已更新科目"); } catch (err) { toast(err.message); }
        } })),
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

// 文字、圖片、影片連結三個欄位，單題補充與逐生講法共用。imagePath 是讀既有圖片的路徑
function materialFields(s, imagePath) {
  const body = el("textarea", { value: s?.body || "", rows: 8, placeholder: "可以用 $...$ 寫算式，例如 $\\dfrac{1}{2}x$" });
  const preview = el("div.math");
  const paint = () => { preview.innerHTML = renderText(body.value); };
  body.oninput = paint; paint();
  const video = el("input", { type: "url", value: s?.video_url || "", placeholder: "https://…" });
  let keep = [...(s?.images || [])], added = [];
  const pics = el("div.pics");
  const paintPics = () => pics.replaceChildren(
    ...keep.map((x) => el("figure", {}, el("img", { src: `${API}/${imagePath}/${x}`, alt: "已上傳的圖片" }), el("button.quiet", { type: "button", onclick: () => { keep = keep.filter((y) => y !== x); paintPics(); } }, "移除"))),
    ...added.map((b) => el("figure", {}, el("img", { src: b.url, alt: "新的圖片" }), el("button.quiet", { type: "button", onclick: () => { added = added.filter((y) => y !== b); paintPics(); } }, "移除"))));
  paintPics();
  const file = el("input", { type: "file", accept: "image/*", multiple: true, onchange: async () => {
    for (const f of file.files) try { const blob = await exportJpeg(toCanvas(await loadImage(f))); added.push({ blob, url: URL.createObjectURL(blob) }); } catch (e) { toast(e.message); }
    file.value = ""; paintPics();
  } });
  return {
    nodes: [el("label", {}, "說明", body), preview, el("label", {}, "圖片（最多 8 張）", file), pics, el("label", {}, "影片連結", video)],
    form(extra) {
      const form = new FormData();
      form.set("body", body.value); form.set("video_url", video.value.trim());
      for (const x of keep) form.append("keep", x);
      for (const b of added) form.append("images", b.blob, "photo.jpg");
      for (const [k, v] of Object.entries(extra)) form.set(k, v);
      return form;
    },
  };
}
const savedToast = (push) => toast(!push ? "已儲存" : push.sent ? `已儲存，通知送到 ${push.sent} 個裝置` : `已儲存；通知沒有送出（${push.reason || "推播失敗"}），學生打開 App 會看到徽章`);

function editor(q, s) {
  const material = materialFields(s, "supplement-images");
  const shared = el("input", { type: "checkbox", checked: s?.visibility === "shared" });
  const problem = el("textarea", { value: s?.shared_problem || q.recognized, rows: 4 });
  const sharedBox = el("div.stack", { hidden: !shared.checked },
    el("label", {}, "分享時顯示的題目（請確認沒有姓名、學校等資訊）", problem),
    el("p.muted", {}, "試辦群同學只會看到這段題目和你的補充。原圖、提問者、AI 解答與追問都不會顯示。補充圖片請自己確認沒有個資。"));
  shared.onchange = () => { sharedBox.hidden = !shared.checked; };
  const notify = el("input", { type: "checkbox", checked: true });
  const save = el("button.primary", { onclick: guard(async () => {
    const form = material.form({ visibility: shared.checked ? "shared" : "private", shared_problem: problem.value, notify: notify.checked ? "1" : "0" });
    const { push } = await api(`${API}/questions/${q.id}/supplement`, { method: "POST", form });
    savedToast(push); route();
  }) }, s ? "更新補充" : "送出補充");
  return el("section.card.teacher", {}, el("h2", {}, s ? "編輯補充" : "寫補充"), el("div.stack", {}, material.nodes,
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
  const limit = el("input", { type: "number", min: 0, max: 20, value: s?.daily_limit ?? "", placeholder: "空白＝用全站預設" });
  const d = el("dialog", { onclose: () => d.remove() }, el("form.stack", { onsubmit: async (e) => {
    e.preventDefault();
    try { await onSave({ name: name.value, grade: grade.value, daily_limit: limit.value }); d.close(); } catch (err) { toast(err.message); }
  } }, el("h2", {}, s ? "編輯學生" : "新增學生"), el("label", {}, "名稱（用暱稱就好）", name), el("label", {}, "年級（影響課綱範圍）", grade), el("label", {}, "每日題數上限（最多 20）", limit),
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
    el("tbody", {}, rows.map((s) => el("tr", {}, el("td", {}, el("a", { href: `#/student/${s.id}` }, s.name)), el("td", {}, s.grade || "—"),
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
const monthPicker = (value, go) => el("div", {}, el("input", { type: "month", value, ariaLabel: "月份", onchange: (e) => e.target.value && guard(() => go(e.target.value))() }));
const shareTag = (p) => el(p.share > 1 ? "span.tag.bad" : "span", {}, pct(p.share));

async function usage(month = "") {
  const u = await api(`${API}/usage${month ? `?month=${month}` : ""}`), T = (v) => twd(v, u.usd_twd), f = u.fee;
  const sec = (ms) => (ms ? `${(ms / 1000).toFixed(1)} 秒` : "—");
  const today = new Date().toISOString().slice(0, 10), asked = u.days.reduce((n, d) => n + d.questions, 0);
  const days = Array.from({ length: u.days_in_month }, (_, i) => `${u.month}-${String(i + 1).padStart(2, "0")}`), people = u.students.filter((s) => s.id);
  show("usage", el("div.row", {}, el("h1.grow", {}, "用量與估算成本"), monthPicker(u.month, usage)),
    stats([["本月估算成本", nt(f.cost_twd)], ["完成題數", num(asked)], ["平均每題", f.per_question_twd === null ? "—" : nt(f.per_question_twd), "含抽驗、追問與失敗"],
      ["成本占月費", f.income_twd ? pct(f.cost_twd / f.income_twd) : "—", `${f.active} 位 × NT$${num(f.fee_twd)}`]]),
    card("月費試算", f.per_question_twd === null ? el("p", {}, "這個月還沒有題目，無法估算。") : el("ul.plain", {},
      el("li", {}, `每人月費 NT$${num(f.fee_twd)}，每月問到 ${num(f.breakeven_questions)} 題時，API 成本等於月費。`),
      el("li", {}, `一位學生每天都問滿預設上限、整個月 ${u.days_in_month} 天，API 成本約 ${nt(f.full_month_twd)}${f.fee_twd ? `，占月費 ${pct(f.full_month_twd / f.fee_twd)}` : ""}。`)),
      el("p.muted", {}, "用這個月的平均每題成本推算；收入假設每位使用中的學生都付月費，沒有扣掉金流、稅與 Cloudflare 費用。")),
    card("依學生", table(["學生", "算進額度", "完成題數", "呼叫次數", "成本", "占月費", "月費減成本", "問滿上限的月成本"], u.students.map((s) => [
      s.id ? el("a", { href: `#/student/${s.id}/usage` }, s.name) : s.name, s.used === null ? "—" : num(s.used), num(s.questions), num(s.calls), T(s.usd),
      s.plan ? shareTag(s.plan) : "—", s.plan ? nt(s.plan.margin_twd) : "—", s.plan?.full_month_twd == null ? "—" : nt(s.plan.full_month_twd)]))),
    card("每生每日題數", people.length ? table(["學生", "上限／天", ...days.map((d) => Number(d.slice(8)))], people.map((s) => [s.name, s.limit,
      ...days.map((d) => (s.by_day[d] ? (s.by_day[d] >= s.limit ? el("span.tag.new", {}, s.by_day[d]) : s.by_day[d]) : "·"))])) : el("p.muted", {}, "還沒有學生。"),
      el("p.muted", {}, "算進額度的題數，AI 失敗退回的不算。黃底代表達到目前的每日上限。")),
    card("依用途", table(["用途", "模型", "次數", "失敗", "輸入 token", "輸出 token", "思考 token", "平均首字", "平均完成", "成本"], u.kinds.map((k) => [KIND[k.kind], k.model, num(k.calls), num(k.failed), num(k.input), num(k.output), num(k.think), sec(k.first_ms), sec(k.total_ms), T(k.usd)]))),
    card("依日期", table(["日期", "完成題數", "呼叫次數", "成本"], u.days.map((d) => [d.day, num(d.questions), num(d.calls), T(d.usd)]))),
    card("牌價設定", table(["模型", "生效日", "輸入／百萬 token", "輸出／百萬 token"], Object.entries(u.prices).flatMap(([m, ps]) => ps.map((p) => [m, p.from + (p.from > today ? "（未生效）" : ""), `US$${p.input.toFixed(2)}`, `US$${p.output.toFixed(2)}`]))),
      el("p.muted", {}, `匯率 1 美元＝${u.usd_twd} 台幣，可在設定調整。牌價改在 src/pricing.js。這是估算，實際以 Google 帳單為準；中斷的呼叫可能沒有回報用量。`)));
}

// ---------- 逐生詳情 ----------
const PAGES = [["questions", "題目"], ["lessons", "講法"], ["study", "自習時間"], ["usage", "用量"]];

async function student(id, page = "questions", month = "") {
  const at = location.hash;
  const d = await api(`${API}/students/${id}${month ? `?month=${month}` : ""}`), s = d.student, unread = d.lessons.filter((l) => !l.read_at).length;
  if (location.hash !== at) return; // 等待時已經換頁
  const list = page === "questions" && questionList({ student: id }, "這位學生還沒有問過題目。", true);
  show("students", el("div.row", {}, el("h1.grow", {}, `${s.name}　${s.grade}`), s.revoked_at ? el("span.tag.bad", {}, "已停用") : el("span.tag.good", {}, "使用中"),
    el("span.muted", {}, s.last_seen_at ? `最後使用 ${when(s.last_seen_at)}` : "還沒用過")),
    stats([["今天題數", `${s.used_today}／${d.usage.limit}`, s.pending ? `${s.pending} 題待補充` : "沒有待補充"], [`${d.usage.month} 估算成本`, twd(d.usage.usd, d.usage.usd_twd), `占月費 ${pct(d.usage.plan.share)}`],
      ["今日自習", spent(d.study.today_seconds), "學生端待接"], ["講法", d.lessons.length, unread ? `${unread} 則未讀` : "沒有未讀"]]),
    el("nav.admin-nav", { ariaLabel: "學生資料" }, PAGES.map(([k, label]) => el(k === page ? "a.on" : "a", { href: `#/student/${id}/${k}` }, label))),
    page === "lessons" ? lessonCards(s, d.lessons) : page === "study" ? studyCards(d.study) : page === "usage" ? studentUsage(id, d.usage) : list.node);
  if (list) await list.reload();
}

function lessonCards(s, lessons) {
  return [el("div.row", {}, el("p.muted.grow", {}, `只有 ${s.name} 看得到。針對某一題的說明，請到那一題寫補充。`), el("button.primary", { onclick: () => lessonDialog(s, null) }, "新增講法")),
    !lessons.length && el("p.muted", {}, "還沒有給這位學生的講法。"),
    lessons.map((l) => el("section.card.lesson", {}, el("div.row", {}, el("h2.grow", {}, l.title), el("span.tag", {}, SUBJECTS[l.subject]),
      l.read_at ? el("span.tag.good", {}, `已讀 ${when(l.read_at)}`) : el("span.tag.new", {}, "未讀")),
      l.body && math(l.body), l.images.length > 0 && el("div.pics", {}, l.images.map((x) => el("figure", {}, el("img", { loading: "lazy", alt: "講法圖片", src: `${API}/lesson-images/${x}` })))),
      l.video_url && el("p", {}, el("a", { href: l.video_url, target: "_blank", rel: "noopener noreferrer" }, "影片連結")),
      el("div.row", {}, el("span.muted.grow", {}, `更新於 ${when(l.updated_at)}`), el("button.quiet", { onclick: () => lessonDialog(s, l) }, "編輯"),
        el("button.quiet.danger", { onclick: guard(async () => {
          if (!confirm(`刪除「${l.title}」？學生也會看不到，無法復原。`)) return;
          await api(`${API}/lessons/${l.id}`, { method: "DELETE" }); toast("已刪除"); await student(s.id, "lessons");
        }) }, "刪除"))))];
}

function lessonDialog(s, l) {
  const title = el("input", { value: l?.title || "", maxLength: 80, required: true }), subject = subjectSelect(l?.subject, l ? "" : "請選擇", { required: true, ariaLabel: null });
  const notify = el("input", { type: "checkbox", checked: true }), material = materialFields(l, "lesson-images"), send = el("button.primary.grow", { type: "submit" }, l ? "更新講法" : "送出講法");
  const d = el("dialog.wide-dialog", { onclose: () => d.remove() }, el("form.stack", { onsubmit: async (e) => {
    e.preventDefault(); send.disabled = true;
    try {
      const form = material.form({ title: title.value, subject: subject.value, notify: notify.checked ? "1" : "0" });
      const { push } = await api(l ? `${API}/lessons/${l.id}` : `${API}/students/${s.id}/lessons`, { method: l ? "PUT" : "POST", form });
      d.close(); await student(s.id, "lessons"); savedToast(push);
    } catch (err) { toast(err.message); send.disabled = false; }
  } }, el("h2", {}, l ? "編輯講法" : `給 ${s.name} 的講法`), el("label", {}, "標題", title), el("label", {}, "科目", subject), material.nodes,
    el("label.check", {}, notify, l ? "通知學生，並重新標成未讀" : "通知這位學生"),
    el("div.row", {}, send, el("button", { type: "button", onclick: () => d.close() }, "取消"))));
  document.body.append(d); d.showModal();
}

function studyCards(t) {
  const STATE_TEXT = { running: "進行中", ended: "已結束", interrupted: "中斷" };
  return [el("p.notice", {}, "學生端待接：學生的 App 還沒有計時功能，接上之前這裡不會有新紀錄。"),
    stats([["本次", t.current ? spent(t.current.active_seconds) : "—", t.current ? `${when(t.current.started_at)} 開始` : "目前沒有在計時"], ["今日", spent(t.today_seconds)], ["歷史累計", spent(t.total.seconds), `共 ${num(t.total.sessions)} 次`]]),
    t.days.length > 0 && card("每日", table(["日期", "次數", "自習時間"], t.days.map((d) => [d.day, num(d.sessions), spent(d.seconds)]))),
    t.sessions.length > 0 && card("最近 50 次", table(["開始", "科目", "狀態", "自習時間"], t.sessions.map((x) => [when(x.started_at), SUBJECTS[x.subject] || "沒選", STATE_TEXT[x.state], spent(x.active_seconds)])))];
}

function studentUsage(id, u) {
  const p = u.plan;
  return [el("div.row", {}, el("h2.grow", {}, "每日用量"), monthPicker(u.month, (m) => student(id, "usage", m))),
    stats([["算進額度", `${num(u.used)} 題`, `每天上限 ${u.limit} 題`], ["估算成本", nt(p.cost_twd), `占月費 ${pct(p.share)}`], ["月費減成本", nt(p.margin_twd), `月費 NT$${num(p.fee_twd)}`],
      ["問滿上限的月成本", p.full_month_twd === null ? "—" : nt(p.full_month_twd), "用這位學生的平均每題推算"]]),
    u.days.length ? card("", table(["日期", "算進額度", "完成題數", "呼叫次數", "成本"], u.days.map((d) => [d.day, `${d.used}／${u.limit}`, num(d.questions), num(d.calls), twd(d.usd, u.usd_twd)]))) : el("p.muted", {}, "這個月還沒有用量。")];
}

async function settings() {
  const { settings: s, push_ready, ai_ready } = await api(`${API}/settings`);
  const F = { daily_limit: "每人每日題數上限（預設，最多 20）", followup_limit: "每題追問次數上限", verify_percent: "背景抽驗比例（%，0＝不抽驗）", verify_uncertain: "AI 沒把握時加跑一次驗證（1＝開，0＝關）", retention_days: "照片與紀錄保留天數", usd_twd: "美元匯率（只影響成本顯示）", monthly_fee_twd: "每人月費（台幣，只用來試算，不會收費）" };
  const inputs = Object.fromEntries(Object.keys(F).map((k) => [k, el("input", { type: "number", step: k === "usd_twd" ? "0.01" : "1", value: s[k] })]));
  show("settings", el("h1", {}, "設定"), !ai_ready && el("p.notice.bad", {}, "還沒設定 GEMINI_API_KEY，學生送題會失敗。"), !push_ready && el("p.notice", {}, "還沒設定 VAPID 金鑰，不會送出通知。"),
    el("form.card.stack", { onsubmit: async (e) => {
      e.preventDefault();
      try { await api(`${API}/settings`, { method: "PUT", body: Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value])) }); toast("已儲存"); } catch (err) { toast(err.message); }
    } }, Object.entries(F).map(([k, label]) => el("label", {}, label, inputs[k])), el("button.primary", { type: "submit" }, "儲存")),
    el("p.muted", {}, "縮短保留天數後，超過天數的題目會在當天凌晨清掉，無法復原。"));
}

async function route() {
  const [, page, id, sub] = (location.hash || "#/pending").split("/");
  try {
    if (page === "q" && id) await question(id);
    else if (page === "all") await questions(false);
    else if (page === "student" && id) await student(id, sub);
    else if (page === "students") await students();
    else if (page === "usage") await usage();
    else if (page === "settings") await settings();
    else await questions(true);
  } catch (e) { if (e.code === "admin") login(); else toast(e.message); }
}
addEventListener("hashchange", route);
route();
