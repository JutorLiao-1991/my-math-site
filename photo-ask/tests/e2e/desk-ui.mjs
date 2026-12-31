// 虛擬自習室：進場、狀態、深連結、逐封已讀、2D 降級、拍照鈕永遠可點。真的 wrangler dev ＋ Chromium，全部假資料。
// 截圖在 tests/e2e/.out/（d 開頭）。這裡的 3D 是軟體算圖，只驗證行為，不代表手機的幀率。
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { PASSWORD, ROOT, sleep, start } from "./harness.mjs";
import { taipeiDay } from "../../src/util.js";

const { chromium, devices } = createRequire(join(execSync("npm root -g").toString().trim(), "x.js"))("playwright");
const OUT = join(ROOT, "tests/e2e/.out"); mkdirSync(OUT, { recursive: true });
const S = await start(), browser = await chromium.launch({ channel: "chromium" }), errors = [];
const step = (s) => console.log("ok -", s), PHONE = devices["iPhone 13"];
const maker = await browser.newPage({ viewport: { width: 900, height: 420 } });
await maker.setContent('<body style="margin:0;background:#e9e4d8;font:40px serif;padding:60px;line-height:1.9">某數的四分之三加 5 等於 14，<br>求某數。（假題目）');
const photo = { name: "p.png", mimeType: "image/png", buffer: await maker.screenshot() }; await maker.close();

const admin = (await fetch(`${S.base}/api/admin/login`, { method: "POST", body: JSON.stringify({ password: PASSWORD }) })).headers.get("Set-Cookie").split(";")[0];
const call = async (path, method, body, cookie = admin) => { const r = await fetch(S.base + path, { method, headers: { Cookie: cookie }, body: body && JSON.stringify(body) }); assert.ok(r.ok, `${path} ${r.status}`); return r.json(); };
await call("/api/admin/settings", "PUT", { verify_percent: 0 });

// ---------- 假資料：每個情境一位學生，可以同時跑 ----------
const now = Date.now(), who = {}, sql = [];
const TOPICS = [["math", "空間平面與直線", "法向量外積算對了！卡住是因為忘記先把兩平行平面係數化同，再代距離公式。"], ["physics", "斜面上的靜摩擦力", "輔助線方向抓得很準！哪邊不夠就補哪邊。"], ["math", "三角函數的疊合", "疊合寫得很漂亮！要小心定義域。"]];
for (const [name, unread, lesson] of [["門", 2, 1], ["拍", 0, 0], ["信", 4, 1], ["推", 3, 0], ["解", 1, 0], ["平", 2, 1], ["靜", 1, 0], ["滿", 0, 0], ["量", 1, 1]]) {
  const { id, link } = await call("/api/admin/students", "POST", { name: `小${name}`, grade: "高二" });
  const cookie = (await fetch(link)).headers.get("Set-Cookie").split(";")[0]; await call("/api/consent", "POST", undefined, cookie);
  who[name] = { id, link, cookie, me: () => call("/api/me", "GET", undefined, cookie), q: (k) => `${id}-q${k}` };
  for (let k = 0; k < unread; k++) {
    const [subject, topic, body] = TOPICS[k % 3];
    sql.push(`INSERT INTO questions (id, student_id, created_at, status, photo_key, recognized, hint, solution, answer, topic, subject) VALUES ('${id}-q${k}', '${id}', ${now - (k + 2) * 3600e3}, 'done', 'none', '假題目 ${k}', '先想切入點', '1. 假步驟', '$7$', '${topic}', '${subject}')`,
      `INSERT INTO supplements (id, question_id, body, created_at, updated_at) VALUES ('${id}-s${k}', '${id}-q${k}', '${body}', ${now - (k + 1) * 300e3}, ${now - (k + 1) * 300e3})`);
  }
  if (lesson) sql.push(`INSERT INTO lessons (id, student_id, subject, title, body, created_at, updated_at) VALUES ('${id}-l', '${id}', 'math', '三角函數疊合：正負號不寫反', '先提出根號，再對照係數。', ${now - 9e6}, ${now - 9e6})`);
}
sql.push(`INSERT INTO daily_usage (student_id, day, used, attempts) VALUES ('${who.滿.id}', '${taipeiDay()}', 20, 20)`);
S.sql(sql.join("; "));

