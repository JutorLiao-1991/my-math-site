from pathlib import Path
import re
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / 'junior/math/algebra_expr_grade7.html'


class AlgebraExprGrade7Tests(unittest.TestCase):
    def test_generator_judging_cards_and_session(self):
        result = subprocess.run(['node', '--test', 'tests/test_algebra_expr_grade7.cjs'], cwd=ROOT,
                                capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_local_assets_ids_and_script_references(self):
        html = PAGE.read_text(encoding='utf-8')
        ids = re.findall(r'\bid="([^"]+)"', html)
        self.assertEqual(len(ids), len(set(ids)))
        for source in re.findall(r'(?:src|href)="([^"]+\.(?:js|css))"', html):
            self.assertTrue((PAGE.parent / source).is_file(), source)
        script = (PAGE.parent / 'algebra_expr_grade7.js').read_text(encoding='utf-8')
        references = set(re.findall(r"\$\('([^']+)'\)", script))
        self.assertTrue(references <= set(ids), references - set(ids))

    def test_touch_drag_cards_and_mobile_layout_hooks(self):
        html = PAGE.read_text(encoding='utf-8')
        script = (PAGE.parent / 'algebra_expr_grade7.js').read_text(encoding='utf-8')
        self.assertIn('touch-action: none', html)  # 手機拖曳卡片時不捲動頁面
        for event in ('pointerdown', 'pointermove', 'pointerup', 'pointercancel'):
            self.assertIn(f"'{event}'", script)
        self.assertIn('inputmode="none"', html)  # 不叫出手機系統鍵盤，使用頁面鍵盤
        self.assertIn('viewport-fit=cover', html)

    def test_cards_are_discoverable_on_first_screen(self):
        html = PAGE.read_text(encoding='utf-8')
        script = (PAGE.parent / 'algebra_expr_grade7.js').read_text(encoding='utf-8')
        self.assertIn('拖曳卡片，把<strong>同類項</strong>排在一起（符號跟著卡片搬家）', html)  # 操作說明橫幅
        self.assertIn('👆', html)
        self.assertIn('cursor: grab', html)
        self.assertIn('border: 2px dashed', html)  # 虛線托盤
        self.assertIn("'⋮⋮'", script)  # 抓握圖示
        self.assertIn("opening: true", script)  # 進頁面就開始：第一題是卡片題
        self.assertIn("types: ['like']", script)
        self.assertIn("level: 2", script)
        self.assertIn('id="back-settings"', html)  # 仍可回到設定


if __name__ == '__main__':
    unittest.main()
