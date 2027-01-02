import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / "games/ludo.html").read_text(encoding="utf-8")


class LudoLanguageTests(unittest.TestCase):
    def test_dictionary_and_defaults(self):
        """每一句中文都有日文、每張卡都有日文卡名與效果、語言不進同步資料。"""
        result = subprocess.run(
            ["node", "tests/test_ludo_lang.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Ludo language checks passed", result.stdout)

    def test_loaded_only_by_ludo_and_before_its_users(self):
        order = [PAGE.index(f'src="{f}.js"') for f in ("ludo_ja", "ludo_lang", "tejiu_cards", "board_shell", "board_online", "ludo")]
        self.assertEqual(order, sorted(order))
        self.assertIn('href="ludo_lang.css"', PAGE)
        for page in ROOT.glob("**/*.html"):
            if page.name != "ludo.html" and ".git" not in page.parts:
                self.assertNotIn("ludo_lang", page.read_text(encoding="utf-8", errors="ignore"), page.name)


if __name__ == "__main__":
    unittest.main()