// ---------- 工具 ----------
async function phone(p, { init, force = true, ...opt } = {}) { // force：軟體算圖很慢，不指定 3D 的話會被判定成慢機而改用 2D
  const c = await browser.newContext({ ...PHONE, deviceScaleFactor: 2, locale: "zh-TW", ...opt });
  await c.addInitScript(() => {
    localStorage.setItem("pa_install", "1"); localStorage.setItem("pa_push", "1");
    window.enters = []; new MutationObserver(() => window.enters.push(document.documentElement.dataset.enter)).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-enter"] });
    window.cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
  });
  if (force) await c.addInitScript(() => { localStorage.getItem("jutor_desk_3d") || localStorage.setItem("jutor_desk_3d", "3d"); });
  if (init) await c.addInitScript(init);
  const [name, value] = p.cookie.split("="); await c.addCookies([{ name, value, url: S.base }]);
  return c;
}
async function open(c, hash = "", home = true) { // home：這支手機以前開過書桌
  const page = await c.newPage(); page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message)); page.on("console", (m) => { if (m.type() === "error" && !/401|404|WebGL|context/i.test(m.text())) errors.push(m.text()); });
  if (home) await page.addInitScript(() => localStorage.setItem("jutor_desk_home", "1"));
  await page.goto(`${S.base}/${hash}`); return page;
}
const look = (page) => page.evaluate(() => ({ ...document.documentElement.dataset, ...document.querySelector("#desk").dataset }));
const until = (page, want) => page.waitForFunction((w) => { const d = { ...document.documentElement.dataset, ...document.querySelector("#desk").dataset }; return Object.entries(w).every(([k, v]) => d[k] === v); }, want)
  .catch(async (e) => { throw new Error(`等不到 ${JSON.stringify(want)}，停在 ${JSON.stringify([await look(page), await marks(page), await page.evaluate(() => ({ ...window.deskBoot.stats?.(), frames: window.deskBoot.stats?.().frames?.slice(-6).map(Math.round) }))])}`, { cause: e }); });
