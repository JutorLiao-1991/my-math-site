import json
import pathlib
import re
import struct
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
# 不擋的頁面：老師用的監控與註冊、後台移轉公告、安裝頁自己；photo-ask/ 是另外部署的拍照問
OPEN_PAGES = {"classroom/index.html", "classroom/setup.html", "junior/english/admin.html", "install.html"}
SKIP = {"photo-ask", "node_modules", ".git", "tests"}


def png(path):
    data = path.read_bytes()
    return data[:8] == b"\x89PNG\r\n\x1a\n" and struct.unpack(">II", data[16:24])


class InstallGateTests(unittest.TestCase):
    def test_behaviour(self):
        result = subprocess.run(["node", "--test", "tests/test_install_gate.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_every_student_page_loads_the_gate_first(self):
        """新增頁面忘了引入就會在這裡失敗；要排在第一個腳本，而且不能 defer／async，不然頁面會先跑起來。"""
        pages = 0
        for path in sorted(ROOT.rglob("*.html")):
            rel = path.relative_to(ROOT)
            if SKIP & set(rel.parts):
                continue
            first = re.search(r"<script\b[^>]*>", path.read_text(encoding="utf-8"))
            if rel.as_posix() in OPEN_PAGES:
                if rel.name != "install.html":
                    self.assertNotIn("install_gate.js", path.read_text(encoding="utf-8"), rel)
                continue
            prefix = "/" if rel.as_posix() == "index.html" else "../" * (len(rel.parts) - 1)
            self.assertIsNotNone(first, rel)
            self.assertEqual(first.group(0), f'<script src="{prefix}install_gate.js">', rel)
            pages += 1
        self.assertGreaterEqual(pages, 81)

    def test_manifest_meets_install_criteria(self):
        m = json.loads((ROOT / "manifest.webmanifest").read_text(encoding="utf-8"))
        self.assertEqual((m["name"], m["short_name"]), ("鳩特數位教具", "鳩特教具"))
        self.assertEqual((m["id"], m["start_url"], m["scope"], m["display"]), ("/", "/", "/", "standalone"))
        self.assertNotIn("prefer_related_applications", m)
        self.assertNotIn("orientation", m)  # 麻將等遊戲要能橫放
        sizes = {(i["sizes"], i["purpose"]) for i in m["icons"]}
        self.assertLessEqual({("192x192", "any"), ("512x512", "any"), ("512x512", "maskable")}, sizes)
        for icon in m["icons"]:
            self.assertEqual("{}x{}".format(*png(ROOT / icon["src"].lstrip("/"))), icon["sizes"])
        self.assertEqual(png(ROOT / "icons/apple-touch-icon.png"), (180, 180))

    def test_home_and_install_page_carry_the_app_identity(self):
        for name in ("index.html", "install.html"):
            html = (ROOT / name).read_text(encoding="utf-8")
            self.assertIn('<link rel="manifest" href="/manifest.webmanifest">', html)
            self.assertIn('<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">', html)
            self.assertIn('<meta name="apple-mobile-web-app-title" content="鳩特教具">', html)

    def test_service_worker_never_caches_lessons(self):
        sw = (ROOT / "sw.js").read_text(encoding="utf-8")
        self.assertIn("addEventListener('fetch'", sw)
        self.assertNotIn("caches", sw)


if __name__ == "__main__":
    unittest.main()
