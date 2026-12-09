"""Hook Rating & Optimization Engine.

Scores the opening hook (first 1-3 seconds / first spoken lines) across
four criteria. Returns a structured score (0-100), weak spots, and
concrete rewrites + visual/caption opening variants.

Rubric (each 0-25):
  1. CURIOSITY — curiosity gap, pattern interrupt, unexpected framing
  2. CLARITY   — visual + auditory clarity, no dead air, legible text
  3. PROMISE   — clear stakes/relevance/promise to viewer
  4. PACING    — speed to first point, information density, no fluff

Deterministic features (ground truth) + LLM semantic assessment.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Optional

from .models import (
    HookCriterion,
    HookFeatures,
    HookRating,
    HookRewrite,
    HookSubScore,
    Transcript,
    Word,
)
from .providers import LLMProvider, MockLLM


# --------------------------------------------------------------------------- #
# Feature extraction (deterministic, measurable)
# --------------------------------------------------------------------------- #


def extract_hook_features(tx: Transcript, video_cuts_in_3s: int = 0, audio_onset_db: float = -60.0) -> HookFeatures:
    """Extract measurable features from the first ~3 seconds of transcript."""
    words = [w for w in tx.words if w.start_ms < 3000]
    if not words:
        return HookFeatures()

    first_word = words[0]
    first_line_end = first_word.end_ms
    # Find end of first "sentence" (rough: pause > 400ms or punctuation)
    line_words = [first_word]
    for w in words[1:]:
        if w.start_ms - line_words[-1].end_ms > 400:
            break
        line_words.append(w)
        if w.text.endswith((".", "!", "?", "...")):
            break

    first_line_text = " ".join(w.text for w in line_words)
    first_3s_text = " ".join(w.text for w in words)

    feats = HookFeatures(
        first_silence_ms=first_word.start_ms,
        first_line_words=len(line_words),
        first_3s_words=len(words),
        words_per_sec_3s=len(words) / 3.0,
        has_question="?" in first_3s_text,
        has_number=bool(re.search(r"\b\d+\b", first_3s_text)),
        has_contradiction=any(
            w in first_3s_text.lower() for w in ("but", "never", "actually", "mistake", "wrong", "not")
        ),
        has_direct_address=any(w in first_3s_text.lower() for w in ("you", "your")),
        on_screen_text_in_3s=False,  # would need visual analysis
        cut_count_3s=video_cuts_in_3s,
        audio_onset_db=audio_onset_db,
    )
    return feats


# --------------------------------------------------------------------------- #
# Deterministic scoring from features
# --------------------------------------------------------------------------- #


def score_curiosity(feats: HookFeatures) -> tuple[float, str]:
    score = 0
    notes = []
    if feats.has_question:
        score += 8
        notes.append("opens with question")
    if feats.has_contradiction:
        score += 8
        notes.append("contradiction/pattern interrupt")
    if feats.has_number:
        score += 5
        notes.append("specific number/stat")
    if feats.first_silence_ms < 300:
        score += 4
        notes.append("immediate speech")
    return min(25, score), "; ".join(notes) or "no curiosity signals"


def score_clarity(feats: HookFeatures) -> tuple[float, str]:
    score = 0
    notes = []
    if feats.first_silence_ms < 200:
        score += 8
        notes.append("no dead air")
    if feats.audio_onset_db > -30:
        score += 8
        notes.append("clear audio onset")
    if feats.first_line_words <= 18:
        score += 5
        notes.append("concise first line")
    if feats.cut_count_3s <= 2:
        score += 4
        notes.append("stable visual start")
    return min(25, score), "; ".join(notes) or "clarity issues"


def score_promise(feats: HookFeatures) -> tuple[float, str]:
    score = 0
    notes = []
    if feats.has_direct_address:
        score += 10
        notes.append("direct viewer address")
    if feats.has_number:
        score += 5
        notes.append("quantified promise")
    if feats.first_3s_words >= 15:
        score += 5
        notes.append("substantive opening")
    if feats.has_contradiction:
        score += 5
        notes.append("stakes implied")
    return min(25, score), "; ".join(notes) or "weak promise"


def score_pacing(feats: HookFeatures) -> tuple[float, str]:
    score = 0
    notes = []
    wps = feats.words_per_sec_3s
    if 2.0 <= wps <= 3.5:
        score += 10
        notes.append("ideal speech rate")
    elif 1.5 <= wps < 2.0:
        score += 6
        notes.append("slightly slow")
    elif 3.5 < wps <= 4.5:
        score += 6
        notes.append("fast but ok")
    if feats.first_silence_ms < 500:
        score += 8
        notes.append("quick to point")
    if feats.first_line_words > 0 and feats.first_line_words <= 20:
        score += 7
        notes.append("tight first sentence")
    return min(25, score), "; ".join(notes) or "pacing issues"


DET_SCORERS = {
    HookCriterion.CURIOSITY: score_curiosity,
    HookCriterion.CLARITY: score_clarity,
    HookCriterion.PROMISE: score_promise,
    HookCriterion.PACING: score_pacing,
}


# --------------------------------------------------------------------------- #
# LLM semantic assessment
# --------------------------------------------------------------------------- #

SEMANTIC_HOOK_PROMPT = """You are a short-form retention expert. Rate this hook (first 3 seconds) 0-25 on:
CURIOSITY: pattern interrupt, curiosity gap, unexpected
CLARITY: instantly understandable, no confusion
PROMISE: clear value/stakes for viewer
PACING: efficient, no fluff, momentum

