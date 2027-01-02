// 老師後台驗收預覽的假資料。學生、題目、留言全部是編的，沒有任何真實學生。
// 欄位和 D1 資料表（migrations/）一樣，tests/e2e/demo-admin.test.mjs 會把同一份資料灌進真的後台，比對兩邊算出來的結果。
import { costUsd } from "../../src/pricing.js";
import { taipeiDay } from "../../src/util.js";

const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR, MODEL = "gemini-3.6-flash";

// 每種呼叫固定用同樣的 token 數，成本才能手算：
// 主答 US$0.01065、抽驗 US$0.01035、追問 US$0.0084、比對詳解 US$0.01035
export const TOKENS = {
  main: { input: 1500, output: 500, think: 620 }, verify: { input: 1900, output: 150, think: 850 },
  followup: { input: 2600, output: 300, think: 300 }, key_check: { input: 1900, output: 150, think: 850 },
};
const TIMES = { main: [3400, 6100], verify: [null, 7200], followup: [2600, 4300], key_check: [null, 6900] };

// 每位學生最近 31 天的題數，第一個是今天，往前推。今天是 12/31 時剛好是整個十二月
export const PEOPLE = [
  { id: "demo-an", name: "測試小安", grade: "高二", devices: 2, seen: 12 * MIN,
    asked: [5, 20, 12, 8, 0, 14, 20, 9, 11, 6, 0, 3, 16, 20, 7, 10, 0, 0, 13, 18, 4, 9, 20, 6, 8, 0, 11, 15, 7, 5, 2] },
  { id: "demo-bo", name: "測試小波", grade: "八年級", devices: 1, seen: 25 * MIN,
    asked: [20, 6, 0, 3, 5, 0, 0, 8, 4, 2, 0, 5, 7, 0, 0, 3, 6, 4, 0, 2, 9, 0, 0, 5, 3, 4, 0, 6, 0, 0, 2] },
  { id: "demo-qing", name: "測試小晴", grade: "高一", devices: 1, seen: 3 * HOUR,
    asked: [1, 0, 2, 0, 0, 3, 0, 1, 0, 0, 0, 2, 0, 0, 4, 0, 0, 0, 1, 0, 0, 2] },
  { id: "demo-yu", name: "測試小宇", grade: "九年級", devices: 0, seen: null, asked: [] },
  { id: "demo-ting", name: "測試小停", grade: "八年級", devices: 0, seen: 25 * DAY, revoked: 20 * DAY,
    asked: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 2, 0, 4, 0, 1] },
];

