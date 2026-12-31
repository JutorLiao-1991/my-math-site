// 老師後台：登入、逐生隔離、講法、科目、自習、用量。跑在真的 wrangler dev 上，全部是假資料
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import { ANSWER, JPEG, MAIN_USAGE, PASSWORD, answerWith, readSse, start } from "./harness.mjs";
import { costUsd, readUsage } from "../../src/pricing.js";
import { taipeiDay } from "../../src/util.js";
import { SUBJECTS } from "../../public/subjects.js";

let S, admin;
before(async () => { S = await start(); S.ai.delay = 5; admin = await login(); await put("settings", { verify_percent: 0 }); });
after(() => S?.stop());

const raw = (b) => b instanceof Uint8Array || b instanceof FormData;
const call = (path, { cookie = "", method = "GET", body } = {}) => fetch(S.base + path, {
  method, redirect: "manual", headers: { Cookie: cookie, ...(body && !raw(body) && { "Content-Type": "application/json" }) }, body: body && !raw(body) ? JSON.stringify(body) : body,
});
const ok = async (p) => { const r = await p, t = await r.text(); assert.ok(r.ok, `${r.status} ${t}`); return JSON.parse(t); };
const login = async (password = PASSWORD) => { const r = await call("/api/admin/login", { method: "POST", body: { password } }); return r.ok ? r.headers.get("Set-Cookie").split(";")[0] : r.status; };
const T = (path, method, body) => call(`/api/admin/${path}`, { cookie: admin, method, body });
const get = (path) => ok(T(path)), put = (path, body) => ok(T(path, "PUT", body));
async function student(name, extra = {}) {
  const { id, link } = await ok(T("students", "POST", { name, grade: "八年級", ...extra }));
  const cookie = (await call(new URL(link).pathname)).headers.get("Set-Cookie").split(";")[0];
  await ok(call("/api/consent", { cookie, method: "POST" }));
  return { id, name, cookie, me: (p, method, body) => call(`/api/${p}`, { cookie, method, body }) };
}
async function ask(s, answer = ANSWER) {
  S.ai.answer = answer; const e = await readSse(await s.me("questions", "POST", JPEG)); S.ai.answer = ANSWER;
  return e[0].data.id;
}
function lessonForm(o = {}) {
  const f = new FormData(), { image, ...rest } = { title: "浮力的想法", subject: "physics", body: "先想 $F = \\dfrac{W}{V}$", ...o };
  for (const [k, v] of Object.entries(rest)) f.set(k, v);
  if (image) f.append("images", new Blob([JPEG]), "a.jpg");
  return f;
}
const give = (s, o) => ok(T(`students/${s.id}/lessons`, "POST", lessonForm(o)));
const near = (a, b, what = "") => assert.ok(Math.abs(a - b) < 1e-9, `${what} ${a} ≠ ${b}`);

test("後台登入：密碼錯、沒登入、偽造 cookie、學生 token 都進不去新功能", async () => {
  const s = await student("登入測試"), { id } = await give(s);
  assert.equal(await login("錯的密碼-wrong-password"), 401);
  const paths = [["GET", "students"], ["GET", `students/${s.id}`], ["POST", `students/${s.id}/lessons`], ["PUT", `lessons/${id}`], ["DELETE", `lessons/${id}`], ["GET", "lesson-images/x"],
    ["PUT", "questions/x/subject"], ["GET", `questions?student=${s.id}`], ["GET", "usage"]];
  for (const cookie of ["", "pa_admin=forged", s.cookie, `${s.cookie}; pa_admin=${s.cookie.split("=")[1]}`]) {
    for (const [method, p] of paths) assert.equal((await call(`/api/admin/${p}`, { cookie, method })).status, 401, `${method} ${p}`);
  }
  assert.equal((await get(`students/${s.id}`)).lessons.length, 1, "沒登入的刪除沒有生效");
});

