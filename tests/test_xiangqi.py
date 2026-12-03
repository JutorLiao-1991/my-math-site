import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class XiangqiTests(unittest.TestCase):
    def test_save_lifecycle_and_leaderboard_eligibility(self):
        result = subprocess.run(
            ["node", "tests/test_xiangqi_app.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=20,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Save lifecycle and leaderboard eligibility passed", result.stdout)

    def test_rules_ai_lessons_and_all_puzzles(self):
        result = subprocess.run(
            ["node", "tests/test_xiangqi.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=90,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("12 Xiangqi checks passed", result.stdout)

    def test_studies_lines_are_legal(self):
        result = subprocess.run(
            ["node", "tests/test_xiangqi_studies.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Xiangqi studies passed", result.stdout)

    def test_game_assets_and_home_link(self):
        page = (ROOT / "games/xiangqi.html").read_text()
        data = (ROOT / "data.js").read_text()
        self.assertIn('url: "games/xiangqi.html"', data)
        self.assertIn('thumb: "games/thumbs/xiangqi.svg"', data)
        for name in ["xiangqi.js", "xiangqi.css", "xiangqi_engine.js", "xiangqi_puzzles.js", "xiangqi_lessons.js", "xiangqi_studies.js", "xiangqi_tactics.js", "xiangqi_mates.js", "xiangqi_audio.js"]:
            self.assertIn(name, page)
            self.assertTrue((ROOT / "games" / name).is_file())
        self.assertIn('href="../index.html"', page)
        self.assertIn('aria-modal="true"', page)


if __name__ == "__main__":
    unittest.main()


class Xiangqi3DAndFinaleTest(unittest.TestCase):
    def test_3d_module_and_integration(self):
        mod = (ROOT / "games/xiangqi3d.js").read_text(encoding="utf-8")
        js = (ROOT / "games/xiangqi.js").read_text(encoding="utf-8")
        html = (ROOT / "games/xiangqi.html").read_text(encoding="utf-8")
        self.assertIn("export function create", mod)
        self.assertIn("./vendor/three/three.module.js", mod)
        for name in ("pieceCanvas", "move", "finale", "finaleSkip", "arrange", "skipArrange", "applyMate", "screenOf", "'敗'"):
            self.assertIn(name, mod)
        self.assertIn("import('./xiangqi3d.js')", js)
        self.assertIn("G.mode!=='lesson'", js)
        self.assertIn('data-act="dim3"', html)
        self.assertIn('id="b3host"', html)

    def test_voice_and_finale(self):
        js = (ROOT / "games/xiangqi.js").read_text(encoding="utf-8")
        audio = (ROOT / "games/xiangqi_audio.js").read_text(encoding="utf-8")
        for s in ("一切都結束了", "speak('jiang','將軍')", "voice/xq_end.m4a", "function mateFinale", "u.lang='zh-TW'", "textContent='敗'"):
            self.assertIn(s, js)
        self.assertIn("case 'slam'", audio)

    def test_3d_module_syntax(self):
        out = subprocess.run(["node", "--check", "games/xiangqi3d.js"], capture_output=True, text=True, cwd=ROOT)
        self.assertEqual(out.returncode, 0, out.stderr)
