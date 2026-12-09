"""vstudio — CapCut-class AI video editor reference engine.

Modules
-------
- ``models``      : pydantic domain models (single source of truth for schemas).
- ``time``        : millisecond time + speed-ramp integration (the retime core).
- ``timeline``    : multi-track timeline, non-destructive ops, render conform.
- ``captions``    : word-level ASR -> cleanup -> chunking -> kinetic ASS styles.
- ``narrator``    : script -> TTS (audio first) -> word align -> scene map.
- ``clipper``     : long-form -> self-contained short-clip candidates.
- ``hooks``       : hook rating rubric, deterministic features, rewrites.
- ``providers``   : pluggable LLM / embedding interfaces (+ mock for offline).
"""

__version__ = "0.1.0"

from .models import (  # noqa: F401  (re-export core types)
    Timeline,
    Track,
    Clip,
    Transcript,
    Word,
    CaptionStyle,
    CaptionLine,
    HookRating,
)
