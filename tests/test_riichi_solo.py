import json
import pathlib
import re
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAMES = ROOT / "games"


class RiichiSoloTests(unittest.TestCase):
    def test_computer_players(self):
        result = subprocess.run(["node", "tests/test_riichi_ai.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=240)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi AI checks passed", result.stdout)

    def test_sound_and_demo_deals(self):
        """配樂隨立直加速、音效、役滿時間表、瀏覽器自動播放限制，以及試聽清單的每個牌局都真的走得到。"""
        result = subprocess.run(["node", "tests/test_riichi_audio.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi audio checks passed", result.stdout)

    def test_sound_is_synthesised_only(self):
        """聲音全部程式合成：不載入音檔，也不用語音。"""
        for name in ("riichi.html", "riichi_audio.js", "riichi_show.js", "riichi_ui.js", "riichi_demo.js"):
            text = (GAMES / name).read_text(encoding="utf-8")
            self.assertNotRegex(text, r"\.(mp3|ogg|wav|m4a|aac|opus|mid)\b|new Audio\(|<audio|speechSynthesis|decodeAudioData|fetch\(", name)

    def test_brand_elements(self):
        """鳩特元素：標題、標誌、刺蝟、芫荽字體；大字用到的字都在字體子集裡。"""
        html, ui, show, css = ((GAMES / n).read_text(encoding="utf-8") for n in ("riichi.html", "riichi_ui.js", "riichi_show.js", "riichi.css"))
        self.assertIn("<title>鳩特立直麻將</title>", html)
        self.assertIn('id="jt"', html)
        for text in (ui, show):
            self.assertIn("🦔", text)
        self.assertIn("iansui-riichi.woff2", css)
        sys.path.insert(0, str(ROOT / "tools"))
        try:
            import riichi_font
        finally:
            sys.path.pop(0)
        code = "const C=require('./games/riichi_core.js'),S=require('./games/riichi_show.js'),A=require('./games/riichi_ai.js');console.log(JSON.stringify([Object.keys(S.LINES),Object.values(C.YAKU).filter(y=>/^(kokushi|suuankou|daisangen|tsuuiisou|ryuuiisou|chinroutou|shousuushii|daisuushii|chuuren|suukantsu|tenhou|chiihou)/.test(y[0])).map(y=>y[1]),C.WINDS,A.LEVELS.map(l=>l.stage)]))"
        lines, yakuman, winds, stages = json.loads(subprocess.run(["node", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True, timeout=60).stdout)
        self.assertGreaterEqual(len(yakuman), 15)
        self.assertEqual(sorted(set(yakuman) - set(lines)), [])  # 每種役滿都有登場詞
        need = set("鳩特立直麻將吃碰槓榮和自摸流局役滿二三四五六倍一局" + "".join(lines) + "".join(yakuman) + "".join(winds) + "".join(stages))
        self.assertEqual(sorted(need - set(riichi_font.CHARS)), [])

    def test_demo_page_is_opt_in(self):
        """試聽清單只有網址加 ?demo=1 才載入。"""
        self.assertNotIn("riichi_demo", (GAMES / "riichi.html").read_text(encoding="utf-8"))
        self.assertRegex((GAMES / "riichi_ui.js").read_text(encoding="utf-8"), r"demo\\b/\.test\(location\.search\)")

    def test_page_files_exist_and_load_in_order(self):
        html = (GAMES / "riichi.html").read_text(encoding="utf-8")
        scripts = re.findall(r'<script src="([^"]+)"', html)
        self.assertEqual(scripts, ["riichi_majiang.js", "riichi_core.js", "riichi_pro.js", "riichi_ai.js", "riichi_tiles.js", "board_game_audio.js", "riichi_audio.js", "riichi_show.js", "riichi_ui.js"])
        for name in scripts + ["riichi_worker.js", "riichi_demo.js", "riichi.css", "fonts/iansui-riichi.woff2"]:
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
