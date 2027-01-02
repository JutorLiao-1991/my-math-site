// 老師後台 API 的瀏覽器版，只給驗收預覽用。資料放在記憶體，重新整理就還原，不會連到任何後端。
// 路徑與回傳欄位照 src/admin.js、src/usage.js、src/lessons.js；試算、上限、欄位檢查直接用 src/ 的正式程式。
import { HttpError, clip, json, randomId, readJson, taipeiDay } from "../../src/util.js";
import { DAILY_CAP, feePlan, PRICES } from "../../src/pricing.js";
import { SETTINGS } from "../../src/store.js";
import { readMaterial, storeImages } from "../../src/material.js";
import { monthOf } from "../../src/usage.js";
import { isSubject, SUBJECTS } from "../../public/subjects.js";
import { makeData } from "./data.js";

export const DEMO_NOW = Date.parse("2026-12-31T20:30:00+08:00"); // 假資料的「今天」固定，數字才對得起來
export const DEMO_PASSWORD = "demo-only-1234"; // 公開的示範密碼，和正式後台無關

const BAD_SUBJECT = `科目只開放${Object.values(SUBJECTS).join("、")}`, STALE_MS = 5 * 60e3;
const MESSAGE = ["confused", "doubt", "ask_teacher"];
const add = (rows, key) => rows.reduce((n, r) => n + (r[key] || 0), 0);
const by = (key, down) => (a, b) => (a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0) * (down ? -1 : 1);
const missing = (text) => { throw new HttpError(404, text); };
const group = (rows, key) => rows.reduce((m, r) => m.set(r[key], [...(m.get(r[key]) || []), r]), new Map());
const sums = (rows) => ({ questions: rows.filter((c) => c.kind === "main" && c.ok).length, calls: rows.length, failed: rows.filter((c) => !c.ok).length, input: add(rows, "input_tokens"), output: add(rows, "output_tokens"), think: add(rows, "think_tokens"), usd: add(rows, "cost_usd") });
const average = (rows, key) => { const v = rows.filter((c) => c.ok && c[key] !== null).map((c) => c[key]); return v.length ? Math.trunc(v.reduce((a, b) => a + b, 0) / v.length) : null; };

