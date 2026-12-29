import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / "games/ludo.html").read_text(encoding="utf-8")
SCRIPT = (ROOT / "games/ludo.js").read_text(encoding="utf-8")
ENGINE = (ROOT / "games/ludo_tejiu.js").read_text(encoding="utf-8")
CSS = (ROOT / "games/ludo_tejiu.css").read_text(encoding="utf-8")
CODES = ["chongzhi", "hudun", "tonggui", "chuguo", "huizhuan", "baodian", "wugui", "tuisan", "luoxue", "tiaoguo"]


class LudoTejiuTests(unittest.TestCase):
    def test_rules_engine(self):
        result = subprocess.run(
            ["node", "tests/test_ludo_tejiu.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=180,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Ludo tejiu checks passed", result.stdout)

    def test_card_images_ship_with_the_site(self):
        for code in CODES + ["back"]:
            data = (ROOT / f"games/images/ludo_tejiu/card-{code}.webp").read_bytes()
            self.assertEqual(data[:4] + data[8:12], b"RIFFWEBP", code)
        for code in CODES:
            self.assertRegex(ENGINE, rf"\b{code}: {{ name: ")

    def test_both_games_share_the_card_modules(self):
        """十字戲與拉密用同一份抽卡規則與卡牌畫面，而且在各自的引擎之前載入。"""
        for name, first in (("ludo", "ludo_tejiu"), ("rummikub", "rummikub_tejiu")):
            with self.subTest(name):
                page = (ROOT / f"games/{name}.html").read_text(encoding="utf-8")
                order = [page.index(f'src="{f}.js"') for f in ("tejiu_deck", first)]
                self.assertEqual(order, sorted(order))
                self.assertLess(page.index('src="tejiu_cards.js"'), page.index(f'src="{first}_ui.js"'))
                self.assertIn('href="tejiu_cards.css"', page)

    def test_page_loads_engine_before_ui(self):
        order = [PAGE.index(f'src="{f}"') for f in ("ludo_engine.js", "ludo_tejiu.js", "ludo_tejiu_ui.js", "ludo.js")]
        self.assertEqual(order, sorted(order))

    def test_normal_mode_is_the_default(self):
        """預設關閉；一般模式的頁面不帶節慶主題，配色都掛在 body.tj 底下。"""
        self.assertIn("defaults: { tj: 0,", SCRIPT)
        self.assertNotRegex(PAGE, r'<body[^>]*class="[^"]*\btj\b')
        self.assertNotRegex(CSS, r"(?m)^body\.ludo\{")
        self.assertIn("body.ludo.tj{--page:", CSS)

    def test_online_play_never_sees_cards(self):
        """線上對決每台裝置重播同一份公開紀錄，手牌與落穴藏不住，所以這一版不開放。"""
        for name in ("board_online.js", "board_online_core.js", "board_net.js", "ludo_engine.js"):
            self.assertNotRegex((ROOT / "games" / name).read_text(encoding="utf-8"), r"(?i)tejiu|\btj\b")
        begin = re.search(r"begin\(g, me\) \{.*", SCRIPT).group(0)
        self.assertIn("G = fresh(E.start(", begin)


if __name__ == "__main__":
    unittest.main()
