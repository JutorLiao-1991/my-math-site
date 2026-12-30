#!/usr/bin/env python3
"""重新產生 games/fonts/iansui-riichi.woff2（鳩特立直麻將標題、局名、和牌大字用的芫荽字體子集）。
用法：這些地方的字有增減時，把字補進 CHARS，再照 tools/rummikub_font.py 開頭的步驟取得字體檔後執行
  python3 tools/riichi_font.py package/files
字體：Iansui 芫荽，SIL Open Font License 1.1（授權全文在 games/fonts/iansui_LICENSE.txt）。"""
import os
import sys

CHARS = "".join(sorted(set(
    "鳩特立直麻將鳩特數理"
    "東南西北一二三四局"
    "吃碰槓榮和自摸流局役滿累計"
    "雙倍二三四五六倍"
    "跟著打一場這學到的"
    "國士無雙十三面四暗刻單騎大三元字一色綠一色清老頭小四喜大四喜純正九蓮寶燈四槓子天和地和"
    "選單規則與種聲音試聽看驗收用第名次結束風戰半莊你是青幼成年大師小廖0123456789"
    "點數表測試模式我的下一張三家手牌會打台麻學日這課記住個八全部完「」　"
    "戰功彪炳"                                        # 排行榜視窗的標題
    # 台麻玩家教學的課名（games/riichi_tutorial.js 的 LESSONS）
    "13 張四組加一對湊齊還不夠要有役立直沒吃碰的大絕招吃碰有代價沒有花牌看寶牌振聽過水的加強版番是倍增不是一台一台加不和的時候要會守")))
OUT = os.path.join(os.path.dirname(__file__), "..", "games", "fonts", "iansui-riichi.woff2")

if __name__ == "__main__":
    import rummikub_font as base

    base.CHARS, base.OUT = CHARS, OUT
    base.main(sys.argv[1])
