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

    def test_hand_feel_guards(self):
        # 拖曳跟手：不用 filter 陰影、用 translate3d；放下從手指位置 FLIP 吸附；失敗飛回原位
        self.assertNotIn("drop-shadow", CSS)
        self.assertIn("translate3d", UI)
        self.assertIn("fromMap", UI)
        self.assertIn("getCoalescedEvents", UI)
        self.assertIn("wave: true", UI)                    # 理牌 FLIP 波浪
        self.assertIn("translate:0 -9px", CSS)             # 選牌上浮
        self.assertIn("body.dragging #table", CSS)         # 拖曳時桌面虛線落點

    def test_sort_any_time_and_setup_rules_option(self):
        self.assertNotIn("$('#bSort').disabled", UI)       # 理牌不綁回合
        self.assertIn("else if (G) order = sortHand(order, sortMode)", UI)
        self.assertIn('data-ice="0"', UI)
        self.assertIn("免破冰點數", UI)

    def test_audio_and_font(self):
        audio = (ROOT / "games/rummikub_audio.js").read_text(encoding="utf-8")
        self.assertIn('src="rummikub_audio.js"', PAGE)
        self.assertIn("rk_mute", audio)
        for v in ("1: {", "2: {", "3: {"):
            self.assertIn(v, audio)
        self.assertTrue((ROOT / "games/rummikub_sound_demo.html").exists())
        font = ROOT / "games/fonts/iansui-rummikub.woff2"
        self.assertTrue(font.exists())
        self.assertLess(font.stat().st_size, 30_000)
        self.assertTrue((ROOT / "games/fonts/iansui_LICENSE.txt").exists())
        self.assertIn('font-family:"Iansui"', CSS)
        self.assertNotIn('"Iansui",inherit', CSS)          # inherit 不能放在 font-family 清單裡


if __name__ == "__main__":
    unittest.main()
