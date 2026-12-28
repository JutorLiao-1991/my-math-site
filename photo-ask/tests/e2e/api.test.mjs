import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";
import { ANSWER, FAKE_KEY, JPEG, KEY, MAIN_USAGE, answerWith, PASSWORD, VERIFIED, VERIFY_USAGE, readSse, sleep, start } from "./harness.mjs";
import { costUsd, readUsage } from "../../src/pricing.js";

let S, admin;
before(async () => { S = await start(); admin = await login(); await setting({ verify_percent: 100 }); }); // 先全抽，才測得到驗證流程；預設比例另外測
after(() => S.stop());

const call = (path, { cookie = "", method = "GET", body, headers = {} } = {}) => fetch(S.base + path, {
  method, redirect: "manual", headers: { Cookie: cookie, ...(body && !(body instanceof Uint8Array || body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...headers },
  body: body && !(body instanceof Uint8Array || body instanceof FormData) ? JSON.stringify(body) : body,
});
const ok = async (p) => { const r = await p; const t = await r.text(); assert.ok(r.ok, `${r.status} ${t}`); return JSON.parse(t); };
const login = async (password = PASSWORD) => {
  const r = await call("/api/admin/login", { method: "POST", body: { password } });
  return r.ok ? r.headers.get("Set-Cookie").split(";")[0] : r.status;
};
const setting = (body) => ok(call("/api/admin/settings", { cookie: admin, method: "PUT", body }));
async function student(name, extra = {}, consent = true) {
  const { id, link } = await ok(call("/api/admin/students", { cookie: admin, method: "POST", body: { name, grade: "七年級", ...extra } }));
  const r = await call(new URL(link).pathname);
  const cookie = r.headers.get("Set-Cookie").split(";")[0];
  if (consent) await ok(call("/api/consent", { cookie, method: "POST" }));
  return { id, link, cookie, name };
}
const askRaw = (s) => call("/api/questions", { cookie: s.cookie, method: "POST", body: JPEG, headers: { "Content-Type": "image/jpeg" } });
async function ask(s) { const e = await readSse(await askRaw(s)); return { id: e[0].data.id, events: e, last: e.at(-1) }; }
async function until(fn, what) { for (let i = 0; i < 60; i++) { const v = await fn(); if (v) return v; await sleep(100); } assert.fail(`等不到：${what}`); }
const adminQ = (id) => ok(call(`/api/admin/questions/${id}`, { cookie: admin }));
const verified = (id) => until(async () => { const q = await adminQ(id); return q.verify_status === "done" && q; }, "背景驗證");
const pendingIds = async () => (await ok(call("/api/admin/questions?pending=1", { cookie: admin }))).questions.map((q) => q.id);

test("串流：先題目、再破題、再解答，邊產生邊送", async () => {
  const s = await student("串流");
  Object.assign(S.ai, { delay: 120, calls: [] });
  const res = await askRaw(s);
  assert.match(res.headers.get("Content-Type"), /^text\/event-stream/);
  const e = await readSse(res);
  S.ai.delay = 20;
  assert.equal(e[0].event, "start");
  assert.equal(e.at(-1).event, "done");
  const deltas = e.filter((x) => x.event === "delta");
  assert.deepEqual([...new Set(deltas.map((x) => x.data.s))], ["recognized", "hint", "solution", "answer"]);
  const spread = e.at(-1).at - deltas[0].at;
  assert.ok(spread > 700, `第一段文字應該遠早於完成，只差 ${spread | 0}ms`);
  console.log(`# 第一段文字比完成早 ${spread | 0}ms 到達，共 ${deltas.length} 段`);
  assert.ok(!JSON.stringify(e).includes("===") && !JSON.stringify(e).includes(FAKE_KEY));

  const c = S.ai.calls[0];
  assert.equal(c.url, "/v1beta/models/gemini-3.6-flash:streamGenerateContent?alt=sse");
  assert.equal(c.key, FAKE_KEY);
  assert.equal(c.body.generationConfig.maxOutputTokens, 16384);
  assert.ok(c.body.systemInstruction.parts[0].text.includes("七年級"));
  assert.ok(!Buffer.from(c.body.contents[0].parts[0].inlineData.data, "base64").includes("GPS"), "送給 AI 的照片沒有定位");
  const photo = Buffer.from(await (await call(`/api/questions/${e[0].data.id}/photo`, { cookie: s.cookie })).arrayBuffer());
  assert.ok(photo.length && !photo.includes("GPS"), "存進 R2 的照片沒有定位");
});

test("串流：學生中途離開，解答仍然存下來", async () => {
  const s = await student("中途離開");
  S.ai.delay = 80;
  const ctl = new AbortController();
  const res = await fetch(`${S.base}/api/questions`, { method: "POST", body: JPEG, headers: { Cookie: s.cookie }, signal: ctl.signal });
  await res.body.getReader().read(); ctl.abort();
  const q = await until(async () => { const { questions } = await ok(call("/api/questions", { cookie: s.cookie })); return questions[0]?.status === "done" && questions[0]; }, "存檔");
  S.ai.delay = 20;
  assert.ok(q.recognized.includes("某數"));
});

test("背景驗證：一致就不打擾老師", async () => {
  const s = await student("驗證一致"), { id } = await ask(s);
  const q = await verified(id);
  assert.equal(q.verify_ok, 1);
  assert.ok(!(await pendingIds()).includes(id));
  const c = S.ai.calls.at(-1);
  assert.equal(c.url, "/v1beta/models/gemini-3.6-flash:generateContent");
  assert.ok(c.body.contents[0].parts[1].text.includes("x = 12"));
});

test("背景驗證：不一致與超綱進待補充清單，學生看到超綱提醒但看不到驗證細節", async () => {
  const s = await student("驗證不一致");
  S.ai.verify = { ...VERIFIED, answer_match: false, beyond_curriculum: true, beyond_tools: ["三角函數"], note: "給老師的內部備註" };
  const { id } = await ask(s);
  await verified(id);
  S.ai.verify = VERIFIED;
  await until(async () => (await adminQ(id)).flags.length === 2, "兩個標記");
  assert.deepEqual((await adminQ(id)).flags.map((f) => f.reason).sort(), ["beyond", "mismatch"]);
  assert.ok((await pendingIds()).includes(id));
  const mine = await ok(call(`/api/questions/${id}`, { cookie: s.cookie }));
  assert.ok(mine.beyond && mine.reviewing && mine.solution);
  assert.ok(!JSON.stringify(mine).includes("內部備註"));
});

test("背景驗證：失敗由 Cron 補跑，三次都不行就交給老師", async () => {
  const s = await student("驗證失敗");
  S.ai.failVerify = true;
  const { id } = await ask(s);
  await until(async () => (await adminQ(id)).verify_attempts === 1 && (await adminQ(id)).verify_status === "pending", "第一次失敗");
  for (let i = 2; i <= 3; i++) {
    S.sql(`UPDATE questions SET verify_started_at = 1 WHERE id = '${id}'`);
    await S.cron("*/2 * * * *");
    assert.equal((await adminQ(id)).verify_attempts, i);
  }
  S.ai.failVerify = false;
  const q = await adminQ(id);
  assert.equal(q.verify_status, "failed");
  assert.deepEqual(q.flags.map((f) => f.reason), ["verify_failed"]);
});

test("抽驗：預設 10%；沒抽到的題目只呼叫一次 AI，也不留待驗證狀態", async () => {
  S.sql("DELETE FROM settings WHERE key = 'verify_percent'");
  assert.equal((await ok(call("/api/admin/settings", { cookie: admin }))).settings.verify_percent, 10);
  await setting({ verify_percent: 0 });
  const s = await student("沒抽到"); S.ai.calls = [];
  const { id } = await ask(s); await sleep(300); await S.cron("*/2 * * * *");
  const q = await adminQ(id);
  assert.equal(q.verify_status, "none"); assert.deepEqual(q.calls.map((c) => c.kind), ["main"]);
  assert.equal(S.ai.calls.length, 1);
  await setting({ verify_percent: 100 });
});

test("截斷：撞到輸出上限時不把半截答案當完成，退額度並留下原因", async () => {
  const s = await student("截斷"); S.ai.finish = "MAX_TOKENS";
  const { id, last } = await ask(s); S.ai.finish = "STOP";
  assert.equal(last.event, "error");
  const q = await adminQ(id);
  assert.equal(q.status, "error"); assert.match(q.error, /MAX_TOKENS/);
  assert.ok(q.calls[0].cost_usd > 0, "截斷的呼叫照樣計費，要算進成本");
  assert.equal((await ok(call("/api/me", { cookie: s.cookie }))).used, 0);
});

test("中斷：卡在處理中的題目由 Cron 標成失敗並退額度", async () => {
  const s = await student("中斷"), { id } = await ask(s);
  await verified(id);
  S.sql(`UPDATE questions SET status = 'streaming', created_at = ${Date.now() - 200_000} WHERE id = '${id}'`);
  await S.cron("*/2 * * * *"); await S.cron("*/2 * * * *");
  assert.equal((await adminQ(id)).status, "error");
  assert.equal((await ok(call("/api/me", { cookie: s.cookie }))).used, 0);
});

test("token 隔離：別人的題目看不到、改不了、刪不掉", async () => {
  const a = await student("甲"), b = await student("乙");
  const { id } = await ask(a);
  const form = new FormData(); form.set("body", "只給甲"); form.append("images", new Blob([JPEG]), "a.jpg");
  await ok(call(`/api/admin/questions/${id}/supplement`, { cookie: admin, method: "POST", body: form }));
  const img = (await ok(call(`/api/questions/${id}`, { cookie: a.cookie }))).supplement.images[0];
  assert.equal((await call(`/api/supplement-images/${img}`, { cookie: a.cookie })).status, 200);

  const tries = [["GET", ""], ["DELETE", ""], ["GET", "/photo"], ["POST", "/read", {}], ["POST", "/feedback", { state: "confused" }], ["POST", "/followup", { text: "?" }]];
  for (const [method, sub, body] of tries) assert.equal((await call(`/api/questions/${id}${sub}`, { cookie: b.cookie, method, body })).status, 404, `${method} ${sub}`);
  assert.equal((await call(`/api/supplement-images/${img}`, { cookie: b.cookie })).status, 404);
  assert.deepEqual((await ok(call("/api/questions", { cookie: b.cookie }))).questions, []);
  assert.deepEqual((await ok(call("/api/shared", { cookie: b.cookie }))).items, []);
  assert.equal((await adminQ(id)).student_state, null);
  for (const cookie of ["", "pa_token=", "pa_token=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", `pa_token=' OR 1=1 --`]) {
    assert.equal((await call(`/api/questions/${id}`, { cookie })).status, 401);
  }
  assert.equal((await call("/api/admin/questions", { cookie: a.cookie })).status, 401, "學生 token 不能進後台");
});

test("token：資料庫只存雜湊；換新與停用立即生效", async () => {
  const s = await student("換連結"), token = s.cookie.split("=")[1];
  assert.equal(S.sql(`SELECT COUNT(*) AS n FROM students WHERE token_hash = '${token}'`)[0].n, 0);
  const { link } = await ok(call(`/api/admin/students/${s.id}/token`, { cookie: admin, method: "POST" }));
  assert.equal((await call("/api/me", { cookie: s.cookie })).status, 401, "舊連結失效");
  const fresh = (await call(new URL(link).pathname)).headers.get("Set-Cookie").split(";")[0];
  await ok(call("/api/me", { cookie: fresh }));
  await ok(call(`/api/admin/students/${s.id}/revoke`, { cookie: admin, method: "POST" }));
  assert.equal((await call("/api/me", { cookie: fresh })).status, 401);
  const dead = await call(new URL(link).pathname);
  assert.equal(dead.status, 302); assert.equal(dead.headers.get("Set-Cookie"), null);
});

test("個人連結：HttpOnly cookie、安全標頭、manifest 只對本人帶連結", async () => {
  const s = await student("連結");
  const r = await call(new URL(s.link).pathname), token = s.cookie.split("=")[1];
  for (const x of ["HttpOnly", "Secure", "SameSite=Lax"]) assert.ok(r.headers.get("Set-Cookie").includes(x));
  assert.match(r.headers.get("Content-Security-Policy"), /default-src 'self'/);
  assert.equal(r.headers.get("Referrer-Policy"), "no-referrer");
  assert.ok((await r.text()).includes('id="app"'));
  assert.equal((await ok(call("/manifest.webmanifest", { cookie: s.cookie }))).start_url, `/s/${token}`);
  assert.equal((await ok(call("/manifest.webmanifest"))).start_url, "/");
});

test("額度：同時送五題只收兩題；AI 失敗退回；刪題不會退回", async () => {
  const s = await student("額度", { daily_limit: 2 });
  const rs = await Promise.all(Array.from({ length: 5 }, () => askRaw(s)));
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 200, 429, 429, 429]);
  const first = (await Promise.all(rs.filter((r) => r.ok).map(readSse)))[0][0].data.id;
  await Promise.all(rs.filter((r) => !r.ok).map((r) => r.text()));
  await ok(call(`/api/questions/${first}`, { cookie: s.cookie, method: "DELETE" }));
  assert.equal((await askRaw(s)).status, 429);

  const t = await student("失敗退回", { daily_limit: 1 });
  S.ai.fail = 2; // 第一次加上自動重試都失敗
  const bad = await ask(t);
  assert.equal(bad.last.event, "error");
  assert.ok(!JSON.stringify(bad.last).includes("overloaded"), "不把上游錯誤細節給學生");
  S.ai.fail = 1; // 只失敗一次會自動重試成功
  assert.equal((await ask(t)).last.event, "done");
  assert.equal((await ok(call("/api/me", { cookie: t.cookie }))).used, 1);
});

