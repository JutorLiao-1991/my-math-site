import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class SeasonTests(unittest.TestCase):
    def test_season_rules(self):
        # 季度排行榜共用模組：換季時間、路徑、各遊戲榜單（含鳩特拉密）
        result = subprocess.run(["node", "tests/test_season.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Season leaderboard rules passed", result.stdout)


if __name__ == "__main__":
    unittest.main()
