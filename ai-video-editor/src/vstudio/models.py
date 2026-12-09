"""Domain models — the single source of truth for all vstudio data schemas.

These pydantic models are both the runtime types and the JSON Schema source
(run ``python -m vstudio.scripts.export_schemas`` to emit ``schemas/*.json``).

Design rule (the *timestamp lock*):
  * Any word, keyframe, or animation timing attached to media is stored in
    **source media time** (ms from the start of that media file).
  * Timeline positions are *derived* at conform time by mapping source time
    through each clip's in-point + speed profile (see ``vstudio.time``).
  * Consequence: trims, splits, ripples, and speed changes can never desync
    audio from video, captions, or motion — the lock is structural.
"""

from __future__ import annotations

import uuid
from enum import Enum
from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, field_validator, model_validator


def _id() -> str:
    return uuid.uuid4().hex[:12]


# --------------------------------------------------------------------------- #
# Enums
# --------------------------------------------------------------------------- #


class MediaType(str, Enum):
    VIDEO = "video"
    IMAGE = "image"
    AUDIO = "audio"
    TEXT = "text"


class TrackType(str, Enum):
    """CapCut-style track lanes. Order here defines default stacking (top=front)."""

    BROLL = "broll"        # cutaway / picture-in-picture video layer
    AROLL = "aroll"        # primary A-roll / avatar / host video
    CAPTION = "caption"    # kinetic caption layer (ASS-backed)
    VOICEOVER = "voiceover"  # AI or human narration
    SFX = "sfx"            # sound effects
    MUSIC = "music"        # background music (ducking target)
    # (aroll is the base video track; broll renders above it)


class AspectRatio(str, Enum):
    PORTRAIT_9_16 = "9:16"
    SQUARE_1_1 = "1:1"
    LANDSCAPE_16_9 = "16:9"

    @property
    def canvas(self) -> tuple[int, int]:
        return {
            "9:16": (1080, 1920),
            "1:1": (1080, 1080),
            "16:9": (1920, 1080),
        }[self.value]


class TextCase(str, Enum):
    NONE = "none"
    UPPER = "upper"
    LOWER = "lower"
    TITLE = "title"


class CaptionAnim(str, Enum):
    KARAOKE = "karaoke"    # word-by-word highlight fill (CapCut "karaoke")
    POP = "pop"            # per-word scale/bounce pop-in
    NONE = "none"          # static line


class BeatIntent(str, Enum):
    HOOK = "hook"
    SETUP = "setup"
    BODY = "body"
    PAYOFF = "payoff"
    CTA = "cta"


class TransitionKind(str, Enum):
    CUT = "cut"
    CROSSFADE = "crossfade"
    SLIDE_LEFT = "slide_left"
    SLIDE_RIGHT = "slide_right"
    ZOOM_IN = "zoom_in"
    WIPE_UP = "wipe_up"
    GLITCH = "glitch"


# --------------------------------------------------------------------------- #
# Geometry & keyframes
# --------------------------------------------------------------------------- #


class Rect(BaseModel):
    """Axis-aligned rect in *source media* pixel space (for reframing crops)."""

    x: float
    y: float
    w: float
    h: float


class Keyframe(BaseModel):
    """One keyframe. ``t`` is in **source media ms** for media-attached motion."""

    t: float = Field(ge=0)
    value: float


class KeyframeTrack(BaseModel):
    """Linear-interpolated keyframes over source time."""

    keyframes: list[Keyframe] = Field(default_factory=list)

    @property
    def is_empty(self) -> bool:
        return not self.keyframes

    def at(self, t: float) -> Optional[float]:
        if not self.keyframes:
            return None
        ks = sorted(self.keyframes, key=lambda k: k.t)
        if t <= ks[0].t:
            return ks[0].value
        for a, b in zip(ks, ks[1:]):
            if t <= b.t:
                u = 0.0 if b.t == a.t else (t - a.t) / (b.t - a.t)
                return a.value + (b.value - a.value) * u
        return ks[-1].value


class Transform2D(BaseModel):
    """Keyframed 2D motion (CapCut "zoom / pan / position").

    Values are relative to the clip's *source* frame:
      * ``pos_x`` / ``pos_y``: anchor offset in canvas fractions (-1..1 range,
        0,0 = center).
      * ``zoom``: scale multiplier (1.0 = no zoom).
      * ``rotation``: degrees.
    """

    pos_x: KeyframeTrack = Field(default_factory=KeyframeTrack)
    pos_y: KeyframeTrack = Field(default_factory=KeyframeTrack)
    zoom: KeyframeTrack = Field(default_factory=KeyframeTrack)
    rotation: KeyframeTrack = Field(default_factory=KeyframeTrack)

    def is_identity(self) -> bool:
        return (
            not self.pos_x.keyframes
            and not self.pos_y.keyframes
            and not self.rotation.keyframes
            and all(k.value == 1.0 for k in self.zoom.keyframes)
        )


