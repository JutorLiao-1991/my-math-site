# 鳩特拍照問

學生掃個人 QR 進入，拍一題，先看到題目辨識與破題點，再展開完整解。背景由另一個模型驗證，有疑慮的進老師待補充清單，補充完成推播給學生。

## 上線前必須先決定的事

**Gemini API 條款不允許用在未滿 18 歲可能使用的服務。** [Gemini API 附加條款](https://ai.google.dev/gemini-api/terms)寫明使用者須滿 18 歲，也不得用於以未滿 18 歲者為對象或他們可能使用的服務。Google Cloud（Vertex AI）的[服務專屬條款](https://cloud.google.com/terms/service-terms) 20(d) 也有同樣限制，沒有教育例外，所以改走 Google Cloud 並不能解決。

這個產品的使用者正是國高中生，拿到書面許可或換供應商之前，不建議開放給學生。模型呼叫集中在 `src/gemini.js` 的 `streamText` 與 `generateJson` 兩個函式，換供應商只改這個檔、模型名稱與牌價；換了之後要重跑 30 題實測。

另外，請用**已開通付費**的 API 金鑰。免費額度的內容可能由人工審閱並用來改進 Google 的產品，學生照片不應該走那條路。

## 架構

```
手機 PWA ──照片(JPEG)──▶ Worker ──串流──▶ Gemini 3.5 Flash-Lite
   ▲  ◀──SSE：題目→破題→解答──┤ │
   │                          │ └─waitUntil─▶ Gemini 3.6 Flash 驗證 ─▶ 待補充清單
   │                          ├─▶ D1（紀錄、額度、用量）
   └──Web Push（補充完成）────┤ └─▶ R2（照片）
                              └─ Cron：每 2 分鐘補跑驗證、每天清過期資料
```

| 檔案 | 內容 |
| --- | --- |
| `src/index.js` | 路由、個人連結、manifest、Cron 入口 |
| `src/student.js`、`src/admin.js` | 學生與老師 API |
| `src/gemini.js`、`src/prompts.js`、`src/sections.js` | 模型呼叫、提示詞、串流分段 |
| `src/verify.js` | 背景驗證、補跑、過期清除 |
| `src/webpush.js` | Web Push 加密與 VAPID（只用 WebCrypto） |
| `src/pricing.js` | 牌價，集中在這一個檔 |
| `migrations/0001_init.sql` | D1 schema，欄位說明寫在註解 |
| `public/` | 前端，純 ES module，不需要建置。KaTeX 與 QR 產生器放在 `vendor/`，不連外部 CDN |

### 為什麼用 Worker，不用 Pages

原規格寫 Pages Functions 或 Worker 皆可，這裡選 Worker＋Static Assets：

- **Pages 沒有 Cron Trigger**。180 天自動刪除、驗證補跑都需要排程；用 Pages 就得再部署一個 Worker。
- `waitUntil` 在回應結束後最多再跑 30 秒，會思考的驗證模型有機會超時，需要 Cron 接手。
- Cloudflare 文件建議新的全端專案用 Workers。

專案名稱仍是 `jutor-photo-ask`，網址會是 `jutor-photo-ask.<帳號子網域>.workers.dev`，不是 `pages.dev`。

### 幾個行為

- **個人連結**：資料庫只存 token 的 SHA-256。進入後寫成 HttpOnly cookie，網頁程式讀不到。換新或停用立即生效。
- **額度**：檢查與扣除是同一句 SQL，同時送多題也不會超用。AI 失敗會退額度；另有實際呼叫次數上限，避免無限重試。刪題不會退額度。每題追問另計，預設 5 次。
- **驗證**：抄題、答案、推理任一項不過就算不一致。失敗最多跑三次，仍不行標成「未能驗證」交給老師，不會悄悄放過。
- **學生看到的提醒**：可能超綱時顯示規格指定的文字。驗證不一致時多顯示一句「這題的解答正在請鳩特再確認，先不要急著背答案。」，不擋閱讀；不想要的話刪掉 `public/app.js` 裡 `q.reviewing` 那一行。
- **分享**：「試辦群」指所有有效連結的學生，在 App 的「大家的補充」看到。只給老師確認過的題目文字與補充，不給原圖、提問者、AI 解答與追問。
- **照片**：前端重新編碼去掉 EXIF，伺服器再清一次。R2 不公開，每次讀取都驗身分。

## 部署

需要 Node 22 以上、已啟用 R2 的 Cloudflare 帳號。都在 `photo-ask/` 目錄執行。

1. 安裝並登入

```bash
npm install
```

```bash
npx wrangler login
```

2. 建立 D1，把印出的 `database_id` 填進 `wrangler.toml`

```bash
npx wrangler d1 create jutor-photo-ask
```

3. 建立 R2（不要開公開存取）

```bash
npx wrangler r2 bucket create jutor-photo-ask
```

4. 建立資料表

```bash
npx wrangler d1 migrations apply jutor-photo-ask --remote
```

5. 產生 VAPID 金鑰，公開金鑰填進 `wrangler.toml` 的 `VAPID_PUBLIC_KEY`，私密金鑰留給第 7 步。之後不要更換，換了所有學生要重新打開 App 才收得到通知

```bash
npm run vapid
```

6. 部署

```bash
npx wrangler deploy
```

7. 設定三個 secret，由 Jutor 本人在提示出現後貼上，不要寫在指令、檔案或對話裡。後台密碼至少 12 個字元

```bash
npx wrangler secret put GEMINI_API_KEY
```

```bash
npx wrangler secret put ADMIN_PASSWORD
```

```bash
npx wrangler secret put VAPID_PRIVATE_KEY
```

8. 開 `/admin` 登入，到「設定」確認沒有紅色提醒，新增一位測試學生，用真的手機掃 QR 走一遍。

後台被鎖住會在 15 分鐘後解除。改密碼就重跑一次 `secret put ADMIN_PASSWORD`，所有登入立即失效。

**Cloudflare 方案**：免費方案每次請求只有 10 毫秒 CPU 時間，照片轉 base64 可能超過。如果紀錄出現 `1102` 或 `exceededCpu`，請升級 Workers Paid。

## 本機開發與測試

全部用假資料，不需要金鑰。`test:ui` 需要已安裝 Playwright 與 Chromium。

```bash
npm test
```

```bash
npm run test:e2e
```

```bash
npm run test:ui
```

`npm test` 不用安裝任何套件，repo 原有的 CI 會經由 `tests/test_photo_ask.py` 執行。後兩個會啟動真的 `wrangler dev`，配上假的 Gemini 與推播伺服器，不在 CI 內。

要在本機接真的 Gemini：把 `.dev.vars.example` 複製成 `.dev.vars` 填好，跑一次 `npx wrangler d1 migrations apply jutor-photo-ask --local`，再 `npm run dev`。

## 牌價

2026-12-27 查自 [Gemini API 牌價頁](https://ai.google.dev/gemini-api/docs/pricing)，美元／百萬 token：

| 模型 | 輸入 | 輸出（含思考） |
| --- | --- | --- |
| Gemini 3.5 Flash-Lite | 0.30 | 2.50 |
| Gemini 3.6 Flash，到 2026-12-31 | 0.75 | 3.75 |
| Gemini 3.6 Flash，2027-01-01 起 | 1.50 | 7.50 |

**預期每題成本大多花在背景驗證，不是主答**：驗證模型單價較高，又有思考 token（還沒用真資料量過）。實際金額看後台「用量與成本」；要省的話可以把 `VERIFY_MODEL` 換成較便宜的模型。

## 已知限制

- 沒有用真的金鑰跑過。請求格式已對過 Google 的 API discovery 文件，也用假金鑰打過正式端點，確認欄位沒有被拒絕。提示詞是新寫的，**30 題實測的正確率與速度不能直接套用，要重跑**。
- 沒有在實體手機測過。iPhone 加入主畫面後的登入、相機、真實推播都要實機確認。
- iPhone 必須從主畫面打開才能收通知（iOS 16.4 以上）。相機掃 QR 會開 Safari 而不是主畫面 App；App 認不得人時可以貼上個人連結。
- 追問的回答不經過背景驗證。
- 老師端沒有推播，要自己打開後台看待補充清單。
- 斜線分數靠提示詞加前端轉換，巢狀括號等少見寫法可能漏網。
- 現用的 `generateContent` 在 Google 文件標為 Legacy（新的是 Interactions API），目前查到的資料沒有停用日期。
- 成本是估算，中途中斷的呼叫可能沒有回報用量。
- 現有網站把整個 repo 當靜態檔發佈，合併後 `jutor-lecture.pages.dev/photo-ask/` 底下看得到這些原始碼（repo 本來就公開，沒有機密），但不會運作。
