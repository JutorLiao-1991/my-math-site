import json
import os
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / "games/rummikub.html").read_text(encoding="utf-8")
UI = (ROOT / "games/rummikub_ui.js").read_text(encoding="utf-8")
ONLINE = (ROOT / "games/rummikub_online.js").read_text(encoding="utf-8")
NET = (ROOT / "games/rummikub_net.js").read_text(encoding="utf-8")
CORE = (ROOT / "games/rummikub_online_core.js").read_text(encoding="utf-8")


class RummikubOnlineTests(unittest.TestCase):
    def test_room_state_machine(self):
        result = subprocess.run(
            ["node", "tests/test_rummikub_online.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Rummikub online checks passed", result.stdout)

    @unittest.skipUnless(os.environ.get("RK_EMULATOR"), "需要本機 Firebase 模擬器（設定 RK_EMULATOR=127.0.0.1:9000 與 NODE_PATH）")
    def test_net_layer_against_emulator(self):
        result = subprocess.run(
            ["node", "tests/test_rummikub_net_emulator.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Rummikub net emulator checks passed", result.stdout)

    def test_page_wiring(self):
        order = ["rummikub_core.js", "rummikub_ui.js", "season.js", "rummikub_online_core.js", "rummikub_net.js", "rummikub_online.js"]
        idx = [PAGE.index('src="%s"' % f) for f in order]
        self.assertEqual(idx, sorted(idx))                       # 依賴順序
        self.assertIn('id="netbar"', PAGE)
        self.assertIn("firebasejs/10.7.1/firebase-database.js", PAGE)   # 與其他遊戲同版本 SDK
        self.assertIn("element-uno-default-rtdb", PAGE)
        self.assertIn('data-do="online"', UI)                    # 單人開局畫面有線上入口

    def test_no_cloud_functions_or_deploy_config(self):
        # 本功能不需 Cloud Functions；repo 內不放部署設定，避免誤部署
        self.assertFalse((ROOT / "functions").exists())
        self.assertFalse((ROOT / "firebase.json").exists())
        self.assertFalse((ROOT / ".firebaserc").exists())

    def test_emulator_hook_is_localhost_only(self):
        self.assertIn("rk_emu", PAGE)
        self.assertIn(r"/^(localhost|127\.0\.0\.1):\d{2,5}$/.test(emu)", PAGE)

    def test_solo_mode_untouched_by_online(self):
        self.assertIn("if (NET) return;", UI)                    # 連線時不寫單人存檔
        self.assertIn("NET ? NET.menu() : showSetup", UI)
        self.assertEqual(UI.count('class="stamp"'), 1)           # 結算蓋章仍只有一處（連線版共用）

    def test_requirements_present_in_ui(self):
        for token in ("30 點破冰", "每人時間", "[60, '60 秒'], [120, '120 秒'], [0, '無限制']", "電腦補位", "電腦難度",
                      "空房", "等待玩家", "已滿", "對戰中", "準備", "取消準備", "離線中", "房主", "你的名字", "修改",
                      "擱置等玩家回來", "擱置中", "由電腦接管", "移除玩家", "結束對局", "收回座位"):
            self.assertIn(token, ONLINE, token)
        self.assertNotIn("繼續等待", ONLINE)                     # 「等待」已改為「擱置等玩家回來」
        for code in ("FULL", "STARTED", "REMOVED", "NOT_READY", "BAD_ROOM"):
            self.assertIn(code + ":", CORE)

    def test_turn_ding_warn_and_hold_wiring(self):
        AUDIO = (ROOT / "games/rummikub_audio.js").read_text(encoding="utf-8")
        # 音效參數依 Jutor 試聽定案
        for tok in ("659.25", "523.25", "t + 0.28", "[0.35, 0.12]", "return 1.08", "1046.5", "0.13", "t + 0.22", "0.16", "[0.25]"):
            self.assertIn(tok, AUDIO, tok)
        self.assertIn("'pointerdown', 'keydown', 'touchend'", AUDIO)  # 首次互動 resume AudioContext
        self.assertIn("UI.sound('turn')", ONLINE)
        self.assertIn("UI.sound('warn')", ONLINE)
        self.assertIn("snd('turn')", UI)
        self.assertNotIn("o.mine && !newGame) snd('tap')", UI)
        self.assertIn("t: 'unhold'", ONLINE)
        self.assertIn("#opps .opp[data-p]", ONLINE)               # 房主點名字叫出對話框

    def test_lobby_matches_gomoku_and_hanafuda(self):
        # 比照五子棋／花牌：固定三間房、大廳列房間、加入即進房；不再有房間代碼
        gomoku = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        hanafuda = (ROOT / "games/hanafuda_koikoi.html").read_text(encoding="utf-8")
        for page in (gomoku, hanafuda):
            self.assertRegex(page, r"\['r1', ?'[^']+'\], ?\['r2'")
        # 房名集中定義一處（ROOM_NAMES），其他檔案都不寫死房名
        m = re.search(r"const ROOM_NAMES = \{ r1: '([^']+)', r2: '([^']+)', r3: '([^']+)' \};", CORE)
        self.assertIsNotNone(m)
        self.assertEqual(m.groups(), ("一號房", "二號房", "三號房"))
        for name in m.groups():
            self.assertEqual(CORE.count(name), 1, name)
            for src in (ONLINE, NET, UI, PAGE):
                self.assertNotIn(name, src, name)
        for gone in ("複製房間代碼", "makeCode", "normCode", "isCode", "BAD_CODE", "rkCode", "data-net=\"copy\"", "data-net=\"create\""):
            self.assertNotIn(gone, ONLINE + NET + CORE + UI, gone)
        self.assertIn("watchRooms", NET)                          # 大廳一次看三間房
        self.assertIn("cleanup", NET)                             # 看大廳的裝置清掉離線太久的人與空房

    def test_online_has_no_leaderboard(self):
        # 比照鳩特花牌：排行榜只有單人模式有；連線模式不顯示排行榜，也不把成績記入排行榜
        for gone in ('data-net="rank"', "showRank", "net.record", "net.top", "排行榜"):
            self.assertNotIn(gone, ONLINE.split("\n", 1)[1], gone)   # 檔頭註解除外
        for gone in ("record(", "top:", "seasonOf", "runTransaction(RK"):
            self.assertNotIn(gone, NET, gone)
        for gone in ("rankRows", "applyRank", "sortRank", "winRate"):
            self.assertNotIn(gone, CORE, gone)

    def test_season_like_other_games(self):
        # 季度榜比照其他遊戲：共用 season.js、頒獎典禮、名次牌面、季別列與名人堂（單人榜）
        self.assertIn('<script src="ceremony.js" data-game="rummikub" defer></script>', PAGE)
        self.assertIn('href="rank_medals.css"', PAGE)
        self.assertIn("JutorSeason.decorate(el, 'rummikub', RKG)", UI)
        self.assertIn('class="rk-nm"', UI)                        # 上季前三的獎牌掛在名字前
        self.assertNotIn("_rank", NET)                            # 連線層沒有排行榜；單人榜在 rank_weight.js
        season = (ROOT / "games/season.js").read_text(encoding="utf-8")
        self.assertIn("rummikub: { name: '鳩特拉密'", season)
        self.assertIn("'rummikub'", season[season.index("const ORDER"):season.index("const ORDER") + 200])
        self.assertIn("rummikub: { music:", (ROOT / "games/ceremony.js").read_text(encoding="utf-8"))

    def test_all_room_writes_go_through_transactions(self):
        self.assertNotIn("update(", NET)                          # 房間不做非原子性的部分更新
        self.assertIn("runTransaction(R(rid)", NET)
        self.assertIn("applyLocally: false", NET)

    def test_rules_file(self):
        rules = json.loads((ROOT / "firebase/rummikub.database.rules.json").read_text(encoding="utf-8"))["rules"]
        for k in ("rk_rooms", "rk_pres", "rk_rank", "ss"):
            self.assertIn(k, rules)
        self.assertEqual(rules["rk_rooms"][".read"], True)        # 大廳要列出三間房
        self.assertEqual(list(rules["rk_rooms"].keys()), [".read", "$rid"])
        self.assertIn("r[1-3]", rules["rk_rooms"]["$rid"][".write"])
        self.assertIn("r[1-3]", rules["rk_pres"]["$rid"]["$uid"][".write"])
        # 只有單人分榜 rk_rank/i30_d{0-3}（一局）與 i30_d{0-3}_r3（三局）；免破冰 i0_*、五局、連線榜 online 都寫不進去（分榜名稱要符合格式）
        for base in (rules["rk_rank"], rules["ss"]["$season"]["rk_rank"]):
            self.assertEqual(list(base.keys()), ["$board"])
            self.assertIn(".indexOn", base["$board"])
            self.assertIn("i30_d[0-3](_r3)?", base["$board"]["$id"][".write"])
            self.assertNotIn("i(0|30)", base["$board"]["$id"][".write"])
            self.assertIn("<= 2400", base["$board"]["$id"][".validate"])   # 三局累計最多 3×788
            # 只能新增、不能改寫或刪除（.validate 不會在刪除時執行，所以要寫在 .write）
            self.assertIn("!data.exists() && newData.exists()", base["$board"]["$id"][".write"])


if __name__ == "__main__":
    unittest.main()