test("學生資料不可列舉：學生端沒有名單，也不能用 id 或參數換成別人", async () => {
  const a = await student("甲生"), b = await student("乙生"), qa = await ask(a);
  for (const p of ["students", `students/${a.id}`, `students/${a.id}/lessons`]) {
    assert.equal((await b.me(p)).status, 404, p); assert.equal((await call(`/api/${p}`)).status, 401, `沒 token ${p}`);
  }
  assert.deepEqual((await ok(b.me(`questions?student=${a.id}`))).questions, []);
  assert.equal((await b.me(`questions/${qa}`)).status, 404);
  assert.equal((await call(`/s/${a.id}`)).headers.get("Set-Cookie"), null, "學生 id 不能當個人連結");
  const all = JSON.stringify([await get("students"), await get(`students/${a.id}`)]);
  assert.ok(!all.includes("token"), "後台也不回傳 token 或雜湊");
});

test("逐生詳情：只有這位學生的題目，含解法摘要、驗證狀態、詳解比對、學生留言", async () => {
  const a = await student("小安"), b = await student("小波");
  const q1 = await ask(a), q2 = await ask(a), qb = await ask(b);
  await ok(a.me(`questions/${q1}/feedback`, "POST", { state: "ask_teacher", note: "第二步看不懂" }));
  await ok(a.me(`questions/${q1}/feedback`, "POST", { state: "understood" }));
  await ok(b.me(`questions/${qb}/feedback`, "POST", { state: "confused" }));
  await readSse(await a.me(`questions/${q2}/keys`, "POST", JPEG));
  S.sql(`UPDATE questions SET verify_status = 'done', verify_ok = 0 WHERE id = '${q1}'`);

  const list = (await get(`questions?student=${a.id}`)).questions;
  assert.deepEqual(list.map((q) => q.id), [q2, q1]);
  const [r2, r1] = list;
  assert.ok(r1.recognized.includes("某數") && r1.hint.includes("設成") && r1.answer === "$x = 12$");
  assert.deepEqual([r1.verify_status, r1.verify_ok, r1.student_state, r1.student_note], ["done", 0, "understood", "第二步看不懂"]);
  assert.deepEqual([r2.verify_status, r2.key_verdict], ["none", "match"]);
  assert.equal((await T(`questions/${q1}/photo`)).status, 200);

  const by = async (p) => (await get(`questions?student=${a.id}&${p}`)).questions.map((q) => q.id);
  assert.deepEqual(await by("state=ask_teacher"), [q1], "後來按懂了，沒處理的提問仍找得到");
  assert.deepEqual(await by("state=confused"), [], "乙生的留言不會混進來");
  assert.deepEqual(await by("state=any"), [q1], "有留言"); assert.deepEqual(await by("state=none"), [q2], "沒有留言");
  assert.equal((await T("questions?state=nope")).status, 400);

  const d = await get(`students/${a.id}`);
  assert.deepEqual([d.student.name, d.student.questions, d.student.used_today, d.student.pending], ["小安", 2, 2, 1]);
  assert.ok(!JSON.stringify(d).includes("小波") && !JSON.stringify(d).includes(b.id));
  assert.equal((await T("students/does-not-exist")).status, 404);

  assert.equal(r1.supplemented, 0);
  const f = new FormData(); f.set("body", "看圖"); await ok(T(`questions/${q1}/supplement`, "POST", f));
  assert.equal((await get(`questions?student=${a.id}`)).questions[1].supplement_read_at, null);
  await ok(a.me(`questions/${q1}/read`, "POST"));
  assert.ok((await get(`questions?student=${a.id}`)).questions[1].supplement_read_at > 0);
});

