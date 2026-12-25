"""講義插圖產生器：依 SPEC.md 產出黑白 SVG，文字全部轉成向量路徑，並自動檢查版面。

需要 fonttools；字型不放進 repo，用環境變數指定：
  FIG_CJK_REGULAR / FIG_CJK_BOLD   Noto Sans TC 400 / 700（.ttf）
  FIG_SERIF_DIR                    Liberation Serif 所在資料夾（與 Times New Roman 同寬）
"""
import math
import os
from html import escape

from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

W, H, MARGIN, PAD = 400, 300, 8, 8
_SERIF = os.environ.get("FIG_SERIF_DIR", "/usr/share/fonts/truetype/liberation")
_cache = {}


def _font(key):
    if key not in _cache:
        if key in ("cjk", "cjkb"):
            path = os.environ["FIG_CJK_BOLD" if key == "cjkb" else "FIG_CJK_REGULAR"]
        else:
            name = {"r": "Regular", "i": "Italic", "b": "Bold", "bi": "BoldItalic"}[key]
            path = os.path.join(_SERIF, f"LiberationSerif-{name}.ttf")
        f = TTFont(path)
        _cache[key] = (f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm)
    return _cache[key]


def _glyph(ch, style):
    latin = ("b" if "b" in style else "") + ("i" if "i" in style else "") or "r"
    for key in (latin, "cjkb" if "b" in style else "cjk"):
        gs, cmap, upm = _font(key)
        if ord(ch) in cmap:
            return gs, gs[cmap[ord(ch)]], upm
    raise ValueError(f"字型缺字：{ch!r}")


def fmt(v):
    return f"{v:.2f}".rstrip("0").rstrip(".")


