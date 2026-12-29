"""把 FluffyStuff 的麻將牌面（公眾領域 CC0）整理成 games/riichi_tiles.js：去掉編輯器資料、用不到的定義與多餘小數，圖形不變。

用法：
    git clone https://github.com/FluffyStuff/riichi-mahjong-tiles /tmp/tiles && git -C /tmp/tiles checkout 26e127b
    python tools/riichi_tiles.py /tmp/tiles/Regular
一筒、一索用鳩特自己畫的（games/riichi_tiles_jutor.js），這裡不輸出。白板（z5）原圖是空白的，細框由 riichi.css 畫；赤五原圖就有紅色加小圓點，色弱也能分辨。
"""
import json
import pathlib
import re
import sys
import xml.etree.ElementTree as ET

SVG = "http://www.w3.org/2000/svg"
XLINK = "{http://www.w3.org/1999/xlink}href"
HONORS = {"z1": "Ton", "z2": "Nan", "z3": "Shaa", "z4": "Pei", "z6": "Hatsu", "z7": "Chun"}
FILES = {**{f"{s}{n}": f"{name}{n}" for s, name in (("m", "Man"), ("p", "Pin"), ("s", "Sou")) for n in range(1, 10) if f"{s}{n}" not in ("p1", "s1")},
         **{f"{s}0": f"{name}5-Dora" for s, name in (("m", "Man"), ("p", "Pin"), ("s", "Sou"))}, **HONORS}
KEEP = {"fill", "fill-rule", "fill-opacity", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "stroke-opacity", "stroke-dasharray", "opacity", "stop-color", "stop-opacity", "display"}
DEFAULT = {"fill-opacity": "1", "stroke-opacity": "1", "opacity": "1", "stroke": "none", "stroke-dasharray": "none", "stroke-miterlimit": "4", "stroke-linecap": "butt", "stroke-linejoin": "miter", "fill-rule": "nonzero", "display": "inline", "stop-opacity": "1"}
NUM = re.compile(r"-?\d*\.?\d+(?:e[-+]?\d+)?", re.I)


def short(m):
    v = f"{float(m.group()):.2f}".rstrip("0").rstrip(".")
    v = re.sub(r"^(-?)0\.", r"\1.", v)
    return "0" if v in ("", "-0", "-") else v


def numbers(text):
    text = NUM.sub(lambda m: " " + short(m), text)
    text = re.sub(r"[\s,]+", " ", text)
    text = re.sub(r" ?([a-zA-Z]) ?", r"\1", text)
    return text.replace(" -", "-").strip()


def clean(el):
    for child in list(el):
        tag = child.tag if isinstance(child.tag, str) else ""
        if not tag.startswith("{" + SVG + "}") or tag.endswith("}metadata"):
            el.remove(child)
        else:
            clean(child)
    style = dict(p.split(":", 1) for p in el.attrib.pop("style", "").split(";") if ":" in p)
    style = {k.strip(): v.strip() for k, v in style.items()}
    for k in list(el.attrib):
        if k.startswith("{") and k != XLINK:
            del el.attrib[k]
    for k, v in style.items():
        if k in KEEP:
            el.set(k, v)
    if el.get("stroke", "none") == "none":
        for k in [k for k in el.attrib if k.startswith("stroke-")]:
            del el.attrib[k]
    for k, v in DEFAULT.items():
        if el.get(k) == v and k != "stroke":
            del el.attrib[k]
    if el.get("stroke") == "none":
        del el.attrib["stroke"]
    if el.get("d"):
        el.set("d", numbers(el.get("d")))


def convert(path):
    root = ET.parse(path).getroot()
    clean(root)
    while True:                                   # 刪掉沒有人引用的定義與編號
        text = ET.tostring(root, encoding="unicode")
        used = set(re.findall(r"url\(#([^)]+)\)", text)) | {h[1:] for h in re.findall(r'href="(#[^"]+)"', text)}
        removed = False
        for parent in root.iter():
            for child in list(parent):
                if parent.tag.endswith("}defs") and child.get("id") not in used:
                    parent.remove(child)
                    removed = True
                elif child.tag.endswith("}defs") and not len(child):
                    parent.remove(child)
                    removed = True
                elif child.tag.endswith("}g") and not len(child):
                    parent.remove(child)
                    removed = True
        if not removed:
            break
    for el in root.iter():
        if el.get("id") not in used:
            el.attrib.pop("id", None)
    for k in ("width", "height", "version"):
        root.attrib.pop(k, None)
    ET.register_namespace("", SVG)
    ET.register_namespace("xlink", XLINK[1:-5])
    return re.sub(r">\s+<", "><", ET.tostring(root, encoding="unicode")).replace(" />", "/>").strip()


def main():
    src = pathlib.Path(sys.argv[1])
    out = pathlib.Path(__file__).resolve().parents[1] / "games/riichi_tiles.js"
    tiles = {k: convert(src / f"{v}.svg") for k, v in FILES.items()}
    head = ("/* 日式麻將牌面（向量圖）。作者 FluffyStuff，公眾領域（CC0）；出處 https://github.com/FluffyStuff/riichi-mahjong-tiles（commit 26e127b）。\n"
            "   由 tools/riichi_tiles.py 產生，請勿手改。鍵：m 萬、p 筒、s 索（0＝赤五）、z1～z7＝東南西北白發中（白板沒有圖；一筒 p1、一索 s1 用鳩特自己畫的，在 riichi_tiles_jutor.js）。 */\n")
    out.write_text(head + "(function (root) {\n  const T = " + json.dumps(tiles, ensure_ascii=False, separators=(",\n", ":")) +
                   ";\n  if (typeof module === 'object' && module.exports) module.exports = T; else root.RiichiTiles = T;\n})(typeof self !== 'undefined' ? self : globalThis);\n", encoding="utf-8")
    print(len(tiles), "張，", out.stat().st_size, "位元組")


if __name__ == "__main__":
    main()
