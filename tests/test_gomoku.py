import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class GomokuTests(unittest.TestCase):
    def test_engine_ai_audio_and_worker(self):
        result = subprocess.run(
            ["node", "tests/test_gomoku.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("14 Gomoku checks passed", result.stdout)

    def test_tutorial_lessons_are_solvable(self):
        result = subprocess.run(
            ["node", "tests/test_gomoku_lessons.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("11 Gomoku lesson checks passed", result.stdout)

    def test_puzzle_bank_and_solver(self):
        result = subprocess.run(
            ["node", "tests/test_gomoku_puzzles.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("5 Gomoku puzzle checks passed", result.stdout)

    def test_puzzle_mode_wired_into_page(self):
        page = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        for name in ["gomoku_tactics.js", "gomoku_puzzles.js"]:
            self.assertIn(name, page)
            self.assertTrue((ROOT / "games" / name).is_file())
        for token in ["殺局挑戰", "限時挑戰", "gm_rank", "gm_battle", "battleRank", "rkPanel", "badName", "puzzleStart", "challengeFinish"]:
            self.assertIn(token, page)

    def test_cheat_reroll_once(self):
        page = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        for token in ["要求重骰", "rerollBtn", "G.rerolled = true", "rr: G.rerolled", "重骰剩 1 次"]:
            self.assertIn(token, page)

    def test_two_player_mode(self):
        page = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        for token in ["單機雙人", "data-md", "pvpTurn", "renderPvp", "finishPvp", "undoPvp", "允許雙方擲骰作弊", "data-opt=\"dice\""]:
            self.assertIn(token, page)

    def test_online_rooms_like_hanafuda(self):
        page = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        for token in ["gm_rooms", "gm_moves", "'天元之間'", "'星位之間'", "'連珠之間'", "TURN_MS = 30000", "DROP_MS = 60000",
                      "onDisconnect", "runTransaction", "goOffline", "window.GMNet", "gmnet-ready", "function netReplay",
                      "function netAuto", "GMNet.claim(", 'data-act="netopt"', 'data-act="netready"', 'data-act="netgo"',
                      "['net', '線上對決']", "netSend({ i: G.turns.length, ps })", "function netRnd", "badName(v)", 'data-act="netcheat"', "G.netDice[c]", "cur.cheat = by"]:
            self.assertIn(token, page)
        # 線上對局不存進單機續局、不能悔棋與提示
        self.assertIn("if (!G || G.lesson || G.puz || G.net) return;", page)
        self.assertIn("if (!myTurn() || G.net) return;", page)

    def test_cheat_level_uses_two_dice(self):
        page = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        for token in ["id=\"${i}\"", "pickFlip", "stonesOf", "rebuildPos", "雙六", "蛇眼"]:
            self.assertIn(token, page)
        self.assertIn("棋力同青年", page)
        self.assertNotIn("ensureRoll", page)
        for token in ["我完蛋了", "doomAsk", "snakeFx", "flipStone", "flipFx"]:
            self.assertIn(token, page)
        self.assertNotIn("decisive", page)

    def test_tutorial_wired_into_page(self):
        page = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        self.assertIn("gomoku_lessons.js", page)
        self.assertTrue((ROOT / "games/gomoku_lessons.js").is_file())
        for token in ["新手教學", 'data-act="lessons"', "lessonStart", "lessonTap", "jutor-gomoku-lessons-v1"]:
            self.assertIn(token, page)

    def test_game_assets_and_home_link(self):
        page = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        data = (ROOT / "data.js").read_text(encoding="utf-8")
        card = re.search(r'\{[^{}]*url: "games/gomoku\.html"[^{}]*\}', data).group(0)
        self.assertIn('category: "games"', card)
        self.assertIn('thumb: "games/thumbs/gomoku.svg"', card)
        self.assertIn('title: "鳩特五子棋"', card)
        for name in ["gomoku_engine.js", "gomoku_audio.js"]:
            self.assertIn(name, page)
            self.assertTrue((ROOT / "games" / name).is_file())
        self.assertTrue((ROOT / "games/gomoku_worker.js").is_file())
        self.assertIn("gomoku_worker.js", page)
        self.assertIn("../page_views.js", page)
        for svg in ["gomoku.svg", "gomoku_logo.svg"]:
            text = (ROOT / "games/thumbs" / svg).read_text(encoding="utf-8")
            self.assertTrue(text.lstrip().startswith("<svg"))
            self.assertIn("<path", text)
        self.assertIn("thumbs/gomoku_logo.svg", page)

    def test_menu_offers_every_level_and_target(self):
        page = (ROOT / "games/gomoku.html").read_text(encoding="utf-8")
        for name in ["幼年鳩特", "青年鳩特", "成年鳩特", "作弊鳩特"]:
            self.assertIn(name, page)
        self.assertIn("[1, 2, 3, 4, 5].map", page)
        self.assertIn("SIZES = [9, 15, 19]", page)
        self.assertIn("animRoll", page)


if __name__ == "__main__":
    unittest.main()