test("上傳檢查：沒同意說明、不是 JPEG、跨站來源都擋下", async () => {
  const s = await student("沒同意", {}, false);
  assert.equal((await askRaw(s)).status, 403);
  await ok(call("/api/consent", { cookie: s.cookie, method: "POST" }));
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47]);
  assert.equal((await call("/api/questions", { cookie: s.cookie, method: "POST", body: png })).status, 415);
  assert.equal((await call("/api/consent", { cookie: s.cookie, method: "POST", headers: { Origin: "https://evil.test" } })).status, 403);
  assert.equal((await ok(call("/api/me", { cookie: s.cookie }))).used, 0);
});

test("看不清楚：請學生重拍，不送驗證", async () => {
  const s = await student("模糊");
  S.ai.answer = '===題目===\n（看不清楚）\n===破題===\n===解答===\n===答案===\n===資料===\n{"readable": false}';
  const { id, last } = await ask(s);
  S.ai.answer = ANSWER;
  assert.equal(last.data.status, "unreadable");
  assert.equal((await adminQ(id)).verify_status, "none");
});

test("學生回報與追問：還是不懂進清單，懂了移出，追問有上限並帶上下文", async () => {
  const s = await student("追問"), { id } = await ask(s);
  await verified(id);
  const say = (state, note) => ok(call(`/api/questions/${id}/feedback`, { cookie: s.cookie, method: "POST", body: { state, note } }));
  await say("confused"); assert.ok((await pendingIds()).includes(id));
  await say("understood"); assert.ok(!(await pendingIds()).includes(id));
  await say("ask_teacher", "第二步看不懂"); await say("understood");
  assert.ok((await pendingIds()).includes(id), "主動問鳩特的不會被收掉");
  assert.equal((await adminQ(id)).student_note, "第二步看不懂");

  await ok(call("/api/admin/settings", { cookie: admin, method: "PUT", body: { followup_limit: 2 } }));
  S.ai.answer = "因為等量公理。";
  const follow = (text) => call(`/api/questions/${id}/followup`, { cookie: s.cookie, method: "POST", body: { text } });
  for (const t of ["為什麼減 5？", "那乘呢？"]) assert.equal((await readSse(await follow(t))).at(-1).event, "done");
  const { contents } = S.ai.calls.at(-1).body;
  assert.deepEqual(contents.map((c) => c.role), ["user", "model", "user", "model", "user"]);
  assert.equal(contents.at(-1).parts[0].text, "那乘呢？");
  assert.equal((await follow("再問")).status, 429);
  S.ai.answer = ANSWER;
  await ok(call("/api/admin/settings", { cookie: admin, method: "PUT", body: { followup_limit: 5 } }));
  assert.equal((await ok(call(`/api/questions/${id}`, { cookie: s.cookie }))).messages.length, 4);
});

