"""Timeline engine — multi-track, non-destructive ops, audio-first conform.

This is the *editing brain*. All operations (ripple trim, split, speed ramp,
reframe, transitions) mutate the *source-time* model only. The timeline-time
view is always derived at conform/render time via ``vstudio.time``.
"""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Optional

from .models import (
    AspectRatio,
    Clip,
    MediaRef,
    SpeedKey,
    Timeline,
    Track,
    TrackType,
    Transform2D,
    Transition,
    TransitionKind,
)
from .time import SpeedProfile, ms_to_frames


# --------------------------------------------------------------------------- #
# Exceptions
# --------------------------------------------------------------------------- #


class TimelineError(ValueError):
    pass


class ClipNotFound(TimelineError):
    pass


class TrackNotFound(TimelineError):
    pass


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #


def _find_clip(tl: Timeline, clip_id: str) -> tuple[Track, Clip, int]:
    for ti, tr in enumerate(tl.tracks):
        for ci, c in enumerate(tr.clips):
            if c.id == clip_id:
                return tr, c, ci
    raise ClipNotFound(clip_id)


def _find_track(tl: Timeline, track_id: str) -> Track:
    for tr in tl.tracks:
        if tr.id == track_id:
            return tr
    raise TrackNotFound(track_id)


def _ensure_track(tl: Timeline, ttype: TrackType, name: str = "") -> Track:
    for tr in tl.tracks:
        if tr.type == ttype:
            return tr
    tr = Track(id=f"tr_{ttype.value}", type=ttype, name=name or ttype.value)
    tl.tracks.append(tr)
    return tr


# --------------------------------------------------------------------------- #
# Core mutations (all work in SOURCE TIME; timeline time is derived)
# --------------------------------------------------------------------------- #


def add_media(
    tl: Timeline,
    media: MediaRef,
    track_type: TrackType,
    at_ms: float = 0,
    src_in_ms: float = 0,
    duration_src_ms: Optional[float] = None,
    track_id: Optional[str] = None,
) -> Clip:
    """Place a new media clip on the appropriate track."""
    if duration_src_ms is None:
        if media.duration_ms is None:
            raise TimelineError("media.duration_ms required when duration_src_ms omitted")
        duration_src_ms = media.duration_ms - src_in_ms
        if duration_src_ms <= 0:
            raise TimelineError("invalid duration")
    if track_id:
        tr = _find_track(tl, track_id)
        if tr.type != track_type:
            raise TimelineError(f"track {track_id} is {tr.type}, not {track_type}")
    else:
        tr = _ensure_track(tl, track_type)

    clip = Clip(
        track_id=tr.id,
        label=media.path or media.asset_id,
        media=media,
        src_in_ms=src_in_ms,
        duration_src_ms=duration_src_ms,
        start_ms=at_ms,
    )
    tr.clips.append(clip)
    tr.clips.sort(key=lambda c: c.start_ms)
    return clip


def ripple_insert(
    tl: Timeline,
    track_id: str,
    at_ms: float,
    new_clip: Clip,
) -> None:
    """Insert clip at ``at_ms``; push later clips right by its timeline duration."""
    tr = _find_track(tl, track_id)
    push = new_clip.timeline_duration_ms
    for c in tr.clips:
        if c.start_ms >= at_ms:
            c.start_ms += push
    new_clip.start_ms = at_ms
    new_clip.track_id = track_id
    tr.clips.append(new_clip)
    tr.clips.sort(key=lambda c: c.start_ms)


def ripple_delete(tl: Timeline, clip_id: str) -> None:
    """Remove clip and close the gap (ripple left)."""
    tr, clip, ci = _find_clip(tl, clip_id)
    gap = clip.timeline_duration_ms
    del tr.clips[ci]
    for c in tr.clips:
        if c.start_ms > clip.start_ms:
            c.start_ms -= gap


