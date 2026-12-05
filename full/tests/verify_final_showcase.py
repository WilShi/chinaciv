"""Independent FFprobe/FFmpeg/Pillow acceptance for the ChinaCiv final showcase."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from typing import Any

from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parents[1]
REPO = ROOT.parent
OUT = Path(os.environ.get("CHINACIV_OUT", "/home/node/.openclaw/workspace/outputs/chinaciv/promo-v2-final")).expanduser().resolve()
MP4 = Path(os.environ.get("CHINACIV_FINAL_SHOWCASE_MP4", OUT / "chinaciv-promo-v2-final-1080p.mp4")).resolve()
PREVIEW = Path(os.environ.get("CHINACIV_FINAL_SHOWCASE_PREVIEW_MP4", OUT / "chinaciv-promo-v2-final-preview-1080p.mp4")).resolve()
REPORT = Path(os.environ.get("CHINACIV_FINAL_SHOWCASE_VERIFY_REPORT", OUT / "verification.json")).resolve()
MANIFEST = OUT / "manifest.json"
PRODUCT_BASELINE = "38cfd1845eb67cf492777e11f3e16d30ed302f72"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def run(argv: list[str], timeout: int = 900, allow_output: bool = True) -> subprocess.CompletedProcess:
    result = subprocess.run(argv, text=True, capture_output=True, timeout=timeout)
    if result.returncode:
        raise RuntimeError(f"{argv[0]} exited {result.returncode}: {result.stderr[-6000:]}")
    if not allow_output and result.stderr.strip():
        raise RuntimeError(f"{argv[0]} emitted errors: {result.stderr[-6000:]}")
    return result


def top_boxes(body: bytes) -> list[str]:
    boxes: list[str] = []
    offset = 0
    while offset + 8 <= len(body) and len(boxes) < 20:
        size = int.from_bytes(body[offset:offset + 4], "big")
        kind = body[offset + 4:offset + 8].decode("ascii", errors="replace")
        header = 8
        if size == 1:
            if offset + 16 > len(body):
                break
            size = int.from_bytes(body[offset + 8:offset + 16], "big")
            header = 16
        boxes.append(kind)
        if size < header:
            break
        offset += size
        if kind == "mdat" or size == 0:
            break
    return boxes


def image_stats(image: Image.Image) -> dict[str, Any]:
    rgb = image.convert("RGB")
    stat = ImageStat.Stat(rgb)
    colors = rgb.resize((320, 180)).getcolors(maxcolors=320 * 180)
    return {
        "size": list(rgb.size),
        "mean": [round(value, 4) for value in stat.mean],
        "stddev": [round(value, 4) for value in stat.stddev],
        "sampledUniqueColors": len(colors or []),
    }


def mean_difference(first: Image.Image, second: Image.Image, crop: tuple[int, int, int, int] | None = None) -> float:
    a, b = first.convert("RGB"), second.convert("RGB")
    if crop:
        a, b = a.crop(crop), b.crop(crop)
    size = (480, 270) if a.width >= a.height else (270, 480)
    a, b = a.resize(size), b.resize(size)
    return round(sum(ImageStat.Stat(ImageChops.difference(a, b)).mean) / 3, 4)


def main() -> None:
    checks: dict[str, Any] = {}
    result: dict[str, Any] = {"ok": False, "file": str(MP4), "checks": checks}

    def check(name: str, ok: bool, evidence: Any) -> None:
        checks[name] = {"pass": bool(ok), "evidence": evidence}
        if not ok:
            raise AssertionError(f"{name}: {json.dumps(evidence, ensure_ascii=False)[:5000]}")

    try:
        check("input_exists", MP4.is_file(), str(MP4))
        render_path = OUT / "render-result.json"
        render = json.loads(render_path.read_text("utf-8"))
        check("successful_real_render", render.get("ok") is True, {"ok": render.get("ok"), "error": render.get("error")})
        check("required_product_baseline", render.get("productBaseline") == PRODUCT_BASELINE, render.get("productBaseline"))
        source_head = render.get("sourceHead", "")
        ancestry = subprocess.run(["git", "merge-base", "--is-ancestor", PRODUCT_BASELINE, source_head], cwd=REPO, capture_output=True)
        check("source_is_baseline_or_descendant", ancestry.returncode == 0, source_head)
        check("promo_v2_storyboard_identity", render.get("storyboard", {}).get("id") == "chinaciv-promo-v2-final", render.get("storyboard", {}).get("id"))
        content_report = json.loads((OUT / "content-verification.json").read_text("utf-8"))
        check("promotional_content_acceptance", content_report.get("ok") is True
              and content_report.get("storyboard") == "chinaciv-promo-v2-final" and content_report.get("cueCount") == 43
              and content_report.get("subtitles", {}).get("synchronized") is True
              and content_report.get("subtitles", {}).get("overlaps") == 0,
              {"ok": content_report.get("ok"), "storyboard": content_report.get("storyboard"),
               "cueCount": content_report.get("cueCount"), "subtitles": content_report.get("subtitles"),
               "visibleProductText": content_report.get("visibleProductText")})
        check("thirty_nine_clean_visible_text_snapshots", len(render.get("visibleTextSnapshots", [])) == 39
              and all(row.get("pass") is True and not row.get("matches") for row in render.get("visibleTextSnapshots", []))
              and content_report.get("visibleProductText", {}).get("matches") == 0
              and content_report.get("visibleProductText", {}).get("snapshots") == 39,
              {"snapshots": len(render.get("visibleTextSnapshots", [])),
               "phases": [f"{row.get('scene')}:{row.get('phase')}" for row in render.get("visibleTextSnapshots", [])]})
        check("thirty_nine_clean_canvas_text_snapshots", len(render.get("visibleTextSnapshots", [])) == 39
              and all(isinstance(row.get("canvasText"), list) and row.get("canvasText") and not row.get("canvasMatches")
                      for row in render.get("visibleTextSnapshots", [])),
              {"snapshots": len(render.get("visibleTextSnapshots", [])),
               "canvasStrings": sum(len(row.get("canvasText", [])) for row in render.get("visibleTextSnapshots", []))})
        storyboard = render["storyboard"]
        scenes = storyboard["scenes"]
        target_duration = sum(float(scene["duration"]) for scene in scenes)
        target_frames = round(target_duration * 30)
        check("storyboard_target_duration", abs(target_duration - float(storyboard["targetDuration"])) < 1e-9 and 140 <= target_duration <= 170,
              {"target": storyboard["targetDuration"], "sum": target_duration, "frames": target_frames})
        check("thirteen_distinct_real_capture_scenes", len(scenes) == 13 and len(render.get("scenes", [])) == 13
              and any(scene["capture"] == "mobile" for scene in scenes)
              and all(scene["artifact"]["distinctSourceFrames"] >= scene["duration"] * 1.5 for scene in render["scenes"]),
              [{"id": scene["id"], "capture": scene["capture"], "source": scene["artifact"]["sourceFrames"],
                "distinct": scene["artifact"]["distinctSourceFrames"]} for scene in render["scenes"]])
        check("zero_browser_or_external_request_errors", not render.get("browserErrors") and not render.get("failedRequests") and not render.get("externalRequests"),
              {"browserErrors": render.get("browserErrors"), "failedRequests": render.get("failedRequests"), "externalRequests": render.get("externalRequests")})

        body = MP4.read_bytes()
        probe = json.loads(run(["ffprobe", "-v", "error", "-count_frames", "-show_streams", "-show_format", "-of", "json", str(MP4)], timeout=900).stdout)
        videos = [stream for stream in probe["streams"] if stream.get("codec_type") == "video"]
        audios = [stream for stream in probe["streams"] if stream.get("codec_type") == "audio"]
        check("one_video_and_one_audio_stream", len(videos) == 1 and len(audios) == 1,
              {"video": len(videos), "audio": len(audios)})
        video, audio = videos[0], audios[0]
        check("h264_yuv420p", video.get("codec_name") == "h264" and video.get("pix_fmt") == "yuv420p",
              {key: video.get(key) for key in ("codec_name", "profile", "pix_fmt")})
        check("1920x1080", video.get("width") == 1920 and video.get("height") == 1080,
              {key: video.get(key) for key in ("width", "height")})
        check("30_1_fps", video.get("r_frame_rate") == "30/1" and video.get("avg_frame_rate") == "30/1",
              {key: video.get(key) for key in ("r_frame_rate", "avg_frame_rate")})
        check("exact_decoded_frame_count", int(video.get("nb_read_frames", -1)) == target_frames,
              {"actual": video.get("nb_read_frames"), "expected": target_frames, "nb_frames": video.get("nb_frames")})
        duration = float(probe["format"]["duration"])
        check("duration_matches_storyboard", abs(duration - target_duration) <= 0.08,
              {"actual": duration, "target": target_duration})
        check("aac_lc_48khz_stereo", audio.get("codec_name") == "aac" and audio.get("profile") == "LC"
              and audio.get("sample_rate") == "48000" and audio.get("channels") == 2,
              {key: audio.get(key) for key in ("codec_name", "profile", "sample_rate", "channels", "channel_layout", "bit_rate")})
        if audio.get("duration"):
            check("audio_duration_matches", abs(float(audio["duration"]) - target_duration) <= 0.1, audio["duration"])
        boxes = top_boxes(body)
        check("faststart_top_level_box_order", boxes[:1] == ["ftyp"] and "moov" in boxes and "mdat" in boxes
              and boxes.index("moov") < boxes.index("mdat") and all(kind in {"ftyp", "free", "moov", "mdat"} for kind in boxes), boxes)

        decode = run(["ffmpeg", "-v", "error", "-xerror", "-i", str(MP4), "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"], timeout=1200)
        check("complete_audio_video_decode_zero_errors", decode.stderr.strip() == "", decode.stderr[-4000:])

        check("preview_exists", PREVIEW.is_file(), str(PREVIEW))
        preview_body = PREVIEW.read_bytes()
        check("preview_under_30_mib", len(preview_body) < 30 * 1024 * 1024,
              {"bytes": len(preview_body), "mib": round(len(preview_body) / (1024 * 1024), 3)})
        preview_probe = json.loads(run(["ffprobe", "-v", "error", "-count_frames", "-show_streams", "-show_format", "-of", "json", str(PREVIEW)], timeout=900).stdout)
        preview_videos = [stream for stream in preview_probe["streams"] if stream.get("codec_type") == "video"]
        preview_audios = [stream for stream in preview_probe["streams"] if stream.get("codec_type") == "audio"]
        check("preview_one_video_and_one_audio_stream", len(preview_videos) == 1 and len(preview_audios) == 1,
              {"video": len(preview_videos), "audio": len(preview_audios)})
        preview_video, preview_audio = preview_videos[0], preview_audios[0]
        check("preview_1920x1080_30fps", preview_video.get("width") == 1920 and preview_video.get("height") == 1080
              and preview_video.get("r_frame_rate") == "30/1" and preview_video.get("avg_frame_rate") == "30/1",
              {key: preview_video.get(key) for key in ("codec_name", "width", "height", "r_frame_rate", "avg_frame_rate")})
        check("preview_exact_decoded_frame_count", int(preview_video.get("nb_read_frames", -1)) == target_frames,
              {"actual": preview_video.get("nb_read_frames"), "expected": target_frames})
        preview_duration = float(preview_probe["format"]["duration"])
        check("preview_duration_matches_storyboard", abs(preview_duration - target_duration) <= 0.08,
              {"actual": preview_duration, "target": target_duration})
        check("preview_aac_lc_48khz_stereo", preview_audio.get("codec_name") == "aac" and preview_audio.get("profile") == "LC"
              and preview_audio.get("sample_rate") == "48000" and preview_audio.get("channels") == 2,
              {key: preview_audio.get(key) for key in ("codec_name", "profile", "sample_rate", "channels", "bit_rate")})
        preview_boxes = top_boxes(preview_body)
        check("preview_faststart", "moov" in preview_boxes and "mdat" in preview_boxes
              and preview_boxes.index("moov") < preview_boxes.index("mdat"), preview_boxes)
        preview_decode = run(["ffmpeg", "-v", "error", "-xerror", "-i", str(PREVIEW), "-map", "0:v:0", "-map", "0:a:0", "-f", "null", "-"], timeout=1200)
        check("preview_complete_audio_video_decode_zero_errors", preview_decode.stderr.strip() == "", preview_decode.stderr[-4000:])

        black = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(MP4), "-map", "0:v:0", "-vf",
                     "blackdetect=d=0.04:pix_th=0.02:pic_th=0.99", "-an", "-f", "null", "-"], timeout=1200)
        black_intervals = re.findall(r"black_start:[^\s]+", black.stderr)
        check("no_detected_black_frames", len(black_intervals) == 0, black_intervals)

        frame_md5 = run(["ffmpeg", "-v", "error", "-i", str(MP4), "-map", "0:v:0", "-f", "framemd5", "-"], timeout=1200)
        hashes = [line.rsplit(",", 1)[-1].strip() for line in frame_md5.stdout.splitlines() if line and not line.startswith("#")]
        check("framemd5_covers_every_frame", len(hashes) == target_frames, {"actual": len(hashes), "expected": target_frames})
        longest_run = run_length = 1
        for index in range(1, len(hashes)):
            run_length = run_length + 1 if hashes[index] == hashes[index - 1] else 1
            longest_run = max(longest_run, run_length)
        unique_ratio = len(set(hashes)) / len(hashes)
        check("no_long_repeated_frame_padding", longest_run <= 180 and unique_ratio >= 0.2,
              {"longestIdenticalRunFrames": longest_run, "longestIdenticalRunSeconds": longest_run / 30,
               "uniqueFrames": len(set(hashes)), "uniqueRatio": round(unique_ratio, 5)})

        verification_frames = OUT / "verification-frames"
        verification_frames.mkdir(parents=True, exist_ok=True)
        representatives = []
        subtitle_ass = (OUT / "subtitles.ass").read_text("utf-8")
        subtitle_srt = (OUT / "subtitles.zh-CN.srt").read_text("utf-8")
        offset = 0.0
        midpoint_images: list[Image.Image] = []
        for index, scene in enumerate(scenes):
            duration_scene = float(scene["duration"])
            midpoint = offset + duration_scene / 2
            end = offset + duration_scene - 0.35
            paths = []
            for label, second in (("mid", midpoint), ("end", end)):
                target = verification_frames / f"{index + 1:02d}-{scene['id']}-{label}.png"
                run(["ffmpeg", "-y", "-v", "error", "-ss", f"{second:.3f}", "-i", str(MP4), "-frames:v", "1", str(target)], timeout=180)
                paths.append(target)
            mid_image = Image.open(paths[0]).convert("RGB")
            end_image = Image.open(paths[1]).convert("RGB")
            midpoint_images.append(mid_image.copy())
            stats = image_stats(end_image)
            check(f"scene_{index + 1:02d}_nonblank_nonuniform", max(stats["stddev"]) > 5 and stats["sampledUniqueColors"] > 100, stats)
            evidence_info = render["scenes"][index]["evidence"]
            evidence_image = Image.open(OUT / evidence_info["file"]).convert("RGB")
            if scene["capture"] == "mobile":
                mobile = storyboard["mobile"]
                video_compare = end_image.crop((mobile["x"], mobile["y"], mobile["x"] + mobile["width"], mobile["y"] + mobile["height"]))
                crop = (0, 0, mobile["width"], int(mobile["height"] * 0.78))
            else:
                video_compare = end_image
                crop = (0, 0, 1920, 820)
            difference = mean_difference(video_compare, evidence_image, crop)
            check(f"scene_{index + 1:02d}_final_ui_map_reconciliation", difference <= 12,
                  {"meanAbsoluteRgbDifference": difference, "evidence": evidence_info["file"],
                   "mapSha256": evidence_info["state"].get("mapSha256"), "expectedText": evidence_info["expectedText"]})
            subtitle_difference = mean_difference(end_image, evidence_image if scene["capture"] != "mobile" else end_image,
                                                  (0, 950, 1920, 1080)) if scene["capture"] != "mobile" else None
            if scene["capture"] == "mobile":
                subtitle_difference = ImageStat.Stat(ImageChops.difference(end_image.crop((0, 950, 1920, 1080)),
                    Image.new("RGB", (1920, 130), (11, 22, 34)).resize((1920, 130)))).mean
                subtitle_difference = round(sum(subtitle_difference) / 3, 4)
            cues = scene["cues"]
            text_present = all(cue["text"] in subtitle_ass and cue["text"] in subtitle_srt for cue in cues)
            check(f"scene_{index + 1:02d}_synchronized_chinese_subtitles", text_present and subtitle_difference is not None and subtitle_difference > 0.2,
                  {"cues": len(cues), "textPresent": text_present, "subtitleBandDifference": subtitle_difference})
            representatives.append({"scene": scene["id"], "midpoint": midpoint, "end": end, "stats": stats,
                                    "uiMapDifference": difference, "subtitleBandDifference": subtitle_difference,
                                    "frames": [str(path.relative_to(OUT)) for path in paths]})
            offset += duration_scene
        scene_differences = [mean_difference(midpoint_images[index - 1], midpoint_images[index]) for index in range(1, len(midpoint_images))]
        check("all_adjacent_scenes_visibly_differ", all(value > 1 for value in scene_differences), scene_differences)

        loud = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(MP4), "-map", "0:a:0", "-af",
                    "loudnorm=I=-16:TP=-1.5:LRA=11:print_format=json", "-f", "null", "-"], timeout=900)
        tail = loud.stderr[loud.stderr.rfind("{"):loud.stderr.rfind("}") + 1]
        loudness = json.loads(tail)
        check("loudness_near_minus_16_lufs", abs(float(loudness["input_i"]) + 16) <= 1, loudness)
        check("true_peak_at_or_below_minus_1_dbtp", float(loudness["input_tp"]) <= -1, loudness)

        downloads = []
        download_dir = OUT / "evidence/downloads"
        for path in sorted(download_dir.iterdir()):
            item = {"file": str(path.relative_to(OUT)), "bytes": path.stat().st_size, "sha256": sha256(path)}
            if path.suffix == ".csv":
                raw = path.read_bytes()
                check("real_csv_download_content", raw.startswith(b"\xef\xbb\xbf") and b"ne-1159151605" in raw and len(raw) > 300, item)
            if path.suffix == ".png":
                with Image.open(path) as image:
                    check("real_share_png_download_content", image.size == (1600, 900) and max(ImageStat.Stat(image.convert("RGB")).stddev) > 5,
                          {**item, "image": image_stats(image)})
            downloads.append(item)
        check("csv_and_share_png_are_present", {Path(item["file"]).suffix for item in downloads} == {".csv", ".png"}, downloads)

        result.update({
            "ok": True,
            "bytes": len(body),
            "sha256": hashlib.sha256(body).hexdigest(),
            "duration": duration,
            "frameCount": target_frames,
            "sourceHead": render["sourceHead"],
            "ffprobe": probe,
            "representativeFrames": representatives,
            "sceneDifferences": scene_differences,
            "loudness": loudness,
            "frameUniqueness": {"unique": len(set(hashes)), "total": len(hashes), "ratio": unique_ratio, "longestRun": longest_run},
            "fullDecode": {"video": True, "audio": True, "errors": decode.stderr},
            "preview": {
                "file": PREVIEW.name,
                "absolutePath": str(PREVIEW),
                "bytes": len(preview_body),
                "sha256": hashlib.sha256(preview_body).hexdigest(),
                "duration": preview_duration,
                "frameCount": target_frames,
                "resolution": [1920, 1080],
                "fps": "30/1",
                "fullDecode": True,
                "decodeErrors": preview_decode.stderr,
                "ffprobe": preview_probe,
            },
            "blackIntervals": black_intervals,
            "downloads": downloads,
        })
        REPORT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", "utf-8")
        manifest = {
            "product": "ChinaCiv · 中华方略图",
            "sourceHead": render["sourceHead"],
            "branch": render["branch"],
            "file": MP4.name,
            "absolutePath": str(MP4),
            "bytes": len(body),
            "sha256": result["sha256"],
            "durationSeconds": duration,
            "storyboardTargetSeconds": target_duration,
            "frameCount": target_frames,
            "resolution": [1920, 1080],
            "fps": "30/1",
            "video": {key: video.get(key) for key in ("codec_name", "profile", "pix_fmt", "bit_rate")},
            "containerBitRate": probe["format"].get("bit_rate"),
            "audio": {key: audio.get(key) for key in ("codec_name", "profile", "sample_rate", "channels", "channel_layout", "bit_rate", "duration")},
            "subtitles": {"language": "zh-CN", "burnedIn": True, "files": ["subtitles.ass", "subtitles.zh-CN.srt"]},
            "storyboard": "storyboard.json",
            "contentVerification": {
                "file": "content-verification.json",
                "ok": True,
                "cueCount": content_report["cueCount"],
                "forbiddenRuleCount": content_report["forbiddenRuleCount"],
                "visibleProductText": content_report["visibleProductText"],
                "visibleTextReport": "visible-text-verification.json",
            },
            "preview": {
                "file": PREVIEW.name,
                "absolutePath": str(PREVIEW),
                "bytes": len(preview_body),
                "sha256": result["preview"]["sha256"],
                "durationSeconds": preview_duration,
                "frameCount": target_frames,
                "resolution": [1920, 1080],
                "fps": "30/1",
                "under30MiB": True,
                "fullDecode": True,
            },
            "soundtrack": render["audio"],
            "technicalPath": render["technicalPath"],
            "sceneEvidence": [{"id": scene["id"], "evidence": scene["evidence"]["file"], "mapSha256": scene["evidence"]["state"].get("mapSha256")} for scene in render["scenes"]],
            "downloads": downloads,
            "productionSha256": render["productionSha256"],
            "sourceSha256": render["sourceSha256"],
            "verificationReport": REPORT.name,
            "verification": {"ok": True, "checks": len(checks), "fullDecode": True, "blackIntervals": 0,
                             "loudness": loudness, "frameUniqueness": result["frameUniqueness"]},
        }
        MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")
        print(json.dumps({"ok": True, "file": str(MP4), "duration": duration, "frames": target_frames,
                          "resolution": "1920x1080", "fps": "30/1", "sha256": result["sha256"],
                          "preview": {"file": str(PREVIEW), "bytes": len(preview_body), "sha256": result["preview"]["sha256"], "fullDecode": True},
                          "checks": len(checks), "loudness": loudness, "report": str(REPORT), "manifest": str(MANIFEST)}, ensure_ascii=False, indent=2))
    except Exception as error:
        result["error"] = str(error)
        REPORT.parent.mkdir(parents=True, exist_ok=True)
        REPORT.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", "utf-8")
        raise


if __name__ == "__main__":
    main()
