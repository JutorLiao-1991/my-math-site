# three.js（r187）

鳩特西洋棋 3D 棋盤使用的 3D 繪圖套件，取自 https://github.com/mrdoob/three.js （MIT 授權，見 LICENSE）。

- `three.core.js`、`three.module.js`：官方 build 檔，未修改。
- `RoomEnvironment.js`：取自 examples/jsm/environments，只把 `from 'three'` 改成 `from './three.module.js'`，以便不靠 import map 直接載入。

只有切換到 3D 棋盤時才會下載。
