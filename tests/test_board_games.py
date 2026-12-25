import pathlib
import re
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAMES = {"reversi": "鳩特黑白棋", "watermelon": "鳩特西瓜棋", "ludo": "鳩特英國十字戲"}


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

    def test_theme_and_audio_wiring(self):
        """三款共用同一份主題與音效檔；不載入別款遊戲的樣式，也不帶外部音檔。"""
        for name in GAMES:
            with self.subTest(name):
                page = (ROOT / f"games/{name}.html").read_text(encoding="utf-8")
                self.assertEqual(re.findall(r'<link rel="stylesheet" href="([^":]+)"', page), ["board_game_theme.css"])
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
        names = ["emoji_reactions.js", "board_game_audio.js", "board_shell.js", "board_duel.js"] + [f"{n}{s}.js" for n in GAMES for s in ("", "_engine")]
        for name in names:
            js = (ROOT / "games" / name).read_text(encoding="utf-8")
            for bad in ("fetch(", "XMLHttpRequest", "sendBeacon", "WebSocket", "firebase"):
                self.assertNotIn(bad, js, name)


if __name__ == "__main__":
    unittest.main()
