// 只快取頁面外殼（離線時至少打得開），/api 與個人連結一律不快取。
const CACHE = "photo-ask-shell-v3";
const SHELL = ["/", "/app.css", "/app.js", "/common.js", "/photo.js", "/render.js", "/subjects.js", "/desk/boot.js", "/desk/desk.css", "/desk/desk.js", "/desk/logic.js", "/desk/layout.js", "/desk/scene.js", "/desk/gl.js", "/desk/door.webp", "/desk/room.webp", "/desk/still-a.webp", "/desk/still-b.webp", "/desk/still-b2.webp", "/desk/still-c.webp", "/vendor/katex/katex.min.js", "/vendor/katex/katex.min.css"];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)));
});
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (e.request.mode === "navigate" && (url.pathname === "/" || url.pathname.startsWith("/s/"))) {
    e.respondWith(fetch(e.request).catch(() => caches.match("/")));
  } else if (SHELL.includes(url.pathname) || url.pathname.startsWith("/vendor/katex/fonts/")) {
    // 先走網路，離線才用快取，更新部署後不會卡在舊版
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const res = await fetch(e.request);
        if (res.ok) cache.put(e.request, res.clone());
        return res;
      } catch { return (await cache.match(e.request)) || Response.error(); }
    })());
  }
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* 用預設文字 */ }
  e.waitUntil((async () => {
    await self.registration.showNotification(d.title || "鳩特拍照問", {
      body: d.body || "有新的補充", icon: "/icons/icon-192.png", tag: d.url || "photo-ask", data: { url: d.url || "/#/list" },
    });
    for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage({ type: "refresh" });
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", location.origin);
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: "window", includeUncontrolled: true }))
      .find((c) => !new URL(c.url).pathname.startsWith("/admin"));
    if (open) { await open.focus(); open.postMessage({ type: "open", hash: url.hash }); return; }
    await self.clients.openWindow(url.href);
  })());
});
