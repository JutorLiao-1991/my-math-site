// 背景驗證：隨機抽驗，加上 AI 自評不確定的題目。在主答送完後馬上在 waitUntil 跑一次；Workers 只給 30 秒，沒跑完的由 Cron 補跑，最多三次。
import { generateJson, imagePart } from "./gemini.js";
import { VERIFY_SCHEMA, verifySystem } from "./prompts.js";
import { addFlag, addSignals, deleteKey, deleteQuestions, getSettings, logCall, refundQuota } from "./store.js";
import { readUsage } from "./pricing.js";
import { taipeiDay } from "./util.js";

const MAX_ATTEMPTS = 3;
const STALE_MS = 3 * 60_000;

export async function verifyQuestion(env, id, timeoutMs) {
  const now = Date.now();
  // 搶占：同一題同時只有一個執行者
  const q = await env.DB.prepare(
    `UPDATE questions SET verify_status = 'running', verify_started_at = ?2, verify_attempts = verify_attempts + 1
     WHERE id = ?1 AND verify_attempts < ?3
       AND (verify_status = 'pending' OR (verify_status = 'running' AND verify_started_at < ?4))
     RETURNING *, (SELECT grade FROM students WHERE id = student_id) AS grade`,
  ).bind(id, now, MAX_ATTEMPTS, now - STALE_MS).first();
  if (!q) return;
  const log = { studentId: q.student_id, questionId: id, kind: "verify", model: env.VERIFY_MODEL };
  try {
    const photo = await env.PHOTOS.get(q.photo_key);
    if (!photo) throw new Error("找不到照片");
    const { value: v, usage, totalMs } = await generateJson(env, {
      model: env.VERIFY_MODEL,
      system: verifySystem(q.grade),
      schema: VERIFY_SCHEMA,
      timeoutMs,
      contents: [{ role: "user", parts: [
        imagePart(new Uint8Array(await photo.arrayBuffer())),
        { text: `以下是要覆核的 AI 解答。\n【AI 抄的題目】\n${q.recognized}\n【AI 解答】\n${q.solution}\n【AI 答案】\n${q.answer}` },
      ] }],
    });
    await logCall(env, { ...log, usage, totalMs, ok: true });
    // 缺欄位一律當成沒通過，寧可多請老師看一眼
    const ok = v.recognition_ok === true && v.answer_match === true && v.solution_valid === true;
    const beyond = v.beyond_curriculum === true;
    await env.DB.prepare(
      "UPDATE questions SET verify_status = 'done', verify_ok = ?2, verify_beyond = ?3, verify_json = ?4 WHERE id = ?1",
    ).bind(id, ok ? 1 : 0, beyond ? 1 : 0, JSON.stringify(v)).run();
    if (!ok) {
      await addFlag(env, id, "mismatch");
      await addSignals(env, id, [{ reason: "mismatch" }]); // 升級成硬觸發：答案改標暫定
    }
    if (beyond) await addFlag(env, id, "beyond");
  } catch (e) {
    console.error("背景驗證失敗", id, e.message);
    await logCall(env, { ...log, usage: e.usage || readUsage(), totalMs: Date.now() - now, ok: false });
    const dead = q.verify_attempts >= MAX_ATTEMPTS;
    await env.DB.prepare("UPDATE questions SET verify_status = ?2 WHERE id = ?1 AND verify_status = 'running'")
      .bind(id, dead ? "failed" : "pending").run();
    if (dead) await addFlag(env, id, "verify_failed");
  }
}

export async function sweepVerify(env) {
  const stale = Date.now() - STALE_MS;
  // 主答中斷留下的題目（學生中途關掉 App 而超過 30 秒、平台重啟），標成錯誤並退回額度
  const { results: cut } = await env.DB.prepare(
    "UPDATE questions SET status = 'error', error = '處理中斷' WHERE status = 'streaming' AND created_at < ? RETURNING student_id, created_at",
  ).bind(stale).all();
  for (const q of cut) await refundQuota(env, q.student_id, taipeiDay(q.created_at));
  // 詳解比對中斷的，連照片一起清掉，學生可以重拍
  const { results: halfKeys } = await env.DB.prepare("SELECT id, photo_key FROM answer_keys WHERE status = 'checking' AND created_at < ?").bind(stale).all();
  for (const k of halfKeys) await deleteKey(env, k);
  // 三次都在執行中被砍掉的，不會再有人搶占，直接收尾交給老師
  const { results: dead } = await env.DB.prepare(
    `UPDATE questions SET verify_status = 'failed'
     WHERE verify_status = 'running' AND verify_started_at < ?1 AND verify_attempts >= ?2 RETURNING id`,
  ).bind(stale, MAX_ATTEMPTS).all();
  for (const { id } of dead) await addFlag(env, id, "verify_failed");
  const { results } = await env.DB.prepare(
    `SELECT id FROM questions WHERE (verify_status = 'pending' AND COALESCE(verify_started_at, created_at) < ?1)
       OR (verify_status = 'running' AND verify_started_at < ?2) ORDER BY created_at LIMIT 5`,
  ).bind(Date.now() - 60_000, stale).all();
  await Promise.all(results.map((r) => verifyQuestion(env, r.id, 120_000)));
}

export async function purgeExpired(env) {
  const { retention_days } = await getSettings(env);
  const now = Date.now();
  const cutoff = now - retention_days * 86400e3;
  for (;;) {
    const { results } = await env.DB.prepare("SELECT id FROM questions WHERE created_at < ? LIMIT 50").bind(cutoff).all();
    if (!results.length) break;
    await deleteQuestions(env, results.map((r) => r.id));
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM study_sessions WHERE started_at < ?").bind(cutoff),
    env.DB.prepare("DELETE FROM login_attempts WHERE at < ?").bind(now - 86400e3),
    env.DB.prepare("DELETE FROM admin_sessions WHERE expires_at < ?").bind(now),
  ]);
}