test("科目：只收五科；其他科目不解題；沒分類的由老師指定", async () => {
  const s = await student("科目"), ids = {};
  for (const k of Object.keys(SUBJECTS)) ids[k] = await ask(s, answerWith({ subject: k }));
  for (const k of Object.keys(SUBJECTS)) assert.deepEqual((await get(`questions?student=${s.id}&subject=${k}`)).questions.map((q) => q.id), [ids[k]], k);
  for (const bad of ["english", "Math", "other", "數學", "toString"]) {
    assert.equal((await T(`questions?subject=${bad}`)).status, 400, bad);
    assert.equal((await T(`questions/${ids.math}/subject`, "PUT", { subject: bad })).status, 400, bad);
  }
  const closed = await ask(s, answerWith({ subject: "other" }));
  const q = await ok(s.me(`questions/${closed}`));
  assert.deepEqual([q.status, q.closed_subject, q.solution, q.answer], ["unreadable", true, "", ""], "模型不聽話照樣解了，也不給學生");
  assert.equal((await s.me(`questions/${closed}/followup`, "POST", { text: "還是教我" })).status, 409);

  const blank = await ask(s, answerWith({ subject: "history" }));
  assert.equal((await get(`questions/${blank}`)).subject, null); assert.equal((await get(`questions/${blank}`)).status, "done");
  await put(`questions/${blank}/subject`, { subject: "biology" });
  assert.equal((await get(`questions/${blank}`)).subject, "biology");
  assert.equal((await T("questions/none/subject", "PUT", { subject: "math" })).status, 404);
  assert.throws(() => S.sql(`UPDATE questions SET subject = 'english' WHERE id = '${blank}'`), "資料庫也擋");
});

