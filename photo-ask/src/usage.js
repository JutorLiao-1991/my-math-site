// 後台的用量、成本、月費試算與自習時間。只讀不寫
import { taipeiDay } from "./util.js";
import { getSettings } from "./store.js";
import { feePlan, PRICES } from "./pricing.js";

export const monthOf = (params) => {
  const m = params.get("month") || "";
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : taipeiDay().slice(0, 7);
};
const daysIn = (month) => new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
const IN_MONTH = "day >= ?1 || '-01' AND day <= ?1 || '-31'";
const SUMS = `COUNT(*) AS calls, SUM(ok = 0) AS failed, SUM(input_tokens) AS input, SUM(output_tokens) AS output,
              SUM(think_tokens) AS think, SUM(cost_usd) AS usd`;
const ASKED = "SUM(kind = 'main' AND ok = 1) AS questions";
const add = (rows, key) => rows.reduce((n, r) => n + (r[key] || 0), 0);

export async function monthUsage(env, month) {
  const [kinds, days, byStudent, students, used] = await env.DB.batch([
    env.DB.prepare(`SELECT kind, model, ${SUMS}, CAST(AVG(CASE WHEN ok = 1 THEN first_ms END) AS INTEGER) AS first_ms,
                    CAST(AVG(CASE WHEN ok = 1 THEN total_ms END) AS INTEGER) AS total_ms FROM ai_calls WHERE ${IN_MONTH} GROUP BY kind, model ORDER BY usd DESC`).bind(month),
    env.DB.prepare(`SELECT day, ${ASKED}, ${SUMS} FROM ai_calls WHERE ${IN_MONTH} GROUP BY day ORDER BY day DESC`).bind(month),
    env.DB.prepare(`SELECT student_id AS id, ${ASKED}, ${SUMS} FROM ai_calls WHERE ${IN_MONTH} GROUP BY student_id`).bind(month),
    env.DB.prepare("SELECT id, name, daily_limit, revoked_at FROM students ORDER BY name"),
    env.DB.prepare(`SELECT student_id, day, used FROM daily_usage WHERE ${IN_MONTH} AND used > 0`).bind(month),
  ]);
  const { usd_twd, monthly_fee_twd, daily_limit } = await getSettings(env);
  const shared = { feeTwd: monthly_fee_twd, usdTwd: usd_twd, days: daysIn(month) };
  const spent = new Map(byStudent.results.map((r) => [r.id, r]));
  const rows = students.results.map((s) => {
    const mine = spent.get(s.id), limit = s.daily_limit ?? daily_limit;
    spent.delete(s.id);
    const asked = used.results.filter((u) => u.student_id === s.id);
    return {
      id: s.id, name: s.name, revoked: Boolean(s.revoked_at), limit,
      questions: mine?.questions || 0, calls: mine?.calls || 0, usd: mine?.usd || 0,
      used: add(asked, "used"), by_day: Object.fromEntries(asked.map((u) => [u.day, u.used])),
      plan: feePlan({ ...shared, usd: mine?.usd || 0, questions: mine?.questions || 0, dailyLimit: limit }),
    };
  }).filter((r) => !r.revoked || r.calls || r.used); // 停用的學生，當月有用過才列
  const deleted = [...spent.values()]; // 剩下的是 student_id 為 NULL 的帳
  if (deleted.length) rows.push({ id: null, name: "（已刪除）", revoked: true, limit: null, questions: add(deleted, "questions"), calls: add(deleted, "calls"), usd: add(deleted, "usd"), used: null, by_day: {}, plan: null });
  rows.sort((a, b) => b.usd - a.usd);

  const active = rows.filter((r) => !r.revoked).length;
  return {
    month, days_in_month: shared.days, usd_twd, kinds: kinds.results, days: days.results, students: rows, prices: PRICES,
    fee: { active, income_twd: active * monthly_fee_twd, ...feePlan({ ...shared, usd: add(kinds.results, "usd"), questions: add(days.results, "questions"), dailyLimit: daily_limit }) },
  };
}

export async function studentUsage(env, student, month) {
  const [asked, spent] = await env.DB.batch([
    env.DB.prepare(`SELECT day, used FROM daily_usage WHERE ${IN_MONTH} AND student_id = ?2`).bind(month, student.id),
    env.DB.prepare(`SELECT day, ${ASKED}, ${SUMS} FROM ai_calls WHERE ${IN_MONTH} AND student_id = ?2 GROUP BY day`).bind(month, student.id),
  ]);
  const { usd_twd, monthly_fee_twd, daily_limit } = await getSettings(env);
  const limit = student.daily_limit ?? daily_limit;
  const days = [...new Set([...asked.results, ...spent.results].map((r) => r.day))].sort().reverse().map((day) => {
    const c = spent.results.find((r) => r.day === day);
    return { day, used: asked.results.find((r) => r.day === day)?.used || 0, questions: c?.questions || 0, calls: c?.calls || 0, usd: c?.usd || 0 };
  });
  return {
    month, usd_twd, limit, used: add(days, "used"), questions: add(days, "questions"), calls: add(days, "calls"), usd: add(days, "usd"), days,
    plan: feePlan({ feeTwd: monthly_fee_twd, usdTwd: usd_twd, usd: add(days, "usd"), questions: add(days, "questions"), dailyLimit: limit, days: daysIn(month) }),
  };
}

// 自習計時：學生端還沒接上，約定寫在 migrations/0002_teacher_console.sql
const STALE_MS = 5 * 60e3;
export async function studyOf(env, studentId, now = Date.now()) {
  const [recent, days, total] = await env.DB.batch([
    env.DB.prepare("SELECT id, subject, day, started_at, last_beat_at, ended_at, active_seconds FROM study_sessions WHERE student_id = ? ORDER BY started_at DESC LIMIT 50").bind(studentId),
    env.DB.prepare("SELECT day, COUNT(*) AS sessions, SUM(active_seconds) AS seconds FROM study_sessions WHERE student_id = ? GROUP BY day ORDER BY day DESC LIMIT 60").bind(studentId),
    env.DB.prepare("SELECT COALESCE(SUM(active_seconds), 0) AS seconds, COUNT(*) AS sessions FROM study_sessions WHERE student_id = ?").bind(studentId),
  ]);
  const sessions = recent.results.map((s) => ({ ...s, state: s.ended_at !== null ? "ended" : now - s.last_beat_at <= STALE_MS ? "running" : "interrupted" }));
  return {
    current: sessions.find((s) => s.state === "running") || null, sessions, days: days.results,
    today_seconds: days.results.find((d) => d.day === taipeiDay(now))?.seconds || 0, total: total.results[0],
  };
}
