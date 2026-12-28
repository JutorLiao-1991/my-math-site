# 鳩特拍照問

學生掃個人 QR 進入，拍一題，先看到題目辨識與破題點，再展開完整解。有疑慮的題目進老師待補充清單，補充完成推播給學生。

## 上線前必須先確認的事

1. **Gemini API 專案已啟用 billing（付費層）。** 告知畫面對學生寫了「Google 不會拿你的內容訓練 AI」，這句話只有付費層成立：[條款](https://ai.google.dev/gemini-api/terms)把「專案連到有效的帳單帳戶」當成付費服務，免費層的內容則會用來改進產品，也可能由人工審閱。付費層仍會為了防止濫用短期保留紀錄。未確認前不可部署給學生。
2. **付費層沒有解決年齡限制。** 同一份條款禁止用在未滿 18 歲可能使用的服務，付費與否都一樣；Google Cloud 的[服務專屬條款](https://cloud.google.com/terms/service-terms) 20(d) 也有同樣限制，沒有教育例外。國高中生正是使用者，開放前請先向 Google 確認。模型呼叫集中在 `src/gemini.js`，需要換供應商時改這個檔、模型名稱與牌價。

## 架構

```
手機 PWA ──照片(JPEG)──▶ Worker ──串流──▶ Gemini 3.6 Flash（主答、追問）
   ▲  ◀──SSE：題目→破題→解答──┤ │
   │                          │ └─抽驗 10%─▶ Gemini 3.6 Flash 重解比對 ─▶ 待補充清單
   │                          ├─▶ D1（紀錄、額度、用量）
   └──Web Push（補充完成）────┤ └─▶ R2（照片）
                              └─ Cron：每 2 分鐘補跑抽驗、每天清過期資料
```

### 為什麼 Flash 直接當主力

115 學測數A＋自然挑難 22 題，依官方答案計分：

| 模型 | 答對 |
| --- | --- |
| Gemini 3.6 Flash | 19／22（86%） |
| GPT-5.4 mini | 17／22（77%） |
| Gemini 3.5 Flash-Lite | 9／22（41%） |

Lite 不能單獨當主力，「Lite＋每題驗證」的成本和時間又都輸給 Flash 直接解，所以每題只呼叫一次 Flash。

**抽驗**：預設隨機抽 10% 的題目，讓 Flash 不看解答先重解一次再比對，用來長期監看正確率。比例在後台「設定」調整，填 0 就關掉。同一個模型可能犯同樣的錯，抽驗通過不代表一定正確。沒抽到的題目靠主答自己回報是否超綱，以及學生按「還是不懂」「想問鳩特」。

**輸出上限 16384 token**：思考 token 也算在 `maxOutputTokens` 裡，所以 2048 會在難題思考時就用完，沒有答案。16384 是它的 8 倍，以每秒 200 token 計約 82 秒寫滿，仍在 120 秒逾時內。這是上限不是用量，一般題目不會變貴；真的寫滿時單題約 NT$4。撞到上限會當成失敗、退回額度，不會把半截解答給學生。

| 檔案 | 內容 |
| --- | --- |
| `src/index.js` | 路由、個人連結、manifest、Cron 入口 |
| `src/student.js`、`src/admin.js` | 學生與老師 API |
| `src/gemini.js`、`src/prompts.js`、`src/sections.js` | 模型呼叫、提示詞、串流分段 |
| `src/verify.js` | 背景抽驗、補跑、中斷題目退額度、過期清除 |
| `src/webpush.js` | Web Push 加密與 VAPID（只用 WebCrypto） |
| `src/pricing.js` | 牌價，集中在這一個檔 |
| `migrations/0001_init.sql` | D1 schema，欄位說明寫在註解 |
| `public/` | 前端，純 ES module，不需要建置。KaTeX 與 QR 產生器放在 `vendor/`，不連外部 CDN |

### 為什麼用 Worker，不用 Pages

原規格寫 Pages Functions 或 Worker 皆可，這裡選 Worker＋Static Assets：

- **Pages 沒有 Cron Trigger**。180 天自動刪除、抽驗補跑、中斷題目退額度都需要排程；用 Pages 就得再部署一個 Worker。
- `waitUntil` 在回應結束後最多再跑 30 秒，會思考的模型有機會超時，需要 Cron 接手。
- Cloudflare 文件建議新的全端專案用 Workers。

專案名稱仍是 `jutor-photo-ask`，網址會是 `jutor-photo-ask.<帳號子網域>.workers.dev`，不是 `pages.dev`。

### 幾個行為

- **個人連結**：資料庫只存 token 的 SHA-256。進入後寫成 HttpOnly cookie，網頁程式讀不到。換新或停用立即生效。
- **額度**：檢查與扣除是同一句 SQL，同時送多題也不會超用。AI 失敗、被截斷或中斷都會退額度；另有實際呼叫次數上限，避免無限重試。刪題不會退額度。每題追問另計，預設 5 次。
- **抽驗結果**：抄題、答案、推理任一項不過就算不一致。失敗最多跑三次，仍不行標成「未能驗證」交給老師，不會悄悄放過。
- **學生看到的提醒**：可能超綱時顯示規格指定的文字。抽驗不一致時多顯示一句「這題的解答正在請鳩特再確認，先不要急著背答案。」，不擋閱讀；不想要的話刪掉 `public/app.js` 裡 `q.reviewing` 那一行。
- **分享**：「試辦群」指所有有效連結的學生，在 App 的「大家的補充」看到。只給老師確認過的題目文字與補充，不給原圖、提問者、AI 解答與追問。
- **照片**：前端重新編碼去掉 EXIF，伺服器再清一次。R2 不公開，每次讀取都驗身分。

## 部署

### 檢查清單

- [ ] **已確認 Gemini API 專案啟用 billing（付費層）**：到 [AI Studio](https://aistudio.google.com/) 的 API 金鑰頁，看這把金鑰所屬專案是不是付費層。沒確認前不可部署給學生
- [ ] 已向 Google 確認未滿 18 歲學生使用的條款問題
- [ ] 已在 Google Cloud 設定預算提醒
- [ ] 三個 secret 都由 Jutor 本人貼上，後台「設定」頁沒有紅色提醒
- [ ] 用正式金鑰重跑實測題，確認正確率、速度與每題成本
- [ ] iPhone 與 Android 實機走過一遍：掃 QR、加到主畫面、拍照、收到補充通知

### 步驟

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

## 成本估算

Gemini 3.6 Flash 正式牌價（2027-01-01 起）：輸入 US$1.50、輸出含思考 US$7.50／百萬 token，[牌價頁](https://ai.google.dev/gemini-api/docs/pricing)。2026-12-31 以前有優惠價，後台仍以正式牌價估算，只會高估。

每題主答約 **NT$0.34**（Jutor 依實測提供；匯率 32 時約等於輸入 1,500、輸出含思考 1,120 token）。以每天都問滿 20 題、一個月 30 天計：

| 學生數 | 只算主答 | 加上 10% 抽驗（約 NT$0.37／題） |
| --- | --- | --- |
| 1 人 | NT$204 | NT$224 |
| 10 人 | NT$2,040 | NT$2,244 |
| 30 人 | NT$6,120 | NT$6,732 |

這是用滿額度的情況。抽驗以每次和主答同價估。追問另計，每次也是一次 Flash 呼叫，價格同一個量級；每題最多 5 次，大量追問時總額會明顯增加。實際金額看後台「用量與成本」。

## 速度預估

以下是推算，**不是實測**：公開測速約每秒 200–300 token，Flash 會先思考再開始寫字。一般題（輸出含思考約 1,120 token）預估 p50 首字 3–4 秒、完整解答 5–7 秒；難題思考較久，可能要 10–20 秒。比原本 Lite 的約 2 秒慢。上線後以後台的「平均首字」「平均完成」為準。

## 已知限制

- 沒有用真的金鑰跑過。請求格式已對過 Google 的 API discovery 文件，也用假金鑰打過正式端點，確認欄位沒有被拒絕。提示詞是新寫的，**22 題實測的正確率、成本與速度不能直接套用，要重跑**。
- 沒有在實體手機測過。iPhone 加入主畫面後的登入、相機、真實推播都要實機確認。
- iPhone 必須從主畫面打開才能收通知（iOS 16.4 以上）。相機掃 QR 會開 Safari 而不是主畫面 App；App 認不得人時可以貼上個人連結。
- 約九成題目沒有抽驗；以實測的難題答對率 86% 來看，難題仍可能有錯而沒被系統發現。追問的回答也不抽驗。
- 學生中途關掉 App 超過 30 秒時，解題可能被平台中斷，題目會標成失敗並退額度，要重新送出。
- 老師端沒有推播，要自己打開後台看待補充清單。
- 斜線分數靠提示詞加前端轉換，巢狀括號等少見寫法可能漏網。
- 現用的 `generateContent` 在 Google 文件標為 Legacy（新的是 Interactions API），目前查到的資料沒有停用日期。
- 成本是估算，中途中斷的呼叫可能沒有回報用量。
- 現有網站把整個 repo 當靜態檔發佈，合併後 `jutor-lecture.pages.dev/photo-ask/` 底下看得到這些原始碼（repo 本來就公開，沒有機密），但不會運作。
