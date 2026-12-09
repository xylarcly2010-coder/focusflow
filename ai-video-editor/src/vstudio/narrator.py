"""AI Narrator & Script-to-Scene Studio.

Pipeline (audio-first):
  1. Script (beats with intents) -> LLM writes tight, retention-focused narration text
  2. TTS synthesis -> voiceover audio file (single file per script)
  3. ASR on the VO -> word-level timestamps (source time of VO file)
  4. Map each beat to its exact audio span (words belonging to that beat)
  5. For each beat, produce a Scene: literal visual direction + exact [start,end] ms
     locked to the VO audio. Visuals are *slaves* to audio.

This is the CapCut "script to video" flow: write -> narrate -> auto-visualize.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from typing import Optional

from .models import (
    Beat,
    BeatIntent,
    MediaRef,
    Narration,
    Scene,
    Script,
    Transcript,
    Word,
)
from .providers import LLMProvider, TTSProvider, MockLLM, MockTTS


# --------------------------------------------------------------------------- #
# Step 1: Script -> Narration text (LLM)
# --------------------------------------------------------------------------- #

NARRATION_SYSTEM = """You are an expert short-form scriptwriter. Write tight, retention-focused narration.
Rules:
- Hook in the first sentence (curiosity gap, pattern interrupt, or bold promise).
- Active voice, present tense, concrete nouns/verbs. No fluff.
- Each beat maps to ONE visual idea. Keep sentences short (~10-14 words avg).
- Target ~150 words/min (2.5 words/sec) for comfortable pacing.
- Output ONLY the narration text, one paragraph per beat, separated by blank lines.
"""

BEAT_DIRECTION = {
    BeatIntent.HOOK: "Open with a curiosity gap or pattern interrupt. No greetings.",
    BeatIntent.SETUP: "Establish context/stakes in one vivid sentence.",
    BeatIntent.BODY: "Deliver the core insight/demo. One key point per beat.",
    BeatIntent.PAYOFF: "Reveal the result/payoff. Make it satisfying.",
    BeatIntent.CTA: "Clear, low-friction call to action.",
}


def script_to_narration_text(script: Script, llm: LLMProvider) -> list[str]:
    """Returns list of narration paragraphs (one per beat)."""
    beat_blocks = []
    for b in script.beats:
        dir_note = BEAT_DIRECTION.get(b.intent, "")
        beat_blocks.append(f"[{b.intent.value.upper()}] {b.text}\nDirection: {dir_note or b.note}")
    prompt = NARRATION_SYSTEM + "\n\nScript beats:\n" + "\n\n".join(beat_blocks)
    resp = llm.complete(prompt, temperature=0.7, max_tokens=800)
    # Split by blank lines, filter empties
    paras = [p.strip() for p in resp.split("\n\n") if p.strip()]
    if len(paras) != len(script.beats):
        # Fallback: just join all and split by sentence count heuristic
        full = " ".join(paras)
        paras = [b.text for b in script.beats]  # fallback to original
    return paras


# --------------------------------------------------------------------------- #
# Step 2: TTS synthesis
# --------------------------------------------------------------------------- #


def synthesize_narration(
    paragraphs: list[str],
    voice_id: str,
    tts: TTSProvider,
    output_path: str,
) -> MediaRef:
    """Synthesize full narration to a single audio file. Returns MediaRef."""
    full_text = " ".join(paragraphs)
    tts.synthesize(full_text, voice_id, output_path)
    # Duration unknown until probed; caller can fill later
    return MediaRef(asset_id=f"vo_{uuid.uuid4().hex[:8]}", path=output_path, media_type="audio")


# --------------------------------------------------------------------------- #
# Step 3: ASR on VO -> word timestamps
# --------------------------------------------------------------------------- #


def align_narration(
    vo_media: MediaRef,
    asr,  # ASRProvider from captions
    language: str = "en",
) -> Transcript:
    """Run ASR on the synthesized VO to get word-level timestamps."""
    return asr.transcribe(vo_media.path, language)


# --------------------------------------------------------------------------- #
# Step 4: Map beats to exact audio spans
# --------------------------------------------------------------------------- #


@dataclass
class BeatSpan:
    beat_id: str
    text: str
    start_ms: float
    end_ms: float
    word_indices: list[int]


def map_beats_to_audio(
    narration_paras: list[str],
    script: Script,
    vo_transcript: Transcript,
) -> list[BeatSpan]:
    """Greedy alignment: assign transcript words to beats in order by text overlap."""
    # Normalize for matching
    def norm(s: str) -> str:
        return re.sub(r"[^\w\s]", "", s.lower()).strip()

    beat_texts = [norm(p) for p in narration_paras]
    tx_words = [norm(w.text) for w in vo_transcript.words]

    spans = []
    wi = 0
    for bi, (beat, target) in enumerate(zip(script.beats, beat_texts)):
        if wi >= len(tx_words):
            break
        # Find contiguous words that cover the beat text
        target_tokens = target.split()
        if not target_tokens:
            continue
        start_wi = wi
        # Simple greedy: consume words until we've "covered" the target tokens
        matched = 0
        while wi < len(tx_words) and matched < len(target_tokens):
            if tx_words[wi] == target_tokens[matched] or tx_words[wi] in target_tokens[matched]:
                matched += 1
            wi += 1
        end_wi = max(start_wi + 1, wi)
        w0 = vo_transcript.words[start_wi]
        w1 = vo_transcript.words[min(end_wi, len(vo_transcript.words)) - 1]
        spans.append(
            BeatSpan(
                beat_id=beat.id,
                text=beat.text,
                start_ms=w0.start_ms,
                end_ms=w1.end_ms,
                word_indices=list(range(start_wi, end_wi)),
            )
        )
    return spans


# --------------------------------------------------------------------------- #
# Step 5: LLM visual direction per beat (literal visuals)
# --------------------------------------------------------------------------- #

VISUAL_SYSTEM = """You are a visual director for short-form video. For each beat, output ONE
literal, concrete visual direction (5-12 words) that can be filmed or found as stock.
No abstract concepts. Examples:
- "close-up hands typing on mechanical keyboard"
- "split screen: messy desk vs clean desk"
- "phone screen recording: app onboarding flow"
- "creator talking to camera, smiling, gesturing"
Output as JSON: {"beat_id": "visual direction"}"""


def generate_visual_directions(
    spans: list[BeatSpan],
    script: Script,
    llm: LLMProvider,
) -> dict[str, str]:
    beats_json = {s.beat_id: s.text for s in spans}
    prompt = VISUAL_SYSTEM + "\n\nBeats:\n" + "\n".join(f'{k}: "{v}"' for k, v in beats_json.items())
    resp = llm.complete(prompt, temperature=0.5, max_tokens=400)
    # Extract JSON
    import json
    import re
    m = re.search(r"\{.*\}", resp, re.DOTALL)
    if m:
        try:
            return json.loads(m.group())
        except json.JSONDecodeError:
            pass
    # Fallback: simple mapping
    return {s.beat_id: f"Visual for: {s.text[:50]}" for s in spans}


# --------------------------------------------------------------------------- #
# Full pipeline
# --------------------------------------------------------------------------- #


def script_to_narration(
    script: Script,
    voice_id: str,
    llm: LLMProvider,
    tts: TTSProvider,
    asr,  # ASRProvider
    output_dir: str,
    language: str = "en",
) -> Narration:
    """End-to-end: Script -> VO audio -> aligned transcript -> Scenes."""
    import os

    os.makedirs(output_dir, exist_ok=True)
    vo_path = os.path.join(output_dir, f"vo_{script.id}.wav")

    # 1. Write narration text
    paras = script_to_narration_text(script, llm)

    # 2. Synthesize
    vo_media = synthesize_narration(paras, voice_id, tts, vo_path)

    # 3. Align
    vo_tx = align_narration(vo_media, asr, language)

    # 4. Map beats
    spans = map_beats_to_audio(paras, script, vo_tx)

    # 5. Visual directions
    visuals = generate_visual_directions(spans, script, llm)

    # 6. Build Scenes (audio-first: exact VO timing)
    scenes = []
    for sp in spans:
        scenes.append(
            Scene(
                beat_id=sp.beat_id,
                start_ms=sp.start_ms,
                end_ms=sp.end_ms,
                visual=visuals.get(sp.beat_id, ""),
                caption_text=sp.text,
            )
        )

    narration = Narration(
        script_id=script.id,
        voice_id=voice_id,
        vo_asset_id=vo_media.asset_id,
        transcript_id=vo_tx.id,
        scenes=scenes,
        total_ms=max((s.end_ms for s in scenes), default=0),
    )
    return narration


# --------------------------------------------------------------------------- #
# Import re (used in map_beats_to_audio)
# --------------------------------------------------------------------------- #

import re