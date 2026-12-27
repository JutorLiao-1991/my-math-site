// 學生端 API。每一支都先用 token 找到學生，之後所有查詢都帶 student_id，拿不到別人的資料。
import { HttpError, cleanJpeg, clip, cookie, json, randomId, readJson, sha256, sseStream, taipeiDay } from "./util.js";
import { imagePart, streamText } from "./gemini.js";
import { followupSystem, mainSystem } from "./prompts.js";
import { SectionParser } from "./sections.js";
import { readUsage } from "./pricing.js";
import { addFlag, deleteQuestions, getSettings, logCall, messagesOf, photoResponse, supplementImages, supplementOf } from "./store.js";
import { verifyQuestion } from "./verify.js";
import { allowedEndpoint, pushReady } from "./webpush.js";

export const COOKIE = "pa_token";
const MAX_PHOTO = 4_000_000;

export async function studentByToken(env, token) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  return env.DB.prepare("SELECT * FROM students WHERE token_hash = ? AND revoked_at IS NULL").bind(await sha256(token)).first();
}

const limitOf = (student, settings) => student.daily_limit ?? settings.daily_limit;

// 用一句 SQL 同時檢查與扣額度，連點兩下也不會超用
async function takeQuota(env, student, settings, counts) {
  const limit = limitOf(student, settings);
  const maxAttempts = limit * (1 + settings.followup_limit) + 10; // 出錯會退額度，所以另外限制實際呼叫次數
  if (counts && limit < 1) throw new HttpError(429, "目前沒有開放提問額度，請私訊鳩特", "limit");
  const row = await env.DB.prepare(
    `INSERT INTO daily_usage (student_id, day, used, attempts) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT (student_id, day) DO UPDATE SET used = used + ?3, attempts = attempts + 1
     WHERE used + ?3 <= ?4 AND attempts < ?5 RETURNING used`,
  ).bind(student.id, taipeiDay(), counts ? 1 : 0, Math.max(limit, 0), maxAttempts).first();
  if (!row) throw new HttpError(429, counts ? `今天的 ${limit} 題額度用完了，明天再來問` : "今天的追問次數用完了", "limit");
}

const refund = (env, student, day) => env.DB.prepare(
  "UPDATE daily_usage SET used = MAX(used - 1, 0) WHERE student_id = ? AND day = ?",
).bind(student.id, day).run();

async function ownQuestion(env, student, id) {
  const q = await env.DB.prepare("SELECT * FROM questions WHERE id = ? AND student_id = ?").bind(id, student.id).first();
  if (!q) throw new HttpError(404, "找不到這一題");
  return q;
}

// 給學生看的欄位。驗證細節只給老師，學生只看到結論性的提醒。
async function view(env, q) {
  const s = await supplementOf(env, q.id);
  return {
    id: q.id, created_at: q.created_at, status: q.status,
    recognized: q.recognized, hint: q.hint, solution: q.solution, answer: q.answer, topic: q.topic,
    student_state: q.student_state,
    beyond: Boolean(q.ai_beyond || q.verify_beyond),
    reviewing: !s && (q.verify_ok === 0 || q.verify_status === "failed"),
    verifying: q.verify_status === "pending" || q.verify_status === "running",
    messages: await messagesOf(env, q.id),
    supplement: s && { body: s.body, video_url: s.video_url, images: s.images, updated_at: s.updated_at, unread: s.read_at === null },
  };
}

async function me(env, student) {
  const settings = await getSettings(env);
  const [usage, unread] = await env.DB.batch([
    env.DB.prepare("SELECT used FROM daily_usage WHERE student_id = ? AND day = ?").bind(student.id, taipeiDay()),
    env.DB.prepare(
      "SELECT COUNT(*) AS n FROM supplements s JOIN questions q ON q.id = s.question_id WHERE q.student_id = ? AND s.read_at IS NULL",
    ).bind(student.id),
  ]);
  return json({
    name: student.name, grade: student.grade, consented: Boolean(student.consent_at),
    used: usage.results[0]?.used || 0, limit: limitOf(student, settings), followup_limit: settings.followup_limit,
    retention_days: settings.retention_days, unread: unread.results[0].n,
    vapid_key: pushReady(env) ? env.VAPID_PUBLIC_KEY : "",
  });
}

