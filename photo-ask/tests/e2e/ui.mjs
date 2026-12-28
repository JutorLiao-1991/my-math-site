// 用 Chromium 走完學生與老師流程並截圖到 tests/e2e/.out/。需要全域的 playwright。
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { ANSWER, PASSWORD, ROOT, VERIFIED, start } from "./harness.mjs";

const { chromium, devices } = createRequire(join(execSync("npm root -g").toString().trim(), "x.js"))("playwright");
const OUT = join(ROOT, "tests/e2e/.out"); mkdirSync(OUT, { recursive: true });
// 精簡版 headless 不支援通知，要用完整的 Chromium
const S = await start(), browser = await chromium.launch({ channel: "chromium" });
const errors = [];
const watch = (page, who) => {
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => errors.push(`${who} ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !/401|404/.test(m.text())) errors.push(`${who} ${m.text()}`); });
  page.on("dialog", (d) => d.accept());
};
const step = (s) => console.log("ok -", s);
try {
  // 老師：登入、建立學生、拿到 QR
  const desk = await browser.newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 2 });
  const T = await desk.newPage(); watch(T, "後台");
  await T.goto(`${S.base}/admin`);
  await T.getByLabel("密碼").fill("wrong"); await T.getByRole("button", { name: "登入" }).click();
  await T.getByText("密碼不對").waitFor();
  await T.getByLabel("密碼").fill(PASSWORD); await T.getByRole("button", { name: "登入" }).click();
  await T.getByRole("heading", { name: "待補充清單" }).waitFor();
  await T.getByRole("link", { name: "學生", exact: true }).click();
  await T.getByRole("button", { name: "新增學生" }).click();
  await T.getByLabel("名稱（用暱稱就好）").fill("小安"); await T.getByLabel(/^年級/).selectOption("七年級");
  await T.getByRole("button", { name: "儲存" }).click();
  const link = await T.getByLabel("個人連結").inputValue();
  assert.match(link, /\/s\/[\w-]{32}\?openExternalBrowser=1$/);
  await T.screenshot({ path: `${OUT}/a1-qr.png` });
  await T.getByRole("button", { name: "關閉" }).click();
  step("後台登入、建立學生、產生 QR");

  await T.getByRole("link", { name: "設定" }).click(); await T.getByLabel(/^背景抽驗比例/).fill("100");
  await T.getByRole("button", { name: "儲存" }).click(); await T.getByText("已儲存").waitFor(); // 示範抽驗，全抽

  // 題目照片：畫一張比 1600 大的圖
  const maker = await browser.newPage({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 2 });
  await maker.setContent(`<body style="margin:0;background:#e9e4d8;font:44px serif;padding:90px;line-height:2">3. 某數的 <span style="display:inline-block;text-align:center;vertical-align:middle;line-height:1.2"><u>&nbsp;3&nbsp;</u><br>4</span> 加 5 等於 14，<br>求某數。`);
  const photo = { name: "p.png", mimeType: "image/png", buffer: await maker.screenshot() }; await maker.close();

  // 學生：說明 → 安裝步驟 → 首頁
  const phone = await browser.newContext({ ...devices["iPhone 13"], locale: "zh-TW" });
  const P = await phone.newPage(); watch(P, "學生");
  await P.goto(S.base); await P.getByText("還不認得你是誰").waitFor(); await P.screenshot({ path: `${OUT}/s0-nolink.png` });
  await P.getByLabel("個人連結").fill(link); await P.getByRole("button", { name: "進入" }).click();
  await P.getByText("鳩特老師看得到你上傳的照片").waitFor(); await P.getByText("Google 不會拿你的內容訓練 AI").waitFor(); await P.screenshot({ path: `${OUT}/s1-consent.png`, fullPage: true });
  await P.getByRole("button", { name: "我知道了，開始使用" }).click();
  await P.getByText("加入主畫面").first().waitFor(); assert.ok(P.url().includes("/s/"), "加入主畫面前網址還帶著個人連結");
  await P.screenshot({ path: `${OUT}/s2-install.png` });
  await P.getByRole("button", { name: /我加好了/ }).click();
  const later = P.getByRole("button", { name: "之後再說" });
  await P.getByRole("button", { name: "拍題目" }).or(later).first().waitFor();
  if (await later.isVisible()) { await P.screenshot({ path: `${OUT}/s3-push.png` }); await later.click(); }
  await P.getByRole("button", { name: "拍題目" }).waitFor();
  assert.equal(new URL(P.url()).pathname, "/", "網址列不留個人連結");
  await P.screenshot({ path: `${OUT}/s4-home.png` });
  step("貼上個人連結、看說明、安裝引導、首頁");

  // 選圖 → 裁切 → 串流
  S.ai.delay = 350;
  S.ai.verify = { ...VERIFIED, beyond_curriculum: true, beyond_tools: ["示範用的超綱工具"] };
  await P.locator('input[type=file]:not([capture])').setInputFiles(photo);
  await P.getByRole("heading", { name: "框出要問的那一題" }).waitFor();
  const h = await P.locator(".h.se").boundingBox();
  await P.mouse.move(h.x + 30, h.y + 30); await P.mouse.down(); await P.mouse.move(h.x - 10, h.y - 40, { steps: 4 }); await P.mouse.up();
  await P.screenshot({ path: `${OUT}/s5-crop.png` });
  await P.getByRole("button", { name: "就問這題" }).click();
  await P.locator("section", { hasText: "題目辨識" }).locator(".katex").first().waitFor();
  assert.ok(await P.getByText("想一下切入點").isVisible(), "題目先出現，破題點還在等");
  await P.screenshot({ path: `${OUT}/s6-stream.png` });
  await P.waitForURL(/#\/q\//);
  await P.getByRole("button", { name: "展開完整解" }).click();
  await P.locator(".answer .katex").waitFor();
  assert.ok(await P.locator(".mfrac").count() > 3); assert.equal(await P.locator(".raw-math").count(), 0);
  await P.getByText("此作法可能超綱，若有疑慮，請私訊鳩特確認").waitFor({ timeout: 15000 });
  await P.screenshot({ path: `${OUT}/s7-answer.png`, fullPage: true });
  const sent = Buffer.from(S.ai.calls[0].body.contents[0].parts[0].inlineData.data, "base64");
  const size = await P.evaluate(async (b) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))])); return [i.width, i.height]; }, sent.toString("base64"));
  assert.ok(Math.max(...size) <= 1600 && Math.max(...size) > 1500, `上傳尺寸 ${size}`);
  step(`裁切、串流、展開解答、背景驗證後出現超綱提醒；上傳 ${size.join("×")}、${(sent.length / 1024) | 0} KB`);

  // 追問與想問鳩特
  S.ai.delay = 20; S.ai.answer = "等式兩邊同時減 5，等號仍然成立，所以剩下 $3/4 x = 9$。";
  await P.getByLabel("追問內容").fill("為什麼可以減 5？"); await P.getByRole("button", { name: "送出追問" }).click();
  await P.locator(".bubble.ai .mfrac").waitFor();
  await P.getByRole("button", { name: "想問鳩特" }).click(); await P.getByLabel("想跟鳩特說什麼").fill("可以畫圖給我看嗎");
  await P.getByRole("button", { name: "送給鳩特" }).click(); await P.getByText("已送給鳩特").waitFor();
  await P.screenshot({ path: `${OUT}/s8-followup.png`, fullPage: true });
  S.ai.answer = ANSWER;
  step("追問、想問鳩特");

  // 老師：待補充 → 詳情 → 補充
  await T.getByRole("link", { name: "待補充" }).click(); await T.getByText("學生說：可以畫圖給我看嗎").waitFor();
  await T.screenshot({ path: `${OUT}/a2-pending.png` });
  await T.locator("a.q-item").first().click();
  await T.getByRole("textbox", { name: "說明" }).fill("把某數想成 4 等份，其中 3 份是 9，所以 1 份是 3，全部是 $4 \\times 3 = 12$。");
  await T.getByLabel("圖片（最多 8 張）").setInputFiles(photo);
  await T.locator(".pics img").waitFor();
  await T.getByLabel("去識別後也分享給試辦群").check();
  await T.locator('img[alt="學生上傳的題目"]').evaluate((i) => i.decode());
  await T.screenshot({ path: `${OUT}/a3-detail.png`, fullPage: true });
  await T.getByRole("button", { name: "送出補充" }).click(); await T.getByText(/已儲存/).waitFor();
  step("老師看詳情並補充");

  // 學生：徽章、讀補充、大家的補充
  await P.getByRole("link", { name: "提問" }).click(); await P.getByText("鳩特補充了 1 題").waitFor();
  assert.equal(await P.locator("#badge").textContent(), "1");
  await P.getByText("鳩特補充了 1 題").click(); await P.getByText("有新補充").waitFor(); await P.screenshot({ path: `${OUT}/s9-list.png` });
  await P.locator("a.q-item").first().click(); await P.getByRole("heading", { name: "鳩特的補充" }).waitFor();
  await P.waitForFunction(() => document.querySelector("#badge").hidden);
  await P.locator('img[alt="鳩特的補充圖片"]').evaluate((i) => i.decode());
  await P.screenshot({ path: `${OUT}/s10-supplement.png` });
  await P.getByRole("link", { name: "大家的補充" }).click(); await P.locator("a.q-item").first().click();
  await P.getByRole("heading", { name: "鳩特的補充" }).waitFor(); assert.ok(!(await P.content()).includes("小安"));
  step("未讀徽章、讀補充後清除、去識別分享");

  // Service Worker 收到推播會跳通知並帶深連結
  await phone.grantPermissions(["notifications"], { origin: S.base });
  const cdp = await phone.newCDPSession(P); let reg = "";
  cdp.on("ServiceWorker.workerRegistrationUpdated", (e) => { reg = e.registrations[0]?.registrationId || reg; });
  await cdp.send("ServiceWorker.enable"); await P.waitForTimeout(300);
  await cdp.send("ServiceWorker.deliverPushMessage", { origin: S.base, registrationId: reg, data: JSON.stringify({ title: "鳩特補充了你的問題", body: "點開看老師的補充說明", url: "/#/q/abc" }) });
  const shown = await P.evaluate(async () => {
    const r = await navigator.serviceWorker.ready;
    for (let i = 0; i < 40; i++) {
      const [x] = await r.getNotifications();
      if (x) return { title: x.title, url: x.data.url };
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return null;
  });
  assert.deepEqual(shown, { title: "鳩特補充了你的問題", url: "/#/q/abc" });
  step("Service Worker 顯示通知並帶深連結");

  for (const [name, file] of [["用量與成本", "a4-usage"], ["設定", "a5-settings"], ["學生", "a6-students"]]) {
    await T.getByRole("link", { name, exact: true }).click(); await T.waitForTimeout(500); await T.screenshot({ path: `${OUT}/${file}.png`, fullPage: true });
  }
  const wide = await P.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(wide <= 0, `手機版橫向溢出 ${wide}px`);
  assert.deepEqual(errors, []);
  step("沒有頁面錯誤，手機版沒有橫向溢出");
} catch (e) {
  console.error(errors); for (const c of browser.contexts()) for (const p of c.pages()) await p.screenshot({ path: `${OUT}/fail-${Date.now()}.png` }).catch(() => {});
  throw e;
} finally { await browser.close(); await S.stop(); }
