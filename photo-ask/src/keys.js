// 學生翻拍詳解：比對答案 → 一致就確認、不一致就認錯並依詳解更正 → 針對看不懂的那一點講解。
import { HttpError, cleanJpeg, clip, json, randomId, readJson, sseStream } from "./util.js";
import { generateJson, imagePart, streamText } from "./gemini.js";
import { KEY_SCHEMA, keyCheckSystem, keyFixSystem, stuckSystem } from "./prompts.js";
import { readUsage } from "./pricing.js";
import { judgeKey, STUCK } from "./trigger.js";
import { addFlag, deleteKey, keysOf, logCall } from "./store.js";

export const KEY_LIMIT = 3; // 每題最多翻拍幾次詳解（看不清楚的不算）
const none = (s) => (/^\s*(無|沒有)?\s*[。.]?\s*$/.test(s) ? "" : s);

export async function photoPart(env, key) {
  const obj = await env.PHOTOS.get(key);
  if (!obj) throw new Error("找不到照片");
  return imagePart(new Uint8Array(await obj.arrayBuffer()));
}

// 給模型的「先前解答」。核對過詳解的，一定附上結果，追問時才不會沿用錯的答案
export const priorAnswer = (q, key) => `題目：${q.recognized}\n\n${q.solution}\n\n答案：${q.answer}${!key ? ""
  : key.verdict === "match" ? "\n\n（已和學生的詳解核對，答案一致。）"
    : `\n\n（更正：以上答案和學生的詳解不一致，以詳解為準。詳解答案：${key.key_answer}\n${key.explanation}）`}`;

const RETAKE = {
  unreadable: "詳解看不太清楚，請靠近一點、拍正再試一次",
  other: "這張好像不是這一題的詳解，請確認後再拍一次",
};

export async function checkKey(env, ctx, student, q, photo) {
  const id = randomId(), photoKey = `k/${id}.jpg`;
  const row = await env.DB.prepare(
    `INSERT INTO answer_keys (id, question_id, photo_key, created_at) SELECT ?1, ?2, ?3, ?4
     WHERE (SELECT COUNT(*) FROM answer_keys WHERE question_id = ?2) < ?5 RETURNING id`,
  ).bind(id, q.id, photoKey, Date.now(), KEY_LIMIT).first();
  if (!row) throw new HttpError(429, `每題最多翻拍 ${KEY_LIMIT} 次詳解，可以按「想問鳩特」`, "limit");

  const sse = sseStream();
  const run = async () => {
    const log = { studentId: student.id, questionId: q.id, model: env.MAIN_MODEL };
    let kind = "key_check", started = Date.now(), verdict = "";
    try {
      await env.PHOTOS.put(photoKey, photo, { httpMetadata: { contentType: "image/jpeg" } });
      await sse.send("start", { id: q.id });
      const original = await photoPart(env, q.photo_key), copy = imagePart(photo);
      const { value, usage, totalMs } = await generateJson(env, {
        model: env.MAIN_MODEL, system: keyCheckSystem, schema: KEY_SCHEMA, timeoutMs: 90_000,
        contents: [{ role: "user", parts: [original, copy, { text: `AI 抄的題目：${q.recognized}\n\nAI 的解答：\n${q.solution}\n\nAI 的答案：${q.answer}` }] }],
      });
      await logCall(env, { ...log, kind, usage, totalMs, ok: true });
      const result = judgeKey(value, q.answer); // 是否一致由程式判定
      if (RETAKE[result]) {
        await deleteKey(env, { id, photo_key: photoKey });
        await sse.send("error", { id: q.id, retake: true, message: RETAKE[result] });
        return await sse.close();
      }
      const keyAnswer = clip(value.key_answer, 1000);
      const steps = (Array.isArray(value.key_steps) ? value.key_steps : []).map((s) => clip(s, 600)).filter(Boolean).slice(0, 30);
      const note = [["和 AI 的差異", value.difference], ["詳解可能有誤", value.key_problem]]
        .map(([k, v]) => [k, none(clip(v, 1000))]).filter(([, v]) => v).map(([k, v]) => `${k}：${v}`).join("\n");
      const saved = await env.DB.prepare(
        "UPDATE answer_keys SET status = 'done', verdict = ?2, key_answer = ?3, steps = ?4, teacher_note = ?5 WHERE id = ?1 RETURNING id",
      ).bind(id, result, keyAnswer, JSON.stringify(steps), note).first();
      if (!saved) { await env.PHOTOS.delete(photoKey); throw new Error("題目在比對時被刪除"); }
      verdict = result;
      if (verdict === "mismatch") await addFlag(env, q.id, "key_mismatch"); // 先交給老師，更正講解失敗也不會漏
      await sse.send("verdict", { verdict, key_answer: keyAnswer });

      if (verdict === "mismatch") {
        kind = "key_fix"; started = Date.now();
        let text = "";
        const fix = await streamText(env, {
          model: env.MAIN_MODEL, system: keyFixSystem(student.grade),
          contents: [
            { role: "user", parts: [original, { text: "請解這一題。" }] },
            { role: "model", parts: [{ text: priorAnswer(q) }] },
            { role: "user", parts: [copy, { text: `這是詳解。詳解的答案是：${keyAnswer}\n詳解步驟：\n${steps.join("\n") || "（只有答案，沒有步驟）"}\n\n請更正並重新講解。` }] },
          ],
        }, async (t) => { text += t; await sse.send("delta", { s: "explanation", t }); });
        await env.DB.prepare("UPDATE answer_keys SET explanation = ?2 WHERE id = ?1").bind(id, text.trim()).run();
        await logCall(env, { ...log, kind, ...fix, ok: true });
      }
      await sse.send("done", { id: q.id });
    } catch (e) {
      console.error("比對詳解失敗", q.id, e.message);
      await logCall(env, { ...log, kind, usage: e.usage || readUsage(), totalMs: Date.now() - started, ok: false });
      if (verdict) await sse.send("done", { id: q.id }); // 對錯已經確定並存檔，只是少了更正講解，頁面會說明
      else {
        await deleteKey(env, { id, photo_key: photoKey });
        await sse.send("error", { id: q.id, message: "AI 暫時沒有回應，請再拍一次" });
      }
    }
    await sse.close();
  };
  ctx.waitUntil(run());
  return sse.response;
}

