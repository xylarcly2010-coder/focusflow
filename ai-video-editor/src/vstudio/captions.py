"""Auto-captions & kinetic caption styles → ASS (Advanced SubStation Alpha).

Pipeline:
  1. ASR (faster-whisper or mock) → Transcript (Word[] in SOURCE time)
  2. Cleanup (punctuation, custom dict, speaker labels)
  3. Chunk into lines by max_words_per_line + pause detection
  4. Assign CaptionStyle (karaoke / pop / boxed / lower-third)
  5. Render to ASS with per-word \\k / \\t / \\p overrides for kinetic animation.

The timestamp lock: CaptionLine.word_indices reference Transcript.words.
At conform time we derive exact timeline ms via the clip's speed profile
(see vstudio.timeline.conform_timeline). ASS times are emitted in timeline time.
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from typing import Optional

from .models import (
    AspectRatio,
    CaptionAnim,
    CaptionLine,
    CaptionSet,
    CaptionStyle,
    TextCase,
    Transcript,
    Word,
)
from .time import SpeedProfile, ass_timestamp, retime_word


# --------------------------------------------------------------------------- #
# ASR provider interface (pluggable)
# --------------------------------------------------------------------------- #


class ASRProvider:
    """Implement transcribe(path) -> Transcript (words in source time)."""

    def transcribe(self, media_path: str, language: str = "en") -> Transcript:
        raise NotImplementedError


class MockASR(ASRProvider):
    """Deterministic mock for offline dev / tests."""

    def transcribe(self, media_path: str, language: str = "en") -> Transcript:
        # Simulate a short sentence with word timings
        words = [
            Word(text="Hey", start_ms=100, end_ms=400),
            Word(text="there", start_ms=400, end_ms=700),
            Word(text="this", start_ms=800, end_ms=1000),
            Word(text="is", start_ms=1000, end_ms=1150),
            Word(text="a", start_ms=1150, end_ms=1250),
            Word(text="test", start_ms=1250, end_ms=1600),
            Word(text="caption", start_ms=1700, end_ms=2100),
            Word(text="system", start_ms=2100, end_ms=2500),
        ]
        return Transcript(
            media_asset_id=media_path,
            language=language,
            words=words,
            text=" ".join(w.text for w in words),
        )


# --------------------------------------------------------------------------- #
# Cleanup & normalization
# --------------------------------------------------------------------------- #


CUSTOM_DICT: dict[str, str] = {}  # user-editable: "asr_output" -> "preferred"


def apply_custom_dict(text: str) -> str:
    for k, v in CUSTOM_DICT.items():
        text = text.replace(k, v)
    return text


def clean_punctuation(text: str) -> str:
    """Normalize quotes, dashes, ellipsis; ensure sentence caps."""
    text = text.replace("...", "…")
    text = text.replace("’", "'")
    text = text.replace("“", '"').replace("”", '"')
    text = re.sub(r"\s+([.,!?;:])", r"\1", text)
    # Capitalize first char after sentence end
    return re.sub(r"(^|[.!?]\s+)([a-z])", lambda m: m.group(1) + m.group(2).upper(), text)


def normalize_transcript(tx: Transcript) -> Transcript:
    """Return a new Transcript with cleaned words & text."""
    new_words = []
    for w in tx.words:
        t = apply_custom_dict(w.text)
        t = clean_punctuation(t)
        if t != w.text:
            w = Word(text=t, start_ms=w.start_ms, end_ms=w.end_ms, speaker=w.speaker, confidence=w.confidence)
        new_words.append(w)
    return Transcript(
        id=tx.id,
        media_asset_id=tx.media_asset_id,
        language=tx.language,
        words=new_words,
        speakers=tx.speakers,
        text=clean_punctuation(apply_custom_dict(tx.text)),
    )


# --------------------------------------------------------------------------- #
# Chunking into caption lines
# --------------------------------------------------------------------------- #


@dataclass
class ChunkPlan:
    word_indices: list[int]
    text: str
    speaker: Optional[str]


def chunk_transcript(
    tx: Transcript,
    style: CaptionStyle,
    pause_threshold_ms: int = 400,
) -> list[ChunkPlan]:
    """Group words into caption lines respecting:
       - max_words_per_line
       - pauses >= pause_threshold_ms
       - speaker changes
    """
    if not tx.words:
        return []
    chunks: list[ChunkPlan] = []
    cur_idx: list[int] = []
    cur_speaker = tx.words[0].speaker

    def flush():
        if cur_idx:
            chunks.append(
                ChunkPlan(
                    word_indices=cur_idx.copy(),
                    text=" ".join(tx.words[i].text for i in cur_idx),
                    speaker=cur_speaker,
                )
            )
            cur_idx.clear()

    for i, w in enumerate(tx.words):
        # Speaker change
        if w.speaker != cur_speaker:
            flush()
            cur_speaker = w.speaker

        cur_idx.append(i)

        # Pause after this word?
        pause = 0
        if i + 1 < len(tx.words):
            pause = tx.words[i + 1].start_ms - w.end_ms

        if len(cur_idx) >= style.max_words_per_line or pause >= pause_threshold_ms:
            flush()

    flush()
    return chunks


# --------------------------------------------------------------------------- #
# ASS rendering (kinetic styles)
# --------------------------------------------------------------------------- #


ASS_HEADER = """[Script Info]
Title: {title}
ScriptType: v4.00+
WrapStyle: 0
ScaledBorderAndShadow: yes
YCbCr Matrix: TV.709
PlayResX: {w}
PlayResY: {h}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: {style_name},{font},{size},&H{pri},&H{sec},&H{out},&H{back},{bold},{ital},0,0,100,100,0,0,1,{stroke},{shadow},2,{ml},{mr},{mv},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""


