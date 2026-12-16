import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = (ROOT / "games/rummikub.html").read_text(encoding="utf-8")
CSS = (ROOT / "games/rummikub.css").read_text(encoding="utf-8")
UI = (ROOT / "games/rummikub_ui.js").read_text(encoding="utf-8")
DATA = (ROOT / "data.js").read_text(encoding="utf-8")


class RummikubStaticTest(unittest.TestCase):
    def test_listed_in_games_category(self):
        card = re.search(r'\{[^{}]*url: "games/rummikub.html"[^{}]*\}', DATA)
        self.assertIsNotNone(card)
        self.assertIn('category: "games"', card.group(0))
        self.assertIn('title: "鳩特拉密"', card.group(0))
        self.assertTrue((ROOT / "games/thumbs/rummikub.svg").exists())

    def test_page_basics(self):
        self.assertIn('href="../index.html"', PAGE)
        self.assertIn('src="rummikub_core.js"', PAGE)
        self.assertIn('src="rummikub_ui.js"', PAGE)
        self.assertIn("鳩特數理", PAGE)
        self.assertIn('<symbol id="jt" viewBox="0 0 956 936">', PAGE)  # 鳩特 logo 向量（含 Jutor 字樣筆畫）
        self.assertNotIn("JOKER", PAGE.upper().replace("JOKER_", ""), "Joker 牌面不得出現 JOKER 字樣")

    def test_one_screen_and_no_selection_or_callout(self):
        self.assertIn("100dvh", CSS)
        self.assertIn("overflow:hidden", CSS)
        self.assertIn("-webkit-touch-callout:none", CSS)
        self.assertIn("user-select:none", CSS)
        self.assertIn("touch-action:none", CSS)

    def test_no_hint_feature_and_no_long_press(self):
        for word in ("提示", "hint", "longpress", "contextmenu\", longPress"):
            self.assertNotIn(word, UI.replace("e.preventDefault", ""), word)
        self.assertNotIn("setTimeout(() => startDrag", UI)

    def test_jokers_one_red_one_black_and_no_logo_on_card_back(self):
        self.assertIn("jr", UI); self.assertIn("jb", UI)
        self.assertIn("104 ? 'jr' : 'jb'", UI)
        self.assertNotIn("cardback", CSS.lower())

    def test_only_win_stamps(self):
        self.assertIn("mine ?", UI)           # 勝利才蓋章
        self.assertEqual(UI.count('class="stamp"'), 1)

    def test_drag_ghost_always_cleaned(self):
        for ev in ("pointercancel", "blur", "visibilitychange", "Escape"):
            self.assertIn(ev, UI)
        self.assertIn("finally { endDrag(); }", UI)


if __name__ == "__main__":
    unittest.main()
