# 鳩特拉密連線版：資料庫設定與架構說明

## 架構（不需要 Cloud Functions、不需要 Blaze 計費方案）

- 沿用站上現有的 Firebase 即時資料庫 `element-uno`（花牌、五子棋的連線對戰用的是同一個），
  瀏覽器直接用 Firebase JS SDK 10.7.1 連線。
- **所有房間變動都在 `runTransaction` 裡執行** `games/rummikub_online_core.js` 的純函式：
  - 驗證「是不是你的回合」「是不是房主」「牌局版本號 `g.v` 是否一致」，
    出牌用與單人版相同的 `RummikubCore.validateTurn`（牌組合法、破冰點數、破冰前不能動桌牌、桌牌不能收回手牌）。
  - transaction 是「比對後寫入」：兩台同時送出，只有一台會成功，另一台拿到 `STALE`，所以不會分岔。
- 開房方式比照鳩特五子棋（`gm_rooms/r1～r3`）與鳩特花牌（`hf_rooms/r1～r3`）：
  - 固定三間房 `rk_rooms/r1～r3`（一號房／二號房／三號房；房名集中定義在 `games/rummikub_online_core.js` 的 `ROOM_NAMES`），不用房間代碼。
  - 先填名字 → 大廳列出三間房的狀態（空房／等待玩家／已滿／對戰中、真人 n/4、設定、成員與房主／離線標籤）→ 按「加入」進房。
  - 空房由第一位加入的人建立並成為房主；房內每位真人（含房主）按「準備」後，房主才能開始；房主改設定會取消其他人的準備。
  - 已經在某間房裡（重新整理、斷線回來）打開線上對決會自動回到那間房。
  - 看大廳的裝置負責清理：大廳裡離線超過 90 秒的人移出、空房刪除；對局中全部真人離線超過 2 分鐘才收房；殘留的在線紀錄一併刪除。
- 分工：
  - 真人自己送出出牌／抽牌。
  - 房主的裝置替電腦座位（電腦補位、電腦接管）出牌；房主分頁卡住超過 8 秒，房內其他真人可代送。
  - 每人時間到期：本人立即、房主晚 1.5 秒、其他人再晚一點送出「逾時」，同一版本只會成功一次（自動抽一張並換下一位）。
  - 斷線：`onDisconnect` 由伺服器寫入離線時間；30 秒內回來座位都在；滿 30 秒只提示房主決定
    （繼續等待／電腦接管／移除玩家／結束對局），不會自動處理。房主自己斷線滿 30 秒時，由線上的真人接任房主。

## 資料路徑

| 路徑 | 內容 |
| --- | --- |
| `rk_rooms/{r1｜r2｜r3}` | 房間（設定、成員與準備狀態、牌局狀態）。大廳整個 `rk_rooms` 一起讀 |
| `rk_pres/{r1｜r2｜r3}/{uid}` | 在線狀態 `{on, t}`。大廳整個 `rk_pres` 一起讀 |
| `rk_pres/{r1｜r2｜r3}/{uid}/em` | 最後一個表情 `{e, t}`（t＝伺服器時間）。每次覆寫同一欄位，離線或離開時隨在線紀錄清掉，不留聊天紀錄；現有 `rk_pres` 規則已允許，不需更新規則 |
| `rk_rank/{分榜}/{推送 id}`（2026 Q4）<br>`ss/{季別}/rk_rank/{分榜}/{推送 id}`（之後各季） | **單人模式**排行榜 `{n 名字, s 點數, t 伺服器時間}`，沿用 `season.js` 的季度路徑；連線對局不記錄 |

## 特鳩模式（節慶試點，尚未開放）

- **隱藏閘門**：預設看不到任何入口、也開不了；只有網址帶 `?tejiu=1`（`games/rummikub.html?tejiu=1`）才顯示，單人與連線房都一樣。
  沒有這個參數時，記在裝置上的開關、特鳩模式的存檔與 `tj_*` 測試參數都不生效。
  要正式開放：把 `games/rummikub_tejiu.js` 的 `RELEASED` 改成 `true`（並更新 `tests/test_rummikub_tejiu.py` 對應的檢查）。
- 連線房：用測試網址進房的人，成員資料多一個 `tj: true`。房內真人都有這個標記，房主才開得了；一般玩家看到特鳩房顯示「暫不開放」、進不去。
  這是避免誤入的閘門，不是保密機制：知道參數的人就能打開。
- 房主在房間設定打開後，房間多一個 `cfg.tj = true`；開局後牌局多一個 `g.tj`（每個座位的功能卡、待選的兩張、凍結／跳過、行動方向、防集火紀錄）。
  一般模式的房間沒有這兩個欄位，資料與流程都不變。**不需要更新資料庫規則。**
- 規則在 `games/rummikub_tejiu.js`，單機與連線共用；抽到的卡、換到的牌都在 transaction 裡決定。
- 廣播用 `g.last`（`a:"card"`、卡片代碼、目標座位）；抽卡只廣播「選好了」，不寫是哪一張。
- 功能卡內容與手牌一樣放在房間資料裡，畫面上只給本人看，但懂開發者工具的人讀得到。要做到真正保密，需要後端（Cloud Functions 或 Durable Object）保管手牌。

## 排行榜：只有單人模式（比照鳩特花牌）