def ripple_trim_head(tl: Timeline, clip_id: str, new_src_in_ms: float) -> None:
    """Trim the *head* in source time; ripples timeline right on this track."""
    tr, clip, _ = _find_clip(tl, clip_id)
    if not (0 <= new_src_in_ms < clip.src_in_ms + clip.duration_src_ms):
        raise TimelineError("new src_in out of bounds")
    old_dur_tl = clip.timeline_duration_ms
    clip.src_in_ms = new_src_in_ms
    new_dur_tl = clip.timeline_duration_ms
    delta = new_dur_tl - old_dur_tl
    if delta != 0:
        for c in tr.clips:
            if c.start_ms > clip.start_ms:
                c.start_ms += delta


def ripple_trim_tail(tl: Timeline, clip_id: str, new_duration_src_ms: float) -> None:
    """Trim the *tail* in source time; ripples timeline left on this track."""
    tr, clip, _ = _find_clip(tl, clip_id)
    if not (0 < new_duration_src_ms <= clip.media.duration_ms - clip.src_in_ms):
        raise TimelineError("new duration out of bounds")
    old_dur_tl = clip.timeline_duration_ms
    clip.duration_src_ms = new_duration_src_ms
    new_dur_tl = clip.timeline_duration_ms
    delta = new_dur_tl - old_dur_tl
    if delta != 0:
        for c in tr.clips:
            if c.start_ms > clip.start_ms:
                c.start_ms += delta


def split_at(tl: Timeline, clip_id: str, at_timeline_ms: float) -> Clip:
    """Split a clip at a *timeline* position; returns the new right clip."""
    tr, clip, ci = _find_clip(tl, clip_id)
    rel_tl = at_timeline_ms - clip.start_ms
    if rel_tl <= 0 or rel_tl >= clip.timeline_duration_ms:
        raise TimelineError("split point outside clip")
    # Convert timeline offset -> source offset using the speed profile
    from .time import SpeedKey as _SK, SpeedProfile

    keys = clip.speed or [_SK(t=0, speed=1.0), _SK(t=clip.duration_src_ms, speed=1.0)]
    prof = SpeedProfile(keys, clip.duration_src_ms)
    src_offset = prof.timeline_to_source(rel_tl)
    new_src_in = clip.src_in_ms + src_offset
    new_dur_src = clip.duration_src_ms - src_offset
    clip.duration_src_ms = src_offset

    # Create right clip
    right = Clip(
        track_id=tr.id,
        label=clip.label + " (R)",
        media=clip.media,
        src_in_ms=new_src_in,
        duration_src_ms=new_dur_src,
        start_ms=at_timeline_ms,
        speed=clip.speed.copy(),
        transform=clip.transform,
        reframe=clip.reframe,
        volume=clip.volume,
        muted=clip.muted,
        transcript_id=clip.transcript_id,
    )
    # Ripple: push later clips right by right clip's timeline duration
    push = right.timeline_duration_ms
    for c in tr.clips:
        if c.start_ms >= at_timeline_ms and c is not clip:
            c.start_ms += push
    tr.clips.insert(ci + 1, right)
    return right


def set_speed(clip: Clip, keys: list[SpeedKey]) -> None:
    """Replace clip's speed profile (keys in source time relative to clip)."""
    if not keys:
        raise TimelineError("at least one speed key required")
    if keys[0].t != 0:
        raise TimelineError("first speed key must be at t=0")
    if keys[-1].t != clip.duration_src_ms:
        raise TimelineError("last speed key must equal clip's source duration")
    clip.speed = sorted(keys, key=lambda k: k.t)


def add_speed_keyframe(clip: Clip, src_t_ms: float, speed: float) -> None:
    """Insert a speed keyframe at source time ``src_t_ms`` (0..duration_src)."""
    if not (0 <= src_t_ms <= clip.duration_src_ms):
        raise TimelineError("keyframe time outside clip")
    if speed <= 0:
        raise TimelineError("speed must be > 0")
    existing = {round(k.t, 3): k for k in clip.speed}
    existing[round(src_t_ms, 3)] = SpeedKey(t=src_t_ms, speed=speed)
    clip.speed = sorted(existing.values(), key=lambda k: k.t)


