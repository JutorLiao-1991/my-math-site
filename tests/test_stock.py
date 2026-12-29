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


class TwoStageSettleTest(unittest.TestCase):
    """開盤結算（盤中報價的今天開盤價）＋收盤結算（正式日行情），兩階段都只能成交一次。"""
    MIS = {"20261211": {"t00": 38550, "0050": 96, "2330": 2160},          # 00679B 這天開盤後一直沒成交
           "20261215": {"t00": 38650, "0050": 97, "2330": 2175, "00679B": 31}}

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        t = Path(self.tmp.name)
        self.out, self.db, self.mislog = t / "data", t / "db.json", t / "mis.json"
        ms = utc
        self.db.write_text(json.dumps({"meta": {"settled": "2026-12-07"}, "u": {
            "u1": {"n": "小明", "pw": "x" * 64, "cash": 1000000, "t0": ms("2026-12-07T20:00:00"),
                   "hold": {"0050": {"q": 1000, "cost": 90128}},
                   "ord": {
                       "p1": {"c": "2330", "s": "b", "q": 10, "t": ms("2026-12-10T14:00:00"), "st": "p"},   # 前一天收盤後 → 12/11 開盤價
                       "p2": {"c": "0050", "s": "b", "q": 1000, "t": ms("2026-12-11T08:30:00"), "st": "p"}, # 當天開盤前 → 12/11 開盤價
                       "p3": {"c": "2330", "s": "b", "q": 5, "t": ms("2026-12-11T10:00:00"), "st": "p"},    # 盤中 → 12/11 收盤價
                       "p4": {"c": "0050", "s": "s", "q": 500, "t": ms("2026-12-11T14:00:00"), "st": "p"},  # 收盤後 → 下一個交易日（12/14 休市 → 12/15）開盤價
                       "p5": {"c": "00679B", "s": "b", "q": 1000, "t": ms("2026-12-11T08:00:00"), "st": "p"}}},  # 開盤前，但盤中報價沒有開盤價
            "u2": {"n": "阿華", "pw": "y" * 64, "cash": 1000000, "t0": ms("2026-12-07T20:00:00")}}}), encoding="utf-8")

    def tearDown(self):
        self.tmp.cleanup()

    def run_at(self, when, mis=None):
        env = dict(os.environ, FAKE_NOW=str(utc(when)), MOCK_DB=str(self.db), STOCK_THROTTLE_MS="0", FIREBASE_DB_SECRET="test", FIREBASE_SA="",
                   MOCK_MIS=mis if mis is not None else json.dumps(self.MIS), MOCK_MIS_LOG=str(self.mislog))
        p = subprocess.run(["node", "-r", "./tests/stock_mock.cjs", "tools/stock_data.cjs", "--out", str(self.out)], cwd=ROOT, env=env, capture_output=True, text=True, timeout=60)
        self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
        return p.stdout, json.loads(self.db.read_text(encoding="utf-8"))

    def snap(self, st):
        u = st["u"]["u1"]
        return {k: (v["st"], v.get("k"), v.get("p"), v.get("d")) for k, v in u["ord"].items()}

    def test_full_day_and_holiday(self):
        out, st = self.run_at("2026-12-10T15:00:00")
        self.assertEqual(st["meta"]["settled"], "2026-12-10")
        self.assertTrue(all(v[0] == "p" for v in self.snap(st).values()))

        out, st = self.run_at("2026-12-11T08:50:00")
        self.assertIn("還沒開盤", out)
        self.assertNotEqual(st["meta"].get("open"), "2026-12-11")

        out, st = self.run_at("2026-12-11T09:10:00")
        self.assertIn("00679B 還沒有開盤價", out)                   # 09:40 前等一下
        self.assertTrue(all(v[0] == "p" for v in self.snap(st).values()))

        out, st = self.run_at("2026-12-11T09:45:00")                # 開盤結算
        s = self.snap(st)
        self.assertEqual(s["p1"], ("f", "o", 2160, "2026-12-11"))
        self.assertEqual(s["p2"], ("f", "o", 96, "2026-12-11"))
        self.assertEqual(s["p3"][0], "p")                            # 盤中的單等收盤
        self.assertEqual(s["p4"][0], "p")
        self.assertEqual(s["p5"][0], "p")                            # 沒有開盤價：不判失敗，留給收盤結算
        self.assertEqual(st["meta"]["open"], "2026-12-11")
        self.assertEqual(st["meta"]["settled"], "2026-12-10")
        u = st["u"]["u1"]
        cash_after_open = 1000000 - (21600 + 30) - (96000 + 136)    # 手續費 0.1425% 無條件捨去
        self.assertEqual(u["cash"], cash_after_open)
        self.assertEqual(u["hold"]["0050"]["q"], 2000)
        b = st["board"]
        self.assertEqual((b["d"], b["k"]), ("2026-12-11", "o"))
        me = next(x for x in b["list"] if x["n"] == "小明")
        self.assertEqual(me["v"], cash_after_open + 2000 * 96 + 10 * 2160)   # 開盤結算後：用今天開盤價估值
        self.assertAlmostEqual(me["b"], 38550 / 38000 - 1)
        self.assertNotIn("2026-12-11", u.get("hist", {}))            # 每日歷史只在收盤寫
        opn = json.loads((self.out / "open.json").read_text(encoding="utf-8"))
        self.assertEqual((opn["d"], opn["px"]["2330"]), ("2026-12-11", 2160))

        before = json.loads(self.db.read_text(encoding="utf-8"))
        out, st = self.run_at("2026-12-11T10:05:00")                 # 同一階段再跑一次：不能重複成交或扣款
        self.assertIn("今天的開盤結算已經做過了", out)
        self.assertEqual(st["u"], before["u"])
        self.assertEqual(st["board"], before["board"])               # 也不會被昨天收盤價蓋回去

        out, st = self.run_at("2026-12-11T15:00:00")                 # 收盤結算
        s = self.snap(st)
        self.assertEqual(s["p1"], ("f", "o", 2160, "2026-12-11"))    # 開盤成交的不動
        self.assertEqual(s["p3"], ("f", "c", 2170, "2026-12-11"))
        self.assertEqual(s["p5"], ("f", "o", 32, "2026-12-11"))      # 用正式開盤價補成交
        self.assertIn("收盤階段：成交 2 筆（其中開盤價 1 筆、收盤價 1 筆）", out)
        self.assertEqual(st["meta"]["log"]["2026-12-11"]["o"]["src"], "mis")
        self.assertEqual(s["p4"][0], "p")
        u = st["u"]["u1"]
        cash_after_close = cash_after_open - (10850 + 15) - (32000 + 45)   # 零股手續費最低 1 元
        self.assertEqual(u["cash"], cash_after_close)
        self.assertEqual(st["meta"]["settled"], "2026-12-11")
        b = st["board"]
        self.assertEqual((b["d"], b["k"]), ("2026-12-11", "c"))
        me = next(x for x in b["list"] if x["n"] == "小明")
        self.assertEqual(me["v"], cash_after_close + 2000 * 96.5 + 15 * 2170 + 1000 * 31.5)   # 收盤結算後：用收盤價估值
        self.assertEqual(u["hist"]["2026-12-11"], me["v"])

        before = json.loads(self.db.read_text(encoding="utf-8"))
        out, st = self.run_at("2026-12-11T16:30:00")                 # 收盤階段重跑
        self.assertEqual(st["u"]["u1"]["ord"], before["u"]["u1"]["ord"])
        self.assertEqual(st["u"]["u1"]["cash"], before["u"]["u1"]["cash"])

        out, st = self.run_at("2026-12-14T09:30:00")                 # 週一國定假日：盤中報價日期不是今天
        self.assertIn("今天還沒有開盤資料", out)
        self.assertEqual(self.snap(st)["p4"][0], "p")

        out, st = self.run_at("2026-12-15T09:20:00")                 # 順延到下一個交易日開盤
        meta = json.loads((self.out / "meta.json").read_text(encoding="utf-8"))
        self.assertIn("2026-12-14", meta["noTrade"])
        self.assertEqual(self.snap(st)["p4"], ("f", "o", 97, "2026-12-15"))
        self.assertEqual((st["board"]["d"], st["board"]["k"]), ("2026-12-15", "o"))

        out, st = self.run_at("2026-12-15T15:00:00")
        self.assertEqual(self.snap(st)["p4"], ("f", "o", 97, "2026-12-15"))   # 收盤結算不會再成交一次
        self.assertEqual((st["meta"]["settled"], st["board"]["k"]), ("2026-12-15", "c"))

    def test_quote_site_down_falls_back_to_close_stage(self):
        self.run_at("2026-12-10T15:00:00")
        out, st = self.run_at("2026-12-11T09:45:00", mis="off")
        self.assertIn("盤中報價連不上", out)
        self.assertTrue(all(v[0] == "p" for v in self.snap(st).values()))
        out, st = self.run_at("2026-12-11T15:00:00", mis="off")     # 收盤結算一次做完兩個階段，價格一樣正確
        s = self.snap(st)
        self.assertEqual(s["p1"], ("f", "o", 2160, "2026-12-11"))
        self.assertEqual(s["p2"], ("f", "o", 96, "2026-12-11"))
        self.assertEqual(s["p3"], ("f", "c", 2170, "2026-12-11"))
        self.assertEqual(s["p4"][0], "p")
        self.assertEqual((st["meta"]["settled"], st["meta"]["open"], st["board"]["k"]), ("2026-12-11", "2026-12-11", "c"))
        lg = st["meta"]["log"]["2026-12-11"]
        self.assertEqual((lg["o"]["src"], lg["o"]["f"], lg["o"]["acc"]), ("official", 3, 1))   # 先開盤階段：p1、p2、p5
        self.assertEqual((lg["c"]["f"], lg["c"]["ko"]), (1, 0))                                 # 再收盤階段：只有 p3
        self.assertLess(out.index("開盤階段（正式開盤價）：成交 3 筆"), out.index("收盤階段：成交 1 筆"))

    def test_open_stage_waits_for_missing_trading_day(self):
        self.run_at("2026-12-09T15:00:00")                            # 12/10 的資料還沒抓
        db = json.loads(self.db.read_text(encoding="utf-8"))
        self.assertEqual(db["meta"]["settled"], "2026-12-09")
        # 假裝 12/10 證交所整天連不上：直接跳到 12/11 早上，但 12/10 資料會在這次被補抓並先收盤結算
        out, st = self.run_at("2026-12-11T09:45:00")
        self.assertEqual(st["meta"]["settled"], "2026-12-10")
        self.assertEqual(st["meta"]["open"], "2026-12-11")
        self.assertEqual(self.snap(st)["p1"], ("f", "o", 2160, "2026-12-11"))


