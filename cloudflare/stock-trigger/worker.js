/* 鳩特模擬股市：外部排程觸發器（Cloudflare Worker）
   GitHub 自己的排程常常延遲十幾個小時或整天沒跑，所以改由 Cloudflare 準時呼叫 GitHub，
   請它執行 stock-data.yml（workflow_dispatch）。真正的結算邏輯都在 GitHub 那邊，這裡只負責「按按鈕」。

   需要的 secret（在 Cloudflare 後台設定，不寫在程式碼裡）：
     GH_TOKEN：GitHub fine-grained token，只授權 JutorLiao-1991/my-math-site，權限只開 Actions: Read and write

   排程（Cloudflare 的 cron 用 UTC，台灣時間 = UTC + 8；星期用英文縮寫避免 1=星期日 的混淆）：
     7,27,47 1-4 * * MON-FRI   → 台灣 09:07～12:47 每 20 分鐘（開盤結算）
     23,53 6-13 * * MON-FRI    → 台灣 14:23～21:53 每 30 分鐘（收盤結算、補三大法人）
   國定假日照樣觸發也沒關係：GitHub 那邊會判斷休市，什麼都不做。重複觸發也只會結算一次。 */

const REPO = 'JutorLiao-1991/my-math-site';
const WORKFLOW = 'stock-data.yml';

export async function dispatch(env, why) {
  if (!env.GH_TOKEN) throw new Error('沒有設定 GH_TOKEN，無法觸發');
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'jutor-stock-trigger',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ ref: 'main' })
  });
  if (r.status !== 204) {
    const t = await r.text();
    throw new Error(`觸發失敗（${why}）：HTTP ${r.status} ${t.slice(0, 300)}`);
  }
  console.log(`已觸發 ${WORKFLOW}（${why}）`);
  return r.status;
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(dispatch(env, `排程 ${controller.cron}`));
  },
  /* 用網址打開只會看到說明，不會觸發結算（避免任何人都能按） */
  async fetch() {
    return new Response('鳩特模擬股市排程觸發器運作中。這個網址不會觸發結算，只有 Cloudflare 排程會。', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
};
