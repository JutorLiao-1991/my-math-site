// 書桌（虛擬自習室）的純邏輯：不需要瀏覽器，也不需要安裝套件。畫面行為見 tests/e2e/desk-ui.mjs。
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import vm from "node:vm";
import * as gl from "../../public/desk/gl.js";
import { bounds, CONTENT, CROP, HIT, ITEMS, look, matrix3d, projection, ROOM, screenQuad, SEAT, toScreen } from "../../public/desk/layout.js";
import { ago, badge, deskState, loadSummary, note, pick3D, snippet, subjectLine } from "../../public/desk/logic.js";

const file = (p) => readFileSync(new URL(`../../public/${p}`, import.meta.url), "utf8");
const MIN = 60e3, DAY = 864e5;

// boot.js 是 <head> 裡的一般 script，用假的瀏覽器物件跑
function boot({ hash = "", local = {}, session = {}, reduced = false, blocked = false } = {}) {
  const attrs = {}, listeners = {}, clicked = [], area = (o) => ({ getItem: (k) => { if (blocked) throw new Error("blocked"); return o[k] ?? null; }, setItem: (k, v) => { if (blocked) throw new Error("blocked"); o[k] = v; } });
  const ctx = { window: null, performance, Date, location: { hash }, matchMedia: () => ({ matches: reduced }), localStorage: area(local), sessionStorage: area(session),
    document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } }, addEventListener: (k, f) => { listeners[k] = f; }, getElementById: (id) => ({ click: () => clicked.push(id) }) } };
  ctx.window = ctx; vm.runInNewContext(file("desk/boot.js"), ctx);
  return { api: ctx.deskBoot, attrs, listeners, clicked, local, session };
}

test("進場：每天第一次完整開門，當日回訪快入，同分頁換頁與深連結 0 秒", () => {
  const { choose } = boot().api, t = "2026-12-29";
  assert.equal(choose({ last: null, today: t }), "door");
  assert.equal(choose({ last: "2026-12-28", today: t }), "door");
  assert.equal(choose({ last: t, today: t }), "warm");
  assert.equal(choose({ last: t, today: t, mounted: true }), "none");
  assert.equal(choose({ last: null, today: t, deep: true }), "none");
  assert.equal(choose({ last: null, today: t, reduced: true }), "fade", "減少動態只淡入");
  assert.equal(choose({ last: null, today: t, reduced: true, deep: true }), "none");
});

test("進場：起播就記下台灣日期；深連結不消耗當天的開門動畫", () => {
  const home = { jutor_desk_home: "1" };
  const a = boot({ local: { ...home } });
  assert.equal(a.attrs["data-enter"], "door"); assert.equal(a.attrs["data-layer"], "desk");
  assert.equal(a.local.jutor_desk_last_door_date, a.api.today()); assert.equal(a.session.jutor_desk_mounted, "1");
  assert.equal(boot({ local: a.local }).attrs["data-enter"], "warm");
  assert.equal(boot({ local: a.local, session: a.session }).attrs["data-enter"], "none");
  const deep = boot({ hash: "#/q/abc", local: { ...home } });
  assert.deepEqual(deep.attrs, {}, "深連結不先畫門"); assert.equal(deep.api.begin(true), "none");
  assert.equal(deep.local.jutor_desk_last_door_date, undefined);
  assert.equal(a.api.today(Date.UTC(2026, 11, 28, 15, 59)), "2026-12-28"); assert.equal(a.api.today(Date.UTC(2026, 11, 28, 16, 0)), "2026-12-29", "台灣午夜換日");
});

test("進場：還沒看過說明的人不先畫書桌；儲存空間被擋也不會壞", () => {
  assert.deepEqual(boot().attrs, {});
  const b = boot({ blocked: true }); assert.equal(b.api.begin(false), "door");
});

