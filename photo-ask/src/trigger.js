// 什麼時候請學生翻拍詳解：全部由這裡的程式判斷。模型只提供結構化訊號（===資料=== 的 JSON），不決定要不要問。

// 原因 → 等級。hard：答案標「暫定」並主動問；student：學生自己有疑慮，主動問；soft：附可選按鈕。
export const LEVEL = {
  mismatch: "hard", check_failed: "hard", choice_none: "hard", choice_many: "hard", unclear: "hard", missing: "hard",
  confused: "student", doubt: "student", repeat: "student", challenged: "student",
  uncertain: "soft", figure: "soft", multipart: "soft", rounding: "soft", proof: "soft",
};
const RANK = ["none", "soft", "student", "hard"];

export const levelOf = (reasons) =>
  reasons.reduce((top, r) => (RANK.indexOf(LEVEL[r]) > RANK.indexOf(top) ? LEVEL[r] : top), "none");

const list = (v) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : [])
  .filter((x) => typeof x === "string" && x.trim() && !/^(無|沒有|none)$/i.test(x.trim())).map((x) => x.trim().slice(0, 200)).slice(0, 5);

// 題目文字本身看得出來的高風險題型；模型漏報時補上
const RISK = {
  figure: /如圖|[上下左右附]圖|圖[中示]|圖形/,
  multipart: /[(（]\s*[1１]\s*[)）][\s\S]*[(（]\s*[2２]\s*[)）]/,
  rounding: /四捨五入|無條件(進|捨)|近似值|有效數字|換算|小數點?後?第/,
  proof: /證明|試證|求證/,
};

// 回傳 [{ reason, detail }]；沒有任何原因就是「不打擾」
export function judgeAnswer(meta = {}, recognized = "") {
  const out = new Map();
  const add = (reason, detail = "") => { if (!out.has(reason) || detail) out.set(reason, detail); };

  if (meta.check === "fail") add("check_failed");
  const kind = meta.choice?.kind;
  const isChoice = kind === "single" || kind === "multi";
  if (isChoice) {
    const picked = list(meta.choice.picked), options = list(meta.choice.options);
    const valid = picked.filter((p) => !options.length || options.includes(p));
    if (!valid.length || valid.length < picked.length) add("choice_none");
    else if (kind === "single" && valid.length > 1) add("choice_many", valid.join("、"));
  }
  const unclear = list(meta.unclear), missing = list(meta.missing);
  if (unclear.length || recognized.includes("看不清楚")) add("unclear", unclear.join("；"));
  if (missing.length) add("missing", missing.join("；"));

  // 只有明確說 high 才算有把握；沒給、寫錯格式都當成不確定
  if (meta.confidence !== "high" || !["pass", "none"].includes(meta.check)) add("uncertain");
  const types = list(meta.types);
  for (const [type, re] of Object.entries(RISK)) {
    if (type === "multipart" && isChoice) continue; // 選擇題的 (1)(2)(3) 是選項，不是小題
    if (types.includes(type) || re.test(recognized)) add(type);
  }
  return [...out].map(([reason, detail]) => ({ reason, detail }));
}

// 追問裡的質疑語氣
const DOUBT = /(答案|結果|你).{0,8}(不對|錯|不一樣|不同|怪)|算錯|寫錯|不對吧|是不是錯|確定嗎|真的嗎|(詳解|解答|課本|老師|同學).{0,6}(是|寫|說|算)/;
export const soundsDoubtful = (text) => DOUBT.test(text);

// 同一位學生是不是又問了同一題：數字要完全相同，文字要很像
const digits = (s) => (s.match(/\d+/g) || []).join(",");
const bare = (s) => s.replace(/\\[a-zA-Z]+|[\s\p{P}\p{S}]/gu, "");
export function sameQuestion(a, b) {
  const x = bare(a), y = bare(b);
  if (x.length < 8 || y.length < 8 || digits(a) !== digits(b)) return false;
  const grams = (s) => { const m = new Map(); for (let i = 0; i < s.length - 1; i++) { const g = s.slice(i, i + 2); m.set(g, (m.get(g) || 0) + 1); } return m; };
  const gx = grams(x), gy = grams(y);
  let hit = 0;
  for (const [g, n] of gx) hit += Math.min(n, gy.get(g) || 0);
  return (2 * hit) / (x.length + y.length - 2) >= 0.85;
}

// ---------- 比對 AI 答案與詳解答案 ----------
function plain(s) {
  return String(s).normalize("NFKC").replace(/\$|\\left|\\right|\\[,;:! ]|\s|[。]+$/g, "")
    .replace(/\\(?:d|t)?frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)").replace(/^(?:答案?|答)[::]?/, "").replace(/^[a-zA-Z]=/, "");
}
function choiceSet(s) {
  const letters = s.replace(/[(),、.]/g, "");
  if (/^[A-E]{1,5}$/i.test(letters)) return [...new Set(letters.toUpperCase())].sort().join("");
  return /^(\([1-5]\)[,、]?)+$/.test(s) ? [...new Set(s.match(/\d/g))].sort().join("") : null;
}
function number(s) {
  const m = /^([-+]?)\(?([-+]?\d+(?:\.\d+)?)\)?(?:\/\(?(\d+(?:\.\d+)?)\)?)?$/.exec(s);
  return m ? (m[1] === "-" ? -1 : 1) * Number(m[2]) / (m[3] ? Number(m[3]) : 1) : null;
}
// true／false＝程式就能確定；null＝要看模型判斷（例如式子寫法不同、有沒有單位、四捨五入）
export function compareAnswers(ai, key) {
  const a = plain(ai), b = plain(key);
  if (!a || !b) return null;
  if (a === b) return true;
  const ca = choiceSet(a), cb = choiceSet(b);
  if (ca && cb) return ca === cb;
  // 一邊寫選項代號、一邊寫選項內容時，不能直接比數字
  const option = (s) => /^\(?[1-5]\)?$/.test(s);
  if (option(a) !== option(b)) return null;
  const na = number(a), nb = number(b);
  if (na === null || nb === null) return null;
  if (Math.abs(na - nb) < 1e-9) return true;
  return Math.abs(na - nb) <= 0.01 * Math.max(Math.abs(na), Math.abs(nb)) ? null : false;
}

// 詳解照片的處理結果
export function judgeKey(result, aiAnswer) {
  if (result.readable !== true) return "unreadable";
  if (result.same_question !== true) return "other";
  return (compareAnswers(aiAnswer, result.key_answer || "") ?? result.equal === true) ? "match" : "mismatch";
}

export const STUCK = {
  first_step: "第一步就卡住", formula: "某個公式不懂", skipped: "中間跳步看不懂", different: "跟我算的不同", other: "看不懂這裡",
};
