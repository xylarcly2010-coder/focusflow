"""VANTA Studio Frontend Adapter — Bridges frontend API to vstudio engine.

Frontend expects:
- POST /api/generate       { prompt, preset, aspect, duration } → { media, progress }
- POST /api/transcribe     { audio_url, duration } → { captions: [{text, start, end, ...}] }
- POST /api/export         { project_state } → { video_url, progress }

This adapter translates those calls into vstudio engine operations.
"""

from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
import tempfile
import urllib.request
import uuid
from pathlib import Path
from typing import Any, Optional
from urllib.parse import urlparse

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

# Import vstudio engine
from .models import (
    AspectRatio,
    Beat,
    BeatIntent,
    CaptionAnim,
    CaptionStyle,
    Clip,
    MediaRef,
    Script,
    Timeline,
    TrackType,
)
from .timeline import (
    add_media,
    conform_timeline,
    ensure_default_tracks,
    ripple_trim_head,
    ripple_trim_tail,
    split_at,
)
from .captions import generate_captions
from .providers import EdgeTTS, FasterWhisperASR
from .video_providers import (
    VideoProviderError,
    build_video_provider,
    describe_video_providers,
)

# --------------------------------------------------------------------------- #
# Request/Response Models (Frontend API Contract)
# --------------------------------------------------------------------------- #

class GenerateRequest(BaseModel):
    prompt: str
    preset: str  # cinematic, anime, 3d, documentary, ugc
    aspect: str = "9:16"  # 9:16, 16:9, 1:1
    duration: int = 5  # seconds


class GenerateResponse(BaseModel):
    media: dict  # { id, name, scene, duration, type, prompt, src }
    progress: int = 100
    stage: str = "Complete"


class TranscribeRequest(BaseModel):
    audio_url: str
    duration: float = 0.0


class TranscribeResponse(BaseModel):
    captions: list[dict]  # [{ text, start, end, size, color, y, style }]


class SpeechRequest(BaseModel):
    text: str
    voice: str = "en-US-AriaNeural"


class SpeechResponse(BaseModel):
    audio_url: str
    duration: float = 0.0


class ExportRequest(BaseModel):
    project: dict  # Full project state from frontend


class ExportResponse(BaseModel):
    video_url: str
    progress: int = 100
    stage: str = "Complete"


# --------------------------------------------------------------------------- #
# Preset → Script mapping (Frontend presets → vstudio Script beats)
# --------------------------------------------------------------------------- #

PRESET_SCRIPTS = {
    "cinematic": Script(
        title="Cinematic Short",
        beats=[
            Beat(intent=BeatIntent.HOOK, text="The city never sleeps. Neither does the camera."),
            Beat(intent=BeatIntent.SETUP, text="Neon reflections on rain-slick streets tell a thousand stories."),
            Beat(intent=BeatIntent.BODY, text="Every frame is a painting. Every cut, a heartbeat."),
            Beat(intent=BeatIntent.PAYOFF, text="This is how you capture magic in 5 seconds."),
            Beat(intent=BeatIntent.CTA, text="Watch the full breakdown on our channel."),
        ],
    ),
    "anime": Script(
        title="Anime Style Short",
        beats=[
            Beat(intent=BeatIntent.HOOK, text="Power isn't given. It's animated into existence."),
            Beat(intent=BeatIntent.SETUP, text="When the ink bleeds into motion, worlds collide."),
            Beat(intent=BeatIntent.BODY, text="Frame by frame. Soul by soul. The story draws itself."),
            Beat(intent=BeatIntent.PAYOFF, text="The final frame hits different when you lived every line."),
            Beat(intent=BeatIntent.CTA, text="Subscribe for more animated breakdowns."),
        ],
    ),
    "3d": Script(
        title="3D Render Showcase",
        beats=[
            Beat(intent=BeatIntent.HOOK, text="One render. Infinite angles. Zero compromises."),
            Beat(intent=BeatIntent.SETUP, text="Light, material, camera — the holy trinity of 3D."),
            Beat(intent=BeatIntent.BODY, text="Watch how subsurface scattering changes everything."),
            Beat(intent=BeatIntent.PAYOFF, text="This took 4 hours to render. You're seeing it in 5 seconds."),
            Beat(intent=BeatIntent.CTA, text="Download the project file below."),
        ],
    ),
    "documentary": Script(
        title="Documentary Short",
        beats=[
            Beat(intent=BeatIntent.HOOK, text="The coast remembers what we forget."),
            Beat(intent=BeatIntent.SETUP, text="Every tide writes a story in the sand."),
            Beat(intent=BeatIntent.BODY, text="We followed the light for three days. This is what we found."),
            Beat(intent=BeatIntent.PAYOFF, text="Sometimes the smallest moment holds the biggest truth."),
            Beat(intent=BeatIntent.CTA, text="Share if this moved you."),
        ],
    ),
    "ugc": Script(
        title="UGC Talking Head",
        beats=[
            Beat(intent=BeatIntent.HOOK, text="Stop posting. Start connecting."),
            Beat(intent=BeatIntent.SETUP, text="The algorithm doesn't care about you. Your audience does."),
            Beat(intent=BeatIntent.BODY, text="Three hooks. Two cuts. One genuine moment. That's the formula."),
            Beat(intent=BeatIntent.PAYOFF, text="My last reel hit 2M views using exactly this."),
            Beat(intent=BeatIntent.CTA, text="Save this. Use it tomorrow."),
        ],
    ),
}

