# 鳩特拉密連線版：資料庫設定與架構說明

## 架構（不需要 Cloud Functions、不需要 Blaze 計費方案）

- 沿用站上現有的 Firebase 即時資料庫 `element-uno`（花牌、五子棋的連線對戰用的是同一個），
  瀏覽器直接用 Firebase JS SDK 10.7.1 連線。
- **所有房間變動都在 `runTransaction` 裡執行** `games/rummikub_online_core.js` 的純函式：
  - 驗證「是不是你的回合」「是不是房主」「牌局版本號 `g.v` 是否一致」，
    出牌用與單人版相同的 `RummikubCore.validateTurn`（牌組合法、破冰點數、破冰前不能動桌牌、桌牌不能收回手牌）。
  - transaction 是「比對後寫入」：兩台同時送出，只有一台會成功，另一台拿到 `STALE`，所以不會分岔。
- 分工：
  - 真人自己送出出牌／抽牌。
  - 房主的裝置替電腦座位（電腦補位、電腦接管）出牌；房主分頁卡住超過 8 秒，房內其他真人可代送。
  - 每人時間到期：本人立即、房主晚 1.5 秒、其他人再晚一點送出「逾時」，同一版本只會成功一次（自動抽一張並換下一位）。
  - 斷線：`onDisconnect` 由伺服器寫入離線時間；30 秒內回來座位都在；滿 30 秒只提示房主決定
    （繼續等待／電腦接管／移除玩家／結束對局），不會自動處理。房主自己斷線滿 30 秒時，由線上的真人接任房主。

## 資料路徑

| 路徑 | 內容 |
| --- | --- |
| `rk_rooms/{房號}` | 房間（設定、成員、牌局狀態）。房號 6 碼，不含 0/O/1/I |
| `rk_pres/{房號}/{uid}` | 在線狀態 `{on, t}` |
| `rk_rank/online/{uid}`（2026 Q4）<br>`ss/{季別}/rk_rank/online/{uid}`（之後各季） | 排行榜 `{n 名字, w 勝場, g 對局, p 積分, t, lk}`，沿用 `season.js` 的季度路徑 |

## ⚠️ 上線前需要做的事（尚未執行，等待批准）

正式資料庫的安全規則目前在 Firebase 主控台管理、不在 repo 裡。若現有規則沒有開放 `rk_rooms`、`rk_pres`、`rk_rank`，
線上對決會顯示「線上對決尚未開通（資料庫權限未設定）」。

步驟（**免費**，Spark 方案即可，不需綁卡）：

1. Firebase 主控台 → `element-uno` 專案 → Realtime Database → 規則。
2. 把 `firebase/rummikub.database.rules.json` 裡 `rules` 底下的 `rk_rooms`、`rk_pres`、`rk_rank` 三個節點**合併**進現有規則
   （不要整份覆蓋，會影響其他遊戲）。
3. `ss/$season/rk_rank` 這段要併進現有的 `ss` 規則裡；如果現有規則已經用 `$season/$game` 之類的萬用規則開放了 `ss`，就不必再加。
4. 發布規則。

## 本機測試（不會連到正式資料庫）

```bash
# 純函式狀態機（CI 會跑）
node tests/test_rummikub_online.cjs

# 對 Firebase 模擬器跑真正的連線層：多連線同時操作、斷線、規則
java -jar ~/.cache/firebase/emulators/firebase-database-emulator-*.jar --host 127.0.0.1 --port 9000
RK_EMULATOR=127.0.0.1:9000 NODE_PATH=<firebase@10.7.1 的 node_modules> node tests/test_rummikub_net_emulator.cjs

# 瀏覽器端到端（兩個玩家）：需要 python3 -m http.server 8123 與上面的模擬器
FIREBASE_SDK=<node_modules/firebase> node tests/e2e_rummikub_online.cjs
```

開發時可在網址加 `?rk_emu=localhost:9000` 讓頁面改連本機模擬器（只接受 localhost）。

## 已知限制

- 沒有登入機制（與站上其他遊戲一致，以裝置上的隨機 uid 識別），技術上懂得開發者工具的人可以讀到資料庫裡其他人的手牌，
  或繞過畫面直接寫入。transaction 驗證能擋住「不同步」和一般的越權操作，但擋不住刻意作弊。
  若要完全防作弊，需要改成 Cloud Functions 權威端（狀態機 `rummikub_online_core.js` 可直接搬上去用），
  那就需要 Blaze 計費方案，屬於另外的決定。
- 房間資料不會自動過期刪除；最後一個人正常離開時會刪房，但大家都直接關掉分頁的房間會留在資料庫（每個約數 KB）。
