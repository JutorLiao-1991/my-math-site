import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class RummikubCoreTests(unittest.TestCase):
    def test_core_rules_validation_and_ai(self):
        result = subprocess.run(
            ["node", "tests/test_rummikub_core.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Rummikub core checks passed", result.stdout)

    def test_hard_ai_table_rearrangement(self):
        result = subprocess.run(
            ["node", "tests/test_rummikub_hard.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Rummikub hard-AI checks passed", result.stdout)

    def test_audio_schedules_every_sound(self):
        result = subprocess.run(
            ["node", "tests/test_rummikub_audio.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Rummikub audio checks passed", result.stdout)


if __name__ == "__main__":
    unittest.main()
