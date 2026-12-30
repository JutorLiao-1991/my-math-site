import os
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
SKIP = {"vendor", "tests", ".git", "node_modules"}


def sources(suffix):
    for path in sorted(ROOT.rglob("*" + suffix)):
        if not SKIP & set(path.relative_to(ROOT).parts):
            yield path, path.read_text(encoding="utf-8")


class AudioGuardTests(unittest.TestCase):
    def test_behaviour(self):
        result = subprocess.run(["node", "tests/test_audio_guard.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("audio guard checks passed", result.stdout)

    def test_every_page_with_sound_loads_the_guard(self):
        """自己或引入的 JS 會建立 AudioContext（或播 <audio>）的頁面，都要引入守門員，路徑也要對。"""
        makes = re.compile(r"AudioContext\b|<audio\b")
        loud = {path for path, text in sources(".js") if path.name != "audio_guard.js" and makes.search(text)}
        pages = 0
        for path, html in sources(".html"):
            files = {pathlib.Path(os.path.normpath(path.parent / src.split("?")[0])) for src in re.findall(r'<script[^>]*\bsrc="([^":]+)"', html)}
            if makes.search(html) or files & loud:
                pages += 1
                self.assertIn(ROOT / "audio_guard.js", files, path.relative_to(ROOT))
        self.assertGreaterEqual(pages, 50)

    def test_no_wake_up_check_misses_interrupted(self):
        """只比對 'suspended' 會漏掉 iOS 的 'interrupted'；一律用 !== 'running'。"""
        for suffix in (".js", ".html"):
            for path, text in sources(suffix):
                self.assertNotRegex(text, r"""state\s*===?\s*["']suspended""", path.relative_to(ROOT))

    def test_sound_files_survive_without_the_guard(self):
        """漸進增強：用到守門員的地方都要先檢查它在不在。"""
        for suffix in (".js", ".html"):
            for path, text in sources(suffix):
                if path.name != "audio_guard.js" and "JutorAudioGuard." in text:
                    self.assertRegex(text, r"(window|root)\.JutorAudioGuard\b(?!\.)", path.relative_to(ROOT))


if __name__ == "__main__":
    unittest.main()