def set_transform_keyframe(clip: Clip, prop: str, src_t_ms: float, value: float) -> None:
    """Add a transform keyframe (pos_x, pos_y, zoom, rotation) in source time."""
    from .models import Keyframe

    tr = getattr(clip.transform, prop, None)
    if tr is None:
        raise TimelineError(f"unknown transform prop {prop}")
    if not (0 <= src_t_ms <= clip.duration_src_ms):
        raise TimelineError("keyframe time outside clip")
    existing = {round(k.t, 3): k for k in tr.keyframes}
    existing[round(src_t_ms, 3)] = Keyframe(t=src_t_ms, value=value)
    tr.keyframes = sorted(existing.values(), key=lambda k: k.t)


def set_reframe(clip: Clip, plan: "ReframePlan") -> None:
    clip.reframe = plan


def set_transition(tl: Timeline, clip_id: str, trans: Transition) -> None:
    _, clip, _ = _find_clip(tl, clip_id)
    clip.transition_in = trans


def set_volume(tl: Timeline, clip_id: str, volume: float) -> None:
    _, clip, _ = _find_clip(tl, clip_id)
    clip.volume = max(0.0, min(10.0, volume))


def mute(tl: Timeline, clip_id: str, muted: bool = True) -> None:
    _, clip, _ = _find_clip(tl, clip_id)
    clip.muted = muted


# --------------------------------------------------------------------------- #
# Conform / Render prep (derive timeline-time view, validate locks)
# --------------------------------------------------------------------------- #


@dataclass
class ConformedClip:
    """A clip with all timing resolved to timeline milliseconds."""

    clip: Clip
    tl_start: float
    tl_end: float
    src_start: float  # absolute source ms
    src_end: float
    speed_profile: SpeedProfile
    transform_at: dict[int, tuple[float, float, float, float]]  # frame -> (px, py, zoom, rot)

    @property
    def duration_tl(self) -> float:
        return self.tl_end - self.tl_start


def conform_timeline(tl: Timeline, fps: Optional[float] = None) -> list[ConformedClip]:
    """Resolve every clip to absolute timeline frames with motion baked."""
    fps = fps or tl.fps
    out: list[ConformedClip] = []
    for tr in tl.tracks:
        if tr.hidden:
            continue
        for clip in tr.clips:
            keys = clip.speed or [
                SpeedKey(t=0, speed=1.0),
                SpeedKey(t=clip.duration_src_ms, speed=1.0),
            ]
            prof = SpeedProfile(keys, clip.duration_src_ms)
            tl_start = clip.start_ms
            tl_end = tl_start + prof.timeline_duration()
            src_start = clip.src_in_ms
            src_end = clip.src_in_ms + clip.duration_src_ms

            # Bake transform per output frame
            frame_start = ms_to_frames(tl_start, fps)
            frame_end = ms_to_frames(tl_end, fps)
            tf_at = {}
            for fr in range(frame_start, frame_end + 1):
                src_t = prof.timeline_to_source(frames_to_ms(fr, fps) - tl_start)
                abs_src = clip.src_in_ms + src_t
                px = clip.transform.pos_x.at(src_t) or 0.0
                py = clip.transform.pos_y.at(src_t) or 0.0
                zoom = clip.transform.zoom.at(src_t) or 1.0
                rot = clip.transform.rotation.at(src_t) or 0.0
                tf_at[fr] = (px, py, zoom, rot)

            out.append(
                ConformedClip(
                    clip=clip,
                    tl_start=tl_start,
                    tl_end=tl_end,
                    src_start=src_start,
                    src_end=src_end,
                    speed_profile=prof,
                    transform_at=tf_at,
                )
            )
    out.sort(key=lambda c: (c.tl_start, c.clip.track_id))
    return out


def frames_to_ms(frames: int, fps: float) -> float:
    return frames * (1000.0 / fps)


# --------------------------------------------------------------------------- #
# Ducking (music vs voiceover/sfx) — single-pass sidechain envelope
# --------------------------------------------------------------------------- #


