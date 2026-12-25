from pathlib import Path
import re
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / 'index.html').read_text(encoding='utf-8')


class HomeHeaderTests(unittest.TestCase):
    def test_update_text_rules(self):
        result = subprocess.run(['node', '--test', 'tests/test_home_header.cjs'],
                                cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_configured_date_uses_the_fixed_format(self):
        data = (ROOT / 'data.js').read_text(encoding='utf-8')
        self.assertRegex(data, r'lastUpdated: "\d{4}-\d{2}-\d{2}"')

    def test_update_time_and_year_live_in_the_footer(self):
        footer = HTML[HTML.index('<footer>'):HTML.index('</footer>')]
        self.assertIn('<p id="last-updated" class="update-time" hidden></p>', footer)
        self.assertIn('2024–<span id="copyright-year">2026</span>', footer)
        self.assertNotIn('Loading...', HTML)

    def test_only_the_category_bar_is_sticky(self):
        self.assertEqual(HTML.count('position: sticky'), 1)
        self.assertRegex(HTML, r'\.filter-bar \{ position: sticky')

    def test_menu_hooks_and_names_are_kept(self):
        for name in ('open-records', 'grade-menu', 'grade-menu-label', 'grade-nav', 'records-dialog'):
            self.assertEqual(HTML.count(f'id="{name}"'), 1, name)
        self.assertEqual(re.findall(r'data-category="(\w+)"', HTML),
                         ['all', 'elementary', 'junior', 'senior', 'language', 'games'])
        # 手機只顯示圖示，仍要有名稱。
        self.assertIn('aria-label="我的戰鬥紀錄"', HTML)
        self.assertIn('aria-label="名人堂"', HTML)


if __name__ == '__main__':
    unittest.main()