// ---------- 請學生翻拍詳解 ----------
const mine = (s, id) => ok(call(`/api/questions/${id}`, { cookie: s.cookie }));
const sendKey = (s, id) => call(`/api/questions/${id}/keys`, { cookie: s.cookie, method: "POST", body: JPEG, headers: { "Content-Type": "image/jpeg" } });
const say = (s, id, state) => ok(call(`/api/questions/${id}/feedback`, { cookie: s.cookie, method: "POST", body: { state } }));
const stuck = (s, id, body) => call(`/api/questions/${id}/stuck`, { cookie: s.cookie, method: "POST", body });
async function askWith(s, meta) { S.ai.answer = answerWith(meta); const r = await ask(s); S.ai.answer = ANSWER; return r.id; }

test("觸發分級：硬＝暫定並主動問、軟＝可選按鈕、有把握＝不打擾；沒把握才加跑驗證", async () => {
  await setting({ verify_percent: 0 });
  const s = await student("分級");
  const none = await askWith(s, {});
  assert.deepEqual((await mine(s, none)).ask, { level: "none", reasons: [], provisional: false });
  assert.equal((await adminQ(none)).verify_status, "none");

  const t = await student("分級軟");
  const soft = await askWith(t, { types: ["figure"] });
  assert.deepEqual((await mine(t, soft)).ask, { level: "soft", reasons: [{ reason: "figure", detail: "" }], provisional: false });
  assert.equal((await adminQ(soft)).verify_status, "none", "只是題型風險，不加跑");

  const u = await student("分級沒把握"), unsure = await askWith(u, { confidence: "low" });
  assert.equal((await verified(unsure)).verify_ok, 1);
  assert.equal((await mine(u, unsure)).ask.level, "soft", "驗證沒有衝突，維持軟觸發");

  const h = await student("分級硬"), hard = await askWith(h, { unclear: ["分母像 4 也像 9"], confidence: "low" });
  const q = await mine(h, hard);
  assert.ok(q.ask.provisional); assert.deepEqual(q.ask.reasons, [{ reason: "unclear", detail: "分母像 4 也像 9" }]);
  assert.equal((await adminQ(hard)).verify_status, "none", "已經是暫定，不必再驗");

  await setting({ verify_uncertain: 0 });
  const off = await askWith(await student("關閉加驗"), { confidence: "low" });
  assert.equal((await adminQ(off)).verify_status, "none");
  await setting({ verify_uncertain: 1, verify_percent: 100 });
});

