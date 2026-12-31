// 學生端 API。每一支都先用 token 找到學生，之後所有查詢都帶 student_id，拿不到別人的資料。
import { HttpError, cleanJpeg, clip, cookie, json, randomId, readJson, sha256, sseStream, taipeiDay } from "./util.js";
import { imagePart, streamText } from "./gemini.js";
import { checkKey, KEY_LIMIT, photoPart, priorAnswer, stuck } from "./keys.js";
import { judgeAnswer, LEVEL, levelOf, sameQuestion, soundsDoubtful } from "./trigger.js";
import { followupSystem, mainSystem } from "./prompts.js";
import { SectionParser } from "./sections.js";
import { readUsage } from "./pricing.js";
import {
  addFlag, addSignals, deleteQuestions, getSettings, keysOf, logCall, messagesOf, photoResponse, refundQuota, signalsOf, supplementImages, supplementOf,
} from "./store.js";
import { verifyQuestion } from "./verify.js";
import { lessonImage, myLesson, myLessons, readLesson } from "./lessons.js";
import { isSubject } from "../public/subjects.js";
import { allowedEndpoint, pushReady } from "./webpush.js";

export const COOKIE = "pa_token";
const MAX_PHOTO = 4_000_000;
const CLOSED = "不在開放科目"; // 存在 questions.error，status 仍是 unreadable

export async function studentByToken(env, token) {
  if (!/^[\w-]{20,64}$/.test(token)) return null;
  return env.DB.prepare("SELECT * FROM students WHERE token_hash = ? AND revoked_at IS NULL").bind(await sha256(token)).first();
}

const limitOf = (student, settings) => student.daily_limit ?? settings.daily_limit;

// 用一句 SQL 同時檢查與扣額度，連點兩下也不會超用
async function takeQuota(env, student, settings, counts) {
  const limit = limitOf(student, settings);
  const maxAttempts = limit * (1 + 2 * settings.followup_limit + KEY_LIMIT) + 10; // 出錯會退額度，所以另外限制實際呼叫次數
  if (counts && limit < 1) throw new HttpError(429, "目前沒有開放提問額度，請私訊鳩特", "limit");
  const row = await env.DB.prepare(
    `INSERT INTO daily_usage (student_id, day, used, attempts) VALUES (?1, ?2, ?3, 1)
     ON CONFLICT (student_id, day) DO UPDATE SET used = used + ?3, attempts = attempts + 1
     WHERE used + ?3 <= ?4 AND attempts < ?5 RETURNING used`,
  ).bind(student.id, taipeiDay(), counts ? 1 : 0, Math.max(limit, 0), maxAttempts).first();
  if (!row) throw new HttpError(429, counts ? `今天的 ${limit} 題額度用完了，明天再來問` : "今天的追問次數用完了", "limit");
}

async function ownQuestion(env, student, id) {
  const q = await env.DB.prepare("SELECT * FROM questions WHERE id = ? AND student_id = ?").bind(id, student.id).first();
  if (!q) throw new HttpError(404, "找不到這一題");
  return q;
}

// 要不要請學生翻拍詳解。拍過詳解後就不再問，只留入口
async function askState(env, id, keys) {
  keys ??= await keysOf(env, id);
  if (keys.length) return { level: "none", reasons: [], provisional: false };
  const signals = await signalsOf(env, id), level = levelOf(signals.map((s) => s.reason));
  return { level, reasons: signals.filter((s) => LEVEL[s.reason] === level), provisional: level === "hard" };
}

// 給學生看的欄位。驗證細節只給老師，學生只看到結論性的提醒。
async function view(env, q) {
  const [s, keys] = await Promise.all([supplementOf(env, q.id), keysOf(env, q.id)]);
  return {
    id: q.id, created_at: q.created_at, status: q.status, closed_subject: q.error === CLOSED,
    recognized: q.recognized, hint: q.hint, solution: q.solution, answer: q.answer, subject: q.subject, topic: q.topic,
    student_state: q.student_state,
    beyond: Boolean(q.ai_beyond || q.verify_beyond),
    ask: await askState(env, q.id, keys),
    keys: keys.map(({ id, verdict, key_answer, steps, explanation, closed_at, created_at }) => ({ id, verdict, key_answer, steps, explanation, closed: Boolean(closed_at), created_at })),
    reviewing: !s && keys[0]?.verdict !== "match" && (q.verify_ok === 0 || q.verify_status === "failed"),
    verifying: q.verify_status === "pending" || q.verify_status === "running",
    messages: await messagesOf(env, q.id),
    supplement: s && { body: s.body, video_url: s.video_url, images: s.images, updated_at: s.updated_at, unread: s.read_at === null },
  };
}

