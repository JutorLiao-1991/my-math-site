import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAMES = ROOT / "games"


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


class RankWeightTests(unittest.TestCase):
    def test_weights_ranking_and_storage(self):
        """權重公式、混難度平均、加權分、舊賽季與無難度不計入、讀寫、規則檔與程式一致。"""
        result = subprocess.run(["node", "tests/test_rank_weight.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Weighted leaderboard checks passed", result.stdout)

    def test_every_weighted_game_loads_the_module(self):
        for page in ("rummikub", "hanafuda_koikoi", "riichi", "hall"):
            html = read(f"games/{page}.html")
            self.assertLess(html.index('src="season.js"'), html.index('src="rank_weight.js"'), page)
        for page in ("reversi", "watermelon", "ludo"):
            html = read(f"games/{page}.html")
            self.assertLess(html.index('src="rank_weight.js"'), html.index('src="leaderboard_config.js"'), page)

    def test_old_boards_are_read_only_from_now_on(self):
        """三款的舊分榜封存：除了 season.js（名人堂讀上一季），沒有程式再讀寫它們。"""
        for f in list(GAMES.glob("*.js")) + list(GAMES.glob("*.html")):
            if f.name != "season.js":
                self.assertNotRegex(f.read_text(encoding="utf-8"), r"\b(?:rk_rank|hanafuda_rank|mj_rank)\b", f.name)

    def test_module_never_rewrites_or_deletes(self):
        js = read("games/rank_weight.js")
        self.assertEqual(set(re.findall(r"method: '(\w+)'", js)), {"PUT"})
        self.assertNotIn("innerHTML", js)


if __name__ == "__main__":
    unittest.main()
