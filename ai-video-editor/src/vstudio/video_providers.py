"""Real video generation providers.

The editor must never substitute a synthetic test pattern for real footage.
This module owns the "where does the actual video come from" decision:

* :class:`CutlineBackendProvider` - delegates to the Cutline Studio backend
  (Gemini script + Hugging Face text-to-video Space + TTS + ffmpeg stitch).
* :class:`HFGradioProvider` - talks to a public Hugging Face Gradio
  text-to-video Space directly from Python (used when no Cutline backend is
  running).

Both providers return **real** rendered footage. If no provider is configured
or the provider fails, the error is raised so the API can surface it instead
of falling back to a placeholder.
"""

from __future__ import annotations

import abc
import json
import os
import shutil
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Callable, Optional

import httpx


# --------------------------------------------------------------------------- #
# Result types
# --------------------------------------------------------------------------- #


@dataclass
class GeneratedVideo:
    """A real rendered clip plus everything the editor needs to place it."""

    video_path: Path
    audio_path: Optional[Path] = None
    captions: list[dict] = field(default_factory=list)
    story_title: str = ""
    narration_script: str = ""
    source: str = ""
    meta: dict = field(default_factory=dict)
    warnings: list[str] = field(default_factory=list)

    @property
    def duration(self) -> float:
        return float(self.meta.get("duration") or 0.0)


class VideoProviderError(RuntimeError):
    """Raised when a real video could not be produced."""


StatusCallback = Callable[[str, int, str], None]


# --------------------------------------------------------------------------- #
# Helpers
# --------------------------------------------------------------------------- #


def _download(url: str, destination: Path, timeout: float = 300.0) -> Path:
    """Download a remote media file to disk (no placeholder fallback)."""
    destination.parent.mkdir(parents=True, exist_ok=True)
    request = urllib.request.Request(url, headers={"User-Agent": "vstudio-adapter/1.0"})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            if response.status != 200:
                raise VideoProviderError(f"Download failed ({response.status}) for {url}")
            with destination.open("wb") as handle:
                shutil.copyfileobj(response, handle)
    except urllib.error.HTTPError as exc:
        raise VideoProviderError(f"Download failed ({exc.code}) for {url}") from exc
    except Exception as exc:
        raise VideoProviderError(f"Download failed for {url}: {exc}") from exc

    if not destination.exists() or destination.stat().st_size == 0:
        raise VideoProviderError(f"Downloaded file is empty: {url}")
    return destination


def _media_duration(path: Path) -> float:
    """Duration of a media file in seconds (0.0 when it cannot be probed)."""
    import subprocess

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


# --------------------------------------------------------------------------- #
# Provider interface
# --------------------------------------------------------------------------- #


class VideoProvider(abc.ABC):
    """Produces real rendered footage for a prompt."""

    name = "video-provider"

    @abc.abstractmethod
    def generate(
        self,
        prompt: str,
        aspect: str = "9:16",
        duration: int = 5,
        on_status: Optional[StatusCallback] = None,
    ) -> GeneratedVideo:
        raise NotImplementedError

    def health(self) -> dict:
        return {"provider": self.name, "configured": True, "reachable": None}


# --------------------------------------------------------------------------- #
# Cutline Studio backend (Gemini + Hugging Face + TTS + ffmpeg)
# --------------------------------------------------------------------------- #