PRESET_SCENES = {
    "cinematic": "city",
    "anime": "abstract",
    "3d": "product",
    "documentary": "coast",
    "ugc": "studio",
}

# Style hints appended to the user's prompt so the video model gets a richer
# description than a bare sentence.
PRESET_STYLE_HINTS = {
    "cinematic": (
        "cinematic lighting, shallow depth of field, volumetric haze, film grain, "
        "anamorphic lens, highly detailed, 4k"
    ),
    "anime": (
        "anime key visual, cel shaded, vibrant colours, expressive linework, "
        "dynamic camera move, studio quality"
    ),
    "3d": (
        "3d render, physically based materials, soft studio lighting, subsurface "
        "scattering, ultra detailed, 4k"
    ),
    "documentary": (
        "documentary photography, natural light, handheld camera, realistic skin "
        "tones, subtle film grain"
    ),
    "ugc": (
        "authentic user-generated selfie video, natural indoor lighting, handheld "
        "camera, casual and realistic"
    ),
}

# --------------------------------------------------------------------------- #
# Adapter Server
# --------------------------------------------------------------------------- #

app = FastAPI(title="VANTA Studio Adapter", version="1.0.0")

# CORS for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-memory job store for progress polling
jobs: dict[str, dict] = {}


# --------------------------------------------------------------------------- #
# Paths & platform helpers
# --------------------------------------------------------------------------- #

# Anchored to the ai-video-editor project root so the server behaves the same
# no matter which working directory it was launched from.
PROJECT_ROOT = Path(__file__).resolve().parents[2]
GENERATED_DIR = PROJECT_ROOT / "generated"
ADAPTER_OUTPUT_DIR = PROJECT_ROOT / "adapter_output"

_FONT_CANDIDATES = [
    Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts" / "arial.ttf",
    Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts" / "segoeui.ttf",
    Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    Path("/System/Library/Fonts/Supplemental/Arial.ttf"),
]


def _pick_font() -> Optional[Path]:
    """First available system font (drawtext needs an explicit file on Windows)."""
    for candidate in _FONT_CANDIDATES:
        if candidate.exists():
            return candidate
    return None


def _filter_path(path: Path) -> str:
    """Escape a path so it can live inside an FFmpeg filter argument."""
    return str(path).replace("\\", "/").replace(":", r"\:").replace("'", r"\'")


def _media_duration(path: Path) -> float:
    """Duration of a media file in seconds (0.0 when it cannot be probed)."""
    try:
        result = subprocess.run(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "format=duration",
                "-of", "default=noprint_wrappers=1:nokey=1",
                str(path),
            ],
            check=True,
            capture_output=True,
            text=True,
        )
        return float(result.stdout.strip())
    except Exception:
        return 0.0


def _run_ffmpeg(cmd: list[str], cwd: Optional[Path] = None) -> subprocess.CompletedProcess:
    return subprocess.run(
        cmd,
        check=True,
        cwd=str(cwd) if cwd else None,
        capture_output=True,
        text=True,
    )


# --------------------------------------------------------------------------- #
# Export helpers
# --------------------------------------------------------------------------- #

CANVAS_BY_ASPECT = {
    "9:16": (720, 1280),
    "16:9": (1280, 720),
    "1:1": (1080, 1080),
}

# Frontend look presets → FFmpeg colour adjustments.
LOOK_FILTERS = {
    "warm": "eq=saturation=1.15:contrast=1.05",
    "teal": "colorbalance=rs=-0.08:bs=0.12",
    "vivid": "eq=saturation=1.35:contrast=1.10",
    "mono": "hue=s=0",
    "cinematic": "eq=saturation=1.05:contrast=1.12:gamma=0.95",
    "neon": "eq=saturation=1.4:gamma=1.05,colorbalance=rs=0.06:bs=0.10",
    "vhs": "eq=saturation=1.25:contrast=0.95",
}