class SpeedKey(BaseModel):
    """Speed keyframe in **source media ms** (1.0 = realtime)."""

    t: float = Field(ge=0)
    speed: float = Field(gt=0)


# --------------------------------------------------------------------------- #
# Media, clips, tracks, timeline
# --------------------------------------------------------------------------- #


class MediaRef(BaseModel):
    """Reference to source media (path or asset id)."""

    asset_id: str
    path: Optional[str] = None
    media_type: MediaType = MediaType.VIDEO
    duration_ms: Optional[float] = None
    width: Optional[int] = None
    height: Optional[int] = None
    sample_rate: Optional[int] = None
    fps: Optional[float] = None


class Transition(BaseModel):
    kind: TransitionKind = TransitionKind.CUT
    duration_ms: int = Field(default=300, ge=0, le=2000)


class Clip(BaseModel):
    """One placed media item on a track.

    Timing model
    ------------
    * ``src_in_ms``      — where we start inside the source file (ms).
    * ``duration_src_ms``— how much of the source we consume (ms).
    * ``speed``          — piecewise-linear speed profile over that span
                           (defaults to 1.0). Timeline length is derived.
    * ``start_ms``       — placement on the track (the only absolute position;
                           it moves with ripples).
    * ``transcript_id``  — optional link to word-level ASR of the source audio,
                           stored in source time (the timestamp lock).
    """

    id: str = Field(default_factory=_id)
    track_id: str
    label: str = ""
    media: MediaRef
    src_in_ms: float = Field(default=0, ge=0)
    duration_src_ms: float = Field(gt=0)
    speed: list[SpeedKey] = Field(default_factory=list)
    start_ms: float = Field(default=0, ge=0)
    transform: Transform2D = Field(default_factory=Transform2D)
    reframe: Optional[ReframePlan] = None
    transition_in: Optional[Transition] = None
    volume: float = Field(default=1.0, ge=0, le=10)
    muted: bool = False
    transcript_id: Optional[str] = None
    voice: Optional[str] = None  # for voiceover clips: voice id used

    @property
    def timeline_duration_ms(self) -> float:
        from .time import SpeedKey as _SK, SpeedProfile

        keys = self.speed or [
            _SK(t=0, speed=1.0),
            _SK(t=self.duration_src_ms, speed=1.0),
        ]
        return SpeedProfile(keys, self.duration_src_ms).timeline_duration()


class ReframePlan(BaseModel):
    """Aspect-ratio reframing with optional subject tracking.

    ``crop`` keyframes are in source pixels; ``follow_subject`` makes a tracker
    (at conform time) update the crop to a tracked bounding box.
    """

    target: AspectRatio
    crop: list[dict] = Field(default_factory=list)  # [{t, rect}]
    follow_subject: bool = False
    subject_margin: float = Field(default=0.15, ge=0, le=1)
    blur_bg: bool = True  # fill letterbox with blurred source (CapCut default)


class Track(BaseModel):
    id: str = Field(default_factory=_id)
    type: TrackType
    name: str = ""
    clips: list[Clip] = Field(default_factory=list)
    hidden: bool = False
    locked: bool = False
    # music-ducking parameters (CapCut "audio ducking")
    duck_threshold_db: float = Field(default=-25.0, le=0)
    duck_depth_db: float = Field(default=-12.0, le=0)
    duck_attack_ms: int = Field(default=200, ge=0)
    duck_release_ms: int = Field(default=800, ge=0)

    def clip_at(self, t_ms: float) -> list[Clip]:
        out = []
        for c in self.clips:
            if c.start_ms <= t_ms < c.start_ms + c.timeline_duration_ms:
                out.append(c)
        return out


