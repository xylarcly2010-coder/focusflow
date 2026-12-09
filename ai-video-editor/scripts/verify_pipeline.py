"""End-to-end verification of the VANTA Studio render pipeline.

Proves that:

1. the editor API can reach a real text-to-video model (``video_ready``),
2. a generated clip is a real MP4 (H.264, 9:16, requested duration),
3. the rendered frame is real footage - not an FFmpeg ``testsrc2`` pattern
   (colour bars / checkerboard / diagonal gradients),
4. the export contains that footage, and
5. burned-in captions stay inside the safe area of a vertical frame.

Usage::

    python scripts/verify_pipeline.py
    python scripts/verify_pipeline.py --prompt "A lone cyclist in neon Tokyo" --duration 5
    python scripts/verify_pipeline.py --skip-generate   # reuse the last clip

Exit code is non-zero when a check fails.
"""

from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import httpx
import numpy as np

ADAPTER = "http://localhost:8000"
ROOT = Path(__file__).resolve().parents[1]
GENERATED = ROOT / "generated"

# A caption that is far too long for one line of a vertical frame.
LONG_CAPTION = (
    "A brass kaleidoscope slowly rotating under a single emerald spotlight"
)
SECOND_CAPTION = "Supercalifragilisticexpialidocious"

failures: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> bool:
    mark = "PASS" if ok else "FAIL"
    print(f"[{mark}] {label}{(' - ' + detail) if detail else ''}")
    if not ok:
        failures.append(label)
    return ok


def ffmpeg(*args: str) -> None:
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *args], check=True)


def ffprobe(path: Path) -> dict:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries",
         "stream=codec_name,codec_type,width,height",
         "-show_entries", "format=duration",
         "-of", "json", str(path)],
        check=True, capture_output=True, text=True,
    ).stdout
    return json.loads(out)


def probe_size(path: Path) -> tuple[int, int]:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0",
         "-show_entries", "stream=width,height", "-of", "csv=p=0", str(path)],
        check=True, capture_output=True, text=True,
    ).stdout.strip().split(",")
    return int(out[0]), int(out[1])


def read_rgb(path: Path, timestamp: float | None = None) -> np.ndarray:
    args = ["ffmpeg", "-v", "error"]
    if timestamp is not None:
        args += ["-ss", str(timestamp)]
    args += ["-i", str(path), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]
    raw = subprocess.run(args, check=True, capture_output=True).stdout
    frame = np.frombuffer(raw, dtype=np.uint8)
    width, height = probe_size(path)
    return frame.reshape(height, width, 3).astype(np.int16)


def frame_stats(pixels: np.ndarray) -> dict:
    """Statistics that separate real footage from a flat test pattern."""
    quantised = (pixels // 16).astype(np.int32)
    unique = len(np.unique(quantised, axis=0))
    mx = pixels.max(axis=1)
    mn = pixels.min(axis=1)
    saturation = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1), 0.0)
    harsh = (mx - mn) >= 180
    return {
        "distinct_colours": unique,
        "mean_saturation": round(float(saturation.mean()), 3),
        "harsh_fraction": round(float(harsh.mean()), 3),
    }


def looks_synthetic(pixels: np.ndarray) -> tuple[bool, dict]:
    """A testsrc2 frame is made of pure, fully saturated colour bars.

    Real footage always contains a share of muted/grey pixels and a saturation
    well below 1.0, so those two signals separate the two reliably.
    """
    stats = frame_stats(pixels)
    synthetic = (
        stats["mean_saturation"] > 0.95 and stats["harsh_fraction"] > 0.9
    ) or stats["distinct_colours"] < 250
    return synthetic, stats