async function me(env, student) {
  const settings = await getSettings(env);
  const [usage, unread, lessons] = await env.DB.batch([
    env.DB.prepare("SELECT used FROM daily_usage WHERE student_id = ? AND day = ?").bind(student.id, taipeiDay()),
    env.DB.prepare(
      "SELECT COUNT(*) AS n FROM supplements s JOIN questions q ON q.id = s.question_id WHERE q.student_id = ? AND s.read_at IS NULL",
    ).bind(student.id),
    env.DB.prepare("SELECT COUNT(*) AS n FROM lessons WHERE student_id = ? AND read_at IS NULL").bind(student.id),
  ]);
  return json({
    name: student.name, grade: student.grade, consented: Boolean(student.consent_at),
    used: usage.results[0]?.used || 0, limit: limitOf(student, settings), followup_limit: settings.followup_limit,
    retention_days: settings.retention_days, unread: unread.results[0].n, unread_lessons: lessons.results[0].n,
    vapid_key: pushReady(env) ? env.VAPID_PUBLIC_KEY : "",
  });
}

async function readPhoto(request) {
  if (Number(request.headers.get("Content-Length") || 0) > MAX_PHOTO) throw new HttpError(413, "照片太大");
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.length > MAX_PHOTO) throw new HttpError(413, "照片太大");
  return cleanJpeg(raw);
}

async function askedBefore(env, student, id, recognized) {
  const { results } = await env.DB.prepare(
    "SELECT recognized FROM questions WHERE student_id = ? AND id <> ? AND status = 'done' ORDER BY created_at DESC LIMIT 50",
  ).bind(student.id, id).all();
  return results.some((r) => sameQuestion(r.recognized, recognized));
}

async function ask(request, env, ctx, student) {
  if (!student.consent_at) throw new HttpError(403, "請先看過使用說明", "consent");
  const photo = await readPhoto(request);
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
      const closed = o.meta.subject === "other"; // 試營運只開放五科；模型沒回報科目的照常解，留給老師分類
      if (closed) o.hint = o.solution = o.answer = "";
      const readable = !closed && o.meta.readable !== false && Boolean(o.solution);
      const beyond = readable && o.meta.beyond === true;
      const signals = readable ? judgeAnswer(o.meta, o.recognized) : [];
      const level = levelOf(signals.map((x) => x.reason));
      // 不每題雙跑：只驗隨機抽到的，和 AI 自評沒把握的（已經是暫定的不必再驗）
      const unsure = settings.verify_uncertain === 1 && level !== "hard" && signals.some((x) => x.reason === "uncertain");
      const sampled = readable && (unsure || Math.random() * 100 < settings.verify_percent);
      if (readable && await askedBefore(env, student, id, o.recognized)) signals.push({ reason: "repeat" });
      await addSignals(env, id, signals); // 先存訊號再標完成，畫面不會短暫把暫定答案當成確定
      await env.DB.prepare(
        `UPDATE questions SET status = ?2, recognized = ?3, hint = ?4, solution = ?5, answer = ?6, topic = ?7, ai_beyond = ?8, verify_status = ?9, subject = ?10, error = ?11 WHERE id = ?1`,
      ).bind(id, readable ? "done" : "unreadable", o.recognized, o.hint, o.solution, o.answer,
        clip(o.meta.topic, 60), beyond ? 1 : 0, sampled ? "pending" : "none", isSubject(o.meta.subject) ? o.meta.subject : null, closed ? CLOSED : null).run();
      if (beyond) await addFlag(env, id, "beyond");
      await logCall(env, { ...log, usage, firstMs, totalMs, ok: true });
      await sse.send("done", { id, status: readable ? "done" : "unreadable", beyond });
      await sse.close();
      if (sampled) await verifyQuestion(env, id, 26_000);
    } catch (e) {
      console.error("解題失敗", id, e.message);
      await stored.catch(() => {});
      await env.DB.prepare("UPDATE questions SET status = 'error', error = ?2 WHERE id = ?1").bind(id, String(e.message).slice(0, 300)).run();
      await refundQuota(env, student.id, day);
      await logCall(env, { ...log, usage: e.usage || readUsage(), totalMs: Date.now() - started, ok: false });
      await sse.send("error", { id, message: "AI 暫時沒有回應，這次不算額度，請再試一次" });
      await sse.close();
    }
  };
  ctx.waitUntil(run());
  return sse.response;
}