class Timeline(BaseModel):
    """The document. Audio-first: tracks 3..6 carry the audio master; video
    and captions conform to it, never the other way around."""

    id: str = Field(default_factory=_id)
    name: str = "Untitled"
    fps: float = 30.0
    aspect: AspectRatio = AspectRatio.PORTRAIT_9_16
    tracks: list[Track] = Field(default_factory=list)
    playhead_ms: float = 0
    master_volume: float = 1.0
    default_caption_style_id: Optional[str] = None
    captions: list["CaptionSet"] = Field(default_factory=list)
    library: dict[str, MediaRef] = Field(default_factory=dict)  # asset registry
    meta: dict = Field(default_factory=dict)

    @property
    def duration_ms(self) -> float:
        best = 0.0
        for tr in self.tracks:
            for c in tr.clips:
                best = max(best, c.start_ms + c.timeline_duration_ms)
        return best

    def tracks_of(self, ttype: TrackType) -> list[Track]:
        return [t for t in self.tracks if t.type == ttype]

    def all_clips(self) -> list[Clip]:
        return [c for t in self.tracks for c in t.clips]

    def base_video_track(self) -> Optional[Track]:
        for cand in (TrackType.AROLL, TrackType.BROLL):
            ts = self.tracks_of(cand)
            if ts:
                return ts[0]
        return None


# --------------------------------------------------------------------------- #
# Transcript / captions (source-time words -> kinetic styles)
# --------------------------------------------------------------------------- #


class Word(BaseModel):
    """One recognized word with **source media** timestamps."""

    text: str
    start_ms: float = Field(ge=0)
    end_ms: float = Field(ge=0)
    speaker: Optional[str] = None
    confidence: Optional[float] = Field(default=None, ge=0, le=1)

    @model_validator(mode="after")
    def _check(self) -> "Word":
        if self.end_ms < self.start_ms:
            raise ValueError("word end < start")
        return self


class Speaker(BaseModel):
    id: str
    label: str = ""
    voice_id: Optional[str] = None  # mapped TTS voice


class Transcript(BaseModel):
    """Word-level ASR result, attached to one media asset (source time)."""

    id: str = Field(default_factory=_id)
    media_asset_id: str
    language: str = "en"
    words: list[Word] = Field(default_factory=list)
    speakers: list[Speaker] = Field(default_factory=list)
    text: str = ""

    @property
    def duration_ms(self) -> float:
        return max((w.end_ms for w in self.words), default=0.0)


class CaptionStyle(BaseModel):
    """A CapCut-style caption preset with full per-style controls.

    Controls map 1:1 to CapCut's caption editor:
      font_family/weight/case/size, stroke + shadow, active-word highlight,
      pill/box background, max words per line, safe margins, animation.
    """

    id: str = Field(default_factory=_id)
    name: str
    font_family: str = "Montserrat"
    weight: int = Field(default=800, ge=100, le=900)
    case: TextCase = TextCase.NONE
    size: float = Field(default=64, gt=0)  # design units on a 1080-wide canvas
    stroke_width: float = Field(default=3, ge=0)
    stroke_color: str = "#000000"
    shadow: Optional[str] = None  # e.g. "0 6 18 rgba(0,0,0,0.55)"
    highlight_color: str = "#FFD60A"  # active-word (karaoke/pop) color
    text_color: str = "#FFFFFF"
    box: bool = False              # boxed headline
    pill: bool = False             # pill (rounded) background behind line
    bg_color: str = "rgba(0,0,0,0.65)"
    anim: CaptionAnim = CaptionAnim.KARAOKE
    max_words_per_line: int = Field(default=5, ge=1, le=12)
    safe_margin_top: float = Field(default=0.10, ge=0, le=0.5)   # fraction
    safe_margin_bottom: float = Field(default=0.16, ge=0, le=0.5)
    line_gap_ms: int = Field(default=120, ge=0)  # gap between caption lines
    pop_scale: float = Field(default=1.35, ge=1.0)  # peak scale for POP anim

    @field_validator("highlight_color", "text_color", "stroke_color")
    @classmethod
    def _hex(cls, v: str) -> str:
        return v if v.startswith("#") or v.startswith("rgba") else "#" + v


class CaptionLine(BaseModel):
    """One displayed caption chunk. ``word_ids`` reference ``Transcript.words``
    indices; display times are DERIVED at conform time (timestamp lock)."""

    id: str = Field(default_factory=_id)
    text: str
    word_indices: list[int] = Field(default_factory=list)
    speaker: Optional[str] = None
    style_id: str
    # derived at conform time (cached for the editor UI):
    start_ms: Optional[float] = None
    end_ms: Optional[float] = None


class CaptionSet(BaseModel):
    """A caption layer = transcript + grouping + style assignment."""

    id: str = Field(default_factory=_id)
    name: str = "Captions"
    transcript_id: str
    lines: list[CaptionLine] = Field(default_factory=list)
    enabled: bool = True


# --------------------------------------------------------------------------- #
# Narrator / script-to-scene studio
# --------------------------------------------------------------------------- #


