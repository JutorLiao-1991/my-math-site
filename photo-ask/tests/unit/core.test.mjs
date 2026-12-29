// 不需要安裝任何套件：node --test tests/unit/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { costUsd, DAILY_CAP, feePlan, priceOf, readUsage } from "../../src/pricing.js";
import { SectionParser } from "../../src/sections.js";
import { b64, b64url, cleanJpeg, taipeiDay, unb64url } from "../../src/util.js";
import { allowedEndpoint, encryptPayload, vapidHeader } from "../../src/webpush.js";
import { mainSystem } from "../../src/prompts.js";
import { isSubject, SUBJECTS } from "../../public/subjects.js";
import { compareAnswers, judgeAnswer, judgeKey, levelOf, sameQuestion, soundsDoubtful } from "../../src/trigger.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} ≠ ${b}`);

test("成本：輸入、輸出、思考分開計，思考收輸出價", () => {
  const usage = readUsage({ promptTokenCount: 1500, candidatesTokenCount: 400, thoughtsTokenCount: 100 });
  assert.deepEqual(usage, { input: 1500, output: 400, think: 100 });
  near(costUsd("gemini-3.6-flash", usage), (1500 * 1.5 + 500 * 7.5) / 1e6);
});

test("成本：一律用 2027-01-01 起的正式牌價；日後漲價可加生效日", () => {
  const u = { input: 1e6, output: 5e5, think: 5e5 };
  for (const at of [Date.UTC(2026, 11, 28), Date.UTC(2027, 0, 1)]) near(costUsd("gemini-3.6-flash", u, at), 1.5 + 7.5);
  const table = { m: [{ from: "2026-01-01", input: 1 }, { from: "2027-01-01", input: 2 }] };
  assert.equal(priceOf("m", Date.UTC(2026, 11, 31, 23, 59), table).input, 1);
  assert.equal(priceOf("m", Date.UTC(2027, 0, 1), table).input, 2);
  assert.equal(priceOf("沒有這個模型"), null);
});

test("分段：標記被切在任何位置都解析得一樣", () => {
  const raw = "===題目===\n解 $x=1$\n===破題===\n移項\n===解答===\n1. 得 $x=1$\n===答案===\n$x=1$\n===資料===\n{\"readable\": true, \"topic\": \"一元一次\", \"beyond\": false}";
  for (let size = 1; size <= raw.length; size++) {
    const got = {};
    const p = new SectionParser((s, t) => { got[s] = (got[s] || "") + t; });
    for (let i = 0; i < raw.length; i += size) p.push(raw.slice(i, i + size));
    const o = p.end();
    assert.equal(o.recognized, "解 $x=1$");
    assert.equal(o.hint, "移項");
    assert.equal(o.solution, "1. 得 $x=1$");
    assert.equal(o.answer, "$x=1$");
    assert.deepEqual(o.meta, { readable: true, topic: "一元一次", beyond: false });
    for (const k of ["recognized", "hint", "solution", "answer"]) assert.equal(got[k].trim(), o[k]);
    assert.ok(!JSON.stringify(got).includes("=="), "標記不會漏到畫面上");
    assert.equal(got.meta, undefined);
  }
});

test("分段：模型沒照格式時內容仍保留成解答", () => {
  const p = new SectionParser(() => {});
  p.push("答案是 3");
  assert.equal(p.end().solution, "答案是 3");
});

