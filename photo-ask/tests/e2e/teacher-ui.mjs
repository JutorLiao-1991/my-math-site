// 用 Chromium 走完老師後台的逐生流程並截圖到 tests/e2e/.out/（t 開頭）。全部是假資料
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ANSWER, PASSWORD, ROOT, answerWith, readSse, start } from "./harness.mjs";
import { taipeiDay } from "../../src/util.js";

const { chromium, devices } = createRequire(join(execSync("npm root -g").toString().trim(), "x.js"))("playwright");
const OUT = join(ROOT, "tests/e2e/.out"); mkdirSync(OUT, { recursive: true });
const S = await start(), browser = await chromium.launch(), errors = [];
S.ai.delay = 5;
const watch = (page, who) => {
  page.setDefaultTimeout(8000); page.on("dialog", (d) => d.accept()); page.on("pageerror", (e) => errors.push(`${who} ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/401/.test(m.text())) errors.push(`${who} ${m.text()}`); });
};
const step = (s) => console.log("ok -", s);
const quiet = (page) => page.waitForFunction(() => { const t = document.querySelector("#toast"); return !t || getComputedStyle(t).opacity === "0"; }); // 截圖前等提示消失
const flat = async (page, what) => { const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(w <= 0, `${what} 橫向溢出 ${w}px`); };
try {
  const maker = await browser.newPage({ viewport: { width: 900, height: 420 } });
  await maker.setContent('<body style="margin:0;background:#e9e4d8;font:40px serif;padding:60px;line-height:1.9">某數的四分之三加 5 等於 14，<br>求某數。（假題目）');
  const photo = await maker.screenshot({ type: "jpeg" }); await maker.close();

  // 假資料：兩位學生
  const admin = (await fetch(`${S.base}/api/admin/login`, { method: "POST", body: JSON.stringify({ password: PASSWORD }) })).headers.get("Set-Cookie").split(";")[0];
  const api = async (path, method, body, cookie = admin) => { const r = await fetch(S.base + path, { method, headers: { Cookie: cookie }, body: body && JSON.stringify(body) }); assert.ok(r.ok, `${path} ${r.status}`); return r.json(); };
  await api("/api/admin/settings", "PUT", { verify_percent: 0 });
  const people = [];
  for (const [name, grade] of [["小安", "八年級"], ["小波", "高一"]]) {
    const { id, link } = await api("/api/admin/students", "POST", { name, grade });
    const cookie = (await fetch(link)).headers.get("Set-Cookie").split(";")[0]; await api("/api/consent", "POST", undefined, cookie);
    people.push({ id, link, cookie });
  }
  const [a, b] = people;
  const ask = async (p, meta) => { S.ai.answer = answerWith(meta); const e = await readSse(await fetch(`${S.base}/api/questions`, { method: "POST", headers: { Cookie: p.cookie }, body: photo })); S.ai.answer = ANSWER; return e[0].data.id; };
  const math = await ask(a, {}), science = await ask(a, { subject: "physics", topic: "浮力" }), other = await ask(a, { subject: "" }); await ask(b, { subject: "biology", topic: "遺傳" });
  await api(`/api/questions/${math}/feedback`, "POST", { state: "confused" }, a.cookie);
  await api(`/api/questions/${science}/feedback`, "POST", { state: "ask_teacher", note: "可以畫圖給我看嗎" }, a.cookie);
  const now = Date.now(), today = taipeiDay(), month = today.slice(0, 7);
  S.sql([`UPDATE questions SET verify_status = 'done', verify_ok = 1 WHERE id = '${math}'`, `UPDATE questions SET verify_status = 'done', verify_ok = 0 WHERE id = '${science}'`,
    ...[4, 9, 20, 7].map((n, i) => `INSERT INTO daily_usage (student_id, day, used, attempts) VALUES ('${a.id}', '${month}-0${i + 1}', ${n}, ${n}) ON CONFLICT DO NOTHING`),
    ...[4, 9, 20, 7].map((n, i) => `INSERT INTO ai_calls (created_at, day, student_id, kind, model, cost_usd, ok) SELECT 1, '${month}-0${i + 1}', '${a.id}', 'main', 'gemini-3.6-flash', 0.01065, 1 FROM (WITH RECURSIVE c(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM c WHERE x < ${n}) SELECT x FROM c)`),
    ...[[1, 52, "math"], [2, 35, "physics"], [4, 71, "math"]].map(([d, m, s]) => `INSERT INTO study_sessions VALUES ('d${d}', '${a.id}', '${s}', '${taipeiDay(now - d * 86400e3)}', ${now - d * 86400e3}, ${now - d * 86400e3 + m * 60e3}, ${now - d * 86400e3 + m * 60e3}, ${m * 60})`),
    `INSERT INTO study_sessions VALUES ('live', '${a.id}', 'math', '${today}', ${now - 5000}, ${now}, NULL, 1500)`].join("; "));

  const T = await (await browser.newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 })).newPage(); watch(T, "後台");
  await T.goto(`${S.base}/admin`); await T.getByLabel("密碼").fill(PASSWORD); await T.getByRole("button", { name: "登入" }).click();
  await T.getByRole("link", { name: "學生", exact: true }).click(); await T.getByRole("cell", { name: "小安" }).getByRole("link").click();
  await T.getByRole("heading", { name: /小安/ }).waitFor(); await T.locator("a.q-item").nth(2).waitFor();
  assert.equal(await T.locator("a.q-item").count(), 3, "只有小安的題目"); assert.equal(await T.getByText("遺傳").count(), 0);
  for (const t of ["抽驗通過", "抽驗不一致", "沒有抽驗", "未分類"]) await T.locator(".tag", { hasText: t }).first().waitFor();
  await T.getByText("學生：想問鳩特「可以畫圖給我看嗎」").waitFor(); await T.getByText("AI 解法摘要").first().waitFor();
  for (const i of await T.locator(".with-photo img").all()) { await i.scrollIntoViewIfNeeded(); await i.evaluate((x) => x.decode()); }
  await T.evaluate(() => scrollTo(0, 0)); await T.screenshot({ path: `${OUT}/t1-student.png`, fullPage: true });
  assert.deepEqual(await T.getByLabel("科目").locator("option").allTextContents(), ["全部科目", "數學", "物理", "化學", "生物", "地球科學"]);
  await T.getByLabel("科目").selectOption("physics"); await T.waitForFunction(() => document.querySelectorAll("a.q-item").length === 1); await T.getByText("浮力").waitFor();
  await T.getByLabel("科目").selectOption(""); await T.getByLabel("學生留言").selectOption("confused"); await T.waitForFunction(() => document.querySelectorAll("a.q-item").length === 1);
  await T.getByLabel("科目").selectOption("chemistry"); await T.getByText("沒有符合篩選的題目").waitFor();
  step("學生列表 → 逐生題目：原圖、解法摘要、驗證狀態、留言、科目與留言篩選");

  await T.goto(`${S.base}/admin#/q/${other}`); await T.getByRole("heading", { name: "科目" }).waitFor(); await T.getByLabel("科目").selectOption("chemistry"); await T.getByText("已更新科目").waitFor();
  assert.equal(S.sql(`SELECT subject FROM questions WHERE id = '${other}'`)[0].subject, "chemistry");
  step("沒分類的題目由老師指定科目");

  await T.getByRole("link", { name: "小安" }).click(); await T.getByRole("link", { name: "講法", exact: true }).click();
  await T.getByRole("button", { name: "新增講法" }).click();
  const D = T.locator("dialog");
  await D.getByLabel("標題").fill("浮力：先畫受力圖"); await D.getByLabel("科目").selectOption("physics");
  await D.getByRole("textbox", { name: "說明" }).fill("物體靜止時，向上的浮力等於向下的重力。\n沉下去的比例是 $\\dfrac{D_{物}}{D_{液}}$。");
  await D.getByLabel("圖片（最多 8 張）").setInputFiles({ name: "p.jpg", mimeType: "image/jpeg", buffer: photo }); await D.locator(".pics img").waitFor();
  await D.getByLabel("影片連結").fill("https://example.com/video"); await T.screenshot({ path: `${OUT}/t2-lesson-form.png` });
  await D.getByRole("button", { name: "送出講法" }).click(); await T.getByText(/已儲存/).waitFor(); await T.locator(".tag", { hasText: "未讀" }).waitFor();
  step("上傳講法（文字、圖片、影片），後台顯示未讀");

  // 學生端讀到講法
  const P = await (await browser.newContext({ ...devices["iPhone 13"], locale: "zh-TW" })).newPage(); watch(P, "學生");
  await P.addInitScript(() => { localStorage.setItem("pa_install", "1"); localStorage.setItem("pa_push", "1"); });
  await P.goto(a.link); await P.getByText("鳩特給你 1 則新講法").click(); await P.locator("a.q-item", { hasText: "浮力：先畫受力圖" }).click();
  await P.locator(".teacher .mfrac").waitFor(); await P.locator(".teacher img").evaluate((i) => i.decode()); await P.waitForFunction(() => document.querySelector("#badge").hidden);
  await P.screenshot({ path: `${OUT}/t3-student-lesson.png` }); await flat(P, "學生講法頁");
  await P.getByRole("link", { name: "回到我的問題" }).click(); await P.getByText("看過了").waitFor();
  const Q = await (await browser.newContext({ ...devices["iPhone 13"] })).newPage(); watch(Q, "小波");
  await Q.addInitScript(() => { localStorage.setItem("pa_install", "1"); localStorage.setItem("pa_push", "1"); });
  await Q.goto(b.link); await Q.getByRole("link", { name: "我的問題" }).click(); await Q.locator("a.q-item").first().waitFor(); assert.equal(await Q.getByText("浮力").count(), 0, "別的學生看不到講法");
  await T.reload(); await T.locator(".tag", { hasText: /^已讀/ }).waitFor(); await T.locator(".pics img").evaluate((i) => i.decode()); await T.screenshot({ path: `${OUT}/t4-lessons.png`, fullPage: true });
  await T.getByRole("button", { name: "編輯" }).click(); await T.locator("dialog").getByLabel("標題").fill("浮力：受力圖（更新）"); await T.getByRole("button", { name: "更新講法" }).click();
  await T.getByRole("heading", { name: "浮力：受力圖（更新）" }).waitFor(); await T.locator(".tag", { hasText: "未讀" }).waitFor(); assert.equal(await T.locator(".pics img").count(), 1, "編輯後圖片保留");
  step("學生讀過後變已讀，別的學生看不到；更新並通知後重新變未讀");

  await T.getByRole("link", { name: "自習時間" }).click(); await T.getByText("學生端待接：").waitFor(); await T.getByText("進行中").waitFor();
  assert.ok(await T.getByText("3 小時 3 分").isVisible(), "歷史累計 52+35+71+25 分"); await quiet(T); await T.screenshot({ path: `${OUT}/t5-study.png`, fullPage: true });
  await T.getByRole("link", { name: "用量", exact: true }).click(); await T.getByRole("heading", { name: "每日用量" }).waitFor(); await T.getByText("20／20").waitFor(); await T.screenshot({ path: `${OUT}/t6-student-usage.png`, fullPage: true });
  await T.getByRole("link", { name: "用量與成本" }).click(); await T.getByText("每人月費 NT$500").waitFor(); await T.locator(".tag.new", { hasText: "20" }).waitFor(); await T.screenshot({ path: `${OUT}/t7-usage.png`, fullPage: true });
  await flat(T, "用量頁");
  step("自習時間（假資料）、逐生用量、月費試算");

  await T.setViewportSize({ width: 390, height: 800 });
  for (const p of ["students", `student/${a.id}`, `student/${a.id}/lessons`, `student/${a.id}/study`, `student/${a.id}/usage`, "usage", "all"]) { await T.goto(`${S.base}/admin#/${p}`); await T.waitForTimeout(400); await flat(T, p); if (p === `student/${a.id}`) await T.screenshot({ path: `${OUT}/t8-phone.png` }); }
  assert.deepEqual(errors, []); step("手機寬度沒有橫向溢出，沒有頁面錯誤");
} catch (e) {
  console.error(errors); for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${OUT}/fail-teacher-${Date.now()}.png` }).catch(() => {});
  throw e;
} finally { await browser.close(); await S.stop(); }
