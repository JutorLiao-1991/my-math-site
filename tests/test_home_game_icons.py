from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / 'index.html').read_text(encoding='utf-8')
MENU = (ROOT / 'home_menu.js').read_text(encoding='utf-8')


class HomeGameIconsTests(unittest.TestCase):
    """畫面行為由 e2e_home_game_icons.cjs 在真瀏覽器檢查；這裡只守住基本結構。"""

    def test_size_switch_is_hidden_until_games_is_selected(self):
        self.assertIn('id="icon-size" role="group" aria-label="遊戲圖示大小" hidden>', HTML)
        self.assertIn('data-icon-size="large" aria-pressed="true">大圖示', HTML)
        self.assertIn('data-icon-size="small" aria-pressed="false">小圖示', HTML)

    def test_three_and_five_columns(self):
        self.assertIn('.icon-grid { grid-template-columns: repeat(3, minmax(0, 1fr))', HTML)
        self.assertIn('.icon-grid.small { grid-template-columns: repeat(5, minmax(0, 1fr))', HTML)

    def test_choice_is_stored_under_a_fixed_key(self):
        self.assertIn("ICON_SIZE_KEY = 'jutor-game-icon-size'", MENU)


if __name__ == '__main__':
    unittest.main()