def _ass_color(hex_or_rgba: str) -> str:
    """Convert #RRGGBB or rgba(r,g,b,a) to ASS BBGGRR&HAA (AABBGGRR in hex)."""
    c = hex_or_rgba.strip()
    if c.startswith("#"):
        c = c[1:]
        if len(c) == 3:
            c = "".join(ch * 2 for ch in c)
        if len(c) == 6:
            c += "FF"
        # RRGGBBAA -> AABBGGRR
        return c[6:8] + c[4:6] + c[2:4] + c[0:2]
    if c.startswith("rgba"):
        m = re.match(r"rgba?\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)", c)
        if m:
            r, g, b, a = m.groups()
            a = int(float(a) * 255)
            return f"{a:02X}{int(b):02X}{int(g):02X}{int(r):02X}"
    return "FFFFFFFF"  # white opaque


def _style_name(style: CaptionStyle) -> str:
    return re.sub(r"[^A-Za-z0-9_]", "_", style.name)


def _apply_case(text: str, case: TextCase) -> str:
    if case == TextCase.UPPER:
        return text.upper()
    if case == TextCase.LOWER:
        return text.lower()
    if case == TextCase.TITLE:
        return text.title()
    return text


def render_caption_set_to_ass(
    capset: CaptionSet,
    transcript: Transcript,
    style: CaptionStyle,
    conformed_clips: list,  # list of ConformedClip from timeline.conform_timeline
    canvas: AspectRatio,
    clip_id: Optional[str] = None,
) -> str:
    """Render one CaptionSet to ASS. Timestamps are derived from conformed clip."""
    cw, ch = canvas.canvas
    # Find the voiceover clip this caption set aligns to (by transcript_id)
    target_clip = None
    for cc in conformed_clips:
        if cc.clip.transcript_id == capset.transcript_id:
            target_clip = cc
            break
    if not target_clip:
        return ""  # no aligned clip

    prof = target_clip.speed_profile
    clip_tl_start = target_clip.tl_start

    # Derive display times for each line
    lines_out = []
    for line in capset.lines:
        if not line.word_indices:
            continue
        w0 = transcript.words[line.word_indices[0]]
        w1 = transcript.words[line.word_indices[-1]]
        # Map source times to timeline
        r0 = retime_word(w0.text, w0.start_ms, w0.end_ms, target_clip.src_start, prof, clip_tl_start)
        r1 = retime_word(w1.text, w1.start_ms, w1.end_ms, target_clip.src_start, prof, clip_tl_start)
        if not r0 or not r1:
            continue
        _, tl_s, _ = r0
        _, _, tl_e = r1
        line.start_ms = tl_s
        line.end_ms = tl_e
        lines_out.append(line)

    # Build ASS
    sn = _style_name(style)
    pri = _ass_color(style.text_color)
    outc = _ass_color(style.stroke_color)
    back = _ass_color(style.bg_color)
    shad = "0" if not style.shadow else "3"

    header = ASS_HEADER.format(
        title=capset.name,
        w=cw,
        h=ch,
        style_name=sn,
        font=style.font_family,
        size=int(style.size * (ch / 1920.0)),  # scale from 1080 design height
        pri=pri,
        sec=pri,
        out=outc,
        back=back,
        bold=1 if style.weight >= 700 else 0,
        ital=0,
        stroke=int(style.stroke_width * (ch / 1920.0)),
        shadow=shad,
        ml=int(cw * 0.05),
        mr=int(cw * 0.05),
        mv=int(ch * style.safe_margin_bottom),
    )

    events = []
    for line in lines_out:
        if line.start_ms is None or line.end_ms is None:
            continue
        txt = _apply_case(line.text, style.case)

        if style.anim == CaptionAnim.KARAOKE:
            # Word-level \\k timing
            words_txt = []
            for idx in line.word_indices:
                w = transcript.words[idx]
                r = retime_word(w.text, w.start_ms, w.end_ms, target_clip.src_start, prof, clip_tl_start)
                if not r:
                    continue
                _, ws, we = r
                dur_cs = max(1, round((we - ws) / 10.0))  # centiseconds
                words_txt.append(f"{{\\k{dur_cs}}}{w.text}")
            txt = " ".join(words_txt)

        elif style.anim == CaptionAnim.POP:
            # Per-word pop via inline \\t (scale)
            words_txt = []
            for idx in line.word_indices:
                w = transcript.words[idx]
                words_txt.append(f"{{\\t(0,{w.text})}}{w.text}")  # placeholder; real impl uses \\t(frx/fry)
            txt = " ".join(words_txt)

        # Box / pill background via \\shad + \\4c (ASS inline override)
        if style.box or style.pill:
            txt = f"{{\\4c&H{back}\\shad0\\bord0}}{txt}"

        events.append(
            f"Dialogue: 0,{ass_timestamp(line.start_ms)},{ass_timestamp(line.end_ms)},{sn},,0,0,0,,{txt}"
        )

    return header + "\n".join(events)


# --------------------------------------------------------------------------- #
# High-level pipeline
# --------------------------------------------------------------------------- #


def generate_captions(
    media_path: str,
    style: CaptionStyle,
    asr: Optional[ASRProvider] = None,
    language: str = "en",
) -> tuple[Transcript, CaptionSet]:
    """One-shot: transcribe -> cleanup -> chunk -> CaptionSet (timestamps TBD at conform)."""
    if asr is None:
        # Never fall back to a mock transcript: invented words would end up
        # burned into the exported video.
        raise ValueError(
            "generate_captions() requires a real ASR provider "
            "(for example FasterWhisperASR). Mocks are for tests only."
        )
    tx = asr.transcribe(media_path, language)
    tx = normalize_transcript(tx)

    chunks = chunk_transcript(tx, style)
    lines = [
        CaptionLine(
            text=c.text,
            word_indices=c.word_indices,
            speaker=c.speaker,
            style_id=style.id,
        )
        for c in chunks
    ]
    capset = CaptionSet(
        name=f"Captions ({style.name})",
        transcript_id=tx.id,
        lines=lines,
    )
    return tx, capset