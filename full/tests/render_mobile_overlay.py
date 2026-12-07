"""Render the mobile-scene title overlay as a transparent PNG (drawtext-free fallback).
Used when the local ffmpeg has no libfreetype (no drawtext filter). Equivalent geometry to the
drawtext filter chain in render_final_showcase.mjs: same box, fonts, colours and positions."""
import json, sys
from PIL import Image, ImageDraw, ImageFont

storyboard, out_path, font_path = sys.argv[1], sys.argv[2], sys.argv[3]
spec = json.load(open(storyboard, encoding="utf-8"))["mobileOverlay"]
W, H = 1920, 1080
img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
# The gold frame around the phone (same box as the drawbox filter).
d.rectangle([725, 78, 725 + 470, 78 + 924], outline=(0xc9, 0xa4, 0x5c), width=2)
def font(size):
    for cand in (font_path, "/System/Library/Fonts/Hiragino Sans GB.ttc", "/System/Library/Fonts/STHeiti Medium.ttc",
                 "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc"):
        try:
            return ImageFont.truetype(cand, size)
        except OSError:
            continue
    raise SystemExit("no CJK font available")
def text(x, y, s, size, rgb):
    d.text((x, y), s, font=font(size), fill=rgb)
text(150, 330, spec["leftTitle"], 58, (0xec, 0xd0, 0x8e))
text(150, 420, spec["leftSubtitle"], 40, (255, 255, 255))
text(1250, 350, spec["rightTitle"], 36, (0xc5, 0xd1, 0xdc))
text(1250, 420, spec["rightSubtitle"], 32, (0xc5, 0xd1, 0xdc))
img.save(out_path)
print(out_path)
