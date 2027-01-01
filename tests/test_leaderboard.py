import json
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAMES = {"reversi": "rv", "watermelon": "wm", "ludo": "ld"}


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


class LeaderboardTests(unittest.TestCase):
    def test_scores_seasons_and_ranking(self):
        result = subprocess.run(["node", "tests/test_leaderboard.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("leaderboard checks passed", result.stdout)

    def test_pages_load_component_before_shell(self):
        config = read("games/leaderboard_config.js")
        for name, key in GAMES.items():
            page = read(f"games/{name}.html")
            order = [page.index(f'src="{n}.js"') for n in ("rank_weight", "leaderboard_config", "leaderboard", "board_shell")]
            self.assertEqual(order, sorted(order))
            self.assertIn(f"key: '{key}'", read(f"games/{name}.js"))
            self.assertRegex(config, rf"\n    {key}: \{{")

    def test_component_never_builds_html_from_data(self):
        js = read("games/leaderboard.js")
        for bad in ("innerHTML", "insertAdjacentHTML", "outerHTML", "document.write"):
            self.assertNotIn(bad, js)
        self.assertEqual(set(re.findall(r"https://[\w.-]+", js)), {"https://element-uno-default-rtdb.firebaseio.com"})
        self.assertNotRegex(js, r"method: '(?:DELETE|PATCH|POST)'")  # 只新增，不改寫、不刪除

    def test_only_games_against_computer_can_claim(self):
        """雙人、多人真人座位、線上、教學都不建立登榜資料，結算畫面就不會出現登榜。"""
        self.assertIn("if (!G.pvp && !G.tut && !G.net) G.rank = {", read("games/board_duel.js"))
        ludo = read("games/ludo.js")
        self.assertRegex(ludo, r"if \(G\.humans\.length === 1 && !G\.tut && !G\.net\) \{[^}]*\bG\.rank = \{")
        for js in (read("games/board_duel.js"), ludo):
            self.assertEqual(js.count("G.rank = "), 1)
            self.assertEqual(js.count("S.claim("), 1)
            self.assertIn("if (G.rank) S.claim(G.rank);", js)

    def test_rules_are_append_only(self):
        rules = json.loads(read("firebase/board_games.database.rules.json"))["rules"]["bg_rank"]
        self.assertEqual(set(rules), {"$game"})
        season = rules["$game"]["$season"]
        self.assertEqual(season[".indexOn"], ["t"])
        self.assertNotIn(".write", season)  # 整季不能一次寫入或清空
        row = season["$id"]
        self.assertIn("!data.exists() && newData.exists()", row[".write"])
        self.assertEqual(row["t"][".validate"], "newData.val() === now")
        self.assertIs(row["$other"][".validate"], False)
        for key in GAMES.values():
            self.assertIn(key, season[".read"])


if __name__ == "__main__":
    unittest.main()
