// 啟動真的 wrangler dev（workerd ＋ 本機 D1/R2），配上假的 Gemini 與假的推播伺服器。不連外、不需要任何金鑰。
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { b64url } from "../../src/util.js";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const PASSWORD = "假的後台密碼-only-for-tests";
export const FAKE_KEY = "FAKE-GEMINI-KEY-FOR-TESTS";
const WRANGLER = join(ROOT, "node_modules/.bin/wrangler");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const listen = (s) => new Promise((r) => s.listen(0, "127.0.0.1", () => r(s.address().port)));
const freePort = async () => { const s = createServer(); const p = await listen(s); await new Promise((r) => s.close(r)); return p; };

export const ANSWER = `===題目===
某數的 $\\dfrac{3}{4}$ 加 5 等於 14，求某數。
===破題===
把某數設成 $x$，先寫出等式。
===解答===
1. 列式：$\\dfrac{3}{4}x + 5 = 14$
2. 兩邊減 5：$\\dfrac{3}{4}x = 9$
3. 兩邊乘以 $\\dfrac{4}{3}$：$$x = 9 \\times \\dfrac{4}{3} = 12$$
===答案===
$x = 12$
===資料===
{"readable": true, "subject": "math", "topic": "一元一次方程式", "beyond": false, "confidence": "high", "check": "pass", "choice": {"kind": "none", "options": [], "picked": []}, "unclear": [], "missing": [], "types": []}`;
export const KEY = { readable: true, same_question: true, key_answer: "$12$", key_steps: ["由題意 $\\dfrac{3}{4}x = 14 - 5$", "$x = 9 \\div \\dfrac{3}{4} = 12$"], equal: true, difference: "無", key_problem: "無" };
// 換掉主答的結構化訊號，模擬各種不確定
export const answerWith = (meta, text = ANSWER) => text.replace(/\{"readable.*$/s, (m) => JSON.stringify({ ...JSON.parse(m), ...meta }));
export const VERIFIED = { own_answer: "$x=12$", recognition_ok: true, answer_match: true, solution_valid: true, beyond_curriculum: false, beyond_tools: [], note: "無" };
// 這組假用量剛好落在 Jutor 實測的每題約 NT$0.34
export const MAIN_USAGE = { promptTokenCount: 1500, candidatesTokenCount: 500, thoughtsTokenCount: 620 };
export const VERIFY_USAGE = { promptTokenCount: 1900, candidatesTokenCount: 150, thoughtsTokenCount: 850 };

export async function start({ extraVars = "" } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "photo-ask-"));
  // 每個測試可以改這些值來模擬 Gemini 的行為
  const ai = { answer: ANSWER, verify: VERIFIED, key: KEY, fix: "我在移項時把 5 加錯邊。\n1. 兩邊減 5\n2. 得 $x = 12$", stuck: "因為要讓 $x$ 單獨留下，所以兩邊除以 $\\dfrac{3}{4}$。", failFix: false, failKey: false, delay: 60, chunks: 10, fail: 0, failVerify: false, finish: "STOP", calls: [] };
  const gemini = createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c;
    const body = JSON.parse(raw), stream = req.url.includes("streamGenerateContent");
    ai.calls.push({ url: req.url, key: req.headers["x-goog-api-key"], body });
    const system = body.systemInstruction.parts[0].text, isKey = Boolean(body.generationConfig.responseFormat?.text.schema.properties.key_answer);
    const isFix = system.includes("不一致，系統已經"), answer = isFix ? ai.fix : system.includes("指出自己看不懂的地方") ? ai.stuck : ai.answer;
    if (isFix && ai.failFix) { res.writeHead(400).end("{}"); return; }
    if (stream ? ai.fail-- > 0 : isKey ? ai.failKey : ai.failVerify) { res.writeHead(503).end('{"error":{"message":"overloaded"}}'); return; }
    if (stream && ai.fail < 0) ai.fail = 0;
    if (!stream) {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(isKey ? ai.key : ai.verify) }] }, finishReason: "STOP" }], usageMetadata: VERIFY_USAGE }));
      return;
    }
    res.setHeader("Content-Type", "text/event-stream");
    const size = Math.ceil(answer.length / ai.chunks);
    for (let i = 0; i < answer.length; i += size) {
      const last = i + size >= answer.length;
      res.write(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: answer.slice(i, i + size) }] }, ...(last && { finishReason: ai.finish }) }], usageMetadata: MAIN_USAGE })}\r\n\r\n`);
      await sleep(ai.delay);
    }
    res.end();
  });
  const push = { status: 201, got: [] };
  const pushServer = createServer(async (req, res) => {
    const parts = []; for await (const c of req) parts.push(c);
    push.got.push({ url: req.url, headers: req.headers, body: Buffer.concat(parts) });
    res.writeHead(push.status).end();
  });
  const geminiPort = await listen(gemini), pushPort = await listen(pushServer), port = await freePort(), inspector = await freePort();
  const pushOrigin = `http://127.0.0.1:${pushPort}`;

  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
  const vapidPublic = b64url(new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey)));
  const vapidPrivate = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d;
  const envFile = join(dir, "vars");
  writeFileSync(envFile, `GEMINI_API_KEY=${FAKE_KEY}\nGEMINI_BASE_URL=http://127.0.0.1:${geminiPort}\nADMIN_PASSWORD="${PASSWORD}"\nVAPID_PUBLIC_KEY=${vapidPublic}\nVAPID_PRIVATE_KEY=${vapidPrivate}\nPUSH_TEST_ORIGIN=${pushOrigin}\n${extraVars}`);

  const env = { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false", NO_COLOR: "1" };
  const state = ["--local", "--persist-to", join(dir, "state")];
  const wrangler = (...a) => execFileSync(WRANGLER, a, { cwd: ROOT, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  wrangler("d1", "migrations", "apply", "jutor-photo-ask", ...state);
  const child = spawn(WRANGLER, ["dev", ...state, "--port", String(port), "--ip", "127.0.0.1", "--inspector-port", String(inspector), "--env-file", envFile, "--test-scheduled", "--show-interactive-dev-session=false"], { cwd: ROOT, env, detached: true });
  let log = ""; child.stdout.on("data", (d) => { log += d; }); child.stderr.on("data", (d) => { log += d; });
  const base = `http://localhost:${port}`;
  const stop = async () => {
    try { process.kill(-child.pid, "SIGTERM"); } catch { /* 已經結束 */ }
    gemini.closeAllConnections(); gemini.close(); pushServer.closeAllConnections(); pushServer.close();
    await sleep(500); rmSync(dir, { recursive: true, force: true });
  };
  for (let i = 0; ; i++) {
    try { if ((await fetch(`${base}/api/me`)).status === 401) break; } catch { /* 還沒起來 */ }
    if (i > 120) { await stop(); throw new Error(`wrangler dev 起不來：\n${log}`); }
    await sleep(250);
  }
  return {
    base, ai, push, pushOrigin, vapidPublic, log: () => log,
    sql: (q) => JSON.parse(wrangler("d1", "execute", "jutor-photo-ask", ...state, "--json", "--command", q))[0].results,
    cron: async (c) => { const r = await fetch(`${base}/cdn-cgi/local/scheduled?cron=${encodeURIComponent(c)}`); if (!r.ok) throw new Error(`cron ${r.status}`); await r.text(); },
    stop,
  };
}

// 最小的 JPEG 外殼，內含假的 GPS EXIF
const seg = (m, data) => [0xff, m, (data.length + 2) >> 8, (data.length + 2) & 255, ...data];
export const JPEG = Uint8Array.from([0xff, 0xd8, ...seg(0xe1, [...Buffer.from("Exif\0\0GPSLatitude=25.03")]), ...seg(0xdb, [1]), ...seg(0xda, [1]), 1, 2, 3, 0xff, 0xd9]);

export async function readSse(res) {
  const events = [], t0 = performance.now(), dec = new TextDecoder();
  let buf = "";
  for await (const c of res.body) {
    buf += dec.decode(c, { stream: true });
    const blocks = buf.split("\n\n"); buf = blocks.pop();
    for (const b of blocks) events.push({ at: performance.now() - t0, event: /^event: (.*)$/m.exec(b)[1], data: JSON.parse(/^data: (.*)$/m.exec(b)[1]) });
  }
  return events;
}
export { sleep };