def _ffmpeg_available() -> bool:
    try:
        subprocess.run(
            ["ffmpeg", "-version"], check=True, capture_output=True
        )
        return True
    except Exception:
        return False


def _download_remote(url: str, destination: Path) -> Optional[Path]:
    """Fetch a remote media file into the local cache (no silent fallback)."""
    try:
        destination.parent.mkdir(parents=True, exist_ok=True)
        request = urllib.request.Request(url, headers={"User-Agent": "vstudio-adapter/1.0"})
        with urllib.request.urlopen(request, timeout=120) as response:
            if response.status != 200:
                raise RuntimeError(f"HTTP {response.status}")
            with destination.open("wb") as handle:
                shutil.copyfileobj(response, handle)
        return destination
    except Exception as exc:
        print(f"[media] could not fetch {url}: {exc}")
        return None


def _resolve_media_path(src: Optional[str]) -> Optional[Path]:
    """Map a frontend media URL to a file the renderer can read from disk."""
    if not src or not isinstance(src, str):
        return None
    if src.startswith("blob:") or src.startswith("data:"):
        return None

    clean = src.split("?")[0].split("#")[0]
    if "/generated/" in clean:
        candidate = GENERATED_DIR / clean.split("/generated/")[-1]
        if candidate.exists():
            return candidate
    if clean.startswith("http"):
        name = Path(urlparse(clean).path).name
        candidate = GENERATED_DIR / name
        if candidate.exists():
            return candidate
        # Media produced by another backend (e.g. the Node render server) is
        # fetched once and cached so the render sees a real file.
        cached = GENERATED_DIR / "_remote" / name
        return _download_remote(clean, cached)
    candidate = Path(clean)
    return candidate if candidate.exists() else None


def _probe(path: Path) -> dict:
    """Stream info for a media file (has_video / has_audio / duration)."""
    info = {"has_video": False, "has_audio": False, "duration": 0.0}
    try:
        result = subprocess.run(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "stream=codec_type:format=duration",
                "-of", "json", str(path),
            ],
            check=True,
            capture_output=True,
            text=True,
        )
        import json as _json

        data = _json.loads(result.stdout or "{}")
        for stream in data.get("streams", []):
            if stream.get("codec_type") == "video":
                info["has_video"] = True
            elif stream.get("codec_type") == "audio":
                info["has_audio"] = True
        info["duration"] = float(data.get("format", {}).get("duration") or 0.0)
    except Exception:
        pass
    return info


def _ass_timestamp(seconds: float) -> str:
    seconds = max(0.0, float(seconds))
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = seconds % 60
    return f"{hours:d}:{minutes:02d}:{secs:05.2f}"


def _ass_text(value: str) -> str:
    return (
        str(value or "")
        .replace("\\", "/")
        .replace("{", "(")
        .replace("}", ")")
        .replace("\n", r"\N")
    )


def _wrap_caption(text: str, max_chars: int) -> str:
    """Wrap a caption into lines that fit inside the safe area.

    Long captions used to run off the edge of a 9:16 frame because ASS was
    built with ``WrapStyle: 2`` (no automatic wrapping) and zero margins.
    """
    words = str(text or "").split()
    if not words:
        return ""

    limit = max(8, int(max_chars))
    lines: list[str] = []
    current = ""
    for word in words:
        # A single word longer than the line is hard-split so it can never
        # overflow the frame.
        while len(word) > limit:
            if current:
                lines.append(current)
                current = ""
            lines.append(word[:limit])
            word = word[limit:]

        candidate = f"{current} {word}".strip()
        if current and len(candidate) > limit:
            lines.append(current)
            current = word
        else:
            current = candidate

    if current:
        lines.append(current)
    return r"\N".join(lines)


