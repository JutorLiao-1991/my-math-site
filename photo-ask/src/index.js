import { HttpError, cookie, json } from "./util.js";
import { COOKIE, studentApi, studentByToken } from "./student.js";
import { adminApi } from "./admin.js";
import { purgeExpired, sweepVerify } from "./verify.js";

// 個人連結：驗過 token 就寫進 HttpOnly cookie，網頁程式碼本身讀不到 token
async function openPersonalLink(request, env, token) {
  const url = new URL(request.url);
  if (!(await studentByToken(env, token))) {
    return new Response(null, { status: 302, headers: { Location: "/#/invalid", "Cache-Control": "no-store" } });
  }
  const page = await env.ASSETS.fetch(new URL("/", url));
  const res = new Response(page.body, page);
  res.headers.set("Cache-Control", "no-store");
  res.headers.delete("ETag");
  res.headers.set("Set-Cookie", `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=34560000`);
  return res;
}

// iPhone 的主畫面 App 和 Safari 不共用 cookie，所以 start_url 要帶著個人連結，從圖示打開才認得人。
// 這份檔案只回給本人（用 cookie 認），所以不能被快取。
async function manifest(request, env) {
  const token = cookie(request, COOKIE);
  const known = await studentByToken(env, token);
  return new Response(JSON.stringify({
    id: "/", name: "鳩特拍照問", short_name: "拍照問", lang: "zh-Hant-TW",
    start_url: known ? `/s/${token}` : "/", scope: "/", display: "standalone",
    background_color: "#0f172a", theme_color: "#0f172a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  }), { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-store" } });
}

async function route(request, env, ctx) {
  const url = new URL(request.url);
  const [root, ...path] = url.pathname.split("/").filter(Boolean);
  if (root === "s" && request.method === "GET") return openPersonalLink(request, env, path[0] || "");
  if (url.pathname === "/manifest.webmanifest") return manifest(request, env);
  if (root !== "api") return env.ASSETS.fetch(request);
  // SameSite cookie 之外再擋一層跨站請求
  const origin = request.headers.get("Origin");
  if (request.method !== "GET" && origin && origin !== url.origin) throw new HttpError(403, "來源不對");
  return path[0] === "admin" ? adminApi(request, env, path.slice(1)) : studentApi(request, env, ctx, path);
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await route(request, env, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, code: e.code }, e.status);
      console.error(e.stack || e);
      return json({ error: "系統出了點問題，請稍後再試" }, 500);
    }
  },
  async scheduled(event, env) {
    if (event.cron === "17 19 * * *") await purgeExpired(env);
    else await sweepVerify(env);
  },
};