const marks = (page) => page.evaluate(() => Object.fromEntries(performance.getEntriesByType("mark").map((m) => [m.name.replace("desk:", ""), m.startTime])));
// 拍照鈕：四角與中心在畫面最上層，而且沒有停用
const free = (page) => page.evaluate(() => { const b = document.querySelector("#desk-shoot"), r = b.getBoundingClientRect(); return !b.disabled && r.height >= 56 && [[0.5, 0.5], [0.06, 0.2], [0.94, 0.2], [0.06, 0.8], [0.94, 0.8]].every(([x, y]) => b.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y))); });
const skip = (page) => page.evaluate(() => document.querySelector(".desk-skip").click()); // 門可能剛好播完，用程式點才不會撲空
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const flat = async (page, what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${what} 橫向溢出`);

const cases = {
  async 進場() {
    const c = await phone(who.門), p = await open(c);
    assert.equal((await look(p)).enter, "door"); let seen = 0;
    while ((await look(p)).enter === "door") { assert.ok(await free(p), "開門中拍照鈕被擋住"); seen++; await sleep(120); }
    assert.ok(seen > 3); const m = await marks(p), t = m.seated - m["door-start"];
    assert.ok(t > 1850 && t < 2700, `開門 ${t}ms`);
    await until(p, { skin: "3d", state: "B" }); assert.ok(await free(p));
    const cls = await p.evaluate(() => window.cls); assert.ok(cls < 0.02, `版面跳動 ${cls}`);
    await p.waitForTimeout(400); await shot(p, "d1-desk-3d");
    assert.equal(await p.locator("#tabs").isVisible(), false);
    await p.reload(); await until(p, { state: "B" }); assert.equal((await look(p)).enter, "none", "同一個分頁不重播");
    const q = await open(c); assert.equal((await look(q)).enter, "warm", "當日回訪快入");
    const dim = await q.evaluate(() => getComputedStyle(document.querySelector(".desk-dim")).animationDuration); assert.equal(dim, "0.45s");
    await until(q, { state: "B" }); assert.ok((await marks(q))["door-start"] === undefined);
    await q.evaluate(() => localStorage.setItem("jutor_desk_last_door_date", "2026-01-01"));
    const r = await open(c); assert.equal((await look(r)).enter, "door", "隔天再播一次");
    await r.locator(".desk-items > .d-mail").waitFor({ state: "attached" }); const at = await r.evaluate(() => { const q = document.querySelector(".d-book").getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2]; });
    const before = await r.evaluate(() => performance.now()); await r.touchscreen.tap(...at); await until(r, { enter: "done" }); await until(r, { state: "B" }); assert.ok((await marks(r)).seated - before < 800, "跳過後立刻入座"); await sleep(300);
    assert.equal(new URL(r.url()).hash, "", "點門跳過時不會誤開底下的題目本");
    step(`進場：每日首次完整開門（實測 ${Math.round(t)}ms）、同分頁 0 秒、回訪 0.45 秒、可跳過、版面跳動 ${cls.toFixed(4)}`); await c.close();
  },
  async 拍照() {
    const c = await phone(who.拍); let hold;
    // app.js 還沒載入就按拍照
    await c.route("**/app.js", async (r) => { await new Promise((ok) => { hold = ok; }); await r.continue(); });
    const p = await c.newPage(); p.setDefaultTimeout(9000); await p.addInitScript(() => localStorage.setItem("jutor_desk_home", "1")); await p.goto(S.base, { waitUntil: "commit" });
    await p.locator("#desk-shoot").waitFor(); assert.equal((await look(p)).enter, "door");
    const [early] = await Promise.all([p.waitForEvent("filechooser"), p.locator("#desk-shoot").click()]);
    await early.setFiles(photo); hold(); await p.getByRole("heading", { name: "框出要問的那一題" }).waitFor();
    await p.getByRole("button", { name: "取消" }).click(); await until(p, { layer: "desk", state: "A" });
    await c.unroute("**/app.js"); await p.evaluate(() => { localStorage.setItem("jutor_desk_last_door_date", "2026-01-01"); });
    // 開門動畫播到一半按拍照
    const q = await open(c); await q.waitForFunction(() => performance.getEntriesByName("desk:door-start").length); await q.waitForTimeout(500);
    const [mid] = await Promise.all([q.waitForEvent("filechooser"), q.locator("#desk-shoot").click()]);
    assert.equal((await look(q)).enter, "done", "一按就中斷開門"); assert.equal(mid.element() && await mid.element().getAttribute("capture"), "environment");
    await mid.setFiles(photo); await q.getByRole("heading", { name: "框出要問的那一題" }).waitFor(); await sleep(2500);
    assert.ok(await q.getByRole("heading", { name: "框出要問的那一題" }).isVisible(), "晚到的書桌資料不會蓋掉裁切畫面");
    await q.getByRole("button", { name: "取消" }).click(); await until(q, { layer: "desk" });
    const [pick] = await Promise.all([q.waitForEvent("filechooser"), q.getByRole("button", { name: "從相簿選圖" }).click()]); assert.equal(await pick.element().getAttribute("capture"), null);
    // 相機開著時釋放 3D 記憶體，底下換成靜態圖；取消後接回 3D
    await until(q, { skin: "3d" }); await Promise.all([q.waitForEvent("filechooser"), q.locator("#desk-shoot").click()]); await until(q, { skin: "2d" });
    assert.equal(await q.locator(".desk-gl").evaluate((g) => g.width), 1); await q.evaluate(() => document.querySelector("#cam").dispatchEvent(new Event("cancel"))); await until(q, { skin: "3d" }); assert.ok(await q.locator(".desk-gl").evaluate((g) => g.width) > 300);
    step("拍照鈕：app.js 載入前、開門途中都能按，選好的照片不會被蓋掉"); await c.close();
  },
  async 信封() {
    const c = await phone(who.信), p = await open(c); await skip(p); await until(p, { state: "B", skin: "3d" });
    const reads = []; p.on("request", (r) => { if (r.url().endsWith("/read")) reads.push(new URL(r.url()).pathname); });
    const mail = p.getByRole("button", { name: /^老師回覆信封/ }); assert.match(await mail.getAttribute("aria-label"), /4 則未讀回覆.*空間平面與直線/);
    const note = await p.locator(".lb-sticky").innerText(); assert.match(note, /法向量外積算對了！卡住是因為忘記先把兩平行平…/); assert.doesNotMatch(note, /7/);
    // 看不到 400ms 就離開，不算已讀。先切 2D：軟體算圖會卡住主執行緒，計時不準
    const mode = p.locator("#desk-mode"); await mode.click(); await until(p, { skin: "2d" });
    await p.evaluate(async () => { document.querySelector(".d-mail").click(); while (!document.querySelector(".card.teacher")) await new Promise((r) => requestAnimationFrame(r)); history.back(); });
    await until(p, { layer: "desk" }); await sleep(700); assert.deepEqual(reads, []); assert.equal((await who.信.me()).unread, 4); await mode.click(); await until(p, { skin: "3d" });
    await mail.click(); await p.getByRole("heading", { name: "鳩特的補充" }).waitFor(); await p.getByText("還有 3 則未讀").waitFor(); await flat(p, "回覆"); await sleep(700); await shot(p, "d2-reply");
    assert.deepEqual(reads, [`/api/questions/${who.信.q(0)}/read`]); assert.equal((await who.信.me()).unread, 3, "只有打開的那一封變已讀");
    assert.ok(await p.evaluate(() => document.querySelector("#desk").inert), "閱讀時後面的書桌不能誤點");
    await p.keyboard.press("Escape"); await until(p, { layer: "desk" }); await p.getByText("3 則新回覆").waitFor();
    assert.equal(await p.evaluate(() => document.activeElement.className), "d-mail", "關閉後焦點回到信封");
    await mail.click(); await p.locator(".teacher", { hasText: "輔助線方向抓得很準" }).waitFor(); await sleep(800); await p.getByRole("button", { name: "下一則 ▸" }).click(); await p.locator(".teacher", { hasText: "疊合寫得很漂亮" }).waitFor();
    await p.getByText("還有 1 則未讀").waitFor();
    await p.getByRole("button", { name: "全部標為已讀" }).click(); await p.waitForFunction(() => !document.querySelector("#sheet-bar .more")); assert.equal((await who.信.me()).unread, 0);
    await p.getByRole("button", { name: "關閉，回到書桌" }).click(); await until(p, { layer: "desk", state: "A" }); assert.equal(await mail.isVisible(), false);
    // 小黑板：看完只消「新講法」，內容常駐
    const board = p.locator(".d-board"); await p.getByText("★ 新講法").waitFor(); await board.click(); await p.getByText("先提出根號，再對照係數。").waitFor(); await sleep(900);
    await p.getByRole("button", { name: "關閉，回到書桌" }).click(); await until(p, { layer: "desk" }); await p.waitForFunction(() => !document.querySelector(".lb-board .new")); assert.match(await board.innerText(), /三角函數疊合/);
    // 刺蝟：平時安靜，點了浮現 2.2 秒
    const talk = p.locator(".bubble3"); assert.equal(await talk.evaluate((b) => b.classList.contains("on")), false);
    await p.evaluate(() => { const b = document.querySelector(".bubble3"); let t = 0; new MutationObserver(() => { if (b.classList.contains("on")) t ||= performance.now(); else if (t) window.talked = performance.now() - t; }).observe(b, { attributes: true }); });
    await p.getByRole("button", { name: /^陪讀小刺蝟/ }).click(); assert.ok((await talk.innerText()).length > 8); await p.waitForFunction(() => window.talked); const talked = await p.evaluate(() => window.talked); assert.ok(talked > 2100 && talked < 2800, `字卡 ${talked}ms`);
    const lamp = p.getByRole("button", { name: /^檯燈/ }); await lamp.click(); assert.equal(await lamp.getAttribute("aria-pressed"), "false"); await lamp.click();
    await p.getByRole("link", { name: /^我的題目本/ }).click(); await p.locator("a.q-item").first().waitFor(); assert.ok(await p.getByRole("link", { name: "大家的補充" }).isVisible());
    step("信封逐封已讀（停留 400ms 才算）、下一則、全部標已讀；小黑板常駐；刺蝟 2.2 秒；檯燈；題目本"); await c.close();
  },
  async 推播() {
    const c = await phone(who.推), p = await open(c, `#/q/${who.推.q(1)}`);
    await p.getByText("輔助線方向抓得很準").first().waitFor(); const d = await look(p); assert.equal(d.layer, "sheet"); assert.deepEqual(await p.evaluate(() => window.enters), ["none"], "從頭到尾都沒有開門"); assert.equal(await p.locator(".desk-door").isVisible(), false);
    await p.getByText("還有 2 則未讀").waitFor(); await sleep(700); await shot(p, "d3-push"); assert.equal((await who.推.me()).unread, 2);
    assert.equal(await p.evaluate(() => localStorage.getItem("jutor_desk_last_door_date")), null, "不消耗當天的開門動畫");
    await p.goBack(); await until(p, { layer: "desk", state: "B" }); assert.equal(new URL(p.url()).hash, "#/"); await p.getByText("2 則新回覆").waitFor(); assert.ok(await free(p));
    await p.goForward(); await p.getByText("輔助線方向抓得很準").first().waitFor();
    step("推播深連結：直達回覆、不播開門，按返回是書桌"); await c.close();
  },
  async 解題() {
    S.ai.delay = 420;
    const c = await phone(who.解), p = await open(c); await skip(p); await until(p, { state: "B" });
    const send = async () => { const [f] = await Promise.all([p.waitForEvent("filechooser"), p.locator("#desk-shoot").click()]); await f.setFiles(photo); await p.getByRole("button", { name: "就問這題" }).click(); await p.getByRole("button", { name: /^先回書桌/ }).click(); await until(p, { layer: "desk", state: "C" }); };
    await send(); assert.ok(await free(p), "解題時可以再拍下一題"); await p.getByText("AI 正在解這一題").waitFor(); await p.getByText(/鳩特補充了 1 題/).waitFor(); await sleep(500); await shot(p, "d4-solving");
    await send(); await p.getByText("還有 1 題在排隊").waitFor();
    await p.getByText("解好了，點開來看").waitFor({ timeout: 15000 }); S.ai.delay = 20; await sleep(5000);
    await p.locator(".d-task").click(); await p.waitForURL(/#\/q\//); await p.getByRole("heading", { name: "破題點" }).waitFor(); await p.goBack(); await until(p, { layer: "desk" });
    step("解題中先回書桌、連拍下一題、解好從書桌點開"); await c.close();
  },
  async 降級() {
    const check = async (p, why) => { // 2D 版的內容與操作要和 3D 一樣
      await until(p, { skin: "2d", state: "B" }); assert.equal((await look(p)).why, why); assert.ok(await free(p)); assert.match(await p.locator(".lb-sticky").innerText(), /空間平面與直線/);
      assert.ok(await p.locator(".desk-gl").evaluate((g) => getComputedStyle(g).opacity === "0" || getComputedStyle(g).opacity < 0.05).catch(() => true)); await p.waitForFunction(() => document.querySelector("#desk").classList.contains("arted"));
    };
    const visit = async (init) => { const c = await phone(who.平, { init, force: !init }); return [c, await open(c)]; };
    await Promise.all([
      (async () => { const [c, p] = await visit(() => { delete window.WebGL2RenderingContext; }); await check(p, "webgl"); assert.equal(await p.locator("#desk-mode").isVisible(), false); await sleep(400); await shot(p, "d5-desk-2d"); await c.close(); })(),
      (async () => { const [c, p] = await visit(() => { HTMLCanvasElement.prototype.getContext = () => null; }); await check(p, "webgl"); await c.close(); })(),
      (async () => { const [c, p] = await visit(() => Object.defineProperty(navigator, "deviceMemory", { value: 2 })); await check(p, "device"); await c.close(); })(),
      (async () => { // 太慢：每格 90ms，開門中就改 2D，14 天內不再嘗試
        const [c, p] = await visit(() => { window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 90); window.cancelAnimationFrame = clearTimeout; }); await check(p, "slow");
        const days = await p.evaluate(() => (Number(localStorage.getItem("jutor_desk_slow_until")) - Date.now()) / 864e5); assert.ok(days > 13.9 && days <= 14); await p.reload(); await check(p, "device"); await c.close();
      })(),
    ]);
    const [c, p] = await visit(); await skip(p); await until(p, { skin: "3d", state: "B" });
    await p.evaluate(() => document.querySelector(".desk-gl").getContext("webgl2").getExtension("WEBGL_lose_context").loseContext()); await check(p, "lost");
    await p.getByRole("button", { name: /^3D 畫面/ }).click(); await until(p, { skin: "3d" }); await p.getByRole("button", { name: /^3D 畫面/ }).click(); await check(p, "user");
    await p.reload(); await check(p, "user"); await p.locator(".d-mail").click(); await p.getByRole("heading", { name: "鳩特的補充" }).waitFor();
    step("自動降級 2D：沒有 WebGL2、建立失敗、記憶體 2GB、量到太慢、context 遺失；也可以手動切換並記住"); await c.close();
  },
  async 減少動態() {
    const c = await phone(who.靜, { reducedMotion: "reduce" }), p = await open(c); assert.equal((await look(p)).enter, "fade"); assert.equal(await p.locator(".desk-door").isVisible(), false);
    await until(p, { state: "B", skin: "3d" }); await sleep(600);
    const n = () => p.evaluate(() => window.deskBoot.stats().frames.length), a = await n(); await sleep(1500); assert.equal(await n(), a, "靜止時不重畫");
    assert.deepEqual(await p.evaluate(() => document.getAnimations().filter((x) => x.playState === "running").map((x) => x.animationName || x.transitionProperty)), []);
    await p.locator(".d-mail").click(); await p.getByRole("heading", { name: "鳩特的補充" }).waitFor(); await shot(p, "d6-reduced");
    step("減少動態：只有淡入，沒有開門、呼吸與運鏡"); await c.close();
  },
  async 額度() {
    const c = await phone(who.滿), p = await open(c); await until(p, { state: "A" }); assert.ok(await p.getByRole("button", { name: /今天的額度用完了/ }).isDisabled()); assert.ok(await p.getByRole("button", { name: "從相簿選圖" }).isDisabled());
    await until(p, { enter: "done" }); await p.locator(".d-hog").click(); step("額度用完：按鈕說明原因，書桌其他功能照常"); await c.close();
  },
  async 尺寸() {
    const c = await phone(who.量), p = await open(c); await until(p, { enter: "done", state: "B" }); await p.waitForFunction(() => !document.querySelector(".settling"));
    for (const [width, height] of [[320, 568], [360, 560], [360, 640], [390, 664], [430, 932], [844, 390], [1280, 800]]) {
      await p.setViewportSize({ width, height }); const at = `${width}×${height}`; let r;
      for (let k = 0; k < 12 && (!r || r.length); k++) { await sleep(250); r = await p.evaluate(() => { // 每個可點物件都夠大、在畫面內，中心點真的點得到
        const bad = []; for (const b of document.querySelectorAll("#desk button, #desk a")) { const q = b.getBoundingClientRect(); if (!q.width || b.closest(".desk-door")) continue; const hit = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2); if (q.width < 44 || q.height < 44 || q.left < -1 || q.right > innerWidth + 1 || q.bottom > innerHeight + 1 || !b.contains(hit)) bad.push([b.className, Math.round(q.x), Math.round(q.y), Math.round(q.width), Math.round(q.height), hit?.className]); } return bad; }); } // 軟體算圖會讓重新排版晚一點
      assert.deepEqual(r, [], at); await flat(p, at); assert.ok(await free(p), at);
      const small = await p.evaluate(() => [...document.querySelectorAll(".lb.on")].filter((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1).map((n) => n.className)); assert.deepEqual(small, [], `${at} 文字超出紙面`);
    }
    // 靜止時不重畫，省電
    await p.setViewportSize({ width: 390, height: 844 }); await sleep(2500); const n = () => p.evaluate(() => window.deskBoot.stats().frames.length); const a = await n(); await sleep(1200); assert.ok(await n() - a < 30, "書桌靜止時不該持續重畫");
    step("各種螢幕：可點範圍至少 44px、不重疊、文字不溢出；靜止時不持續重畫"); await c.close();
  },
  async 驗收頁() { // demo/ 用靜態伺服器打開就能操作，面板的每個按鈕都要切得過去
    const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }, web = createServer(async (q, r) => { const path = decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html"); try { const b = await readFile(join(ROOT, path)); r.setHeader("Content-Type", type[extname(path)] || "application/octet-stream"); r.end(b); } catch { r.writeHead(404).end(); } });
    await new Promise((ok) => web.listen(0, "127.0.0.1", ok)); const c = await browser.newContext({ ...PHONE, deviceScaleFactor: 1 }); await c.addInitScript(() => localStorage.setItem("jutor_desk_3d", "2d"));
    const p = await c.newPage(); p.setDefaultTimeout(15000); p.on("pageerror", (e) => errors.push(`驗收頁 ${e.message}`)); await p.goto(`http://127.0.0.1:${web.address().port}/demo/?unread=2&enter=warm`); await until(p, { state: "B", enter: "warm" });
    for (const [name, want, text] of [["A 安靜", { state: "A" }], ["B 1 則", { state: "B" }, "1 則新回覆"], ["B 9+", { state: "B" }, "9+ 則新回覆"], ["C 解題中", { state: "C" }, "AI 正在解這一題"], ["D 推播直達", { layer: "sheet" }, "還有 1 則未讀"], ["E 減少動態", { state: "B", enter: "fade" }], ["新學生（全空）", { state: "A" }, "老師的講法會寫在這裡"], ["額度用完", { state: "B" }, "今天的額度用完了，明天再來"], ["完整開門 2.2 秒", { enter: "done", state: "B" }]]) {
      await p.locator("#demo > button").click(); await Promise.all([p.waitForEvent("load"), p.getByRole("button", { name, exact: true }).click()]); await p.waitForFunction(() => window.deskBoot && document.querySelector("#desk")); await until(p, want); if (text) await p.getByText(text).first().waitFor();
    }
    await c.close(); web.closeAllConnections(); web.close(); step("驗收頁：九種狀態都能從面板切換");
  },
};

const only = process.argv.slice(2), names = Object.keys(cases).filter((n) => !only.length || only.includes(n)); let failed = 0;
const run = async (n) => { try { await cases[n](); } catch (e) { failed++; console.error(`not ok - ${n}\n${e.stack}`); let k = 0; for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${OUT}/fail-desk-${n}-${k++}.png` }).catch(() => {}); } };
try {
  // 軟體算圖很吃 CPU，一次跑兩個情境，計時才準
  const queue = [...names]; await Promise.all([0, 1].map(async () => { while (queue.length) await run(queue.shift()); }));
  if (!failed) { assert.deepEqual(errors, []); step("沒有頁面錯誤"); }
} finally { await browser.close(); await S.stop(); }
if (failed) process.exit(1);