Transcript (first 3s):
{text}

Output JSON:
{{"curiosity": N, "clarity": N, "promise": N, "pacing": N, "notes": "..."}}"""


def semantic_hook_scores(tx: Transcript, llm: LLMProvider) -> dict[HookCriterion, tuple[float, str]]:
    text = " ".join(w.text for w in tx.words if w.start_ms < 3000)
    if not text:
        return {c: (0.0, "no speech") for c in HookCriterion}
    resp = llm.complete(SEMANTIC_HOOK_PROMPT.format(text=text), temperature=0.2, max_tokens=200)
    import json

    try:
        m = re.search(r"\{.*\}", resp, re.DOTALL)
        if m:
            data = json.loads(m.group())
            return {
                HookCriterion.CURIOSITY: (data.get("curiosity", 0), ""),
                HookCriterion.CLARITY: (data.get("clarity", 0), ""),
                HookCriterion.PROMISE: (data.get("promise", 0), ""),
                HookCriterion.PACING: (data.get("pacing", 0), ""),
            }
    except (json.JSONDecodeError, AttributeError):
        pass
    return {c: (12.0, "fallback") for c in HookCriterion}


# --------------------------------------------------------------------------- #
# Rewrite generation
# --------------------------------------------------------------------------- #

REWRITE_PROMPT = """The hook scored {total}/100. Weak spots: {weak}.
First 3s transcript: "{text}"

Generate 3 concrete hook rewrites (each ≤ 18 words) that fix the weak spots.
Also suggest 1 visual opening variant and 1 caption opening variant.
Output JSON:
{{
  "rewrites": ["...", "...", "..."],
  "visual": "camera/shot direction",
  "caption": "kinetic caption text for first 2s"
}}"""


def generate_hook_rewrites(rating: HookRating, llm: LLMProvider) -> list[HookRewrite]:
    text = " ".join(w.text for w in rating.features.first_3s_words and [] or [])
    # We need the original transcript text; attach via a hack for now
    hook_text = getattr(rating, "_hook_text", "")
    weak = ", ".join(rating.weak_spots)
    resp = llm.complete(
        REWRITE_PROMPT.format(total=rating.total, weak=weak, text=hook_text),
        temperature=0.7,
        max_tokens=300,
    )
    import json

    try:
        m = re.search(r"\{.*\}", resp, re.DOTALL)
        if m:
            data = json.loads(m.group())
            out = []
            for r in data.get("rewrites", []):
                out.append(HookRewrite(kind="rewrite", text=r, rationale=f"Addresses: {weak}"))
            if data.get("visual"):
                out.append(HookRewrite(kind="visual", text=data["visual"], rationale="Visual opening variant"))
            if data.get("caption"):
                out.append(HookRewrite(kind="caption", text=data["caption"], rationale="Caption opening variant"))
            return out
    except (json.JSONDecodeError, AttributeError):
        pass
    return []


# --------------------------------------------------------------------------- #
# Main entry
# --------------------------------------------------------------------------- #


def rate_hook(
    tx: Transcript,
    llm: Optional[LLMProvider] = None,
    video_cuts_in_3s: int = 0,
    audio_onset_db: float = -60.0,
) -> HookRating:
    if llm is None:
        # A mock rating would score a hook that was never analysed.
        raise ValueError(
            "rate_hook() requires a real LLM provider (for example OpenAILLM)."
        )

    # Features
    feats = extract_hook_features(tx, video_cuts_in_3s, audio_onset_db)

    # Deterministic scores
    det_scores = {}
    weak = []
    for criterion, scorer in DET_SCORERS.items():
        s, note = scorer(feats)
        det_scores[criterion] = (s, note)
        if s < 12:
            weak.append(f"{criterion.value}: {note}")

    # Semantic scores
    sem_scores = semantic_hook_scores(tx, llm)

    # Blend (60% semantic, 40% deterministic for hook)
    sub = []
    for c in HookCriterion:
        det_s, det_n = det_scores[c]
        sem_s, sem_n = sem_scores[c]
        blended = round(0.4 * det_s + 0.6 * sem_s, 1)
        sub.append(HookSubScore(criterion=c, score=blended, notes=f"det={det_s} sem={sem_s}"))

    total = round(sum(s.score for s in sub), 1)

    # Hook text for rewrites
    hook_text = " ".join(w.text for w in tx.words if w.start_ms < 3000)

    rating = HookRating(
        target=tx.media_asset_id,
        total=total,
        sub=sub,
        features=feats,
        weak_spots=weak,
        rewrites=[],
    )
    rating._hook_text = hook_text  # attach for rewrite generation

    # Generate rewrites
    rating.rewrites = generate_hook_rewrites(rating, llm)
    return rating