test("拍照鈕不依賴 app.js：boot.js 直接打開檔案選擇", () => {
  const b = boot(), press = (disabled) => b.listeners.click({ target: { closest: (s) => (s === "[data-pick]" ? { disabled, getAttribute: () => "cam" } : null) } });
  press(false); assert.deepEqual(b.clicked, ["cam"]); press(true); assert.deepEqual(b.clicked, ["cam"], "額度用完時不開相機");
});

test("桌面狀態與未讀數", () => {
  assert.equal(deskState({ unread: 0, tasks: 0 }), "A"); assert.equal(deskState({ unread: 3, tasks: 0 }), "B"); assert.equal(deskState({ unread: 3, tasks: 1 }), "C");
  assert.deepEqual([0, 1, 9, 10, 120].map(badge), ["", "1", "9", "9+", "9+"]);
  const t = Date.UTC(2026, 11, 29);
  assert.deepEqual([0, 5 * MIN, 3 * 60 * MIN, 2 * DAY, 40 * DAY].map((d) => ago(t - d, t)), ["剛剛", "5 分鐘前", "3 小時前", "2 天前", "一個月前"]);
});

test("便利貼：只露批註前 22 字，而且不含答案數值", () => {
  assert.equal(snippet("輔助線方向抓得很準！靜摩擦力沒有固定方向，哪邊不夠就補哪邊。", ["看大小"]), "輔助線方向抓得很準！靜摩擦力沒有固定方向，哪…", "剛好 22 字");
  for (const [body, answers] of [
    ["移項沒問題，所以答案是 12，下次記得驗算。", ["$x = 12$"]], ["兩邊同除之後得到 $x=12$，檢查一下。", ["$12$"]],
    ["距離公式代進去就是 3/2，係數先化同。", ["$\\dfrac{3}{2}$"]], ["刪去法用得好，選 (B) 才對。", ["B"]], ["要選 C，因為另外三個都不合。", ["(C)"]],
    ["先通分，x = 7 就出來了。", ["$8$"]], ["這題 12 種排法，別忘了對稱。", ["12"]],
  ]) {
    const s = snippet(body, answers);
    assert.ok([...s].length <= 23, s); assert.doesNotMatch(s, /\d|\([A-E]\)|選 ?[A-E]/, `「${body}」→「${s}」`);
  }
  assert.equal(snippet("12", ["12"]), "點信封拆開看老師的說明"); assert.equal(snippet("", []), "點信封拆開看老師的說明");
  assert.ok(!snippet("看這裡 https://example.com/a 的圖，再想一次。", []).includes("http"));
  assert.match(snippet("把 $x$ 移到左邊，正負號要變。", []), /^把 ?〔算式〕/);
});

test("便利貼：1 則、2 到 9 則、10 則以上三種文案", () => {
  const now = Date.UTC(2026, 11, 29), latest = { subject: "physics", topic: "斜面上的靜摩擦力", answer: "", supplement: { body: "輔助線方向抓得很準！", updated_at: now - 5 * MIN } };
  assert.deepEqual(note({ unread: 1, latest, now }), { title: "鳩特老師批改了【物理｜斜面上的靜摩擦力】", text: "輔助線方向抓得很準！", when: "5 分鐘前" });
  assert.equal(note({ unread: 3, latest, now }).title, "鳩特老師回覆了【物理｜斜面上的靜摩擦力】等 3 題");
  const many = note({ unread: 12, latest, now }); assert.match(many.title, /等 12 題批改$/); assert.match(many.text, /挑最卡的那題/);
  assert.equal(note({ unread: 2, now }).title, "鳩特老師回覆了 2 題", "詳情拿不到時也不會空白");
  assert.equal(subjectLine({}), "你的題目"); assert.equal(subjectLine({ topic: "二次函數" }), "二次函數", "還沒分科時只寫主題");
  // 更正過的題目，詳解答案也不能露出來
  assert.doesNotMatch(note({ unread: 1, now, latest: { ...latest, answer: "3", keys: [{ key_answer: "$16$" }], supplement: { body: "你的 16 沒有寫錯，是分母看錯。", updated_at: now } } }).text, /16/);
});