async function ask(request, env, ctx, student) {
  if (!student.consent_at) throw new HttpError(403, "請先看過使用說明", "consent");
  if (Number(request.headers.get("Content-Length") || 0) > MAX_PHOTO) throw new HttpError(413, "照片太大");
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.length > MAX_PHOTO) throw new HttpError(413, "照片太大");
  const photo = cleanJpeg(raw);
  const settings = await getSettings(env);
  const day = taipeiDay();
  await takeQuota(env, student, settings, true);

  const id = randomId(), key = `q/${id}.jpg`;
  await env.DB.prepare("INSERT INTO questions (id, student_id, created_at, photo_key) VALUES (?, ?, ?, ?)")
    .bind(id, student.id, Date.now(), key).run();

  const sse = sseStream();
  const run = async () => {
    const log = { studentId: student.id, questionId: id, kind: "main", model: env.MAIN_MODEL };
    // 存照片和問 AI 同時進行，少等一趟
    const stored = env.PHOTOS.put(key, photo, { httpMetadata: { contentType: "image/jpeg" } });
    stored.catch(() => {}); // 真正的錯誤在下面 await 時處理
    let pendingEvents = "", section = "";
    const parser = new SectionParser((s, text) => {
      if (s !== section) { flush(); section = s; }
      pendingEvents += text;
    });
    const queue = [];
    function flush() {
      if (pendingEvents) queue.push(["delta", { s: section, t: pendingEvents }]);
      pendingEvents = "";
    }
    const drain = async () => { flush(); for (const [e, d] of queue.splice(0)) await sse.send(e, d); };
    const started = Date.now();
    try {
      await sse.send("start", { id });
      const { usage, firstMs, totalMs } = await streamText(env, {
        model: env.MAIN_MODEL, system: mainSystem(student.grade),
        contents: [{ role: "user", parts: [imagePart(photo), { text: "請依規定格式解這一題。" }] }],
      }, async (text) => { parser.push(text); await drain(); });
      await stored;
      const o = parser.end();
      await drain();
      const readable = o.meta.readable !== false && Boolean(o.solution);
      const beyond = readable && o.meta.beyond === true;
      await env.DB.prepare(
        `UPDATE questions SET status = ?2, recognized = ?3, hint = ?4, solution = ?5, answer = ?6, topic = ?7, ai_beyond = ?8, verify_status = ?9 WHERE id = ?1`,
      ).bind(id, readable ? "done" : "unreadable", o.recognized, o.hint, o.solution, o.answer,
        clip(o.meta.topic, 60), beyond ? 1 : 0, readable ? "pending" : "none").run();
      if (beyond) await addFlag(env, id, "beyond");
      await logCall(env, { ...log, usage, firstMs, totalMs, ok: true });
      await sse.send("done", { id, status: readable ? "done" : "unreadable", beyond });
      await sse.close();
      if (readable) await verifyQuestion(env, id, 26_000);
    } catch (e) {
      console.error("解題失敗", id, e.message);
      await stored.catch(() => {});
      await env.DB.prepare("UPDATE questions SET status = 'error', error = ?2 WHERE id = ?1").bind(id, String(e.message).slice(0, 300)).run();
      await refund(env, student, day);
      await logCall(env, { ...log, usage: e.usage || readUsage(), totalMs: Date.now() - started, ok: false });
      await sse.send("error", { id, message: "AI 暫時沒有回應，這次不算額度，請再試一次" });
      await sse.close();
    }
  };
  ctx.waitUntil(run());
  return sse.response;
}