// 追問與詳解卡點共用：檢查次數、串流、存檔、失敗退回
async function talk(env, ctx, student, q, { kind, text, prompt = text, mark = null, key, system, withKeyPhoto = false }) {
  const id = q.id, settings = await getSettings(env);
  const history = await messagesOf(env, id);
  const msg = await env.DB.prepare(
    `INSERT INTO messages (question_id, role, kind, text, mark, created_at) SELECT ?1, 'student', ?2, ?3, ?4, ?5
     WHERE (SELECT COUNT(*) FROM messages WHERE question_id = ?1 AND role = 'student' AND kind = ?2) < ?6 RETURNING id`,
  ).bind(id, kind, text, mark && JSON.stringify(mark), Date.now(), settings.followup_limit).first();
  if (!msg) throw new HttpError(429, `每題最多追問 ${settings.followup_limit} 次，可以按「想問鳩特」`, "limit");
  const undo = () => env.DB.prepare("DELETE FROM messages WHERE id = ?").bind(msg.id).run();
  try { await takeQuota(env, student, settings, false); } catch (e) { await undo(); throw e; }

  const sse = sseStream();
  const run = async () => {
    const log = { studentId: student.id, questionId: id, kind, model: env.MAIN_MODEL };
    const started = Date.now();
    try {
      const photos = [await photoPart(env, q.photo_key)];
      let answer = "", fresh = "";
      const parser = new SectionParser((s, t) => { answer += t; fresh += t; }, "reply");
      const drain = async () => { const t = fresh; fresh = ""; if (t) await sse.send("delta", { s: "reply", t }); };
      const { usage, firstMs, totalMs } = await streamText(env, {
        model: env.MAIN_MODEL, system,
        contents: [
          { role: "user", parts: [...photos, { text: "請解這一題。" }] },
          { role: "model", parts: [{ text: priorAnswer(q, key) }] },
          ...history.map((m) => ({ role: m.role === "ai" ? "model" : "user", parts: [{ text: m.text }] })),
          { role: "user", parts: [...(withKeyPhoto ? [await photoPart(env, key.photo_key)] : []), { text: prompt }] },
        ],
      }, async (t) => { parser.push(t); await drain(); });
      const { meta } = parser.end();
      await drain();
      if (!answer.trim()) throw new Error("沒有回答內容");
      await env.DB.prepare(
        "INSERT INTO messages (question_id, role, kind, text, created_at) SELECT id, 'ai', ?2, ?3, ?4 FROM questions WHERE id = ?1",
      ).bind(id, kind, answer.trim(), Date.now()).run();
      if (kind === "followup" && (soundsDoubtful(text) || meta.doubt === true)) await addSignals(env, id, [{ reason: "challenged" }]);
      await logCall(env, { ...log, usage, firstMs, totalMs, ok: true });
      await sse.send("done", { id, ask: await askState(env, id) });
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

async function answered(env, student, id) {
  const q = await ownQuestion(env, student, id);
  if (q.status !== "done") throw new HttpError(409, "這題還沒有解答");
  return q;
}

async function followup(request, env, ctx, student, id) {
  const q = await answered(env, student, id);
  const text = clip((await readJson(request)).text, 500);
  if (!text) throw new HttpError(400, "請先寫下想問的地方");
  const [key] = await keysOf(env, id);
  return talk(env, ctx, student, q, { kind: "followup", text, key, system: followupSystem(student.grade) });
}

async function uploadKey(request, env, ctx, student, id) {
  const q = await answered(env, student, id);
  const photo = await readPhoto(request);
  await takeQuota(env, student, await getSettings(env), false);
  return checkKey(env, ctx, student, q, photo);
}

async function feedback(request, env, student, id) {
  await answered(env, student, id);
  const body = await readJson(request);
  const note = clip(body.note, 500);
  if (!["understood", "confused", "doubt", "ask_teacher"].includes(body.state)) throw new HttpError(400, "狀態不對");
  await env.DB.prepare(
    "UPDATE questions SET student_state = ?2, student_note = CASE WHEN ?3 = '' THEN student_note ELSE ?3 END WHERE id = ?1",
  ).bind(id, body.state, note).run();
  if (body.state === "understood") {
    // 追問後懂了就收掉「還是不懂」「答案好像不對」；主動問鳩特與驗證問題仍留給老師看
    await env.DB.prepare("UPDATE flags SET resolved_at = ?2 WHERE question_id = ?1 AND reason IN ('confused','doubt') AND resolved_at IS NULL")
      .bind(id, Date.now()).run();
    await env.DB.prepare("DELETE FROM ask_signals WHERE question_id = ? AND reason IN ('confused','doubt','challenged','repeat')").bind(id).run();
  } else await addFlag(env, id, body.state);
  if (LEVEL[body.state]) await addSignals(env, id, [{ reason: body.state }]);
  return json({ ok: true, ask: await askState(env, id) });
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
    case "POST questions/:id/keys": return uploadKey(request, env, ctx, student, id);
    case "POST questions/:id/stuck": {
      const q = await answered(env, student, id);
      return stuck(request, env, student, q, (o) => talk(env, ctx, student, q, o));
    }
    case "GET key-photos/:id": {
      const k = await env.DB.prepare(
        "SELECT k.photo_key FROM answer_keys k JOIN questions q ON q.id = k.question_id WHERE k.id = ? AND q.student_id = ?",
      ).bind(id, student.id).first();
      return photoResponse(env, k?.photo_key);
    }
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
    case "GET lessons": return myLessons(env, student);
    case "GET lessons/:id": return myLesson(env, student, id);
    case "POST lessons/:id/read": return readLesson(env, student, id);
    case "GET lesson-images/:id": return lessonImage(env, id, student.id);
    case "POST push": return subscribe(request, env, student);
    default: throw new HttpError(404, "沒有這個功能");
  }
}
