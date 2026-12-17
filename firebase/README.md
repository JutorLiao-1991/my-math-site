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
| `rk_rank/online/{uid}`（2026 Q4）<br>`ss/{季別}/rk_rank/online/{uid}`（之後各季） | 排行榜 `{n 名字, w 勝場, g 對局, p 積分, t, lk}`，沿用 `season.js` 的季度路徑 |

## 賽季（比照站上其他遊戲的季度榜）

- 共用 `games/season.js`：台灣時間 1/1、4/1、7/1、10/1 零點換季，賽季 id 是 `YYYYQn`。2026Q4 是第一季，沿用 `rk_rank/online`；
  之後每季寫在 `ss/{季別}/rk_rank/online/{uid}`。換季後新的一季自動從零開始，舊季資料不刪。
- 結算：對局結束時記下結束時間 `g.end`（伺服器時間）。房內每台裝置都會寫入，寫到 `g.end` 所在的那一季，
  所以跨季那一刻結束的對局只會進同一季；同一局用 `lk` 去重。紀錄的 `t` 是最近一局的結束時間，
  讀取時用 `JutorSeason.inSeason` 只承認落在該季內的紀錄。
- 畫面：線上對決排行榜只列本季，上方是季別列（第幾季・倒數幾天＋「🏆 歷屆前三」名人堂），
  上一季前三名在名字前掛 🥇🥈🥉，名次牌面用共用的 `rank_medals.css`。
- 鳩特拉密也登記在 `JutorSeason.GAMES`：全站名人堂（`games/hall.html`）會列出它，新一季開季 14 天內第一次進遊戲會播放頒獎典禮（`ceremony.js`）。
  名人堂與頒獎典禮用 REST 讀前三名，欄位是積分 `p`（`season.js` 的 `sk: 'p'`），需要現有的 `.indexOn: ["p"]`。
- 這部分沿用已發布的 `rk_rank` 與 `ss/$season/rk_rank/online` 規則，**規則檔沒有變更**。

## ⚠️ 正式規則需要更新（尚未執行，等待批准）

正式資料庫的安全規則在 Firebase 主控台管理、不在 repo 裡。依 2026-12-17 的回報，正式規則已併入前一版（房間代碼制，commit `2f17b6d`）的 `rk_rooms`、`rk_pres`、`rk_rank`；
這份說明不假設之後有任何變更。這一版改成固定三間房，**正式規則要再更新，否則線上對決會顯示「線上對決尚未開通（資料庫權限未設定）」**
（舊規則只允許 6 碼房號，`r1～r3` 寫不進去，大廳也讀不到整個 `rk_rooms`）。

和前一版（`2f17b6d` 的規則檔）相比要改的地方：

1. `rk_rooms`：加上 `".read": true`（大廳要列出三間房）；`$code` 改成 `$rid`，`.write` 改成 `$rid.matches(/^r[1-3]$/)`；
   `.validate` 的必要欄位 `code` 改成 `id`，並比對 `newData.child('id').val() === $rid`；`$rid` 底下不再需要自己的 `.read`。
2. `rk_pres`：`.read` 從 `$code` 那層移到 `rk_pres` 那層；`$code` 改成 `$rid`，`.write` 的房號檢查改成 `$rid.matches(/^r[1-3]$/)`。
3. `rk_rank/online/$uid` 與 `ss/$season/rk_rank/online/$uid` 兩處的 `.write` 都加上 `&& newData.exists()`
   （`.validate` 在刪除時不會執行，原本任何人都能刪掉排行榜紀錄）。

舊的 6 碼房號資料不會被新版讀到，可以留著或在主控台刪除 `rk_rooms`、`rk_pres` 底下非 `r1～r3` 的節點。

步驟（**免費**，Spark 方案即可，不需綁卡）：

1. Firebase 主控台 → `element-uno` 專案 → Realtime Database → 規則。
2. 用 `firebase/rummikub.database.rules.json` 裡 `rules` 底下的 `rk_rooms`、`rk_pres`、`rk_rank` 三個節點**取代**正式規則裡同名的三個節點
   （只換這三個，不要整份覆蓋，會影響其他遊戲）。
3. `ss/$season/rk_rank` 這段在正式規則的 `ss` → `$season` 底下，只要在 `.write` 補上 `&& newData.exists()`。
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
- 房間清理和五子棋／花牌一樣靠「有人打開大廳」時執行；如果沒有人再進大廳，離線者的房間會留到下一位訪客進來時才清掉（只有三間房，每間約數 KB）。
- 固定三間房、每間最多 4 位真人：同時最多 12 位真人在線上對決；一個人開房並補 3 位電腦就會占用一整間房。
  對局開始後不能中途加入（電腦補位的座位不會讓給後來的人），要等這局結束、房主帶大家回房間後再加入。