class SettleLockAndDailyPLTest(TwoStageSettleTest):
    """外部觸發和 GitHub 排程同時跑時只會結算一次；排行榜多一個今日損益金額（dv）。"""

    def test_daily_pl_amount(self):
        self.run_at("2026-12-10T15:00:00")
        st = json.loads(self.db.read_text(encoding="utf-8"))
        u1 = st["u"]["u1"]
        me = next(x for x in st["board"]["list"] if x["n"] == "小明")
        self.assertEqual(me["dv"], round(me["v"] - u1["hist"]["2026-12-09"]))        # 收盤：今天收盤後 − 前一交易日收盤後
        out, st = self.run_at("2026-12-11T09:45:00")
        me = next(x for x in st["board"]["list"] if x["n"] == "小明")
        self.assertEqual(st["board"]["k"], "o")
        self.assertEqual(me["dv"], round(me["v"] - st["u"]["u1"]["hist"]["2026-12-10"]))  # 開盤：開盤估值 − 前一交易日收盤後
        out, st = self.run_at("2026-12-11T15:00:00")
        me = next(x for x in st["board"]["list"] if x["n"] == "小明")
        self.assertEqual(me["dv"], round(st["u"]["u1"]["hist"]["2026-12-11"] - st["u"]["u1"]["hist"]["2026-12-10"]))
        new = next(x for x in st["board"]["list"] if x["n"] == "阿華")
        self.assertEqual(new["dv"], round(new["v"] - 1000000))   # 沒有前一天紀錄：從 100 萬算

    def test_concurrent_trigger_does_not_settle_twice(self):
        self.run_at("2026-12-10T15:00:00")
        db = json.loads(self.db.read_text(encoding="utf-8"))
        db["meta"]["lock"] = {"id": "github-schedule", "at": utc("2026-12-11T09:44:00"), "until": utc("2026-12-11T09:59:00")}
        self.db.write_text(json.dumps(db), encoding="utf-8")
        out, st = self.run_at("2026-12-11T09:45:00")                 # 另一個執行還拿著鎖
        self.assertIn("另一個結算正在進行（github-schedule）", out)
        self.assertTrue(all(v[0] == "p" for v in self.snap(st).values()))
        self.assertNotEqual(st["meta"].get("open"), "2026-12-11")
        out, st = self.run_at("2026-12-11T10:05:00")                 # 鎖過期（當掉的執行）→ 下一次接手
        self.assertEqual(self.snap(st)["p1"], ("f", "o", 2160, "2026-12-11"))
        self.assertNotIn("lock", st["meta"])                          # 做完會釋放

    def test_lock_race_lost_exits_quietly(self):
        self.run_at("2026-12-10T15:00:00")
        env_race = dict(os.environ, MOCK_LOCK_RACE="1")
        old = os.environ.copy(); os.environ.update(env_race)
        try:
            out, st = self.run_at("2026-12-11T09:45:00")             # 讀鎖時沒人，寫入時被別人搶先（ETag 不符）
        finally:
            os.environ.clear(); os.environ.update(old)
        self.assertIn("另一個結算正在進行（other）", out)
        self.assertTrue(all(v[0] == "p" for v in self.snap(st).values()))

    test_full_day_and_holiday = None
    test_quote_site_down_falls_back_to_close_stage = None
    test_open_stage_waits_for_missing_trading_day = None


