// 從 3D 場景拍出書桌的靜態圖（public/desk/*.webp）：載入時的底圖，也是 2D 降級版的畫面。
// 改了 scene.js 的模型、燈光或 layout.js 的機位就重跑：node scripts/render-desk-stills.mjs（需要全域的 playwright）
import { execSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const { chromium } = createRequire(join(execSync("npm root -g").toString().trim(), "x.js"))("playwright");
const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url)), OUT = join(PUBLIC, "desk");
const server = createServer(async (q, r) => {
  const path = new URL(q.url, "http://x").pathname;
  if (path === "/") return r.setHeader("Content-Type", "text/html").end("<!DOCTYPE html><body>");
  try { const b = await readFile(join(PUBLIC, path)); r.setHeader("Content-Type", { ".js": "text/javascript" }[extname(path)] || "application/octet-stream").end(b); } catch { r.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({ channel: "chromium", args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await browser.newPage(); page.on("pageerror", (e) => { throw e; });
await page.goto(`http://127.0.0.1:${server.address().port}/`);
const shots = await page.evaluate(async () => {
  const { createScene } = await import("/desk/scene.js"), { ROOM, DOOR, CROP } = await import("/desk/layout.js"), out = {};
  const shoot = async (name, area, width, quality, setup) => {
    const s = width / (area.x1 - area.x0), W = Math.round(width), H = Math.round((area.y1 - area.y0) * s), k = 2; // 兩倍算圖再縮小，邊緣才平滑
    const canvas = document.createElement("canvas"), scene = await createScene(canvas, { force: true, still: true, density: k, seat: () => ({ s, ox: -area.x0 * s, oy: -area.y0 * s }) });
    scene.resize(W, H); await setup(scene); scene.snap();
    const small = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = small.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(canvas, 0, 0, W, H);
    const blob = await new Promise((r) => small.toBlob(r, "image/webp", quality)), bytes = new Uint8Array(await blob.arrayBuffer());
    out[name] = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join("")); scene.dispose();
  };
  await shoot("room", ROOM, 960, 0.72, () => {});
  await shoot("door", DOOR, 640, 0.66, (s) => s.prepareDoor());
  for (const [n, kind, multi] of [["still-a", "A"], ["still-b", "B", false], ["still-b2", "B", true], ["still-c", "C"]]) await shoot(n, CROP, 720, 0.74, (s) => s.center(kind, multi, true));
  return out;
});
for (const [name, b64] of Object.entries(shots)) { const bytes = Buffer.from(b64, "base64"); await writeFile(join(OUT, `${name}.webp`), bytes); console.log(`${name}.webp ${(bytes.length / 1024).toFixed(1)} KB`); }
await browser.close(); server.close();