class CutlineBackendProvider(VideoProvider):
    """Delegates rendering to the Cutline Studio Node backend."""

    name = "cutline"

    def __init__(self, base_url: Optional[str] = None, timeout: float = 1800.0):
        self.base_url = (base_url or os.getenv("CUTLINE_API_URL") or "http://localhost:8787").rstrip("/")
        self.timeout = timeout

    def health(self) -> dict:
        result: dict = {"provider": self.name, "configured": True, "reachable": False, "url": self.base_url}
        try:
            response = httpx.get(f"{self.base_url}/api/health", timeout=5.0)
            result["reachable"] = response.status_code == 200
            if response.status_code == 200:
                result["backend"] = response.json()
        except Exception as exc:
            result["error"] = str(exc)
        return result

    def generate(
        self,
        prompt: str,
        aspect: str = "9:16",
        duration: int = 5,
        on_status: Optional[StatusCallback] = None,
    ) -> GeneratedVideo:
        report = on_status or (lambda *_: None)
        report("Contacting the AI render backend…", 8, "cutline")

        payload = {"prompt": prompt, "aspectRatio": aspect, "duration": int(duration)}
        warnings: list[str] = []
        try:
            response = httpx.post(
                f"{self.base_url}/api/generate-video",
                json=payload,
                timeout=self.timeout,
            )
        except httpx.TimeoutException as exc:
            raise VideoProviderError(
                "The AI render backend timed out. The free Hugging Face GPU queue is "
                "probably saturated - try again or point HF_SPACE at a faster Space."
            ) from exc
        except Exception as exc:
            raise VideoProviderError(
                f"Cannot reach the AI render backend at {self.base_url} ({exc}). "
                "Start it with `npm start` in the project root."
            ) from exc

        if response.status_code != 200:
            detail = ""
            try:
                payload_error = response.json()
                detail = payload_error.get("error") or payload_error.get("detail") or ""
                code = payload_error.get("code") or ""
                if code:
                    detail = f"{detail} ({code})"
            except Exception:
                detail = response.text[:400]
            raise VideoProviderError(detail or f"AI render backend returned {response.status_code}")

        data = response.json()
        video_url = data.get("video_url")
        if not video_url:
            raise VideoProviderError("The AI render backend did not return a video_url.")

        report("Downloading rendered footage…", 88, "cutline")
        cache_dir = Path(os.getenv("VANTA_VIDEO_CACHE") or "./generated/_sources")
        cache_dir.mkdir(parents=True, exist_ok=True)
        request_id = data.get("requestId") or "clip"
        local_video = _download(video_url, cache_dir / f"{request_id}.mp4")

        local_audio = None
        audio_url = data.get("audio_url")
        if audio_url:
            try:
                local_audio = _download(audio_url, cache_dir / f"{request_id}.mp3")
            except VideoProviderError as exc:
                # The video is still usable; surface the missing narration later.
                report(f"Narration download failed: {exc}", 92, "cutline")
                warnings.append(f"Narration download failed: {exc}")
        else:
            warnings.append("The render backend returned no narration track.")

        for warning in data.get("warnings") or []:
            warnings.append(str(warning))

        captions = []
        for caption in data.get("captions") or []:
            captions.append(
                {
                    "text": caption.get("text", ""),
                    "start": float(caption.get("start", 0) or 0),
                    "end": float(caption.get("end", 0) or 0),
                    "size": 64,
                    "color": "#ffffff",
                    "y": 82,
                    "style": "karaoke",
                }
            )

        report("Footage ready", 96, "cutline")
        return GeneratedVideo(
            video_path=local_video,
            audio_path=local_audio,
            captions=captions,
            story_title=data.get("story_title", ""),
            narration_script=data.get("narration_script", ""),
            source=self.name,
            warnings=warnings,
            meta={
                "duration": float(data.get("audio_duration") or _media_duration(local_video) or duration),
                "request_id": request_id,
                "space": data.get("space", ""),
                "segments": data.get("segments") or [],
                "remote_video_url": video_url,
                "remote_audio_url": audio_url,
            },
        )


# --------------------------------------------------------------------------- #
# Hugging Face Gradio (direct, no Node backend required)
# --------------------------------------------------------------------------- #


class HFGradioProvider(VideoProvider):
    """Calls a public text-to-video Gradio Space directly."""

    name = "huggingface"

    def __init__(
        self,
        space: Optional[str] = None,
        endpoint: Optional[str] = None,
        token: Optional[str] = None,
    ):
        self.space = space or os.getenv("HF_SPACE") or "Lightricks/ltx-video-distilled"
        self.endpoint = endpoint or os.getenv("HF_ENDPOINT") or "/text_to_video"
        self.token = token or os.getenv("HF_TOKEN") or ""
        self._client = None

    def health(self) -> dict:
        return {
            "provider": self.name,
            "configured": True,
            "reachable": None,
            "space": self.space,
            "endpoint": self.endpoint,
            "token": bool(self.token),
        }

    def _dimensions(self, aspect: str) -> tuple[int, int]:
        if aspect == "9:16":
            return 512, 704
        if aspect == "1:1":
            return 576, 576
        return 704, 512

    def generate(
        self,
        prompt: str,
        aspect: str = "9:16",
        duration: int = 5,
        on_status: Optional[StatusCallback] = None,
    ) -> GeneratedVideo:
        report = on_status or (lambda *_: None)
        try:
            from gradio_client import Client
        except Exception as exc:  # pragma: no cover - optional dependency
            raise VideoProviderError(
                "gradio-client is not installed (pip install gradio-client) and no "
                "Cutline backend is reachable."
            ) from exc

        width, height = self._dimensions(aspect)
        report("Waking the Hugging Face Space…", 10, self.name)

        options = {"events": ["data", "status"]}
        if self.token.startswith("hf_"):
            options["token"] = self.token

        try:
            app = Client.connect(self.space, options)
            submission = app.submit(
                self.endpoint,
                prompt=prompt[:1400],
                negative_prompt="worst quality, blurry, distorted, watermark, text overlay",
                input_image_filepath="",
                input_video_filepath="",
                height_ui=height,
                width_ui=width,
                mode="text-to-video",
                duration_ui=max(0.5, min(8.5, float(duration) or 5)),
                ui_frames_to_use=9,
                seed_ui=42,
                randomize_seed=True,
                ui_guidance_scale=1,
                improve_texture_flag=True,
            )
            last = None
            for message in submission:
                if message.type == "status":
                    # Newer gradio_client versions put the status fields
                    # directly on the message; older ones nest them under
                    # `status`. Reading only `message.status` hid real errors
                    # such as "ZeroGPU quota exceeded".
                    status = message.status if getattr(message, "status", None) else message
                    stage = status.get("stage")
                    if stage == "error":
                        raise VideoProviderError(
                            status.get("message")
                            or status.get("title")
                            or "Space reported an error"
                        )
                    progress = status.get("progress_data") or []
                    value = progress[0].get("progress") if progress else None
                    pct = int(max(15, min(95, (value or 0.4) * 100)))
                    report(f"Rendering on the free GPU ({status.get('stage') or 'working'})…", pct, self.name)
                if message.type == "data":
                    last = message.data
        except VideoProviderError:
            raise
        except Exception as exc:
            raise VideoProviderError(f"Hugging Face generation failed: {exc}") from exc

        video_url = _extract_video_url(last)
        if not video_url:
            raise VideoProviderError(
                f"The Space {self.space} finished without returning a video URL."
            )

        report("Downloading rendered footage…", 90, self.name)
        cache_dir = Path(os.getenv("VANTA_VIDEO_CACHE") or "./generated/_sources")
        cache_dir.mkdir(parents=True, exist_ok=True)
        import time

        local_video = _download(video_url, cache_dir / f"hf-{int(time.time())}.mp4")
        return GeneratedVideo(
            video_path=local_video,
            audio_path=None,
            captions=[],
            source=self.name,
            meta={"duration": _media_duration(local_video), "space": self.space, "remote_video_url": video_url},
        )


