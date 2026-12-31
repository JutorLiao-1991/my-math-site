import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class PhotoAskTests(unittest.TestCase):
    def test_unit(self):
        """拍照問的單元測試（不需要安裝套件）；端對端測試見 photo-ask/README.md。"""
        result = subprocess.run(["node", "--test", "tests/unit/core.test.mjs"], cwd=ROOT / "photo-ask",
                                capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_desk(self):
        """虛擬自習室的進場、便利貼、降級與版面規則；瀏覽器測試見 photo-ask/tests/e2e/desk-ui.mjs。"""
        result = subprocess.run(["node", "--test", "tests/unit/desk.test.mjs"], cwd=ROOT / "photo-ask",
                                capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_demo_admin(self):
        """老師後台驗收預覽：假資料對帳與頁面外殼；和真後台的比對見 photo-ask/tests/e2e/demo-admin.test.mjs。"""
        result = subprocess.run(["node", "--test", "tests/unit/demo-admin.test.mjs"], cwd=ROOT / "photo-ask",
                                capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


if __name__ == "__main__":
    unittest.main()
