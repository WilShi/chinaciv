"""Tiled variant of the optional two-pass OCR evidence utility for very wide tables."""

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
from rapidocr_onnxruntime import RapidOCR
from ocr_nbs_tables import normalized

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source")
    parser.add_argument("table")
    parser.add_argument("--step", type=int, default=1400)
    parser.add_argument("--tile-width", type=int, default=1600)
    args = parser.parse_args()
    path = ROOT / "data" / "cache" / args.source / args.table
    image = Image.open(path).convert("RGB")
    engine = RapidOCR()
    out_dir = ROOT / "data" / "reviewed" / "ocr" / args.source
    out_dir.mkdir(parents=True, exist_ok=True)
    for label in ("original", "enhanced"):
        all_rows, elapsed, tiles = [], [], []
        for start in range(0, image.width, args.step):
            end = min(image.width, start + args.tile_width)
            crop = image.crop((start, 0, end, image.height))
            if label == "enhanced":
                crop = ImageEnhance.Contrast(ImageOps.autocontrast(crop)).enhance(1.6).filter(ImageFilter.SHARPEN)
            result, timing = engine(np.asarray(crop))
            elapsed.append(timing)
            core_start = start + (args.tile_width - args.step) // 2 if start else 0
            core_end = start + args.step + (args.tile_width - args.step) // 2 if end < image.width else image.width
            rows = normalized(result, 1)
            kept = []
            for row in rows:
                row["x"] += start
                for point in row["box"]:
                    point[0] += start
                if core_start <= row["x"] < core_end:
                    kept.append(row)
            all_rows.extend(kept)
            tiles.append({"crop": [start, 0, end, image.height], "core": [core_start, core_end], "detected": len(rows), "kept": len(kept)})
            print(f"{args.table} {label} tile {start}:{end}: {len(kept)}/{len(rows)}", flush=True)
        all_rows.sort(key=lambda row: (row["y"], row["x"]))
        payload = {
            "source": args.source, "table": args.table, "pass": label,
            "source_sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "image_size": list(image.size),
            "ocr_engine": "rapidocr_onnxruntime", "ocr_version": importlib.metadata.version("rapidocr_onnxruntime"),
            "preprocessing": f"horizontal tiles; step {args.step}; width {args.tile_width}; " + ("none" if label == "original" else "autocontrast; contrast x1.6; sharpen"),
            "elapsed": elapsed, "tiles": tiles, "items": all_rows,
        }
        (out_dir / f"{args.table}.{label}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
        lines = [f"{row['y']:8.1f} {row['x']:8.1f} {row['confidence']:.3f} {row['text']}" for row in all_rows]
        (out_dir / f"{args.table}.{label}.txt").write_text("\n".join(lines) + "\n")
        print(f"{args.source}/{args.table} {label}: {len(all_rows)} items", flush=True)


if __name__ == "__main__":
    main()
