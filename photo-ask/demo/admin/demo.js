// 老師後台驗收預覽：載入真的 public/admin.js，只把 /api/admin 換成瀏覽器記憶體裡的假資料。Worker 不會部署這個資料夾。
import { createApi, DEMO_NOW, DEMO_PASSWORD } from "./api.js";

const LOGIN = "admin_demo_login"; // 重新整理後不用再登入一次；假資料則一律還原
const api = createApi({ now: DEMO_NOW, loggedIn: sessionStorage.getItem(LOGIN) === "1", onLogin: (on) => (on ? sessionStorage.setItem(LOGIN, "1") : sessionStorage.removeItem(LOGIN)) });

const real = window.fetch.bind(window);
window.fetch = (url, opts = {}) => (String(url).startsWith("/api/") ? api.handle(opts.method || "GET", String(url), opts.body) : real(url, opts));

// 圖片不走 fetch：換成占位圖，或剛剛在預覽裡上傳的那一張
const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src");
Object.defineProperty(HTMLImageElement.prototype, "src", { ...src, set(v) { src.set.call(this, String(v).startsWith("/api/") ? api.image(String(v)) : v); } });

document.querySelector("#demo-bar button").onclick = () => location.reload();

// 正式畫面沒有的說明，只在預覽補上：登入頁的示範密碼、自習頁的缺口
const note = (text) => Object.assign(document.createElement("p"), { className: "notice demo-note", textContent: text });
new MutationObserver(() => {
  if (document.querySelector("#app .demo-note")) return;
  const password = document.querySelector("#app input[type=password]");
  if (password) {
    password.closest("label").before(note(`這是假資料預覽，不是正式後台。示範密碼 ${DEMO_PASSWORD} 已經填好，直接按「登入」。假資料的「今天」固定是 2026/12/31。`));
    password.value = DEMO_PASSWORD;
  }
  if (/^#\/student\/[^/]+\/study/.test(location.hash)) document.querySelector("#app .notice")?.after(note("下面的時間都是假資料。學生端尚未接上，正式後台目前不會有真資料。"));
}).observe(document.querySelector("#app"), { childList: true });

await import("../../public/admin.js");
