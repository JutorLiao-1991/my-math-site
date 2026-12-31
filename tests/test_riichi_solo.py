import json
import pathlib
import re
import subprocess
import sys
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAMES = ROOT / "games"
SCRIPTS = ["riichi_majiang.js", "riichi_core.js", "riichi_pro.js", "riichi_ai.js", "riichi_tiles.js", "riichi_tiles_jutor.js", "riichi_info.js", "riichi_land.js", "../audio_guard.js", "board_game_audio.js", "riichi_music.js", "riichi_audio.js", "riichi_voice.js", "riichi_show.js", "riichi_ui.js"]
LAZY = ["riichi_stage.js", "riichi_demo.js", "riichi_tutorial.js", "riichi_guided.js"]  # 按了才載入
ONLINE = ["riichi_room.js", "riichi_net.js", "riichi_online.js"]  # 線上對戰，按了才載入

SHARED = ["../page_views.js", "../sync.js", "rummikub_tejiu_gate.js", "season.js", "riichi_rank.js", "ceremony.js"]  # 會連網路的：瀏覽次數、隱藏同步、GM 辨識、季度、排行榜資料層、頒獎典禮


class RiichiSoloTests(unittest.TestCase):
    def test_computer_players(self):
        result = subprocess.run(["node", "tests/test_riichi_ai.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=240)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi AI checks passed", result.stdout)

    def test_sound(self):
        """兩首配樂隨立直加速、音效、役滿時間表、瀏覽器自動播放限制。"""
        result = subprocess.run(["node", "tests/test_riichi_audio.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi audio checks passed", result.stdout)

    def test_guide_voice_and_test_mode(self):
        """莊閒點數表、日文播報、台麻玩家教學每課走得完、測試模式每個情境都走到該有的役。"""
        result = subprocess.run(["node", "tests/test_riichi_guide.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi guide checks passed", result.stdout)

    def test_guided_match(self):
        """寫死腳本的一場：牌序固定，每個情境一定發生，點數與說明一致，可跳過、可從任何一段重看。"""
        result = subprocess.run(["node", "tests/test_riichi_guided.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi guided match checks passed", result.stdout)

    def test_sound_sources(self):
        """配樂與音效全部程式合成；只有日文播報載入真人錄音，任何地方都不用裝置的合成語音。"""
        for name in SCRIPTS + LAZY + ["riichi.html"]:
            text = (GAMES / name).read_text(encoding="utf-8")
            self.assertNotRegex(text, r"speechSynthesis|SpeechSynthesisUtterance", name)
            if name in ("riichi_majiang.js", "board_game_audio.js", "riichi_voice.js"):
                continue
            self.assertNotRegex(text, r"\.(mp3|ogg|wav|m4a|aac|opus|mid)\b|new Audio\(|<audio|decodeAudioData|fetch\(", name)

    def test_voice_clips(self):
        """66 句真人錄音、1 段役滿開頭和 3 段笑聲：都是正常的 MP3、格式一致，整包不超過 1.5 MB。"""
        clips = sorted((GAMES / "voice" / "riichi").glob("*.mp3"))
        self.assertEqual(len(clips), 70)
        for clip in clips:
            head = clip.read_bytes()[:3]
            self.assertTrue(head == b"ID3" or (head[0] == 0xFF and head[1] & 0xE0 == 0xE0), clip.name)
            # 統一格式：MPEG-1 Layer III、96 kbps、44.1 kHz、單聲道（只查格式，有沒有降噪看不出來）
            data = clip.read_bytes()
            at = 10 + sum(b << s for b, s in zip(data[6:10], (21, 14, 7, 0))) if head == b"ID3" else 0
            self.assertEqual((data[at], data[at + 1] & 0xFE, data[at + 2] & 0xFC, data[at + 3] >> 6), (0xFF, 0xFA, 0x70, 3), clip.name)
        self.assertLess(sum(c.stat().st_size for c in clips), 1_500_000)

    def test_han_is_written_as_fan(self):
        """計分單位一律寫「番」；「翻」只留給翻開牌。"""
        for path in sorted(GAMES.glob("riichi*")):
            if path.name == "riichi_majiang.js" or path.suffix == ".woff2":
                continue
            for line in path.read_text(encoding="utf-8").splitlines():
                self.assertNotRegex(line, r"[\d}一二兩三四五六七八九十幾少加減滿每]\s*翻(?![開出新一])|翻(數|種|縛|符)", path.name)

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
        texts = [(GAMES / n).read_text(encoding="utf-8") for n in ("riichi_ui.js", "riichi_demo.js", "riichi_tutorial.js", "riichi_guided.js")]
        heads = re.sub(r"\$\{(?:[^{}]|\{[^{}]*\})*\}|<[^>]+>|[\sA-Za-z！，：；🏆]", "", "".join(re.findall(r"<h2>([^`]*?)</h2>", "".join(texts))))
        lessons = "".join(json.loads(subprocess.run(["node", "-e", "console.log(JSON.stringify(require('./games/riichi_tutorial.js').LESSONS.map(l=>l.name)))"], cwd=ROOT, capture_output=True, text=True, check=True, timeout=60).stdout))
        need = set(heads + re.sub(r"[ ！，：；]", "", lessons) + "點數表役種規則八課全部學完這課記住這個東風戰半莊一局" + "鳩特立直麻將吃碰槓榮和自摸流局役滿雙倍二三四五六倍一局" + "".join(lines) + "".join(yakuman) + "".join(winds) + "".join(stages))
        self.assertEqual(sorted(need - set(riichi_font.CHARS)), [])

    def test_test_mode_is_for_gm_only(self):
        """測試模式只看是不是 GM（認法同特鳩模式），不看網址或參數，按了才載入。實際行為由 e2e_riichi_gm.cjs 檢查。"""
        html, ui = ((GAMES / n).read_text(encoding="utf-8") for n in ("riichi.html", "riichi_ui.js"))
        for name in LAZY + ONLINE:
            self.assertNotIn(name, html)
        self.assertIn("GATE = window.RummikubTejiuGate", ui)
        self.assertIn("${NET}${GATE.gm ? LAB : ''}", ui)  # 線上對戰所有人都看得到，測試模式仍然只給 GM
        self.assertIn("if (d === 'online') return online('');", ui)
        self.assertIn("insertAdjacentHTML('beforeend', LAB)", ui)
        self.assertIn("return GATE.gm && lazy('RiichiDemo'", ui)
        self.assertNotIn("location.hostname", ui)
        self.assertNotIn("GATE.allowed", ui)  # 特鳩開放期間不會連帶打開測試模式

    def test_leaderboard(self):
        """分榜、登榜條件、名字、季度路徑、重送不重複、規則檔與程式一致。"""
        result = subprocess.run(["node", "tests/test_riichi_rank.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi leaderboard checks passed", result.stdout)

    def test_only_solo_matches_reach_the_leaderboard(self):
        """登榜只有一個入口：單機正式對局的總成績。測試模式與教學（demo）沒有欄位，也不會呼叫。"""
        ui = (GAMES / "riichi_ui.js").read_text(encoding="utf-8")
        self.assertIn("if (!demo && !net) { write(SAVE, null); offer(); }", ui)
        self.assertIn("""${demo || net ? '' : '<div id="rkBox"></div>'}""", ui)
        self.assertEqual(len(re.findall(r"\boffer\(\)", ui)), 2)  # 定義與上面那一次
        self.assertEqual(ui.count("RANK.submit("), 1)
        for name in SCRIPTS + LAZY:
            if name != "riichi_ui.js":
                self.assertNotIn("JutorRiichiRank", (GAMES / name).read_text(encoding="utf-8"), name)
        home = ui[ui.index("function showHome"):ui.index("const VOLS")]
        self.assertEqual(re.findall(r'data-do="(\w+)"', home[home.index("row stick"):]), ["rules", "snd", "start", "rank"])  # 牌匾之外沒有多一顆同層按鈕
        self.assertIn('class="plaque" data-do="rank"', home)

    def test_online_room_logic(self):
        """線上對戰的房間邏輯：座位、計時、逾時與斷線接管、拿回座位、離開、結算、畫面不外洩，含整場模擬。連線層另有 test_riichi_net_emulator.cjs（要模擬器，不在 CI 跑）。"""
        result = subprocess.run(["node", "tests/test_riichi_room.cjs", "20"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_online_never_touches_the_leaderboard(self):
        """線上對戰不登榜：三個檔案沒有排行榜的路徑與送出函式，只借用名字與不雅字檢查；畫面註明未加密；規則檔只有兩個新節點，而且每條寫入都限定三間房。"""
        for name in ONLINE:
            code = (GAMES / name).read_text(encoding="utf-8")
            self.assertNotRegex(code, r"mj_rank|rk_rank|\.submit\(|\boffer\(|\.boardOf\(", name)
            self.assertNotIn("GATE", code)
        online = (GAMES / "riichi_online.js").read_text(encoding="utf-8")
        self.assertEqual(sorted(set(re.findall(r"\bRANK\.(\w+)", online))), ["badName", "myName"])
        self.assertIn("NOTICE = '好友同樂，手牌資料未加密'", (GAMES / "riichi_room.js").read_text(encoding="utf-8"))
        self.assertGreaterEqual(online.count("${NOTE}"), 3)  # 大廳、房間、牌桌選單
        rules = json.loads((ROOT / "firebase" / "riichi_online.database.rules.json").read_text(encoding="utf-8"))["rules"]
        self.assertEqual(sorted(rules), ["mj_pres", "mj_rooms"])
        self.assertIn("/^r[1-3]$/", rules["mj_rooms"]["$rid"][".write"])
        self.assertIn("/^r[1-3]$/", rules["mj_pres"]["$rid"]["$uid"][".write"])
        self.assertNotIn(".write", rules["mj_rooms"])
        self.assertNotIn(".write", rules["mj_pres"])

    def test_page_files_exist_and_load_in_order(self):
        html = (GAMES / "riichi.html").read_text(encoding="utf-8")
        scripts = re.findall(r'<script src="([^"]+)"', html)
        self.assertEqual([x for x in scripts if x not in SHARED], SCRIPTS)
        self.assertEqual([x for x in scripts if x in SHARED], SHARED)
        self.assertLess(scripts.index("riichi_rank.js"), scripts.index("riichi_ui.js"))
        for name in scripts + LAZY + ONLINE + ["riichi_online.css", "riichi_worker.js", "riichi_thumb.svg", "riichi.css", "fonts/iansui-riichi.woff2"]:
            self.assertTrue((GAMES / name).is_file(), name)
            if name.endswith(".js"):
                subprocess.run(["node", "--check", str(GAMES / name)], check=True, timeout=60)

    def test_home_page_entry(self):
        """首頁遊戲區的正式入口：一張卡片，排在同是牌類的花牌、拉密後面；可以被搜尋引擎收錄。"""
        data = (ROOT / "data.js").read_text(encoding="utf-8")
        cards = re.findall(r"\{[^{}]*?category: \"games\"[^{}]*?\}", data)
        urls = [re.search(r'url: "([^"]+)"', c).group(1) for c in cards]
        self.assertEqual(urls[:3], ["games/hanafuda_koikoi.html", "games/rummikub.html", "games/riichi.html"])
        self.assertEqual(urls.count("games/riichi.html"), 1)
        self.assertIn('thumb: "games/thumbs/riichi.svg"', cards[2])
        self.assertIn('title: "鳩特立直麻將"', cards[2])
        icon = (GAMES / "thumbs" / "riichi.svg").read_text(encoding="utf-8")
        self.assertIn('viewBox="0 0 120 120"', icon)
        self.assertNotIn("noindex", (GAMES / "riichi.html").read_text(encoding="utf-8"))

    def test_landscape_layout_is_isolated_from_portrait(self):
        """橫屏滿版版面只在寬高比 11:10 以上生效：樣式檔用 media 載入、程式都先問 LAND.on()，直屏走原本的路。實際畫面由 e2e_riichi_land.cjs 檢查。"""
        html, ui, land, css, sheet = ((GAMES / n).read_text(encoding="utf-8") for n in ("riichi.html", "riichi_ui.js", "riichi_land.js", "riichi.css", "riichi_land.css"))
        self.assertIn('<link rel="stylesheet" href="riichi_land.css" media="(min-aspect-ratio:11/10)">', html)
        self.assertIn("matchMedia('(min-aspect-ratio:11/10)')", land)
        for button in ("bFull", "bMore"):  # 只有橫屏樣式會讓這兩顆出現
            self.assertRegex(html, rf'<button type="button" id="{button}" hidden')
            self.assertNotIn(button, css)
        self.assertNotRegex(css, r"@media \(min-aspect-ratio:11/10\)\{\s*#app")  # 舊的左右分欄橫放版已由新檔取代
        for line in ui.splitlines():
            if re.search(r"\bLAND\.(center|backs|fit)\b", line):
                self.assertRegex(line, r"LAND\.on\(\)|if \(lastLand\)", line[:120])
        self.assertNotRegex(land, r"RiichiCore|RiichiAI|RiichiAudio|RiichiVoice|localStorage|fetch\(")  # 只管版面
        self.assertEqual(sheet.count("{"), sheet.count("}"))

    def test_every_tile_has_artwork(self):
        code = "const T=require('./games/riichi_tiles_jutor.js'),C=require('./games/riichi_core.js');console.log(JSON.stringify([Object.keys(T),[...new Set(C.fullTiles(C.RULES.aka))],Object.values(T).every(x=>x.startsWith('<svg')&&!/inkscape|sodipodi|<script|https?:\\/\\/(?!www\\.w3\\.org)/.test(x))]))"
        have, need, clean = json.loads(subprocess.run(["node", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True, timeout=60).stdout)
        self.assertEqual(sorted(set(need) - set(have)), ["z5"])  # 白板由樣式畫框
        self.assertTrue(clean)

    def test_jutor_tiles(self):
        """一筒是鳩特標誌、一索是鳩鳥，而且是綠色；原牌面檔裡沒有這兩張。"""
        code = "const J=require('./games/riichi_tiles_jutor.js'),T=(delete require.cache[require.resolve('./games/riichi_tiles_jutor.js')],require('fs').readFileSync('./games/riichi_tiles.js','utf8'));console.log(JSON.stringify([J.p1,J.s1,/\\b[ps]1\\s*:/.test(T)]))"
        p1, s1, old = json.loads(subprocess.run(["node", "-e", code], cwd=ROOT, capture_output=True, text=True, check=True, timeout=60).stdout)
        for svg in (p1, s1):
            self.assertIn("#004900", svg)
        self.assertFalse(old)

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
