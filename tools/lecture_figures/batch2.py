"""批次 2 草圖（6 張，另有 02、04 學生版）。選題理由見 batch2/README.md。"""
import os
from figlib import Fig, on, polar

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "batch2")
I, B, BI = "i", "b", "bi"


def title(f, s):
    f.text(20, 28, [(s, B)], 14)


def congruence():
    f = Fig("三角形全等性質", "五組全等三角形，分別以記號標出 SSS、SAS、ASA、AAS、RHS 所需的相等邊角；AAA 與 SSA 不能判定全等。")
    title(f, "三角形全等性質")
    cells = [("SSS", "三邊"), ("SAS", "兩邊夾角"), ("ASA", "兩角夾邊"),
             ("AAS", "兩角一對邊"), ("RHS", "斜邊與一股")]
    for k, (name, note) in enumerate(cells):
        x0, y0 = 12 + 128 * (k % 3), 46 + 122 * (k // 3)
        f.box(name, x0, y0, 120, 114)
        f.text(x0 + 10, y0 + 21, [(name, B)], 13, box=name)
        f.text(x0 + 110, y0 + 21, note, 11.5, "end", name)
        for dx in (10, 65):
            p, q = (x0 + dx, y0 + 96), (x0 + dx + 45, y0 + 96)
            a = (x0 + dx + (0 if name == "RHS" else 15), y0 + 42)
            f.line(a, p, q, close=True)
            if name == "SSS":
                f.ticks(a, p, 1), f.ticks(p, q, 2), f.ticks(a, q, 3)
            elif name == "SAS":
                f.ticks(a, p, 1), f.angle(p, a, q, r=10), f.ticks(p, q, 2)
            elif name == "ASA":
                f.angle(p, a, q, r=10), f.ticks(p, q, 1), f.angle(q, a, p, r=9, n=2)
            elif name == "AAS":
                f.angle(a, p, q, r=11), f.angle(p, a, q, r=8, n=2), f.ticks(p, q, 1, t=.62)
            else:
                f.right_angle(p, a, q, 8), f.ticks(a, q, 1), f.ticks(p, q, 2)
    f.box("注意", 268, 168, 120, 114)
    f.text(328, 197, [("注意", B)], 13, "middle", "注意")
    f.text(328, 227, [("AAA", B), ("、", ""), ("SSA", B)], 13, "middle", "注意")
    f.text(328, 253, "不能判定全等", 12, "middle", "注意")
    f.save(f"{OUT}/batch2-01-triangle-congruence-draft.svg")


def right_circumcenter(student=False):
    f = Fig("直角三角形的外心", "直角三角形 ABC，C 為直角，O 為外心，畫出外接圓。" if student else
            "直角三角形 ABC，C 為直角，外心 O 是斜邊 AB 的中點，OA、OB、OC 都是外接圓半徑。")
    title(f, "直角三角形的外心")
    O, R = (200 if student else 124, 164), 92
    A, D, C = polar(O, R, 125), polar(O, R, -55), polar(O, R, 235)
    f.arc(O, R, 0, 360, w=1.4, name="外接圓")
    f.line(A, C, D, w=1.8, close=True)
    f.line(O, C, w=1.2, dash="5,4")
    f.right_angle(C, A, D)
    if not student:   # 等長記號等於寫出「斜邊中點」
        for p in (A, D, C):
            f.ticks(O, p)
    for n, p in (("A", A), ("B", D), ("C", C)):
        f.dot(p)
        f.text_center(on(O, p, 1 + 14 / R), [(n, BI)])
    f.dot(O)
    f.text_center((O[0] + 14, O[1] - 5), [("O", BI)])
    if student:
        f.save(f"{OUT}/batch2-02-right-triangle-circumcenter-student-draft.svg")
        return
    f.box("說明", 250, 78, 140, 158)
    f.text(262, 102, [("外心 ", B), ("O", BI), (" 的位置", B)], 12, box="說明")
    f.text(262, 124, "斜邊的中點", 12, box="說明")
    f.line((260, 138), (380, 138), w=.8, dash="3,2", name="分隔線")
    f.text(262, 160, [("到三頂點等距離", B)], 12, box="說明")
    f.text(262, 184, [("OA", "io"), (" = ", ""), ("OB", "io"), (" = ", ""), ("OC", "io")], 13, box="說明")
    f.text(262, 215, "半徑 =", 12, box="說明")
    x = f.frac(303, 211, "1", "2", 12, "說明")
    f.text(x + 4, 215, [("AB", "io")], 13, box="說明")
    f.save(f"{OUT}/batch2-02-right-triangle-circumcenter-draft.svg")


def two_cases():
    f = Fig("外心角度的兩種可能", "O 為三角形 ABC 的外心，角 AOB 為 130 度。C 在優弧上時角 ACB 為 65 度，C 在劣弧上時為 115 度，兩者相加 180 度。")
    f.text(20, 28, [("外心角度的兩種可能（∠", B), ("AOB", BI), (" = 130°）", B)], 14)
    R = 74
    for cx, deg, ang, cap in ((102, 75, "65°", "銳角"), (298, 285, "115°", "鈍角")):
        O = (cx, 134)
        P, Q, C = polar(O, R, 205), polar(O, R, 335), polar(O, R, deg)
        f.arc(O, R, 0, 360, w=1.4, name="圓")
        f.line(P, C, Q, w=1.8, close=True)
        f.line(P, O, Q, w=1.2, dash="5,4")
        f.angle(O, P, Q, r=7, label="130°", gap=2.5, size=11.5)
        f.angle(C, P, Q, r=13, label=[(ang, B)], gap=4, size=12)
        for p in (O, P, Q, C):
            f.dot(p, 2.6)
        f.text_center((O[0] - (0 if deg == 285 else 5), O[1] - 12), [("O", BI)], 14)
        for n, p in (("A", P), ("B", Q), ("C", C)):
            f.text_center(on(O, p, 1 + 13 / R), [(n, BI)], 14)
        f.text(cx, 242, [("∠", ""), ("C", I), (f" 為{cap}：{ang}", "")], 12, "middle")
    f.box("說明", 60, 254, 280, 34)
    f.text(200, 275, [("沒說是哪一種，兩個答案都要寫；相加 = 180°", B)], 12, "middle", "說明")
    f.save(f"{OUT}/batch2-03-circumcenter-two-cases-draft.svg")


def completing_square(student=False):
    f = Fig("配方法的面積圖", "邊長 x 的正方形加上兩塊 3 乘 x 的長方形，右下角缺一塊，學生填寫要補多少。" if student else
            "邊長 x 的正方形加上兩塊 3 乘 x 的長方形，補上邊長 3 的小正方形，拼成邊長 x+3 的大正方形。")
    title(f, "配方法：補一塊，拼成大正方形")
    x0, y0, a, b = (123, 66, 118, 50) if student else (48, 78, 118, 50)
    xs, ys = (x0, x0 + a, x0 + a + b), (y0, y0 + a, y0 + a + b)

    def rect(i, j):
        return [(xs[i], ys[j]), (xs[i + 1], ys[j]), (xs[i + 1], ys[j + 1]), (xs[i], ys[j + 1])]
    f.fill(rect(1, 0), "/")
    f.fill(rect(0, 1), "/")
    if not student:
        f.fill(rect(1, 1), ".")
    f.line((xs[1], ys[2]), (xs[0], ys[2]), (xs[0], ys[0]), (xs[2], ys[0]), (xs[2], ys[1]), w=1.8)
    f.line((xs[1], ys[0]), (xs[1], ys[2]), w=1.8)
    f.line((xs[0], ys[1]), (xs[2], ys[1]), w=1.8)
    f.line((xs[2], ys[1]), (xs[2], ys[2]), (xs[1], ys[2]), w=1.8, dash="5,4")
    f.text_center((x0 + a / 2, y0 + a / 2), [("x", I), ("2", "s")], 17)
    f.text_center((xs[1] + b / 2, y0 + a / 2), [("3", ""), ("x", I)], 15, bg=True)
    f.text_center((x0 + a / 2, ys[1] + b / 2), [("3", ""), ("x", I)], 15, bg=True)
    f.text_center((xs[1] + b / 2, ys[1] + b / 2), "？" if student else "9", 15, bg=True)
    f.text_center((x0 + a / 2, y0 - 12), [("x", I)])
    f.text_center((xs[1] + b / 2, y0 - 12), "3")
    f.text_center((x0 - 14, y0 + a / 2), [("x", I)])
    f.text_center((x0 - 14, ys[1] + b / 2), "3")
    if student:
        f.text(207, 270, [("x", I), ("2", "s"), (" + 6", ""), ("x", I), (" + ＿＿ = (", ""), ("x", I),
                          (" + ＿＿)", ""), ("2", "s")], 15, "middle")
        f.save(f"{OUT}/batch2-04-completing-the-square-student-draft.svg")
        return
    f.box("說明", 246, 72, 144, 180)
    f.text(258, 96, [("例：", B), ("x", BI), ("2", "sb"), (" + 6", B), ("x", BI)], 13, box="說明")
    f.text(258, 122, [("① 6", ""), ("x", I), (" 平分成兩塊 3", ""), ("x", I)], 12, box="說明")
    f.text(258, 146, "② 右下角缺一塊", 12, box="說明")
    f.text(258, 170, [("③ 補上 3", ""), ("2", "s"), (" = 9", "")], 12, box="說明")
    f.line((256, 184), (380, 184), w=.8, dash="3,2", name="分隔線")
    f.text(258, 210, [("x", BI), ("2", "sb"), (" + 6", B), ("x", BI), (" + 9", B)], 13, box="說明")
    f.text(258, 235, [("= (", B), ("x", BI), (" + 3)", B), ("2", "sb")], 13, box="說明")
    f.save(f"{OUT}/batch2-04-completing-the-square-draft.svg")


def pie_to_bar():
    f = Fig("圓形圖與相對次數", "上學方式圓形圖的圓心角 72、144、108、36 度，換算成相對次數 20%、40%、30%、10% 的長條圖。")
    title(f, "圓形圖換成相對次數長條圖（上學方式）")
    data = [("步行", 72, "/"), ("公車", 144, None), ("接送", 108, "\\"), ("其他", 36, ".")]
    assert sum(d for _, d, _ in data) == 360
    O, R, at = (92, 142), 74, 90
    f.axis((222, 212), (222, 62))
    f.line((222, 212), (390, 212), w=1.4, name="座標軸")
    f.text(222, 54, "相對次數（%）", 11.5, "middle")
    for v in range(0, 41, 10):
        y = 212 - 3.2 * v
        if v:
            f.line((219, y), (225, y), w=1.1, name="刻度")
        f.text(215, y + 4, str(v), 11.5, "end")
    for k, (name, deg, pat) in enumerate(data):
        pts = [O] + [polar(O, R, at - deg * j / 40) for j in range(41)]
        pct = deg / 3.6
        x = 234 + 39 * k
        bar = [(x, 212), (x, 212 - 3.2 * pct), (x + 26, 212 - 3.2 * pct), (x + 26, 212)]
        if pat:
            f.fill(pts, pat)
            f.fill(bar, pat)
        f.line(O, polar(O, R, at), w=1.4, name="半徑")
        f.line(*bar, w=1.6)
        f.text(x + 13, 228, name, 11.5, "middle")
        f.text(x + 13, 212 - 3.2 * pct - 5, f"{pct:.0f}%", 11.5, "middle")
        mid = at - deg / 2
        if deg > 40:
            c = polar(O, R * .6, mid)
            f.text_center((c[0], c[1] - 7.5), name, 11.5, bg=bool(pat))
            f.text_center((c[0], c[1] + 7.5), f"{deg}°", 11.5, bg=bool(pat))
        else:
            c = polar(O, R + 14, mid)
            f.text_center((c[0] - 7, c[1] - 14), name, 11.5)
            f.text_center((c[0] - 7, c[1] - 0.5), f"{deg}°", 11.5)
        at -= deg
    f.arc(O, R, 0, 360, w=1.8, name="圓周")
    f.box("說明", 12, 240, 376, 50)
    f.text(24, 269, [("相對次數 =", B)], 12, box="說明")
    x = f.frac(90, 265, "圓心角", "360°", 11.5, "說明")
    f.text(x + 5, 269, "× 100%", 12, box="說明")
    f.text(210, 269, "例：公車", 12, box="說明")
    x = f.frac(262, 265, "144", "360", 11.5, "說明")
    f.text(x + 5, 269, "× 100% = 40%", 12, box="說明")
    f.save(f"{OUT}/batch2-05-pie-to-relative-frequency-draft.svg")


def two_lines():
    f = Fig("比較兩條累積次數折線圖", "甲班每月累積借書 10、20、30、45、60 冊，乙班 5、15、40、50、55 冊；乙班 3 月增加 25 冊最多。")
    title(f, "比較兩條累積次數折線圖")
    X, Y = (lambda m: 24 + 40 * m), (lambda v: 254 - 3 * v)
    f.axis((40, 254), (40, 56))
    f.line((40, 254), (238, 254), w=1.4, name="座標軸")
    f.text(48, 60, "累積冊數（冊）", 11.5)
    for v in range(0, 61, 10):
        if v:
            f.line((37, Y(v)), (43, Y(v)), w=1.1, name="刻度")
        f.text(33, Y(v) + 4, str(v), 11.5, "end")
    for m in range(1, 6):
        f.line((X(m), 251), (X(m), 257), w=1.1, name="刻度")
        f.text(X(m), 272, f"{m}月", 11.5, "middle")
    jia, yi = [10, 20, 30, 45, 60], [5, 15, 40, 50, 55]
    f.line((X(2), Y(15)), (X(3), Y(15)), (X(3), Y(40)), w=1.2, dash="2,3", name="增量線")
    f.text(X(3) + 5, Y(15) - 5, [("+25", B)], 12)
    for vals, dash, name, dy in ((jia, None, "甲班", 0), (yi, "6,4", "乙班", 8)):
        pts = [(X(m + 1), Y(v)) for m, v in enumerate(vals)]
        f.line(*pts, w=2, dash=dash, name=name + "折線")
        for p in pts:
            f.dot(p, 3.2, hollow=bool(dash))
        f.text(pts[-1][0] + 8, pts[-1][1] + 4 + dy, name, 11.5)
    f.box("說明", 264, 74, 126, 182)
    f.text(274, 98, [("點的高度", B)], 12, box="說明")
    f.text(274, 117, "到那個月的總數", 12, box="說明")
    f.text(274, 143, [("單月增加", B)], 12, box="說明")
    f.text(274, 162, "本月 − 上個月", 12, box="說明")
    f.text(274, 181, "線段越陡，增加越多", 11.5, box="說明")
    f.line((272, 194), (382, 194), w=.8, dash="3,2", name="分隔線")
    f.text(274, 216, [("乙班 3 月最多", B)], 12, box="說明")
    f.text(274, 238, "40 − 15 = 25（冊）", 12, box="說明")
    f.save(f"{OUT}/batch2-06-compare-cumulative-lines-draft.svg")


if __name__ == "__main__":
    bad = 0
    for fn in (congruence, right_circumcenter, lambda: right_circumcenter(True), two_cases,
               completing_square, lambda: completing_square(True), pie_to_bar, two_lines):
        try:
            fn()
        except SystemExit as e:
            bad += 1
            print(e)
    raise SystemExit(bad)
