# 鳩特立直麻將的日文播報

66 句和 3 段笑聲由鳩特老師 Jutor 親自錄製（2026-12-29），逐句切開並調整過音量。檔名就是對照表，程式裡的對照在 `games/riichi_voice.js`。

| 檔名 | 句數 | 什麼時候播 |
| --- | --- | --- |
| `act-*` | 7 | 吃、碰、槓、立直、榮和、自摸、一發 |
| `yaku-*` | 26 | 結算逐條列出役名時。三元牌、場風、自風都播 `yaku-yakuhai` |
| `yakuman-*`（笑聲除外） | 16 | 役滿演出，役名砸下來的同時。目前是重切後的第 2 版 |
| `yakuman-laugh-*` | 3 | 役滿最後一個役名喊完之後。一倍隨機播一段，雙倍以上固定播最長的 `yakuman-laugh-1` |
| `dora`、`aka-dora`、`ura-dora` | 3 | 結算的寶牌、赤寶牌（畫面另外用紅字）、裏寶牌 |
| `mangan`～`sextuple-yakuman` | 11 | 滿貫以上，結算最後一句 |
| `ryuukyoku`、`tenpai`、`noten` | 3 | 流局、聽牌、不聽 |

- 開局不用人聲：播合成的開場音效（太鼓一擊、拍子木兩敲），寫在 `riichi_audio.js` 的 `SFX.start`，音量與靜音跟著播報。
- 番數與寶牌張數不念，只顯示。振聽、親、子也不念。
- `yakuman-renhou`（人和）目前沒有用到：遊戲的規則沒有這個役。
- `spare/` 是留著備用、遊戲不會載入的錄音：`furiten`（振聽）、`act-ura`（原本的裏寶牌，聽起來是「ドラ」）、`laugh-kokushi` 和 `laugh-chuuren-junsei`（從那兩個役名開頭剪下來的笑聲）。
- 69 段都降過噪（錄音時有充電座的風扇聲），處理前的檔案在 PR #243 的 commit `92a7d71`。同一個檔案不要處理兩次。`spare/` 裡的沒有處理，要用之前先跑一次：

  ```bash
  ffmpeg -i 原檔.mp3 -af "highpass=f=90,bandreject=f=522:t=h:w=30,bandreject=f=522:t=h:w=30,afftdn=nr=10:nf=-30:tn=1,loudnorm=I=-14:TP=-2:LRA=11" -ac 1 -ar 44100 -b:a 96k 新檔.mp3
  ```

  兩道 `bandreject` 是去掉那台風扇固定在 522 赫茲的哨音；換地方錄音就不一定需要。降噪濾鏡會讓聲音晚 0.025 秒，`HITS` 的時間已經加上去了。
- 重錄某一句：先照上面處理，用同樣的檔名蓋掉，再把 `riichi_voice.js` 的 `VER` 加 1（玩家的瀏覽器才會抓新的）。役滿那幾句如果喊的節奏變了，同檔案的 `HITS` 也要改。
