// 老師後台 API。除了 login，其他都要有效的登入 cookie。
import { HttpError, cleanJpeg, clip, cookie, json, randomId, readJson, safeEqual, sha256, taipeiDay } from "./util.js";
import { deleteQuestions, getSettings, keysOf, messagesOf, photoResponse, SETTINGS, signalsOf, supplementOf } from "./store.js";
import { pushReady, pushToStudent } from "./webpush.js";
import { PRICES } from "./pricing.js";

const COOKIE = "pa_admin";
const SESSION_MS = 14 * 86400e3;
const WINDOW_MS = 15 * 60e3, MAX_FAILS = 10;
const cookieHeader = (value, maxAge) => `${COOKIE}=${value}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;

// IPv6 使用者通常握有整個 /64，用前四段當同一個來源
function ipOf(request) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const h = head.split(":"), t = tail ? tail.split(":") : [];
  if (tail !== undefined) while (h.length + t.length < 8) h.push("0");
  return h.concat(t).slice(0, 4).join(":");
}

async function login(request, env) {
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 12) throw new HttpError(503, "後台密碼尚未設定（ADMIN_PASSWORD 至少 12 個字元）");
  const password = String((await readJson(request)).password || "");
  const ip = await sha256(`ip:${ipOf(request)}`), now = Date.now();
  // 先記一筆再數，同時送很多次也擋得住
  const [, count] = await env.DB.batch([
    env.DB.prepare("INSERT INTO login_attempts (ip_hash, at) VALUES (?, ?)").bind(ip, now),
    env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip_hash = ? AND at > ?").bind(ip, now - WINDOW_MS),
  ]);
  if (count.results[0].n > MAX_FAILS) throw new HttpError(429, "嘗試太多次，請 15 分鐘後再試");
  if (!(await safeEqual(password, env.ADMIN_PASSWORD))) throw new HttpError(401, "密碼不對");
  const token = randomId(32);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_attempts WHERE ip_hash = ?").bind(ip),
    env.DB.prepare("INSERT INTO admin_sessions (id_hash, expires_at) VALUES (?, ?)")
      .bind(await sha256(`${token}:${env.ADMIN_PASSWORD}`), now + SESSION_MS),
  ]);
  return json({ ok: true }, 200, { "Set-Cookie": cookieHeader(token, SESSION_MS / 1000) });
}

async function requireAdmin(request, env) {
  const token = cookie(request, COOKIE);
  const hash = token && env.ADMIN_PASSWORD ? await sha256(`${token}:${env.ADMIN_PASSWORD}`) : "";
  const row = hash && (await env.DB.prepare("SELECT 1 FROM admin_sessions WHERE id_hash = ? AND expires_at > ?").bind(hash, Date.now()).first());
  if (!row) throw new HttpError(401, "請先登入", "admin");
  return hash;
}

async function listQuestions(env, params) {
  const before = Number(params.get("before")) || Number.MAX_SAFE_INTEGER;
  const student = params.get("student") || "", pending = params.get("pending") === "1";
  const { results } = await env.DB.prepare(
    `SELECT q.id, q.created_at, q.status, substr(q.recognized, 1, 200) AS recognized, q.topic, q.student_state, q.student_note,
            q.verify_status, st.name AS student_name, st.grade,
            (SELECT group_concat(reason) FROM flags f WHERE f.question_id = q.id AND f.resolved_at IS NULL) AS reasons,
            EXISTS (SELECT 1 FROM supplements s WHERE s.question_id = q.id) AS supplemented
     FROM questions q JOIN students st ON st.id = q.student_id
     WHERE q.created_at < ?1 AND (?2 = '' OR q.student_id = ?2)
       AND (?3 = 0 OR EXISTS (SELECT 1 FROM flags f WHERE f.question_id = q.id AND f.resolved_at IS NULL))
     ORDER BY q.created_at DESC LIMIT 50`,
  ).bind(before, student, pending ? 1 : 0).all();
  return json({
    questions: results.map((r) => ({ ...r, reasons: r.reasons ? r.reasons.split(",") : [] })),
    more: results.length === 50,
  });
}

async function getQuestion(env, id) {
  const q = await env.DB.prepare(
    "SELECT q.*, st.name AS student_name, st.grade FROM questions q JOIN students st ON st.id = q.student_id WHERE q.id = ?",
  ).bind(id).first();
  if (!q) throw new HttpError(404, "找不到這一題");
  return q;
}

async function detail(env, id) {
  const { photo_key, verify_json, ...q } = await getQuestion(env, id);
  const [flags, calls] = await env.DB.batch([
    env.DB.prepare("SELECT reason, created_at, resolved_at FROM flags WHERE question_id = ? ORDER BY created_at").bind(id),
    env.DB.prepare("SELECT kind, model, input_tokens, output_tokens, think_tokens, cost_usd, first_ms, total_ms, ok FROM ai_calls WHERE question_id = ? ORDER BY id").bind(id),
  ]);
  const { usd_twd } = await getSettings(env);
  return json({
    ...q, verify: verify_json ? JSON.parse(verify_json) : null, flags: flags.results, calls: calls.results, usd_twd,
    messages: await messagesOf(env, id), supplement: await supplementOf(env, id),
    signals: await signalsOf(env, id), keys: (await keysOf(env, id)).map(({ photo_key: _, ...k }) => k),
  });
}

async function saveSupplement(request, env, id) {
  const q = await getQuestion(env, id);
  if (Number(request.headers.get("Content-Length") || 0) > 25_000_000) throw new HttpError(413, "圖片太大");
  const form = await request.formData();
  const body = clip(form.get("body"), 10_000), video = clip(form.get("video_url"), 500);
  const visibility = form.get("visibility") === "shared" ? "shared" : "private";
  const sharedProblem = clip(form.get("shared_problem"), 3000), notify = form.get("notify") === "1";
  if (video) {
    let u; try { u = new URL(video); } catch { /* 下面一起擋 */ }
    if (u?.protocol !== "https:") throw new HttpError(400, "影片連結要以 https:// 開頭");
  }
  if (visibility === "shared" && !sharedProblem) throw new HttpError(400, "分享前請確認去識別後的題目文字");
  const files = form.getAll("images").filter((f) => typeof f !== "string" && f.size);
  const old = await supplementOf(env, id);
  const keep = form.getAll("keep").filter((x) => old?.images.includes(x));
  if (files.length + keep.length > 8) throw new HttpError(400, "圖片最多 8 張");
  if (!body && !video && !files.length && !keep.length) throw new HttpError(400, "補充內容是空的");

  const photos = await Promise.all(files.map(async (f) => cleanJpeg(new Uint8Array(await f.arrayBuffer()))));
  const sid = old?.id || randomId(), now = Date.now();
  const added = [];
  for (const p of photos) {
    const img = randomId();
    await env.PHOTOS.put(`s/${img}.jpg`, p, { httpMetadata: { contentType: "image/jpeg" } });
    added.push(img);
  }
  const gone = (old?.images || []).filter((x) => !keep.includes(x));
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO supplements (id, question_id, body, video_url, visibility, shared_problem, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
       ON CONFLICT (question_id) DO UPDATE SET body = ?3, video_url = ?4, visibility = ?5, shared_problem = ?6, updated_at = ?7,
         read_at = CASE WHEN ?8 = 1 THEN NULL ELSE read_at END`,
    ).bind(sid, id, body, video, visibility, sharedProblem, now, notify ? 1 : 0),
    ...gone.map((x) => env.DB.prepare("DELETE FROM supplement_images WHERE id = ?").bind(x)),
    ...added.map((x, i) => env.DB.prepare("INSERT INTO supplement_images (id, supplement_id, r2_key, position) VALUES (?, ?, ?, ?)")
      .bind(x, sid, `s/${x}.jpg`, keep.length + i)),
    env.DB.prepare("UPDATE flags SET resolved_at = ? WHERE question_id = ? AND resolved_at IS NULL").bind(now, id),
  ]);
  if (gone.length) await env.PHOTOS.delete(gone.map((x) => `s/${x}.jpg`));
  // 通知內容不放題目，鎖定畫面上別人看不到細節
  const push = notify
    ? await pushToStudent(env, q.student_id, { title: "鳩特補充了你的問題", body: "點開看老師的補充說明", url: `/#/q/${id}` })
    : null;
  return json({ ok: true, id: sid, push });
}

