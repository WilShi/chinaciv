"""Optional local two-pass OCR evidence for cached official NBS tables.

Run explicitly with PYTHONPATH=.ocr-tools; not imported by the build or unit suite.
"""

import argparse
import hashlib
import importlib.metadata
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
from rapidocr_onnxruntime import RapidOCR

ROOT = Path(__file__).resolve().parents[1]


def normalized(result, scale):
    rows = []
    for box, text, score in result or []:
        points = [[round(float(v) / scale, 3) for v in point] for point in box]
        rows.append({
            "box": points,
            "x": round(sum(p[0] for p in points) / 4, 3),
            "y": round(sum(p[1] for p in points) / 4, 3),
            "text": text,
            "confidence": round(float(score), 6),
        })
    return sorted(rows, key=lambda row: (row["y"], row["x"]))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", choices=["nbs_yearbook_2025", "nbs_census_2020"])
    parser.add_argument("tables", nargs="+")
    args = parser.parse_args()
    engine = RapidOCR()
    version = importlib.metadata.version("rapidocr_onnxruntime")
    for table in args.tables:
        path = ROOT / "data" / "cache" / args.source / table
        image = Image.open(path).convert("RGB")
        scale = 2 if image.width < 2200 else 1
        enlarged = image.resize((image.width * scale, image.height * scale)) if scale != 1 else image
        enhanced = ImageEnhance.Contrast(ImageOps.autocontrast(enlarged)).enhance(1.6).filter(ImageFilter.SHARPEN)
        out_dir = ROOT / "data" / "reviewed" / "ocr" / args.source
        out_dir.mkdir(parents=True, exist_ok=True)
        for label, current, factor in (("original", image, 1), ("enhanced", enhanced, scale)):
            result, elapsed = engine(np.asarray(current))
            rows = normalized(result, factor)
            payload = {
                "source": args.source, "table": table, "pass": label,
                "source_sha256": hashlib.sha256(path.read_bytes()).hexdigest(),
                "image_size": list(image.size), "ocr_engine": "rapidocr_onnxruntime", "ocr_version": version,
                "preprocessing": "none" if label == "original" else f"autocontrast; resize x{scale}; contrast x1.6; sharpen",
                "elapsed": elapsed, "items": rows,
            }
            (out_dir / f"{table}.{label}.json").write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
            lines = [f"{row['y']:8.1f} {row['x']:8.1f} {row['confidence']:.3f} {row['text']}" for row in rows]
            (out_dir / f"{table}.{label}.txt").write_text("\n".join(lines) + "\n")
            print(f"{args.source}/{table} {label}: {len(rows)} items")


if __name__ == "__main__":
    main()
