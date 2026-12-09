"""Millisecond time math and the speed-ramp retime core.

The entire edit model is *timestamp-locked*: words, keyframes, and captions
are stored in **source media time** and mapped into **timeline time** through
each clip's in-point and speed profile. Moving material is never stored as an
absolute timeline position, so cuts, trims, and speed changes can never
desync audio, video, captions, or animation.

Speed profiles are piecewise-linear in *source time*. The timeline duration of
a linear-speed segment has a closed-form integral, so every mapping is exact
(no numerical drift).
"""

from __future__ import annotations

import math
from dataclasses import dataclass


def clamp(value: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, value))


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def ms_to_frames(ms: float, fps: float) -> int:
    """Convert milliseconds to the nearest whole frame."""
    return int(round(ms / (1000.0 / fps)))


def frames_to_ms(frames: int, fps: float) -> float:
    return frames * (1000.0 / fps)


def ass_timestamp(ms: float) -> str:
    """ASS timestamp H:MM:SS.CC (centiseconds)."""
    cs = max(0, round(ms / 10.0))
    h, rem = divmod(cs, 3600 * 100)
    m, rem = divmod(rem, 60 * 100)
    s, c = divmod(rem, 100)
    return f"{h:d}:{m:02d}:{s:02d}.{c:02d}"


def srt_timestamp(ms: float) -> str:
    ms = max(0, int(round(ms)))
    h, rem = divmod(ms, 3600_000)
    m, rem = divmod(rem, 60_000)
    s, rem = divmod(rem, 1000)
    return f"{h:d}:{m:02d}:{s:02d},{rem:03d}"


# --------------------------------------------------------------------------- #
# Speed profiles (piecewise-linear speed in source time)
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class SpeedKey:
    """A speed keyframe. ``t`` is time in *source media* milliseconds."""

    t: float
    speed: float

    def __post_init__(self) -> None:
        if self.speed <= 0:
            raise ValueError(f"speed must be > 0, got {self.speed}")


class SpeedProfile:
    """Piecewise-linear speed over source time ``[0, src_dur_ms]``.

    Keys must be sorted, strictly increasing, and cover the whole source
    (first key at ``t=0``, last key at ``t=src_dur_ms``). Between keys the
    speed is linear, which lets speed ramps (e.g. 1x -> 2x -> 1x) be
    represented exactly.
    """

    def __init__(self, keys: list[SpeedKey], src_dur_ms: float) -> None:
        keys = sorted(keys, key=lambda k: k.t)
        if not keys:
            raise ValueError("speed profile needs at least one key")
        if keys[0].t != 0:
            raise ValueError("first speed key must be at t=0")
        if keys[-1].t != src_dur_ms:
            raise ValueError("last speed key must equal source duration")
        if any(b.t <= a.t for a, b in zip(keys, keys[1:])):
            raise ValueError("speed keys must be strictly increasing")
        self.keys = keys
        self.src_dur = float(src_dur_ms)

    @classmethod
    def constant(cls, src_dur_ms: float, speed: float = 1.0) -> "SpeedProfile":
        return cls([SpeedKey(0, speed), SpeedKey(src_dur_ms, speed)], src_dur_ms)

    # -- internal geometry -------------------------------------------------- #

    def _segs(self):
        ks = self.keys
        for a, b in zip(ks, ks[1:]):
            yield a.t, a.speed, b.t, b.speed

    def _seg_dur(self, t0: float, v0: float, t1: float, v1: float) -> float:
        """Timeline duration of source segment [t0, t1] under linear speed.

        duration = ∫ ds / speed(s). Closed form:
          constant (v1 == v0): (t1 - t0) / v0
          linear:              (1/m) * ln(v1 / v0),  m = (v1 - v0)/(t1 - t0)
        """
        dt = t1 - t0
        if dt <= 0:
            return 0.0
        m = (v1 - v0) / dt
        if abs(m) < 1e-12:
            return dt / v0
        return (1.0 / m) * math.log(v1 / v0)

    # -- public API ---------------------------------------------------------- #

    def timeline_duration(self) -> float:
        total = 0.0
        for t0, v0, t1, v1 in self._segs():
            total += self._seg_dur(t0, v0, t1, v1)
        return total

    def source_to_timeline(self, s: float) -> float:
        """Map a source-time instant to timeline time relative to clip head.

        ``s`` is measured from 0 of the *source window the clip covers*
        (i.e. after subtracting the clip's in-point).
        """
        s = clamp(s, 0.0, self.src_dur)
        acc = 0.0
        for t0, v0, t1, v1 in self._segs():
            if s <= t1 or t1 == self.src_dur:
                m = (v1 - v0) / (t1 - t0)
                if abs(m) < 1e-12:
                    return acc + (s - t0) / v0
                return acc + (1.0 / m) * math.log((v0 + m * (s - t0)) / v0)
            acc += self._seg_dur(t0, v0, t1, v1)
        return acc  # s == src_dur

    def timeline_to_source(self, t: float) -> float:
        """Inverse of :meth:`source_to_timeline` (timeline offset -> source)."""
        t = clamp(t, 0.0, self.timeline_duration())
        acc = 0.0
        for t0, v0, t1, v1 in self._segs():
            seg = self._seg_dur(t0, v0, t1, v1)
            if t <= acc + seg or t1 == self.src_dur:
                u = t - acc  # timeline offset inside this segment
                m = (v1 - v0) / (t1 - t0)
                if abs(m) < 1e-12:
                    return clamp(t0 + u * v0, t0, t1)
                # u = (1/m) ln((v0 + m (s - t0)) / v0)  =>  s = t0 + (v0/m)(e^{mu} - 1)
                s = t0 + (v0 / m) * (math.exp(m * u) - 1.0)
                return clamp(s, t0, t1)
            acc += seg
        return self.src_dur

    def speed_at_source(self, s: float) -> float:
        s = clamp(s, 0.0, self.src_dur)
        for t0, v0, t1, v1 in self._segs():
            if s <= t1 or t1 == self.src_dur:
                return lerp(v0, v1, (s - t0) / (t1 - t0))
        return self.keys[-1].speed


# --------------------------------------------------------------------------- #
# Retime helpers for transcript words
# --------------------------------------------------------------------------- #


def retime_word(
    text: str,
    src_start: float,
    src_end: float,
    clip_src_in: float,
    profile: SpeedProfile,
    timeline_start: float,
) -> tuple[str, float, float] | None:
    """Map one word from source time to timeline time.

    Returns ``(text, tl_start, tl_end)`` or ``None`` when the word does not
    overlap the clip window ``[clip_src_in, clip_src_in + profile.src_dur]``.
    """
    win_end = clip_src_in + profile.src_dur
    if src_end <= clip_src_in or src_start >= win_end:
        return None
    s0 = clamp(src_start, clip_src_in, win_end)
    s1 = clamp(src_end, clip_src_in, win_end)
    if s1 <= s0:
        return None
    rel0 = profile.source_to_timeline(s0 - clip_src_in)
    rel1 = profile.source_to_timeline(s1 - clip_src_in)
    return text, timeline_start + rel0, timeline_start + rel1