// 科目、主題、題目、破題、解法、答案
const SENIOR = [
  ["physics", "斜面上的靜摩擦力", "水平推力 $F$ 推著斜面上的木塊，木塊靜止。靜摩擦力的方向是沿斜面向上還是向下？", "把 $F$ 和重力都分解到斜面方向再比大小。", "1. 沿斜面向上的分力是 $F\\cos\\theta$\n2. 沿斜面向下的分力是 $mg\\sin\\theta$\n3. 哪一邊不夠，靜摩擦力就補哪一邊", "比較 $F\\cos\\theta$ 與 $mg\\sin\\theta$：前者小就向上，前者大就向下"],
  ["math", "兩平行平面的距離", "求兩平行平面 $E_1: 2x-y+2z=4$ 與 $E_2: 4x-2y+4z=-1$ 的距離。", "兩平面的係數要先化成一樣，才能代距離公式。", "1. 把 $E_1$ 乘以 2：$4x-2y+4z=8$\n2. 距離 $=\\dfrac{|8-(-1)|}{\\sqrt{4^2+(-2)^2+4^2}}=\\dfrac{9}{6}$", "$\\dfrac{3}{2}$"],
  ["chemistry", "氣體莫耳體積", "某氣體 0.5 莫耳，在 0°C、1 atm 下體積約多少公升？", "先想 1 莫耳氣體在這個狀態下的體積。", "1. 0°C、1 atm 下 1 莫耳氣體約 22.4 L\n2. $0.5\\times 22.4=11.2$", "約 11.2 L"],
  ["biology", "單基因遺傳", "$Aa$ 與 $Aa$ 的子代中，表現隱性性狀的機率是多少？", "畫棋盤方格。", "1. 子代基因型是 $AA$、$Aa$、$Aa$、$aa$\n2. 只有 $aa$ 表現隱性", "$\\dfrac{1}{4}$"],
  ["math", "對數方程式", "解 $\\log_2(x-1)+\\log_2(x+1)=3$。", "先合併成一個對數，再檢查真數要大於 0。", "1. $\\log_2(x^2-1)=3$，所以 $x^2-1=8$\n2. $x=\\pm 3$，真數要大於 0，只取 $x=3$", "$x=3$"],
  ["math", "三角函數的疊合", "求 $y=\\sqrt{3}\\sin x-\\cos x$ 在 $0\\le x\\le \\pi$ 的最小值。", "先疊合成一個正弦函數，再看角度範圍。", "1. $y=2\\sin\\left(x-\\dfrac{\\pi}{6}\\right)$\n2. 角度範圍是 $-\\dfrac{\\pi}{6}$ 到 $\\dfrac{5\\pi}{6}$\n3. 左端點 $x=0$ 時最小", "$-1$"],
  ["earth_science", "月相變化", "傍晚時在正南方看到半個月亮，這一天大約是農曆哪一段時間？", "先畫出太陽、地球、月球的相對位置。", "1. 傍晚太陽在西方\n2. 月球在正南方，和太陽夾角約 $90^\\circ$\n3. 所以是上弦月", "農曆初七、初八（上弦月）"],
  ["physics", "等速圓周運動", "質量 0.5 kg 的物體以 4 m/s 做半徑 2 m 的等速圓周運動，向心力是多少？", "向心力 $F=\\dfrac{mv^2}{r}$。", "1. $F=\\dfrac{0.5\\times 4^2}{2}$\n2. $F=4$", "4 N"],
  ["chemistry", "強酸的 pH 值", "25°C 時，0.01 M 的鹽酸 pH 值是多少？", "鹽酸是強酸，會完全解離。", "1. $[H^+]=0.01=10^{-2}$\n2. $pH=-\\log 10^{-2}=2$", "2"],
];
const JUNIOR = [
  ["math", "一元一次方程式", "某數的 $\\dfrac{3}{4}$ 加 5 等於 14，求某數。", "把某數設成 $x$，先寫出等式。", "1. 列式：$\\dfrac{3}{4}x+5=14$\n2. 兩邊減 5：$\\dfrac{3}{4}x=9$\n3. 兩邊乘以 $\\dfrac{4}{3}$：$x=12$", "$x=12$"],
  ["physics", "浮力", "密度 0.6 g/cm³ 的木塊浮在水面上，沉在水面下的體積占全部的幾分之幾？", "浮體的浮力等於物體重量。", "1. 排開的水重等於木塊重\n2. 水的密度是 1 g/cm³，所以比例是 $\\dfrac{0.6}{1}=\\dfrac{3}{5}$", "$\\dfrac{3}{5}$"],
  ["chemistry", "質量守恆", "2.4 g 的鎂帶完全燃燒，用掉 1.6 g 的氧氣，生成氧化鎂多少克？", "反應前後總質量不變。", "1. $2.4+1.6=4.0$", "4.0 g"],
  ["math", "乘法公式", "用乘法公式計算 $99^2$。", "把 99 看成 $100-1$。", "1. $(100-1)^2=100^2-2\\times 100\\times 1+1^2$\n2. $10000-200+1=9801$", "9801"],
  ["biology", "光合作用", "綠色植物的光合作用在細胞的哪個構造進行？", "想想葉子為什麼是綠色的。", "1. 葉綠素在葉綠體裡\n2. 光合作用在葉綠體進行", "葉綠體"],
  ["earth_science", "地震規模與震度", "同一次地震，各地測到的規模會不一樣嗎？", "分清楚「釋放的能量」和「搖晃的程度」。", "1. 規模代表釋放的能量，一次地震只有一個\n2. 震度代表當地搖晃的程度，各地可能不同", "不會，不同的是震度"],
];

