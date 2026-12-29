# 鳩特模擬股市登入贈禮：正式規則更新步驟

正式資料庫的規則在 Firebase 主控台管理。原本的 `stk` 規則不准網頁更動現金，所以**要先更新規則，贈禮才發得出去**。
規則還沒更新時，網頁會安靜地略過：不發、不跳窗，其他功能照常。

1. Firebase 主控台 → `element-uno` 專案 → Realtime Database → 規則。先把整份規則複製一份留底。
2. 在 `stk` → `u` → `$uid` 裡找到這一段（整份只有一處）：

   ```json
   "cash": {".validate": "!data.exists() && newData.val() == 1000000"}
   ```

3. 換成這一段（同 `stock_gift.database.rules.json`，前後的逗號不動）：

   ```json
   "cash": {".write": "data.exists() && newData.val() === data.val() + 50000 && !data.parent().child('gifts/christmas2026Late').exists() && newData.parent().child('gifts/christmas2026Late/claimedAt').val() === now && now < 1798732800000", ".validate": "(!data.exists() && newData.val() == 1000000) || (data.exists() && newData.val() === data.val() + 50000 && !data.parent().child('gifts/christmas2026Late').exists() && newData.parent().child('gifts/christmas2026Late/claimedAt').val() === now && now < 1798732800000)"}, "gifts": {"christmas2026Late": {".write": "!data.exists() && newData.exists() && now < 1798732800000 && data.parent().parent().child('cash').exists()", ".validate": "newData.hasChildren(['claimedAt', 'amount']) && data.parent().parent().child('cash').exists() && newData.parent().parent().child('cash').val() === data.parent().parent().child('cash').val() + 50000", "claimedAt": {".validate": "newData.val() === now"}, "amount": {".validate": "newData.val() === 50000"}, "$other": {".validate": false}}, "$other": {".validate": false}}
   ```

4. 發布。

規則只准「領取標記還不存在、同一次寫入剛好加 50,000、時間是伺服器時間、2027-01-01 00:00（台灣時間）以前」的寫入。
期限過後會自動失效，不用急著拿掉。

測試（不連正式資料庫）：開 Firebase 模擬器後執行 `node tests/e2e_stock_gift.cjs`。
