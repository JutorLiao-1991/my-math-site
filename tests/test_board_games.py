import json
import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAMES = {"reversi": "鳩特黑白棋", "watermelon": "鳩特西瓜棋", "ludo": "鳩特十字戲"}


class BoardGamesTests(unittest.TestCase):
    def run_engine(self, name):
        result = subprocess.run(
            ["node", "tests/test_board_games.cjs", name], cwd=ROOT,
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(f"{name} engine checks passed", result.stdout)

    def test_reversi_rules_and_ai(self):
        self.run_engine("reversi")

    def test_watermelon_rules_and_ai(self):
        self.run_engine("watermelon")

    def test_ludo_rules_and_ai(self):
        self.run_engine("ludo")

    def test_ludo_bot_strength(self):
        result = subprocess.run(["node", "tests/test_ludo_bots.cjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def test_shared_emoji_component(self):
        self.run_engine("emoji")
        for name in GAMES:
            page = (ROOT / f"games/{name}.html").read_text(encoding="utf-8")
            self.assertIn('src="emoji_reactions.js"', page)
            self.assertLess(page.index("emoji_reactions.js"), page.index("board_shell.js"))
        component = (ROOT / "games/emoji_reactions.js").read_text(encoding="utf-8")
        self.assertNotIn("innerHTML", component)  # 外部傳來的內容不得當成 HTML
        self.assertIn(".je-layer{position:fixed;inset:0;z-index:35;pointer-events:none", component)

    def test_audio_module(self):
        result = subprocess.run(
            ["node", "tests/test_board_game_audio.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("board game audio checks passed", result.stdout)

    def run_script(self, name, expected):
        result = subprocess.run(
            ["node", f"tests/{name}"], cwd=ROOT, capture_output=True, text=True, timeout=60,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn(expected, result.stdout)

    def test_music_module(self):
        self.run_script("test_board_game_music.cjs", "board game music checks passed")

    def test_tutorial_scripts(self):
        self.run_script("test_board_tutorials.cjs", "board tutorial checks passed")

    def test_online_state_machine(self):
        self.run_script("test_board_online.cjs", "board online checks passed")

    def test_own_menu_and_music(self):
        """主選單與配樂各款自己一套，不再借用象棋的；四個入口都在。"""
        shared = "".join((ROOT / "games" / n).read_text(encoding="utf-8") for n in ("board_shell.js", "board_duel.js", "ludo.js"))
        for act in ("netopen", "tutmenu", "setup", "pvp", "solo", "party"):
            self.assertIn(f"['{act}', '", shared)
        theme = (ROOT / "games/board_game_theme.css").read_text(encoding="utf-8")
        for name in GAMES:
            page = (ROOT / f"games/{name}.html").read_text(encoding="utf-8")
            self.assertNotIn("xiangqi", page.lower())
            self.assertIn('src="board_game_music.js"', page)
            self.assertIn(f".{name} .menu h2", theme)
            self.assertIn(f".{name} .menu-items", theme)
        self.assertNotRegex(shared + theme, r"[Xx]iangqi|象棋")

    def test_wording_uses_send_flying(self):
        """把對方棋子敲走一律寫「擊飛」。"""
        names = [p for p in (ROOT / "games").glob("board_*.*")] + [ROOT / f"games/{n}{s}" for n in GAMES for s in (".js", ".html", "_engine.js")]
        for path in names:
            self.assertNotIn("吃", path.read_text(encoding="utf-8"), path.name)
        for name in ("ludo", "watermelon"):
            self.assertIn("擊飛", (ROOT / f"games/{name}.js").read_text(encoding="utf-8"))

    def test_online_wiring(self):
        """連線只走 board_net.js 這一支，沿用同一個資料庫，不需要雲端函式；規則檔涵蓋用到的路徑。"""
        net = (ROOT / "games/board_net.js").read_text(encoding="utf-8")
        self.assertEqual(set(re.findall(r"https://[\w.-]+", net)), {"https://www.gstatic.com", "https://element-uno-default-rtdb.firebaseio.com"})
        self.assertNotRegex(net, r"getFunctions|httpsCallable|firebase-functions")
        rules = json.loads((ROOT / "firebase/board_games.database.rules.json").read_text(encoding="utf-8"))["rules"]
        self.assertEqual(set(rules), {"bg_rooms", "bg_pres", "bg_rank"})
        for name in GAMES:
            page = (ROOT / f"games/{name}.html").read_text(encoding="utf-8")
            order = [page.index(f'src="{n}.js"') for n in ("board_shell", "board_tutorials", "board_online_core", "board_net", "board_online")]
            self.assertEqual(order, sorted(order))

    def test_ludo_renamed_everywhere(self):
        """十字戲已改名：站上任何檔案都不再出現舊名（規則依據的維基百科網址是編碼過的，不算）。"""
        old = "英國" + "十字戲"
        for folder, pattern in ((ROOT, "*.*"), (ROOT / "games", "**/*.*")):
            for path in folder.glob(pattern):
                if path.is_file() and path.suffix in {".js", ".html", ".css", ".svg", ".json"}:
                    self.assertNotIn(old, path.read_text(encoding="utf-8"), path.name)
        board = (ROOT / "games/leaderboard_config.js").read_text(encoding="utf-8")
        self.assertRegex(board, r"ld: \{\s+name: '鳩特十字戲'")  # 代號不變，排行榜資料才接得上

    def test_ludo_rush_option(self):
        """即刻出發：三種模式的開局設定都有開關與說明，預設開啟；畫面不自己判斷觸發，一律問規則引擎。"""
        page, online = ((ROOT / f"games/{n}.js").read_text(encoding="utf-8") for n in ("ludo", "board_online"))
        for js in (page, online):
            self.assertIn("沒有棋子可動時，該回合必擲出 6；出發後換下一位，不再擲骰", js)
        self.assertIn("humans: 1, rush: 1 }", page)
        self.assertIn("S.choice('rush', [[1, tr('開')], [0, tr('關')]]", page)
        self.assertIn("pick('rush', ON)", online)
        self.assertEqual(page.count("E.cast("), 2)
        self.assertIn("<b>出發後停在起點，這回合就結束</b>，換下一位，不再擲骰", page)
        self.assertNotIn("照樣再得一回合", page)
        self.assertIn("出發後就換人、不再擲骰", (ROOT / "games/board_tutorials.js").read_text(encoding="utf-8"))

    def test_theme_and_audio_wiring(self):
        """三款共用同一份主題與音效檔；不載入別款遊戲的樣式，也不帶外部音檔。"""
        for name in GAMES:
            with self.subTest(name):
                page = (ROOT / f"games/{name}.html").read_text(encoding="utf-8")
                self.assertEqual(re.findall(r'<link rel="stylesheet" href="([^":]+)"', page), ["board_game_theme.css"] + (["tejiu_cards.css", "ludo_tejiu.css", "ludo_lang.css"] if name == "ludo" else []))  # 十字戲另有節慶「特鳩模式」的兩份樣式，以及介面語言的一份
                self.assertIn(f'<body class="{name}', page)
                self.assertLess(page.index("board_game_audio.js"), page.index("board_shell.js"))
                script = (ROOT / f"games/{name}.js").read_text(encoding="utf-8")
                self.assertRegex(script, rf"sound: '{name}'")
                self.assertNotRegex(page + script, r"\.(?:mp3|wav|ogg|m4a)\b")
        theme = (ROOT / "games/board_game_theme.css").read_text(encoding="utf-8")
        self.assertIn("@media(prefers-reduced-motion:reduce)", theme)
        self.assertNotRegex(theme, r"url\(['\"]?https?:")
        shell = (ROOT / "games/board_shell.js").read_text(encoding="utf-8")
        self.assertIn("SND.mute(OPT.muted)", shell)  # 靜音偏好在載入時就套用

    def test_home_links_and_assets(self):
        data = (ROOT / "data.js").read_text(encoding="utf-8")
        for name, title in GAMES.items():
            with self.subTest(name):
                page = (ROOT / f"games/{name}.html").read_text(encoding="utf-8")
                self.assertIn(f'title: "{title}"', data)
                self.assertIn(f'url: "games/{name}.html"', data)
                self.assertIn(f'thumb: "games/thumbs/{name}.svg"', data)
                self.assertTrue((ROOT / f"games/thumbs/{name}.svg").is_file())
                self.assertIn(f"<title>{title}</title>", page)
                self.assertIn('href="../index.html"', page)
                for ref in re.findall(r'(?:src|href)="([^"#:]+\.(?:js|css|png))"', page):
                    self.assertTrue((ROOT / "games" / ref).resolve().is_file(), ref)
                for used in re.findall(r'href="#([\w-]+)"', page):
                    self.assertIn(f'id="{used}"', page)
                for need in ('data-act="rules"', 'data-act="restart"', 'data-act="guides"', 'aria-modal="true"'):
                    self.assertIn(need, page)

    def test_no_new_backend_or_tracking(self):
        names = ["emoji_reactions.js", "board_game_audio.js", "board_game_music.js", "board_shell.js", "board_duel.js", "board_tutorials.js", "board_online_core.js", "board_online.js"] + [f"{n}{s}.js" for n in GAMES for s in ("", "_engine")]
        for name in names:
            js = (ROOT / "games" / name).read_text(encoding="utf-8")
            for bad in ("fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "firebase"):
                self.assertNotIn(bad, js, name)


if __name__ == "__main__":
    unittest.main()
