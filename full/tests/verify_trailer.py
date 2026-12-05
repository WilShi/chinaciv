"""Independent ffprobe/ffmpeg acceptance for the complete ChinaCiv trailer."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile

OUT = Path(os.environ.get("CHINACIV_OUT", Path.cwd() / "out")).expanduser().resolve()
DEFAULT_MP4 = OUT / "trailer" / "trailer.mp4"
MP4 = Path(os.environ.get("CHINACIV_TRAILER_MP4", DEFAULT_MP4))
REPORT = Path(os.environ.get("CHINACIV_TRAILER_VERIFY_REPORT", MP4.with_name("verification.json")))


def run(argv: list[str], timeout: int = 600) -> subprocess.CompletedProcess:
    result = subprocess.run(argv, text=True, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"{argv[0]} exited {result.returncode}: {result.stderr[-4000:]}")
    return result


def main() -> None:
    if not MP4.is_file():
        print(json.dumps({
            "ok": False,
            "status": "INPUT_MISSING",
            "file": str(MP4),
            "recovery": "python3 scripts/restore_media.py",
        }, ensure_ascii=False))
        raise SystemExit("INPUT_MISSING: restored trailer is required; run python3 scripts/restore_media.py")

    from PIL import Image, ImageStat

    checks: dict[str, object] = {}

    def check(name: str, ok: bool, evidence) -> None:
        checks[name] = {"pass": bool(ok), "evidence": evidence}
        if not ok:
            raise AssertionError(f"{name}: {evidence}")

    body = MP4.read_bytes()
    probe = json.loads(run([
        "ffprobe", "-v", "error", "-count_frames", "-show_streams", "-show_format", "-of", "json", str(MP4)
    ], timeout=600).stdout)
    video = next((s for s in probe["streams"] if s.get("codec_type") == "video"), None)
    audio = next((s for s in probe["streams"] if s.get("codec_type") == "audio"), None)
    check("one_h264_video_stream", video is not None and video.get("codec_name") == "h264", video)
    check("1920x1080_yuv420p", video.get("width") == 1920 and video.get("height") == 1080 and video.get("pix_fmt") == "yuv420p", {k: video.get(k) for k in ("width", "height", "pix_fmt")})
    check("30_fps", video.get("r_frame_rate") == "30/1" and video.get("avg_frame_rate") == "30/1", {k: video.get(k) for k in ("r_frame_rate", "avg_frame_rate")})
    check("exact_900_decoded_frames", video.get("nb_read_frames") == "900", {k: video.get(k) for k in ("nb_frames", "nb_read_frames")})
    duration = float(probe["format"]["duration"])
    check("30_second_container", abs(duration - 30.0) <= 0.05, duration)
    check("aac_stereo_48khz", audio is not None and audio.get("codec_name") == "aac" and audio.get("sample_rate") == "48000" and audio.get("channels") == 2, audio)
    if audio is not None and audio.get("duration") is not None:
        check("audio_duration_30_seconds", abs(float(audio["duration"]) - 30.0) <= 0.1, audio["duration"])

    # This muxer intentionally writes ftyp, moov, then mdat for faststart streaming.
    boxes = []
    offset = 0
    while offset + 8 <= len(body):
        size = int.from_bytes(body[offset:offset + 4], "big")
        kind = body[offset + 4:offset + 8].decode("ascii")
        boxes.append(kind)
        if size < 8:
            break
        offset += size
        if kind == "mdat" or len(boxes) >= 10:
            break
    check("faststart_box_order", boxes[:1] == ["ftyp"] and "moov" in boxes and "mdat" in boxes and boxes.index("moov") < boxes.index("mdat"), boxes)

    decode = run(["ffmpeg", "-v", "error", "-i", str(MP4), "-f", "null", "-"], timeout=900)
    check("full_decode_without_errors", decode.stderr.strip() == "", decode.stderr[-2000:])

    frame_stats = []
    with tempfile.TemporaryDirectory(prefix="chinaciv-trailer-verify-") as tmp:
        for index, sec in enumerate((0.0, 7.5, 15.0, 22.5, 29.5)):
            target = Path(tmp) / f"frame-{index}.jpg"
            run(["ffmpeg", "-v", "error", "-ss", str(sec), "-i", str(MP4), "-frames:v", "1", "-q:v", "2", str(target)], timeout=120)
            image = Image.open(target).convert("RGB")
            stat = ImageStat.Stat(image)
            colors = image.resize((320, 180)).getcolors(maxcolors=320 * 180)
            item = {"second": sec, "mean": [round(x, 3) for x in stat.mean], "stddev": [round(x, 3) for x in stat.stddev], "sampled_unique_colors": len(colors or [])}
            check(f"representative_frame_{index}_nonblank_nonuniform", max(stat.stddev) > 5 and len(colors or []) > 100, item)
            frame_stats.append(item)

    loud = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(MP4), "-map", "0:a:0", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], timeout=600)
    tail = loud.stderr[loud.stderr.rfind("{"):loud.stderr.rfind("}") + 1]
    loudness = json.loads(tail)
    check("loudness_near_target", abs(float(loudness["input_i"]) + 16.0) <= 1.0, loudness)
    check("true_peak_below_minus_1dbtp", float(loudness["input_tp"]) <= -1.0, loudness)

    result = {
        "ok": True,
        "file": str(MP4),
        "bytes": len(body),
        "sha256": hashlib.sha256(body).hexdigest(),
        "ffprobe": probe,
        "checks": checks,
        "representativeFrames": frame_stats,
        "loudness": loudness,
    }
    REPORT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"ok": True, "file": str(MP4), "bytes": len(body), "duration": duration, "frames": 900, "fps": 30, "video": "h264", "audio": "aac", "loudness": loudness, "report": str(REPORT)}, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
