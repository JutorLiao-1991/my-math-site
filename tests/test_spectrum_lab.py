from pathlib import Path
import re
import subprocess
import unittest

ROOT = Path(__file__).resolve().parents[1]
PAGE = ROOT / 'senior' / 'physics' / 'spectrum.html'


class SpectrumLabTests(unittest.TestCase):
    def test_physics_models(self):
        result = subprocess.run(['node', '--test', 'tests/test_spectrum_lab.cjs'], cwd=ROOT,
                                capture_output=True, text=True, timeout=30)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_page_wiring(self):
        html = PAGE.read_text(encoding='utf-8')
        for needle in ['viewport', 'spectrum_core.js', 'spectrum_lab.js', 'science_lab.js', 'guided_study_core.js',
                       'page_views.js', 'class="lab-stage"', 'id="free-mode"', 'id="study-mode"', 'id="proj-mode"',
                       'id="lab-operations"', 'id="study-panel"', 'data-topic="bench"', 'data-topic="levels"',
                       'data-topic="sun"', 'data-topic="mystery"']:
            self.assertIn(needle, html)
        self.assertLess(html.index('spectrum_core.js'), html.index('spectrum_lab.js'))
        for src in re.findall(r'(?:src|href)="([^"?#]+)', html):
            if src.startswith(('http', '../../index')):
                continue
            self.assertTrue((PAGE.parent / src).exists(), src)

    def test_study_mode_resets_animation(self):
        js = (PAGE.parent / 'spectrum_lab.js').read_text(encoding='utf-8')
        self.assertIn("if (name === 'study') { stopAll();", js)

    def test_homepage_card(self):
        self.assertIn('senior/physics/spectrum.html', (ROOT / 'data.js').read_text(encoding='utf-8'))


if __name__ == '__main__':
    unittest.main()
