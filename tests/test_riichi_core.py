import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]

BROWSER = """
const vm = require('node:vm'), fs = require('node:fs');
const ctx = vm.createContext({}); ctx.self = ctx;
for (const f of ['games/riichi_majiang.js', 'games/riichi_core.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), ctx, { filename: f });
const s = ctx.RiichiCore.newGame({ seed: 1 });
if (ctx.RiichiCore.viewOf(s, 0).left !== 69) throw new Error('left');
console.log('browser globals ok');
"""


class RiichiCoreTests(unittest.TestCase):
    def test_rules_scoring_and_flow(self):
        result = subprocess.run(
            ["node", "tests/test_riichi_core.cjs"], cwd=ROOT,
            capture_output=True, text=True, timeout=240,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("Riichi core checks passed", result.stdout)

    def test_loads_as_plain_browser_scripts(self):
        result = subprocess.run(["node", "-e", BROWSER], cwd=ROOT, capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("browser globals ok", result.stdout)

    def test_open_source_notice_is_kept(self):
        notice = (ROOT / "games/riichi_LICENSE.txt").read_text(encoding="utf-8")
        self.assertIn("Copyright (c) 2021 Satoshi Kobayashi", notice)
        self.assertIn("Permission is hereby granted, free of charge", notice)
        self.assertIn("MIT", (ROOT / "games/riichi_majiang.js").read_text(encoding="utf-8")[:600])


if __name__ == "__main__":
    unittest.main()