export function createApi({ now = DEMO_NOW, loggedIn = false, onLogin = () => {} } = {}) {
  const t = makeData(now), opened = Date.now(), clock = () => now + Date.now() - opened, today = taipeiDay(now);
  const uploads = new Map(), env = { PHOTOS: { put: async (key, bytes) => { uploads.set(key.replace(/^\w\/|\.jpg$/g, ""), URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }))); } } };
  const drop = (table, test) => { t[table] = t[table].filter((r) => !test(r)); };
  const settings = () => { const saved = Object.fromEntries(t.settings.map((r) => [r.key, Number(r.value)])); return Object.fromEntries(Object.entries(SETTINGS).map(([k, [def]]) => [k, saved[k] ?? def])); };
  const openFlags = (id) => t.flags.filter((f) => f.question_id === id && f.resolved_at === null);
  const imagesOf = (table, key, id) => t[table].filter((i) => i[key] === id).sort(by("position")).map((i) => i.id);
  const getQuestion = (id) => t.questions.find((q) => q.id === id) || missing("找不到這一題");
  const getStudent = (id) => t.students.find((s) => s.id === id) || missing("找不到這位學生");
  const usedToday = (id) => t.daily_usage.find((u) => u.student_id === id && u.day === today)?.used || 0;
  const resolve = (id, at) => { for (const f of openFlags(id)) f.resolved_at = at; };
  const pushResult = (notify) => (notify ? { sent: 0, reason: "預覽不會真的通知" } : null);
  const linkOf = () => "https://example.com/s/demo-preview-not-a-real-link";

  // ---------- 題目 ----------
  function listQuestions(params) {
    const before = Number(params.get("before")) || Number.MAX_SAFE_INTEGER, student = params.get("student") || "", pending = params.get("pending") === "1", subject = params.get("subject") || "", state = params.get("state") || "";
    if (subject && !isSubject(subject)) throw new HttpError(400, BAD_SUBJECT);
    if (state && !["any", "none", ...MESSAGE].includes(state)) throw new HttpError(400, "沒有這種學生留言");
    const said = (q, kinds) => kinds.includes(q.student_state) || openFlags(q.id).some((f) => kinds.includes(f.reason));
    const rows = t.questions.filter((q) => q.created_at < before && (!student || q.student_id === student) && (!pending || openFlags(q.id).length) && (!subject || q.subject === subject)
      && (!state || (["any", "none"].includes(state) ? (state === "any") === (q.student_note !== "" || said(q, MESSAGE)) : said(q, [state])))).sort(by("created_at", true)).slice(0, 50);
    return { more: rows.length === 50, questions: rows.map((q) => {
      const st = getStudent(q.student_id), s = t.supplements.find((x) => x.question_id === q.id), key = t.answer_keys.filter((k) => k.question_id === q.id && k.status === "done").sort(by("created_at", true))[0];
      return { id: q.id, created_at: q.created_at, status: q.status, error: q.error, recognized: q.recognized.slice(0, 200), hint: q.hint.slice(0, 200), answer: q.answer.slice(0, 200), subject: q.subject, topic: q.topic, student_state: q.student_state, student_note: q.student_note,
        verify_status: q.verify_status, verify_ok: q.verify_ok, student_id: q.student_id, student_name: st.name, grade: st.grade, reasons: openFlags(q.id).map((f) => f.reason), key_verdict: key?.verdict ?? null, supplemented: s ? 1 : 0, supplement_read_at: s?.read_at ?? null };
    }) };
  }
  const supplementOf = (id) => { const s = t.supplements.find((x) => x.question_id === id); return s ? { ...s, images: imagesOf("supplement_images", "supplement_id", s.id) } : null; };
  function detail(id) {
    const { photo_key: _, verify_json, ...q } = getQuestion(id), mine = (table) => t[table].filter((r) => r.question_id === id), st = getStudent(q.student_id);
    return { ...q, student_name: st.name, grade: st.grade, verify: verify_json ? JSON.parse(verify_json) : null, usd_twd: settings().usd_twd,
      flags: mine("flags").sort(by("created_at")).map(({ reason, created_at, resolved_at }) => ({ reason, created_at, resolved_at })),
      calls: mine("ai_calls").map(({ kind, model, input_tokens, output_tokens, think_tokens, cost_usd, first_ms, total_ms, ok }) => ({ kind, model, input_tokens, output_tokens, think_tokens, cost_usd, first_ms, total_ms, ok })),
      messages: mine("messages").map(({ role, kind, text, mark, created_at }) => ({ role, kind, text, mark: mark ? JSON.parse(mark) : null, created_at })), supplement: supplementOf(id),
      signals: mine("ask_signals").map(({ reason, detail: d }) => ({ reason, detail: d })),
      keys: mine("answer_keys").filter((k) => k.status === "done").sort(by("created_at", true)).map(({ photo_key: __, ...k }) => ({ ...k, steps: JSON.parse(k.steps) })) };
  }
  function deleteQuestion(id) {
    const s = t.supplements.find((x) => x.question_id === id);
    if (s) drop("supplement_images", (i) => i.supplement_id === s.id);
    for (const table of ["messages", "ask_signals", "answer_keys", "flags", "supplements"]) drop(table, (r) => r.question_id === id);
    for (const c of t.ai_calls) if (c.question_id === id) c.question_id = null; // 帳留著，月成本才不會變少
    drop("questions", (q) => q.id === id);
  }
  // 圖片欄位：留下的照順序排，新的接在後面
  async function saveImages(table, key, owner, m, prefix) {
    const added = await storeImages(env, m.files, prefix);
    drop(table, (i) => i[key] === owner);
    [...m.keep, ...added].forEach((id, position) => t[table].push({ id, [key]: owner, r2_key: `${prefix}/${id}.jpg`, position }));
  }
  async function saveSupplement(request, id) {
    getQuestion(id);
    const old = supplementOf(id), m = await readMaterial(request, old?.images), at = clock();
    const visibility = m.form.get("visibility") === "shared" ? "shared" : "private", shared_problem = clip(m.form.get("shared_problem"), 3000);
    if (visibility === "shared" && !shared_problem) throw new HttpError(400, "分享前請確認去識別後的題目文字");
    const sid = old?.id || randomId();
    await saveImages("supplement_images", "supplement_id", sid, m, "s");
    drop("supplements", (s) => s.id === sid);
    t.supplements.push({ id: sid, question_id: id, body: m.body, video_url: m.video, visibility, shared_problem, created_at: old?.created_at ?? at, updated_at: at, read_at: m.notify ? null : old?.read_at ?? null });
    resolve(id, at);
    return { ok: true, id: sid, push: pushResult(m.notify) };
  }

  // ---------- 講法 ----------
  const lessonsOf = (id) => t.lessons.filter((l) => l.student_id === id).sort(by("updated_at", true)).map(({ student_id: _, ...l }) => ({ ...l, images: imagesOf("lesson_images", "lesson_id", l.id) }));
  async function saveLesson(request, studentId, old) {
    const m = await readMaterial(request, old ? imagesOf("lesson_images", "lesson_id", old.id) : []), title = clip(m.form.get("title"), 80), subject = m.form.get("subject"), at = clock();
    if (!title) throw new HttpError(400, "請填標題");
    if (!isSubject(subject)) throw new HttpError(400, BAD_SUBJECT);
    const id = old?.id || randomId();
    await saveImages("lesson_images", "lesson_id", id, m, "l");
    drop("lessons", (l) => l.id === id);
    t.lessons.push({ id, student_id: studentId, subject, title, body: m.body, video_url: m.video, created_at: old?.created_at ?? at, updated_at: at, read_at: m.notify ? null : old?.read_at ?? null });
    return { ok: true, id, push: pushResult(m.notify) };
  }
  const deleteLesson = (id) => { drop("lesson_images", (i) => i.lesson_id === id); drop("lessons", (l) => l.id === id); };

  // ---------- 用量與自習 ----------
  const daysIn = (month) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  function monthUsage(month) {
    const { usd_twd, monthly_fee_twd, daily_limit } = settings(), days_in_month = daysIn(month), shared = { feeTwd: monthly_fee_twd, usdTwd: usd_twd, days: days_in_month };
    const calls = t.ai_calls.filter((c) => c.day.startsWith(month)), used = t.daily_usage.filter((u) => u.day.startsWith(month) && u.used > 0);
    const rows = [...t.students].sort(by("name")).map((s) => {
      const mine = sums(calls.filter((c) => c.student_id === s.id)), asked = used.filter((u) => u.student_id === s.id), limit = s.daily_limit ?? daily_limit;
      return { id: s.id, name: s.name, revoked: Boolean(s.revoked_at), limit, questions: mine.questions, calls: mine.calls, usd: mine.usd, used: add(asked, "used"), by_day: Object.fromEntries(asked.map((u) => [u.day, u.used])), plan: feePlan({ ...shared, usd: mine.usd, questions: mine.questions, dailyLimit: limit }) };
    }).filter((r) => !r.revoked || r.calls || r.used);
    const gone = sums(calls.filter((c) => c.student_id === null));
    if (gone.calls) rows.push({ id: null, name: "（已刪除）", revoked: true, limit: null, questions: gone.questions, calls: gone.calls, usd: gone.usd, used: null, by_day: {}, plan: null });
    rows.sort(by("usd", true));
    const active = rows.filter((r) => !r.revoked).length, total = sums(calls);
    return { month, days_in_month, usd_twd, prices: PRICES, students: rows,
      kinds: [...group(calls, "kind")].map(([kind, list]) => { const { questions: _, ...s } = sums(list); return { kind, model: list[0].model, ...s, first_ms: average(list, "first_ms"), total_ms: average(list, "total_ms") }; }).sort(by("usd", true)),
      days: [...group(calls, "day")].map(([day, list]) => ({ day, ...sums(list) })).sort(by("day", true)),
      fee: { active, income_twd: active * monthly_fee_twd, ...feePlan({ ...shared, usd: total.usd, questions: total.questions, dailyLimit: daily_limit }) } };
  }
  function studentUsage(s, month) {
    const { usd_twd, monthly_fee_twd, daily_limit } = settings(), limit = s.daily_limit ?? daily_limit, mine = (table) => t[table].filter((r) => r.student_id === s.id && r.day.startsWith(month));
    const asked = mine("daily_usage"), spent = group(mine("ai_calls"), "day");
    const days = [...new Set([...asked.map((u) => u.day), ...spent.keys()])].sort().reverse().map((day) => { const c = sums(spent.get(day) || []); return { day, used: asked.find((u) => u.day === day)?.used || 0, questions: c.questions, calls: c.calls, usd: c.usd }; });
    const total = Object.fromEntries(["used", "questions", "calls", "usd"].map((k) => [k, add(days, k)]));
    return { month, usd_twd, limit, ...total, days, plan: feePlan({ feeTwd: monthly_fee_twd, usdTwd: usd_twd, usd: total.usd, questions: total.questions, dailyLimit: limit, days: daysIn(month) }) };
  }
  function studyOf(id) {
    const mine = t.study_sessions.filter((s) => s.student_id === id).sort(by("started_at", true)), total = (list) => ({ sessions: list.length, seconds: add(list, "active_seconds") });
    const sessions = mine.slice(0, 50).map(({ student_id: _, ...s }) => ({ ...s, state: s.ended_at !== null ? "ended" : now - s.last_beat_at <= STALE_MS ? "running" : "interrupted" }));
    const days = [...group(mine, "day")].map(([day, list]) => ({ day, ...total(list) })).sort(by("day", true)).slice(0, 60);
    return { current: sessions.find((s) => s.state === "running") || null, sessions, days, today_seconds: days.find((d) => d.day === today)?.seconds || 0, total: total(mine) };
  }

  // ---------- 學生 ----------
  function studentFields(b) {
    const name = clip(b.name, 40), grade = clip(b.grade, 20), raw = b.daily_limit, daily_limit = raw === null || raw === undefined || raw === "" ? null : Number(raw);
    if (!name) throw new HttpError(400, "請填學生名稱");
    if (daily_limit !== null && !(Number.isInteger(daily_limit) && daily_limit >= 0 && daily_limit <= DAILY_CAP)) throw new HttpError(400, `每日上限要是 0 到 ${DAILY_CAP} 的整數`);
    return { name, grade, daily_limit };
  }
  const base = ({ id, name, grade, daily_limit, consent_at, created_at, last_seen_at, revoked_at }) => ({ id, name, grade, daily_limit, consent_at, created_at, last_seen_at, revoked_at, used_today: usedToday(id), questions: t.questions.filter((q) => q.student_id === id).length });
  function studentDetail(id, params) {
    const s = getStudent(id);
    return { student: { ...base(s), pending: t.questions.filter((q) => q.student_id === id && openFlags(q.id).length).length }, usage: studentUsage(s, params.get("month") ? monthOf(params) : today.slice(0, 7)), study: studyOf(id), lessons: lessonsOf(id) };
  }
  function deleteStudent(id) {
    for (const q of t.questions.filter((x) => x.student_id === id)) deleteQuestion(q.id);
    for (const l of lessonsOf(id)) deleteLesson(l.id);
    for (const c of t.ai_calls) if (c.student_id === id) c.student_id = null;
    for (const table of ["daily_usage", "push_subscriptions", "study_sessions"]) drop(table, (r) => r.student_id === id);
    drop("students", (s) => s.id === id);
  }
  function saveSettings(b) {
    const next = [];
    for (const [k, [, min, max, int]] of Object.entries(SETTINGS)) {
      if (!(k in b)) continue;
      const v = Number(b[k]);
      if (b[k] === "" || !(v >= min && v <= max) || (int && !Number.isInteger(v))) throw new HttpError(400, `${k} 要在 ${min} 到 ${max} 之間`);
      next.push({ key: k, value: String(v) });
    }
    for (const n of next) { drop("settings", (r) => r.key === n.key); t.settings.push(n); }
    return { settings: settings() };
  }

  async function run(method, url, body) {
    const u = new URL(url, "https://demo.invalid"), [a, id, sub] = u.pathname.split("/").slice(3).map(decodeURIComponent), params = u.searchParams;
    const request = { headers: new Headers(), json: async () => JSON.parse(body), formData: async () => body }; // readJson 與 readMaterial 只會用到這三樣
    const route = `${method} ${a}${id ? "/:id" : ""}${sub ? `/${sub}` : ""}`, ok = { ok: true };
    if (route === "POST login") {
      if ((await readJson(request)).password !== DEMO_PASSWORD) throw new HttpError(401, "密碼不對");
      loggedIn = true; onLogin(true); return ok;
    }
    if (!loggedIn) throw new HttpError(401, "請先登入", "admin");
    switch (route) {
      case "POST logout": loggedIn = false; onLogin(false); return ok;
      case "GET questions": return listQuestions(params);
      case "GET questions/:id": return detail(id);
      case "PUT questions/:id/subject": {
        const { subject } = await readJson(request);
        if (!isSubject(subject)) throw new HttpError(400, BAD_SUBJECT);
        getQuestion(id).subject = subject; return ok;
      }
      case "POST questions/:id/supplement": return saveSupplement(request, id);
      case "POST questions/:id/resolve": resolve(id, clock()); return ok;
      case "DELETE questions/:id": deleteQuestion(id); return ok;
      case "GET students": return { students: [...t.students].sort((x, y) => Boolean(x.revoked_at) - Boolean(y.revoked_at) || by("name")(x, y)).map((s) => ({ ...base(s), devices: t.push_subscriptions.filter((p) => p.student_id === s.id).length })) };
      case "POST students": {
        const s = { id: randomId(), ...studentFields(await readJson(request)), consent_at: null, created_at: clock(), last_seen_at: null, revoked_at: null };
        t.students.push(s); return { id: s.id, link: linkOf() };
      }
      case "GET students/:id": return studentDetail(id, params);
      case "PUT students/:id": Object.assign(getStudent(id), studentFields(await readJson(request))); return ok;
      case "POST students/:id/token": getStudent(id).revoked_at = null; return { link: linkOf() };
      case "POST students/:id/revoke": getStudent(id).revoked_at ??= clock(); drop("push_subscriptions", (p) => p.student_id === id); return ok;
      case "DELETE students/:id": deleteStudent(id); return ok;
      case "POST students/:id/lessons": getStudent(id); return saveLesson(request, id, null);
      case "PUT lessons/:id": { const old = t.lessons.find((l) => l.id === id) || missing("找不到這則講法"); return saveLesson(request, old.student_id, old); }
      case "DELETE lessons/:id": deleteLesson(id); return ok;
      case "GET usage": return monthUsage(params.get("month") ? monthOf(params) : today.slice(0, 7));
      case "GET settings": return { settings: settings(), push_ready: true, ai_ready: true };
      case "PUT settings": return saveSettings(await readJson(request));
      default: throw new HttpError(404, "沒有這個功能");
    }
  }

  return {
    data: t,
    async handle(method, url, body) {
      try { return json(await run(method.toUpperCase(), url, body)); }
      catch (e) { if (e instanceof HttpError) return json({ error: e.message, ...(e.code && { code: e.code }) }, e.status); throw e; }
    },
    // <img> 的網址：上傳過的用原圖，其他畫一張占位圖
    image(url) {
      const [kind, id] = url.split("/").slice(3);
      if (uploads.has(id)) return uploads.get(id);
      const q = t.questions.find((x) => x.id === id || `${x.id}-key` === id);
      return kind === "questions" ? placeholder("原圖占位圖", q?.topic || "沒有辨識到內容") : kind === "key-photos" ? placeholder("詳解占位圖", q?.topic || "") : placeholder("老師圖片占位圖", "手繪說明");
    },
  };
}

// 占位圖：看得出是假的，不放任何真的照片
export function placeholder(title, text) {
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320" font-family="system-ui, sans-serif"><rect width="480" height="320" fill="#f3eee1"/><path d="M0 104H480M0 152H480M0 200H480M0 248H480M0 296H480" stroke="#d8cfba" stroke-width="2"/><text x="32" y="60" font-size="30" font-weight="700" fill="#b45309">${title}</text><text x="32" y="142" font-size="32" fill="#333">${text}</text><path d="M250 280H440M250 280L400 180V280" fill="none" stroke="#444" stroke-width="4"/></svg>`)}`;
}
