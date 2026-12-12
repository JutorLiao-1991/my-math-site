import json
import os
import re
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HTML = (ROOT / "games" / "stock.html").read_text(encoding="utf-8")


def run_node(body):
    out = subprocess.run(["node", "-"], input=body, capture_output=True, text=True, cwd=ROOT, timeout=60)
    if out.returncode:
        raise AssertionError(out.stderr)
    return json.loads(out.stdout)


def core(expr):
    return run_node("const SC = require('./games/stock_core.js');\nconsole.log(JSON.stringify(%s));" % expr)


def utc(s):
    """台灣時間字串 → UTC 毫秒"""
    return run_node("console.log(JSON.stringify(Date.parse(%s)))" % json.dumps(s + "+08:00"))


class StockRulesTest(unittest.TestCase):
    def test_fee_and_tax(self):
        r = core("""[SC.buy(90, 1000), SC.buy(50, 1), SC.buy(10, 1000), SC.sell(55, 1000, '2330', '2026-12-10'),
            SC.sell(92, 500, '0050', '2026-12-10'), SC.sell(31, 1000, '00679B', '2026-12-10'), SC.sell(10.95, 3, '0050', '2026-12-10')]""")
        self.assertEqual((r[0]["amount"], r[0]["fee"], r[0]["total"]), (90000, 128, 90128))
        self.assertEqual((r[1]["fee"], r[1]["total"]), (1, 51))           # 零股最低 1 元
        self.assertEqual(r[2]["fee"], 20)                                 # 整股最低 20 元
        self.assertEqual((r[3]["fee"], r[3]["tax"], r[3]["total"]), (78, 165, 54757))
        self.assertEqual((r[4]["fee"], r[4]["tax"], r[4]["total"]), (65, 46, 45889))  # ETF 0.1%
        self.assertEqual(r[5]["tax"], 0)                                  # 債券 ETF 停徵
        self.assertEqual(r[6]["amount"], 33)                              # 10.95 × 3 = 32.85 → 33

    def test_fill_timing_and_settlement_day(self):
        t = [utc("2026-12-10T08:59:00"), utc("2026-12-10T09:00:00"), utc("2026-12-10T13:29:00"), utc("2026-12-10T13:30:00"), utc("2026-12-09T20:00:00")]
        r = core("[%s.map(x => SC.whenFill(x, '2026-12-10')), SC.settleDay('2026-12-10', []), SC.settleDay('2026-12-08', ['2026-12-09', '2026-12-11', '2026-12-14'])]" % json.dumps(t))
        self.assertEqual(r[0], ["o", "c", "c", None, "o"])
        self.assertEqual(r[1], "2026-12-14")          # 週四成交 → 下週一交割
        self.assertEqual(r[2], "2026-12-11")          # 用已知交易日（跳過休市的 12/10）

    def test_settle_buys_sells_and_rejects(self):
        r = core("""(() => {
          let a = { cash: 100000, hold: {}, ord: {
            a: { c: '2330', s: 'b', q: 10, t: %d, st: 'p' },
            b: { c: '2330', s: 's', q: 20, t: %d, st: 'p' },
            c: { c: '2330', s: 'b', q: 1000, t: %d, st: 'p' },
            d: { c: '2330', s: 'b', q: 1, t: %d, st: 'x' } } };
          a = SC.settle(a, '2026-12-10', { '2330': [2140, 2150] }).acct;
          return a;
        })()""" % (utc("2026-12-10T08:00:00"), utc("2026-12-10T10:00:00"), utc("2026-12-10T11:00:00"), utc("2026-12-10T08:00:00")))
        self.assertEqual(r["ord"]["a"]["st"], "f")
        self.assertEqual((r["ord"]["a"]["k"], r["ord"]["a"]["p"], r["ord"]["a"]["tot"]), ("o", 2140, 21430))
        self.assertEqual(r["ord"]["b"]["st"], "r")     # 庫存不夠
        self.assertEqual(r["ord"]["c"]["st"], "r")     # 錢不夠
        self.assertEqual(r["ord"]["d"]["st"], "x")     # 取消的不動
        self.assertEqual(r["cash"], 100000 - 21430)
        self.assertEqual(r["hold"]["2330"], {"q": 10, "cost": 21430})

    def test_indicators_and_codes(self):
        r = core("""[SC.sma([1,2,3,4,5], 3), SC.kd([10,11,12],[8,9,10],[9,10,12]).K.map(x => Math.round(x)),
            SC.makeCode(() => 0.5), SC.normCode(' jt-abcd 2345 '), SC.normCode('JT-ABCD-0000'), SC.nickOk('鳩特小股神'), SC.nickOk('a.b'), SC.nickOk('')]""")
        self.assertEqual(r[0], [None, None, 2, 3, 4])
        self.assertEqual(r[1], [50, 56, 70])  # RSV 50 → 66.7 → 100
        self.assertRegex(r[2], r"^JT-[A-Z2-9]{4}-[A-Z2-9]{4}$")
        self.assertEqual(r[3], "JT-ABCD-2345")
        self.assertEqual(r[4], "")                       # 0 不在字母表裡
        self.assertEqual(r[5:], [True, False, False])