test("觸發：驗證不一致時，原本有把握的答案改成暫定", async () => {
  const s = await student("改暫定"); S.ai.verify = { ...VERIFIED, answer_match: false };
  const { id } = await ask(s); await verified(id); S.ai.verify = VERIFIED;
  const q = await until(async () => { const v = await mine(s, id); return v.ask.provisional && v; }, "改成暫定");
  assert.deepEqual(q.ask.reasons.map((r) => r.reason), ["mismatch"]);
});

test("學生訊號：還是不懂、答案好像不對、追問質疑、重複問，都會請他翻拍詳解", async () => {
  const s = await student("訊號"), { id } = await ask(s);
  assert.equal((await mine(s, id)).ask.level, "none");
  assert.equal((await say(s, id, "confused")).ask.level, "student");
  assert.equal((await say(s, id, "understood")).ask.level, "none", "懂了就不再問");
  const r = (await say(s, id, "doubt")).ask;
  assert.deepEqual([r.level, r.provisional, r.reasons[0].reason], ["student", false, "doubt"]);
  assert.ok((await pendingIds()).includes(id));

  const again = await mine(s, (await ask(s)).id);
  assert.deepEqual(again.ask.reasons.map((x) => x.reason), ["repeat"]);

  const t = await student("質疑"), a = (await ask(t)).id;
  const follow = async (text, reply) => { S.ai.answer = reply; const e = await readSse(await call(`/api/questions/${a}/followup`, { cookie: t.cookie, method: "POST", body: { text } })); S.ai.answer = ANSWER; return e; };
  const plain = await follow("為什麼要減 5？", '因為等量公理。\n===資料===\n{"doubt": false}');
  assert.equal(plain.at(-1).data.ask.level, "none");
  assert.ok(!JSON.stringify((await mine(t, a)).messages).includes("doubt"), "結構化訊號不會顯示給學生");
  assert.equal((await follow("我覺得應該是 13 耶", '我們再看一次。\n===資料===\n{"doubt": true}')).at(-1).data.ask.reasons[0].reason, "challenged", "模型回報的訊號");
});

