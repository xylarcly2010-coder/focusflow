"""FastAPI REST API — OpenAPI contracts for the AI video editor.

Run: uvicorn vstudio.api:app --reload
"""

from __future__ import annotations

import os
import tempfile
import uuid
from pathlib import Path
from typing import Optional

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from .models import (
    AspectRatio,
    Beat,
    BeatIntent,
    CaptionStyle,
    Clip,
    ClipCandidate,
    HookRating,
    MediaRef,
    Narration,
    ReframePlan,
    Script,
    Timeline,
    Track,
    TrackType,
    Transition,
    TransitionKind,
)
from .providers import EdgeTTS, FasterWhisperASR, MockASR, MockLLM, MockTTS, OpenAILLM
from .timeline import (
    add_media,
    conform_timeline,
    ensure_default_tracks,
    ripple_delete,
    ripple_insert,
    ripple_trim_head,
    ripple_trim_tail,
    set_speed,
    set_transform_keyframe,
    split_at,
)
from .captions import generate_captions, render_caption_set_to_ass
from .narrator import script_to_narration
from .clipper import generate_candidates
from .hooks import rate_hook

app = FastAPI(title="vstudio AI Video Editor API", version="0.1.0")

# --- Provider singletons (DI in real app) ---
# Mocks are opt-in (VSTUDIO_ALLOW_MOCKS=1) so that a missing key fails loudly
# instead of silently returning invented captions, narration or analysis.
ALLOW_MOCKS = os.getenv("VSTUDIO_ALLOW_MOCKS") == "1"
if ALLOW_MOCKS:
    LLM = MockLLM()
    TTS = MockTTS()
    ASR = MockASR()
else:
    LLM = OpenAILLM() if os.getenv("OPENAI_API_KEY") else None
    TTS = EdgeTTS() if os.getenv("EDGE_TTS") else None
    ASR = FasterWhisperASR() if os.getenv("WHISPER") else None


def _require(provider, env_var: str, label: str):
    """Return a provider or fail with an actionable message."""
    if provider is None:
        raise HTTPException(
            503,
            f"{label} is not configured. Set {env_var} (or VSTUDIO_ALLOW_MOCKS=1 "
            f"for the offline demo).",
        )
    return provider

# In-memory project store (replace with DB)
PROJECTS: dict[str, Timeline] = {}
ASSETS: dict[str, MediaRef] = {}


# --------------------------------------------------------------------------- #
# Request/Response models (API contracts)
# --------------------------------------------------------------------------- #


class ProjectCreate(BaseModel):
    name: str = "Untitled"
    aspect: AspectRatio = AspectRatio.PORTRAIT_9_16
    fps: float = 30.0


class ProjectOut(BaseModel):
    id: str
    name: str
    aspect: AspectRatio
    fps: float
    duration_ms: float
    tracks: int


class AssetUploadResponse(BaseModel):
    asset_id: str
    media_type: str
    duration_ms: Optional[float] = None


class ClipAddRequest(BaseModel):
    asset_id: str
    track_type: TrackType
    at_ms: float = 0
    src_in_ms: float = 0
    duration_src_ms: Optional[float] = None
    track_id: Optional[str] = None


class ClipMoveRequest(BaseModel):
    clip_id: str
    new_start_ms: float


class ClipTrimRequest(BaseModel):
    clip_id: str
    new_src_in_ms: Optional[float] = None
    new_duration_src_ms: Optional[float] = None


class ClipSplitRequest(BaseModel):
    clip_id: str
    at_timeline_ms: float


class ClipSpeedRequest(BaseModel):
    clip_id: str
    keys: list[dict]  # [{t, speed}] in source ms


class ClipTransformRequest(BaseModel):
    clip_id: str
    prop: str  # pos_x, pos_y, zoom, rotation
    src_t_ms: float
    value: float


class CaptionGenerateRequest(BaseModel):
    asset_id: str
    style_id: Optional[str] = None
    language: str = "en"


class NarrationRequest(BaseModel):
    script: Script
    voice_id: str = "en-US-AriaNeural"
    output_dir: str = "./output"


class ClipperRequest(BaseModel):
    timeline_id: str
    transcript_asset_id: str
    target_aspect: AspectRatio = AspectRatio.PORTRAIT_9_16
    max_candidates: int = 5


class HookRateRequest(BaseModel):
    transcript_asset_id: str
    video_cuts_in_3s: int = 0
    audio_onset_db: float = -60.0


# --------------------------------------------------------------------------- #
# Helper
# --------------------------------------------------------------------------- #


def get_project(pid: str) -> Timeline:
    if pid not in PROJECTS:
        raise HTTPException(404, "Project not found")
    return PROJECTS[pid]


def get_asset(aid: str) -> MediaRef:
    if aid not in ASSETS:
        raise HTTPException(404, "Asset not found")
    return ASSETS[aid]


# --------------------------------------------------------------------------- #
# Projects
# --------------------------------------------------------------------------- #


