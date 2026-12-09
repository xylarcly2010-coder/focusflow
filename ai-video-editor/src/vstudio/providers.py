"""Pluggable provider interfaces (LLM, TTS, ASR) + mock implementations.

Swap implementations by subclassing or replacing in the DI container.
All providers are async-capable but expose sync wrappers for simple scripts.
"""

from __future__ import annotations

import abc
import os
import subprocess
import sys
import uuid
from dataclasses import dataclass
from typing import Optional

import httpx


# --------------------------------------------------------------------------- #
# LLM Provider
# --------------------------------------------------------------------------- #


class LLMProvider(abc.ABC):
    @abc.abstractmethod
    def complete(
        self,
        prompt: str,
        temperature: float = 0.7,
        max_tokens: int = 1000,
        system: Optional[str] = None,
    ) -> str:
        """Return completion text."""
        raise NotImplementedError

    # Async variant for servers
    async def acomplete(self, *args, **kwargs) -> str:
        return self.complete(*args, **kwargs)


class MockLLM(LLMProvider):
    """Deterministic mock for offline dev / tests."""

    def complete(self, prompt: str, temperature: float = 0.7, max_tokens: int = 1000, system: Optional[str] = None) -> str:
        # Heuristic responses based on prompt content
        p = prompt.lower()
        if "hook" in p and "rate" in p:
            return '{"curiosity": 18, "clarity": 20, "promise": 15, "pacing": 17, "notes": "mock"}'
        if "retention" in p and "score" in p:
            return "72"
        if "visual" in p and "direction" in p:
            return '{"beat_1": "close-up hands typing", "beat_2": "screen recording app demo"}'
        if "rewrite" in p:
            return '{"rewrites": ["Stop doing this common mistake", "Here is why your code fails", "The fix takes 30 seconds"], "visual": "fast zoom into screen", "caption": "STOP THIS MISTAKE"}'
        if "narration" in p or "script" in p:
            return "Hook: Stop making this beginner mistake.\n\nSetup: It costs you hours every week.\n\nBody: Here is the three-step fix.\n\nPayoff: You will save 10 hours a week.\n\nCTA: Try it today."
        return "Mock response"


class OpenAILLM(LLMProvider):
    """OpenAI-compatible (OpenAI, Azure, local vLLM, etc.)."""

    def __init__(
        self,
        model: str = "gpt-4o-mini",
        api_key: Optional[str] = None,
        base_url: Optional[str] = None,
        timeout: float = 30.0,
    ):
        self.model = model
        self.api_key = api_key or os.getenv("OPENAI_API_KEY")
        self.base_url = base_url or os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1")
        self.client = httpx.Client(timeout=timeout)

    def complete(self, prompt: str, temperature: float = 0.7, max_tokens: int = 1000, system: Optional[str] = None) -> str:
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        resp = self.client.post(
            f"{self.base_url}/chat/completions",
            headers={"Authorization": f"Bearer {self.api_key}"},
            json={"model": self.model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens},
        )
        resp.raise_for_status()
        return resp.json()["choices"][0]["message"]["content"]


# --------------------------------------------------------------------------- #
# TTS Provider
# --------------------------------------------------------------------------- #


class TTSProvider(abc.ABC):
    @abc.abstractmethod
    def synthesize(self, text: str, voice_id: str, output_path: str) -> None:
        raise NotImplementedError


class MockTTS(TTSProvider):
    """Generates a silent WAV of approximate duration (for offline tests)."""

    def synthesize(self, text: str, voice_id: str, output_path: str) -> None:
        import wave

        # ~150 words/min -> ~2.5 words/sec
        words = len(text.split())
        dur_s = max(1.0, words / 2.5)
        sample_rate = 24000
        frames = int(dur_s * sample_rate)
        with wave.open(output_path, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)
            wf.writeframes(b"\x00" * (frames * 2))


class EdgeTTS(TTSProvider):
    """Microsoft Edge TTS (free, high quality). Requires `edge-tts` package."""

    def __init__(self, voice: str = "en-US-AriaNeural"):
        self.voice = voice

    def synthesize(self, text: str, voice_id: str, output_path: str) -> None:
        # edge-tts ships a console script that is often missing from PATH, so
        # call the package through the current interpreter instead.
        voice = voice_id or self.voice
        cmd = [
            sys.executable, "-m", "edge_tts",
            "--voice", voice,
            "--text", text,
            "--write-media", output_path,
        ]
        subprocess.run(cmd, check=True, capture_output=True)


