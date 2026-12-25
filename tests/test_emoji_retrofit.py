"""既有遊戲接上共用 emoji 元件的接線檢查。實際操作（送出、冷卻、消失、同步）由 e2e_emoji_retrofit.cjs 與 e2e_rummikub_emoji.cjs 在真瀏覽器驗證。"""
import json
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
GAMES = ROOT / "games"
# 頁面 → 建立元件的那支程式（None＝寫在頁面裡）
WIRED = {"gomoku": None, "shogi": None, "xiangqi": "xiangqi.js", "chess": "chess.js", "rummikub": "rummikub_ui.js"}


def read(name):
    return (GAMES / name).read_text(encoding="utf-8")


class EmojiRetrofitTests(unittest.TestCase):
    def test_pages_load_component_before_game_script(self):
        for page, script in WIRED.items():
            with self.subTest(page):
                html = read(page + ".html")
                self.assertEqual(html.count('src="emoji_reactions.js"'), 1)
                use = html.index(f'src="{script}"') if script else html.index("JutorEmoji.create(")
                self.assertLess(html.index('src="emoji_reactions.js"'), use)
                code = read(script) if script else html
                self.assertEqual(code.count("JutorEmoji.create("), 1)
                self.assertIn("muted:", code[code.index("JutorEmoji.create("):][:80])   # 跟隨遊戲音效開關

    def test_solo_games_have_no_emoji(self):
        for page in ("sudoku", "minesweeper", "stock", "hanafuda_koikoi", "shogi_zukou", "chess_classics", "xiangqi_classics"):
            self.assertNotIn("emoji_reactions.js", read(page + ".html"), page)

    def test_fixed_emoji_list(self):
        out = subprocess.run(["node", "-p", "JSON.stringify(require('./games/emoji_reactions.js').EMOJIS)"], cwd=ROOT, capture_output=True, text=True, timeout=30)
        self.assertEqual(json.loads(out.stdout), ["👍", "😂", "😢", "🤔", "😴", "🔥", "❤️", "🙏", "🦔", "❓", "❗️", "😡", "😊", "🤷"])

    def test_nameplates_are_kept_between_renders(self):
        """名牌元素若被 innerHTML 重建，按鈕與泡泡會被清掉。"""
        gomoku = read("gomoku.html")
        for bad in ("$('opp').innerHTML", "$('me').innerHTML"):
            self.assertNotIn(bad, gomoku)
        ui = read("rummikub_ui.js")
        self.assertNotIn("$('#opps').innerHTML = bots", ui)
        self.assertIn("drawOpps(bots.map(", ui)

    def test_rummikub_online_sync_stays_in_presence_record(self):
        net, online = read("rummikub_net.js"), read("rummikub_online.js")
        self.assertIn("set(ref(db, `rk_pres/${rid}/${uid}/em`)", net)     # 覆寫同一欄位
        self.assertNotIn("innerHTML", online[online.index("function reactions()"):][:600])


if __name__ == "__main__":
    unittest.main()
