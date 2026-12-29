// 老師上傳的內容（文字、圖片、影片連結）。單題補充與逐生講法共用
import { HttpError, cleanJpeg, clip, randomId } from "./util.js";

export async function readMaterial(request, oldImages = []) {
  if (Number(request.headers.get("Content-Length") || 0) > 25_000_000) throw new HttpError(413, "圖片太大");
  let form;
  try { form = await request.formData(); } catch { throw new HttpError(400, "格式不對"); }
  const body = clip(form.get("body"), 10_000), video = clip(form.get("video_url"), 500);
  if (video) {
    let u; try { u = new URL(video); } catch { /* 下面一起擋 */ }
    if (u?.protocol !== "https:") throw new HttpError(400, "影片連結要以 https:// 開頭");
  }
  const files = form.getAll("images").filter((f) => typeof f !== "string" && f.size);
  const keep = form.getAll("keep").filter((x) => oldImages.includes(x));
  if (files.length + keep.length > 8) throw new HttpError(400, "圖片最多 8 張");
  if (!body && !video && !files.length && !keep.length) throw new HttpError(400, "內容是空的，請至少放文字、圖片或影片連結");
  return { form, body, video, files, keep, gone: oldImages.filter((x) => !keep.includes(x)), notify: form.get("notify") === "1" };
}

// 全部檢查過才開始存，壞掉的圖不會留下一半
export async function storeImages(env, files, prefix) {
  const photos = await Promise.all(files.map(async (f) => cleanJpeg(new Uint8Array(await f.arrayBuffer()))));
  const ids = [];
  for (const p of photos) {
    const id = randomId();
    await env.PHOTOS.put(`${prefix}/${id}.jpg`, p, { httpMetadata: { contentType: "image/jpeg" } });
    ids.push(id);
  }
  return ids;
}