test("講法：文字、圖片、影片給指定學生；未讀變已讀；別人看不到也改不了", async () => {
  const a = await student("收講法"), b = await student("別的學生");
  const ua = createECDH("prime256v1"); ua.generateKeys();
  await ok(a.me("push", "POST", { endpoint: `${S.pushOrigin}/a`, keys: { p256dh: ua.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") } }));
  const made = await give(a, { image: true, video_url: "https://example.com/v", notify: "1" });
  assert.equal(made.push.sent, 1); assert.equal(S.push.got.at(-1).url, "/a");
  const mine = async () => (await get(`students/${a.id}`)).lessons[0];
  const l = await mine();
  assert.deepEqual([l.title, l.subject, l.video_url, l.images.length, l.read_at], ["浮力的想法", "physics", "https://example.com/v", 1, null]);

  assert.equal((await ok(a.me("me"))).unread_lessons, 1); assert.equal((await ok(b.me("me"))).unread_lessons, 0);
  assert.deepEqual((await ok(b.me("lessons"))).lessons, []);
  for (const [p, m] of [[`lessons/${l.id}`], [`lessons/${l.id}/read`, "POST"], [`lesson-images/${l.images[0]}`]]) assert.equal((await b.me(p, m)).status, 404, p);
  assert.equal((await mine()).read_at, null, "別人不能幫忙標已讀");

  const seen = await ok(a.me(`lessons/${l.id}`));
  assert.ok(seen.body.includes("dfrac") && seen.unread); assert.equal((await mine()).read_at, null, "抓資料不算已讀");
  const img = await a.me(`lesson-images/${l.images[0]}`); assert.equal(img.status, 200); assert.ok(!Buffer.from(await img.arrayBuffer()).includes("GPS"));
  await ok(a.me(`lessons/${l.id}/read`, "POST"));
  const read = (await mine()).read_at; assert.ok(read > 0); assert.equal((await ok(a.me("me"))).unread_lessons, 0);
  await ok(a.me(`lessons/${l.id}/read`, "POST")); assert.equal((await mine()).read_at, read, "保留第一次讀的時間");

  // 編輯：不通知就維持已讀；通知就重新變未讀。拿掉的圖真的從 R2 消失
  await ok(T(`lessons/${l.id}`, "PUT", lessonForm({ title: "改標題", keep: l.images[0] })));
  assert.deepEqual([(await mine()).title, (await mine()).read_at, (await mine()).images], ["改標題", read, l.images]);
  await ok(T(`lessons/${l.id}`, "PUT", lessonForm({ notify: "1" })));
  assert.deepEqual([(await mine()).read_at, (await mine()).images], [null, []]);
  S.sql(`INSERT INTO lesson_images (id, lesson_id, r2_key) VALUES ('${l.images[0]}', '${l.id}', 'l/${l.images[0]}.jpg')`);
  assert.equal((await T(`lesson-images/${l.images[0]}`)).status, 404, "檔案已刪除");

  for (const bad of [{ subject: "english" }, { title: " " }, { body: "" }, { video_url: "javascript:alert(1)" }, { video_url: "http://example.com" }]) {
    assert.equal((await T(`students/${a.id}/lessons`, "POST", lessonForm(bad))).status, 400, JSON.stringify(bad));
  }
  assert.equal((await T("students/none/lessons", "POST", lessonForm())).status, 404);
  assert.equal((await T("lessons/none", "PUT", lessonForm())).status, 404);
  assert.equal((await T(`students/${a.id}/lessons`, "POST", { title: "不是表單" })).status, 400);
  await ok(T(`lessons/${l.id}`, "DELETE")); assert.equal((await a.me(`lessons/${l.id}`)).status, 404);
});

test("刪除學生：講法、圖片、自習紀錄一起消失", async () => {
  const a = await student("要刪除"), b = await student("留著"); await give(a, { image: true });
  const [l] = (await get(`students/${a.id}`)).lessons;
  S.sql(`INSERT INTO study_sessions (id, student_id, day, started_at, last_beat_at) VALUES ('del', '${a.id}', '2026-01-01', 1, 1)`);
  await ok(T(`students/${a.id}`, "DELETE"));
  assert.equal(S.sql(`SELECT (SELECT COUNT(*) FROM lessons WHERE id = '${l.id}') + (SELECT COUNT(*) FROM study_sessions WHERE id = 'del') AS n`)[0].n, 0);
  await give(b); const [kept] = (await get(`students/${b.id}`)).lessons;
  S.sql(`INSERT INTO lesson_images (id, lesson_id, r2_key) VALUES ('${l.images[0]}', '${kept.id}', 'l/${l.images[0]}.jpg')`);
  assert.equal((await T(`lesson-images/${l.images[0]}`)).status, 404);
});

test("自習計時（假資料）：本次、今日、歷史逐生計算；斷線的不算進行中；過期清除", async () => {
  const a = await student("自習"), b = await student("自習別人"), now = Date.now(), min = 60e3;
  const add = (id, s, start, beat, end, sec, subject = "math") => S.sql(`INSERT INTO study_sessions (id, student_id, subject, day, started_at, last_beat_at, ended_at, active_seconds)
    VALUES ('${id}', '${s.id}', '${subject}', '${taipeiDay(start)}', ${start}, ${beat}, ${end}, ${sec})`);
  const none = (await get(`students/${a.id}`)).study;
  assert.deepEqual([none.current, none.today_seconds, none.total.sessions], [null, 0, 0]);
  add("s1", a, now - 2 * 86400e3, now - 2 * 86400e3 + 50 * min, now - 2 * 86400e3 + 50 * min, 3000);
  add("s2", a, now - 1000, now, "NULL", 600);
  add("s3", b, now - 1000, now - 1000, "NULL", 9999);
  let t = (await get(`students/${a.id}`)).study;
  assert.deepEqual([t.current.id, t.current.active_seconds, t.today_seconds, t.total.seconds, t.total.sessions], ["s2", 600, 600, 3600, 2]);
  assert.deepEqual(t.days.map((d) => d.seconds), [600, 3000]);
  assert.throws(() => add("s4", a, now, now, "NULL", 0), "同一位學生只能有一段進行中");
  assert.throws(() => add("s5", a, now, now, now, 0, "english"), "科目一樣只收五科");
  S.sql("UPDATE study_sessions SET last_beat_at = last_beat_at - 360000 WHERE id = 's2'");
  t = (await get(`students/${a.id}`)).study;
  assert.equal(t.current, null); assert.equal(t.sessions[0].state, "interrupted");
  S.sql(`UPDATE study_sessions SET started_at = ${now - 181 * 86400e3} WHERE id = 's1'`);
  await S.cron("17 19 * * *");
  assert.deepEqual((await get(`students/${a.id}`)).study.sessions.map((x) => x.id), ["s2"]);
});

test("用量：每生每日題數與成本等於手算；上限 20 題鎖死；月費 NT$500 試算", async () => {
  const a = await student("用量甲"), b = await student("用量乙", { daily_limit: 3 }), day = taipeiDay(), month = day.slice(0, 7);
  await ask(a); await ask(a); await ask(b);
  const one = costUsd("gemini-3.6-flash", readUsage(MAIN_USAGE)), rate = 32; near(one, 0.01065);
  // 放一筆本月另一天的假用量，確認逐日分開
  const other = `${month}-${day.endsWith("-01") ? "02" : "01"}`;
  S.sql(`INSERT INTO daily_usage (student_id, day, used, attempts) VALUES ('${a.id}', '${other}', 5, 5)`);
  S.sql(`INSERT INTO ai_calls (created_at, day, student_id, kind, model, cost_usd, ok) VALUES (1, '${other}', '${a.id}', 'main', 'gemini-3.6-flash', 0.05, 1)`);

  const u = (await get(`students/${a.id}`)).usage, on = (d) => u.days.find((x) => x.day === d);
  assert.deepEqual([on(day).used, on(day).questions, on(other).used, on(other).questions, u.used, u.limit], [2, 2, 5, 1, 7, 20]);
  near(on(day).usd, 2 * one); near(on(other).usd, 0.05); near(u.usd, 2 * one + 0.05);
  const days = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5), 0)).getUTCDate(), per = (u.usd * rate) / 3;
  near(u.plan.cost_twd, u.usd * rate); near(u.plan.share, (u.usd * rate) / 500); near(u.plan.margin_twd, 500 - u.usd * rate);
  near(u.plan.full_month_twd, per * 20 * days); assert.equal(u.plan.breakeven_questions, Math.floor(500 / per));

  const all = await get("usage"), row = (s) => all.students.find((x) => x.id === s.id);
  assert.deepEqual(row(a).by_day, { [day]: 2, [other]: 5 }); assert.deepEqual([row(b).used, row(b).limit], [1, 3]);
  near(row(a).usd, u.usd); near(row(b).plan.full_month_twd, one * rate * 3 * days);
  assert.equal(all.fee.income_twd, all.fee.active * 500);
  near(all.students.reduce((n, s) => n + s.usd, 0), all.kinds.reduce((n, k) => n + k.usd, 0), "逐生加總");
  assert.equal((await get("usage?month=2020-01")).students.every((s) => s.usd === 0 && s.plan.per_question_twd === null), true);
  assert.equal((await get("usage?month=2026-13")).month, month, "不合理的月份退回本月");

  await put("settings", { monthly_fee_twd: 0 }); assert.equal((await get(`students/${a.id}`)).usage.plan.share, null); await put("settings", { monthly_fee_twd: 500 });

  for (const n of [21, 500, -1]) assert.equal((await T("students", "POST", { name: "超過", daily_limit: n })).status, 400, `每生上限 ${n}`);
  assert.equal((await T("settings", "PUT", { daily_limit: 21 })).status, 400);
  S.sql(`UPDATE daily_usage SET used = 19 WHERE student_id = '${a.id}' AND day = '${day}'`);
  const rs = await Promise.all([1, 2, 3].map(() => a.me("questions", "POST", JPEG)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 429, 429], "第 20 題收，第 21 題擋"); await Promise.all(rs.map((r) => r.text()));
  assert.equal((await get(`students/${a.id}`)).student.used_today, 20);

  await ok(T(`students/${b.id}`, "DELETE"));
  const after = await get("usage"); near(after.students.find((s) => s.id === null).usd, one, "刪除學生後成本仍在帳上");
  console.log(`# 甲：${u.used} 題、${(u.usd * rate).toFixed(4)} 元，占月費 ${(u.plan.share * 100).toFixed(3)}%；平均每題 ${per.toFixed(4)} 元，問滿 20 題×${days} 天約 ${u.plan.full_month_twd.toFixed(2)} 元`);
});