class StockDataScriptTest(unittest.TestCase):
    def test_fetch_publish_and_settle_offline(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "data"
            db = Path(tmp) / "db.json"
            ms = lambda s: utc(s)
            db.write_text(json.dumps({"meta": {"settled": "2026-12-07"}, "u": {"uid1": {"n": "小明", "pw": "x" * 64, "cash": 1000000, "t0": ms("2026-12-07T20:00:00"), "ord": {
                "o1": {"c": "0050", "s": "b", "q": 1000, "t": ms("2026-12-08T08:30:00"), "st": "p"},
                "o2": {"c": "2330", "s": "b", "q": 10, "t": ms("2026-12-08T11:00:00"), "st": "p"},
                "o3": {"c": "0050", "s": "s", "q": 500, "t": ms("2026-12-08T15:00:00"), "st": "p"},
                "o4": {"c": "2330", "s": "b", "q": 1, "t": ms("2026-12-10T14:00:00"), "st": "p"},
                "o5": {"c": "2330", "s": "b", "q": 1, "t": ms("2026-12-08T10:00:00"), "st": "x"},
                "o6": {"c": "00679B", "s": "b", "q": 1000, "t": ms("2026-12-09T10:00:00"), "st": "p"},
                "o7": {"c": "00679B", "s": "s", "q": 1000, "t": ms("2026-12-10T08:00:00"), "st": "p"},
                "o8": {"c": "2330", "s": "s", "q": 100, "t": ms("2026-12-09T09:30:00"), "st": "p"}}},
                "uid2": {"n": "被隱藏", "pw": "y" * 64, "cash": 1000000, "t0": ms("2026-12-07T20:00:00"), "hide": True}}}), encoding="utf-8")
            env = dict(os.environ, FAKE_NOW=str(ms("2026-12-10T15:00:00")), MOCK_DB=str(db), STOCK_THROTTLE_MS="0", FIREBASE_DB_SECRET="test", FIREBASE_SA="")
            p = subprocess.run(["node", "-r", "./tests/stock_mock.cjs", "tools/stock_data.cjs", "--out", str(out)], cwd=ROOT, env=env, capture_output=True, text=True, timeout=60)
            self.assertEqual(p.returncode, 0, p.stdout + p.stderr)

            meta = json.loads((out / "meta.json").read_text(encoding="utf-8"))
            self.assertEqual(meta["dates"], ["2026-12-08", "2026-12-09", "2026-12-10"])
            self.assertEqual(meta["last"], "2026-12-10")
            self.assertIn("2026-12-07", meta["noTrade"])
            quotes = json.loads((out / "quotes.json").read_text(encoding="utf-8"))["s"]
            self.assertEqual(quotes["0050"][4:6], [95, 93])
            self.assertNotIn("020038", quotes)               # ETN 不能交易
            self.assertEqual(quotes["2330"][8], "半導體業")
            s = json.loads((out / "s" / "2330.json").read_text(encoding="utf-8"))
            self.assertEqual(s["d"], meta["dates"])
            self.assertEqual((s["fi"][0], s["it"][0], s["dl"][0]), (1500, -2, 30))
            self.assertEqual(s["f"]["pe"], 21.58)
            self.assertEqual(s["i"]["ind"], "半導體業")
            self.assertTrue((out / "days" / "2026-12-09.json").exists())
            idx = json.loads((out / "index.json").read_text(encoding="utf-8"))
            self.assertEqual(idx["c"], [38000, 38100, 38500])

            store = json.loads(db.read_text(encoding="utf-8"))
            u = store["u"]["uid1"]
            st = {k: v["st"] for k, v in u["ord"].items()}
            self.assertEqual(st, {"o1": "f", "o2": "f", "o3": "f", "o4": "p", "o5": "x", "o6": "f", "o7": "f", "o8": "r"})
            self.assertEqual((u["ord"]["o1"]["k"], u["ord"]["o1"]["p"]), ("o", 90))
            self.assertEqual((u["ord"]["o2"]["k"], u["ord"]["o2"]["p"]), ("c", 2110))
            self.assertEqual((u["ord"]["o3"]["d"], u["ord"]["o3"]["p"], u["ord"]["o3"]["pl"]), ("2026-12-09", 92, 825))
            self.assertEqual((u["ord"]["o7"]["tax"], u["ord"]["o7"]["pl"]), (0, -88))
            self.assertEqual(u["cash"], 934543)
            self.assertEqual(u["hold"], {"0050": {"q": 500, "cost": 45064}, "2330": {"q": 10, "cost": 21130}})
            self.assertEqual(u["hist"]["2026-12-08"], 1000842)
            self.assertEqual(u["sum"]["v"], 1003543)
            self.assertEqual(store["meta"]["settled"], "2026-12-10")
            self.assertEqual([x["n"] for x in store["board"]["list"]], ["小明"])   # 隱藏的帳號照樣結算但不上榜
            self.assertEqual(store["u"]["uid2"]["sum"]["v"], 1000000)
            self.assertAlmostEqual(store["board"]["list"][0]["b"], 38500 / 38000 - 1)

    def test_late_institutional_data_is_filled_in_on_a_later_run(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = dict(os.environ, FAKE_NOW=str(utc("2026-12-10T15:00:00")), STOCK_THROTTLE_MS="0", FIREBASE_DB_SECRET="", FIREBASE_SA="")
            run = lambda env: subprocess.run(["node", "-r", "./tests/stock_mock.cjs", "tools/stock_data.cjs", "--out", tmp], cwd=ROOT, env=env, capture_output=True, text=True, timeout=60)
            self.assertEqual(run(dict(base, MOCK_NO_T86="20261210")).returncode, 0)
            s = json.loads((Path(tmp) / "s" / "2330.json").read_text(encoding="utf-8"))
            self.assertIsNone(s["fi"][-1])                       # 15:00 還沒公布
            p = run(base)                                        # 之後的排程再跑一次
            self.assertIn("補上三大法人", p.stdout)
            s = json.loads((Path(tmp) / "s" / "2330.json").read_text(encoding="utf-8"))
            self.assertEqual(s["fi"][-1], 1500)

    def test_without_firebase_key_only_publishes_data(self):
        with tempfile.TemporaryDirectory() as tmp:
            env = dict(os.environ, FAKE_NOW=str(utc("2026-12-10T15:00:00")), STOCK_THROTTLE_MS="0", FIREBASE_DB_SECRET="", FIREBASE_SA="")
            p = subprocess.run(["node", "-r", "./tests/stock_mock.cjs", "tools/stock_data.cjs", "--out", tmp], cwd=ROOT, env=env, capture_output=True, text=True, timeout=60)
            self.assertEqual(p.returncode, 0, p.stderr)
            self.assertIn("沒有 Firebase 金鑰", p.stdout)
            self.assertTrue((Path(tmp) / "quotes.json").exists())


class StockAdminTest(unittest.TestCase):
    def run_admin(self, db, **env):
        e = dict(os.environ, MOCK_DB=str(db), FIREBASE_DB_SECRET="test", FIREBASE_SA="", STOCK_NAME="", STOCK_NEW="")
        e.update({k: v for k, v in env.items()})
        return subprocess.run(["node", "-r", "./tests/stock_mock.cjs", "tools/stock_admin.cjs"], cwd=ROOT, env=e, capture_output=True, text=True, timeout=60)

    def test_hide_rename_and_list(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "db.json"
            row = lambda n, r: {"n": n, "r": r, "b": 0, "v": 1000000, "t0": 1, "d": "2026-12-10", "nf": 0}
            db.write_text(json.dumps({
                "names": {"阿明": "u1", "壞名字gay": "u2"},
                "u": {"u1": {"n": "阿明", "t0": 1, "sum": {"v": 1000000, "r": 0, "b": 0, "nf": 0}},
                      "u2": {"n": "壞名字gay", "t0": 2, "sum": {"v": 1001000, "r": 0.001, "b": 0, "nf": 1}}},
                "board": {"d": "2026-12-10", "list": [row("壞名字gay", 0.001), row("阿明", 0)]}}), encoding="utf-8")
            load = lambda: json.loads(db.read_text(encoding="utf-8"))

            p = self.run_admin(db, STOCK_ACTION="列出全部帳號")
            self.assertIn("壞名字gay", p.stdout)
            self.assertIn("【暱稱有不適合字眼】", p.stdout)

            self.assertEqual(self.run_admin(db, STOCK_ACTION="隱藏", STOCK_NAME="壞名字gay").returncode, 0)
            st = load()
            self.assertTrue(st["u"]["u2"]["hide"])
            self.assertEqual([x["n"] for x in st["board"]["list"]], ["阿明"])

            self.assertEqual(self.run_admin(db, STOCK_ACTION="取消隱藏", STOCK_NAME="壞名字gay").returncode, 0)
            self.assertEqual([x["n"] for x in load()["board"]["list"]], ["壞名字gay", "阿明"])

            bad = self.run_admin(db, STOCK_ACTION="改名", STOCK_NAME="壞名字gay", STOCK_NEW="智障王")
            self.assertNotEqual(bad.returncode, 0)                     # 新名字也要過濾
            taken = self.run_admin(db, STOCK_ACTION="改名", STOCK_NAME="壞名字gay", STOCK_NEW="阿明")
            self.assertNotEqual(taken.returncode, 0)

            self.assertEqual(self.run_admin(db, STOCK_ACTION="改名", STOCK_NAME="壞名字gay", STOCK_NEW="小股神").returncode, 0)
            st = load()
            self.assertEqual(st["names"], {"阿明": "u1", "小股神": "u2"})
            self.assertEqual(st["u"]["u2"]["n"], "小股神")
            self.assertIn("小股神", [x["n"] for x in st["board"]["list"]])

            missing = self.run_admin(db, STOCK_ACTION="隱藏", STOCK_NAME="不存在")
            self.assertIn("找不到暱稱", missing.stderr)

    def test_nickname_filter(self):
        r = core("[SC.badWord('徐翊宸GAY'), SC.badWord('超級 智 障'), SC.badWord('豬皮濃湯'), SC.badWord('巴菲特重生歸來')]")
        self.assertEqual(r, ["gay", "智障", "", ""])
        self.assertIn("SC.badWord(nick)", HTML)

    def test_watchlist_is_local_only(self):
        self.assertIn("const WATCH = 'stk_watch'", HTML)
        self.assertIn('id="watchBox"', HTML)
        self.assertIn('data-act="watch"', HTML)
        block = HTML[HTML.index("/* ================= 追蹤清單"):HTML.index("function renderWatch()")]
        self.assertNotIn("fb(", block)                                # 追蹤清單不寫雲端
        self.assertNotRegex(HTML, r'<a class="item"[^>]*>(?:(?!</a>).)*<button', "按鈕不能包在連結裡")

    def test_admin_panel_on_page(self):
        self.assertIn("const ADMIN_NICK = '鳩特本人'", HTML)
        self.assertIn("if (parts[0] === 'admin') return viewAdmin();", HTML)
        self.assertIn("'jutor-stock-admin|' + code", HTML)
        self.assertNotRegex(HTML, r"[0-9a-f]{64}")                   # 管理驗證碼只放在 Firebase 規則，不能出現在公開網頁
        self.assertNotIn("JT-4N5F", HTML)
        for act in ("selfrn", "ahide", "aunhide", "arename", "aask"):
            self.assertIn(f'data-act="{act}"', HTML)

    def test_admin_workflow_passes_inputs_through_env(self):
        wf = (ROOT / ".github" / "workflows" / "stock-admin.yml").read_text(encoding="utf-8")
        self.assertIn("workflow_dispatch", wf)
        self.assertIn("STOCK_NAME: ${{ inputs.name }}", wf)
        run_line = [l for l in wf.splitlines() if l.strip().startswith("run:")][0]
        self.assertNotIn("${{", run_line)                          # 不把輸入直接塞進指令，避免注入


class StockPageTest(unittest.TestCase):
    def test_listed_with_thumbnail_and_scripts(self):
        data = (ROOT / "data.js").read_text(encoding="utf-8")
        card = re.search(r'\{[^{}]*url: "games/stock.html"[^{}]*\}', data).group(0)
        self.assertIn('category: "games"', card)
        self.assertIn('thumb: "games/thumbs/stock.svg"', card)
        self.assertTrue((ROOT / "games" / "thumbs" / "stock.svg").read_text(encoding="utf-8").lstrip().startswith("<svg"))
        for src in ["stock_core.js", "stock_learn.js", "../page_views.js"]:
            self.assertIn(f'src="{src}"', HTML)

    def test_new_accounts_are_told_how_trading_differs_from_reality(self):
        self.assertIn("function showRules(first)", HTML)
        self.assertIn("stk_rules_seen", HTML)
        for text in ["真實股市", "鳩特模擬股市", "開盤價", "收盤價", "T+2", "股利"]:
            self.assertIn(text, HTML[HTML.index("function showRules"):HTML.index("function showCode")])
        self.assertIn("data-act=\"rules\"", HTML)          # 帳戶頁隨時能再看
        self.assertIn("if (a === 'codeok') return afterCode();", HTML)

    def test_every_term_has_a_glossary_entry(self):
        r = run_node("const L = require('./games/stock_learn.js'); console.log(JSON.stringify({ g: Object.keys(L.GLOSSARY), b: L.LESSONS.map(l => l.steps.map(s => s.b).join(' ')).join(' '), q: L.LESSONS.flatMap(l => l.steps.filter(s => s.q).map(s => [s.q.opts.length, s.q.ans])) }))")
        used = set(re.findall(r"\[\[([^\]]+)\]\]", r["b"])) | set(re.findall(r"term\('([^']+)'", HTML))
        self.assertTrue(used)
        self.assertEqual(sorted(used - set(r["g"])), [])
        for n, ans in r["q"]:
            self.assertTrue(0 <= ans < n)

    def test_workflow_runs_after_close_and_publishes_data_branch(self):
        wf = (ROOT / ".github" / "workflows" / "stock-data.yml").read_text(encoding="utf-8")
        self.assertIn("tools/stock_data.cjs", wf)
        self.assertIn("stock-data", wf)
        self.assertIn("workflow_dispatch", wf)
        self.assertIn("contents: write", wf)
        self.assertIn("raw.githubusercontent.com/JutorLiao-1991/my-math-site/stock-data/", HTML)


if __name__ == "__main__":
    unittest.main()