const seg = (m, data) => [0xff, m, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
test("照片：EXIF、GPS、註解被移除，影像資料不變", () => {
  const exif = [...Buffer.from("Exif\0\0GPSLatitude")];
  const tail = [...seg(0xda, [1, 2]), 9, 8, 7, 0xff, 0xd9];
  const out = cleanJpeg(Uint8Array.from([0xff, 0xd8, ...seg(0xe0, [1]), ...seg(0xe1, exif), ...seg(0xfe, [5]), ...seg(0xdb, [3]), ...tail]));
  assert.deepEqual([...out], [0xff, 0xd8, ...seg(0xe0, [1]), ...seg(0xdb, [3]), ...tail]);
  for (const bad of [[], [0x89, 0x50, 0x4e, 0x47, 0], [0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0]]) {
    assert.throws(() => cleanJpeg(Uint8Array.from(bad)), /照片格式不對/);
  }
});

test("推播加密：符合 RFC 8291 附錄的官方向量", async () => {
  const out = await encryptPayload("When I grow up, I want to be a watermelon",
    "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", "BTBZMqHH6r4Tts7J_aSIgg", {
      privateKey: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
      publicKey: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
      salt: "DGv6ra1nlYgDCS1FRnbzlw",
    });
  assert.equal(b64url(out), "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN");
});

test("推播 VAPID：簽章用公開金鑰驗得過，aud 是推播主機", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const publicKey = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const h = await vapidHeader("https://fcm.googleapis.com/fcm/send/x", { publicKey, privateKey: d, subject: "https://example.com" });
  const [, head, body, sig, k] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(h);
  assert.equal(k, publicKey);
  assert.ok(await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, pair.publicKey, unb64url(sig), Buffer.from(`${head}.${body}`)));
  assert.equal(JSON.parse(Buffer.from(body, "base64url")).aud, "https://fcm.googleapis.com");
});

