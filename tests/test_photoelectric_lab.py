from pathlib import Path
import re
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / 'senior' / 'physics' / 'photoelectric_effect.html'


class PhotoelectricLabTests(unittest.TestCase):
    def test_physics_models(self):
        result = subprocess.run(['node', '--test', 'tests/test_photoelectric_lab.cjs'], cwd=ROOT,
                                capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_page_wiring(self):
        html = PAGE.read_text(encoding='utf-8')
        for needle in ['viewport', 'photoelectric_core.js', 'photoelectric_lab.js', 'science_lab.js', 'guided_study_core.js',
                       'page_views.js', 'class="lab-stage"', 'id="free-mode"', 'id="study-mode"', 'id="proj-mode"',
                       'id="lab-operations"', 'id="study-panel"', 'data-topic="tube"', 'data-topic="planck"', 'data-topic="wave"']:
            self.assertIn(needle, html)
        self.assertLess(html.index('photoelectric_core.js'), html.index('photoelectric_lab.js'))
        for src in re.findall(r'(?:src|href)="([^"?#]+)', html):
            if src.startswith(('http', '../../index')):
                continue
            self.assertTrue((PAGE.parent / src).exists(), src)

    def test_study_mode_resets_animation(self):
        js = (PAGE.parent / 'photoelectric_lab.js').read_text(encoding='utf-8')
        self.assertIn("if (name === 'study') { resetAll();", js)
        self.assertIn('setPlaying(false)', js)

    def test_homepage_card(self):
        self.assertIn('senior/physics/photoelectric_effect.html', (ROOT / 'data.js').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