class Beat(BaseModel):
    id: str = Field(default_factory=_id)
    intent: BeatIntent = BeatIntent.BODY
    text: str
    note: str = ""  # direction for the writer (tone, b-roll cue, etc.)


class Script(BaseModel):
    id: str = Field(default_factory=_id)
    title: str
    audience: str = ""
    goal: str = ""
    beats: list[Beat] = Field(default_factory=list)

    @property
    def full_text(self) -> str:
        return " ".join(b.text for b in self.beats)


class Scene(BaseModel):
    """One visual block locked to the *exact* audio duration of a beat.

    ``start_ms``/``end_ms`` are copied from the synthesized voiceover word
    timings — visuals are slaves to audio (audio-first)."""

    id: str = Field(default_factory=_id)
    beat_id: str
    start_ms: float
    end_ms: float
    visual: str  # literal visual direction (e.g. "close-up hands typing code")
    media_asset_id: Optional[str] = None  # matched/generated media, if any
    caption_text: str = ""


class Narration(BaseModel):
    """Result of the script->TTS->align pipeline (audio-first)."""

    id: str = Field(default_factory=_id)
    script_id: str
    voice_id: str
    vo_asset_id: str  # synthesized voiceover media
    transcript_id: str  # word timings of the VO (source time of vo file)
    scenes: list[Scene] = Field(default_factory=list)
    total_ms: float = 0.0


# --------------------------------------------------------------------------- #
# Auto-clipper
# --------------------------------------------------------------------------- #


class CompletenessReport(BaseModel):
    """Narrative completeness check for a candidate window."""

    ok: bool
    starts_on_boundary: bool = False
    ends_on_boundary: bool = False
    dangling_reference: bool = False  # e.g. "this" with no antecedent in window
    mid_sentence_cutoff: bool = False
    notes: list[str] = Field(default_factory=list)


class ClipCandidate(BaseModel):
    id: str = Field(default_factory=_id)
    source_timeline_id: str
    start_ms: float
    end_ms: float
    title: str = ""
    hook_line: str = ""  # first spoken line in the window
    reason: str = ""      # why this moment is high-retention
    score: float = 0.0    # 0..100 retention score
    completeness: CompletenessReport = Field(default_factory=CompletenessReport)
    hook_rating: Optional["HookRating"] = None
    reframe: Optional[ReframePlan] = None
    caption_style_id: Optional[str] = None
    transcript_window: list[Word] = Field(default_factory=list)


# --------------------------------------------------------------------------- #
# Hook rating
# --------------------------------------------------------------------------- #


class HookCriterion(str, Enum):
    CURIOSITY = "curiosity"          # curiosity gap / pattern interrupt
    CLARITY = "clarity"              # visual + auditory clarity in first 1-3s
    PROMISE = "promise"              # stakes / relevance / clear promise
    PACING = "pacing"                # speed to first point, no dead air


class HookSubScore(BaseModel):
    criterion: HookCriterion
    score: float = Field(ge=0, le=25)  # 0..25 each; total 0..100
    notes: str = ""


class HookFeatures(BaseModel):
    """Deterministic, measurable features (ground truth for the rubric)."""

    first_silence_ms: float = 0.0          # dead air before first speech
    first_line_words: int = 0
    first_3s_words: int = 0
    words_per_sec_3s: float = 0.0
    has_question: bool = False
    has_number: bool = False
    has_contradiction: bool = False        # "but/never/actually/mistake"
    has_direct_address: bool = False       # "you / your"
    on_screen_text_in_3s: bool = False
    cut_count_3s: int = 0                  # video cuts inside first 3s
    audio_onset_db: float = -60.0          # RMS of first 200ms (louder=clearer)


class HookRewrite(BaseModel):
    kind: Literal["rewrite", "visual", "caption"]
    text: str
    rationale: str = ""


class HookRating(BaseModel):
    id: str = Field(default_factory=_id)
    target: str  # timeline or clip id being rated
    total: float = Field(ge=0, le=100)
    sub: list[HookSubScore] = Field(default_factory=list)
    features: HookFeatures = Field(default_factory=HookFeatures)
    weak_spots: list[str] = Field(default_factory=list)
    rewrites: list[HookRewrite] = Field(default_factory=list)

    def sub_of(self, c: HookCriterion) -> float:
        for s in self.sub:
            if s.criterion == c:
                return s.score
        return 0.0


# forward-ref resolution (Clip.reframe -> ReframePlan, defined later)
Clip.model_rebuild()
Timeline.model_rebuild()
ClipCandidate.model_rebuild()