class ElevenLabsTTS(TTSProvider):
    """ElevenLabs API (requires key)."""

    def __init__(self, api_key: Optional[str] = None, model: str = "eleven_multilingual_v2"):
        self.api_key = api_key or os.getenv("ELEVENLABS_API_KEY")
        self.model = model
        self.client = httpx.Client(timeout=60.0)

    def synthesize(self, text: str, voice_id: str, output_path: str) -> None:
        resp = self.client.post(
            f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}",
            headers={"xi-api-key": self.api_key, "Accept": "audio/mpeg"},
            json={"text": text, "model_id": self.model, "voice_settings": {"stability": 0.5, "similarity_boost": 0.75}},
        )
        resp.raise_for_status()
        with open(output_path, "wb") as f:
            f.write(resp.content)


# --------------------------------------------------------------------------- #
# ASR Provider (interface defined in captions.py, mock here for convenience)
# --------------------------------------------------------------------------- #


class ASRProvider(abc.ABC):
    @abc.abstractmethod
    def transcribe(self, media_path: str, language: str = "en"):
        """Return Transcript (from captions module)."""
        raise NotImplementedError


class MockASR(ASRProvider):
    def transcribe(self, media_path: str, language: str = "en"):
        from .captions import Transcript, Word

        words = [
            Word(text="Hey", start_ms=100, end_ms=400),
            Word(text="there", start_ms=400, end_ms=700),
            Word(text="this", start_ms=800, end_ms=1000),
            Word(text="is", start_ms=1000, end_ms=1150),
            Word(text="a", start_ms=1150, end_ms=1250),
            Word(text="test", start_ms=1250, end_ms=1600),
        ]
        return Transcript(media_asset_id=media_path, language=language, words=words, text=" ".join(w.text for w in words))


class FasterWhisperASR(ASRProvider):
    """faster-whisper (CTranslate2) — fast, local, word timestamps."""

    # Loaded models are shared across requests (loading takes seconds).
    _models: dict = {}

    def __init__(self, model_size: str = "base", device: str = "cpu", compute_type: str = "int8"):
        self.model_size = model_size
        self.device = device
        self.compute_type = compute_type
        self._model = None

    def _load(self):
        if self._model is None:
            from faster_whisper import WhisperModel

            key = (self.model_size, self.device, self.compute_type)
            model = self._models.get(key)
            if model is None:
                model = WhisperModel(self.model_size, device=self.device, compute_type=self.compute_type)
                self._models[key] = model
            self._model = model

    def transcribe(self, media_path: str, language: str = "en"):
        from .captions import Transcript, Word

        self._load()
        segments, _ = self._model.transcribe(media_path, language=language, word_timestamps=True)
        words = []
        for seg in segments:
            if seg.words:
                for w in seg.words:
                    words.append(
                        Word(
                            text=w.word.strip(),
                            start_ms=w.start * 1000,
                            end_ms=w.end * 1000,
                            confidence=w.probability,
                        )
                    )
        return Transcript(media_asset_id=media_path, language=language, words=words, text=" ".join(w.text for w in words))


# --------------------------------------------------------------------------- #
# FFmpeg helper (conform/render)
# --------------------------------------------------------------------------- #


@dataclass
class FFmpegPlan:
    """A render plan emitted by the conform step."""
    filter_complex: str
    inputs: list[str]
    output: str
    map_video: str = "[v]"
    map_audio: str = "[a]"


def build_ffmpeg_plan(conformed_clips: list, tl, canvas) -> FFmpegPlan:
    """Build a filter_complex for the full timeline (video + audio mixes).

    This is a *reference* builder; production would use a more sophisticated
    graph (separate filter chains per track, hardware accel, etc.).
    """
    # For brevity, return a minimal plan — real impl concatenates per-track
    # filter chains with overlays, volume mixing, ducking, etc.
    return FFmpegPlan(
        filter_complex="null",  # placeholder
        inputs=[c.clip.media.path for c in conformed_clips if c.clip.media.path],
        output="output.mp4",
    )


def run_ffmpeg(plan: FFmpegPlan, extra_args: list[str] = None) -> subprocess.CompletedProcess:
    cmd = ["ffmpeg", "-y"]
    for inp in plan.inputs:
        cmd += ["-i", inp]
    cmd += ["-filter_complex", plan.filter_complex, "-map", plan.map_video, "-map", plan.map_audio]
    if extra_args:
        cmd += extra_args
    cmd.append(plan.output)
    return subprocess.run(cmd, check=True, capture_output=True)