// 書桌的純邏輯：狀態、未讀數、便利貼文字、資料彙整、要不要用 3D。沒有 DOM，可以單獨測試。
import { SUBJECTS } from "../subjects.js";

// 桌面狀態。D（推播落地）與 E（減少動態）是進場方式，桌面內容仍是 A、B、C 之一
export const deskState = ({ unread, tasks }) => (tasks ? "C" : unread > 0 ? "B" : "A");
export const badge = (n) => (n <= 0 ? "" : n > 9 ? "9+" : String(n));

export function ago(ms, now = Date.now()) {
  const m = Math.floor((now - ms) / 60e3);
  if (m < 1) return "剛剛";
  if (m < 60) return `${m} 分鐘前`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} 小時前`;
  const d = Math.floor(m / 1440);
  return d < 30 ? `${d} 天前` : "一個月前";
}

// 便利貼只露老師批註的前 22 字，而且不能透露答案：碰到答案的數值，或「是 12」「= 12」「選 (B)」這種結論，就停在前一個標點
const SAFE = "點信封拆開看老師的說明";
const tokens = (tex) => {
  const s = String(tex || "").replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, "$1/$2");
  return [...(s.match(/\d+(?:\.\d+)?(?:\/\d+)?/g) || []), ...(/^[\s$(（]*([A-E](?:\s*[,、]?\s*[A-E])*)[\s$)）]*$/.exec(s)?.[1].match(/[A-E]/g) || [])];
};
export function snippet(body, answers = [], max = 22) {
  const text = String(body || "").replace(/\$\$[\s\S]*?(?:\$\$|$)|\$[^$]*(?:\$|$)|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g, "〔算式〕").replace(/https?:\/\/\S+/g, "").replace(/[*_`#>|]+/g, "").replace(/\s+/g, " ").trim();
  const stops = [/(?:是|為|爲|得|到|等於|剩|選|答案|[=＝≈:：])\s*[（(]?\s*(?:[-−]?\d|[A-E](?![A-Za-z])|[一二兩三四五六七八九十]+(?:$|[^一-鿿]))/.exec(text)?.index];
  for (const t of new Set(answers.flatMap(tokens))) stops.push(new RegExp(`(?<![\\d.A-Za-z])${t.replace(/[/.]/g, "\\$&")}(?![\\dA-Za-z]|\\.\\d)`).exec(text)?.index);
  const leak = Math.min(...stops.filter((x) => x !== undefined), Infinity);
  let open = text;
  if (leak < Infinity) { const cut = Math.max(...["，", "。", "；", "、", "！", "？", ",", ";", "!", "?", "："].map((p) => text.lastIndexOf(p, leak - 1))); open = text.slice(0, Math.max(0, cut)); }
  const chars = [...open], out = chars.slice(0, max).join("").replace(/[，、；：,;:\s]+$/, "");
  if ([...out].length < 4 || out.replace(/〔算式〕/g, "").trim().length < 2) return SAFE;
  return chars.length > max || leak < Infinity ? `${out}…` : out;
}

export const subjectLine = (q) => [SUBJECTS[q.subject], q.topic].filter(Boolean).join("｜") || "你的題目";
// 便利貼文案三段式：1 則、2–9 則、10 則以上
export function note({ unread, latest, now }) {
  if (!latest) return { title: `鳩特老師回覆了 ${badge(unread)} 題`, text: SAFE, when: "" };
  const topic = latest.topic || SUBJECTS[latest.subject] || "你的題目", when = ago(latest.supplement.updated_at, now);
  const text = snippet(latest.supplement.body, [latest.answer, ...(latest.keys || []).map((k) => k.key_answer)]);
  if (unread > 9) return { title: `鳩特老師整理了【${topic}】等 ${unread} 題批改`, text: "挑最卡的那題先看就好，不用一次補完！", when };
  if (unread > 1) return { title: `鳩特老師回覆了【${subjectLine(latest)}】等 ${unread} 題`, text, when };
  return { title: `鳩特老師批改了【${subjectLine(latest)}】`, text, when };
}

// 桌面要的資料全部來自既有 API，不另外開彙整端點。未讀的詳情先拿好，點信封時不用再等
export async function loadSummary(api, me, now = Date.now()) {
  const [{ lessons }, first] = await Promise.all([api("/api/lessons"), api("/api/questions")]);
  const all = [...first.questions]; let more = first.more;
  const unread = () => all.filter((q) => q.unread);
  for (let page = 0; more && unread().length < me.unread && page < 5; page++) { // 未讀可能在很早以前的題目
    const r = await api(`/api/questions?before=${all.at(-1).created_at}`); all.push(...r.questions); more = r.more;
  }
  const waiting = unread(), got = await Promise.all(waiting.slice(0, 5).map((q) => api(`/api/questions/${q.id}`).catch(() => null)));
  const replies = got.filter((q) => q?.supplement).sort((a, b) => b.supplement.updated_at - a.supplement.updated_at);
  return {
    at: now, unread: me.unread, queue: [...replies.map((q) => q.id), ...waiting.slice(5).map((q) => q.id)], replies: new Map(replies.map((q) => [q.id, q])),
    lesson: lessons[0] || null, total: all.length, more,
    solving: all.filter((q) => q.status === "streaming" && now - q.created_at < 180e3).map((q) => q.id), // 更久的是中斷，交給後端收尾
  };
}

// 低階機一開始就不要載入 3D：記憶體 2GB 以下、省流量、之前量到太慢
export function pick3D({ webgl2, pref, slowUntil = 0, memory, saveData, now = Date.now() }) {
  if (!webgl2) return "no";
  if (pref === "3d") return "force";
  if (pref === "2d" || slowUntil > now || saveData || (memory && memory <= 2)) return "no";
  return memory && memory <= 4 ? "low" : "yes";
}