async function followup(request, env, ctx, student, id) {
  const q = await ownQuestion(env, student, id);
  if (q.status !== "done") throw new HttpError(409, "這題還沒有解答，不能追問");
  const text = clip((await readJson(request)).text, 500);
  if (!text) throw new HttpError(400, "請先寫下想問的地方");
  const settings = await getSettings(env);
  const history = await messagesOf(env, id);
  const msg = await env.DB.prepare(
    `INSERT INTO messages (question_id, role, text, created_at) SELECT ?1, 'student', ?2, ?3
     WHERE (SELECT COUNT(*) FROM messages WHERE question_id = ?1 AND role = 'student') < ?4 RETURNING id`,
  ).bind(id, text, Date.now(), settings.followup_limit).first();
  if (!msg) throw new HttpError(429, `每題最多追問 ${settings.followup_limit} 次，可以按「想問鳩特」`, "limit");
  const undo = () => env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(msg.id).run();
  try { await takeQuota(env, student, settings, false); } catch (e) { await undo(); throw e; }

  const sse = sseStream();
  const run = async () => {
    const log = { studentId: student.id, questionId: id, kind: "followup", model: env.MAIN_MODEL };
    const started = Date.now();
    try {
      const photo = await env.PHOTOS.get(q.photo_key);
      if (!photo) throw new Error("找不到照片");
      let answer = "";
      const { usage, firstMs, totalMs } = await streamText(env, {
        model: env.MAIN_MODEL, system: followupSystem(student.grade),
        contents: [
          { role: "user", parts: [imagePart(new Uint8Array(await photo.arrayBuffer())), { text: "請解這一題。" }] },
          { role: "model", parts: [{ text: `題目：${q.recognized}\n\n${q.solution}\n\n答案：${q.answer}` }] },
          ...history.map((m) => ({ role: m.role === "ai" ? "model" : "user", parts: [{ text: m.text }] })),
          { role: "user", parts: [{ text }] },
        ],
      }, async (t) => { answer += t; await sse.send("delta", { s: "reply", t }); });
      await env.DB.prepare(
        "INSERT INTO messages (question_id, role, text, created_at) SELECT id, 'ai', ?2, ?3 FROM questions WHERE id = ?1",
      ).bind(id, answer.trim(), Date.now()).run();
      await logCall(env, { ...log, usage, firstMs, totalMs, ok: true });
      await sse.send("done", { id });
    } catch (e) {
      console.error("追問失敗", id, e.message);
      await undo();
      await logCall(env, { ...log, usage: e.usage || readUsage(), totalMs: Date.now() - started, ok: false });
      await sse.send("error", { id, message: "AI 暫時沒有回應，這次不算次數，請再試一次" });
    }
    await sse.close();
  };
  ctx.waitUntil(run());
  return sse.response;
}

async function feedback(request, env, student, id) {
  const q = await ownQuestion(env, student, id);
  if (q.status !== "done") throw new HttpError(409, "這題還沒有解答");
  const body = await readJson(request);
  const note = clip(body.note, 500);
  if (!["understood", "confused", "ask_teacher"].includes(body.state)) throw new HttpError(400, "狀態不對");
  await env.DB.prepare(
    "UPDATE questions SET student_state = ?2, student_note = CASE WHEN ?3 = '' THEN student_note ELSE ?3 END WHERE id = ?1",
  ).bind(id, body.state, note).run();
  if (body.state === "understood") {
    // 追問後懂了就收掉「還是不懂」；主動問鳩特與驗證問題仍留給老師看
    await env.DB.prepare("UPDATE flags SET resolved_at = ?2 WHERE question_id = ?1 AND reason = 'confused' AND resolved_at IS NULL")
      .bind(id, Date.now()).run();
  } else await addFlag(env, id, body.state);
  return json({ ok: true });
}

