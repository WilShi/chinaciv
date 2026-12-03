# ChinaCiv final showcase video

## Scope and source

This delivery is a new long-form Chinese product introduction, not the earlier 30-second trailer. It records the unmodified final application at product baseline `3cf113e66a8ec4422b512343e272d47b43592529` on branch `parallel/final-showcase-video`.

The storyboard in `web/dev/final-showcase/storyboard.json` targets **158 seconds** in thirteen chapters: national navigation/search, lenses and bands, WorldCover coverage/null, resources and map linkage, City View Resources/Compare/Citizens, Explorer, Almanac, Advisor/China reports, sharing/downloads, genuine 390×844 mobile operation, art/performance diagnostics, and data/product boundaries.

The narration subtitles explicitly preserve the product boundaries: cached data has different years and scopes; Natural Earth population estimates are not official city populations; null is not zero; WorldCover is not nationally complete; unsupported calculations stay disabled; ChinaCiv is currently a data-visualization product rather than a complete turn-based game.

## Technical path

`tests/render_final_showcase.mjs` starts the existing local production server and a bounded CORS/OPTIONS-capable local audio receiver. It uses installed Playwright Chromium and CDP `Page.startScreencast` to capture actual application frames while Playwright performs real pointer, keyboard, and touch operations. It does not use the old trailer stage, substitute a rebuilt UI, intercept production responses, or download assets.

- Desktop scenes are captured at 1920×1080.
- The mobile scene is an independent 390×844 touch-enabled capture from the same HEAD. FFmpeg places that genuine portrait recording in an explicitly labelled 1080p mobile chapter; it is not a scaled desktop recording.
- Per-scene frame timestamps are converted to constant 30 fps H.264. The storyboard target is exact, and capture uniqueness/coverage and encoded dimensions/frame counts are asserted per scene.
- `web/dev/final-showcase/score.js` synthesizes an original chapter-synchronized 48 kHz stereo score with Web Audio oscillators and seeded filtered noise. It uses no samples or external music. The browser writes WAV only; it is not claimed to encode AAC.
- System FFmpeg applies loudness normalization, encodes AAC-LC 48 kHz stereo, burns the Chinese ASS subtitles, and writes faststart H.264/yuv420p MP4.
- `web/dev/final-showcase/diagnostics.html` is a clearly labelled development diagnostics view. It embeds the unmodified same-origin application and reads its public `performanceSnapshot()` while real draw and invalidation operations run.

The renderer saves scene UI/map state, JPEG evidence, operation logs, real CSV/PNG downloads, source/production SHA-256 values, capture statistics, subtitles, and the original WAV outside the repository.

## Reproduce locally

No dependency installation or network access is needed. From `full/`:

```bash
export CHINACIV_OUT=/home/node/.openclaw/workspace/outputs/chinaciv/final-showcase/video
node tests/render_final_showcase.mjs
python3 tests/verify_final_showcase.py
```

The renderer requires the exact product baseline above and refuses another HEAD or branch. Large MP4/WAV files, intermediate frames, and all delivery evidence stay under `CHINACIV_OUT`, not in Git.

## Independent acceptance

`tests/verify_final_showcase.py` independently checks the delivered file with ffprobe, FFmpeg, and Pillow:

- one H.264/yuv420p stream at 1920×1080 and 30/1 fps;
- exact decoded frame count and 120–180 second/storyboard duration;
- AAC-LC at 48 kHz stereo and matching audio duration;
- top-level MP4 box order with `moov` before `mdat`;
- complete audio/video decoding with zero errors and no detected black frames;
- decoded-frame uniqueness and a bounded maximum identical-frame run;
- nonblank/nonuniform representative frames, visible differences between every adjacent chapter, and final UI/map reconciliation against each scene's recorded evidence;
- every Chinese subtitle cue in ASS and SRT plus visible subtitle-band pixels;
- integrated loudness near −16 LUFS and true peak at or below −1 dBTP;
- genuine downloaded Shanghai CSV and 1600×900 share PNG content.

A successful verification writes `verification.json` and the final `manifest.json`, including actual media metadata, bytes, SHA-256, frame count, bitrates, audio stream, scene evidence, source hashes, loudness, and full-decode results.

## Delivery result

The completed local artifact is:

`/home/node/.openclaw/workspace/outputs/chinaciv/final-showcase/video/chinaciv-final-showcase-1080p.mp4`

- **39,167,440 bytes**, SHA-256 `96140bfc802ae37407ddcb7de832cd23944dff0d7532314bfa0dedeeb4bc3bda`.
- **158.000 seconds**, exactly **4,740 decoded frames**, 1920×1080, 30/1 fps, H.264 High/yuv420p; video bitrate 1,779,783 bit/s and container bitrate 1,983,161 bit/s.
- AAC-LC stereo at 48,000 Hz, 194,469 bit/s, with a 158.000-second audio stream.
- Original chapter-synchronized synthesized soundtrack; 7,584,000 samples per channel in the 30,336,044-byte source WAV. Browser audio encoding is not claimed: system FFmpeg produced AAC-LC.
- Burned-in Chinese subtitles, with independent `subtitles.ass` and `subtitles.zh-CN.srt` delivery files.

Independent acceptance is **64/64 checks passing** in `verification.json`. Complete audio and video decode finished with zero errors; faststart box order is valid and no black interval was detected. The final stream has 4,664 distinct decoded frames, with a longest identical-frame run of only three frames. Every adjacent chapter differs visibly, all thirteen final UI/map reconciliations pass (maximum mean absolute RGB difference 5.8426 on the normalized comparison), and every subtitle cue and subtitle-band check passes. Measured loudness is **−16.12 LUFS integrated** and **−4.52 dBTP**.

`manifest.json` records the actual metadata, SHA-256, streams, storyboard, scene evidence, source/production hashes, downloads, loudness, and verification report. `render-result.json`, `render.log`, `operations.jsonl`, and the preserved per-run work directories document the real operation and rendering path. Ten accepted same-HEAD scenes were reused by the explicit failure-recovery path; mobile, gallery/diagnostics, and the closing chapter were captured in the recovery run, with evidence hashes checked before reuse.

Real downloads also passed independent content checks:

- `evidence/downloads/chinaciv-explorer-cities.csv`: 415 bytes, SHA-256 `05accb9345c0d09c337d03fe636c351f78bba25d74e390a04af9d3c86e8e620a`.
- `evidence/downloads/chinaciv-landcover-tree-share-nanjing.png`: 1600×900, 1,755,867 bytes, SHA-256 `1c3203efedf393f03514c7b17b9431ada59d5f55a0a701bfc58424fb1f6ff939`.

Additional project checks passed: JavaScript syntax 277/277 files, Node tests 267/267, root pipeline unit tests 15/15, and `python3 -m pipeline check`. Protected production inputs have no Git diff.

## Remaining coverage limits

The video does not claim nationwide ESA WorldCover beyond the actual 21 provincial regions, county socioeconomic coverage, unsupported event losses/deaths, city-level census observations, fabricated growth or cross-year per-capita indicators, public map review/compliance, a complete turn-based game, non-Chromium browser coverage, a full physical-device matrix, GitHub upload/Release, or deployment. Those boundaries remain visible in the product and, where relevant, in the subtitles.
