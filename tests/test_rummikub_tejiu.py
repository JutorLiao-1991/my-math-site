import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / "games/rummikub.html").read_text(encoding="utf-8")
ENGINE = (ROOT / "games/rummikub_tejiu.js").read_text(encoding="utf-8")
CSS = (ROOT / "games/rummikub_tejiu.css").read_text(encoding="utf-8")
CODES = ["huanpai", "zhence", "dongjie", "tiaoguo", "huizhuan", "jiaohuan", "lianchou", "zhaohuan-jiupai"]


class RummikubTejiuTests(unittest.TestCase):
    def test_rules_engine(self):
        result = subprocess.run(
            ["node", "tests/test_rummikub_tejiu.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Rummikub tejiu checks passed", result.stdout)

    def test_card_images_ship_with_the_site(self):
        for code in CODES + ["back"]:
            data = (ROOT / f"games/images/rummikub_tejiu/card-{code}.webp").read_bytes()
            self.assertEqual(data[:4] + data[8:12], b"RIFFWEBP", code)
        for code in CODES:
            self.assertIn(code.split("-")[0], ENGINE)

    def test_page_loads_engine_before_ui(self):
        srcs = re.findall(r'src="(rummikub_[a-z_]+\.js)"', PAGE)
        self.assertLess(srcs.index("rummikub_core.js"), srcs.index("rummikub_tejiu.js"))
        self.assertLess(srcs.index("rummikub_tejiu.js"), srcs.index("rummikub_ui.js"))
        self.assertIn('href="rummikub_tejiu.css"', PAGE)

    def test_hidden_until_released(self):
        # 還沒開放：入口只在 TJ.OPEN（網址帶 ?tejiu=1）時出現。正式開放時改 RELEASED 並更新這個測試
        self.assertIn("const RELEASED = false;", ENGINE)
        self.assertNotIn("特鳩模式", PAGE)

    def test_normal_mode_starts_without_any_theme(self):
        for tag in re.findall(r'<[^>]+id="tj(?:Tag|Tray)"[^>]*>', PAGE):
            self.assertIn("hidden", tag)
        self.assertNotRegex(PAGE, r'<body[^>]*class="[^"]*\btj\b')
        self.assertIn("body.tj header{", CSS)


if __name__ == "__main__":
    unittest.main()