@app.post("/projects", response_model=ProjectOut)
def create_project(req: ProjectCreate):
    tl = Timeline(name=req.name, aspect=req.aspect, fps=req.fps)
    ensure_default_tracks(tl)
    PROJECTS[tl.id] = tl
    return ProjectOut(id=tl.id, name=tl.name, aspect=tl.aspect, fps=tl.fps, duration_ms=0, tracks=len(tl.tracks))


@app.get("/projects/{pid}", response_model=ProjectOut)
def get_project_info(pid: str):
    tl = get_project(pid)
    return ProjectOut(
        id=tl.id,
        name=tl.name,
        aspect=tl.aspect,
        fps=tl.fps,
        duration_ms=tl.duration_ms,
        tracks=len(tl.tracks),
    )


@app.get("/projects")
def list_projects():
    return [
        ProjectOut(id=tl.id, name=tl.name, aspect=tl.aspect, fps=tl.fps, duration_ms=tl.duration_ms, tracks=len(tl.tracks))
        for tl in PROJECTS.values()
    ]


@app.delete("/projects/{pid}")
def delete_project(pid: str):
    PROJECTS.pop(pid, None)
    return {"ok": True}


# --------------------------------------------------------------------------- #
# Assets (media upload)
# --------------------------------------------------------------------------- #


@app.post("/assets", response_model=AssetUploadResponse)
async def upload_asset(file: UploadFile = File(...), media_type: str = Form("video")):
    # Save to temp; in production use object storage
    suffix = Path(file.filename).suffix
    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        content = await file.read()
        tmp.write(content)
        tmp_path = tmp.name

    asset_id = f"asset_{uuid.uuid4().hex[:10]}"
    # Probe duration (ffprobe) — simplified
    duration_ms = None
    try:
        import subprocess, json

        probe = subprocess.run(
            ["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", tmp_path],
            capture_output=True,
            text=True,
            check=True,
        )
        dur = float(json.loads(probe.stdout)["format"]["duration"])
        duration_ms = dur * 1000
    except Exception:
        pass

    ref = MediaRef(asset_id=asset_id, path=tmp_path, media_type=media_type, duration_ms=duration_ms)
    ASSETS[asset_id] = ref
    return AssetUploadResponse(asset_id=asset_id, media_type=media_type, duration_ms=duration_ms)


@app.get("/assets/{aid}")
def get_asset_info(aid: str):
    return get_asset(aid)


# --------------------------------------------------------------------------- #
# Timeline / Clips
# --------------------------------------------------------------------------- #


@app.post("/projects/{pid}/clips", response_model=Clip)
def add_clip(pid: str, req: ClipAddRequest):
    tl = get_project(pid)
    media = get_asset(req.asset_id)
    clip = add_media(
        tl,
        media,
        req.track_type,
        at_ms=req.at_ms,
        src_in_ms=req.src_in_ms,
        duration_src_ms=req.duration_src_ms,
        track_id=req.track_id,
    )
    return clip


@app.patch("/projects/{pid}/clips/{cid}/move")
def move_clip(pid: str, cid: str, req: ClipMoveRequest):
    tl = get_project(pid)
    tr, clip, _ = _find_clip(tl, cid)
    clip.start_ms = req.new_start_ms
    return clip


@app.patch("/projects/{pid}/clips/{cid}/trim")
def trim_clip(pid: str, cid: str, req: ClipTrimRequest):
    tl = get_project(pid)
    if req.new_src_in_ms is not None:
        ripple_trim_head(tl, cid, req.new_src_in_ms)
    if req.new_duration_src_ms is not None:
        ripple_trim_tail(tl, cid, req.new_duration_src_ms)
    tr, clip, _ = _find_clip(tl, cid)
    return clip


@app.post("/projects/{pid}/clips/{cid}/split", response_model=Clip)
def split_clip(pid: str, cid: str, req: ClipSplitRequest):
    tl = get_project(pid)
    right = split_at(tl, cid, req.at_timeline_ms)
    return right


@app.delete("/projects/{pid}/clips/{cid}")
def delete_clip(pid: str, cid: str):
    tl = get_project(pid)
    ripple_delete(tl, cid)
    return {"ok": True}


@app.patch("/projects/{pid}/clips/{cid}/speed")
def set_clip_speed(pid: str, cid: str, req: ClipSpeedRequest):
    tl = get_project(pid)
    tr, clip, _ = _find_clip(tl, cid)
    from .models import SpeedKey

    keys = [SpeedKey(t=k["t"], speed=k["speed"]) for k in req.keys]
    set_speed(clip, keys)
    return clip


@app.patch("/projects/{pid}/clips/{cid}/transform")
def set_clip_transform(pid: str, cid: str, req: ClipTransformRequest):
    tl = get_project(pid)
    tr, clip, _ = _find_clip(tl, cid)
    set_transform_keyframe(clip, req.prop, req.src_t_ms, req.value)
    return clip


# --------------------------------------------------------------------------- #
# Conform / Render
# --------------------------------------------------------------------------- #