class StockTriggerWorkerTest(unittest.TestCase):
    def test_worker_dispatches_with_secret_and_never_from_http(self):
        js = r"""
        const calls = [];
        globalThis.fetch = async (url, opt) => { calls.push({ url, opt }); return { status: 204, text: async () => '' }; };
        const w = await import(process.argv[1]);
        let waited;
        await w.default.scheduled({ cron: '7,27,47 1-4 * * MON-FRI' }, { GH_TOKEN: 'tkn' }, { waitUntil: p => { waited = p; } });
        await waited;
        const res = await w.default.fetch(new Request('https://x.workers.dev/'), { GH_TOKEN: 'tkn' });
        let noTok = '';
        try { await w.dispatch({}, 't'); } catch (e) { noTok = e.message; }
        globalThis.fetch = async () => ({ status: 403, text: async () => 'Resource not accessible' });
        let bad = '';
        try { await w.dispatch({ GH_TOKEN: 'x' }, 't'); } catch (e) { bad = e.message; }
        console.log(JSON.stringify({ calls, status: res.status, noTok, bad }));
        """
        p = subprocess.run(["node", "--input-type=module", "-e", js, str(ROOT / "cloudflare" / "stock-trigger" / "worker.js")], capture_output=True, text=True, timeout=30)
        self.assertEqual(p.returncode, 0, p.stderr)
        r = json.loads(p.stdout.strip().splitlines()[-1])
        self.assertEqual(len(r["calls"]), 1)                                     # 網址打開不會觸發
        c = r["calls"][0]
        self.assertEqual(c["url"], "https://api.github.com/repos/JutorLiao-1991/my-math-site/actions/workflows/stock-data.yml/dispatches")
        self.assertEqual(c["opt"]["method"], "POST")
        self.assertEqual(c["opt"]["headers"]["Authorization"], "Bearer tkn")
        self.assertEqual(json.loads(c["opt"]["body"]), {"ref": "main"})
        self.assertEqual(r["status"], 200)
        self.assertIn("GH_TOKEN", r["noTok"])
        self.assertIn("HTTP 403", r["bad"])

    def test_worker_crons_match_github_schedule(self):
        toml = (ROOT / "cloudflare" / "stock-trigger" / "wrangler.toml").read_text(encoding="utf-8")
        wf = (ROOT / ".github" / "workflows" / "stock-data.yml").read_text(encoding="utf-8")
        self.assertIn('"7,27,47 1-4 * * MON-FRI"', toml)
        self.assertIn('"23,53 6-13 * * MON-FRI"', toml)
        self.assertIn("cron: '7,27,47 1-4 * * 1-5'", wf)
        self.assertIn("cron: '23 6-13 * * 1-5'", wf)
        self.assertIn("cron: '53 6-13 * * 1-5'", wf)
        src = (ROOT / "cloudflare" / "stock-trigger" / "worker.js").read_text(encoding="utf-8")
        self.assertNotRegex(src, r"(ghp_|github_pat_)[A-Za-z0-9_]{10,}")       # 程式碼裡不能有 token

    def test_rank_shows_daily_amount_left_of_percent(self):
        i_amt, i_pct = HTML.index("${rankAmt(x)}"), HTML.index('<b class="num ${cls(x.r)}" style="font-size:17px">${pct(x.r)}</b>')
        self.assertLess(i_amt, i_pct)
        self.assertIn("cls(v)", HTML[HTML.index("function rankAmt"):HTML.index("async function viewRank")])
        self.assertIn("sgn(v)", HTML[HTML.index("function rankAmt"):HTML.index("async function viewRank")])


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

    def test_two_stage_schedule_and_labels(self):
        wf = (ROOT / ".github" / "workflows" / "stock-data.yml").read_text(encoding="utf-8")
        self.assertIn("cron: '7,27,47 1-4 * * 1-5'", wf)            # 開盤結算：台灣 09:07～12:47
        self.assertIn("cron: '23 6-13 * * 1-5'", wf)                 # 收盤結算：台灣 14:23 起
        self.assertIn("raw('open.json')", HTML)
        self.assertIn("b.k === 'o' ? '開盤後結算", HTML)
        self.assertNotIn("14:45～18:40", HTML)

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


