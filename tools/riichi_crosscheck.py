"""日式麻將算點比對（二）：用獨立的 Python 函式庫 mahjong 重算每一題，與 riichi_core.js 的答案逐項比對。

用法（只在開發時執行，網站與 CI 都不需要這個函式庫）：
    pip install mahjong==2.3.0
    node tools/riichi_crosscheck_gen.cjs 100000 > /tmp/riichi.jsonl
    python tools/riichi_crosscheck.py /tmp/riichi.jsonl [輸出抽樣題庫.json.gz 題數]
比對項目：是否有役、每個役與翻數、符、役滿倍數、四家實際收付（含本場與供託）。
"""
import collections
import gzip
import json
import sys

from mahjong.hand_calculating.hand import HandCalculator
from mahjong.hand_calculating.hand_config import HandConfig, OptionalRules
from mahjong.meld import Meld

BASE = {"m": 0, "p": 36, "s": 72, "z": 108}
NAMES = {
    "Menzen Tsumo": "tsumo", "Riichi": "riichi", "Double Riichi": "double_riichi", "Ippatsu": "ippatsu", "Chankan": "chankan",
    "Rinshan Kaihou": "rinshan", "Haitei Raoyue": "haitei", "Houtei Raoyui": "houtei", "Pinfu": "pinfu", "Tanyao": "tanyao",
    "Iipeiko": "iipeikou", "Yakuhai (haku)": "haku", "Yakuhai (hatsu)": "hatsu", "Yakuhai (chun)": "chun",
    "Sanshoku Doujun": "sanshoku", "Ittsu": "ittsuu", "Chantai": "chanta", "Honroutou": "honroutou", "Toitoi": "toitoi",
    "San Ankou": "sanankou", "San Kantsu": "sankantsu", "Sanshoku Doukou": "sanshoku_doukou", "Chiitoitsu": "chiitoitsu",
    "Shou Sangen": "shousangen", "Honitsu": "honitsu", "Junchan": "junchan", "Ryanpeikou": "ryanpeikou", "Chinitsu": "chinitsu",
    "Kokushi Musou": "kokushi", "Kokushi Musou Juusanmen Matchi": "kokushi13", "Chuuren Poutou": "chuuren", "Daburu Chuuren Poutou": "chuuren9",
    "Suu Ankou": "suuankou", "Suu Ankou Tanki": "suuankou_tanki", "Daisangen": "daisangen", "Shousuushii": "shousuushii", "Dai Suushii": "daisuushii",
    "Ryuuiisou": "ryuuiisou", "Suu Kantsu": "suukantsu", "Tsuu Iisou": "tsuuiisou", "Chinroutou": "chinroutou", "Tenhou": "tenhou", "Chiihou": "chiihou",
    "Dora": "dora", "Aka Dora": "aka", "Ura Dora": "ura",
}


class Bag:
    """把牌轉成 0～135 的編號；赤五固定是每種花色五的第一張。"""

    def __init__(self):
        self.used = set()

    def take(self, p):
        n = 5 if p[1] == "0" else int(p[1])
        first = BASE[p[0]] + (n - 1) * 4
        ids = [first] if p[1] == "0" else range(first + (1 if n == 5 and p[0] != "z" else 0), first + 4)
        for i in ids:
            if i not in self.used:
                self.used.add(i)
                return i
        raise ValueError(p)


def indicator(p):
    return BASE[p[0]] + (int(p[1]) - 1) * 4 + 1