test("詳解一致：確認答案、解除暫定；都懂了就結案", async () => {
  const s = await student("詳解一致"), id = await askWith(s, { unclear: ["有陰影"] });
  assert.equal((await stuck(s, id, { choice: "formula" })).status, 409, "還沒拍詳解");
  const before = (await mine(s, id)).ask; assert.ok(before.provisional);
  const e = await readSse(await sendKey(s, id));
  assert.deepEqual(e.map((x) => x.event), ["start", "verdict", "done"]); assert.equal(e[1].data.verdict, "match");
  const q = await mine(s, id);
  assert.deepEqual(q.ask, { level: "none", reasons: [], provisional: false });
  assert.equal(q.keys[0].verdict, "match"); assert.equal(q.keys[0].steps.length, 2);
  assert.ok(!(await adminQ(id)).flags.some((f) => f.reason === "key_mismatch"));
  const n = S.ai.calls.length;
  assert.deepEqual(await ok(stuck(s, id, { choice: "got_it" })), { closed: true, answer: "$12$" });
  assert.equal(S.ai.calls.length, n, "結案不必再問 AI");
  const done = await mine(s, id); assert.ok(done.keys[0].closed); assert.equal(done.student_state, "understood");
});

test("詳解不一致：認錯、依詳解更正、交給鳩特複核；之後追問以詳解為準", async () => {
  const s = await student("詳解不一致"), { id } = await ask(s); await verified(id);
  // 模型說等值，但數字明明不同：以程式判斷為準
  S.ai.key = { ...KEY, key_answer: "$13$", equal: true, difference: "第二步移項", key_problem: "內部：詳解可能印錯" };
  const e = await readSse(await sendKey(s, id)); S.ai.key = KEY;
  assert.equal(e.find((x) => x.event === "verdict").data.verdict, "mismatch");
  assert.equal(e.filter((x) => x.event === "delta").map((x) => x.data.t).join(""), S.ai.fix);
  const q = await mine(s, id);
  assert.equal(q.keys[0].explanation, S.ai.fix); assert.equal(q.keys[0].key_answer, "$13$");
  assert.ok(!JSON.stringify(q).includes("詳解可能印錯"), "給老師的備註不給學生");
  const a = await adminQ(id);
  assert.ok(a.flags.some((f) => f.reason === "key_mismatch" && !f.resolved_at)); assert.ok((await pendingIds()).includes(id));
  assert.match(a.keys[0].teacher_note, /第二步移項[\s\S]*詳解可能印錯/);
  assert.deepEqual(a.calls.map((c) => c.kind), ["main", "verify", "key_check", "key_fix"]);
  await readSse(await call(`/api/questions/${id}/followup`, { cookie: s.cookie, method: "POST", body: { text: "那第一步呢" } }));
  assert.match(S.ai.calls.at(-1).body.contents[1].parts[0].text, /以詳解為準。詳解答案：\$13\$/);
  await ok(stuck(s, id, { choice: "got_it" }));
  assert.ok((await pendingIds()).includes(id), "學生說懂了，鳩特還是要複核");
});