def _build_ass(captions: list[dict], width: int, height: int) -> str:
    """Build an ASS subtitle file for burned-in captions.

    Captions are wrapped manually and confined to safe horizontal margins so
    nothing is clipped in a vertical frame.
    """
    margin_x = max(24, int(round(width * 0.08)))
    usable_width = max(80, width - 2 * margin_x)

    # Font size follows the caption's own size (authored against a 1080 wide
    # canvas) with a sane floor.
    sizes = [float(c.get("size") or 0) for c in captions if c.get("size")]
    base_size = max(sizes) if sizes else 64.0
    font_size = max(18, int(round(base_size * width / 1080)))
    # Average glyph width for a bold sans-serif is roughly half the em.
    max_chars = max(10, int(usable_width / (font_size * 0.52)))

    header = [
        "[Script Info]",
        "ScriptType: v4.00+",
        f"PlayResX: {width}",
        f"PlayResY: {height}",
        # 0 = smart wrapping, top line wider than the rest.
        "WrapStyle: 0",
        "ScaledBorderAndShadow: yes",
        "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, "
        "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, "
        "BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Default,Arial,%d,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,1,2,%d,%d,80,1"
        % (font_size, margin_x, margin_x),
        "",
        "[Events]",
        "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]

    events = []
    for cap in captions:
        raw = str(cap.get("text") or "").strip()
        if not raw:
            continue
        text = _ass_text(_wrap_caption(raw, max_chars))
        start = float(cap.get("start") or 0)
        end = float(cap.get("end") or start + 2)
        margin_v = int(max(0, (100 - float(cap.get("y") or 82)) / 100 * height))
        events.append(
            f"Dialogue: 0,{_ass_timestamp(start)},{_ass_timestamp(end)},Default,,"
            f"{margin_x},{margin_x},{margin_v},,{text}"
        )

    return "\n".join(header + events) + "\n"


def _render_project(project: dict, job_id: str, base_url: str) -> dict:
    """Render the frontend project state to an MP4 with FFmpeg."""
    meta = project.get("project") or {}
    aspect = meta.get("aspect") or "9:16"
    fps = int(meta.get("fps") or 30)
    width, height = CANVAS_BY_ASPECT.get(aspect, CANVAS_BY_ASPECT["9:16"])

    ADAPTER_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    GENERATED_DIR.mkdir(parents=True, exist_ok=True)

    clips = [c for c in (project.get("clips") or []) if isinstance(c, dict)]
    clips.sort(key=lambda c: float(c.get("start") or 0))

    # Clips reference their media by id; build the lookup once.
    media_sources: dict[str, str] = {}
    for item in project.get("media") or []:
        if isinstance(item, dict) and item.get("id") and item.get("src"):
            media_sources[str(item["id"])] = str(item["src"])

    cmd: list[str] = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    filters: list[str] = []
    video_labels: list[str] = []
    audio_labels: list[str] = []
    extra_audio: list[str] = []
    index = 0

    if not clips:
        clips = [{"name": "VANTA Studio", "duration": 3.0, "start": 0.0, "src": None}]

    for number, clip in enumerate(clips):
        duration = max(0.2, float(clip.get("duration") or 1.0))
        trim_start = max(0.0, float(clip.get("trimStart") or 0.0))
        volume = max(0.0, min(2.0, float(clip.get("volume") or 100) / 100))
        src = clip.get("src") or media_sources.get(str(clip.get("mediaId") or ""))
        path = _resolve_media_path(src)
        v_label, a_label = f"v{number}", f"a{number}"

        if path:
            info = _probe(path)
            cmd += ["-i", str(path)]
            v_index, a_index = index, index
            index += 1

            if info["has_video"]:
                look = LOOK_FILTERS.get(str(clip.get("filter") or "").lower())
                chain = [
                    f"[{v_index}:v]trim=start={trim_start}:duration={duration}",
                    "setpts=PTS-STARTPTS",
                    f"scale={width}:{height}:force_original_aspect_ratio=decrease",
                    f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2",
                    "setsar=1",
                    f"fps={fps}",
                ]
                if look:
                    chain.append(look)
                chain.append("format=yuv420p")
                filters.append(",".join(chain) + f"[{v_label}]")
                video_labels.append(f"[{v_label}]")
            else:
                cmd += [
                    "-f", "lavfi", "-i",
                    f"color=c=0x14141c:s={width}x{height}:r={fps}:d={duration}",
                ]
                a_index = index
                index += 1
                filters.append(
                    f"[{a_index}:v]scale={width}:{height},setsar=1,fps={fps},format=yuv420p[{v_label}]"
                )
                video_labels.append(f"[{v_label}]")

            if info["has_audio"]:
                filters.append(
                    f"[{a_index}:a]atrim=start={trim_start}:duration={duration},"
                    "asetpts=N/SR/TB,"
                    "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
                    f"volume={volume}[{a_label}]"
                )
            else:
                cmd += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
                a_index = index
                index += 1
                filters.append(
                    f"[{a_index}:a]atrim=duration={duration},asetpts=N/SR/TB,"
                    f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[{a_label}]"
                )
            audio_labels.append(f"[{a_label}]")
        else:
            # No usable source: keep the timeline shape with a plain panel.
            # (No debug text is burned into the frame - the export must look
            # like the video, not like a debug view.)
            print(f"[export] clip {number} has no readable media source ({src!r})")
            cmd += [
                "-f", "lavfi", "-i",
                f"color=c=0x14141c:s={width}x{height}:r={fps}:d={duration}",
                "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
            ]
            v_index, a_index = index, index + 1
            index += 2
            filters.append(
                f"[{v_index}:v]scale={width}:{height},setsar=1,fps={fps},format=yuv420p[{v_label}]"
            )
            video_labels.append(f"[{v_label}]")
            filters.append(
                f"[{a_index}:a]atrim=duration={duration},asetpts=N/SR/TB,"
                f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[{a_label}]"
            )
            audio_labels.append(f"[{a_label}]")

    # Music / voiceover tracks that exist on disk.
    for number, track in enumerate(project.get("audio") or []):
        if not isinstance(track, dict):
            continue
        path = _resolve_media_path(track.get("src"))
        if not path:
            continue
        info = _probe(path)
        if not info["has_audio"]:
            continue
        cmd += ["-i", str(path)]
        track_index = index
        index += 1
        duration = float(track.get("duration") or info["duration"] or 5.0)
        start = float(track.get("start") or 0.0)
        volume = max(0.0, min(2.0, float(track.get("volume") or 100) / 100))
        label = f"aux{number}"
        filters.append(
            f"[{track_index}:a]atrim=duration={duration},asetpts=N/SR/TB,"
            "aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,"
            f"adelay={int(start * 1000)}|{int(start * 1000)},volume={volume}[{label}]"
        )
        extra_audio.append(f"[{label}]")

    # Concat the visual segments, then mix in the standalone audio tracks.
    concat_inputs = "".join(f"{v}{a}" for v, a in zip(video_labels, audio_labels))
    filters.append(
        f"{concat_inputs}concat=n={len(video_labels)}:v=1:a=1[vcat][acat]"
    )

    if extra_audio:
        mix_inputs = "[acat]" + "".join(extra_audio)
        filters.append(
            f"{mix_inputs}amix=inputs={len(extra_audio) + 1}:duration=longest:dropout_transition=0[aout]"
        )
    else:
        filters.append("[acat]anull[aout]")

    # Burn captions in.
    captions = [c for c in (project.get("captions") or []) if isinstance(c, dict)]
    if captions:
        ass_file = ADAPTER_OUTPUT_DIR / f"captions_{job_id}.ass"
        ass_file.write_text(_build_ass(captions, width, height), encoding="utf-8")
        filters.append(f"[vcat]ass=filename={ass_file.name}[vsub]")
        video_out = "[vsub]"
    else:
        video_out = "[vcat]"

    # Title cards from the text track.
    texts = [t for t in (project.get("texts") or []) if isinstance(t, dict)]
    font = _pick_font()
    for number, item in enumerate(texts):
        text = str(item.get("text") or "").strip()
        if not text:
            continue
        text_file = ADAPTER_OUTPUT_DIR / f"overlay_{job_id}_{number}.txt"
        text_file.write_text(text, encoding="utf-8")
        start = float(item.get("start") or 0)
        end = start + float(item.get("duration") or 3)
        size = max(14, int(float(item.get("size") or 48) * height / 1920))
        draw = [
            f"textfile={text_file.name}",
            "fontcolor=white",
            f"fontsize={size}",
            "x=(w-text_w)/2",
            f"y=h*{max(0.0, min(1.0, float(item.get('y') or 50) / 100))}-text_h/2",
            "box=1",
            "boxcolor=black@0.35",
            "boxborderw=10",
            f"enable='between(t,{start:.2f},{end:.2f})'",
        ]
        if font:
            draw.insert(0, f"fontfile='{_filter_path(font)}'")
        label = f"txt{number}"
        filters.append(f"{video_out}drawtext=" + ":".join(draw) + f"[{label}]")
        video_out = f"[{label}]"

    output_path = GENERATED_DIR / f"export_{job_id}.mp4"
    cmd += [
        "-filter_complex", ";".join(filters),
        "-map", video_out,
        "-map", "[aout]",
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k",
        "-movflags", "+faststart",
        str(output_path),
    ]

    print(f"[export] Rendering: {' '.join(cmd)}")
    _run_ffmpeg(cmd, cwd=ADAPTER_OUTPUT_DIR)

    return {
        "video_url": f"{base_url}/generated/{output_path.name}",
        "progress": 100,
        "stage": "Complete",
    }


# --------------------------------------------------------------------------- #
# Helper: Run async task with progress updates
# --------------------------------------------------------------------------- #

async def run_with_progress(job_id: str, stages: list[tuple[int, str]], coro):
    """Run a coroutine and update job progress through stages."""
    job = jobs[job_id]
    for progress, stage in stages:
        await asyncio.sleep(0.1)  # Small delay for UI
        job["progress"] = progress
        job["stage"] = stage
    result = await coro
    job["progress"] = 100
    job["stage"] = "Complete"
    job["result"] = result
    job["done"] = True
    return result


# --------------------------------------------------------------------------- #
# /api/generate — AI Video Generation (real text-to-video render)
# --------------------------------------------------------------------------- #

def _build_video_prompt(user_prompt: str, preset: str) -> str:
    """Combine the user's idea with the preset's visual style."""
    base = (user_prompt or "").strip()
    hint = PRESET_STYLE_HINTS.get(preset, "")
    if not base:
        base = "A cinematic short video scene"
    if not hint:
        return base
    separator = " " if base[-1] in ".!?," else ". "
    return f"{base}{separator}{hint}"


def _choose_clip_duration(result, requested: float) -> float:
    """Length of the clip we keep: the requested duration, cut on a caption
    boundary when the model produced a longer take."""
    captions = [c for c in (result.captions or []) if c.get("end")]
    if captions:
        ends = sorted(float(c["end"]) for c in captions)
        boundary = max((end for end in ends if end <= requested), default=0.0)
        if boundary >= requested * 0.6:
            return round(boundary, 2)

    available = result.duration or _media_duration(result.video_path)
    if available and available < requested:
        return round(max(1.0, available), 2)
    return float(requested)


def _normalize_video(source: Path, destination: Path, width: int, height: int, duration: float) -> None:
    """Scale/pad real footage to the project canvas and trim it.

    The source audio is dropped: the narration is delivered as its own voice
    track so the timeline never double-plays it.
    """
    vf = (
        f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
        f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p"
    )
    cmd = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-i", str(source),
        "-vf", vf,
        "-an",
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-t", f"{duration:.2f}",
        str(destination),
    ]
    _run_ffmpeg(cmd)