class Fig:
    def __init__(self, title, desc):
        self.title, self.desc = title, desc
        self.shapes, self.texts, self.defs = [], [], []
        self.ink = []      # (名稱, 折線點列)：檢查文字有沒有壓到線
        self.labels = []   # (文字, bbox, 所屬框)
        self.boxes = {}
        self.hatch = []    # 網底線段：文字放在網底上必須加白底

    # ---- 圖形 ----
    def _path(self, d, pts, w, name, dash=None):
        extra = f' stroke-dasharray="{dash}"' if dash else ""
        self.shapes.append(f'<path d="{d}" fill="none" stroke="#000" stroke-width="{w}" '
                           f'stroke-linecap="round" stroke-linejoin="round"{extra}/>')
        self.ink.append((name, pts))

    def line(self, *pts, w=1.6, dash=None, close=False, name="線"):
        pts = list(pts) + ([pts[0]] if close else [])
        self._path("M" + "L".join(f"{fmt(x)},{fmt(y)}" for x, y in pts), pts, w, name, dash)

    def arc(self, c, r, a0, a1, w=1.6, name="弧"):
        """以 c 為圓心，從 a0 到 a1（數學角度，度，逆時針為正，y 軸向上）。"""
        n = max(8, int(abs(a1 - a0) / 3))
        pts = [polar(c, r, a0 + (a1 - a0) * k / n) for k in range(n + 1)]
        if abs(a1 - a0) >= 360:
            self.shapes.append(f'<circle cx="{fmt(c[0])}" cy="{fmt(c[1])}" r="{fmt(r)}" '
                               f'fill="none" stroke="#000" stroke-width="{w}"/>')
            self.ink.append((name, pts))
            return
        big, sweep = int(abs(a1 - a0) > 180), int(a1 < a0)
        (x0, y0), (x1, y1) = pts[0], pts[-1]
        self._path(f"M{fmt(x0)},{fmt(y0)}A{fmt(r)},{fmt(r)} 0 {big} {sweep} {fmt(x1)},{fmt(y1)}",
                   pts, w, name)

    def angle(self, v, p, q, r=20, n=1, label=None, gap=5, size=15):
        """角 pvq 的弧：端點落在兩邊上，標籤置於角平分線上。n 為弧數。"""
        a, b = direction(v, p), direction(v, q)
        d = (b - a + 180) % 360 - 180
        for k in range(n):
            self.arc(v, r + 3.5 * k, a, a + d, w=1.2, name="角弧")
        if label:
            _, bb = self._layout(label, size)
            hw, hh = (bb[2] - bb[0]) / 2, (bb[3] - bb[1]) / 2
            ux, uy = math.cos(math.radians(a + d / 2)), -math.sin(math.radians(a + d / 2))
            reach = r + 3.5 * (n - 1) + gap + hw * abs(ux) + hh * abs(uy)
            self.text_center((v[0] + ux * reach, v[1] + uy * reach), label, size)

    def right_angle(self, v, p, q, s=9):
        a, b = math.radians(direction(v, p)), math.radians(direction(v, q))
        A = (v[0] + s * math.cos(a), v[1] - s * math.sin(a))
        B = (v[0] + s * math.cos(b), v[1] - s * math.sin(b))
        self.line(A, (A[0] + B[0] - v[0], A[1] + B[1] - v[1]), B, w=1.2, name="直角記號")

    def dot(self, p, r=3, hollow=False):
        style = ' fill="#fff" stroke="#000" stroke-width="1.4"' if hollow else ""
        self.shapes.append(f'<circle cx="{fmt(p[0])}" cy="{fmt(p[1])}" r="{r}"{style}/>')
        self.ink.append(("點", [(p[0] - r, p[1]), (p[0] + r, p[1])]))

    def ticks(self, p, q, n=1, s=4, t=.5):
        """等長記號：線段 pq 上 n 條短線。"""
        a = math.radians(direction(p, q))
        ux, uy = math.cos(a), -math.sin(a)
        mx, my = on(p, q, t)
        for k in range(n):
            o = (k - (n - 1) / 2) * 3
            x, y = mx + ux * o, my + uy * o
            self.line((x - uy * s, y + ux * s), (x + uy * s, y - ux * s), w=1.2, name="等長記號")

    def axis(self, p, q, s=6):
        """帶箭頭的座標軸，箭頭在 q。"""
        a = math.radians(direction(p, q))
        ux, uy = math.cos(a), -math.sin(a)
        self.line(p, q, w=1.4, name="座標軸")
        self.line((q[0] - s * ux - s * .5 * uy, q[1] - s * uy + s * .5 * ux), q,
                  (q[0] - s * ux + s * .5 * uy, q[1] - s * uy - s * .5 * ux), w=1.4, name="座標軸")

    def fill(self, poly, kind, gap=6):
        """多邊形網底：'/' 或 '\\\\' 斜線、'.' 點。直接算出線段，不用 pattern，避免 Word 不支援。"""
        edges = list(zip(poly, poly[1:] + poly[:1]))
        k = 1 if kind == "/" else -1 if kind == "\\" else 0
        vals = [y + k * x for x, y in poly]
        c = math.floor(min(vals) / gap) * gap + gap / 2
        d = []
        while c < max(vals):
            hit = []
            for (x0, y0), (x1, y1) in edges:
                f0, f1 = y0 + k * x0 - c, y1 + k * x1 - c
                if (f0 < 0) != (f1 < 0):
                    hit.append(on((x0, y0), (x1, y1), f0 / (f0 - f1)))
            hit.sort()
            for p, q in zip(hit[::2], hit[1::2]):
                self.hatch.append((p, q))
                if k:
                    d.append(f"M{fmt(p[0])},{fmt(p[1])}L{fmt(q[0])},{fmt(q[1])}")
                else:
                    x = math.ceil((p[0] + 2) / gap) * gap
                    while x < q[0] - 2:
                        d.append(f"M{fmt(x)},{fmt(c)}h0")
                        x += gap
            c += gap
        self.shapes.append(f'<path d="{"".join(d)}" fill="none" stroke="#000" '
                           f'stroke-width="{.7 if k else 1.4}" stroke-linecap="round"/>')

    def parallel_mark(self, p, q, n=1, s=5):
        """線段 pq 中點的平行記號（n 個箭頭）。"""
        a = math.radians(direction(p, q))
        ux, uy = math.cos(a), -math.sin(a)
        mx, my = (p[0] + q[0]) / 2, (p[1] + q[1]) / 2
        for k in range(n):
            tx, ty = mx + ux * (s / 2 + 5 * k), my + uy * (s / 2 + 5 * k)
            self.line((tx - s * ux - s * uy * .8, ty - s * uy + s * ux * .8), (tx, ty),
                      (tx - s * ux + s * uy * .8, ty - s * uy - s * ux * .8), w=1.2, name="平行記號")

    def box(self, name, x, y, w, h):
        self.boxes[name] = (x, y, x + w, y + h)
        self.shapes.append(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="3" '
                           'fill="#fff" stroke="#000" stroke-width="1.2"/>')

    # ---- 文字（一律轉路徑）----
    def _layout(self, runs, size):
        """runs: 字串或 [(文字, 樣式)]。樣式字母：i 斜體 b 粗體 o 上劃線 a 弧帽 s 上標 u 下標。"""
        if isinstance(runs, str):
            runs = [(runs, "")]
        out, x, bb = [], 0.0, [1e9, 1e9, -1e9, -1e9]

        def grow(x0, y0, x1, y1):
            bb[:] = [min(bb[0], x0), min(bb[1], y0), max(bb[2], x1), max(bb[3], y1)]

        for text, style in runs:
            sz = size * (.65 if "s" in style or "u" in style else 1)
            dy = -size * .36 if "s" in style else size * .16 if "u" in style else 0
            rx0, rx1, rtop = 1e9, -1e9, 1e9
            for ch in text:
                gs, g, upm = _glyph(ch, style)
                k = sz / upm
                pen, bp = SVGPathPen(gs, ntos=fmt), BoundsPen(gs)
                t = (k, 0, 0, -k, x, dy)
                g.draw(TransformPen(pen, t))
                g.draw(TransformPen(bp, t))
                if bp.bounds:
                    x0, y0, x1, y1 = bp.bounds
                    grow(x0, y0, x1, y1)
                    rx0, rx1, rtop = min(rx0, x0), max(rx1, x1), min(rtop, y0)
                    out.append(f'<path d="{pen.getCommands()}"/>')
                x += g.width * k
            if "o" in style:      # 上劃線：左右端對齊字身墨色範圍
                y = rtop - 2.2
                out.append(f'<path d="M{fmt(rx0)},{fmt(y)}H{fmt(rx1)}" stroke="#000" stroke-width="1"/>')
                grow(rx0, y - .5, rx1, y)
            if "a" in style:      # 弧帽：同上，中央拱起
                y = rtop - 1.8
                out.append(f'<path d="M{fmt(rx0)},{fmt(y)}Q{fmt((rx0 + rx1) / 2)},{fmt(y - 7)} '
                           f'{fmt(rx1)},{fmt(y)}" fill="none" stroke="#000" stroke-width="1"/>')
                grow(rx0, y - 4, rx1, y)
        return out, bb

    def text(self, x, y, runs, size=12, anchor="start", box=None, bg=False):
        """基線在 y；anchor 依實際墨色寬度對齊。"""
        parts, bb = self._layout(runs, size)
        ox = {"start": x - bb[0], "middle": x - (bb[0] + bb[2]) / 2, "end": x - bb[2]}[anchor]
        plain = runs if isinstance(runs, str) else "".join(t for t, _ in runs)
        if bg:   # 白底，蓋掉後面的網底
            self.texts.append(f'<rect x="{fmt(bb[0] + ox - 2.5)}" y="{fmt(bb[1] + y - 2.5)}" '
                              f'width="{fmt(bb[2] - bb[0] + 5)}" height="{fmt(bb[3] - bb[1] + 5)}" fill="#fff"/>')
        self.texts.append(f'<g transform="translate({fmt(ox)} {fmt(y)})" '
                          f'aria-label="{escape(plain, True)}">{"".join(parts)}</g>')
        self.labels.append((plain, (bb[0] + ox, bb[1] + y, bb[2] + ox, bb[3] + y), box, bg))

    def text_center(self, c, runs, size=15, box=None, bg=False):
        _, bb = self._layout(runs, size)
        self.text(c[0], c[1] - (bb[1] + bb[3]) / 2, runs, size, "middle", box, bg)

    def frac(self, x, y, num, den, size=12, box=None):
        """分數，左緣 x、分數線在 y；回傳右緣。"""
        w = max(b[2] - b[0] for b in (self._layout(num, size)[1], self._layout(den, size)[1])) + 4
        self.text(x + w / 2, y - 4, num, size, "middle", box)
        dtop = self._layout(den, size)[1][1]
        self.text(x + w / 2, y + 4 - dtop, den, size, "middle", box)
        self.line((x, y), (x + w, y), w=1, name="分數線")
        return x + w

    # ---- 檢查與輸出 ----
    def problems(self):
        out = []
        for i, (t, b, box, bg) in enumerate(self.labels):
            lim = (MARGIN, MARGIN, W - MARGIN, H - MARGIN)
            if box:
                bx = self.boxes[box]
                lim = (bx[0] + PAD, bx[1] + PAD, bx[2] - PAD, bx[3] - PAD)
            if b[0] < lim[0] - .01 or b[1] < lim[1] - .01 or b[2] > lim[2] + .01 or b[3] > lim[3] + .01:
                out.append(f"「{t}」超出{'說明框' if box else '畫布'}安全範圍")
            for u, c, _, _ in self.labels[i + 1:]:
                if b[0] < c[2] and c[0] < b[2] and b[1] < c[3] and c[1] < b[3]:
                    out.append(f"「{t}」與「{u}」重疊")
            for name, pts in self.ink:
                if any(_hits(p, q, b) for p, q in zip(pts, pts[1:])):
                    out.append(f"「{t}」壓到{name}")
            if not bg and any(_hits(p, q, b) for p, q in self.hatch):
                out.append(f"「{t}」壓到網底")
            if not box:
                for bn, c in self.boxes.items():
                    if b[0] < c[2] and c[0] < b[2] and b[1] < c[3] and c[1] < b[3]:
                        out.append(f"「{t}」壓到說明框 {bn}")
        for name, pts in self.ink:
            if any(not (0 <= x <= W and 0 <= y <= H) for x, y in pts):
                out.append(f"{name}超出畫布")
        return out

    def save(self, path):
        bad = self.problems()
        if bad:
            raise SystemExit(f"{path} 未通過檢查：\n  " + "\n  ".join(bad))
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" '
               f'role="img">\n<title>{escape(self.title)}</title>\n<desc>{escape(self.desc)}</desc>\n'
               f'<rect width="{W}" height="{H}" fill="#fff"/>\n' + "\n".join(self.shapes + self.texts)
               + "\n</svg>\n")
        assert "<text" not in svg
        with open(path, "w", encoding="utf-8") as f:
            f.write(svg)
        print("通過", path)


def polar(c, r, deg):
    a = math.radians(deg)
    return c[0] + r * math.cos(a), c[1] - r * math.sin(a)


def direction(p, q):
    return math.degrees(math.atan2(p[1] - q[1], q[0] - p[0]))


def on(p, q, t):
    return p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t


def _hits(p, q, b):
    """線段 pq 是否穿過矩形 b（Liang–Barsky）。"""
    t0, t1, dx, dy = 0.0, 1.0, q[0] - p[0], q[1] - p[1]
    for d, lo, hi, s in ((dx, b[0], b[2], p[0]), (dy, b[1], b[3], p[1])):
        if d == 0:
            if s < lo or s > hi:
                return False
            continue
        a, c = sorted(((lo - s) / d, (hi - s) / d))
        t0, t1 = max(t0, a), min(t1, c)
        if t0 > t1:
            return False
    return True