test("詳解不一致但更正講解失敗：對錯與複核標記仍然保留", async () => {
  const s = await student("更正失敗"), { id } = await ask(s);
  S.ai.key = { ...KEY, key_answer: "13" }; S.ai.failFix = true;
  const e = await readSse(await sendKey(s, id)); S.ai.key = KEY; S.ai.failFix = false;
  assert.equal(e.at(-1).event, "done");
  const k = (await mine(s, id)).keys[0]; assert.equal(k.verdict, "mismatch"); assert.equal(k.explanation, "");
  assert.ok((await adminQ(id)).flags.some((f) => f.reason === "key_mismatch"));
});

test("追問詳解：只講卡點，帶上詳解照片、步驟與圈選範圍", async () => {
  const s = await student("卡點"), { id } = await ask(s); await readSse(await sendKey(s, id));
  const e = await readSse(await stuck(s, id, { choice: "skipped", step: 1, text: "怎麼變成 12", mark: { x: 0.1, y: 0.2, w: 0.5, h: 0.3 } }));
  assert.equal(e.at(-1).event, "done");
  const { body } = S.ai.calls.at(-1), last = body.contents.at(-1);
  assert.match(body.systemInstruction.parts[0].text, /不要整題從頭重講/);
  assert.ok(last.parts[0].inlineData, "附上詳解照片");
  assert.match(last.parts[1].text, /中間跳步看不懂\n詳解第 2 步：[\s\S]*怎麼變成 12\n[\s\S]*\[200, 100, 500, 600\]/);
  for (const choice of ["first_step", "formula", "different"]) assert.equal((await readSse(await stuck(s, id, { choice }))).at(-1).event, "done", choice);
  assert.equal((await stuck(s, id, { choice: "other" })).status, 400, "什麼都沒寫");
  assert.equal((await stuck(s, id, { choice: "亂寫" })).status, 400);
  assert.equal((await stuck(s, id, { choice: "other", mark: { x: 2, y: 0, w: 1, h: 1 } })).status, 400);
  assert.equal((await readSse(await stuck(s, id, { choice: "other", text: "這裡為什麼變號" }))).at(-1).event, "done", "自由輸入");
  assert.equal((await stuck(s, id, { choice: "formula" })).status, 429, "有次數上限");
  const m = (await mine(s, id)).messages; assert.equal(m.length, 10); assert.ok(m.every((x) => x.kind === "stuck")); assert.deepEqual(m[0].mark, { x: 0.1, y: 0.2, w: 0.5, h: 0.3 });
  assert.equal((await readSse(await call(`/api/questions/${id}/followup`, { cookie: s.cookie, method: "POST", body: { text: "再問原題" } }))).at(-1).event, "done", "不佔原本追問的次數");
});