test("推播：只接受瀏覽器廠商的主機", () => {
  for (const ok of ["https://fcm.googleapis.com/fcm/send/a", "https://web.push.apple.com/x", "https://updates.push.services.mozilla.com/x"]) assert.ok(allowedEndpoint({}, ok));
  for (const no of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.test/x", "https://evil.test/", "https://fcm.googleapis.com:8443/x", "http://127.0.0.1/", undefined]) assert.ok(!allowedEndpoint({}, no));
});

test("工具：台灣日期與大檔 base64", () => {
  assert.equal(taipeiDay(Date.UTC(2026, 11, 26, 16, 0)), "2026-12-27");
  const big = crypto.getRandomValues(new Uint8Array(65000));
  assert.equal(b64(big), Buffer.from(big).toString("base64"));
});

test("提示詞：要求繁中、直式分數與年級範圍", () => {
  const p = mainSystem("八年級");
  for (const s of ["繁體中文", "\\dfrac", "八年級", "108 課綱"]) assert.ok(p.includes(s), s);
});

test("機密：設定檔與前端都沒有金鑰，前端也不提 Gemini 端點", () => {
  const root = new URL("../../", import.meta.url);
  const toml = readFileSync(new URL("wrangler.toml", root), "utf8");
  assert.doesNotMatch(toml, /^\s*(GEMINI_API_KEY|ADMIN_PASSWORD|VAPID_PRIVATE_KEY)\s*=/m);
  for (const f of ["app.js", "admin.js", "common.js", "subjects.js", "sw.js", "index.html", "admin.html"]) {
    assert.doesNotMatch(readFileSync(new URL(`public/${f}`, root), "utf8"), /AIza|generativelanguage|GEMINI_API_KEY\s*=/);
  }
});

// ---------- 算式渲染 ----------
vm.runInThisContext(readFileSync(new URL("../../public/vendor/katex/katex.min.js", import.meta.url), "utf8")); // 和瀏覽器一樣當一般 script 載入
const { renderText, verticalFractions } = await import("../../public/render.js");

test("分數：斜線一律改直式", () => {
  const cases = {
    "3/4": "\\dfrac{3}{4}", "x/2+1": "\\dfrac{x}{2}+1", "(x+1)/(x-1)": "\\dfrac{x+1}{x-1}", "\\sqrt{3}/2": "\\dfrac{\\sqrt{3}}{2}",
    "\\pi/6": "\\dfrac{\\pi}{6}", "x^2/9": "\\dfrac{x^2}{9}", "2\\pi/3": "\\dfrac{2\\pi}{3}",
    "\\text{60 km/h}": "\\text{60 km/h}", "\\dfrac{1}{2}": "\\dfrac{1}{2}",
  };
  for (const [a, b] of Object.entries(cases)) assert.equal(verticalFractions(a), b);
});

test("渲染：文字裡的 3/4 變直式，日期不動", () => {
  const h = renderText("剩下 3/4 桶，日期 2026/12/27");
  assert.match(h, /class="mfrac"/);
  assert.ok(h.includes("2026/12/27"));
  assert.equal((h.match(/class="mfrac"/g) || []).length, 1);
});

test("渲染：模型輸出的 HTML 不會執行", () => {
  const h = renderText('<img src=x onerror=alert(1)> **粗** $\\href{javascript:alert(1)}{x}$ $<script>$ \u0001I0\u0001');
  assert.ok(!/<img|<script|href="javascript/.test(h));
  assert.ok(h.includes("&lt;img") && h.includes("<strong>粗</strong>"));
});

test("渲染：壞掉的 LaTeX 顯示原文；串流中沒收完的算式先藏起來", () => {
  assert.match(renderText("$\\frac{1$"), /raw-math/);
  assert.equal(renderText("得到 $\\dfrac{1}{", true), "<p>得到 …</p>");
});

const SURE = { confidence: "high", check: "pass", choice: { kind: "none", options: [], picked: [] }, unclear: [], missing: [], types: [] };
const judge = (meta, text = "解 $x + 1 = 3$") => { const r = judgeAnswer({ ...SURE, ...meta }, text).map((x) => x.reason); return [levelOf(r), r]; };
const single = (picked, kind = "single") => ({ choice: { kind, options: ["A", "B", "C", "D"], picked } });

test("觸發：硬觸發的每一種情況", () => {
  for (const [meta, reason] of [
    [{ check: "fail" }, "check_failed"], [single([]), "choice_none"], [single(["E"]), "choice_none"], [single([], "multi"), "choice_none"],
    [single(["A", "C"]), "choice_many"], [{ unclear: ["第二個數字像 1 也像 7"] }, "unclear"], [{ missing: ["沒拍到圖"] }, "missing"],
  ]) { const [level, r] = judge(meta); assert.equal(level, "hard", reason); assert.ok(r.includes(reason), `${reason}：${r}`); }
  assert.ok(judge({}, "邊長（看不清楚）公分")[1].includes("unclear"), "模型沒回報，題目文字也看得出來");
  assert.equal(levelOf(["uncertain", "mismatch"]), "hard");
});

test("觸發：軟觸發與不打擾；欄位缺漏時當成沒把握，不會默默放過", () => {
  for (const [meta, text, reason] of [
    [{ confidence: "medium" }, undefined, "uncertain"], [{ types: ["figure"] }, undefined, "figure"], [{}, "如圖，求角度", "figure"],
    [{}, "(1) 求 a (2) 求 b", "multipart"], [{}, "四捨五入到整數", "rounding"], [{ check: "none" }, "試證 a = b", "proof"],
  ]) assert.deepEqual(judge(meta, text), ["soft", [reason]]);
  for (const meta of [{}, single(["B"]), single(["A", "C"], "multi")]) assert.deepEqual(judge(meta), ["none", []]);
  assert.deepEqual(judge(single(["A"]), "(1) 甲 (2) 乙"), ["none", []], "選項不是小題");
  assert.deepEqual(judgeAnswer({}, "").map((r) => r.reason), ["uncertain"]);
  assert.doesNotThrow(() => judgeAnswer({ choice: "x", unclear: 3, types: null }, ""));
});

test("觸發：質疑語氣與重複問同一題", () => {
  for (const t of ["答案好像不對", "你是不是算錯", "課本寫 13", "我跟同學算的不一樣，老師說是 5"]) assert.ok(soundsDoubtful(t), t);
  for (const t of ["為什麼可以減 5？", "第二步看不懂", "這個公式是什麼"]) assert.ok(!soundsDoubtful(t), t);
  const q = "某數的 $\\dfrac{3}{4}$ 加 5 等於 14，求某數。";
  assert.ok(sameQuestion(q, "某數的 $\\frac{3}{4}$ 加 5 等於 14，求某數"));
  assert.ok(!sameQuestion(q, q.replace("14", "17")), "數字不同就是不同題");
  assert.ok(!sameQuestion("x+1=2", "x+1=2"), "太短不判斷");
});

test("對答案：程式能確定的不看模型，寫法不同的才交給模型", () => {
  for (const [a, b, want] of [
    ["$x = 12$", "12", true], ["$\\dfrac{3}{4}$", "0.75", true], ["$-\\dfrac{1}{2}$", "$\\dfrac{-1}{2}$", true], ["(A)(C)", "C、A", true], ["(3)", "3", true],
    ["$x=12$", "$x=13$", false], ["(A)", "(B)", false], ["(3)", "12", null], ["3.14", "3.142", null], ["12 公分", "12", null], ["$2\\sqrt{3}$", "$\\sqrt{12}$", null],
  ]) assert.equal(compareAnswers(a, b), want, `${a} 對 ${b}`);
  const key = { readable: true, same_question: true, key_answer: "13", equal: true };
  assert.equal(judgeKey(key, "12"), "mismatch", "模型說一致也不算");
  assert.equal(judgeKey({ ...key, key_answer: "$\\sqrt{12}$" }, "$2\\sqrt{3}$"), "match");
  assert.equal(judgeKey({ ...key, readable: false }, "12"), "unreadable");
  assert.equal(judgeKey({ ...key, same_question: false }, "12"), "other");
});

test("月費試算：每題 NT$0.34、月費 500、每天 20 題", () => {
  const p = feePlan({ feeTwd: 500, usdTwd: 32, usd: 0.01065 * 10, questions: 10, dailyLimit: DAILY_CAP, days: 30 });
  near(p.per_question_twd, 0.3408); near(p.cost_twd, 3.408); near(p.margin_twd, 496.592); near(p.full_month_twd, 204.48);
  assert.equal(p.breakeven_questions, 1467); assert.equal(DAILY_CAP, 20);
  const empty = feePlan({ feeTwd: 500, usdTwd: 32, usd: 0, questions: 0, dailyLimit: 20, days: 30 });
  assert.deepEqual([empty.per_question_twd, empty.full_month_twd, empty.breakeven_questions, empty.share], [null, null, null, 0]);
});

test("科目：程式、資料庫、提示詞都是同樣五科", () => {
  const root = new URL("../../", import.meta.url), keys = Object.keys(SUBJECTS);
  assert.deepEqual(Object.values(SUBJECTS), ["數學", "物理", "化學", "生物", "地球科學"]);
  const checks = [...readFileSync(new URL("migrations/0002_teacher_console.sql", root), "utf8").matchAll(/subject IN \(([^)]+)\)/g)];
  assert.equal(checks.length, 3);
  for (const [, list] of checks) assert.deepEqual(list.replaceAll("'", "").split(","), keys);
  for (const [k, v] of Object.entries(SUBJECTS)) assert.ok(mainSystem("").includes(`${k}（${v}）`), k);
  for (const bad of ["other", "english", "toString", "", null, undefined, ["math"]]) assert.ok(!isSubject(bad), String(bad));
});

test("離線外殼：學生端載入的模組都有快取", () => {
  const read = (f) => readFileSync(new URL(`../../public/${f}`, import.meta.url), "utf8"), shell = read("sw.js").match(/SHELL = \[(.*?)\]/)[1];
  for (const [, f] of read("app.js").matchAll(/from "(\/[^"]+)"/g)) assert.ok(shell.includes(`"${f}"`), f);
});