- 比照鳩特花牌（`hanafuda_koikoi.html` 的 `HFRank`／`rkFinal`）：排行榜只記單人模式，**多人對戰（連線）不顯示排行榜、也不把成績記入排行榜**。
- 單人模式一場可選一／三／五局；**排行榜只收「標準破冰」的一局與三局**（免破冰點數、五局都不列入）。
- 分榜＝局數 × 三位對手中最弱的難度（幼年／青年／成年／大師）：一局 `i30_d3`（一局・全大師）…`i30_d0`（一局・幼年以上），
  三局 `i30_d3_r3`…`i30_d0_r3`，共 8 個（`RummikubCore.soloBoard`）。一局沿用原本的 `i30_d*` 榜，舊成績保留；原本的 `i0_d*`（免破冰）不再讀寫。
- 成績 `s`＝整場累計點數（每局零和計分加總；一局最多 788 點，三局最多 2364 點），每個分榜取前十名；整場累計為正且進得了前十，結算畫面可填名字登上排行榜
  （`rummikub_net.js` 的 `soloTop`／`soloSubmit`，讀寫完就斷線）。主目錄「戰功彪炳」可切換分榜看本季前十。
- 賽季：共用 `games/season.js`，台灣時間 1/1、4/1、7/1、10/1 零點換季。2026Q4 是第一季，存在 `rk_rank/{分榜}`；之後每季寫在
  `ss/{季別}/rk_rank/{分榜}`。紀錄的 `t` 是伺服器時間，讀取時用 `JutorSeason.inSeason` 只承認落在該季內的紀錄。
  名人堂（`games/hall.html`）與開季頒獎典禮（`ceremony.js`）用 REST 讀前三名，欄位是 `s`，需要 `.indexOn: ["s"]`。
- 規則：只能在合法分榜名稱下**新增**紀錄（`!data.exists() && newData.exists()`），不能改寫或刪除；`t` 必須是伺服器時間、`s` 介於 1～2400、名字 1～12 字。

## ⚠️ 正式規則需要更新（排行榜改為單人模式）

正式資料庫的安全規則在 Firebase 主控台管理、不在 repo 裡。鳩特拉密排行榜改為單人模式、之後又改成「標準破冰 × 一局／三局」分榜（新增 `_r3` 三局榜、分數上限 2400），
**正式規則要更新，否則單人結算按「登上排行榜」會顯示「排行榜尚未開通（資料庫權限）」**：

1. Firebase 主控台 → `element-uno` 專案 → Realtime Database → 規則。
2. 用 `firebase/rummikub.database.rules.json` 裡 `rules.rk_rank` 取代正式規則的 `rk_rank` 節點
   （原本的 `rk_rank/online` 換成 `rk_rank/$board`；只換這個節點，不要整份覆蓋，會影響其他遊戲）。
3. 正式規則 `ss` → `$season` 底下的 `rk_rank` 也換成規則檔裡 `rules.ss.$season.rk_rank` 的內容。
4. 發布規則。`rk_rooms`、`rk_pres` 不變。舊的 `rk_rank/online` 資料不再被讀取，可以留著或在主控台刪除。

## 本機測試（不會連到正式資料庫）

```bash
# 純函式狀態機（CI 會跑）
node tests/test_rummikub_online.cjs
node tests/test_rummikub_tejiu.cjs            # 特鳩模式規則引擎＋房間狀態機

# 對 Firebase 模擬器跑真正的連線層：多連線同時操作、斷線、規則
java -jar ~/.cache/firebase/emulators/firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
RK_EMULATOR=127.0.0.1:9000 NODE_PATH=<firebase@10.7.1 的 node_modules> node tests/test_rummikub_net_emulator.cjs

# 瀏覽器端到端（兩個玩家）：需要 python3 -m http.server 8123 與上面的模擬器
FIREBASE_SDK=<node_modules/firebase> node tests/e2e_rummikub_online.cjs
FIREBASE_SDK=<node_modules/firebase> node tests/e2e_rummikub_emoji.cjs      # 表情同步、不重播、冷卻、靜音
FIREBASE_SDK=<node_modules/firebase> node tests/e2e_rummikub_tejiu_online.cjs   # 特鳩模式：開房開關、用卡廣播、凍結、私密內容、同步
node tests/e2e_rummikub_tejiu.cjs             # 特鳩模式單機（不需要模擬器）
```

開發時可在網址加 `?rk_emu=localhost:9000` 讓頁面改連本機模擬器（只接受 localhost）。

## 已知限制

- 沒有登入機制（與站上其他遊戲一致，以裝置上的隨機 uid 識別），技術上懂得開發者工具的人可以讀到資料庫裡其他人的手牌，
  或繞過畫面直接寫入。transaction 驗證能擋住「不同步」和一般的越權操作，但擋不住刻意作弊。
  若要完全防作弊，需要改成 Cloud Functions 權威端（狀態機 `rummikub_online_core.js` 可直接搬上去用），
  那就需要 Blaze 計費方案，屬於另外的決定。
- 房間清理和五子棋／花牌一樣靠「有人打開大廳」時執行；如果沒有人再進大廳，離線者的房間會留到下一位訪客進來時才清掉（只有三間房，每間約數 KB）。
- 固定三間房、每間最多 4 位真人：同時最多 12 位真人在線上對決；一個人開房並補 3 位電腦就會占用一整間房。
  對局開始後不能中途加入（電腦補位的座位不會讓給後來的人），要等這局結束、房主帶大家回房間後再加入。