test("詳解照片：看不清楚或拍錯題不留檔；只有本人與老師看得到；隨題目一起刪除", async () => {
  const s = await student("詳解隱私"), other = await student("別人"), { id } = await ask(s);
  for (const bad of [{ readable: false }, { same_question: false }]) {
    S.ai.key = { ...KEY, ...bad }; const e = await readSse(await sendKey(s, id)); S.ai.key = KEY;
    assert.ok(e.at(-1).event === "error" && e.at(-1).data.retake);
  }
  S.ai.failKey = true; assert.equal((await readSse(await sendKey(s, id))).at(-1).event, "error"); S.ai.failKey = false;
  assert.equal(S.sql(`SELECT COUNT(*) AS n FROM answer_keys WHERE question_id = '${id}'`)[0].n, 0);
  await readSse(await sendKey(s, id));
  const k = (await mine(s, id)).keys[0].id, get = (path, cookie) => call(path, { cookie });
  const own = await get(`/api/key-photos/${k}`, s.cookie); assert.equal(own.status, 200);
  assert.ok(!Buffer.from(await own.arrayBuffer()).includes("GPS"), "詳解照片也去掉定位");
  assert.equal((await get(`/api/key-photos/${k}`, other.cookie)).status, 404);
  assert.equal((await sendKey(other, id)).status, 404); assert.equal((await stuck(other, id, { choice: "formula" })).status, 404);
  assert.equal((await get(`/api/admin/key-photos/${k}`, admin)).status, 200); assert.equal((await get(`/api/admin/key-photos/${k}`, s.cookie)).status, 401);
  for (let i = 0; i < 2; i++) await readSse(await sendKey(s, id));
  assert.equal((await sendKey(s, id)).status, 429, "每題最多三次");
  // 保存期限跟題目一樣：到期時照片真的從儲存空間消失（放回資料列後仍讀不到檔案）
  S.sql(`UPDATE questions SET created_at = ${Date.now() - 181 * 86400e3} WHERE id = '${id}'`);
  await S.cron("17 19 * * *");
  assert.equal(S.sql(`SELECT COUNT(*) AS n FROM answer_keys WHERE question_id = '${id}'`)[0].n, 0);
  const b = (await ask(s)).id;
  S.sql(`INSERT INTO answer_keys (id, question_id, photo_key, created_at, status) VALUES ('${k}', '${b}', 'k/${k}.jpg', 1, 'done')`);
  assert.equal((await get(`/api/key-photos/${k}`, s.cookie)).status, 404);
});

test("成本：帳本、單題與月報都等於手算結果", async () => {
  const s = await student("成本"), { id } = await ask(s);
  await verified(id);
  const calls = (await adminQ(id)).calls;
  assert.deepEqual(calls.map((c) => c.kind), ["main", "verify"]);
  // 主答：1500 進、500 出、620 思考 → (1500×1.50 + 1120×7.50) ÷ 100 萬
  assert.ok(Math.abs(calls[0].cost_usd - 0.01065) < 1e-12, String(calls[0].cost_usd));
  assert.ok(Math.abs(calls[1].cost_usd - costUsd("gemini-3.6-flash", readUsage(VERIFY_USAGE))) < 1e-12);
  const u = await ok(call("/api/admin/usage", { cookie: admin }));
  const row = u.students.find((x) => x.name === "成本");
  assert.equal(row.questions, 1); assert.equal(row.calls, 2);
  assert.ok(Math.abs(row.usd - calls[0].cost_usd - calls[1].cost_usd) < 1e-12);
  const main = u.kinds.find((k) => k.kind === "main");
  // 失敗的呼叫沒有用量，只有前面「截斷」那一次例外：沒答完但照樣計費
  assert.equal(main.input, MAIN_USAGE.promptTokenCount * (main.calls - main.failed + 1));
  const sum = (rows) => rows.reduce((n, r) => n + r.usd, 0);
  assert.ok(Math.abs(sum(u.kinds) - sum(u.students)) < 1e-9 && Math.abs(sum(u.kinds) - sum(u.days)) < 1e-9);
  await ok(call(`/api/questions/${id}`, { cookie: s.cookie, method: "DELETE" }));
  const after = await ok(call("/api/admin/usage", { cookie: admin }));
  assert.ok(Math.abs(sum(after.kinds) - sum(u.kinds)) < 1e-12, "刪題後月成本不變");
  console.log(`# 主答 US$${calls[0].cost_usd}，驗證 US$${calls[1].cost_usd}`);
});

