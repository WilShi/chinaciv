"""Render SRT cues as transparent PNG overlays (an ASS/drawtext-free burn-in path).

Used when ffmpeg has no libass. Each cue becomes one RGBA frame the size of the video; the
compositor overlays it for the cue's time range. Styling mirrors the accepted ASS look:
bold CJK text with a dark outline over a translucent bar near the bottom of the frame."""
import json, re, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

srt_path, out_dir, font_hint = sys.argv[1], sys.argv[2], (sys.argv[3] if len(sys.argv) > 3 else "")
W, H = 1920, 1080
SIZE, OUTLINE, MARGIN_BOTTOM, BAR_PAD = 44, 4, 64, 18
out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)

def load_font(size, bold=False):
    cands = [font_hint] if font_hint else []
    cands += [
        "/System/Library/Fonts/Hiragino Sans GB.ttc",
        "/System/Library/Fonts/STHeiti Medium.ttc" if bold else "/System/Library/Fonts/STHeiti Light.ttc",
        "/System/Library/Fonts/PingFang.ttc",
        "/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
    ]
    for c in cands:
        try:
            return ImageFont.truetype(c, size, index=0)
        except (OSError, IndexError):
            continue
    raise SystemExit("no CJK font available for subtitles")

def ts(s):
    h, m, rest = s.split(":")
    sec, ms = rest.replace(",", ".").split(".")
    return int(h) * 3600 + int(m) * 60 + int(sec) + int(ms) / 1000

text = Path(srt_path).read_text(encoding="utf-8").strip()
blocks = re.split(r"\n\s*\n", text)
cues = []
for b in blocks:
    lines = b.splitlines()
    if len(lines) < 3 or "-->" not in lines[1]:
        continue
    a, z = [p.strip() for p in lines[1].split("-->")]
    cues.append({"start": ts(a), "end": ts(z), "text": " ".join(l.strip() for l in lines[2:]).strip()})

font = load_font(SIZE, bold=True)
manifest = []
for i, c in enumerate(cues):
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    tw = d.textlength(c["text"], font=font)
    x0 = (W - tw) / 2
    y0 = H - MARGIN_BOTTOM - SIZE
    d.rounded_rectangle([x0 - BAR_PAD, y0 - BAR_PAD + 4, x0 + tw + BAR_PAD, y0 + SIZE + BAR_PAD - 6], radius=12, fill=(8, 14, 22, 150))
    for dx, dy in ((-OUTLINE, 0), (OUTLINE, 0), (0, -OUTLINE), (0, OUTLINE), (-OUTLINE, -OUTLINE), (OUTLINE, OUTLINE), (-OUTLINE, OUTLINE), (OUTLINE, -OUTLINE)):
        d.text((x0 + dx, y0 + dy), c["text"], font=font, fill=(0, 0, 0, 230))
    d.text((x0, y0), c["text"], font=font, fill=(255, 248, 230, 255))
    name = f"cue-{i:03d}.png"
    img.save(out / name)
    manifest.append({"index": i, "start": c["start"], "end": c["end"], "file": name, "text": c["text"]})
(out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps({"cues": len(manifest)}))
