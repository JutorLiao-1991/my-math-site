/* 鳩特數位教具・Service Worker
 * 只做一件事：沒有網路時，打開頁面會看到中文說明，而不是瀏覽器的錯誤畫面。
 * 不快取任何教材或程式，所以網站更新後一定拿到新版；圖片、腳本、Firebase 連線都不經過這裡。 */
'use strict';
const OFFLINE = `<!DOCTYPE html><html lang="zh-TW"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>目前沒有網路｜鳩特數位教具</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;box-sizing:border-box;background:#0f172a;color:#f1f5f9;font-family:-apple-system,"Microsoft JhengHei",sans-serif;text-align:center;line-height:1.7}button{font:inherit;font-weight:700;min-height:48px;padding:10px 28px;border:0;border-radius:12px;background:#38bdf8;color:#0f172a}</style></head>
<body><main><h1>目前沒有網路</h1><p>請確認網路連線，再重新整理一次。</p><button type="button" onclick="location.reload()">重新整理</button></main></body></html>`;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.mode !== 'navigate' || req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(fetch(req).catch(() => new Response(OFFLINE, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
