"""從 logo.jpg 產生桌面圖示（icons/）。用法：python3 tools/app_icons.py（需要 Pillow）
底色用本站的天藍色，和同一個 logo 的其他鳩特 App（深藍底）在桌面上分得出來。"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
BG, S = (2, 132, 199), 2048
# logo.jpg 裡黑色圓圈的圓心與外半徑，多留一圈白邊
CX, CY, R = 478, 470, 466


def icon(size, ratio):
    """ratio：白色圓盤直徑佔圖示的比例（maskable 的安全區是 80%）"""
    logo = Image.open(ROOT / "logo.jpg").convert("RGB")
    square = Image.new("RGB", (2 * R, 2 * R), "white")
    square.paste(logo, (R - CX, R - CY))
    d = round(S * ratio)
    mask = Image.new("L", (d, d), 0)
    ImageDraw.Draw(mask).ellipse((0, 0, d - 1, d - 1), fill=255)
    out = Image.new("RGB", (S, S), BG)
    out.paste(square.resize((d, d), Image.LANCZOS), ((S - d) // 2, (S - d) // 2), mask)
    return out.resize((size, size), Image.LANCZOS)


if __name__ == "__main__":
    (ROOT / "icons").mkdir(exist_ok=True)
    for name, size, ratio in [("icon-192", 192, .86), ("icon-512", 512, .86), ("icon-maskable-512", 512, .74), ("apple-touch-icon", 180, .86)]:
        icon(size, ratio).save(ROOT / "icons" / f"{name}.png", optimize=True)
