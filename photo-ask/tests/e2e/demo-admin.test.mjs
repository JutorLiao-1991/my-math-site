// 驗收預覽的假 API 和真的後台算出來要一樣：把同一份假資料灌進 wrangler dev 的本機 D1，逐支比對回傳
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { PASSWORD, start } from "./harness.mjs";
import { createApi } from "../../demo/admin/api.js";
import { taipeiDay } from "../../src/util.js";

let S, cookie, demo;
const now = Date.now(), month = taipeiDay(now).slice(0, 7), last = taipeiDay(Date.parse(`${month}-01T00:00:00+08:00`) - 1).slice(0, 7);
const lit = (v) => (v === null || v === undefined ? "NULL" : typeof v === "number" ? String(v) : `'${String(v).replaceAll("'", "''")}'`);
before(async () => {
  S = await start(); demo = createApi({ now, loggedIn: true });
  let batch = "";
  for (const [table, rows] of Object.entries(demo.data)) for (const r of rows) {
    const line = `INSERT INTO ${table} (${Object.keys(r).join(", ")}) VALUES (${Object.values(r).map(lit).join(", ")});\n`;
    if (Buffer.byteLength(batch + line) > 90_000) { S.sql(batch); batch = ""; } // 命令列參數有長度上限
    batch += line;
  }
  S.sql(batch);
  cookie = (await fetch(`${S.base}/api/admin/login`, { method: "POST", body: JSON.stringify({ password: PASSWORD }) })).headers.get("Set-Cookie").split(";")[0];
});
after(() => S?.stop());

const round = (v) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === "number" && !Number.isInteger(x) ? Number(x.toFixed(9)) : x))); // 加總順序不同，尾數會差一點
async function both(method, path, make) {
  const url = `/api/admin/${path}`, body = make?.(), b = () => (body instanceof FormData ? make() : body && JSON.stringify(body));
  const real = await fetch(S.base + url, { method, headers: { Cookie: cookie }, body: b() }), fake = await demo.handle(method, url, b());
  assert.equal(fake.status, real.status, `${method} ${path}`);
  return [round(await fake.json()), round(await real.json())];
}
const same = async (path) => { const [fake, real] = await both("GET", path); assert.deepEqual(fake, real, path); return real; };
async function pages() {
  for (const m of [month, last]) await same(`usage?month=${m}`);
  const { students } = await same("students");
  for (const s of students) for (const m of [month, last]) await same(`students/${s.id}?month=${m}`);
}

test("學生、逐生頁、用量、月費試算、自習：和真的後台完全一樣", async () => { await pages(); assert.equal((await same("students")).students.length, 5); });

test("題目清單的每一種篩選、分頁、單題內容：和真的後台完全一樣", async () => {
  const sizes = {};
  for (const p of ["", "pending=1", "student=demo-an", "student=demo-bo", "student=demo-an&subject=physics", ...["any", "none", "confused", "ask_teacher", "doubt"].flatMap((s) => [`state=${s}`, `student=demo-an&state=${s}`])]) sizes[p] = (await same(`questions?${p}`)).questions.length;
  assert.ok(sizes["student=demo-an&state=any"] > 0 && sizes["pending=1"] > 0);
  for (let before = Number.MAX_SAFE_INTEGER, n = 0; ;) { const r = await same(`questions?student=demo-an&before=${before}`); n += r.questions.length; if (!r.more) { assert.equal(n, 280); break; } before = r.questions.at(-1).created_at; }
  for (const q of demo.data.questions.filter((x) => /-q[0-9]$|failed$/.test(x.id))) await same(`questions/${q.id}`);
  for (const p of ["questions?state=nope", "questions?subject=english", "questions/none", "students/none", "none"]) await both("GET", p);
});

test("操作後仍一樣：講法、補充、科目、處理、上限、設定、停用、刪除", async () => {
  const form = (o) => () => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };
  const text = { title: "新的", subject: "math", body: "先畫圖", video_url: "https://example.com/v", notify: "1" };
  await both("POST", "students/demo-an/lessons", form(text));
  for (const bad of [{ title: "" }, { subject: "english" }, { body: "", video_url: "" }, { video_url: "javascript:alert(1)" }]) await both("POST", "students/demo-an/lessons", form({ ...text, ...bad }));
  await both("PUT", "lessons/demo-lesson-3", form({ ...text, title: "改過", notify: "0" }));
  const [fake, real] = (await both("GET", "students/demo-an")).map((d) => d.lessons.map(({ id, title, subject, body, video_url, read_at, images }) => ({ id: id.startsWith("demo-") ? id : "new", title, subject, body, video_url, read_at, images })));
  assert.deepEqual(fake, real); assert.deepEqual(fake.slice(0, 2).map((l) => [l.title, l.read_at === null]), [["改過", false], ["新的", true]]);
  for (const l of (await both("GET", "students/demo-an")).map((d) => d.lessons.find((x) => x.title === "新的").id)) { await demo.handle("DELETE", `/api/admin/lessons/${l}`); await fetch(`${S.base}/api/admin/lessons/${l}`, { method: "DELETE", headers: { Cookie: cookie } }); }
  await both("DELETE", "lessons/demo-lesson-3");

  await both("POST", "questions/demo-an-q0/supplement", form({ body: "力圖", video_url: "", visibility: "private", notify: "1" }));
  await both("POST", "questions/demo-an-q0/supplement", form({ body: "", video_url: "" }));
  const s = (await both("GET", "questions/demo-an-q0")).map((q) => [q.supplement.body, q.supplement.read_at, q.flags.every((f) => f.resolved_at)]);
  assert.deepEqual(s[0], s[1]); assert.deepEqual(s[0], ["力圖", null, true]);

  await both("PUT", "questions/demo-an-q4/subject", () => ({ subject: "biology" })); await both("PUT", "questions/demo-an-q4/subject", () => ({ subject: "english" }));
  await both("POST", "questions/demo-an-q1/resolve"); await both("DELETE", "questions/demo-an-q7");
  await both("PUT", "students/demo-qing", () => ({ name: "測試小晴", grade: "高一", daily_limit: 10 })); await both("PUT", "students/demo-qing", () => ({ name: "測試小晴", daily_limit: 21 }));
  await both("PUT", "settings", () => ({ monthly_fee_twd: 600, usd_twd: 31.5 })); await both("PUT", "settings", () => ({ daily_limit: 21 }));
  await both("DELETE", "students/demo-bo");
  await same("questions?student=demo-an&state=any"); await same("questions?student=demo-an&state=none"); await same("questions?pending=1"); await pages();
  const [f2, r2] = await both("GET", "settings"); assert.deepEqual(f2.settings, r2.settings);
});