def _trim_audio(source: Path, destination: Path, duration: float) -> None:
    """Trim a narration track to the clip length (kept in sync with the video)."""
    base = [
        "ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
        "-i", str(source),
        "-t", f"{duration:.2f}",
    ]
    try:
        _run_ffmpeg(base + ["-c:a", "libmp3lame", "-q:a", "3", str(destination)])
    except Exception:
        _run_ffmpeg(base + ["-c:a", "copy", str(destination)])


@app.post("/api/generate", response_model=GenerateResponse)
async def generate_video(payload: GenerateRequest, http_request: Request):
    """Generate AI video with a real text-to-video model.

    The footage comes from the configured video provider (Cutline Studio
    backend -> Hugging Face text-to-video Space). There is no synthetic
    fallback: when the render fails the error is returned to the editor.
    """
    job_id = uuid.uuid4().hex[:12]
    jobs[job_id] = {"progress": 0, "stage": "Starting…", "done": False}

    preset = payload.preset.lower()
    if preset not in PRESET_SCRIPTS:
        raise HTTPException(400, detail=f"Unknown preset: {preset}")

    scene = PRESET_SCENES[preset]
    duration = max(2, min(60, int(payload.duration or 5)))
    aspect = payload.aspect if payload.aspect in ("9:16", "16:9", "1:1") else "9:16"
    base_url = str(http_request.base_url).rstrip("/")
    width, height = CANVAS_BY_ASPECT[aspect]
    prompt = _build_video_prompt(payload.prompt, preset)

    async def do_generate():
        ADAPTER_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
        GENERATED_DIR.mkdir(parents=True, exist_ok=True)

        def report(message: str, percent: int, stage: str = "") -> None:
            jobs[job_id]["stage"] = str(message)
            jobs[job_id]["progress"] = max(0, min(99, int(percent)))

        report("Contacting the AI render backend…", 8)

        try:
            provider = build_video_provider()
            result = await asyncio.to_thread(
                provider.generate, prompt, aspect, duration, report
            )
        except VideoProviderError as exc:
            raise HTTPException(502, detail=f"AI video generation failed: {exc}") from exc
        except Exception as exc:
            raise HTTPException(500, detail=f"AI video generation failed: {exc}") from exc

        if not result.video_path.exists() or result.video_path.stat().st_size == 0:
            raise HTTPException(502, detail="The render backend returned an empty video file.")

        report("Trimming and formatting the footage…", 93)
        target = _choose_clip_duration(result, duration)

        # --- Normalise the real footage to the project canvas -----------------
        video_filename = f"video_{job_id}.mp4"
        video_path = GENERATED_DIR / video_filename
        try:
            await asyncio.to_thread(
                _normalize_video, result.video_path, video_path, width, height, target
            )
        except Exception as exc:
            raise HTTPException(500, detail=f"Could not format the rendered video: {exc}") from exc

        # --- Narration --------------------------------------------------------
        vo_filename = f"vo_{job_id}.mp3"
        vo_path = GENERATED_DIR / vo_filename
        if result.audio_path and result.audio_path.exists():
            try:
                await asyncio.to_thread(_trim_audio, result.audio_path, vo_path, target)
            except Exception as exc:
                raise HTTPException(500, detail=f"Could not prepare the narration: {exc}") from exc
        else:
            words: list[str] = []
            max_words = max(3, int(target * 2.6))
            for beat in PRESET_SCRIPTS[preset].beats:
                words.extend(beat.text.split())
                if len(words) >= max_words:
                    break
            narration_text = " ".join(words[:max_words])
            try:
                await asyncio.to_thread(
                    EdgeTTS().synthesize, narration_text, "en-US-AriaNeural", str(vo_path)
                )
            except Exception as exc:
                raise HTTPException(
                    502, detail=f"Narration synthesis failed: {exc}"
                ) from exc

        clip_duration = _media_duration(video_path) or target

        media_entry = {
            "id": f"m-ai-{job_id}",
            "name": f"AI — {preset.title()} {duration}s",
            "scene": scene,
            "duration": round(clip_duration, 2),
            "type": "ai",
            "prompt": payload.prompt,
            "source": result.source,
            "src": f"{base_url}/generated/{video_filename}",
            "audio_url": f"{base_url}/generated/{vo_filename}",
            "warnings": list(result.warnings or []),
        }

        jobs[job_id]["media"] = media_entry
        return media_entry

    try:
        media = await run_with_progress(job_id, [(10, "Rendering AI footage…")], do_generate())
    except HTTPException:
        jobs[job_id]["stage"] = "Failed"
        raise
    except Exception as exc:
        jobs[job_id]["stage"] = "Failed"
        print(f"[generate] Failed: {exc}")
        raise HTTPException(500, detail=f"Generation failed: {exc}")

    return GenerateResponse(media=media)


