"""Auto-Clipper: Long-form → high-retention short-form candidates.

Strategy:
  1. Segment transcript into topic windows (semantic + pause boundaries)
  2. Score each window for retention signals (hooks, completeness, density)
  3. Refine boundaries to sentence/word edges (no mid-sentence cuts)
  4. Output ClipCandidate with reframe plan, caption style, hook rating
"""

from __future__ import annotations

import re
import uuid
from dataclasses import dataclass
from typing import Optional

import numpy as np

from .models import (
    AspectRatio,
    ClipCandidate,
    CompletenessReport,
    HookRating,
    ReframePlan,
    Transcript,
    Word,
)
from .providers import LLMProvider, MockLLM
from .hooks import rate_hook


# --------------------------------------------------------------------------- #
# Segmentation
# --------------------------------------------------------------------------- #


@dataclass
class Segment:
    start_ms: float
    end_ms: float
    words: list[Word]
    text: str
    topic_shift: bool = False


def segment_transcript(
    tx: Transcript,
    max_segment_ms: int = 60_000,  # 60s max window for analysis
    min_segment_ms: int = 15_000,  # 15s minimum
    pause_threshold_ms: int = 800,
) -> list[Segment]:
    """Split transcript into analysis segments at long pauses / topic shifts."""
    if not tx.words:
        return []

    segs: list[Segment] = []
    cur_start = 0
    cur_words: list[Word] = []

    def flush(end_idx: int):
        nonlocal cur_start, cur_words
        if not cur_words:
            return
        segs.append(
            Segment(
                start_ms=cur_words[0].start_ms,
                end_ms=cur_words[-1].end_ms,
                words=cur_words.copy(),
                text=" ".join(w.text for w in cur_words),
            )
        )
        cur_words = []
        if end_idx + 1 < len(tx.words):
            cur_start = end_idx + 1

    for i, w in enumerate(tx.words):
        cur_words.append(w)
        # Pause after this word?
        pause = 0
        if i + 1 < len(tx.words):
            pause = tx.words[i + 1].start_ms - w.end_ms

        dur = w.end_ms - cur_words[0].start_ms
        if pause >= pause_threshold_ms or dur >= max_segment_ms:
            flush(i)

    flush(len(tx.words) - 1)

    # Merge too-short segments
    merged: list[Segment] = []
    for s in segs:
        if merged and (s.end_ms - merged[-1].start_ms) < min_segment_ms:
            merged[-1] = Segment(
                start_ms=merged[-1].start_ms,
                end_ms=s.end_ms,
                words=merged[-1].words + s.words,
                text=merged[-1].text + " " + s.text,
            )
        else:
            merged.append(s)
    return merged


# --------------------------------------------------------------------------- #
# Retention scoring (deterministic features + LLM semantic score)
# --------------------------------------------------------------------------- #


def compute_retention_features(seg: Segment) -> dict:
    """Deterministic features from transcript."""
    words = seg.words
    dur = max(1, seg.end_ms - seg.start_ms)
    wpm = len(words) / (dur / 60_000)

    # Lexical density
    content_words = sum(1 for w in words if len(w.text) > 3 and w.text.lower() not in STOPWORDS)
    lex_density = content_words / max(1, len(words))

    # Question / number / contradiction signals
    text = seg.text.lower()
    has_q = "?" in text
    has_num = bool(re.search(r"\b\d+\b", text))
    has_contradiction = any(w in text for w in ("but", "however", "actually", "never", "mistake", "wrong"))
    has_direct = any(w in text for w in ("you", "your", "yours"))

    # Pause structure
    pauses = []
    for i in range(len(words) - 1):
        pauses.append(words[i + 1].start_ms - words[i].end_ms)
    avg_pause = np.mean(pauses) if pauses else 0
    long_pauses = sum(1 for p in pauses if p > 1000)

    return {
        "duration_s": dur / 1000.0,
        "wpm": wpm,
        "lexical_density": lex_density,
        "has_question": has_q,
        "has_number": has_num,
        "has_contradiction": has_contradiction,
        "has_direct_address": has_direct,
        "avg_pause_ms": avg_pause,
        "long_pauses": long_pauses,
        "word_count": len(words),
    }


STOPWORDS = {
    "the",
    "a",
    "an",
    "and",
    "or",
    "but",
    "in",
    "on",
    "at",
    "to",
    "for",
    "of",
    "with",
    "by",
    "from",
    "is",
    "are",
    "was",
    "were",
    "be",
    "been",
    "being",
    "have",
    "has",
    "had",
    "do",
    "does",
    "did",
    "will",
    "would",
    "could",
    "should",
    "may",
    "might",
    "must",
    "can",
    "this",
    "that",
    "these",
    "those",
    "i",
    "you",
    "he",
    "she",
    "it",
    "we",
    "they",
    "me",
    "him",
    "her",
    "us",
    "them",
    "my",
    "your",
    "his",
    "her",
    "its",
    "our",
    "their",
}


SEMANTIC_PROMPT = """Score this segment's short-form retention potential 0-100.
Consider: hook strength, narrative completeness, emotional arc, information density,
re-watchability, shareability. Output ONLY a number."""


def semantic_retention_score(seg: Segment, llm: LLMProvider) -> float:
    resp = llm.complete(SEMANTIC_PROMPT + f"\n\nSegment:\n{seg.text}", temperature=0.2, max_tokens=10)
    try:
        return float(re.search(r"\d+", resp).group())
    except (AttributeError, ValueError):
        return 50.0


