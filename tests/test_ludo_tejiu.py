import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE = (ROOT / "games/ludo.html").read_text(encoding="utf-8")
SCRIPT = (ROOT / "games/ludo.js").read_text(encoding="utf-8")
ENGINE = (ROOT / "games/ludo_tejiu.js").read_text(encoding="utf-8")
CSS = (ROOT / "games/ludo_tejiu.css").read_text(encoding="utf-8")
CODES = ["chongzhi", "hudun", "tonggui", "chuguo", "yinshen", "huizhuan", "baodian", "wugui", "tuisan", "luoxue", "tiaoguo"]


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

    def test_same_gate_and_setting_as_rummikub(self):
        """開放期間與 GM 辨識只有一套：兩頁載入同一支閘門與同一支隱藏同步，十字戲自己不讀寫資料庫。"""
        for name in ("ludo", "rummikub"):
            page = (ROOT / f"games/{name}.html").read_text(encoding="utf-8")
            self.assertIn('src="rummikub_tejiu_gate.js"', page)
            self.assertIn('src="../sync.js"', page)
        self.assertLess(PAGE.index('src="rummikub_tejiu_gate.js"'), PAGE.index('src="ludo.js"'))
        self.assertIn("GATE = window.RummikubTejiuGate", SCRIPT)
        self.assertIn("const tjOn = () => GATE.allowed() && !!OPT.tj;", SCRIPT)
        for path in ("games/ludo.js", "games/ludo_tejiu.js", "games/ludo_tejiu_ui.js", "games/tejiu_cards.js"):
            text = (ROOT / path).read_text(encoding="utf-8")
            self.assertNotRegex(text, r"rk_tejiu['\"/]|gm_keys|gm_proof|jutor-sync|get\('tejiu'\)", path)
            self.assertNotRegex(text, r"\bJT[A-Z0-9]{22,38}\b", path)

    def test_only_one_window_setting_on_the_whole_site(self):
        """開放期間全站一份：資料庫路徑只出現在共用閘門；用到特鳩卡牌的頁面都要載入它。"""
        for path in sorted((ROOT / "games").glob("*.*")):
            if path.suffix not in (".js", ".html"):
                continue
            text = path.read_text(encoding="utf-8")
            if path.name != "rummikub_tejiu_gate.js":
                self.assertNotRegex(text, r"(?:read|fetch|ref|url)\([^)\n]*\w*tejiu['\"`/?.]", path.name)
            if path.suffix == ".html" and "tejiu_cards.js" in text:
                self.assertIn('src="rummikub_tejiu_gate.js"', text, path.name)
        for path in ("games/ludo_tejiu_ui.js", "games/rummikub_tejiu_ui.js"):
            self.assertIn("gmSync: K.gmSync", (ROOT / path).read_text(encoding="utf-8"), path)

    def test_page_source_does_not_mention_the_mode(self):
        self.assertNotIn("特鳩模式", PAGE)

    def test_online_rules(self):
        result = subprocess.run(["node", "tests/test_ludo_tejiu_online.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_only_ludo_turns_on_online_tejiu(self):
        """黑白棋、西瓜棋共用同一套線上程式，但不會有特鳩模式；動作紀錄符合現有資料庫規則。"""
        self.assertIn("rules: TJ, allowed: () => GATE.allowed()", SCRIPT)
        for name in ("reversi.js", "watermelon.js", "board_duel.js"):
            self.assertNotRegex((ROOT / "games" / name).read_text(encoding="utf-8"), r"(?i)tejiu")
        rules = (ROOT / "firebase/board_games.database.rules.json").read_text(encoding="utf-8")
        self.assertIn("matches(/^[0-9a-z]*$/)", rules)
        self.assertNotRegex(rules, r"(?i)tejiu|\btp\b")

    def test_trap_owner_is_never_named(self):
        view = (ROOT / "games/ludo_tejiu_ui.js").read_text(encoding="utf-8")
        self.assertIn("def.cell ? tr('有人使用「落穴」')", view)
        self.assertIn("log(def.cell ? null : seat, ", SCRIPT)
        self.assertIn("return def.cell ? tr('有人埋了一個落穴')", SCRIPT)


if __name__ == "__main__":
    unittest.main()