# --------------------------------------------------------------------------- #
# /api/transcribe — Auto-Captions from Audio
# --------------------------------------------------------------------------- #

@app.post("/api/transcribe", response_model=TranscribeResponse)
async def transcribe_audio(request: TranscribeRequest):
    """Generate captions from audio using ASR."""
    audio_url = request.audio_url
    audio_path = audio_url
    temp_file = None

    # Files served by this adapter are read straight from disk: downloading
    # them over HTTP would block the event loop on our own server. Audio that
    # lives on another backend (e.g. the Node render server) is fetched once.
    if "/generated/" in audio_url:
        filename = audio_url.split("/generated/")[-1].split("?")[0].split("#")[0]
        local_candidate = GENERATED_DIR / filename
        if local_candidate.exists():
            audio_path = str(local_candidate)
    if audio_path == audio_url and audio_url.startswith("http"):
        temp_file = tempfile.NamedTemporaryFile(suffix=".mp3", delete=False)
        try:
            await asyncio.to_thread(urllib.request.urlretrieve, audio_url, temp_file.name)
        except Exception as exc:
            os.unlink(temp_file.name)
            raise HTTPException(500, detail=f"Could not download the audio: {exc}") from exc
        audio_path = temp_file.name

    if not Path(audio_path).exists():
        raise HTTPException(404, detail=f"Audio not found: {audio_url}")

    # Real ASR only - a mock transcript would put invented words in the video.
    try:
        asr = FasterWhisperASR(model_size="base")
        tx, capset = await asyncio.to_thread(
            generate_captions,
            audio_path,
            CaptionStyle(
                name="Karaoke",
                anim=CaptionAnim.KARAOKE,
                highlight_color="#FFD60A",
                max_words_per_line=5,
            ),
            asr,
        )
    except Exception as exc:
        print(f"[transcribe] Speech recognition failed: {exc}")
        raise HTTPException(
            500, detail=f"Speech recognition failed: {exc}"
        ) from exc

    captions = []
    for i, line in enumerate(capset.lines):
        words = [tx.words[idx] for idx in line.word_indices]
        if not words:
            continue
        start = words[0].start_ms / 1000.0
        end = words[-1].end_ms / 1000.0
        captions.append({
            "text": line.text,
            "start": round(start, 2),
            "end": round(end, 2),
            "size": 64,
            "color": "#ffffff",
            "y": 82,
            "style": "karaoke",
        })

    # Clean up temp file
    if temp_file:
        os.unlink(temp_file.name)

    return TranscribeResponse(captions=captions)