// 特別安排的題目：key 是由新到舊的第幾題
const passed = (answer) => ({ own_answer: answer, recognition_ok: true, answer_match: true, solution_valid: true, beyond_curriculum: false, beyond_tools: [], note: "" });
const SPECIAL = {
  "demo-an": {
    0: { state: "ask_teacher", note: "可以畫力圖給我看嗎？", flag: "ask_teacher" },
    1: { state: "confused", note: "為什麼要先乘以 2？", flag: "confused", talk: ["為什麼兩個平面的係數要先變一樣？", "距離公式是拿兩個常數項相減，$x$、$y$、$z$ 的係數一樣時才能比較。\n\n$E_1$ 乘以 2 還是同一個平面，只是寫法不同。"] },
    2: { state: "understood", verify: "ok" },
    3: { verify: "bad", own: "$\\dfrac{3}{4}$", why: "驗證模型把題目看成「表現顯性性狀」，請老師確認原圖。" },
    4: { subject: null },
    5: { state: "doubt", note: "詳解寫的是 -2", key: { answer: "$-2$", note: "詳解取了 $\\sin$ 的最小值 $-1$，沒有考慮角度範圍，詳解可能有誤。" },
      supplement: { body: "你的懷疑很有道理，但這題 **AI 是對的**。\n\n括號裡的角度只從 $-\\dfrac{\\pi}{6}$ 走到 $\\dfrac{5\\pi}{6}$，走不到 $-\\dfrac{\\pi}{2}$，所以最小值在左端點，是 $-1$。", image: true, video: "", read: true } },
    6: { state: "ask_teacher", note: "半月有兩種，怎麼分？", supplement: { body: "看**什麼時候出現在正南方**就好：\n\n- 傍晚在正南方：上弦月\n- 清晨在正南方：下弦月", image: false, video: "https://example.com/?demo=moon-phase", read: false } },
    8: { verify: "failed" },
  },
  "demo-bo": {
    0: { state: "confused", note: "第 3 步看不懂", flag: "confused" },
    1: { state: "understood", verify: "ok" },
    3: { state: "ask_teacher", note: "", supplement: { body: "$99$ 和 $100$ 只差 1，所以拆成 $100-1$ 最好算。下次看到 $101$、$98$ 也可以這樣想。", image: false, video: "", read: true } },
  },
  "demo-qing": { 0: { state: "doubt", note: "我算出來是向上", flag: "doubt" } },
};

const LESSONS = [
  ["demo-an", "math", "三角函數疊合：正負號不寫反", "疊合時先提出 $\\sqrt{a^2+b^2}$，剩下的兩個係數就是同一個角的 $\\cos$ 和 $\\sin$。\n\n口訣：**跟著 $\\sin$ 的係數是 $\\cos$，跟著 $\\cos$ 的係數是 $\\sin$**。", false, "", 2 * HOUR, null],
  ["demo-an", "physics", "力圖三步驟", "1. 先圈出要分析的物體\n2. 畫重力\n3. 沿著物體邊緣找接觸面，一個一個畫", true, "", 2 * DAY, 47 * HOUR],
  ["demo-an", "earth_science", "月相影片", "", false, "https://example.com/?demo=lesson-video", 5 * DAY, 4 * DAY],
  ["demo-bo", "math", "列式之前先設未知數", "把題目問的東西設成 $x$，再把中文一句一句翻成算式。", false, "", 26 * HOUR, null],
  ["demo-bo", "physics", "浮體題：先寫「浮力＝重量」", "圖上先標向上的浮力和向下的重力，兩個一樣長。", true, "https://example.com/?demo=buoyancy", 6 * DAY, 5 * DAY],
  ["demo-qing", "physics", "摩擦力的方向怎麼判斷", "先假設沒有摩擦力，看物體會往哪裡滑，摩擦力就往反方向。", false, "", 3 * DAY, 2 * DAY],
];

