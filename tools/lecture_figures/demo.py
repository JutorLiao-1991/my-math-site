"""規範示範圖：用 batch1 的 02、03 兩題重畫，對照 SPEC.md。不是批次 2 的草圖。"""
import os
from figlib import Fig, on, polar

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "demo")
I, BI = "i", "bi"


def circle():
    f = Fig("圓心角與圓周角關係", "圓 O 上 A、B、P 三點；圓周角 APB 為 x，圓心角 AOB 為 2x，同對劣弧 AB。")
    O, R = (132, 158), 92
    P, A, B = polar(O, R, 108), polar(O, R, 225), polar(O, R, -35)
    f.text(20, 28, [("圓心角與圓周角關係", "b")], 14)
    f.arc(O, R, 0, 360, w=1.8, name="圓")
    f.arc(O, R, 225, 325, w=3.4, name="劣弧")
    f.line(A, P, B)
    f.line(A, O, B)
    for p in (O, P, A, B):
        f.dot(p)
    f.angle(P, A, B, r=24, label=[("x", I)])
    f.angle(O, A, B, r=18, n=2, label=[("2", ""), ("x", I)])
    f.text_center((O[0] - 14, O[1] - 6), [("O", BI)])
    for name, p in (("P", P), ("A", A), ("B", B)):
        f.text_center(on(O, p, 1 + 15 / R), [(name, BI)])
    f.text(O[0], 279, [("所對劣弧 ", ""), ("AB", "ia")], 12, "middle")
    f.box("說明", 250, 78, 140, 142)
    f.text(262, 102, [("同對一弧時", "b")], 12, box="說明")
    f.text(262, 128, [("圓心角 ∠", ""), ("AOB", I), (" = 2", ""), ("x", I)], 12, box="說明")
    f.text(262, 152, [("圓周角 ∠", ""), ("APB", I), (" = ", ""), ("x", I)], 12, box="說明")
    f.line((260, 168), (380, 168), w=.8, dash="3,2", name="分隔線")
    f.text(320, 196, [("∠", "b"), ("AOB", BI), (" = 2∠", "b"), ("APB", BI)], 13, "middle", "說明")
    f.save(f"{OUT}/demo-circle-angle.svg")


def similar():
    f = Fig("平行線截相似三角形", "三角形 ABC 中，D、E 分別在 AB、AC 上，DE 平行 BC，對應邊成比例。")
    A, B, C = (128, 66), (36, 262), (236, 262)
    D, E = on(A, B, .46), on(A, C, .46)
    f.text(20, 28, [("平行線截相似三角形（", "b"), ("AA", "b"), (" 相似）", "b")], 14)
    f.line(A, B, C, w=1.8, close=True)
    f.line(D, E, w=1.8)
    f.parallel_mark(D, E)
    f.parallel_mark(B, C)
    f.angle(D, A, E, r=15)
    f.angle(B, A, C, r=15)
    f.angle(E, A, D, r=12, n=2)
    f.angle(C, A, B, r=12, n=2)
    for n, p, q in (("A", A, (0, -13)), ("B", B, (-13, 6)), ("C", C, (13, 6)),
                    ("D", D, (-14, 0)), ("E", E, (14, 0))):
        f.text_center((p[0] + q[0], p[1] + q[1]), [(n, BI)])
    f.box("說明", 262, 62, 128, 190)
    f.text(272, 86, [("已知條件", "b")], 12, box="說明")
    f.text(272, 108, [("DE", "io"), (" ∥ ", ""), ("BC", "io")], 13, box="說明")
    f.text(272, 138, [("相似性質", "b")], 12, box="說明")
    f.text(272, 159, [("△", ""), ("ADE", I), (" ～ △", ""), ("ABC", I)], 12.5, box="說明")
    f.text(272, 188, [("對應邊成比例", "b")], 12, box="說明")
    x = 272
    for k, (a, b) in enumerate((("AD", "AB"), ("AE", "AC"), ("DE", "BC"))):
        if k:
            f.text(x + 4, 222, "=", 12, box="說明")
            x += 14
        x = f.frac(x, 218, [(a, "io")], [(b, "io")], 12, "說明")
    f.save(f"{OUT}/demo-similar-triangles.svg")


circle()
similar()