# --------------------------------------------------------------------------- #
# /api/tts — Voiceover synthesis
# --------------------------------------------------------------------------- #

@app.post("/api/tts", response_model=SpeechResponse)
async def synthesize_speech(payload: SpeechRequest, http_request: Request):
    """Synthesize a voiceover line with EdgeTTS.

    Real speech audio - a silent or simulated track would be a fake.
    """
    text = (payload.text or "").strip()
    if not text:
        raise HTTPException(400, detail="There is nothing to synthesize.")

    base_url = str(http_request.base_url).rstrip("/")
    GENERATED_DIR.mkdir(parents=True, exist_ok=True)
    job_id = uuid.uuid4().hex[:12]
    output_path = GENERATED_DIR / f"tts_{job_id}.mp3"

    try:
        await asyncio.to_thread(
            EdgeTTS().synthesize, text, payload.voice or "en-US-AriaNeural", str(output_path)
        )
    except Exception as exc:
        raise HTTPException(502, detail=f"Voice synthesis failed: {exc}") from exc

    if not output_path.exists() or output_path.stat().st_size == 0:
        raise HTTPException(502, detail="The voice synthesizer produced an empty file.")

    return SpeechResponse(
        audio_url=f"{base_url}/generated/{output_path.name}",
        duration=round(_media_duration(output_path) or 0.0, 2),
    )