def _extract_video_url(data, depth: int = 0):
    """Pull a video URL out of a Gradio response payload."""
    if depth > 8 or data is None:
        return None
    if isinstance(data, str):
        value = data.strip()
        if value.startswith("http") and (".mp4" in value or ".webm" in value or "/file=" in value):
            return value
        return None
    if isinstance(data, (list, tuple)):
        for item in data:
            found = _extract_video_url(item, depth + 1)
            if found:
                return found
        return None
    if isinstance(data, dict):
        for key in ("url", "video", "path", "file", "output", "data"):
            if key in data:
                found = _extract_video_url(data[key], depth + 1)
                if found:
                    return found
        for value in data.values():
            found = _extract_video_url(value, depth + 1)
            if found:
                return found
    return None


# --------------------------------------------------------------------------- #
# Selection
# --------------------------------------------------------------------------- #


class CompositeVideoProvider(VideoProvider):
    """Tries each real provider in order.

    A provider is only skipped when it is *unreachable* (the backend is not
    running). Render errors are surfaced immediately - the editor must never
    substitute a synthetic clip for footage that failed to render.
    """

    name = "auto"

    def __init__(self, providers: list[VideoProvider]):
        self.providers = providers

    def health(self) -> dict:
        return {
            "provider": self.name,
            "configured": True,
            "providers": [provider.health() for provider in self.providers],
        }

    def generate(
        self,
        prompt: str,
        aspect: str = "9:16",
        duration: int = 5,
        on_status: Optional[StatusCallback] = None,
    ) -> GeneratedVideo:
        report = on_status or (lambda *_: None)
        errors: list[str] = []

        for provider in self.providers:
            try:
                return provider.generate(prompt, aspect, duration, on_status)
            except VideoProviderError as exc:
                message = str(exc)
                errors.append(f"{provider.name}: {message}")
                if "Cannot reach" not in message:
                    # The provider was reachable but the render failed - that is
                    # a real error, not a reason to try a different backend.
                    raise
                report(f"{provider.name} is unavailable, trying the next provider…", 10, self.name)

        raise VideoProviderError(
            "No AI video backend is reachable. Start the Cutline Studio backend "
            "(npm start in the project root) or install gradio-client for the "
            "direct Hugging Face provider. Details: " + "; ".join(errors)
        )


def build_video_provider() -> VideoProvider:
    """Instantiate the configured provider.

    ``VANTA_VIDEO_PROVIDER`` accepts ``auto`` (default), ``cutline`` or
    ``huggingface``. ``auto`` prefers the Cutline Studio backend and falls
    back to the direct Hugging Face Space client.
    """
    choice = (os.getenv("VANTA_VIDEO_PROVIDER") or "auto").strip().lower()
    if choice in ("hf", "huggingface", "gradio"):
        return HFGradioProvider()
    if choice in ("cutline", "node", "backend"):
        return CutlineBackendProvider()
    if choice not in ("auto", ""):
        raise VideoProviderError(f"Unknown VANTA_VIDEO_PROVIDER: {choice!r}")
    return CompositeVideoProvider([CutlineBackendProvider(), HFGradioProvider()])


def describe_video_providers() -> list[dict]:
    """Health snapshot for every known provider (for /api/health)."""
    return [provider.health() for provider in (CutlineBackendProvider(), HFGradioProvider())]
