// 老師後台驗收預覽（demo/admin/）：假資料、對帳、頁面外殼。不需要安裝任何套件
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createApi, DEMO_PASSWORD } from "../../demo/admin/api.js";
import { isSubject } from "../../public/subjects.js";

const read = (f) => readFileSync(new URL(`../../${f}`, import.meta.url), "utf8");
const near = (a, b, what = "") => assert.ok(Math.abs(a - b) < 1e-9, `${what} ${a} ≠ ${b}`);
const open = () => { const api = createApi({ loggedIn: true }); return { data: api.data, image: api.image, send: async (method, path, body) => { const r = await api.handle(method, `/api/admin/${path}`, body instanceof FormData ? body : JSON.stringify(body)); return { status: r.status, body: await r.json() }; }, get: async (path) => (await api.handle("GET", `/api/admin/${path}`)).json() }; };
const lesson = (o = {}) => { const f = new FormData(); for (const [k, v] of Object.entries({ title: "新的講法", subject: "math", body: "先畫圖", video_url: "", notify: "1", ...o })) f.set(k, v); return f; };

test("預覽外殼：載入正式後台的畫面與樣式，不給搜尋引擎收錄，只能連自己", () => {
  const page = read("demo/admin/index.html"), real = read("public/admin.html"), map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(page)[1]).imports;
  for (const [, f] of read("public/admin.js").matchAll(/from "(\/[^"]+)"/g)) assert.equal(map[f], `../../public${f}`, `import map 少了 ${f}`);
  for (const [, f] of real.matchAll(/(?:href|src)="(\/[^"]+)"/g)) if (f !== "/admin.js") assert.ok(page.includes(`"../../public${f}"`), `外殼少了 ${f}`);
  assert.match(read("demo/admin/demo.js"), /import\("\.\.\/\.\.\/public\/admin\.js"\)/);
  assert.match(page, /name="robots" content="noindex, nofollow"/); assert.match(page, /假資料驗收預覽/);
  const csp = /Content-Security-Policy" content="([^"]+)"/.exec(page)[1];
  assert.match(csp, /default-src 'self'/); assert.doesNotMatch(csp, /connect-src|https?:|\*/, "不能連到別的網站");
  assert.match(read("demo/admin/demo.js"), /學生端尚未接上，正式後台目前不會有真資料/);
});

test("假資料：學生都是明顯假名，只有五科，剛好一題未分類，沒有金鑰或外部服務", () => {
  const { data: t } = open();
  for (const s of t.students) assert.match(s.name, /^測試小.$/);
  assert.equal(t.questions.filter((q) => q.subject === null).length, 1);
  assert.ok([...t.questions.filter((q) => q.subject !== null), ...t.lessons].every((x) => isSubject(x.subject)));
  assert.equal(new Set(t.questions.map((q) => q.subject)).size, 6, "五科都有，加上未分類");
  assert.equal(new Set(t.questions.map((q) => q.created_at)).size, t.questions.length, "時間不重複，分頁才不會漏題");
  for (const x of [...t.lessons, ...t.supplements]) assert.match(x.video_url, /^(https:\/\/example\.com\/.*)?$/);
  for (const f of ["index.html", "demo.js", "api.js", "data.js"]) {
    const text = read(`demo/admin/${f}`);
    assert.doesNotMatch(text, /AIza|generativelanguage|GEMINI_API_KEY/, f);
    for (const [url] of text.matchAll(/https?:\/\/[\w.]+/g)) assert.match(url, /^https?:\/\/(example\.com|demo\.invalid|www\.w3\.org)$/, f);
  }
});

test("對帳：測試小晴的手算、每一層加總都一致、每日不超過 20 題", async () => {
  const { get, data } = open(), u = await get("usage"), q = u.students.find((s) => s.name === "測試小晴");
  // 16 題主答 × US$0.01065 ＋ 2 次抽驗 × US$0.01035 ＝ US$0.1911 → × 32 ＝ NT$6.1152
  assert.deepEqual([u.month, u.days_in_month, q.used, q.questions, q.calls], ["2026-12", 31, 16, 16, 18]);
  near(q.usd, 16 * 0.01065 + 2 * 0.01035); near(q.plan.cost_twd, 6.1152); near(q.plan.share, 6.1152 / 500); near(q.plan.margin_twd, 493.8848);
  near(q.plan.full_month_twd, (6.1152 / 16) * 20 * 31); near(q.plan.full_month_twd, 236.964);
  const sum = (rows, k) => rows.reduce((n, r) => n + r[k], 0);
  for (const rows of [u.students, u.days, u.kinds]) near(sum(rows, "usd") * 32, u.fee.cost_twd, "成本");
  assert.equal(sum(u.students, "questions"), sum(u.days, "questions")); assert.equal(u.fee.income_twd, 4 * 500);
  for (const s of (await get("students")).students) {
    const d = await get(`students/${s.id}`), row = u.students.find((x) => x.id === s.id);
    assert.equal(s.daily_limit, 20); assert.equal(s.used_today, row.by_day["2026-12-31"] || 0); assert.equal(d.usage.used, row.used); near(d.usage.usd, row.usd);
    assert.equal(s.questions, row.used + data.questions.filter((x) => x.student_id === s.id && x.status === "error").length, "題目數＝算進額度＋失敗退回");
    assert.ok(Object.values(row.by_day).every((n) => n <= 20));
  }
});

test("篩選：科目，以及有留言＋沒有留言＝全部", async () => {
  const { get } = open(), all = async (p) => { const out = []; for (let before = ""; ;) { const r = await get(`questions?student=demo-an&${p}${before}`); out.push(...r.questions); if (!r.more) return out; before = `&before=${r.questions.at(-1).created_at}`; } };
  const every = await all(""), said = await all("state=any"), silent = await all("state=none");
  assert.equal(every.length, 280); assert.equal(said.length + silent.length, 280); assert.equal(said.length, 4);
  assert.ok(said.every((q) => q.student_note || ["confused", "doubt", "ask_teacher"].includes(q.student_state))); assert.ok(silent.every((q) => !q.student_note));
  assert.ok((await all("subject=biology")).every((q) => q.subject === "biology"));
});

test("講法與補充：文字、圖片、影片都有例子；新增後排第一且未讀；重新開啟就還原", async () => {
  const { get, send, image } = open(), before = (await get("students/demo-an")).lessons;
  assert.ok(before.some((l) => l.body && !l.images.length && !l.video_url) && before.some((l) => l.images.length) && before.some((l) => l.video_url));
  assert.ok(before.some((l) => l.read_at) && before.some((l) => !l.read_at));
  const made = await send("POST", "students/demo-an/lessons", lesson({ video_url: "https://example.com/v" }));
  assert.deepEqual(made.body.push, { sent: 0, reason: "預覽不會真的通知" });
  const after = (await get("students/demo-an")).lessons;
  assert.equal(after.length, before.length + 1); assert.deepEqual([after[0].title, after[0].read_at, after[0].video_url], ["新的講法", null, "https://example.com/v"]);
  for (const bad of [{ title: "" }, { subject: "english" }, { body: "" }, { video_url: "http://example.com" }]) assert.equal((await send("POST", "students/demo-an/lessons", lesson(bad))).status, 400);
  assert.equal((await open().get("students/demo-an")).lessons.length, before.length);
  const tags = (await get("questions?student=demo-an")).questions.filter((q) => q.supplemented).map((q) => q.supplement_read_at !== null);
  assert.deepEqual(tags, [true, false], "補充已讀、未讀各一題"); assert.match(image("/api/admin/questions/demo-an-q0/photo"), /^data:image\/svg/);
});

test("自習：本次、今日、歷史；登入：示範密碼、沒登入進不去", async () => {
  const s = (await open().get("students/demo-an")).study;
  assert.deepEqual([s.current.active_seconds, s.today_seconds, s.total], [25 * 60, (25 + 48) * 60, { sessions: 5, seconds: (25 + 48 + 52 + 35 + 71) * 60 }]);
  assert.equal((await open().get("students/demo-bo")).study.sessions[0].state, "interrupted");
  const api = createApi(), send = (m, p, b) => api.handle(m, `/api/admin/${p}`, b && JSON.stringify(b));
  assert.equal((await send("GET", "students")).status, 401); assert.equal((await send("POST", "login", { password: "x" })).status, 401);
  assert.equal((await send("POST", "login", { password: DEMO_PASSWORD })).status, 200); assert.equal((await send("GET", "students")).status, 200);
});
