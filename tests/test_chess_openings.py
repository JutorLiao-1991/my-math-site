import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class ChessOpeningsTests(unittest.TestCase):
    def test_opening_lines_and_hooks(self):
        result = subprocess.run(
            ["node", "tests/test_chess_openings.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("11 Chess opening checks passed", result.stdout)


if __name__ == "__main__":
    unittest.main()