test("彙整：未讀照補充時間排序、往前翻頁找舊題、詳情壞掉不影響其他題", async () => {
  const now = Date.UTC(2026, 11, 29), Q = (id, unread, age, status = "done") => ({ id, unread, status, created_at: now - age }), calls = [];
  const api = async (p) => {
    calls.push(p);
    if (p === "/api/lessons") return { lessons: [{ id: "L1" }, { id: "L2" }] };
    if (p === "/api/questions") return { questions: [Q("s", 0, MIN, "streaming"), Q("a", 1, 2 * MIN), Q("dead", 0, 20 * MIN, "streaming")], more: true };
    if (p.startsWith("/api/questions?before=")) return { questions: [Q("b", 1, DAY), Q("c", 1, 2 * DAY)], more: false };
    if (p.endsWith("/c")) throw new Error("壞掉");
    return { id: p.at(-1), supplement: { updated_at: p.endsWith("/b") ? now : now - DAY } };
  };
  const r = await loadSummary(api, { unread: 3 }, now);
  assert.deepEqual(r.queue, ["b", "a"]); assert.equal(r.unread, 3); assert.equal(r.total, 5); assert.equal(r.lesson.id, "L1");
  assert.deepEqual(r.solving, ["s"], "超過 3 分鐘的是中斷，不放在桌上"); assert.equal(r.replies.get("a").id, "a");
  calls.length = 0; await loadSummary(api, { unread: 1 }, now); assert.ok(!calls.some((c) => c.includes("before")), "未讀都在第一頁時不多翻");
});

test("3D 或 2D：沒有 WebGL2、省流量、記憶體不足、量過太慢都改用 2D；使用者可以自己選", () => {
  const ok = { webgl2: true, memory: 8 };
  assert.equal(pick3D(ok), "yes"); assert.equal(pick3D({ webgl2: true }), "yes", "iPhone 不提供記憶體資訊"); assert.equal(pick3D({ ...ok, memory: 4 }), "low");
  for (const bad of [{ webgl2: false }, { memory: 2 }, { saveData: true }, { slowUntil: Date.now() + DAY }, { pref: "2d" }]) assert.equal(pick3D({ ...ok, ...bad }), "no", JSON.stringify(bad));
  assert.equal(pick3D({ webgl2: true, memory: 2, pref: "3d" }), "force"); assert.equal(pick3D({ webgl2: false, pref: "3d" }), "no"); assert.equal(pick3D({ ...ok, slowUntil: Date.now() - 1 }), "yes", "14 天後再試一次");
});

// 和 desk.css 的 --s、--oy 相同的取景
const fitOf = (W, H) => { const w = Math.min(W, 560), cta = 104, top = 56, s = Math.min((w / 2 - 12) / CONTENT.half, (H - top - cta) / 0.497); return { s, ox: w / 2, oy: H - cta - CONTENT.bottom * s, w, cta }; };
test("版面：各種手機尺寸，物件都在畫面內、大於 44px、不會壓到拍照鈕", () => {
  const view = look(SEAT.eye, SEAT.at);
  for (const [W, H] of [[320, 568], [360, 560], [360, 640], [390, 664], [390, 844], [430, 932], [1280, 720]]) {
    const f = fitOf(W, H);
    for (const name of ["board", "mail", "pad", "task", "book", "sticky"]) {
      const r = bounds(screenQuad(ITEMS[name], view, f)), at = `${W}×${H} ${name} ${JSON.stringify(r)}`;
      assert.ok(r.w >= 44 && r.h >= 44, at); assert.ok(r.x >= 0 && r.x + r.w <= f.w + 0.5, at); assert.ok(r.y >= 40 && r.y + r.h <= H - f.cta + 0.5, at);
    }
    for (const [k, p] of Object.entries(HIT)) { const r = bounds(p.map((q) => toScreen(q, view, f))); assert.ok(r.w >= 44 && r.h >= 44, `${W}×${H} ${k}`); }
  }
  assert.deepEqual(bounds([[10, 10], [20, 20]]), { x: -7, y: -7, w: 44, h: 44 }, "太小的往外補到 44");
});

