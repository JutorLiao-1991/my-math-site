import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE = (ROOT / "games/rummikub.html").read_text(encoding="utf-8")
CSS = (ROOT / "games/rummikub.css").read_text(encoding="utf-8")
UI = (ROOT / "games/rummikub_ui.js").read_text(encoding="utf-8")
DATA = (ROOT / "data.js").read_text(encoding="utf-8")


class RummikubStaticTest(unittest.TestCase):
    def test_listed_in_games_category(self):
        card = re.search(r'\{[^{}]*url: "games/rummikub.html"[^{}]*\}', DATA)
        self.assertIsNotNone(card)
        self.assertIn('category: "games"', card.group(0))
        self.assertIn('title: "鳩特拉密"', card.group(0))
        self.assertTrue((ROOT / "games/thumbs/rummikub.svg").exists())

    def test_page_basics(self):
        self.assertIn('href="../index.html"', PAGE)
        self.assertIn('src="rummikub_core.js"', PAGE)
        self.assertIn('src="rummikub_ui.js"', PAGE)
        self.assertIn("鳩特數理", PAGE)
        self.assertIn('<symbol id="jt" viewBox="0 0 956 936">', PAGE)  # 鳩特 logo 向量（含 Jutor 字樣筆畫）
        self.assertNotIn("JOKER", PAGE.upper().replace("JOKER_", ""), "Joker 牌面不得出現 JOKER 字樣")

    def test_one_screen_and_no_selection_or_callout(self):
        self.assertIn("100dvh", CSS)
        self.assertIn("overflow:hidden", CSS)
        self.assertIn("-webkit-touch-callout:none", CSS)
        self.assertIn("user-select:none", CSS)
        self.assertIn("touch-action:none", CSS)

    def test_no_hint_feature_and_no_long_press(self):
        for word in ("提示", "hint", "longpress", "contextmenu\", longPress"):
            self.assertNotIn(word, UI.replace("e.preventDefault", ""), word)
        self.assertNotIn("setTimeout(() => startDrag", UI)

    def test_jokers_one_red_one_black_and_no_logo_on_card_back(self):
        self.assertIn("jr", UI); self.assertIn("jb", UI)
        self.assertIn("104 ? 'jr' : 'jb'", UI)
        self.assertNotIn("cardback", CSS.lower())

    def test_tutorial_is_scripted_1v1_and_isolated(self):
        # 新手教學比照鳩特花牌：寫死的 1 對 1 教學局（固定發牌、牌堆、對手劇本），不存檔、不進排行榜
        for k in ("TUT_HAND", "TUT_BOT", "TUT_POOL_TOP", "TUT_BOT_MOVES", "TUT_STEPS", "function startTutorial", "function tutOver"):
            self.assertIn(k, UI)
        self.assertIn("players: 2", UI)
        self.assertIn("if (G && G.tut) return;", UI)                  # save() 不寫教學局
        self.assertIn("if (!net && G && G.tut) return tutOver();", UI)  # 結算走教學畫面（沒有排行榜）
        self.assertIn('id="tutBox"', PAGE)
        self.assertIn("if (d === 'tutorial') return startTutorial();", UI)

    def test_match_rounds_and_rank_rounds(self):
        # 一／三／五局；排行榜只收標準破冰的一局、三局（免破冰、五局不列入）
        self.assertIn("C.MATCH_ROUNDS.map", UI)
        self.assertIn("rkFinal(score, C.boardRounds(board))", UI)     # 登榜紀錄帶局數，兩種局數同一張榜
        self.assertIn("C.soloBoard(G.iceBreakPoints, bots.map((b) => b.id), M ? M.rounds : 1)", UI)
        self.assertNotIn("data-k=\"i\"", UI)
        self.assertNotIn("o('i',", UI)

    def test_only_win_stamps(self):
        self.assertIn("mine ?", UI)           # 勝利才蓋章
        self.assertEqual(UI.count('class="stamp"'), 1)

    def test_drag_ghost_always_cleaned(self):
        for ev in ("pointercancel", "blur", "visibilitychange", "Escape"):
            self.assertIn(ev, UI)
        self.assertIn("finally { endDrag(); }", UI)

    def test_hand_feel_guards(self):
        # 拖曳跟手：不用 filter 陰影、用 translate3d；放下從手指位置 FLIP 吸附；失敗飛回原位
        self.assertNotIn("drop-shadow", CSS)
        self.assertIn("translate3d", UI)
        self.assertIn("fromMap", UI)
        self.assertIn("getCoalescedEvents", UI)
        self.assertIn("wave: true", UI)                    # 理牌 FLIP 波浪
        self.assertIn("translate:0 -9px", CSS)             # 選牌上浮
        self.assertIn("body.dragging #table", CSS)         # 拖曳時桌面虛線落點

    def test_sort_any_time_and_setup_rules_option(self):
        self.assertNotIn("$('#bSort').disabled", UI)       # 理牌不綁回合
        self.assertIn("if (G) order = sortHand(order, sortMode)", UI)
        self.assertIn('data-ice="0"', UI)
        self.assertIn("免破冰點數", UI)

    def test_hand_arrange_marks_and_auto_place(self):
        # ① 手牌區內拖曳＝理牌（任何人的回合），拖到桌面＝出牌；別人回合只能理牌／點標記
        self.assertIn("phase === 'bots' || phase === 'remote'", UI)
        self.assertIn("kind === 'sort'", UI)
        self.assertIn("function insertBefore(", UI)
        self.assertIn("function placeInHand(", UI)
        self.assertIn("dg.kind !== 'sort'", UI)                 # 連線同步不打斷別人回合的理牌拖曳
        self.assertIn(".tile.insb::before", CSS)                # 金色插入線
        # ② 桌牌標記：金框、牌組改變就清除、純本機
        self.assertIn("function toggleTmark(", UI)
        self.assertIn("function pruneTmarks(", UI)
        self.assertIn(".tile.tmk{outline:3px solid var(--gold)", CSS)
        online = (ROOT / "games/rummikub_online.js").read_text(encoding="utf-8")
        self.assertNotIn("tmark", online)                       # 不送進房間
        # ③ 自動歸位／手動排列：狀態只有 handMode 一個，單人存檔、連線本機都記住
        self.assertIn("let handMode = 'auto', xtra = new Set()", UI)
        self.assertIn("if (handMode === 'auto') { order = sortHand(hand, sortMode); xtra.clear(); }", UI)
        self.assertIn("if (handMode === 'auto') sortMode = sortMode === '789' ? '777' : '789';", UI)
        self.assertIn("handMode, xtra: [...xtra]", UI)          # 單人存檔
        self.assertIn("rk_net_hand", UI)                        # 連線：本機排列記在這台裝置
        self.assertIn('<em class="nw">新</em>', UI)

    def test_thumbnail_red_6_7_and_red_joker(self):
        # 縮圖：紅 6、紅 7、紅鳩鬼牌三張（原本 7、8、9＋黑色鬼牌四張）
        svg = (ROOT / "games/thumbs/rummikub.svg").read_text(encoding="utf-8")
        self.assertEqual(svg.count('fill="#fbf6ea"'), 3)                  # 三張牌
        nums = re.findall(r'fill="#c62828">(\d+)</text>', svg)
        self.assertEqual(nums, ["6", "7"])
        self.assertIn('viewBox="0 0 956 936"', svg)                       # 鬼牌用遊戲裡的鳩特圖案
        self.assertNotIn("#1b1b1b", svg)                                  # 鬼牌是紅鳩，不是黑色
        self.assertIn('viewBox="0 0 120 120"', svg)                       # 尺寸比例不變
        for f in ("data.js", "games/season.js"):
            self.assertIn("thumbs/rummikub.svg", (ROOT / f).read_text(encoding="utf-8"))

    def test_audio_and_font(self):
        audio = (ROOT / "games/rummikub_audio.js").read_text(encoding="utf-8")
        self.assertIn('src="rummikub_audio.js"', PAGE)
        self.assertIn("rk_mute", audio)
        self.assertIn("name: '靈光'", audio)               # 識別音定版：靈光
        self.assertNotIn("鳩鳴", audio)
        self.assertNotIn("落牌定音", audio)
        self.assertFalse((ROOT / "games/rummikub_sound_demo.html").exists())
        font = ROOT / "games/fonts/iansui-rummikub.woff2"
        self.assertTrue(font.exists())
        self.assertLess(font.stat().st_size, 30_000)
        self.assertTrue((ROOT / "games/fonts/iansui_LICENSE.txt").exists())
        self.assertIn('font-family:"Iansui"', CSS)
        self.assertNotIn('"Iansui",inherit', CSS)          # inherit 不能放在 font-family 清單裡

    def test_bot_levels_and_stepwise_animation(self):
        css = (ROOT / "games/rummikub.css").read_text(encoding="utf-8")
        self.assertIn("maxDissolve: 3", UI)                # 青年最多拆 3 組
        self.assertIn("maxDissolve: 5", UI)                # 成年最多拆 5 組
        self.assertIn("maxDissolve: 7", UI)                # 大師最多拆 7 組
        for token in ("C.planTable", "animatePlay", "showT", "order: moving", "'brk'", "'tgt'", "jglow"):
            self.assertIn(token, UI)
        for sel in (".meld.brk", ".meld.tgt", ".meld.new", ".tile.jglow"):
            self.assertIn(sel, css)

    def test_home_menu_four_entries(self):
        # 主目錄四個入口依序：單人模式、多人對戰、新手教學、戰功彪炳；開頁先到主目錄
        idx = [UI.index('data-do="%s"><i' % d) for d in ("solo", "online", "tutorial", "rank")]
        self.assertEqual(idx, sorted(idx))
        for label in ("單人模式", "多人對戰", "新手教學", "戰功彪炳"):
            self.assertIn("<b>%s</b>" % label, UI)
        self.assertTrue(UI.rstrip().endswith("})();"))
        self.assertIn("  showHome();", UI)
        self.assertNotIn("  showSetup(false);\n})();", UI)
        self.assertIn('data-do="home">返回主目錄', UI)              # 單人設定、教學都能回主目錄
        for sec in ("目標", "牌組", "兩種組合", "30 點破冰", "回合流程", "計分"):
            self.assertIn("'%s'" % sec, UI)                        # 新手教學各段
        online = (ROOT / "games/rummikub_online.js").read_text(encoding="utf-8")
        self.assertIn('data-net="home">返回主目錄', online)          # 名字、大廳都能回主目錄
        self.assertIn("if (d === 'rank') return showRank();", UI)  # 戰功彪炳＝單人模式的賽季排行榜
        self.assertIn("open(true)", online)                        # 有沒打完的連線對局：優先回房間

    def test_setup_flow_ice_then_each_bot_level(self):
        self.assertNotIn("BOTS", UI)                       # 不再有全域固定對手表
        i_ice, i_bots = UI.index("第 1 步"), UI.index("第 2 步")
        self.assertLess(i_ice, i_bots)                     # 破冰選擇先於對手難度
        self.assertIn("data-do=\"next\"", UI)
        self.assertIn("data-do=\"back\"", UI)              # 可返回修改
        self.assertIn("C.botsComplete(levels)", UI)        # start 守門：未選完不能開始
        self.assertIn("done === 3 ? '' : 'disabled'", UI)  # 開始鈕未選完停用
        self.assertIn("C.botNames", UI)                    # 名稱單一來源
        for k in ("easy:", "mid:", "hard:", "master:"):
            self.assertIn(k, UI)
        self.assertEqual(UI.count("C.BOT_STAGES.map"), 1)  # 每位的難度選項來自同一份四種難度
        self.assertIn("C.BOT_SEATS[k]", UI)                # 座位固定名顯示在選擇列
        self.assertIn("bots[p - 1]", UI)                   # 每位對手用自己的設定
        self.assertIn("bots: bots.map", UI)                # 存檔記錄混搭

    def test_win_stamp_sound_wiring(self):
        css = (ROOT / "games/rummikub.css").read_text(encoding="utf-8")
        audio = (ROOT / "games/rummikub_audio.js").read_text(encoding="utf-8")
        self.assertIn("A.stampOnLand(", UI)
        self.assertIn("if (mine && A)", UI)                 # 只在勝利蓋章時
        self.assertIn("{ reduce }", UI)
        self.assertIn("stamp:", audio)                      # WebAudio 合成，無外部音檔
        self.assertNotIn(".mp3", audio); self.assertNotIn(".wav'", audio)
        # 落下時機：CSS 動畫 .5s、60% 處落定 = 300ms，與 STAMP_LAND_MS 一致
        self.assertIn("sealin .5s", css); self.assertIn("60%{opacity:1;transform:scale(.92)", css)
        self.assertIn("STAMP_LAND_MS = 300", audio)
        self.assertIn("pointerdown", UI); self.assertIn("A.unlock()", UI)   # 互動後解鎖 AudioContext

    def test_hard_ai_worker_wiring_and_fallbacks(self):
        worker = (ROOT / "games/rummikub_worker.js").read_text(encoding="utf-8")
        self.assertIn("importScripts('rummikub_core.js', 'rummikub_hard.js')", worker)
        self.assertIn("level: 'hard'", UI)
        self.assertIn("new Worker('rummikub_worker.js')", UI)
        self.assertIn("timeLimitMs + 1100", UI)            # 逾時退路（時間盒＋寬限）
        self.assertIn("workerBad = true", UI)              # 不支援／出錯 → 主執行緒退路
        self.assertIn("src=\"rummikub_hard.js\"", PAGE)

    def test_resume_save_is_validated(self):
        for key in ("rk_save", "function loadSave", "function resume", "new Set(all).size !== all.length", "C.isValidMeld"):
            self.assertIn(key, UI)
        self.assertIn("localStorage.removeItem(SAVE)", UI)  # 打完就清掉存檔

    def test_landscape_layout_and_no_horizontal_overflow(self):
        self.assertIn("(orientation:landscape) and (max-height:520px)", CSS)
        self.assertIn("grid-template-areas", CSS)
        self.assertIn("overflow:hidden", CSS)

    def test_contrast_meets_wcag_aa(self):
        def lum(h):
            h = h.lstrip("#")
            r, g, b = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
            f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)

        def ratio(a, b):
            la, lb = sorted((lum(a), lum(b)), reverse=True)
            return (la + 0.05) / (lb + 0.05)

        var = lambda n: re.search(r"--%s:(#[0-9a-fA-F]{6})" % n, CSS).group(1)
        for n in ("c0", "c1", "c2", "c3"):                  # 牌面數字對米白底
            self.assertGreaterEqual(ratio(var(n), var("paper")), 4.5, n)
        self.assertGreaterEqual(ratio(var("ink"), var("bg")), 4.5)
        self.assertGreaterEqual(ratio(var("mut"), "#0f1f18"), 4.5)      # 對手卡、破冰條上的次要文字
        self.assertGreaterEqual(ratio(var("mut"), "#24402f"), 4.5)      # 規則選項（選中底）
        self.assertGreaterEqual(ratio("#2b1700", var("warn")), 4.5)     # 橘底「!」
        self.assertIn("color:#2b1700", CSS)
        self.assertGreaterEqual(ratio("#3a2b00", "#f4c430"), 4.5)       # 黃色「+」
        self.assertGreaterEqual(ratio("#241a10", var("gold")), 4.5)     # 金色主按鈕


if __name__ == "__main__":
    unittest.main()
