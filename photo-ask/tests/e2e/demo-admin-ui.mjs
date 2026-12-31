// 老師後台驗收預覽：用靜態伺服器開 repo 根目錄（和 Cloudflare Pages 一樣），點完每一個流程。不需要 wrangler。
// 給網址就改測那個網址：node tests/e2e/demo-admin-ui.mjs https://…/photo-ask/demo/admin/ 。截圖在 tests/e2e/.out/（v 開頭）
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium, devices } = createRequire(join(execSync("npm root -g").toString().trim(), "x.js"))("playwright");
const ROOT = fileURLToPath(new URL("../../", import.meta.url)), OUT = join(ROOT, "tests/e2e/.out"); mkdirSync(OUT, { recursive: true });
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, "http://x").pathname); if (p.endsWith("/")) p += "index.html";
  try { const b = await readFile(join(ROOT, "..", p)); res.writeHead(200, { "Content-Type": TYPES[extname(p)] || "application/octet-stream" }).end(b); } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const URL_ = process.argv[2] || `http://127.0.0.1:${server.address().port}/photo-ask/demo/admin/`, site = new URL(URL_).origin;
const browser = await chromium.launch(), step = (s) => console.log("ok -", s);

async function walk(kind, context) {
  const c = await browser.newContext({ locale: "zh-TW", timezoneId: "Asia/Taipei", ...context }), T = await c.newPage(), errors = [], phone = kind === "phone";
  T.setDefaultTimeout(10000); T.on("dialog", (d) => d.accept()); T.on("pageerror", (e) => errors.push(e.message));
  T.on("console", (m) => { if (m.type() === "error" && !/cloudflareinsights/.test(m.text())) errors.push(m.text()); });
  T.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http") && (u.origin !== site || u.pathname.startsWith("/api/")) && !/cloudflareinsights/.test(u.host)) errors.push(`不該有的連線 ${r.url()}`); });
  const shot = async (name, fullPage = false) => { await T.waitForFunction(() => { const t = document.querySelector("#toast"); return !t || getComputedStyle(t).opacity === "0"; }); await T.screenshot({ path: `${OUT}/v-${kind}-${name}.png`, fullPage }); };
  const ready = async (what) => { // 沒有橫向捲動、假資料標示一直在、看得到的按鈕沒有被標示列蓋住
    const w = await T.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(w <= 0, `${kind} ${what} 橫向溢出 ${w}px`);
    assert.ok(await T.getByText("假資料驗收預覽").isVisible());
    const hit = await T.evaluate(() => { const bar = document.querySelector("#demo-bar").getBoundingClientRect().bottom; return scrollY === 0 && [...document.querySelectorAll("#app button, #app a")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && r.top < bar; }).length; }); assert.ok(!hit, `${what} 按鈕被標示列蓋住`);
  };
  const go = async (hash, wait) => { await T.evaluate((h) => { location.hash = h; scrollTo(0, 0); }, hash); await wait.waitFor(); await ready(hash); };
  try {
    await T.goto(URL_); assert.equal(await T.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
    await T.getByText("這是假資料預覽，不是正式後台").waitFor(); await ready("登入"); await shot("0-login");
    await T.getByRole("button", { name: "登入" }).click(); await T.getByRole("heading", { name: "待補充清單" }).waitFor(); await ready("待補充");

    await T.getByRole("link", { name: "學生", exact: true }).click(); await T.getByRole("cell", { name: "20／20" }).waitFor(); await T.getByRole("cell", { name: "5／20", exact: true }).waitFor(); await ready("學生列表"); await shot("1-students");
    await T.getByRole("link", { name: "測試小安" }).click(); await T.locator("a.q-item").nth(6).waitFor(); await ready("逐生頁");
    for (const t of ["抽驗通過", "抽驗不一致", "沒有抽驗", "未能驗證", "未分類", "已補充・已讀", "已補充・未讀"]) assert.ok(await T.locator(".tag", { hasText: t }).count(), t);
    await T.getByText("學生：想問鳩特「可以畫力圖給我看嗎？」").waitFor(); assert.ok(await T.locator(".with-photo img").first().evaluate((i) => i.decode().then(() => i.naturalWidth > 0))); await shot("2-student");
    const count = (n) => T.waitForFunction((x) => document.querySelectorAll("a.q-item").length === x, n);
    assert.deepEqual(await T.getByLabel("科目").locator("option").allTextContents(), ["全部科目", "數學", "物理", "化學", "生物", "地球科學"]);
    await T.getByLabel("學生留言").selectOption("any"); await count(4); await T.getByLabel("科目").selectOption("physics"); await count(1); await T.getByLabel("學生留言").selectOption("none"); await count(50);
    await T.getByRole("button", { name: "看更早的" }).click(); await T.waitForFunction(() => document.querySelectorAll("a.q-item").length > 50);

    await go("#/q/demo-an-q5", T.getByRole("heading", { name: "編輯補充" })); await T.getByText(/^學生在 .* 看過$/).waitFor(); await T.getByText("詳解可能有誤").waitFor(); await shot("3-supplement", true);
    await go("#/q/demo-an-q6", T.getByText("學生還沒看")); await go("#/q/demo-an-q0", T.getByRole("heading", { name: "寫補充" }));
    await T.getByRole("textbox", { name: "說明" }).fill("先畫力圖"); await T.getByRole("button", { name: "送出補充" }).click(); await T.getByText("學生還沒看").waitFor();

    await go("#/student/demo-an/lessons", T.getByRole("button", { name: "新增講法" })); const lessons = await T.locator(".card.lesson").count(); assert.equal(lessons, 3);
    await T.getByText("影片連結").waitFor(); await T.locator(".lesson .tag", { hasText: "未讀" }).waitFor(); assert.equal(await T.locator(".lesson .tag", { hasText: /^已讀 / }).count(), 2); await shot("4-lessons", true);
    await T.getByRole("button", { name: "新增講法" }).click(); const D = T.locator("dialog"); await D.getByLabel("標題").fill("示範新增的講法"); await D.getByLabel("科目").selectOption("chemistry"); await D.getByRole("textbox", { name: "說明" }).fill("先算 $\\dfrac{1}{2}$ 莫耳");
    await D.getByLabel("圖片（最多 8 張）").setInputFiles(join(ROOT, "public/icons/icon-192.png")); await D.locator(".pics img").waitFor(); await D.getByLabel("影片連結").fill("https://example.com/demo");
    const send = D.getByRole("button", { name: "送出講法" }); await send.scrollIntoViewIfNeeded(); await send.click(); await T.getByText(/預覽不會真的通知/).waitFor();
    const first = T.locator(".card.lesson").first(); await first.getByRole("heading", { name: "示範新增的講法" }).waitFor(); await first.locator(".tag", { hasText: "未讀" }).waitFor(); await first.locator(".pics img").evaluate((i) => i.decode()); assert.equal(await T.locator(".card.lesson").count(), 4); await ready("新增講法"); await shot("5-lesson-added");

    await go("#/student/demo-an/study", T.getByText("學生端尚未接上，正式後台目前不會有真資料")); await T.getByText("進行中").waitFor(); await T.getByText("3 小時 51 分").waitFor(); await shot("6-study", true);
    await go("#/student/demo-qing/usage", T.getByText("月費減成本")); await T.getByText("NT$6.12").first().waitFor(); await T.getByText("NT$493.88").waitFor(); await T.getByText("NT$236.96").waitFor(); await shot("7-student-usage", true);
    await go("#/usage", T.getByRole("heading", { name: "月費試算" })); await T.getByRole("cell", { name: "NT$6.12" }).waitFor(); await T.locator(".tag.new", { hasText: "20" }).first().waitFor(); await shot("8-usage", true);
    await go("#/all", T.locator("a.q-item").first()); await go("#/settings", T.getByRole("button", { name: "儲存" }));
    await go("#/students", T.getByRole("button", { name: "新增學生" })); await T.getByRole("button", { name: "新增學生" }).click(); await D.getByLabel("名稱").fill("測試小新"); await D.getByRole("button", { name: "儲存" }).click(); await T.getByRole("heading", { name: "測試小新 的個人連結" }).waitFor(); await T.getByRole("button", { name: "關閉" }).click(); await T.getByRole("link", { name: "測試小新" }).waitFor();

    await T.getByRole("button", { name: "還原" }).click(); await T.getByRole("link", { name: "測試小安" }).waitFor(); assert.equal(await T.getByRole("link", { name: "測試小新" }).count(), 0, "重新整理就還原");
    await go("#/student/demo-an/lessons", T.locator(".card.lesson").nth(2)); assert.equal(await T.locator(".card.lesson").count(), 3);
    await T.getByRole("button", { name: "登出" }).click(); await T.getByText("這是假資料預覽").waitFor(); await T.getByRole("textbox", { name: "密碼" }).fill("wrong"); await T.getByRole("button", { name: "登入" }).click(); await T.getByText("密碼不對").waitFor();
    assert.deepEqual(errors, []); step(`${phone ? "手機 390px" : "桌面 1180px"}：登入、學生列表、逐生篩選、補充、新增講法、自習、用量、還原、登出`);
  } catch (e) { console.error(kind, errors); await T.screenshot({ path: `${OUT}/fail-demo-admin-${kind}.png` }).catch(() => {}); throw e; }
}
try { await Promise.all([walk("desktop", { viewport: { width: 1180, height: 860 }, deviceScaleFactor: 2 }), walk("phone", { ...devices["iPhone 13"], viewport: { width: 390, height: 760 } })]); }
finally { await browser.close(); server.close(); }