async function issueToken(env, request, studentId) {
  const token = randomId(24);
  const done = await env.DB.prepare("UPDATE students SET token_hash = ?, revoked_at = NULL WHERE id = ? RETURNING id")
    .bind(await sha256(token), studentId).first();
  if (!done) throw new HttpError(404, "找不到這位學生");
  // openExternalBrowser=1：在 LINE 裡點開時改用手機瀏覽器，才能加到主畫面與收通知
  return `${new URL(request.url).origin}/s/${token}?openExternalBrowser=1`;
}

function studentFields(b) {
  const name = clip(b.name, 40), grade = clip(b.grade, 20);
  if (!name) throw new HttpError(400, "請填學生名稱");
  const raw = b.daily_limit;
  const limit = raw === null || raw === undefined || raw === "" ? null : Number(raw);
  if (limit !== null && !(Number.isInteger(limit) && limit >= 0 && limit <= 500)) throw new HttpError(400, "每日上限要是 0 到 500 的整數");
  return { name, grade, limit };
}

async function usage(env, params) {
  const month = /^\d{4}-\d{2}$/.test(params.get("month") || "") ? params.get("month") : taipeiDay().slice(0, 7);
  const sums = `COUNT(*) AS calls, SUM(ok = 0) AS failed, SUM(input_tokens) AS input, SUM(output_tokens) AS output,
                SUM(think_tokens) AS think, SUM(cost_usd) AS usd`;
  const where = "c.day >= ?1 || '-01' AND c.day <= ?1 || '-31'";
  const [kinds, days, students] = await env.DB.batch([
    env.DB.prepare(`SELECT kind, model, ${sums}, CAST(AVG(CASE WHEN ok = 1 THEN first_ms END) AS INTEGER) AS first_ms,
                    CAST(AVG(CASE WHEN ok = 1 THEN total_ms END) AS INTEGER) AS total_ms FROM ai_calls c WHERE ${where} GROUP BY kind, model ORDER BY usd DESC`).bind(month),
    env.DB.prepare(`SELECT day, SUM(kind = 'main' AND ok = 1) AS questions, ${sums} FROM ai_calls c WHERE ${where} GROUP BY day ORDER BY day DESC`).bind(month),
    env.DB.prepare(`SELECT COALESCE(s.name, '（已刪除）') AS name, SUM(kind = 'main' AND ok = 1) AS questions, ${sums}
                    FROM ai_calls c LEFT JOIN students s ON s.id = c.student_id WHERE ${where} GROUP BY c.student_id ORDER BY usd DESC`).bind(month),
  ]);
  const { usd_twd } = await getSettings(env);
  return json({ month, usd_twd, kinds: kinds.results, days: days.results, students: students.results, prices: PRICES });
}