@app.post("/projects/{pid}/conform")
def conform_project(pid: str):
    tl = get_project(pid)
    conformed = conform_timeline(tl)
    return {
        "clips": [
            {
                "clip_id": c.clip.id,
                "track_id": c.clip.track_id,
                "tl_start": c.tl_start,
                "tl_end": c.tl_end,
                "src_start": c.src_start,
                "src_end": c.src_end,
            }
            for c in conformed
        ],
        "duration_ms": tl.duration_ms,
    }


# --------------------------------------------------------------------------- #
# Captions
# --------------------------------------------------------------------------- #


@app.post("/projects/{pid}/captions/generate")
def generate_captions_api(pid: str, req: CaptionGenerateRequest):
    tl = get_project(pid)
    media = get_asset(req.asset_id)
    # Use default style or create one
    style = CaptionStyle(name="Default Karaoke", anim="karaoke")
    if req.style_id:
        # In real app, fetch from style library
        pass
    tx, capset = generate_captions(
        media.path,
        style,
        asr=_require(ASR, "WHISPER=1", "Speech recognition"),
        language=req.language,
    )
    tl.captions.append(capset)
    return {"transcript_id": tx.id, "caption_set_id": capset.id, "lines": len(capset.lines)}


@app.get("/projects/{pid}/captions/{capset_id}/ass")
def export_captions_ass(pid: str, capset_id: str):
    tl = get_project(pid)
    capset = next((c for c in tl.captions if c.id == capset_id), None)
    if not capset:
        raise HTTPException(404, "Caption set not found")
    tx = None  # In real app, fetch transcript by capset.transcript_id
    # Mock transcript for demo
    from .captions import Transcript, Word

    tx = Transcript(media_asset_id="", language="en", words=[], text="")
    conformed = conform_timeline(tl)
    ass = render_caption_set_to_ass(capset, tx, capset.lines[0].style_id, conformed, tl.aspect) if capset.lines else ""
    return JSONResponse(content={"ass": ass}, media_type="text/plain")


# --------------------------------------------------------------------------- #
# Narration (Script → VO → Scenes)
# --------------------------------------------------------------------------- #


@app.post("/projects/{pid}/narration", response_model=Narration)
def create_narration(pid: str, req: NarrationRequest):
    tl = get_project(pid)
    narration = script_to_narration(
        req.script,
        req.voice_id,
        _require(LLM, "OPENAI_API_KEY", "The script model"),
        _require(TTS, "EDGE_TTS=1", "Text to speech"),
        _require(ASR, "WHISPER=1", "Speech recognition"),
        req.output_dir,
    )
    # Add VO clip to voiceover track
    vo_media = MediaRef(asset_id=narration.vo_asset_id, path=f"{req.output_dir}/vo_{req.script.id}.wav", media_type="audio")
    add_media(tl, vo_media, TrackType.VOICEOVER, at_ms=0, transcript_id=narration.transcript_id)
    return narration


# --------------------------------------------------------------------------- #
# Auto-Clipper
# --------------------------------------------------------------------------- #


@app.post("/clipper/candidates", response_model=list[ClipCandidate])
def clipper_candidates(req: ClipperRequest):
    tl = get_project(req.timeline_id)
    tx_asset = get_asset(req.transcript_asset_id)
    # Load transcript (mock)
    from .captions import Transcript, Word

    tx = Transcript(media_asset_id=tx_asset.asset_id, language="en", words=[], text="")
    cands = generate_candidates(
        req.timeline_id,
        tx,
        _require(LLM, "OPENAI_API_KEY", "The script model"),
        req.target_aspect,
        req.max_candidates,
    )
    return cands


# --------------------------------------------------------------------------- #
# Hook Rating
# --------------------------------------------------------------------------- #


@app.post("/hooks/rate", response_model=HookRating)
def hook_rate(req: HookRateRequest):
    tx_asset = get_asset(req.transcript_asset_id)
    from .captions import Transcript, Word

    tx = Transcript(media_asset_id=tx_asset.asset_id, language="en", words=[], text="")
    rating = rate_hook(
        tx,
        _require(LLM, "OPENAI_API_KEY", "The script model"),
        req.video_cuts_in_3s,
        req.audio_onset_db,
    )
    return rating


# --------------------------------------------------------------------------- #
# Styles
# --------------------------------------------------------------------------- #


@app.post("/styles", response_model=CaptionStyle)
def create_style(style: CaptionStyle):
    return style


@app.get("/styles/presets")
def list_presets():
    """Return CapCut-style preset catalog."""
    return [
        CaptionStyle(name="Karaoke Highlight", anim="karaoke", highlight_color="#FFD60A"),
        CaptionStyle(name="Pop Bounce", anim="pop", pop_scale=1.4),
        CaptionStyle(name="Boxed Headline", box=True, case="upper", weight=900),
        CaptionStyle(name="Pill Lower Third", pill=True, size=48, safe_margin_bottom=0.22),
        CaptionStyle(name="Creator High Contrast", stroke_width=5, stroke_color="#000000", highlight_color="#00FF88"),
    ]


# --------------------------------------------------------------------------- #
# Import helper (used in clip move)
# --------------------------------------------------------------------------- #

from .timeline import _find_clip