def combined_retention_score(features: dict, semantic: float) -> float:
    """Blend deterministic + semantic (weights tuned for short-form)."""
    # Deterministic subscore (0-100)
    det = 0
    det += min(25, features["wpm"] / 180 * 25)  # pacing sweet spot ~150-180 wpm
    det += features["lexical_density"] * 15
    det += 10 if features["has_question"] else 0
    det += 8 if features["has_number"] else 0
    det += 8 if features["has_contradiction"] else 0
    det += 8 if features["has_direct_address"] else 0
    det += min(10, features["long_pauses"] * 2)  # breathing room
    # Penalize too short / too long
    if features["duration_s"] < 10:
        det *= 0.7
    elif features["duration_s"] > 90:
        det *= 0.8
    return 0.4 * det + 0.6 * semantic


# --------------------------------------------------------------------------- #
# Boundary refinement (no mid-sentence cuts)
# --------------------------------------------------------------------------- #


def refine_boundaries(
    tx: Transcript,
    start_ms: float,
    end_ms: float,
    expand_ms: int = 500,
) -> tuple[float, float]:
    """Snap start/end to nearest word boundaries, optionally expand."""
    words = tx.words
    if not words:
        return start_ms, end_ms

    # Find first word overlapping start
    si = 0
    while si < len(words) and words[si].end_ms <= start_ms:
        si += 1
    # Find last word overlapping end
    ei = len(words) - 1
    while ei >= 0 and words[ei].start_ms >= end_ms:
        ei -= 1

    new_start = words[si].start_ms if si < len(words) else start_ms
    new_end = words[ei].end_ms if ei >= 0 else end_ms

    # Expand slightly for context
    new_start = max(0, new_start - expand_ms)
    if ei + 1 < len(words):
        new_end = min(tx.duration_ms, new_end + expand_ms)

    return new_start, new_end


# --------------------------------------------------------------------------- #
# Completeness check
# --------------------------------------------------------------------------- #


def check_completeness(tx: Transcript, start_ms: float, end_ms: float) -> CompletenessReport:
    """Verify the window doesn't cut mid-sentence, leave dangling refs, etc."""
    words = [w for w in tx.words if w.start_ms >= start_ms and w.end_ms <= end_ms]
    if not words:
        return CompletenessReport(ok=False, notes=["empty window"])

    text = " ".join(w.text for w in words).strip()
    starts_ok = text[0].isupper() if text else False
    ends_ok = text.endswith((".", "!", "?", "...")) if text else False

    # Heuristic: dangling "this/that/it/he/she" at start without antecedent in window
    first_words = text.split()[:3]
    dangling = any(w.lower() in ("this", "that", "it", "he", "she", "they") for w in first_words)

    return CompletenessReport(
        ok=starts_ok and ends_ok and not dangling,
        starts_on_boundary=starts_ok,
        ends_on_boundary=ends_ok,
        dangling_reference=dangling,
        mid_sentence_cutoff=not (starts_ok and ends_ok),
        notes=(
            []
            + (["starts mid-sentence"] if not starts_ok else [])
            + (["ends mid-sentence"] if not ends_ok else [])
            + (["dangling reference at start"] if dangling else [])
        ),
    )


# --------------------------------------------------------------------------- #
# Candidate generation
# --------------------------------------------------------------------------- #


def generate_candidates(
    source_timeline_id: str,
    tx: Transcript,
    llm: Optional[LLMProvider] = None,
    target_aspect: AspectRatio = AspectRatio.PORTRAIT_9_16,
    max_candidates: int = 5,
) -> list[ClipCandidate]:
    if llm is None:
        # A mock semantic score would pick clips without analysing them.
        raise ValueError(
            "generate_candidates() requires a real LLM provider (for example OpenAILLM)."
        )
    segs = segment_transcript(tx)

    scored = []
    for seg in segs:
        feats = compute_retention_features(seg)
        sem = semantic_retention_score(seg, llm)
        score = combined_retention_score(feats, sem)

        # Refine boundaries
        rs, re = refine_boundaries(tx, seg.start_ms, seg.end_ms)
        completeness = check_completeness(tx, rs, re)
        if not completeness.ok:
            score *= 0.7

        # Hook rating on first 3s of window
        hook_tx = Transcript(
            media_asset_id=tx.media_asset_id,
            language=tx.language,
            words=[w for w in tx.words if rs <= w.start_ms < rs + 3000],
        )
        hook_rating = rate_hook(hook_tx, llm)

        # Build candidate
        cand = ClipCandidate(
            source_timeline_id=source_timeline_id,
            start_ms=rs,
            end_ms=re,
            title="",  # LLM can fill later
            hook_line=hook_tx.text[:80] if hook_tx.text else "",
            reason=f"Retention score {score:.0f}: {feats['word_count']} words, {feats['wpm']:.0f} wpm",
            score=score,
            completeness=completeness,
            hook_rating=hook_rating,
            reframe=ReframePlan(target=target_aspect, follow_subject=True),
            transcript_window=[w for w in tx.words if rs <= w.start_ms < re],
        )
        scored.append(cand)

    scored.sort(key=lambda c: c.score, reverse=True)
    return scored[:max_candidates]