function readMark(m) {
  if (!m) return null;
  const v = [m.x, m.y, m.w, m.h].map(Number);
  const [x, y, w, h] = v;
  if (!v.every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.001 || y + h > 1.001) throw new HttpError(400, "圈選範圍不對");
  return w > 0.98 && h > 0.98 ? null : { x, y, w, h }; // 整張都框等於沒圈
}

// 「詳解有哪邊看不懂嗎？」選了「都懂了」就結案；其他交給 talk 串流講解
export async function stuck(request, env, student, q, talk) {
  const [key] = await keysOf(env, q.id);
  if (!key) throw new HttpError(409, "請先翻拍詳解");
  const b = await readJson(request);
  if (b.choice === "got_it") {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare("UPDATE answer_keys SET closed_at = ?2 WHERE id = ?1").bind(key.id, now),
      env.DB.prepare("UPDATE questions SET student_state = 'understood' WHERE id = ?").bind(q.id),
      env.DB.prepare("UPDATE flags SET resolved_at = ?2 WHERE question_id = ?1 AND reason IN ('confused','doubt') AND resolved_at IS NULL").bind(q.id, now),
    ]);
    return json({ closed: true, answer: key.key_answer || q.answer });
  }
  if (!Object.hasOwn(STUCK, b.choice)) throw new HttpError(400, "請選一個看不懂的地方");
  const mark = readMark(b.mark), note = clip(b.text, 500);
  const step = Number.isInteger(b.step) ? key.steps[b.step] : undefined;
  if (b.choice === "other" && !note && !mark && !step) throw new HttpError(400, "請寫下、點選或圈出看不懂的地方");
  const text = [STUCK[b.choice], step && `詳解第 ${b.step + 1} 步：${step}`, note].filter(Boolean).join("\n");
  const box = mark && [mark.y, mark.x, mark.y + mark.h, mark.x + mark.w].map((v) => Math.round(Math.min(v, 1) * 1000));
  return talk({
    kind: "stuck", text, mark, key, system: stuckSystem(student.grade), withKeyPhoto: true,
    prompt: box ? `${text}\n（學生在詳解照片上圈出的範圍：[${box.join(", ")}]）` : text,
  });
}