test("補充與推播：加密通知送到本人，未讀徽章，分享只露出去識別內容", async () => {
  const s = await student("王小明"), other = await student("同學"), { id } = await ask(s);
  await verified(id);
  const ua = createECDH("prime256v1"); ua.generateKeys(); const auth = randomBytes(16);
  const endpoint = `${S.pushOrigin}/push/1`;
  await ok(call("/api/push", { cookie: s.cookie, method: "POST", body: { endpoint, keys: { p256dh: ua.getPublicKey("base64url"), auth: auth.toString("base64url") } } }));
  assert.equal((await call("/api/push", { cookie: s.cookie, method: "POST", body: { endpoint: "https://evil.test/", keys: { p256dh: ua.getPublicKey("base64url"), auth: auth.toString("base64url") } } })).status, 400);

  const save = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return call(`/api/admin/questions/${id}/supplement`, { cookie: admin, method: "POST", body: f }); };
  assert.equal((await save({ body: "x", video_url: "javascript:alert(1)" })).status, 400);
  const r = await ok(save({ body: "想成 $\\dfrac{3}{4}$ 份", video_url: "https://example.com/v", visibility: "shared", shared_problem: "某數的四分之三…", notify: "1" }));
  assert.equal(r.push.sent, 1);
  const msg = S.push.got.at(-1);
  assert.match(msg.headers.authorization, new RegExp(`^vapid t=.+, k=${S.vapidPublic}$`));
  // 用瀏覽器端的私鑰解密，確認內容與深連結
  const salt = msg.body.subarray(0, 16), asPub = msg.body.subarray(21, 86), sealed = msg.body.subarray(86);
  const ikm = hkdfSync("sha256", ua.computeSecret(asPub), auth, Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPub]), 32);
  const key = Buffer.from(hkdfSync("sha256", Buffer.from(ikm), salt, "Content-Encoding: aes128gcm\0", 16)), iv = Buffer.from(hkdfSync("sha256", Buffer.from(ikm), salt, "Content-Encoding: nonce\0", 12));
  const d = createDecipheriv("aes-128-gcm", key, iv); d.setAuthTag(sealed.subarray(-16));
  const plain = Buffer.concat([d.update(sealed.subarray(0, -16)), d.final()]).subarray(0, -1).toString();
  assert.deepEqual(JSON.parse(plain), { title: "鳩特補充了你的問題", body: "點開看老師的補充說明", url: `/#/q/${id}` });

  assert.equal((await ok(call("/api/me", { cookie: s.cookie }))).unread, 1);
  await ok(call(`/api/questions/${id}/read`, { cookie: s.cookie, method: "POST" }));
  assert.equal((await ok(call("/api/me", { cookie: s.cookie }))).unread, 0);

  const { items } = await ok(call("/api/shared", { cookie: other.cookie }));
  const shared = await ok(call(`/api/shared/${items[0].id}`, { cookie: other.cookie }));
  assert.deepEqual(Object.keys(shared).sort(), ["body", "id", "images", "shared_problem", "updated_at", "video_url"]);
  for (const secret of [id, s.id, "王小明"]) assert.ok(!JSON.stringify([items, shared]).includes(secret));
  await ok(save({ body: "改成只給本人", visibility: "private" }));
  assert.equal((await call(`/api/shared/${items[0].id}`, { cookie: other.cookie })).status, 404);

  S.push.status = 410;
  await ok(save({ body: "再改", notify: "1" })); S.push.status = 201;
  assert.equal(S.sql(`SELECT COUNT(*) AS n FROM push_subscriptions WHERE student_id = '${s.id}'`)[0].n, 0, "失效的訂閱會清掉");
});

test("保留期限：過期題目連同照片自動刪除，沒過期的留著", async () => {
  const s = await student("保留"), old = (await ask(s)).id, fresh = (await ask(s)).id;
  await verified(old); await verified(fresh);
  S.sql(`UPDATE questions SET created_at = ${Date.now() - 181 * 86400e3} WHERE id = '${old}'`);
  await S.cron("17 19 * * *");
  assert.equal((await call(`/api/admin/questions/${old}`, { cookie: admin })).status, 404);
  assert.equal((await call(`/api/admin/questions/${fresh}/photo`, { cookie: admin })).status, 200);
});

test("後台密碼：沒登入全部擋下、登出失效、猜太多次鎖住", async () => {
  const paths = [["GET", "questions"], ["GET", "questions/x"], ["GET", "questions/x/photo"], ["DELETE", "questions/x"], ["POST", "questions/x/supplement"], ["GET", "students"], ["POST", "students"], ["POST", "students/x/token"], ["DELETE", "students/x"], ["GET", "usage"], ["GET", "settings"], ["PUT", "settings"], ["GET", "supplement-images/x"], ["GET", "nope"]];
  for (const cookie of ["", "pa_admin=forged", `pa_admin=${PASSWORD.replace(/[^\x20-\x7e]/g, "")}`]) {
    for (const [method, p] of paths) assert.equal((await call(`/api/admin/${p}`, { cookie, method })).status, 401, `${method} ${p}`);
  }
  const r = await call("/api/admin/login", { method: "POST", body: { password: PASSWORD } });
  for (const x of ["HttpOnly", "Secure", "SameSite=Strict", "Path=/api/admin"]) assert.ok(r.headers.get("Set-Cookie").includes(x));
  const second = r.headers.get("Set-Cookie").split(";")[0];
  await ok(call("/api/admin/logout", { cookie: second, method: "POST" }));
  assert.equal((await call("/api/admin/settings", { cookie: second })).status, 401);
  await ok(call("/api/admin/settings", { cookie: admin }));

  const tries = []; for (let i = 0; i < 11; i++) tries.push(await login(`wrong-${i}`));
  assert.deepEqual(tries, [...Array(10).fill(401), 429]);
  assert.equal(await login(), 429, "鎖住期間連正確密碼也擋");
  assert.equal(S.sql("SELECT COUNT(*) AS n FROM admin_sessions WHERE id_hash LIKE '%密碼%'")[0].n, 0);
});
