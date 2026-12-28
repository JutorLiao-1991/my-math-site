// 逐生講法：老師給某一位學生的說明。學生端的查詢一律帶 student_id
import { HttpError, clip, json, randomId } from "./util.js";
import { isSubject, SUBJECTS } from "../public/subjects.js";
import { readMaterial, storeImages } from "./material.js";
import { photoResponse } from "./store.js";
import { pushToStudent } from "./webpush.js";

async function imagesOf(env, lessonId) {
  const { results } = await env.DB.prepare("SELECT id FROM lesson_images WHERE lesson_id = ? ORDER BY position").bind(lessonId).all();
  return results.map((r) => r.id);
}

// ---------- 老師 ----------
export async function lessonsOf(env, studentId) {
  const [lessons, images] = await env.DB.batch([
    env.DB.prepare("SELECT id, subject, title, body, video_url, created_at, updated_at, read_at FROM lessons WHERE student_id = ? ORDER BY updated_at DESC").bind(studentId),
    env.DB.prepare("SELECT i.id, i.lesson_id FROM lesson_images i JOIN lessons l ON l.id = i.lesson_id WHERE l.student_id = ? ORDER BY i.position").bind(studentId),
  ]);
  return lessons.results.map((l) => ({ ...l, images: images.results.filter((i) => i.lesson_id === l.id).map((i) => i.id) }));
}

// old 有值是更新，沒有就是新增
async function save(request, env, studentId, old) {
  const m = await readMaterial(request, old ? await imagesOf(env, old.id) : []);
  const title = clip(m.form.get("title"), 80), subject = m.form.get("subject");
  if (!title) throw new HttpError(400, "請填標題");
  if (!isSubject(subject)) throw new HttpError(400, `科目只開放${Object.values(SUBJECTS).join("、")}`);
  const id = old?.id || randomId(), now = Date.now(), added = await storeImages(env, m.files, "l");
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO lessons (id, student_id, subject, title, body, video_url, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
       ON CONFLICT (id) DO UPDATE SET subject = ?3, title = ?4, body = ?5, video_url = ?6, updated_at = ?7,
         read_at = CASE WHEN ?8 = 1 THEN NULL ELSE read_at END`,
    ).bind(id, studentId, subject, title, m.body, m.video, now, m.notify ? 1 : 0),
    ...m.gone.map((x) => env.DB.prepare("DELETE FROM lesson_images WHERE id = ?").bind(x)),
    ...m.keep.map((x, i) => env.DB.prepare("UPDATE lesson_images SET position = ? WHERE id = ?").bind(i, x)),
    ...added.map((x, i) => env.DB.prepare("INSERT INTO lesson_images (id, lesson_id, r2_key, position) VALUES (?, ?, ?, ?)")
      .bind(x, id, `l/${x}.jpg`, m.keep.length + i)),
  ]);
  if (m.gone.length) await env.PHOTOS.delete(m.gone.map((x) => `l/${x}.jpg`));
  // 和補充一樣，鎖定畫面上不顯示標題與內容
  const push = m.notify
    ? await pushToStudent(env, studentId, { title: "鳩特給你一則講法", body: "點開看老師的說明", url: `/#/lesson/${id}` })
    : null;
  return json({ ok: true, id, push });
}

export async function createLesson(request, env, studentId) {
  if (!(await env.DB.prepare("SELECT 1 FROM students WHERE id = ?").bind(studentId).first())) throw new HttpError(404, "找不到這位學生");
  return save(request, env, studentId, null);
}

export async function updateLesson(request, env, id) {
  const old = await env.DB.prepare("SELECT id, student_id FROM lessons WHERE id = ?").bind(id).first();
  if (!old) throw new HttpError(404, "找不到這則講法");
  return save(request, env, old.student_id, old);
}

// 先刪 R2 再刪資料列，理由同 deleteQuestions
export async function deleteLessons(env, ids) {
  for (const id of ids) {
    const images = await imagesOf(env, id);
    if (images.length) await env.PHOTOS.delete(images.map((x) => `l/${x}.jpg`));
    await env.DB.prepare("DELETE FROM lessons WHERE id = ?").bind(id).run();
  }
}

// ---------- 學生 ----------
export async function myLessons(env, student) {
  const { results } = await env.DB.prepare(
    "SELECT id, subject, title, updated_at, read_at IS NULL AS unread FROM lessons WHERE student_id = ? ORDER BY updated_at DESC LIMIT 100",
  ).bind(student.id).all();
  return json({ lessons: results });
}

export async function myLesson(env, student, id) {
  const l = await env.DB.prepare(
    "SELECT id, subject, title, body, video_url, updated_at, read_at IS NULL AS unread FROM lessons WHERE id = ? AND student_id = ?",
  ).bind(id, student.id).first();
  if (!l) throw new HttpError(404, "找不到這則講法");
  return json({ ...l, images: await imagesOf(env, id) });
}

export async function readLesson(env, student, id) {
  const row = await env.DB.prepare("UPDATE lessons SET read_at = COALESCE(read_at, ?) WHERE id = ? AND student_id = ? RETURNING id")
    .bind(Date.now(), id, student.id).first();
  if (!row) throw new HttpError(404, "找不到這則講法");
  return json({ ok: true });
}

// 老師端要明確傳 null 才不限學生；漏傳會直接出錯，不會變成誰都能看
export async function lessonImage(env, id, studentId) {
  const img = await env.DB.prepare(
    "SELECT i.r2_key FROM lesson_images i JOIN lessons l ON l.id = i.lesson_id WHERE i.id = ?1 AND (?2 IS NULL OR l.student_id = ?2)",
  ).bind(id, studentId).first();
  return photoResponse(env, img?.r2_key);
}
