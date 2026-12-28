import json
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAMES = ROOT / "games"


class RiichiSoloTests(unittest.TestCase):
    def test_computer_players(self):
        result = subprocess.run(["node", "tests/test_riichi_ai.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=240)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi AI checks passed", result.stdout)

    def test_page_files_exist_and_load_in_order(self):
        html = (GAMES / "riichi.html").read_text(encoding="utf-8")
        scripts = re.findall(r'<script src="([^"]+)"', html)
        self.assertEqual(scripts, ["riichi_majiang.js", "riichi_core.js", "riichi_pro.js", "riichi_ai.js", "riichi_tiles.js", "rummikub_audio.js", "riichi_ui.js"])
        for name in scripts + ["riichi_worker.js", "riichi.css"]:
            self.assertTrue((GAMES / name).is_file(), name)
            if name.endswith(".js"):
                subprocess.run(["node", "--check", str(GAMES / name)], check=True, timeout=60)

    def test_hidden_until_stage_four(self):
        """第 4 階段前只給測試連結：首頁沒有入口，也請搜尋引擎不要收錄。"""
        self.assertIn('name="robots" content="noindex"', (GAMES / "riichi.html").read_text(encoding="utf-8"))
        self.assertNotIn("riichi", (ROOT / "data.js").read_text(encoding="utf-8"))

    def test_every_tile_has_artwork(self):
        code = "const T=require('./games/riichi_tiles.js'),C=require('./games/riichi_core.js');console.log(JSON.stringify([Object.keys(T),[...new Set(C.fullTiles(C.RULES.aka))],Object.values(T).every(x=>x.startsWith('<svg')&&!/inkscape|sodipodi|<script|https?:\\/\\/(?!www\\.w3\\.org)/.test(x))]))"
        have, need, clean = json.loads(subprocess.run(["node", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True, timeout=60).stdout)
        self.assertEqual(sorted(set(need) - set(have)), ["z5"])  # 白板由樣式畫框
        self.assertTrue(clean)

    def test_artwork_notice(self):
        notice = (GAMES / "riichi_LICENSE.txt").read_text(encoding="utf-8")
        self.assertIn("FluffyStuff", notice)
        self.assertIn("CC0", notice)

    def test_screen_only_reads_player_view(self):
        """畫面不可以拿牌山、種子或別家手牌來顯示。"""
        ui = (GAMES / "riichi_ui.js").read_text(encoding="utf-8")
        for word in ("G.wall", "G.seed", "tempFuriten", "riichiFuriten", "G.pend"):
            self.assertNotIn(word, ui)
        self.assertEqual(re.findall(r"\bG\.hands\[(?!i\])[^\]]*\]", ui), [])


if __name__ == "__main__":
    unittest.main()
