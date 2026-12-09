import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class ChessClassicsTests(unittest.TestCase):
    def test_games_notes_and_page(self):
        result = subprocess.run(
            ["node", "tests/test_chess_classics.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("14 Chess classics checks passed", result.stdout)


if __name__ == "__main__":
    unittest.main()