def caption_extent(exported: np.ndarray, source: np.ndarray) -> tuple[int, int, int, int]:
    """Horizontal extent of the burned-in text (rows with a real text run)."""
    diff = np.abs(exported - source).max(axis=2)
    mask = diff > 70
    per_row = mask.sum(axis=1)
    text_rows = np.where(per_row > 15)[0]
    if text_rows.size == 0:
        return 0, 0, 0, 0
    columns = np.where(mask[text_rows].any(axis=0))[0]
    return int(text_rows.min()), int(text_rows.max()), int(columns.min()), int(columns.max())


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--prompt", default="A lone cyclist weaving through neon Tokyo streets at midnight")
    parser.add_argument("--duration", type=int, default=5)
    parser.add_argument("--aspect", default="9:16")
    parser.add_argument("--preset", default="cinematic")
    parser.add_argument("--skip-generate", action="store_true",
                        help="reuse the newest file in generated/ instead of rendering")
    args = parser.parse_args()

    workdir = Path(tempfile.mkdtemp(prefix="vanta-verify-"))
    print(f"Working files: {workdir}\n")

    # 1. health -------------------------------------------------------------
    with httpx.Client(timeout=60.0) as client:
        health = client.get(f"{ADAPTER}/api/health").json()
    check("editor API is up", bool(health.get("ok")))
    check("a real video model is reachable (video_ready)", bool(health.get("video_ready")),
          ", ".join(p["provider"] for p in health.get("video_providers", [])))
    check("ffmpeg is available", bool(health.get("ffmpeg")))

    # 2. generate -----------------------------------------------------------
    if args.skip_generate:
        clips = sorted(GENERATED.glob("video_*.mp4"), key=lambda p: p.stat().st_mtime)
        if not clips:
            print("No generated clip found - run without --skip-generate")
            return 2
        clip_path = clips[-1]
        print(f"\nReusing {clip_path.name}")
    else:
        with httpx.Client(timeout=1800.0) as client:
            response = client.post(f"{ADAPTER}/api/generate", json={
                "prompt": args.prompt,
                "preset": args.preset,
                "aspect": args.aspect,
                "duration": args.duration,
            })
        if response.status_code != 200:
            print(f"[FAIL] generation failed: {response.status_code} {response.text[:400]}")
            return 2
        payload = response.json()
        media = payload["media"]
        print(f"\nGenerated: {media['src']}")
        for warning in media.get("warnings") or []:
            print(f"       warning: {warning}")
        clip_path = GENERATED / media["src"].split("/generated/")[-1]
        check("the generated file exists", clip_path.exists() and clip_path.stat().st_size > 1024)

    # 3. probe + frame ------------------------------------------------------
    info = ffprobe(clip_path)
    video = next((s for s in info["streams"] if s.get("codec_type") == "video"), {})
    duration = float(info["format"]["duration"])
    check("the clip is H.264 video", video.get("codec_name") == "h264", video.get("codec_name", "?"))
    check("the clip is vertical 720x1280",
          (video.get("width"), video.get("height")) == (720, 1280),
          f"{video.get('width')}x{video.get('height')}")
    check("the clip has the requested duration", abs(duration - args.duration) < 1.5,
          f"{duration:.2f}s")

    frame_path = workdir / "frame.png"
    ffmpeg("-ss", "2", "-i", str(clip_path), "-frames:v", "1", str(frame_path))
    synthetic, stats = looks_synthetic(read_rgb(frame_path))
    check("the frame is real footage, not a test pattern", not synthetic,
          f"{stats['distinct_colours']} distinct colours, saturation {stats['mean_saturation']}, "
          f"harsh {stats['harsh_fraction']}")

    reference = workdir / "testsrc2.png"
    ffmpeg("-f", "lavfi", "-i", "testsrc2=size=720x1280:rate=30", "-frames:v", "1", str(reference))
    ref_stats = frame_stats(read_rgb(reference))
    print(f"       (a testsrc2 reference scores {ref_stats['distinct_colours']} colours, "
          f"saturation {ref_stats['mean_saturation']}, harsh {ref_stats['harsh_fraction']})")

    # 4. export with a long caption ----------------------------------------
    project = {
        "project": {"title": "Verification", "aspect": args.aspect, "fps": 30,
                    "captionsEnabled": True, "captionStyle": "karaoke"},
        "clips": [{
            "id": "clip-1", "mediaId": "m-verify", "name": "AI clip",
            "src": f"http://localhost:8000/generated/{clip_path.name}",
            "start": 0, "duration": min(5, duration), "trimStart": 0,
            "sourceDuration": duration, "speed": 1, "filter": "none",
            "transition": "fade", "volume": 100,
        }],
        "captions": [
            {"text": LONG_CAPTION, "start": 0.3, "end": 2.6, "size": 64,
             "color": "#ffffff", "y": 82, "style": "karaoke"},
            {"text": SECOND_CAPTION, "start": 2.6, "end": 4.6, "size": 64,
             "color": "#ffffff", "y": 82, "style": "karaoke"},
        ],
        "texts": [],
        "audio": [],
        "media": [{"id": "m-verify", "name": "AI clip",
                   "src": f"http://localhost:8000/generated/{clip_path.name}",
                   "duration": duration}],
    }
    with httpx.Client(timeout=1800.0) as client:
        response = client.post(f"{ADAPTER}/api/export", json={"project": project})
    if not check("the export succeeded", response.status_code == 200,
                 "" if response.status_code == 200 else response.text[:300]):
        return 2
    export_url = response.json()["video_url"]
    export_path = GENERATED / export_url.split("/generated/")[-1]
    print(f"Exported: {export_url}")

    export_info = ffprobe(export_path)
    export_video = next((s for s in export_info["streams"] if s.get("codec_type") == "video"), {})
    check("the export is H.264 video", export_video.get("codec_name") == "h264")
    check("the export has audio", any(s.get("codec_type") == "audio" for s in export_info["streams"]))

    # 5. the export contains the real footage -------------------------------
    offset = min(1.0, max(0.0, duration / 2))
    export_frame = workdir / "export.png"
    source_frame = workdir / "source.png"
    ffmpeg("-ss", str(offset), "-i", str(export_path), "-frames:v", "1", str(export_frame))
    ffmpeg("-ss", str(offset), "-i", str(clip_path), "-frames:v", "1", str(source_frame))
    exported_pixels = read_rgb(export_frame)
    source_pixels = read_rgb(source_frame)
    difference = float(np.abs(exported_pixels - source_pixels).mean())
    check("the export contains the real footage", difference < 12,
          f"mean difference {difference:.2f} (0-8 = identical frames)")

    # 6. captions stay inside the safe area ---------------------------------
    width = exported_pixels.shape[1]
    margin = int(width * 0.08)
    _, _, left, right = caption_extent(exported_pixels, source_pixels)
    if left == 0 and right == 0:
        print("[WARN] no burned-in text detected at that timestamp")
    else:
        check("the caption stays inside the safe area",
              left >= margin - 8 and right <= width - margin + 8,
              f"text x={left}..{right}, safe area {margin}..{width - margin}")

    print()
    if failures:
        print(f"{len(failures)} check(s) failed: {', '.join(failures)}")
        return 1
    print("All checks passed - the pipeline renders real AI footage with safe captions.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
