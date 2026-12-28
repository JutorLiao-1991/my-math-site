// D1／R2 共用操作
import { taipeiDay } from "./util.js";
import { costUsd, DEFAULT_USD_TWD } from "./pricing.js";

// key: [預設, 最小, 最大, 是否整數]
export const SETTINGS = {
  daily_limit: [20, 0, 500, true],
  followup_limit: [5, 0, 50, true],
  verify_percent: [10, 0, 100, true], // 背景抽驗比例，0 = 不抽
  retention_days: [180, 7, 730, true],
  usd_twd: [DEFAULT_USD_TWD, 1, 200, false],
};

export async function getSettings(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
  const saved = Object.fromEntries(results.map((r) => [r.key, Number(r.value)]));
  return Object.fromEntries(Object.entries(SETTINGS).map(([k, [def]]) => [k, saved[k] ?? def]));
}

export async function addFlag(env, questionId, reason) {
  // 題目可能剛好被刪掉，所以用 SELECT 帶入，沒有這題就什麼都不做
  await env.DB.prepare(
    `INSERT INTO flags (question_id, reason, created_at) SELECT id, ?2, ?3 FROM questions WHERE id = ?1
     ON CONFLICT (question_id, reason) DO UPDATE SET created_at = excluded.created_at, resolved_at = NULL`,
  ).bind(questionId, reason, Date.now()).run();
}

export async function refundQuota(env, studentId, day) {
  await env.DB.prepare("UPDATE daily_usage SET used = MAX(used - 1, 0) WHERE student_id = ? AND day = ?").bind(studentId, day).run();
}

export async function logCall(env, { studentId, questionId, kind, model, usage, firstMs = null, totalMs = null, ok }) {
  const now = Date.now();
  await env.DB.prepare(
    `INSERT INTO ai_calls (created_at, day, student_id, question_id, kind, model, input_tokens, output_tokens, think_tokens, cost_usd, first_ms, total_ms, ok)
     VALUES (?1, ?2, (SELECT id FROM students WHERE id = ?3), (SELECT id FROM questions WHERE id = ?4), ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)`,
  ).bind(now, taipeiDay(now), studentId, questionId, kind, model, usage.input, usage.output, usage.think,
    costUsd(model, usage, now), firstMs, totalMs, ok ? 1 : 0).run();
}

export async function supplementOf(env, questionId) {
  const s = await env.DB.prepare("SELECT * FROM supplements WHERE question_id = ?").bind(questionId).first();
  return s && { ...s, images: await supplementImages(env, s.id) };
}

export async function supplementImages(env, supplementId) {
  const { results } = await env.DB.prepare(
    "SELECT id FROM supplement_images WHERE supplement_id = ? ORDER BY position",
  ).bind(supplementId).all();
  return results.map((r) => r.id);
}

export async function messagesOf(env, questionId) {
  const { results } = await env.DB.prepare(
    "SELECT role, text, created_at FROM messages WHERE question_id = ? ORDER BY id",
  ).bind(questionId).all();
  return results;
}

// 先刪 R2 再刪資料列：R2 失敗就整個丟錯，資料列還在，下次清理會再試，不會留下找不到主人的照片
export async function deleteQuestions(env, ids) {
  for (const id of ids) {
    const { results } = await env.DB.prepare(
      `SELECT photo_key AS k FROM questions WHERE id = ?1
       UNION ALL SELECT i.r2_key FROM supplement_images i JOIN supplements s ON s.id = i.supplement_id WHERE s.question_id = ?1`,
    ).bind(id).all();
    if (results.length) await env.PHOTOS.delete(results.map((r) => r.k));
    await env.DB.prepare("DELETE FROM questions WHERE id = ?").bind(id).run();
  }
}

export async function photoResponse(env, key) {
  const obj = key && (await env.PHOTOS.get(key));
  if (!obj) return new Response("找不到照片", { status: 404 });
  return new Response(obj.body, {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff" },
  });
}
