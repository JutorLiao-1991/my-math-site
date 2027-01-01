import json
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / "games/rummikub.html").read_text(encoding="utf-8")
ENGINE = (ROOT / "games/rummikub_tejiu.js").read_text(encoding="utf-8")
CSS = (ROOT / "games/rummikub_tejiu.css").read_text(encoding="utf-8")
CODES = ["huanpai", "zhence", "dongjie", "tiaoguo", "huizhuan", "jiaohuan", "lianchou", "zhaohuan-jiupai", "bianse"]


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

    def test_hidden_outside_the_open_period(self):
        # 入口由開放期間／GM 決定，不再有網址後門；同步碼不能寫在程式或文件裡
        self.assertNotIn("特鳩模式", PAGE)
        for path in ["games/rummikub_tejiu.js", "games/rummikub_ui.js", "games/rummikub_online.js", "games/rummikub_tejiu_gate.js", "firebase/README.md"]:
            text = (ROOT / path).read_text(encoding="utf-8")
            self.assertNotRegex(text, r"get\('tejiu'\)", path)
            self.assertNotRegex(text, r"\bJT[A-Z0-9]{22,38}\b", path)
        self.assertLess(PAGE.index('src="rummikub_tejiu_gate.js"'), PAGE.index('src="rummikub_ui.js"'))
        self.assertIn('src="../sync.js"', PAGE)

    def test_rules_snippet(self):
        rules = json.loads((ROOT / "firebase/rummikub_tejiu.database.rules.json").read_text(encoding="utf-8"))
        self.assertEqual(sorted(rules), ["gm_keys", "gm_proof", "rk_tejiu"])
        self.assertIs(rules["gm_keys"]["$code"][".write"], False)
        self.assertNotIn(".read", rules["gm_keys"])
        self.assertIs(rules["gm_proof"][".read"], False)
        self.assertIn("gm_keys", rules["rk_tejiu"][".write"])
        self.assertIn("child('gm_proof/was').val() === (data.child('t').isNumber() ? data.child('t').val() : 0)", rules["rk_tejiu"][".write"])  # 不附版本的舊頁面寫不進去

    def test_normal_mode_starts_without_any_theme(self):
        for tag in re.findall(r'<[^>]+id="tj(?:Tag|Tray)"[^>]*>', PAGE):
            self.assertIn("hidden", tag)
        self.assertNotRegex(PAGE, r'<body[^>]*class="[^"]*\btj\b')
        self.assertIn("body.tj header{", CSS)


if __name__ == "__main__":
    unittest.main()