def solve(q):
    o, bag = q["o"], Bag()
    win = bag.take(q["win"])
    tiles = [bag.take(p) for p in q["closed"]] + [win]
    melds = []
    for m in q["melds"]:
        ids = [bag.take(p) for p in m["ps"]]
        tiles += ids
        melds.append(Meld({"chi": Meld.CHI, "pon": Meld.PON, "kan": Meld.KAN, "kakan": Meld.SHOUMINKAN}[m["t"]], ids, opened=m["open"]))
    cfg = HandConfig(
        is_tsumo=q["tsumo"], is_riichi=o["riichi"] == 1, is_daburu_riichi=o["riichi"] == 2, is_ippatsu=o["ippatsu"], is_rinshan=o["rinshan"], is_chankan=o["chankan"],
        is_haitei=o["last"] and q["tsumo"], is_houtei=o["last"] and not q["tsumo"], is_tenhou=o["first"] and o["seatWind"] == 0, is_chiihou=o["first"] and o["seatWind"] != 0,
        player_wind=27 + o["seatWind"], round_wind=27 + o["roundWind"], tsumi_number=o["honba"], kyoutaku_number=o["sticks"],
        options=OptionalRules(has_open_tanyao=True, has_aka_dora=True, has_double_yakuman=True, limit_to_sextuple_yakuman=True),
    )
    return HandCalculator.estimate_hand_value(tiles, win, melds=melds, dora_indicators=[indicator(p) for p in o["dora"]], ura_dora_indicators=[indicator(p) for p in o["ura"]], config=cfg)


def compare(q):
    r, o, x = q["r"], q["o"], solve(q)
    if x.error:
        return None if r["points"] == 0 and x.error == HandCalculator.ERR_NO_YAKU else f"對方判定 {x.error}"
    is_open = any(m["open"] for m in q["melds"])
    ykm = any(y.is_yakuman for y in x.yaku)
    theirs = {}
    for y in x.yaku:
        name = y.name
        if "wind" in name:
            key = "round_wind" if "round" in name else "seat_wind"
        else:
            key = NAMES.get(name) or NAMES.get(name.split(" (")[0]) or name
        han = (y.han_open if is_open else y.han_closed) or 0
        if ykm:
            han //= 13
        theirs[key] = theirs.get(key, 0) + han
    ours = {}
    for k, h in r["yaku"]:
        ours[k] = ours.get(k, 0) + h
    c = x.cost
    if ykm:
        theirs = {k: v for k, v in theirs.items() if k not in ("dora", "aka", "ura")}
    else:
        for k in ("dora", "aka", "ura"):
            theirs.pop(k, None)
        bonus = {k: ours.pop(k) for k in ("dora", "aka", "ura") if k in ours}
        if x.han != r["han"] or x.han - sum(theirs.values()) != sum(bonus.values()):
            return f"翻數 {r['han']} / {x.han}"
        if x.fu != r["fu"]:
            return f"符 {r['fu']} / {x.fu}"
    if ours != theirs:
        return f"役 {ours} / {theirs}"
    if ykm and sum(ours.values()) != r["yakuman"]:
        return "役滿倍數"
    me = o["seatWind"]
    pay = [0, 0, 0, 0]
    pay[me] = c["total"]
    if q["tsumo"]:
        for w in range(4):
            if w != me:
                pay[w] = -(c["main"] + c["main_bonus"]) if me == 0 or w == 0 else -(c["additional"] + c["additional_bonus"])
    else:
        pay[(me + {"+": 1, "=": 2, "-": 3}[o["ron"][-1]]) % 4] = -(c["main"] + c["main_bonus"])
    return None if pay == r["pay"] else f"收付 {r['pay']} / {pay}"


def main():
    n, bad, count, sample = 0, 0, collections.Counter(), []
    want = int(sys.argv[3]) if len(sys.argv) > 3 else 0
    seen = collections.Counter()
    with open(sys.argv[1], encoding="utf-8") as f:
        for line in f:
            q = json.loads(line)
            n += 1
            msg = compare(q)
            keys = [k for k, _ in q["r"]["yaku"]] or ["no_yaku"]
            count.update(keys)
            if msg:
                bad += 1
                if bad <= 10:
                    print("不一致：", msg, json.dumps(q["o"], ensure_ascii=False))
            elif want and (len(sample) < want or any(seen[k] < 25 for k in keys)):
                seen.update(keys)
                sample.append({"o": q["o"], "r": q["r"]})
    print(f"共 {n} 題，不一致 {bad} 題")
    print("各役出現次數：", dict(count.most_common()))
    if want:
        with gzip.GzipFile(sys.argv[2], "wb", mtime=0) as g:
            g.write(json.dumps(sample, separators=(",", ":")).encode())
        print("抽樣題庫：", len(sample), "題")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
