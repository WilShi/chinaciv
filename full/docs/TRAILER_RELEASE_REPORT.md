# ChinaCiv complete 900-frame trailer release report

Date: 2026-11-27
Branch: `full-version`
Baseline application commit: `50bd0f7` (Phase 5B).
Scope: complete 30-second ChinaCiv trailer generation and independent media verification. This is a real MP4 release artifact, not a storyboard or preview claim.

## Produced artifacts

Outside the git repository, under `outputs/chinaciv/trailer/`:

- `trailer.mp4` — final H.264/AAC release, **9,251,746 bytes**, SHA-256 `14ce00828df32e425438b641119829adb5660138501592141e1836398699ed3c`.
- `trailer-video-only.mp4` — original WebCodecs H.264 video, **8,505,543 bytes**, retained as an intermediate.
- `trailer_audio.wav` — original 48 kHz stereo synthesized score, **8,640,044 bytes**.
- **33 review JPEGs**, including frames 000, 450, 765 and 899.
- `render-result.json` — actual browser/receiver state and file inventory.
- `verification.json` — independent ffprobe/ffmpeg/PIL acceptance evidence.

The large media artifacts are delivery outputs and are not committed to git.

## Render and audio path

The reusable renderer is `tests/render_trailer.mjs`. It starts a local static server and a bounded CORS-enabled local receiver, opens `dev/trailer.html` in real Chromium, verifies the 900-frame/30 fps/30-second storyboard and 43 MP4-muxer self-checks, then:

1. Renders all **900 frames** with **2× supersampling** using the current China data and the real renderer.
2. Encodes H.264 using WebCodecs (`avc1.640028`), producing 18 keyframes and **8,505,543 bytes** of video.
3. Saves every scheduled review JPEG and the video-only MP4 through the local receiver.
4. Renders the original synthesized score with `T.audio({save:true})` and saves the WAV.
5. Uses system FFmpeg to copy the H.264 video and encode **AAC-LC 192 kbit/s**, with `+faststart`.

The first attempt proved the 900-frame video path but found that this Chromium build does not support browser AAC encoding. The release therefore uses the browser for video/WAV and system FFmpeg for AAC instead of claiming unsupported WebCodecs audio. No visual or audio content was replaced with a placeholder.

Actual successful render time: **340.763 seconds** for the browser video path; the complete render/receive run started `2026-11-27T13:00:02.237Z` and finished `2026-11-27T13:05:58.353Z`. There were **37 receiver posts**, **0 browser errors** and **0 failed requests**.

## Independent acceptance

`tests/verify_trailer.py` performs a separate ffprobe/ffmpeg/PIL check; all **16 checks pass**:

- H.264 video, **1920×1080**, `yuv420p`.
- **30/1 fps** and exactly **900 decoded frames**.
- **30.000-second** container and audio duration.
- AAC stereo at **48,000 Hz**.
- `ftyp` precedes `moov`, and `moov` precedes `mdat` for faststart playback. FFmpeg's legal `free` box is allowed.
- Complete video/audio decode with **zero errors**.
- Five representative frames at 0, 7.5, 15, 22.5 and 29.5 seconds are nonblank and nonuniform.
- Loudness: **input_i -15.64 LUFS**, **input_tp -1.43 dBTP**, **input_lra 7.50 LU**, within the acceptance limits.

The original WAV mastering evidence is **-16.02 LUFS**, **-1.44 dBTP**, `masterOk: true`, 1,164 audio nodes. The final AAC measurement above is made independently on the delivered MP4, not copied from the WAV statistics.

## Delivery keyframes

All are 1920×1080 JPEG quality 90:

- `frame_000.jpg` — opening frame, 172,419 bytes.
- `frame_450.jpg` — 15-second keyframe, 291,247 bytes.
- `frame_765.jpg` — 25.5-second keyframe, 322,730 bytes.
- `frame_899.jpg` — final frame, 246,688 bytes.

The parent delivery manifest is `outputs/chinaciv/progress/trailer-delivery.json`.

## Remaining release work

- Nationwide county geometry and county socioeconomics are not claimed.
- ESA land cover remains limited to the verified Jiangsu/Zhejiang Phase 5B scope.
- NBS 16-16 rail OD remains empty because the matrix has not been fully independently verified.
- Public production deployment still needs approved standard-map data and applicable Chinese map review/compliance.
- GitHub push and external deployment are not performed by this release task.

The unrelated pre-existing root `docs/DATA_SOURCES_FULL.md` edit remains preserved and uncommitted.