test("版面：3D 投影、CSS 靜態圖、文字貼合用的是同一組座標", () => {
  const view = look(SEAT.eye, SEAT.at), W = 390, H = 780, f = fitOf(W, H), P = projection(f, W, H), p = [0.7, 1.1, -0.4], e = [0, 1, 2].map((r) => view[r] * p[0] + view[4 + r] * p[1] + view[8 + r] * p[2] + view[12 + r]);
  const c = [0, 1, 2, 3].map((r) => P[r] * e[0] + P[4 + r] * e[1] + P[8 + r] * e[2] + P[12 + r]), [x, y] = toScreen(p, view, f);
  assert.ok(Math.abs(((c[0] / c[3] + 1) / 2) * W - x) < 0.01 && Math.abs(((1 - c[1] / c[3]) / 2) * H - y) < 0.01, "GL 與 2D 投影一致");
  const q = [[10, 20], [210, 30], [190, 140], [30, 120]], m = /\((.*)\)/.exec(matrix3d(100, 50, q))[1].split(",").map(Number);
  [[0, 0], [100, 0], [100, 50], [0, 50]].forEach(([u, v], k) => { const w = m[3] * u + m[7] * v + m[15]; assert.ok(Math.abs((m[0] * u + m[4] * v + m[12]) / w - q[k][0]) < 0.05 && Math.abs((m[1] * u + m[5] * v + m[13]) / w - q[k][1]) < 0.05, `角 ${k}`); });
  const css = file("desk/desk.css"), num = (n) => String(Math.abs(+n.toFixed(3))).replace(/^0/, "");
  assert.ok(css.includes(`/ ${num(CONTENT.half)}, `) && css.includes(`/ ${num(CONTENT.bottom - CONTENT.top)})`) && css.includes(`${num(CONTENT.bottom)} * var(--s))`), "CONTENT");
  for (const [sel, b] of [[".desk-still {", ROOM], [".desk-art {", CROP]]) { const rule = css.slice(css.indexOf(sel)).split("}")[0]; for (const n of [b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0]) assert.ok(rule.includes(`${num(n)} * var(--s)`), `${sel} 缺 ${num(n)}`); }
});

test("模型：每一種零件的三角形都朝外，不會看到內側", () => {
  for (const [name, { p, n, i }] of Object.entries({ 球: gl.ellipsoid(1, 0.8, 0.6), 方塊: gl.box(1, 2, 3, 0.1), 圓管: gl.tube([[0, 0, 0], [0.4, 1, 0]], 0.2), 旋轉體: gl.lathe([[0.001, 0], [0.5, 0], [0.4, 1], [0.001, 1]]), 稜柱: gl.prism([[0, 0], [1, 0], [0.5, 1]], 0.2) })) {
    for (let t = 0; t < i.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => Array.from(p.slice(i[t + k] * 3, i[t + k] * 3 + 3))), u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]), f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      if (Math.hypot(...f) < 1e-6) continue;
      assert.ok([0, 1, 2].reduce((s, k) => s + f[k] * n[i[t] * 3 + k], 0) > 0, `${name} 第 ${t / 3} 個三角形`);
    }
  }
});

test("離線與載入：書桌檔案都在 Service Worker 清單，靜態圖每張不超過 30KB，不含行內 script", () => {
  const sw = file("sw.js"), dir = new URL("../../public/desk/", import.meta.url), files = readdirSync(dir);
  for (const f of files) assert.ok(sw.includes(`/desk/${f}`), f);
  for (const f of files.filter((x) => x.endsWith(".webp"))) assert.ok(statSync(new URL(f, dir)).size < 30 * 1024, f);
  const html = file("index.html"); assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)/, "CSP 不允許行內 script"); assert.doesNotMatch(html, /\son\w+=/);
  for (const f of files.filter((x) => x.endsWith(".js"))) assert.doesNotMatch(file(`desk/${f}`), /https?:\/\/(?!www\.w3\.org)/, `${f} 不可以連外`);
});