class LoginGiftTest(unittest.TestCase):
    """遲來的聖誕禮物：期限前登入的雲端帳戶各領一次 50,000 元。
    領取本身（規則、競態、彈窗）用 Firebase 模擬器和真瀏覽器測，見 tests/e2e_stock_gift.cjs。"""

    def test_deadline_and_once_only(self):
        t = [utc("2026-12-29T12:00:00"), utc("2026-12-31T23:59:59"), utc("2027-01-01T00:00:00")]
        r = core("[%s.map(x => SC.giftDue({ cash: 1 }, x)), SC.giftDue({ gifts: { christmas2026Late: { claimedAt: 1, amount: 50000 } } }, %d), SC.giftDue(null, %d), SC.GIFT]" % (json.dumps(t), t[0], t[0]))
        self.assertEqual(r[0], [True, True, False])
        self.assertEqual(r[1:3], [False, False])
        self.assertEqual((r[3]["title"], r[3]["amount"]), ("遲來的聖誕禮物🎁", 50000))

    def test_database_rules_match_the_page(self):
        g = core("SC.GIFT")
        rules = json.loads((ROOT / "firebase" / "stock_gift.database.rules.json").read_text(encoding="utf-8"))
        gift = rules["gifts"][g["id"]]
        for rule in (rules["cash"][".write"], rules["cash"][".validate"], gift[".write"]):
            self.assertIn("now < %d" % g["until"], rule)
        for rule in (rules["cash"][".write"], rules["cash"][".validate"], gift[".validate"]):
            self.assertIn("+ %d" % g["amount"], rule)
        self.assertIn("!data.exists()", gift[".write"])

    def test_marker_and_money_are_one_write(self):
        block = HTML[HTML.index("async function claimGift()"):HTML.index("function showGift()")]
        self.assertEqual(block.count("fb("), 1)
        self.assertIn("increment: G.amount", block)
        self.assertEqual(HTML.count("await claimGift()"), 3)          # 登入、開戶、已登入開頁

    def test_settlement_does_not_wipe_a_gift_claimed_meanwhile(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "db.json"
            db.write_text(json.dumps({"meta": {"settled": "2026-12-09"}, "u": {"u1": {"n": "小明", "pw": "x" * 64, "cash": 1000000, "t0": utc("2026-12-07T20:00:00"), "ord": {
                "o1": {"c": "2330", "s": "b", "q": 10, "t": utc("2026-12-10T08:00:00"), "st": "p"},      # 開盤價 2140
                "o2": {"c": "2330", "s": "s", "q": 4, "t": utc("2026-12-10T10:00:00"), "st": "p"}}}}}), encoding="utf-8")  # 收盤價 2150
            env = dict(os.environ, FAKE_NOW=str(utc("2026-12-10T15:00:00")), MOCK_DB=str(db), STOCK_THROTTLE_MS="0", FIREBASE_DB_SECRET="test", FIREBASE_SA="")
            run = lambda e: subprocess.run(["node", "-r", "./tests/stock_mock.cjs", "tools/stock_data.cjs", "--out", tmp + "/data"], cwd=ROOT, env=e, capture_output=True, text=True, timeout=60)
            p = run(dict(env, MOCK_GIFT_RACE="u1"))
            self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
            st = json.loads(db.read_text(encoding="utf-8"))
            cash = 1000000 - (21400 + 30) + (8600 - 12 - 25) + 50000    # 買、賣各一筆，加上中途領的贈禮
            self.assertEqual(st["u"]["u1"]["cash"], cash)
            self.assertEqual({o["st"] for o in st["u"]["u1"]["ord"].values()}, {"f"})
            self.assertEqual(run(env).returncode, 0)                     # 下一次排程刷新排行榜：贈禮算進總資產
            st = json.loads(db.read_text(encoding="utf-8"))
            self.assertEqual(st["u"]["u1"]["cash"], cash)
            self.assertEqual(st["board"]["list"][0]["v"], cash + 6 * 2150)


class GiftIsPrincipalTest(unittest.TestCase):
    """贈禮是本金：總資產要加，損益、今日損益、每日歷史都不能加；報酬率 = 損益 ÷（100 萬 ＋ 已領贈禮）。"""
    GIFT = {"christmas2026Late": {"claimedAt": utc("2026-12-10T12:00:00"), "amount": 50000}}

    def test_profit_and_return_exclude_the_claimed_amount(self):
        r = core("""[[1000000, null], [1050000, 50000], [1062000, 50000], [1012000, null], [1057500, 50000], [1037500, 50000], [1030000, 30000], [1033090, 30000]].map(([cash, amt]) => {
            const a = { cash, gifts: amt && { christmas2026Late: { claimedAt: 1, amount: amt } } }, n = SC.netValue(a, {});
            return [SC.value(a, {}), SC.profit(n), +SC.returnOf(n, a).toFixed(6), SC.principal(a)]; })""")
        self.assertEqual(r, [[1000000, 0, 0, 1000000], [1050000, 0, 0, 1050000],            # 沒領／領了，都沒交易
                             [1062000, 12000, 0.011429, 1050000], [1012000, 12000, 0.012, 1000000],   # 同樣賺 12,000：損益一樣，分母不同
                             [1057500, 7500, 0.007143, 1050000], [1037500, -12500, -0.011905, 1050000],
                             [1030000, 0, 0, 1030000], [1033090, 3090, 0.003, 1030000]])              # 金額讀標記，不是寫死 50,000

    def settle(self, users, when, log=None, **more):
        """跑真正的結算程式。users 是 {uid: {...}}；回傳 (輸出, 資料庫)"""
        with tempfile.TemporaryDirectory() as tmp:
            db = Path(tmp) / "db.json"
            meta = {"settled": "2026-12-09", "log": log or {}}
            meta.update(more)
            base = {"pw": "x" * 64, "cash": 1000000, "t0": utc("2026-12-07T20:00:00")}
            db.write_text(json.dumps({"meta": meta, "u": {k: dict(base, n=k, **v) for k, v in users.items()}}), encoding="utf-8")
            outs = []
            for w in when:
                env = dict(os.environ, FAKE_NOW=str(utc(w)), MOCK_DB=str(db), STOCK_THROTTLE_MS="0", FIREBASE_DB_SECRET="test", FIREBASE_SA="",
                           MOCK_MIS=json.dumps(TwoStageSettleTest.MIS))
                p = subprocess.run(["node", "-r", "./tests/stock_mock.cjs", "tools/stock_data.cjs", "--out", tmp + "/data"], cwd=ROOT, env=env, capture_output=True, text=True, timeout=60)
                self.assertEqual(p.returncode, 0, p.stdout + p.stderr)
                outs.append((p.stdout, json.loads(db.read_text(encoding="utf-8"))))
            return outs

    def test_settlement_writes_board_and_history_without_the_gift(self):
        order = {"o": {"c": "2330", "s": "b", "q": 10, "t": utc("2026-12-10T08:00:00"), "st": "p"}}   # 2140 買、收盤 2150：損益 +70
        users = {"idle": {}, "idleG": {"cash": 1050000, "gifts": self.GIFT}, "trade": {"ord": order}, "tradeG": {"cash": 1050000, "gifts": self.GIFT, "ord": order}}
        runs = self.settle(users, ["2026-12-10T15:00:00", "2026-12-10T15:30:00", "2026-12-11T09:45:00", "2026-12-11T15:00:00"])
        for i, (_, st) in enumerate(runs):                                 # 收盤結算、只刷新排行榜、開盤結算、隔天收盤
            row = {x["n"]: x for x in st["board"]["list"]}
            for plain, gifted in (("idle", "idleG"), ("trade", "tradeG")):
                self.assertEqual(row[gifted]["v"], row[plain]["v"] + 50000, i)       # 總資產含贈禮
                profit = row[plain]["v"] - 1000000                                   # 損益一樣，報酬率的分母不同
                self.assertAlmostEqual(row[plain]["r"], profit / 1000000, 12, i)
                self.assertAlmostEqual(row[gifted]["r"], profit / 1050000, 12, i)
                self.assertEqual(row[gifted]["dv"], row[plain]["dv"], i)             # 今日損益一樣
                self.assertEqual(st["u"][gifted]["sum"]["r"], row[gifted]["r"], i)
                self.assertEqual(st["u"][gifted]["hist"], st["u"][plain]["hist"], i) # 每日歷史一樣
            self.assertEqual((row["idleG"]["v"], row["idleG"]["r"], row["idleG"]["dv"]), (1050000, 0, 0))
        first = {x["n"]: x for x in runs[0][1]["board"]["list"]}["tradeG"]
        self.assertEqual((first["v"], first["dv"]), (1050070, 70))
        self.assertAlmostEqual(first["r"], 70 / 1050000, 12)
        self.assertEqual([x["n"] for x in runs[0][1]["board"]["list"]][:2], ["trade", "tradeG"])   # 賺一樣多：分母小的報酬率高，排前面

    def test_history_written_by_the_old_version_is_corrected_once(self):
        # 舊版在 12/9 收盤把贈禮算進歷史；late 是收盤後才領的，那天的歷史沒有贈禮
        g = lambda t: {"christmas2026Late": {"claimedAt": utc(t), "amount": 50000}}
        users = {"early": {"cash": 1050000, "gifts": g("2026-12-09T10:00:00"), "hist": {"2026-12-08": 1000000, "2026-12-09": 1050000}},
                 "late": {"cash": 1050000, "gifts": g("2026-12-09T20:00:00"), "hist": {"2026-12-08": 1000000, "2026-12-09": 1000000}},
                 "none": {"hist": {"2026-12-08": 1000000, "2026-12-09": 1000000}}}
        log = {"2026-12-08": {"c": {"at": utc("2026-12-08T14:24:00")}}, "2026-12-09": {"c": {"at": utc("2026-12-09T14:24:00")}}}
        runs = self.settle(users, ["2026-12-10T15:00:00", "2026-12-11T15:00:00"], log=log)
        self.assertIn("扣掉誤算的贈禮，共 1 筆", runs[0][0])
        self.assertNotIn("扣掉誤算的贈禮", runs[1][0])
        for _, st in runs:
            for u in st["u"].values():
                self.assertEqual(set(u["hist"].values()), {1000000})
            self.assertEqual({(x["dv"], x["r"]) for x in st["board"]["list"]}, {(0, 0)})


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
