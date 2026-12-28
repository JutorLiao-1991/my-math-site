// 唯一會碰到 GEMINI_API_KEY 的檔案。要換供應商時，只要改這裡的 streamText / generateJson。
import { b64 } from "./util.js";
import { readUsage } from "./pricing.js";

export class AiError extends Error {
  constructor(message, { retryable = false, usage = readUsage() } = {}) {
    super(message); this.retryable = retryable; this.usage = usage;
  }
}

export const imagePart = (bytes) => ({ inlineData: { mimeType: "image/jpeg", data: b64(bytes) } });

async function call(env, model, method, body, signal) {
  if (!env.GEMINI_API_KEY) throw new AiError("尚未設定 GEMINI_API_KEY");
  // GEMINI_BASE_URL 只有本機測試會設，用來指到假的 Gemini
  const base = env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
  let res;
  try {
    res = await fetch(`${base}/v1beta/models/${model}:${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body, signal,
    });
  } catch (e) {
    throw new AiError(`連不上 Gemini：${e.name}`, { retryable: e.name !== "TimeoutError" });
  }
  if (!res.ok) {
    const detail = (await res.text().catch(() => "")).slice(0, 300);
    throw new AiError(`Gemini ${res.status}：${detail}`, { retryable: res.status === 429 || res.status >= 500 });
  }
  return res;
}

const textOf = (chunk) =>
  (chunk.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || "").join("");

function checkFinish(chunk, reason, usage) {
  const block = chunk?.promptFeedback?.blockReason;
  if (block) throw new AiError(`內容被擋下：${block}`, { usage });
  if (reason && reason !== "STOP") throw new AiError(`回答沒有完成：${reason}`, { usage });
}

// 思考 token 也算在 maxOutputTokens 裡，給太少會在思考時就用完、完全沒有答案。
// 實測 2048 有題目被截斷；16384 是它的 8 倍，以每秒 200 token 估約 82 秒寫滿，仍在 120 秒逾時內。
// 這是上限不是用量，一般題目不會因此變貴；最壞情況單題輸出約 US$0.12。
export const ANSWER_TOKENS = 16384;

// 逐段回呼 onText；回傳用量與首字時間。還沒吐出任何字之前遇到暫時性錯誤會自動重試一次。
export async function streamText(env, { model, system, contents, maxOutputTokens = ANSWER_TOKENS, timeoutMs = 120_000 }, onText) {
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { maxOutputTokens },
  });
  const started = Date.now();
  const signal = AbortSignal.timeout(timeoutMs);
  let res;
  try {
    res = await call(env, model, "streamGenerateContent?alt=sse", body, signal);
  } catch (e) {
    if (!e.retryable) throw e;
    await new Promise((r) => setTimeout(r, 600));
    res = await call(env, model, "streamGenerateContent?alt=sse", body, signal);
  }
  let usage = readUsage(), firstMs = null, reason = "", last = null, buf = "";
  const handle = async (line) => {
    if (!line.startsWith("data:")) return;
    const raw = line.slice(5).trim();
    if (!raw || raw === "[DONE]") return;
    last = JSON.parse(raw);
    if (last.error) throw new AiError(`Gemini：${last.error.message || last.error.code}`, { usage });
    if (last.usageMetadata) usage = readUsage(last.usageMetadata);
    reason = last.candidates?.[0]?.finishReason || reason;
    const text = textOf(last);
    if (text) { firstMs ??= Date.now() - started; await onText(text); }
  };
  try {
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      for (const line of lines) await handle(line);
    }
    await handle(buf);
  } catch (e) {
    throw e instanceof AiError ? e : new AiError(`串流中斷：${e.message}`, { usage });
  }
  checkFinish(last, reason, usage);
  if (firstMs === null || !reason) throw new AiError("Gemini 沒有回完整內容", { usage });
  return { usage, firstMs, totalMs: Date.now() - started };
}

export async function generateJson(env, { model, system, contents, schema, maxOutputTokens = ANSWER_TOKENS, timeoutMs }) {
  const started = Date.now();
  const res = await call(env, model, "generateContent", JSON.stringify({
    systemInstruction: { parts: [{ text: system }] },
    contents,
    generationConfig: { maxOutputTokens, responseFormat: { text: { mimeType: "APPLICATION_JSON", schema } } },
  }), AbortSignal.timeout(timeoutMs));
  let data;
  try { data = await res.json(); } catch (e) { throw new AiError(`讀取回應失敗：${e.name}`); }
  const usage = readUsage(data.usageMetadata);
  checkFinish(data, data.candidates?.[0]?.finishReason, usage);
  try {
    return { value: JSON.parse(textOf(data)), usage, totalMs: Date.now() - started };
  } catch {
    throw new AiError("驗證結果不是 JSON", { usage });
  }
}