# --------------------------------------------------------------------------- #
# /api/export — Render Final Video from Timeline
# --------------------------------------------------------------------------- #

@app.post("/api/export", response_model=ExportResponse)
async def export_video(payload: ExportRequest, http_request: Request):
    """Export timeline to video using FFmpeg.

    Receives full project state from frontend, builds the render plan and
    produces a real MP4 in generated/.
    """
    job_id = uuid.uuid4().hex[:12]
    jobs[job_id] = {"progress": 0, "stage": "Preparing render…", "done": False}
    base_url = str(http_request.base_url).rstrip("/")

    stages = [
        (10, "Building timeline…"),
        (25, "Conforming clips…"),
        (50, "Generating captions ASS…"),
        (75, "Running FFmpeg…"),
        (95, "Finalizing…"),
    ]

    async def do_export():
        return await asyncio.to_thread(
            _render_project, payload.project or {}, job_id, base_url
        )

    try:
        result = await run_with_progress(job_id, stages, do_export())
    except Exception as exc:
        jobs[job_id]["stage"] = "Failed"
        print(f"[export] Failed: {exc}")
        raise HTTPException(500, detail=f"Export failed: {exc}")

    return ExportResponse(**result)


# --------------------------------------------------------------------------- #
# Job Progress Polling (for future frontend upgrade)
# --------------------------------------------------------------------------- #

@app.get("/api/job/{job_id}")
async def job_status(job_id: str):
    if job_id not in jobs:
        raise HTTPException(404, "Job not found")
    job = jobs[job_id]
    return {
        "progress": job.get("progress", 0),
        "stage": job.get("stage", "Waiting…"),
        "done": job.get("done", False),
        "result": job.get("result"),
    }


# --------------------------------------------------------------------------- #
# Static Files (Generated Videos)
# --------------------------------------------------------------------------- #

GENERATED_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/generated", StaticFiles(directory=str(GENERATED_DIR)), name="generated")


# --------------------------------------------------------------------------- #
# Health Check
# --------------------------------------------------------------------------- #

@app.get("/api/health")
async def health():
    providers = {
        # The script agent (Gemini) runs in the AI render backend, not here.
        "llm": "render-backend",
        "tts": "none",
        "asr": "none",
    }
    if os.getenv("OPENAI_API_KEY"):
        providers["llm"] = "openai"
    try:
        import edge_tts  # noqa: F401

        providers["tts"] = "edge"
    except Exception:
        pass
    try:
        import faster_whisper  # noqa: F401

        providers["asr"] = "faster-whisper"
    except Exception:
        pass

    video = await asyncio.to_thread(describe_video_providers)
    reachable = [item for item in video if item.get("reachable")]

    return {
        "ok": True,
        "vstudio": "connected",
        "providers": providers,
        "video_providers": video,
        "video_ready": bool(reachable),
        "ffmpeg": _ffmpeg_available(),
    }


# Frontend health probes use the bare /health path.
@app.get("/health")
async def health_alias():
    return await health()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)