// 幾天前、開始時間（距離今天的現在）、分鐘、科目、狀態
const STUDY = [
  ["demo-an", 0, 25, 25, "math", "running"], ["demo-an", 0, 120, 48, "physics", "ended"], ["demo-an", 1, 90, 52, "math", "ended"], ["demo-an", 2, 60, 35, "chemistry", "ended"], ["demo-an", 4, 150, 71, "math", "ended"],
  ["demo-bo", 0, 70, 18, "math", "interrupted"], ["demo-bo", 1, 45, 30, null, "ended"], ["demo-bo", 3, 80, 40, "biology", "ended"],
  ["demo-qing", 5, 100, 55, "physics", "ended"],
];

export function makeData(now) {
  const t = { students: [], push_subscriptions: [], daily_usage: [], questions: [], messages: [], ask_signals: [], answer_keys: [], flags: [], supplements: [], supplement_images: [], ai_calls: [], lessons: [], lesson_images: [], study_sessions: [], settings: [] };
  const call = (kind, q, day, ok = 1) => {
    const u = ok ? TOKENS[kind] : { input: 0, output: 0, think: 0 }, [first, total] = TIMES[kind];
    t.ai_calls.push({ id: t.ai_calls.length + 1, created_at: q.created_at, day, student_id: q.student_id, question_id: q.id, kind, model: MODEL,
      input_tokens: u.input, output_tokens: u.output, think_tokens: u.think, cost_usd: costUsd(MODEL, u, now), first_ms: ok ? first : null, total_ms: ok ? total : 30000, ok });
  };

  PEOPLE.forEach((p, who) => {
    const bank = p.grade.startsWith("高") ? SENIOR : JUNIOR, special = SPECIAL[p.id] || {};
    t.students.push({ id: p.id, name: p.name, grade: p.grade, token_hash: `demo:${p.id}`, daily_limit: 20, consent_at: p.seen === null ? null : now - 40 * DAY, created_at: now - 41 * DAY + who, last_seen_at: p.seen === null ? null : now - p.seen, revoked_at: p.revoked ? now - p.revoked : null });
    for (let i = 0; i < p.devices; i++) t.push_subscriptions.push({ endpoint: `demo:${p.id}:${i}`, student_id: p.id, p256dh: "demo", auth: "demo", created_at: now - 39 * DAY });
    let k = 0; // 由新到舊的第幾題
    p.asked.forEach((n, ago) => {
      if (!n) return;
      const day = taipeiDay(now - ago * DAY), noon = Date.parse(`${day}T12:00:00+08:00`);
      t.daily_usage.push({ student_id: p.id, day, used: n, attempts: n });
      for (let j = 0; j < n; j++, k++) {
        const s = special[k] || (k % 10 === 4 ? { verify: "ok" } : k % 3 === 0 ? { state: "understood" } : {});
        const [subject, topic, recognized, hint, solution, answer] = bank[k % bank.length], id = `${p.id}-q${k}`;
        const at = (ago ? noon + 9 * HOUR - j * 17 * MIN : now - (j + 1) * 11 * MIN) + who; // 前幾天的題目從晚上九點往前排
        const q = { id, student_id: p.id, created_at: at, status: "done", photo_key: `q/${id}.jpg`, recognized, hint, solution, answer, topic, ai_beyond: 0,
          student_state: s.state || null, student_note: s.note || "", verify_status: { ok: "done", bad: "done", failed: "failed" }[s.verify] || "none", verify_attempts: s.verify === "failed" ? 3 : s.verify ? 1 : 0,
          verify_started_at: s.verify ? at + 8e3 : null, verify_ok: s.verify === "ok" ? 1 : s.verify === "bad" ? 0 : null, verify_beyond: 0,
          verify_json: s.verify === "ok" ? JSON.stringify(passed(answer)) : s.verify === "bad" ? JSON.stringify({ ...passed(s.own), recognition_ok: false, answer_match: false, note: s.why }) : null,
          error: null, subject: s.subject === null ? null : subject };
        t.questions.push(q);
        call("main", q, day);
        if (s.verify === "failed") for (let x = 0; x < 3; x++) call("verify", q, day, 0); else if (s.verify) call("verify", q, day);
        const flag = (reason, done = null) => t.flags.push({ question_id: id, reason, created_at: at + 2 * MIN, resolved_at: done });
        const signal = (reason) => t.ask_signals.push({ question_id: id, reason, detail: "", created_at: at + 2 * MIN });
        if (s.flag) flag(s.flag);
        if (s.verify === "bad") { flag("mismatch"); signal("mismatch"); }
        if (s.verify === "failed") flag("verify_failed");
        if (["confused", "doubt"].includes(s.state)) signal(s.state);
        if (s.talk) { s.talk.forEach((text, i) => t.messages.push({ id: t.messages.length + 1, question_id: id, role: i % 2 ? "ai" : "student", kind: "followup", text, mark: null, created_at: at + (3 + i) * MIN })); call("followup", q, day); }
        if (s.key) {
          t.answer_keys.push({ id: `${id}-key`, question_id: id, photo_key: `k/${id}.jpg`, created_at: at + 5 * MIN, status: "done", verdict: "mismatch", key_answer: s.key.answer, steps: "[]", explanation: "我重新檢查過，角度範圍走不到 $-\\dfrac{\\pi}{2}$，所以答案仍是 $-1$。", teacher_note: s.key.note, closed_at: null });
          call("key_check", q, day);
        }
        if (s.supplement) {
          const { body, image, video, read } = s.supplement, done = at + 40 * MIN;
          for (const r of [s.state, ...(s.key ? ["key_mismatch"] : [])]) flag(r, done);
          t.supplements.push({ id: `${id}-s`, question_id: id, body, video_url: video, visibility: "private", shared_problem: "", created_at: done, updated_at: done, read_at: read ? done + 25 * MIN : null });
          if (image) t.supplement_images.push({ id: `${id}-s1`, supplement_id: `${id}-s`, r2_key: `s/${id}.jpg`, position: 0 });
        }
      }
    });
  });

  // AI 失敗的一題：不算進額度，也沒有解答
  const day = taipeiDay(now - DAY), old = t.questions.find((q) => q.id === "demo-an-q8");
  const failed = { ...old, id: "demo-an-failed", created_at: old.created_at - 5 * MIN, status: "error", photo_key: "q/demo-an-failed.jpg", recognized: "", hint: "", solution: "", answer: "", topic: "", subject: "math", verify_status: "none", verify_attempts: 0, verify_started_at: null, error: "AI 沒有回應（示範）" };
  t.questions.push(failed); call("main", failed, day, 0);

  LESSONS.forEach(([student_id, subject, title, body, image, video_url, ago, read], i) => {
    const id = `demo-lesson-${i + 1}`;
    t.lessons.push({ id, student_id, subject, title, body, video_url, created_at: now - ago, updated_at: now - ago, read_at: read === null ? null : now - read });
    if (image) t.lesson_images.push({ id: `${id}-1`, lesson_id: id, r2_key: `l/${id}.jpg`, position: 0 });
  });
  STUDY.forEach(([student_id, days, before, minutes, subject, state], i) => {
    const start = now - days * DAY - before * MIN, end = start + minutes * MIN;
    t.study_sessions.push({ id: `demo-study-${i + 1}`, student_id, subject, day: taipeiDay(now - days * DAY), started_at: start, last_beat_at: state === "running" ? now : end, ended_at: state === "ended" ? end : null, active_seconds: minutes * 60 });
  });
  return t;
}