def compute_ducking_envelope(
    tl: Timeline, fps: float = 30.0, frame_ms: float = None
) -> list[tuple[float, float]]:
    """Compute a per-frame ducking gain (0..1) for the MUSIC track.

    Returns ``[(frame_ms, gain), ...]`` where gain=1 is full volume,
    gain<1 is ducked. Uses attack/release from the music track settings.
    """
    frame_ms = frame_ms or (1000.0 / fps)
    voice_trs = tl.tracks_of(TrackType.VOICEOVER) + tl.tracks_of(TrackType.SFX)
    music_trs = tl.tracks_of(TrackType.MUSIC)
    if not music_trs or not voice_trs:
        return []

    # Build voice activity timeline (RMS proxy -> just presence for now)
    total_dur = tl.duration_ms
    frames = int(total_dur / frame_ms) + 1
    voice_active = [0.0] * frames

    for vt in voice_trs:
        for clip in vt.clips:
            if clip.muted:
                continue
            prof = SpeedProfile(
                clip.speed or [SpeedKey(0, 1.0), SpeedKey(clip.duration_src_ms, 1.0)],
                clip.duration_src_ms,
            )
            c_start = ms_to_frames(clip.start_ms, fps)
            c_end = ms_to_frames(clip.start_ms + prof.timeline_duration(), fps)
            for fr in range(c_start, min(c_end, frames)):
                voice_active[fr] = max(voice_active[fr], clip.volume)

    # One music track (first); apply its ducking params
    mt = music_trs[0]
    attack = mt.duck_attack_ms / 1000.0
    release = mt.duck_release_ms / 1000.0
    thresh = mt.duck_threshold_db
    depth = mt.duck_depth_db

    def db_to_gain(db: float) -> float:
        return 10 ** (db / 20.0)

    target_ducked = db_to_gain(depth)
    target_full = 1.0
    gain = 1.0
    env = []
    for fr in range(frames):
        va = voice_active[fr]
        if va > 0:
            # duck
            gain = max(target_ducked, gain - (1.0 - target_ducked) * (frame_ms / 1000.0) / attack)
        else:
            # release
            gain = min(target_full, gain + (target_full - target_ducked) * (frame_ms / 1000.0) / release)
        env.append((fr * frame_ms, gain))
    return env


# --------------------------------------------------------------------------- #
# Track factory (CapCut default lane order)
# --------------------------------------------------------------------------- #


def ensure_default_tracks(tl: Timeline) -> None:
    """Create the standard CapCut track stack if empty."""
    order = [
        (TrackType.MUSIC, "Music"),
        (TrackType.SFX, "SFX"),
        (TrackType.VOICEOVER, "Voiceover"),
        (TrackType.CAPTION, "Captions"),
        (TrackType.BROLL, "B-Roll"),
        (TrackType.AROLL, "A-Roll"),
    ]
    for tt, name in order:
        _ensure_track(tl, tt, name)


# --------------------------------------------------------------------------- #
# Aspect-ratio conform (reframe plan -> crop keyframes in source px)
# --------------------------------------------------------------------------- #


def build_reframe_keyframes(
    clip: Clip, src_w: int, src_h: int, target: AspectRatio
) -> list[dict]:
    """Generate center-crop keyframes for a target aspect (no tracking).
    Returns list of {t, rect} where rect is {x,y,w,h} in source px.
    """
    tw, th = target.canvas
    src_ar = src_w / src_h
    tgt_ar = tw / th
    if src_ar > tgt_ar:
        # source wider -> crop sides
        crop_h = src_h
        crop_w = int(src_h * tgt_ar)
    else:
        # source taller -> crop top/bottom
        crop_w = src_w
        crop_h = int(src_w / tgt_ar)
    x = (src_w - crop_w) // 2
    y = (src_h - crop_h) // 2
    return [
        {"t": 0, "rect": {"x": x, "y": y, "w": crop_w, "h": crop_h}},
        {"t": clip.duration_src_ms, "rect": {"x": x, "y": y, "w": crop_w, "h": crop_h}},
    ]