async function subscribe(request, env, student) {
  const b = await readJson(request);
  const { p256dh, auth } = b.keys || {};
  if (!allowedEndpoint(env, b.endpoint) || b.endpoint.length > 1000) throw new HttpError(400, "不支援這個瀏覽器的通知服務");
  if (!/^[\w-]{87}=?$/.test(p256dh || "") || !/^[\w-]{22}(==)?$/.test(auth || "")) throw new HttpError(400, "通知金鑰格式不對");
  // 同一支裝置換人登入時改綁到新的學生，舊學生的通知不會再送到這裡
  await env.DB.prepare(
    `INSERT INTO push_subscriptions (endpoint, student_id, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT (endpoint) DO UPDATE SET student_id = ?2, p256dh = ?3, auth = ?4`,
  ).bind(b.endpoint, student.id, p256dh.replace(/=+$/, ""), auth.replace(/=+$/, ""), Date.now()).run();
  return json({ ok: true });
}

const SHARED = "SELECT id, shared_problem, body, video_url, updated_at FROM supplements WHERE visibility = 'shared'";

export async function studentApi(request, env, ctx, path) {
  const student = await studentByToken(env, cookie(request, COOKIE));
  if (!student) throw new HttpError(401, "個人連結無效或已停用，請向鳩特索取新的連結", "token");
  const [a, id, sub] = path;
  const route = `${request.method} ${a}${id ? "/:id" : ""}${sub ? `/${sub}` : ""}`;

  switch (route) {
    case "GET me":
      ctx.waitUntil(env.DB.prepare("UPDATE students SET last_seen_at = ? WHERE id = ?").bind(Date.now(), student.id).run());
      return me(env, student);
    case "POST consent":
      await env.DB.prepare("UPDATE students SET consent_at = COALESCE(consent_at, ?) WHERE id = ?").bind(Date.now(), student.id).run();
      return json({ ok: true });
    case "POST questions": return ask(request, env, ctx, student);
    case "GET questions": {
      const before = Number(new URL(request.url).searchParams.get("before")) || Number.MAX_SAFE_INTEGER;
      const { results } = await env.DB.prepare(
        `SELECT q.id, q.created_at, q.status, substr(q.recognized, 1, 160) AS recognized, q.topic, q.student_state,
                s.id IS NOT NULL AS supplemented, s.id IS NOT NULL AND s.read_at IS NULL AS unread
         FROM questions q LEFT JOIN supplements s ON s.question_id = q.id
         WHERE q.student_id = ? AND q.created_at < ? ORDER BY q.created_at DESC LIMIT 30`,
      ).bind(student.id, before).all();
      return json({ questions: results, more: results.length === 30 });
    }
    case "GET questions/:id": return json(await view(env, await ownQuestion(env, student, id)));
    case "DELETE questions/:id":
      await ownQuestion(env, student, id);
      await deleteQuestions(env, [id]);
      return json({ ok: true });
    case "GET questions/:id/photo": return photoResponse(env, (await ownQuestion(env, student, id)).photo_key);
    case "POST questions/:id/read":
      await ownQuestion(env, student, id);
      await env.DB.prepare("UPDATE supplements SET read_at = COALESCE(read_at, ?) WHERE question_id = ?").bind(Date.now(), id).run();
      return json({ ok: true });
    case "POST questions/:id/feedback": return feedback(request, env, student, id);
    case "POST questions/:id/followup": return followup(request, env, ctx, student, id);
    case "GET shared": {
      const { results } = await env.DB.prepare(`${SHARED} ORDER BY updated_at DESC LIMIT 100`).all();
      return json({ items: results });
    }
    case "GET shared/:id": {
      const s = await env.DB.prepare(`${SHARED} AND id = ?`).bind(id).first();
      if (!s) throw new HttpError(404, "這則補充已經收回");
      return json({ ...s, images: await supplementImages(env, s.id) });
    }
    case "GET supplement-images/:id": {
      const img = await env.DB.prepare(
        `SELECT i.r2_key FROM supplement_images i JOIN supplements s ON s.id = i.supplement_id JOIN questions q ON q.id = s.question_id
         WHERE i.id = ? AND (s.visibility = 'shared' OR q.student_id = ?)`,
      ).bind(id, student.id).first();
      return photoResponse(env, img?.r2_key);
    }
    case "POST push": return subscribe(request, env, student);
    default: throw new HttpError(404, "沒有這個功能");
  }
}