export async function adminApi(request, env, path) {
  const params = new URL(request.url).searchParams;
  const [a, id, sub] = path;
  const route = `${request.method} ${a}${id ? "/:id" : ""}${sub ? `/${sub}` : ""}`;
  if (route === "POST login") return login(request, env);
  const session = await requireAdmin(request, env);

  switch (route) {
    case "POST logout":
      await env.DB.prepare("DELETE FROM admin_sessions WHERE id_hash = ?").bind(session).run();
      return json({ ok: true }, 200, { "Set-Cookie": cookieHeader("", 0) });
    case "GET questions": return listQuestions(env, params);
    case "GET questions/:id": return detail(env, id);
    case "GET questions/:id/photo": return photoResponse(env, (await getQuestion(env, id)).photo_key);
    case "POST questions/:id/supplement": return saveSupplement(request, env, id);
    case "POST questions/:id/resolve":
      await env.DB.prepare("UPDATE flags SET resolved_at = ? WHERE question_id = ? AND resolved_at IS NULL").bind(Date.now(), id).run();
      return json({ ok: true });
    case "DELETE questions/:id":
      await deleteQuestions(env, [id]);
      return json({ ok: true });
    case "GET supplement-images/:id": {
      const img = await env.DB.prepare("SELECT r2_key FROM supplement_images WHERE id = ?").bind(id).first();
      return photoResponse(env, img?.r2_key);
    }
    case "GET key-photos/:id": {
      const k = await env.DB.prepare("SELECT photo_key FROM answer_keys WHERE id = ?").bind(id).first();
      return photoResponse(env, k?.photo_key);
    }
    case "GET students": {
      const { results } = await env.DB.prepare(
        `SELECT s.id, s.name, s.grade, s.daily_limit, s.consent_at, s.created_at, s.last_seen_at, s.revoked_at,
                COALESCE((SELECT used FROM daily_usage u WHERE u.student_id = s.id AND u.day = ?), 0) AS used_today,
                (SELECT COUNT(*) FROM questions q WHERE q.student_id = s.id) AS questions,
                (SELECT COUNT(*) FROM push_subscriptions p WHERE p.student_id = s.id) AS devices
         FROM students s ORDER BY s.revoked_at IS NOT NULL, s.name`,
      ).bind(taipeiDay()).all();
      return json({ students: results });
    }
    case "POST students": {
      const f = studentFields(await readJson(request)), sid = randomId();
      await env.DB.prepare("INSERT INTO students (id, name, grade, daily_limit, token_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(sid, f.name, f.grade, f.limit, `unset:${sid}`, Date.now()).run();
      return json({ id: sid, link: await issueToken(env, request, sid) });
    }
    case "PUT students/:id": {
      const f = studentFields(await readJson(request));
      await env.DB.prepare("UPDATE students SET name = ?, grade = ?, daily_limit = ? WHERE id = ?").bind(f.name, f.grade, f.limit, id).run();
      return json({ ok: true });
    }
    case "POST students/:id/token": return json({ link: await issueToken(env, request, id) });
    case "POST students/:id/revoke":
      await env.DB.batch([
        env.DB.prepare("UPDATE students SET revoked_at = COALESCE(revoked_at, ?) WHERE id = ?").bind(Date.now(), id),
        env.DB.prepare("DELETE FROM push_subscriptions WHERE student_id = ?").bind(id),
      ]);
      return json({ ok: true });
    case "DELETE students/:id": {
      const { results } = await env.DB.prepare("SELECT id FROM questions WHERE student_id = ?").bind(id).all();
      await deleteQuestions(env, results.map((r) => r.id));
      await env.DB.prepare("DELETE FROM students WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }
    case "GET usage": return usage(env, params);
    case "GET settings": return json({ settings: await getSettings(env), push_ready: pushReady(env), ai_ready: Boolean(env.GEMINI_API_KEY) });
    case "PUT settings": {
      const b = await readJson(request), writes = [];
      for (const [k, [, min, max, int]] of Object.entries(SETTINGS)) {
        if (!(k in b)) continue;
        const v = Number(b[k]);
        if (b[k] === "" || !(v >= min && v <= max) || (int && !Number.isInteger(v))) throw new HttpError(400, `${k} 要在 ${min} 到 ${max} 之間`);
        writes.push(env.DB.prepare("INSERT INTO settings (key, value) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET value = ?2").bind(k, String(v)));
      }
      if (writes.length) await env.DB.batch(writes);
      return json({ settings: await getSettings(env) });
    }
    default: throw new HttpError(404, "沒有這個功能");
  }
}
