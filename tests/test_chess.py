import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]


class ChessTests(unittest.TestCase):
    def test_rules_notation_draws_and_ai(self):
        result = subprocess.run(
            ["node", "tests/test_chess.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=120,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("8 Chess checks passed", result.stdout)

    def test_game_assets_and_home_link(self):
        page = (ROOT / "games/chess.html").read_text()
        data = (ROOT / "data.js").read_text()
        self.assertIn('url: "games/chess.html"', data)
        self.assertIn('thumb: "games/thumbs/chess.svg"', data)
        self.assertTrue((ROOT / "games/thumbs/chess.svg").is_file())
        for name in ["chess.js", "chess.css", "chess_engine.js", "chess_pieces.js", "chess_audio.js"]:
            self.assertIn(name, page)
            self.assertTrue((ROOT / "games" / name).is_file())
        self.assertIn('href="../index.html"', page)
        self.assertIn('aria-modal="true"', page)
        script = (ROOT / "games/chess.js").read_text()
        self.assertIn("下棋學英文", script)
        for word in ["Pawn", "Checkmate", "Stalemate", "En passant", "Castling"]:
            self.assertIn(f"['{word}',", script)
        self.assertTrue((ROOT / "games/chess_pieces_LICENSE.txt").is_file())
        organ = ROOT / "games/audio/chess/organ"
        for note in ["D2", "A2", "Gb4", "Db5", "B5", "D6"]:
            self.assertTrue((organ / f"{note}.mp3").is_file(), note)


if __name__ == "__main__":
    unittest.main()
