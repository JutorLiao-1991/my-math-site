#!/usr/bin/env python3
"""重新產生 games/fonts/iansui-rummikub.woff2（鳩特拉密標題／結算用的芫荽字體子集）。
用法：改了遊戲標題或結算文字後，把用到的字補進 CHARS，再執行
  pip install fonttools brotli && npm pack @fontsource/iansui && tar xzf fontsource-iansui-*.tgz
  python3 tools/rummikub_font.py package/files   （參數是解開後的 files 資料夾）
字體：Iansui 芫荽，SIL Open Font License 1.1（授權全文在 games/fonts/iansui_LICENSE.txt）。"""
import glob, os, sys, tempfile
from fontTools.ttLib import TTFont
from fontTools import subset
from fontTools.merge import Merger

CHARS = "鳩特拉密數理規則你贏了獲勝幼年小青成廖負和局"
OUT = os.path.join(os.path.dirname(__file__), "..", "games", "fonts", "iansui-rummikub.woff2")


def main(src):
    need, found, parts = set(map(ord, CHARS)), set(), []
    tmp = tempfile.mkdtemp()
    for f in sorted(glob.glob(os.path.join(src, "iansui-*-400-normal.woff2"))):
        font = TTFont(f)
        have = sorted(c for c in need if c in font.getBestCmap() and c not in found)
        if not have:
            continue
        found.update(have)
        opts = subset.Options(); opts.flavor = "woff2"; opts.layout_features = ["*"]
        ss = subset.Subsetter(opts); ss.populate(unicodes=have); ss.subset(font)
        p = os.path.join(tmp, os.path.basename(f)); font.save(p); parts.append(p)
    miss = need - found
    if miss:
        sys.exit("字體裡沒有：" + "".join(map(chr, sorted(miss))))
    m = Merger().merge(parts); m.flavor = "woff2"; m.save(OUT)
    print("寫出", os.path.abspath(OUT), os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main(sys.argv[1])
